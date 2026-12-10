import { Locator, Page } from '@playwright/test';
import { expect } from './fixtures';

/**
 * Reading the live marble diagrams and the console, and the rules every diagram must follow,
 * whatever code drew it. Each rule comes from a bug found on the way.
 */

export interface Mark {
  type: 'n' | 'c' | 'e' | 'u';
  full: string;
  /** The text drawn inside the marble ('' for an icon or an end). */
  text: string;
  /** Drawn as an array or an object (its own colour). */
  obj: boolean;
  t: number;
  x: number;
  /** Drawn width (marbles only). */
  width: number;
}
export interface Diagram {
  lanes: { label: string; marks: Mark[] }[];
  ticks: { x: number; label: string }[];
}
export interface LogLine {
  text: string;
  t: number;
  error: boolean;
}

/** Reads one diagram from its SVG: lanes, marks and time axis. */
export const readMarbles = (diagram: Locator): Promise<Diagram> =>
  diagram.evaluate((host) => {
    const num = (el: Element, name: string) => Number(el.getAttribute(name));
    const lanes = [...host.querySelectorAll('.live__label')].map((label) => ({
      label: label.querySelector('title')?.textContent ?? '',
      y: num(label, 'y') - 4,
      marks: [] as {
        type: string;
        full: string;
        text: string;
        obj: boolean;
        t: number;
        x: number;
        width: number;
      }[],
    }));
    const add = (el: Element, type: string, x: number, y: number, width = 0) => {
      const tip = el.querySelector('title')?.textContent ?? '';
      const [, full, t] = /^([\s\S]*) · (\d+) ms$/.exec(tip) ?? ['', '', 'NaN'];
      const lane = lanes.reduce((a, b) => (Math.abs(b.y - y) < Math.abs(a.y - y) ? b : a));
      const text =
        type === 'n' ? (el.querySelector(':scope > text')?.textContent?.trim() ?? '') : '';
      const obj = el.classList.contains('live__marble--grad');
      lane.marks.push({ type, full, text, obj, t: Number(t), x, width });
    };
    // Marks and ticks are placed with a transform (so a new scale glides): where they end up
    const left = (el: Element) =>
      Number(/translateX\((-?[\d.]+)px\)/.exec((el as SVGElement).style.transform)?.[1]);
    for (const g of host.querySelectorAll('.live__marble')) {
      const rect = g.querySelector('rect')!;
      add(g, 'n', left(g), num(rect, 'y') + num(rect, 'height') / 2, num(rect, 'width'));
    }
    for (const line of host.querySelectorAll('line.live__end'))
      add(
        line,
        line.classList.contains('live__end--cancel') ? 'u' : 'c',
        left(line),
        num(line, 'y1') + 13,
      );
    for (const path of host.querySelectorAll('path.live__end--error')) {
      const [, y] = /^M-?[\d.]+ (-?[\d.]+)/.exec(path.getAttribute('d') ?? '') ?? [];
      add(path, 'e', left(path), Number(y) + 8);
    }
    for (const lane of lanes) lane.marks.sort((a, b) => a.x - b.x);
    const ticks = [...host.querySelectorAll('.live__axis')].map((text) => ({
      x: left(text),
      label: text.textContent?.trim() ?? '',
    }));
    return { lanes: lanes.map(({ label, marks }) => ({ label, marks })), ticks } as Diagram;
  });

/** Reads the first diagram (the main one). */
export const readDiagram = (page: Page, selector = 'app-live-marbles'): Promise<Diagram> =>
  readMarbles(page.locator(selector).first());

/** Console lines: their text, their time in ms (shown with a tenth of a second), errors. */
export const readConsole = (page: Page): Promise<LogLine[]> =>
  page.locator('.log').evaluateAll((items) =>
    items.map((li) => ({
      text: li.querySelector('.log__text')?.textContent ?? '',
      t: parseFloat(li.querySelector('.log__time')?.textContent ?? '') * 1000,
      error: li.classList.contains('log--error'),
    })),
  );

/**
 * Presses Run until the code really starts: a click while the page is still hydrating can be
 * lost, as it would for a visitor who clicks too soon (and then clicks again).
 */
