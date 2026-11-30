import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TelemetryDataService } from '../../out/telemetryService.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BUNDLE_HTML_PATH = path.resolve(__dirname, '..', '..', 'mcp', 'console_app.html');
const BIND_HOST = '127.0.0.1';
const PORT = Number(process.env.ANTIGRAVITY_SIDECAR_WEB_PORT || 0);
const service = new TelemetryDataService();

function loadPreloadJs() {
  const candidates = [
    process.env.ANTIGRAVITY_APP_DATA_DIR
      ? path.join(process.env.ANTIGRAVITY_APP_DATA_DIR, 'lib', 'node_modules', 'sidecar_sdk', 'preload.js')
      : '',
    path.join(os.homedir(), '.gemini', 'antigravity', 'lib', 'node_modules', 'sidecar_sdk', 'preload.js'),
  ].filter(Boolean);
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) return fs.readFileSync(p, 'utf-8');
    } catch {}
  }
  return '// Preload bridge stub\n';
}

const PRELOAD_JS = loadPreloadJs();

function readJsonBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf-8') || '{}'));
      } catch {
        resolve({});
      }
    });
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${BIND_HOST}:${PORT || 80}`);
    const pathname = url.pathname;

    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      res.writeHead(204).end();
      return;
    }

    if (pathname === '/preload.js') {
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(PRELOAD_JS);
      return;
    }

    if (pathname === '/api/telemetry' && req.method === 'GET') {
      const range = url.searchParams.get('range') || '7d';
      const model = url.searchParams.get('model') || '';
      const scope = url.searchParams.get('scope') || '';
      const snap = await service.getSnapshot(range, model, scope);
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(snap));
      return;
    }

    if (pathname === '/api/simulate' && req.method === 'POST') {
      const body = await readJsonBody(req);
      await service.simulateLiveRequest();
      const snap = await service.getSnapshot(body.range || '7d', body.modelFilter || '', body.scopeFilter || '');
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(snap));
      return;
    }

    if (pathname === '/api/reset' && req.method === 'POST') {
      const body = await readJsonBody(req);
      await service.resetSimulatedData();
      const snap = await service.getSnapshot(body.range || '7d', '', '');
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(snap));
      return;
    }

    if (pathname === '/' || pathname === '/index.html') {
      const snap = await service.getSnapshot('7d', '');
      const rawHtml = fs.readFileSync(BUNDLE_HTML_PATH, 'utf-8');
      const boot = `<script src="/preload.js"></script><script>window.__TELEMETRY_HOST_MODE__="sidecar";window.__TELEMETRY_INITIAL__=${JSON.stringify(
        snap
      ).replace(/<\/script/gi, '<\\/script')};</script>`;
      const html = rawHtml.replace('</head>', `${boot}</head>`);
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(html);
      return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
  } catch (err) {
    console.error('[usage_console] Request error:', err);
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(String(err?.message || err));
    }
  }
});

server.listen(PORT, BIND_HOST, () => {
  const actualPort = server.address()?.port ?? PORT;
  console.log(`[usage_console] Antigravity Telemetry Core listening on ${BIND_HOST}:${actualPort}`);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => server.close(() => process.exit(0)));
}
