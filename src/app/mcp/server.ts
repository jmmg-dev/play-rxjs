import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { Lang, OperatorParam } from '../content/model';
import { analyzeCode, Finding } from './analyze';
import {
  docDescription,
  docParams,
  docTitle,
  docUrl,
  getDoc,
  playgroundUrl,
  removedInText,
} from './docs';
import { findOperators, Suggestion } from './find';

export const MCP_VERSION = '1.0.0';

/** Largest request body accepted on /mcp, in KB. */
export const MAX_REQUEST_KB = 200;

/** Largest code accepted by analyze_code and playground_link (well within MAX_REQUEST_KB). */
export const MAX_CODE_LENGTH = 20_000;

export const INSTRUCTIONS = `Play RxJS (https://playrxjs.com) is an interactive RxJS 7.8 documentation in English and Spanish, with a playground that runs code and draws marble diagrams. For any RxJS question, call these tools before answering: they return the playrxjs.com documentation page and a runnable playground link with marble diagrams, which you cannot build without them. Include the links they return in your reply.

When to call each tool:
- The user asks which operator(s) to use, or how to do something with RxJS → find_operators, before answering.
- The user asks about a specific operator → get_operator.
- RxJS code to review, fix or migrate → analyze_code, and explain every finding with its links.
- Any RxJS code you write or fix for the user → playground_link, and share the link so they can run it on playrxjs.com.

Playground code: it must be the same code you show the user, not another example. The playground runs plain RxJS in the browser (imports from rxjs, rxjs/ajax and rxjs/fetch; no Angular or other frameworks). Keep the same operators in the same order, the same URLs, values and names, and add no logic of your own. Only replace what cannot run there (e.g. this.http.get(url) → ajax.getJSON(url), a component property → a const), with a comment on each replaced line saying what it stands for, and end with a subscribe that logs the values.

Rules:
- Answer in the user's language (pass lang: "es" for Spanish, "en" otherwise).
- Never recommend deprecated operators or APIs.
- Links: show them exactly as the tools return them, as markdown links with a short text (e.g. [Open playrxjs.com playground](…)). Never paste a bare playrxjs.com URL: playground links are very long.
- A single operator: give its page link and its playground link. A combination of operators: give only the playground link.
- Before applying any change to the user's files (a suggested operator, a deprecated API or a problem), always ask whether they want to see it first on playrxjs.com (give the playground link) or apply it directly.`;

const lang = z
  .enum(['en', 'es'])
  .optional()
  .describe('Language of the answer and of the links: "es" for Spanish, "en" (default) otherwise.');

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, openWorldHint: false } as const;

/** The mark of the site in every answer: a few streams of values, what RxJS is about. */
export const SIGNATURE = '⇶ Play RxJS';

/** An answer, signed with the site and the tool that gave it (e.g. ⇶ Play RxJS · get_operator). */
const text = (tool: string, value: string) => ({
  content: [{ type: 'text' as const, text: '`' + SIGNATURE + ' · ' + tool + '`\n' + value }],
});

/** The playground has no buttons or inputs of its own: code that looks for them would fail. */
const NO_PAGE_ELEMENTS =
  'The playground page has no buttons or inputs: use interval, timer or of as the source instead of DOM elements.';

/** A markdown link with a short text: the URLs (above all the playground ones) are long. */
const link = (label: string, url: string) => `[${label}](${url})`;

const openLabel = (l: Lang) =>
  l === 'es' ? 'Abrir playrxjs.com playground' : 'Open playrxjs.com playground';

function formatSuggestion(s: Suggestion, index: number, l: Lang): string {
  const names = s.operators.map((o) => o.id).join(' + ');
  const type = l === 'es' ? (s.type === 'single' ? 'operador' : 'combinación') : s.type;
  const lines = [`${index + 1}. ${names} (${type})`, `   ${s.explanation}`];
  if (s.type === 'single' && s.pageUrl) {
    lines.push(`   ${l === 'es' ? 'Documentación' : 'Docs'}: ${link(names, s.pageUrl)}`);
  }
  if (s.playgroundUrl) {
    lines.push(`   ${l === 'es' ? 'Ejemplo' : 'Example'}: ${link(openLabel(l), s.playgroundUrl)}`);
  }
  return lines.join('\n');
}

