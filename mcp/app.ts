import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';

const app = new App({ name: 'Antigravity Usage Telemetry Console', version: '2.3.0' }, {});

let payload: any = null;
let period: 'today' | '7d' | '30d' | 'all' = 'all';
let tab: 'console' | 'leaderboard' | 'trends' | 'conversations' = 'console';
let sortBy = 'totalTokens';
let search = '';
let activeDayIdx = -1;
let syncing = false;

function fmt(n: number): string {
  const v = Number(n) || 0;
  if (v >= 1e9) return (v / 1e9).toFixed(2) + 'B';
  if (v >= 1e6) return (v / 1e6).toFixed(2) + 'M';
  if (v >= 1e3) return (v / 1e3).toFixed(1) + 'K';
  return String(v);
}

function exact(n: number): string {
  return (Number(n) || 0).toLocaleString();
}

function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) => {
    const map: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return map[c] || c;
  });
}

function statusColor(level: string): string {
  if (level === 'danger') return 'var(--c-err)';
  if (level === 'warning') return 'var(--c-warn)';
  return 'var(--c-ok)';
}

function renderRingSvg(pct: number, level: string, size = 48): string {
  const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
  const cx = size / 2;
  const cy = size / 2;
  const outerR = cx - 2;
  const r = cx - 6.5;
  const c = 2 * Math.PI * r;
  const dash = ((clamped / 100) * c).toFixed(2);
  const gap = Math.max(0, c - (clamped / 100) * c).toFixed(2);
  const col = statusColor(level);
  return `
    <div class="ring-wrap" style="width:${size}px;height:${size}px">
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
        <circle cx="${cx}" cy="${cy}" r="${outerR}" fill="transparent" stroke="var(--tick-stroke)" stroke-width="1" stroke-dasharray="2 3" />
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="transparent" stroke="var(--track-stroke)" stroke-width="3.8" />
        ${
          clamped > 0
            ? `<circle cx="${cx}" cy="${cy}" r="${r}" fill="transparent" stroke="${col}" stroke-width="3.8" stroke-linecap="round" stroke-dasharray="${dash} ${gap}" transform="rotate(-90 ${cx} ${cy})" style="filter: drop-shadow(0 0 4px ${col});" />`
            : ''
        }
      </svg>
      <span class="ring-text">${clamped}%</span>
    </div>
  `;
}

function renderQuotaGroups(quota: any): string {
  if (!quota || !quota.available || !Array.isArray(quota.groups) || !quota.groups.length) {
    return `<div class="hud-card pad-lg center muted mono">LIVE QUOTA TELEMETRY UNAVAILABLE (${esc(quota?.reason || '')})</div>`;
  }
  return `<div class="grid-2">${quota.groups
    .map((g: any) => {
      const groupTag = /gemini/i.test(g.displayName) ? 'CORE // GEMINI' : 'PARTNER // 3P';
      const rows = (g.buckets || [])
        .map((b: any) => {
          const sub =
            b.description ||
            b.resetCountdownZh ||
            (b.remainingPercent === 100 ? 'Quota pool nominal · Full capacity available' : '');
          const col = statusColor(b.statusLevel);
          const winTag = b.window === 'weekly' ? '7D WINDOW' : '5H BURST';
          return `
          <div class="quota-row">
            <div class="quota-left">
              <div class="row-gap">
                <span class="b-title">${esc(b.displayName)}</span>
                <span class="win-tag">${winTag}</span>
              </div>
              ${sub ? `<div class="b-sub" title="${esc(sub)}">${esc(sub)}</div>` : ''}
              <div class="bar-track">
                <div class="bar-fill" style="width:${b.remainingPercent}%;background:${col};box-shadow:0 0 8px ${col}"></div>
              </div>
            </div>
            <div class="quota-right">
              <div class="pct-col">
                <div class="pct-val">${b.remainingPercent}%</div>
                <div class="micro-label">REMAINING</div>
              </div>
              ${renderRingSvg(b.remainingPercent, b.statusLevel, 48)}
            </div>
          </div>`;
        })
        .join('');
      return `
      <div class="hud-card">
        <div class="card-head">
          <div class="row-gap">
            <span class="card-title">${esc(g.displayName)}</span>
            ${g.description ? `<span class="info-icon" title="${esc(g.description)}">ⓘ</span>` : ''}
          </div>
          <span class="micro-label">${groupTag}</span>
        </div>
        <div>${rows}</div>
      </div>`;
    })
    .join('')}</div>`;
}

