import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TARGET = path.join(os.homedir(), '.gemini', 'config', 'plugins', 'next-prompt');

const FILES_TO_COPY = [
  'plugin.json',
  'README.md',
  'mcp_config.json',
  'assets/logo.svg',
  'rules/AGENTS.md',
  'skills/next-prompt/SKILL.md',
  'dist/mcp-server.mjs',
  'dist/inline.html'
];

function collectRelativeFiles(baseDir, currentDir = baseDir, acc = []) {
  if (!fs.existsSync(currentDir)) return acc;
  for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
    const abs = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      collectRelativeFiles(baseDir, abs, acc);
    } else {
      acc.push(path.relative(baseDir, abs).split(path.sep).join('/'));
    }
  }
  return acc;
}

function pruneEmptyDirs(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      const sub = path.join(dir, entry.name);
      pruneEmptyDirs(sub);
      if (fs.readdirSync(sub).length === 0) {
        fs.rmdirSync(sub);
      }
    }
  }
}

function main() {
  for (const rel of FILES_TO_COPY) {
    const src = path.join(ROOT, rel);
    if (!fs.existsSync(src)) {
      throw new Error(`Missing build artifact: ${src}. Run "npm run build" first.`);
    }
  }

  fs.mkdirSync(TARGET, { recursive: true });

  // Remove any legacy/unmanaged files from previous plugin versions.
  const keepSet = new Set(FILES_TO_COPY);
  for (const existingRel of collectRelativeFiles(TARGET)) {
    if (!keepSet.has(existingRel)) {
      fs.rmSync(path.join(TARGET, existingRel), { force: true });
    }
  }
  pruneEmptyDirs(TARGET);

  for (const rel of FILES_TO_COPY) {
    const src = path.join(ROOT, rel);
    const dst = path.join(TARGET, rel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  }
  console.log(`Installed clean next-prompt inline plugin to ${TARGET}`);
}

main();
