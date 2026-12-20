/**
 * How people describe each operator without naming it, in English and Spanish.
 *
 * A hint matches when all its words are in the request, in any order:
 * - `acumul*` is a root (acumular, acumulando…);
 * - `clic|click` are alternatives;
 * - `#` is any number, in digits or words.
 * Words are lowercase and without accents. The more words a hint has, the more it counts.
 */
export const HINTS: Record<string, string[]> = {
  // Combination
  combineLatest: [
    'recalcul* cambi*',
    'recalculat* chang*',
    'cambi* cualquier*|alguno|alguna',
    'any|either chang*',
  ],
  concat: ['primero despues|luego', 'first then', 'termin* primer* empez*|empiece|siguiente'],
  forkJoin: [
    'termin*|complet*|esper*|lleg* dos|ambos|ambas|todos|todas peticion*|llamada*|respuesta*|termin*|cargar',
    'finish*|complet*|wait*|done|ready both|all',
  ],
  merge: [
    'unir|juntar|mezclar|fusionar|combinar flujo*|evento*|fuente*|observable*|boton*',
    'join|merge|mix|combine|put events|streams|sources|buttons|observables one|single|together',
  ],
  race: [
    'respond*|contest*|llegue antes|primero',
    'respon*|answer*|repl* first|fastest',
    'mas rapid*',
    'fastest|quickest',
  ],
  startWith: [
    'valor inicial',
    'initial value',
    'empezar|empiece|comenzar|comience valor',
    'start|starts|begin|begins with value',
  ],
  endWith: ['anadir|agregar|poner|emitir valor final', 'append|add|emit value end'],
  withLatestFrom: [
    'clic|click|pulsar|boton valor|estado|formulario actual|ultimo|coger|leer',
    'click*|button|submit* current|latest value|state|form',
  ],
  zip: [
    'emparej*|parejas',
    'pair|pairs values|streams|each|two',
    'primer* primer* segundo segundo',
    'first first second second',
  ],
  // Conditional
  defaultIfEmpty: [
    'no hay|llega|emite result*|dato*|valor*|nada',
    'if no|empty|nothing result*|data|values|emitted',
    'defecto vaci*',
    'default empty',
  ],
  every: ['todos|todas cumpl*|valid*|mayores', 'all meet|satisfy|pass|match|valid|greater'],
  find: [
    'primer* cumpl*|coincid*',
    'first meet*|match*|satisf*',
    'buscar elemento',
    'find item|element',
  ],
  findIndex: ['posicion|indice elemento|primer*|valor', 'index|position item|element|first'],
  isEmpty: ['no emitido|emite nada', 'esta|es vacio', 'emit* nothing|anything', 'is empty'],
  sequenceEqual: [
    'compar*|iguales|mismo|misma flujos|secuencias|observables',
    'compare|equal|same streams|sequences|observables',
  ],
  throwIfEmpty: ['error vaci*', 'error|throw empty'],
  // Creation
  ajax: [
    'hacer|realizar|lanzar peticion|llamada http|api|ajax|post|get',
    'make|send|do request|call http|api|ajax|post|get',
  ],
  animationFrames: ['animacion*|animar|fotograma*', 'animat*|frames'],
  bindCallback: ['callback* observable|convert*|flujo', 'callback* turn|wrap|stream'],
  defer: [
    'crear momento|cuando|hasta suscri*',
    'create|build time|when|until subscri*',
    'lazy|lazily|perezos*',
  ],
  from: [
    'convert*|pasar|crear array|lista|promesa observable|flujo',
    'convert*|turn|create array|list|promise observable|stream',
    'emitir elementos|elemento array|lista',
    'emit items|item|elements|element array|list',
  ],
  fromEvent: [
    'escuchar|detectar|capturar clic*|click*|evento*|tecla*|boton',
    'listen*|detect|capture click*|event*|button|key*',
    'eventos dom',
    'dom events',
  ],
  iif: [
    'elegir|escoger|decidir|usar observable*|flujo* condicion|segun',
    'choose|pick|decide|use observable*|stream* condition|depending',
  ],
  interval: [
    'cada segundo|segundos|minuto|ms|milisegundos',
    'every second|seconds|minute|ms',
    'emit* cada segundo|segundos|minuto|ms',
    'emit every second|seconds|minute|ms',
  ],
  of: [
    'emitir|observable valores|valor fij*|concretos|constante*',
    'emit|observable fixed|constant|static values|value',
  ],
  range: [
    'numeros del|desde|entre # al|hasta|y',
    'numbers from|between # to|and',
    'rango numeros',
    'range numbers',
  ],
  throwError: ['lanzar|emitir|crear|generar|simular error', 'throw|emit|create|simulate error'],
  timer: [
    'despues|pasados|dentro|tras|pasen # segundo*|minuto*|ms',
    'after|in # second*|minute*|ms',
  ],
  webSocket: [
    'tiempo real',
    'real time',
    'realtime',
    'websocket*',
    'chat',
    'mensajes servidor',
    'push messages|notifications',
  ],
  // Errors
  catchError: [
    'devolver|usar|mostrar error|falla|fallo|fallan',
    'return|show|use error|errors|fails|failure',
    'capturar|controlar|gestionar|tratar|manejar error*|fallo*',
    'handle|catch|recover error*|failure*',
  ],
  retry: [
    'reintent*',
    'repetir|intentar|intentarlo|probar fall*|error|errores|red',
    'repeat|again|try fail*|error|errors|network',
  ],
  // Filtering
  auditTime: [
    'ultimo valor tras|despues|pasado periodo|tiempo|ventana',
    'last|latest value after period|time|window',
  ],
  debounceTime: [
    'dej*|termin*|pare|parar|acab* escrib*|teclear',
    'stop*|finish*|done|pause* typing|writing',
    'inactividad|pausa',
    'inactivity|idle|pause',
  ],
  distinct: [
    'duplicad*',
    'duplicate*',
    'sin repet*',
    'valores|elementos unicos',
    'unique values|items',
  ],
  distinctUntilChanged: [
    'repetid*|iguales|mismo seguid*|consecutiv*',
    'consecutive|row same|repeated|duplicate*|equal',
    'solo cambi* valor|dato|emitir',
    'only chang* value|emit|when',
    'distinto|diferente anterior',
    'different previous',
  ],
  elementAt: ['valor|elemento posicion', 'value|item|element position|nth'],
  filter: [
    'filtrar',
    'descart*',
    'quedar*|dejar|solo|emitir pares|impares|positivos|mayores|menores|validos|cumplan',
    'keep|only|discard|drop|emit even|odd|positive|greater|less|valid|matching',
  ],
  first: ['solo primer* valor|elemento|resultado|clic', 'only first value|item|one|result|click'],
  ignoreElements: [
    'ignor*|saber|importa termin*|complet*|acab* solo',
    'ignor*|know|care complet*|finish*|done|ends only',
  ],
  last: [
    'ultimo valor|resultado termin*|complet*|final|acab*',
    'last|final value|result complet*|finish*|end|ends',
  ],
  sampleTime: [
    'muestra|muestras|muestrear',
    'muestra|muestras|muestrear cada',
    'sample|samples|sampling every|second*',
    'valor reciente|ultimo cada segundo*',
    'latest|recent value every second*',
  ],
  skip: ['salt*|omit*|ignor* primer*', 'skip|ignore|drop first'],
  skipUntil: [
    'ignor*|descart*|no valor*|emitir|nada hasta',
    'ignore|skip|drop|discard|nothing value*|everything|emit until',
  ],
  take: [
    'solo|coger|tomar|quedar*|parar primer*|despues # valor*|elemento*|clic*',
    'only|get|take|stop|keep first|after # value*|item*|click*',
  ],
  takeLast: ['ultimos|ultimas # valor*|elemento*|mensaje*', 'last # value*|item*|message*'],
  takeUntil: [
    'cancel*|parar|pare|terminar|detener hasta|cuando|destru* componente|evento|boton|destru*',
    'cancel*|stop* until|when component|event|button|destroy*',
    'destru* componente',
    'component destroy*',
  ],
  takeWhile: ['mientras cumpl*|condicion|menor|sea', 'while condition|met|true|less|below|valid'],
  throttleTime: [
    'limitar|maximo|mucho segundo|segundos|ms',
    'limit|most per|every|each second|seconds|ms',
    'un|uno evento|clic por segundo',
  ],
  // Mathematical
  count: [
    'contar',
    'cuantos|cuantas valor*|elemento*|emit*|hay',
    'how many',
    'count values|items|elements',
  ],
  max: [
    'mas alto|alta|grande',
    'highest|largest|biggest|maximum',
    'valor|precio|puntuacion maximo|maxima|mayor',
  ],
  min: [
    'mas bajo|baja|pequeno|barato',
    'lowest|smallest|minimum|cheapest',
    'valor|precio minimo|menor',
  ],
  reduce: ['sum* final|termin*|complet*|acab*', 'sum|add|total end|complet*|finish*|once'],
  // Multicasting
  share: [
    'compart* suscripcion|flujo|conexion|fuente|websocket',
    'share|shared|sharing subscription|stream|connection|source|websocket',
  ],
  shareReplay: [
    'no|evitar|sin repet*|duplic* peticion*|llamada*',
    'not|avoid|without repeat*|duplicat* request*|call*',
    'guardar|reutilizar|recordar respuesta|resultado',
    'reuse|remember|store response|result',
  ],
  // Transformation
  bufferCount: ['agrup*|juntar|paquetes|grupos # en|de', 'group*|chunks|batches # at|in|of'],
  bufferTime: [
    'agrup*|juntar|recoger cada segundo*|minuto*|ms',
    'group*|collect|batch every|each second*|minute*|ms',
  ],
  concatMap: [
    'manten*|respet*|perder|conserv* orden',
    'keep*|preserv*|maintain* order',
    'esper* termin*|acab* anterior|siguiente',
    'wait* previous|next finish*|complet*|done',
  ],
  exhaustMap: [
    'ignor* clic*|click*|pulsacion* mientras|hasta',
    'ignor* click* while|until',
    'mientras envi*|proces*|guarda|curso',
    'while submit*|submission|processing|saving|progress|running',
  ],
  expand: [
    'paginad*|paginacion',
    'paginat*',
    'todas|siguiente paginas|pagina',
    'all|every|next pages|page',
    'recursiv*',
  ],
  groupBy: ['agrup* por|segun', 'group* by'],
  map: [
    'transform*|convertir|modificar|multiplicar cada|todos valor|valores|elemento|numero',
    'transform|convert|modify|multiply each|every value|item|number',
    'extraer|obtener|sacar propiedad|campo|nombre',
    'extract|get|pick property|field|name',
  ],
  mergeMap: [
    'simultane*',
    'varias|muchas peticiones|llamadas|descargas simultane*|paralel*|tiempo|vez|esperar',
    'several|many|multiple requests|calls|downloads|files simultaneous*|parallel|once|waiting',
  ],
  pairwise: [
    'compar*|diferencia|calcular anterior|previo',
    'compare|difference|diff previous',
    'valor anterior actual',
    'previous current value',
  ],
  partition: [
    'separar|dividir|partir dos|flujo*|condicion',
    'split|separate|divide two|stream*|condition',
  ],
  scan: [
    'acumul*',
    'accumulat*',
    'contador|marcador',
    'counter|score|tally',
    'llevar cuenta|contador',
    'keep* track|count|counter',
  ],
  switchMap: [
    'cancel*|descart*|abort* antigu*|anterior*|vieja*|previa',
    'cancel*|discard|abort old|older|previous|outdated|stale',
    'peticion|busqueda nueva|nuevo llega|entra',
    'request new arrives|comes|starts',
  ],
  // Utility
  delay: [
    'retras*|retard*',
    'esper* # segundo* antes|emitir|mostrar',
    'wait* # second* before|emit*|show*',
  ],
  finalize: [
    'spinner|cargando|loader',
    'spinner|loading|loader',
    'ocultar|quitar spinner|cargando|loader',
    'hide|remove spinner|loading|loader',
    'tanto|siempre termin*|acab*|final error|falla|pase',
    'always|whether end|finish*|complet* error|fails|happens',
  ],
  firstValueFrom: [
    'async',
    'await',
    'convert* observable promesa',
    'convert|turn observable promise',
  ],
  repeat: [
    'volver suscribir*|empezar termin*|complet*|acab*',
    'subscribe|start again complet*|finish*|ends',
    'repetir # veces',
    'repeat # times',
  ],
  tap: [
    'log|logs|depurar|traza*|consola',
    'debug*|logging|console',
    'sin modific*|cambiar*|alterar*',
    'without chang*|modify*|alter*',
    'efecto* secundario*',
    'side effect*',
  ],
  timeInterval: [
    'tiempo|milisegundos|segundos entre|pasa valor*|clic*|emision*',
    'time|milliseconds between|elapsed value*|click*|emission*',
  ],
  timeout: [
    'no respond*|contest*|llega segundo*|tiempo|minuto*',
    'not|no|doesn respon*|answer*|arrive* second*|time|minute*',
    'tard* mas|demasiado segundo*|tiempo',
    'takes|longer than|too second*|long',
  ],
  timestamp: [
    'hora|fecha valor|llego|cada|emit*',
    'time|date arrived|arrives|emitted value|each',
    'marca tiempo',
  ],
  toArray: [
    'juntar|reunir|recoger|guardar|todos valores|elementos|resultados array|lista',
    'collect|gather|put all|every array|list',
  ],
};

const NUMBER = /^(\d+|one|two|three|four|five|ten|dos|tres|cuatro|cinco|diez)$/;

const matchers = new Map<string, (word: string) => boolean>();

function matcher(token: string): (word: string) => boolean {
  let test = matchers.get(token);
  if (!test) {
    const options = token.split('|');
    test = (word) =>
      options.some((o) =>
        o === '#'
          ? NUMBER.test(word)
          : o.endsWith('*')
            ? word.startsWith(o.slice(0, -1))
            : word === o,
      );
    matchers.set(token, test);
  }
  return test;
}

/** How well a request (its normalized words) fits the hints of an operator; 0 if none matches. */
export function hintScore(id: string, request: string[]): number {
  return (HINTS[id] ?? []).reduce((sum, hint) => {
    const tokens = hint.split(' ');
    return sum + (tokens.every((t) => request.some(matcher(t))) ? tokens.length * 2 : 0);
  }, 0);
}
