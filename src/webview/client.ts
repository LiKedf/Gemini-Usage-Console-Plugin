import * as echarts from 'echarts/core';
import { PieChart, BarChart, TreemapChart } from 'echarts/charts';
import {
  TooltipComponent,
  LegendComponent,
  GridComponent,
  DataZoomComponent,
  MarkLineComponent,
} from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { App } from '@modelcontextprotocol/ext-apps';
import type { ModelMetricRow, TelemetrySnapshot, TimeRange, TreemapNode } from '../data/telemetryService';

echarts.use([
  PieChart,
  BarChart,
  TreemapChart,
  TooltipComponent,
  LegendComponent,
  GridComponent,
  DataZoomComponent,
  MarkLineComponent,
  CanvasRenderer,
]);

declare global {
  interface Window {
    __TELEMETRY_HOST_MODE__?: 'vscode' | 'mcp' | 'sidecar';
    __TELEMETRY_INITIAL__?: TelemetrySnapshot;
    acquireVsCodeApi?: () => { postMessage: (msg: any) => void };
  }
}

type ViewTab = 'overview' | 'quota' | 'leaderboard';
type SortKey = 'totalTokens' | 'costUsd' | 'turns' | 'avgLatencyMs' | 'cacheHitRate';

const PALETTE = ['#3B82F6', '#10B981', '#F59E0B', '#8B5CF6', '#06B6D4', '#EC4899'];
const TABS: ViewTab[] = ['overview', 'quota', 'leaderboard'];

const state: {
  activeTab: ViewTab;
  range: TimeRange;
  modelFilter: string;
  scopeFilter: string;
  snapshot: TelemetrySnapshot | null;
  treemapPath: string[];
  treemapMode: 'folder' | 'task';
  quotaUnit: 'usd' | 'tokens';
  alertThresholdPct: number;
  sortKey: SortKey;
  sortDir: 'desc' | 'asc';
  showAllInTable: boolean;
} = {
  activeTab: 'overview',
  range: '7d',
  modelFilter: '',
  scopeFilter: '',
  snapshot: null,
  treemapPath: [],
  treemapMode: 'folder',
  quotaUnit: 'usd',
  alertThresholdPct: 20,
  sortKey: 'totalTokens',
  sortDir: 'desc',
  showAllInTable: false,
};

let donutChart: echarts.ECharts | null = null;
let barChart: echarts.ECharts | null = null;
let treemapChart: echarts.ECharts | null = null;
let mcpApp: App | null = null;
let vscodeApi: { postMessage: (msg: any) => void } | null = null;

function isLightTheme(): boolean {
  if (document.body.classList.contains('vscode-light') || document.body.dataset.theme === 'light') return true;
  if (document.body.classList.contains('vscode-dark') || document.body.dataset.theme === 'dark') return false;
  return window.matchMedia?.('(prefers-color-scheme: light)').matches ?? false;
}

function getThemeTokens() {
  const light = isLightTheme();
  return {
    light,
    textPrimary: light ? '#09090B' : '#FAFAFA',
    textSecondary: light ? '#52525B' : '#A1A1AA',
    textMuted: '#71717A',
    gridLine: light ? 'rgba(9, 9, 11, 0.07)' : 'rgba(255, 255, 255, 0.06)',
    surface: light ? '#FFFFFF' : '#111113',
    border: light ? 'rgba(9, 9, 11, 0.12)' : 'rgba(255, 255, 255, 0.1)',
    tooltipBg: light ? 'rgba(255, 255, 255, 0.96)' : 'rgba(17, 17, 19, 0.96)',
  };
}

function fmtCompact(n: number): string {
  if (!Number.isFinite(n)) return '0';
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(Math.round(n));
}

function showToast(text: string) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = text;
  el.classList.add('show');
  window.clearTimeout((el as any)._t);
  (el as any)._t = window.setTimeout(() => el.classList.remove('show'), 2600);
}

