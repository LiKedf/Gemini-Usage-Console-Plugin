import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const CSS = `
:root {
  color-scheme: light dark;
  --bg: var(--color-background-primary, #f8fafc);
  --card: var(--color-background-secondary, #ffffff);
  --border: var(--color-border-primary, rgba(15,23,42,0.12));
  --fg: var(--color-text-primary, #0f172a);
  --muted: var(--color-text-secondary, #64748b);
  --accent: #2563eb;
  --accent-2: #7c3aed;
  --c-ok: #10b981;
  --c-warn: #d97706;
  --c-err: #dc2626;
  --tick-stroke: rgba(15,23,42,0.14);
  --track-stroke: rgba(15,23,42,0.09);
}
[data-theme="dark"], html.dark {
  --bg: var(--color-background-primary, #090d16);
  --card: var(--color-background-secondary, #111827);
  --border: var(--color-border-primary, rgba(148,163,184,0.18));
  --fg: var(--color-text-primary, #f1f5f9);
  --muted: var(--color-text-secondary, #94a3b8);
  --accent: #38bdf8;
  --accent-2: #818cf8;
  --c-ok: #22c55e;
  --c-warn: #f59e0b;
  --c-err: #ef4444;
  --tick-stroke: rgba(226,232,240,0.14);
  --track-stroke: rgba(226,232,240,0.10);
}
* { box-sizing: border-box; }
body {
  margin: 0; padding: 16px 20px 28px;
  background-color: var(--bg);
  background-image:
    radial-gradient(color-mix(in srgb, var(--fg) 7%, transparent) 1px, transparent 1px),
    linear-gradient(180deg, color-mix(in srgb, var(--accent) 6%, transparent) 0%, transparent 240px);
  background-size: 18px 18px, 100% 100%;
  color: var(--fg);
  font-family: var(--font-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif);
  font-size: 12.5px; line-height: 1.45;
  -webkit-font-smoothing: antialiased;
}
.shell { max-width: 1180px; margin: 0 auto; display: flex; flex-direction: column; gap: 16px; }
.hud-card {
  position: relative;
  background: linear-gradient(165deg, color-mix(in srgb, var(--accent) 4%, var(--card)) 0%, var(--card) 58%);
  border: 1px solid var(--border);
  border-radius: 12px; overflow: hidden;
  transition: border-color 0.2s ease, box-shadow 0.2s ease;
}
.hud-card::before {
  content: ''; position: absolute; top: 0; left: 0; right: 0; height: 1px;
  background: linear-gradient(90deg, transparent 5%, color-mix(in srgb, var(--accent) 55%, transparent) 50%, transparent 95%);
  pointer-events: none;
}
.hud-card:hover {
  border-color: color-mix(in srgb, var(--accent) 42%, var(--border));
  box-shadow: 0 6px 24px -8px color-mix(in srgb, var(--accent) 18%, transparent);
}
.podium-1 { border-color: color-mix(in srgb, var(--c-warn) 48%, var(--border)); background: linear-gradient(160deg, color-mix(in srgb, var(--c-warn) 12%, var(--card)) 0%, var(--card) 62%); }
.podium-1::before { height: 2px; background: linear-gradient(90deg, transparent, var(--c-warn), transparent); }
.podium-2 { border-color: color-mix(in srgb, var(--accent) 38%, var(--border)); }
.podium-3 { border-color: color-mix(in srgb, var(--accent-2) 38%, var(--border)); }
.pad-sm { padding: 12px 14px; } .pad-md { padding: 14px 16px; } .pad-lg { padding: 24px; }
.stack-xs { display: flex; flex-direction: column; gap: 8px; }
.stack-sm { display: flex; flex-direction: column; gap: 10px; }
.stack-md { display: flex; flex-direction: column; gap: 14px; }
.grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 14px; }
.grid-3 { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 12px; }
.grid-4 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
.grid-5 { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; }
.space-between { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.row-gap { display: flex; align-items: center; gap: 7px; }
.row-gap-md { display: flex; align-items: center; gap: 12px; }
.wrap { flex-wrap: wrap; } .align-start { align-items: flex-start; } .align-base { align-items: baseline; }
.center { text-align: center; } .min-w-0 { min-width: 0; } .truncate { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.nowrap { white-space: nowrap; } .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-variant-numeric: tabular-nums; }
.bold { font-weight: 700; } .normal { font-weight: 400; } .small { font-size: 11px; } .tiny { font-size: 10px; }
.fg { color: var(--fg); } .muted { color: var(--muted); } .accent { color: var(--accent); } .ok { color: var(--c-ok); }
.micro-label { font-size: 10px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
.brand-badge { width: 40px; height: 40px; border-radius: 11px; display: flex; align-items: center; justify-content: center; font-weight: 900; font-family: ui-monospace, monospace; background: linear-gradient(135deg, var(--accent), var(--accent-2)); color: #fff; box-shadow: 0 4px 14px color-mix(in srgb, var(--accent) 40%, transparent); flex-shrink: 0; }
.main-title { margin: 2px 0 0; font-size: 16px; font-weight: 800; letter-spacing: -0.01em; }
.sec-title { font-size: 13.5px; font-weight: 700; margin-top: 2px; }
.header-right { display: flex; flex-direction: column; align-items: flex-end; gap: 6px; }
.pulse-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--c-ok); box-shadow: 0 0 8px var(--c-ok); animation: pulse 2.2s infinite ease-in-out; }
@keyframes pulse { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: 0.45; transform: scale(0.85); } }
.pill-group { display: inline-flex; gap: 3px; padding: 3px; border-radius: 10px; border: 1px solid var(--border); background: color-mix(in srgb, var(--fg) 4%, var(--card)); }
.pill-btn, .sort-btn, .action-btn { border: 1px solid transparent; background: transparent; color: var(--muted); font-family: ui-monospace, monospace; font-size: 11px; padding: 4px 10px; border-radius: 7px; cursor: pointer; transition: all 0.15s ease; }
.pill-btn:hover, .sort-btn:hover { color: var(--fg); }
.pill-btn.active, .sort-btn.active { background: linear-gradient(135deg, var(--accent), var(--accent-2)); color: #fff; font-weight: 700; box-shadow: 0 2px 10px color-mix(in srgb, var(--accent) 35%, transparent); }
.sort-btn { border-color: var(--border); background: var(--card); }
.action-btn { border-color: var(--border); background: var(--card); color: var(--fg); font-weight: 700; padding: 5px 11px; }
.action-btn:hover:not(:disabled) { border-color: var(--accent); }
.action-btn:disabled { opacity: 0.6; cursor: default; }
.kpi-val { font-size: 20px; font-weight: 800; margin: 4px 0 3px; letter-spacing: -0.02em; }
.big-num { font-size: 22px; font-weight: 800; letter-spacing: -0.02em; }
.tabs-nav { display: flex; gap: 4px; border-bottom: 1px solid var(--border); overflow-x: auto; }
.tab-btn { background: transparent; border: none; border-bottom: 2px solid transparent; color: var(--muted); font-family: ui-monospace, monospace; font-size: 11.5px; font-weight: 600; padding: 9px 14px; cursor: pointer; white-space: nowrap; transition: all 0.15s ease; }
.tab-btn:hover { color: var(--fg); }
.tab-btn.active { color: var(--fg); border-bottom-color: var(--accent); background: color-mix(in srgb, var(--accent) 7%, transparent); }
.card-head { padding: 10px 14px; border-bottom: 1px solid var(--border); display: flex; align-items: center; justify-content: space-between; background: color-mix(in srgb, var(--fg) 2.5%, transparent); }
.card-title { font-weight: 700; font-size: 13px; }
.info-icon { color: var(--muted); cursor: help; }
.quota-row { display: flex; align-items: center; justify-content: space-between; gap: 14px; padding: 12px 14px; border-bottom: 1px solid var(--border); }
.quota-row:last-child { border-bottom: none; }
.quota-left { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 5px; }
.quota-right { display: flex; align-items: center; gap: 12px; flex-shrink: 0; }
.pct-col { text-align: right; font-family: ui-monospace, monospace; }
.pct-val { font-size: 14px; font-weight: 800; }
.b-title { font-weight: 600; font-size: 13px; }
.b-sub { font-size: 11.5px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.win-tag { padding: 1px 6px; border-radius: 5px; font-size: 10px; font-family: ui-monospace, monospace; border: 1px solid var(--border); color: var(--muted); white-space: nowrap; }
.chip-ok { padding: 3px 9px; border-radius: 6px; font-weight: 700; font-size: 11.5px; border: 1px solid var(--border); color: var(--c-ok); background: color-mix(in srgb, var(--c-ok) 11%, transparent); }
.bar-track { height: 6px; width: 100%; max-width: 420px; border-radius: 999px; overflow: hidden; background: var(--track-stroke); }
.bar-fill { height: 100%; border-radius: 999px; }
.accent-grad { background: linear-gradient(90deg, var(--accent), var(--accent-2)); }
.ring-wrap { position: relative; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }
.ring-text { position: absolute; font-family: ui-monospace, monospace; font-weight: 800; font-size: 11px; }
.spectrum-bar { display: flex; height: 6px; border-radius: 999px; overflow: hidden; background: var(--track-stroke); }
.spectrum-bar.lg { height: 12px; }
.seg-in { background: #38bdf8; } .seg-cache { background: var(--c-ok); } .seg-out { background: var(--c-warn); }
.dot-sq { width: 10px; height: 10px; border-radius: 3px; flex-shrink: 0; }
.donut-box { display: flex; align-items: center; gap: 18px; flex-wrap: wrap; }
.donut-center { position: absolute; display: flex; flex-direction: column; align-items: center; font-family: ui-monospace, monospace; }
.donut-num { font-size: 17px; font-weight: 800; }
.legend-col { flex: 1; min-width: 180px; display: flex; flex-direction: column; gap: 6px; }
.legend-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding-bottom: 5px; border-bottom: 1px solid var(--border); }
.legend-row:last-child { border-bottom: none; padding-bottom: 0; }
.tool-item { display: flex; flex-direction: column; gap: 4px; }
.border-top { border-top: 1px solid var(--border); } .border-bottom { border-bottom: 1px solid var(--border); }
.pt-sm { padding-top: 8px; } .pb-sm { padding-bottom: 8px; }
.table-wrap { overflow-x: auto; }
table { width: 100%; border-collapse: collapse; }
th { text-align: left; padding: 9px 12px; font-family: ui-monospace, monospace; font-size: 10.5px; letter-spacing: 0.06em; color: var(--muted); border-bottom: 1px solid var(--border); background: color-mix(in srgb, var(--fg) 3%, transparent); white-space: nowrap; }
td { padding: 9px 12px; border-bottom: 1px solid var(--border); vertical-align: middle; }
tr:last-child td { border-bottom: none; }
tr:hover td { background: color-mix(in srgb, var(--accent) 4%, transparent); }
th.num, td.num { text-align: right; }
.chart-row { display: flex; align-items: flex-end; gap: 8px; height: 186px; padding-top: 12px; overflow-x: auto; }
.chart-row.short { height: 160px; gap: 5px; }
.bar-col { flex: 1; min-width: 26px; max-width: 46px; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 5px; cursor: pointer; }
.bar-col.narrow { min-width: 18px; }
.bar-stack { width: 100%; border-radius: 5px 5px 0 0; overflow: hidden; display: flex; flex-direction: column-reverse; border: 1px solid var(--border); }
.pulse-bar { width: 100%; border-radius: 3px 3px 0 0; background: var(--track-stroke); }
.pulse-bar.lit { background: linear-gradient(180deg, var(--accent), color-mix(in srgb, var(--accent) 30%, transparent)); box-shadow: 0 0 8px color-mix(in srgb, var(--accent) 35%, transparent); }
.search-box { padding: 6px 12px; border-radius: 8px; border: 1px solid var(--border); background: var(--card); color: var(--fg); font-family: ui-monospace, monospace; font-size: 12px; width: 320px; max-width: 100%; outline: none; }
.search-box:focus { border-color: var(--accent); }
`;

async function build() {
  const res = await esbuild.build({
    entryPoints: [path.join(__dirname, 'app.ts')],
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: ['es2022'],
    minify: true,
    write: false,
  });
  const js = res.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
  const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Antigravity Usage Telemetry Console</title>
  <style>${CSS}</style>
</head>
<body>
  <div id="root"></div>
  <script type="module">${js}</script>
</body>
</html>`;
  const outPath = path.join(__dirname, 'console_app.html');
  fs.writeFileSync(outPath, html, 'utf-8');
  console.log(`[build:app] Built ${outPath} (${(Buffer.byteLength(html) / 1024).toFixed(1)} KB)`);
}

build().catch((err) => {
  console.error(err);
  process.exit(1);
});
