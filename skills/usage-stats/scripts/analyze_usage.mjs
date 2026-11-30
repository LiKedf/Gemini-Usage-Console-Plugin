import fs from 'node:fs';
import path from 'node:path';
import {
  aggregateDataset,
  buildInteractiveHtml,
  formatCompactNumber,
  parseCliArgs,
  renderQuotaMarkdownSection,
  scanAllConversations,
} from '../../../lib/usage_core.mjs';

const PERIOD_LABELS = {
  today: '今日 (Today)',
  '7d': '近 7 天 (Last 7 Days)',
  '30d': '近 30 天 (Last 30 Days)',
  all: '全部时间 (All Time)',
};

function renderUsageMarkdown(data) {
  const { summary: s, diagnostics: d, quota, dailySeries, topTools, topConversations, filters } = data;
  const lines = [];

  if (d.sandboxLimited) {
    lines.push(
      `> [SANDBOX_LIMITED] 检测到 ${d.permissionDeniedCount} 个历史对话目录因终端沙盒权限受限未能读取（当前已读取 ${d.scannedTranscripts}/${d.totalFoundDirs} 个）。如需聚合全部历史对话，请在 BypassSandbox: true 模式下重跑相同命令。`,
      ''
    );
  }

  lines.push(`## 📊 Antigravity 使用量与配额统计报告 — ${PERIOD_LABELS[filters.period] || filters.period}`, '');

  const quotaMd = renderQuotaMarkdownSection(quota);
  if (quotaMd) {
    lines.push(quotaMd);
  }

  lines.push(
    '### 🔢 本地 Token 消耗汇总',
    '',
    '| 指标 | 数值 | 说明 |',
    '| :--- | ---: | :--- |',
    `| **总 Token 消耗** | **${formatCompactNumber(s.totalTokens)}** (${s.totalTokens.toLocaleString()}) | 涵盖 ${s.distinctModels} 款模型 |`,
    `| **净输入 Token** | ${formatCompactNumber(s.inputTokens)} (${s.inputTokens.toLocaleString()}) | 未命中缓存的新增上下文 |`,
    `| **缓存读取 Token** | ${formatCompactNumber(s.cacheReadTokens)} (${s.cacheReadTokens.toLocaleString()}) | Prompt 缓存命中率 **${s.cacheHitRate}%** |`,
    `| **模型输出 Token** | ${formatCompactNumber(s.outputTokens)} (${s.outputTokens.toLocaleString()}) | 单轮平均总耗 ${formatCompactNumber(s.avgTokensPerTurn)} |`,
    `| **请求总轮次 / 对话数** | ${s.totalTurns.toLocaleString()} 轮 / ${s.totalConversations} 个对话 | 累计活跃 ${s.activeDays} 天 |`,
    `| **Agent 工具调用总数** | ${s.totalToolCalls.toLocaleString()} 次 | 已扫描 ${d.scannedTranscripts} 份日志 |`
  );

  if (dailySeries.length > 0) {
    lines.push(
      '',
      '### 📅 最近活跃日使用量趋势（最多显示近 10 天）',
      '',
      '| 日期 | 总 Token | 净输入 | 缓存命中 | 输出 Token | 请求轮次 | 工具调用 |',
      '| :--- | ---: | ---: | ---: | ---: | ---: | ---: |'
    );
    for (const day of dailySeries.slice(-10)) {
      lines.push(
        `| ${day.date} | **${formatCompactNumber(day.totalTokens)}** | ${formatCompactNumber(day.inputTokens)} | ${formatCompactNumber(day.cacheReadTokens)} | ${formatCompactNumber(day.outputTokens)} | ${day.turns} | ${day.toolCalls} |`
      );
    }
  }

  if (topTools.length > 0) {
    lines.push(
      '',
      '### 🛠️ 高频工具调用 Top 10',
      '',
      '| 排名 | 工具名称 | 调用次数 | 占比 |',
      '| :--- | :--- | ---: | ---: |'
    );
    topTools.slice(0, 10).forEach((t, idx) => {
      lines.push(`| ${idx + 1} | \`${t.name}\` | ${t.count.toLocaleString()} | ${t.sharePercent}% |`);
    });
  }

  if (topConversations.length > 0) {
    lines.push(
      '',
      `### 💬 高消耗对话 Top ${Math.min(10, topConversations.length)}`,
      '',
      '| # | 对话标题 | ID 前缀 | 主力模型 | 总 Token | 缓存命中率 | 轮次 |',
      '| :--- | :--- | :--- | :--- | ---: | ---: | ---: |'
    );
    topConversations.slice(0, 10).forEach((c, idx) => {
      const safeTitle = c.title.replace(/\|/g, '\\|');
      lines.push(
        `| ${idx + 1} | ${safeTitle} | \`${c.conversationId.slice(0, 8)}\` | ${c.primaryModelDisplay} | **${formatCompactNumber(c.totalTokens)}** | ${c.cacheHitRate}% | ${c.turns} |`
      );
    });
  }

  return lines.join('\n');
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  const scan = await scanAllConversations(opts.appDataDir);
  const aggregated = aggregateDataset(scan, opts);

  if (opts.jsonOut) {
    fs.mkdirSync(path.dirname(path.resolve(opts.jsonOut)), { recursive: true });
    fs.writeFileSync(opts.jsonOut, JSON.stringify(aggregated, null, 2), 'utf-8');
  }

  if (opts.htmlOut) {
    const html = buildInteractiveHtml(scan, 'full-dashboard', opts.period);
    fs.mkdirSync(path.dirname(path.resolve(opts.htmlOut)), { recursive: true });
    fs.writeFileSync(opts.htmlOut, html, 'utf-8');
  }

  if (opts.format === 'json') {
    process.stdout.write(`${JSON.stringify(aggregated, null, 2)}\n`);
  } else {
    process.stdout.write(`${renderUsageMarkdown(aggregated)}\n`);
  }
}

main().catch((err) => {
  console.error('[usage-stats] Error:', err?.message || err);
  process.exit(1);
});