function animateNumber(el: HTMLElement | null, target: number, formatter: (v: number) => string) {
  if (!el) return;
  const from = Number(el.dataset.prevVal ?? 0);
  el.dataset.prevVal = String(target);
  const start = performance.now();
  const duration = 300;
  function tick(now: number) {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    el!.textContent = formatter(from + (target - from) * eased);
    if (t < 1) requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

function renderDelta(elId: string, pct: number, invertGood = false) {
  const el = document.getElementById(elId);
  if (!el) return;
  if (pct === 0) {
    el.className = 'kpi-delta neutral';
    el.textContent = '0.0%';
    return;
  }
  const positive = pct > 0;
  const good = invertGood ? !positive : positive;
  el.className = `kpi-delta ${good ? 'up' : 'down'}`;
  el.textContent = `${positive ? '+' : ''}${pct.toFixed(1)}%`;
}

function updateNavIndicator() {
  const activeBtn = document.querySelector<HTMLButtonElement>(`.nav-tab[data-tab="${state.activeTab}"]`);
  const indicator = document.getElementById('nav-indicator');
  if (!activeBtn || !indicator) return;
  indicator.style.width = `${activeBtn.offsetWidth}px`;
  indicator.style.transform = `translateX(${activeBtn.offsetLeft}px)`;
}

function switchTab(tab: ViewTab) {
  state.activeTab = tab;
  document.querySelectorAll<HTMLButtonElement>('.nav-tab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tab);
  });
  document.querySelectorAll<HTMLElement>('.view-panel').forEach((panel) => {
    panel.classList.toggle('active', panel.dataset.panel === tab);
  });
  updateNavIndicator();

  if (tab === 'overview') {
    requestAnimationFrame(() => {
      donutChart?.resize();
      barChart?.resize();
      treemapChart?.resize();
    });
  }
}

function buildShell() {
  const root = document.getElementById('app');
  if (!root) return;
  root.innerHTML = `
    <div class="shell">
      <header class="topbar">
        <div class="brand-group">
          <div class="brand-mark" aria-hidden="true">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
              <path d="M5 18V12M12 18V6M19 18V10"/>
            </svg>
          </div>
          <h1 class="brand-title">Antigravity Telemetry</h1>
          <span class="badge-subtle"><span class="dot-live"></span><span id="source-label">Syncing</span></span>
        </div>

        <div class="controls">
          <button class="btn btn-primary" id="btn-simulate">+ 模拟请求</button>
          <button class="btn" id="btn-copy-md">复制 Markdown</button>
          <button class="btn" id="btn-export-csv">CSV</button>
          <button class="btn" id="btn-export-json">JSON</button>
          <button class="btn" id="btn-reset" title="重置模拟数据与筛选">重置</button>
        </div>
      </header>

      <div class="nav-row">
        <nav class="nav-tabs" role="tablist" aria-label="主视图导航">
          <button class="nav-tab active" data-tab="overview">Overview <span class="kbd">Alt+1</span></button>
          <button class="nav-tab" data-tab="quota">Quota &amp; Billing <span class="kbd">Alt+2</span></button>
          <button class="nav-tab" data-tab="leaderboard">Model Leaderboard <span class="kbd">Alt+3</span></button>
          <div class="nav-indicator" id="nav-indicator"></div>
        </nav>

        <div class="segmented" role="tablist" aria-label="时间范围" style="margin-bottom:6px;">
          <button class="seg-btn" data-range="today">今日 <span class="kbd">1</span></button>
          <button class="seg-btn active" data-range="7d">近7天 <span class="kbd">2</span></button>
          <button class="seg-btn" data-range="30d">近30天 <span class="kbd">3</span></button>
          <button class="seg-btn" data-range="all">全量</button>
        </div>
      </div>

      <!-- ================= PAGE 1: OVERVIEW ================= -->
      <main class="view-panel active" data-panel="overview">
        <div class="filter-bar" id="filter-bar">
          <span class="filter-label">已应用跨图表联动筛选</span>
          <div id="filter-pills" style="display:flex;flex-wrap:wrap;gap:6px;"></div>
          <button class="filter-clear" id="btn-clear-filters">清除全部 <span class="kbd">Esc</span></button>
        </div>

        <section class="kpi-grid">
          <div class="kpi-card">
            <div class="kpi-top"><span class="kpi-label">总 Token 消耗</span><span class="kpi-delta neutral" id="kpi-tokens-delta">—</span></div>
            <div class="kpi-val" id="kpi-tokens">0</div>
            <div class="kpi-meta" id="kpi-tokens-meta">0 次请求 · 0 个活跃模型</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-top"><span class="kpi-label">预估总费用</span><span class="kpi-delta neutral" id="kpi-cost-delta">—</span></div>
            <div class="kpi-val" id="kpi-cost">$0.00</div>
            <div class="kpi-meta">按各模型标准 API 单价折算</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-top"><span class="kpi-label">平均首字延迟 (TTFT)</span><span class="kpi-delta neutral" id="kpi-ttft-delta">—</span></div>
            <div class="kpi-val" id="kpi-ttft">0 ms</div>
            <div class="kpi-meta" id="kpi-ttft-meta">端到端均耗 0 ms</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-top"><span class="kpi-label">缓存命中率</span><span class="kpi-delta neutral" id="kpi-cache-delta">—</span></div>
            <div class="kpi-val" id="kpi-cache">0.0%</div>
            <div class="kpi-meta">Prompt Cache 复用效率</div>
          </div>
        </section>

        <section class="grid-two">
          <div class="card">
            <div class="card-head">
              <div>
                <div class="card-title">模型分布与成本占比</div>
                <div class="card-sub">点击扇区联动过滤全局视图</div>
              </div>
            </div>
            <div class="donut-wrap">
              <div id="chart-donut" style="width:100%;height:100%;"></div>
              <div class="donut-center">
                <div class="donut-center-label" id="donut-center-label">总计 Tokens</div>
                <div class="donut-center-val" id="donut-center-val">0</div>
                <div class="donut-center-sub" id="donut-center-sub">$0.00</div>
              </div>
            </div>
          </div>

          <div class="card">
            <div class="card-head">
              <div>
                <div class="card-title">时序吞吐趋势</div>
                <div class="card-sub">支持滚轮/滑块局部放大 · 虚线为周期均值</div>
              </div>
              <div class="scrub-bar" id="bar-scrub">
                <span class="scrub-item">悬停柱体查看时间点精确拆分</span>
              </div>
            </div>
            <div id="chart-bar" class="chart-box"></div>
          </div>
        </section>

        <section class="card">
          <div class="card-head">
            <div>
              <div class="card-title">代码库与任务维度消耗</div>
              <div class="card-sub">点击色块下钻文件明细并联动过滤全局数据</div>
            </div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <div class="crumb-bar" id="treemap-crumbs"></div>
              <div class="segmented">
                <button class="seg-btn active" data-tmode="folder">按目录</button>
                <button class="seg-btn" data-tmode="task">按任务</button>
              </div>
            </div>
          </div>
          <div id="chart-treemap" class="chart-box-tall"></div>
        </section>
      </main>

      <!-- ================= PAGE 2: QUOTA & BILLING ================= -->
      <main class="view-panel" data-panel="quota">
        <section class="quota-hero-grid">
          <div class="card">
            <div class="card-head">
              <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                <span class="card-title">订阅额度总览</span>
                <span class="plan-pill" id="billing-plan">Antigravity Pro Plan</span>
              </div>
              <div class="segmented">
                <button class="seg-btn active" data-qunit="usd">美元金额 ($)</button>
                <button class="seg-btn" data-qunit="tokens">Token 额度池</button>
              </div>
            </div>

            <div class="hero-metrics">
              <div>
                <span class="hero-num" id="hero-used">$0.00</span>
                <span class="hero-denom" id="hero-limit">/ $20.00</span>
              </div>
              <div class="card-sub" id="billing-countdown">距离下月重置还有 —</div>
            </div>

            <div class="seg-progress" aria-label="分段额度进度条">
              <div class="seg-used" id="seg-used" style="width:0%"></div>
              <div class="seg-avail" id="seg-avail" style="width:90%"></div>
              <div class="seg-buffer" id="seg-buffer" style="width:10%"></div>
            </div>

            <div class="seg-legend" id="seg-legend"></div>

            <div class="threshold-row">
              <div>
                <div style="font-size:12px;font-weight:500;">低额度预警阈值</div>
                <div class="card-sub">当剩余额度低于阈值时，底部状态栏自动高亮提醒</div>
              </div>
              <div style="display:flex;align-items:center;gap:10px;">
                <input type="range" min="5" max="50" step="5" value="20" class="threshold-slider" id="threshold-slider" />
                <span class="num" style="font-weight:600;min-width:36px;" id="threshold-val">20%</span>
              </div>
            </div>
          </div>

          <div class="card">
            <div class="card-head">
              <div>
                <div class="card-title">智能消耗预测 (AI Burn-Rate)</div>
                <div class="card-sub">基于近 7 天日均消耗速率动态测算</div>
              </div>
            </div>

            <div id="burn-status-badge" class="status-badge healthy">健康 · 测算中</div>

            <div class="burn-grid">
              <div class="burn-cell">
                <div class="burn-label">近 7 天日均消耗</div>
                <div class="burn-val num" id="burn-daily-usd">$0.00 / 天</div>
                <div class="card-sub num" id="burn-daily-tok">0 tok / 天</div>
              </div>
              <div class="burn-cell">
                <div class="burn-label">预计耗尽日期</div>
                <div class="burn-val num" id="burn-depletion">—</div>
                <div class="card-sub" id="burn-cycle-days">本周期剩余 — 天</div>
              </div>
            </div>
          </div>
        </section>

        <section class="card" id="live-quota-section" style="display:none;">
          <div class="card-head">
            <div>
              <div class="card-title">Antigravity 实时账户配额池</div>
              <div class="card-sub">直连本地 Language Server 实时同步的 Weekly &amp; 5-Hour 限额</div>
            </div>
          </div>
          <div class="tier-grid" id="live-quota-grid"></div>
        </section>

        <section class="card">
          <div class="card-head">
            <div>
              <div class="card-title">分模型梯队配额拆解 (Model Tier Quotas)</div>
              <div class="card-sub">Flagship 旗舰模型池与 Fast 轻量高速模型池独立额度监控</div>
            </div>
          </div>
          <div class="tier-grid" id="tier-quota-grid"></div>
        </section>
      </main>

      <!-- ================= PAGE 3: MODEL LEADERBOARD ================= -->
      <main class="view-panel" data-panel="leaderboard">
        <section class="podium-grid" id="podium-grid"></section>

        <section class="card">
          <div class="card-head">
            <div>
              <div class="card-title" id="lb-table-title">完整模型明细排行榜</div>
              <div class="card-sub">点击表头按指标升降序排列 · 内置微型水平占比条</div>
            </div>
            <div class="segmented">
              <button class="seg-btn active" data-lbscope="rest">第 4 名及以后</button>
              <button class="seg-btn" data-lbscope="all">显示全部模型</button>
            </div>
          </div>
          <div class="tbl-wrap">
            <table class="tbl">
              <thead>
                <tr>
                  <th>排名 / 模型</th>
                  <th class="r sortable" data-sort="totalTokens">总 Token <span class="sort-mark"></span></th>
                  <th class="r">量级对比</th>
                  <th class="r sortable" data-sort="costUsd">总费用 <span class="sort-mark"></span></th>
                  <th class="r sortable" data-sort="turns">调用次数 <span class="sort-mark"></span></th>
                  <th class="r sortable" data-sort="avgLatencyMs">平均延迟 <span class="sort-mark"></span></th>
                  <th class="r sortable" data-sort="cacheHitRate">缓存命中率 <span class="sort-mark"></span></th>
                </tr>
              </thead>
              <tbody id="lb-tbody"></tbody>
            </table>
          </div>
        </section>
      </main>

      <footer class="footer-bar">
        <div class="shortcuts-list">
          <span><span class="kbd">Alt+1~3</span> / <span class="kbd">Tab</span> 切换页面</span>
          <span><span class="kbd">1</span><span class="kbd">2</span><span class="kbd">3</span> 切换时间</span>
          <span><span class="kbd">Esc</span> 清除筛选</span>
          <span><span class="kbd">R</span> 刷新</span>
        </div>
        <span id="updated-at"></span>
      </footer>
    </div>
    <div class="toast" id="toast"></div>
  `;
}

function renderFilterPills() {
  const bar = document.getElementById('filter-bar');
  const container = document.getElementById('filter-pills');
  if (!bar || !container) return;

  const pills: Array<{ label: string; onRemove: () => void }> = [];
  if (state.modelFilter) {
    const modelObj = state.snapshot?.availableModels.find((m) => m.id === state.modelFilter);
    pills.push({
      label: `模型: ${modelObj?.displayName || state.modelFilter}`,
      onRemove: () => {
        state.modelFilter = '';
        void requestSnapshot();
      },
    });
  }
  if (state.scopeFilter) {
    pills.push({
      label: `范围: ${state.scopeFilter}`,
      onRemove: () => {
        state.scopeFilter = '';
        state.treemapPath = [];
        void requestSnapshot();
      },
    });
  }

  bar.classList.toggle('has-filters', pills.length > 0);
  container.innerHTML = '';
  for (const p of pills) {
    const span = document.createElement('span');
    span.className = 'filter-pill';
    span.innerHTML = `<span>${p.label}</span><button type="button" aria-label="移除筛选">×</button>`;
    span.querySelector('button')!.addEventListener('click', p.onRemove);
    container.appendChild(span);
  }
}

/* ==================== PAGE 1 CHARTS ==================== */
function updateDonutCenter(label: string, val: string, sub: string) {
  const l = document.getElementById('donut-center-label');
  const v = document.getElementById('donut-center-val');
  const s = document.getElementById('donut-center-sub');
  if (l) l.textContent = label;
  if (v) v.textContent = val;
  if (s) s.textContent = sub;
}

function renderDonut(snap: TelemetrySnapshot) {
  const dom = document.getElementById('chart-donut');
  if (!dom) return;
  if (!donutChart) donutChart = echarts.init(dom);
  const tk = getThemeTokens();

  const data = snap.models.map((m, idx) => ({
    name: m.displayName,
    modelId: m.model,
    value: m.totalTokens,
    costUsd: m.costUsd,
    share: m.sharePercent,
    input: m.inputTokens,
    cache: m.cacheReadTokens,
    output: m.outputTokens,
    itemStyle: {
      color: PALETTE[idx % PALETTE.length],
      borderColor: tk.surface,
      borderWidth: 2,
      borderRadius: 4,
    },
  }));

  const defaultVal = fmtCompact(snap.kpis.totalTokens);
  const defaultSub = `$${snap.kpis.estimatedCostUsd.toFixed(2)}`;
  updateDonutCenter('总计 Tokens', defaultVal, defaultSub);

  donutChart.setOption(
    {
      animationDuration: 300,
      animationDurationUpdate: 300,
      tooltip: {
        trigger: 'item',
        backgroundColor: tk.tooltipBg,
        borderColor: tk.border,
        borderWidth: 1,
        textStyle: { color: tk.textPrimary, fontSize: 12 },
        formatter: (p: any) => {
          const d = p.data;
          if (!d) return '';
          return `
            <div style="font-weight:600;margin-bottom:4px;">${d.name}</div>
            <div style="font-family:monospace;font-size:11.5px;line-height:1.6;">
              Total: <b>${fmtCompact(d.value)}</b> (${d.share}%)<br/>
              Input: ${fmtCompact(d.input)} · Cache: ${fmtCompact(d.cache)}<br/>
              Output: ${fmtCompact(d.output)} · Cost: <b>$${d.costUsd.toFixed(2)}</b>
            </div>
          `;
        },
      },
      legend: {
        bottom: 0,
        itemWidth: 8,
        itemHeight: 8,
        icon: 'roundRect',
        textStyle: { color: tk.textSecondary, fontSize: 11 },
      },
      series: [
        {
          type: 'pie',
          radius: ['58%', '76%'],
          center: ['50%', '46%'],
          avoidLabelOverlap: true,
          label: { show: false },
          emphasis: { scale: true, scaleSize: 4 },
          data,
        },
      ],
    },
    true
  );

  donutChart.off('mouseover');
  donutChart.off('mouseout');
  donutChart.off('click');
  donutChart.on('mouseover', (p: any) => {
    const d = p?.data;
    if (d) updateDonutCenter(d.name, fmtCompact(d.value), `${d.share}% · $${d.costUsd.toFixed(2)}`);
  });
  donutChart.on('mouseout', () => updateDonutCenter('总计 Tokens', defaultVal, defaultSub));
  donutChart.on('click', (p: any) => {
    const modelId = p?.data?.modelId;
    if (!modelId) return;
    state.modelFilter = state.modelFilter === modelId ? '' : modelId;
    void requestSnapshot();
  });
}

function renderBar(snap: TelemetrySnapshot) {
  const dom = document.getElementById('chart-bar');
  if (!dom) return;
  if (!barChart) barChart = echarts.init(dom);
  const tk = getThemeTokens();

  const buckets = snap.timeSeries[snap.range] || snap.timeSeries['7d'];
  const labels = buckets.map((b) => b.label);
  const inputData = buckets.map((b) => b.inputTokens + b.cacheReadTokens);
  const outputData = buckets.map((b) => b.outputTokens);
  const nonZero = buckets.map((b) => b.totalTokens).filter((v) => v > 0);
  const avgVal = nonZero.length > 0 ? Math.round(nonZero.reduce((a, b) => a + b, 0) / nonZero.length) : 0;

  barChart.setOption(
    {
      animationDuration: 300,
      animationDurationUpdate: 300,
      grid: { top: 24, right: 16, bottom: 44, left: 52 },
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'line', lineStyle: { color: tk.textMuted, width: 1, type: 'dashed' } },
        backgroundColor: tk.tooltipBg,
        borderColor: tk.border,
        borderWidth: 1,
        textStyle: { color: tk.textPrimary, fontSize: 12 },
        formatter: (params: any[]) => {
          if (!Array.isArray(params) || params.length === 0) return '';
          const b = buckets[params[0].dataIndex];
          if (!b) return '';
          return `
            <div style="font-weight:600;margin-bottom:4px;">${b.label}</div>
            <div style="font-family:monospace;font-size:11.5px;line-height:1.6;">
              Input+Cache: <b>${fmtCompact(b.inputTokens + b.cacheReadTokens)}</b><br/>
              Output: <b>${fmtCompact(b.outputTokens)}</b><br/>
              Requests: ${b.requests} · Est: <b>$${b.costUsd.toFixed(3)}</b>
            </div>
          `;
        },
      },
      legend: {
        top: 0,
        right: 0,
        itemWidth: 8,
        itemHeight: 8,
        icon: 'roundRect',
        textStyle: { color: tk.textSecondary, fontSize: 11 },
      },
      xAxis: {
        type: 'category',
        data: labels,
        axisLine: { lineStyle: { color: tk.gridLine } },
        axisTick: { show: false },
        axisLabel: { color: tk.textSecondary, fontSize: 11, fontFamily: 'JetBrains Mono, monospace' },
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: tk.gridLine, type: 'dashed' } },
        axisLabel: {
          color: tk.textSecondary,
          fontSize: 11,
          fontFamily: 'JetBrains Mono, monospace',
          formatter: (v: number) => fmtCompact(v),
        },
      },
      dataZoom: [
        { type: 'inside', throttle: 50 },
        {
          type: 'slider',
          height: 16,
          bottom: 4,
          borderColor: 'transparent',
          backgroundColor: tk.gridLine,
          fillerColor: 'rgba(59, 130, 246, 0.18)',
          handleSize: 12,
          showDetail: false,
        },
      ],
      series: [
        {
          name: 'Input',
          type: 'bar',
          stack: 'tok',
          barMaxWidth: 24,
          itemStyle: { color: '#3B82F6' },
          data: inputData,
          markLine:
            avgVal > 0
              ? {
                  symbol: 'none',
                  silent: true,
                  lineStyle: { color: tk.textMuted, type: 'dashed', width: 1 },
                  label: {
                    formatter: `均值 ${fmtCompact(avgVal)}`,
                    position: 'insideEndTop',
                    color: tk.textSecondary,
                    fontSize: 10.5,
                    fontFamily: 'JetBrains Mono, monospace',
                  },
                  data: [{ yAxis: avgVal }],
                }
              : undefined,
        },
        {
          name: 'Output',
          type: 'bar',
          stack: 'tok',
          barMaxWidth: 24,
          itemStyle: { color: '#10B981', borderRadius: [3, 3, 0, 0] },
          data: outputData,
        },
      ],
    },
    true
  );

  barChart.off('updateAxisPointer');
  barChart.on('updateAxisPointer', (evt: any) => {
    const scrub = document.getElementById('bar-scrub');
    const axisInfo = evt?.axesInfo?.[0];
    if (!scrub || !axisInfo) return;
    const b = buckets[axisInfo.value];
    if (!b) return;
    const rate = b.requests > 0 ? Math.round(b.totalTokens / b.requests) : 0;
    scrub.innerHTML = `
      <span class="scrub-item"><b>${b.label}</b></span>
      <span class="scrub-item">In <span class="scrub-val">${fmtCompact(b.inputTokens + b.cacheReadTokens)}</span></span>
      <span class="scrub-item">Out <span class="scrub-val">${fmtCompact(b.outputTokens)}</span></span>
      <span class="scrub-item">均次 <span class="scrub-val">${fmtCompact(rate)}</span></span>
      <span class="scrub-item">费用 <span class="scrub-val">$${b.costUsd.toFixed(3)}</span></span>
    `;
  });
}

