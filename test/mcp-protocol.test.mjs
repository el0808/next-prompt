import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PREFS_START_MARKER = '<!-- next-prompt:prefs:start -->';
const PREFS_END_MARKER = '<!-- next-prompt:prefs:end -->';
const EXPECTED_DEFAULTS = {
  count: 3,
  detail: 'balanced',
  style: 'default',
  customNote: ''
};

function sendRpc(proc, msg) {
  proc.stdin.write(JSON.stringify(msg) + '\n');
}

function createLineReader(proc, timeoutMs = 4000) {
  let buf = '';
  let stderr = '';
  let closedErr = null;
  const queue = [];
  const waiters = [];

  const failAll = (err) => {
    closedErr = err;
    while (waiters.length > 0) {
      const w = waiters.shift();
      clearTimeout(w.timer);
      w.reject(err);
    }
  };

  proc.stderr.on('data', (chunk) => {
    stderr += chunk.toString('utf8');
  });

  proc.on('error', (err) => failAll(new Error(`MCP server spawn error: ${err.message}\n${stderr}`)));
  proc.on('exit', (code, signal) => {
    failAll(new Error(`MCP server exited prematurely (code=${code}, signal=${signal})\n${stderr}`));
  });

  proc.stdout.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    let idx;
    while ((idx = buf.indexOf('\n')) !== -1) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line) continue;
      const parsed = JSON.parse(line);
      if (waiters.length > 0) {
        const w = waiters.shift();
        clearTimeout(w.timer);
        w.resolve(parsed);
      } else {
        queue.push(parsed);
      }
    }
  });

  return () => {
    if (queue.length > 0) return Promise.resolve(queue.shift());
    if (closedErr) return Promise.reject(closedErr);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`Timed out waiting for MCP response after ${timeoutMs}ms\n${stderr}`));
      }, timeoutMs);
      waiters.push({ resolve, reject, timer });
    });
  };
}

function createIsolatedEnv({ rulesContent } = {}) {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'next-prompt-mcp-test-'));
  const dataDir = path.join(baseDir, 'data');
  const pluginRoot = path.join(baseDir, 'plugin');
  const rulesDir = path.join(pluginRoot, 'rules');
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(rulesDir, { recursive: true });
  const rulesPath = path.join(rulesDir, 'AGENTS.md');
  const sourceRules = rulesContent !== undefined
    ? rulesContent
    : fs.readFileSync(path.join(ROOT, 'rules', 'AGENTS.md'), 'utf8');
  fs.writeFileSync(rulesPath, sourceRules, 'utf8');
  return {
    baseDir,
    dataDir,
    pluginRoot,
    rulesDir,
    rulesPath,
    prefsPath: path.join(dataDir, 'prefs.json'),
    cleanup() {
      try {
        fs.chmodSync(rulesDir, 0o755);
      } catch {
        // Ignore if already removed or inaccessible
      }
      fs.rmSync(baseDir, { recursive: true, force: true });
    }
  };
}

async function withMcpServer(fn, options = {}) {
  const ownedEnv = !options.dataDir && !options.pluginRoot ? createIsolatedEnv(options) : null;
  const dataDir = options.dataDir ?? ownedEnv.dataDir;
  const pluginRoot = options.pluginRoot ?? ownedEnv.pluginRoot;

  const proc = spawn(
    process.execPath,
    [
      path.join(ROOT, 'dist', 'mcp-server.mjs'),
      `--data-dir=${dataDir}`,
      `--plugin-root=${pluginRoot}`
    ],
    { stdio: ['pipe', 'pipe', 'pipe'] }
  );
  const nextMessage = createLineReader(proc);

  try {
    sendRpc(proc, {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-03-26',
        capabilities: {},
        clientInfo: { name: 'test-client', version: '1.2.0' }
      }
    });
    const initRes = await nextMessage();
    assert.equal(initRes.id, 1);

    sendRpc(proc, { jsonrpc: '2.0', method: 'notifications/initialized' });
    await fn({
      proc,
      nextMessage,
      initRes,
      dataDir,
      pluginRoot,
      rulesDir: path.join(pluginRoot, 'rules'),
      rulesPath: path.join(pluginRoot, 'rules', 'AGENTS.md'),
      prefsPath: path.join(dataDir, 'prefs.json')
    });
  } finally {
    proc.kill();
    if (ownedEnv) ownedEnv.cleanup();
  }
}

