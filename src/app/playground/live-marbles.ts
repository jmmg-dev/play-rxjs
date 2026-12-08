import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
} from '@angular/core';
import { I18n } from '../core/i18n/i18n.service';
import { TranslatePipe } from '../core/i18n/translate.pipe';
import { TraceChain, TraceEvent, TraceEventType } from './trace';

/** Width drawn before the real one is measured (and on the server). */
const DEFAULT_WIDTH = 820;
/** Narrower than this, the drawing is scaled down instead of squeezed. */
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
/** Possible distances between two ticks of the time axis (ms). */
const STEPS = [100, 200, 250, 500, 1000, 2000, 5000, 10000, 15000, 30000, 60000];
/** Width of a label character (12px monospace) and the room kept for the label column. */
const CHAR_W = 7.3;
const gutterFor = (width: number) => Math.round(Math.min(215, Math.max(130, width * 0.26)));

type Tone = 'pink' | 'cyan' | 'grad';

interface Mark {
  type: TraceEventType;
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

/** Numbers in cyan, arrays and objects in lilac, anything else (text…) in pink. */
const toneOf = (v: string): Tone =>
  /^-?\d+(\.\d+)?$/.test(v) ? 'cyan' : /^[[{]/.test(v) ? 'grad' : 'pink';

/** Width of a marble: a circle, or a pill when the text does not fit. */
const widthOf = (e: TraceEvent): number =>
  e.type === 'n' ? Math.max(H, Math.round(e.v.length * 6.6 + 14)) : 16;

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

  private readonly i18n = inject(I18n);

  /**
   * Drawn at the size it is shown (1 unit = 1 px), so text keeps its size in a narrow column
   * instead of shrinking with the whole drawing.
   */
  protected readonly width = signal(DEFAULT_WIDTH);
  protected readonly gutter = computed(() => gutterFor(this.width()));
  protected readonly lineEnd = computed(() => this.width() - RIGHT + 10);
  protected readonly h = H;
  /** Longest label that fits in the label column. */
  private readonly maxLabel = computed(() => Math.floor((this.gutter() - 18) / CHAR_W));

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      if (typeof ResizeObserver === 'undefined') return;
      // The SVG sits inside an 8px padding on each side
      const measure = () => this.width.set(Math.max(MIN_WIDTH, Math.floor(host.clientWidth - 16)));
      const observer = new ResizeObserver(measure);
      observer.observe(host);
      measure();
      destroyRef.onDestroy(() => observer.disconnect());
    });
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
   * overlap, so synchronous values (of(1, 2, 3)) are spread out instead of piled up.
   */
  private readonly layout = computed(() => {
    const span = this.span();
    const events = this.chain()
      .lanes.flatMap((lane, li) => lane.events.map((e) => ({ e, li })))
      .sort((a, b) => a.e.seq - b.e.seq);

    // 1. Columns, in order of occurrence
    const columns: { t: number; width: number; events: TraceEvent[] }[] = [];
    let prevLane = Infinity;
    let prevT = -Infinity;
    for (const { e, li } of events) {
      if (!columns.length || li <= prevLane || e.t - prevT > SAME_MS)
        columns.push({ t: e.t, width: 0, events: [] });
      const column = columns[columns.length - 1];
      column.events.push(e);
      column.width = Math.max(column.width, widthOf(e));
      prevLane = li;
      prevT = e.t;
    }

    // 2. Time scale: leave room for the first and the last column (a pill can be wide)
    const start = this.gutter() + 4 + Math.max(H, columns[0]?.width ?? H) / 2;
    const lastWidth = Math.max(H, columns[columns.length - 1]?.width ?? H);
    const end = this.width() - RIGHT - 4 - lastWidth / 2;
    const x = (t: number) => start + (t / span) * (end - start);

    // 3. Their position: at their time, but never over the previous one
    const centres: number[] = [];
    columns.forEach((column, i) => {
      const ideal = x(column.t);
      const after = i ? centres[i - 1] + (columns[i - 1].width + column.width) / 2 + SPACE : ideal;
      centres.push(Math.max(ideal, after));
    });

    // 4. Too many columns for the width: squeeze them, and the time axis with them
    const lastCentre = centres[centres.length - 1] ?? start;
    const scale = lastCentre > end ? (end - start) / (lastCentre - start) : 1;
    const squeeze = (cx: number) => start + (cx - start) * scale;
    const positions = new Map<TraceEvent, number>();
    columns.forEach((column, i) => {
      for (const e of column.events) positions.set(e, squeeze(centres[i]));
    });
    return { positions, timeX: (t: number) => squeeze(x(t)) };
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
        x: positions.get(e) ?? this.gutter(),
        width: widthOf(e),
        v: e.v,
        tone: toneOf(e.v),
        tip: `${e.type === 'c' ? this.i18n.t('ui.marble.complete') : e.full} · ${e.t} ms`,
      })),
    }));
  });

  protected readonly axisY = computed(() => TOP + LANE_H * this.chain().lanes.length + 4);
  protected readonly height = computed(() => this.axisY() + AXIS_H);
  /** Marks of the time axis, with a guide line across the lanes so each marble can be read. */
  protected readonly ticks = computed(() => {
    const span = this.span();
    const { timeX } = this.layout();
    const step = STEPS.find((s) => span / s <= 8) ?? 60000;
    const ticks: { x: number; label: string }[] = [];
    // Round ticks, then the real end (the time the last value or completion happened)
    for (let t = 0; t < span - step / 2; t += step)
      ticks.push({ x: timeX(t), label: `${+(t / 1000).toFixed(2)} s` });
    // Synchronous code ends at once: no end mark beyond 0 s
    if (this.last() >= MIN_SPAN)
      ticks.push({
        x: timeX(span),
        label: `${+(span / 1000).toFixed(span < 10000 ? 1 : 0)} s`,
      });
    return ticks;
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
        return parts.join(', ');
      })
      .join('; '),
  );
}