function buildFolderFirstTreemap(taskNodes: TreemapNode[]): TreemapNode[] {
  const folderMap = new Map<string, { value: number; costUsd: number; requests: number; files: Map<string, TreemapNode> }>();
  for (const t of taskNodes) {
    for (const f of t.children || []) {
      let entry = folderMap.get(f.name);
      if (!entry) {
        entry = { value: 0, costUsd: 0, requests: 0, files: new Map() };
        folderMap.set(f.name, entry);
      }
      entry.value += f.value;
      entry.costUsd += f.costUsd;
      entry.requests += f.requests;
      for (const file of f.children || []) {
        const prev = entry.files.get(file.name);
        if (prev) {
          prev.value += file.value;
          prev.costUsd = Number((prev.costUsd + file.costUsd).toFixed(3));
          prev.requests += file.requests;
        } else {
          entry.files.set(file.name, { ...file });
        }
      }
    }
  }
  return [...folderMap.entries()]
    .map(([name, info]) => ({
      name,
      value: info.value,
      costUsd: Number(info.costUsd.toFixed(3)),
      avgLatencyMs: 0,
      requests: info.requests,
      children: [...info.files.values()].sort((a, b) => b.value - a.value),
    }))
    .sort((a, b) => b.value - a.value);
}

function renderTreemapCrumbs(rootNodes: TreemapNode[]) {
  const bar = document.getElementById('treemap-crumbs');
  if (!bar) return;
  const parts = ['Root', ...state.treemapPath];
  bar.innerHTML = '';
  parts.forEach((part, idx) => {
    if (idx > 0) {
      const sep = document.createElement('span');
      sep.textContent = '/';
      sep.style.opacity = '0.45';
      bar.appendChild(sep);
    }
    const btn = document.createElement('button');
    btn.className = `crumb-btn ${idx === parts.length - 1 ? 'current' : ''}`;
    btn.textContent = part;
    btn.addEventListener('click', () => {
      state.treemapPath = state.treemapPath.slice(0, idx);
      if (idx === 0 && state.scopeFilter) {
        state.scopeFilter = '';
        void requestSnapshot();
      } else if (state.snapshot) {
        renderTreemap(state.snapshot, rootNodes);
      }
    });
    bar.appendChild(btn);
  });
}

