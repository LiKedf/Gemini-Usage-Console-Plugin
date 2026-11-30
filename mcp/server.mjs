import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { TelemetryDataService } from '../out/telemetryService.mjs';
import { formatCompactNumber, renderQuotaMarkdownSection } from '../lib/usage_core.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_URI = 'ui://agy-usage-leaderboard/console.html';
const APP_HTML_PATH = path.join(__dirname, 'console_app.html');
const service = new TelemetryDataService();

const GLOBAL_CONSOLE_META = {
  ui: {
    resourceUri: APP_URI,
    visibility: ['model', 'app'],
  },
  'com.google.antigravity/ui': {
    entrypoints: [
      { type: 'global', title: '使用量控制台' },
      { type: 'aux_pane', title: '使用量控制台' },
    ],
  },
};

const APP_ONLY_META = {
  ui: { visibility: ['app'] },
};

const TOOLS = [
  {
    name: 'open_usage_console',
    title: '使用量控制台',
    description:
      '打开 Antigravity Telemetry Core 模型遥测控制台（深空赛博 UI + Apache ECharts 环形图/堆叠渐变柱状图/可下钻树状图 + 实时周/5小时配额监控与模型排行榜）。',
    inputSchema: {
      type: 'object',
      properties: {
        range: { type: 'string', enum: ['today', '7d', '30d', 'all'] },
        modelFilter: { type: 'string' },
      },
    },
    _meta: GLOBAL_CONSOLE_META,
  },
  {
    name: 'app_refresh_console',
    title: 'Refresh Telemetry Snapshot',
    description: 'App-only refresh/filter tool for Telemetry Core.',
    inputSchema: {
      type: 'object',
      properties: {
        range: { type: 'string', enum: ['today', '7d', '30d', 'all'] },
        modelFilter: { type: 'string' },
      },
    },
    _meta: APP_ONLY_META,
  },
  {
    name: 'app_simulate_request',
    title: 'Simulate Live Request',
    description: 'App-only tool to inject a realistic live request and return updated telemetry.',
    inputSchema: {
      type: 'object',
      properties: {
        range: { type: 'string', enum: ['today', '7d', '30d', 'all'] },
        modelFilter: { type: 'string' },
      },
    },
    _meta: APP_ONLY_META,
  },
  {
    name: 'app_reset_simulated',
    title: 'Reset Simulated Telemetry',
    description: 'App-only tool to clear simulated events and reload real local logs.',
    inputSchema: {
      type: 'object',
      properties: {
        range: { type: 'string', enum: ['today', '7d', '30d', 'all'] },
        modelFilter: { type: 'string' },
      },
    },
    _meta: APP_ONLY_META,
  },
];

function loadAppHtml() {
  try {
    return fs.readFileSync(APP_HTML_PATH, 'utf-8');
  } catch (err) {
    return `<!doctype html><html><body style="background:#070B14;color:#F1F5F9;font-family:monospace;padding:24px"><h3>Telemetry bundle not built</h3><p>${String(
      err?.message || err
    )}</p></body></html>`;
  }
}

const ok = (id, result) => ({ jsonrpc: '2.0', id, result });
const fail = (id, code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

async function handleMessage(msg) {
  if (!msg || typeof msg !== 'object') return fail(null, -32600, 'Invalid Request');
  const { id, method, params } = msg;
  if (id === undefined) return null;

  try {
    switch (method) {
      case 'initialize':
        return ok(id, {
          protocolVersion: typeof params?.protocolVersion === 'string' ? params.protocolVersion : '2025-03-26',
          capabilities: { tools: {}, resources: {} },
          serverInfo: { name: 'agy-telemetry-mcp', version: '4.0.0' },
        });
      case 'ping':
        return ok(id, {});
      case 'resources/list':
        return ok(id, {
          resources: [
            {
              uri: APP_URI,
              name: 'Antigravity Telemetry Core Console',
              mimeType: 'text/html;profile=mcp-app',
              _meta: { ui: { prefersBorder: false } },
            },
          ],
        });
      case 'resources/read':
        if (params?.uri !== APP_URI) return fail(id, -32602, `Unknown URI: ${String(params?.uri)}`);
        return ok(id, {
          contents: [
            {
              uri: APP_URI,
              mimeType: 'text/html;profile=mcp-app',
              text: loadAppHtml(),
              _meta: { ui: { prefersBorder: false } },
            },
          ],
        });
      case 'tools/list':
        return ok(id, { tools: TOOLS });
      case 'tools/call': {
        const name = params?.name;
        const args = params?.arguments && typeof params.arguments === 'object' ? params.arguments : {};
        const range = ['today', '7d', '30d', 'all'].includes(args.range) ? args.range : '7d';
        const modelFilter = typeof args.modelFilter === 'string' ? args.modelFilter : '';
        const scopeFilter = typeof args.scopeFilter === 'string' ? args.scopeFilter : '';

        if (name === 'app_simulate_request') {
          await service.simulateLiveRequest();
        } else if (name === 'app_reset_simulated') {
          await service.resetSimulatedData();
        } else if (name !== 'open_usage_console' && name !== 'app_refresh_console') {
          return fail(id, -32601, `Unknown tool: ${String(name)}`);
        }

        const snap = await service.getSnapshot(range, modelFilter, scopeFilter);
        const text =
          name === 'open_usage_console'
            ? [
                `## ⚡ Antigravity Telemetry Core (${snap.range})`,
                renderQuotaMarkdownSection(snap.quota),
                `- **总 Token**: ${formatCompactNumber(snap.kpis.totalTokens)} | **预估费用**: $${snap.kpis.estimatedCostUsd.toFixed(2)} | **缓存命中率**: ${snap.kpis.cacheHitRate}% | **今日请求**: ${snap.kpis.todayRequests}`,
              ]
                .filter(Boolean)
                .join('\n')
            : `Synced Telemetry Core (${snap.kpis.totalTokens} tokens, $${snap.kpis.estimatedCostUsd.toFixed(2)}).`;

        return ok(id, {
          content: [{ type: 'text', text }],
          structuredContent: snap,
        });
      }
      default:
        return fail(id, -32601, `Method not found: ${String(method)}`);
    }
  } catch (err) {
    return fail(id, -32603, err instanceof Error ? err.message : String(err));
  }
}

const rl = readline.createInterface({ input: process.stdin, terminal: false });
rl.on('line', async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    process.stdout.write(`${JSON.stringify(fail(null, -32700, 'Parse error'))}\n`);
    return;
  }
  const res = await handleMessage(parsed);
  if (res) process.stdout.write(`${JSON.stringify(res)}\n`);
});
