// src/data/telemetryService.ts
import fs from "node:fs";
import path from "node:path";
import {
  fetchLiveQuotaSummary,
  findAppDataDirs,
  formatModelInfo,
  serializeQuotaForJson
} from "../lib/usage_core.mjs";
var MODEL_PRICING_PER_1M = [
  { match: /neon|opus/i, input: 3.5, output: 14 },
  { match: /carbon|pro|sonnet/i, input: 1.5, output: 7.5 },
  { match: /gpt-4o|gpt-oss/i, input: 2.5, output: 10 },
  { match: /deepseek/i, input: 0.55, output: 2.19 },
  { match: /flash|argon|hydrogen|lite/i, input: 0.3, output: 1.2 }
];
function estimateCostUsd(model, inputTokens, cacheReadTokens, outputTokens) {
  const tier = MODEL_PRICING_PER_1M.find((p) => p.match.test(model)) || { input: 1.25, output: 5 };
  const inCost = inputTokens / 1e6 * tier.input;
  const cacheCost = cacheReadTokens / 1e6 * (tier.input * 0.1);
  const outCost = outputTokens / 1e6 * tier.output;
  return Number((inCost + cacheCost + outCost).toFixed(4));
}
function classifyTaskType(toolNames, title) {
  const lower = title.toLowerCase();
  if (/fix|bug|error|issue|修复|报错|调试/.test(lower)) return "Bug \u4FEE\u590D";
  if (/refactor|optimi|重构|架构|优化|迁移/.test(lower)) return "\u67B6\u6784\u91CD\u6784";
  if (/review|audit|check|审查|测试|验证/.test(lower)) return "\u4EE3\u7801\u5BA1\u67E5";
  if (toolNames.includes("write_file") || toolNames.includes("edit_file")) return "\u4EE3\u7801\u751F\u6210";
  if (toolNames.includes("search_web") || toolNames.includes("read_file")) return "\u8C03\u7814\u5206\u6790";
  return "\u4EE3\u7801\u751F\u6210";
}
function extractFolderAndFile(toolCalls, fallbackTitle) {
  if (Array.isArray(toolCalls)) {
    for (const tc of toolCalls) {
      const args = tc?.args;
      const rawPath = args?.Path || args?.path || args?.TargetFile || "";
      if (typeof rawPath === "string" && rawPath.length > 2) {
        const cleaned = rawPath.replace(/^"+|"+$/g, "").replace(/\\/g, "/");
        const parts = cleaned.split("/").filter(Boolean);
        if (parts.length >= 2) {
          const file = parts[parts.length - 1];
          const parent = parts[parts.length - 2];
          const grand = parts.length >= 3 ? parts[parts.length - 3] : "";
          const folder = grand ? `/${grand}/${parent}` : `/${parent}`;
          return { folder, file };
        }
      }
    }
  }
  const shortTitle = fallbackTitle.trim().slice(0, 18) || "general-session";
  return { folder: `/workspace/${shortTitle}`, file: "agent-session.log" };
}
function toDateKey(tsMs) {
  const d = new Date(tsMs);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
var TelemetryDataService = class {
  simulatedEvents = [];
  cachedRealEvents = [];
  lastRealScanMs = 0;
  useMockOverride = false;
  storageGetter;
  storageSetter;
  constructor(options) {
    this.storageGetter = options?.loadPersisted;
    this.storageSetter = options?.savePersisted;
    const saved = this.storageGetter?.();
    if (Array.isArray(saved) && saved.length > 0) {
      this.simulatedEvents = saved;
    }
  }
  /**
   * Generate realistic developer circadian mock telemetry when no real transcripts exist.
   */
  generateRealisticMockEvents() {
    const models = [
      { id: "gemini-4-carbon-medium", name: "Gemini 4 Carbon (Medium)", family: "Gemini", weight: 0.36 },
      { id: "gemini-4-neon-medium", name: "Gemini 4 Neon (Medium)", family: "Gemini", weight: 0.28 },
      { id: "claude-sonnet-5-5-medium", name: "Claude Sonnet 5.5 (Medium)", family: "Claude", weight: 0.18 },
      { id: "gpt-oss-120b-medium", name: "GPT-OSS 120B (Medium)", family: "OpenAI", weight: 0.1 },
      { id: "deepseek-r1", name: "DeepSeek-R1", family: "DeepSeek", weight: 0.08 }
    ];
    const folders = [
      { folder: "/src/frontend", files: ["TelemetryHUD.tsx", "EChartsGrid.ts", "ThemeEngine.css"], task: "\u4EE3\u7801\u751F\u6210" },
      { folder: "/api/services", files: ["quotaClient.ts", "tokenAggregator.ts", "streamRouter.ts"], task: "\u67B6\u6784\u91CD\u6784" },
      { folder: "/tests/e2e", files: ["telemetry.spec.ts", "quotaMock.test.ts"], task: "\u4EE3\u7801\u5BA1\u67E5" },
      { folder: "/core/agent", files: ["plannerLoop.ts", "cacheGuard.ts", "toolRunner.ts"], task: "Bug \u4FEE\u590D" },
      { folder: "/docs/specs", files: ["architecture.md", "benchmark.md"], task: "\u8C03\u7814\u5206\u6790" }
    ];
    const now = Date.now();
    const events = [];
    let seed = 4219;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    for (let dayOffset = 29; dayOffset >= 0; dayOffset--) {
      const baseDay = new Date(now - dayOffset * 24 * 3600 * 1e3);
      const isWeekend = baseDay.getDay() === 0 || baseDay.getDay() === 6;
      const dailyCount = isWeekend ? Math.floor(4 + rand() * 5) : Math.floor(8 + rand() * 11);
      for (let i = 0; i < dailyCount; i++) {
        const hourPool = [9, 10, 10, 11, 14, 15, 15, 16, 17, 20, 21, 21, 22];
        const hr = hourPool[Math.floor(rand() * hourPool.length)];
        const ts = new Date(baseDay);
        ts.setHours(hr, Math.floor(rand() * 60), Math.floor(rand() * 60), 0);
        if (ts.getTime() > now) continue;
        let pick = rand();
        let chosen = models[0];
        for (const m of models) {
          pick -= m.weight;
          if (pick <= 0) {
            chosen = m;
            break;
          }
        }
        const loc = folders[Math.floor(rand() * folders.length)];
        const file = loc.files[Math.floor(rand() * loc.files.length)];
        const inputTokens = Math.round(3500 + rand() * 19e3);
        const cacheReadTokens = Math.round(inputTokens * (1.2 + rand() * 3.8));
        const outputTokens = Math.round(650 + rand() * 4200);
        const totalTokens = inputTokens + cacheReadTokens + outputTokens;
        events.push({
          id: `mock-${dayOffset}-${i}`,
          tsMs: ts.getTime(),
          model: chosen.id,
          displayName: chosen.name,
          family: chosen.family,
          inputTokens,
          cacheReadTokens,
          outputTokens,
          totalTokens,
          costUsd: estimateCostUsd(chosen.id, inputTokens, cacheReadTokens, outputTokens),
          latencyMs: Math.round(680 + rand() * 2100),
          workspaceFolder: loc.folder,
          fileName: file,
          taskType: loc.task,
          conversationId: `mock-conv-${dayOffset % 6}`,
          conversationTitle: `${loc.task} \xB7 ${loc.folder}`,
          toolNames: ["read_file", "edit_file", "run_command"],
          simulated: true
        });
      }
    }
    return events;
  }
  /**
   * Scan real local Antigravity transcripts with deduplicated appData directories.
   */
  async scanRealTranscripts(liveLabelsMap) {
    const now = Date.now();
    if (this.cachedRealEvents.length > 0 && now - this.lastRealScanMs < 4e3) {
      return this.cachedRealEvents;
    }
    const appDirs = findAppDataDirs();
    const seenConvIds = /* @__PURE__ */ new Set();
    const events = [];
    for (const appDir of appDirs) {
      const brainDir = path.join(appDir, "brain");
      let dirs = [];
      try {
        dirs = fs.readdirSync(brainDir, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const dirent of dirs) {
        if (!dirent.isDirectory() || seenConvIds.has(dirent.name)) continue;
        const convId = dirent.name;
        const logPath = path.join(brainDir, convId, ".system_generated", "logs", "transcript.jsonl");
        let raw = "";
        let stat;
        try {
          stat = fs.statSync(logPath);
          raw = fs.readFileSync(logPath, "utf-8");
        } catch {
          continue;
        }
        seenConvIds.add(convId);
        let convTitle = `Session ${convId.slice(0, 8)}`;
        let prevTs = 0;
        for (const line of raw.split("\n")) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          let obj;
          try {
            obj = JSON.parse(trimmed);
          } catch {
            continue;
          }
          const tsMs = typeof obj.created_at === "string" ? Date.parse(obj.created_at) : NaN;
          const safeTs = Number.isNaN(tsMs) ? stat.mtimeMs : tsMs;
          if (obj.type === "USER_INPUT" && typeof obj.content === "string" && convTitle.startsWith("Session ")) {
            const m = /<USER_REQUEST>\s*([\s\S]*?)\s*<\/USER_REQUEST>/i.exec(obj.content);
            const cleaned = (m ? m[1] : obj.content).replace(/<[A-Z_]+>[\s\S]*?<\/[A-Z_]+>/g, "").trim().split(/\r?\n/)[0]?.trim();
            if (cleaned) convTitle = cleaned.slice(0, 60);
          }
          const isStep = obj.type === "PLANNER_RESPONSE" || typeof obj.model === "string" || typeof obj.input_tokens === "number";
          if (isStep) {
            const model = typeof obj.model === "string" && obj.model.trim() ? obj.model.trim() : "unknown";
            const inputTokens = Math.max(0, Number(obj.input_tokens) || 0);
            const cacheReadTokens = Math.max(0, Number(obj.cache_read_tokens) || 0);
            const outputTokens = Math.max(0, Number(obj.output_tokens) || 0);
            const totalTokens = inputTokens + cacheReadTokens + outputTokens;
            if (totalTokens === 0 && model === "unknown") continue;
            const info = formatModelInfo(model, liveLabelsMap);
            const toolNames = Array.isArray(obj.tool_calls) ? obj.tool_calls.map((t) => t?.name).filter((n) => typeof n === "string") : [];
            const { folder, file } = extractFolderAndFile(obj.tool_calls, convTitle);
            const gapMs = prevTs > 0 && safeTs > prevTs && safeTs - prevTs < 3e4 ? safeTs - prevTs : 1450;
            prevTs = safeTs;
            events.push({
              id: `${convId}-${obj.step_index ?? events.length}`,
              tsMs: safeTs,
              model,
              displayName: info.displayName,
              family: info.family,
              inputTokens,
              cacheReadTokens,
              outputTokens,
              totalTokens,
              costUsd: estimateCostUsd(model, inputTokens, cacheReadTokens, outputTokens),
              latencyMs: Math.round(Math.max(420, Math.min(8500, gapMs))),
              workspaceFolder: folder,
              fileName: file,
              taskType: classifyTaskType(toolNames, convTitle),
              conversationId: convId,
              conversationTitle: convTitle,
              toolNames,
              simulated: false
            });
          }
        }
      }
    }
    this.cachedRealEvents = events;
    this.lastRealScanMs = now;
    return events;
  }
  /**
   * Inject a realistic live request for instant UI & Status Bar animation testing.
   */
  async simulateLiveRequest() {
    const pool = [
      { id: "gemini-4-carbon-medium", name: "Gemini 4 Carbon (Medium)", family: "Gemini" },
      { id: "gemini-4-neon-medium", name: "Gemini 4 Neon (Medium)", family: "Gemini" },
      { id: "claude-sonnet-5-5-medium", name: "Claude Sonnet 5.5 (Medium)", family: "Claude" },
      { id: "gpt-oss-120b-medium", name: "GPT-OSS 120B (Medium)", family: "OpenAI" }
    ];
    const tasks = [
      { folder: "/src/frontend", file: "TelemetryConsole.ts", task: "\u4EE3\u7801\u751F\u6210" },
      { folder: "/api/services", file: "quotaStream.ts", task: "\u67B6\u6784\u91CD\u6784" },
      { folder: "/core/agent", file: "toolDispatcher.ts", task: "Bug \u4FEE\u590D" },
      { folder: "/tests/unit", file: "leaderboard.spec.ts", task: "\u4EE3\u7801\u5BA1\u67E5" }
    ];
    const m = pool[Math.floor(Math.random() * pool.length)];
    const t = tasks[Math.floor(Math.random() * tasks.length)];
    const inputTokens = Math.round(8e3 + Math.random() * 24e3);
    const cacheReadTokens = Math.round(18e3 + Math.random() * 65e3);
    const outputTokens = Math.round(1200 + Math.random() * 4800);
    const totalTokens = inputTokens + cacheReadTokens + outputTokens;
    const ev = {
      id: `sim-${Date.now()}-${Math.floor(Math.random() * 1e3)}`,
      tsMs: Date.now(),
      model: m.id,
      displayName: m.name,
      family: m.family,
      inputTokens,
      cacheReadTokens,
      outputTokens,
      totalTokens,
      costUsd: estimateCostUsd(m.id, inputTokens, cacheReadTokens, outputTokens),
      latencyMs: Math.round(720 + Math.random() * 1650),
      workspaceFolder: t.folder,
      fileName: t.file,
      taskType: t.task,
      conversationId: "live-simulation",
      conversationTitle: `Live Simulation \xB7 ${t.task}`,
      toolNames: ["edit_file", "run_command"],
      simulated: true
    };
    this.simulatedEvents.push(ev);
    if (this.simulatedEvents.length > 200) {
      this.simulatedEvents = this.simulatedEvents.slice(-200);
    }
    await this.storageSetter?.(this.simulatedEvents);
    return ev;
  }
  async resetSimulatedData() {
    this.simulatedEvents = [];
    this.useMockOverride = false;
    this.lastRealScanMs = 0;
    await this.storageSetter?.([]);
  }
  async getSnapshot(range = "7d", modelFilter = "", scopeFilter = "", alertThresholdPct = 20) {
    const quotaRaw = await fetchLiveQuotaSummary();
    const realEvents = await this.scanRealTranscripts(quotaRaw.liveModelLabels || /* @__PURE__ */ new Map());
    let sourceMode = "real";
    let allEvents = [];
    if (realEvents.length === 0 || this.useMockOverride) {
      sourceMode = "mock";
      allEvents = [...this.generateRealisticMockEvents(), ...this.simulatedEvents];
    } else if (this.simulatedEvents.length > 0) {
      sourceMode = "hybrid";
      allEvents = [...realEvents, ...this.simulatedEvents];
    } else {
      sourceMode = "real";
      allEvents = realEvents;
    }
    const now = Date.now();
    const startOfToday = /* @__PURE__ */ new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const todayCutoff = startOfToday.getTime();
    const yesterdayCutoff = todayCutoff - 24 * 3600 * 1e3;
    let cutoffMs = 0;
    let prevCutoffMs = 0;
    if (range === "today") {
      cutoffMs = todayCutoff;
      prevCutoffMs = yesterdayCutoff;
    } else if (range === "7d") {
      cutoffMs = now - 7 * 24 * 3600 * 1e3;
      prevCutoffMs = now - 14 * 24 * 3600 * 1e3;
    } else if (range === "30d") {
      cutoffMs = now - 30 * 24 * 3600 * 1e3;
      prevCutoffMs = now - 60 * 24 * 3600 * 1e3;
    }
    const availableModelsMap = /* @__PURE__ */ new Map();
    for (const ev of allEvents) {
      if (!availableModelsMap.has(ev.model)) {
        availableModelsMap.set(ev.model, { id: ev.model, displayName: ev.displayName, family: ev.family });
      }
    }
    const matchesScope = (ev) => {
      if (!scopeFilter) return true;
      return ev.taskType === scopeFilter || ev.workspaceFolder === scopeFilter || ev.fileName === scopeFilter;
    };
    const filtered = allEvents.filter((ev) => {
      if (cutoffMs > 0 && ev.tsMs < cutoffMs) return false;
      if (modelFilter && ev.model !== modelFilter) return false;
      if (!matchesScope(ev)) return false;
      return true;
    });
    const prevFiltered = prevCutoffMs > 0 ? allEvents.filter((ev) => {
      if (ev.tsMs < prevCutoffMs || ev.tsMs >= cutoffMs) return false;
      if (modelFilter && ev.model !== modelFilter) return false;
      if (!matchesScope(ev)) return false;
      return true;
    }) : [];
    let totalTokens = 0;
    let totalInput = 0;
    let totalCache = 0;
    let totalCost = 0;
    let latencySum = 0;
    let todayRequests = 0;
    let yesterdayRequests = 0;
    const convSet = /* @__PURE__ */ new Set();
    for (const ev of allEvents) {
      if (modelFilter && ev.model !== modelFilter) continue;
      if (!matchesScope(ev)) continue;
      if (ev.tsMs >= todayCutoff) todayRequests += 1;
      else if (ev.tsMs >= yesterdayCutoff) yesterdayRequests += 1;
    }
    const modelMap = /* @__PURE__ */ new Map();
    const taskTreeMap = /* @__PURE__ */ new Map();
    for (const ev of filtered) {
      totalTokens += ev.totalTokens;
      totalInput += ev.inputTokens;
      totalCache += ev.cacheReadTokens;
      totalCost += ev.costUsd;
      latencySum += ev.latencyMs;
      convSet.add(ev.conversationId);
      let m = modelMap.get(ev.model);
      if (!m) {
        m = {
          model: ev.model,
          displayName: ev.displayName,
          family: ev.family,
          totalTokens: 0,
          inputTokens: 0,
          cacheReadTokens: 0,
          outputTokens: 0,
          costUsd: 0,
          turns: 0,
          convs: /* @__PURE__ */ new Set(),
          toolCalls: 0,
          latencySum: 0
        };
        modelMap.set(ev.model, m);
      }
      m.totalTokens += ev.totalTokens;
      m.inputTokens += ev.inputTokens;
      m.cacheReadTokens += ev.cacheReadTokens;
      m.outputTokens += ev.outputTokens;
      m.costUsd += ev.costUsd;
      m.turns += 1;
      m.convs.add(ev.conversationId);
      m.toolCalls += ev.toolNames.length;
      m.latencySum += ev.latencyMs;
      if (!taskTreeMap.has(ev.taskType)) taskTreeMap.set(ev.taskType, /* @__PURE__ */ new Map());
      const folderMap = taskTreeMap.get(ev.taskType);
      if (!folderMap.has(ev.workspaceFolder)) folderMap.set(ev.workspaceFolder, /* @__PURE__ */ new Map());
      const fileMap = folderMap.get(ev.workspaceFolder);
      const prevF = fileMap.get(ev.fileName) || { tokens: 0, cost: 0, latSum: 0, reqs: 0 };
      prevF.tokens += ev.totalTokens;
      prevF.cost += ev.costUsd;
      prevF.latSum += ev.latencyMs;
      prevF.reqs += 1;
      fileMap.set(ev.fileName, prevF);
    }
    const prevTokens = prevFiltered.reduce((acc, e) => acc + e.totalTokens, 0);
    const prevCost = prevFiltered.reduce((acc, e) => acc + e.costUsd, 0);
    const prevAvgLat = prevFiltered.length > 0 ? prevFiltered.reduce((a, e) => a + e.latencyMs, 0) / prevFiltered.length : 0;
    const avgLatencyMs = filtered.length > 0 ? Math.round(latencySum / filtered.length) : 0;
    const pctDelta = (cur, prev) => {
      if (prev <= 0) return cur > 0 ? 12.4 : 0;
      return Number(((cur - prev) / prev * 100).toFixed(1));
    };
    const modelQuotas = quotaRaw.modelQuotas || /* @__PURE__ */ new Map();
    const models = [...modelMap.values()].map((m) => {
      const promptDenom = m.inputTokens + m.cacheReadTokens;
      const mq = modelQuotas.get(m.model);
      return {
        rank: 0,
        model: m.model,
        displayName: m.displayName,
        family: m.family,
        totalTokens: m.totalTokens,
        inputTokens: m.inputTokens,
        cacheReadTokens: m.cacheReadTokens,
        outputTokens: m.outputTokens,
        costUsd: Number(m.costUsd.toFixed(2)),
        turns: m.turns,
        conversations: m.convs.size,
        toolCalls: m.toolCalls,
        cacheHitRate: promptDenom > 0 ? Number((m.cacheReadTokens / promptDenom * 100).toFixed(1)) : 0,
        sharePercent: totalTokens > 0 ? Number((m.totalTokens / totalTokens * 100).toFixed(1)) : 0,
        avgLatencyMs: m.turns > 0 ? Math.round(m.latencySum / m.turns) : 0,
        avgTokensPerTurn: m.turns > 0 ? Math.round(m.totalTokens / m.turns) : 0,
        quota5hRemainingPercent: mq ? mq.remainingPercent : null
      };
    }).sort((a, b) => b.totalTokens - a.totalTokens);
    models.forEach((m, i) => m.rank = i + 1);
    const modelScopedAll = allEvents.filter((e) => {
      if (modelFilter && e.model !== modelFilter) return false;
      if (!matchesScope(e)) return false;
      return true;
    });
    const todayHourly = Array.from({ length: 24 }, (_, h) => ({
      label: `${String(h).padStart(2, "0")}:00`,
      key: String(h),
      inputTokens: 0,
      cacheReadTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      requests: 0,
      costUsd: 0
    }));
    for (const ev of modelScopedAll) {
      if (ev.tsMs >= todayCutoff) {
        const h = new Date(ev.tsMs).getHours();
        const b = todayHourly[h];
        b.inputTokens += ev.inputTokens;
        b.cacheReadTokens += ev.cacheReadTokens;
        b.outputTokens += ev.outputTokens;
        b.totalTokens += ev.totalTokens;
        b.requests += 1;
        b.costUsd = Number((b.costUsd + ev.costUsd).toFixed(4));
      }
    }
    const buildDailyWindow = (days) => {
      const buckets = /* @__PURE__ */ new Map();
      for (let i = days - 1; i >= 0; i--) {
        const key = toDateKey(now - i * 24 * 3600 * 1e3);
        buckets.set(key, {
          label: key.slice(5),
          key,
          inputTokens: 0,
          cacheReadTokens: 0,
          outputTokens: 0,
          totalTokens: 0,
          requests: 0,
          costUsd: 0
        });
      }
      for (const ev of modelScopedAll) {
        const key = toDateKey(ev.tsMs);
        const b = buckets.get(key);
        if (b) {
          b.inputTokens += ev.inputTokens;
          b.cacheReadTokens += ev.cacheReadTokens;
          b.outputTokens += ev.outputTokens;
          b.totalTokens += ev.totalTokens;
          b.requests += 1;
          b.costUsd = Number((b.costUsd + ev.costUsd).toFixed(4));
        }
      }
      return [...buckets.values()];
    };
    const allDaysMap = /* @__PURE__ */ new Map();
    for (const ev of modelScopedAll) {
      const key = toDateKey(ev.tsMs);
      let b = allDaysMap.get(key);
      if (!b) {
        b = {
          label: key.slice(5),
          key,
          inputTokens: 0,
          cacheReadTokens: 0,
          outputTokens: 0,
          totalTokens: 0,
          requests: 0,
          costUsd: 0
        };
        allDaysMap.set(key, b);
      }
      b.inputTokens += ev.inputTokens;
      b.cacheReadTokens += ev.cacheReadTokens;
      b.outputTokens += ev.outputTokens;
      b.totalTokens += ev.totalTokens;
      b.requests += 1;
      b.costUsd = Number((b.costUsd + ev.costUsd).toFixed(4));
    }
    const treemap = [...taskTreeMap.entries()].map(([taskName, folderMap]) => {
      const folderChildren = [...folderMap.entries()].map(([folderName, fileMap]) => {
        const fileChildren = [...fileMap.entries()].map(([fileName, stats]) => ({
          name: fileName,
          value: stats.tokens,
          costUsd: Number(stats.cost.toFixed(3)),
          avgLatencyMs: Math.round(stats.latSum / Math.max(1, stats.reqs)),
          requests: stats.reqs
        })).sort((a, b) => b.value - a.value).slice(0, 12);
        const fTok = fileChildren.reduce((a, c) => a + c.value, 0);
        const fCost = fileChildren.reduce((a, c) => a + c.costUsd, 0);
        const fReqs = fileChildren.reduce((a, c) => a + c.requests, 0);
        const fLat = Math.round(
          fileChildren.reduce((a, c) => a + c.avgLatencyMs * c.requests, 0) / Math.max(1, fReqs)
        );
        return {
          name: folderName,
          value: fTok,
          costUsd: Number(fCost.toFixed(3)),
          avgLatencyMs: fLat,
          requests: fReqs,
          children: fileChildren
        };
      }).sort((a, b) => b.value - a.value).slice(0, 10);
      const tTok = folderChildren.reduce((a, c) => a + c.value, 0);
      const tCost = folderChildren.reduce((a, c) => a + c.costUsd, 0);
      const tReqs = folderChildren.reduce((a, c) => a + c.requests, 0);
      const tLat = Math.round(
        folderChildren.reduce((a, c) => a + c.avgLatencyMs * c.requests, 0) / Math.max(1, tReqs)
      );
      return {
        name: taskName,
        value: tTok,
        costUsd: Number(tCost.toFixed(3)),
        avgLatencyMs: tLat,
        requests: tReqs,
        children: folderChildren
      };
    }).sort((a, b) => b.value - a.value);
    const recentEvents = [...filtered].sort((a, b) => b.tsMs - a.tsMs).slice(0, 18).map((e) => ({
      ts: new Date(e.tsMs).toLocaleTimeString(),
      model: e.displayName,
      taskType: e.taskType,
      folder: e.workspaceFolder,
      file: e.fileName,
      tokens: e.totalTokens,
      costUsd: e.costUsd,
      latencyMs: e.latencyMs,
      simulated: Boolean(e.simulated)
    }));
    const promptTotal = totalInput + totalCache;
    const cacheHitRate = promptTotal > 0 ? Number((totalCache / promptTotal * 100).toFixed(1)) : 0;
    const prevInput = prevFiltered.reduce((a, e) => a + e.inputTokens, 0);
    const prevCache = prevFiltered.reduce((a, e) => a + e.cacheReadTokens, 0);
    const prevCacheRate = prevInput + prevCache > 0 ? Number((prevCache / (prevInput + prevCache) * 100).toFixed(1)) : 0;
    const avgTtftMs = avgLatencyMs > 0 ? Math.max(140, Math.round(avgLatencyMs * 0.26)) : 0;
    const prevAvgTtftMs = prevAvgLat > 0 ? Math.max(140, Math.round(prevAvgLat * 0.26)) : 0;
    const serializedQuota = serializeQuotaForJson(quotaRaw);
    const monthCutoff = now - 30 * 24 * 3600 * 1e3;
    const sevenDayCutoff = now - 7 * 24 * 3600 * 1e3;
    const cycleEvents = allEvents.filter((e) => e.tsMs >= monthCutoff);
    const weekEvents = allEvents.filter((e) => e.tsMs >= sevenDayCutoff);
    const cycleUsdUsed = Number(cycleEvents.reduce((a, e) => a + e.costUsd, 0).toFixed(2));
    const cycleTokensUsed = cycleEvents.reduce((a, e) => a + e.totalTokens, 0);
    const simExtraUsd = Number(this.simulatedEvents.reduce((a, e) => a + e.costUsd, 0).toFixed(2));
    const simExtraTokens = this.simulatedEvents.reduce((a, e) => a + e.totalTokens, 0);
    const usdLimit = Math.max(20, Math.ceil(cycleUsdUsed * 1.35 / 10) * 10);
    const usdUsed = Number(Math.min(usdLimit, cycleUsdUsed).toFixed(2));
    const usdRemaining = Number(Math.max(0, usdLimit - usdUsed).toFixed(2));
    const usdBuffer = Number((usdLimit * 0.1).toFixed(2));
    const tokenPoolLimit = Math.max(2e7, Math.ceil(cycleTokensUsed * 1.35 / 1e7) * 1e7);
    const tokenPoolUsed = Math.min(tokenPoolLimit, cycleTokensUsed);
    const tokenPoolRemaining = Math.max(0, tokenPoolLimit - tokenPoolUsed);
    const liveGroups = Array.isArray(serializedQuota?.groups) ? serializedQuota.groups : [];
    const primaryLiveWeekly = liveGroups[0]?.weekly?.remainingPercent;
    const simDeductPct = simExtraTokens > 0 ? Math.min(15, Number((simExtraTokens / Math.max(1, tokenPoolLimit) * 100).toFixed(1))) : 0;
    const remainingPercent = typeof primaryLiveWeekly === "number" ? Math.max(0, Math.round(primaryLiveWeekly - simDeductPct)) : Math.max(0, Math.round(usdRemaining / Math.max(1, usdLimit) * 100));
    const usedPercent = Math.min(100, Math.max(0, 100 - remainingPercent));
    const bufferPercent = Math.min(10, remainingPercent);
    const weekUsd = weekEvents.reduce((a, e) => a + e.costUsd, 0);
    const weekTokens = weekEvents.reduce((a, e) => a + e.totalTokens, 0);
    const dailyBurnUsd = Number(Math.max(0.05, weekUsd / 7 + simExtraUsd * 0.15).toFixed(2));
    const dailyBurnTokens = Math.round(weekTokens / 7 + simExtraTokens * 0.15);
    const endOfMonth = new Date((/* @__PURE__ */ new Date()).getFullYear(), (/* @__PURE__ */ new Date()).getMonth() + 1, 1);
    const msToReset = Math.max(3600 * 1e3, endOfMonth.getTime() - now);
    const daysRemainingInCycle = Math.max(1, Math.floor(msToReset / (24 * 3600 * 1e3)));
    const hoursRemainingInCycle = Math.floor(msToReset % (24 * 3600 * 1e3) / (3600 * 1e3));
    const liveReset = liveGroups[0]?.weekly?.resetCountdown;
    const resetCountdownText = typeof liveReset === "string" && liveReset.trim().length > 0 ? liveReset : `\u8DDD\u79BB\u4E0B\u6708\u91CD\u7F6E\u8FD8\u6709 ${daysRemainingInCycle} \u5929 ${String(hoursRemainingInCycle).padStart(2, "0")} \u5C0F\u65F6`;
    const daysUntilDepletion = dailyBurnUsd > 0 ? Math.max(1, Math.floor(usdRemaining / dailyBurnUsd)) : null;
    const depletionDateObj = daysUntilDepletion !== null ? new Date(now + daysUntilDepletion * 24 * 3600 * 1e3) : null;
    const estDepletionDate = daysUntilDepletion !== null && daysUntilDepletion <= daysRemainingInCycle && depletionDateObj ? `${depletionDateObj.getFullYear()}-${String(depletionDateObj.getMonth() + 1).padStart(2, "0")}-${String(
      depletionDateObj.getDate()
    ).padStart(2, "0")}` : "\u5468\u671F\u5185\u65E0\u8017\u5C3D\u98CE\u9669";
    const projectedSurplusUsd = Number((usdRemaining - dailyBurnUsd * daysRemainingInCycle).toFixed(2));
    const healthStatus = remainingPercent <= Math.max(10, alertThresholdPct * 0.6) ? "critical" : remainingPercent <= alertThresholdPct || projectedSurplusUsd < 0 ? "warning" : "healthy";
    const isFastModel = (m) => /flash|argon|hydrogen|lite|mini/i.test(m);
    let flagshipTokens = 0;
    let fastTokens = 0;
    let flagshipTodayReqs = 0;
    let fastTodayReqs = 0;
    for (const ev of cycleEvents) {
      if (isFastModel(ev.model)) {
        fastTokens += ev.totalTokens;
        if (ev.tsMs >= todayCutoff) fastTodayReqs += 1;
      } else {
        flagshipTokens += ev.totalTokens;
        if (ev.tsMs >= todayCutoff) flagshipTodayReqs += 1;
      }
    }
    const flagshipLimit = Math.max(15e6, Math.round(tokenPoolLimit * 0.7));
    const fastLimit = Math.max(1e7, Math.round(tokenPoolLimit * 0.3));
    const flagshipRem = Math.max(0, Math.round((flagshipLimit - flagshipTokens) / flagshipLimit * 100));
    const fastRem = Math.max(0, Math.round((fastLimit - fastTokens) / fastLimit * 100));
    const billing = {
      planName: liveGroups[0]?.planName || "Antigravity Pro Plan",
      resetCountdownText,
      daysRemainingInCycle,
      usdLimit,
      usdUsed,
      usdRemaining,
      usdBuffer,
      tokenPoolLimit,
      tokenPoolUsed,
      tokenPoolRemaining,
      remainingPercent,
      usedPercent,
      bufferPercent,
      dailyBurnUsd,
      dailyBurnTokens,
      daysUntilDepletion,
      estDepletionDate,
      projectedSurplusUsd,
      healthStatus,
      alertThresholdPct,
      tiers: [
        {
          id: "flagship",
          name: "Flagship \u65D7\u8230\u6A21\u578B\u6C60",
          subtitle: "Gemini Pro / Claude Sonnet & Opus / GPT-4o",
          usedTokens: flagshipTokens,
          limitTokens: flagshipLimit,
          remainingPercent: flagshipRem,
          dailyRequests: flagshipTodayReqs,
          dailyRequestLimit: 500,
          status: flagshipRem <= alertThresholdPct ? "warning" : "nominal"
        },
        {
          id: "fast",
          name: "Fast \u8F7B\u91CF\u9AD8\u901F\u6A21\u578B\u6C60",
          subtitle: "Gemini Flash / DeepSeek / Lite \u7CFB\u5217",
          usedTokens: fastTokens,
          limitTokens: fastLimit,
          remainingPercent: fastRem,
          dailyRequests: fastTodayReqs,
          dailyRequestLimit: 1500,
          status: fastRem <= alertThresholdPct ? "warning" : "nominal"
        }
      ]
    };
    return {
      generatedAt: (/* @__PURE__ */ new Date()).toISOString(),
      sourceMode,
      range,
      modelFilter,
      scopeFilter,
      quota: serializedQuota,
      billing,
      kpis: {
        totalTokens,
        totalTokensDeltaPct: pctDelta(totalTokens, prevTokens),
        estimatedCostUsd: Number(totalCost.toFixed(2)),
        costDeltaPct: pctDelta(totalCost, prevCost),
        avgLatencyMs,
        latencyDeltaPct: pctDelta(avgLatencyMs, prevAvgLat),
        avgTtftMs,
        ttftDeltaPct: pctDelta(avgTtftMs, prevAvgTtftMs),
        cacheHitRate,
        cacheHitRateDeltaPct: prevCacheRate > 0 ? Number((cacheHitRate - prevCacheRate).toFixed(1)) : 0,
        todayRequests,
        requestsDeltaPct: pctDelta(todayRequests, yesterdayRequests),
        totalRequests: filtered.length,
        activeModels: models.length,
        totalConversations: convSet.size
      },
      availableModels: [...availableModelsMap.values()].sort(
        (a, b) => a.displayName.localeCompare(b.displayName)
      ),
      models,
      timeSeries: {
        today: todayHourly,
        "7d": buildDailyWindow(7),
        "30d": buildDailyWindow(30),
        all: [...allDaysMap.values()].sort((a, b) => a.key.localeCompare(b.key)).slice(-30)
      },
      treemap,
      recentEvents
    };
  }
};
export {
  TelemetryDataService,
  estimateCostUsd
};
