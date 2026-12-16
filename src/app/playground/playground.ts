import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  Injector,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { UiControl } from '../content/model';
import { I18n } from '../core/i18n/i18n.service';
import { TranslatePipe } from '../core/i18n/translate.pipe';
import { Icon } from '../shared/icon';
import { highlightLines } from './highlight';
import type { EditorHandle } from './editor';
import { BoxStyle, ControlEvent, LogLevel, Sandbox } from './sandbox';
import type { TraceItem } from './trace';

interface LogEntry {
  id: number;
  level: LogLevel;
  text: string;
  time: string;
}

const MAX_LOGS = 300;

@Component({
  selector: 'app-playground',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, TranslatePipe],
  templateUrl: './playground.html',
  styleUrl: './playground.scss',
})
export class Playground {
  readonly code = input.required<string>();
  readonly ui = input<UiControl[]>([]);
  readonly name = input.required<string>();
  /**
   * The name is not an RxJS API (a concept, a subject or a real case): on a narrow screen it is
   * shown as separate words (observable observer subscription), never as a name that does not exist.
   */
  readonly plainName = input(false);
  /** The words of the name (distinct|Until|Key|Changed): on a narrow screen it wraps between them. */
  protected readonly nameParts = computed(() => this.name().split(/(?=[A-Z])/));
  /** HTML that explains what the example does, shown in a collapsible panel. */
  readonly info = input('');
  /** Emits the code every time the user edits it. */
  readonly codeChange = output<string>();
  /** Records what flows through each pipe() step, for live marble diagrams. */
  readonly trace = input(false);
  /** A new run (or a reset) starts: previous trace data no longer applies. */
  readonly traceReset = output<void>();
  /** Trace data reported by the running code (only with `trace`). */
  readonly traceData = output<TraceItem[]>();
  /** The run is over: true when it ended by itself, false when it was stopped or failed. */
  readonly runEnd = output<boolean>();
  /** Reset: back to the original example, as if it had never run. */
  readonly cleared = output<void>();
  /** Runs the code as soon as the page loads: its console and its marbles show without a click. */
  readonly autoRun = input(false);

  private readonly i18n = inject(I18n);
  private readonly injector = inject(Injector);
  private readonly cmHost = viewChild.required<ElementRef<HTMLElement>>('cmHost');
  private readonly frameHost = viewChild.required<ElementRef<HTMLElement>>('frameHost');
  private readonly consoleList = viewChild<ElementRef<HTMLElement>>('consoleList');

  protected readonly lines = computed(() => highlightLines(this.code()));
  protected readonly current = signal<string | null>(null);
  protected readonly modified = computed(
    () => this.current() !== null && this.current() !== this.code(),
  );
  protected readonly running = signal(false);
  /** The last run ended on its own: nothing is left pending. */
  protected readonly finished = signal(false);
  protected readonly editorReady = signal(false);
  protected readonly logs = signal<LogEntry[]>([]);
  /** Where the code moved each box (animationFrames…), by id. */
  protected readonly boxes = signal<Record<string, BoxStyle>>({});
  /** Time since the code started, shown under its controls (mm:ss). */
  protected readonly clock = signal('00:00');
  /** The code uses the helpers the sandbox provides (userService): said under its controls. */
  protected readonly helpers = signal(false);
  protected readonly infoOpen = signal(false);

