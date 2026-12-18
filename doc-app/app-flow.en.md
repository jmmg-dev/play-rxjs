# How Play RxJS works inside

This guide follows the Play RxJS code from the moment a URL arrives until an operator's example runs and draws its marbles, so someone who does not know Angular can tell which file to open. To install and run it, see the [README](../README.md). [Versión en español](app-flow.es.md).

## Contents

1. [The Angular you need](#the-angular-you-need)
2. [Project map](#project-map)
3. [How the pieces fit together](#how-the-pieces-fit-together)
4. [How they talk to each other](#how-they-talk-to-each-other)
5. [A page from start to finish](#a-page-from-start-to-finish)
6. [The other routes](#the-other-routes)
7. [Step by step: add an operator](#step-by-step-add-an-operator)
8. [What to change for each task](#what-to-change-for-each-task)
9. [Common errors](#common-errors)
10. [Libraries](#libraries)
11. [Glossary](#glossary)

## The Angular you need

- **Component**: a class with `@Component` that brings together an HTML template, styles and logic. Every one here is _standalone_: it lists what its template uses in `imports`, with no modules.
- **From URL to file**: folders do not decide the routes. The table in [`app.routes.ts`](../src/app/app.routes.ts) says which component loads for each URL; the operator routes are generated from the catalog in [`catalog.ts`](../src/app/content/catalog.ts).
- **`router-outlet`**: the slot where the router draws the child route's component. There are two, nested: the one in [`app.ts`](../src/app/app.ts) and the one in the shared frame, [`shell.ts`](../src/app/layout/shell.ts).
- **Guard** (`canMatch`) and **resolver** (`resolve`): functions the router runs before entering a route. The guard decides whether the route matches; the resolver loads data (the language dictionary, the example code) and hands it to the page.
- **Dependency injection**: a service with `@Injectable({ providedIn: 'root' })` exists only once and any component gets it with `inject(Class)`. That is how `I18n`, `Nav` and `Seo` share state.
- **Signals**: `signal()` holds a value, `computed()` derives another and `effect()` reacts when they change. They tell the template what to redraw (the app is _zoneless_: there is no `zone.js`).
- **`input()` and `output()`**: the properties a component gets from its parent (`[code]="…"`) and the events it sends back (`(traceData)="…"`). With `withComponentInputBinding` the router also fills the page's `input()`s with the route's parameters and data.
- **Server and browser**: with SSR (_server-side rendering_) Angular builds the HTML in Node. Almost every page is prerendered at build time (SSG); the rest are rendered by [`server.ts`](../src/server.ts) when requested. In the browser the page is **hydrated**: Angular reuses that HTML and attaches the events to it. What can only run in the browser (the editor, the `iframe` that runs the code, cookies) goes inside `afterNextRender` or after checking `isPlatformBrowser`.

## Project map

```
src/
  main.ts                 browser bootstrap
  main.server.ts          server bootstrap (SSR and prerender)
  server.ts               Express server: / redirect, MCP, sitemap, static files and SSR
  index.html              base HTML; reads the menu cookie before the first paint
  styles.scss             global styles and fonts
  app/
    app.config.ts         router, hydration and scrolling to anchors
    app.routes.ts         route table, guards and resolvers
    app.routes.server.ts  what is prerendered and what is rendered on request
    content/              catalog of sections and operators, and each example's code
    core/                 shared services: language, navigation, SEO, sitemap
      i18n/locales/       the texts in es.json and en.json
    layout/               shared frame: header, sidebar, footer, search, languages
    pages/                one page per kind of route
    playground/           editor, sandbox that runs the code and marble diagrams
    mcp/                  MCP server for AI assistants
    shared/               breadcrumbs and icons
api/index.mjs             Vercel function that calls server.ts
public/                   images, fonts, robots.txt; vendor/ gets the RxJS bundle at build time
```

## How the pieces fit together

For `/en/operators/transformation/switchMap`:

```
App                       app.ts: just a <router-outlet>
└─ Shell                  route ':lang' (langGuard + i18nResolver)
   ├─ Header, Sidebar, Footer, SearchPalette
   └─ <main><router-outlet>
      └─ OperatorPage     route 'operators/transformation/:id' (itemGuard + exampleResolver)
         ├─ Breadcrumbs
         ├─ Playground    editor, buttons, console and the sandbox iframe
         └─ LiveMarbles   one SVG per operator chain that has run
```

[`app.routes.ts`](../src/app/app.routes.ts) decides it: the `:lang` route loads `Shell` and its children load inside its `router-outlet`. Every page is a `loadComponent` with `import()`, so its code is only downloaded when it is visited.

## How they talk to each other

| From → to         | Mechanism                       | Example in the project                                                                                                                                                                                                                      |
| ----------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| URL → page        | Route parameters as `input()`   | `:lang`, `:id` and `data.category` reach `OperatorPage` as `id()` and `category()`                                                                                                                                                          |
| Resolver → page   | Resolved data as `input()`      | `exampleResolver` returns the example and the page gets it in `example()`                                                                                                                                                                   |
| Page → component  | `input()`                       | `OperatorPage` passes `[code]`, `[ui]` and `[trace]` to `app-playground`                                                                                                                                                                    |
| Component → page  | `output()`                      | `Playground` emits `traceData`, `runEnd` and `cleared`, which the page sends to `LiveTrace`                                                                                                                                                 |
| Page ↔ children   | Object with signals             | `trace = new LiveTrace()` in the page; `LiveMarbles` gets `trace.main()`                                                                                                                                                                    |
| Anyone ↔ anyone   | Injected service                | `I18n.lang()`, `Nav.sidebarCollapsed()`, `Seo.update()`                                                                                                                                                                                     |
| Template → texts  | `t` pipe                        | `{{ 'ui.params.title' \| t }}` in [`operator-page.html`](../src/app/pages/operator-page.html)                                                                                                                                               |
| App ↔ sandbox     | `postMessage` with the `iframe` | `Sandbox` sends `run` and `control`; the iframe answers `ready`, `log`, `trace` and `idle`                                                                                                                                                  |
| Playground → page | URL fragment                    | Shared code travels in `#code=…` and `codeFromFragment` in [`share.ts`](../src/app/mcp/share.ts) reads it                                                                                                                                   |
| Preferences       | Cookies                         | `lang` is saved by [`lang-switch.ts`](../src/app/layout/lang-switch.ts); `prx_sidebar` (collapsed menu) is saved by [`nav.service.ts`](../src/app/core/nav.service.ts) and read by [`index.html`](../src/index.html) before the first paint |
| State → CSS       | Class on `<html>`               | `sidebar-collapsed`, set by `Nav` and used by the `Shell` styles                                                                                                                                                                            |

## A page from start to finish

The English `switchMap` page, `/en/operators/transformation/switchMap`: an operator page, the path almost every page follows. Its example has a button, so it waits for it to be clicked.

### Build

| File                                                      | Function       | What it does                                                                                                       |
| --------------------------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------ |
| [`catalog.ts`](../src/app/content/catalog.ts)             | `CATEGORIES`   | Registers the `transformation` category with `path: 'operators/transformation'` and the item `{ id: 'switchMap' }` |
| [`app.routes.server.ts`](../src/app/app.routes.server.ts) | `serverRoutes` | Asks to prerender `:lang/operators/transformation/:id` for every language and every catalog item                   |
| [`main.server.ts`](../src/main.server.ts)                 | `bootstrap`    | Starts the app in Node with the server configuration to build each HTML file                                       |
| [`app.config.server.ts`](../src/app/app.config.server.ts) | `config`       | Merges the shared configuration with `provideServerRendering(withRoutes(serverRoutes))`                            |
| [`angular.json`](../angular.json)                         | `vendor`       | Copies `node_modules/rxjs/dist/bundles` to `/vendor`, where the sandbox loads RxJS from                            |

### Request

| File                            | Function     | What it does                                                                                                        |
| ------------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------- |
| [`vercel.json`](../vercel.json) | `rewrites`   | On Vercel, whatever is not a static file or a prerendered page goes to `/api`                                       |
| [`index.mjs`](../api/index.mjs) | `handler`    | Imports the built server and hands it the request                                                                   |
| [`server.ts`](../src/server.ts) | `reqHandler` | Express: adds security headers, serves static files and, when there is no file, renders with `AngularNodeAppEngine` |

Locally, `ng serve` does the same through `reqHandler`.

### Frame

| File                                                      | Function                    | What it does                                                                                               | Where  |
| --------------------------------------------------------- | --------------------------- | ---------------------------------------------------------------------------------------------------------- | ------ |
| [`main.ts`](../src/main.ts)                               | `bootstrapApplication`      | Starts the app in the browser and hydrates the HTML it received                                            | Client |
| [`app.config.ts`](../src/app/app.config.ts)               | `appConfig`, `anchorOffset` | Router with inputs from the route, incremental hydration and scrolling to anchors below the header         | Both   |
| [`app.routes.ts`](../src/app/app.routes.ts)               | `langGuard`                 | Only accepts the route when the first segment is `es` or `en`                                              | Both   |
| [`app.routes.ts`](../src/app/app.routes.ts)               | `i18nResolver`              | Loads the language dictionary before anything is drawn                                                     | Both   |
| [`i18n.service.ts`](../src/app/core/i18n/i18n.service.ts) | `use`, `t`, `value`         | Keeps the language in a signal, loads `en.json` and returns texts and other values by key                  | Both   |
| [`shell.ts`](../src/app/layout/shell.ts)                  | `Shell`                     | Draws the skip link, the header, the sidebar, `<main>` with the `router-outlet`, the footer and the search | Both   |
| [`nav.service.ts`](../src/app/core/nav.service.ts)        | `Nav`, `link`               | Current URL, menu and search state, and links with the language prefix                                     | Both   |

### Page

| File                                                    | Function          | What it does                                                                                                                                        | Where |
| ------------------------------------------------------- | ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| [`app.routes.ts`](../src/app/app.routes.ts)             | `itemGuard`       | Checks with `getItem` that `switchMap` exists in the category; if not, the URL ends up on the 404 page                                              | Both  |
| [`app.routes.ts`](../src/app/app.routes.ts)             | `exampleResolver` | Loads the category's example file with `loadExamples` and returns the one for `switchMap`                                                           | Both  |
| [`catalog.ts`](../src/app/content/catalog.ts)           | `loadExamples`    | Imports `examples/transformation.ts` on demand: one file per category                                                                               | Both  |
| [`operator-page.ts`](../src/app/pages/operator-page.ts) | `OperatorPage`    | Gets `category`, `id` and `example`; works out the key `transformation.switchMap`, the parameters, the previous and next pages, and the breadcrumbs | Both  |
| [`seo.service.ts`](../src/app/core/seo.service.ts)      | `update`          | From an `effect` in the page: title, description, canonical, hreflang, Open Graph and JSON-LD                                                       | Both  |

### Content

| File                                                                 | Function       | What it does                                                                                                                                             | Where  |
| -------------------------------------------------------------------- | -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| [`en.json`](../src/app/core/i18n/locales/en.json)                    | `switchMap`    | Under `transformation.switchMap`: `title`, `description` (HTML), `params` and `example`                                                                  | Both   |
| [`operator-page.html`](../src/app/pages/operator-page.html)          | `params`       | Title, description, the folded parameters table, the playground, the marbles and the pager                                                               | Both   |
| [`transformation.ts`](../src/app/content/examples/transformation.ts) | `switchMap`    | The example's code and its `ui` control: a `btn-start-sw-map` button                                                                                     | Both   |
| [`playground.ts`](../src/app/playground/playground.ts)               | `Playground`   | On the server it draws the highlighted code with `highlightLines`; in the browser it creates the `Sandbox` and loads the editor when the browser is idle | Both   |
| [`editor.ts`](../src/app/playground/editor.ts)                       | `createEditor` | Replaces the static code with CodeMirror; `Ctrl + Enter` calls `run`                                                                                     | Client |

### Interaction

When **Run** is pressed (or when the page loads, if the example has no buttons):

| File                                                       | Function                  | What it does                                                                                                                                                                |
| ---------------------------------------------------------- | ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`playground.ts`](../src/app/playground/playground.ts)     | `run`                     | Takes the editor's code, clears the console, emits `traceReset` and compiles it                                                                                             |
| [`transpile.ts`](../src/app/playground/transpile.ts)       | `transpile`               | Strips the TypeScript types and turns `import`s into `require` with sucrase                                                                                                 |
| [`sandbox.ts`](../src/app/playground/sandbox.ts)           | `run`, `buildSrcdoc`      | Creates an `iframe` with `sandbox="allow-scripts"` that loads `/vendor/rxjs.umd.min.js` and the `RUNTIME`                                                                   |
| [`sandbox.ts`](../src/app/playground/sandbox.ts)           | `RUNTIME`                 | Inside the iframe: sends `ready`, runs the code when `run` arrives, forwards `console.*` as `log` and patches `Observable.prototype.pipe` to send a `trace` for every value |
| [`sandbox.ts`](../src/app/playground/sandbox.ts)           | `listener`                | In the page: hands the iframe's messages to the handlers `Playground` gave it                                                                                               |
| [`playground.ts`](../src/app/playground/playground.ts)     | `control`                 | The example's button is drawn by the page; when clicked, `Sandbox.control` replays it in the iframe, where the `fromEvent` lives                                            |
| [`live-trace.ts`](../src/app/playground/live-trace.ts)     | `add`, `end`              | Collects the traces with `applyTrace` and splits the main chain (`main`) from the rest                                                                                      |
| [`trace.ts`](../src/app/playground/trace.ts)               | `applyTrace`, `mainChain` | Turns the messages into chains with lanes and events                                                                                                                        |
| [`live-marbles.ts`](../src/app/playground/live-marbles.ts) | `LiveMarbles`             | Draws each lane as SVG, with each marble's time under it                                                                                                                    |

Step by step with `switchMap`: the visitor presses **Run**; the iframe is created and says `ready`; `Sandbox` sends it the code; the `subscribe` waits for clicks. Each click on "makeSeveralClicks" travels to the iframe as `control`, `fromEvent` emits it, `switchMap` cancels the previous `interval` and starts a new one, and every value arrives as `log` (console) and as `trace` (marbles). **Stop** or **Reset** remove the iframe, so no timer is left alive.

## The other routes

| File                                                        | Function                     | What it does                                                                                                                                    |
| ----------------------------------------------------------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| [`server.ts`](../src/server.ts)                             | `isLang`                     | `/` redirects with a 302 to `/es` or `/en` from the `lang` cookie or, without it, the `Accept-Language` header                                  |
| [`home-page.ts`](../src/app/pages/home-page.ts)             | `HomePage`                   | `/:lang`: home page with the catalog's sections                                                                                                 |
| [`category-page.ts`](../src/app/pages/category-page.ts)     | `CategoryPage`               | `/:lang/<category>`: list of a category's operators                                                                                             |
| [`playground-page.ts`](../src/app/pages/playground-page.ts) | `PlaygroundPage`, `copyLink` | `/:lang/playground`: free editor; reads code from `#code=…`, warns about risks with `findRisks` and links the operators `detectOperators` finds |
| [`mcp-page.ts`](../src/app/pages/mcp-page.ts)               | `McpPage`                    | `/:lang/mcp`: how to connect the MCP server                                                                                                     |
| [`faq-page.ts`](../src/app/pages/faq-page.ts)               | `FaqPage`                    | `/:lang/faq`: frequently asked questions about the site, the marble diagrams, security and the MCP                                              |
| [`server.ts`](../src/server.ts)                             | `createMcpServer`            | `POST /mcp`: stateless MCP server; a `GET` from a browser redirects to `/:lang/mcp`                                                             |
| [`server.ts`](../src/app/mcp/server.ts)                     | `createMcpServer`            | The tools `find_operators`, `get_operator`, `analyze_code` and `playground_link`                                                                |
| [`sitemap.ts`](../src/app/core/sitemap.ts)                  | `buildSitemap`               | `/sitemap.xml`, built from the catalog                                                                                                          |
| [`not-found-page.ts`](../src/app/pages/not-found-page.ts)   | `NotFoundPage`               | Any other URL; rendered on the server when requested                                                                                            |

## Step by step: add an operator

Example: add `using` to the creation category.

1. In [`catalog.ts`](../src/app/content/catalog.ts), add the item to the `creation` category, in the order it should appear in the menu:

   ```ts
   { id: 'using' },
   ```

2. In [`creation.ts`](../src/app/content/examples/creation.ts), add its example under the same key:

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

3. In [`es.json`](../src/app/core/i18n/locales/es.json) and [`en.json`](../src/app/core/i18n/locales/en.json), inside `creation`, add its texts (optionally `params`, the parameters table):

   ```json
   "using": {
     "title": "using",
     "description": "<p>Creates a resource on subscribe and releases it when done.</p>",
     "example": "<p>The resource is created, three numbers are emitted and it is released.</p>"
   }
   ```

4. Check that it works:
   - `npm run check:examples` compiles and runs every example and checks that it has texts in both languages.
   - `npm start` and open `/en/operators/creation/using`.
   - The [`examples.spec.ts`](../src/app/content/examples.spec.ts) test keeps every example's output in a snapshot, so it will fail with the new output. To regenerate it, delete [`examples.spec.ts.snap`](../src/app/content/__snapshots__/examples.spec.ts.snap) and run `npx ng test --watch=false --include=src/app/content/examples.spec.ts`. Check with `git diff` that only the `using` entry is added.

That is enough because, as the walkthrough shows, the routes in [`app.routes.ts`](../src/app/app.routes.ts), the prerender, the menu, the search, the sitemap and the MCP all come from `CATEGORIES`; `exampleResolver` finds the example by its key and the page reads the texts under `creation.using`.

## What to change for each task

| I want to…                            | File                                                                                                    |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Add or reorder operators or sections  | [`catalog.ts`](../src/app/content/catalog.ts)                                                           |
| Change an example's code or buttons   | [`examples/`](../src/app/content/examples)                                                              |
| Change a text or the parameters table | [`es.json`](../src/app/core/i18n/locales/es.json) and [`en.json`](../src/app/core/i18n/locales/en.json) |
| Change the layout of an operator page | [`operator-page.html`](../src/app/pages/operator-page.html)                                             |
| Change the header, sidebar or footer  | [`layout/`](../src/app/layout)                                                                          |
| Change how the code runs              | [`sandbox.ts`](../src/app/playground/sandbox.ts)                                                        |
| Change how marbles are drawn          | [`live-marbles.ts`](../src/app/playground/live-marbles.ts)                                              |
| Change the SEO metadata               | [`seo.service.ts`](../src/app/core/seo.service.ts)                                                      |
| Add or change an MCP tool             | [`server.ts`](../src/app/mcp/server.ts)                                                                 |
| Change what is prerendered            | [`app.routes.server.ts`](../src/app/app.routes.server.ts)                                               |
| Change server redirects or headers    | [`server.ts`](../src/server.ts)                                                                         |

## Common errors

| What you see                                                                    | Why                                                                                                | How to fix it                                                                      |
| ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| The new operator shows the 404 page                                             | `itemGuard` does not find it in `CATEGORIES`                                                       | Add it to [`catalog.ts`](../src/app/content/catalog.ts) in the category of its URL |
| The page shows `creation.using.title` instead of the text                       | `I18n.t` returns the key when it does not exist                                                    | Add the entry to both files in `locales/`                                          |
| The page loads but has no playground                                            | There is no example with that `id` in `examples/<category>.ts`                                     | Add the example under the same key as the item                                     |
| `Snapshot … mismatched` in `examples.spec.ts`                                   | The example's output has changed                                                                   | Regenerate the snapshot as in the step by step, if the change is expected          |
| `document is not defined` or `window is not defined` when building or rendering | That code also runs in Node during the prerender                                                   | Move it into `afterNextRender` or behind `isPlatformBrowser`                       |
| `During hydration Angular expected …` in the console                            | The server's HTML and the browser's first render do not match                                      | Keep the template from depending on browser-only things in the first render        |
| `'app-x' is not a known element` or `Can't bind to 'x'`                         | The component is missing from the `imports` of the one using it                                    | Add it to `imports` in its `@Component`                                            |
| `No provider found for …`                                                       | Something is requested with `inject` but was never registered                                      | Give it `@Injectable({ providedIn: 'root' })` or register it in `providers`        |
| The playground code cannot find an import                                       | The sandbox only resolves `rxjs`, `rxjs/operators`, `rxjs/ajax`, `rxjs/fetch` and `rxjs/webSocket` | Use only those modules in the examples                                             |

## Libraries

Versions in [`package.json`](../package.json).

### From the framework

| Library                                       | What it does                                                                               | Where to see it                                     |
| --------------------------------------------- | ------------------------------------------------------------------------------------------ | --------------------------------------------------- |
| `@angular/core`, `@angular/core/rxjs-interop` | Components, signals, injection and hydration; `toSignal` turns router events into a signal | [`nav.service.ts`](../src/app/core/nav.service.ts)  |
| `@angular/router`                             | Routes, guards, resolvers, `RouterLink` and `router-outlet`                                | [`app.routes.ts`](../src/app/app.routes.ts)         |
| `@angular/common`                             | `NgOptimizedImage`, `isPlatformBrowser` and `ViewportScroller`                             | [`home-page.ts`](../src/app/pages/home-page.ts)     |
| `@angular/platform-browser`                   | Browser bootstrap, hydration, `Title` and `Meta`                                           | [`main.ts`](../src/main.ts)                         |
| `@angular/platform-server`                    | Used by `@angular/ssr` to render in Node; the code does not import it                      | [`main.server.ts`](../src/main.server.ts)           |
| `@angular/ssr`, `@angular/ssr/node`           | Render modes per route and the engine Express uses to render                               | [`server.ts`](../src/server.ts)                     |
| `@angular/forms`                              | Comes with the project; unused, form fields use signals                                    | [`package.json`](../package.json)                   |
| `@angular/compiler`, `@angular/compiler-cli`  | Compile the templates                                                                      | [`angular.json`](../angular.json)                   |
| `@angular/build`, `@angular/cli`              | `ng serve`, `ng build` and `ng test`                                                       | [`angular.json`](../angular.json)                   |
| `express`, `@types/express`, `@types/node`    | The Node server and its types                                                              | [`server.ts`](../src/server.ts)                     |
| `rxjs`                                        | Router events in the app; in the sandbox, its UMD bundle runs the examples                 | [`angular.json`](../angular.json)                   |
| `tslib`                                       | Helper functions for the compiled code                                                     | [`package.json`](../package.json)                   |
| `vitest`, `jsdom`                             | Run the unit tests with a simulated DOM                                                    | [`vitest-base.config.ts`](../vitest-base.config.ts) |
| `prettier`                                    | Code formatting                                                                            | [`package.json`](../package.json)                   |

### External, on the web

| Library                                                                                                                                            | What it does                                                                  | Where to see it                                      |
| -------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ---------------------------------------------------- |
| `@codemirror/view`, `@codemirror/state`, `@codemirror/commands`, `@codemirror/language`, `@codemirror/lang-javascript`, `@codemirror/autocomplete` | The playground editor, loaded only when needed                                | [`editor.ts`](../src/app/playground/editor.ts)       |
| `@codemirror/search`                                                                                                                               | Installed, but no file imports it                                             | [`package.json`](../package.json)                    |
| `@lezer/highlight`, `@lezer/javascript`                                                                                                            | Highlight the code the same way on the server and in the editor               | [`highlight.ts`](../src/app/playground/highlight.ts) |
| `@fontsource-variable/space-grotesk`, `@fontsource-variable/jetbrains-mono`                                                                        | Source of the fonts copied into `public/fonts`; the code does not import them | [`styles.scss`](../src/styles.scss)                  |
| `sucrase`                                                                                                                                          | Turns the playground's TypeScript into JavaScript, in the browser             | [`transpile.ts`](../src/app/playground/transpile.ts) |
| `@modelcontextprotocol/sdk`                                                                                                                        | The MCP server and its HTTP transport                                         | [`server.ts`](../src/app/mcp/server.ts)              |
| `zod`                                                                                                                                              | Defines and validates the MCP tools' arguments                                | [`server.ts`](../src/app/mcp/server.ts)              |

### External, development only

| Library                                                                                 | What it does                                                      | Where to see it                                   |
| --------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------- |
| `@vitest/coverage-v8`                                                                   | The coverage of `npm run test:coverage`                           | [`angular.json`](../angular.json)                 |
| `@playwright/test`                                                                      | E2E tests against the production build, on desktop and mobile     | [`playwright.config.ts`](../playwright.config.ts) |
| `@axe-core/playwright`                                                                  | Checks accessibility in the E2E tests                             | [`fixtures.ts`](../e2e/fixtures.ts)               |
| `eslint`, `@eslint/js`, `typescript-eslint`, `angular-eslint`, `eslint-config-prettier` | Lint for TypeScript and templates, without clashing with Prettier | [`eslint.config.mjs`](../eslint.config.mjs)       |

What a library would do in other projects is written here by hand: the texts in two languages ([`i18n.service.ts`](../src/app/core/i18n/i18n.service.ts)), the SEO ([`seo.service.ts`](../src/app/core/seo.service.ts)), the sitemap and the marble diagrams, which are hand-drawn SVG.

## Glossary

- **Component**: a class with `@Component` that brings together template, styles and logic.
- **Standalone**: a component that lists its dependencies in `imports`, without an `NgModule`.
- **Template**: a component's HTML, with `{{ }}`, `[prop]`, `(event)`, `@if` and `@for`.
- **Pipe**: a function that transforms a value in the template, like `t` to translate.
- **Signal**: a reactive value (`signal`, `computed`, `effect`) that tells Angular what to redraw.
- **Zoneless**: without `zone.js`; Angular redraws because of signals and template events.
- **`input()` / `output()`**: data coming in from the parent and events going out to it.
- **Service**: a shared `@Injectable` class obtained with `inject()`.
- **Guard**: a router function that decides whether a route matches (`canMatch`).
- **Resolver**: a router function that loads data before entering the route.
- **`router-outlet`**: the place where the router draws the route's page.
- **SSR**: rendering the HTML on the server when it is requested.
- **Prerender (SSG)**: building the HTML at build time and serving it as a file.
- **Hydration**: the browser reuses the server's HTML and attaches the logic to it.
- **`afterNextRender`**: runs code only in the browser, after the first render.
- **Sandbox**: the isolated `iframe` where the visitor's code runs.
- **MCP**: the protocol an AI assistant uses to call this site's tools.
