import { TestBed } from '@angular/core/testing';
import { I18n } from '../core/i18n/i18n.service';
import { LiveMarbles } from './live-marbles';
import { TraceChain, TraceEvent } from './trace';

let seq = 0;
const n = (v: string, t: number): TraceEvent => ({ type: 'n', t, seq: ++seq, v, full: v });
const end = (t: number, type: 'c' | 'e' = 'c'): TraceEvent => ({
  type,
  t,
  seq: ++seq,
  v: '',
  full: type === 'e' ? 'Error: boom' : '',
});

describe('LiveMarbles', () => {
  const render = async (chain: TraceChain) => {
    await TestBed.inject(I18n).use('en');
    const fixture = TestBed.createComponent(LiveMarbles);
    fixture.componentRef.setInput('chain', chain);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  };
  /** Centres of every marble, lane by lane. */
  const centres = (el: HTMLElement) =>
    [...el.querySelectorAll('g.live__marble rect')].map(
      (r) => +r.getAttribute('x')! + +r.getAttribute('width')! / 2,
    );
  const ticks = (el: HTMLElement) =>
    [...el.querySelectorAll('text.live__axis')].map((t) => t.textContent?.trim());

  beforeEach(() => (seq = 0));

  it('draws one lane per step, with values, completion, errors and their colours', async () => {
    const el = await render({
      id: 1,
      lanes: [
        {
          label: 'of(1, "hello", [1, 2])',
          events: [n('1', 0), n('hello', 0), n('[2]', 0), end(0)],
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
    expect(el.querySelector('svg')?.getAttribute('aria-label')).toBe(
      'of(1, "hello", [1, 2]): 3 values, completes; a very long label for an operator lane: 0 values, error',
    );
    expect(el.querySelectorAll('.live__legend li')).toHaveLength(6);
  });

  it('widens a marble into a pill when its text does not fit', async () => {
    const el = await render({
      id: 1,
      lanes: [{ label: 's', events: [n('1', 0), n('results…', 0)] }],
    });
    const widths = [...el.querySelectorAll('g.live__marble rect')].map(
      (r) => +r.getAttribute('width')!,
    );
    expect(widths[0]).toBe(28);
    expect(widths[1]).toBeGreaterThan(28);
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
    // Synchronous code: only 0 s on the axis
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
    const grid = [...el.querySelectorAll('.live__grid')].map((l) => +l.getAttribute('x1')!);
    const [x0, x1] = centres(el);
    expect(x0).toBeCloseTo(grid[1], 5);
    expect(x1).toBeCloseTo(grid[2], 5);
  });

  it('squeezes the marbles and the axis together when they do not fit', async () => {
    const events = Array.from({ length: 40 }, (_, i) => n(String(i), 0));
    events.push(n('late', 1000));
    const el = await render({ id: 1, lanes: [{ label: 'many', events }] });
    const xs = centres(el);
    expect(Math.max(...xs)).toBeLessThanOrEqual(820);
    const grid = [...el.querySelectorAll('.live__grid')].map((l) => +l.getAttribute('x1')!);
    expect(grid[grid.length - 1]).toBeLessThanOrEqual(820);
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
    expect(el.querySelectorAll('.live__separator')).toHaveLength(1);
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
    expect(host.querySelector('svg')?.getAttribute('viewBox')).toMatch(/^0 0 600 /);
    // Narrow columns keep a shorter label
    expect(host.querySelector('.live__label')?.lastChild?.textContent?.trim()).toMatch(/…$/);
    Object.defineProperty(host, 'clientWidth', { configurable: true, value: 200 });
    notify();
    await fixture.whenStable();
    expect(host.querySelector('svg')?.getAttribute('viewBox')).toMatch(/^0 0 420 /);
    fixture.destroy();
    expect(disconnect).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