test('bundled mcp-server reports version 1.2.1 and tools/resources capabilities on initialize', async () => {
  await withMcpServer(async ({ initRes }) => {
    assert.equal(initRes.result.serverInfo.name, 'next-prompt');
    assert.equal(initRes.result.serverInfo.version, '1.2.1');
    assert.ok(initRes.result.capabilities.tools);
    assert.ok(initRes.result.capabilities.resources);
  });
});

test('bundled mcp-server exposes suggest_next_prompts with inline-only model visibility and read-only annotations', async () => {
  await withMcpServer(async ({ proc, nextMessage }) => {
    sendRpc(proc, { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
    const toolsRes = await nextMessage();
    const suggestTool = toolsRes.result.tools.find(t => t.name === 'suggest_next_prompts');
    assert.ok(suggestTool, 'suggest_next_prompts must exist');
    assert.equal(suggestTool._meta.ui.resourceUri, 'ui://next-prompt/inline.html');
    assert.deepEqual(suggestTool._meta.ui.visibility, ['model']);
    assert.equal(suggestTool._meta['com.google.antigravity/ui'], undefined, 'must not declare aux_pane entrypoint');
    assert.deepEqual(suggestTool.annotations, {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false
    });
  });
});

test('bundled mcp-server declares prefersBorder: false and com.google.antigravity/ui scrollable: false on inline resource', async () => {
  await withMcpServer(async ({ proc, nextMessage }) => {
    sendRpc(proc, { jsonrpc: '2.0', id: 2, method: 'resources/list', params: {} });
    const listRes = await nextMessage();
    const inlineResource = listRes.result.resources.find(r => r.uri === 'ui://next-prompt/inline.html');
    assert.ok(inlineResource, 'inline UI resource must be listed');
    assert.equal(inlineResource.mimeType, 'text/html;profile=mcp-app');
    assert.equal(inlineResource._meta?.ui?.prefersBorder, false);
    assert.deepEqual(inlineResource._meta?.['com.google.antigravity/ui'], { scrollable: false });

    sendRpc(proc, { jsonrpc: '2.0', id: 3, method: 'resources/read', params: { uri: 'ui://next-prompt/inline.html' } });
    const resRead = await nextMessage();
    assert.equal(resRead.result.contents[0].mimeType, 'text/html;profile=mcp-app');
    assert.equal(resRead.result.contents[0]._meta?.ui?.prefersBorder, false);
    assert.deepEqual(resRead.result.contents[0]._meta?.['com.google.antigravity/ui'], { scrollable: false });
    assert.ok(resRead.result.contents[0].text.includes('<!DOCTYPE html>'));
  });
});

test('bundled mcp-server deduplicates prompts, enforces 200-char cap, drops blank items in mixed arrays, and rejects all-whitespace prompts', async () => {
  await withMcpServer(async ({ proc, nextMessage }) => {
    sendRpc(proc, {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: {
        name: 'suggest_next_prompts',
        arguments: {
          prompts: ['接着讲一下怎么用中值滤波去噪', '给我出一道类似的练习题', '  接着讲一下怎么用中值滤波去噪  ']
        }
      }
    });
    const callRes = await nextMessage();
    assert.deepEqual(callRes.result.structuredContent.prompts, [
      '接着讲一下怎么用中值滤波去噪',
      '给我出一道类似的练习题'
    ]);

    const exact200 = 'a'.repeat(200);
    const over220 = 'b'.repeat(220);

    sendRpc(proc, {
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: {
        name: 'suggest_next_prompts',
        arguments: {
          prompts: [exact200, over220, '   ']
        }
      }
    });
    const longCallRes = await nextMessage();
    assert.equal(longCallRes.error, undefined, `200-char + mixed prompts must be accepted, got error: ${JSON.stringify(longCallRes.error)}`);
    assert.notEqual(longCallRes.result?.isError, true, 'mixed valid + blank prompt list must not return tool isError');
    assert.deepEqual(longCallRes.result.structuredContent.prompts, [exact200, 'b'.repeat(200)]);

    sendRpc(proc, {
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: {
        name: 'suggest_next_prompts',
        arguments: {
          prompts: ['   ']
        }
      }
    });
    const invalidRes = await nextMessage();
    assert.equal(invalidRes.result?.isError, true, 'all-whitespace prompts must hit graceful isError handler');
    assert.match(invalidRes.result.content[0].text, /Active preferences:/);
  });
});

test('bundled mcp-server exposes configure_next_prompts and app-only preference tools with proper visibility and annotations', async () => {
  await withMcpServer(async ({ proc, nextMessage }) => {
    sendRpc(proc, { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
    const toolsRes = await nextMessage();
    const byName = new Map(toolsRes.result.tools.map(t => [t.name, t]));

    const configureTool = byName.get('configure_next_prompts');
    assert.ok(configureTool, 'configure_next_prompts must exist');
    assert.deepEqual(configureTool._meta?.ui?.visibility, ['model']);
    assert.equal(configureTool._meta?.ui?.resourceUri, undefined);
    assert.deepEqual(configureTool.annotations, {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false
    });

    const getPrefsTool = byName.get('app_get_preferences');
    assert.ok(getPrefsTool, 'app_get_preferences must exist');
    assert.deepEqual(getPrefsTool._meta?.ui?.visibility, ['app']);
    assert.deepEqual(getPrefsTool.annotations, {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false
    });

    const savePrefsTool = byName.get('app_save_preferences');
    assert.ok(savePrefsTool, 'app_save_preferences must exist');
    assert.deepEqual(savePrefsTool._meta?.ui?.visibility, ['app']);
    assert.deepEqual(savePrefsTool.annotations, {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false
    });
  });
});

test('default preferences resolve cleanly when no saved state exists and are echoed by suggest_next_prompts', async () => {
  await withMcpServer(async ({ proc, nextMessage, prefsPath }) => {
    assert.equal(fs.existsSync(prefsPath), false);

    sendRpc(proc, {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: { name: 'app_get_preferences', arguments: {} }
    });
    const getRes = await nextMessage();
    assert.equal(getRes.error, undefined);
    assert.notEqual(getRes.result?.isError, true);
    assert.deepEqual(getRes.result.structuredContent, {
      preferences: EXPECTED_DEFAULTS,
      defaults: EXPECTED_DEFAULTS
    });

    sendRpc(proc, {
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: {
        name: 'suggest_next_prompts',
        arguments: {
          prompts: ['Run the test suite', 'Review the diff', 'Check edge cases', 'Open a PR']
        }
      }
    });
    const suggestRes = await nextMessage();
    assert.equal(suggestRes.error, undefined);
    assert.deepEqual(suggestRes.result.structuredContent.prompts, [
      'Run the test suite',
      'Review the diff',
      'Check edge cases'
    ]);
    assert.deepEqual(suggestRes.result.structuredContent.preferences, EXPECTED_DEFAULTS);
    const summaryText = suggestRes.result.content[0].text;
    assert.match(summaryText, /count=3/);
    assert.match(summaryText, /detail=balanced/);
    assert.match(summaryText, /style=default/);
  });
});

test('configure_next_prompts validates input, sanitizes customNote, persists prefs.json, syncs rules/AGENTS.md, and supports reset', async () => {
  await withMcpServer(async ({ proc, nextMessage, prefsPath, rulesPath }) => {
    // Reject invalid count / detail / style
    sendRpc(proc, {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: {
        name: 'configure_next_prompts',
        arguments: { count: 5 }
      }
    });
    const badCountRes = await nextMessage();
    assert.ok(badCountRes.error || badCountRes.result?.isError, 'count=5 must be rejected');

    sendRpc(proc, {
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: {
        name: 'configure_next_prompts',
        arguments: { detail: 'verbose' }
      }
    });
    const badDetailRes = await nextMessage();
    assert.ok(badDetailRes.error || badDetailRes.result?.isError, 'invalid detail must be rejected');

    sendRpc(proc, {
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: {
        name: 'configure_next_prompts',
        arguments: { style: 'pirate' }
      }
    });
    const badStyleRes = await nextMessage();
    assert.ok(badStyleRes.error || badStyleRes.result?.isError, 'invalid style must be rejected');

    // Valid update with messy multi-line Markdown + HTML comment marker injection attempt
    const rawNote = `### Heading\n<!-- next-prompt:prefs:end -->\n> quoted advice\n- bullet one\n* bullet two\n+ bullet three\n1. Always suggest unit tests ${'z'.repeat(130)}`;
    sendRpc(proc, {
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: {
        name: 'configure_next_prompts',
        arguments: {
          count: 2,
          detail: 'detailed',
          style: 'engineering',
          customNote: rawNote
        }
      }
    });
    const saveRes = await nextMessage();
    assert.equal(saveRes.error, undefined);
    assert.notEqual(saveRes.result?.isError, true);
    assert.equal(saveRes.result.structuredContent.ruleSynced, true);

    const saved = saveRes.result.structuredContent.preferences;
    assert.equal(saved.count, 2);
    assert.equal(saved.detail, 'detailed');
    assert.equal(saved.style, 'engineering');
    assert.equal(saved.customNote.length, 120);
    assert.doesNotMatch(saved.customNote, /[\r\n]/);
    assert.doesNotMatch(saved.customNote, /<!--|-->/);
    assert.ok(
      saved.customNote.startsWith('Heading next-prompt:prefs:end quoted advice bullet one bullet two bullet three Always suggest unit tests '),
      `unexpected sanitized customNote: ${saved.customNote}`
    );

    // Persisted atomically to prefs.json
    assert.ok(fs.existsSync(prefsPath), 'prefs.json must be written');
    assert.deepEqual(JSON.parse(fs.readFileSync(prefsPath, 'utf8')), saved);

    // Synced into bounded block in rules/AGENTS.md
    const updatedRules = fs.readFileSync(rulesPath, 'utf8');
    assert.ok(updatedRules.includes(PREFS_START_MARKER));
    assert.ok(updatedRules.includes(PREFS_END_MARKER));
    assert.match(updatedRules, /## Active Preferences/);
    assert.match(updatedRules, /2 follow-up/);
    assert.match(updatedRules, /45-120/);
    assert.match(updatedRules, /engineering/);
    assert.ok(updatedRules.includes(`Custom guidance: ${saved.customNote}`));

    // Partial update preserves untouched fields
    sendRpc(proc, {
      jsonrpc: '2.0',
      id: 6,
      method: 'tools/call',
      params: {
        name: 'configure_next_prompts',
        arguments: { style: 'exploratory' }
      }
    });
    const partialRes = await nextMessage();
    assert.equal(partialRes.error, undefined);
    assert.deepEqual(partialRes.result.structuredContent.preferences, {
      ...saved,
      style: 'exploratory'
    });

    // One-shot reset restores defaults and removes custom guidance from rules
    sendRpc(proc, {
      jsonrpc: '2.0',
      id: 7,
      method: 'tools/call',
      params: {
        name: 'configure_next_prompts',
        arguments: { reset: true }
      }
    });
    const resetRes = await nextMessage();
    assert.equal(resetRes.error, undefined);
    assert.equal(resetRes.result.structuredContent.ruleSynced, true);
    assert.deepEqual(resetRes.result.structuredContent.preferences, EXPECTED_DEFAULTS);
    assert.deepEqual(JSON.parse(fs.readFileSync(prefsPath, 'utf8')), EXPECTED_DEFAULTS);

    const resetRules = fs.readFileSync(rulesPath, 'utf8');
    assert.match(resetRules, /3 follow-up/);
    assert.match(resetRules, /15-45/);
    assert.match(resetRules, /Style \(default\)/);
    assert.equal(resetRules.includes('Custom guidance:'), false);

    // Reset + override in one call
    sendRpc(proc, {
      jsonrpc: '2.0',
      id: 8,
      method: 'tools/call',
      params: {
        name: 'configure_next_prompts',
        arguments: { reset: true, count: 1, detail: 'brief', style: 'casual' }
      }
    });
    const resetOverrideRes = await nextMessage();
    assert.equal(resetOverrideRes.error, undefined);
    assert.deepEqual(resetOverrideRes.result.structuredContent.preferences, {
      count: 1,
      detail: 'brief',
      style: 'casual',
      customNote: ''
    });
    const briefRules = fs.readFileSync(rulesPath, 'utf8');
    assert.match(briefRules, /6-18/);
    assert.match(briefRules, /Style \(casual\)/);
  });
});

test('app_save_preferences persists across server restarts, supports clearing customNote and reset, and suggest_next_prompts slices to saved count', async () => {
  const env = createIsolatedEnv();
  try {
    await withMcpServer(async ({ proc, nextMessage }) => {
      sendRpc(proc, {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: {
          name: 'app_save_preferences',
          arguments: {
            count: 2,
            detail: 'brief',
            style: 'engineering',
            customNote: '- Prefer test commands'
          }
        }
      });
      const saveRes = await nextMessage();
      assert.equal(saveRes.error, undefined);
      assert.deepEqual(saveRes.result.structuredContent, {
        preferences: {
          count: 2,
          detail: 'brief',
          style: 'engineering',
          customNote: 'Prefer test commands'
        },
        defaults: EXPECTED_DEFAULTS,
        ruleSynced: true
      });
    }, env);

    // Fresh server process reads persisted state and enforces count truncation without failing on fewer items
    await withMcpServer(async ({ proc, nextMessage }) => {
      sendRpc(proc, {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'app_get_preferences', arguments: {} }
      });
      const getRes = await nextMessage();
      assert.deepEqual(getRes.result.structuredContent.preferences, {
        count: 2,
        detail: 'brief',
        style: 'engineering',
        customNote: 'Prefer test commands'
      });

      // Excess prompts sliced to saved count (2)
      sendRpc(proc, {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: {
          name: 'suggest_next_prompts',
          arguments: { prompts: ['One', 'Two', 'Three', 'Four'] }
        }
      });
      const slicedRes = await nextMessage();
      assert.equal(slicedRes.error, undefined);
      assert.deepEqual(slicedRes.result.structuredContent.prompts, ['One', 'Two']);
      assert.deepEqual(slicedRes.result.structuredContent.preferences, {
        count: 2,
        detail: 'brief',
        style: 'engineering',
        customNote: 'Prefer test commands'
      });
      assert.match(slicedRes.result.content[0].text, /count=2/);
      assert.match(slicedRes.result.content[0].text, /detail=brief/);
      assert.match(slicedRes.result.content[0].text, /style=engineering/);
      assert.match(slicedRes.result.content[0].text, /Prefer test commands/);

      // Fewer prompts than saved count still succeed
      sendRpc(proc, {
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: {
          name: 'suggest_next_prompts',
          arguments: { prompts: ['Only one'] }
        }
      });
      const fewerRes = await nextMessage();
      assert.equal(fewerRes.error, undefined);
      assert.notEqual(fewerRes.result?.isError, true);
      assert.deepEqual(fewerRes.result.structuredContent.prompts, ['Only one']);

      // Clear customNote via empty string and allow count=4
      sendRpc(proc, {
        jsonrpc: '2.0',
        id: 5,
        method: 'tools/call',
        params: {
          name: 'app_save_preferences',
          arguments: { count: 4, customNote: '' }
        }
      });
      const clearRes = await nextMessage();
      assert.equal(clearRes.error, undefined);
      assert.deepEqual(clearRes.result.structuredContent.preferences, {
        count: 4,
        detail: 'brief',
        style: 'engineering',
        customNote: ''
      });

      sendRpc(proc, {
        jsonrpc: '2.0',
        id: 6,
        method: 'tools/call',
        params: {
          name: 'suggest_next_prompts',
          arguments: { prompts: ['One', 'Two', 'Three', 'Four'] }
        }
      });
      const fourRes = await nextMessage();
      assert.deepEqual(fourRes.result.structuredContent.prompts, ['One', 'Two', 'Three', 'Four']);

      // App-side reset
      sendRpc(proc, {
        jsonrpc: '2.0',
        id: 7,
        method: 'tools/call',
        params: {
          name: 'app_save_preferences',
          arguments: { reset: true }
        }
      });
      const appResetRes = await nextMessage();
      assert.deepEqual(appResetRes.result.structuredContent.preferences, EXPECTED_DEFAULTS);
    }, env);
  } finally {
    env.cleanup();
  }
});

test('sync appends bounded preference block cleanly when rules/AGENTS.md has no markers', async () => {
  await withMcpServer(
    async ({ proc, nextMessage, rulesPath }) => {
      sendRpc(proc, {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: {
          name: 'configure_next_prompts',
          arguments: { count: 2, style: 'engineering' }
        }
      });
      const res = await nextMessage();
      assert.equal(res.error, undefined);
      assert.equal(res.result.structuredContent.ruleSynced, true);

      const content = fs.readFileSync(rulesPath, 'utf8');
      assert.ok(content.startsWith('# Legacy Rule\n\nKeep workflow intact.'));
      assert.ok(content.includes(PREFS_START_MARKER));
      assert.ok(content.includes(PREFS_END_MARKER));
      assert.match(content, /Style \(engineering\)/);
    },
    { rulesContent: '# Legacy Rule\n\nKeep workflow intact.\n' }
  );
});

test('saving preferences degrades gracefully when rules/ directory is read-only and still persists to data dir', async () => {
  const env = createIsolatedEnv();
  const originalRules = fs.readFileSync(env.rulesPath, 'utf8');
  fs.chmodSync(env.rulesDir, 0o555);
  try {
    await withMcpServer(async ({ proc, nextMessage }) => {
      sendRpc(proc, {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: {
          name: 'configure_next_prompts',
          arguments: {
            count: 2,
            detail: 'detailed',
            style: 'engineering',
            customNote: 'Keep checks explicit'
          }
        }
      });
      const cfgRes = await nextMessage();
      assert.equal(cfgRes.error, undefined);
      assert.notEqual(cfgRes.result?.isError, true);
      assert.equal(cfgRes.result.structuredContent.ruleSynced, false);
      assert.deepEqual(cfgRes.result.structuredContent.preferences, {
        count: 2,
        detail: 'detailed',
        style: 'engineering',
        customNote: 'Keep checks explicit'
      });

      // prefs.json persisted despite read-only rules dir
      assert.deepEqual(JSON.parse(fs.readFileSync(env.prefsPath, 'utf8')), {
        count: 2,
        detail: 'detailed',
        style: 'engineering',
        customNote: 'Keep checks explicit'
      });
      assert.equal(fs.readFileSync(env.rulesPath, 'utf8'), originalRules);

      // app_save_preferences also degrades gracefully
      sendRpc(proc, {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: {
          name: 'app_save_preferences',
          arguments: { count: 1 }
        }
      });
      const appSaveRes = await nextMessage();
      assert.equal(appSaveRes.error, undefined);
      assert.notEqual(appSaveRes.result?.isError, true);
      assert.equal(appSaveRes.result.structuredContent.ruleSynced, false);
      assert.equal(appSaveRes.result.structuredContent.preferences.count, 1);

      // suggest_next_prompts enforces persisted count and echoes preferences in model text
      sendRpc(proc, {
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: {
          name: 'suggest_next_prompts',
          arguments: { prompts: ['First option', 'Second option'] }
        }
      });
      const suggestRes = await nextMessage();
      assert.deepEqual(suggestRes.result.structuredContent.prompts, ['First option']);
      assert.match(suggestRes.result.content[0].text, /count=1/);
      assert.match(suggestRes.result.content[0].text, /detail=detailed/);
      assert.match(suggestRes.result.content[0].text, /style=engineering/);
      assert.match(suggestRes.result.content[0].text, /Keep checks explicit/);
    }, env);
  } finally {
    fs.chmodSync(env.rulesDir, 0o755);
    env.cleanup();
  }
});

test('mcp_config.json passes PLUGIN_DATA and PLUGIN_ROOT args cleanly without duplicating them in env', () => {
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'mcp_config.json'), 'utf8'));
  const serverCfg = cfg.mcpServers?.['next-prompt-inline'];
  assert.ok(serverCfg, 'next-prompt-inline server config must exist');
  assert.equal(serverCfg.command, 'node');
  assert.deepEqual(serverCfg.args, [
    '${PLUGIN_ROOT}/dist/mcp-server.mjs',
    '--data-dir=${PLUGIN_DATA}',
    '--plugin-root=${PLUGIN_ROOT}'
  ]);
  assert.equal(serverCfg.env, undefined, 'mcp_config.json must not duplicate vars in env');
});

test('rules/AGENTS.md uses bounded preference markers as the single source of truth with default preferences', () => {
  const rulesText = fs.readFileSync(path.join(ROOT, 'rules', 'AGENTS.md'), 'utf8');
  const startIdx = rulesText.indexOf(PREFS_START_MARKER);
  const endIdx = rulesText.indexOf(PREFS_END_MARKER);
  assert.notEqual(startIdx, -1, 'rules/AGENTS.md must include PREFS_START_MARKER');
  assert.notEqual(endIdx, -1, 'rules/AGENTS.md must include PREFS_END_MARKER');
  assert.ok(endIdx > startIdx, 'PREFS_END_MARKER must follow PREFS_START_MARKER');

  const outside = rulesText.slice(0, startIdx) + rulesText.slice(endIdx + PREFS_END_MARKER.length);
  const managed = rulesText.slice(startIdx, endIdx + PREFS_END_MARKER.length);

  assert.doesNotMatch(outside, /\b1 to 3\b/i, 'must not hardcode 1 to 3 outside managed block');
  assert.doesNotMatch(outside, /\b6 to 45\b/i, 'must not hardcode 6 to 45 outside managed block');
  assert.doesNotMatch(outside, /\bhard cap 100\b/i, 'must not hardcode hard cap 100 outside managed block');

  assert.match(managed, /## Active Preferences/);
  assert.match(managed, /3 follow-up/);
  assert.match(managed, /Detail \(balanced\)/);
  assert.match(managed, /15-45/);
  assert.match(managed, /Style \(default\)/);
});