export async function pressRun(page: Page, run: Locator): Promise<void> {
  await expect(async () => {
    await run.click();
    await expect(page.getByText(/^(running|completed)$/).first()).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 20_000 });
}

/** The run ended by itself. */
export const expectFinished = (page: Page) =>
  expect(page.getByText('completed', { exact: true })).toBeVisible({ timeout: 20_000 });

/**
 * Where the axis puts a time: a straight line through two of its round ticks. The two ticks
 * around a burst of values in one instant ("0 s … 0 s") mark the burst, not the scale.
 */
export function timeToX(ticks: Diagram['ticks']): (t: number) => number {
  const once = ticks.filter((tick) => ticks.filter((t) => t.label === tick.label).length === 1);
  const [a, b] = once;
  const ta = parseFloat(a.label) * 1000;
  const tb = parseFloat(b.label) * 1000;
  return (t) => a.x + ((t - ta) * (b.x - a.x)) / (tb - ta);
}

/** Width of a label of the time axis (11px monospace). */
const labelWidth = (label: string) => label.length * 6.6;

/**
 * Each marble sits where the axis puts its time. The axis is stretched where values were
 * pushed apart, so a time is read between its two neighbouring ticks. A burst of values in
 * one instant is drawn side by side, with the time of that instant under it.
 */
