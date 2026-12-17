import { TestBed } from '@angular/core/testing';
import { I18n } from '../core/i18n/i18n.service';
import { LiveMarbles, shortLabel } from './live-marbles';
import { TraceChain, TraceEvent } from './trace';

let seq = 0;
const n = (v: string, t: number, icon?: 'click'): TraceEvent => ({
  type: 'n',
  t,
  seq: ++seq,
  v,
  full: v,
  ...(icon ? { icon } : {}),
});
const end = (t: number, type: 'c' | 'e' | 'u' = 'c'): TraceEvent => ({
  type,
  t,
  seq: ++seq,
  v: '',
  full: type === 'e' ? 'Error: boom' : '',
});

/** Where a mark is drawn: its translateX. */
const xOf = (el: Element) =>
  +((el as SVGElement).style.transform.match(/translateX\((-?[\d.]+)px\)/)?.[1] ?? NaN);

describe('LiveMarbles', () => {
  const render = async (chain: TraceChain, running = false) => {
    await TestBed.inject(I18n).use('en');
    const fixture = TestBed.createComponent(LiveMarbles);
    fixture.componentRef.setInput('chain', chain);
    fixture.componentRef.setInput('running', running);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  };
  /** Centres of every marble, lane by lane. */
  const centres = (el: HTMLElement) => [...el.querySelectorAll('g.live__marble')].map(xOf);
  const ticks = (el: HTMLElement) =>
    [...el.querySelectorAll('text.live__axis')].map((t) => t.textContent?.trim());
  const tickAt = (el: HTMLElement, label: string) =>
    [...el.querySelectorAll('text.live__axis')]
      .filter((t) => t.textContent?.trim() === label)
      .map(xOf);
  const svg = (el: HTMLElement) => el.querySelector('svg.live__svg')!;

  beforeEach(() => (seq = 0));
  afterEach(() => vi.unstubAllGlobals());

  it('draws one lane per step, with values, completion, errors and their colours', async () => {
    const el = await render({
      id: 1,
      lanes: [
        {
          label: 'of(1, "hello", [1, 2])',
          events: [n('1', 0), n('hello', 0), { ...n('[…]', 0), obj: 'array' as const }, end(0)],
        },
        { label: 'a very long label for an operator lane', events: [end(0, 'e')] },
      ],
    });
    expect(
      [...el.querySelectorAll('.live__label')].map((l) => l.lastChild?.textContent?.trim()),
    ).toEqual(['of(1, "hello", [1, 2])', 'a very long label for an …']);
    expect(el.querySelector('.live__label title')?.textContent).toBe('of(1, "hello", [1, 2])');
    const tones = [...el.querySelectorAll('g.live__marble')].map((g) => g.getAttribute('class'));
    expect(tones).toEqual([
      'live__marble live__marble--cyan',
      'live__marble live__marble--pink',
      'live__marble live__marble--grad',
    ]);
    expect(el.querySelectorAll('line.live__end')).toHaveLength(1);
    expect(el.querySelectorAll('path.live__end--error')).toHaveLength(1);
    expect(el.querySelector('g.live__marble title')?.textContent).toBe('1 · 0 ms');
    expect(svg(el).getAttribute('aria-label')).toBe(
      'of(1, "hello", [1, 2]): 3 values, completes; a very long label for an operator lane: 0 values, error',
    );
    // The names of the lanes are drawn apart, so they stay in view when the time line scrolls
    expect(el.querySelector('svg.live__names')?.getAttribute('aria-hidden')).toBe('true');
    expect(el.querySelectorAll('.live__legend li')).toHaveLength(6);
  });

  it('shows clicks as an icon and cancellations, with their legend', async () => {
    const el = await render({
      id: 1,
      lanes: [{ label: 'fromEvent', events: [n('click', 100, 'click'), end(300, 'u')] }],
    });
    expect(el.querySelector('.live__click')).not.toBeNull();
    expect(el.querySelector('line.live__end--cancel title')?.textContent).toBe(
      'Unsubscribed · 300 ms',
    );
    expect(el.querySelectorAll('.live__legend li')).toHaveLength(8);
  });

  it('widens a marble into a pill that shows the whole value', async () => {
    const long = 'a value long enough to need a pill';
    const el = await render({ id: 1, lanes: [{ label: 's', events: [n('1', 0), n(long, 0)] }] });
    const widths = [...el.querySelectorAll('g.live__marble rect')].map(
      (r) => +r.getAttribute('width')!,
    );
    expect(widths[0]).toBe(28);
    expect(widths[1]).toBeGreaterThan(28);
    expect(el.querySelectorAll('g.live__marble text')[1].textContent?.trim()).toBe(long);
  });

  it('keeps a value moving down the pipe in one column, and spreads synchronous values', async () => {
    // of emits 1 → map emits 10 → of emits 2 → map emits 20, all at 0 ms
    const source = [n('1', 0)];
    const mapped = [n('10', 0)];
    source.push(n('2', 0));
    mapped.push(n('20', 0));
    const el = await render({
      id: 1,
      lanes: [
        { label: 'of(1, 2)', events: source },
        { label: 'map(…)', events: mapped },
      ],
    });
    const [s1, s2, m1, m2] = centres(el);
    expect(m1).toBe(s1);
    expect(m2).toBe(s2);
    expect(s2 - s1).toBeGreaterThanOrEqual(28);
    // Every column has its time right under it, as the console shows it
    expect(ticks(el)).toEqual(['0.0s', '0.0s']);
    expect(tickAt(el, '0.0s')).toEqual([s1, s2]);
  });

  it('draws the start of a run with nothing to show', async () => {
    const el = await render({ id: 1, lanes: [{ label: 'EMPTY', events: [end(0)] }] });
    expect(ticks(el)).toEqual(['0.0s']);
  });

  it('labels every marble with its time, right under it, along a time line up to it', async () => {
    const el = await render({
      id: 1,
      lanes: [
        { label: 'interval(500)', events: [n('0', 500), n('1', 1000), n('2', 1500), end(2100)] },
      ],
    });
    expect(ticks(el)).toEqual(['0.5s', '1.0s', '1.5s', '2.1s']);
    const [x0, x1, x2] = centres(el);
    const complete = xOf(el.querySelector('line.live__end')!);
    expect(['0.5s', '1.0s', '1.5s', '2.1s'].map((t) => tickAt(el, t))).toEqual([
      [x0],
      [x1],
      [x2],
      [complete],
    ]);
    // A guide line from each label up to its marbles
    expect([...el.querySelectorAll('.live__grid')].map(xOf)).toEqual([x0, x1, x2, complete]);
    // Values at their time: evenly spaced, as they are
    expect(x2 - x1).toBeCloseTo(x1 - x0, 5);
  });

  it('labels to a tenth of a second, even past ten seconds', async () => {
    const el = await render({ id: 1, lanes: [{ label: 'a', events: [n('0', 5000), end(19602)] }] });
    expect(ticks(el)).toEqual(['5.0s', '19.6s']);
  });

  it('labels each value of a burst, without grouping them', async () => {
    const el = await render({
      id: 1,
      lanes: [{ label: 'm', events: [n('a', 0), n('1', 1000), n('2', 1000), n('3', 1000)] }],
    });
    const [a, b1, b2, b3] = centres(el);
    expect(tickAt(el, '0.0s')).toEqual([a]);
    expect(tickAt(el, '1.0s')).toEqual([b1, b2, b3]);
  });

  it('labels a cancellation and the value after it at the same instant', async () => {
    // In the order they happen: the cancellation of the inner one, then the new value
    const first = n('0', 0);
    const inner = n('x', 400);
    const cancel1600 = end(1600, 'u');
    const value1600 = n('1', 1600);
    const el = await render({
      id: 1,
      lanes: [
        { label: 'outer', events: [first, value1600] },
        { label: 'inner', events: [inner, cancel1600] },
      ],
    });
    // The cancellation (inner) comes first, then the new value: each with its own label
    const cancel = xOf(el.querySelector('line.live__end--cancel')!);
    const value = centres(el)[1];
    expect(value).toBeGreaterThan(cancel);
    expect(tickAt(el, '1.6s')).toEqual([cancel, value]);
  });

  it('never lets two time labels overlap, however close the marbles are', async () => {
    const events = Array.from({ length: 30 }, (_, i) => n(String(i), 1000 + i * 3));
    const el = await render({ id: 1, lanes: [{ label: 'fast', events }] });
    const labels = [...el.querySelectorAll('text.live__axis')].map((t) => ({
      x: xOf(t),
      w: (t.textContent?.trim().length ?? 0) * 6.6,
    }));
    expect(labels).toHaveLength(30);
    for (let i = 1; i < labels.length; i++) {
      const gap = labels[i].x - labels[i - 1].x - (labels[i].w + labels[i - 1].w) / 2;
      expect(gap).toBeGreaterThanOrEqual(10 - 0.01);
    }
  });

  it('gets wider and scrolls instead of squeezing marbles that do not fit', async () => {
    const events = Array.from({ length: 40 }, (_, i) => n(String(i), 0));
    events.push(n('late', 1000));
    const el = await render({ id: 1, lanes: [{ label: 'many', events }] });
    const xs = centres(el);
    for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeGreaterThanOrEqual(28);
    // Drawn wider than its box, at its real size
    const [gutter, , width] = svg(el).getAttribute('viewBox')!.split(' ').map(Number);
    expect(gutter + width).toBeGreaterThan(820);
    expect((svg(el) as SVGElement).style.width).toBe(`${width}px`);
  });

  it('keeps the newest marbles in view while it runs, unless scrolled back', async () => {
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      cb(0);
      return 0;
    });
    const events = Array.from({ length: 40 }, (_, i) => n(String(i), i * 10));
    await TestBed.inject(I18n).use('en');
    const fixture = TestBed.createComponent(LiveMarbles);
    fixture.componentRef.setInput('chain', { id: 1, lanes: [{ label: 'many', events }] });
    fixture.componentRef.setInput('running', true);
    await fixture.whenStable();
    const box = (fixture.nativeElement as HTMLElement).querySelector(
      '.live__scroll',
    ) as HTMLElement;
    expect(box.scrollLeft).toBeGreaterThan(0);
    // Scrolled back by the user: new marbles do not pull the view
    for (const [key, value] of Object.entries({ scrollWidth: 2000, clientWidth: 500 }))
      Object.defineProperty(box, key, { configurable: true, value });
    box.scrollLeft = 0;
    box.dispatchEvent(new Event('scroll'));
    fixture.componentRef.setInput('chain', {
      id: 1,
      lanes: [{ label: 'many', events: [...events, n('new', 500)] }],
    });
    await fixture.whenStable();
    expect(box.scrollLeft).toBe(0);
  });

  it('separates the lanes of different pipes', async () => {
    const el = await render({
      id: 1,
      lanes: [
        { label: 'a', events: [], group: 0 },
        { label: 'b', events: [], group: 0 },
        { label: 'c', events: [], group: 1 },
      ],
    });
    // Across the names and across the time line
    expect(el.querySelectorAll('.live__names .live__separator')).toHaveLength(1);
    expect(el.querySelectorAll('.live__svg .live__separator')).toHaveLength(1);
  });

  it('draws at the width it is shown, so its text keeps its size', async () => {
    let notify = () => undefined as void;
    const disconnect = vi.fn();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(cb: () => void) {
          notify = cb;
        }
        observe() {
          // Measured below
        }
        disconnect = disconnect;
      },
    );
    await TestBed.inject(I18n).use('en');
    const fixture = TestBed.createComponent(LiveMarbles);
    fixture.componentRef.setInput('chain', {
      id: 1,
      lanes: [{ label: 'a rather long label for this lane', events: [n('1', 0)] }],
    });
    const host = fixture.nativeElement as HTMLElement;
    Object.defineProperty(host, 'clientWidth', { configurable: true, value: 616 });
    await fixture.whenStable();
    const drawn = () => {
      const [gutter, , width] = svg(host).getAttribute('viewBox')!.split(' ').map(Number);
      return gutter + width;
    };
    expect(drawn()).toBe(600);
    // Measured: the names keep their size in px
    expect(host.querySelector<SVGElement>('svg.live__names')?.style.width).toMatch(/px$/);
    // Narrow columns keep a shorter label
    expect(host.querySelector('.live__label')?.lastChild?.textContent?.trim()).toMatch(/…$/);
    Object.defineProperty(host, 'clientWidth', { configurable: true, value: 200 });
    notify();
    await fixture.whenStable();
    expect(drawn()).toBe(420);
    fixture.destroy();
    expect(disconnect).toHaveBeenCalled();
  });

  it('opens the whole value of a marble in a dialog, and gives the focus back when it closes', async () => {
    // jsdom has no modal dialogs: the browser behaviour the component relies on
    const proto = HTMLDialogElement.prototype;
    const original = { showModal: proto.showModal, close: proto.close };
    proto.showModal = function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    proto.close = function (this: HTMLDialogElement) {
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    };
    onTestFinished(() => {
      Object.assign(proto, original);
    });
    const long = '[0, 1, 2, 3, 4]';
    const el = await render({
      id: 1,
      lanes: [
        {
          label: 'toArray()',
          events: [
            { ...n('[0, 1, 2, …]', 2500), full: long, obj: 'array' as const },
            { ...n('{id: 1}', 2600), full: '{ id: 1 }', obj: 'object' as const },
            end(2700, 'e'),
          ],
        },
      ],
    });
    const dialog = el.querySelector('dialog.detail') as HTMLDialogElement;
    const marbles = [...el.querySelectorAll<SVGGElement>('g.live__marble')];
    expect(marbles[0].getAttribute('role')).toBe('button');
    expect(marbles[0].getAttribute('aria-label')).toBe('See the details: ' + long + ' · 2500 ms');

    marbles[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await new Promise((r) => setTimeout(r));
    const text = (sel: string) => dialog.querySelector(sel)?.textContent?.trim();
    expect(dialog.open).toBe(true);
    expect(text('.detail__title')).toBe('Emitted value');
    expect([...dialog.querySelectorAll('dd')].map((dd) => dd.textContent?.trim())).toEqual([
      'toArray()',
      '2.5s · 2500 ms',
      'Array',
    ]);
    expect(text('.detail__value')).toBe(long);

    // The close button gives the focus back to the marble
    (dialog.querySelector('.detail__close') as HTMLButtonElement).click();
    await new Promise((r) => setTimeout(r));
    expect(dialog.open).toBe(false);
    expect(document.activeElement).toBe(marbles[0]);

    // An object says so, and Enter opens it too
    marbles[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await new Promise((r) => setTimeout(r));
    expect(dialog.querySelectorAll('dd')[2].textContent?.trim()).toBe('Object');
    // A click on the backdrop (the dialog itself, not its box) closes it
    dialog.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await new Promise((r) => setTimeout(r));
    expect(dialog.open).toBe(false);

    // An error opens its details as well
    el.querySelector<SVGGElement>('g.live__hit')!.dispatchEvent(
      new MouseEvent('click', { bubbles: true }),
    );
    await new Promise((r) => setTimeout(r));
    expect(text('.detail__title')).toBe('Emitted error');
    expect(dialog.querySelectorAll('dd')[2].textContent?.trim()).toBe('Error');
    expect(text('.detail__value')).toBe('Error: boom');
  });
});

describe('shortLabel', () => {
  it('cuts a long label but never its tag, the run of the lane', () => {
    expect(shortLabel('take(3)', undefined, 20)).toBe('take(3)');
    expect(shortLabel("ajax('https://fake.url.test')", undefined, 20)).toBe("ajax('https://fake.…");
    expect(shortLabel("ajax('https://fake.url.test') #2", '#2', 20)).toBe("ajax('https://fa… #2");
    expect(shortLabel("ajax('https://fake.url.test') #2", '#2', 20)).toHaveLength(20);
    expect(shortLabel('delay(1500) #4 (+3)', '#4 (+3)', 18)).toBe('delay(150… #4 (+3)');
    // A tag that leaves no room for the name is cut like any other text
    expect(shortLabel('x #4 (+3)', '#4 (+3)', 8)).toBe('x #4 (+…');
  });
});
