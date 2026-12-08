import { FLAT_ITEMS } from '../content/catalog';
import { CategoryKey } from '../content/model';

export interface UsedOperator {
  id: string;
  category: CategoryKey;
  /** Path after the language segment, e.g. `operators/transformation/map`. */
  path: string;
  deprecated?: string;
}

const OPERATORS = new Map(
  FLAT_ITEMS.filter(({ category }) => category.group === 'operators').map(({ category, item }) => [
    item.id,
    {
      id: item.id,
      category: category.key,
      path: `${category.path}/${item.id}`,
      deprecated: item.deprecated,
    } satisfies UsedOperator,
  ]),
);

/** A documented operator by its exact name. */
export function findOperator(id: string): UsedOperator | undefined {
  return OPERATORS.get(id);
}

/**
 * Operators documented on the site that the code uses, in order of appearance: names imported
 * from rxjs, or called as functions when the code has no rxjs imports (a snippet).
 * Lightweight on purpose (no parser): it runs in the browser on every edit.
 */
export function detectOperators(code: string): UsedOperator[] {
  const withoutComments = code.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  const imports = [
    ...withoutComments.matchAll(
      /import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*['"]rxjs(?:\/[\w-]+)?['"]/g,
    ),
  ].flatMap((m) => m[1].split(',').map((name) => name.trim().split(/\s+as\s+/)[0]));
  const names = imports.length
    ? imports
    : [...withoutComments.matchAll(/\b([a-zA-Z]+)\s*\(/g)].map((m) => m[1]);
  const used = new Map<string, UsedOperator>();
  for (const name of names) {
    const operator = OPERATORS.get(name);
    if (operator && !used.has(name)) used.set(name, operator);
  }
  return [...used.values()];
}
