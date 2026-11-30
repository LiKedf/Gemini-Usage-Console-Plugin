import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Fallback friendly display names for known Antigravity model slugs.
 * Live labels from LanguageServerService/GetUserStatus automatically override/extend this map at runtime.
 */
const KNOWN_MODEL_LABELS = {
  'gemini-4-neon-xhigh': 'Gemini 4 Neon (XHigh)',
  'gemini-4-neon-high': 'Gemini 4 Neon (High)',
  'gemini-4-neon-medium': 'Gemini 4 Neon (Medium)',
  'gemini-4-neon-low': 'Gemini 4 Neon (Low)',
  'gemini-4-carbon-high': 'Gemini 4 Carbon (High)',
  'gemini-4-carbon-medium': 'Gemini 4 Carbon (Medium)',
  'gemini-4-carbon-low': 'Gemini 4 Carbon (Low)',
  'gemini-4-carbon': 'Gemini 4 Carbon',
  'gemini-4-argon-high': 'Gemini 4 Argon (High)',
  'gemini-4-argon-medium': 'Gemini 4 Argon (Medium)',
  'gemini-4-argon-low': 'Gemini 4 Argon (Low)',
  'gemini-4-hydrogen-xhigh': 'Gemini 4 Hydrogen (XHigh)',
  'gemini-4-hydrogen-high': 'Gemini 4 Hydrogen (High)',
  'gemini-4-hydrogen-medium': 'Gemini 4 Hydrogen (Medium)',
  'gemini-4-hydrogen-low': 'Gemini 4 Hydrogen (Low)',
  'gemini-pro-orchestrator-neon': 'Orchestrator (Neon)',
  'gemini-pro-orchestrator': 'Orchestrator (Carbon)',
  'gemini-pro-orchestrator-argon': 'Orchestrator (Argon)',
  'gemini-3.8-flash-high': 'Gemini 3.8 Flash (High)',
  'gemini-3.8-flash-medium': 'Gemini 3.8 Flash (Medium)',
  'gemini-3.8-flash-low': 'Gemini 3.8 Flash (Low)',
  'gemini-3.1-pro': 'Gemini 3.1 Pro',
  'gemini-3.0-pro': 'Gemini 3.0 Pro',
  'gemini-3.0-flash': 'Gemini 3.0 Flash',
  'gemini-2.5-pro': 'Gemini 2.5 Pro',
  'gemini-2.5-flash': 'Gemini 2.5 Flash',
  'gemini-2.5-flash-lite': 'Gemini 2.5 Flash-Lite',
  'claude-opus-5-5-high': 'Claude Opus 5.5 (High)',
  'claude-opus-5-5-medium': 'Claude Opus 5.5 (Medium)',
  'claude-opus-5-5-low': 'Claude Opus 5.5 (Low)',
  'claude-sonnet-5-5-high': 'Claude Sonnet 5.5 (High)',
  'claude-sonnet-5-5-medium': 'Claude Sonnet 5.5 (Medium)',
  'claude-sonnet-5-5-low': 'Claude Sonnet 5.5 (Low)',
  'gpt-oss-120b-medium': 'GPT-OSS 120B (Medium)',
};

export function formatModelInfo(rawModel, liveLabelsMap = null) {
  const id = String(rawModel || 'unknown').trim() || 'unknown';
  const lower = id.toLowerCase();

  let family = 'Other';
  if (lower.includes('gemini') || lower.includes('orchestrator')) family = 'Gemini';
  else if (lower.includes('claude')) family = 'Claude';
  else if (lower.includes('gpt') || /^o[134]/.test(lower)) family = 'OpenAI';
  else if (lower.includes('deepseek')) family = 'DeepSeek';
  else if (lower.includes('qwen')) family = 'Qwen';

  if (liveLabelsMap && liveLabelsMap.has(id)) {
    return { id, displayName: liveLabelsMap.get(id), family };
  }
  if (KNOWN_MODEL_LABELS[lower]) {
    return { id, displayName: KNOWN_MODEL_LABELS[lower], family };
  }

  const effortMatch = /^(.*)-(low|medium|high|xhigh|minimal|max)$/i.exec(id);
  const baseSlug = effortMatch ? effortMatch[1] : id;
  const effort = effortMatch ? effortMatch[2] : null;

  const words = baseSlug
    .split(/[-_]+/)
    .filter(Boolean)
    .map((w) => {
      if (/^gpt$/i.test(w)) return 'GPT';
      if (/^oss$/i.test(w)) return 'OSS';
      if (/^llm$/i.test(w)) return 'LLM';
      if (/^\d+(\.\d+)?b?$/i.test(w)) return w.toUpperCase();
      return w.charAt(0).toUpperCase() + w.slice(1);
    });

  const prettyBase = words.join(' ') || id;
  const prettyEffort = effort
    ? ` (${effort.toLowerCase() === 'xhigh' ? 'XHigh' : effort.charAt(0).toUpperCase() + effort.slice(1).toLowerCase()})`
    : '';
  return { id, displayName: `${prettyBase}${prettyEffort}`, family };
}

export function formatCompactNumber(n) {
  const num = Number(n) || 0;
  if (num >= 1_000_000_000) return `${(num / 1_000_000_000).toFixed(2)}B`;
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(2)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
  return String(num);
}

export function formatResetCountdown(resetTimeIso, nowMs = Date.now()) {
  if (!resetTimeIso) return '';
  const targetMs = Date.parse(resetTimeIso);
  if (Number.isNaN(targetMs)) return '';
  const diffMs = targetMs - nowMs;
  if (diffMs <= 0) return '即将刷新';

  const totalMinutes = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  if (days > 0) return `${days} 天 ${hours} 小时后完全刷新`;
  if (hours > 0) return `${hours} 小时 ${minutes} 分钟后完全刷新`;
  return `${Math.max(1, minutes)} 分钟后完全刷新`;
}

export async function fetchLiveQuotaSummary(options = {}) {
  if (options.mockQuota) {
    return options.mockQuota;
  }

  const lsAddr = (options.lsAddress || process.env.ANTIGRAVITY_LS_ADDRESS || '').trim();
  const csrf = (options.csrfToken || process.env.ANTIGRAVITY_CSRF_TOKEN || '').trim();

  if (!lsAddr || !csrf) {
    return {
      available: false,
      reason: '未检测到 ANTIGRAVITY_LS_ADDRESS 或 ANTIGRAVITY_CSRF_TOKEN 环境变量',
      plan: null,
      groups: [],
      groupDescription: '',
      liveModelLabels: new Map(),
      modelQuotas: new Map(),
    };
  }

  const headers = {
    'Content-Type': 'application/json',
    'Connect-Protocol-Version': '1',
    'x-codeium-csrf-token': csrf,
    'x-antigravity-csrf-token': csrf,
  };
  const reqBody = JSON.stringify({
    metadata: { ideName: 'antigravity', extensionName: 'antigravity', locale: 'en' },
  });

  let quotaRaw = null;
  let statusRaw = null;
  let errorMsg = '';

  await Promise.all([
    fetch(`http://${lsAddr}/exa.language_server_pb.LanguageServerService/RetrieveUserQuotaSummary`, {
      method: 'POST',
      headers,
      body: reqBody,
      signal: AbortSignal.timeout(3000),
    })
      .then(async (r) => {
        if (r.ok) quotaRaw = await r.json();
        else errorMsg = `RetrieveUserQuotaSummary HTTP ${r.status}`;
      })
      .catch((e) => {
        errorMsg = e?.message || String(e);
      }),
    fetch(`http://${lsAddr}/exa.language_server_pb.LanguageServerService/GetUserStatus`, {
      method: 'POST',
      headers,
      body: reqBody,
      signal: AbortSignal.timeout(3000),
    })
      .then(async (r) => {
        if (r.ok) statusRaw = await r.json();
      })
      .catch(() => {}),
  ]);

  const liveModelLabels = new Map();
  const modelQuotas = new Map();
  let plan = null;

  const us = statusRaw?.userStatus;
  if (us) {
    plan = {
      tierId: us.userTier?.id || '',
      tierDescription: us.userTier?.description || us.planStatus?.planInfo?.planName || '',
      planName: us.planStatus?.planInfo?.planName || '',
      teamsTier: us.planStatus?.planInfo?.teamsTier || '',
      availablePromptCredits: us.planStatus?.availablePromptCredits ?? null,
      availableFlowCredits: us.planStatus?.availableFlowCredits ?? null,
      upgradeText: us.userTier?.upgradeSubscriptionText || '',
    };

    for (const cfg of us.cascadeModelConfigData?.clientModelConfigs || []) {
      if (cfg.modelId && cfg.label) {
        liveModelLabels.set(cfg.modelId, cfg.label);
      }
      if (cfg.modelId && cfg.quotaInfo) {
        const frac =
          typeof cfg.quotaInfo.remainingFraction === 'number' ? cfg.quotaInfo.remainingFraction : 1;
        modelQuotas.set(cfg.modelId, {
          remainingFraction: frac,
          remainingPercent: Math.round(frac * 100),
          resetTime: cfg.quotaInfo.resetTime || null,
        });
      }
    }
  }

  const rawGroups = quotaRaw?.response?.groups || quotaRaw?.groups || [];
  const nowMs = Date.now();

  const groups = rawGroups.map((g) => {
    const gName = g.displayName || g.name || 'Models';
    const isGeminiGroup = /gemini/i.test(gName);
    const buckets = (g.buckets || []).map((b) => {
      const frac = typeof b.remainingFraction === 'number' ? Math.max(0, Math.min(1, b.remainingFraction)) : 1;
      let effectiveFrac = frac;
      let effectiveReset = b.resetTime || null;

      if (b.window === '5h' && modelQuotas.size > 0) {
        for (const [mId, mq] of modelQuotas.entries()) {
          const mIsGemini = /gemini|orchestrator/i.test(mId);
          if (mIsGemini === isGeminiGroup && mq.remainingFraction < effectiveFrac) {
            effectiveFrac = mq.remainingFraction;
            if (mq.resetTime) effectiveReset = mq.resetTime;
          }
        }
      }

      const pct = Math.round(effectiveFrac * 100);
      const statusLevel = pct <= 15 ? 'danger' : pct <= 45 ? 'warning' : 'healthy';

      return {
        bucketId: b.bucketId || '',
        displayName: b.displayName || (b.window === 'weekly' ? 'Weekly Limit Remaining' : 'Five Hour Limit Remaining'),
        labelZh: b.window === 'weekly' ? '周限额剩余 (Weekly Limit Remaining)' : '5 小时限额剩余 (Five Hour Limit Remaining)',
        window: b.window || '',
        remainingFraction: Number(effectiveFrac.toFixed(4)),
        remainingPercent: pct,
        usedPercent: Math.max(0, 100 - pct),
        resetTime: effectiveReset,
        resetCountdownZh: formatResetCountdown(effectiveReset, nowMs),
        description: b.description || '',
        statusLevel,
      };
    });

    return {
      displayName: gName,
      description: g.description || '',
      buckets,
    };
  });

  return {
    available: groups.length > 0 || modelQuotas.size > 0,
    reason: groups.length > 0 ? '' : errorMsg || '暂无配额分组数据',
    fetchedAt: new Date().toISOString(),
    plan,
    groupDescription: quotaRaw?.response?.description || '',
    groups,
    liveModelLabels,
    modelQuotas,
  };
}