function findTreemapSubtree(nodes: TreemapNode[], pathParts: string[]): TreemapNode[] {
  let current = nodes;
  for (const name of pathParts) {
    const match = current.find((n) => n.name === name);
    if (match?.children && match.children.length > 0) current = match.children;
    else break;
  }
  return current;
}

function renderTreemap(snap: TelemetrySnapshot, prebuiltRoot?: TreemapNode[]) {
  const dom = document.getElementById('chart-treemap');
  if (!dom) return;
  if (!treemapChart) treemapChart = echarts.init(dom);
  const tk = getThemeTokens();

  const rootNodes =
    prebuiltRoot ||
    (state.treemapMode === 'folder' ? buildFolderFirstTreemap(snap.treemap) : snap.treemap);
  const visibleNodes = findTreemapSubtree(rootNodes, state.treemapPath);
  renderTreemapCrumbs(rootNodes);

  const styledNodes = visibleNodes.map((n, idx) => ({
    ...n,
    itemStyle: {
      color: PALETTE[idx % PALETTE.length],
      borderColor: tk.surface,
      borderWidth: 2,
      gapWidth: 2,
      borderRadius: 4,
    },
  }));

  treemapChart.setOption(
    {
      animationDuration: 300,
      tooltip: {
        backgroundColor: tk.tooltipBg,
        borderColor: tk.border,
        borderWidth: 1,
        textStyle: { color: tk.textPrimary, fontSize: 12 },
        formatter: (p: any) => {
          const d = p?.data;
          if (!d) return '';
          const hasKids = Array.isArray(d.children) && d.children.length > 0;
          return `
            <div style="font-weight:600;margin-bottom:4px;">${d.name}</div>
            <div style="font-family:monospace;font-size:11.5px;line-height:1.6;">
              Tokens: <b>${fmtCompact(d.value)}</b><br/>
              Requests: ${d.requests ?? 0} · Cost: <b>$${(d.costUsd ?? 0).toFixed(3)}</b><br/>
              <span style="color:#A1A1AA;">${hasKids ? '点击下钻并联动过滤全局' : '点击联动过滤全局'}</span>
            </div>
          `;
        },
      },
      series: [
        {
          type: 'treemap',
          left: 0,
          right: 0,
          top: 0,
          bottom: 0,
          roam: false,
          nodeClick: false,
          breadcrumb: { show: false },
          leafDepth: 1,
          label: {
            show: true,
            formatter: (p: any) => `${p.name}\n${fmtCompact(p.value)}`,
            color: '#FFFFFF',
            fontSize: 11.5,
            fontWeight: 500,
            lineHeight: 16,
          },
          data: styledNodes,
        },
      ],
    },
    true
  );

  treemapChart.off('click');
  treemapChart.on('click', (p: any) => {
    const d = p?.data as TreemapNode | undefined;
    if (!d?.name) return;
    if (d.children && d.children.length > 0) state.treemapPath = [...state.treemapPath, d.name];
    state.scopeFilter = state.scopeFilter === d.name ? '' : d.name;
    void requestSnapshot();
  });
}

