import { applyTrace, mainChain, TraceChain, TraceItem, traceViews } from './trace';

const ev = (chain: number, lane: number, seq: number, v: string, t = seq): TraceItem => ({
  k: 'ev',
  chain,
  lane,
  type: 'n',
  t,
  seq,
  v,
  full: v,
});

describe('applyTrace', () => {
  it('creates chains, adds lanes, renames them and records their events', () => {
    const chains = applyTrace(
      [],
      [
        { k: 'chain', chain: 1, lanes: [{ label: 'of(1, 2)' }, { label: 'map(…)' }] },
        { k: 'lanes', chain: 1, labels: ['take(1)'] },
        { k: 'relabel', chain: 1, lane: 1, label: 'map(x)' },
        ev(1, 0, 1, '1'),
        ev(1, 1, 2, '10'),
        { k: 'ev', chain: 1, lane: 2, type: 'c', t: 3, seq: 3, v: '', full: '' },
      ],
    );
    expect(chains).toHaveLength(1);
    expect(chains[0].lanes.map((l) => l.label)).toEqual(['of(1, 2)', 'map(x)', 'take(1)']);
    expect(chains[0].lanes.map((l) => l.events.map((e) => e.type + e.v))).toEqual([
      ['n1'],
      ['n10'],
      ['c'],
    ]);
  });

  it('ignores items for unknown chains or lanes, and never mutates its input', () => {
    const before = applyTrace([], [{ k: 'chain', chain: 2, lanes: [{ label: 'a' }] }]);
    const after = applyTrace(before, [
      ev(9, 0, 1, 'x'),
      ev(2, 5, 2, 'y'),
      { k: 'lanes', chain: 9, labels: ['z'] },
      ev(2, 0, 3, 'ok'),
    ]);
    expect(before[0].lanes[0].events).toEqual([]);
    expect(after[0].lanes[0].events.map((e) => e.v)).toEqual(['ok']);
  });

  it('keeps chains sorted by id and stores the inputs of a combination', () => {
    const chains = applyTrace(
      [],
      [
        {
          k: 'chain',
          chain: 3,
          lanes: [{ ref: 1 }, { label: 'b' }, { label: 'merge(…)' }],
          inputs: 2,
        },
        { k: 'chain', chain: 1, lanes: [{}] },
      ],
    );
    expect(chains.map((c) => c.id)).toEqual([1, 3]);
    expect(chains[0].lanes[0].label).toBe('');
    expect(chains[1].inputs).toBe(2);
    expect(chains[1].lanes[0].ref).toBe(1);
  });

  it('marks the chain the user subscribes to and stores what its flattening operator receives', () => {
    const chains = applyTrace(
      [],
      [
        { k: 'chain', chain: 1, lanes: [{ label: 'of(obs$)' }, { label: 'mergeAll()' }] },
        { k: 'chain', chain: 2, lanes: [{ label: 'interval(100)' }] },
        { k: 'feed', chain: 1, lane: 1, ref: 2 },
        { k: 'feed', chain: 1, lane: 1, ref: 2 },
        { k: 'sub', chain: 1 },
        { k: 'sub', chain: 9 },
        { k: 'feed', chain: 9, lane: 0, ref: 2 },
      ],
    );
    expect(chains[0].subscribed).toBe(true);
    expect(chains[0].feeds).toEqual([{ lane: 1, ref: 2 }]);
    expect(chains[1].subscribed).toBeUndefined();
  });

  it('counts the runs of a lane and keeps the run of every event', () => {
    const chains = applyTrace(
      [],
      [
        { k: 'chain', chain: 1, lanes: [{ label: 'of(1)' }] },
        ev(1, 0, 1, '1'),
        { k: 'run', chain: 1, lane: 0, run: 2 },
        { ...ev(1, 0, 2, '1'), run: 2 } as TraceItem,
        { k: 'run', chain: 1, lane: 0, run: 6 },
        { k: 'run', chain: 1, lane: 0, run: 3 },
        { k: 'run', chain: 1, lane: 7, run: 2 },
      ],
    );
    expect(chains[0].lanes[0].runs).toBe(6);
    expect(chains[0].lanes[0].events.map((e) => e.run ?? 1)).toEqual([1, 2]);
  });
});