function renderDonutMatrix(rows: any[]): string {
  if (!rows.length) return '<div class="center muted mono pad-lg">NO MODEL SHARE TELEMETRY</div>';
  const palette = ['#38bdf8', '#818cf8', '#22c55e', '#f59e0b', '#ec4899', '#06b6d4'];
  const size = 152,
    cx = 76,
    cy = 76,
    r = 54,
    circ = 2 * Math.PI * r;
  let offset = 0;
  const arcs = rows
    .slice(0, 6)
    .map((row, idx) => {
      const len = (Math.max(0, row.sharePercent) / 100) * circ;
      const gap = Math.max(0, circ - len);
      const col = palette[idx % palette.length];
      const svgArc = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="transparent" stroke="${col}" stroke-width="15" stroke-dasharray="${len.toFixed(
        2
      )} ${gap.toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 ${cx} ${cy})" />`;
      offset += len;
      return svgArc;
    })
    .join('');
  const legend = rows
    .slice(0, 6)
    .map((row, idx) => {
      const col = palette[idx % palette.length];
      return `
      <div class="legend-row">
        <div class="row-gap min-w-0">
          <span class="dot-sq" style="background:${col}"></span>
          <span class="truncate">${esc(row.displayName)}</span>
        </div>
        <span class="mono bold nowrap">${row.sharePercent}% <span class="muted normal">(${fmt(row.totalTokens)})</span></span>
      </div>`;
    })
    .join('');
  return `
    <div class="donut-box">
      <div class="ring-wrap" style="width:${size}px;height:${size}px">
        <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
          <circle cx="${cx}" cy="${cy}" r="67" fill="transparent" stroke="var(--tick-stroke)" stroke-width="1" stroke-dasharray="2 3" />
          <circle cx="${cx}" cy="${cy}" r="${r}" fill="transparent" stroke="var(--track-stroke)" stroke-width="15" />
          ${arcs}
        </svg>
        <div class="donut-center">
          <span class="donut-num">${rows.length}</span>
          <span class="micro-label">MODELS</span>
        </div>
      </div>
      <div class="legend-col">${legend}</div>
    </div>`;
}

function exportCsv(rows: any[]) {
  const hdr = [
    'Rank', 'Model', 'DisplayName', 'Family', 'TotalTokens', 'Share%',
    'InputTokens', 'CacheReadTokens', 'OutputTokens', 'CacheHitRate%',
    'Turns', 'Conversations', 'ToolCalls', 'Quota5hRemaining%',
  ];
  const lines = [
    hdr.join(','),
    ...rows.map((r, i) =>
      [
        i + 1, `"${r.model}"`, `"${r.displayName}"`, r.family, r.totalTokens, r.sharePercent,
        r.inputTokens, r.cacheReadTokens, r.outputTokens, r.cacheHitRate,
        r.turns, r.conversations, r.toolCalls, r.quota5hRemainingPercent ?? '',
      ].join(',')
    ),
  ];
  const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `antigravity-telemetry-${period}.csv`;
  a.click();
}

async function liveSync() {
  if (syncing) return;
  syncing = true;
  render();
  try {
    const res = await app.callServerTool({ name: 'app_refresh_console', arguments: {} });
    if (res?.structuredContent) {
      payload = res.structuredContent;
    }
  } catch (e) {
    console.error('Sync failed:', e);
  } finally {
    syncing = false;
    render();
  }
}

