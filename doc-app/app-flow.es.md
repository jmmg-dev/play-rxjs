# Cómo funciona Play RxJS por dentro

Esta guía sigue el código de Play RxJS desde que llega una URL hasta que el ejemplo de un operador se ejecuta y dibuja sus canicas, para que alguien que no conoce Angular sepa qué archivo abrir. Para instalarlo y arrancarlo, mira el [README](../README.md). [English version](app-flow.en.md).

## Índice

1. [Lo mínimo de Angular](#lo-mínimo-de-angular)
2. [Mapa del proyecto](#mapa-del-proyecto)
3. [Cómo se encajan las piezas](#cómo-se-encajan-las-piezas)
4. [Cómo se comunican](#cómo-se-comunican)
5. [Recorrido completo de una página](#recorrido-completo-de-una-página)
6. [Las demás rutas](#las-demás-rutas)
7. [Paso a paso: añadir un operador](#paso-a-paso-añadir-un-operador)
8. [Qué tocar para cada cambio](#qué-tocar-para-cada-cambio)
9. [Errores típicos](#errores-típicos)
10. [Librerías](#librerías)
11. [Glosario](#glosario)

## Lo mínimo de Angular

- **Componente**: una clase con `@Component` que junta una plantilla HTML, estilos y lógica. Aquí todos son _standalone_: cada uno declara en `imports` lo que usa su plantilla, sin módulos.
- **De la URL al archivo**: no hay carpetas que decidan las rutas. La tabla de [`app.routes.ts`](../src/app/app.routes.ts) dice qué componente se carga para cada URL; las rutas de operadores se generan a partir del catálogo de [`catalog.ts`](../src/app/content/catalog.ts).
- **`router-outlet`**: el hueco donde el router pinta el componente de la ruta hija. Hay dos anidados: el de [`app.ts`](../src/app/app.ts) y el del marco común, [`shell.ts`](../src/app/layout/shell.ts).
- **Guard** (`canMatch`) y **resolver** (`resolve`): funciones que el router ejecuta antes de entrar en una ruta. El guard decide si la ruta encaja; el resolver carga datos (el diccionario del idioma, el código del ejemplo) y los entrega a la página.
- **Inyección de dependencias**: un servicio con `@Injectable({ providedIn: 'root' })` existe una sola vez y cualquier componente lo pide con `inject(Clase)`. Así comparten estado `I18n`, `Nav` y `Seo`.
- **Señales**: `signal()` guarda un valor, `computed()` deriva otro y `effect()` reacciona a sus cambios. Con ellas la plantilla sabe qué repintar (la app es _zoneless_: no hay `zone.js`).
- **`input()` y `output()`**: las propiedades que un componente recibe de su padre (`[code]="…"`) y los eventos que le emite (`(traceData)="…"`). Con `withComponentInputBinding` el router también rellena los `input()` de la página con los parámetros y datos de la ruta.
- **Servidor y navegador**: con SSR (_server-side rendering_) Angular genera el HTML en Node. Casi todas las páginas se prerenderizan al compilar (SSG); las demás las renderiza [`server.ts`](../src/server.ts) al pedirlas. En el navegador la página se **hidrata**: Angular reutiliza ese HTML y le engancha los eventos. Lo que solo puede ir en el navegador (el editor, el `iframe` que ejecuta el código, las cookies) va dentro de `afterNextRender` o tras comprobar `isPlatformBrowser`.

## Mapa del proyecto

```
src/
  main.ts                 arranque en el navegador
  main.server.ts          arranque en el servidor (SSR y prerender)
  server.ts               servidor Express: redirección de /, MCP, sitemap, estáticos y SSR
  index.html              HTML base; lee la cookie del menú antes de pintar
  styles.scss             estilos globales y fuentes
  app/
    app.config.ts         router, hidratación y desplazamiento a anclas
    app.routes.ts         tabla de rutas, guards y resolvers
    app.routes.server.ts  qué se prerenderiza y qué se renderiza al pedirlo
    content/              catálogo de secciones y operadores, y el código de cada ejemplo
    core/                 servicios comunes: idioma, navegación, SEO, sitemap
      i18n/locales/       los textos en es.json y en.json
    layout/               marco común: cabecera, menú lateral, pie, buscador, idiomas
    pages/                una página por tipo de ruta
    playground/           editor, sandbox que ejecuta el código y diagramas de canicas
    mcp/                  servidor MCP para asistentes de IA
    shared/               migas de pan e iconos
api/index.mjs             función de Vercel que llama a server.ts
public/                   imágenes, fuentes, robots.txt; vendor/ recibe el bundle de RxJS al compilar
```

## Cómo se encajan las piezas

Para `/es/operators/transformation/switchMap`:

```
App                       app.ts: solo un <router-outlet>
└─ Shell                  ruta ':lang' (langGuard + i18nResolver)
   ├─ Header, Sidebar, Footer, SearchPalette
   └─ <main><router-outlet>
      └─ OperatorPage     ruta 'operators/transformation/:id' (itemGuard + exampleResolver)
         ├─ Breadcrumbs
         ├─ Playground    editor, botones, consola y el iframe del sandbox
         └─ LiveMarbles   un SVG por cadena de operadores que se ha ejecutado
```

Lo decide [`app.routes.ts`](../src/app/app.routes.ts): la ruta `:lang` carga `Shell` y sus hijas se cargan dentro de su `router-outlet`. Cada página es un `loadComponent` con `import()`, así que su código se descarga solo al visitarla.

## Cómo se comunican

| De → a                  | Mecanismo                         | Ejemplo en el proyecto                                                                                                                                                                                                        |
| ----------------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| URL → página            | Parámetros de ruta como `input()` | `:lang`, `:id` y `data.category` llegan a `OperatorPage` como `id()` y `category()`                                                                                                                                           |
| Resolver → página       | Dato resuelto como `input()`      | `exampleResolver` devuelve el ejemplo y la página lo recibe en `example()`                                                                                                                                                    |
| Página → componente     | `input()`                         | `OperatorPage` pasa `[code]`, `[ui]` y `[trace]` a `app-playground`                                                                                                                                                           |
| Componente → página     | `output()`                        | `Playground` emite `traceData`, `runEnd` y `cleared`, que la página manda a `LiveTrace`                                                                                                                                       |
| Página ↔ hijos          | Objeto con señales                | `trace = new LiveTrace()` en la página; `LiveMarbles` recibe `trace.main()`                                                                                                                                                   |
| Cualquiera ↔ cualquiera | Servicio inyectado                | `I18n.lang()`, `Nav.sidebarCollapsed()`, `Seo.update()`                                                                                                                                                                       |
| Plantilla → textos      | Pipe `t`                          | `{{ 'ui.params.title' \| t }}` en [`operator-page.html`](../src/app/pages/operator-page.html)                                                                                                                                 |
| App ↔ sandbox           | `postMessage` con el `iframe`     | `Sandbox` manda `run` y `control`; el iframe responde `ready`, `log`, `trace` e `idle`                                                                                                                                        |
| Playground → página     | Fragmento de la URL               | El código compartido va en `#code=…` y lo lee `codeFromFragment` en [`share.ts`](../src/app/mcp/share.ts)                                                                                                                     |
| Preferencias            | Cookies                           | `lang` lo guarda [`lang-switch.ts`](../src/app/layout/lang-switch.ts); `prx_sidebar` (menú contraído) lo guarda [`nav.service.ts`](../src/app/core/nav.service.ts) y lo lee [`index.html`](../src/index.html) antes de pintar |
| Estado → CSS            | Clase en `<html>`                 | `sidebar-collapsed`, que pone `Nav` y usan los estilos de `Shell`                                                                                                                                                             |

## Recorrido completo de una página

La página de `switchMap` en español, `/es/operators/transformation/switchMap`: es una página de operador, el camino que siguen casi todas. Su ejemplo tiene un botón, así que espera a que se pulse.

### Construcción

| Fichero                                                   | Función        | Qué hace                                                                                                      |
| --------------------------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------- |
| [`catalog.ts`](../src/app/content/catalog.ts)             | `CATEGORIES`   | Registra la categoría `transformation` con `path: 'operators/transformation'` y el item `{ id: 'switchMap' }` |
| [`app.routes.server.ts`](../src/app/app.routes.server.ts) | `serverRoutes` | Pide prerenderizar `:lang/operators/transformation/:id` para cada idioma y cada item del catálogo             |
| [`main.server.ts`](../src/main.server.ts)                 | `bootstrap`    | Arranca la app en Node con la configuración de servidor para generar cada HTML                                |
| [`app.config.server.ts`](../src/app/app.config.server.ts) | `config`       | Une la configuración común con `provideServerRendering(withRoutes(serverRoutes))`                             |
| [`angular.json`](../angular.json)                         | `vendor`       | Copia `node_modules/rxjs/dist/bundles` a `/vendor`, de donde el sandbox carga RxJS                            |

### Petición

| Fichero                         | Función      | Qué hace                                                                                                              |
| ------------------------------- | ------------ | --------------------------------------------------------------------------------------------------------------------- |
| [`vercel.json`](../vercel.json) | `rewrites`   | En Vercel, lo que no es un archivo estático ni una página prerenderizada va a `/api`                                  |
| [`index.mjs`](../api/index.mjs) | `handler`    | Importa el servidor compilado y le pasa la petición                                                                   |
| [`server.ts`](../src/server.ts) | `reqHandler` | Express: añade cabeceras de seguridad, sirve los estáticos y, si no hay archivo, renderiza con `AngularNodeAppEngine` |

En local, `ng serve` hace lo mismo a través de `reqHandler`.

### Marco

| Fichero                                                   | Función                     | Qué hace                                                                                                              | Dónde   |
| --------------------------------------------------------- | --------------------------- | --------------------------------------------------------------------------------------------------------------------- | ------- |
| [`main.ts`](../src/main.ts)                               | `bootstrapApplication`      | Arranca la app en el navegador e hidrata el HTML recibido                                                             | Cliente |
| [`app.config.ts`](../src/app/app.config.ts)               | `appConfig`, `anchorOffset` | Router con inputs desde la ruta, hidratación incremental y desplazamiento a anclas bajo la cabecera                   | Ambos   |
| [`app.routes.ts`](../src/app/app.routes.ts)               | `langGuard`                 | Solo acepta la ruta si el primer segmento es `es` o `en`                                                              | Ambos   |
| [`app.routes.ts`](../src/app/app.routes.ts)               | `i18nResolver`              | Carga el diccionario del idioma antes de pintar nada                                                                  | Ambos   |
| [`i18n.service.ts`](../src/app/core/i18n/i18n.service.ts) | `use`, `t`, `value`         | Guarda el idioma en una señal, carga `es.json` y devuelve textos y otros valores por clave                            | Ambos   |
| [`shell.ts`](../src/app/layout/shell.ts)                  | `Shell`                     | Pinta el enlace para saltar al contenido, la cabecera, el menú, `<main>` con el `router-outlet`, el pie y el buscador | Ambos   |
| [`nav.service.ts`](../src/app/core/nav.service.ts)        | `Nav`, `link`               | URL actual, estado del menú y del buscador, y enlaces con el prefijo de idioma                                        | Ambos   |

### Página

| Fichero                                                 | Función           | Qué hace                                                                                                                                  | Dónde |
| ------------------------------------------------------- | ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| [`app.routes.ts`](../src/app/app.routes.ts)             | `itemGuard`       | Comprueba con `getItem` que `switchMap` existe en la categoría; si no, la URL acaba en la 404                                             | Ambos |
| [`app.routes.ts`](../src/app/app.routes.ts)             | `exampleResolver` | Carga con `loadExamples` el archivo de ejemplos de la categoría y devuelve el de `switchMap`                                              | Ambos |
| [`catalog.ts`](../src/app/content/catalog.ts)           | `loadExamples`    | Importa bajo demanda `examples/transformation.ts`: un archivo por categoría                                                               | Ambos |
| [`operator-page.ts`](../src/app/pages/operator-page.ts) | `OperatorPage`    | Recibe `category`, `id` y `example`; calcula la clave `transformation.switchMap`, los parámetros, la anterior y la siguiente, y las migas | Ambos |
| [`seo.service.ts`](../src/app/core/seo.service.ts)      | `update`          | Desde un `effect` de la página: título, descripción, canonical, hreflang, Open Graph y JSON-LD                                            | Ambos |

### Contenido

| Fichero                                                              | Función        | Qué hace                                                                                                                                         | Dónde   |
| -------------------------------------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------- |
| [`es.json`](../src/app/core/i18n/locales/es.json)                    | `switchMap`    | Bajo `transformation.switchMap`: `title`, `description` (HTML), `params` y `example`                                                             | Ambos   |
| [`operator-page.html`](../src/app/pages/operator-page.html)          | `params`       | Título, descripción, la tabla de parámetros plegada, el playground, las canicas y el paginador                                                   | Ambos   |
| [`transformation.ts`](../src/app/content/examples/transformation.ts) | `switchMap`    | El código del ejemplo y su control `ui`: un botón `btn-start-sw-map`                                                                             | Ambos   |
| [`playground.ts`](../src/app/playground/playground.ts)               | `Playground`   | En el servidor pinta el código resaltado con `highlightLines`; en el navegador crea el `Sandbox` y, cuando hay un momento libre, carga el editor | Ambos   |
| [`editor.ts`](../src/app/playground/editor.ts)                       | `createEditor` | Sustituye el código estático por CodeMirror; `Ctrl + Enter` llama a `run`                                                                        | Cliente |

### Interacción

Al pulsar **Ejecutar** (o al cargar la página, si el ejemplo no tiene botones):

| Fichero                                                    | Función                   | Qué hace                                                                                                                                                                    |
| ---------------------------------------------------------- | ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`playground.ts`](../src/app/playground/playground.ts)     | `run`                     | Coge el código del editor, vacía la consola, emite `traceReset` y lo compila                                                                                                |
| [`transpile.ts`](../src/app/playground/transpile.ts)       | `transpile`               | Quita los tipos de TypeScript y pasa los `import` a `require` con sucrase                                                                                                   |
| [`sandbox.ts`](../src/app/playground/sandbox.ts)           | `run`, `buildSrcdoc`      | Crea un `iframe` con `sandbox="allow-scripts"` que carga `/vendor/rxjs.umd.min.js` y el `RUNTIME`                                                                           |
| [`sandbox.ts`](../src/app/playground/sandbox.ts)           | `RUNTIME`                 | Dentro del iframe: envía `ready`, ejecuta el código al recibir `run`, redirige `console.*` a `log` y parchea `Observable.prototype.pipe` para enviar `trace` con cada valor |
| [`sandbox.ts`](../src/app/playground/sandbox.ts)           | `listener`                | En la página: reparte los mensajes del iframe a los manejadores que le dio `Playground`                                                                                     |
| [`playground.ts`](../src/app/playground/playground.ts)     | `control`                 | El botón del ejemplo se pinta en la página; al pulsarlo, `Sandbox.control` lo reproduce en el iframe, donde está el `fromEvent`                                             |
| [`live-trace.ts`](../src/app/playground/live-trace.ts)     | `add`, `end`              | Acumula las trazas con `applyTrace` y separa la cadena principal (`main`) de las demás                                                                                      |
| [`trace.ts`](../src/app/playground/trace.ts)               | `applyTrace`, `mainChain` | Convierte los mensajes en cadenas con carriles y eventos                                                                                                                    |
| [`live-marbles.ts`](../src/app/playground/live-marbles.ts) | `LiveMarbles`             | Dibuja cada carril en SVG, con el tiempo de cada canica debajo                                                                                                              |

Paso a paso con `switchMap`: el visitante pulsa **Ejecutar**; el iframe se crea y avisa con `ready`; `Sandbox` le manda el código; el `subscribe` queda esperando clics. Cada clic en «makeSeveralClicks» viaja al iframe como `control`, `fromEvent` lo emite, `switchMap` cancela el `interval` anterior y arranca otro, y cada valor llega como `log` (consola) y como `trace` (canicas). **Parar** o **Restablecer** borran el iframe, así que no queda ningún temporizador vivo.

## Las demás rutas

| Fichero                                                     | Función                      | Qué hace                                                                                                                                              |
| ----------------------------------------------------------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`server.ts`](../src/server.ts)                             | `isLang`                     | `/` redirige con un 302 a `/es` o `/en` según la cookie `lang` o, si no la hay, la cabecera `Accept-Language`                                         |
| [`home-page.ts`](../src/app/pages/home-page.ts)             | `HomePage`                   | `/:lang`: portada con las secciones del catálogo                                                                                                      |
| [`category-page.ts`](../src/app/pages/category-page.ts)     | `CategoryPage`               | `/:lang/<categoría>`: lista de los operadores de una categoría                                                                                        |
| [`playground-page.ts`](../src/app/pages/playground-page.ts) | `PlaygroundPage`, `copyLink` | `/:lang/playground`: editor libre; lee el código de `#code=…`, avisa de riesgos con `findRisks` y enlaza los operadores que detecta `detectOperators` |
| [`mcp-page.ts`](../src/app/pages/mcp-page.ts)               | `McpPage`                    | `/:lang/mcp`: cómo conectar el servidor MCP                                                                                                           |
| [`faq-page.ts`](../src/app/pages/faq-page.ts)               | `FaqPage`                    | `/:lang/faq`: preguntas frecuentes sobre la web, los diagramas de canicas, la seguridad y el MCP                                                      |
| [`server.ts`](../src/server.ts)                             | `createMcpServer`            | `POST /mcp`: servidor MCP sin estado; un `GET` desde el navegador redirige a `/:lang/mcp`                                                             |
| [`server.ts`](../src/app/mcp/server.ts)                     | `createMcpServer`            | Las herramientas `find_operators`, `get_operator`, `analyze_code` y `playground_link`                                                                 |
| [`sitemap.ts`](../src/app/core/sitemap.ts)                  | `buildSitemap`               | `/sitemap.xml`, generado a partir del catálogo                                                                                                        |
| [`not-found-page.ts`](../src/app/pages/not-found-page.ts)   | `NotFoundPage`               | Cualquier otra URL; se renderiza en el servidor al pedirla                                                                                            |

## Paso a paso: añadir un operador

Ejemplo: añadir `using` a la categoría de creación.

1. En [`catalog.ts`](../src/app/content/catalog.ts), añade el item a la categoría `creation`, en el orden en que debe salir en el menú:

   ```ts
   { id: 'using' },
   ```

2. En [`creation.ts`](../src/app/content/examples/creation.ts), añade su ejemplo con la misma clave:

   ```ts
   using: {
     code: `import { interval, take, using } from 'rxjs';

   const numbers$ = using(
     () => {
       console.log('Resource created');
       return { unsubscribe: () => console.log('Resource released') };
     },
     () => interval(500).pipe(take(3)),
   );

   numbers$.subscribe((n: number) => console.log(n));`,
   },
   ```

3. En [`es.json`](../src/app/core/i18n/locales/es.json) y [`en.json`](../src/app/core/i18n/locales/en.json), dentro de `creation`, añade sus textos (opcionalmente `params`, la tabla de parámetros):

   ```json
   "using": {
     "title": "using",
     "description": "<p>Crea un recurso al suscribirse y lo libera al terminar.</p>",
     "example": "<p>El recurso se crea, se emiten tres números y se libera.</p>"
   }
   ```

4. Comprueba que funciona:
   - `npm run check:examples` compila y ejecuta todos los ejemplos y mira que tengan textos en los dos idiomas.
   - `npm start` y abre `/es/operators/creation/using`.
   - El test [`examples.spec.ts`](../src/app/content/examples.spec.ts) guarda en un snapshot la salida de cada ejemplo, así que fallará con la salida nueva. Para regenerarlo, borra [`examples.spec.ts.snap`](../src/app/content/__snapshots__/examples.spec.ts.snap) y ejecuta `npx ng test --watch=false --include=src/app/content/examples.spec.ts`. Revisa con `git diff` que solo se añade la entrada de `using`.

Con eso basta porque, según el recorrido, las rutas de [`app.routes.ts`](../src/app/app.routes.ts), el prerender, el menú, el buscador, el sitemap y el MCP salen todos de `CATEGORIES`; `exampleResolver` encuentra el ejemplo por su clave y la página lee los textos por `creation.using`.

## Qué tocar para cada cambio

| Quiero…                                           | Fichero                                                                                               |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Añadir o reordenar operadores o secciones         | [`catalog.ts`](../src/app/content/catalog.ts)                                                         |
| Cambiar el código o los botones de un ejemplo     | [`examples/`](../src/app/content/examples)                                                            |
| Cambiar un texto o la tabla de parámetros         | [`es.json`](../src/app/core/i18n/locales/es.json) y [`en.json`](../src/app/core/i18n/locales/en.json) |
| Cambiar la estructura de la página de un operador | [`operator-page.html`](../src/app/pages/operator-page.html)                                           |
| Cambiar la cabecera, el menú o el pie             | [`layout/`](../src/app/layout)                                                                        |
| Cambiar cómo se ejecuta el código                 | [`sandbox.ts`](../src/app/playground/sandbox.ts)                                                      |
| Cambiar cómo se dibujan las canicas               | [`live-marbles.ts`](../src/app/playground/live-marbles.ts)                                            |
| Cambiar los metadatos de SEO                      | [`seo.service.ts`](../src/app/core/seo.service.ts)                                                    |
| Añadir o cambiar una herramienta del MCP          | [`server.ts`](../src/app/mcp/server.ts)                                                               |
| Cambiar qué se prerenderiza                       | [`app.routes.server.ts`](../src/app/app.routes.server.ts)                                             |
| Cambiar redirecciones o cabeceras del servidor    | [`server.ts`](../src/server.ts)                                                                       |

## Errores típicos

| Qué ves                                                                      | Por qué                                                                                         | Cómo se arregla                                                                           |
| ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| El operador nuevo da la página 404                                           | `itemGuard` no lo encuentra en `CATEGORIES`                                                     | Añádelo a [`catalog.ts`](../src/app/content/catalog.ts) en la categoría de su URL         |
| La página sale con `creation.using.title` en vez del texto                   | `I18n.t` devuelve la clave cuando no existe                                                     | Añade la entrada en los dos archivos de `locales/`                                        |
| La página carga pero sin playground                                          | No hay ejemplo con ese `id` en `examples/<categoría>.ts`                                        | Añade el ejemplo con la misma clave que el item                                           |
| `Snapshot … mismatched` en `examples.spec.ts`                                | La salida del ejemplo ha cambiado                                                               | Regenera el snapshot como en el paso a paso, si el cambio es el esperado                  |
| `document is not defined` o `window is not defined` al compilar o renderizar | Ese código se ejecuta también en Node durante el prerender                                      | Muévelo a `afterNextRender` o tras `isPlatformBrowser`                                    |
| `During hydration Angular expected …` en la consola                          | El HTML del servidor y el primer render del navegador no coinciden                              | Que la plantilla no dependa de cosas que solo existen en el navegador en el primer render |
| `'app-x' is not a known element` o `Can't bind to 'x'`                       | El componente no está en `imports` del que lo usa                                               | Añádelo a `imports` en su `@Component`                                                    |
| `No provider found for …`                                                    | Se pide con `inject` algo que no se ha registrado                                               | Ponle `@Injectable({ providedIn: 'root' })` o regístralo en `providers`                   |
| El código del playground no ve un import                                     | El sandbox solo resuelve `rxjs`, `rxjs/operators`, `rxjs/ajax`, `rxjs/fetch` y `rxjs/webSocket` | Usa solo esos módulos en los ejemplos                                                     |

## Librerías

Versiones en [`package.json`](../package.json).

### Del framework

| Librería                                      | Qué hace                                                                                            | Dónde verla                                         |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `@angular/core`, `@angular/core/rxjs-interop` | Componentes, señales, inyección e hidratación; `toSignal` convierte los eventos del router en señal | [`nav.service.ts`](../src/app/core/nav.service.ts)  |
| `@angular/router`                             | Rutas, guards, resolvers, `RouterLink` y `router-outlet`                                            | [`app.routes.ts`](../src/app/app.routes.ts)         |
| `@angular/common`                             | `NgOptimizedImage`, `isPlatformBrowser` y `ViewportScroller`                                        | [`home-page.ts`](../src/app/pages/home-page.ts)     |
| `@angular/platform-browser`                   | Arranque en el navegador, hidratación, `Title` y `Meta`                                             | [`main.ts`](../src/main.ts)                         |
| `@angular/platform-server`                    | Lo usa `@angular/ssr` para renderizar en Node; el código no lo importa                              | [`main.server.ts`](../src/main.server.ts)           |
| `@angular/ssr`, `@angular/ssr/node`           | Modos de renderizado por ruta y el motor que Express usa para renderizar                            | [`server.ts`](../src/server.ts)                     |
| `@angular/forms`                              | Viene con el proyecto; no se usa, los campos van con señales                                        | [`package.json`](../package.json)                   |
| `@angular/compiler`, `@angular/compiler-cli`  | Compilan las plantillas                                                                             | [`angular.json`](../angular.json)                   |
| `@angular/build`, `@angular/cli`              | `ng serve`, `ng build` y `ng test`                                                                  | [`angular.json`](../angular.json)                   |
| `express`, `@types/express`, `@types/node`    | El servidor Node y sus tipos                                                                        | [`server.ts`](../src/server.ts)                     |
| `rxjs`                                        | Eventos del router en la app; en el sandbox, su bundle UMD ejecuta los ejemplos                     | [`angular.json`](../angular.json)                   |
| `tslib`                                       | Funciones auxiliares del código compilado                                                           | [`package.json`](../package.json)                   |
| `vitest`, `jsdom`                             | Ejecutan los tests unitarios con un DOM simulado                                                    | [`vitest-base.config.ts`](../vitest-base.config.ts) |
| `prettier`                                    | Formato del código                                                                                  | [`package.json`](../package.json)                   |

### Externas, en la web

| Librería                                                                                                                                           | Qué hace                                                                       | Dónde verla                                          |
| -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ---------------------------------------------------- |
| `@codemirror/view`, `@codemirror/state`, `@codemirror/commands`, `@codemirror/language`, `@codemirror/lang-javascript`, `@codemirror/autocomplete` | El editor del playground, que se carga solo cuando hace falta                  | [`editor.ts`](../src/app/playground/editor.ts)       |
| `@codemirror/search`                                                                                                                               | Está instalada pero ningún archivo la importa                                  | [`package.json`](../package.json)                    |
| `@lezer/highlight`, `@lezer/javascript`                                                                                                            | Resaltan el código igual en el servidor y en el editor                         | [`highlight.ts`](../src/app/playground/highlight.ts) |
| `@fontsource-variable/space-grotesk`, `@fontsource-variable/jetbrains-mono`                                                                        | De aquí salen las fuentes copiadas en `public/fonts`; el código no las importa | [`styles.scss`](../src/styles.scss)                  |
| `sucrase`                                                                                                                                          | Pasa a JavaScript el TypeScript del playground, en el navegador                | [`transpile.ts`](../src/app/playground/transpile.ts) |
| `@modelcontextprotocol/sdk`                                                                                                                        | El servidor MCP y su transporte HTTP                                           | [`server.ts`](../src/app/mcp/server.ts)              |
| `zod`                                                                                                                                              | Define y valida los argumentos de las herramientas MCP                         | [`server.ts`](../src/app/mcp/server.ts)              |

### Externas, solo para desarrollar

| Librería                                                                                | Qué hace                                                        | Dónde verla                                       |
| --------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------- |
| `@vitest/coverage-v8`                                                                   | La cobertura de `npm run test:coverage`                         | [`angular.json`](../angular.json)                 |
| `@playwright/test`                                                                      | Tests E2E contra la build de producción, en escritorio y móvil  | [`playwright.config.ts`](../playwright.config.ts) |
| `@axe-core/playwright`                                                                  | Comprueba la accesibilidad en los tests E2E                     | [`fixtures.ts`](../e2e/fixtures.ts)               |
| `eslint`, `@eslint/js`, `typescript-eslint`, `angular-eslint`, `eslint-config-prettier` | Lint de TypeScript y de las plantillas, sin chocar con Prettier | [`eslint.config.mjs`](../eslint.config.mjs)       |

Lo que en otros proyectos haría una librería aquí es propio: los textos en dos idiomas ([`i18n.service.ts`](../src/app/core/i18n/i18n.service.ts)), el SEO ([`seo.service.ts`](../src/app/core/seo.service.ts)), el sitemap y los diagramas de canicas, que son SVG dibujado a mano.

## Glosario

- **Componente**: clase con `@Component` que junta plantilla, estilos y lógica.
- **Standalone**: componente que declara sus dependencias en `imports`, sin `NgModule`.
- **Plantilla**: el HTML de un componente, con `{{ }}`, `[prop]`, `(evento)`, `@if` y `@for`.
- **Pipe**: función que transforma un valor en la plantilla, como `t` para traducir.
- **Señal**: valor reactivo (`signal`, `computed`, `effect`) que avisa a Angular de qué repintar.
- **Zoneless**: sin `zone.js`; Angular repinta por las señales y los eventos de la plantilla.
- **`input()` / `output()`**: datos que entran del padre y eventos que salen hacia él.
- **Servicio**: clase `@Injectable` compartida que se obtiene con `inject()`.
- **Guard**: función del router que decide si una ruta encaja (`canMatch`).
- **Resolver**: función del router que carga datos antes de entrar en la ruta.
- **`router-outlet`**: el sitio donde el router pinta la página de la ruta.
- **SSR**: renderizar el HTML en el servidor al pedirlo.
- **Prerender (SSG)**: generar el HTML al compilar y servirlo como archivo.
- **Hidratación**: el navegador reutiliza el HTML del servidor y le engancha la lógica.
- **`afterNextRender`**: ejecuta código solo en el navegador, tras el primer render.
- **Sandbox**: el `iframe` aislado donde se ejecuta el código del visitante.
- **MCP**: protocolo con el que un asistente de IA llama a las herramientas de esta web.
