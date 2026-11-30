---
name: quota-status
description: >-
  Check live Antigravity model quota and rate limits — Weekly Limit Remaining and Five Hour Limit
  Remaining across Gemini Models and Claude/GPT models, exact refresh countdowns, and subscription
  plan status. Use when the user asks about remaining quota, weekly limits, 5-hour limits, rate
  limit reset times, or invokes /quota-status.
---

# Antigravity 实时配额与限额剩余查看 (`quota-status`)

通过零依赖脚本 [check_quota.mjs](./scripts/check_quota.mjs) 实时向本地 Antigravity Language Server 查询账户订阅等级及各模型组（**Gemini Models**、**Claude and GPT models**）的 **Weekly Limit Remaining（周限额剩余）** 与 **Five Hour Limit Remaining（5 小时限额剩余）**，并生成与原生设置页一致的圆环进度交互卡片。

## 执行步骤

1. **运行实时配额查询脚本（标准沙盒内即可直接完成，无需 BypassSandbox）**
   使用当前 `SKILL.md` 所在目录的完整脚本绝对路径执行：

   ```powershell
   node --no-warnings "<SKILL_DIR>/scripts/check_quota.mjs" --html-out "<ARTIFACT_DIR>/scratch/quota_status_widget.html"
   ```

   可选参数：
   - `--format <md|json>`：标准输出格式（默认 `md`）。
   - `--html-out <file>`：生成紧凑型内联圆环进度组件 HTML（`<= 340px` 高，适配明暗双主题）。

2. **内嵌展示圆环进度卡片**
   - 使用 `read_file` 读取 `<ARTIFACT_DIR>/scratch/quota_status_widget.html`。
   - 调用 `write_file` 将其写入 `<ARTIFACT_DIR>/quota_status.html`（传入 `ArtifactMetadata: { Summary: "Antigravity 模型周限额与5小时限额实时进度卡", UserFacing: true, RequestFeedback: false }`）。
   - 在回复中内嵌渲染：
     `<agent-embed src="file:///<ARTIFACT_DIR>/quota_status.html"></agent-embed>`
   - 同时简要提醒接近耗尽的限额窗口及刷新倒计时。
