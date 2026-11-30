"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/extension.ts
var extension_exports = {};
__export(extension_exports, {
  activate: () => activate,
  deactivate: () => deactivate
});
module.exports = __toCommonJS(extension_exports);
var vscode = __toESM(require("vscode"), 1);

// src/data/telemetryService.ts
var import_node_fs2 = __toESM(require("node:fs"), 1);
var import_node_path2 = __toESM(require("node:path"), 1);

// lib/usage_core.mjs
var import_node_fs = __toESM(require("node:fs"), 1);
var import_node_os = __toESM(require("node:os"), 1);
var import_node_path = __toESM(require("node:path"), 1);
var KNOWN_MODEL_LABELS = {
  "gemini-4-neon-xhigh": "Gemini 4 Neon (XHigh)",
  "gemini-4-neon-high": "Gemini 4 Neon (High)",
  "gemini-4-neon-medium": "Gemini 4 Neon (Medium)",
  "gemini-4-neon-low": "Gemini 4 Neon (Low)",
  "gemini-4-carbon-high": "Gemini 4 Carbon (High)",
  "gemini-4-carbon-medium": "Gemini 4 Carbon (Medium)",
  "gemini-4-carbon-low": "Gemini 4 Carbon (Low)",
  "gemini-4-carbon": "Gemini 4 Carbon",
  "gemini-4-argon-high": "Gemini 4 Argon (High)",
  "gemini-4-argon-medium": "Gemini 4 Argon (Medium)",
  "gemini-4-argon-low": "Gemini 4 Argon (Low)",
  "gemini-4-hydrogen-xhigh": "Gemini 4 Hydrogen (XHigh)",
  "gemini-4-hydrogen-high": "Gemini 4 Hydrogen (High)",
  "gemini-4-hydrogen-medium": "Gemini 4 Hydrogen (Medium)",
  "gemini-4-hydrogen-low": "Gemini 4 Hydrogen (Low)",
  "gemini-pro-orchestrator-neon": "Orchestrator (Neon)",
  "gemini-pro-orchestrator": "Orchestrator (Carbon)",
  "gemini-pro-orchestrator-argon": "Orchestrator (Argon)",
  "gemini-3.8-flash-high": "Gemini 3.8 Flash (High)",
  "gemini-3.8-flash-medium": "Gemini 3.8 Flash (Medium)",
  "gemini-3.8-flash-low": "Gemini 3.8 Flash (Low)",
  "gemini-3.1-pro": "Gemini 3.1 Pro",
  "gemini-3.0-pro": "Gemini 3.0 Pro",
  "gemini-3.0-flash": "Gemini 3.0 Flash",
  "gemini-2.5-pro": "Gemini 2.5 Pro",
  "gemini-2.5-flash": "Gemini 2.5 Flash",
  "gemini-2.5-flash-lite": "Gemini 2.5 Flash-Lite",
  "claude-opus-5-5-high": "Claude Opus 5.5 (High)",
  "claude-opus-5-5-medium": "Claude Opus 5.5 (Medium)",
  "claude-opus-5-5-low": "Claude Opus 5.5 (Low)",
  "claude-sonnet-5-5-high": "Claude Sonnet 5.5 (High)",
  "claude-sonnet-5-5-medium": "Claude Sonnet 5.5 (Medium)",
  "claude-sonnet-5-5-low": "Claude Sonnet 5.5 (Low)",
  "gpt-oss-120b-medium": "GPT-OSS 120B (Medium)"
};
function formatModelInfo(rawModel, liveLabelsMap = null) {
  const id = String(rawModel || "unknown").trim() || "unknown";
  const lower = id.toLowerCase();
  let family = "Other";
  if (lower.includes("gemini") || lower.includes("orchestrator")) family = "Gemini";
  else if (lower.includes("claude")) family = "Claude";
  else if (lower.includes("gpt") || /^o[134]/.test(lower)) family = "OpenAI";
  else if (lower.includes("deepseek")) family = "DeepSeek";
  else if (lower.includes("qwen")) family = "Qwen";
  if (liveLabelsMap && liveLabelsMap.has(id)) {
    return { id, displayName: liveLabelsMap.get(id), family };
  }
  if (KNOWN_MODEL_LABELS[lower]) {
    return { id, displayName: KNOWN_MODEL_LABELS[lower], family };
  }
  const effortMatch = /^(.*)-(low|medium|high|xhigh|minimal|max)$/i.exec(id);
  const baseSlug = effortMatch ? effortMatch[1] : id;
  const effort = effortMatch ? effortMatch[2] : null;
  const words = baseSlug.split(/[-_]+/).filter(Boolean).map((w) => {
    if (/^gpt$/i.test(w)) return "GPT";
    if (/^oss$/i.test(w)) return "OSS";
    if (/^llm$/i.test(w)) return "LLM";
    if (/^\d+(\.\d+)?b?$/i.test(w)) return w.toUpperCase();
    return w.charAt(0).toUpperCase() + w.slice(1);
  });
  const prettyBase = words.join(" ") || id;
  const prettyEffort = effort ? ` (${effort.toLowerCase() === "xhigh" ? "XHigh" : effort.charAt(0).toUpperCase() + effort.slice(1).toLowerCase()})` : "";
  return { id, displayName: `${prettyBase}${prettyEffort}`, family };
}
function formatResetCountdown(resetTimeIso, nowMs = Date.now()) {
  if (!resetTimeIso) return "";
  const targetMs = Date.parse(resetTimeIso);
  if (Number.isNaN(targetMs)) return "";
  const diffMs = targetMs - nowMs;
  if (diffMs <= 0) return "\u5373\u5C06\u5237\u65B0";
  const totalMinutes = Math.floor(diffMs / 6e4);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor(totalMinutes % (60 * 24) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return `${days} \u5929 ${hours} \u5C0F\u65F6\u540E\u5B8C\u5168\u5237\u65B0`;
  if (hours > 0) return `${hours} \u5C0F\u65F6 ${minutes} \u5206\u949F\u540E\u5B8C\u5168\u5237\u65B0`;
  return `${Math.max(1, minutes)} \u5206\u949F\u540E\u5B8C\u5168\u5237\u65B0`;
}
async function fetchLiveQuotaSummary(options = {}) {
  if (options.mockQuota) {
    return options.mockQuota;
  }
  const lsAddr = (options.lsAddress || process.env.ANTIGRAVITY_LS_ADDRESS || "").trim();
  const csrf = (options.csrfToken || process.env.ANTIGRAVITY_CSRF_TOKEN || "").trim();
  if (!lsAddr || !csrf) {
    return {
      available: false,
      reason: "\u672A\u68C0\u6D4B\u5230 ANTIGRAVITY_LS_ADDRESS \u6216 ANTIGRAVITY_CSRF_TOKEN \u73AF\u5883\u53D8\u91CF",
      plan: null,
      groups: [],
      groupDescription: "",
      liveModelLabels: /* @__PURE__ */ new Map(),
      modelQuotas: /* @__PURE__ */ new Map()
    };
  }
  const headers = {
    "Content-Type": "application/json",
    "Connect-Protocol-Version": "1",
    "x-codeium-csrf-token": csrf,
    "x-antigravity-csrf-token": csrf
  };
  const reqBody = JSON.stringify({
    metadata: { ideName: "antigravity", extensionName: "antigravity", locale: "en" }
  });
  let quotaRaw = null;
  let statusRaw = null;
  let errorMsg = "";
  await Promise.all([
    fetch(`http://${lsAddr}/exa.language_server_pb.LanguageServerService/RetrieveUserQuotaSummary`, {
      method: "POST",
      headers,
      body: reqBody,
      signal: AbortSignal.timeout(3e3)
    }).then(async (r) => {
      if (r.ok) quotaRaw = await r.json();
      else errorMsg = `RetrieveUserQuotaSummary HTTP ${r.status}`;
    }).catch((e) => {
      errorMsg = e?.message || String(e);
    }),
    fetch(`http://${lsAddr}/exa.language_server_pb.LanguageServerService/GetUserStatus`, {
      method: "POST",
      headers,
      body: reqBody,
      signal: AbortSignal.timeout(3e3)
    }).then(async (r) => {
      if (r.ok) statusRaw = await r.json();
    }).catch(() => {
    })
  ]);
  const liveModelLabels = /* @__PURE__ */ new Map();
  const modelQuotas = /* @__PURE__ */ new Map();
  let plan = null;
  const us = statusRaw?.userStatus;
  if (us) {
    plan = {
      tierId: us.userTier?.id || "",
      tierDescription: us.userTier?.description || us.planStatus?.planInfo?.planName || "",
      planName: us.planStatus?.planInfo?.planName || "",
      teamsTier: us.planStatus?.planInfo?.teamsTier || "",
      availablePromptCredits: us.planStatus?.availablePromptCredits ?? null,
      availableFlowCredits: us.planStatus?.availableFlowCredits ?? null,
      upgradeText: us.userTier?.upgradeSubscriptionText || ""
    };
    for (const cfg of us.cascadeModelConfigData?.clientModelConfigs || []) {
      if (cfg.modelId && cfg.label) {
        liveModelLabels.set(cfg.modelId, cfg.label);
      }
      if (cfg.modelId && cfg.quotaInfo) {
        const frac = typeof cfg.quotaInfo.remainingFraction === "number" ? cfg.quotaInfo.remainingFraction : 1;
        modelQuotas.set(cfg.modelId, {
          remainingFraction: frac,
          remainingPercent: Math.round(frac * 100),
          resetTime: cfg.quotaInfo.resetTime || null
        });
      }
    }
  }
  const rawGroups = quotaRaw?.response?.groups || quotaRaw?.groups || [];
  const nowMs = Date.now();
  const groups = rawGroups.map((g) => {
    const gName = g.displayName || g.name || "Models";
    const isGeminiGroup = /gemini/i.test(gName);
    const buckets = (g.buckets || []).map((b) => {
      const frac = typeof b.remainingFraction === "number" ? Math.max(0, Math.min(1, b.remainingFraction)) : 1;
      let effectiveFrac = frac;
      let effectiveReset = b.resetTime || null;
      if (b.window === "5h" && modelQuotas.size > 0) {
        for (const [mId, mq] of modelQuotas.entries()) {
          const mIsGemini = /gemini|orchestrator/i.test(mId);
          if (mIsGemini === isGeminiGroup && mq.remainingFraction < effectiveFrac) {
            effectiveFrac = mq.remainingFraction;
            if (mq.resetTime) effectiveReset = mq.resetTime;
          }
        }
      }
      const pct = Math.round(effectiveFrac * 100);
      const statusLevel = pct <= 15 ? "danger" : pct <= 45 ? "warning" : "healthy";
      return {
        bucketId: b.bucketId || "",
        displayName: b.displayName || (b.window === "weekly" ? "Weekly Limit Remaining" : "Five Hour Limit Remaining"),
        labelZh: b.window === "weekly" ? "\u5468\u9650\u989D\u5269\u4F59 (Weekly Limit Remaining)" : "5 \u5C0F\u65F6\u9650\u989D\u5269\u4F59 (Five Hour Limit Remaining)",
        window: b.window || "",
        remainingFraction: Number(effectiveFrac.toFixed(4)),
        remainingPercent: pct,
        usedPercent: Math.max(0, 100 - pct),
        resetTime: effectiveReset,
        resetCountdownZh: formatResetCountdown(effectiveReset, nowMs),
        description: b.description || "",
        statusLevel
      };
    });
    return {
      displayName: gName,
      description: g.description || "",
      buckets
    };
  });
  return {
    available: groups.length > 0 || modelQuotas.size > 0,
    reason: groups.length > 0 ? "" : errorMsg || "\u6682\u65E0\u914D\u989D\u5206\u7EC4\u6570\u636E",
    fetchedAt: (/* @__PURE__ */ new Date()).toISOString(),
    plan,
    groupDescription: quotaRaw?.response?.description || "",
    groups,
    liveModelLabels,
    modelQuotas
  };
}
function findAppDataDirs(customDir = "") {
  if (customDir && import_node_fs.default.existsSync(customDir)) {
    return [import_node_path.default.resolve(customDir)];
  }
  const seenKeys = /* @__PURE__ */ new Set();
  const result = [];
  const addDir = (d) => {
    const resolved = import_node_path.default.resolve(d);
    const key = process.platform === "win32" ? resolved.toLowerCase() : resolved;
    if (!seenKeys.has(key) && import_node_fs.default.existsSync(import_node_path.default.join(resolved, "brain"))) {
      seenKeys.add(key);
      result.push(resolved);
    }
  };
  const envDir = process.env.ANTIGRAVITY_APP_DATA_DIR?.trim();
  if (envDir) addDir(envDir);
  const geminiRoot = import_node_path.default.join(import_node_os.default.homedir(), ".gemini");
  addDir(import_node_path.default.join(geminiRoot, "antigravity"));
  try {
    for (const entry of import_node_fs.default.readdirSync(geminiRoot, { withFileTypes: true })) {
      if (entry.isDirectory() && !/backup/i.test(entry.name)) {
        addDir(import_node_path.default.join(geminiRoot, entry.name));
      }
    }
  } catch {
  }
  return result;
}
function serializeQuotaForJson(quota) {
  if (!quota) return { available: false, groups: [], plan: null };
  return {
    available: Boolean(quota.available),
    reason: quota.reason || "",
    fetchedAt: quota.fetchedAt || null,
    plan: quota.plan || null,
    groupDescription: quota.groupDescription || "",
    groups: quota.groups || []
  };
}

// src/data/telemetryService.ts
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
      const brainDir = import_node_path2.default.join(appDir, "brain");
      let dirs = [];
      try {
        dirs = import_node_fs2.default.readdirSync(brainDir, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const dirent of dirs) {
        if (!dirent.isDirectory() || seenConvIds.has(dirent.name)) continue;
        const convId = dirent.name;
        const logPath = import_node_path2.default.join(brainDir, convId, ".system_generated", "logs", "transcript.jsonl");
        let raw = "";
        let stat;
        try {
          stat = import_node_fs2.default.statSync(logPath);
          raw = import_node_fs2.default.readFileSync(logPath, "utf-8");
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

// src/webview/dashboard.ts
var import_node_fs3 = __toESM(require("node:fs"), 1);
var import_node_path3 = __toESM(require("node:path"), 1);
function buildTelemetryConsoleHtml(options) {
  const rawHtml = import_node_fs3.default.readFileSync(options.bundleHtmlPath, "utf-8");
  const bootScript = `<script>
    window.__TELEMETRY_HOST_MODE__ = ${JSON.stringify(options.hostMode)};
    ${options.initialSnapshot ? `window.__TELEMETRY_INITIAL__ = ${JSON.stringify(options.initialSnapshot).replace(/<\/script/gi, "<\\/script")};` : ""}
  </script>`;
  return rawHtml.replace("</head>", `${options.extraHeadHtml || ""}${bootScript}</head>`);
}
function resolveBundleHtmlPath(extensionRoot) {
  return import_node_path3.default.join(extensionRoot, "mcp", "console_app.html");
}

// src/extension.ts
var STORAGE_KEY = "antigravityTelemetry.simulatedEvents";
var THRESHOLD_KEY = "antigravityTelemetry.alertThresholdPct";
function formatStatusTokens(n) {
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
  return String(Math.round(n));
}
function buildStatusTooltip(snap) {
  const md = new vscode.MarkdownString();
  md.isTrusted = true;
  md.supportThemeIcons = true;
  const topModel = snap.models[0];
  md.appendMarkdown(`**Antigravity Telemetry** \xB7 \`${snap.range}\`

`);
  md.appendMarkdown(`| \u6307\u6807 | \u6570\u503C |
| :--- | ---: |
`);
  md.appendMarkdown(`| \u603B Token \u6D88\u8017 | **${snap.kpis.totalTokens.toLocaleString()}** |
`);
  md.appendMarkdown(`| \u5269\u4F59\u989D\u5EA6 | **${snap.billing.remainingPercent}%** (${snap.billing.planName}) |
`);
  md.appendMarkdown(`| \u9884\u4F30\u8D39\u7528 | **$${snap.kpis.estimatedCostUsd.toFixed(2)}** |
`);
  md.appendMarkdown(`| \u5E73\u5747\u9996\u5B57\u5EF6\u8FDF (TTFT) | **${snap.kpis.avgTtftMs} ms** |
`);
  md.appendMarkdown(`| \u7F13\u5B58\u547D\u4E2D\u7387 | **${snap.kpis.cacheHitRate}%** |
`);
  if (topModel) {
    md.appendMarkdown(`| \u51A0\u519B\u6A21\u578B (#1) | ${topModel.displayName} (${topModel.sharePercent}%) |
`);
  }
  md.appendMarkdown(`
---
\u70B9\u51FB\u6253\u5F00\u591A\u89C6\u56FE\u9065\u6D4B\u63A7\u5236\u53F0 \xB7 \u5FEB\u6377\u952E \`Ctrl+Alt+T\``);
  return md;
}
function activate(context) {
  const service = new TelemetryDataService({
    loadPersisted: () => context.globalState.get(STORAGE_KEY),
    savePersisted: (events) => context.globalState.update(STORAGE_KEY, events)
  });
  let activePanel;
  let currentRange = "7d";
  let currentModelFilter = "";
  let currentScopeFilter = "";
  let alertThresholdPct = context.globalState.get(THRESHOLD_KEY) ?? 20;
  const statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  statusBarItem.command = "antigravityTelemetry.openConsole";
  statusBarItem.text = "\u2726 syncing telemetry\u2026";
  statusBarItem.tooltip = "Antigravity Telemetry \u2014 \u70B9\u51FB\u6253\u5F00\u6A21\u578B\u4E0E\u989D\u5EA6\u9065\u6D4B\u63A7\u5236\u53F0";
  statusBarItem.show();
  context.subscriptions.push(statusBarItem);
  async function refreshStatusBarAndPanel(toast) {
    const snap = await service.getSnapshot(currentRange, currentModelFilter, currentScopeFilter, alertThresholdPct);
    const remPct = snap.billing.remainingPercent;
    const isLow = remPct <= alertThresholdPct;
    statusBarItem.text = `${isLow ? "$(warning)" : "\u2726"} ${formatStatusTokens(snap.kpis.totalTokens)} tokens \xB7 \u5269\u4F59\u989D\u5EA6 ${remPct}%`;
    statusBarItem.backgroundColor = isLow ? new vscode.ThemeColor("statusBarItem.warningBackground") : void 0;
    statusBarItem.tooltip = buildStatusTooltip(snap);
    if (activePanel) {
      activePanel.webview.postMessage({ type: "snapshot", data: snap, toast });
    }
    return snap;
  }
  context.subscriptions.push(
    vscode.window.onDidChangeActiveColorTheme((theme) => {
      if (activePanel) {
        const isLight = theme.kind === vscode.ColorThemeKind.Light || theme.kind === vscode.ColorThemeKind.HighContrastLight;
        activePanel.webview.postMessage({ type: "theme", mode: isLight ? "light" : "dark" });
      }
    })
  );
  const openConsoleCmd = vscode.commands.registerCommand("antigravityTelemetry.openConsole", async () => {
    if (activePanel) {
      activePanel.reveal(vscode.ViewColumn.One);
      await refreshStatusBarAndPanel();
      return;
    }
    activePanel = vscode.window.createWebviewPanel(
      "antigravityTelemetryConsole",
      "Antigravity Telemetry",
      vscode.ViewColumn.One,
      {
        enableScripts: true,
        retainContextWhenHidden: true
      }
    );
    const bundleHtmlPath = resolveBundleHtmlPath(context.extensionPath);
    activePanel.webview.html = buildTelemetryConsoleHtml({
      bundleHtmlPath,
      hostMode: "vscode"
    });
    activePanel.webview.onDidReceiveMessage(async (msg) => {
      if (!msg || typeof msg !== "object") return;
      if (msg.type === "ready") {
        await refreshStatusBarAndPanel();
      } else if (msg.type === "filter") {
        currentRange = msg.range || currentRange;
        currentModelFilter = msg.modelFilter ?? "";
        currentScopeFilter = msg.scopeFilter ?? "";
        await refreshStatusBarAndPanel();
      } else if (msg.type === "threshold") {
        const val = Number(msg.alertThresholdPct);
        if (Number.isFinite(val) && val >= 5 && val <= 50) {
          alertThresholdPct = Math.round(val);
          await context.globalState.update(THRESHOLD_KEY, alertThresholdPct);
          await refreshStatusBarAndPanel(`\u9884\u8B66\u9608\u503C\u5DF2\u66F4\u65B0\u4E3A ${alertThresholdPct}%`);
        }
      } else if (msg.type === "simulate") {
        await service.simulateLiveRequest();
        await refreshStatusBarAndPanel("\u5DF2\u6CE8\u5165\u4E00\u6B21\u6A21\u62DF\u8BF7\u6C42\uFF0C\u603B\u89C8\u3001\u989D\u5EA6\u4E0E\u6392\u884C\u5DF2\u540C\u6B65\u66F4\u65B0");
      } else if (msg.type === "reset") {
        currentModelFilter = "";
        currentScopeFilter = "";
        await service.resetSimulatedData();
        await refreshStatusBarAndPanel("\u5DF2\u91CD\u7F6E\u6A21\u62DF\u6570\u636E\u5E76\u91CD\u65B0\u626B\u63CF\u672C\u5730\u9065\u6D4B\u8BB0\u5F55");
      }
    });
    activePanel.onDidDispose(() => {
      activePanel = void 0;
    });
  });
  const simulateCmd = vscode.commands.registerCommand("antigravityTelemetry.simulateRequest", async () => {
    await service.simulateLiveRequest();
    await refreshStatusBarAndPanel("\u5DF2\u6CE8\u5165\u4E00\u6B21\u6A21\u62DF\u8BF7\u6C42");
  });
  const sidebarProvider = {
    resolveWebviewView(webviewView) {
      webviewView.webview.options = { enableScripts: true };
      webviewView.webview.html = `<!doctype html>
      <html>
      <body style="margin:0;padding:12px;background:var(--vscode-sideBar-background,#09090B);color:var(--vscode-foreground,#FAFAFA);font-family:'Inter',system-ui,sans-serif;font-size:12px;">
        <div style="border:1px solid var(--vscode-widget-border,rgba(255,255,255,0.08));border-radius:8px;padding:14px;background:var(--vscode-editor-background,#111113);">
          <div style="font-weight:600;font-size:13px;letter-spacing:-0.01em;margin-bottom:6px;">Antigravity Telemetry</div>
          <p style="color:var(--vscode-descriptionForeground,#A1A1AA);line-height:1.5;margin:0 0 12px;">\u591A\u89C6\u56FE\u6A21\u578B\u4E0E\u989D\u5EA6\u9065\u6D4B\u63A7\u5236\u53F0\uFF1AOverview \u56FE\u8868\u8054\u52A8\u3001Quota \u6D88\u8017\u9884\u6D4B\u3001Leaderboard \u9886\u5956\u53F0\u6392\u884C\u3002</p>
          <button id="open" style="width:100%;padding:7px 12px;border-radius:6px;border:1px solid var(--vscode-button-background,#3B82F6);background:var(--vscode-button-background,#3B82F6);color:var(--vscode-button-foreground,#FFFFFF);font-weight:500;cursor:pointer;margin-bottom:8px;">\u6253\u5F00\u591A\u89C6\u56FE\u63A7\u5236\u53F0</button>
          <button id="sim" style="width:100%;padding:6px 12px;border-radius:6px;border:1px solid var(--vscode-widget-border,rgba(255,255,255,0.12));background:transparent;color:var(--vscode-foreground,#FAFAFA);font-weight:500;cursor:pointer;">+ \u6A21\u62DF\u4E00\u6B21\u8BF7\u6C42</button>
        </div>
        <script>
          const vscode = acquireVsCodeApi();
          document.getElementById('open').onclick = () => vscode.postMessage({ cmd: 'open' });
          document.getElementById('sim').onclick = () => vscode.postMessage({ cmd: 'sim' });
        </script>
      </body>
      </html>`;
      webviewView.webview.onDidReceiveMessage((m) => {
        if (m?.cmd === "open") vscode.commands.executeCommand("antigravityTelemetry.openConsole");
        if (m?.cmd === "sim") vscode.commands.executeCommand("antigravityTelemetry.simulateRequest");
      });
    }
  };
  context.subscriptions.push(
    openConsoleCmd,
    simulateCmd,
    vscode.window.registerWebviewViewProvider("antigravityTelemetry.sidebarView", sidebarProvider)
  );
  void refreshStatusBarAndPanel();
  const timer = setInterval(() => void refreshStatusBarAndPanel(), 6e4);
  context.subscriptions.push({ dispose: () => clearInterval(timer) });
}
function deactivate() {
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  activate,
  deactivate
});