describe('traceViews', () => {
  const lane = (label: string, ref?: number) => ({ label, events: [], ref });

  it('draws a combination with the lanes of its traced inputs, each pipe in its own group', () => {
    const chains: TraceChain[] = [
      { id: 1, lanes: [lane('interval(300)'), lane('map(…)')] },
      { id: 2, lanes: [lane('interval(700)'), lane('take(3)')] },
      { id: 3, lanes: [lane('', 1), lane('', 2), lane('merge(…)')], inputs: 2 },
    ];
    const [view, ...rest] = traceViews(chains);
    expect(rest).toEqual([]);
    expect(view.id).toBe(3);
    expect(view.lanes.map((l) => l.label)).toEqual([
      'interval(300)',
      'map(…)',
      'interval(700)',
      'take(3)',
      'merge(…)',
    ]);
    const groups = view.lanes.map((l) => l.group);
    expect(groups[0]).toBe(groups[1]);
    expect(groups[2]).toBe(groups[3]);
    expect(new Set([groups[0], groups[2], groups[4]]).size).toBe(3);
  });

  it('puts plain inputs in groups of their own, apart from the output', () => {
    const [view] = traceViews([
      { id: 1, lanes: [lane('user: ajax'), lane('posts: ajax'), lane('forkJoin(…)')], inputs: 2 },
    ]);
    expect(new Set(view.lanes.map((l) => l.group)).size).toBe(3);
  });

  it('skips inputs whose chain is unknown', () => {
    const [view] = traceViews([{ id: 1, lanes: [lane('', 7), lane('race(…)')], inputs: 1 }]);
    expect(view.lanes.map((l) => l.label)).toEqual(['race(…)']);
  });

  it('draws what a flattening operator receives just above it, each in its own group', () => {
    const views = traceViews([
      {
        id: 1,
        lanes: [lane('of(obs$, obs$)'), lane('combineLatestAll()')],
        feeds: [
          { lane: 1, ref: 2 },
          { lane: 1, ref: 3 },
        ],
        subscribed: true,
      },
      { id: 2, lanes: [lane('interval(1000)'), lane('take(3)')] },
      { id: 3, lanes: [lane('of(1)')] },
    ]);
    expect(views).toHaveLength(1);
    expect(views[0].subscribed).toBe(true);
    expect(views[0].lanes.map((l) => l.label)).toEqual([
      'of(obs$, obs$)',
      'interval(1000)',
      'take(3)',
      'of(1)',
      'combineLatestAll()',
    ]);
    const groups = views[0].lanes.map((l) => l.group);
    expect(groups[1]).toBe(groups[2]);
    expect(groups[0]).toBe(groups[4]);
    expect(new Set([groups[0], groups[1], groups[3]]).size).toBe(3);
  });

  it('draws every run in its own block of rows, each row with only the events of its run', () => {
    const run = (v: string, r: number) => ({
      type: 'n' as const,
      t: 0,
      seq: 0,
      v,
      full: v,
      ...(r > 1 ? { run: r } : {}),
    });
    const [view] = traceViews([
      {
        id: 1,
        lanes: [
          { label: 'of(1, 2, 3)', events: [run('1', 1), run('1', 2)], runs: 2 },
          { label: 'take(3)', events: [run('1', 1), run('1', 2)], runs: 2 },
          { label: 'repeat(2)', events: [run('1', 1), run('1', 1)] },
        ],
      },
    ]);
    expect(view.lanes.map((l) => l.label)).toEqual([
      'of(1, 2, 3)',
      'take(3)',
      'of(1, 2, 3) #2',
      'take(3) #2',
      'repeat(2)',
    ]);
    expect(view.lanes.map((l) => l.events.length)).toEqual([1, 1, 1, 1, 2]);
    expect(view.lanes[2].tag).toBe('#2');
    const groups = view.lanes.map((l) => l.group);
    expect(groups[0]).toBe(groups[1]);
    expect(groups[2]).toBe(groups[3]);
    expect(new Set([groups[0], groups[2], groups[4]]).size).toBe(3);
  });

  it('draws only the first runs and tells on the last row how many more there were', () => {
    const [view] = traceViews([{ id: 1, lanes: [{ label: 'of(…)', events: [], runs: 7 }] }]);
    expect(view.lanes.map((l) => l.label)).toEqual([
      'of(…)',
      'of(…) #2',
      'of(…) #3',
      'of(…) #4 (+3)',
    ]);
    expect(view.lanes[3].tag).toBe('#4 (+3)');
  });
});

describe('mainChain', () => {
  it('picks the view with most lanes, the first one on a tie', () => {
    const a = { id: 1, lanes: [{ label: 'a', events: [] }] };
    const b = {
      id: 2,
      lanes: [
        { label: 'b', events: [] },
        { label: 'c', events: [] },
      ],
    };
    const c = {
      id: 3,
      lanes: [
        { label: 'd', events: [] },
        { label: 'e', events: [] },
      ],
    };
    expect(mainChain([a, b, c])).toBe(b);
    expect(mainChain([])).toBeUndefined();
  });

  it('prefers the view the user subscribes to, where the result is', () => {
    const a = {
      id: 1,
      lanes: [
        { label: 'a', events: [] },
        { label: 'b', events: [] },
      ],
    };
    const b = { id: 2, lanes: [{ label: 'c', events: [] }], subscribed: true };
    expect(mainChain([a, b])).toBe(b);
  });
});
