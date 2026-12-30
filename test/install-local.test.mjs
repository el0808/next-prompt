import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const INSTALL_SCRIPT = path.join(ROOT, 'scripts', 'install-local.mjs');

const PREFS_START_MARKER = '<!-- next-prompt:prefs:start -->';
const PREFS_END_MARKER = '<!-- next-prompt:prefs:end -->';

const EXPECTED_FILES = [
  'README.md',
  'assets/logo.svg',
  'dist/inline.html',
  'dist/mcp-server.mjs',
  'mcp_config.json',
  'plugin.json',
  'rules/AGENTS.md',
  'skills/next-prompt/SKILL.md'
];

function createTempWorkspace() {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'next-prompt-install-test-'));
  const fakeHome = path.join(baseDir, 'home');
  const targetDir = path.join(baseDir, 'target-plugin');
  const dataDir = path.join(baseDir, 'plugin-data');
  fs.mkdirSync(fakeHome, { recursive: true });
  return {
    baseDir,
    fakeHome,
    targetDir,
    dataDir,
    cleanup() {
      fs.rmSync(baseDir, { recursive: true, force: true });
    }
  };
}

function runInstaller(args, { fakeHome, timeoutMs = 10000 }) {
  return new Promise((resolve, reject) => {
    const env = {
      ...process.env,
      HOME: fakeHome,
      USERPROFILE: fakeHome
    };
    delete env.PLUGIN_DATA;
    delete env.PLUGIN_ROOT;

    const proc = spawn(process.execPath, [INSTALL_SCRIPT, ...args], {
      cwd: ROOT,
      env,
      stdio: ['ignore', 'pipe', 'pipe']
    });

    let stdout = '';
    let stderr = '';
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      proc.kill('SIGKILL');
      reject(new Error(`Installer timed out after ${timeoutMs}ms\nstdout:\n${stdout}\nstderr:\n${stderr}`));
    }, timeoutMs);

    proc.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
    });
    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });
    proc.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    });
    proc.on('close', (code, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code, signal, stdout, stderr });
    });
  });
}

function listRelativeFiles(baseDir, currentDir = baseDir, acc = []) {
  if (!fs.existsSync(currentDir)) return acc;
  for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
    const abs = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      listRelativeFiles(baseDir, abs, acc);
    } else {
      acc.push(path.relative(baseDir, abs).split(path.sep).join('/'));
    }
  }
  return acc.sort();
}

function extractPrefsBlock(rulesContent) {
  const start = rulesContent.indexOf(PREFS_START_MARKER);
  const end = rulesContent.lastIndexOf(PREFS_END_MARKER);
  assert.notEqual(start, -1, 'rules/AGENTS.md should contain start marker');
  assert.notEqual(end, -1, 'rules/AGENTS.md should contain end marker');
  assert.ok(end > start, 'end marker should follow start marker');
  return rulesContent.slice(start, end + PREFS_END_MARKER.length);
}