function render() {
  const root = document.getElementById('root');
  if (!root) return;

  if (!payload) {
    root.innerHTML = `<div class="shell"><div class="hud-card pad-lg center mono muted">INITIALIZING ANTIGRAVITY TELEMETRY CONSOLE...</div></div>`;
    return;
  }

  const data = payload.periods[period] || payload.periods.all;
  const q = payload.quota;
  const s = data.summary;
  const rows = [...data.leaderboard];
  const sorters: Record<string, (a: any, b: any) => number> = {
    totalTokens: (a, b) => b.totalTokens - a.totalTokens,
    turns: (a, b) => b.turns - a.turns,
    outputTokens: (a, b) => b.outputTokens - a.outputTokens,
    inputTokens: (a, b) => b.inputTokens - a.inputTokens,
    cacheHitRate: (a, b) => b.cacheHitRate - a.cacheHitRate,
    conversations: (a, b) => b.conversations - a.conversations,
    toolCalls: (a, b) => b.toolCalls - a.toolCalls,
  };
  rows.sort(sorters[sortBy] || sorters.totalTokens);

  const periodBtns = [
    ['today', '24H // 今日'],
    ['7d', '7D // 近7天'],
    ['30d', '30D // 近30天'],
    ['all', 'ALL // 全量'],
  ]
    .map(
      ([k, label]) =>
        `<button data-p="${k}" class="pill-btn ${period === k ? 'active' : ''}">${label}</button>`
    )
    .join('');

  const tabBtns = [
    ['console', '⚡ COMMAND OVERVIEW // 总览与限额'],
    ['leaderboard', `🏆 MODEL MATRIX // 模型排行榜 (${rows.length})`],
    ['trends', '📈 CHRONO TELEMETRY // 趋势与脉冲'],
    ['conversations', `💬 SESSION LOGS // 高消耗会话 (${data.topConversations.length})`],
  ]
    .map(
      ([k, label]) =>
        `<button data-t="${k}" class="tab-btn ${tab === k ? 'active' : ''}">${label}</button>`
    )
    .join('');

  let bodyHtml = '';
  if (tab === 'console') {
    const tot = Math.max(1, s.totalTokens);
    const inPct = ((s.inputTokens / tot) * 100).toFixed(1);
    const cachePct = ((s.cacheReadTokens / tot) * 100).toFixed(1);
    const outPct = ((s.outputTokens / tot) * 100).toFixed(1);
    const maxTool = Math.max(1, ...data.topTools.map((t: any) => t.count));

    const toolRows = data.topTools
      .slice(0, 8)
      .map(
        (t: any, i: number) => `
        <div class="tool-item">
          <div class="space-between mono">
            <span class="bold"><span class="muted">${String(i + 1).padStart(2, '0')} </span>${esc(t.name)}</span>
            <span class="muted">${exact(t.count)} (${t.sharePercent}%)</span>
          </div>
          <div class="bar-track">
            <div class="bar-fill accent-grad" style="width:${((t.count / maxTool) * 100).toFixed(1)}%"></div>
          </div>
        </div>`
      )
      .join('');

    bodyHtml = `
      ${renderQuotaGroups(q)}
      <div class="hud-card pad-md stack-sm">
        <div class="space-between wrap">
          <div>
            <div class="micro-label">CONTEXT SPECTRUM // PROMPT CACHE EFFICIENCY</div>
            <div class="sec-title">Token 吞吐光谱与缓存复用率</div>
          </div>
          <span class="chip-ok mono">CACHE HIT ${s.cacheHitRate}%</span>
        </div>
        <div class="spectrum-bar lg">
          <div class="seg-in" style="width:${inPct}%"></div>
          <div class="seg-cache" style="width:${cachePct}%"></div>
          <div class="seg-out" style="width:${outPct}%"></div>
        </div>
        <div class="grid-3 mono">
          <div class="row-gap"><span class="dot-sq seg-in"></span><span>UNCACHED IN: <strong>${fmt(s.inputTokens)}</strong> (${inPct}%)</span></div>
          <div class="row-gap"><span class="dot-sq seg-cache"></span><span>CACHE READ: <strong>${fmt(s.cacheReadTokens)}</strong> (${cachePct}%)</span></div>
          <div class="row-gap"><span class="dot-sq seg-out"></span><span>OUTPUT: <strong>${fmt(s.outputTokens)}</strong> (${outPct}%)</span></div>
        </div>
      </div>
      <div class="grid-2">
        <div class="hud-card pad-md stack-sm">
          <div class="space-between">
            <div><div class="micro-label">ALLOCATION // SHARE MATRIX</div><div class="sec-title">模型算力份额矩阵</div></div>
            <span class="mono muted">${rows.length} ACTIVE</span>
          </div>
          ${renderDonutMatrix(rows)}
        </div>
        <div class="hud-card pad-md stack-sm">
          <div class="space-between">
            <div><div class="micro-label">AGENT EXECUTION // TOOL INVOCATIONS</div><div class="sec-title">高频工具调用遥测 Top 8</div></div>
            <span class="mono muted">${exact(s.totalToolCalls)} CALLS</span>
          </div>
          <div class="stack-xs">${toolRows || '<div class="center muted mono pad-md">NO TOOL CALLS</div>'}</div>
        </div>
      </div>`;
  } else if (tab === 'leaderboard') {
    const podium = rows
      .slice(0, 3)
      .map((m, i) => {
        const rankCode = ['🥇 #01 // APEX', '🥈 #02 // CORE', '🥉 #03 // NODE'][i];
        const tot = Math.max(1, m.totalTokens);
        const inW = ((m.inputTokens / tot) * 100).toFixed(1);
        const caW = ((m.cacheReadTokens / tot) * 100).toFixed(1);
        const outW = ((m.outputTokens / tot) * 100).toFixed(1);
        return `
        <div class="hud-card podium-${i + 1} pad-md stack-sm">
          <div class="space-between align-start">
            <div class="min-w-0">
              <div class="sec-title truncate">${esc(m.displayName)}</div>
              <div class="mono muted small truncate">${esc(m.model)}</div>
            </div>
            <span class="win-tag bold">${rankCode}</span>
          </div>
          <div class="space-between align-base mono">
            <div class="big-num">${fmt(m.totalTokens)}</div>
            <span class="accent bold">${m.sharePercent}% SHARE</span>
          </div>
          <div class="spectrum-bar">
            <div class="seg-in" style="width:${inW}%"></div>
            <div class="seg-cache" style="width:${caW}%"></div>
            <div class="seg-out" style="width:${outW}%"></div>
          </div>
          <div class="grid-4 border-top pt-sm mono">
            <div><div class="micro-label">TURNS</div><div class="bold">${exact(m.turns)}</div></div>
            <div><div class="micro-label">OUTPUT</div><div class="bold">${fmt(m.outputTokens)}</div></div>
            <div><div class="micro-label">CACHE</div><div class="bold ok">${m.cacheHitRate}%</div></div>
            <div><div class="micro-label">5H REM</div><div class="bold">${m.quota5hRemainingPercent != null ? m.quota5hRemainingPercent + '%' : '—'}</div></div>
          </div>
        </div>`;
      })
      .join('');

    const sortBar = [
      ['totalTokens', 'TOTAL TOKENS'], ['turns', 'TURNS'], ['outputTokens', 'OUTPUT'],
      ['inputTokens', 'UNCACHED IN'], ['cacheHitRate', 'CACHE HIT %'], ['conversations', 'SESSIONS'], ['toolCalls', 'TOOLS'],
    ]
      .map(([k, l]) => `<button data-s="${k}" class="sort-btn ${sortBy === k ? 'active' : ''}">${l}</button>`)
      .join('');

    const trs = rows
      .map((r, i) => {
        const tot = Math.max(1, r.totalTokens);
        const inW = ((r.inputTokens / tot) * 100).toFixed(1);
        const caW = ((r.cacheReadTokens / tot) * 100).toFixed(1);
        const outW = ((r.outputTokens / tot) * 100).toFixed(1);
        return `
        <tr>
          <td class="mono bold">#${String(i + 1).padStart(2, '0')}</td>
          <td><div class="bold">${esc(r.displayName)}</div><div class="mono muted small">${esc(r.model)}</div></td>
          <td class="num mono bold">${fmt(r.totalTokens)}</td>
          <td style="width:128px">
            <div class="spectrum-bar"><div class="seg-in" style="width:${inW}%"></div><div class="seg-cache" style="width:${caW}%"></div><div class="seg-out" style="width:${outW}%"></div></div>
            <div class="mono muted small num">${r.sharePercent}%</div>
          </td>
          <td class="num mono">${fmt(r.inputTokens)}</td>
          <td class="num mono">${fmt(r.cacheReadTokens)}</td>
          <td class="num mono">${fmt(r.outputTokens)}</td>
          <td class="num mono bold ok">${r.cacheHitRate}%</td>
          <td class="num mono">${exact(r.turns)}</td>
          <td class="num mono">${r.quota5hRemainingPercent != null ? r.quota5hRemainingPercent + '%' : '—'}</td>
        </tr>`;
      })
      .join('');

    bodyHtml = `
      ${rows.length ? `<div class="grid-3">${podium}</div>` : ''}
      <div class="space-between wrap">
        <div class="row-gap wrap"><span class="micro-label">SORT BY //</span>${sortBar}</div>
        <button id="csv-btn" class="action-btn">⬇ EXPORT CSV</button>
      </div>
      <div class="hud-card table-wrap">
        <table>
          <thead><tr><th>RANK</th><th>MODEL IDENTIFIER</th><th class="num">TOTAL</th><th class="num">SPECTRUM / SHARE</th><th class="num">INPUT</th><th class="num">CACHE</th><th class="num">OUTPUT</th><th class="num">HIT %</th><th class="num">TURNS</th><th class="num">5H QUOTA</th></tr></thead>
          <tbody>${trs || '<tr><td colspan="10" class="center muted mono pad-lg">NO RECORDS</td></tr>'}</tbody>
        </table>
      </div>`;
  } else if (tab === 'trends') {
    const days = data.dailySeries.slice(-30);
    const maxD = Math.max(1, ...days.map((d: any) => d.totalTokens));
    const selDay = days[activeDayIdx >= 0 && activeDayIdx < days.length ? activeDayIdx : days.length - 1] || null;
    const dayBars = days
      .map((d: any, idx: number) => {
        const h = Math.max(6, Math.round((d.totalTokens / maxD) * 150));
        const tot = Math.max(1, d.totalTokens);
        return `
        <div data-didx="${idx}" class="bar-col">
          <div class="bar-stack" style="height:${h}px">
            <div class="seg-in" style="height:${((d.inputTokens / tot) * 100).toFixed(1)}%"></div>
            <div class="seg-cache" style="height:${((d.cacheReadTokens / tot) * 100).toFixed(1)}%"></div>
            <div class="seg-out" style="height:${((d.outputTokens / tot) * 100).toFixed(1)}%"></div>
          </div>
          <span class="mono muted tiny">${esc(d.date.slice(5))}</span>
        </div>`;
      })
      .join('');

    const maxH = Math.max(1, ...data.hourlySeries.map((h: any) => h.turns));
    const hourBars = data.hourlySeries
      .map((h: any) => {
        const bh = h.turns > 0 ? Math.max(6, Math.round((h.turns / maxH) * 128)) : 3;
        return `
        <div class="bar-col narrow" title="${String(h.hour).padStart(2, '0')}:00 — ${h.turns} turns (${fmt(h.totalTokens)} tokens)">
          <div class="pulse-bar ${h.turns > 0 ? 'lit' : ''}" style="height:${bh}px"></div>
          <span class="mono muted tiny">${String(h.hour).padStart(2, '0')}</span>
        </div>`;
      })
      .join('');

    bodyHtml = `
      <div class="hud-card pad-md stack-sm">
        <div class="space-between wrap border-bottom pb-sm">
          <div><div class="micro-label">CHRONO SPECTRUM // DAILY TOKEN BURN</div><div class="sec-title">按日多通道消耗光谱</div></div>
          <div id="day-banner" class="mono muted">${selDay ? `[${esc(selDay.date)}] TOTAL <strong class="fg">${fmt(selDay.totalTokens)}</strong> · ${selDay.turns} TURNS` : 'NO DATA'}</div>
        </div>
        <div class="chart-row">${dayBars || '<div class="muted mono">NO DAILY SERIES</div>'}</div>
      </div>
      <div class="hud-card pad-md stack-sm">
        <div class="space-between border-bottom pb-sm">
          <div><div class="micro-label">DIURNAL CADENCE // 24-HOUR PULSE</div><div class="sec-title">24 小时请求脉冲热力分布</div></div>
          <span class="mono muted">LOCAL TIME</span>
        </div>
        <div class="chart-row short">${hourBars}</div>
      </div>`;
  } else {
    const sq = search.trim().toLowerCase();
    const filtered = data.topConversations.filter(
      (c: any) =>
        !sq ||
        c.title.toLowerCase().includes(sq) ||
        c.conversationId.toLowerCase().includes(sq) ||
        c.primaryModel.toLowerCase().includes(sq)
    );
    const cRows = filtered
      .map(
        (c: any, idx: number) => `
      <tr>
        <td class="mono muted">#${String(idx + 1).padStart(2, '0')}</td>
        <td style="max-width:360px"><div class="bold truncate" title="${esc(c.title)}">${esc(c.title)}</div><div class="mono muted small">ID:${esc(c.conversationId.slice(0, 12))} · ${esc(c.lastActiveAt.slice(0, 16).replace('T', ' '))}</div></td>
        <td><span class="win-tag">${esc(c.primaryModelDisplay)}</span></td>
        <td class="num mono bold">${fmt(c.totalTokens)}</td>
        <td class="num mono">${fmt(c.outputTokens)}</td>
        <td class="num mono bold ok">${c.cacheHitRate}%</td>
        <td class="num mono">${c.turns}</td>
      </tr>`
      )
      .join('');
    bodyHtml = `
      <div class="space-between wrap">
        <input id="q-input" type="search" class="search-box" value="${esc(search)}" placeholder="FILTER // 搜索会话标题、UUID 或模型标识..." />
        <span class="mono muted">MATCHED ${filtered.length} SESSIONS</span>
      </div>
      <div class="hud-card table-wrap">
        <table>
          <thead><tr><th>#</th><th>SESSION TRACE</th><th>PRIMARY ENGINE</th><th class="num">TOTAL TOKENS</th><th class="num">OUTPUT</th><th class="num">CACHE HIT</th><th class="num">TURNS</th></tr></thead>
          <tbody>${cRows || '<tr><td colspan="7" class="center muted mono pad-lg">NO MATCHING SESSIONS</td></tr>'}</tbody>
        </table>
      </div>`;
  }

  const planBadge = q?.plan?.tierDescription || q?.plan?.planName || 'LOCAL ENGINE';
  root.innerHTML = `
    <div class="shell">
      <header class="hud-card pad-md space-between wrap">
        <div class="row-gap-md">
          <div class="brand-badge">AGY</div>
          <div>
            <div class="row-gap">
              <span class="pulse-dot"></span>
              <span class="micro-label">ANTIGRAVITY // TELEMETRY CONSOLE v2.3</span>
              <span class="win-tag accent bold">${esc(planBadge.toUpperCase())}</span>
            </div>
            <h1 class="main-title">配额限额、算力吞吐与模型排行榜中枢</h1>
          </div>
        </div>
        <div class="header-right">
          <div class="row-gap wrap">
            <div class="pill-group">${periodBtns}</div>
            <button id="sync-btn" class="action-btn accent" ${syncing ? 'disabled' : ''}>${syncing ? 'SYNCING…' : '↻ LIVE SYNC'}</button>
          </div>
          <div class="mono muted tiny">SCANNED ${data.diagnostics.scannedTranscripts} LOGS · SYNC ${esc(new Date(data.generatedAt).toLocaleTimeString())}</div>
        </div>
      </header>

      <section class="grid-5 mono">
        <div class="hud-card pad-sm"><div class="micro-label">TOTAL_THROUGHPUT</div><div class="kpi-val">${fmt(s.totalTokens)}</div><div class="muted small">${s.distinctModels} ACTIVE ENGINES</div></div>
        <div class="hud-card pad-sm"><div class="micro-label">CACHE_READ_HIT</div><div class="kpi-val ok">${fmt(s.cacheReadTokens)}</div><div class="muted small">EFFICIENCY ${s.cacheHitRate}%</div></div>
        <div class="hud-card pad-sm"><div class="micro-label">UNCACHED_INPUT</div><div class="kpi-val">${fmt(s.inputTokens)}</div><div class="muted small">FRESH CONTEXT</div></div>
        <div class="hud-card pad-sm"><div class="micro-label">MODEL_OUTPUT</div><div class="kpi-val">${fmt(s.outputTokens)}</div><div class="muted small">AVG ${fmt(s.avgTokensPerTurn)} / TURN</div></div>
        <div class="hud-card pad-sm"><div class="micro-label">EXEC_TELEMETRY</div><div class="kpi-val">${exact(s.totalTurns)} <span class="small normal muted">TURNS</span></div><div class="muted small">${exact(s.totalToolCalls)} TOOLS · ${s.activeDays}D</div></div>
      </section>

      <nav class="tabs-nav">${tabBtns}</nav>
      <main class="stack-md">${bodyHtml}</main>
    </div>`;

  document.querySelectorAll<HTMLButtonElement>('[data-p]').forEach((b) => {
    b.onclick = () => { period = b.dataset.p as any; render(); };
  });
  document.querySelectorAll<HTMLButtonElement>('[data-t]').forEach((b) => {
    b.onclick = () => { tab = b.dataset.t as any; render(); };
  });
  document.querySelectorAll<HTMLButtonElement>('[data-s]').forEach((b) => {
    b.onclick = () => { sortBy = b.dataset.s || 'totalTokens'; render(); };
  });
  document.getElementById('sync-btn')?.addEventListener('click', liveSync);
  document.getElementById('csv-btn')?.addEventListener('click', () => exportCsv(rows));
  document.querySelectorAll<HTMLElement>('[data-didx]').forEach((el) => {
    el.onmouseenter = () => {
      const d = data.dailySeries.slice(-30)[Number(el.dataset.didx)];
      const banner = document.getElementById('day-banner');
      if (d && banner) {
        activeDayIdx = Number(el.dataset.didx);
        banner.innerHTML = `[${esc(d.date)}] TOTAL <strong class="fg">${fmt(d.totalTokens)}</strong> · ${d.turns} TURNS`;
      }
    };
  });
  const qInput = document.getElementById('q-input') as HTMLInputElement | null;
  if (qInput) {
    qInput.oninput = (e) => {
      const target = e.target as HTMLInputElement;
      search = target.value;
      const pos = target.selectionStart || 0;
      render();
      const next = document.getElementById('q-input') as HTMLInputElement | null;
      if (next) { next.focus(); next.setSelectionRange(pos, pos); }
    };
  }
}

app.ontoolresult = (result: any) => {
  if (result?.structuredContent) {
    payload = result.structuredContent;
    if (payload.initialPeriod) period = payload.initialPeriod;
  }
  render();
};

app.onhostcontextchanged = (ctx: any) => {
  if (ctx?.theme) applyDocumentTheme(ctx.theme);
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
};

async function init() {
  render();
  try {
    await app.connect();
    const ctx = app.getHostContext();
    if (ctx?.theme) applyDocumentTheme(ctx.theme);
    if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
  } catch (e) {
    console.error('MCP App connect failed:', e);
  }
}

init();
