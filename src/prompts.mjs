export const MAX_PROMPTS = 4;
export const MAX_PROMPT_LENGTH = 140;

export function normalizePrompts(rawList) {
  if (!Array.isArray(rawList)) return [];
  const out = [];
  const seen = new Set();
  for (const item of rawList) {
    const clean = String(item ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_PROMPT_LENGTH);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= MAX_PROMPTS) break;
  }
  return out;
}
