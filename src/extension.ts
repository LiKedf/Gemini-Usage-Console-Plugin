import * as vscode from 'vscode';
import {
  TelemetryDataService,
  type TelemetryEventRecord,
  type TelemetrySnapshot,
  type TimeRange,
} from './data/telemetryService';
import { buildTelemetryConsoleHtml, resolveBundleHtmlPath } from './webview/dashboard';

const STORAGE_KEY = 'antigravityTelemetry.simulatedEvents';
const THRESHOLD_KEY = 'antigravityTelemetry.alertThresholdPct';

function formatStatusTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(Math.round(n));
}

function buildStatusTooltip(snap: TelemetrySnapshot): vscode.MarkdownString {
  const md = new vscode.MarkdownString();
  md.isTrusted = true;
  md.supportThemeIcons = true;
  const topModel = snap.models[0];
  md.appendMarkdown(`**Antigravity Telemetry** · \`${snap.range}\`\n\n`);
  md.appendMarkdown(`| 指标 | 数值 |\n| :--- | ---: |\n`);
  md.appendMarkdown(`| 总 Token 消耗 | **${snap.kpis.totalTokens.toLocaleString()}** |\n`);
  md.appendMarkdown(`| 剩余额度 | **${snap.billing.remainingPercent}%** (${snap.billing.planName}) |\n`);
  md.appendMarkdown(`| 预估费用 | **$${snap.kpis.estimatedCostUsd.toFixed(2)}** |\n`);
  md.appendMarkdown(`| 平均首字延迟 (TTFT) | **${snap.kpis.avgTtftMs} ms** |\n`);
  md.appendMarkdown(`| 缓存命中率 | **${snap.kpis.cacheHitRate}%** |\n`);
  if (topModel) {
    md.appendMarkdown(`| 冠军模型 (#1) | ${topModel.displayName} (${topModel.sharePercent}%) |\n`);
  }
  md.appendMarkdown(`\n---\n点击打开多视图遥测控制台 · 快捷键 \`Ctrl+Alt+T\``);
  return md;
}

