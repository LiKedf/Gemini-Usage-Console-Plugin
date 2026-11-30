---
name: model-leaderboard
description: >-
  View and rank Antigravity Model Usage Leaderboard across local conversations by total tokens,
  API turns, output tokens, prompt cache hit rate, conversation count, or tool calls, and export
  leaderboard CSV or render an inline interactive leaderboard widget. Use when the user asks about
  model rankings, which model is used most, model share comparison, or invokes /model-leaderboard.
---

# Antigravity 模型使用排行榜 (`model-leaderboard`)

通过零依赖脚本 [leaderboard.mjs](./scripts/leaderboard.mjs) 汇总本地所有对话中的模型调用记录，生成冠亚季军领奖台、8 维度模型排行榜、CSV 报表以及紧凑型内嵌交互卡片。

## 执行步骤

1. **运行排行榜脚本（优先标准沙盒）**
   使用当前 `SKILL.md` 所在目录下的完整脚本绝对路径执行：

   ```powershell
   node --no-warnings "<SKILL_DIR>/scripts/leaderboard.mjs" --period all --sort totalTokens --html-out "<ARTIFACT_DIR>/scratch/model_leaderboard_widget.html"
   ```

   支持的命令行参数：
   - `--period <today|7d|30d|all>`：统计时间范围（默认 `all`）。
   - `--sort <metric>`：排行榜排序指标，可选：
     - `totalTokens`（总 Token，默认）
     - `turns`（请求轮次）
     - `outputTokens`（输出 Token）
     - `inputTokens`（净输入 Token）
     - `cacheHitRate`（缓存命中率）
     - `conversations`（参与对话数）
     - `toolCalls`（工具调用次数）
     - `avgTokensPerTurn`（单轮平均 Token）
   - `--csv-out <file>`：导出 UTF-8 BOM 格式的排行榜 CSV 文件。
   - `--html-out <file>`：生成紧凑型内联交互式排行榜组件（支持前端零延迟切换今日/7天/30天/全部及重排指标）。
   - `--format <md|json>`：标准输出格式（默认 `md`）。

2. **检查跨对话沙盒读取状态（Validation）**
   - 若输出包含 `[SANDBOX_LIMITED]`（标准沙盒仅能读取当前对话日志，跳过了其他历史对话），保持 `toolSummary` 一致，以 `BypassSandbox: true` 重新执行该命令以获取完整全局榜单。

3. **呈现排行榜结果**
   - 若生成了 `<ARTIFACT_DIR>/scratch/model_leaderboard_widget.html`，先用 `read_file` 读取其内容，再调用 `write_file` 保存至 `<ARTIFACT_DIR>/model_leaderboard.html`（配置 `ArtifactMetadata: { Summary: "Antigravity 模型使用排行榜交互组件", UserFacing: true, RequestFeedback: false }`），并在回复中内嵌：
     `<agent-embed src="file:///<ARTIFACT_DIR>/model_leaderboard.html"></agent-embed>`
   - 同时简要总结冠亚季军模型及缓存效率亮点（避免重复堆砌与嵌入卡片完全一致的冗长表格）。
