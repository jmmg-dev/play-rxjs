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
      // The cross sits in the button that opens its details: it holds its place and its tooltip
      const hit = path.closest('.live__hit') ?? path;
      add(hit, 'e', left(hit), Number(y) + 8);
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

/** The label of a time, as the console shows it: seconds with one decimal (0.0s, 19.6s). */
export const timeLabel = (t: number) => `${(t / 1000).toFixed(1)}s`;

/** Width of a label of the time axis (11px monospace). */
const labelWidth = (label: string) => label.length * 6.6;

/**
 * Each mark has its time right under it: a label at its very x, with its time to a tenth of a
 * second. Marks in one column (a value going down the pipe in the same instant) share it, and
 * it names the first of them, so a later one of the column may be a few ms off. And every label
 * is under something.
 */
export function expectAtTheirTime(diagram: Diagram, where = ''): void {
  const marks = diagram.lanes.flatMap((lane) => lane.marks.map((m) => ({ lane: lane.label, m })));
  for (const tick of diagram.ticks)
    expect(tick.label, `${where} axis label "${tick.label}"`).toMatch(/^\d+\.\ds$/);
  if (!marks.length) return;
  for (const { lane, m } of marks) {
    const what = `${where} ${lane}: ${m.full || m.type} at ${m.t} ms`;
    const under = diagram.ticks.filter((tick) => Math.abs(tick.x - m.x) < 0.5);
    expect(under.length, `${what} has its time under it`).toBe(1);
    expect(
      Math.abs(parseFloat(under[0].label) * 1000 - m.t),
      `${what} reads "${under[0].label}"`,
    ).toBeLessThanOrEqual(65);
  }
  for (const tick of diagram.ticks)
    expect(
      marks.some(({ m }) => Math.abs(tick.x - m.x) < 0.5),
      `${where} the label "${tick.label}" at ${tick.x} is under a mark`,
    ).toBe(true);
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
 * - each mark has its time right under it;
 * - the axis ends when the last thing happened.
 */
/**
 * A marble shows the value itself: a number or a text whole (only a huge one is cut, with an
 * ellipsis). An array or an object shows the items or fields that fit whole in 12 characters
 * ([0, 1, 2, 3, …], {name: 'John', …}), or is just marked as one ([…], {…}): never a summary like [2], which would
 * read as an array with a 2 in it. What they hold is in the tooltip, whole. A text of only
 * spaces goes in quotes.
 */
export function expectRealValues(diagram: Diagram, where = ''): void {
  for (const lane of diagram.lanes)
    for (const m of lane.marks.filter((mark) => mark.type === 'n' && mark.text)) {
      // Events show what they carry (the key, what was typed), errors their name
      if (/^\[\w*Event \w+\]$/.test(m.full) || /^\w*Error: /.test(m.full)) continue;
      const whole = m.full.replace(/\s*\n\s*/g, ' ').trim();
      const what = `${where} ${lane.label}: the marble of ${whole.slice(0, 80)} reads "${m.text}"`;
      if (m.obj) expectShortened(m.text, whole, what);
      // A text of only spaces is shown in quotes, so its marble does not look empty
      else if (!whole) expect(m.text, what).toBe("'" + m.full + "'");
      else if (m.text.endsWith('…') && whole.length > 60)
        expect(whole.startsWith(m.text.slice(0, -1)), what).toBe(true);
      else expect(m.text, what).toBe(whole);
    }
}

/** The marble of an array or an object reads as the start of its whole value. */
function expectShortened(text: string, whole: string, what: string): void {
  if (text === '[…]' || text === '{…}') return;
  // An instance shows no class name in its marble: Notification { kind: 'N' } → {kind: 'N', …}
  whole = whole.replace(/^\w+ (?=[[{])/, '');
  expect(text[0], what).toBe(whole[0]);
  // What the marble holds, without its brackets and the ellipsis that ends a cut one
  // (an array or an object inside is only marked as such: compared up to there)
  const start = text
    .slice(1, -1)
    .replace(/(, )?…$/, '')
    .split(/[[{]…[\]}]/)[0];
  const inside = whole.replace(/^[[{] ?/, '').replace(/ ?[\]}]$/, '');
  expect(inside.startsWith(start), what).toBe(true);
}

export function expectSoundDiagram(diagram: Diagram, where = ''): void {
  expectRealValues(diagram, where);
  // Each run of a pipe is drawn in a row of its own: a row ends once at most
  for (const lane of diagram.lanes)
    expect(
      lane.marks.filter((m) => m.type === 'c' || m.type === 'e').length,
      `${where} ${lane.label}: ends more than once`,
    ).toBeLessThanOrEqual(1);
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
