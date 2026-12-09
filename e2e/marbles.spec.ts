import { Page } from '@playwright/test';
import { codeFragment } from '../src/app/mcp/share';
import { expect, test } from './fixtures';
import {
  Diagram,
  expectAtTheirTime,
  expectFinished,
  expectNoOverlap,
  expectRealValues,
  pressRun,
  readConsole,
  readDiagram,
  timeToX,
} from './marbles-helpers';

/**
 * The live marbles must tell the same story as the console: the same values, in the same order,
 * at the same time, and each marble where the time axis says that time is.
 */

/** Opens the code in the playground, runs it and waits until it is over. */
async function run(page: Page, code: string): Promise<void> {
  await page.goto(`/en/playground#${await codeFragment(code)}`);
  await pressRun(page, page.locator('.pgp__marbles').getByRole('button', { name: 'Run' }));
  await expectFinished(page);
}

/** The checks every case shares. */
async function expectMatchingMarbles(page: Page, selector?: string): Promise<Diagram> {
  const diagram = await readDiagram(page, selector);
  const output = diagram.lanes.at(-1)!.marks.filter((m) => m.type === 'n');
  const logs = await readConsole(page);

  // 1. What the subscriber got is what the console printed, in the same order
  expect(output.map((m) => m.full)).toEqual(logs.map((l) => l.text));

  // 2. At the same time (the console shows tenths of a second)
  output.forEach((m, i) =>
    expect(Math.abs(m.t - logs[i].t), `${m.full} at ${m.t} ms`).toBeLessThanOrEqual(100),
  );

  // 3. Each marble sits where the axis puts its time, with its value written in it
  expectAtTheirTime(diagram);
  expectRealValues(diagram);

  // 4. The axis ends when the last thing happened
  const last = Math.max(...diagram.lanes.flatMap((l) => l.marks.map((m) => m.t)));
  expect(diagram.ticks.at(-1)!.label).toBe(`${+(last / 1000).toFixed(1)} s`);
  return diagram;
}