/* ==================== PAGE 2: QUOTA & BILLING ==================== */
function renderQuotaPage(snap: TelemetrySnapshot) {
  const b = snap.billing;
  if (!b) return;
  state.alertThresholdPct = b.alertThresholdPct ?? state.alertThresholdPct;

  const planEl = document.getElementById('billing-plan');
  const cdEl = document.getElementById('billing-countdown');
  const usedEl = document.getElementById('hero-used');
  const limitEl = document.getElementById('hero-limit');
  const legendEl = document.getElementById('seg-legend');

  if (planEl) planEl.textContent = b.planName;
  if (cdEl) cdEl.textContent = b.resetCountdownText;

  if (state.quotaUnit === 'usd') {
    if (usedEl) usedEl.textContent = `$${b.usdUsed.toFixed(2)}`;
    if (limitEl) limitEl.textContent = `/ $${b.usdLimit.toFixed(2)} · 剩余 ${b.remainingPercent}%`;
    if (legendEl) {
      legendEl.innerHTML = `
        <span><span class="legend-dot" style="background:var(--accent-blue)"></span>已用 $${b.usdUsed.toFixed(2)} (${b.usedPercent}%)</span>
        <span><span class="legend-dot" style="background:var(--accent-emerald)"></span>可用剩余 $${Math.max(0, b.usdRemaining - b.usdBuffer).toFixed(2)}</span>
        <span><span class="legend-dot" style="background:var(--accent-amber)"></span>预留缓冲 $${b.usdBuffer.toFixed(2)} (${b.bufferPercent}%)</span>
      `;
    }
  } else {
    if (usedEl) usedEl.textContent = fmtCompact(b.tokenPoolUsed);
    if (limitEl) limitEl.textContent = `/ ${fmtCompact(b.tokenPoolLimit)} · 剩余 ${b.remainingPercent}%`;
    if (legendEl) {
      legendEl.innerHTML = `
        <span><span class="legend-dot" style="background:var(--accent-blue)"></span>已用 ${fmtCompact(b.tokenPoolUsed)} (${b.usedPercent}%)</span>
        <span><span class="legend-dot" style="background:var(--accent-emerald)"></span>可用剩余 ${fmtCompact(b.tokenPoolRemaining)}</span>
        <span><span class="legend-dot" style="background:var(--accent-amber)"></span>预留缓冲 ${b.bufferPercent}%</span>
      `;
    }
  }

  const availPct = Math.max(0, b.remainingPercent - b.bufferPercent);
  const segUsed = document.getElementById('seg-used');
  const segAvail = document.getElementById('seg-avail');
  const segBuf = document.getElementById('seg-buffer');
  if (segUsed) segUsed.style.width = `${b.usedPercent}%`;
  if (segAvail) segAvail.style.width = `${availPct}%`;
  if (segBuf) segBuf.style.width = `${b.bufferPercent}%`;

  const slider = document.getElementById('threshold-slider') as HTMLInputElement | null;
  const sliderVal = document.getElementById('threshold-val');
  if (slider) slider.value = String(state.alertThresholdPct);
  if (sliderVal) sliderVal.textContent = `${state.alertThresholdPct}%`;

  // Burn-Rate Projection
  const badge = document.getElementById('burn-status-badge');
  if (badge) {
    badge.className = `status-badge ${b.healthStatus}`;
    if (b.healthStatus === 'healthy') {
      badge.textContent = `健康 · 预计周期结余 $${Math.max(0, b.projectedSurplusUsd).toFixed(2)}`;
    } else if (b.daysUntilDepletion !== null) {
      badge.textContent = `警告 · 按当前速率将在 ${b.daysUntilDepletion} 天后耗尽`;
    } else {
      badge.textContent = `警告 · 剩余额度已低于 ${state.alertThresholdPct}% 阈值`;
    }
  }

  const dUsd = document.getElementById('burn-daily-usd');
  const dTok = document.getElementById('burn-daily-tok');
  const dep = document.getElementById('burn-depletion');
  const cyc = document.getElementById('burn-cycle-days');
  if (dUsd) dUsd.textContent = `$${b.dailyBurnUsd.toFixed(2)} / 天`;
  if (dTok) dTok.textContent = `${fmtCompact(b.dailyBurnTokens)} tok / 天`;
  if (dep) dep.textContent = b.estDepletionDate;
  if (cyc) cyc.textContent = `本周期剩余 ${b.daysRemainingInCycle} 天`;

  // Live Antigravity Account Quotas (if available)
  const liveSec = document.getElementById('live-quota-section');
  const liveGrid = document.getElementById('live-quota-grid');
  const groups = snap.quota?.groups;
  if (liveSec && liveGrid && Array.isArray(groups) && groups.length > 0) {
    liveSec.style.display = 'flex';
    liveGrid.innerHTML = groups
      .map((g: any) => {
        const w = g.weekly?.remainingPercent ?? null;
        const f = g.fiveHour?.remainingPercent ?? null;
        const cFor = (p: number | null) => (p == null ? '#71717A' : p <= 15 ? '#EF4444' : p <= 40 ? '#F59E0B' : '#10B981');
        return `
          <div class="tier-box">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <span style="font-weight:600;font-size:13px;">${g.title || g.name}</span>
              <span class="card-sub">${g.planName || 'Live'}</span>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:4px;">
              <div>
                <div style="display:flex;justify-content:space-between;font-size:11.5px;color:var(--text-secondary);margin-bottom:4px;">
                  <span>Weekly Limit</span><span class="quota-pct">${w != null ? `${w}%` : '—'}</span>
                </div>
                <div class="quota-track"><div class="quota-fill" style="width:${w ?? 0}%;background:${cFor(w)}"></div></div>
                <div class="card-sub" style="margin-top:4px;font-size:10.5px;">${g.weekly?.resetCountdown || '实时同步'}</div>
              </div>
              <div>
                <div style="display:flex;justify-content:space-between;font-size:11.5px;color:var(--text-secondary);margin-bottom:4px;">
                  <span>5-Hour Limit</span><span class="quota-pct">${f != null ? `${f}%` : '—'}</span>
                </div>
                <div class="quota-track"><div class="quota-fill" style="width:${f ?? 0}%;background:${cFor(f)}"></div></div>
                <div class="card-sub" style="margin-top:4px;font-size:10.5px;">${g.fiveHour?.resetCountdown || '实时同步'}</div>
              </div>
            </div>
          </div>
        `;
      })
      .join('');
  } else if (liveSec) {
    liveSec.style.display = 'none';
  }

  // Flagship vs Fast Tier Quotas
  const tierGrid = document.getElementById('tier-quota-grid');
  if (tierGrid) {
    tierGrid.innerHTML = b.tiers
      .map((t) => {
        const barColor = t.remainingPercent <= state.alertThresholdPct ? 'var(--accent-amber)' : 'var(--accent-blue)';
        return `
          <div class="tier-box">
            <div style="display:flex;justify-content:space-between;align-items:baseline;">
              <div>
                <div style="font-weight:600;font-size:13px;">${t.name}</div>
                <div class="card-sub">${t.subtitle}</div>
              </div>
              <span class="quota-pct" style="font-size:16px;">剩余 ${t.remainingPercent}%</span>
            </div>
            <div class="quota-track"><div class="quota-fill" style="width:${t.remainingPercent}%;background:${barColor}"></div></div>
            <div style="display:flex;justify-content:space-between;font-size:11.5px;color:var(--text-secondary);">
              <span class="num">已用 ${fmtCompact(t.usedTokens)} / ${fmtCompact(t.limitTokens)}</span>
              <span class="num">今日请求 ${t.dailyRequests} / ${t.dailyRequestLimit}</span>
            </div>
          </div>
        `;
      })
      .join('');
  }
}

