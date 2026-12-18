import { FLAT_ITEMS } from '../content/catalog';
import { CategoryKey, GroupKey, Lang, OperatorParam } from '../content/model';
import en from '../core/i18n/locales/en.json';
import es from '../core/i18n/locales/es.json';
import { stripHtml } from '../core/html';
import { SITE_URL } from '../core/site';
import { codeFragment } from './share';

/** Marks visits that come from the MCP server (the canonical URL of the page does not change). */
export const REF = 'ref=mcp';

const LOCALES: Record<Lang, unknown> = { en, es };

export interface DocEntry {
  id: string;
  category: CategoryKey;
  group: GroupKey;
  /** Path after the language segment, e.g. `operators/transformation/switchMap`. */
  path: string;
  /** Recommended replacement when the API is deprecated. */
  deprecated?: string;
  /** RxJS versions it will be removed in, when the typings say it. */
  removedIn?: number[];
  isNew?: boolean;
}

/** Every documented page (operators, concepts, subjects and real-life examples), deprecated included. */
export const DOCS: DocEntry[] = FLAT_ITEMS.map(({ category, item }) => ({
  id: item.id,
  category: category.key,
  group: category.group,
  path: `${category.path}/${item.id}`,
  deprecated: item.deprecated,
  removedIn: item.removedIn,
  isNew: item.isNew,
}));

/** "RxJS 9" / "RxJS 9 or 10" ("o" in Spanish): when a deprecated API will be removed. */
export function removedInText(versions: number[], lang: Lang): string {
  return 'RxJS ' + versions.join(lang === 'es' ? ' o ' : ' or ');
}

const byId = new Map(DOCS.map((doc) => [doc.id.toLowerCase(), doc]));

/** Finds a documented page by id (case insensitive). */
export function getDoc(id: string): DocEntry | undefined {
  return byId.get(id.trim().toLowerCase());
}

/** Operators only (no concepts, subjects or real-life examples). */
export const OPERATOR_DOCS = DOCS.filter((doc) => doc.group === 'operators');

function lookupNode(lang: Lang, key: string): unknown {
  let node: unknown = LOCALES[lang];
  for (const part of key.split('.')) node = (node as Record<string, unknown> | undefined)?.[part];
  return node;
}

function lookup(lang: Lang, key: string): string {
  const node = lookupNode(lang, key);
  return typeof node === 'string' ? node : '';
}

/** The text of an entry, without its HTML. */
const plain = (html: string) =>
  stripHtml(html).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/** Title of a page in the given language. */
export function docTitle(doc: DocEntry, lang: Lang): string {
  return lookup(lang, `${doc.category}.${doc.id}.title`) || doc.id;
}

/** Plain-text description of a page in the given language. */
export function docDescription(doc: DocEntry, lang: Lang): string {
  return plain(lookup(lang, `${doc.category}.${doc.id}.description`));
}

/**
 * The parameters of an operator (name, type, default and what it does, in plain text) and the
 * note on how to call it, if any. Empty when it takes none.
 */
export function docParams(doc: DocEntry, lang: Lang): { note: string; params: OperatorParam[] } {
  const key = `${doc.category}.${doc.id}`;
  const params = lookupNode(lang, `${key}.params`);
  return {
    note: plain(lookup(lang, `${key}.paramsNote`)),
    params: Array.isArray(params)
      ? (params as OperatorParam[]).map((p) => ({ ...p, description: plain(p.description) }))
      : [],
  };
}

/** Absolute URL of a documentation page, tagged as an MCP visit. */
export function docUrl(lang: Lang, path: string): string {
  return `${SITE_URL}/${lang}${path ? `/${path}` : ''}?${REF}`;
}

/** Absolute URL of the playground with the given code already loaded. */
export async function playgroundUrl(code: string, lang: Lang): Promise<string> {
  return `${docUrl(lang, 'playground')}#${await codeFragment(code)}`;
}