  private editor?: EditorHandle;
  private editorLoading?: Promise<void>;
  private sandbox?: Sandbox;
  private startedAt = 0;
  private logId = 0;
  private destroyed = false;
  private clockTimer?: ReturnType<typeof setInterval>;

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      this.sandbox = new Sandbox(this.frameHost().nativeElement, {
        onLog: (level, text, t) => this.push(level, text, t),
        onBox: (id, style) => this.boxes.update((boxes) => ({ ...boxes, [id]: style })),
        // Count from the moment the code runs, not from the click (compiling and loading the
        // sandbox take a while), so console times match the code and the marbles
        onStart: () => (this.startedAt = performance.now()),
        onTrace: (items) => this.traceData.emit(items),
        // Nothing left to wait for (no timers, requests…): the run is over. Code with
        // buttons keeps running, since a click can still start something.
        onIdle: () => {
          if (!this.running() || this.ui().length) return;
          this.stop();
          this.finished.set(true);
          this.runEnd.emit(true);
        },
      });
      if (this.autoRun()) void this.run();
      // Upgrade the static snippet to a full editor when the browser is idle
      if ('requestIdleCallback' in window)
        requestIdleCallback(() => this.loadEditor(), { timeout: 4000 });
      else setTimeout(() => this.loadEditor(), 1500);
    });
    destroyRef.onDestroy(() => {
      this.destroyed = true;
      clearInterval(this.clockTimer);
      this.sandbox?.destroy();
      this.editor?.destroy();
    });
  }

  protected loadEditor(): Promise<void> {
    this.editorLoading ??= import('./editor').then(({ createEditor }) => {
      if (this.destroyed) return;
      this.editor = createEditor(this.cmHost().nativeElement, {
        doc: this.current() ?? this.code(),
        label: `${this.i18n.t('ui.editorLabel')}: ${this.name()}`,
        describedBy: `pg-keys-${this.name()}`,
        onChange: (value) => {
          this.current.set(value);
          this.codeChange.emit(value);
        },
        onRun: () => this.run(),
      });
      this.editorReady.set(true);
    });
    return this.editorLoading;
  }

  protected async focusEditor(): Promise<void> {
    await this.loadEditor();
    // The editor host stays display:none until a render shows it (even when editorReady is
    // already true, if the editor finished loading just before): focus it after that render
    if (this.cmHost().nativeElement.classList.contains('pg__cm--hidden'))
      afterNextRender(() => this.editor?.focus(), { injector: this.injector });
    else this.editor?.focus();
  }

  async run(): Promise<void> {
    const source = this.editor?.getValue() ?? this.current() ?? this.code();
    this.logs.set([]);
    this.finished.set(false);
    this.startedAt = performance.now();
    let compiled: string;
    try {
      const { transpile } = await import('./transpile');
      compiled = transpile(source);
    } catch (err) {
      this.stop();
      this.runEnd.emit(false);
      this.push('error', `${this.i18n.t('ui.compileError')}: ${(err as Error).message}`);
      return;
    }
    if (this.destroyed) return;
    this.running.set(true);
    this.helpers.set(source.includes('userService'));
    this.startClock();
    this.traceReset.emit();
    this.sandbox?.run(
      compiled,
      this.ui(),
      {
        running: this.i18n.t('ui.running'),
        helpers: source.includes('userService') ? this.i18n.t('ui.sandboxHelpers') : '',
        label: (key) => this.i18n.t(`ui.buttons.${key}`),
      },
      this.trace(),
    );
  }

  stop(): void {
    this.sandbox?.stop();
    this.running.set(false);
    this.finished.set(false);
    this.boxes.set({});
    clearInterval(this.clockTimer);
  }

  private startClock(): void {
    clearInterval(this.clockTimer);
    this.clock.set('00:00');
    if (!this.ui().length) return;
    const started = Date.now();
    this.clockTimer = setInterval(() => {
      const s = Math.floor((Date.now() - started) / 1000);
      this.clock.set(
        String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'),
      );
    }, 1000);
  }

  /** The visitor used a control: the running code gets it, on its copy in the sandbox. */
  protected control(id: string, event: ControlEvent): void {
    this.sandbox?.control(id, event);
  }

  protected key(id: string, event: KeyboardEvent): void {
    this.control(id, {
      event: event.type as 'keydown' | 'keyup',
      key: event.key,
      code: event.code,
    });
  }

  protected typed(id: string, event: Event): void {
    this.control(id, { event: 'input', value: (event.target as HTMLInputElement).value });
  }

  /** Stopped by the user. */
  protected halt(): void {
    this.stop();
    this.runEnd.emit(false);
  }

  reset(): void {
    this.stop();
    this.cleared.emit();
    this.logs.set([]);
    this.current.set(null);
    this.editor?.setValue(this.code());
    this.codeChange.emit(this.code());
  }

  protected clear(): void {
    this.logs.set([]);
  }

  /** A console line, at the time the sandbox gives it (ms), or now when it gives none. */
  private push(level: LogLevel, text: string, t?: number): void {
    const ms = t ?? (this.startedAt ? performance.now() - this.startedAt : 0);
    const seconds = ms / 1000;
    const entry: LogEntry = { id: ++this.logId, level, text, time: `${seconds.toFixed(1)}s` };
    this.logs.update((logs) => [...logs.slice(-(MAX_LOGS - 1)), entry]);
    requestAnimationFrame(() => {
      const list = this.consoleList()?.nativeElement;
      if (list) list.scrollTop = list.scrollHeight;
    });
  }
}
