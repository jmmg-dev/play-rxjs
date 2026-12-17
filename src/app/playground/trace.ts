/**
 * Live marble diagrams: what the sandbox reports while the code runs with tracing on.
 * Every pipe() of the user's code becomes a chain whose lanes are its source and the output of
 * each operator; piping the output of a chain again adds lanes to that same chain.
 * Combinations (merge, combineLatest, forkJoin…) are chains whose lanes are their inputs
 * (or a reference to the chain of an input that is itself a traced pipe) and their output.
 * Operators that flatten the observables they receive (mergeAll, combineLatestAll…) get those
 * observables as inputs too, once they arrive (`feed`). The chain the user subscribes to is
 * marked (`sub`): it holds the result, so it is shown first.
 * Every subscription that reaches a lane is a run (`run`): a second subscriber, a retry, a
 * repeat… Each run is drawn in a row of its own, so a row never completes twice.
 */
/** `n` value, `e` error, `c` complete, `u` unsubscribed before the end. */
export type TraceEventType = 'n' | 'e' | 'c' | 'u';

export type TraceItem =
  | {
      k: 'chain';
      chain: number;
      lanes: { label?: string; ref?: number }[];
      /** Combinations: how many of the first lanes are inputs (the next one is the output). */
      inputs?: number;
    }
  | { k: 'lanes'; chain: number; labels: string[] }
  | { k: 'relabel'; chain: number; lane: number; label: string }
  /** The chain `ref` is an observable that the flattening operator in `lane` receives. */
  | { k: 'feed'; chain: number; lane: number; ref: number }
  /** The user subscribes to this chain. */
  | { k: 'sub'; chain: number }
  /** A new run of a lane started (the second one and the next). */
  | { k: 'run'; chain: number; lane: number; run: number }
  | {
      k: 'ev';
      chain: number;
      lane: number;
      type: TraceEventType;
      /** Milliseconds since the code started. */
      t: number;
      /** Order of the event in the whole run (several can share the same millisecond). */
      seq: number;
      /** Short text drawn inside the marble. */
      v: string;
      /** The whole value, for the tooltip. */
      full: string;
      /** Drawn as an icon instead of its text (a click). */
      icon?: 'click';
      /** An array or an object (its own colour), and which of the two. */
      obj?: 'array' | 'object';
      /** Which run of the lane it belongs to; 1 when missing. */
      run?: number;
    };

export interface TraceEvent {
  type: TraceEventType;
  t: number;
  seq: number;
  v: string;
  full: string;
  icon?: 'click';
  obj?: 'array' | 'object';
  run?: number;
}

/** Runs of a lane drawn, each in a row of its own; the next ones are only counted. */
export const MAX_RUNS = 4;

export interface TraceLane {
  label: string;
  events: TraceEvent[];
  /** This lane stands for the whole diagram of another chain (an input of a combination). */
  ref?: number;
  /** Lanes of the same group come from the same pipe (drawn together, with a separator). */
  group?: number;
  /** How many times the lane ran (subscriptions that reached it); 1 when missing. */
  runs?: number;
  /** End of the label that must always be seen, even when the label is cut (#2, #4 (+3)). */
  tag?: string;
}

export interface TraceChain {
  id: number;
  lanes: TraceLane[];
  /** Combinations: how many of the first lanes are inputs. */
  inputs?: number;
  /** Chains of the observables that a flattening operator receives, by the lane of the
   *  operator (drawn just above it). */
  feeds?: { lane: number; ref: number }[];
  /** The user subscribes to it (or, in a diagram, to one of its chains). */
  subscribed?: boolean;
}

