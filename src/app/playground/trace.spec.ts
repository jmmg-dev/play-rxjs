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
});
