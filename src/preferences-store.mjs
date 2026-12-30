import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  DEFAULT_PREFERENCES,
  normalizePreferences
} from './prompts.mjs';

export const PREFS_START_MARKER = '<!-- next-prompt:prefs:start -->';
export const PREFS_END_MARKER = '<!-- next-prompt:prefs:end -->';

export const DETAIL_GUIDANCE = Object.freeze({
  brief: '6-18 characters (3-8 English words), ultra-compact for instant one-click sending.',
  balanced: '15-45 characters, clear and specific.',
  detailed: '45-120 characters (hard cap 200), including concrete constraints, file paths, or acceptance checks.'
});

const STYLE_GUIDANCE = Object.freeze({
  default: 'natural, direct phrasing matching the default criteria.',
  engineering: 'action-oriented engineering next steps focused on running tests, fixing errors, code review, refactoring, or shipping.',
  exploratory: 'deep-dive follow-ups focused on underlying mechanisms, alternative tradeoffs, and edge cases.',
  casual: 'relaxed, conversational chat phrasing.'
});

function isUsablePath(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  return Boolean(trimmed) && !trimmed.includes('${');
}

function writeFileAtomic(filePath, content) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = path.join(
    dir,
    `.${path.basename(filePath)}.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2)}.tmp`
  );
  try {
    fs.writeFileSync(tmpPath, content, 'utf8');
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // Ignore cleanup errors
    }
    throw err;
  }
}

export function resolveDataDir(explicitDir) {
  if (isUsablePath(explicitDir)) {
    return path.resolve(explicitDir.trim());
  }
  if (isUsablePath(process.env.PLUGIN_DATA)) {
    return path.resolve(process.env.PLUGIN_DATA.trim());
  }
  return path.join(os.homedir(), '.gemini', 'antigravity', 'plugin_data', 'next-prompt');
}

export function resolvePluginRoot(explicitRoot, fallbackDir) {
  if (isUsablePath(explicitRoot)) {
    return path.resolve(explicitRoot.trim());
  }
  if (isUsablePath(fallbackDir)) {
    return path.resolve(fallbackDir.trim());
  }
  if (isUsablePath(process.env.PLUGIN_ROOT)) {
    return path.resolve(process.env.PLUGIN_ROOT.trim());
  }
  return path.join(os.homedir(), '.gemini', 'config', 'plugins', 'next-prompt');
}

export function getPrefsPath(dataDir) {
  return path.join(resolveDataDir(dataDir), 'prefs.json');
}

export function hasSavedPreferences(dataDir) {
  return fs.existsSync(getPrefsPath(dataDir));
}

export function readPreferences(dataDir) {
  const prefsPath = getPrefsPath(dataDir);
  try {
    const raw = fs.readFileSync(prefsPath, 'utf8');
    const parsed = JSON.parse(raw);
    return normalizePreferences(parsed, DEFAULT_PREFERENCES);
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export function formatRulesPreferenceBlock(prefs) {
  const p = normalizePreferences(prefs, DEFAULT_PREFERENCES);
  const countLine = p.count === 1
    ? '- Count: 1 follow-up option.'
    : `- Count: ${p.count} follow-up options.`;
  const lines = [
    PREFS_START_MARKER,
    '## Active Preferences',
    '',
    countLine,
    `- Detail (${p.detail}): ${DETAIL_GUIDANCE[p.detail]}`,
    `- Style (${p.style}): ${STYLE_GUIDANCE[p.style]}`
  ];
  if (p.customNote) {
    lines.push(`- Custom guidance: ${p.customNote}`);
  }
  lines.push(PREFS_END_MARKER);
  return lines.join('\n');
}

export function formatPreferencesSummary(prefs) {
  const p = normalizePreferences(prefs, DEFAULT_PREFERENCES);
  const parts = [
    `count=${p.count}`,
    `detail=${p.detail}`,
    `style=${p.style}`
  ];
  if (p.customNote) {
    parts.push(`customNote="${p.customNote}"`);
  }
  return parts.join(', ');
}

export function syncPreferencesToRules(pluginRoot, prefs) {
  const root = resolvePluginRoot(pluginRoot);
  const rulesPath = path.join(root, 'rules', 'AGENTS.md');
  const block = formatRulesPreferenceBlock(prefs);

  try {
    const existing = fs.readFileSync(rulesPath, 'utf8');
    const startIdx = existing.indexOf(PREFS_START_MARKER);
    const endIdx = startIdx === -1 ? -1 : existing.lastIndexOf(PREFS_END_MARKER);

    let nextContent;
    if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
      const before = existing.slice(0, startIdx);
      const after = existing.slice(endIdx + PREFS_END_MARKER.length);
      nextContent = `${before}${block}${after}`;
    } else {
      const trimmedEnd = existing.trimEnd();
      nextContent = trimmedEnd ? `${trimmedEnd}\n\n${block}\n` : `${block}\n`;
    }

    writeFileAtomic(rulesPath, nextContent);
    return true;
  } catch {
    return false;
  }
}

export function savePreferences(dataDir, pluginRoot, patch = {}) {
  const base = patch && patch.reset === true
    ? { ...DEFAULT_PREFERENCES }
    : readPreferences(dataDir);
  const preferences = normalizePreferences(patch, base);
  const prefsPath = getPrefsPath(dataDir);
  writeFileAtomic(prefsPath, JSON.stringify(preferences, null, 2) + '\n');
  const ruleSynced = syncPreferencesToRules(pluginRoot, preferences);
  return { preferences, ruleSynced };
}
