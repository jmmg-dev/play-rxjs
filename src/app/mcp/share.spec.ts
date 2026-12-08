import { codeFragment, codeFromFragment, decodeCode, encodeCode } from './share';

describe('share', () => {
  const code = `import { of } from 'rxjs';\n// ñ, emojis 🚀 and symbols +/=\nof(1, 2, 3).subscribe(console.log);`;

  it('round-trips the code through a URL-safe string', async () => {
    const encoded = await encodeCode(code);
    expect(encoded).toMatch(/^[\w-]+$/);
    expect(await decodeCode(encoded)).toBe(code);
  });

  it('builds a code= fragment and reads it back with or without #', async () => {
    const fragment = await codeFragment(code);
    expect(fragment.startsWith('code=')).toBe(true);
    expect(await codeFromFragment(fragment)).toBe(code);
    expect(await codeFromFragment(`#${fragment}`)).toBe(code);
    expect(await codeFromFragment(`#other=1&${fragment}`)).toBe(code);
  });

  it('returns null for missing or broken fragments', async () => {
    expect(await codeFromFragment(null)).toBeNull();
    expect(await codeFromFragment(undefined)).toBeNull();
    expect(await codeFromFragment('')).toBeNull();
    expect(await codeFromFragment('#code=')).toBeNull();
    expect(await codeFromFragment('#code=not-valid-deflate')).toBeNull();
    expect(await decodeCode('***')).toBeNull();
  });
});
