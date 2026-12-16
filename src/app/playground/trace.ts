/**
 * Live marble diagrams: what the sandbox reports while the code runs with tracing on.
 * Every pipe() of the user's code becomes a chain whose lanes are its source and the output of
 * each operator; piping the output of a chain again adds lanes to that same chain.
 * Combinations (merge, combineLatest, forkJoin…) are chains whose lanes are their inputs
 * (or a reference to the chain of an input that is itself a traced pipe) and their output.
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
    };

export interface TraceEvent {
  type: TraceEventType;
  t: number;
  seq: number;
  v: string;
  full: string;
  icon?: 'click';
  obj?: 'array' | 'object';
}

export interface TraceLane {
  label: string;
  events: TraceEvent[];
  /** This lane stands for the whole diagram of another chain (an input of a combination). */
  ref?: number;
  /** Lanes of the same group come from the same pipe (drawn together, with a separator). */
  group?: number;
}

export interface TraceChain {
  id: number;
  lanes: TraceLane[];
  /** Combinations: how many of the first lanes are inputs. */
  inputs?: number;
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
              },
            ],
          };
  }
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

/**
 * The diagrams to draw: chains that are not the input of another one, with the lanes of their
 * inputs expanded in place (each pipe in its own group).
 */
export function traceViews(chains: TraceChain[]): TraceChain[] {
  const byId = new Map(chains.map((c) => [c.id, c]));
  const used = new Set(chains.flatMap((c) => c.lanes.flatMap((l) => (l.ref ? [l.ref] : []))));
  const expand = (chain: TraceChain, seen: Set<number>, next: { group: number }): TraceLane[] => {
    const own = next.group++;
    return chain.lanes.flatMap((lane, i) => {
      // Each input of a combination is a group of its own, apart from the output
      if (lane.ref === undefined)
        return [{ ...lane, group: i < (chain.inputs ?? 0) ? next.group++ : own }];
      const input = byId.get(lane.ref);
      if (!input || seen.has(input.id)) return [];
      return expand(input, new Set([...seen, input.id]), next);
    });
  };
  return chains
    .filter((c) => !used.has(c.id))
    .map((c) => ({ id: c.id, lanes: expand(c, new Set([c.id]), { group: 0 }) }));
}

/** The diagram to show first: the one with most lanes (the first one on a tie). */
export function mainChain(views: TraceChain[]): TraceChain | undefined {
  return views.reduce<TraceChain | undefined>(
    (best, view) => (!best || view.lanes.length > best.lanes.length ? view : best),
    undefined,
  );
}