export function expectAtTheirTime(diagram: Diagram, where = ''): void {
  const events = diagram.lanes.flatMap((lane) => lane.marks);
  const lastT = Math.max(0, ...events.map((m) => m.t));
  // The last tick is the end of the run, its label rounded to a tenth: its real time is that end
  const ticks = diagram.ticks.map((tick, i, all) => ({
    ...tick,
    t:
      i === all.length - 1 && Math.abs(parseFloat(tick.label) * 1000 - lastT) <= 50
        ? lastT
        : parseFloat(tick.label) * 1000,
  }));
  if (!ticks.length) return;
  const x = (t: number) => {
    const before = ticks.filter((tick) => tick.t <= t).at(-1) ?? ticks[0];
    const after = ticks.find((tick) => tick.t > t);
    if (!after || after.t === before.t) return before.x;
    return before.x + ((t - before.t) * (after.x - before.x)) / (after.t - before.t);
  };
  /**
   * The axis grows only by steps (where a value was pushed apart), never shrinks: between
   * two ticks a time is at least the base scale after the first one and at least that before
   * the next one. A step between them (a value after it pushed apart) moves the next tick on,
   * not what came before the step, so a straight line between the ticks would expect it later.
   * With no step between them, both ends meet on that straight line.
   */
  // The base scale: two values one after the other are that far apart, or more if the second
  // was pushed (a stretch). Ticks would not tell: their labels are rounded
  const columns = [...new Map(events.filter((m) => m.type === 'n').map((m) => [m.t, m.x]))]
    .map(([t, x]) => ({ t, x }))
    .sort((a, b) => a.t - b.t);
  const slopes = columns
    .slice(1)
    .map((b, i) => ({ a: columns[i], b }))
    .filter(({ a, b }) => b.t - a.t >= 20)
    .map(({ a, b }) => (b.x - a.x) / (b.t - a.t));
  const base = slopes.length ? Math.min(...slopes) : undefined;
  const between = (t: number): [number, number] => {
    const before = ticks.filter((tick) => tick.t <= t).at(-1) ?? ticks[0];
    const after = ticks.find((tick) => tick.t > t);
    if (base === undefined || !after || after.t === before.t) return [x(t), x(t)];
    const from = before.x + (t - before.t) * base;
    const to = after.x - (after.t - t) * base;
    return [Math.min(from, to), Math.max(from, to)];
  };
  const values = events.filter((m) => m.type === 'n');
  // A run shorter than 100 ms is one instant: all its values are one burst at 0 s
  const instant = lastT < 100;
  /**
   * Instants: what happened within a few ms. When something in one pushed its value aside
   * (other values, or a cancellation going first), the instant is drawn wide, from its first
   * mark to its last value, with its time under it.
   */
  const groups: Mark[][] = [];
  [...events]
    .sort((m, n) => m.t - n.t)
    .forEach((m) => {
      const group = groups.at(-1);
      if (group && (instant || m.t - group[0].t <= 15)) group.push(m);
      else groups.push([m]);
    });
  const bursts = groups
    .filter((group) => group.some((m) => m.type === 'n'))
    .map((group) => ({
      t: group[0].t,
      marks: group,
      from: Math.min(...group.map((m) => m.x)),
      to: Math.max(...group.filter((m) => m.type === 'n').map((m) => m.x)),
    }))
    .filter((burst) => burst.to - burst.from > 1);
  const burstOf = (m: Mark) => bursts.find((burst) => burst.marks.includes(m));
  /**
   * Something else happened a few ms before or after (another value, an end, a cancellation
   * that goes first): one of them is pushed a marble aside so they do not overlap.
   */
  const neighbours = (m: Mark) =>
    events.filter((e) => e !== m && e.t !== m.t && Math.abs(m.t - e.t) <= 60);
  /**
   * A wide pill shortly before (under 100 ms, where the scale stops growing for it) can push
   * the next marble aside, half its width at most.
   */
  const pushedBy = (m: Mark) =>
    Math.max(
      0,
      ...events
        .filter((e) => e.type === 'n' && m.t - e.t > 60 && m.t - e.t < 100)
        .map((e) => e.width / 2),
    );
  /**
   * How far from its time a mark may be: a little, plus the room each neighbour takes (a
   * marble, or a wide pill: the two cannot both be at their time).
   */
  const slack = (m: Mark) =>
    12 +
    neighbours(m).reduce((sum, e) => sum + Math.max(36, (e.width + m.width) / 2 + 8), 0) +
    pushedBy(m);
  for (const burst of bursts) {
    const label = ticks.filter(
      (tick) =>
        Math.abs(tick.t - burst.t) <= 100 && tick.x > burst.from - 3 && tick.x < burst.to + 3,
    );
    expect(label.length, `${where} a tick under the instant at ${burst.t} ms`).toBeGreaterThan(0);
  }
  // An end is drawn just after the marble of its instant: half that marble and a gap away,
  // and one more gap for each end of that instant before it (a completion, then a cancellation
  // going up the pipe)
  const after = Math.max(28, ...values.map((m) => m.width)) / 2 + 24 * 3;
  for (const lane of diagram.lanes)
    for (const m of lane.marks) {
      const what = `${where} ${lane.label}: ${m.full} at ${m.t} ms`;
      const burst = burstOf(m);
      if (burst) {
        // In its instant, or an end of that instant just after its last value
        expect(m.x, what).toBeGreaterThan(burst.from - 3);
        expect(m.x, what).toBeLessThan(burst.to + (m.type === 'n' ? 3 : after));
      } else if (m.type === 'n') {
        const [from, to] = between(m.t);
        const off = m.x < from ? from - m.x : m.x > to ? m.x - to : 0;
        expect(off, what).toBeLessThan(slack(m));
      } else {
        // An end in the same instant as a value is drawn just after that marble, never before
        const offset = m.x - x(m.t);
        expect(offset, what).toBeGreaterThan(-slack(m));
        expect(offset, what).toBeLessThan(after);
      }
    }
}

/** No marble is drawn over another one of its lane. */
export function expectNoOverlap(diagram: Diagram, where = ''): void {
  for (const lane of diagram.lanes) {
    const marbles = lane.marks.filter((m) => m.type === 'n');
    for (let i = 1; i < marbles.length; i++) {
      const [a, b] = [marbles[i - 1], marbles[i]];
      const gap = b.x - a.x - (a.width + b.width) / 2;
      expect(gap, `${where} ${lane.label}: "${a.full}" and "${b.full}"`).toBeGreaterThan(-0.5);
    }
  }
}

/**
 * The rules of every diagram, whatever code drew it:
 * - in each lane, left to right is earlier to later (never a marble before an older one);
 * - no marble over another one of its lane;
 * - the axis reads left to right, and its labels never overlap;
 * - each marble where the axis says its time is (bursts: between the ticks of their instant);
 * - the axis ends when the last thing happened.
 */
/**
 * A marble shows the value itself: a number or a text whole (only a huge one is cut, with an
 * ellipsis). An array is only marked as one, [ … ], and an object (an observable too) as { … }:
 * never a summary like [2], which would read as an array with a 2 in it. What they hold is in
 * the tooltip, whole.
 */
