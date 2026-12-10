import * as rxjs from 'rxjs';
import { transpile } from '../playground/transpile';
import { CATEGORIES, loadExamples } from './catalog';
import { ExampleDef } from './model';

/**
 * Runs every example that needs no network and no controls, on fake timers, and keeps what it
 * prints (and when) as a snapshot. The texts of each page describe that output, so an example
 * that starts printing something else has to be checked against its text before updating it.
 */

/** They talk to real servers: their output depends on the network. */
const NETWORK = ['ajax', 'fromFetch', 'webSocket', 'retry', 'searchApi'];

const USERS = [
  { name: 'John', lastName: 'Smith', age: 40, job: 'Front end developer', salary: 30000 },
  { name: 'Patricia', lastName: 'García', age: 36, job: 'Quality Manager', salary: 40000 },
  { name: 'Benito', lastName: 'Rossi', age: 28, job: 'Content creator', salary: 50000 },
];
const HOBBIES = [
  { name: 'John', hobbies: ['fishing', 'music', 'sport'] },
  { name: 'Patricia', hobbies: ['reading', 'music', 'gym'] },
  { name: 'Benito', hobbies: ['running', 'football', 'restaurants'] },
];
// The same simulated service as the sandbox
const http = (data: unknown, ms?: number) =>
  rxjs.defer(() => rxjs.of(structuredClone(data))).pipe(rxjs.delay(ms ?? 400));
const userService = {
  getUsers: (ms?: number) => http(USERS, ms),
  getHobbies: (ms?: number) => http(HOBBIES, ms),
};

const show = (value: unknown): string =>
  typeof value === 'string'
    ? value
    : JSON.stringify(value, (_k, v: unknown) => (v === undefined ? 'undefined' : v));

async function run(id: string, example: ExampleDef): Promise<string[]> {
  // A fresh clock for every example, at the same instant: what one leaves behind can't move the next
  vi.useRealTimers();
  vi.useFakeTimers({
    toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'],
  });
  vi.setSystemTime(new Date('2026-01-01T10:00:00Z'));
  const out: string[] = [];
  const start = Date.now();
  const log = (...args: unknown[]) =>
    out.push(`${Date.now() - start}ms ${args.map(show).join(' ')}`);
  const require = (name: string) => {
    if (name === 'rxjs') return rxjs;
    throw new Error(`${id} imports ${name}`);
  };
  new Function('require', 'module', 'exports', 'console', 'userService', transpile(example.code))(
    require,
    { exports: {} },
    {},
    { log, info: log, warn: log, error: log },
    userService,
  );
  await vi.advanceTimersByTimeAsync(15_000);
  // The time of day depends on the time zone of the machine
  return id === 'defer'
    ? out.map((line) => line.replace(/\d{1,2}:\d{2}:\d{2}\s?[AP]?M?/g, 'hh:mm:ss'))
    : out;
}

describe('the output of every example', () => {
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  for (const category of CATEGORIES) {
    it(`stays the one its text describes: ${category.key}`, async () => {
      const examples = await loadExamples(category.key);
      const outputs: Record<string, string[]> = {};
      for (const [id, example] of Object.entries(examples)) {
        if (example.ui?.length || NETWORK.includes(id)) continue;
        outputs[id] = await run(id, example);
        vi.clearAllTimers();
        expect(outputs[id].length, `${id} prints nothing`).toBeGreaterThan(0);
      }
      expect(outputs).toMatchSnapshot();
    });
  }
});
