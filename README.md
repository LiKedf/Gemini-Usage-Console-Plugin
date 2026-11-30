# Antigravity Telemetry

> 面向 **Antigravity / VS Code** 的极简现代工程风多视图模型使用量与额度遥测控制台插件（Linear / Vercel / Raycast 美学）。

![Version](https://img.shields.io/badge/version-4.5.0-3B82F6?style=flat-square)
![Platform](https://img.shields.io/badge/IDE-Antigravity%20%7C%20VS%20Code-111113?style=flat-square)
![Charts](https://img.shields.io/badge/Charts-Apache%20ECharts-10B981?style=flat-square)
![Theme](https://img.shields.io/badge/Theme-Dark%20%26%20Light%20Adaptive-8B5CF6?style=flat-square)

---

## ✨ 核心特性

- **极简工程美学（Functional Minimalism）**：摒弃花哨特效，采用纯净暗石板灰（`#09090B` / `#111113`）与 `1px` 极细边框，原生适配 IDE 深色/浅色主题变量（`--vscode-editor-background`），所有数字强制开启等宽对齐（`tabular-nums`）。
- **毫秒级三视图无刷新切换**：顶部极简分段导航栏，支持点击或键盘 `Alt+1~3` / `Tab` 瞬时切换三大独立页面：
  1. **`Overview`（总览与多维图表）**：
     - 4 项核心 KPI 指标（总 Token 消耗、预估总费用、平均首字延迟 TTFT、缓存命中率）。
     - **极简环形图（Donut Chart）**：模型消耗与成本占比，悬停动态切换中心数值，点击扇区触发全局联动过滤。
     - **圆角堆叠柱状图（Stacked Bar Chart）**：支持 `今日 / 近7天 / 近30天 / 全量` 切换，内置周期均值虚线（`MarkLine`）、区间缩放（`DataZoom`）及顶部悬停实时拆分条。
     - **扁平化矩形树图（Flat Treemap）**：支持按「代码库目录」或「任务类型」查看消耗分布，支持点击下钻查看单文件明细与面包屑回溯。
     - **跨图表全局联动（Cross-Filtering）**：点击任意图表元素自动同步重绘所有图表与 KPI，并在顶部生成可关闭的筛选胶囊（支持 `Esc` 一键清除）。
  2. **`Quota & Billing`（额度剩余监控与预测）**：
     - **Hero 额度总览卡**：展示订阅计划、计费周期重置倒计时、三段式高精度进度条（已用 / 可用剩余 / 预留缓冲），支持一键切换 **美元金额（`$`）** 与 **Token 额度池**。
     - **智能消耗预测（AI Burn-Rate Projection）**：基于近 7 天日均消耗速率自动测算预计耗尽日期与周期预计结余。
     - **实时账户配额 & 模型梯队拆解**：同步展示 Antigravity 实时 Weekly / 5-Hour 账户限额，以及 Flagship 旗舰模型池与 Fast 轻量高速模型池独立配额。
     - **低额度预警滑块（5%–50%）**：当剩余额度低于设定阈值时，底部状态栏自动切换警告样式高亮提醒。
  3. **`Model Leaderboard`（模型明细排行）**：
     - **Top 3 领奖台（Podium）**：居中凸起的冠亚季军荣誉卡片（#1 暖金 / #2 冷银 / #3 古铜），内置占比微缩环形图与核心消耗指标。
     - **可排序明细排行榜**：支持按总 Token、总费用、调用次数、平均延迟、缓存命中率点击表头升降序排列，每行内置微型水平占比条（Inline Spark-bar）。
- **双生态完整兼容**：
  - **Antigravity 2.0 插件模式**：自动挂载左侧栏 `Customizations` 下方常驻「使用量控制台」入口（MCP App）、右侧 Sidecar 面板，并内置 `/quota-status`、`/usage-stats`、`/model-leaderboard` 三个快捷 Skill。
  - **标准 VS Code 扩展模式**：支持左侧 Activity Bar 图标、命令面板 `Antigravity: Open Model Telemetry`、快捷键 `Ctrl+Alt+T`（macOS `Cmd+Alt+T`）与底部状态栏实时联动（`✦ 142.8K tokens · 剩余额度 78%` + Markdown 悬浮卡片）。
- **零外部 CDN & 实用导出**：Apache ECharts 本地离线打包，打开即用；内置 **「+ 模拟请求」** 测试按钮，支持一键导出 `CSV` / `JSON` 或复制 **Markdown 汇总周报**到剪贴板。

---

## ⌨️ 键盘快捷键

| 快捷键 | 功能 |
| :--- | :--- |
| `Ctrl + Alt + T` / `Cmd + Alt + T` | 全局唤起模型遥测控制台（VS Code 扩展模式） |
| `Alt + 1` / `Alt + 2` / `Alt + 3` | 快速切换 `Overview` / `Quota & Billing` / `Model Leaderboard` |
| `Tab` / `Shift + Tab` | 循环切换三个主视图页面 |
| `1` / `2` / `3` | 切换统计时间范围（`今日` / `近7天` / `近30天`） |
| `Esc` | 一键清除所有跨图表联动筛选条件 |
| `R` | 立即刷新遥测数据与实时配额 |

---

## 📁 项目结构

```text
agy-usage-leaderboard/
├── package.json                  # VS Code / Antigravity 扩展清单与构建脚本
├── plugin.json                   # Antigravity 2.0 插件清单
├── mcp_config.json               # Antigravity 左侧栏全局 MCP App 入口配置
├── assets/
│   ├── radar-chip.svg            # Activity Bar 极简线性矢量图标
│   └── logo.svg                  # 插件 Logo
├── src/
│   ├── extension.ts              # 扩展主入口（状态栏剩余额度联动、主题自适应、Webview 通信）
│   ├── data/
│   │   └── telemetryService.ts   # 本地日志扫描、实时配额查询、消耗预测与仿真数据引擎
│   └── webview/
│       ├── dashboard.ts          # Webview HTML 装载与宿主桥接
│       ├── styles.css            # 极简现代工程美学样式表（深浅主题自适应）
│       └── client.ts             # 三视图路由、Apache ECharts 联动图表与键盘快捷键
├── mcp/
│   ├── server.mjs                # MCP App JSON-RPC 服务端
│   └── console_app.html          # 本地离线单文件前端产物（构建生成）
├── sidecars/usage_console/       # Antigravity 右侧 Sidecar 服务与配置
├── skills/                       # /quota-status、/usage-stats、/model-leaderboard 技能
├── lib/usage_core.mjs            # 底层 transcript 解析与 Language Server 配额查询
└── scripts/build_all.mjs         # esbuild 一键打包脚本
```

---

## 🚀 快速开始

### 环境要求

- **Node.js** `>= 20.0.0`（推荐 Node 22+）
- **Antigravity** 或 **VS Code** `>= 1.85.0`

### 1. 安装依赖与构建

```bash
git clone https://github.com/<your-username>/agy-usage-leaderboard.git
cd agy-usage-leaderboard
npm install
npm run build
```

构建完成后将生成：
- `out/extension.cjs`（VS Code / Antigravity 扩展入口）
- `out/telemetryService.mjs`（数据服务模块）
- `mcp/console_app.html`（离线单文件前端，含 ECharts）

### 2. 作为 Antigravity 插件使用

1. 将本项目路径添加到 Antigravity 全局插件配置 `~/.gemini/config/plugins.json`：
   ```json
   {
     "entries": [
       { "path": "/path/to/parent-dir-of-agy-usage-leaderboard" }
     ]
   }
   ```
2. **Windows 环境提示**：`mcp_config.json` 与 `sidecars/usage_console/sidecar.json` 中的 `command` 字段请确认指向你本机的 `node.exe` 绝对路径（例如 `C:\Program Files\nodejs\node.exe` 或 `node`）。
3. 重启或刷新 Antigravity 后，即可在左侧栏 `Customizations` 下方点击 **「使用量控制台」** 直接打开。

### 3. 作为 VS Code 扩展调试 / 打包 `.vsix`

- **本地调试**：在 VS Code / Antigravity 中打开本项目目录，按 `F5` 启动 Extension Development Host，使用 `Ctrl+Alt+T` 或点击底部状态栏 `✦ ... tokens · 剩余额度 XX%` 即可打开控制台。
- **打包分发**：
  ```bash
  npx @vscode/vsce package
  ```
  生成 `.vsix` 文件后，可通过 `code --install-extension agy-usage-leaderboard-4.5.0.vsix` 本地安装。

---

## 📊 数据源说明

- **真实数据优先**：自动扫描本地 Antigravity 会话日志（`brain/*/.system_generated/logs/transcript.jsonl`）并直连本地 Language Server 获取真实周/5小时账户配额。
- **无数据时开箱即用**：若当前机器尚无历史调用记录，内置仿真数据引擎会自动生成符合开发作息的示例数据集，点击右上角 **「+ 模拟请求」** 即可体验三视图实时联动效果。
- **100% 本地运行**：所有日志解析与统计均在本地完成，不向任何第三方服务器上报数据。

---

## 📄 License

MIT License