export function parseCliArgs(argv) {
  const opts = {
    period: 'all',
    sortBy: 'totalTokens',
    model: '',
    search: '',
    format: 'md',
    top: 15,
    appDataDir: '',
    htmlOut: '',
    csvOut: '',
    jsonOut: '',
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => (i + 1 < argv.length ? argv[++i] : '');
    if (arg === '--period' || arg === '-p') opts.period = next() || 'all';
    else if (arg === '--sort' || arg === '--sort-by' || arg === '-s') opts.sortBy = next() || 'totalTokens';
    else if (arg === '--model' || arg === '-m') opts.model = next();
    else if (arg === '--search' || arg === '-q') opts.search = next();
    else if (arg === '--format' || arg === '-f') opts.format = next() || 'md';
    else if (arg === '--top' || arg === '-n') opts.top = Math.max(1, Number(next()) || 15);
    else if (arg === '--app-data-dir') opts.appDataDir = next();
    else if (arg === '--html-out') opts.htmlOut = next();
    else if (arg === '--csv-out') opts.csvOut = next();
    else if (arg === '--json-out') opts.jsonOut = next();
  }
  return opts;
}

export function findAppDataDirs(customDir = '') {
  if (customDir && fs.existsSync(customDir)) {
    return [path.resolve(customDir)];
  }
  const seenKeys = new Set();
  const result = [];
  const addDir = (d) => {
    const resolved = path.resolve(d);
    const key = process.platform === 'win32' ? resolved.toLowerCase() : resolved;
    if (!seenKeys.has(key) && fs.existsSync(path.join(resolved, 'brain'))) {
      seenKeys.add(key);
      result.push(resolved);
    }
  };

  const envDir = process.env.ANTIGRAVITY_APP_DATA_DIR?.trim();
  if (envDir) addDir(envDir);

  const geminiRoot = path.join(os.homedir(), '.gemini');
  addDir(path.join(geminiRoot, 'antigravity'));

  try {
    for (const entry of fs.readdirSync(geminiRoot, { withFileTypes: true })) {
      if (entry.isDirectory() && !/backup/i.test(entry.name)) {
        addDir(path.join(geminiRoot, entry.name));
      }
    }
  } catch {}

  return result;
}

function extractTitleFromUserInput(content) {
  if (typeof content !== 'string' || !content.trim()) return '';
  const reqMatch = /<USER_REQUEST>\s*([\s\S]*?)\s*<\/USER_REQUEST>/i.exec(content);
  let raw = reqMatch ? reqMatch[1] : content;
  raw = raw.replace(/<[A-Z_]+>[\s\S]*?<\/[A-Z_]+>/g, '').trim();
  const firstLine = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.length > 0);
  if (!firstLine) return '';
  return firstLine.length > 80 ? `${firstLine.slice(0, 77)}...` : firstLine;
}

async function loadConversationTitles(appDataDirs) {
  const titles = new Map();
  try {
    const sqlite = await import('node:sqlite');
    if (sqlite?.DatabaseSync) {
      for (const dir of appDataDirs) {
        const dbPath = path.join(dir, 'conversation_summaries.db');
        if (!fs.existsSync(dbPath)) continue;
        let db;
        try {
          db = new sqlite.DatabaseSync(dbPath, { open: true, readOnly: true });
          const tables = db
            .prepare("SELECT name FROM sqlite_master WHERE type='table'")
            .all()
            .map((r) => r.name);
          for (const tbl of tables) {
            if (!/^[a-zA-Z0-9_]+$/.test(tbl)) continue;
            const cols = db
              .prepare(`PRAGMA table_info(${tbl})`)
              .all()
              .map((c) => c.name);
            const idCol = cols.find((c) => /id|uuid/i.test(c));
            const titleCol = cols.find((c) => /title|summary|name/i.test(c));
            if (idCol && titleCol) {
              const rows = db
                .prepare(`SELECT "${idCol}" AS cid, "${titleCol}" AS ctitle FROM "${tbl}" LIMIT 1000`)
                .all();
              for (const r of rows) {
                if (r.cid && r.ctitle && !titles.has(String(r.cid))) {
                  titles.set(String(r.cid), String(r.ctitle).trim());
                }
              }
            }
          }
        } catch {
        } finally {
          try {
            db?.close();
          } catch {}
        }
      }
    }
  } catch {}
  return titles;
}

export async function scanAllConversations(customAppDataDir = '', quotaOptions = {}) {
  const [appDataDirs, quota] = await Promise.all([
    Promise.resolve(findAppDataDirs(customAppDataDir)),
    fetchLiveQuotaSummary(quotaOptions),
  ]);
  const titleMap = await loadConversationTitles(appDataDirs);

  const conversationsById = new Map();
  let totalFoundDirs = 0;
  let permissionDeniedCount = 0;
  let missingTranscriptCount = 0;

  for (const appDir of appDataDirs) {
    const brainDir = path.join(appDir, 'brain');
    let entries = [];
    try {
      entries = fs.readdirSync(brainDir, { withFileTypes: true });
    } catch (err) {
      if (err?.code === 'EPERM' || err?.code === 'EACCES') permissionDeniedCount += 1;
      continue;
    }

    for (const dirent of entries) {
      if (!dirent.isDirectory()) continue;
      const convId = dirent.name;
      if (conversationsById.has(convId)) continue;
      totalFoundDirs += 1;
      const transcriptPath = path.join(brainDir, convId, '.system_generated', 'logs', 'transcript.jsonl');

      let stat;
      let content;
      try {
        stat = fs.statSync(transcriptPath);
        content = fs.readFileSync(transcriptPath, 'utf-8');
      } catch (err) {
        if (err?.code === 'EPERM' || err?.code === 'EACCES') {
          permissionDeniedCount += 1;
        } else {
          missingTranscriptCount += 1;
        }
        continue;
      }

      let fallbackTitle = '';
      let firstTs = null;
      let lastTs = null;
      let userMessages = 0;
      let spawnedSubagents = 0;
      const records = [];

      for (const rawLine of content.split('\n')) {
        const line = rawLine.trim();
        if (!line) continue;
        let obj;
        try {
          obj = JSON.parse(line);
        } catch {
          continue;
        }

        const createdAt = typeof obj.created_at === 'string' ? obj.created_at : null;
        const tsMs = createdAt ? Date.parse(createdAt) : NaN;
        if (!Number.isNaN(tsMs)) {
          if (firstTs === null || tsMs < firstTs) firstTs = tsMs;
          if (lastTs === null || tsMs > lastTs) lastTs = tsMs;
        }

        if (obj.type === 'USER_INPUT') {
          userMessages += 1;
          if (!fallbackTitle && typeof obj.content === 'string') {
            fallbackTitle = extractTitleFromUserInput(obj.content);
          }
        }

        const isUsageStep =
          obj.type === 'PLANNER_RESPONSE' ||
          typeof obj.model === 'string' ||
          typeof obj.input_tokens === 'number' ||
          typeof obj.output_tokens === 'number';

        if (isUsageStep) {
          const model = typeof obj.model === 'string' && obj.model.trim() ? obj.model.trim() : 'unknown';
          const inputTokens = Math.max(0, Number(obj.input_tokens) || 0);
          const cacheReadTokens = Math.max(0, Number(obj.cache_read_tokens) || 0);
          const cacheWriteTokens = Math.max(
            0,
            Number(obj.cache_write_tokens ?? obj.cache_creation_input_tokens) || 0
          );
          const outputTokens = Math.max(0, Number(obj.output_tokens) || 0);
          const thinkingTokens = Math.max(0, Number(obj.thinking_tokens ?? obj.reasoning_tokens) || 0);

          const toolNames = [];
          if (Array.isArray(obj.tool_calls)) {
            for (const tc of obj.tool_calls) {
              if (tc && typeof tc.name === 'string' && tc.name.trim()) {
                toolNames.push(tc.name.trim());
                if (tc.name === 'invoke_subagent') spawnedSubagents += 1;
              }
            }
          }

          records.push({
            tsMs: Number.isNaN(tsMs) ? stat.mtimeMs : tsMs,
            model,
            inputTokens,
            cacheReadTokens,
            cacheWriteTokens,
            outputTokens,
            thinkingTokens,
            totalTokens: inputTokens + cacheReadTokens + cacheWriteTokens + outputTokens,
            toolNames,
          });
        }
      }

      conversationsById.set(convId, {
        conversationId: convId,
        title: titleMap.get(convId) || fallbackTitle || `Conversation ${convId.slice(0, 8)}`,
        userMessages,
        spawnedSubagents,
        firstTimestamp: firstTs ?? stat.mtimeMs,
        lastTimestamp: lastTs ?? stat.mtimeMs,
        records,
      });
    }
  }

  const conversations = [...conversationsById.values()];
  return {
    appDataDirs,
    totalFoundDirs,
    scannedTranscripts: conversations.length,
    permissionDeniedCount,
    missingTranscriptCount,
    conversations,
    quota,
  };
}

function toLocalDateKey(tsMs) {
  const d = new Date(tsMs);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return { dateKey: `${y}-${m}-${day}`, hour: d.getHours() };
}

export function serializeQuotaForJson(quota) {
  if (!quota) return { available: false, groups: [], plan: null };
  return {
    available: Boolean(quota.available),
    reason: quota.reason || '',
    fetchedAt: quota.fetchedAt || null,
    plan: quota.plan || null,
    groupDescription: quota.groupDescription || '',
    groups: quota.groups || [],
  };
}

