import { findOperators, normalize } from './find';
import { HINTS, hintScore } from './hints';
import { getDoc } from './docs';

/** Operator, and a request for it in Spanish and in English that does not name it. */
const REQUESTS: [string, string, string][] = [
  [
    'combineLatest',
    'actualizar el precio final si cambia alguno de los dos campos',
    'update the final price if either field changes',
  ],
  [
    'concat',
    'reproducir una intro primero y luego el vídeo',
    'play an intro first and then the video',
  ],
  [
    'forkJoin',
    'esperar a que lleguen ambas respuestas para pintar la pantalla',
    'wait for both responses before rendering',
  ],
  ['merge', 'juntar eventos de ratón y de teclado', 'put mouse and keyboard events together'],
  ['race', 'quedarme con el servidor más rápido', 'keep the fastest server'],
  [
    'startWith',
    'que el flujo empiece con un valor vacío',
    'make the stream begin with an empty value',
  ],
  [
    'withLatestFrom',
    'al pulsar guardar, leer el estado actual',
    'when the button is pressed, read the latest state',
  ],
  ['zip', 'formar parejas con los datos de dos flujos', 'make pairs from two streams'],
  [
    'defaultIfEmpty',
    'mostrar un mensaje si no llega ningún dato',
    'show a message if nothing is emitted',
  ],
  ['every', 'saber si todas las notas son mayores que 5', 'know if all grades are greater than 5'],
  [
    'find',
    'encontrar el primer usuario que coincida con el nombre',
    'find the first user that matches the name',
  ],
  ['fromEvent', 'detectar cuándo se pulsa una tecla', 'detect when a key is pressed'],
  ['from', 'emitir uno a uno los elementos de una lista', 'emit the items of a list one by one'],
  ['interval', 'un reloj que se actualice cada segundo', 'a clock that updates every second'],
  ['range', 'generar los números entre 5 y 20', 'generate the numbers between 5 and 20'],
  ['throwError', 'simular un error en un test', 'simulate an error in a test'],
  ['timer', 'cerrar el aviso pasados 5 segundos', 'close the toast after 5 seconds'],
  ['webSocket', 'un chat en tiempo real', 'a real-time chat'],
  [
    'catchError',
    'mostrar un mensaje cuando falla la llamada',
    'show a message when the call fails',
  ],
  ['retry', 'probar otra vez si hay un error', 'try it once more if there is an error'],
  [
    'debounceTime',
    'lanzar la búsqueda cuando termine de teclear',
    'search once they have finished typing',
  ],
  ['throttleTime', 'como mucho una llamada cada 500 ms', 'at most one call every 500 ms'],
  ['distinct', 'quitar elementos duplicados de la lista', 'drop duplicated items from the list'],
  [
    'distinctUntilChanged',
    'emitir solo cuando cambia el valor',
    'emit only when the value changes',
  ],
  ['filter', 'descartar los números negativos', 'only emit the odd numbers'],
  ['first', 'reaccionar solo al primer clic', 'react only to the first click'],
  ['last', 'quedarme con el último resultado al completarse', 'keep the final result when it ends'],
  ['skip', 'omitir la primera emisión', 'ignore the first emission'],
  [
    'skipUntil',
    'no emitir nada hasta que el usuario inicie sesión',
    'discard everything until the user logs in',
  ],
  ['take', 'parar después de 3 clics', 'stop after 3 clicks'],
  [
    'takeUntil',
    'parar el intervalo cuando se pulse un botón',
    'stop the interval when a button is pressed',
  ],
  [
    'takeWhile',
    'continuar mientras el valor sea menor que 10',
    'continue while the value is below 10',
  ],
  ['takeLast', 'ver los últimos 5 mensajes', 'show the last 5 messages'],
  ['count', 'cuántos elementos hay en total', 'how many items there are'],
  ['max', 'encontrar la puntuación más alta', 'find the biggest score'],
  ['min', 'el producto más barato', 'the cheapest product'],
  ['reduce', 'calcular la suma total cuando se complete', 'compute the total once it finishes'],
  ['share', 'compartir la conexión websocket', 'share the websocket connection'],
  ['shareReplay', 'evitar llamadas duplicadas a la api', 'avoid duplicate calls to the api'],
  ['map', 'multiplicar cada número por 10', 'multiply each number by 10'],
  ['mergeMap', 'descargar muchos archivos a la vez sin esperar', 'download many files at once'],
  [
    'concatMap',
    'que cada petición espere a que acabe la anterior',
    'each request waits until the previous one is done',
  ],
  [
    'switchMap',
    'descartar las respuestas anteriores si hay otra búsqueda',
    'discard stale responses',
  ],
  [
    'exhaustMap',
    'no hacer caso a más clics mientras se procesa el pago',
    'ignore more clicks until the payment is done',
  ],
  ['bufferTime', 'recoger los eventos cada 5 segundos', 'collect the events every 5 seconds'],
  ['bufferCount', 'hacer grupos de 10 elementos', 'make batches of 10 items'],
  [
    'expand',
    'pedir la siguiente página hasta que no haya más',
    'request the next page until there are none left',
  ],
  ['groupBy', 'agrupar pedidos según su estado', 'group orders by status'],
  [
    'pairwise',
    'calcular la diferencia con el valor previo',
    'get the difference from the previous value',
  ],
  [
    'partition',
    'dividir los usuarios en dos flujos: activos e inactivos',
    'separate users into two streams',
  ],
  ['scan', 'mostrar el marcador de la partida', 'show the score of a game'],
  ['delay', 'retrasar la aparición del mensaje', 'wait 1 second before showing the message'],
  ['finalize', 'quitar el cargando pase lo que pase', 'remove the loader whatever happens'],
  ['tap', 'depurar lo que pasa por el pipe', 'debug what goes through the pipe'],
  ['repeat', 'repetir la secuencia 3 veces', 'repeat the sequence 3 times'],
  ['timeout', 'fallar si tarda más de 10 segundos', 'fail if it takes longer than 10 seconds'],
  ['timestamp', 'guardar la fecha de cada valor', 'save the date each value arrives'],
  ['toArray', 'guardar todos los resultados en una lista', 'gather all results in a list'],
  ['firstValueFrom', 'convertir un observable en promesa', 'turn an observable into a promise'],
];

