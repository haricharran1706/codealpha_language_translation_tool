import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getConfig, loadEnvFile } from './src/config.js';
import { LANGUAGES } from './src/languages.js';
import { detectLanguage, PROVIDER_LABELS, translateText, TranslationError } from './src/translator.js';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const DEFAULT_PUBLIC_DIR = resolve(__dirname, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

const MAX_BODY_BYTES = 1024 * 1024; // 1 MB

function sendJson(res, statusCode, data) {
  const payload = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
  });
  res.end(payload);
}

async function readJsonBody(req) {
  return new Promise((resolveBody, rejectBody) => {
    const chunks = [];
    let totalBytes = 0;

    req.on('data', (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        rejectBody(new TranslationError('Request body too large.', 413, 'PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolveBody({});
        return;
      }
      try {
        resolveBody(JSON.parse(raw));
      } catch {
        rejectBody(new TranslationError('Invalid JSON request body.', 400, 'INVALID_JSON'));
      }
    });

    req.on('error', (err) => {
      rejectBody(err);
    });
  });
}

function getProviderSummary(config) {
  let activePrimary = 'google-web';
  if (config.defaultProvider !== 'auto') {
    activePrimary = config.defaultProvider;
  } else if (config.googleApiKey) {
    activePrimary = 'google-cloud';
  } else if (config.azureKey) {
    activePrimary = 'microsoft';
  }

  return {
    defaultProvider: config.defaultProvider,
    activePrimary,
    activePrimaryLabel: PROVIDER_LABELS[activePrimary] || activePrimary,
    configured: {
      'google-cloud': Boolean(config.googleApiKey),
      microsoft: Boolean(config.azureKey),
      'google-web': true,
      mymemory: true,
    },
  };
}

async function serveStaticFile(reqPath, publicDir, res) {
  const safeRelative = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '');
  const resolvedPath = resolve(publicDir, normalize(safeRelative));

  if (!resolvedPath.startsWith(publicDir)) {
    sendJson(res, 403, { error: 'Forbidden', code: 'FORBIDDEN' });
    return;
  }

  try {
    const fileBuffer = await readFile(resolvedPath);
    const ext = extname(resolvedPath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(fileBuffer);
  } catch (err) {
    if (err?.code === 'ENOENT' || err?.code === 'EISDIR') {
      sendJson(res, 404, { error: 'Not found', code: 'NOT_FOUND' });
      return;
    }
    sendJson(res, 500, { error: 'Failed to read static asset', code: 'STATIC_ERROR' });
  }
}

/**
 * Creates the HTTP server instance.
 */
export function createAppServer({
  config = getConfig(),
  publicDir = DEFAULT_PUBLIC_DIR,
  fetchImpl = globalThis.fetch,
} = {}) {
  return http.createServer(async (req, res) => {
    const requestUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = requestUrl.pathname;
    const method = (req.method || 'GET').toUpperCase();

    try {
      if (pathname === '/api/health' && method === 'GET') {
        sendJson(res, 200, {
          status: 'ok',
          maxTextLength: config.maxTextLength,
          providers: getProviderSummary(config),
        });
        return;
      }

      if (pathname === '/api/languages' && method === 'GET') {
        sendJson(res, 200, { languages: LANGUAGES });
        return;
      }

      if (pathname === '/api/translate' && method === 'POST') {
        const body = await readJsonBody(req);
        const result = await translateText({
          text: body.text,
          source: body.source || 'auto',
          target: body.target,
          provider: body.provider || 'auto',
          config,
          fetchImpl,
        });
        sendJson(res, 200, result);
        return;
      }

      if (pathname === '/api/detect' && method === 'POST') {
        const body = await readJsonBody(req);
        const result = await detectLanguage({
          text: body.text,
          config,
          fetchImpl,
        });
        sendJson(res, 200, result);
        return;
      }

      if (pathname.startsWith('/api/')) {
        sendJson(res, 404, { error: 'API endpoint not found', code: 'NOT_FOUND' });
        return;
      }

      if (method !== 'GET' && method !== 'HEAD') {
        sendJson(res, 405, { error: 'Method not allowed', code: 'METHOD_NOT_ALLOWED' });
        return;
      }

      await serveStaticFile(pathname, publicDir, res);
    } catch (err) {
      if (err instanceof TranslationError) {
        sendJson(res, err.statusCode, { error: err.message, code: err.code });
        return;
      }
      console.error('Unhandled server error:', err);
      sendJson(res, 500, { error: 'Internal server error', code: 'INTERNAL_ERROR' });
    }
  });
}

// Start server only when executed as entry script
const isMainModule =
  process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMainModule) {
  loadEnvFile();
  const config = getConfig();
  const server = createAppServer({ config });
  server.listen(config.port, config.host, () => {
    const summary = getProviderSummary(config);
    console.log(
      `LinguaBridge server running at http://${config.host}:${config.port} (Primary provider: ${summary.activePrimaryLabel})`
    );
  });
}