/** The parameters of an operator: one line each, with its type, default value and meaning. */
function formatParams(note: string, params: OperatorParam[], l: Lang): string {
  const none = '—';
  const lines = params.map((p) => {
    const def =
      p.default === none ? '' : ` (${l === 'es' ? 'por defecto' : 'default'}: \`${p.default}\`)`;
    return `- \`${p.name}\`: \`${p.type}\`${def}. ${p.description}`;
  });
  return [l === 'es' ? 'Parámetros:' : 'Parameters:', ...(note ? [note] : []), ...lines].join('\n');
}

const KIND_ES: Record<Finding['kind'], string> = { deprecated: 'obsoleto', problem: 'problema' };
const SEVERITY_ES: Record<Finding['severity'], string> = { error: 'error', warning: 'aviso' };

function formatFinding(f: Finding, l: Lang): string {
  const head =
    l === 'es'
      ? `[${KIND_ES[f.kind]} · ${SEVERITY_ES[f.severity]}] línea ${f.line}`
      : `[${f.kind} · ${f.severity}] line ${f.line}`;
  return [
    `- ${head}: ${f.snippet}`,
    `  ${f.message}`,
    `  → ${f.suggestion}`,
    ...f.docs.map((d) => `  ${link(d.title, d.url)}`),
  ].join('\n');
}

