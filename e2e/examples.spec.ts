import { Page } from '@playwright/test';
import { CATEGORIES } from '../src/app/content/catalog';
import basicConcepts from '../src/app/content/examples/basic';
import combination from '../src/app/content/examples/combination';
import conditional from '../src/app/content/examples/conditional';
import creation from '../src/app/content/examples/creation';
import error from '../src/app/content/examples/error';
import filtering from '../src/app/content/examples/filtering';
import mathematical from '../src/app/content/examples/mathematical';
import multicasting from '../src/app/content/examples/multicasting';
import realLife from '../src/app/content/examples/real-life';
import subjects from '../src/app/content/examples/subjects';
import transformation from '../src/app/content/examples/transformation';
import utility from '../src/app/content/examples/utility';
import { CategoryKey, ExampleDef, ExampleMap } from '../src/app/content/model';
import { expect, test } from './fixtures';
import {
  Diagram,
  expectConsoleInTime,
  expectNoRuntimeError,
  expectSoundDiagram,
  readConsole,
  readMarbles,
  pressRun,
} from './marbles-helpers';

/**
 * Every example of the site, run on its page as a visitor would, and every diagram it draws
 * checked against the rules of a sound marble diagram and against its own console. A new
 * example is covered without touching this file.
 */

const EXAMPLES: Record<CategoryKey, ExampleMap> = {
  basicConcepts,
  combination,
  conditional,
  creation,
  error,
  filtering,
  mathematical,
  multicasting,
  realLife,
  subjects,
  transformation,
  utility,
};

/** Longer than this, an example never ends (an interval without take…): checked as it goes. */
const ENDLESS_MS = 12_000;

const marbles = (page: Page) => page.locator('.doc__marbles app-live-marbles');
const playgroundOf = (page: Page) => page.getByRole('region', { name: 'Interactive playground' });

/** Every diagram on the page: the main one and those of its inner observables. */
async function readAll(page: Page): Promise<Diagram[]> {
  const all: Diagram[] = [];
  for (const diagram of await marbles(page).all()) all.push(await readMarbles(diagram));
  return all;
}

/** Uses the controls of an example as a person would: each button, then typing. */
async function useControls(page: Page, example: ExampleDef): Promise<void> {
  // Drawn by the page, in the order of the example (the sandbox gets what is done on them)
  const controls = playgroundOf(page).locator('.pg__ui > *');
  await expect(controls).toHaveCount(example.ui?.length ?? 0);
  for (let round = 0; round < 2; round++)
    for (const [i, control] of (example.ui ?? []).entries()) {
      const element = controls.nth(i);
      if (control.kind === 'button') {
        await element.click();
        await page.waitForTimeout(700);
      } else if (control.kind === 'input') {
        await element.pressSequentially(round ? 'js' : 'rx', { delay: 150 });
        await page.waitForTimeout(500);
      }
    }
}

/** The checks of a run, once it is over or while an endless one goes on. */
async function expectSound(page: Page, where: string): Promise<void> {
  const logs = await readConsole(page);
  expectNoRuntimeError(logs, where);
  const diagrams = await readAll(page);
  diagrams.forEach((diagram, i) => expectSoundDiagram(diagram, `${where} [diagram ${i + 1}]`));
  expectConsoleInTime(logs, diagrams, where);
}

test.describe('every example', () => {
  test.skip(({ isMobile }) => isMobile, 'Layout measured on desktop');

  for (const category of CATEGORIES)
    for (const { id } of category.items) {
      const example = EXAMPLES[category.key][id];
      if (!example) continue;
      const path = `/en/${category.path}/${id}`;

      test(`${path} draws marbles that match its console`, async ({ page, pageErrors }) => {
        test.setTimeout(60_000);
        try {
          await checkExample(page, example, path);
        } finally {
          // Examples that make real requests (retry fails on purpose, a search with no
          // results…): the browser logs their failures, part of the example, not of the site
          const own = pageErrors.filter((e) => !/Failed to load resource/.test(e));
          pageErrors.splice(0, pageErrors.length, ...own);
        }
      });
    }
});

/** Runs the example on its page as a visitor would and checks what it draws. */
async function checkExample(page: Page, example: ExampleDef, path: string): Promise<void> {
  const buttons = !!example.ui?.length;
  await page.goto(path);
  const playground = playgroundOf(page);

  if (buttons) {
    // Nothing runs, and nothing is drawn, until the visitor uses it
    await expect(playground.getByText('idle', { exact: true })).toBeVisible();
    await expect(marbles(page)).toHaveCount(0);
    await expect(page.locator('.doc__marbles-empty')).toBeVisible();
    await pressRun(page, playground.getByRole('button', { name: 'Run' }));
    // The state of the run (the controls bar says "running" too)
    await expect(playground.locator('.pg__state')).toHaveText('running');
    await useControls(page, example);
    await page.waitForTimeout(1500);
    // Stopped: the diagram is drawn as a finished run
    // The one of the playground (an example can have its own Stop control)
    const stop = playground.getByLabel('Stop', { exact: true });
    if (await stop.isVisible()) await stop.click();
    await expectSound(page, path);
    return;
  }

  // It runs as the page loads, and ends by itself or goes on (an endless one)
  const done = playground.getByText('completed', { exact: true });
  await done.waitFor({ timeout: ENDLESS_MS }).catch(() => undefined);
  if (await done.isVisible()) {
    await expectSound(page, path);
    // Something to draw, or a note saying there is nothing
    const drawn = (await marbles(page).count()) > 0;
    if (!drawn) await expect(page.locator('.doc__marbles-empty')).toBeVisible();
  } else {
    // The state of the run (the controls bar says "running" too)
    await expect(playground.locator('.pg__state')).toHaveText('running');
    await expect(marbles(page).first()).toBeVisible();
    await expectSound(page, `${path} (still running)`);
  }
}