export function expectRealValues(diagram: Diagram, where = ''): void {
  for (const lane of diagram.lanes)
    for (const m of lane.marks.filter((mark) => mark.type === 'n' && mark.text)) {
      // Events show what they carry (the key, what was typed), errors their name
      if (/^\[\w*Event \w+\]$/.test(m.full) || /^\w*Error: /.test(m.full)) continue;
      const whole = m.full.replace(/\s*\n\s*/g, ' ').trim();
      const what = `${where} ${lane.label}: the marble of ${whole.slice(0, 80)} reads "${m.text}"`;
      if (m.obj) expect(m.text, what).toBe(whole.startsWith('[') ? '[…]' : '{…}');
      else if (m.text.endsWith('…') && whole.length > 60)
        expect(whole.startsWith(m.text.slice(0, -1)), what).toBe(true);
      else expect(m.text, what).toBe(whole);
    }
}

export function expectSoundDiagram(diagram: Diagram, where = ''): void {
  expectRealValues(diagram, where);
  for (const lane of diagram.lanes)
    for (let i = 1; i < lane.marks.length; i++) {
      const [a, b] = [lane.marks[i - 1], lane.marks[i]];
      expect(
        b.t,
        `${where} ${lane.label}: "${b.full || b.type}" (${b.t} ms) drawn after "${a.full || a.type}" (${a.t} ms)`,
      ).toBeGreaterThanOrEqual(a.t - 15);
    }
  expectNoOverlap(diagram, where);

  const ticks = diagram.ticks;
  for (let i = 1; i < ticks.length; i++) {
    const [a, b] = [ticks[i - 1], ticks[i]];
    const what = `${where} axis: "${a.label}" and "${b.label}"`;
    expect(b.x, what).toBeGreaterThan(a.x);
    expect(parseFloat(b.label), what).toBeGreaterThanOrEqual(parseFloat(a.label));
    // Labels are centred on their tick: they must not touch
    expect(b.x - a.x, `${what} overlap`).toBeGreaterThanOrEqual(
      (labelWidth(a.label) + labelWidth(b.label)) / 2,
    );
  }

  expectAtTheirTime(diagram, where);

  const events = diagram.lanes.flatMap((l) => l.marks);
  const last = Math.max(...events.map((m) => m.t));
  // Labels are rounded to a tenth, and a last instant (a response, then its value and its end)
  // is named by its first event: within a few ms of the last one
  if (events.length && last >= 100)
    expect(
      Math.abs(parseFloat(ticks.at(-1)?.label ?? '') * 1000 - last),
      `${where} the axis ends at the last event (${last} ms), not at ${ticks.at(-1)?.label}`,
    ).toBeLessThanOrEqual(65);
}

/**
 * The console and the marbles tell the same story in time: whatever the code prints happens
 * when something is drawn (a value, an end, an error or a cancellation), give or take the
 * tenth of a second the console shows. Catches marbles cut short, late or early.
 */
export function expectConsoleInTime(logs: LogLine[], diagrams: Diagram[], where = ''): void {
  const times = diagrams.flatMap((d) => d.lanes.flatMap((l) => l.marks.map((m) => m.t)));
  if (!times.length) return;
  // What the code prints while it sets things up, before anything happens, has no marble
  const first = Math.min(...times);
  for (let i = 1; i < logs.length; i++)
    expect(logs[i].t, `${where} console in order: "${logs[i].text}"`).toBeGreaterThanOrEqual(
      logs[i - 1].t,
    );
  for (const log of logs.filter((l) => l.t > first + 150)) {
    const near = times.some((t) => Math.abs(t - log.t) <= 150);
    expect(near, `${where} "${log.text}" printed at ${log.t} ms: no marble then`).toBe(true);
  }
}

/** The code ran as written: no mistake of the runtime (not an error the example throws). */
export function expectNoRuntimeError(logs: LogLine[], where = ''): void {
  const broken = logs.filter(
    (l) =>
      l.error &&
      /TypeError|ReferenceError|SyntaxError|is not a function|is not defined|Cannot read/.test(
        l.text,
      ),
  );
  expect(
    broken.map((l) => l.text),
    `${where} runtime errors`,
  ).toEqual([]);
}
