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
import { hintScore } from './hints';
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

/** Most suggestions in an answer: a task with several parts matches several recipes. */
const MAX_SUGGESTIONS = 5;
/** Matches by description are less precise: fewer of them. */
const MAX_BY_DESCRIPTION = 3;
/** Naming an operator counts more than describing it. */
const NAME_SCORE = 10;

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

/** Operators whose name is also an everyday English word: in a sentence it is not a mention. */
const EVERYDAY_NAMES = new Set(
  'count empty every expand find first from generate last map max merge min never of race range repeat sample share single skip take window'.split(
    ' ',
  ),
);

/** Whether the request names the operator ("pairwise", "the first operator", "take()"). */
function names(goal: string, query: string, id: string): boolean {
  const name = id.toLowerCase();
  if (!query.includes(` ${name} `)) return false;
  return (
    !EVERYDAY_NAMES.has(name) ||
    query.trim() === name ||
    query.includes(` ${name} operator `) ||
    query.includes(` operador ${name} `) ||
    goal.includes(`${id}(`)
  );
}

/**
 * Suggests the operators for a task described in natural language (English or Spanish).
 * Recipes, hints and operator names go first; the words of the descriptions are only used when
 * none of them matches, because they are much less precise. Deprecated ones are never suggested.
 */
export async function findOperators(
  goal: string,
  lang: Lang,
  limit = MAX_SUGGESTIONS,
): Promise<Suggestion[]> {
  const query = ` ${normalize(goal)} `;
  const request = query.trim().split(' ');
  const queryWords = new Set(words(goal));
  const operatorScore = (id: string) =>
    hintScore(id, request) + (names(goal, query, id) ? NAME_SCORE : 0);

  const recipes = RECIPES.map((recipe) => ({
    score:
      recipe.keywords.reduce(
        (sum, k) => sum + (query.includes(` ${k} `) ? k.split(' ').length * 2 : 0),
        0,
      ) + (recipe.operators.length === 1 ? operatorScore(recipe.operators[0]) : 0),
    build: () => fromRecipe(recipe, lang),
  }));
  const inRecipe = new Set(
    RECIPES.filter((r) => r.operators.length === 1).map((r) => r.operators[0]),
  );
  const available = OPERATOR_DOCS.filter((doc) => !doc.deprecated);
  const operators = available
    .filter((doc) => !inRecipe.has(doc.id))
    .map((doc) => ({
      score: operatorScore(doc.id),
      build: () => single(doc, docDescription(doc, lang), lang),
    }));

  const best = [...recipes, ...operators]
    .filter((o) => o.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
  if (best.length) return Promise.all(best.map((o) => o.build()));

  const byDescription = available
    .map((doc) => {
      const text = new Set(words(`${docTitle(doc, lang)} ${docDescription(doc, lang)}`));
      return { doc, score: [...queryWords].filter((w) => text.has(w)).length };
    })
    .filter((o) => o.score > 1)
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.min(limit, MAX_BY_DESCRIPTION));
  return Promise.all(byDescription.map(({ doc }) => single(doc, docDescription(doc, lang), lang)));
}
