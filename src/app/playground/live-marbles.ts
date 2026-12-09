import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { I18n } from '../core/i18n/i18n.service';
import { TranslatePipe } from '../core/i18n/translate.pipe';
import { TraceChain, TraceEvent, TraceEventType } from './trace';

/** Width drawn before the real one is measured (and on the server). */
const DEFAULT_WIDTH = 820;
/** Narrower than this, the drawing keeps this width and scrolls sideways. */
const MIN_WIDTH = 420;
const RIGHT = 26;
const LANE_H = 50;
const TOP = 12;
const AXIS_H = 22;
/** Height of a marble (and smallest width: a circle). */
const H = 28;
/** Space between two columns of marbles and around the end marks. */
const SPACE = 8;
/** Shortest time span drawn (synchronous code ends at 0 ms). */
const MIN_SPAN = 100;
/**
 * Events this close (ms) and moving down the pipe belong to the same column. A value going
 * through the pipe synchronously can take a few ms on a cold start, so leave some margin.
 */
const SAME_MS = 15;
/** Marbles closer in time than this may be pushed off their time instead of growing the scale. */
const PUSH_MS = 50;
/**
 * Widest the drawing grows (in box widths) to keep marbles a few ms apart at their time. Marbles
 * at least SLOW_MS apart always get the room they need: the drawing grows (and scrolls).
 */
const MAX_WIDTHS = 6;
const SLOW_MS = 100;
/** Least room between two ticks of the time axis (px), so their labels do not overlap. */
const MIN_TICK_GAP = 46;
/** Width of a character of the time axis (11px monospace). */
const AXIS_CHAR_W = 6.6;
/** Possible distances between two ticks of the time axis (ms). */
const STEPS = [100, 200, 250, 500, 1000, 2000, 5000, 10000, 15000, 30000, 60000];
/** Width of a label character (12px monospace) and the room kept for the label column. */
const CHAR_W = 7.3;
const gutterFor = (width: number) => Math.round(Math.min(215, Math.max(130, width * 0.26)));
type Tone = 'pink' | 'cyan' | 'grad' | 'click';

interface Mark {
  type: TraceEventType;
  icon?: 'click';
  x: number;
  width: number;
  v: string;
  tone: Tone;
  tip: string;
}

interface Row {
  y: number;
  label: string;
  short: string;
  marks: Mark[];
  /** Draws a separator above: the lane starts another pipe. */
  separated: boolean;
}

/** Clicks in yellow, numbers in cyan, arrays and objects in lilac, anything else in pink. */
const toneOf = (e: TraceEvent): Tone =>
  e.icon ? 'click' : e.obj ? 'grad' : /^-?\d+(\.\d+)?$/.test(e.v) ? 'cyan' : 'pink';

/** Width of a marble: a circle, or a pill when the text does not fit. */
const widthOf = (e: TraceEvent): number =>
  e.type !== 'n' ? 16 : e.icon ? H : Math.max(H, Math.round(e.v.length * 6.6 + 14));

/** Draws a traced chain: one lane per step (source, then each operator), values over time. */
@Component({
  selector: 'app-live-marbles',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  templateUrl: './live-marbles.html',
  styleUrl: './live-marbles.scss',
})
export class LiveMarbles {
  readonly chain = input.required<TraceChain>();
  /** The code is running: its marbles show as they arrive, the newest ones kept in view. */
  readonly running = input(false);

  private readonly i18n = inject(I18n);

  /**
   * Drawn at the size it is shown (1 unit = 1 px), so text keeps its size in a narrow column
   * instead of shrinking with the whole drawing.
   */
  protected readonly width = signal(DEFAULT_WIDTH);
  /**
   * The real width is known: drawn at its size from then on (scrolling when wider than the box),
   * never scaled down. Before that (on the server) it fills the box.
   */
  protected readonly measured = signal(false);
  protected readonly gutter = computed(() => gutterFor(this.width()));
  /** Wider than the box when the marbles do not fit in it: then it scrolls sideways. */
  protected readonly drawWidth = computed(() => this.layout().width);
  protected readonly lineEnd = computed(() => this.drawWidth() - RIGHT + 10);
  protected readonly h = H;
  /** Longest label that fits in the label column. */
  private readonly maxLabel = computed(() => Math.floor((this.gutter() - 18) / CHAR_W));