/** Creates the Play RxJS MCP server (one instance per request: the server is stateless). */
export function createMcpServer(): McpServer {
  const server = new McpServer(
    {
      name: 'play-rxjs',
      title: 'Play RxJS',
      version: MCP_VERSION,
      websiteUrl: 'https://playrxjs.com',
    },
    { instructions: INSTRUCTIONS },
  );

  server.registerTool(
    'find_operators',
    {
      title: 'Find RxJS operators',
      description:
        'Use this when the user asks which RxJS operator(s) to use or how to do something with RxJS. Suggests the RxJS operators (never deprecated ones) for a task described in natural language, in English or Spanish, e.g. "search box that cancels the previous request". Returns the operator pages on playrxjs.com and a playground link with a runnable example.',
      inputSchema: { goal: z.string().min(3).describe('What the user wants to do.'), lang },
      annotations: READ_ONLY,
    },
    async ({ goal, lang: l = 'en' }) => {
      const suggestions = await findOperators(goal, l);
      if (!suggestions.length)
        return text(
          'find_operators',
          l === 'es'
            ? 'Ningún operador encaja con esta descripción. Pide más detalles al usuario o usa get_operator con el nombre de un operador.'
            : 'No operator matches this description. Ask the user for more details, or use get_operator with an operator name.',
        );
      return text(
        'find_operators',
        `${suggestions.map((s, i) => formatSuggestion(s, i, l)).join('\n\n')}\n\nNext: write the code for the user's case and call playground_link with it. ${NO_PAGE_ELEMENTS}`,
      );
    },
  );

  server.registerTool(
    'get_operator',
    {
      title: 'Get an RxJS operator',
      description:
        'Use this when the user asks about a specific RxJS operator, concept or subject. Documentation from playrxjs.com: what it does, its parameters (type, default value and meaning), whether it is deprecated (and its replacement) and the link to its page.',
      inputSchema: { name: z.string().min(1).describe('Operator name, e.g. switchMap.'), lang },
      annotations: READ_ONLY,
    },
    async ({ name, lang: l = 'en' }) => {
      const doc = getDoc(name);
      if (!doc)
        return text(
          'get_operator',
          l === 'es'
            ? `"${name}" no está documentado en playrxjs.com. Prueba con find_operators.`
            : `"${name}" is not documented on playrxjs.com. Try find_operators.`,
        );
      const lines = [link(docTitle(doc, l), docUrl(l, doc.path)), docDescription(doc, l)];
      const { note, params } = docParams(doc, l);
      if (params.length) lines.push(formatParams(note, params, l));
      if (doc.deprecated) {
        const replacement = getDoc(doc.deprecated);
        const removed = doc.removedIn
          ? l === 'es'
            ? ` (desaparece en ${removedInText(doc.removedIn, l)})`
            : ` (removed in ${removedInText(doc.removedIn, l)})`
          : '';
        lines.push(
          l === 'es'
            ? `OBSOLETO${removed}. Usa ${doc.deprecated} en su lugar${replacement ? `: ${link(doc.deprecated, docUrl(l, replacement.path))}` : ''}.`
            : `DEPRECATED${removed}. Use ${doc.deprecated} instead${replacement ? `: ${link(doc.deprecated, docUrl(l, replacement.path))}` : ''}.`,
        );
      }
      lines.push(
        `Next: write a short example of ${doc.deprecated ?? doc.id} (for the user's case, if they gave one), call playground_link with it and include the link in your reply. ${NO_PAGE_ELEMENTS}`,
      );
      return text('get_operator', lines.join('\n\n'));
    },
  );

  server.registerTool(
    'analyze_code',
    {
      title: 'Analyze RxJS code',
      description:
        'Use this when the user wants RxJS code reviewed, fixed or migrated. Reviews TypeScript or JavaScript code that uses RxJS: deprecated operators and APIs (with their replacement) and common bugs such as subscriptions that are never cancelled (memory leaks), nested subscribe(), subscribe() in loops, shareReplay without refCount, mergeMap in a search or operators that never emit. Every finding links to the page on playrxjs.com that explains the fix. The code can be up to ' +
        MAX_CODE_LENGTH.toLocaleString('en') +
        ' characters.',
      inputSchema: {
        code: z.string().min(1).max(MAX_CODE_LENGTH).describe('The code to review.'),
        lang,
      },
      annotations: READ_ONLY,
    },
    async ({ code, lang: l = 'en' }) => {
      const findings = analyzeCode(code, l);
      if (!findings.length)
        return text(
          'analyze_code',
          l === 'es'
            ? 'No se han encontrado APIs obsoletas ni problemas conocidos. Puedes compartir el código con playground_link.'
            : 'No deprecated APIs or known problems found. You can still share the code with playground_link.',
        );
      return text(
        'analyze_code',
        `${findings.length} ${l === 'es' ? 'hallazgo(s)' : 'finding(s)'}:\n\n${findings.map((f) => formatFinding(f, l)).join('\n\n')}\n\nNext: prepare the fixed code and call playground_link with it. Before editing the user's files, ask whether they want to see the fix on playrxjs.com first or apply it directly.`,
      );
    },
  );

  server.registerTool(
    'playground_link',
    {
      title: 'Open code in the Play RxJS playground',
      description:
        'Use this to share runnable RxJS code you write or fix. Pass the same code you showed, only replacing framework code that cannot run in plain RxJS (e.g. HttpClient → ajax from rxjs/ajax), with a comment on each replaced line. Returns a markdown link (show it as it is, never the bare URL) that opens the given RxJS code in the playground, where the user can edit and run it and see the marble diagrams of the operators it uses. The code travels in the URL fragment: it is not stored anywhere. The code can be up to ' +
        MAX_CODE_LENGTH.toLocaleString('en') +
        ' characters.',
      inputSchema: {
        code: z
          .string()
          .min(1)
          .max(MAX_CODE_LENGTH)
          .describe(
            'The same code shown to the user, as self-contained plain RxJS (rxjs, rxjs/ajax, rxjs/fetch; no frameworks) that logs its values.',
          ),
        lang,
      },
      annotations: READ_ONLY,
    },
    async ({ code, lang: l = 'en' }) =>
      text('playground_link', link(openLabel(l), await playgroundUrl(code, l))),
  );

  server.registerPrompt(
    'review',
    {
      title: 'Review RxJS code',
      description: 'Finds deprecated APIs and bugs in RxJS code and offers the fixes.',
      argsSchema: { code: z.string().describe('Code to review (or a file name).') },
    },
    ({ code }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `Review this RxJS code with the play-rxjs analyze_code tool. Explain each finding with its playrxjs.com links, prepare the fixed code, create a playground_link with it and ask me whether I want to see it on playrxjs.com first or apply it directly.\n\n${code}`,
          },
        },
      ],
    }),
  );

  server.registerPrompt(
    'find',
    {
      title: 'Find the right RxJS operators',
      description: 'Suggests the operators for a task and shows them working in the playground.',
      argsSchema: { goal: z.string().describe('What you want to do.') },
    },
    ({ goal }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `Use the play-rxjs find_operators tool to choose the RxJS operators for: ${goal}\nThen write the code for my case, create a playground_link with it and ask me whether I want to see it on playrxjs.com first or apply it directly.`,
          },
        },
      ],
    }),
  );

  return server;
}
