import { computed, signal } from '@angular/core';
import { applyTrace, mainChain, TraceChain, TraceItem, traceViews } from './trace';

/**
 * State of the live marbles of a playground: what each run traced and whether it is still
 * running. Wire it to the playground outputs (traceReset, traceData, runEnd, cleared) and
 * pass `main`, `others` and `live` to the diagrams.
 */
export class LiveTrace {
  /** Pipes traced in the last run. */
  readonly chains = signal<TraceChain[]>([]);
  /** The code has run at least once. */
  readonly ran = signal(false);
  /** The code is running: its marbles are still arriving. */
  readonly live = signal(false);
  /** Diagrams to draw: combinations joined with their inputs, inner pipes grouped. */
  private readonly views = computed(() => traceViews(this.chains()));
  /** The longest diagram, shown first. */
  readonly main = computed(() => mainChain(this.views()));
  readonly others = computed(() => this.views().filter((c) => c !== this.main()));

  reset(): void {
    this.chains.set([]);
    this.ran.set(true);
    this.live.set(true);
  }

  /** Back to the start, as if the code had never run. */
  clear(): void {
    this.chains.set([]);
    this.ran.set(false);
    this.live.set(false);
  }

  add(items: TraceItem[]): void {
    this.chains.update((chains) => applyTrace(chains, items));
  }

  /** The run is over, by itself or stopped. */
  end(): void {
    this.live.set(false);
  }
}