export function aggregateDataset(scanResult, options = {}) {
  const period = ['today', '7d', '30d', 'all'].includes(options.period) ? options.period : 'all';
  const sortBy = options.sortBy || 'totalTokens';
  const modelFilter = typeof options.model === 'string' ? options.model.trim() : '';
  const search = typeof options.search === 'string' ? options.search.trim().toLowerCase() : '';
  const topLimit = Math.max(1, Number(options.top) || 20);
  const liveLabels = scanResult.quota?.liveModelLabels || null;
  const modelQuotas = scanResult.quota?.modelQuotas || null;

  const now = Date.now();
  let cutoffMs = 0;
  if (period === 'today') {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    cutoffMs = start.getTime();
  } else if (period === '7d') {
    cutoffMs = now - 7 * 24 * 3600 * 1000;
  } else if (period === '30d') {
    cutoffMs = now - 30 * 24 * 3600 * 1000;
  }

  const modelMap = new Map();
  const dailyMap = new Map();
  const hourlySeries = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    turns: 0,
    totalTokens: 0,
    outputTokens: 0,
  }));
  const toolCounts = new Map();
  const activeDays = new Set();
  const convList = [];

  let totalInputTokens = 0;
  let totalCacheReadTokens = 0;
  let totalCacheWriteTokens = 0;
  let totalOutputTokens = 0;
  let totalTokens = 0;
  let totalTurns = 0;
  let totalToolCalls = 0;

  for (const conv of scanResult.conversations) {
    if (
      search &&
      !conv.title.toLowerCase().includes(search) &&
      !conv.conversationId.toLowerCase().includes(search) &&
      !conv.records.some((r) => r.model.toLowerCase().includes(search))
    ) {
      continue;
    }

    let cIn = 0;
    let cCache = 0;
    let cOut = 0;
    let cTot = 0;
    let cTurns = 0;
    let cTools = 0;
    let cLastTs = 0;
    const cModels = new Map();

    for (const rec of conv.records) {
      if (cutoffMs > 0 && rec.tsMs < cutoffMs) continue;
      if (modelFilter && rec.model !== modelFilter) continue;

      cIn += rec.inputTokens;
      cCache += rec.cacheReadTokens;
      cOut += rec.outputTokens;
      cTot += rec.totalTokens;
      cTurns += 1;
      cTools += rec.toolNames.length;
      if (rec.tsMs > cLastTs) cLastTs = rec.tsMs;
      cModels.set(rec.model, (cModels.get(rec.model) || 0) + rec.totalTokens);

      totalInputTokens += rec.inputTokens;
      totalCacheReadTokens += rec.cacheReadTokens;
      totalCacheWriteTokens += rec.cacheWriteTokens;
      totalOutputTokens += rec.outputTokens;
      totalTokens += rec.totalTokens;
      totalTurns += 1;
      totalToolCalls += rec.toolNames.length;

      let mStat = modelMap.get(rec.model);
      if (!mStat) {
        const info = formatModelInfo(rec.model, liveLabels);
        mStat = {
          model: rec.model,
          displayName: info.displayName,
          family: info.family,
          turns: 0,
          inputTokens: 0,
          cacheReadTokens: 0,
          outputTokens: 0,
          totalTokens: 0,
          toolCalls: 0,
          conversationIds: new Set(),
          lastUsedMs: 0,
        };
        modelMap.set(rec.model, mStat);
      }
      mStat.turns += 1;
      mStat.inputTokens += rec.inputTokens;
      mStat.cacheReadTokens += rec.cacheReadTokens;
      mStat.outputTokens += rec.outputTokens;
      mStat.totalTokens += rec.totalTokens;
      mStat.toolCalls += rec.toolNames.length;
      mStat.conversationIds.add(conv.conversationId);
      if (rec.tsMs > mStat.lastUsedMs) mStat.lastUsedMs = rec.tsMs;

      const { dateKey, hour } = toLocalDateKey(rec.tsMs);
      activeDays.add(dateKey);
      let dBucket = dailyMap.get(dateKey);
      if (!dBucket) {
        dBucket = {
          date: dateKey,
          turns: 0,
          inputTokens: 0,
          cacheReadTokens: 0,
          outputTokens: 0,
          totalTokens: 0,
          toolCalls: 0,
        };
        dailyMap.set(dateKey, dBucket);
      }
      dBucket.turns += 1;
      dBucket.inputTokens += rec.inputTokens;
      dBucket.cacheReadTokens += rec.cacheReadTokens;
      dBucket.outputTokens += rec.outputTokens;
      dBucket.totalTokens += rec.totalTokens;
      dBucket.toolCalls += rec.toolNames.length;

      hourlySeries[hour].turns += 1;
      hourlySeries[hour].totalTokens += rec.totalTokens;
      hourlySeries[hour].outputTokens += rec.outputTokens;

      for (const t of rec.toolNames) {
        toolCounts.set(t, (toolCounts.get(t) || 0) + 1);
      }
    }

    if (cTurns > 0) {
      let primaryModel = 'unknown';
      let bestTok = -1;
      for (const [m, tok] of cModels.entries()) {
        if (tok > bestTok) {
          bestTok = tok;
          primaryModel = m;
        }
      }
      const promptDenom = cIn + cCache;
      convList.push({
        conversationId: conv.conversationId,
        title: conv.title,
        primaryModel,
        primaryModelDisplay: formatModelInfo(primaryModel, liveLabels).displayName,
        turns: cTurns,
        toolCalls: cTools,
        spawnedSubagents: conv.spawnedSubagents,
        inputTokens: cIn,
        cacheReadTokens: cCache,
        outputTokens: cOut,
        totalTokens: cTot,
        cacheHitRate: promptDenom > 0 ? Number(((cCache / promptDenom) * 100).toFixed(1)) : 0,
        lastActiveAt: new Date(cLastTs || conv.lastTimestamp).toISOString(),
      });
    }
  }

  const leaderboard = [...modelMap.values()].map((m) => {
    const promptDenom = m.inputTokens + m.cacheReadTokens;
    const mq = modelQuotas?.get(m.model) || null;
    return {
      model: m.model,
      displayName: m.displayName,
      family: m.family,
      turns: m.turns,
      conversations: m.conversationIds.size,
      inputTokens: m.inputTokens,
      cacheReadTokens: m.cacheReadTokens,
      outputTokens: m.outputTokens,
      totalTokens: m.totalTokens,
      toolCalls: m.toolCalls,
      cacheHitRate: promptDenom > 0 ? Number(((m.cacheReadTokens / promptDenom) * 100).toFixed(1)) : 0,
      sharePercent: totalTokens > 0 ? Number(((m.totalTokens / totalTokens) * 100).toFixed(1)) : 0,
      avgTokensPerTurn: m.turns > 0 ? Math.round(m.totalTokens / m.turns) : 0,
      quota5hRemainingPercent: mq ? mq.remainingPercent : null,
      lastUsedAt: m.lastUsedMs ? new Date(m.lastUsedMs).toISOString() : null,
    };
  });

  const sorters = {
    totalTokens: (a, b) => b.totalTokens - a.totalTokens || b.turns - a.turns,
    turns: (a, b) => b.turns - a.turns || b.totalTokens - a.totalTokens,
    outputTokens: (a, b) => b.outputTokens - a.outputTokens || b.totalTokens - a.totalTokens,
    inputTokens: (a, b) => b.inputTokens - a.inputTokens || b.totalTokens - a.totalTokens,
    cacheHitRate: (a, b) => b.cacheHitRate - a.cacheHitRate || b.totalTokens - a.totalTokens,
    conversations: (a, b) => b.conversations - a.conversations || b.totalTokens - a.totalTokens,
    toolCalls: (a, b) => b.toolCalls - a.toolCalls || b.totalTokens - a.totalTokens,
    avgTokensPerTurn: (a, b) => b.avgTokensPerTurn - a.avgTokensPerTurn || b.totalTokens - a.totalTokens,
  };
  leaderboard.sort(sorters[sortBy] || sorters.totalTokens);
  leaderboard.forEach((row, idx) => {
    row.rank = idx + 1;
  });

  convList.sort((a, b) => b.totalTokens - a.totalTokens);
  const dailySeries = [...dailyMap.values()].sort((a, b) => a.date.localeCompare(b.date));
  const topTools = [...toolCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15)
    .map(([name, count]) => ({
      name,
      count,
      sharePercent: totalToolCalls > 0 ? Number(((count / totalToolCalls) * 100).toFixed(1)) : 0,
    }));

  const globalPromptDenom = totalInputTokens + totalCacheReadTokens;

  return {
    generatedAt: new Date().toISOString(),
    filters: { period, sortBy, modelFilter, search },
    diagnostics: {
      appDataDirs: scanResult.appDataDirs,
      totalFoundDirs: scanResult.totalFoundDirs,
      scannedTranscripts: scanResult.scannedTranscripts,
      permissionDeniedCount: scanResult.permissionDeniedCount,
      sandboxLimited: scanResult.permissionDeniedCount > 0,
    },
    quota: serializeQuotaForJson(scanResult.quota),
    summary: {
      totalTokens,
      inputTokens: totalInputTokens,
      cacheReadTokens: totalCacheReadTokens,
      cacheWriteTokens: totalCacheWriteTokens,
      outputTokens: totalOutputTokens,
      cacheHitRate:
        globalPromptDenom > 0 ? Number(((totalCacheReadTokens / globalPromptDenom) * 100).toFixed(1)) : 0,
      totalTurns,
      totalConversations: convList.length,
      totalToolCalls,
      activeDays: activeDays.size,
      distinctModels: leaderboard.length,
      avgTokensPerTurn: totalTurns > 0 ? Math.round(totalTokens / totalTurns) : 0,
    },
    leaderboard,
    dailySeries,
    hourlySeries,
    topTools,
    topConversations: convList.slice(0, topLimit),
  };
}

export function renderQuotaMarkdownSection(quota) {
  if (!quota || !quota.available || !quota.groups?.length) {
    return '';
  }

  const lines = ['### 🎯 账户模型配额剩余 (Usage Limits — Weekly & 5-Hour)'];
  if (quota.plan?.tierDescription || quota.plan?.planName) {
    const planTitle = quota.plan.tierDescription || quota.plan.planName;
    const creditNote =
      quota.plan.availablePromptCredits != null
        ? ` · 可用 Prompt Credits: ${quota.plan.availablePromptCredits}`
        : '';
    lines.push(`> 当前订阅等级：**${planTitle}**${creditNote}`, '');
  } else {
    lines.push('');
  }

  for (const g of quota.groups) {
    lines.push(`#### ${g.displayName}`);
    for (const b of g.buckets) {
      const icon = b.statusLevel === 'danger' ? '🔴' : b.statusLevel === 'warning' ? '🟡' : '🟢';
      const subText = b.description || b.resetCountdownZh || '';
      lines.push(
        `- ${icon} **${b.displayName}**：剩余 **${b.remainingPercent}%**${
          subText ? ` — _${subText}_` : ''
        }`
      );
    }
    lines.push('');
  }

  return lines.join('\n');
}