test.describe('live marbles match the console', () => {
  // Checked once, at desktop width: on a phone the same layout is drawn smaller
  test.skip(({ isMobile }) => isMobile, 'Layout measured on desktop');

  test('a pipe: every step of a value shares its column', async ({ page }) => {
    await run(
      page,
      `import { filter, interval, map, take } from 'rxjs';
interval(300)
  .pipe(
    filter((n: number) => n % 2 === 0),
    map((n: number) => n * 10),
    take(3),
  )
  .subscribe((v: number) => console.log(v));`,
    );
    const diagram = await expectMatchingMarbles(page);
    expect(diagram.lanes.map((l) => l.label)).toEqual([
      'interval(300)',
      'filter(…)',
      'map(…)',
      'take(3)',
    ]);
    const values = (lane: number) =>
      diagram.lanes[lane].marks.filter((m) => m.type === 'n').map((m) => m.full);
    expect(values(0)).toEqual(['0', '1', '2', '3', '4']);
    expect(values(1)).toEqual(['0', '2', '4']);
    expect(values(3)).toEqual(['0', '20', '40']);
    // 5. A value going down the pipe in the same instant is drawn in one column
    const [, filtered, mapped] = diagram.lanes;
    mapped.marks
      .filter((m) => m.type === 'n')
      .forEach((m, i) => expect(Math.abs(m.x - filtered.marks[i].x)).toBeLessThan(0.5));
    // take(3) completes and cancels the interval at that same instant
    const cancel = diagram.lanes[0].marks.find((m) => m.type === 'u');
    const complete = diagram.lanes[3].marks.find((m) => m.type === 'c');
    expect(cancel && complete && Math.abs(cancel.x - complete.x)).toBeLessThan(0.5);
  });

  test('a combination: merge interleaves both inputs in time', async ({ page }) => {
    await run(
      page,
      `import { interval, map, merge, take } from 'rxjs';
merge(
  interval(400).pipe(map(() => 'a'), take(3)),
  interval(700).pipe(map(() => 'b'), take(2)),
).subscribe((v: string) => console.log(v));`,
    );
    const diagram = await expectMatchingMarbles(page);
    expect(diagram.lanes.at(-1)!.marks.map((m) => m.type + m.full)).toEqual([
      'na',
      'nb',
      'na',
      'na',
      'nb',
      'cCompletes',
    ]);
  });

  test('no pipe: a Subject and its subscriber', async ({ page }) => {
    await run(
      page,
      `import { Subject } from 'rxjs';
const s$ = new Subject<number>();
s$.subscribe((v: number) => console.log(v));
setTimeout(() => s$.next(1), 300);
setTimeout(() => s$.next(2), 900);
setTimeout(() => s$.complete(), 1200);`,
    );
    const diagram = await expectMatchingMarbles(page);
    expect(diagram.lanes.map((l) => l.label)).toEqual(['Subject']);
  });

  test('an array is drawn as the array, even when the subscriber prints something else', async ({
    page,
  }) => {
    await run(
      page,
      `import { combineLatest, interval, map, take } from 'rxjs';
const letters$ = interval(300).pipe(map((i: number) => 'abc'[i]), take(3));
const numbers$ = interval(500).pipe(take(2));
combineLatest([letters$, numbers$]).subscribe(([letter, n]) => console.log(letter + n));`,
    );
    const diagram = await readDiagram(page);
    const output = diagram.lanes.at(-1)!;
    expect(output.label).toBe('combineLatest(…)');
    const values = output.marks.filter((m) => m.type === 'n');
    // An array, marked as such ([2] would read as an array with a 2 in it), whole in its tooltip
    expect(values.map((m) => m.text)).toEqual(['[…]', '[…]', '[…]', '[…]']);
    expect(values.map((m) => m.full)).toEqual(["['a', 0]", "['b', 0]", "['c', 0]", "['c', 1]"]);
    expectRealValues(diagram);
    // And the subscriber prints its own text from each one, at the same time
    const logs = await readConsole(page);
    expect(logs.map((l) => l.text)).toEqual(['a0', 'b0', 'c0', 'c1']);
    values.forEach((m, i) => expect(Math.abs(m.t - logs[i].t)).toBeLessThanOrEqual(100));
    expectAtTheirTime(diagram);
  });

  test('objects and arrays are marked as such, and show what they hold in their tooltip', async ({
    page,
  }) => {
    await run(
      page,
      `import { of } from 'rxjs';
of({ id: 1, name: 'Ann' }, [1, 2, 3]).subscribe((v: unknown) => console.log(v));`,
    );
    const diagram = await expectMatchingMarbles(page);
    const values = diagram.lanes[0].marks.filter((m) => m.type === 'n');
    expect(values.map((m) => m.text)).toEqual(['{…}', '[…]']);
    expect(values.map((m) => m.full)).toEqual(["{ id: 1, name: 'Ann' }", '[1, 2, 3]']);
  });

  test('an unsubscription is drawn when it happens', async ({ page }) => {
    await run(
      page,
      `import { interval } from 'rxjs';
const sub = interval(250).subscribe((v: number) => console.log(v));
setTimeout(() => sub.unsubscribe(), 1100);`,
    );
    const diagram = await expectMatchingMarbles(page);
    const cancel = diagram.lanes[0].marks.at(-1)!;
    expect(cancel.type).toBe('u');
    expect(Math.abs(cancel.t - 1100)).toBeLessThanOrEqual(150);
  });

  test('a burst of values in one instant reads as that instant: 0 s at its start and its end', async ({
    page,
  }) => {
    await run(
      page,
      `import { map, merge, of, timer } from 'rxjs';
merge(of('a', 'b', 'c'), timer(1000).pipe(map(() => 'x'))).subscribe((v: string) =>
  console.log(v),
);`,
    );
    const diagram = await readDiagram(page);
    const burst = diagram.lanes.at(-1)!.marks.filter((m) => m.type === 'n' && m.t < 100);
    expect(burst.map((m) => m.full)).toEqual(['a', 'b', 'c']);
    const [first, second, ...rest] = diagram.ticks;
    // "0 s" under the first value of the burst and under the last one, nothing between them
    expect([first.label, second.label]).toEqual(['0 s', '0 s']);
    expect(Math.abs(first.x - burst[0].x)).toBeLessThan(3);
    expect(Math.abs(second.x - burst[2].x)).toBeLessThan(3);
    // Time goes on from the end of the burst: x at 1 s, where the axis says
    const x = timeToX(diagram.ticks);
    const later = diagram.lanes.at(-1)!.marks.find((m) => m.full === 'x')!;
    expect(Math.abs(later.x - x(later.t))).toBeLessThan(3);
    expect(rest.length).toBeGreaterThan(0);
  });

  test('a burst in the middle of the run reads as its instant too: 1 s … 1 s', async ({ page }) => {
    await run(
      page,
      `import { map, merge, mergeMap, of, timer } from 'rxjs';
merge(
  of('a'),
  timer(1000).pipe(mergeMap(() => of(1, 2, 3))),
  timer(2000).pipe(map(() => 'z')),
).subscribe((v: string | number) => console.log(v));`,
    );
    const diagram = await expectMatchingMarbles(page);
    // Found by value, not by a time window: a busy machine can fire the timer a little late
    const burst = diagram.lanes
      .at(-1)!
      .marks.filter((m) => m.type === 'n' && ['1', '2', '3'].includes(m.full));
    expect(burst.map((m) => m.full)).toEqual(['1', '2', '3']);
    expect(Math.abs(burst[0].t - 1000)).toBeLessThan(400);
    const at = `${+(burst[0].t / 1000).toFixed(1)} s`;
    const ticks = diagram.ticks.filter((t) => t.label === at);
    expect(ticks).toHaveLength(2);
    expect(Math.abs(ticks[0].x - burst[0].x)).toBeLessThan(3);
    expect(Math.abs(ticks[1].x - burst[2].x)).toBeLessThan(3);
  });

  test('synchronous values are spread out instead of piled up', async ({ page }) => {
    await run(
      page,
      `import { map, of } from 'rxjs';
of(1, 2, 3)
  .pipe(map((x: number) => x * 2))
  .subscribe((v: number) => console.log(v));`,
    );
    const diagram = await readDiagram(page);
    const output = diagram.lanes[1].marks.filter((m) => m.type === 'n');
    expect(output.map((m) => m.full)).toEqual((await readConsole(page)).map((l) => l.text));
    // In order and without overlapping (a marble is 28 px wide)
    for (let i = 1; i < output.length; i++)
      expect(output[i].x - output[i - 1].x).toBeGreaterThanOrEqual(28);
    // Nothing took time: the whole run is one instant, 0 s from the first value to the last
    const seen = JSON.stringify({ ticks: diagram.ticks, output });
    expect(
      diagram.ticks.map((t) => t.label),
      seen,
    ).toEqual(['0 s', '0 s']);
    expect(Math.abs(diagram.ticks[0].x - output[0].x)).toBeLessThan(3);
    expect(Math.abs(diagram.ticks[1].x - output.at(-1)!.x)).toBeLessThan(3);
  });

  test('while it runs, marbles show as the console prints them', async ({ page }) => {
    await page.goto(
      `/en/playground#${await codeFragment(`import { interval, take } from 'rxjs';
interval(400).pipe(take(4)).subscribe((v: number) => console.log(v));`)}`,
    );
    await pressRun(page, page.locator('.pgp__marbles').getByRole('button', { name: 'Run' }));
    const diagram = page.locator('app-live-marbles').first();
    // Two values printed, two drawn in the output lane (and the source's), before the end
    await expect(page.locator('.log').nth(1)).toBeVisible();
    await expect(diagram.locator('.live__marble').nth(1)).toBeVisible();
    await expect(page.getByText('running', { exact: true })).toBeVisible();
    await expectFinished(page);
    await expect(diagram.locator('.live__marble')).toHaveCount(8);
    await expect(diagram.locator('.live__axis').first()).toBeVisible();
  });
});

