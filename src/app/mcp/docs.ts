import { FLAT_ITEMS } from '../content/catalog';
import { CategoryKey, GroupKey, Lang } from '../content/model';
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
  isNew?: boolean;
}

/** Every documented page (operators, concepts, subjects and real-life examples), deprecated included. */
export const DOCS: DocEntry[] = FLAT_ITEMS.map(({ category, item }) => ({
  id: item.id,
  category: category.key,
  group: category.group,
  path: `${category.path}/${item.id}`,
  deprecated: item.deprecated,
  isNew: item.isNew,
}));

const byId = new Map(DOCS.map((doc) => [doc.id.toLowerCase(), doc]));

/** Finds a documented page by id (case insensitive). */
export function getDoc(id: string): DocEntry | undefined {
  return byId.get(id.trim().toLowerCase());
}

/** Operators only (no concepts, subjects or real-life examples). */
export const OPERATOR_DOCS = DOCS.filter((doc) => doc.group === 'operators');

function lookup(lang: Lang, key: string): string {
  let node: unknown = LOCALES[lang];
  for (const part of key.split('.')) node = (node as Record<string, unknown> | undefined)?.[part];
  return typeof node === 'string' ? node : '';
}

/** Title of a page in the given language. */
export function docTitle(doc: DocEntry, lang: Lang): string {
  return lookup(lang, `${doc.category}.${doc.id}.title`) || doc.id;
}

/** Plain-text description of a page in the given language. */
export function docDescription(doc: DocEntry, lang: Lang): string {
  return stripHtml(lookup(lang, `${doc.category}.${doc.id}.description`))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

/** Absolute URL of a documentation page, tagged as an MCP visit. */
export function docUrl(lang: Lang, path: string): string {
  return `${SITE_URL}/${lang}${path ? `/${path}` : ''}?${REF}`;
}

/** Absolute URL of the playground with the given code already loaded. */
export async function playgroundUrl(code: string, lang: Lang): Promise<string> {
  return `${docUrl(lang, 'playground')}#${await codeFragment(code)}`;
}