export function renderLeaderboardCsv(analytics) {
  const headers = [
    'Rank',
    'Model ID',
    'Display Name',
    'Family',
    'Total Tokens',
    'Share %',
    'Uncached Input Tokens',
    'Cache Read Tokens',
    'Output Tokens',
    'Cache Hit Rate %',
    'Turns',
    'Conversations',
    'Tool Calls',
    'Avg Tokens/Turn',
    '5h Quota Remaining %',
  ];
  const rows = analytics.leaderboard.map((r) => [
    r.rank,
    `"${r.model.replace(/"/g, '""')}"`,
    `"${r.displayName.replace(/"/g, '""')}"`,
    r.family,
    r.totalTokens,
    r.sharePercent,
    r.inputTokens,
    r.cacheReadTokens,
    r.outputTokens,
    r.cacheHitRate,
    r.turns,
    r.conversations,
    r.toolCalls,
    r.avgTokensPerTurn,
    r.quota5hRemainingPercent ?? '',
  ]);
  return [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
}

/**
 * Tech-forward Telemetry CSS using host-adaptive semantic variables (`color-mix` on `--primary`, `--card`, `--foreground`, etc.)
 * No `:root` color overrides — 100% compliant with Antigravity Light & Dark themes.
 */
const TECH_TELEMETRY_CSS = `
  .tech-grid-surface {
    background-color: var(--background);
    background-image:
      radial-gradient(color-mix(in srgb, var(--foreground) 7%, transparent) 1px, transparent 1px),
      linear-gradient(180deg, color-mix(in srgb, var(--primary) 5%, transparent) 0%, transparent 240px);
    background-size: 18px 18px, 100% 100%;
  }
  .hud-card {
    position: relative;
    background: linear-gradient(165deg, color-mix(in srgb, var(--primary) 4%, var(--card)) 0%, var(--card) 55%);
    border: 1px solid var(--card-border);
    border-radius: 12px;
    overflow: hidden;
    transition: border-color 0.2s ease, transform 0.2s ease, box-shadow 0.2s ease;
  }
  .hud-card::before {
    content: '';
    position: absolute;
    top: 0; left: 0; right: 0;
    height: 1px;
    background: linear-gradient(90deg, transparent 5%, color-mix(in srgb, var(--primary) 55%, transparent) 50%, transparent 95%);
    pointer-events: none;
  }
  .hud-card:hover {
    border-color: color-mix(in srgb, var(--primary) 42%, var(--card-border));
    box-shadow: 0 6px 24px -8px color-mix(in srgb, var(--primary) 18%, transparent);
  }
  .hud-podium-1 {
    background: linear-gradient(160deg, color-mix(in srgb, var(--warning, #eab308) 12%, var(--card)) 0%, var(--card) 62%);
    border-color: color-mix(in srgb, var(--warning, #eab308) 45%, var(--card-border));
  }
  .hud-podium-1::before {
    height: 2px;
    background: linear-gradient(90deg, transparent, var(--warning, #eab308), transparent);
  }
  .hud-podium-2 {
    background: linear-gradient(160deg, color-mix(in srgb, var(--primary) 10%, var(--card)) 0%, var(--card) 62%);
    border-color: color-mix(in srgb, var(--primary) 35%, var(--card-border));
  }
  .hud-podium-3 {
    background: linear-gradient(160deg, color-mix(in srgb, var(--chart-3, #8b5cf6) 10%, var(--card)) 0%, var(--card) 62%);
  }
  .hud-pill-group {
    background: color-mix(in srgb, var(--foreground) 4%, var(--card));
    border: 1px solid var(--card-border);
    border-radius: 10px;
    padding: 3px;
  }
  .hud-pill-active {
    background: linear-gradient(135deg, var(--primary), color-mix(in srgb, var(--primary) 78%, var(--chart-2, #6366f1)));
    color: var(--primary-foreground);
    box-shadow: 0 2px 10px color-mix(in srgb, var(--primary) 35%, transparent);
  }
  .pulse-dot {
    width: 7px;
    height: 7px;
    border-radius: 9999px;
    background: var(--success, #22c55e);
    box-shadow: 0 0 8px var(--success, #22c55e);
    animation: hudPulse 2.2s infinite ease-in-out;
  }
  @keyframes hudPulse {
    0%, 100% { opacity: 1; transform: scale(1); }
    50% { opacity: 0.45; transform: scale(0.85); }
  }
  .spectrum-bar {
    display: flex;
    overflow: hidden;
    border-radius: 9999px;
    background: color-mix(in srgb, var(--foreground) 7%, transparent);
  }
  .seg-in { background: var(--chart-1, #3b82f6); }
  .seg-cache { background: var(--success, #10b981); }
  .seg-out { background: var(--warning, #f59e0b); }
  .micro-label {
    font-size: 10px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--muted-foreground);
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  }
`;

/**
 * Shared JS helper snippet for precision Dual-Ring SVG Radial Gauges & Telemetry Quota Cards.
 */
const RING_HELPER_JS = `
function statusStrokeColor(statusLevel) {
  if (statusLevel === 'danger') return 'var(--error, #ef4444)';
  if (statusLevel === 'warning') return 'var(--warning, #f59e0b)';
  return 'var(--success, #22c55e)';
}

function renderRingSvg(pct, statusLevel, size = 46) {
  const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
  const cx = size / 2;
  const cy = size / 2;
  const outerR = cx - 2;
  const r = cx - 6.5;
  const c = 2 * Math.PI * r;
  const dash = ((clamped / 100) * c).toFixed(2);
  const gap = Math.max(0, c - (clamped / 100) * c).toFixed(2);
  const color = statusStrokeColor(statusLevel);
  return \`
    <div class="relative inline-flex items-center justify-center shrink-0" style="width:\${size}px;height:\${size}px">
      <svg width="\${size}" height="\${size}" viewBox="0 0 \${size} \${size}">
        <!-- Outer precision tick ring -->
        <circle cx="\${cx}" cy="\${cy}" r="\${outerR}" fill="transparent" stroke="color-mix(in srgb, var(--foreground) 12%, transparent)" stroke-width="1" stroke-dasharray="2 3" />
        <!-- Inner track -->
        <circle cx="\${cx}" cy="\${cy}" r="\${r}" fill="transparent" stroke="color-mix(in srgb, var(--foreground) 10%, transparent)" stroke-width="3.8" />
        <!-- Active glowing arc -->
        \${clamped > 0 ? \`<circle cx="\${cx}" cy="\${cy}" r="\${r}" fill="transparent" stroke="\${color}" stroke-width="3.8" stroke-linecap="round" stroke-dasharray="\${dash} \${gap}" transform="rotate(-90 \${cx} \${cy})" style="filter: drop-shadow(0 0 4px color-mix(in srgb, \${color} 55%, transparent));" />\` : ''}
      </svg>
      <span class="absolute font-mono font-bold tabular-nums text-[11px] text-[var(--foreground)]">\${clamped}%</span>
    </div>
  \`;
}

function renderQuotaGroupsHtml(quota, compact = false) {
  if (!quota || !quota.available || !Array.isArray(quota.groups) || !quota.groups.length) return '';
  return quota.groups.map((g, gIdx) => {
    const groupTag = /gemini/i.test(g.displayName) ? 'CORE // GEMINI' : 'PARTNER // 3P';
    const rows = (g.buckets || []).map(b => {
      const sub = b.description || b.resetCountdownZh || (b.remainingPercent === 100 ? 'Quota pool nominal · Full capacity available' : '');
      const color = statusStrokeColor(b.statusLevel);
      const winTag = b.window === 'weekly' ? '7D WINDOW' : '5H BURST';
      return \`
        <div class="flex items-center justify-between gap-4 \${compact ? 'px-3.5 py-2.5' : 'px-4 py-3.5'} border-b border-[var(--card-border)] last:border-b-0 hover:bg-[color-mix(in_srgb,var(--primary)_3%,transparent)] transition-colors">
          <div class="min-w-0 flex-1 space-y-1.5">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="font-semibold text-xs sm:text-sm text-[var(--foreground)]">\${esc(b.displayName)}</span>
              <span class="px-1.5 py-0.2 rounded text-[10px] font-mono tracking-wider border border-[var(--card-border)] text-[var(--muted-foreground)]">\${winTag}</span>
            </div>
            \${sub ? \`<div class="text-xs text-[var(--muted-foreground)] truncate" title="\${esc(sub)}">\${esc(sub)}</div>\` : ''}
            <div class="h-1.5 w-full max-w-md rounded-full overflow-hidden" style="background:color-mix(in srgb, var(--foreground) 8%, transparent)">
              <div class="h-full rounded-full transition-all duration-300" style="width:\${b.remainingPercent}%;background:\${color};box-shadow:0 0 8px color-mix(in srgb, \${color} 50%, transparent)"></div>
            </div>
          </div>
          <div class="flex items-center gap-3 shrink-0">
            <div class="text-right hidden sm:block font-mono tabular-nums">
              <div class="text-sm font-bold text-[var(--foreground)]">\${b.remainingPercent}%</div>
              <div class="text-[10px] text-[var(--muted-foreground)]">REMAINING</div>
            </div>
            \${renderRingSvg(b.remainingPercent, b.statusLevel, compact ? 42 : 48)}
          </div>
        </div>
      \`;
    }).join('');

    return \`
      <div class="hud-card">
        <div class="px-4 py-2.5 border-b border-[var(--card-border)] flex items-center justify-between gap-2" style="background:color-mix(in srgb, var(--foreground) 2.5%, transparent)">
          <div class="flex items-center gap-2 min-w-0">
            <span class="font-bold text-xs sm:text-sm text-[var(--foreground)] truncate">\${esc(g.displayName)}</span>
            \${g.description ? \`<span class="text-[var(--muted-foreground)] cursor-help text-xs" title="\${esc(g.description)}">ⓘ</span>\` : ''}
          </div>
          <span class="micro-label shrink-0">\${groupTag}</span>
        </div>
        <div>\${rows}</div>
      </div>
    \`;
  }).join('');
}
`;

export function buildInteractiveHtml(scanOrQuota, mode = 'full-dashboard', initialPeriod = 'all') {
  if (mode === 'inline-quota') {
    const quota = scanOrQuota.quota ? serializeQuotaForJson(scanOrQuota.quota) : serializeQuotaForJson(scanOrQuota);
    const safeQuota = JSON.stringify(quota).replace(/<\/script/gi, '<\\/script');
    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <script src="https://www.gstatic.com/antigravity/web/dev/tailwindcss.min.js"></script>
  <style>${TECH_TELEMETRY_CSS}</style>
</head>
<body class="bg-transparent text-[var(--foreground)] antialiased p-0 m-0 text-xs">
  <div id="root" class="py-2 space-y-2.5"></div>
  <script>
    const QUOTA = ${safeQuota};
    function esc(s) {
      return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    }
    ${RING_HELPER_JS}
    const planLabel = QUOTA.plan?.tierDescription || QUOTA.plan?.planName || 'ACTIVE';
    const credits = QUOTA.plan?.availablePromptCredits != null ? \` · CREDITS \${QUOTA.plan.availablePromptCredits}\` : '';
    const header = \`
      <div class="flex items-center justify-between gap-2 pb-1.5 border-b border-[var(--card-border)] font-mono">
        <div class="flex items-center gap-2">
          <span class="pulse-dot"></span>
          <span class="font-bold tracking-wide text-[var(--foreground)]">SYS.QUOTA // \${esc(planLabel.toUpperCase())}</span>
          <span class="text-[var(--muted-foreground)] hidden sm:inline">\${esc(credits)}</span>
        </div>
        <span class="text-[11px] text-[var(--muted-foreground)] tabular-nums">SYNC \${esc(new Date(QUOTA.fetchedAt || Date.now()).toLocaleTimeString())}</span>
      </div>\`;
    document.getElementById('root').innerHTML = QUOTA.available
      ? header + '<div class="grid grid-cols-1 gap-2.5">' + renderQuotaGroupsHtml(QUOTA, true) + '</div>'
      : '<div class="hud-card p-4 text-center text-[var(--muted-foreground)] font-mono">TELEMETRY OFFLINE // ' + esc(QUOTA.reason || '') + '</div>';
  </script>
</body>
</html>`;
  }

  const scanResult = scanOrQuota;
  const periods = {
    today: aggregateDataset(scanResult, { period: 'today', top: 50 }),
    '7d': aggregateDataset(scanResult, { period: '7d', top: 50 }),
    '30d': aggregateDataset(scanResult, { period: '30d', top: 50 }),
    all: aggregateDataset(scanResult, { period: 'all', top: 50 }),
  };

  const safeJson = JSON.stringify({
    initialPeriod: ['today', '7d', '30d', 'all'].includes(initialPeriod) ? initialPeriod : 'all',
    quota: serializeQuotaForJson(scanResult.quota),
    periods,
  }).replace(/<\/script/gi, '<\\/script');

  if (mode === 'inline-leaderboard') {
    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <script src="https://www.gstatic.com/antigravity/web/dev/tailwindcss.min.js"></script>
  <style>${TECH_TELEMETRY_CSS}</style>
</head>
<body class="bg-transparent text-[var(--foreground)] antialiased p-0 m-0 text-xs">
  <div id="root" class="py-2 space-y-2.5"></div>
  <script>
    const PAYLOAD = ${safeJson};
    let period = PAYLOAD.initialPeriod || 'all';
    let sortBy = 'totalTokens';

    function fmt(n) {
      const v = Number(n) || 0;
      if (v >= 1e9) return (v / 1e9).toFixed(2) + 'B';
      if (v >= 1e6) return (v / 1e6).toFixed(2) + 'M';
      if (v >= 1e3) return (v / 1e3).toFixed(1) + 'K';
      return String(v);
    }
    function esc(s) {
      return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    }

    function render() {
      const data = PAYLOAD.periods[period] || PAYLOAD.periods.all;
      const rows = [...data.leaderboard];
      const sorters = {
        totalTokens: (a, b) => b.totalTokens - a.totalTokens,
        turns: (a, b) => b.turns - a.turns,
        outputTokens: (a, b) => b.outputTokens - a.outputTokens,
        cacheHitRate: (a, b) => b.cacheHitRate - a.cacheHitRate,
      };
      rows.sort(sorters[sortBy] || sorters.totalTokens);

      const periodBtns = [['today','24H'],['7d','7D'],['30d','30D'],['all','ALL']].map(([k, label]) =>
        \`<button data-p="\${k}" class="px-2.5 py-0.5 rounded-md font-mono text-[11px] transition-all \${period===k ? 'hud-pill-active font-bold' : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'}">\${label}</button>\`
      ).join('');

      const sortBtns = [['totalTokens','TOKENS'],['turns','TURNS'],['outputTokens','OUTPUT'],['cacheHitRate','CACHE%']].map(([k, label]) =>
        \`<button data-s="\${k}" class="px-2 py-0.5 rounded font-mono text-[10.5px] border transition-colors \${sortBy===k ? 'border-[var(--primary)] text-[var(--foreground)] font-bold bg-[var(--card)]' : 'border-[var(--card-border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'}">\${label}</button>\`
      ).join('');

      const listHtml = rows.length === 0
        ? '<div class="py-6 text-center text-[var(--muted-foreground)] font-mono">NO TELEMETRY IN SELECTED WINDOW</div>'
        : rows.slice(0, 6).map((r, idx) => {
            const rankTag = idx === 0 ? '01' : idx === 1 ? '02' : idx === 2 ? '03' : String(idx + 1).padStart(2, '0');
            const rankColor = idx === 0 ? 'text-[var(--warning,#eab308)]' : idx === 1 ? 'text-[var(--primary)]' : 'text-[var(--muted-foreground)]';
            const tot = Math.max(1, r.totalTokens);
            const inW = ((r.inputTokens / tot) * 100).toFixed(1);
            const caW = ((r.cacheReadTokens / tot) * 100).toFixed(1);
            const outW = ((r.outputTokens / tot) * 100).toFixed(1);
            return \`
              <div class="flex items-center justify-between gap-3 px-3 py-2 border-b border-[var(--card-border)] last:border-b-0 hover:bg-[color-mix(in_srgb,var(--primary)_4%,transparent)]">
                <div class="flex items-center gap-2.5 min-w-0">
                  <span class="font-mono font-bold text-xs w-6 shrink-0 \${rankColor}">#\${rankTag}</span>
                  <div class="min-w-0">
                    <div class="font-semibold truncate">\${esc(r.displayName)}</div>
                    <div class="text-[11px] text-[var(--muted-foreground)] font-mono truncate">\${esc(r.model)}</div>
                  </div>
                </div>
                <div class="flex items-center gap-4 shrink-0 font-mono tabular-nums">
                  <div class="w-24 hidden sm:block">
                    <div class="spectrum-bar h-1.5">
                      <div class="seg-in" style="width:\${inW}%"></div>
                      <div class="seg-cache" style="width:\${caW}%"></div>
                      <div class="seg-out" style="width:\${outW}%"></div>
                    </div>
                    <div class="flex justify-between text-[10px] text-[var(--muted-foreground)] mt-0.5">
                      <span>SHARE</span><span>\${r.sharePercent}%</span>
                    </div>
                  </div>
                  <div class="text-right min-w-[66px]">
                    <div class="font-bold text-[var(--foreground)]">\${fmt(r.totalTokens)}</div>
                    <div class="text-[10px] text-[var(--muted-foreground)]">\${r.turns} TURNS</div>
                  </div>
                  <div class="text-right min-w-[48px]">
                    <span class="px-1.5 py-0.5 rounded border border-[var(--card-border)] text-[var(--success)] font-bold text-[11px]">\${r.cacheHitRate}%</span>
                  </div>
                </div>
              </div>\`;
          }).join('');

      document.getElementById('root').innerHTML = \`
        <div class="flex flex-wrap items-center justify-between gap-2 pb-1.5">
          <div class="flex items-center gap-2">
            <span class="pulse-dot"></span>
            <span class="font-mono font-bold tracking-wide">LEADERBOARD // MATRIX</span>
            <div class="hud-pill-group inline-flex items-center gap-0.5 ml-1">\${periodBtns}</div>
          </div>
          <div class="flex items-center gap-1">\${sortBtns}</div>
        </div>
        <div class="hud-card">
          <div class="px-3 py-1.5 border-b border-[var(--card-border)] flex items-center justify-between font-mono text-[11px] text-[var(--muted-foreground)]" style="background:color-mix(in srgb, var(--foreground) 2.5%, transparent)">
            <span>TOTAL: <strong class="text-[var(--foreground)]">\${fmt(data.summary.totalTokens)}</strong> TOKENS · \${data.summary.totalConversations} CONVS</span>
            <span>CACHE HIT: <strong class="text-[var(--success)]">\${data.summary.cacheHitRate}%</strong></span>
          </div>
          <div>\${listHtml}</div>
        </div>
      \`;

      document.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { period = b.dataset.p; render(); });
      document.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { sortBy = b.dataset.s; render(); });
    }
    render();
  </script>
</body>
</html>`;
  }

  // Tech-Forward Standalone Mission-Control Usage Console
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <title>Antigravity Usage Telemetry Console</title>
  <script src="https://www.gstatic.com/antigravity/web/dev/tailwindcss.min.js"></script>
  <style>${TECH_TELEMETRY_CSS}</style>
</head>
<body class="tech-grid-surface text-[var(--foreground)] antialiased p-4 sm:p-6 m-0 text-xs">
  <div id="root" class="max-w-6xl mx-auto space-y-5"></div>
  <script>
    const PAYLOAD = ${safeJson};
    let period = PAYLOAD.initialPeriod || 'all';
    let tab = PAYLOAD.quota?.available ? 'console' : 'leaderboard';
    let sortBy = 'totalTokens';
    let search = '';
    let activeDayIdx = -1;

    function fmt(n) {
      const v = Number(n) || 0;
      if (v >= 1e9) return (v / 1e9).toFixed(2) + 'B';
      if (v >= 1e6) return (v / 1e6).toFixed(2) + 'M';
      if (v >= 1e3) return (v / 1e3).toFixed(1) + 'K';
      return String(v);
    }
    function exact(n) { return (Number(n) || 0).toLocaleString(); }
    function esc(s) {
      return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    }
    ${RING_HELPER_JS}

    function exportCsv(rows) {
      const hdr = ['Rank','Model','DisplayName','Family','TotalTokens','Share%','InputTokens','CacheReadTokens','OutputTokens','CacheHitRate%','Turns','Conversations','ToolCalls','Quota5hRemaining%'];
      const lines = [hdr.join(','), ...rows.map((r, i) => [
        i+1, '"' + r.model + '"', '"' + r.displayName + '"', r.family, r.totalTokens, r.sharePercent,
        r.inputTokens, r.cacheReadTokens, r.outputTokens, r.cacheHitRate, r.turns, r.conversations, r.toolCalls, r.quota5hRemainingPercent ?? ''
      ].join(','))];
      const blob = new Blob(['\\uFEFF' + lines.join('\\n')], { type: 'text/csv;charset=utf-8;' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'antigravity-telemetry-' + period + '.csv';
      a.click();
    }

    function renderDonutMatrix(rows, totalTokens) {
      if (!rows.length) return '<div class="py-8 text-center font-mono text-[var(--muted-foreground)]">NO MODEL SHARE TELEMETRY</div>';
      const palette = [
        'var(--chart-1, #3b82f6)',
        'var(--chart-2, #8b5cf6)',
        'var(--success, #10b981)',
        'var(--warning, #f59e0b)',
        'var(--chart-4, #ec4899)',
        'var(--chart-5, #06b6d4)'
      ];
      const size = 152, cx = 76, cy = 76, r = 54;
      const circ = 2 * Math.PI * r;
      let offset = 0;
      const arcs = rows.slice(0, 6).map((row, idx) => {
        const len = (Math.max(0, row.sharePercent) / 100) * circ;
        const gap = Math.max(0, circ - len);
        const col = palette[idx % palette.length];
        const svgArc = \`<circle cx="\${cx}" cy="\${cy}" r="\${r}" fill="transparent" stroke="\${col}" stroke-width="15" stroke-dasharray="\${len.toFixed(2)} \${gap.toFixed(2)}" stroke-dashoffset="\${(-offset).toFixed(2)}" transform="rotate(-90 \${cx} \${cy})" />\`;
        offset += len;
        return svgArc;
      }).join('');

      const legend = rows.slice(0, 6).map((row, idx) => {
        const col = palette[idx % palette.length];
        return \`
          <div class="flex items-center justify-between gap-2 py-1 border-b border-[var(--card-border)] last:border-b-0 font-mono">
            <div class="flex items-center gap-2 min-w-0">
              <span class="w-2.5 h-2.5 rounded-sm shrink-0" style="background:\${col}"></span>
              <span class="truncate font-sans font-medium">\${esc(row.displayName)}</span>
            </div>
            <span class="tabular-nums font-bold shrink-0">\${row.sharePercent}% <span class="text-[var(--muted-foreground)] font-normal">(\${fmt(row.totalTokens)})</span></span>
          </div>\`;
      }).join('');

      return \`
        <div class="flex flex-col sm:flex-row items-center gap-5">
          <div class="relative shrink-0" style="width:\${size}px;height:\${size}px">
            <svg width="\${size}" height="\${size}" viewBox="0 0 \${size} \${size}">
              <circle cx="\${cx}" cy="\${cy}" r="67" fill="transparent" stroke="color-mix(in srgb, var(--foreground) 10%, transparent)" stroke-width="1" stroke-dasharray="2 3" />
              <circle cx="\${cx}" cy="\${cy}" r="\${r}" fill="transparent" stroke="color-mix(in srgb, var(--foreground) 8%, transparent)" stroke-width="15" />
              \${arcs}
            </svg>
            <div class="absolute inset-0 flex flex-col items-center justify-center font-mono">
              <span class="text-base font-bold tabular-nums">\${rows.length}</span>
              <span class="text-[9.5px] tracking-widest text-[var(--muted-foreground)]">MODELS</span>
            </div>
          </div>
          <div class="flex-1 w-full space-y-0.5">\${legend}</div>
        </div>\`;
    }

    function render() {
      const data = PAYLOAD.periods[period] || PAYLOAD.periods.all;
      const q = PAYLOAD.quota;
      const s = data.summary;
      const rows = [...data.leaderboard];
      const sorters = {
        totalTokens: (a, b) => b.totalTokens - a.totalTokens,
        turns: (a, b) => b.turns - a.turns,
        outputTokens: (a, b) => b.outputTokens - a.outputTokens,
        inputTokens: (a, b) => b.inputTokens - a.inputTokens,
        cacheHitRate: (a, b) => b.cacheHitRate - a.cacheHitRate,
        conversations: (a, b) => b.conversations - a.conversations,
        toolCalls: (a, b) => b.toolCalls - a.toolCalls,
      };
      rows.sort(sorters[sortBy] || sorters.totalTokens);

      const periodBtns = [['today','24H // 今日'],['7d','7D // 近7天'],['30d','30D // 近30天'],['all','ALL // 全量']].map(([k, label]) =>
        \`<button data-p="\${k}" class="px-3 py-1 rounded-lg font-mono text-[11px] transition-all \${period===k ? 'hud-pill-active font-bold' : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'}">\${label}</button>\`
      ).join('');

      const tabBtns = [
        ['console', '⚡ COMMAND OVERVIEW // 总览与限额'],
        ['leaderboard', '🏆 MODEL MATRIX // 模型排行榜 (' + rows.length + ')'],
        ['trends', '📈 CHRONO TELEMETRY // 趋势与脉冲'],
        ['conversations', '💬 SESSION LOGS // 高消耗会话 (' + data.topConversations.length + ')']
      ].map(([k, label]) =>
        \`<button data-t="\${k}" class="px-3.5 py-2.5 font-mono text-[11.5px] font-semibold border-b-2 whitespace-nowrap transition-colors \${tab===k ? 'border-[var(--primary)] text-[var(--foreground)] bg-[color-mix(in_srgb,var(--primary)_6%,transparent)]' : 'border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)]'}">\${label}</button>\`
      ).join('');

      let bodyHtml = '';

      if (tab === 'console') {
        const tot = Math.max(1, s.totalTokens);
        const inPct = ((s.inputTokens / tot) * 100).toFixed(1);
        const cachePct = ((s.cacheReadTokens / tot) * 100).toFixed(1);
        const outPct = ((s.outputTokens / tot) * 100).toFixed(1);
        const maxTool = Math.max(1, ...data.topTools.map(t => t.count));

        const toolRows = data.topTools.slice(0, 8).map((t, i) => \`
          <div class="space-y-1">
            <div class="flex justify-between items-center font-mono text-[11.5px]">
              <span class="font-semibold text-[var(--foreground)]"><span class="text-[var(--muted-foreground)] mr-1.5">\${String(i+1).padStart(2,'0')}</span>\${esc(t.name)}</span>
              <span class="text-[var(--muted-foreground)] tabular-nums">\${exact(t.count)} <span class="text-[10px]">(\${t.sharePercent}%)</span></span>
            </div>
            <div class="h-1.5 rounded-full overflow-hidden" style="background:color-mix(in srgb, var(--foreground) 8%, transparent)">
              <div class="h-full rounded-full" style="width:\${((t.count / maxTool) * 100).toFixed(1)}%;background:linear-gradient(90deg, var(--primary), var(--chart-2, #8b5cf6))"></div>
            </div>
          </div>\`).join('');

        const quotaBlock = q?.available
          ? \`<div class="grid grid-cols-1 lg:grid-cols-2 gap-4">\${renderQuotaGroupsHtml(q, false)}</div>\`
          : \`<div class="hud-card p-5 text-center font-mono text-[var(--muted-foreground)]">LIVE QUOTA TELEMETRY UNAVAILABLE (\${esc(q?.reason || '')})</div>\`;

        bodyHtml = \`
          \${quotaBlock}

          <div class="hud-card p-4 space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div class="micro-label">CONTEXT SPECTRUM // PROMPT CACHE EFFICIENCY</div>
                <div class="font-bold text-sm mt-0.5">Token 吞吐光谱与缓存复用率</div>
              </div>
              <span class="px-2.5 py-1 rounded-md font-mono font-bold text-xs border border-[var(--card-border)] text-[var(--success)]" style="background:color-mix(in srgb, var(--success, #10b981) 10%, transparent)">CACHE HIT \${s.cacheHitRate}%</span>
            </div>
            <div class="spectrum-bar h-3">
              <div class="seg-in" style="width:\${inPct}%" title="Uncached Input: \${inPct}%"></div>
              <div class="seg-cache" style="width:\${cachePct}%" title="Cache Read: \${cachePct}%"></div>
              <div class="seg-out" style="width:\${outPct}%" title="Model Output: \${outPct}%"></div>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 font-mono text-xs tabular-nums">
              <div class="flex items-center gap-2"><span class="w-2.5 h-2.5 rounded-sm seg-in"></span><span>UNCACHED INPUT: <strong>\${fmt(s.inputTokens)}</strong> (\${inPct}%)</span></div>
              <div class="flex items-center gap-2"><span class="w-2.5 h-2.5 rounded-sm seg-cache"></span><span>CACHE READ: <strong>\${fmt(s.cacheReadTokens)}</strong> (\${cachePct}%)</span></div>
              <div class="flex items-center gap-2"><span class="w-2.5 h-2.5 rounded-sm seg-out"></span><span>OUTPUT STREAM: <strong>\${fmt(s.outputTokens)}</strong> (\${outPct}%)</span></div>
            </div>
          </div>

          <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div class="hud-card p-4 space-y-3">
              <div class="flex items-center justify-between">
                <div>
                  <div class="micro-label">ALLOCATION // SHARE MATRIX</div>
                  <div class="font-bold text-sm mt-0.5">模型算力份额矩阵</div>
                </div>
                <span class="font-mono text-xs text-[var(--muted-foreground)]">\${rows.length} ACTIVE</span>
              </div>
              \${renderDonutMatrix(rows, s.totalTokens)}
            </div>

            <div class="hud-card p-4 space-y-3">
              <div class="flex items-center justify-between">
                <div>
                  <div class="micro-label">AGENT EXECUTION // TOOL INVOCATIONS</div>
                  <div class="font-bold text-sm mt-0.5">高频工具调用遥测 Top 8</div>
                </div>
                <span class="font-mono text-xs text-[var(--muted-foreground)]">\${exact(s.totalToolCalls)} CALLS</span>
              </div>
              <div class="space-y-2.5">\${toolRows || '<div class="py-6 text-center font-mono text-[var(--muted-foreground)]">NO TOOL CALLS LOGGED</div>'}</div>
            </div>
          </div>
        \`;
      } else if (tab === 'leaderboard') {
        const podium = rows.slice(0, 3).map((m, i) => {
          const rankCode = ['🥇 #01 // APEX', '🥈 #02 // CORE', '🥉 #03 // NODE'][i];
          const tot = Math.max(1, m.totalTokens);
          const inW = ((m.inputTokens / tot) * 100).toFixed(1);
          const caW = ((m.cacheReadTokens / tot) * 100).toFixed(1);
          const outW = ((m.outputTokens / tot) * 100).toFixed(1);
          return \`
            <div class="hud-card hud-podium-\${i+1} p-4 space-y-3">
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0">
                  <div class="text-sm font-bold truncate">\${esc(m.displayName)}</div>
                  <div class="font-mono text-[11px] text-[var(--muted-foreground)] truncate">\${esc(m.model)}</div>
                </div>
                <span class="px-2 py-0.5 rounded font-mono text-[10.5px] font-bold border border-[var(--card-border)] bg-[var(--background)] shrink-0">\${rankCode}</span>
              </div>
              <div class="flex items-baseline justify-between font-mono tabular-nums">
                <div class="text-2xl font-extrabold tracking-tight">\${fmt(m.totalTokens)}</div>
                <span class="text-xs text-[var(--primary)] font-bold">\${m.sharePercent}% SHARE</span>
              </div>
              <div class="spectrum-bar h-1.5">
                <div class="seg-in" style="width:\${inW}%"></div>
                <div class="seg-cache" style="width:\${caW}%"></div>
                <div class="seg-out" style="width:\${outW}%"></div>
              </div>
              <div class="grid grid-cols-4 gap-2 pt-2 border-t border-[var(--card-border)] font-mono tabular-nums text-[11px]">
                <div><div class="text-[9.5px] text-[var(--muted-foreground)]">TURNS</div><div class="font-bold">\${exact(m.turns)}</div></div>
                <div><div class="text-[9.5px] text-[var(--muted-foreground)]">OUTPUT</div><div class="font-bold">\${fmt(m.outputTokens)}</div></div>
                <div><div class="text-[9.5px] text-[var(--muted-foreground)]">CACHE</div><div class="font-bold text-[var(--success)]">\${m.cacheHitRate}%</div></div>
                <div><div class="text-[9.5px] text-[var(--muted-foreground)]">5H REM</div><div class="font-bold">\${m.quota5hRemainingPercent != null ? m.quota5hRemainingPercent + '%' : '—'}</div></div>
              </div>
            </div>\`;
        }).join('');

        const sortBar = [['totalTokens','TOTAL TOKENS'],['turns','TURNS'],['outputTokens','OUTPUT'],['inputTokens','UNCACHED IN'],['cacheHitRate','CACHE HIT %'],['conversations','SESSIONS'],['toolCalls','TOOLS']].map(([k, l]) =>
          \`<button data-s="\${k}" class="px-2.5 py-1 rounded-md font-mono text-[10.5px] border transition-all \${sortBy===k ? 'hud-pill-active border-transparent font-bold' : 'border-[var(--card-border)] bg-[var(--card)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'}">\${l}</button>\`
        ).join('');

        const trs = rows.map((r, i) => {
          const tot = Math.max(1, r.totalTokens);
          const inW = ((r.inputTokens / tot) * 100).toFixed(1);
          const caW = ((r.cacheReadTokens / tot) * 100).toFixed(1);
          const outW = ((r.outputTokens / tot) * 100).toFixed(1);
          return \`
          <tr class="border-b border-[var(--card-border)] last:border-b-0 hover:bg-[color-mix(in_srgb,var(--primary)_4%,transparent)] transition-colors">
            <td class="py-2.5 px-3 font-mono font-bold">#\${String(i+1).padStart(2,'0')}</td>
            <td class="py-2.5 px-3">
              <div class="font-semibold">\${esc(r.displayName)}</div>
              <div class="font-mono text-[11px] text-[var(--muted-foreground)]">\${esc(r.model)}</div>
            </td>
            <td class="py-2.5 px-3 font-mono tabular-nums text-right font-bold text-sm" title="\${exact(r.totalTokens)}">\${fmt(r.totalTokens)}</td>
            <td class="py-2.5 px-3 w-32">
              <div class="spectrum-bar h-1.5 mb-1">
                <div class="seg-in" style="width:\${inW}%"></div>
                <div class="seg-cache" style="width:\${caW}%"></div>
                <div class="seg-out" style="width:\${outW}%"></div>
              </div>
              <div class="font-mono text-[10.5px] text-right text-[var(--muted-foreground)]">\${r.sharePercent}%</div>
            </td>
            <td class="py-2.5 px-3 font-mono tabular-nums text-right">\${fmt(r.inputTokens)}</td>
            <td class="py-2.5 px-3 font-mono tabular-nums text-right">\${fmt(r.cacheReadTokens)}</td>
            <td class="py-2.5 px-3 font-mono tabular-nums text-right">\${fmt(r.outputTokens)}</td>
            <td class="py-2.5 px-3 font-mono tabular-nums text-right text-[var(--success)] font-bold">\${r.cacheHitRate}%</td>
            <td class="py-2.5 px-3 font-mono tabular-nums text-right">\${exact(r.turns)}</td>
            <td class="py-2.5 px-3 font-mono tabular-nums text-right">\${r.quota5hRemainingPercent != null ? r.quota5hRemainingPercent + '%' : '—'}</td>
          </tr>\`;
        }).join('');

        bodyHtml = \`
          \${rows.length ? \`<div class="grid grid-cols-1 md:grid-cols-3 gap-4">\${podium}</div>\` : ''}
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-1.5"><span class="micro-label mr-1">SORT BY //</span>\${sortBar}</div>
            <button id="csv-btn" class="px-3 py-1.5 rounded-lg border border-[var(--card-border)] bg-[var(--card)] hover:border-[var(--primary)] font-mono text-[11px] font-semibold">⬇ EXPORT CSV</button>
          </div>
          <div class="hud-card overflow-x-auto">
            <table class="w-full text-left border-collapse">
              <thead>
                <tr class="border-b border-[var(--card-border)] font-mono text-[10.5px] tracking-wider text-[var(--muted-foreground)]" style="background:color-mix(in srgb, var(--foreground) 3%, transparent)">
                  <th class="py-2.5 px-3">RANK</th>
                  <th class="py-2.5 px-3">MODEL IDENTIFIER</th>
                  <th class="py-2.5 px-3 text-right">TOTAL</th>
                  <th class="py-2.5 px-3 text-right">SPECTRUM / SHARE</th>
                  <th class="py-2.5 px-3 text-right">INPUT</th>
                  <th class="py-2.5 px-3 text-right">CACHE</th>
                  <th class="py-2.5 px-3 text-right">OUTPUT</th>
                  <th class="py-2.5 px-3 text-right">HIT %</th>
                  <th class="py-2.5 px-3 text-right">TURNS</th>
                  <th class="py-2.5 px-3 text-right">5H QUOTA</th>
                </tr>
              </thead>
              <tbody>\${trs || '<tr><td colspan="10" class="py-8 text-center font-mono text-[var(--muted-foreground)]">NO RECORDS</td></tr>'}</tbody>
            </table>
          </div>\`;
      } else if (tab === 'trends') {
        const days = data.dailySeries.slice(-30);
        const maxD = Math.max(1, ...days.map(d => d.totalTokens));
        const selDay = days[activeDayIdx >= 0 && activeDayIdx < days.length ? activeDayIdx : days.length - 1] || null;

        const dayBars = days.map((d, idx) => {
          const h = Math.max(6, Math.round((d.totalTokens / maxD) * 150));
          const tot = Math.max(1, d.totalTokens);
          const inH = ((d.inputTokens / tot) * 100).toFixed(1);
          const caH = ((d.cacheReadTokens / tot) * 100).toFixed(1);
          const outH = ((d.outputTokens / tot) * 100).toFixed(1);
          return \`
            <div data-didx="\${idx}" class="flex-1 min-w-[26px] max-w-[46px] flex flex-col items-center justify-end gap-1.5 cursor-pointer group">
              <div class="w-full rounded-t-md overflow-hidden flex flex-col-reverse transition-opacity group-hover:opacity-90 border border-[var(--card-border)]" style="height:\${h}px">
                <div class="seg-in" style="height:\${inH}%"></div>
                <div class="seg-cache" style="height:\${caH}%"></div>
                <div class="seg-out" style="height:\${outH}%"></div>
              </div>
              <span class="font-mono text-[10px] text-[var(--muted-foreground)] group-hover:text-[var(--foreground)]">\${esc(d.date.slice(5))}</span>
            </div>\`;
        }).join('');

        const maxH = Math.max(1, ...data.hourlySeries.map(h => h.turns));
        const hourBars = data.hourlySeries.map(h => {
          const bh = h.turns > 0 ? Math.max(6, Math.round((h.turns / maxH) * 128)) : 3;
          const activeStyle = h.turns > 0
            ? 'background:linear-gradient(180deg, var(--primary), color-mix(in srgb, var(--primary) 35%, transparent));box-shadow:0 0 8px color-mix(in srgb, var(--primary) 35%, transparent)'
            : 'background:color-mix(in srgb, var(--foreground) 8%, transparent)';
          return \`
            <div class="flex-1 min-w-[18px] flex flex-col items-center justify-end gap-1.5" title="\${String(h.hour).padStart(2,'0')}:00 — \${h.turns} turns (\${fmt(h.totalTokens)} tokens)">
              <div class="w-full rounded-t-sm" style="height:\${bh}px;\${activeStyle}"></div>
              <span class="font-mono text-[10px] text-[var(--muted-foreground)]">\${String(h.hour).padStart(2,'0')}</span>
            </div>\`;
        }).join('');

        bodyHtml = \`
          <div class="hud-card p-4 space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--card-border)] pb-2.5">
              <div>
                <div class="micro-label">CHRONO SPECTRUM // DAILY TOKEN BURN</div>
                <div class="font-bold text-sm mt-0.5">按日多通道消耗光谱（最近 \${days.length} 个活跃日）</div>
              </div>
              <div id="day-telemetry-banner" class="font-mono text-xs tabular-nums text-[var(--muted-foreground)]">
                \${selDay ? \`[\${esc(selDay.date)}] TOTAL <strong class="text-[var(--foreground)]">\${fmt(selDay.totalTokens)}</strong> · IN \${fmt(selDay.inputTokens)} · CACHE \${fmt(selDay.cacheReadTokens)} · OUT \${fmt(selDay.outputTokens)} · \${selDay.turns} TURNS\` : 'NO DATA'}
              </div>
            </div>
            <div class="flex items-end gap-2 h-48 pt-4 overflow-x-auto">\${dayBars || '<div class="font-mono text-[var(--muted-foreground)]">NO DAILY SERIES</div>'}</div>
          </div>

          <div class="hud-card p-4 space-y-3">
            <div class="flex items-center justify-between border-b border-[var(--card-border)] pb-2.5">
              <div>
                <div class="micro-label">DIURNAL CADENCE // 24-HOUR PULSE</div>
                <div class="font-bold text-sm mt-0.5">24 小时请求脉冲热力分布（本地时区）</div>
              </div>
              <span class="font-mono text-xs text-[var(--muted-foreground)]">PEAK TELEMETRY</span>
            </div>
            <div class="flex items-end gap-1.5 h-44 pt-4 overflow-x-auto">\${hourBars}</div>
          </div>\`;
      } else {
        const sq = search.trim().toLowerCase();
        const filtered = data.topConversations.filter(c =>
          !sq || c.title.toLowerCase().includes(sq) || c.conversationId.toLowerCase().includes(sq) || c.primaryModel.toLowerCase().includes(sq)
        );
        const cRows = filtered.map((c, idx) => \`
          <tr class="border-b border-[var(--card-border)] last:border-b-0 hover:bg-[color-mix(in_srgb,var(--primary)_4%,transparent)]">
            <td class="py-2.5 px-3 font-mono text-[var(--muted-foreground)]">#\${String(idx + 1).padStart(2,'0')}</td>
            <td class="py-2.5 px-3 max-w-sm">
              <div class="font-semibold truncate" title="\${esc(c.title)}">\${esc(c.title)}</div>
              <div class="font-mono text-[11px] text-[var(--muted-foreground)]">ID:\${esc(c.conversationId.slice(0,12))} · \${esc(c.lastActiveAt.slice(0,16).replace('T',' '))}</div>
            </td>
            <td class="py-2.5 px-3 font-mono text-xs">
              <span class="px-2 py-0.5 rounded border border-[var(--card-border)] bg-[var(--background)]">\${esc(c.primaryModelDisplay)}</span>
              \${c.spawnedSubagents > 0 ? '<span class="ml-1 px-1.5 py-0.5 rounded font-mono text-[10px] text-[var(--primary)] border border-[var(--card-border)]">+' + c.spawnedSubagents + ' SUBAGENTS</span>' : ''}
            </td>
            <td class="py-2.5 px-3 font-mono tabular-nums text-right font-bold">\${fmt(c.totalTokens)}</td>
            <td class="py-2.5 px-3 font-mono tabular-nums text-right">\${fmt(c.outputTokens)}</td>
            <td class="py-2.5 px-3 font-mono tabular-nums text-right text-[var(--success)] font-bold">\${c.cacheHitRate}%</td>
            <td class="py-2.5 px-3 font-mono tabular-nums text-right">\${c.turns}</td>
          </tr>\`).join('');

        bodyHtml = \`
          <div class="flex flex-wrap items-center justify-between gap-2">
            <input id="q-input" type="search" value="\${esc(search)}" placeholder="FILTER // 搜索会话标题、UUID 或模型标识..." class="px-3.5 py-1.5 rounded-lg border border-[var(--card-border)] bg-[var(--card)] text-[var(--foreground)] font-mono text-xs w-80 outline-none focus:border-[var(--primary)]" />
            <span class="font-mono text-xs text-[var(--muted-foreground)]">MATCHED \${filtered.length} SESSIONS</span>
          </div>
          <div class="hud-card overflow-x-auto">
            <table class="w-full text-left border-collapse">
              <thead>
                <tr class="border-b border-[var(--card-border)] font-mono text-[10.5px] tracking-wider text-[var(--muted-foreground)]" style="background:color-mix(in srgb, var(--foreground) 3%, transparent)">
                  <th class="py-2.5 px-3">#</th>
                  <th class="py-2.5 px-3">SESSION TRACE</th>
                  <th class="py-2.5 px-3">PRIMARY ENGINE</th>
                  <th class="py-2.5 px-3 text-right">TOTAL TOKENS</th>
                  <th class="py-2.5 px-3 text-right">OUTPUT</th>
                  <th class="py-2.5 px-3 text-right">CACHE HIT</th>
                  <th class="py-2.5 px-3 text-right">TURNS</th>
                </tr>
              </thead>
              <tbody>\${cRows || '<tr><td colspan="7" class="py-8 text-center font-mono text-[var(--muted-foreground)]">NO MATCHING SESSIONS</td></tr>'}</tbody>
            </table>
          </div>\`;
      }

      const planBadge = q?.plan?.tierDescription || q?.plan?.planName || 'LOCAL ENGINE';

      document.getElementById('root').innerHTML = \`
        <!-- Top Mission-Control Telemetry Header -->
        <header class="hud-card p-4 flex flex-wrap items-center justify-between gap-4">
          <div class="flex items-center gap-3.5">
            <div class="w-10 h-10 rounded-xl flex items-center justify-center font-mono font-black text-sm shrink-0" style="background:linear-gradient(135deg, var(--primary), var(--chart-2, #8b5cf6));color:var(--primary-foreground);box-shadow:0 4px 14px color-mix(in srgb, var(--primary) 40%, transparent)">
              AGY
            </div>
            <div>
              <div class="flex items-center gap-2">
                <span class="pulse-dot"></span>
                <span class="micro-label">ANTIGRAVITY // TELEMETRY CONSOLE v2.2</span>
                <span class="px-2 py-0.2 rounded font-mono text-[10px] font-bold border border-[var(--card-border)] text-[var(--primary)]">\${esc(planBadge.toUpperCase())}</span>
              </div>
              <h1 class="text-base sm:text-lg font-extrabold tracking-tight mt-0.5">配额限额、算力吞吐与模型排行榜中枢</h1>
            </div>
          </div>
          <div class="flex flex-col items-end gap-1.5">
            <div class="hud-pill-group inline-flex items-center gap-1">\${periodBtns}</div>
            <div class="font-mono text-[10.5px] text-[var(--muted-foreground)] tabular-nums">
              SCANNED \${data.diagnostics.scannedTranscripts} LOGS · SYNC \${esc(new Date(data.generatedAt).toLocaleTimeString())}
            </div>
          </div>
        </header>

        <!-- 5-Pod KPI Telemetry Strip -->
        <section class="grid grid-cols-2 md:grid-cols-5 gap-3 font-mono tabular-nums">
          <div class="hud-card p-3.5">
            <div class="micro-label">TOTAL_THROUGHPUT</div>
            <div class="text-xl font-extrabold mt-1 tracking-tight" title="\${exact(s.totalTokens)}">\${fmt(s.totalTokens)}</div>
            <div class="text-[11px] text-[var(--muted-foreground)] mt-1">\${s.distinctModels} ACTIVE ENGINES</div>
          </div>
          <div class="hud-card p-3.5">
            <div class="micro-label">CACHE_READ_HIT</div>
            <div class="text-xl font-extrabold mt-1 tracking-tight text-[var(--success)]">\${fmt(s.cacheReadTokens)}</div>
            <div class="text-[11px] text-[var(--muted-foreground)] mt-1">EFFICIENCY \${s.cacheHitRate}%</div>
          </div>
          <div class="hud-card p-3.5">
            <div class="micro-label">UNCACHED_INPUT</div>
            <div class="text-xl font-extrabold mt-1 tracking-tight">\${fmt(s.inputTokens)}</div>
            <div class="text-[11px] text-[var(--muted-foreground)] mt-1">FRESH CONTEXT</div>
          </div>
          <div class="hud-card p-3.5">
            <div class="micro-label">MODEL_OUTPUT</div>
            <div class="text-xl font-extrabold mt-1 tracking-tight">\${fmt(s.outputTokens)}</div>
            <div class="text-[11px] text-[var(--muted-foreground)] mt-1">AVG \${fmt(s.avgTokensPerTurn)} / TURN</div>
          </div>
          <div class="hud-card p-3.5 col-span-2 md:col-span-1">
            <div class="micro-label">EXEC_TELEMETRY</div>
            <div class="text-xl font-extrabold mt-1 tracking-tight">\${exact(s.totalTurns)} <span class="text-xs font-normal text-[var(--muted-foreground)]">TURNS</span></div>
            <div class="text-[11px] text-[var(--muted-foreground)] mt-1">\${exact(s.totalToolCalls)} TOOLS · \${s.activeDays}D</div>
          </div>
        </section>

        <!-- Navigation Matrix -->
        <nav class="flex gap-1 border-b border-[var(--card-border)] overflow-x-auto">\${tabBtns}</nav>

        <!-- Active Surface -->
        <main class="space-y-4">\${bodyHtml}</main>
      \`;

      document.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { period = b.dataset.p; render(); });
      document.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { tab = b.dataset.t; render(); });
      document.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { sortBy = b.dataset.s; render(); });
      document.querySelectorAll('[data-didx]').forEach(el => {
        el.onmouseenter = () => {
          const idx = Number(el.dataset.didx);
          const days = data.dailySeries.slice(-30);
          const d = days[idx];
          const banner = document.getElementById('day-telemetry-banner');
          if (d && banner) {
            activeDayIdx = idx;
            banner.innerHTML = \`[\${esc(d.date)}] TOTAL <strong class="text-[var(--foreground)]">\${fmt(d.totalTokens)}</strong> · IN \${fmt(d.inputTokens)} · CACHE \${fmt(d.cacheReadTokens)} · OUT \${fmt(d.outputTokens)} · \${d.turns} TURNS\`;
          }
        };
      });
      const csvBtn = document.getElementById('csv-btn');
      if (csvBtn) csvBtn.onclick = () => exportCsv(rows);
      const qInput = document.getElementById('q-input');
      if (qInput) {
        qInput.oninput = (e) => {
          search = e.target.value;
          const pos = e.target.selectionStart;
          render();
          const next = document.getElementById('q-input');
          if (next) { next.focus(); next.setSelectionRange(pos, pos); }
        };
      }
    }
    render();
  </script>
</body>
</html>`;
}
