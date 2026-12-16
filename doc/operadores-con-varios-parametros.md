# Entradas con más de un parámetro

62 de 152 entradas del catálogo de Play RxJS documentan más de un parámetro. Sale de las tablas de parámetros de `src/app/core/i18n/locales/es.json`.

| Categoría      | Operador                | Nº  | Parámetros                                                                                                        | Notas                                           |
| -------------- | ----------------------- | --- | ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Combinación    | combineLatest           | 2   | `sources`, `resultSelector`                                                                                       |                                                 |
| Combinación    | forkJoin                | 2   | `sources`, `resultSelector`                                                                                       |                                                 |
| Combinación    | merge                   | 2   | `...sources`, `concurrent`                                                                                        |                                                 |
| Combinación    | withLatestFrom          | 2   | `...inputs`, `project`                                                                                            |                                                 |
| Combinación    | zip                     | 2   | `...sources`, `resultSelector`                                                                                    |                                                 |
| Condicionales  | sequenceEqual           | 2   | `compareTo`, `comparator`                                                                                         |                                                 |
| Creación       | ajax                    | 8   | `url`, `method`, `headers`, `body`, `responseType`, `timeout`, `withCredentials`, `queryParams`                   | Campos de un objeto de configuración u observer |
| Creación       | bindCallback            | 2   | `callbackFunc`, `scheduler`                                                                                       |                                                 |
| Creación       | bindNodeCallback        | 2   | `callbackFunc`, `scheduler`                                                                                       |                                                 |
| Creación       | fromEvent               | 4   | `target`, `eventName`, `options`, `resultSelector`                                                                |                                                 |
| Creación       | fromEventPattern        | 3   | `addHandler`, `removeHandler`, `resultSelector`                                                                   |                                                 |
| Creación       | fromFetch               | 2   | `input`, `init`                                                                                                   |                                                 |
| Creación       | generate                | 5   | `initialState`, `condition`, `iterate`, `resultSelector`, `scheduler`                                             |                                                 |
| Creación       | iif                     | 3   | `condition`, `trueResult`, `falseResult`                                                                          |                                                 |
| Creación       | interval                | 2   | `period`, `scheduler`                                                                                             |                                                 |
| Creación       | range                   | 2   | `start`, `count`                                                                                                  |                                                 |
| Creación       | scheduled               | 2   | `input`, `scheduler`                                                                                              |                                                 |
| Creación       | timer                   | 3   | `due`, `intervalDuration`, `scheduler`                                                                            |                                                 |
| Creación       | webSocket               | 8   | `url`, `protocol`, `serializer`, `deserializer`, `openObserver`, `closeObserver`, `closingObserver`, `binaryType` | Campos de un objeto de configuración u observer |
| Errores        | retry                   | 3   | `count`, `delay`, `resetOnSuccess`                                                                                | Campos de un objeto de configuración u observer |
| Filtrado       | auditTime               | 2   | `duration`, `scheduler`                                                                                           |                                                 |
| Filtrado       | debounceTime            | 2   | `dueTime`, `scheduler`                                                                                            |                                                 |
| Filtrado       | distinct                | 2   | `keySelector`, `flushes`                                                                                          |                                                 |
| Filtrado       | distinctUntilChanged    | 2   | `comparator`, `keySelector`                                                                                       |                                                 |
| Filtrado       | distinctUntilKeyChanged | 2   | `key`, `compare`                                                                                                  |                                                 |
| Filtrado       | elementAt               | 2   | `index`, `defaultValue`                                                                                           |                                                 |
| Filtrado       | first                   | 2   | `predicate`, `defaultValue`                                                                                       |                                                 |
| Filtrado       | last                    | 2   | `predicate`, `defaultValue`                                                                                       |                                                 |
| Filtrado       | sampleTime              | 2   | `period`, `scheduler`                                                                                             |                                                 |
| Filtrado       | takeWhile               | 2   | `predicate`, `inclusive`                                                                                          |                                                 |
| Filtrado       | throttle                | 2   | `durationSelector`, `config`                                                                                      |                                                 |
| Filtrado       | throttleTime            | 3   | `duration`, `scheduler`, `config`                                                                                 |                                                 |
| Matemáticos    | reduce                  | 2   | `accumulator`, `seed`                                                                                             |                                                 |
| Multicasting   | connect                 | 2   | `selector`, `config`                                                                                              |                                                 |
| Multicasting   | connectable             | 2   | `source`, `config`                                                                                                |                                                 |
| Multicasting   | multicast               | 2   | `subjectOrSubjectFactory`, `selector`                                                                             | Obsoleto (usa connectable)                      |
| Multicasting   | publishReplay           | 4   | `bufferSize`, `windowTime`, `selector`, `timestampProvider`                                                       | Obsoleto (usa shareReplay)                      |
| Multicasting   | share                   | 4   | `connector`, `resetOnError`, `resetOnComplete`, `resetOnRefCountZero`                                             | Campos de un objeto de configuración u observer |
| Multicasting   | shareReplay             | 4   | `bufferSize`, `windowTime`, `refCount`, `scheduler`                                                               | Campos de un objeto de configuración u observer |
| Transformación | bufferCount             | 2   | `bufferSize`, `startBufferEvery`                                                                                  |                                                 |
| Transformación | bufferTime              | 4   | `bufferTimeSpan`, `bufferCreationInterval`, `maxBufferSize`, `scheduler`                                          |                                                 |
| Transformación | bufferToggle            | 2   | `openings`, `closingSelector`                                                                                     |                                                 |
| Transformación | expand                  | 2   | `project`, `concurrent`                                                                                           |                                                 |
| Transformación | groupBy                 | 4   | `key`, `element`, `duration`, `connector`                                                                         |                                                 |
| Transformación | mergeMap                | 2   | `project`, `concurrent`                                                                                           |                                                 |
| Transformación | mergeMapTo              | 2   | `innerObservable`, `concurrent`                                                                                   | Obsoleto (usa mergeMap)                         |
| Transformación | mergeScan               | 3   | `accumulator`, `seed`, `concurrent`                                                                               |                                                 |
| Transformación | partition               | 2   | `source`, `predicate`                                                                                             |                                                 |
| Transformación | scan                    | 2   | `accumulator`, `seed`                                                                                             |                                                 |
| Transformación | switchScan              | 2   | `accumulator`, `seed`                                                                                             |                                                 |
| Transformación | windowCount             | 2   | `windowSize`, `startWindowEvery`                                                                                  |                                                 |
| Transformación | windowTime              | 4   | `windowTimeSpan`, `windowCreationInterval`, `maxWindowSize`, `scheduler`                                          |                                                 |
| Transformación | windowToggle            | 2   | `openings`, `closingSelector`                                                                                     |                                                 |
| Utilidad       | delay                   | 2   | `due`, `scheduler`                                                                                                |                                                 |
| Utilidad       | firstValueFrom          | 2   | `source`, `config`                                                                                                |                                                 |
| Utilidad       | lastValueFrom           | 2   | `source`, `config`                                                                                                |                                                 |
| Utilidad       | observeOn               | 2   | `scheduler`, `delay`                                                                                              |                                                 |
| Utilidad       | repeat                  | 2   | `count`, `delay`                                                                                                  |                                                 |
| Utilidad       | subscribeOn             | 2   | `scheduler`, `delay`                                                                                              |                                                 |
| Utilidad       | tap                     | 6   | `next`, `error`, `complete`, `subscribe`, `unsubscribe`, `finalize`                                               | Campos de un objeto de configuración u observer |
| Utilidad       | timeout                 | 5   | `each`, `first`, `with`, `meta`, `scheduler`                                                                      | Campos de un objeto de configuración u observer |
| Subjects       | ReplaySubject           | 3   | `bufferSize`, `windowTime`, `timestampProvider`                                                                   |                                                 |

