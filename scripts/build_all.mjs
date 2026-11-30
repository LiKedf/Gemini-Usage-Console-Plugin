import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

async function buildAll() {
  fs.mkdirSync(path.join(rootDir, 'out'), { recursive: true });
  fs.mkdirSync(path.join(rootDir, 'mcp'), { recursive: true });

  // 1. Bundle TelemetryDataService as standalone ESM for MCP server & Sidecar
  await esbuild.build({
    entryPoints: [path.join(rootDir, 'src', 'data', 'telemetryService.ts')],
    outfile: path.join(rootDir, 'out', 'telemetryService.mjs'),
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: ['node22'],
    external: ['node:*', '../lib/usage_core.mjs'],
    plugins: [
      {
        name: 'externalize-usage-core',
        setup(build) {
          build.onResolve({ filter: /usage_core\.mjs$/ }, () => ({
            path: '../lib/usage_core.mjs',
            external: true,
          }));
        },
      },
    ],
  });
  console.log('[build] Built out/telemetryService.mjs');

  // 2. Bundle standard VS Code / Antigravity IDE extension entry (CommonJS)
  await esbuild.build({
    entryPoints: [path.join(rootDir, 'src', 'extension.ts')],
    outfile: path.join(rootDir, 'out', 'extension.cjs'),
    bundle: true,
    format: 'cjs',
    platform: 'node',
    target: ['node20'],
    external: ['vscode'],
  });
  console.log('[build] Built out/extension.cjs (VS Code / Antigravity IDE Extension)');

  // 3. Bundle single-file Cyber-Telemetry Console HTML (Apache ECharts + MCP Apps SDK + CSS)
  const css = fs.readFileSync(path.join(rootDir, 'src', 'webview', 'styles.css'), 'utf-8');
  const clientRes = await esbuild.build({
    entryPoints: [path.join(rootDir, 'src', 'webview', 'client.ts')],
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: ['es2022'],
    minify: true,
    write: false,
  });

  const jsCode = clientRes.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
  const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Antigravity Telemetry Core</title>
  <style>${css}</style>
</head>
<body>
  <div id="app"></div>
  <script type="module">${jsCode}</script>
</body>
</html>`;

  const outHtml = path.join(rootDir, 'mcp', 'console_app.html');
  fs.writeFileSync(outHtml, html, 'utf-8');
  console.log(`[build] Built mcp/console_app.html (${(Buffer.byteLength(html) / 1024).toFixed(1)} KB)`);
}

buildAll().catch((err) => {
  console.error('[build] Error:', err);
  process.exit(1);
});