/* ==================== PAGE 3: MODEL LEADERBOARD ==================== */
function buildMiniRingSvg(pct: number, color: string): string {
  const r = 18;
  const c = 2 * Math.PI * r;
  const dash = (Math.max(0, Math.min(100, pct)) / 100) * c;
  return `
    <svg width="46" height="46" viewBox="0 0 46 46" aria-hidden="true">
      <circle cx="23" cy="23" r="${r}" fill="none" stroke="rgba(128,128,128,0.18)" stroke-width="4"/>
      <circle cx="23" cy="23" r="${r}" fill="none" stroke="${color}" stroke-width="4"
        stroke-dasharray="${dash.toFixed(1)} ${c.toFixed(1)}" stroke-linecap="round"
        transform="rotate(-90 23 23)"/>
      <text x="23" y="26" text-anchor="middle" fill="currentColor" font-size="10" font-family="JetBrains Mono,monospace" font-weight="600">${Math.round(pct)}%</text>
    </svg>
  `;
}

function renderLeaderboardPage(snap: TelemetrySnapshot) {
  const models = snap.models;
  const podiumEl = document.getElementById('podium-grid');

  if (podiumEl) {
    const first = models[0];
    const second = models[1];
    const third = models[2];

    const renderPodiumCard = (m: ModelMetricRow | undefined, rank: 1 | 2 | 3) => {
      if (!m) {
        return `<div class="podium-card rank-${rank}" style="opacity:0.45;"><div class="card-sub">暂无第 #${rank} 名模型数据</div></div>`;
      }
      const badgeCls = rank === 1 ? 'gold' : rank === 2 ? 'silver' : 'bronze';
      const badgeText = rank === 1 ? '🥇 CHAMPION · #1' : rank === 2 ? '🥈 #2' : '🥉 #3';
      const ringColor = rank === 1 ? '#EAB308' : rank === 2 ? '#94A3B8' : '#D97706';
      return `
        <div class="podium-card rank-${rank}">
          <span class="podium-badge ${badgeCls}">${badgeText}</span>
          <div class="podium-main">
            <div>
              <div class="podium-name">${m.displayName}</div>
              <div class="podium-tokens">${fmtCompact(m.totalTokens)}</div>
            </div>
            ${buildMiniRingSvg(m.sharePercent, ringColor)}
          </div>
          <div class="podium-meta">
            <span>累计费用 <b class="num">$${m.costUsd.toFixed(2)}</b></span>
            <span>调用 <b class="num">${m.turns}</b></span>
            <span>缓存 <b class="num">${m.cacheHitRate.toFixed(1)}%</b></span>
          </div>
        </div>
      `;
    };

    // Classic podium order: Left #2, Center #1 (highest), Right #3
    podiumEl.innerHTML = `${renderPodiumCard(second, 2)}${renderPodiumCard(first, 1)}${renderPodiumCard(third, 3)}`;
  }

  // Sortable Table (#4+ by default if >3 models, or all models)
  const tbody = document.getElementById('lb-tbody');
  const titleEl = document.getElementById('lb-table-title');
  if (!tbody) return;

  const baseRows = state.showAllInTable || models.length <= 3 ? [...models] : models.slice(3);
  if (titleEl) {
    titleEl.textContent =
      state.showAllInTable || models.length <= 3
        ? `完整模型明细排行榜 (${baseRows.length})`
        : `第 4 名及以后模型明细 (${baseRows.length})`;
  }

  const maxTokens = Math.max(1, ...models.map((m) => m.totalTokens));
  baseRows.sort((a, b) => {
    const diff = (a[state.sortKey] ?? 0) - (b[state.sortKey] ?? 0);
    return state.sortDir === 'desc' ? -diff : diff;
  });

  // Update header sort indicators
  document.querySelectorAll<HTMLTableCellElement>('#lb-tbody, th.sortable').forEach(() => {});
  document.querySelectorAll<HTMLTableCellElement>('th.sortable').forEach((th) => {
    const mark = th.querySelector('.sort-mark');
    if (!mark) return;
    mark.textContent = th.dataset.sort === state.sortKey ? (state.sortDir === 'desc' ? '↓' : '↑') : '';
  });

  tbody.innerHTML = '';
  if (baseRows.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:18px;">当前所有活跃模型均已在上方领奖台展示</td></tr>`;
    return;
  }

  baseRows.forEach((m, idx) => {
    const relPct = Math.max(2, Math.round((m.totalTokens / maxTokens) * 100));
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><span class="num" style="color:var(--text-muted);margin-right:8px;">#${m.rank}</span><span class="model-dot" style="background:${PALETTE[(m.rank - 1) % PALETTE.length]};"></span>${m.displayName}</td>
      <td class="r">${fmtCompact(m.totalTokens)}</td>
      <td class="r">
        <span class="spark-cell">
          <span class="spark-track"><span class="spark-fill" style="width:${relPct}%"></span></span>
          <span class="num" style="font-size:11px;color:var(--text-secondary);min-width:36px;">${m.sharePercent.toFixed(1)}%</span>
        </span>
      </td>
      <td class="r">$${m.costUsd.toFixed(2)}</td>
      <td class="r">${m.turns}</td>
      <td class="r">${m.avgLatencyMs} ms</td>
      <td class="r">${m.cacheHitRate.toFixed(1)}%</td>
    `;
    tbody.appendChild(tr);
  });
}

function renderAll(snap: TelemetrySnapshot) {
  state.snapshot = snap;
  state.range = snap.range;
  state.modelFilter = snap.modelFilter || '';
  state.scopeFilter = snap.scopeFilter || '';

  document.querySelectorAll<HTMLButtonElement>('.seg-btn[data-range]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.range === state.range);
  });

  const srcEl = document.getElementById('source-label');
  if (srcEl) {
    srcEl.textContent =
      snap.sourceMode === 'real' ? 'Live Telemetry' : snap.sourceMode === 'hybrid' ? 'Live + Simulated' : 'Sample Dataset';
  }

  renderFilterPills();

  // Page 1 KPIs + Charts
  animateNumber(document.getElementById('kpi-tokens'), snap.kpis.totalTokens, fmtCompact);
  renderDelta('kpi-tokens-delta', snap.kpis.totalTokensDeltaPct);
  const tMeta = document.getElementById('kpi-tokens-meta');
  if (tMeta) tMeta.textContent = `${snap.kpis.totalRequests} 次请求 · ${snap.kpis.activeModels} 个活跃模型`;

  animateNumber(document.getElementById('kpi-cost'), snap.kpis.estimatedCostUsd, (v) => `$${v.toFixed(2)}`);
  renderDelta('kpi-cost-delta', snap.kpis.costDeltaPct, true);

  animateNumber(document.getElementById('kpi-ttft'), snap.kpis.avgTtftMs, (v) => `${Math.round(v)} ms`);
  renderDelta('kpi-ttft-delta', snap.kpis.ttftDeltaPct, true);
  const ttftMeta = document.getElementById('kpi-ttft-meta');
  if (ttftMeta) ttftMeta.textContent = `端到端平均延迟 ${snap.kpis.avgLatencyMs} ms`;

  animateNumber(document.getElementById('kpi-cache'), snap.kpis.cacheHitRate, (v) => `${v.toFixed(1)}%`);
  renderDelta('kpi-cache-delta', snap.kpis.cacheHitRateDeltaPct);

  renderDonut(snap);
  renderBar(snap);
  renderTreemap(snap);

  // Page 2 & Page 3
  renderQuotaPage(snap);
  renderLeaderboardPage(snap);

  const upd = document.getElementById('updated-at');
  if (upd) upd.textContent = `更新于 ${new Date(snap.generatedAt).toLocaleTimeString()}`;
  updateNavIndicator();
}

async function requestSnapshot(action: 'filter' | 'simulate' | 'reset' | 'threshold' = 'filter') {
  const mode = window.__TELEMETRY_HOST_MODE__ || 'mcp';
  if (mode === 'vscode' && vscodeApi) {
    vscodeApi.postMessage({
      type: action,
      range: state.range,
      modelFilter: state.modelFilter,
      scopeFilter: state.scopeFilter,
      alertThresholdPct: state.alertThresholdPct,
    });
    return;
  }

  if (mode === 'sidecar') {
    const endpoint =
      action === 'simulate'
        ? '/api/simulate'
        : action === 'reset'
        ? '/api/reset'
        : `/api/telemetry?range=${encodeURIComponent(state.range)}&model=${encodeURIComponent(
            state.modelFilter
          )}&scope=${encodeURIComponent(state.scopeFilter)}`;
    const init: RequestInit =
      action === 'filter' || action === 'threshold'
        ? { method: 'GET' }
        : {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              range: state.range,
              modelFilter: state.modelFilter,
              scopeFilter: state.scopeFilter,
            }),
          };
    const resp = await fetch(endpoint, init);
    const snap = (await resp.json()) as TelemetrySnapshot;
    snap.billing.alertThresholdPct = state.alertThresholdPct;
    renderAll(snap);
    if (action === 'simulate') showToast('已注入模拟请求，三视图已同步更新');
    if (action === 'reset') showToast('已重置模拟数据与筛选');
    return;
  }

  if (mcpApp) {
    const toolName =
      action === 'simulate'
        ? 'app_simulate_request'
        : action === 'reset'
        ? 'app_reset_simulated'
        : 'app_refresh_console';
    const res = await mcpApp.callServerTool({
      name: toolName,
      arguments: {
        range: state.range,
        modelFilter: state.modelFilter,
        scopeFilter: state.scopeFilter,
      },
    });
    const snap = res?.structuredContent as TelemetrySnapshot | undefined;
    if (snap) {
      snap.billing.alertThresholdPct = state.alertThresholdPct;
      renderAll(snap);
    }
    if (action === 'simulate') showToast('已注入模拟请求，三视图已同步更新');
    if (action === 'reset') showToast('已重置模拟数据与筛选');
  }
}

function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function buildMarkdownReport(snap: TelemetrySnapshot): string {
  const b = snap.billing;
  return [
    `## Antigravity Telemetry 遥测汇总 (${snap.range})`,
    '',
    `- **订阅计划**：${b.planName}（剩余额度 **${b.remainingPercent}%** · ${b.resetCountdownText}）`,
    `- **总 Token 消耗**：${fmtCompact(snap.kpis.totalTokens)} | **预估费用**：$${snap.kpis.estimatedCostUsd.toFixed(2)} | **平均 TTFT**：${snap.kpis.avgTtftMs} ms | **缓存命中**：${snap.kpis.cacheHitRate}%`,
    `- **消耗预测**：日均 $${b.dailyBurnUsd.toFixed(2)} / 天 · 预计耗尽：${b.estDepletionDate}`,
    '',
    '| 排名 | 模型 | 总 Tokens | 占比 | 总费用 | 调用次数 | 平均延迟 | 缓存命中 |',
    '| :---: | :--- | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...snap.models.map(
      (m) =>
        `| #${m.rank} | ${m.displayName} | ${fmtCompact(m.totalTokens)} | ${m.sharePercent}% | $${m.costUsd.toFixed(2)} | ${m.turns} | ${m.avgLatencyMs} ms | ${m.cacheHitRate}% |`
    ),
  ].join('\n');
}