  /** Kinds of marks drawn, so the legend only explains those. */
  protected readonly has = computed(() => {
    const events = this.chain().lanes.flatMap((l) => l.events);
    return { click: events.some((e) => e.icon), cancel: events.some((e) => e.type === 'u') };
  });

  private readonly scroller = viewChild<ElementRef<HTMLElement>>('scroller');
  /** The view is at the right end: new marbles keep it there. */
  private atEnd = true;

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    // While the code runs, the newest marbles stay in view (unless the user scrolled back)
    effect(() => {
      const width = this.drawWidth();
      const box = this.scroller()?.nativeElement;
      if (!box || !this.running() || !untracked(() => this.atEnd)) return;
      requestAnimationFrame(() => (box.scrollLeft = width));
    });
    afterNextRender(() => {
      if (typeof ResizeObserver === 'undefined') return;
      // The SVG sits inside an 8px padding on each side
      const measure = () => {
        this.width.set(Math.max(MIN_WIDTH, Math.floor(host.clientWidth - 16)));
        this.measured.set(true);
      };
      const observer = new ResizeObserver(measure);
      observer.observe(host);
      measure();
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  protected onScroll(box: HTMLElement): void {
    this.atEnd = box.scrollLeft + box.clientWidth >= box.scrollWidth - 24;
  }

  /** Time of the last event (ms): when the run ended. */
  private readonly last = computed(() =>
    Math.max(0, ...this.chain().lanes.flatMap((l) => l.events.map((e) => e.t))),
  );
  /** Milliseconds shown across the width: up to the last event, when the run ended. */
  protected readonly span = computed(() => Math.max(MIN_SPAN, this.last()));
  /**
   * Horizontal centre of every event. A value travelling down the pipe in the same instant
   * (1 in the source → 1 after filter → 10 after map) shares a column; a new value from
   * upstream, or a later instant, starts a new one. Columns follow the real time but never
   * overlap, so synchronous values (of(1, 2, 3)) are spread out instead of piled up. When they
   * do not fit in the box, the drawing gets wider (and scrolls) rather than overlapping them.
   */
  private readonly layout = computed(() => {
    const span = this.span();
    /**
     * The whole run took less than the shortest span drawn (synchronous code): one instant, so
     * its values are drawn side by side as a burst at 0 s, not a few px apart for a few ms.
     */
    const oneInstant = !this.running() && this.last() < MIN_SPAN;
    const events = this.chain()
      .lanes.flatMap((lane, li) => lane.events.map((e) => ({ e, li })))
      .sort((a, b) => a.e.seq - b.e.seq);

    // 1. Columns, in order of occurrence
    const columns: { t: number; width: number; events: TraceEvent[] }[] = [];
    let prevLane = Infinity;
    let prevT = -Infinity;
    for (const { e, li } of events) {
      // A cancellation travels up the pipe at the instant of what caused it: same column
      const upward = e.type === 'u';
      if (!columns.length || (li <= prevLane && !upward) || e.t - prevT > SAME_MS)
        columns.push({ t: e.t, width: 0, events: [] });
      const column = columns[columns.length - 1];
      column.events.push(e);
      column.width = Math.max(column.width, widthOf(e));
      prevLane = li;
      prevT = e.t;
    }

    // 2. Room for the first and the last column (a pill can be wide)
    const start = this.gutter() + 4 + Math.max(H, columns[0]?.width ?? H) / 2;
    const lastWidth = Math.max(H, columns[columns.length - 1]?.width ?? H);
    const end = this.width() - RIGHT - 4 - lastWidth / 2;

    /**
     * 3. Their position: at their time, but never over the previous one. The room a burst of
     *    values in the same instant takes stretches the time axis instead of eating time: that
     *    instant is drawn at the last value of the burst, and time goes on from there (so
     *    of('a', 'b', 'c') does not look like it took half a second).
     */
    const place = (pxPerMs: number) => {
      const centres: number[] = [];
      /** Room added to the axis up to each column (only values stretch it). */
      const stretch: { t: number; offset: number }[] = [];
      let offset = 0;
      /** Bursts: where the values of one instant start, when they take more than one column. */
      const bursts: { t: number; x: number; end: number }[] = [];
      /** Columns pushed off their time by one well before them: the scale must grow. */
      const pushes: { gap: number; dt: number }[] = [];
      let instant = { t: 0, x: start, end: start };
      /** First column of the current instant (a cancellation or an end can come before a value). */
      let group = { t: -Infinity, x: start };
      /** The instant (group) the last value belongs to. */
      let instantOf: typeof group | undefined;
      columns.forEach((column, i) => {
        const ideal = start + column.t * pxPerMs + offset;
        const after = i
          ? centres[i - 1] + (columns[i - 1].width + column.width) / 2 + SPACE
          : ideal;
        const centre = Math.max(ideal, after);
        centres.push(centre);
        if (column.t - group.t > SAME_MS) group = { t: column.t, x: centre };
        const dt = i ? column.t - columns[i - 1].t : 0;
        if (centre > ideal + 0.5 && dt >= PUSH_MS) pushes.push({ gap: centre - ideal, dt });
        if (!column.events.some((e) => e.type === 'n')) return;
        // A value pushed off its time stretches the axis from there on, so it stays where the
        // axis says: a burst (values in the same instant), or a neighbour a few ms before
        if (centre > ideal) {
          offset = centre - start - column.t * pxPerMs;
          stretch.push({ t: column.t, offset });
        }
        // An instant is what happens within a few ms of its first event (it never drifts on)
        if (oneInstant || instantOf === group) {
          if (bursts.at(-1) !== instant) bursts.push(instant);
          instant.end = centre;
        } else {
          // Pushed by what happened before it in the same instant: that stretch is marked too
          instant = { t: group.t, x: group.x, end: centre };
          instantOf = group;
          if (centre > group.x + 0.5) bursts.push(instant);
        }
      });
      const offsetAt = (t: number) => {
        let found = 0;
        for (const s of stretch) if (s.t <= t + SAME_MS) found = s.offset;
        return found;
      };
      return { centres, bursts, pushes, x: (t: number) => start + t * pxPerMs + offsetAt(t) };
    };
    // The scale that fits it all: the stretched room leaves less width for the time
    let pxPerMs = oneInstant ? 0 : (end - start) / span;
    let placed = place(pxPerMs);
    for (let i = 0; i < 6; i++) {
      const over = placed.x(span) - end;
      if (over <= 0.5 || pxPerMs <= 0) break;
      pxPerMs = Math.max(0, pxPerMs - over / span);
      placed = place(pxPerMs);
    }
    // Wide marbles (or a burst) would push the ones after them off their time: the time scale
    // grows instead, so each one stays where the axis says and the ticks keep an even
    // distance (the drawing then scrolls). Marbles only a few ms apart are left to be pushed,
    // and for them the scale never grows past a few box widths: there, pushing stretches the axis.
    if (!oneInstant) {
      let need = pxPerMs;
      let slow = pxPerMs;
      for (let i = 1; i < columns.length; i++) {
        const dt = columns[i].t - columns[i - 1].t;
        if (dt < PUSH_MS) continue;
        const room = ((columns[i - 1].width + columns[i].width) / 2 + SPACE) / dt;
        need = Math.max(need, room);
        if (dt >= SLOW_MS) slow = Math.max(slow, room);
      }
      const most = Math.max(slow, (MAX_WIDTHS * (end - start)) / span);
      let scale = Math.min(most, need);
      placed = place(scale);
      for (let i = 0; i < 10 && scale < most; i++) {
        const grow = Math.max(0, ...placed.pushes.map((p) => p.gap / p.dt));
        if (grow < 0.001) break;
        scale = Math.min(most, scale + grow);
        placed = place(scale);
      }
    }
    const { centres, bursts, x } = placed;

    // 4. Still too many columns for the box: the drawing gets wider than it
    const lastCentre = Math.max(centres[centres.length - 1] ?? start, x(span));
    const positions = new Map<TraceEvent, number>();
    columns.forEach((column, i) => {
      for (const e of column.events) positions.set(e, centres[i]);
    });
    return {
      positions,
      width: this.width() + Math.max(0, Math.ceil(lastCentre - end)),
      timeX: x,
      bursts,
    };
  });

  protected readonly rows = computed<Row[]>(() => {
    const { positions } = this.layout();
    const lanes = this.chain().lanes;
    const max = this.maxLabel();
    return lanes.map((lane, i) => ({
      y: TOP + LANE_H * i + LANE_H / 2,
      label: lane.label,
      short: lane.label.length > max ? `${lane.label.slice(0, max - 1)}…` : lane.label,
      separated: i > 0 && lane.group !== lanes[i - 1].group,
      marks: lane.events.map((e) => ({
        type: e.type,
        icon: e.icon,
        x: positions.get(e) ?? this.gutter(),
        width: widthOf(e),
        v: e.v,
        tone: toneOf(e),
        tip: `${this.tipText(e)} · ${e.t} ms`,
      })),
    }));
  });

  private tipText(e: TraceEvent): string {
    if (e.type === 'c') return this.i18n.t('ui.marble.complete');
    if (e.type === 'u') return this.i18n.t('ui.marble.cancel');
    return e.full;
  }

  protected readonly axisY = computed(() => TOP + LANE_H * this.chain().lanes.length + 4);
  protected readonly height = computed(() => this.axisY() + AXIS_H);
  /** Marks of the time axis, with a guide line across the lanes so each marble can be read. */
  protected readonly ticks = computed(() => {
    const span = this.span();
    const { timeX, bursts } = this.layout();
    // Round steps far enough apart to read their labels
    const pxPerMs = (timeX(span) - timeX(0)) / span;
    const step = STEPS.find((s) => span / s <= 8 && s * pxPerMs >= MIN_TICK_GAP) ?? STEPS.at(-1)!;
    const ticks: { x: number; label: string }[] = [];
    // Round ticks, then the real end (the time the last value or completion happened)
    for (let t = 0; t < span - step / 2; t += step)
      ticks.push({ x: timeX(t), label: `${+(t / 1000).toFixed(2)} s` });
    // Synchronous code ends at once: no end mark beyond 0 s
    if (this.last() >= MIN_SPAN)
      ticks.push({
        x: timeX(span),
        label: `${+(span / 1000).toFixed(1)} s`,
      });
    // A burst of values in one instant: that time at its start and at its end ("0 s … 0 s"),
    // so it reads as a single instant; round ticks inside or too close are dropped
    // Always where the run starts, even when it all happened at once with no value to show
    if (!ticks.length) ticks.push({ x: timeX(0), label: '0 s' });
    for (const burst of bursts) {
      const until = burst.end;
      const label = `${+(burst.t / 1000).toFixed(1)} s`;
      // Too narrow for two labels (they would touch): one, in its middle
      if (until - burst.x < label.length * AXIS_CHAR_W + 8) {
        const mid = (burst.x + until) / 2;
        const kept = ticks.filter((tick) => Math.abs(tick.x - mid) >= MIN_TICK_GAP);
        ticks.length = 0;
        ticks.push(...kept, { x: mid, label });
        continue;
      }
      const kept = ticks.filter(
        (tick) => tick.x <= burst.x - MIN_TICK_GAP || tick.x >= until + MIN_TICK_GAP,
      );
      ticks.length = 0;
      ticks.push(...kept, { x: burst.x, label }, { x: until, label });
    }
    return ticks.sort((a, b) => a.x - b.x);
  });
  protected readonly gridTop = TOP;

  /** What the diagram shows, for screen readers. */
  protected readonly summary = computed(() =>
    this.chain()
      .lanes.map((lane) => {
        const values = lane.events.filter((e) => e.type === 'n').length;
        const parts = [
          this.i18n.t(
            values === 1
              ? 'playgroundPage.marbles.laneSummaryOne'
              : 'playgroundPage.marbles.laneSummary',
            { label: lane.label, count: values },
          ),
        ];
        if (lane.events.some((e) => e.type === 'e'))
          parts.push(this.i18n.t('ui.marble.error').toLowerCase());
        if (lane.events.some((e) => e.type === 'c'))
          parts.push(this.i18n.t('ui.marble.complete').toLowerCase());
        if (lane.events.some((e) => e.type === 'u'))
          parts.push(this.i18n.t('ui.marble.cancel').toLowerCase());
        return parts.join(', ');
      })
      .join('; '),
  );
}
