import { findOperators, normalize } from './find';

describe('normalize', () => {
  it('lowercases, removes accents and punctuation', () => {
    expect(normalize('  ¿Búsqueda   MIENTRAS escribe?! ')).toBe('busqueda mientras escribe');
    expect(normalize('source$')).toBe('source$');
  });
});

describe('findOperators', () => {
  it('suggests a combination with only a playground link', async () => {
    const [first] = await findOperators('a search box that cancels the previous request', 'en');
    expect(first.type).toBe('combination');
    expect(first.operators.map((o) => o.id)).toEqual([
      'debounceTime',
      'distinctUntilChanged',
      'switchMap',
    ]);
    expect(first.pageUrl).toBeUndefined();
    expect(first.playgroundUrl).toMatch(/^https:\/\/playrxjs\.com\/en\/playground\?ref=mcp#code=/);
    expect(first.operators[0].url).toBe(
      'https://playrxjs.com/en/operators/filtering/debounceTime?ref=mcp',
    );
  });

  it('understands Spanish and answers in Spanish', async () => {
    const suggestions = await findOperators(
      'quiero evitar el doble clic en el botón de pagar',
      'es',
    );
    expect(suggestions[0].type).toBe('single');
    expect(suggestions[0].operators[0].id).toBe('exhaustMap');
    expect(suggestions[0].pageUrl).toBe(
      'https://playrxjs.com/es/operators/transformation/exhaustMap?ref=mcp',
    );
    expect(suggestions[0].explanation).toMatch(/[áéíóúñ]|mientras/i);
  });

  it('gives a single operator its page and its example in the playground', async () => {
    const [retry] = await findOperators('retry a failed request', 'en');
    expect(retry.operators[0].id).toBe('retry');
    expect(retry.pageUrl).toContain('/en/operators/error/retry?ref=mcp');
    expect(retry.playgroundUrl).toContain('/en/playground?ref=mcp#code=');
  });

  it('falls back to the operator names and descriptions', async () => {
    const suggestions = await findOperators('pairwise previous and current value', 'en');
    expect(suggestions.map((s) => s.operators[0].id)).toContain('pairwise');
    expect(suggestions.length).toBeLessThanOrEqual(3);
  });

  it('never suggests deprecated operators, even by name', async () => {
    const suggestions = await findOperators('pluck a property with pluck', 'en');
    expect(suggestions.flatMap((s) => s.operators.map((o) => o.id))).not.toContain('pluck');
  });

  it('respects the limit and returns nothing for unrelated text', async () => {
    expect(await findOperators('search with retry, timeout and cache', 'en', 2)).toHaveLength(2);
    expect(await findOperators('zzz qqq', 'en')).toEqual([]);
  });
});
