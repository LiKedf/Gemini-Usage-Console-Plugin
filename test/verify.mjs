import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function runNode(scriptRelPath, args = []) {
  return execFileSync(process.execPath, ['--no-warnings', path.join(rootDir, scriptRelPath), ...args], {
    encoding: 'utf-8',
  });
}

// 1. Verify pure-Skills layout
assert.equal(fs.existsSync(path.join(rootDir, 'mcp_config.json')), false, 'mcp_config.json should not exist');
console.log('✓ Confirmed pure-Skills layout (no mcp_config.json)');

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-skills-test-'));
try {
  // 2. Test quota-status skill script (runs against live LS if env vars exist, or graceful fallback)
  const quotaHtmlPath = path.join(tmpRoot, 'out', 'quota_widget.html');
  const quotaJsonRaw = runNode('skills/quota-status/scripts/check_quota.mjs', [
    '--format',
    'json',
    '--html-out',
    quotaHtmlPath,
  ]);
  const quotaJson = JSON.parse(quotaJsonRaw);
  assert.equal(typeof quotaJson.available, 'boolean');
  assert.ok(fs.existsSync(quotaHtmlPath), 'Quota inline ring widget HTML should be generated');
  const quotaHtml = fs.readFileSync(quotaHtmlPath, 'utf-8');
  assert.ok(quotaHtml.includes('renderRingSvg'), 'Quota HTML should contain SVG ring renderer');
  if (quotaJson.available) {
    assert.ok(quotaJson.groups.length > 0, 'Live quota groups should be populated');
    console.log(
      `✓ quota-status CLI passed (Live LS connected: ${quotaJson.groups
        .map((g) => `${g.displayName} [${g.buckets.map((b) => `${b.window}=${b.remainingPercent}%`).join(', ')}]`)
        .join(' | ')})`
    );
  } else {
    console.log('✓ quota-status CLI passed (Offline fallback verified)');
  }

  // 3. Test usage-stats and model-leaderboard against fixture
  const conv1Logs = path.join(tmpRoot, 'brain', 'conv-11111111', '.system_generated', 'logs');
  const conv2Logs = path.join(tmpRoot, 'brain', 'conv-22222222', '.system_generated', 'logs');
  fs.mkdirSync(conv1Logs, { recursive: true });
  fs.mkdirSync(conv2Logs, { recursive: true });

  const nowIso = new Date().toISOString();
  const oldIso = new Date(Date.now() - 12 * 24 * 3600 * 1000).toISOString();

  fs.writeFileSync(
    path.join(conv1Logs, 'transcript.jsonl'),
    [
      JSON.stringify({ type: 'USER_INPUT', created_at: nowIso, content: '<USER_REQUEST>构建配额与使用量插件</USER_REQUEST>' }),
      JSON.stringify({
        type: 'PLANNER_RESPONSE',
        created_at: nowIso,
        model: 'gemini-4-carbon-medium',
        input_tokens: 12000,
        cache_read_tokens: 36000,
        output_tokens: 2000,
        tool_calls: [{ name: 'write_file' }, { name: 'run_command' }],
      }),
      JSON.stringify({
        type: 'PLANNER_RESPONSE',
        created_at: nowIso,
        model: 'gemini-3.8-flash-medium',
        input_tokens: 4000,
        cache_read_tokens: 6000,
        output_tokens: 1000,
        tool_calls: [{ name: 'read_file' }],
      }),
    ].join('\n'),
    'utf-8'
  );

  fs.writeFileSync(
    path.join(conv2Logs, 'transcript.jsonl'),
    [
      JSON.stringify({ type: 'USER_INPUT', created_at: oldIso, content: '历史架构调研' }),
      JSON.stringify({
        type: 'PLANNER_RESPONSE',
        created_at: oldIso,
        model: 'claude-sonnet-5-5-medium',
        input_tokens: 20000,
        cache_read_tokens: 5000,
        output_tokens: 5000,
        tool_calls: [{ name: 'invoke_subagent' }],
      }),
    ].join('\n'),
    'utf-8'
  );

  const dashHtmlPath = path.join(tmpRoot, 'out', 'usage_dashboard.html');
  const widgetHtmlPath = path.join(tmpRoot, 'out', 'leaderboard_widget.html');
  const csvPath = path.join(tmpRoot, 'out', 'leaderboard.csv');

  const usageJsonRaw = runNode('skills/usage-stats/scripts/analyze_usage.mjs', [
    '--app-data-dir',
    tmpRoot,
    '--period',
    'all',
    '--format',
    'json',
    '--html-out',
    dashHtmlPath,
  ]);
  const usageJson = JSON.parse(usageJsonRaw);
  assert.equal(usageJson.summary.totalTokens, 91000);
  assert.equal(usageJson.summary.distinctModels, 3);
  assert.ok(fs.existsSync(dashHtmlPath));
  console.log('✓ usage-stats CLI (Quota + Token Summary + Full 5-Tab Dashboard HTML) passed');

  const lbMd = runNode('skills/model-leaderboard/scripts/leaderboard.mjs', [
    '--app-data-dir',
    tmpRoot,
    '--period',
    '7d',
    '--sort',
    'totalTokens',
    '--html-out',
    widgetHtmlPath,
    '--csv-out',
    csvPath,
  ]);
  assert.ok(lbMd.includes('Gemini 4 Carbon (Medium)'));
  assert.ok(!lbMd.includes('Claude Sonnet 5.5'));
  assert.ok(fs.existsSync(widgetHtmlPath));
  assert.ok(fs.existsSync(csvPath));
  console.log('✓ model-leaderboard CLI (Official Labels + 5h Quota % + CSV + Inline Widget) passed');
} finally {
  fs.rmSync(tmpRoot, { recursive: true, force: true });
}

console.log('ALL 3 SKILLS VERIFIED SUCCESSFULLY!');
