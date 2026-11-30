import fs from 'node:fs';
import path from 'node:path';
import {
  aggregateDataset,
  buildInteractiveHtml,
  formatCompactNumber,
  parseCliArgs,
  renderLeaderboardCsv,
  scanAllConversations,
} from '../../../lib/usage_core.mjs';

const PERIOD_LABELS = {
  today: '今日 (Today)',
  '7d': '近 7 天 (Last 7 Days)',
  '30d': '近 30 天 (Last 30 Days)',
  all: '全部时间 (All Time)',
};

const SORT_LABELS = {
  totalTokens: '总 Token 消耗',
  turns: '请求轮次',
  outputTokens: '输出 Token',
  inputTokens: '净输入 Token',
  cacheHitRate: 'Prompt 缓存命中率',
  conversations: '参与对话数',
  toolCalls: '工具调用次数',
  avgTokensPerTurn: '单轮平均 Token',
};

function renderLeaderboardMarkdown(data) {
  const { leaderboard, summary: s, diagnostics: d, filters } = data;
  const lines = [];

  if (d.sandboxLimited) {
    lines.push(
      `> [SANDBOX_LIMITED] 检测到 ${d.permissionDeniedCount} 个历史对话目录因终端沙盒权限受限未能读取（当前已读取 ${d.scannedTranscripts}/${d.totalFoundDirs} 个）。如需统计全部历史对话的模型排名，请在 BypassSandbox: true 模式下重跑相同命令。`,
      ''
    );
  }

  lines.push(
    `## 🏆 Antigravity 模型使用排行榜 — ${PERIOD_LABELS[filters.period] || filters.period}`,
    `> 排序依据：**${SORT_LABELS[filters.sortBy] || filters.sortBy}** · 参评模型：**${s.distinctModels}** 款 · 总消耗：**${formatCompactNumber(s.totalTokens)}** tokens · 整体缓存命中率：**${s.cacheHitRate}%**`,
    ''
  );

  if (leaderboard.length === 0) {
    lines.push('_所选时间范围内暂无模型使用记录。_');
    return lines.join('\n');
  }

  const podium = leaderboard.slice(0, 3);
  lines.push('### 🎖️ 领奖台 Top 3', '');
  podium.forEach((m, idx) => {
    const medal = idx === 0 ? '🥇 **冠军 #1**' : idx === 1 ? '🥈 **亚军 #2**' : '🥉 **季军 #3**';
    const qNote = m.quota5hRemainingPercent != null ? ` · 当前5h余量 **${m.quota5hRemainingPercent}%**` : '';
    lines.push(
      `- ${medal}：**${m.displayName}** (\`${m.model}\`) — **${formatCompactNumber(m.totalTokens)}** tokens (占比 **${m.sharePercent}%**) · ${m.turns} 轮 · 缓存命中 **${m.cacheHitRate}%**${qNote}`
    );
  });

  lines.push(
    '',
    '### 📋 完整排行榜明细',
    '',
    '| 排名 | 模型名称 (Model ID) | 家族 | 总 Token | 份额 | 净输入 | 缓存读取 | 输出 Token | 缓存命中率 | 轮次 | 对话数 | 5h余量 |',
    '| :--- | :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |'
  );

  for (const r of leaderboard) {
    const badge = r.rank === 1 ? '🥇 1' : r.rank === 2 ? '🥈 2' : r.rank === 3 ? '🥉 3' : `${r.rank}`;
    const qCol = r.quota5hRemainingPercent != null ? `${r.quota5hRemainingPercent}%` : '-';
    lines.push(
      `| ${badge} | **${r.displayName}** (\`${r.model}\`) | ${r.family} | **${formatCompactNumber(r.totalTokens)}** | ${r.sharePercent}% | ${formatCompactNumber(r.inputTokens)} | ${formatCompactNumber(r.cacheReadTokens)} | ${formatCompactNumber(r.outputTokens)} | ${r.cacheHitRate}% | ${r.turns} | ${r.conversations} | ${qCol} |`
    );
  }

  return lines.join('\n');
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  const scan = await scanAllConversations(opts.appDataDir);
  const aggregated = aggregateDataset(scan, opts);

  if (opts.csvOut) {
    fs.mkdirSync(path.dirname(path.resolve(opts.csvOut)), { recursive: true });
    fs.writeFileSync(opts.csvOut, `\uFEFF${renderLeaderboardCsv(aggregated)}`, 'utf-8');
  }

  if (opts.htmlOut) {
    const html = buildInteractiveHtml(scan, 'inline-leaderboard', opts.period);
    fs.mkdirSync(path.dirname(path.resolve(opts.htmlOut)), { recursive: true });
    fs.writeFileSync(opts.htmlOut, html, 'utf-8');
  }

  if (opts.format === 'json') {
    process.stdout.write(`${JSON.stringify(aggregated, null, 2)}\n`);
  } else {
    process.stdout.write(`${renderLeaderboardMarkdown(aggregated)}\n`);
  }
}

main().catch((err) => {
  console.error('[model-leaderboard] Error:', err?.message || err);
  process.exit(1);
});
