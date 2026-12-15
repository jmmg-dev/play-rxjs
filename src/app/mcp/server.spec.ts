import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createMcpServer, INSTRUCTIONS, MAX_CODE_LENGTH, MCP_VERSION, SIGNATURE } from './server';

async function connect() {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const server = createMcpServer();
  const client = new Client({ name: 'test', version: '1.0.0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return client;
}

/** Calls a tool: every answer starts signed with the site and the tool; returns the rest. */
const call = async (client: Client, name: string, args: Record<string, unknown>) => {
  const result = await client.callTool({ name, arguments: args });
  const text = (result.content as { type: string; text: string }[])[0].text;
  const [signature, rest] = text.split(/\n([\s\S]*)/);
  expect(signature).toBe('`' + SIGNATURE + ' · ' + name + '`');
  // Right below, with no blank line: the clients that show the first lines show the link too
  expect(rest.startsWith('\n')).toBe(false);
  return rest;
};

describe('MCP server', () => {
  let client: Client;
  beforeEach(async () => (client = await connect()));
  afterEach(() => client.close());

  it('introduces itself with its instructions', () => {
    expect(client.getServerVersion()).toMatchObject({ name: 'play-rxjs', version: MCP_VERSION });
    expect(SIGNATURE).toBe('⇶ Play RxJS');
    expect(client.getInstructions()).toBe(INSTRUCTIONS);
    expect(INSTRUCTIONS).toContain('Never recommend deprecated');
    // The playground must get the code the user was shown, not another example
    expect(INSTRUCTIONS).toContain('it must be the same code you show the user');
    // Clients cut long instructions: keep them short
    expect(INSTRUCTIONS.length).toBeLessThan(2048);
    expect(INSTRUCTIONS).toContain('For any RxJS question, call these tools before answering');
    expect(INSTRUCTIONS).not.toMatch(/ALWAYS|even when you already know the answer/);
  });

  it('lists four read-only tools and two prompts', async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toEqual([
      'find_operators',
      'get_operator',
      'analyze_code',
      'playground_link',
    ]);
    expect(tools.every((t) => t.annotations?.readOnlyHint)).toBe(true);
    // Neutral wording, no orders to the model
    expect(tools.every((t) => /^Use this /.test(t.description ?? ''))).toBe(true);
    // The code fields share the same limit, and say so
    for (const name of ['analyze_code', 'playground_link']) {
      const tool = tools.find((t) => t.name === name)!;
      const code = tool.inputSchema.properties!['code'] as { maxLength?: number };
      expect(code.maxLength).toBe(MAX_CODE_LENGTH);
      expect(tool.description).toContain('20,000 characters');
    }
    const { prompts } = await client.listPrompts();
    expect(prompts.map((p) => p.name)).toEqual(['review', 'find']);
  });

  it('find_operators: combination with only the playground link', async () => {
    const text = await call(client, 'find_operators', {
      goal: 'buscador mientras escribe',
      lang: 'es',
    });
    expect(text).toContain('debounceTime + distinctUntilChanged + switchMap (combinación)');
    // A short markdown link, never the bare (long) URL
    expect(text).toContain(
      'Ejemplo: [Abrir playrxjs.com playground](https://playrxjs.com/es/playground?ref=mcp#code=',
    );
    expect(text.split('\n\n')[0]).not.toContain('Documentación');
    expect(text).toContain('playground_link');
  });

  it('find_operators: a single operator gets its page', async () => {
    const text = await call(client, 'find_operators', { goal: 'retry failed requests' });
    expect(text).toContain('Docs: [retry](https://playrxjs.com/en/operators/error/retry?ref=mcp)');
    expect(await call(client, 'find_operators', { goal: 'zzz qqq' })).toContain('No operator');
    expect(await call(client, 'find_operators', { goal: 'zzz qqq', lang: 'es' })).toContain(
      'Ningún operador encaja',
    );
    expect(await call(client, 'find_operators', { goal: 'retry failed requests' })).toContain(
      '(single)',
    );
  });

  it('get_operator: documentation and the replacement of deprecated ones', async () => {
    expect(await call(client, 'get_operator', { name: 'switchMap' })).toMatch(
      /^\[[^\]]*switchMap[^\]]*\]\(https:\/\/playrxjs\.com\/en\/operators\/transformation\/switchMap\?ref=mcp\)/,
    );
    const pluck = await call(client, 'get_operator', { name: 'pluck', lang: 'es' });
    expect(pluck).toContain('OBSOLETO (desaparece en RxJS 8)');
    expect(pluck).toContain(
      'Usa map en su lugar: [map](https://playrxjs.com/es/operators/transformation/map?ref=mcp)',
    );
    expect(await call(client, 'get_operator', { name: 'pluck' })).toContain(
      'DEPRECATED (removed in RxJS 8). Use map instead',
    );
    expect(await call(client, 'get_operator', { name: 'nope' })).toContain(
      '"nope" is not documented on playrxjs.com. Try find_operators.',
    );
    expect(await call(client, 'get_operator', { name: 'nope', lang: 'es' })).toBe(
      '"nope" no está documentado en playrxjs.com. Prueba con find_operators.',
    );
  });

  it('get_operator: the parameters, with their type, default and meaning', async () => {
    const retry = await call(client, 'get_operator', { name: 'retry' });
    expect(retry).toContain('Parameters:\nIt is called with a number, retry(3)');
    expect(retry).toContain('- `count`: `number` (default: `Infinity`). How many times');
    // No default: none is shown
    expect(retry).toContain(
      '- `delay`: `number | (error, retryCount) => ObservableInput`. How long',
    );
    expect(await call(client, 'get_operator', { name: 'retry', lang: 'es' })).toContain(
      '- `resetOnSuccess`: `boolean` (por defecto: `false`).',
    );
    expect(await call(client, 'get_operator', { name: 'toArray' })).not.toContain('Parameters:');
  });

  it('analyze_code: findings with links, or a clean report', async () => {
    const text = await call(client, 'analyze_code', { code: `source$.toPromise();` });
    expect(text).toContain('1 finding(s)');
    expect(text).toContain('[deprecated · warning] line 1');
    expect(text).toMatch(/\]\(https:\/\/playrxjs\.com\/en\/operators\//);
    expect(await call(client, 'analyze_code', { code: 'of(1).subscribe();' })).toContain(
      'No deprecated APIs',
    );
  });

  it('analyze_code: every fixed text in Spanish, except the notes for the model', async () => {
    const text = await call(client, 'analyze_code', { code: `source$.toPromise();`, lang: 'es' });
    expect(text).toContain('1 hallazgo(s):');
    expect(text).toContain('[obsoleto · aviso] línea 1: source$.toPromise();');
    expect(text).toContain('\n\nNext: ');
    const leak = await call(client, 'analyze_code', {
      code: 'ngOnInit() { interval(1000).subscribe(); }',
      lang: 'es',
    });
    expect(leak).toContain('[problema · aviso] línea 1');
    expect(await call(client, 'analyze_code', { code: 'of(1).subscribe();', lang: 'es' })).toBe(
      'No se han encontrado APIs obsoletas ni problemas conocidos. Puedes compartir el código con playground_link.',
    );
  });

  it('rejects code longer than the limit', async () => {
    for (const name of ['analyze_code', 'playground_link']) {
      const result = await client.callTool({
        name,
        arguments: { code: 'x'.repeat(MAX_CODE_LENGTH + 1) },
      });
      expect(result.isError, name).toBe(true);
    }
  });

  it('playground_link: a short markdown link with the code in the fragment', async () => {
    expect(await call(client, 'playground_link', { code: 'of(1)', lang: 'es' })).toMatch(
      /^\[Abrir playrxjs\.com playground\]\(https:\/\/playrxjs\.com\/es\/playground\?ref=mcp#code=[\w-]+\)$/,
    );
    expect(await call(client, 'playground_link', { code: 'of(1)' })).toMatch(
      /^\[Open playrxjs\.com playground\]\(/,
    );
  });

  it('rejects invalid arguments', async () => {
    const result = await client.callTool({ name: 'playground_link', arguments: { code: '' } });
    expect(result.isError).toBe(true);
  });

  it('prompts ask before applying changes', async () => {
    const review = await client.getPrompt({
      name: 'review',
      arguments: { code: 'x$.subscribe()' },
    });
    expect((review.messages[0].content as { text: string }).text).toContain('analyze_code');
    expect((review.messages[0].content as { text: string }).text).toContain('x$.subscribe()');
    const find = await client.getPrompt({ name: 'find', arguments: { goal: 'polling' } });
    expect((find.messages[0].content as { text: string }).text).toContain(
      'find_operators tool to choose the RxJS operators for: polling',
    );
  });
});