function bindEvents() {
  // Multi-page navigation tabs
  document.querySelectorAll<HTMLButtonElement>('.nav-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab as ViewTab;
      if (tab) switchTab(tab);
    });
  });

  // Time range buttons
  document.querySelectorAll<HTMLButtonElement>('.seg-btn[data-range]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const r = btn.dataset.range as TimeRange;
      if (!r || r === state.range) return;
      state.range = r;
      void requestSnapshot();
    });
  });

  // Treemap folder/task mode
  document.querySelectorAll<HTMLButtonElement>('.seg-btn[data-tmode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.tmode as 'folder' | 'task';
      if (!mode || mode === state.treemapMode) return;
      state.treemapMode = mode;
      state.treemapPath = [];
      document.querySelectorAll('.seg-btn[data-tmode]').forEach((b) => b.classList.toggle('active', b === btn));
      if (state.snapshot) renderTreemap(state.snapshot);
    });
  });

  // Quota unit toggle (USD vs Token Pool)
  document.querySelectorAll<HTMLButtonElement>('.seg-btn[data-qunit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const unit = btn.dataset.qunit as 'usd' | 'tokens';
      if (!unit || unit === state.quotaUnit) return;
      state.quotaUnit = unit;
      document.querySelectorAll('.seg-btn[data-qunit]').forEach((b) => b.classList.toggle('active', b === btn));
      if (state.snapshot) renderQuotaPage(state.snapshot);
    });
  });

  // Alert threshold slider
  const slider = document.getElementById('threshold-slider') as HTMLInputElement | null;
  slider?.addEventListener('input', () => {
    state.alertThresholdPct = Number(slider.value);
    const valEl = document.getElementById('threshold-val');
    if (valEl) valEl.textContent = `${state.alertThresholdPct}%`;
  });
  slider?.addEventListener('change', () => {
    void requestSnapshot('threshold');
  });

  // Leaderboard table scope & column sorting
  document.querySelectorAll<HTMLButtonElement>('.seg-btn[data-lbscope]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.showAllInTable = btn.dataset.lbscope === 'all';
      document.querySelectorAll('.seg-btn[data-lbscope]').forEach((b) => b.classList.toggle('active', b === btn));
      if (state.snapshot) renderLeaderboardPage(state.snapshot);
    });
  });

  document.querySelectorAll<HTMLTableCellElement>('th.sortable').forEach((th) => {
    th.addEventListener('click', () => {
      const key = th.dataset.sort as SortKey;
      if (!key) return;
      if (state.sortKey === key) {
        state.sortDir = state.sortDir === 'desc' ? 'asc' : 'desc';
      } else {
        state.sortKey = key;
        state.sortDir = 'desc';
      }
      if (state.snapshot) renderLeaderboardPage(state.snapshot);
    });
  });

  document.getElementById('btn-clear-filters')?.addEventListener('click', () => {
    state.modelFilter = '';
    state.scopeFilter = '';
    state.treemapPath = [];
    void requestSnapshot();
  });

  document.getElementById('btn-simulate')?.addEventListener('click', () => void requestSnapshot('simulate'));
  document.getElementById('btn-reset')?.addEventListener('click', () => {
    state.modelFilter = '';
    state.scopeFilter = '';
    state.treemapPath = [];
    void requestSnapshot('reset');
  });

  document.getElementById('btn-copy-md')?.addEventListener('click', async () => {
    if (!state.snapshot) return;
    const md = buildMarkdownReport(state.snapshot);
    try {
      await navigator.clipboard.writeText(md);
      showToast('已复制 Markdown 汇总报告到剪贴板');
    } catch {
      downloadFile(`antigravity-telemetry-${state.range}.md`, md, 'text/markdown;charset=utf-8');
      showToast('已导出 Markdown 汇总报告');
    }
  });

  document.getElementById('btn-export-csv')?.addEventListener('click', () => {
    if (!state.snapshot) return;
    const header = 'rank,model,totalTokens,sharePercent,costUsd,turns,avgLatencyMs,cacheHitRate';
    const rows = state.snapshot.models.map(
      (m) => `${m.rank},"${m.displayName}",${m.totalTokens},${m.sharePercent},${m.costUsd},${m.turns},${m.avgLatencyMs},${m.cacheHitRate}`
    );
    downloadFile(`antigravity-telemetry-${state.range}.csv`, [header, ...rows].join('\n'), 'text/csv;charset=utf-8');
    showToast('已导出 CSV 数据');
  });

  document.getElementById('btn-export-json')?.addEventListener('click', () => {
    if (!state.snapshot) return;
    downloadFile(
      `antigravity-telemetry-${state.range}.json`,
      JSON.stringify(state.snapshot, null, 2),
      'application/json;charset=utf-8'
    );
    showToast('已导出 JSON 数据');
  });

  // Keyboard-First navigation: Alt+1~3 / Tab switches pages; 1/2/3 switches time range; Esc clears filters; R refreshes
  window.addEventListener('keydown', (e) => {
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (e.altKey && (e.key === '1' || e.key === '2' || e.key === '3')) {
      e.preventDefault();
      switchTab(TABS[Number(e.key) - 1]);
      return;
    }
    if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      const idx = TABS.indexOf(state.activeTab);
      const nextIdx = e.shiftKey ? (idx + TABS.length - 1) % TABS.length : (idx + 1) % TABS.length;
      switchTab(TABS[nextIdx]);
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    if (e.key === '1') {
      state.range = 'today';
      void requestSnapshot();
    } else if (e.key === '2') {
      state.range = '7d';
      void requestSnapshot();
    } else if (e.key === '3') {
      state.range = '30d';
      void requestSnapshot();
    } else if (e.key === 'Escape') {
      if (state.modelFilter || state.scopeFilter || state.treemapPath.length > 0) {
        state.modelFilter = '';
        state.scopeFilter = '';
        state.treemapPath = [];
        void requestSnapshot();
        showToast('已清除全部联动筛选');
      }
    } else if (e.key === 'r' || e.key === 'R') {
      void requestSnapshot();
      showToast('已刷新遥测数据');
    }
  });

  const ro = new ResizeObserver(() => {
    updateNavIndicator();
    if (state.activeTab === 'overview') {
      donutChart?.resize();
      barChart?.resize();
      treemapChart?.resize();
    }
  });
  const shell = document.querySelector('.shell');
  if (shell) ro.observe(shell);

  window.matchMedia?.('(prefers-color-scheme: light)').addEventListener('change', () => {
    if (state.snapshot) renderAll(state.snapshot);
  });
}