/** Applies a batch from the sandbox to the current chains (returns new arrays, for signals). */
export function applyTrace(chains: TraceChain[], items: TraceItem[]): TraceChain[] {
  const byId = new Map(chains.map((c) => [c.id, { ...c, lanes: [...c.lanes] }]));
  for (const item of items) {
    if (item.k === 'chain') {
      byId.set(item.chain, {
        id: item.chain,
        lanes: item.lanes.map((lane) => ({ label: lane.label ?? '', events: [], ref: lane.ref })),
        inputs: item.inputs,
      });
      continue;
    }
    const chain = byId.get(item.chain);
    if (!chain) continue;
    if (item.k === 'sub') {
      chain.subscribed = true;
      continue;
    }
    if (item.k === 'run') {
      const lane = chain.lanes[item.lane];
      if (lane && item.run > (lane.runs ?? 1)) chain.lanes[item.lane] = { ...lane, runs: item.run };
      continue;
    }
    if (item.k === 'feed') {
      if (!chain.feeds?.some((f) => f.ref === item.ref))
        chain.feeds = [...(chain.feeds ?? []), { lane: item.lane, ref: item.ref }];
      continue;
    }
    if (item.k === 'lanes') {
      chain.lanes.push(...item.labels.map((label) => ({ label, events: [] })));
      continue;
    }
    const lane = chain.lanes[item.lane];
    if (!lane) continue;
    chain.lanes[item.lane] =
      item.k === 'relabel'
        ? { ...lane, label: item.label }
        : {
            ...lane,
            events: [
              ...lane.events,
              {
                type: item.type,
                t: item.t,
                seq: item.seq,
                v: item.v,
                full: item.full,
                ...(item.icon ? { icon: item.icon } : {}),
                ...(item.obj ? { obj: item.obj } : {}),
                ...(item.run ? { run: item.run } : {}),
              },
            ],
          };
  }
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

/**
 * The diagrams to draw: chains that are not the input of another one, with the lanes of their
 * inputs expanded in place (each pipe in its own group). The observables a flattening operator
 * receives go just above its lane: the source that emits them, then them, then the result.
 */
export function traceViews(chains: TraceChain[]): TraceChain[] {
  const byId = new Map(chains.map((c) => [c.id, c]));
  const used = new Set(
    chains.flatMap((c) => [
      ...c.lanes.flatMap((l) => (l.ref ? [l.ref] : [])),
      ...(c.feeds ?? []).map((f) => f.ref),
    ]),
  );
  const expand = (
    chain: TraceChain,
    seen: Set<number>,
    next: { group: number; subscribed: boolean },
  ): TraceLane[] => {
    if (chain.subscribed) next.subscribed = true;
    const inner = (id: number): TraceLane[] => {
      const input = byId.get(id);
      if (!input || seen.has(input.id)) return [];
      seen.add(input.id);
      return expand(input, seen, next);
    };
    const lanes = chain.lanes;
    const feedsOf = (i: number) => (chain.feeds ?? []).filter((f) => f.lane === i);
    const plain = (i: number) => lanes[i].ref === undefined && i >= (chain.inputs ?? 0);
    let group = next.group++;
    const rows: TraceLane[] = [];
    for (let i = 0; i < lanes.length;) {
      rows.push(...feedsOf(i).flatMap((f) => inner(f.ref)));
      const lane = lanes[i];
      if (!plain(i)) {
        // Each input of a combination is a group of its own, apart from the output
        rows.push(
          ...(lane.ref === undefined ? [{ ...lane, group: next.group++ }] : inner(lane.ref)),
        );
        i++;
        continue;
      }
      // Consecutive lanes that ran the same number of times: one block of rows per run
      const count = drawnRuns(lane);
      let end = i + 1;
      while (
        end < lanes.length &&
        plain(end) &&
        drawnRuns(lanes[end]) === count &&
        !feedsOf(end).length
      )
        end++;
      const segment = lanes.slice(i, end);
      if (count === 1) rows.push(...segment.map((l) => ({ ...l, group })));
      else {
        for (let run = 1; run <= count; run++) {
          const g = next.group++;
          rows.push(...segment.map((l) => runRow(l, run, g)));
        }
        group = next.group++;
      }
      i = end;
    }
    return rows;
  };
  return chains
    .filter((c) => !used.has(c.id))
    .map((c) => {
      const next = { group: 0, subscribed: false };
      const lanes = expand(c, new Set([c.id]), next);
      return { id: c.id, lanes, ...(next.subscribed ? { subscribed: true } : {}) };
    });
}

/** Rows drawn for a lane: one per run, up to MAX_RUNS. */
const drawnRuns = (lane: TraceLane) => Math.min(MAX_RUNS, lane.runs ?? 1);

/** The row of one run of a lane: its events only, and its number (#2…) after the label. */
function runRow(lane: TraceLane, run: number, group: number): TraceLane {
  const more = run === MAX_RUNS ? (lane.runs ?? 1) - MAX_RUNS : 0;
  const tag =
    run === 1
      ? more > 0
        ? '(+' + more + ')'
        : ''
      : '#' + run + (more > 0 ? ' (+' + more + ')' : '');
  return {
    ...lane,
    label: tag ? lane.label + ' ' + tag : lane.label,
    ...(tag ? { tag } : {}),
    events: lane.events.filter((e) => (e.run ?? 1) === run),
    group,
  };
}

/**
 * The diagram to show first: the one the user subscribes to, where the result is (the one
 * with most lanes among them, or among all if none is marked; the first one on a tie).
 */
export function mainChain(views: TraceChain[]): TraceChain | undefined {
  const subscribed = views.filter((v) => v.subscribed);
  return (subscribed.length ? subscribed : views).reduce<TraceChain | undefined>(
    (best, view) => (!best || view.lanes.length > best.lanes.length ? view : best),
    undefined,
  );
}