test('upgrade install prunes legacy files/empty dirs and preserves existing saved preferences in rules/AGENTS.md', async (t) => {
  const ws = createTempWorkspace();
  t.after(() => ws.cleanup());

  // Seed target plugin folder with legacy v1.0/v1.1 artifacts, empty dirs, and an outdated AGENTS.md
  fs.mkdirSync(path.join(ws.targetDir, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(ws.targetDir, 'dist'), { recursive: true });
  fs.mkdirSync(path.join(ws.targetDir, 'rules'), { recursive: true });
  fs.mkdirSync(path.join(ws.targetDir, 'legacy-empty', 'nested'), { recursive: true });

  fs.writeFileSync(path.join(ws.targetDir, 'hooks.json'), '{"legacy":true}\n', 'utf8');
  fs.writeFileSync(path.join(ws.targetDir, 'scripts', 'run-node.sh'), '#!/bin/sh\necho legacy\n', 'utf8');
  fs.writeFileSync(path.join(ws.targetDir, 'dist', 'panel.html'), '<html>legacy panel</html>\n', 'utf8');
  fs.writeFileSync(path.join(ws.targetDir, 'rules', 'AGENTS.md'), '# Legacy v1.0 rules\n', 'utf8');

  // Seed saved user preferences in isolated data directory
  fs.mkdirSync(ws.dataDir, { recursive: true });
  const savedPrefs = {
    count: 2,
    detail: 'detailed',
    style: 'engineering',
    customNote: 'Always include unit test verification steps'
  };
  const prefsPath = path.join(ws.dataDir, 'prefs.json');
  fs.writeFileSync(prefsPath, JSON.stringify(savedPrefs, null, 2) + '\n', 'utf8');

  const result = await runInstaller(
    [`--target-dir=${ws.targetDir}`, `--data-dir=${ws.dataDir}`],
    { fakeHome: ws.fakeHome }
  );

  assert.equal(result.code, 0, `expected exit code 0, got ${result.code}\nstderr:\n${result.stderr}`);
  assert.equal(
    fs.existsSync(path.join(ws.fakeHome, '.gemini')),
    false,
    'installer must not write to default ~/.gemini when --target-dir is provided'
  );

  // Legacy files and emptied/empty directories are pruned
  assert.equal(fs.existsSync(path.join(ws.targetDir, 'hooks.json')), false, 'hooks.json should be pruned');
  assert.equal(fs.existsSync(path.join(ws.targetDir, 'scripts', 'run-node.sh')), false, 'scripts/run-node.sh should be pruned');
  assert.equal(fs.existsSync(path.join(ws.targetDir, 'scripts')), false, 'empty scripts/ dir should be pruned');
  assert.equal(fs.existsSync(path.join(ws.targetDir, 'dist', 'panel.html')), false, 'dist/panel.html should be pruned');
  assert.equal(fs.existsSync(path.join(ws.targetDir, 'legacy-empty')), false, 'empty legacy dir should be pruned');

  // All required v1.2.0 files exist cleanly and nothing extra remains
  assert.deepEqual(listRelativeFiles(ws.targetDir), EXPECTED_FILES);

  // Installed rules/AGENTS.md retains base v1.2.0 template and re-applies saved preferences
  const installedRules = fs.readFileSync(path.join(ws.targetDir, 'rules', 'AGENTS.md'), 'utf8');
  assert.match(installedRules, /# Inline Next Prompt Suggestions/);
  assert.match(installedRules, /configure_next_prompts/);

  const prefsBlock = extractPrefsBlock(installedRules);
  assert.match(prefsBlock, /- Count: 2 follow-up options\./);
  assert.match(prefsBlock, /- Detail \(detailed\):/);
  assert.match(prefsBlock, /- Style \(engineering\):/);
  assert.match(prefsBlock, /- Custom guidance: Always include unit test verification steps/);

  // Must not fall back to default preferences
  assert.doesNotMatch(prefsBlock, /- Count: 3 follow-up options/);
  assert.doesNotMatch(prefsBlock, /- Detail \(balanced\):/);
  assert.doesNotMatch(prefsBlock, /- Style \(default\):/);

  // Existing prefs.json remains intact
  assert.deepEqual(JSON.parse(fs.readFileSync(prefsPath, 'utf8')), savedPrefs);

  // Logs clearly state that saved preferences were preserved and re-applied
  assert.match(result.stdout, /preserved/i);
  assert.match(result.stdout, /count=2/);
  assert.match(result.stdout, /detail=detailed/);
  assert.match(result.stdout, /style=engineering/);
});

test('fresh install with no prefs.json copies all files, syncs default preferences, and does not create prefs.json', async (t) => {
  const ws = createTempWorkspace();
  t.after(() => ws.cleanup());

  fs.mkdirSync(ws.dataDir, { recursive: true });
  const prefsPath = path.join(ws.dataDir, 'prefs.json');
  assert.equal(fs.existsSync(prefsPath), false);

  const result = await runInstaller(
    ['--target-dir', ws.targetDir, '--data-dir', ws.dataDir],
    { fakeHome: ws.fakeHome }
  );

  assert.equal(result.code, 0, `expected exit code 0, got ${result.code}\nstderr:\n${result.stderr}`);
  assert.equal(
    fs.existsSync(path.join(ws.fakeHome, '.gemini')),
    false,
    'installer must not write to default ~/.gemini when --target-dir is provided'
  );

  // All required v1.2.0 files exist cleanly
  assert.deepEqual(listRelativeFiles(ws.targetDir), EXPECTED_FILES);

  // Installed rules/AGENTS.md has default preferences cleanly synced
  const installedRules = fs.readFileSync(path.join(ws.targetDir, 'rules', 'AGENTS.md'), 'utf8');
  assert.match(installedRules, /# Inline Next Prompt Suggestions/);

  const prefsBlock = extractPrefsBlock(installedRules);
  assert.match(prefsBlock, /- Count: 3 follow-up options\./);
  assert.match(prefsBlock, /- Detail \(balanced\):/);
  assert.match(prefsBlock, /- Style \(default\):/);
  assert.doesNotMatch(prefsBlock, /- Custom guidance:/);

  // Must not create a spurious prefs.json
  assert.equal(fs.existsSync(prefsPath), false, 'fresh install must not create prefs.json');

  // Logs clearly indicate default preferences (not preserved existing ones)
  assert.match(result.stdout, /default preferences/i);
  assert.doesNotMatch(result.stdout, /preserved/i);
});

test('installer rejects unknown CLI flags instead of silently targeting default plugin directory', async (t) => {
  const ws = createTempWorkspace();
  t.after(() => ws.cleanup());

  const result = await runInstaller(
    ['--target=/tmp/should-fail'],
    { fakeHome: ws.fakeHome }
  );

  assert.notEqual(result.code, 0, 'unknown flag must fail with non-zero exit code');
  assert.equal(
    fs.existsSync(path.join(ws.fakeHome, '.gemini')),
    false,
    'failed invocation must not touch default ~/.gemini directory'
  );
});

test('installer ignores unrelated ambient PLUGIN_DATA env and reads next-prompt default data dir', async (t) => {
  const ws = createTempWorkspace();
  t.after(() => ws.cleanup());

  const defaultNextPromptDataDir = path.join(ws.fakeHome, '.gemini', 'antigravity', 'plugin_data', 'next-prompt');
  fs.mkdirSync(defaultNextPromptDataDir, { recursive: true });
  const savedPrefs = {
    count: 2,
    detail: 'brief',
    style: 'casual',
    customNote: 'Keep replies short'
  };
  fs.writeFileSync(
    path.join(defaultNextPromptDataDir, 'prefs.json'),
    JSON.stringify(savedPrefs, null, 2) + '\n',
    'utf8'
  );

  const foreignPluginDataDir = path.join(ws.fakeHome, '.gemini', 'antigravity', 'plugin_data', 'other-plugin');
  fs.mkdirSync(foreignPluginDataDir, { recursive: true });

  const env = {
    ...process.env,
    HOME: ws.fakeHome,
    USERPROFILE: ws.fakeHome,
    PLUGIN_DATA: foreignPluginDataDir
  };
  delete env.PLUGIN_ROOT;

  const result = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [INSTALL_SCRIPT, '--target-dir', ws.targetDir], {
      cwd: ROOT,
      env,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (c) => { stdout += c.toString('utf8'); });
    child.stderr.on('data', (c) => { stderr += c.toString('utf8'); });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });

  assert.equal(result.code, 0, result.stderr);
  const installedRules = fs.readFileSync(path.join(ws.targetDir, 'rules', 'AGENTS.md'), 'utf8');
  const prefsBlock = extractPrefsBlock(installedRules);
  assert.match(prefsBlock, /- Count: 2 follow-up options\./);
  assert.match(prefsBlock, /- Detail \(brief\):/);
  assert.match(prefsBlock, /- Style \(casual\):/);
  assert.match(prefsBlock, /- Custom guidance: Keep replies short/);
});
