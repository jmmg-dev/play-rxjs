import { FLAT_ITEMS } from '../content/catalog';
import {
  docDescription,
  docParams,
  DOCS,
  docTitle,
  docUrl,
  getDoc,
  OPERATOR_DOCS,
  playgroundUrl,
  REF,
} from './docs';
import { codeFromFragment } from './share';

describe('docs', () => {
  it('keeps every page of the catalog, deprecated ones included', () => {
    expect(DOCS).toHaveLength(FLAT_ITEMS.length);
    expect(getDoc('pluck')?.deprecated).toBe('map');
    expect(OPERATOR_DOCS.every((d) => d.group === 'operators')).toBe(true);
    expect(OPERATOR_DOCS.length).toBeLessThan(DOCS.length);
  });

  it('finds pages ignoring case and spaces', () => {
    expect(getDoc(' SWITCHMAP ')?.path).toBe('operators/transformation/switchMap');
    expect(getDoc('nope')).toBeUndefined();
  });

  it('reads titles and plain-text descriptions per language', () => {
    const doc = getDoc('switchMap')!;
    expect(docTitle(doc, 'en')).toBe('switchMap');
    expect(docDescription(doc, 'es')).not.toMatch(/<[a-z]/);
    expect(docDescription(doc, 'es')).not.toBe(docDescription(doc, 'en'));
    expect(docTitle({ ...doc, id: 'missing' }, 'en')).toBe('missing');
    expect(docDescription({ ...doc, id: 'missing' }, 'en')).toBe('');
  });

  it('reads the parameters of an operator in plain text, with how to call it', () => {
    const { note, params } = docParams(getDoc('retry')!, 'en');
    expect(note).toContain('retry({ count, delay, resetOnSuccess })');
    expect(note).not.toMatch(/<[a-z]/);
    expect(params.map((p) => [p.name, p.type, p.default])).toEqual([
      ['count', 'number', 'Infinity'],
      ['delay', 'number | (error, retryCount) => ObservableInput', '—'],
      ['resetOnSuccess', 'boolean', 'false'],
    ]);
    expect(params[2].description).toBe(
      'With true, the retry count goes back to zero each time a value arrives.',
    );
    expect(docParams(getDoc('retry')!, 'es').params[0].description).toContain('Cuántas veces');
    expect(docParams(getDoc('toArray')!, 'en')).toEqual({ note: '', params: [] });
  });

  it('tags every link as an MCP visit', () => {
    expect(REF).toBe('ref=mcp');
    expect(docUrl('es', 'mcp')).toBe('https://playrxjs.com/es/mcp?ref=mcp');
    expect(docUrl('en', '')).toBe('https://playrxjs.com/en?ref=mcp');
  });

  it('builds playground links with the code in the fragment', async () => {
    const url = await playgroundUrl('of(1).subscribe();', 'en');
    expect(url.startsWith('https://playrxjs.com/en/playground?ref=mcp#code=')).toBe(true);
    expect(await codeFromFragment(new URL(url).hash)).toBe('of(1).subscribe();');
  });
});
