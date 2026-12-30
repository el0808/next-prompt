import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { DEFAULT_PREFERENCES } from '../src/prompts.mjs';
import {
  getPrefsPath,
  hasSavedPreferences,
  readPreferences,
  syncPreferencesToRules,
  formatPreferencesSummary
} from '../src/preferences-store.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_TARGET = path.join(os.homedir(), '.gemini', 'config', 'plugins', 'next-prompt');
const DEFAULT_DATA_DIR = path.join(os.homedir(), '.gemini', 'antigravity', 'plugin_data', 'next-prompt');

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

function parseCliArgs(argv) {
  const { values } = parseArgs({
    args: argv,
    strict: true,
    allowPositionals: false,
    options: {
      'target-dir': { type: 'string' },
      'data-dir': { type: 'string' }
    }
  });
  const targetDir = values['target-dir'] === undefined ? '' : values['target-dir'].trim();
  const dataDir = values['data-dir'] === undefined ? '' : values['data-dir'].trim();
  if (values['target-dir'] !== undefined && !targetDir) {
    throw new Error('Missing value for --target-dir');
  }
  if (values['data-dir'] !== undefined && !dataDir) {
    throw new Error('Missing value for --data-dir');
  }
  return { targetDir, dataDir };
}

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
  const cliArgs = parseCliArgs(process.argv.slice(2));
  const targetDir = cliArgs.targetDir ? path.resolve(cliArgs.targetDir) : DEFAULT_TARGET;
  const dataDir = cliArgs.dataDir ? path.resolve(cliArgs.dataDir) : DEFAULT_DATA_DIR;

  for (const rel of FILES_TO_COPY) {
    const src = path.join(ROOT, rel);
    if (!fs.existsSync(src)) {
      throw new Error(`Missing build artifact: ${src}. Run "npm run build" first.`);
    }
  }

  fs.mkdirSync(targetDir, { recursive: true });

  // Remove any legacy/unmanaged files from previous plugin versions.
  const keepSet = new Set(FILES_TO_COPY);
  for (const existingRel of collectRelativeFiles(targetDir)) {
    if (!keepSet.has(existingRel)) {
      fs.rmSync(path.join(targetDir, existingRel), { force: true });
    }
  }
  pruneEmptyDirs(targetDir);

  for (const rel of FILES_TO_COPY) {
    const src = path.join(ROOT, rel);
    const dst = path.join(targetDir, rel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  }
  console.log(`Installed clean next-prompt inline plugin to ${targetDir}`);

  if (hasSavedPreferences(dataDir)) {
    const savedPrefs = readPreferences(dataDir);
    const synced = syncPreferencesToRules(targetDir, savedPrefs);
    if (!synced) {
      throw new Error(`Failed to re-apply saved preferences to ${path.join(targetDir, 'rules', 'AGENTS.md')}`);
    }
    console.log(
      `Preserved and re-applied saved preferences from ${getPrefsPath(dataDir)} (${formatPreferencesSummary(savedPrefs)})`
    );
  } else {
    const synced = syncPreferencesToRules(targetDir, DEFAULT_PREFERENCES);
    if (!synced) {
      throw new Error(`Failed to sync default preferences to ${path.join(targetDir, 'rules', 'AGENTS.md')}`);
    }
    console.log(
      `No saved preferences found in ${dataDir}; synced default preferences (${formatPreferencesSummary(DEFAULT_PREFERENCES)})`
    );
  }
}

main();