# Ejemplos simplificados

Ejemplos de operadores que usaban otros operadores que no hacían falta para entender el que se explica. Se han quitado para que el ejemplo se centre en su operador.

| Categoría   | Ejemplo           | Qué se ha quitado                         | Cómo queda                                                             |
| ----------- | ----------------- | ----------------------------------------- | ---------------------------------------------------------------------- |
| Filtrado    | filter            | `distinctUntilKeyChanged`                 | Solo `filter((user) => user.age > 3)`                                  |
| Combinación | combineLatest     | `map` (letras)                            | `a$` y `b$` numéricos con `interval` + `take`; se muestra `[0, 0]`     |
| Combinación | combineLatestWith | 2 `map`                                   | Los grados y el porcentaje se calculan en el `subscribe`               |
| Combinación | withLatestFrom    | 2 `map` y el array `colors`               | Muestra el array tal cual: `[1, 0]`, `[2, 1]`…                         |
| Combinación | endWith           | `concatMap` + `delay`                     | `of('Loading', 'Processing', 'Saving')` y después `Done!`              |
| Combinación | raceWith          | `timer` + `map`                           | El respaldo es `of(…).pipe(delay(800))`, igual que la API              |
| Combinación | zipAll            | `map` (emojis)                            | `of('🔥', '⚡', '🚀')`                                                 |
| Creación    | NEVER             | `startWith`, `timeout`, `catchError`      | Un mensaje antes de suscribirse y `NEVER` solo                         |
| Creación    | fromFetch         | `catchError` y la comprobación de errores | Solo `switchMap` para leer el JSON, que es necesario                   |
| Utilidad    | dematerialize     | `materialize`                             | Las notificaciones se escriben como objetos (`kind: 'N'`, `kind: 'C'`) |
| Utilidad    | firstValueFrom    | `map`                                     | `firstValueFrom(interval(1000))`                                       |

