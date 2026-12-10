import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { I18n } from '../core/i18n/i18n.service';
import { codeFragment, codeFromFragment } from '../mcp/share';
import { PlaygroundPage, STARTER_CODE } from './playground-page';

class NoopObserver {
  observe() {
    // Diagrams never scroll into view in jsdom
  }
  disconnect() {
    // Nothing to release
  }
}

describe('PlaygroundPage', () => {
  beforeEach(() => vi.stubGlobal('IntersectionObserver', NoopObserver));
  afterEach(() => {
    vi.unstubAllGlobals();
    history.replaceState(null, '', '/');
  });

  const render = async (hash = '') => {
    history.replaceState(null, '', `/en/playground${hash}`);
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    await TestBed.inject(I18n).use('en');
    const fixture = TestBed.createComponent(PlaygroundPage);
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  };
  const chips = (el: HTMLElement) =>
    [...el.querySelectorAll('.pgp__chips a.chip')].map((a) => a.textContent);
  const code = (el: HTMLElement) => el.querySelector('app-playground')?.textContent ?? '';

  it('is not indexed, because the code comes from whoever shared the link', async () => {
    await render();
    const doc = TestBed.inject(DOCUMENT);
    expect(doc.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toContain(
      'noindex',
    );
  });

  it('starts with the example and the operators it uses, and runs it', async () => {
    const { el } = await render();
    expect(el.querySelector('.callout')).toBeNull();
    expect(code(el)).toContain('interval(500)');
    expect(chips(el)).toEqual(['filter', 'interval', 'map', 'take']);
    expect(el.querySelector('a.chip')?.getAttribute('href')).toBe('/en/operators/filtering/filter');
    // Our own example runs by itself so that its marbles show at once
    await vi.waitFor(() => expect(el.querySelector('app-playground iframe')).not.toBeNull(), 5000);
    expect(el.querySelector('.pgp__mcp a')?.getAttribute('href')).toBe('/en/mcp');
  });

  it('draws the live marbles of the code: the longest pipe above, the others below', async () => {
    const { el, fixture } = await render();
    // Let the automatic run of the example start first (it resets the marbles)
    await vi.waitFor(() => expect(el.querySelector('app-playground iframe')).not.toBeNull(), 5000);
    const playground = fixture.debugElement.query((d) => d.name === 'app-playground');
    playground.triggerEventHandler('traceReset');
    fixture.detectChanges();
    // It ran, but nothing reached a subscriber yet
    expect(el.querySelector('.pgp__empty')?.textContent).toContain('subscribe');
    expect(el.querySelector('.pgp__empty button')).toBeNull();

    const ev = (chain: number, lane: number, seq: number) => ({
      k: 'ev',
      chain,
      lane,
      type: 'n',
      t: seq,
      seq,
      v: String(seq),
      full: String(seq),
    });
    playground.triggerEventHandler('traceData', [
      { k: 'chain', chain: 1, lanes: [{ label: 'interval(500)' }, { label: 'map(…)' }] },
      { k: 'chain', chain: 2, lanes: [{ label: 'timer(1)' }] },
      ev(1, 0, 1),
      ev(1, 1, 2),
      ev(2, 0, 3),
    ]);
    fixture.detectChanges();
    const diagrams = [...el.querySelectorAll('app-live-marbles')];
    expect(diagrams).toHaveLength(2);
    expect(el.querySelector('.pgp__marbles app-live-marbles')?.textContent).toContain(
      'interval(500)',
    );
    expect(diagrams[1].textContent).toContain('timer(1)');

    playground.triggerEventHandler('traceReset');
    fixture.detectChanges();
    expect(el.querySelectorAll('app-live-marbles')).toHaveLength(0);
  });

  it('loads the code of the link and warns where it comes from', async () => {
    const shared = `import { pluck } from 'rxjs';\nsource$.pipe(pluck('name'));`;
    const { el, fixture } = await render(`#${await codeFragment(shared)}`);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector('.callout')?.textContent).toMatch(/link/i);
    });
    expect(code(el)).toContain(`pluck('name')`);
    // Code from a link waits for the user to read it and press Run
    expect(el.querySelector('app-playground iframe')).toBeNull();
    const run = el.querySelector<HTMLButtonElement>('.pgp__empty button')!;
    expect(run.textContent).toMatch(/run/i);
    run.click();
    await vi.waitFor(() => expect(el.querySelector('app-playground iframe')).not.toBeNull(), 5000);
    expect(chips(el)).toEqual(['pluck']);
    expect(el.querySelector('.badge--deprecated')).not.toBeNull();
    expect(el.querySelector('.pgp__deprecated a')?.getAttribute('href')).toBe(
      '/en/operators/transformation/map',
    );
  });

  it('warns in red when the code of a link does what an example does not need', async () => {
    const shared = `fetch('https://tracker.net/x');\neval(atob('YWxlcnQoMSk='));`;
    const { el, fixture } = await render(`#${await codeFragment(shared)}`);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector('.callout--danger')).not.toBeNull();
    });
    const alert = el.querySelector('.callout--danger')!;
    expect(alert.getAttribute('role')).toBe('alert');
    expect(alert.textContent).toContain('Do not run it unless you trust');
    expect([...alert.querySelectorAll('li')].map((li) => li.textContent?.trim())).toEqual([
      'It makes requests to unknown sites: tracker.net.',
      'It runs text as code (eval): it can do things you cannot see by reading it.',
      'It contains encoded or hidden text (atob).',
    ]);
  });

  it('shows no red alert for its own example, nor for a harmless link', async () => {
    const { el } = await render();
    expect(el.querySelector('.callout--danger')).toBeNull();
    TestBed.resetTestingModule();
    const shared = `import { of } from 'rxjs';\nof(1).subscribe(console.log);`;
    const link = await render(`#${await codeFragment(shared)}`);
    await vi.waitFor(() => {
      link.fixture.detectChanges();
      expect(link.el.querySelector('.callout')).not.toBeNull();
    });
    expect(link.el.querySelector('.callout--danger')).toBeNull();
  });

  it('warns when the link is broken and keeps the example', async () => {
    const { el, fixture } = await render('#code=broken');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector('.callout')).not.toBeNull();
    });
    expect(code(el)).toContain('interval(500)');
  });

  it('follows the edits and copies a link with the current code', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const { el, fixture } = await render();
    const edited = `import { of, scan } from 'rxjs';\nof(1, 2).pipe(scan((a, b) => a + b)).subscribe();`;
    fixture.debugElement
      .query((d) => d.name === 'app-playground')
      .triggerEventHandler('codeChange', edited);
    fixture.detectChanges();
    expect(chips(el)).toEqual(['of', 'scan']);

    el.querySelector<HTMLButtonElement>('.pgp__playground-head button')!.click();
    await vi.waitFor(() => expect(writeText).toHaveBeenCalled());
    const url = writeText.mock.calls[0][0] as string;
    expect(url.startsWith(`${location.origin}/en/playground#code=`)).toBe(true);
    expect(location.hash).toBe(new URL(url).hash);
    expect(await codeFromFragment(location.hash)).toBe(edited);
    fixture.detectChanges();
    expect(el.querySelector('[aria-live]')?.textContent?.trim()).not.toBe('');
  });

  it('exports the starter code', () => {
    expect(STARTER_CODE).toContain("from 'rxjs'");
  });
});
