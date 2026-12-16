import { ComponentFixture, TestBed } from '@angular/core/testing';
import { EditorView } from '@codemirror/view';
import { I18n } from '../core/i18n/i18n.service';
import { Playground } from './playground';

describe('Playground', () => {
  let fixture: ComponentFixture<Playground>;
  let el: HTMLElement;

  const button = (selector: string) => el.querySelector<HTMLButtonElement>(selector)!;
  const resetButton = () =>
    [...el.querySelectorAll<HTMLButtonElement>('.pg__actions button')].find(
      (b) => b.getAttribute('aria-label') === 'Reset',
    )!;
  const frame = () => el.querySelector('iframe');
  const fromFrame = async (data: unknown) => {
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { tag: 'playrxjs', ...(data as object) },
        source: frame()!.contentWindow,
      }),
    );
    await fixture.whenStable();
  };
  const logs = () =>
    [...el.querySelectorAll('.pg__logs .log')].map(
      (li) => li.querySelector('.log__text')?.textContent,
    );
  const loadEditor = async () => {
    el.querySelector<HTMLElement>('.pg__static')!.dispatchEvent(new Event('focus'));
    await vi.waitFor(() => expect(el.querySelector('.cm-editor')).not.toBeNull(), 5000);
    await fixture.whenStable();
    return EditorView.findFromDOM(el.querySelector('.cm-editor')!)!;
  };

  beforeEach(async () => {
    await TestBed.inject(I18n).use('en');
    fixture = TestBed.createComponent(Playground);
    fixture.componentRef.setInput(
      'code',
      "import { of } from 'rxjs';\nof(1, 2).subscribe(console.log);",
    );
    fixture.componentRef.setInput('name', 'of');
    el = fixture.nativeElement;
    document.body.appendChild(el);
    await fixture.whenStable();
  });

  afterEach(() => {
    fixture.destroy();
    el.remove();
  });

  it('shows the highlighted code with line numbers before the editor loads', () => {
    expect(el.querySelector('.pg__file')?.textContent).toContain('of.ts');
    expect(el.querySelectorAll('.pg__gutter span')).toHaveLength(2);
    expect(el.querySelector('.pg__code')?.innerHTML).toContain('tok-');
    expect(el.querySelector('.pg__static')?.getAttribute('aria-label')).toContain('of');
    expect(el.querySelector('.pg__info')).toBeNull();
    expect(resetButton().getAttribute('aria-disabled')).toBe('true');
    expect(resetButton().disabled).toBe(false); // still reachable with Tab
    expect(el.querySelector('.pg__empty')?.textContent).toBeTruthy();
  });

  it('focuses the editor when pressed after it loaded but before it is shown', async () => {
    const pg = fixture.componentInstance as unknown as {
      loadEditor(): Promise<void>;
      focusEditor(): Promise<void>;
    };
    // Loaded in the background: ready, but not rendered yet
    await pg.loadEditor();
    expect(el.querySelector('.pg__static')).not.toBeNull();
    await pg.focusEditor();
    await fixture.whenStable();
    await vi.waitFor(() => expect(document.activeElement).toBe(el.querySelector('.cm-content')));
  });

  it('upgrades to the CodeMirror editor when focused, and only once', async () => {
    const view = await loadEditor();
    expect(view.state.doc.toString()).toContain('of(1, 2)');
    expect(el.querySelector('.pg__static')).toBeNull();
    // The cursor lands in the editor, so the user can type right away
    await vi.waitFor(() => expect(document.activeElement).toBe(el.querySelector('.cm-content')));
    await (fixture.componentInstance as unknown as { loadEditor(): Promise<void> }).loadEditor();
    // Focusing again once it is visible focuses it straight away
    (document.activeElement as HTMLElement).blur();
    await (fixture.componentInstance as unknown as { focusEditor(): Promise<void> }).focusEditor();
    expect(document.activeElement).toBe(el.querySelector('.cm-content'));
    expect(el.querySelectorAll('.cm-editor')).toHaveLength(1);
  });

  it('loads the editor on its own when the browser is idle', async () => {
    vi.useFakeTimers();
    const local = TestBed.createComponent(Playground);
    local.componentRef.setInput('code', 'of(1)');
    local.componentRef.setInput('name', 'idle');
    local.detectChanges();
    await vi.advanceTimersByTimeAsync(1600);
    vi.useRealTimers();
    await vi.waitFor(
      () => expect(local.nativeElement.querySelector('.cm-editor')).not.toBeNull(),
      5000,
    );
    local.destroy();
  });

  it('describes how to leave the editor with the keyboard', async () => {
    const help = el.querySelector('.pg__keys')!;
    expect(help.id).toBeTruthy();
    expect(el.querySelector('.pg__static')?.getAttribute('aria-describedby')).toBe(help.id);
    await loadEditor();
    expect(el.querySelector('.cm-content')?.getAttribute('aria-describedby')).toBe(help.id);
    expect(el.querySelector('.pg__run')?.getAttribute('aria-keyshortcuts')).toBe('Control+Enter');
  });

  it('shows the buttons as icons only, named for screen readers and in their tooltip', () => {
    const buttons = [...el.querySelectorAll<HTMLButtonElement>('.pg__actions button')];
    expect(buttons.map((b) => b.textContent?.trim())).toEqual(['', '']);
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual(['Reset', 'Run']);
    expect(buttons.map((b) => b.getAttribute('title'))).toEqual(['Reset', 'Run (Ctrl + Enter)']);
  });

  it('splits the name into its words, read apart only when asked to', async () => {
    fixture.componentRef.setInput('name', 'observableObserverSubscription');
    await fixture.whenStable();
    const words = () => [...el.querySelectorAll('.pg__word')].map((w) => w.textContent);
    expect(words()).toEqual(['observable', 'Observer', 'Subscription']);
    expect(el.querySelector('.pg__name--words')).toBeNull();
    fixture.componentRef.setInput('plainName', true);
    await fixture.whenStable();
    expect(el.querySelector('.pg__name--words')).not.toBeNull();
  });

  it('marks the example as modified after editing and restores it with Reset', async () => {
    const view = await loadEditor();
    view.dispatch({ changes: { from: 0, insert: '// edited\n' } });
    await fixture.whenStable();
    // A pencil says so; its name is for screen readers and the tooltip
    const modified = el.querySelector('.pg__modified')!;
    expect(modified.getAttribute('role')).toBe('img');
    expect(modified.getAttribute('aria-label')).toBe(modified.getAttribute('title'));
    expect(modified.querySelector('app-icon')).not.toBeNull();
    expect(resetButton().getAttribute('aria-disabled')).toBe('false');
    resetButton().click();
    await fixture.whenStable();
    expect(el.querySelector('.pg__modified')).toBeNull();
    expect(view.state.doc.toString()).not.toContain('// edited');
  });

  it('runs the code in the sandbox, shows its logs and stops', async () => {
    button('.pg__run').click();
    await vi.waitFor(() => expect(frame()).not.toBeNull(), 5000);
    await fixture.whenStable();
    expect(el.querySelector('.pg')?.classList).toContain('pg--running');
    expect(el.querySelector('.pg__empty')?.textContent).toContain('Running…');

    const post = vi.spyOn(frame()!.contentWindow!, 'postMessage');
    await fromFrame({ type: 'ready' });
    expect(post.mock.calls[0][0]).toMatchObject({ type: 'run' });
    expect((post.mock.calls[0][0] as { code: string }).code).toContain("require('rxjs')");

    // Timed on the sandbox clock, the same one as the marbles
    await fromFrame({ type: 'log', payload: { level: 'log', text: '1', t: 1250 } });
    await fromFrame({ type: 'log', payload: { level: 'error', text: 'boom' } });
    expect(el.querySelector('.log__time')?.textContent).toBe('1.3s');
    expect(logs()).toEqual(['1', 'boom']);
    expect(el.querySelector('.log--error')).not.toBeNull();
    // No controls: nothing is drawn under the editor
    expect(el.querySelector('.pg__sandbox--visible')).toBeNull();
    expect(el.querySelector('.pg__ui')).toBeNull();

    expect(button('.btn--secondary').getAttribute('aria-label')).toBe('Stop');
    button('.btn--secondary').click();
    await fixture.whenStable();
    expect(frame()).toBeNull();
    expect(el.querySelector('.pg')?.classList).not.toContain('pg--running');
    expect(logs()).toEqual(['1', 'boom']);

    button('.pg__clear').click();
    await fixture.whenStable();
    expect(logs()).toEqual([]);
  });

  it('traces the run for live marbles and shows it completed when nothing is left', async () => {
    fixture.componentRef.setInput('trace', true);
    const resets = vi.fn();
    const cleared = vi.fn();
    const data = vi.fn();
    fixture.componentInstance.traceReset.subscribe(resets);
    fixture.componentInstance.cleared.subscribe(cleared);
    fixture.componentInstance.traceData.subscribe(data);
    button('.pg__run').click();
    await vi.waitFor(() => expect(frame()).not.toBeNull(), 5000);
    expect(resets).toHaveBeenCalledTimes(1);

    const post = vi.spyOn(frame()!.contentWindow!, 'postMessage');
    await fromFrame({ type: 'ready' });
    expect(post.mock.calls[0][0]).toMatchObject({ trace: true });
    const items = [{ k: 'lanes', chain: 1, labels: ['take(1)'] }];
    await fromFrame({ type: 'trace', payload: items });
    expect(data).toHaveBeenCalledWith(items);

    await fromFrame({ type: 'idle' });
    expect(frame()).toBeNull();
    expect(el.querySelector('.pg__state')?.textContent?.trim()).toBe('completed');
    expect(el.querySelector('.pg__state')?.classList).toContain('pg__state--done');

    // Reset: back to the example as if it had never run
    resetButton().click();
    await fixture.whenStable();
    expect(cleared).toHaveBeenCalledTimes(1);
    expect(el.querySelector('.pg__state')?.textContent?.trim()).toBe('idle');
  });

  it('runs by itself as it shows up when asked to', async () => {
    fixture.destroy();
    el.remove();
    fixture = TestBed.createComponent(Playground);
    fixture.componentRef.setInput('code', "import { of } from 'rxjs';\nof(1).subscribe();");
    fixture.componentRef.setInput('name', 'of');
    fixture.componentRef.setInput('autoRun', true);
    el = fixture.nativeElement;
    document.body.appendChild(el);
    await fixture.whenStable();
    await vi.waitFor(() => expect(frame()).not.toBeNull(), 5000);
  });

  it('keeps running code with controls when it goes idle: a click can start it again', async () => {
    fixture.componentRef.setInput('trace', true);
    fixture.componentRef.setInput('ui', [{ kind: 'button', id: 'go', label: 'go' }]);
    button('.pg__run').click();
    await vi.waitFor(() => expect(frame()).not.toBeNull(), 5000);
    await fromFrame({ type: 'idle' });
    expect(frame()).not.toBeNull();
    expect(el.querySelector('.pg__state')?.textContent?.trim()).toBe('running');
  });

  it('draws the controls in the page and replays what the visitor does in the sandbox', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    fixture.componentRef.setInput('code', "import { of } from 'rxjs';\nuserService.getUsers();");
    fixture.componentRef.setInput('ui', [
      { kind: 'button', id: 'go', label: 'start' },
      { kind: 'button', id: 'end', label: 'stop', variant: 'secondary' },
      { kind: 'input', id: 'q', placeholder: 'typeHere' },
      { kind: 'box', id: 'box' },
    ]);
    button('.pg__run').click();
    await vi.waitFor(() => expect(frame()).not.toBeNull(), 5000);
    await fixture.whenStable();
    expect(el.querySelector('.pg__sandbox--visible')).not.toBeNull();
    const buttons = [...el.querySelectorAll<HTMLButtonElement>('.pg__ui .pg__btn')];
    expect(buttons.map((b) => b.className)).toEqual([
      'pg__btn pg__btn--primary',
      'pg__btn pg__btn--secondary',
    ]);
    // The code uses the helpers of the sandbox: said under the controls
    expect(el.querySelector('.pg__helpers')).not.toBeNull();

    const post = vi.spyOn(frame()!.contentWindow!, 'postMessage');
    buttons[0].click();
    const input = el.querySelector<HTMLInputElement>('.pg__input')!;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', code: 'KeyA' }));
    input.value = 'a';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new KeyboardEvent('keyup', { key: 'a', code: 'KeyA' }));
    expect(post.mock.calls.map(([m]) => m)).toEqual([
      { tag: 'playrxjs', type: 'control', id: 'go', event: 'click' },
      { tag: 'playrxjs', type: 'control', id: 'q', event: 'keydown', key: 'a', code: 'KeyA' },
      { tag: 'playrxjs', type: 'control', id: 'q', event: 'input', value: 'a' },
      { tag: 'playrxjs', type: 'control', id: 'q', event: 'keyup', key: 'a', code: 'KeyA' },
    ]);

    // The box follows where the code moves it
    await fromFrame({
      type: 'box',
      payload: { id: 'box', transform: 'translateX(30px)', opacity: '0.5' },
    });
    const box = el.querySelector<HTMLElement>('.pg__box')!;
    expect(box.style.transform).toBe('translateX(30px)');
    expect(box.style.opacity).toBe('0.5');

    // The clock counts since the code started
    expect(el.querySelector('.pg__status')?.textContent).toContain('00:00');
    vi.advanceTimersByTime(65_000);
    await fixture.whenStable();
    expect(el.querySelector('.pg__status')?.textContent).toContain('01:05');

    button('.btn--secondary').click();
    await fixture.whenStable();
    expect(el.querySelector('.pg__ui')).toBeNull();
    vi.useRealTimers();
  });

  it('runs with Ctrl+Enter from the editor using the edited code', async () => {
    const view = await loadEditor();
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: 'console.log(userService)' },
    });
    el.querySelector('.cm-content')!.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );
    await vi.waitFor(() => expect(frame()).not.toBeNull(), 5000);
    expect(frame()!.srcdoc).toContain('userService');
  });

  it('reports compile errors in the console without running', async () => {
    const view = await loadEditor();
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: 'const = ;' } });
    button('.pg__run').click();
    await vi.waitFor(() => expect(logs().length).toBe(1), 5000);
    expect(logs()[0]).toContain('Compilation error');
    expect(frame()).toBeNull();
  });

  it('keeps only the last 300 log lines', async () => {
    button('.pg__run').click();
    await vi.waitFor(() => expect(frame()).not.toBeNull(), 5000);
    for (let i = 0; i < 305; i++) {
      window.dispatchEvent(
        new MessageEvent('message', {
          data: { tag: 'playrxjs', type: 'log', payload: { level: 'log', text: String(i) } },
          source: frame()!.contentWindow,
        }),
      );
    }
    await fixture.whenStable();
    expect(logs()).toHaveLength(300);
    expect(logs()[0]).toBe('5');
  });

  it('shows the explanation panel when the example has one', async () => {
    fixture.componentRef.setInput('info', '<p>What it does</p>');
    await fixture.whenStable();
    const toggle = button('.pg__info-toggle');
    const panel = el.querySelector<HTMLElement>('.pg__info')!;
    expect(panel.textContent).toContain('What it does');
    expect(panel.hasAttribute('inert')).toBe(true);
    toggle.click();
    await fixture.whenStable();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(panel.hasAttribute('inert')).toBe(false);
  });

  it('does not start running when destroyed while compiling', async () => {
    button('.pg__run').click();
    fixture.destroy();
    await new Promise((r) => setTimeout(r, 50));
    expect(frame()).toBeNull();
  });
});