describe('HINTS', () => {
  it('belong to documented operators that are not deprecated', () => {
    for (const id of Object.keys(HINTS)) {
      expect(getDoc(id)?.id, id).toBe(id);
      expect(getDoc(id)?.deprecated, id).toBeUndefined();
    }
  });

  it('are already normalized, so they can match', () => {
    for (const word of Object.values(HINTS).flat().join(' ').split(/[ |]/))
      if (word !== '#')
        expect(normalize(word.replace(/\*$/, '')), word).toBe(word.replace(/\*$/, ''));
  });

  it('match roots, alternatives and numbers in any order, only when every word is there', () => {
    expect(hintScore('scan', ['acumulando'])).toBeGreaterThan(0);
    expect(hintScore('timer', ['5', 'seconds', 'after'])).toBeGreaterThan(0);
    expect(hintScore('timer', ['after', 'seconds'])).toBe(0);
    expect(hintScore('unknown', ['after'])).toBe(0);
  });
});

describe('findOperators with everyday requests', () => {
  it.each(REQUESTS)('finds %s', async (id, es, en) => {
    for (const [goal, lang] of [
      [es, 'es'],
      [en, 'en'],
    ] as const) {
      const found = (await findOperators(goal, lang)).flatMap((s) => s.operators.map((o) => o.id));
      expect(found, goal).toContain(id);
    }
  });

  it('does not take everyday English words as operator names', async () => {
    const ids = async (goal: string) =>
      (await findOperators(goal, 'en')).flatMap((s) => s.operators.map((o) => o.id));
    expect(await ids('emit a number every second')).not.toContain('every');
    expect(await ids('every')).toContain('every');
    expect(await ids('what does take() do')).toContain('take');
  });

  it('covers every part of a request with several steps', async () => {
    const goal =
      'ejecutar secuencias en orden y lanzar varios pilotos en paralelo, cada uno con su propio retardo, acumulando la clasificación';
    const found = (await findOperators(goal, 'es')).flatMap((s) => s.operators.map((o) => o.id));
    expect(found).toEqual(expect.arrayContaining(['concat', 'mergeMap', 'scan', 'delay']));
  });

  it('puts the main operator first on a tie', async () => {
    const [first] = await findOperators('retry with delay', 'en');
    expect(first.operators[0].id).toBe('retry');
  });
});
