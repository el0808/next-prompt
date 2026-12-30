export const VERSION = '1.2.1';
export const MAX_PROMPTS = 4;
export const MAX_PROMPT_LENGTH = 200;
export const MAX_CUSTOM_NOTE_LENGTH = 120;

export const PREF_COUNTS = Object.freeze([1, 2, 3, 4]);
export const PREF_DETAILS = Object.freeze(['brief', 'balanced', 'detailed']);
export const PREF_STYLES = Object.freeze(['default', 'engineering', 'exploratory', 'casual']);

export const DEFAULT_PREFERENCES = Object.freeze({
  count: 3,
  detail: 'balanced',
  style: 'default',
  customNote: ''
});

function stripLeadingMarkdownMarkers(line) {
  let text = String(line ?? '').trim();
  let prev;
  do {
    prev = text;
    text = text
      .replace(/^(?:#+\s*|>+\s*|[-*+](?:\s+|$)|\d+\.(?:\s+|$))/, '')
      .trimStart();
  } while (text !== prev);
  return text;
}

export function sanitizeCustomNote(raw) {
  if (raw == null) return '';
  const withoutComments = String(raw).replace(/<!--|-->/g, ' ');
  const cleanedLines = withoutComments
    .split(/[\r\n\u2028\u2029]+/)
    .map(stripLeadingMarkdownMarkers)
    .filter(Boolean);
  const collapsed = cleanedLines.join(' ').replace(/\s+/g, ' ').trim();
  return stripLeadingMarkdownMarkers(collapsed).slice(0, MAX_CUSTOM_NOTE_LENGTH).trim();
}

export function normalizePreferences(raw, base = DEFAULT_PREFERENCES) {
  const safeBase = {
    count: PREF_COUNTS.includes(base?.count) ? base.count : DEFAULT_PREFERENCES.count,
    detail: PREF_DETAILS.includes(base?.detail) ? base.detail : DEFAULT_PREFERENCES.detail,
    style: PREF_STYLES.includes(base?.style) ? base.style : DEFAULT_PREFERENCES.style,
    customNote: typeof base?.customNote === 'string'
      ? sanitizeCustomNote(base.customNote)
      : DEFAULT_PREFERENCES.customNote
  };

  if (!raw || typeof raw !== 'object') {
    return safeBase;
  }

  return {
    count: PREF_COUNTS.includes(raw.count) ? raw.count : safeBase.count,
    detail: PREF_DETAILS.includes(raw.detail) ? raw.detail : safeBase.detail,
    style: PREF_STYLES.includes(raw.style) ? raw.style : safeBase.style,
    customNote: typeof raw.customNote === 'string'
      ? sanitizeCustomNote(raw.customNote)
      : safeBase.customNote
  };
}

export function normalizePrompts(rawList, maxCount = MAX_PROMPTS) {
  if (!Array.isArray(rawList)) return [];
  const limit = Math.floor(Math.min(Math.max(1, Number(maxCount) || MAX_PROMPTS), MAX_PROMPTS));
  const out = [];
  const seen = new Set();
  for (const item of rawList) {
    const clean = String(item ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_PROMPT_LENGTH);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= limit) break;
  }
  return out;
}
