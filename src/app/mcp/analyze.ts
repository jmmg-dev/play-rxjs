import { parser } from '@lezer/javascript';
import type { SyntaxNode } from '@lezer/common';
import { Lang } from '../content/model';
import { DOCS, docTitle, docUrl, getDoc, removedInText } from './docs';

const tsParser = parser.configure({ dialect: 'ts' });

type Text = Record<Lang, string>;

export interface DocLink {
  title: string;
  url: string;
}

export interface Finding {
  rule: string;
  /** `deprecated`: API to be removed in a later major version. `problem`: a bug or a leak in the code. */
  kind: 'deprecated' | 'problem';
  severity: 'error' | 'warning';
  /** 1-based line where the problem is. */
  line: number;
  /** The code of that line. */
  snippet: string;
  message: string;
  suggestion: string;
  /** Pages of playrxjs.com that explain the alternative. */
  docs: DocLink[];
}

/** Deprecated catalog entries: id -> entry (replacement in `deprecated`, removal version in `removedIn`). */
const DEPRECATED = new Map(DOCS.filter((d) => d.deprecated).map((d) => [d.id, d]));

/** Operators that end the subscription by themselves. */
const LIMITING =
  /\b(takeUntil|takeUntilDestroyed|take|first|takeWhile|single|firstValueFrom|lastValueFrom)\s*\(/;
/** The same operators, inside a pipe(). */
const LIMITING_OPERATORS = new Set([
  'takeUntil',
  'takeUntilDestroyed',
  'take',
  'first',
  'takeWhile',
  'single',
]);
/** Angular observables that never complete while the component lives. */
const ENDLESS_PROPERTIES = [
  /route\.(params|paramMap|queryParams|queryParamMap|data)$/i,
  /router\.events$/i,
  /\.(valueChanges|statusChanges)$/,
];
/** Subjects declared in the code (x = new Subject()): they only complete when someone calls complete(). */
const SUBJECT_DECLARATION = /([\w$]+)\s*!?(?::[^=;]+)?=\s*new\s+(?:Behavior|Replay)?Subject\b/g;
/**
 * A method pasted without its class (`ngOnInit() { … }`, `constructor(…) { … }`): it is parsed
 * inside a class so it reads as a method of a component.
 */
const METHOD_SNIPPET =
  /^\s*(?:(?:public|private|protected|async|override)\s+)*(?!(?:if|for|while|switch|catch|function|return|with)\b)[A-Za-z_$][\w$]*\s*\([^()]*\)\s*(?::[^{;]+)?\{/m;
const SNIPPET_CLASS = 'class Snippet {';
/** Operators that only emit when the source completes. */
const ON_COMPLETE = /\b(toArray|reduce|last|count|max|min|every|isEmpty)\s*\(/;
/** Sources that never complete by themselves. */
const ENDLESS = /\b(interval|fromEvent)\s*\(|\btimer\s*\([^(),]+,[^()]+\)/;

const PUNCTUATION = new Set(['(', ')', ',', 'LineComment', 'BlockComment']);

/** Analyzes TypeScript / JavaScript code that uses RxJS and lists deprecated APIs and common bugs. */
export function analyzeCode(code: string, lang: Lang): Finding[] {
  const snippet = !/\b(class|import)\s/.test(code) && METHOD_SNIPPET.test(code);
  const source = snippet ? SNIPPET_CLASS + code + '\n}' : code;
  /** Positions in `source` are moved by the class added around a method snippet. */
  const offset = snippet ? SNIPPET_CLASS.length : 0;
  const tree = tsParser.parse(source);
  const text = (node: SyntaxNode) => source.slice(node.from, node.to);
  const subjects = new Set([...code.matchAll(SUBJECT_DECLARATION)].map((m) => m[1]));
  const cancelled = /\.unsubscribe\s*\(/.test(code);
  const lineStarts = [0];
  for (let i = 0; i < code.length; i++) if (code[i] === '\n') lineStarts.push(i + 1);
  const lineOf = (pos: number) => {
    let line = 0;
    while (line + 1 < lineStarts.length && lineStarts[line + 1] <= pos) line++;
    return line + 1;
  };

  // Names imported from rxjs (any entry point). Snippets without imports are trusted as RxJS code.
  const imported = new Set<string>();
  let importsRxjs = false;
  const calls: SyntaxNode[] = [];
  tree.iterate({
    enter: (ref) => {
      if (ref.name === 'ImportDeclaration') {
        const node = ref.node;
        const source = node.getChild('String');
        if (source && /^['"]rxjs(\/|['"])/.test(text(source))) {
          importsRxjs = true;
          for (const def of node.getChild('ImportGroup')?.getChildren('VariableDefinition') ?? [])
            imported.add(text(def));
        }
        return false;
      }
      if (ref.name === 'CallExpression') calls.push(ref.node);
      return undefined;
    },
  });
  const fromRxjs = (name: string) => imported.has(name) || !importsRxjs;

  const calleeName = (call: SyntaxNode): string => {
    const callee = call.firstChild!;
    if (callee.name === 'VariableName') return text(callee);
    if (callee.name === 'MemberExpression' && callee.lastChild?.name === 'PropertyName')
      return text(callee.lastChild);
    return '';
  };
  const isMethod = (call: SyntaxNode) => call.firstChild?.name === 'MemberExpression';
  const args = (call: SyntaxNode): SyntaxNode[] => {
    const list: SyntaxNode[] = [];
    for (let n = call.getChild('ArgList')?.firstChild; n; n = n.nextSibling)
      if (!PUNCTUATION.has(n.name)) list.push(n);
    return list;
  };
  const ancestors = function* (node: SyntaxNode) {
    for (let n = node.parent; n; n = n.parent) yield n;
  };
  /** The call that owns an ArgList ancestor (the call this node is an argument of). */
  const enclosingCalls = function* (node: SyntaxNode) {
    for (const a of ancestors(node)) if (a.name === 'ArgList' && a.parent) yield a.parent;
  };

  const calleeOf = (node: SyntaxNode) => (node.name === 'CallExpression' ? calleeName(node) : '');
  /** The start of the chain before subscribe() and the operators of its pipe() calls. */
  const chainOf = (subscribe: SyntaxNode) => {
    let root = subscribe.firstChild!.firstChild!;
    const operators: string[] = [];
    while (root.name === 'CallExpression' && isMethod(root)) {
      const method = calleeName(root);
      if (method === 'pipe') operators.push(...args(root).map(calleeOf));
      else if (method !== 'asObservable') break;
      root = root.firstChild!.firstChild!;
    }
    return { root, operators };
  };

  /** The name of a source that never completes by itself (interval, a Subject, route.params…), or ''. */
  const endless = (root: SyntaxNode, operators: string[]): string => {
    const name = text(root).replace(/[\s?!]/g, '');
    const short = name.replace(/^this\./, '');
    if (root.name === 'CallExpression') {
      const callee = calleeName(root);
      if (!isMethod(root))
        return callee === 'interval' ||
          callee === 'fromEvent' ||
          (callee === 'timer' && args(root).length > 1)
          ? callee
          : '';
      return callee === 'select' && /store$/i.test(text(root.firstChild!.firstChild!))
        ? 'store.select'
        : '';
    }
    if (root.name === 'NewExpression')
      return /^new(Behavior|Replay)?Subject\b/.test(name) ? 'Subject' : '';
    if (ENDLESS_PROPERTIES.some((p) => p.test(name))) return short;
    if (/store$/i.test(name) && operators.includes('select')) return 'store.select';
    if (name.endsWith('$') || subjects.has(name.split('.').pop()!)) return short;
    return '';
  };

  const findings: Finding[] = [];
  const add = (
    node: SyntaxNode,
    rule: string,
    kind: Finding['kind'],
    severity: Finding['severity'],
    message: Text,
    suggestion: Text,
    docIds: string[],
  ) => {
    const line = lineOf(Math.min(Math.max(node.from - offset, 0), code.length));
    const end = lineStarts[line] ?? code.length + 1;
    findings.push({
      rule,
      kind,
      severity,
      line,
      snippet: code.slice(lineStarts[line - 1], end - 1).trim(),
      message: message[lang],
      suggestion: suggestion[lang],
      docs: docIds.flatMap((id) => {
        const doc = getDoc(id);
        return doc ? [{ title: docTitle(doc, lang), url: docUrl(lang, doc.path) }] : [];
      }),
    });
  };

  for (const call of calls) {
    const name = calleeName(call);
    const callArgs = args(call);

    // --- Deprecated APIs ---------------------------------------------------------------
    if (!isMethod(call) && DEPRECATED.has(name) && fromRxjs(name)) {
      const doc = DEPRECATED.get(name)!;
      const replacement = doc.deprecated!;
      const removed = doc.removedIn;
      add(
        call,
        'deprecated-operator',
        'deprecated',
        'warning',
        removed
          ? {
              en: `${name} is deprecated since RxJS 7 and will be removed in ${removedInText(removed, 'en')}.`,
              es: `${name} está obsoleto desde RxJS 7 y desaparecerá en ${removedInText(removed, 'es')}.`,
            }
          : {
              en: `${name} is deprecated since RxJS 7.`,
              es: `${name} está obsoleto desde RxJS 7.`,
            },
        {
          en: `Use ${replacement} instead.`,
          es: `Usa ${replacement} en su lugar.`,
        },
        [replacement, name],
      );
    }

    if (isMethod(call) && name === 'toPromise') {
      add(
        call,
        'to-promise',
        'deprecated',
        'warning',
        {
          en: 'toPromise() is deprecated since RxJS 7 and will be removed in RxJS 8.',
          es: 'toPromise() está obsoleto desde RxJS 7 y desaparecerá en RxJS 8.',
        },
        {
          en: 'Use lastValueFrom(source$, { defaultValue: undefined }), the exact equivalent: without defaultValue, lastValueFrom rejects with EmptyError if the source completes without emitting, while toPromise() resolved undefined. Use firstValueFrom(source$) if you only need the first value.',
          es: 'Usa lastValueFrom(source$, { defaultValue: undefined }), el equivalente exacto: sin defaultValue, lastValueFrom rechaza con EmptyError si la fuente completa sin emitir, mientras que toPromise() resolvía undefined. Usa firstValueFrom(source$) si solo necesitas el primer valor.',
        },
        ['lastValueFrom', 'firstValueFrom'],
      );
    }

    if (isMethod(call) && name === 'subscribe' && callArgs.length > 1) {
      add(
        call,
        'subscribe-callbacks',
        'deprecated',
        'warning',
        {
          en: 'Passing several callbacks to subscribe(next, error, complete) is deprecated.',
          es: 'Pasar varios callbacks a subscribe(next, error, complete) está obsoleto.',
        },
        {
          en: 'Pass an observer object: subscribe({ next, error, complete }).',
          es: 'Pasa un objeto observer: subscribe({ next, error, complete }).',
        },
        ['observableObserverSubscription'],
      );
    }

    if (
      !isMethod(call) &&
      name === 'throwError' &&
      fromRxjs(name) &&
      callArgs.length === 1 &&
      !['ArrowFunction', 'FunctionExpression'].includes(callArgs[0].name)
    ) {
      add(
        call,
        'throw-error-value',
        'deprecated',
        'warning',
        {
          en: 'throwError(error) with a value is deprecated: the error is created even if nobody subscribes.',
          es: 'throwError(error) con un valor está obsoleto: el error se crea aunque nadie se suscriba.',
        },
        {
          en: 'Pass a factory: throwError(() => error).',
          es: 'Pasa una función: throwError(() => error).',
        },
        ['throwError'],
      );
    }

    if (
      !isMethod(call) &&
      (name === 'combineLatest' || name === 'forkJoin') &&
      fromRxjs(name) &&
      callArgs.length > 1 &&
      !['ArrayExpression', 'ObjectExpression'].includes(callArgs[0].name)
    ) {
      add(
        call,
        'rest-arguments',
        'deprecated',
        'warning',
        {
          en: `${name}(a$, b$) with separate arguments is deprecated.`,
          es: `${name}(a$, b$) con argumentos separados está obsoleto.`,
        },
        {
          en: `Pass an array or an object: ${name}([a$, b$]) or ${name}({ a: a$, b: b$ }).`,
          es: `Pasa un array o un objeto: ${name}([a$, b$]) o ${name}({ a: a$, b: b$ }).`,
        },
        [name],
      );
    }

    // --- Problems ------------------------------------------------------------------------
    if (isMethod(call) && name === 'subscribe') {
      const outer = [...enclosingCalls(call)].find((c) => calleeName(c) === 'subscribe');
      if (outer) {
        add(
          call,
          'nested-subscribe',
          'problem',
          'error',
          {
            en: 'subscribe() inside another subscribe(): the inner subscription is never cancelled and responses can arrive out of order.',
            es: 'subscribe() dentro de otro subscribe(): la suscripción interna nunca se cancela y las respuestas pueden llegar desordenadas.',
          },
          {
            en: 'Chain both observables with a flattening operator: switchMap (cancel the previous one), concatMap (in order), mergeMap (in parallel) or exhaustMap (ignore while busy).',
            es: 'Encadena los dos observables con un operador de aplanamiento: switchMap (cancela el anterior), concatMap (en orden), mergeMap (en paralelo) o exhaustMap (ignora mientras trabaja).',
          },
          ['flatteningOperators', 'switchMap', 'concatMap'],
        );
      }

      const loop = [...ancestors(call)].find(
        (a) =>
          ['ForStatement', 'WhileStatement', 'DoStatement'].includes(a.name) ||
          (a.name === 'CallExpression' && ['forEach', 'map'].includes(calleeName(a))),
      );
      if (loop && !outer) {
        add(
          call,
          'subscribe-in-loop',
          'problem',
          'warning',
          {
            en: 'subscribe() inside a loop creates one independent subscription per item that nobody controls or cancels.',
            es: 'subscribe() dentro de un bucle crea una suscripción independiente por elemento que nadie controla ni cancela.',
          },
          {
            en: 'Build a single stream: from(items).pipe(mergeMap(item => request(item))) or forkJoin(items.map(request)).',
            es: 'Crea un único flujo: from(items).pipe(mergeMap(item => request(item))) o forkJoin(items.map(request)).',
          },
          ['mergeMap', 'forkJoin'],
        );
      }

      // A subscription in a component (constructor, ngOnInit or any method) to a source that
      // never completes, with nothing that ends it: no take*/first, not kept nor added to a
      // Subscription that is cancelled.
      const inClass = [...ancestors(call)].some((a) => a.name === 'ClassBody');
      const { root, operators } = chainOf(call);
      const kept = ['AssignmentExpression', 'VariableDeclaration'].includes(
        call.parent?.name ?? '',
      );
      const added = [...enclosingCalls(call)].some((c) => calleeName(c) === 'add');
      const endlessSource = inClass && !outer ? endless(root, operators) : '';
      if (
        endlessSource &&
        !operators.some((o) => LIMITING_OPERATORS.has(o)) &&
        !((kept || added) && cancelled)
      ) {
        add(
          call,
          'missing-unsubscribe',
          'problem',
          'warning',
          {
            en: `This subscription is never cancelled and its source (${endlessSource}) does not complete by itself: it keeps running after the component is destroyed (memory leak).`,
            es: `Esta suscripción nunca se cancela y su origen (${endlessSource}) no se completa solo: sigue funcionando cuando el componente se destruye (fuga de memoria).`,
          },
          {
            en: 'In Angular, add takeUntilDestroyed() before subscribe() (or use the async pipe); elsewhere, takeUntil(destroy$) or keep the Subscription and call unsubscribe().',
            es: 'En Angular, añade takeUntilDestroyed() antes de subscribe() (o usa el pipe async); en otros casos, takeUntil(destroy$) o guarda la Subscription y llama a unsubscribe().',
          },
          ['unsubscribe', 'takeUntil', 'unsubscribeSeveral'],
        );
      }
    }

    if (!isMethod(call) && name === 'shareReplay' && fromRxjs(name)) {
      const config = callArgs[0];
      const refCount =
        config?.name === 'ObjectExpression' && /\brefCount\s*:\s*true\b/.test(text(config));
      if (!refCount) {
        add(
          call,
          'share-replay-refcount',
          'problem',
          'warning',
          {
            en: 'shareReplay without refCount: true keeps the source subscribed forever, even when every subscriber has left (memory leak with endless sources).',
            es: 'shareReplay sin refCount: true mantiene la suscripción al origen para siempre, aunque ya no quede ningún suscriptor (fuga de memoria con orígenes infinitos).',
          },
          {
            en: 'Use shareReplay({ bufferSize: 1, refCount: true }).',
            es: 'Usa shareReplay({ bufferSize: 1, refCount: true }).',
          },
          ['shareReplay', 'share'],
        );
      }
    }

    if (isMethod(call) && name === 'pipe') {
      const steps = callArgs.map((arg) => (arg.name === 'CallExpression' ? calleeName(arg) : ''));
      const debounce = steps.findIndex((s) =>
        ['debounceTime', 'debounce', 'distinctUntilChanged'].includes(s),
      );
      const merge = steps.findIndex((s) => s === 'mergeMap' || s === 'flatMap');
      if (debounce >= 0 && merge > debounce) {
        add(
          callArgs[merge],
          'search-merge-map',
          'problem',
          'warning',
          {
            en: 'mergeMap after debounceTime / distinctUntilChanged (a search or typeahead): old responses are not cancelled and can arrive after newer ones, showing stale results.',
            es: 'mergeMap después de debounceTime / distinctUntilChanged (un buscador): las respuestas antiguas no se cancelan y pueden llegar después de las nuevas, mostrando resultados desfasados.',
          },
          {
            en: 'Use switchMap: it cancels the previous request when a new term arrives.',
            es: 'Usa switchMap: cancela la petición anterior cuando llega un término nuevo.',
          },
          ['switchMap', 'searchApi'],
        );
      }

      const source = call.firstChild!.firstChild ? text(call.firstChild!.firstChild) : '';
      const blocking = steps.findIndex((s) => ON_COMPLETE.test(`${s}(`));
      const limit = steps.findIndex((s) => LIMITING.test(`${s}(`));
      if (ENDLESS.test(source) && blocking >= 0 && (limit < 0 || limit > blocking)) {
        add(
          callArgs[blocking],
          'never-completes',
          'problem',
          'error',
          {
            en: `${steps[blocking]} only emits when the source completes, but ${source.split('(')[0]} never completes: nothing will ever be emitted.`,
            es: `${steps[blocking]} solo emite cuando el origen se completa, pero ${source.split('(')[0]} nunca se completa: no se emitirá nada.`,
          },
          {
            en: `Limit the source before ${steps[blocking]}: take(n), takeUntil(notifier$) or takeWhile(condition).`,
            es: `Limita el origen antes de ${steps[blocking]}: take(n), takeUntil(notifier$) o takeWhile(condición).`,
          },
          ['take', 'takeUntil', steps[blocking]],
        );
      }
    }
  }

  return findings.sort((a, b) => a.line - b.line);
}
