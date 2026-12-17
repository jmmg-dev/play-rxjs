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
import { Icon } from '../shared/icon';
import { TraceChain, TraceEvent, TraceEventType } from './trace';

/** Width drawn before the real one is measured (and on the server). */
const DEFAULT_WIDTH = 820;
/**
 * The drawing takes the width of its box, so on a phone it does not scroll when its marbles
 * fit (when they do not, it gets wider and scrolls). Only a box narrower than this keeps it.
 */
const MIN_WIDTH = 240;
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
/** Width of a character of the time axis (11px monospace). */
const AXIS_CHAR_W = 6.6;
/** Least room between two time labels of the axis (px). */
const LABEL_GAP = 10;
/** The time of a marble, in seconds with one decimal, as the console shows it: 0.0s, 6.5s. */
const timeLabel = (t: number) => `${(t / 1000).toFixed(1)}s`;
const labelWidth = (t: number) => timeLabel(t).length * AXIS_CHAR_W;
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
  /** Milliseconds since the code started. */
  t: number;
  /** An array or an object, for the details. */
  obj?: 'array' | 'object';
  /** The whole value (values and errors), shown in the details of the marble. */
  full: string;
}

/** What the details dialog of a marble shows. */
interface MarbleDetail {
  lane: string;
  type: TraceEventType;
  tone: Tone;
  t: number;
  full: string;
  obj?: 'array' | 'object';
}

/** The tooltip keeps a short value: the details dialog shows it whole. */
const TIP_MAX = 300;
/** A label that fits in `max` characters; its tag (#2, the run) is never cut. */
export function shortLabel(label: string, tag: string | undefined, max: number): string {
  if (label.length <= max) return label;
  if (!tag || tag.length + 3 > max) return `${label.slice(0, max - 1)}…`;
  const name = label.slice(0, label.length - tag.length - 1);
  return `${name.slice(0, max - tag.length - 2)}… ${tag}`;
}
const shorten = (text: string) => (text.length > TIP_MAX ? text.slice(0, TIP_MAX - 1) + '…' : text);
let nextId = 0;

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
  imports: [Icon, TranslatePipe],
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
  private readonly dialog = viewChild<ElementRef<HTMLDialogElement>>('detail');
  /** The marble whose details are open (a value or an error), or null. */
  protected readonly selected = signal<MarbleDetail | null>(null);
  /** Unique per diagram: a page can show several. */
  protected readonly detailId = `marble-detail-${nextId++}`;
  protected readonly timeLabel = timeLabel;
  /** The marble that opened the details gets the focus back when they close. */
  private opener: Element | null = null;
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

  /** Opens the details of a value or an error: its lane, its time and the whole value. */
  protected openDetail(row: Row, m: Mark, event: Event): void {
    event.preventDefault();
    this.opener = event.currentTarget as Element;
    this.selected.set({
      lane: row.label,
      type: m.type,
      tone: m.tone,
      t: m.t,
      full: m.full,
      obj: m.obj,
    });
    const dialog = this.dialog()?.nativeElement;
    if (dialog && !dialog.open) dialog.showModal();
  }

  protected closeDetail(): void {
    this.dialog()?.nativeElement.close();
  }

  /** The dialog closed (the button, Esc or the backdrop). */
  protected onDetailClosed(): void {
    this.selected.set(null);
    (this.opener as HTMLElement | SVGElement | null)?.focus?.();
    this.opener = null;
  }

  /** A click on the backdrop (outside the box) closes the dialog. */
  protected onDetailClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) this.closeDetail();
  }

  /** The kind of value, as the legend names it. */
  protected kindOf(detail: MarbleDetail): string {
    if (detail.type === 'e') return this.i18n.t('ui.marble.error');
    // The legend groups arrays and objects in one colour: the details say which one it is
    const grad = detail.obj === 'array' ? 'array' : 'plainObject';
    const key = { cyan: 'number', pink: 'text', grad, click: 'click' }[detail.tone];
    return this.i18n.t(`ui.marble.${key}`);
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

    // Every column gets its time under it, so it also needs room for that label
    const labelRoom = (a: number, b: number) =>
      (labelWidth(columns[a].t) + labelWidth(columns[b].t)) / 2 + LABEL_GAP;

    // 2. Room for the first and the last column (a pill or a time label can be wide)
    const first = columns[0];
    const last = columns[columns.length - 1];
    const start =
      this.gutter() + 4 + Math.max(H, first?.width ?? H, first ? labelWidth(first.t) : 0) / 2;
    const lastWidth = Math.max(H, last?.width ?? H, last ? labelWidth(last.t) : 0);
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
      /** Columns pushed off their time by one well before them: the scale must grow. */
      const pushes: { gap: number; dt: number }[] = [];
      columns.forEach((column, i) => {
        const ideal = start + column.t * pxPerMs + offset;
        const after = i
          ? centres[i - 1] + (columns[i - 1].width + column.width) / 2 + SPACE
          : ideal;
        // It also clears the time label of the column before
        const clear = i ? centres[i - 1] + labelRoom(i - 1, i) : ideal;
        const centre = Math.max(ideal, after, clear);
        centres.push(centre);
        const dt = i ? column.t - columns[i - 1].t : 0;
        if (centre > ideal + 0.5 && dt >= PUSH_MS) pushes.push({ gap: centre - ideal, dt });
        if (!column.events.some((e) => e.type === 'n')) return;
        // A value pushed off its time stretches the axis from there on, so it stays where the
        // axis says: a burst (values in the same instant), or a neighbour a few ms before
        if (centre > ideal) {
          offset = centre - start - column.t * pxPerMs;
          stretch.push({ t: column.t, offset });
        }
      });
      const offsetAt = (t: number) => {
        let found = 0;
        for (const s of stretch) if (s.t <= t + SAME_MS) found = s.offset;
        return found;
      };
      return { centres, pushes, x: (t: number) => start + t * pxPerMs + offsetAt(t) };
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
        const marbles = (columns[i - 1].width + columns[i].width) / 2 + SPACE;
        const room = Math.max(marbles, labelRoom(i - 1, i)) / dt;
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
    const { centres, x } = placed;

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
      columns: columns.map((column, i) => ({ t: column.t, x: centres[i] })),
    };
  });

  protected readonly rows = computed<Row[]>(() => {
    const { positions } = this.layout();
    const lanes = this.chain().lanes;
    const max = this.maxLabel();
    return lanes.map((lane, i) => ({
      y: TOP + LANE_H * i + LANE_H / 2,
      label: lane.label,
      short: shortLabel(lane.label, lane.tag, max),
      separated: i > 0 && lane.group !== lanes[i - 1].group,
      marks: lane.events.map((e) => ({
        type: e.type,
        icon: e.icon,
        x: positions.get(e) ?? this.gutter(),
        width: widthOf(e),
        v: e.v,
        tone: toneOf(e),
        tip: `${shorten(this.tipText(e))} · ${e.t} ms`,
        t: e.t,
        full: e.full,
        obj: e.obj,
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
  /**
   * The time axis: the time of every column of marbles, right under it, with a guide line
   * across the lanes up to them.
   */
  protected readonly ticks = computed(() => {
    const { timeX, columns } = this.layout();
    if (!columns.length) return [{ x: timeX(0), label: timeLabel(0) }];
    return columns.map((column) => ({ x: column.x, label: timeLabel(column.t) }));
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
