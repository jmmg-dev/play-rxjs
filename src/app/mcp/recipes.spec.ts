import { getDoc } from './docs';
import { normalize } from './find';
import { COMMENTS_ES, recipeCode, RECIPES } from './recipes';

describe('RECIPES', () => {
  it('have unique ids', () => {
    expect(new Set(RECIPES.map((r) => r.id)).size).toBe(RECIPES.length);
  });

  it.each(RECIPES.map((r) => [r.id, r] as const))(
    '%s only uses documented operators that are not deprecated',
    (_, recipe) => {
      expect(recipe.operators.length).toBeGreaterThan(0);
      for (const id of recipe.operators) {
        const doc = getDoc(id);
        expect(doc, id).toBeDefined();
        expect(doc!.group).toBe('operators');
        expect(doc!.deprecated, id).toBeUndefined();
      }
      expect(recipe.explanation.en).not.toBe('');
      expect(recipe.explanation.es).not.toBe('');
    },
  );

  it('have keywords already normalized, so they can match', () => {
    for (const recipe of RECIPES)
      for (const keyword of recipe.keywords) expect(normalize(keyword)).toBe(keyword);
  });

  it('translate every comment of their examples into Spanish', () => {
    for (const recipe of RECIPES.filter((r) => r.code)) {
      for (const [, comment] of recipe.code!.matchAll(/\/\/ (.+)$/gm))
        expect(COMMENTS_ES[comment], comment).toBeTruthy();
      const es = recipeCode(recipe, 'es')!;
      // Only the comments change
      expect(es.replace(/\/\/.*$/gm, '')).toBe(recipe.code!.replace(/\/\/.*$/gm, ''));
      expect(recipeCode(recipe, 'en')).toBe(recipe.code);
    }
    const typeahead = RECIPES.find((r) => r.id === 'typeahead')!;
    expect(recipeCode(typeahead, 'es')).toContain('// Simula lo que escribe el usuario');
    expect(
      recipeCode(
        RECIPES.find((r) => !r.code)!,
        'es',
      ),
    ).toBeUndefined();
  });

  it('give code to every combination of operators', () => {
    for (const recipe of RECIPES.filter((r) => r.operators.length > 1))
      expect(recipe.code, recipe.id).toBeTruthy();
  });
});
