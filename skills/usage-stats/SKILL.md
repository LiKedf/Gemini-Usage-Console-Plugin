---
name: usage-stats
description: >-
  Analyze Antigravity account quota limits (Weekly Limit Remaining & Five Hour Limit Remaining for
  Gemini and Claude/GPT models) alongside local Token usage statistics, prompt cache hit rates,
  daily and 24-hour trends, top tool invocations, and top token-consuming conversations. Use when
  the user asks about usage summary, token consumption, quota + usage overview, or invokes /usage-stats.
---

# Antigravity 配额与 Token 使用量全量统计 (`usage-stats`)

通过零依赖脚本 [analyze_usage.mjs](./scripts/analyze_usage.mjs) 同时获取：
1. **账户实时配额余量**：**Gemini Models** 与 **Claude and GPT models** 的 **Weekly Limit Remaining（周限额剩余）**、**Five Hour Limit Remaining（5 小时限额剩余）**、刷新倒计时与订阅等级。
2. **本地全量日志统计**：扫描 `<appDataDir>/brain/*/.system_generated/logs/transcript.jsonl` 汇总净输入、缓存命中、输出 Token、每日/24h 活跃趋势、高频工具与高消耗对话，并可生成包含圆环进度图的多标签交互看板。

## 执行步骤

1. **运行使用量与配额采集脚本（优先标准沙盒）**

   ```powershell
   node --no-warnings "<SKILL_DIR>/scripts/analyze_usage.mjs" --period all --html-out "<ARTIFACT_DIR>/scratch/usage_dashboard.html"
   ```

2. **检查跨对话沙盒读取状态（Validation）**
   - 若输出顶部包含 `[SANDBOX_LIMITED]`（说明其他历史对话日志在标准沙盒中受限），保持 `toolSummary` 完全一致，使用 `BypassSandbox: true` 重新运行该命令以聚合全部历史对话。

3. **呈现结果与交互式看板**
   - 若请求可视化看板（或调用 `/usage-stats`），使用 `read_file` 读取 `<ARTIFACT_DIR>/scratch/usage_dashboard.html`，再通过 `write_file` 保存为 `<ARTIFACT_DIR>/usage_dashboard.html`（设置 `ArtifactMetadata: { Summary: "Antigravity 配额限额与 Token 使用量交互看板", UserFacing: true, RequestFeedback: false }`），并在回复中提供该 Artifact 链接（全屏多标签看板高度超过 450px，作为独立侧边栏 Artifact 打开）。