async function boot() {
  buildShell();
  bindEvents();
  requestAnimationFrame(updateNavIndicator);

  const mode = window.__TELEMETRY_HOST_MODE__ || (typeof window.acquireVsCodeApi === 'function' ? 'vscode' : 'mcp');
  window.__TELEMETRY_HOST_MODE__ = mode;

  if (mode === 'vscode' && typeof window.acquireVsCodeApi === 'function') {
    vscodeApi = window.acquireVsCodeApi();
    window.addEventListener('message', (event) => {
      const msg = event.data;
      if (msg?.type === 'snapshot' && msg.data) {
        renderAll(msg.data);
        if (msg.toast) showToast(msg.toast);
      } else if (msg?.type === 'theme') {
        document.body.dataset.theme = msg.mode === 'light' ? 'light' : 'dark';
        if (state.snapshot) renderAll(state.snapshot);
      }
    });
    vscodeApi.postMessage({ type: 'ready' });
    return;
  }

  if (mode === 'sidecar') {
    if (window.__TELEMETRY_INITIAL__) renderAll(window.__TELEMETRY_INITIAL__);
    else await requestSnapshot();
    return;
  }

  mcpApp = new App({ name: 'antigravity-telemetry', version: '4.5.0' });
  mcpApp.ontoolresult = (result) => {
    const snap = result?.structuredContent as TelemetrySnapshot | undefined;
    if (snap) renderAll(snap);
  };
  await mcpApp.connect();
  await requestSnapshot();
}

void boot();
