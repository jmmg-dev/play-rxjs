/**
 * Code <-> URL fragment encoding shared by the playground page (browser) and the MCP server (Node).
 * The code travels compressed in the fragment (`#code=…`), which browsers never send to the server:
 * nothing is stored and the code stays private to whoever has the link.
 */
const PARAM = 'code';

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const base64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

async function pipeThrough(
  bytes: Uint8Array<ArrayBuffer>,
  stream: GenerateTransformStream,
): Promise<Uint8Array<ArrayBuffer>> {
  const writer = stream.writable.getWriter();
  // Errors (invalid data) surface when reading; these promises would only repeat them
  writer.write(bytes).catch(() => undefined);
  writer.close().catch(() => undefined);
  return new Uint8Array(await new Response(stream.readable).arrayBuffer());
}

type GenerateTransformStream = CompressionStream | DecompressionStream;

/** Compresses the code into a URL-safe string. */
export async function encodeCode(code: string): Promise<string> {
  const bytes = new TextEncoder().encode(code);
  return toBase64Url(await pipeThrough(bytes, new CompressionStream('deflate-raw')));
}

/** Reverses {@link encodeCode}; returns null when the text is not valid encoded code. */
export async function decodeCode(encoded: string): Promise<string | null> {
  try {
    const bytes = await pipeThrough(fromBase64Url(encoded), new DecompressionStream('deflate-raw'));
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

/** Builds the fragment (`code=…`) for a playground URL. */
export async function codeFragment(code: string): Promise<string> {
  return `${PARAM}=${await encodeCode(code)}`;
}

/** Reads the code from a URL fragment (with or without the leading `#`). */
export async function codeFromFragment(
  fragment: string | null | undefined,
): Promise<string | null> {
  const value = new URLSearchParams((fragment ?? '').replace(/^#/, '')).get(PARAM);
  return value ? decodeCode(value) : null;
}
