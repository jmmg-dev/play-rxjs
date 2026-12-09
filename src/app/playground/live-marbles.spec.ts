import { TestBed } from '@angular/core/testing';
import { I18n } from '../core/i18n/i18n.service';
import { LiveMarbles } from './live-marbles';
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
          events: [n('1', 0), n('hello', 0), { ...n('[…]', 0), obj: true as const }, end(0)],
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
    // One instant: its time at the start and at the end of the burst
    expect(ticks(el)).toEqual(['0 s', '0 s']);
    expect(tickAt(el, '0 s')).toEqual([s1, s2]);
  });

  it('draws the start of a run with nothing to show', async () => {
    const el = await render({ id: 1, lanes: [{ label: 'EMPTY', events: [end(0)] }] });
    expect(ticks(el)).toEqual(['0 s']);
  });

  it('ends the time axis at the last event and places values at their time', async () => {
    const el = await render({
      id: 1,
      lanes: [
        { label: 'interval(500)', events: [n('0', 500), n('1', 1000), n('2', 1500), end(2100)] },
      ],
    });
    expect(ticks(el)).toEqual(['0 s', '0.5 s', '1 s', '1.5 s', '2.1 s']);
    const grid = [...el.querySelectorAll('.live__grid')].map(xOf);
    const [x0, x1] = centres(el);
    expect(x0).toBeCloseTo(grid[1], 5);
    expect(x1).toBeCloseTo(grid[2], 5);
  });

  it('labels the end to a tenth of a second, even past ten seconds', async () => {
    const el = await render({ id: 1, lanes: [{ label: 'a', events: [n('0', 5000), end(19602)] }] });
    expect(ticks(el).at(-1)).toBe('19.6 s');
  });

  it('marks a burst in the middle of a run with its time at both ends', async () => {
    const el = await render({
      id: 1,
      lanes: [{ label: 'm', events: [n('a', 0), n('1', 1000), n('2', 1000), n('3', 1000)] }],
    });
    const [, b1, , b3] = centres(el);
    expect(tickAt(el, '1 s')).toEqual([b1, b3]);
  });

  it('marks an instant stretched by a cancellation that goes first', async () => {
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
    // The cancellation (inner) comes first, then the new value: the axis says when
    const cancel = xOf(el.querySelector('line.live__end--cancel')!);
    const value = centres(el)[1];
    expect(value).toBeGreaterThan(cancel);
    const marks = tickAt(el, '1.6 s');
    expect(marks.length).toBeGreaterThan(0);
    expect(Math.min(...marks)).toBeGreaterThanOrEqual(cancel - 0.5);
    expect(Math.max(...marks)).toBeLessThanOrEqual(value + 0.5);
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
});