# Texto de las canicas

Qué se escribe dentro de cada canica según el valor que emite, y un ejemplo donde verlo. El valor completo se ve siempre al pulsar la canica.

| Caso                                  | Valor                                      | Canica               | Dónde verlo                                      |
| ------------------------------------- | ------------------------------------------ | -------------------- | ------------------------------------------------ |
| Número                                | `1`                                        | `1`                  | `/es/operators/creation/of`                      |
| Letra suelta                          | `'a'`                                      | `a`                  | `/es/operators/combination/concat`               |
| Texto                                 | `'order received'`                         | `order received`     | `/es/basic-concepts/lifecycle`                   |
| Texto de más de 60 caracteres         | `'This sentence is far too long…'`         | Cortado a 60 con `…` | Playground (código de abajo)                     |
| Tecla pulsada                         | `KeyboardEvent`                            | `a`, `Enter`         | `/es/operators/creation/fromEvent` (escribe)     |
| Clic                                  | `PointerEvent`                             | Icono de cursor      | `/es/operators/filtering/audit` (pulsa el botón) |
| Array de hasta 3 números o letras     | `[2, 'b', 5]`                              | `[2, 'b', 5]`        | `/es/operators/combination/forkJoin`             |
| Array de más de 3 números o letras    | `[0, 1, 2, 3, 4]`                          | `[0, 1, 2, …]`       | `/es/operators/utility/toArray`                  |
| Array vacío                           | `[]`                                       | `[]`                 | `/es/operators/transformation/windowCount`       |
| Array con otros valores               | `['John', 40, 'Front end developer']`      | `[…]`                | `/es/operators/combination/zip`                  |
| Objeto de un campo                    | `{ kind: 'C' }`                            | `{kind: 'C'}`        | `/es/operators/utility/dematerialize`            |
| Objeto de varios campos               | `{ userId: 1, id: 1, … }`                  | `{userId: 1, …}`     | `/es/operators/creation/ajax`                    |
| Objeto cortado a 12 caracteres        | `{ name: 'John', age: 2 }`                 | `{name: 'John…}`     | `/es/operators/filtering/filter`                 |
| Objeto con una clave muy larga        | `{ numeroDeIdentificacionFiscal: 'X123' }` | `{numeroDeIde…}`     | Playground (código de abajo)                     |
| Objeto cuyo primer valor es un objeto | `{ user: { id: 1 }, role: 'admin' }`       | `{user: {…}, …}`     | Playground (código de abajo)                     |
| Objeto vacío                          | `{}`                                       | `{}`                 | Playground (código de abajo)                     |
| Instancia sin campos propios          | `Response` de fetch                        | `{…}`                | `/es/operators/creation/fromFetch`               |
| Observable                            | `interval(1000)`                           | `{…}`                | `/es/operators/combination/mergeAll`             |