export function activate(context: vscode.ExtensionContext) {
  const service = new TelemetryDataService({
    loadPersisted: () => context.globalState.get<TelemetryEventRecord[]>(STORAGE_KEY),
    savePersisted: (events) => context.globalState.update(STORAGE_KEY, events),
  });

  let activePanel: vscode.WebviewPanel | undefined;
  let currentRange: TimeRange = '7d';
  let currentModelFilter = '';
  let currentScopeFilter = '';
  let alertThresholdPct = context.globalState.get<number>(THRESHOLD_KEY) ?? 20;

  // 1. Minimalist Status Bar with live remaining quota & low-quota warning highlight
  const statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  statusBarItem.command = 'antigravityTelemetry.openConsole';
  statusBarItem.text = '✦ syncing telemetry…';
  statusBarItem.tooltip = 'Antigravity Telemetry — 点击打开模型与额度遥测控制台';
  statusBarItem.show();
  context.subscriptions.push(statusBarItem);

  async function refreshStatusBarAndPanel(toast?: string) {
    const snap = await service.getSnapshot(currentRange, currentModelFilter, currentScopeFilter, alertThresholdPct);
    const remPct = snap.billing.remainingPercent;
    const isLow = remPct <= alertThresholdPct;
    statusBarItem.text = `${isLow ? '$(warning)' : '✦'} ${formatStatusTokens(snap.kpis.totalTokens)} tokens · 剩余额度 ${remPct}%`;
    statusBarItem.backgroundColor = isLow ? new vscode.ThemeColor('statusBarItem.warningBackground') : undefined;
    statusBarItem.tooltip = buildStatusTooltip(snap);
    if (activePanel) {
      activePanel.webview.postMessage({ type: 'snapshot', data: snap, toast });
    }
    return snap;
  }

  context.subscriptions.push(
    vscode.window.onDidChangeActiveColorTheme((theme) => {
      if (activePanel) {
        const isLight =
          theme.kind === vscode.ColorThemeKind.Light ||
          theme.kind === vscode.ColorThemeKind.HighContrastLight;
        activePanel.webview.postMessage({ type: 'theme', mode: isLight ? 'light' : 'dark' });
      }
    })
  );

  // 2. Main Multi-View Webview Console Panel
  const openConsoleCmd = vscode.commands.registerCommand('antigravityTelemetry.openConsole', async () => {
    if (activePanel) {
      activePanel.reveal(vscode.ViewColumn.One);
      await refreshStatusBarAndPanel();
      return;
    }

    activePanel = vscode.window.createWebviewPanel(
      'antigravityTelemetryConsole',
      'Antigravity Telemetry',
      vscode.ViewColumn.One,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
      }
    );

    const bundleHtmlPath = resolveBundleHtmlPath(context.extensionPath);
    activePanel.webview.html = buildTelemetryConsoleHtml({
      bundleHtmlPath,
      hostMode: 'vscode',
    });

    activePanel.webview.onDidReceiveMessage(async (msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'ready') {
        await refreshStatusBarAndPanel();
      } else if (msg.type === 'filter') {
        currentRange = msg.range || currentRange;
        currentModelFilter = msg.modelFilter ?? '';
        currentScopeFilter = msg.scopeFilter ?? '';
        await refreshStatusBarAndPanel();
      } else if (msg.type === 'threshold') {
        const val = Number(msg.alertThresholdPct);
        if (Number.isFinite(val) && val >= 5 && val <= 50) {
          alertThresholdPct = Math.round(val);
          await context.globalState.update(THRESHOLD_KEY, alertThresholdPct);
          await refreshStatusBarAndPanel(`预警阈值已更新为 ${alertThresholdPct}%`);
        }
      } else if (msg.type === 'simulate') {
        await service.simulateLiveRequest();
        await refreshStatusBarAndPanel('已注入一次模拟请求，总览、额度与排行已同步更新');
      } else if (msg.type === 'reset') {
        currentModelFilter = '';
        currentScopeFilter = '';
        await service.resetSimulatedData();
        await refreshStatusBarAndPanel('已重置模拟数据并重新扫描本地遥测记录');
      }
    });

    activePanel.onDidDispose(() => {
      activePanel = undefined;
    });
  });

  // 3. Command Palette Quick Simulate
  const simulateCmd = vscode.commands.registerCommand('antigravityTelemetry.simulateRequest', async () => {
    await service.simulateLiveRequest();
    await refreshStatusBarAndPanel('已注入一次模拟请求');
  });

  // 4. Activity Bar Minimalist Sidebar View
  const sidebarProvider: vscode.WebviewViewProvider = {
    resolveWebviewView(webviewView) {
      webviewView.webview.options = { enableScripts: true };
      webviewView.webview.html = `<!doctype html>
      <html>
      <body style="margin:0;padding:12px;background:var(--vscode-sideBar-background,#09090B);color:var(--vscode-foreground,#FAFAFA);font-family:'Inter',system-ui,sans-serif;font-size:12px;">
        <div style="border:1px solid var(--vscode-widget-border,rgba(255,255,255,0.08));border-radius:8px;padding:14px;background:var(--vscode-editor-background,#111113);">
          <div style="font-weight:600;font-size:13px;letter-spacing:-0.01em;margin-bottom:6px;">Antigravity Telemetry</div>
          <p style="color:var(--vscode-descriptionForeground,#A1A1AA);line-height:1.5;margin:0 0 12px;">多视图模型与额度遥测控制台：Overview 图表联动、Quota 消耗预测、Leaderboard 领奖台排行。</p>
          <button id="open" style="width:100%;padding:7px 12px;border-radius:6px;border:1px solid var(--vscode-button-background,#3B82F6);background:var(--vscode-button-background,#3B82F6);color:var(--vscode-button-foreground,#FFFFFF);font-weight:500;cursor:pointer;margin-bottom:8px;">打开多视图控制台</button>
          <button id="sim" style="width:100%;padding:6px 12px;border-radius:6px;border:1px solid var(--vscode-widget-border,rgba(255,255,255,0.12));background:transparent;color:var(--vscode-foreground,#FAFAFA);font-weight:500;cursor:pointer;">+ 模拟一次请求</button>
        </div>
        <script>
          const vscode = acquireVsCodeApi();
          document.getElementById('open').onclick = () => vscode.postMessage({ cmd: 'open' });
          document.getElementById('sim').onclick = () => vscode.postMessage({ cmd: 'sim' });
        </script>
      </body>
      </html>`;
      webviewView.webview.onDidReceiveMessage((m) => {
        if (m?.cmd === 'open') vscode.commands.executeCommand('antigravityTelemetry.openConsole');
        if (m?.cmd === 'sim') vscode.commands.executeCommand('antigravityTelemetry.simulateRequest');
      });
    },
  };

  context.subscriptions.push(
    openConsoleCmd,
    simulateCmd,
    vscode.window.registerWebviewViewProvider('antigravityTelemetry.sidebarView', sidebarProvider)
  );

  void refreshStatusBarAndPanel();
  const timer = setInterval(() => void refreshStatusBarAndPanel(), 60_000);
  context.subscriptions.push({ dispose: () => clearInterval(timer) });
}

export function deactivate() {}
