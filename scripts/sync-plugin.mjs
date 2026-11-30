import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const targetDir = path.join(os.homedir(), '.gemini', 'config', 'plugins', 'agy-usage-leaderboard');

const ITEMS_TO_SYNC = new Set([
  'plugin.json',
  'README.md',
  'assets',
  'lib',
  'skills',
  'sidecars',
]);

function copyRecursive(src, dest) {
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    const srcEntries = new Set(fs.readdirSync(src));
    // Prune stale children inside synced directories (e.g. old skills/usage-leaderboard)
    for (const existing of fs.readdirSync(dest)) {
      if (!srcEntries.has(existing)) {
        fs.rmSync(path.join(dest, existing), { recursive: true, force: true });
      }
    }
    for (const entry of srcEntries) {
      copyRecursive(path.join(src, entry), path.join(dest, entry));
    }
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

fs.mkdirSync(targetDir, { recursive: true });

// Remove any top-level stale items (mcp_config.json, server, dist, etc.) individually
for (const existing of fs.readdirSync(targetDir)) {
  if (!ITEMS_TO_SYNC.has(existing)) {
    fs.rmSync(path.join(targetDir, existing), { recursive: true, force: true });
  }
}

for (const rel of ITEMS_TO_SYNC) {
  const srcPath = path.join(rootDir, rel);
  if (!fs.existsSync(srcPath)) continue;
  copyRecursive(srcPath, path.join(targetDir, rel));
}

console.log(`[sync-plugin] Synced pure-Skills plugin cleanly to: ${targetDir}`);
