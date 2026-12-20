import { Lang } from '../content/model';

/** A common task solved with one or more operators, with a runnable example for the playground. */
export interface Recipe {
  id: string;
  /** Words or phrases (lowercase, without accents) that describe the task, in English and Spanish. */
  keywords: string[];
  operators: string[];
  explanation: Record<Lang, string>;
  /** Runnable example (only for combinations; single operators use their page's example). */
  code?: string;
}

const SIMULATED_REQUEST = `// Simulates an HTTP request that takes 300 ms
const request = (value: string) => of('response for ' + value).pipe(delay(300));`;

export const RECIPES: Recipe[] = [
  {
    id: 'typeahead',
    keywords: [
      'search',
      'typeahead',
      'autocomplete',
      'as you type',
      'while typing',
      'search box',
      'buscador',
      'busqueda',
      'autocompletar',
      'mientras escribe',
      'al escribir',
      'teclea',
    ],
    operators: ['debounceTime', 'distinctUntilChanged', 'switchMap'],
    explanation: {
      en: 'debounceTime waits until the user stops typing, distinctUntilChanged skips repeated terms and switchMap cancels the previous request when a new term arrives.',
      es: 'debounceTime espera a que el usuario deje de escribir, distinctUntilChanged descarta términos repetidos y switchMap cancela la petición anterior cuando llega un término nuevo.',
    },
    code: `import { concatMap, debounceTime, delay, distinctUntilChanged, from, of, switchMap } from 'rxjs';

// Simulates what the user types: [text, ms since the previous key]
const keys: [string, number][] = [['r', 100], ['rx', 100], ['rxj', 100], ['rxjs', 100], ['rxjs', 600], ['rx', 600]];
const input$ = from(keys).pipe(concatMap(([text, ms]) => of(text).pipe(delay(ms))));

// Simulates a search request that takes 300 ms
const search = (term: string) => of('results for "' + term + '"').pipe(delay(300));

input$
  .pipe(
    debounceTime(300),
    distinctUntilChanged(),
    switchMap((term: string) => search(term)),
  )
  .subscribe((results: string) => console.log(results));`,
  },
  {
    id: 'cancel-previous',
    keywords: [
      'cancel previous',
      'cancel the previous',
      'only the latest',
      'last request',
      'cancelar la anterior',
      'cancelar la peticion anterior',
      'solo la ultima',
      'ultima peticion',
    ],
    operators: ['switchMap'],
    explanation: {
      en: 'switchMap unsubscribes from the previous inner observable (cancelling its request) every time a new value arrives.',
      es: 'switchMap se desuscribe del observable interno anterior (cancelando su petición) cada vez que llega un valor nuevo.',
    },
  },
  {
    id: 'in-order',
    keywords: [
      'in order',
      'one after another',
      'sequential',
      'queue',
      'sequence',
      'en orden',
      'una detras de otra',
      'secuencial',
      'cola',
      'de una en una',
    ],
    operators: ['concatMap'],
    explanation: {
      en: 'concatMap waits for each inner observable to complete before starting the next one, so results keep the original order.',
      es: 'concatMap espera a que cada observable interno se complete antes de empezar el siguiente, así que los resultados mantienen el orden original.',
    },
  },
  {
    id: 'sequences',
    keywords: [
      'sequences',
      'one sequence after another',
      'when the first completes',
      'secuencias',
      'una secuencia detras de otra',
      'cuando termine el primero',
    ],
    operators: ['concat'],
    explanation: {
      en: 'concat subscribes to several known observables one after another: each one starts when the previous one completes.',
      es: 'concat se suscribe a varios observables ya conocidos, uno detrás de otro: cada uno empieza cuando se completa el anterior.',
    },
  },
  {
    id: 'parallel-limit',
    keywords: [
      'parallel',
      'concurrent',
      'at the same time',
      'concurrency',
      'en paralelo',
      'a la vez',
      'simultaneas',
      'concurrencia',
      'limite de peticiones',
    ],
    operators: ['mergeMap'],
    explanation: {
      en: 'mergeMap runs the inner observables in parallel; its second argument limits how many run at the same time.',
      es: 'mergeMap ejecuta los observables internos en paralelo; su segundo argumento limita cuántos se ejecutan a la vez.',
    },
    code: `import { delay, from, mergeMap, of } from 'rxjs';

${SIMULATED_REQUEST}

// 6 requests, at most 2 at the same time
from(['a', 'b', 'c', 'd', 'e', 'f'])
  .pipe(mergeMap((id: string) => request(id), 2))
  .subscribe((response: string) => console.log(response));`,
  },
  {
    id: 'ignore-while-busy',
    keywords: [
      'double click',
      'double submit',
      'ignore while',
      'prevent double',
      'while busy',
      'doble clic',
      'doble click',
      'doble envio',
      'ignorar mientras',
      'evitar doble',
      'mientras trabaja',
      'boton de pagar',
    ],
    operators: ['exhaustMap'],
    explanation: {
      en: 'exhaustMap ignores new values while the current inner observable is still running: ideal to avoid sending a form twice.',
      es: 'exhaustMap ignora los valores nuevos mientras el observable interno actual sigue en marcha: ideal para no enviar un formulario dos veces.',
    },
  },
  {
    id: 'wait-all',
    keywords: [
      'wait for all',
      'all requests',
      'several requests',
      'combine results',
      'join results',
      'esperar a todas',
      'todas las peticiones',
      'varias peticiones',
      'combinar resultados',
      'juntar resultados',
    ],
    operators: ['forkJoin'],
    explanation: {
      en: 'forkJoin runs every observable in parallel and emits once, with the last value of each, when all of them have completed.',
      es: 'forkJoin ejecuta todos los observables en paralelo y emite una sola vez, con el último valor de cada uno, cuando todos se han completado.',
    },
  },
  {
    id: 'latest-of-several',
    keywords: [
      'latest values',
      'combine filters',
      'several streams',
      'whenever any changes',
      'form filters',
      'ultimos valores',
      'combinar filtros',
      'varios flujos',
      'cuando cambie cualquiera',
      'filtros',
    ],
    operators: ['combineLatest'],
    explanation: {
      en: 'combineLatest emits the latest value of every stream each time any of them changes (once all have emitted at least once).',
      es: 'combineLatest emite el último valor de cada flujo cada vez que cualquiera cambia (cuando todos han emitido al menos una vez).',
    },
  },
  {
    id: 'retry',
    keywords: [
      'retry',
      'try again',
      'reconnect',
      'retries',
      'reintentar',
      'volver a intentar',
      'reintentos',
      'reconectar',
    ],
    operators: ['retry'],
    explanation: {
      en: 'retry({ count, delay }) resubscribes to the source when it fails, a limited number of times and waiting between attempts.',
      es: 'retry({ count, delay }) se vuelve a suscribir al origen cuando falla, un número limitado de veces y esperando entre intentos.',
    },
  },
  {
    id: 'fallback',
    keywords: [
      'handle error',
      'catch error',
      'fallback',
      'default value on error',
      'manejar error',
      'capturar error',
      'valor por defecto',
      'si falla',
    ],
    operators: ['catchError'],
    explanation: {
      en: 'catchError replaces a failing observable with another one (a default value, a cached value or EMPTY) so the stream does not die.',
      es: 'catchError sustituye un observable que falla por otro (un valor por defecto, uno en caché o EMPTY) para que el flujo no muera.',
    },
  },
  {
    id: 'timeout',
    keywords: [
      'timeout',
      'takes too long',
      'too slow',
      'time limit',
      'tiempo limite',
      'tarda demasiado',
      'tarda mucho',
      'limite de tiempo',
    ],
    operators: ['timeout'],
    explanation: {
      en: 'timeout fails (or switches to another observable) when the source takes longer than the given time.',
      es: 'timeout falla (o cambia a otro observable) cuando el origen tarda más del tiempo indicado.',
    },
  },
  {
    id: 'cache',
    keywords: [
      'cache',
      'share',
      'avoid duplicate requests',
      'same request twice',
      'multiple subscribers',
      'cachear',
      'compartir',
      'peticion duplicada',
      'dos veces la misma peticion',
      'varios suscriptores',
    ],
    operators: ['shareReplay'],
    explanation: {
      en: 'shareReplay({ bufferSize: 1, refCount: true }) shares one subscription among every subscriber and replays the last value to late ones.',
      es: 'shareReplay({ bufferSize: 1, refCount: true }) comparte una única suscripción entre todos los suscriptores y repite el último valor a los que llegan tarde.',
    },
  },
  {
    id: 'polling',
    keywords: [
      'polling',
      'every few seconds',
      'periodically',
      'refresh every',
      'poll',
      'cada x segundos',
      'cada pocos segundos',
      'periodicamente',
      'refrescar cada',
      'consultar cada',
    ],
    operators: ['timer', 'switchMap'],
    explanation: {
      en: 'timer(0, period) ticks periodically and switchMap launches the request on every tick, cancelling the previous one if it is still running.',
      es: 'timer(0, periodo) emite periódicamente y switchMap lanza la petición en cada tick, cancelando la anterior si sigue en marcha.',
    },
    code: `import { delay, of, switchMap, take, timer } from 'rxjs';

${SIMULATED_REQUEST}

// Asks every second (take(4) only to finish the example)
timer(0, 1000)
  .pipe(
    take(4),
    switchMap((tick: number) => request('poll #' + tick)),
  )
  .subscribe((response: string) => console.log(response));`,
  },
  {
    id: 'unsubscribe',
    keywords: [
      'unsubscribe',
      'memory leak',
      'destroy',
      'ngondestroy',
      'clean up subscription',
      'desuscribir',
      'desuscribirse',
      'fuga de memoria',
      'destruir componente',
      'limpiar suscripcion',
    ],
    operators: ['takeUntil'],
    explanation: {
      en: 'takeUntil(notifier$) completes the stream when the notifier emits (in Angular, takeUntilDestroyed() does it when the component is destroyed).',
      es: 'takeUntil(notifier$) completa el flujo cuando el notificador emite (en Angular, takeUntilDestroyed() lo hace al destruirse el componente).',
    },
  },
  {
    id: 'throttle-events',
    keywords: [
      'scroll',
      'resize',
      'mousemove',
      'too many events',
      'limit events',
      'throttle',
      'demasiados eventos',
      'limitar eventos',
      'raton',
    ],
    operators: ['throttleTime'],
    explanation: {
      en: 'throttleTime lets one value through and then ignores the rest for the given time: perfect for scroll, resize or mouse events.',
      es: 'throttleTime deja pasar un valor e ignora el resto durante el tiempo indicado: perfecto para eventos de scroll, resize o ratón.',
    },
  },
  {
    id: 'autosave',
    keywords: [
      'autosave',
      'auto save',
      'save automatically',
      'save draft',
      'autoguardado',
      'guardar automaticamente',
      'guardar borrador',
      'autoguardar',
    ],
    operators: ['debounceTime', 'distinctUntilChanged', 'concatMap'],
    explanation: {
      en: 'debounceTime waits for a pause, distinctUntilChanged skips saving the same content twice and concatMap queues the saves so they never overlap.',
      es: 'debounceTime espera a una pausa, distinctUntilChanged evita guardar dos veces lo mismo y concatMap pone los guardados en cola para que nunca se solapen.',
    },
    code: `import { concatMap, debounceTime, delay, distinctUntilChanged, from, of } from 'rxjs';

// Simulates the content of the form: [text, ms since the previous change]
const edits: [string, number][] = [['H', 100], ['Hi', 100], ['Hi!', 900], ['Hi!', 900], ['Hi all', 900]];
const form$ = from(edits).pipe(concatMap(([text, ms]) => of(text).pipe(delay(ms))));

// Simulates a save request that takes 500 ms
const save = (text: string) => of('saved "' + text + '"').pipe(delay(500));

form$
  .pipe(
    debounceTime(500),
    distinctUntilChanged(),
    concatMap((text: string) => save(text)),
  )
  .subscribe((result: string) => console.log(result));`,
  },
  {
    id: 'countdown',
    keywords: [
      'countdown',
      'count down',
      'timer',
      'seconds left',
      'cuenta atras',
      'temporizador',
      'segundos restantes',
    ],
    operators: ['timer', 'take', 'map'],
    explanation: {
      en: 'timer(0, 1000) ticks every second, take limits the number of ticks and map turns each tick into the seconds left.',
      es: 'timer(0, 1000) emite cada segundo, take limita el número de ticks y map convierte cada tick en los segundos restantes.',
    },
    code: `import { map, take, timer } from 'rxjs';

const seconds = 5;

timer(0, 1000)
  .pipe(
    take(seconds + 1),
    map((tick: number) => seconds - tick),
  )
  .subscribe({
    next: (left: number) => console.log(left + ' s'),
    complete: () => console.log('Time is up!'),
  });`,
  },
  {
    id: 'batch',
    keywords: [
      'batch',
      'group values',
      'buffer',
      'every n values',
      'in chunks',
      'agrupar valores',
      'lotes',
      'por lotes',
      'cada n valores',
      'en bloques',
    ],
    operators: ['bufferCount'],
    explanation: {
      en: 'bufferCount (or bufferTime) collects values and emits them together as an array.',
      es: 'bufferCount (o bufferTime) acumula valores y los emite juntos en un array.',
    },
  },
  {
    id: 'state',
    keywords: [
      'state',
      'accumulate',
      'accumulates',
      'accumulating',
      'accumulated',
      'running total',
      'store',
      'redux',
      'estado',
      'acumular',
      'acumula',
      'acumulando',
      'acumulado',
      'acumulada',
      'total acumulado',
      'ir sumando',
    ],
    operators: ['scan'],
    explanation: {
      en: 'scan keeps an accumulated state and emits it after every value, like reduce but without waiting for the source to complete.',
      es: 'scan mantiene un estado acumulado y lo emite tras cada valor, como reduce pero sin esperar a que el origen se complete.',
    },
  },
  {
    id: 'to-promise',
    keywords: ['promise', 'await', 'async await', 'first value', 'promesa', 'primer valor'],
    operators: ['firstValueFrom'],
    explanation: {
      en: 'firstValueFrom (or lastValueFrom) turns an observable into a promise you can await. They replace the deprecated toPromise().',
      es: 'firstValueFrom (o lastValueFrom) convierte un observable en una promesa que puedes usar con await. Sustituyen al obsoleto toPromise().',
    },
  },
  // Last on purpose: on a tie, the main operator goes first (retry with delay -> retry)
  {
    id: 'delay',
    keywords: [
      'delay',
      'delays',
      'delayed',
      'retardo',
      'retardos',
      'retraso',
      'retrasos',
      'retrasar',
    ],
    operators: ['delay'],
    explanation: {
      en: 'delay shifts every value of the source by the given time. Applied to each inner observable, each one can have its own delay.',
      es: 'delay retrasa todos los valores del origen el tiempo indicado. Aplicado a cada observable interno, cada uno puede tener su propio retardo.',
    },
  },
];

