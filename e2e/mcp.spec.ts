import { codeFragment } from '../src/app/mcp/share';
import { expect, test } from './fixtures';

const HEADERS = {
  accept: 'application/json, text/event-stream',
  'content-type': 'application/json',
};

test('the MCP endpoint answers tool calls with links to the site', async ({ request }) => {
  const tools = await request.post('/mcp', {
    headers: HEADERS,
    data: { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} },
  });
  expect(tools.ok()).toBe(true);
  expect(tools.headers()['access-control-allow-origin']).toBe('*');
  const names = (await tools.json()).result.tools.map((t: { name: string }) => t.name);
  expect(names).toEqual(['find_operators', 'get_operator', 'analyze_code', 'playground_link']);

  const call = await request.post('/mcp', {
    headers: HEADERS,
    data: {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: {
        name: 'find_operators',
        arguments: { goal: 'buscador mientras escribe', lang: 'es' },
      },
    },
  });
  const text = (await call.json()).result.content[0].text as string;
  expect(text).toContain('https://playrxjs.com/es/playground?ref=mcp#code=');
});

test('opening /mcp in a browser shows the MCP page', async ({ page }) => {
  await page.goto('/mcp');
  await expect(page).toHaveURL(/\/(en|es)\/mcp$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByText('https://playrxjs.com/mcp').first()).toBeVisible();
});

test('a playground link opens the shared code and runs it', async ({ page }) => {
  const code = `import { of, map } from 'rxjs';\nof(1, 2).pipe(map((n) => n * 21)).subscribe((v) => console.log(v));`;
  await page.goto(`/en/playground#${await codeFragment(code)}`);
  await expect(page.getByRole('note')).toBeVisible();
  const playground = page.getByRole('region', { name: 'Interactive playground' });
  await expect(playground.getByText('n * 21')).toBeVisible();
  await expect(page.getByRole('link', { name: 'map', exact: true }).first()).toHaveAttribute(
    'href',
    '/en/operators/transformation/map',
  );
  await playground.getByRole('button', { name: 'Run' }).click();
  await expect(playground.getByRole('listitem').filter({ hasText: '42' })).toBeVisible();
});
