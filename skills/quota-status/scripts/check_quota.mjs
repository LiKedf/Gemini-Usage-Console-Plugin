import fs from 'node:fs';
import path from 'node:path';
import {
  buildInteractiveHtml,
  fetchLiveQuotaSummary,
  parseCliArgs,
  renderQuotaMarkdownSection,
  serializeQuotaForJson,
} from '../../../lib/usage_core.mjs';

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  const quota = await fetchLiveQuotaSummary();
  const serialized = serializeQuotaForJson(quota);

  if (opts.jsonOut) {
    fs.mkdirSync(path.dirname(path.resolve(opts.jsonOut)), { recursive: true });
    fs.writeFileSync(opts.jsonOut, JSON.stringify(serialized, null, 2), 'utf-8');
  }

  if (opts.htmlOut) {
    const html = buildInteractiveHtml(serialized, 'inline-quota');
    fs.mkdirSync(path.dirname(path.resolve(opts.htmlOut)), { recursive: true });
    fs.writeFileSync(opts.htmlOut, html, 'utf-8');
  }

  if (opts.format === 'json') {
    process.stdout.write(`${JSON.stringify(serialized, null, 2)}\n`);
  } else if (serialized.available) {
    process.stdout.write(`${renderQuotaMarkdownSection(serialized)}\n`);
  } else {
    process.stdout.write(
      `> 暂无法读取实时模型配额状态（原因：${serialized.reason || '未知'}）。请确认当前处于 Antigravity 运行环境中。\n`
    );
  }
}

main().catch((err) => {
  console.error('[quota-status] Error:', err?.message || err);
  process.exit(1);
});