test.describe('operator pages', () => {
  test.skip(({ isMobile }) => isMobile, 'Layout measured on desktop');

  /** Their example runs as the page loads: its marbles tell what its console says. */
  for (const path of [
    'combination/switchAll',
    'combination/merge',
    'combination/concat',
    'filtering/take',
  ])
    test(`run their example as they load and draw what it printed: ${path}`, async ({ page }) => {
      test.setTimeout(40_000);
      await page.goto(`/en/operators/${path}`);
      await expectFinished(page);
      const diagram = await expectMatchingMarbles(page, '.doc__marbles app-live-marbles');
      expectNoOverlap(diagram, path);
    });

  test('mark a burst of two values with its time under each one: 2 s … 2 s', async ({ page }) => {
    await page.goto('/en/operators/combination/merge');
    await expectFinished(page);
    const diagram = await readDiagram(page, '.doc__marbles app-live-marbles');
    const delayed = diagram.lanes
      .find((l) => l.label === 'delay(2000)')!
      .marks.filter((m) => m.type === 'n');
    const ticks = diagram.ticks.filter((t) => t.label === '2 s');
    expect(ticks).toHaveLength(2);
    expect(Math.abs(ticks[0].x - delayed[0].x)).toBeLessThan(3);
    expect(Math.abs(ticks[1].x - delayed.at(-1)!.x)).toBeLessThan(3);
  });

  test('let an example that never ends go on, the diagram growing sideways', async ({ page }) => {
    await page.goto('/en/operators/creation/interval');
    const marbles = page.locator('.doc__marbles app-live-marbles').first().locator('.live__marble');
    await expect(marbles.nth(2)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText('running', { exact: true })).toBeVisible();
  });

  test('wait for the buttons of an example that has them', async ({ page }) => {
    await page.goto('/en/operators/transformation/switchMap');
    const playground = page.getByRole('region', { name: 'Interactive playground' });
    await expect(playground.getByText('idle', { exact: true })).toBeVisible();
    await expect(page.locator('.log')).toHaveCount(0);
    // Run, then click twice: switchMap drops the first inner interval for the second one
    await pressRun(page, playground.getByRole('button', { name: 'Run' }));
    const button = page.frameLocator('iframe').locator('#btn-start-sw-map');
    await button.click();
    await page.waitForTimeout(1200);
    await button.click();
    const marbles = page.locator('.doc__marbles');
    await expect(marbles.locator('.live__click').first()).toBeVisible();
    await expect(marbles.locator('.live__end--cancel').first()).toBeAttached();
  });

  test('run the example of every operator visited, not only the first', async ({ page }) => {
    await page.goto('/en/operators/filtering/take');
    await expectFinished(page);
    await page.getByRole('link', { name: /Next/ }).click();
    await expect(page).not.toHaveURL(/\/take$/);
    await expect(page.locator('.log').first()).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('.doc__marbles app-live-marbles').first()).toBeVisible();
  });
});
