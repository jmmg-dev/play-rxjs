export const LANGS = ['en', 'es'] as const;
export type Lang = (typeof LANGS)[number];
export const DEFAULT_LANG: Lang = 'en';

export function isLang(value: unknown): value is Lang {
  return typeof value === 'string' && (LANGS as readonly string[]).includes(value);
}

export type GroupKey = 'fundamentals' | 'operators' | 'subjects' | 'practice';

export type CategoryKey =
  | 'basicConcepts'
  | 'combination'
  | 'conditional'
  | 'creation'
  | 'error'
  | 'filtering'
  | 'mathematical'
  | 'multicasting'
  | 'transformation'
  | 'utility'
  | 'subjects'
  | 'realLife';

export interface CatalogItem {
  id: string;
  /** Present when the API is deprecated: name of the recommended replacement. */
  deprecated?: string;
  /**
   * Deprecated APIs: the RxJS versions their typings say they will be removed in (`[9, 10]`:
   * "v9 or v10"). Missing when the typings give no version.
   */
  removedIn?: number[];
  /** Introduced in RxJS 7 (not available in RxJS 6). */
  isNew?: boolean;
}

export interface Category {
  key: CategoryKey;
  /** URL path after the language segment, e.g. `operators/filtering`. */
  path: string;
  group: GroupKey;
  icon: IconName;
  items: CatalogItem[];
}

export type UiControl =
  | { kind: 'button'; id: string; label: string; variant?: 'primary' | 'secondary' }
  | { kind: 'input'; id: string; placeholder: string }
  | { kind: 'box'; id: string };

export interface ExampleDef {
  code: string;
  ui?: UiControl[];
}

export type ExampleMap = Record<string, ExampleDef>;

export type IconName =
  | 'atom'
  | 'merge'
  | 'branch'
  | 'sparkles'
  | 'shield'
  | 'filter'
  | 'sigma'
  | 'broadcast'
  | 'shuffle'
  | 'wrench'
  | 'subject'
  | 'rocket';

/**
 * Something an operator takes (in the dictionary of each language, under `<key>.params`):
 * its name as written in code, its type, its value when left out, and what it does (HTML).
 */
export interface OperatorParam {
  name: string;
  type: string;
  default: string;
  description: string;
}
