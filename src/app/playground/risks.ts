/**
 * What a piece of code does that an RxJS example does not usually need: requests to unknown
 * sites, eval, raw sockets, reading stored data, hidden text or loops that never end. Shown
 * before running code that comes from a link, so the visitor can decide.
 *
 * It only informs: code can always be written to hide what it does, so this is no proof that
 * the code is safe. The real protection is the sandbox (an iframe with an opaque origin: no
 * access to this site's cookies, storage or page, no popups, no navigation).
 */
export type RiskKind = 'domains' | 'eval' | 'socket' | 'storage' | 'hidden' | 'loop';

export interface Risk {
  kind: RiskKind;
  /** What was found (the sites, the APIs), for the message. */
  detail: string;
}

/** Sites the examples of this site use: requests to them are expected. */
export const SAFE_HOSTS = [
  'playrxjs.com',
  'jsonplaceholder.typicode.com',
  'pokeapi.co',
  'echo.websocket.org',
  'api.github.com',
];

/** Names reserved for tests and examples (RFC 2606): they never reach a real site. */
const RESERVED = ['test', 'example', 'invalid', 'localhost'];

const isSafe = (host: string) =>
  SAFE_HOSTS.some((safe) => host === safe || host.endsWith(`.${safe}`)) ||
  host.split('.').some((label) => RESERVED.includes(label));

/** Every API in the code that matches one of the patterns, once each, in order. */
function found(code: string, patterns: [RegExp, string][]): string[] {
  return patterns.filter(([pattern]) => pattern.test(code)).map(([, name]) => name);
}

export function findRisks(code: string): Risk[] {
  const risks: Risk[] = [];
  const add = (kind: RiskKind, names: string[]) => {
    if (names.length) risks.push({ kind, detail: [...new Set(names)].join(', ') });
  };

  // Sites written in a string ('https://…', 'wss://…'): a URL in a comment is not a request
  const hosts = [...code.matchAll(/['"`](?:https?|wss?):\/\/([^/'"`\s:?#]+)/gi)].map((m) =>
    m[1].toLowerCase(),
  );
  add(
    'domains',
    hosts.filter((host) => !isSafe(host)),
  );

  add(
    'eval',
    found(code, [
      [/\beval\s*\(/, 'eval'],
      [/\bFunction\s*\(/, 'new Function'],
      [/\bset(?:Timeout|Interval)\s*\(\s*['"`]/, 'setTimeout("…")'],
    ]),
  );

  add(
    'socket',
    found(code, [
      [/\bnew\s+WebSocket\b/, 'WebSocket'],
      [/\bnew\s+EventSource\b/, 'EventSource'],
      [/\bsendBeacon\s*\(/, 'sendBeacon'],
    ]),
  );

  add(
    'storage',
    found(code, [
      [/\bdocument\s*\.\s*cookie\b/, 'document.cookie'],
      [/\blocalStorage\b/, 'localStorage'],
      [/\bsessionStorage\b/, 'sessionStorage'],
      [/\bindexedDB\b/, 'indexedDB'],
    ]),
  );

  add(
    'hidden',
    found(code, [
      [/\batob\s*\(/, 'atob'],
      [/\bString\s*\.\s*fromCharCode\s*\(/, 'String.fromCharCode'],
      [/(?:\\x[0-9a-f]{2}|\\u[0-9a-f]{4}){6,}/i, '\\x… / \\u…'],
      [/[A-Za-z0-9+/=]{200,}/, 'base64'],
    ]),
  );

  add(
    'loop',
    found(code, [
      [/\bwhile\s*\(\s*(?:true|1)\s*\)/, 'while (true)'],
      [/\bfor\s*\(\s*;\s*;\s*\)/, 'for (;;)'],
    ]),
  );

  return risks;
}
