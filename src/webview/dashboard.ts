import fs from 'node:fs';
import path from 'node:path';
import type { TelemetrySnapshot } from '../data/telemetryService';

/**
 * Generates the self-contained Webview HTML document for VS Code / Antigravity IDE,
 * Antigravity Sidecar, or MCP App by embedding the locally bundled Apache ECharts client.
 */
export function buildTelemetryConsoleHtml(options: {
  bundleHtmlPath: string;
  initialSnapshot?: TelemetrySnapshot;
  hostMode: 'vscode' | 'mcp' | 'sidecar';
  extraHeadHtml?: string;
}): string {
  const rawHtml = fs.readFileSync(options.bundleHtmlPath, 'utf-8');
  const bootScript = `<script>
    window.__TELEMETRY_HOST_MODE__ = ${JSON.stringify(options.hostMode)};
    ${
      options.initialSnapshot
        ? `window.__TELEMETRY_INITIAL__ = ${JSON.stringify(options.initialSnapshot).replace(/<\/script/gi, '<\\/script')};`
        : ''
    }
  </script>`;
  return rawHtml.replace('</head>', `${options.extraHeadHtml || ''}${bootScript}</head>`);
}

export function resolveBundleHtmlPath(extensionRoot: string): string {
  return path.join(extensionRoot, 'mcp', 'console_app.html');
}