/** The comments of the recipe examples in Spanish: the code itself is the same in both languages. */
export const COMMENTS_ES: Record<string, string> = {
  'Simulates an HTTP request that takes 300 ms': 'Simula una petición HTTP que tarda 300 ms',
  'Simulates what the user types: [text, ms since the previous key]':
    'Simula lo que escribe el usuario: [texto, ms desde la tecla anterior]',
  'Simulates a search request that takes 300 ms':
    'Simula una petición de búsqueda que tarda 300 ms',
  '6 requests, at most 2 at the same time': '6 peticiones, como mucho 2 a la vez',
  'Asks every second (take(4) only to finish the example)':
    'Pregunta cada segundo (take(4) solo para que el ejemplo termine)',
  'Simulates the content of the form: [text, ms since the previous change]':
    'Simula el contenido del formulario: [texto, ms desde el cambio anterior]',
  'Simulates a save request that takes 500 ms': 'Simula una petición de guardado que tarda 500 ms',
};

/** The example of a recipe in the given language (only its comments change). */
export function recipeCode(recipe: Recipe, lang: Lang): string | undefined {
  if (!recipe.code || lang === 'en') return recipe.code;
  return recipe.code.replace(/\/\/ (.+)$/gm, (line, comment: string) =>
    COMMENTS_ES[comment] ? `// ${COMMENTS_ES[comment]}` : line,
  );
}
