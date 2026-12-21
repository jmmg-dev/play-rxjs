<p align="center">
  <img src="public/images/logo-prx.svg" width="96" alt="Play RxJS logo">
</p>

<h1 align="center">Play RxJS</h1>

<p align="center">
  Interactive RxJS documentation with live examples and marble diagrams, in English and Spanish.<br>
  <a href="https://playrxjs.com"><b>playrxjs.com</b></a>
</p>

Interactive, bilingual (English / Spanish) RxJS documentation. Every example is a **live playground**: edit the code, press **Run** (or `Ctrl + Enter`) and watch the console react in real time. **Reset** restores the original example.

It also ships an **[MCP server](#mcp-server)** (`https://playrxjs.com/mcp`) that brings the documentation into AI assistants such as Claude, Cursor or VS Code.

## Tech stack

- Angular 22 (standalone, signals, zoneless) with SSR + prerendering (SSG) via `@angular/ssr`
- RxJS 7.8
- CodeMirror 6 (editor, lazy loaded) + Lezer (identical syntax highlighting on the server)
- Sucrase (in-browser TypeScript transpilation, lazy loaded)
- Express server (SSR and the MCP endpoint)
- MCP server with `@modelcontextprotocol/sdk` (Streamable HTTP, stateless) + zod
- ESLint (`angular-eslint`) + Prettier
- Vitest + jsdom (unit tests, run through Angular's `@angular/build:unit-test` builder) with v8 coverage
- Playwright + axe-core (end-to-end tests against the production build, desktop and mobile)
- GitHub Actions (lint, unit tests with coverage gate and E2E on every push / pull request to `main`)

## Screenshot

The `takeWhile` page: the example runs as the page loads, the console shows each value with its time and the marble diagram is drawn from that same run.

![takeWhile page on playrxjs.com: the code, its console output and the marble diagram](docs/screenshot-takewhile.png)

## How it works

For a walkthrough of the code, from the URL to the running example, see the app flow guide: [English](doc-app/app-flow.en.md) · [Español](doc-app/app-flow.es.md).

| Piece                                                       | Where                                                          |
| ----------------------------------------------------------- | -------------------------------------------------------------- |
| Sections, operators and their order                         | `src/app/content/catalog.ts`                                   |
| Example code + sandbox controls (buttons, inputs…)          | `src/app/content/examples/*.ts`                                |
| Texts (EN / ES), UI strings and SEO copy                    | `src/app/core/i18n/locales/{en,es}.json`                       |
| Playground (editor, Run / Stop / Reset, console)            | `src/app/playground/`                                          |
| Live marble diagrams (traced from the code as it runs)      | `src/app/playground/live-marbles.ts`, `trace.ts`, `sandbox.ts` |
| SEO (title, meta, canonical, hreflang, Open Graph, JSON-LD) | `src/app/core/seo.service.ts`                                  |
| Sitemap (`/sitemap.xml`, with hreflang alternates)          | `src/app/core/sitemap.ts`                                      |
| Standalone playground (`/{lang}/playground#code=…`)         | `src/app/pages/playground-page.ts`                             |
| MCP server (tools, analyzer, recipes) and its page          | `src/app/mcp/`, `src/app/pages/mcp-page.ts`                    |

- **URLs are localized**: `/en/...` and `/es/...`. `/` redirects to the preferred language (cookie → `Accept-Language`).
- **Every documentation page is prerendered** for both languages (336 pages), so the full documentation reaches crawlers and users already rendered. Unknown pages are rendered on demand with a real `404` status.
- **Marbles**: an example runs as its page loads (one with buttons, when the user runs it and uses them) and its marble diagrams are drawn from that run, so they always match its console.
- **Sandbox**: user code is transpiled with Sucrase and executed inside a throw-away `<iframe sandbox="allow-scripts">` (opaque origin). Run / Stop / Reset destroy the iframe, so intervals and subscriptions never leak. `import ... from 'rxjs'`, `'rxjs/ajax'`, `'rxjs/fetch'` and `'rxjs/webSocket'` work as in a real project. A simulated `userService` (HTTP with latency) is available for the data examples.

### Adding an operator

1. Add `{ id: 'myOperator' }` to the right category in `catalog.ts`.
2. Add its code (and optional `ui` controls) in `content/examples/<category>.ts`.
3. Add `title`, `description` (the operator) and `example` (what the example does, shown under the playground's Info button) under `<category>.myOperator` in both locale files.
4. Run `npm run check:examples` — it verifies that every example compiles, runs and has EN/ES texts.

## MCP server

Play RxJS also works inside your AI assistant. Connect the MCP server and ask in English or Spanish, without leaving your editor:

- _"Which operator do I need for a search box that cancels the previous request?"_ → the operators, their pages and a playground link with a runnable example.
- _"Review this code"_ → deprecated APIs and common bugs (subscriptions that never end, nested `subscribe()`…), each with the page that explains the fix.
- _"Show me this code in the playground"_ → a link that opens it on playrxjs.com with its marble diagrams.

It works with any client that supports remote MCP servers over HTTP (Claude, Cursor, VS Code…). It is free, needs no account or key, and the code you send is not stored.

### Connecting it

`https://playrxjs.com/mcp` is a remote [Model Context Protocol](https://modelcontextprotocol.io) server: nothing to install, no account or key. Users describe what they want or paste their code, and the assistant answers with links to the site. Installation for each client is explained on the [/mcp page](https://playrxjs.com/en/mcp); for Claude Code:

```bash
claude mcp add --transport http play-rxjs https://playrxjs.com/mcp
```

### Tools and prompts

| Tool              | What it does                                                                                                                                                                                                                           |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `find_operators`  | Suggests operators for a task described in English or Spanish. One operator → its page + a playground link with its example; a combination → only the playground link with a runnable recipe. **Never suggests deprecated operators.** |
| `get_operator`    | Documentation of an operator, concept or subject: its parameters (type, default and meaning), and its replacement if it is deprecated.                                                                                                 |
| `analyze_code`    | Finds deprecated APIs (with their replacement) and common bugs, each with links to the page that explains the fix.                                                                                                                     |
| `playground_link` | Turns any code into a playground link.                                                                                                                                                                                                 |

The server also exposes two MCP prompts, `review` (review code) and `find` (find operators), for clients that support them. They are not advertised on the site: asking in natural language is enough, the assistant calls the tools by itself.

The server instructions tell the assistant to answer in the user's language and, **before applying any change to the user's files, to ask whether they want to see it on playrxjs.com first** (with the playground link) or apply it directly.

### How it works

- **Endpoint** (`src/server.ts`): `POST /mcp` creates a server + Streamable HTTP transport per request (stateless, JSON responses), with CORS open to any origin. `GET /mcp` from a browser redirects to the `/{lang}/mcp` page; other GETs answer `405`. Bodies over 200 KB get a `413` with a JSON-RPC error, and `code` is limited to 20,000 characters.
- **Data**: everything comes from the same catalog and locale files as the site (`src/app/mcp/docs.ts`), so new operators are available to the MCP without extra work. Deprecated pages stay documented; the MCP only uses them to point to their replacement.
- **`find_operators`** (`find.ts`): scores curated recipes by keyword phrases (`recipes.ts`) and operators by hints, the way people describe them without naming them (`hints.ts`: word roots, alternatives and numbers, in any order), both in EN/ES, plus the operator names (common English words such as `of` or `every` only count when the request clearly names the operator). Up to 5 suggestions, so a request with several steps gets all its parts. Only when nothing matches does it search the titles and descriptions of non-deprecated operators.
- **`analyze_code`** (`analyze.ts`): parses the code with Lezer (TypeScript dialect) and walks the call expressions. Rules:
  - Deprecated: operators marked `deprecated` in the catalog (only when imported from `rxjs`, or in snippets without imports), `toPromise()`, `subscribe(next, error, complete)`, `throwError(value)`, `combineLatest` / `forkJoin` with separate arguments.
  - Problems: nested `subscribe()`, `subscribe()` in loops, subscriptions in a component (constructor, `ngOnInit` or any method, also pasted without their class) to a source that never completes (`interval`, `timer(a, b)`, `fromEvent`, Subjects, `route.params` / `paramMap` / `queryParams` / `data`, `router.events`, `valueChanges` / `statusChanges`, `store.select`, properties ending in `$`), whatever operators are piped, with no `takeUntil` / `takeUntilDestroyed` / `take` / `first` / `takeWhile` and not stored or added to a `Subscription` that is unsubscribed, `shareReplay` without `refCount: true`, `mergeMap` after `debounceTime` (search), `toArray` / `reduce` / `last`… on `interval`, `fromEvent` or `timer(a, b)` without a limit.
- **Playground links** (`share.ts`): the code is compressed (`deflate-raw`) and base64url-encoded in the URL **fragment** (`#code=…`), which browsers never send to the server: nothing is stored. The playground page decodes it, warns that the code comes from a link, lists the operators used (flagging deprecated ones) and shows their marble diagrams. It is `noindex` and out of the sitemap.
- Every link carries `?ref=mcp` to measure the visits that come from the MCP (the canonical URL does not change).

To try it locally, run the SSR server (`npm run build && npm run serve:ssr`) and point a client to `http://localhost:4000/mcp`, or use the MCP Inspector: `npx @modelcontextprotocol/inspector`.

## Development

Requires Node `^22.22.3 || ^24.15.0 || >=26`.

```bash
npm install
npm start               # http://localhost:4200 (SSR dev server)
npm run build           # dist/play-rxjs (browser + server + prerendered pages)
npm run serve:ssr       # http://localhost:4000 (production server)
npm run check:examples  # smoke test of every example
npm test                # unit tests, single run
npm run test:watch      # unit tests in watch mode
npm run test:coverage   # unit tests + coverage report (fails below 90 %)
npm run test:e2e        # end-to-end tests (builds and serves the app on :3100)
npm run test:e2e:ui     # Playwright UI, to run and debug E2E tests
npm run test:e2e:report # last E2E HTML report
npm run lint            # ESLint (lint:fix to fix)
npm run format          # Prettier (format:check to only check)
```

## Testing

Unit tests use **Vitest** with a **jsdom** environment, run by Angular's official builder (`@angular/build:unit-test`, `test` target in `angular.json`). Components are tested with `TestBed`, without extra testing libraries.

- **Where**: each `*.spec.ts` sits next to the file it tests (`seo.service.ts` → `seo.service.spec.ts`). `src/test-setup.ts` adds the text-range geometry jsdom lacks, which CodeMirror needs.
- **What is covered**: the whole `src/app` code — catalog, i18n, navigation, SEO / JSON-LD, sitemap, routes (including the 404 cases), layout (header, sidebar, footer, search palette, language switch), pages, playground (edit, run, console, stop, reset), sandbox messaging, CodeMirror editor and marble diagrams. Tests check behaviour (what the user sees and the resulting URLs / meta tags), have no real network and do not depend on the clock.
- **Coverage gate**: v8 coverage over `src/app/**` with a **90 %** minimum for lines, statements, functions and branches (`coverageThresholds` in `angular.json`); `npm run test:coverage` fails below it. The HTML report is written to `coverage/play-rxjs/index.html`. Only bootstrap and provider/route configuration files are excluded (`main*.ts`, `server.ts`, `app.config*.ts`, `app.routes.server.ts`).
- **CI/CD**: `.github/workflows/ci-cd.yml` (job `checks`) runs `npm ci`, the `lint` and `format:check` scripts when they exist, and `npm run test:coverage` on every push and pull request to `main` / `master` (Node version from `.nvmrc`) and uploads the coverage report as an artifact. To block merging when it fails, enable a branch protection rule that requires the `checks` check.

### End-to-end tests

**Playwright** runs the E2E tests in `e2e/` against the **production build** served by the SSR server (`npm run build` + `npm run serve:ssr` on port 3100, started by `webServer` in `playwright.config.ts`), in desktop Chrome and an emulated Pixel 7.

- **Every route** (`routes.spec.ts`): the list is built from the same catalog as the sitemap — and a test checks that both match — so new sections and operators are covered automatically. Each of the 334 pages (167 per language) must answer `200`, have a single visible `h1`, a title and the right `lang`; unknown pages must answer a real `404` with the error page. Runs on desktop only (the HTML is the same on mobile).
- **Critical flows**: navigation (home → section → operator, pager, breadcrumbs, skip link, desktop sidebar, mobile drawer), language switch (same page, remembered for `/`, browser language, a full walk in each language), search (button, Ctrl+K, arrow keys, Enter, Esc), playground (run, console output, stop, clear, edit + Ctrl+Enter, reset, compile errors, info panel) and support (header heart and menu entry → `#support` below the header, Ko-fi in a new tab, mocked).
- **No errors allowed**: a shared fixture (`e2e/fixtures.ts`) fails any test whose page logs a console error, throws, or gets a failed / 4xx response from our own server.
- **Accessibility**: `@axe-core/playwright` checks the home, a section, an operator and the 404 page in both languages and fails on serious or critical violations.
- **CI/CD**: the `e2e` job of `ci-cd.yml` runs after `checks`, installs Chromium, runs `npm run test:e2e` and uploads the HTML report (`playwright-report`) as an artifact. To block deploys or merges when it fails, add the `e2e` check to the branch protection rule.

#### Running the E2E tests

| Tool                                                                       | Version | Role                                                                         |
| -------------------------------------------------------------------------- | ------- | ---------------------------------------------------------------------------- |
| [Playwright](https://playwright.dev) (`@playwright/test`)                  | 1.65    | Test runner, browser automation, HTML report and UI mode                     |
| Chromium                                                                   | bundled | Browser for both projects: `desktop` (Desktop Chrome) and `mobile` (Pixel 7) |
| [axe-core](https://github.com/dequelabs/axe-core) (`@axe-core/playwright`) | 4.14    | Accessibility checks (WCAG rules) on the rendered pages                      |

Install the browser once per machine (CI does it with `--with-deps`):

```bash
npx playwright install chromium
```

| Command                                  | What it does                                                                                 |
| ---------------------------------------- | -------------------------------------------------------------------------------------------- |
| `npm run test:e2e`                       | Builds the app, serves it on :3100 and runs the whole suite in desktop and mobile (~4-5 min) |
| `npm run test:e2e:ui`                    | Playwright UI: pick tests, watch them step by step in the browser and rerun the failing ones |
| `npm run test:e2e:report`                | Opens the HTML report of the last run (traces and screenshots of failures)                   |
| `npx playwright test e2e/search.spec.ts` | Runs a single file                                                                           |
| `npx playwright test --project=desktop`  | Runs only one project (`desktop` or `mobile`)                                                |
| `npx playwright test -g "Ko-fi"`         | Runs only the tests whose name matches the text                                              |
| `npx playwright test --headed`           | Shows the browser while the tests run                                                        |

**Faster local runs**: outside CI, Playwright reuses a server already listening on port 3100 instead of building again. Build once and keep the server running in another terminal, then run the tests as many times as needed (rebuild after changing code):

```bash
npm run build
PORT=3100 npm run serve:ssr   # PowerShell: $env:PORT=3100; npm run serve:ssr
```

Together with `npm run check:examples` (every example run against the real RxJS), this covers what unit tests cannot: server rendering and the real browser (layout, hydration, the sandbox iframe running RxJS).

## License

[MIT](LICENSE) © 2027 Juan Manuel Muñoz González

## Author

Juan Manuel Muñoz González
