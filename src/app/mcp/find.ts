import { loadExamples } from '../content/catalog';
import { Lang } from '../content/model';
import {
  docDescription,
  docTitle,
  docUrl,
  DocEntry,
  getDoc,
  OPERATOR_DOCS,
  playgroundUrl,
} from './docs';
import { Recipe, recipeCode, RECIPES } from './recipes';

export interface OperatorRef {
  id: string;
  title: string;
  url: string;
}

export interface Suggestion {
  /** `single`: one operator (page + example links). `combination`: several (playground link only). */
  type: 'single' | 'combination';
  operators: OperatorRef[];
  explanation: string;
  /** Page of the operator (single suggestions only). */
  pageUrl?: string;
  /** Playground with a runnable example already loaded. */
  playgroundUrl?: string;
}

/** Lowercase, without accents, words separated by single spaces. */
export function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9$]+/g, ' ')
    .trim();
}

const STOP_WORDS = new Set(
  'the a an to of in on and or for with when that this from my it is be i want need how do de la el los las un una y o en con para por que cuando mi quiero necesito como hacer se lo al del es'.split(
    ' ',
  ),
);

const words = (text: string) =>
  normalize(text)
    .split(' ')
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w));

const ref = (doc: DocEntry, lang: Lang): OperatorRef => ({
  id: doc.id,
  title: docTitle(doc, lang),
  url: docUrl(lang, doc.path),
});

async function exampleCode(doc: DocEntry): Promise<string | undefined> {
  const example = (await loadExamples(doc.category))[doc.id];
  // Examples with their own buttons or inputs only work on their page
  return example && !example.ui?.length ? example.code : undefined;
}

async function single(doc: DocEntry, explanation: string, lang: Lang): Promise<Suggestion> {
  const code = await exampleCode(doc);
  return {
    type: 'single',
    operators: [ref(doc, lang)],
    explanation,
    pageUrl: docUrl(lang, doc.path),
    playgroundUrl: code ? await playgroundUrl(code, lang) : undefined,
  };
}

async function fromRecipe(recipe: Recipe, lang: Lang): Promise<Suggestion> {
  const docs = recipe.operators.map((id) => getDoc(id)!);
  if (docs.length === 1) return single(docs[0], recipe.explanation[lang], lang);
  return {
    type: 'combination',
    operators: docs.map((doc) => ref(doc, lang)),
    explanation: recipe.explanation[lang],
    playgroundUrl: recipe.code ? await playgroundUrl(recipeCode(recipe, lang)!, lang) : undefined,
  };
}

/**
 * Suggests the operators for a task described in natural language (English or Spanish).
 * Curated recipes come first; then operators whose name or description match the words.
 * Deprecated operators are never suggested.
 */
export async function findOperators(goal: string, lang: Lang, limit = 3): Promise<Suggestion[]> {
  const query = ` ${normalize(goal)} `;
  const queryWords = new Set(words(goal));

  const recipes = RECIPES.map((recipe) => ({
    recipe,
    score: recipe.keywords.reduce(
      (sum, k) => sum + (query.includes(` ${k} `) ? k.split(' ').length * 2 : 0),
      0,
    ),
  }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  const suggestions = await Promise.all(recipes.map((r) => fromRecipe(r.recipe, lang)));
  const taken = new Set(suggestions.flatMap((s) => s.operators.map((o) => o.id)));

  if (suggestions.length < limit) {
    const operators = OPERATOR_DOCS.filter((doc) => !doc.deprecated && !taken.has(doc.id))
      .map((doc) => {
        const name = doc.id.toLowerCase();
        const text = new Set(words(`${docTitle(doc, lang)} ${docDescription(doc, lang)}`));
        let score = query.includes(` ${name} `) ? 10 : 0;
        for (const w of queryWords) if (text.has(w)) score++;
        return { doc, score };
      })
      .filter((o) => o.score > 1)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit - suggestions.length);
    for (const { doc } of operators)
      suggestions.push(await single(doc, docDescription(doc, lang), lang));
  }

  return suggestions;
}
