import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  isMainModule,
  writeResponseToNodeResponse,
} from '@angular/ssr/node';
import express, { type NextFunction, type Request, type Response } from 'express';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { join } from 'node:path';
import { createMcpServer, MAX_REQUEST_KB } from './app/mcp/server';
import { buildSitemap } from './app/core/sitemap';
import { DEFAULT_LANG, isLang } from './app/content/model';

const browserDistFolder = join(import.meta.dirname, '../browser');

const app = express();
app.disable('x-powered-by');
const angularApp = new AngularNodeAppEngine();

/** Security and SEO friendly headers for every response. */
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  next();
});

/** `/` -> preferred language (cookie, then Accept-Language). */
app.get('/', (req, res) => {
  const cookie = /(?:^|;\s*)lang=(\w+)/.exec(req.headers.cookie ?? '')?.[1];
  const lang = isLang(cookie) ? cookie : req.acceptsLanguages('en', 'es') || DEFAULT_LANG;
  res.setHeader('Vary', 'Accept-Language, Cookie');
  res.setHeader('Cache-Control', 'private, max-age=0');
  res.redirect(302, `/${lang}`);
});

/**
 * MCP server (Streamable HTTP, stateless): one server and transport per request.
 * CORS is open so browser-based MCP clients can connect; nothing is stored.
 */
app.use('/mcp', (req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Accept, Authorization, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID',
  );
  res.setHeader('Access-Control-Expose-Headers', 'Mcp-Session-Id, Mcp-Protocol-Version');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') {
    res.sendStatus(204);
    return;
  }
  next();
});

app.post('/mcp', express.json({ limit: `${MAX_REQUEST_KB}kb` }), async (req, res) => {
  const server = createMcpServer();
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  res.on('close', () => {
    void transport.close();
    void server.close();
  });
  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch {
    if (!res.headersSent)
      res.status(500).json({
        jsonrpc: '2.0',
        error: { code: -32603, message: 'Internal server error' },
        id: null,
      });
  }
});

/** Errors reading the body (too large, invalid JSON) as JSON-RPC errors, not HTML pages. */
app.use('/mcp', (err: unknown, _req: Request, res: Response, next: NextFunction) => {
  const type = (err as { type?: string } | undefined)?.type;
  const tooLarge = type === 'entity.too.large';
  if (res.headersSent || (!tooLarge && type !== 'entity.parse.failed')) {
    next(err);
    return;
  }
  res.status(tooLarge ? 413 : 400).json({
    jsonrpc: '2.0',
    id: null,
    error: tooLarge
      ? { code: -32600, message: `Request too large (max ${MAX_REQUEST_KB} KB)` }
      : { code: -32700, message: 'Parse error: the body is not valid JSON' },
  });
});

/** A browser opening /mcp lands on the page that explains how to install the MCP server. */
app.get('/mcp', (req, res) => {
  if (req.accepts(['text/html', 'text/event-stream']) === 'text/html') {
    const cookie = /(?:^|;\s*)lang=(\w+)/.exec(req.headers.cookie ?? '')?.[1];
    const lang = isLang(cookie) ? cookie : req.acceptsLanguages('en', 'es') || DEFAULT_LANG;
    res.redirect(302, `/${lang}/mcp`);
    return;
  }
  res.setHeader('Allow', 'POST');
  res.status(405).json({
    jsonrpc: '2.0',
    error: { code: -32000, message: 'Method not allowed: this MCP server only accepts POST.' },
    id: null,
  });
});

app.get('/sitemap.xml', (_req, res) => {
  res.type('application/xml').setHeader('Cache-Control', 'public, max-age=3600');
  res.send(buildSitemap());
});

/** Serve static files from /browser (hashed assets are immutable). */
app.use(
  express.static(browserDistFolder, {
    maxAge: '1y',
    index: false,
    redirect: false,
    setHeaders: (res, path) => {
      if (!/-[A-Za-z0-9_]{8}\.(js|css|woff2?)$/.test(path)) {
        res.setHeader('Cache-Control', 'public, max-age=3600');
      }
    },
  }),
);

/** Handle all other requests by rendering the Angular application. */
app.use((req, res, next) => {
  angularApp
    .handle(req)
    .then((response) => (response ? writeResponseToNodeResponse(response, res) : next()))
    .catch(next);
});

if (isMainModule(import.meta.url) || process.env['pm_id']) {
  const port = process.env['PORT'] || 4000;
  app.listen(port, (error) => {
    if (error) throw error;
    console.log(`Node Express server listening on http://localhost:${port}`);
  });
}

/** Request handler used by the Angular CLI (dev-server and build) and by the Vercel function. */
export const reqHandler = createNodeRequestHandler(app);