Código para el playground (`/es/playground`) con los casos que no salen en ningún ejemplo:

```ts
import { of } from 'rxjs';

of(
  'This sentence is far too long to fit inside a single marble on the diagram',
  { user: { id: 1 }, role: 'admin' },
  { numeroDeIdentificacionFiscal: 'X123' },
  {},
  ['x', 'y', 'z', 'w'],
).subscribe((value) => console.log(value));
```

# Canicas que no coinciden con la consola

Ejemplos en los que la canica de la última línea muestra lo que emite el observable, pero el `subscribe` lo transforma antes de escribirlo en la consola. No es un error: el diagrama dibuja los valores del pipe y la consola, lo que hace el código con ellos.

| Ejemplo           | Canica                 | Consola                       | Qué hace el `subscribe`                                       |
| ----------------- | ---------------------- | ----------------------------- | ------------------------------------------------------------- |
| combineLatestWith | `[0, 0]`, `[1, 0]`     | `Temp: 20ºC \| Humidity: 50%` | Calcula los grados (`20 + temp`) y el % (`50 + humidity * 5`) |
| min               | `{name: 'USB …}`       | `Cheapest: USB cable (7 €)`   | Escribe dos campos del objeto en una frase                    |
| buffer            | `[…]` (array de clics) | `3 clicks in 3s`              | Escribe cuántos clics hay en el array (`clicks.length`)       |
| bufferCount       | `[…]` (array de clics) | `5 clicks`                    | Escribe cuántos clics hay en el array (`clicks.length`)       |
| fromEventPattern  | Icono de clic          | `Click at x = 42`             | Escribe la posición del clic (`event.offsetX`)                |

En buffer, bufferCount y fromEventPattern hay que pulsar el botón del ejemplo para verlo.

# Ejemplos que emiten sin fin

Ejemplos cuyo origen no termina nunca (`interval`, `timer` con dos argumentos) y no tienen nada que lo pare (`take`, `takeUntil`…). Siguen emitiendo hasta que se pulsa Detener.

Comprobados en el navegador: arrancan solos y a los 20 segundos siguen emitiendo.

| Categoría      | Ejemplo      | Origen sin fin                                       |
| -------------- | ------------ | ---------------------------------------------------- |
| Creación       | interval     | `interval(2000)`                                     |
| Filtrado       | sample       | `timer(500, 1000)` y `interval(5000)`                |
| Filtrado       | sampleTime   | `timer(500, 1000)`                                   |
| Filtrado       | skipUntil    | `interval(1000)` y `interval(3000)`                  |
| Filtrado       | skipWhile    | `interval(1000)`                                     |
| Transformación | bufferTime   | `timer(500, 1000)`                                   |
| Transformación | window       | `timer(500, 1000)` y `interval(3000)`                |
| Transformación | windowTime   | `timer(500, 1000)`                                   |
| Transformación | windowToggle | `interval(700)`, `interval(3000)` y `interval(2000)` |
| Transformación | windowWhen   | `timer(500, 1000)` y `interval(3000)`                |
| Utilidad       | timeInterval | `interval(1000)`                                     |
| Utilidad       | timestamp    | `interval(1000)`                                     |

Sacados del código, no comprobados en el navegador: no arrancan solos (hay que pulsar Ejecutar) y dependen de clics o teclas.

| Categoría      | Ejemplo     | Qué no termina                                                       |
| -------------- | ----------- | -------------------------------------------------------------------- |
| Creación       | NEVER       | `NEVER`: no emite nada, pero tampoco se completa                     |
| Filtrado       | audit       | Los clics del botón (`fromEvent`), sin fin                           |
| Filtrado       | debounce    | Las teclas (`fromEvent`), sin fin                                    |
| Filtrado       | throttle    | Los clics del botón (`fromEvent`), sin fin                           |
| Transformación | buffer      | Los clics y `interval(3000)`                                         |
| Transformación | bufferWhen  | Los clics y `interval(1000)`                                         |
| Transformación | switchMap   | Tras un clic, `interval(1000)` emite sin fin hasta el siguiente clic |
| Transformación | switchMapTo | Tras un clic, `interval(1000)` emite sin fin hasta el siguiente clic |
