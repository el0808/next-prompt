import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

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

test('bundled mcp-server exposes inline-only model tool, serves ui:// resource, and rejects whitespace-only prompts', async () => {
  const proc = spawn(
    process.execPath,
    [path.join(ROOT, 'dist', 'mcp-server.mjs')],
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
        clientInfo: { name: 'test-client', version: '1.1.0' }
      }
    });
    const initRes = await nextMessage();
    assert.equal(initRes.id, 1);
    assert.ok(initRes.result.capabilities.tools);
    assert.ok(initRes.result.capabilities.resources);

    sendRpc(proc, { jsonrpc: '2.0', method: 'notifications/initialized' });

    sendRpc(proc, { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
    const toolsRes = await nextMessage();
    const suggestTool = toolsRes.result.tools.find(t => t.name === 'suggest_next_prompts');
    assert.ok(suggestTool, 'suggest_next_prompts must exist');
    assert.equal(suggestTool._meta.ui.resourceUri, 'ui://next-prompt/inline.html');
    assert.deepEqual(suggestTool._meta.ui.visibility, ['model']);
    assert.equal(suggestTool._meta['com.google.antigravity/ui'], undefined, 'must not declare aux_pane entrypoint');

    sendRpc(proc, { jsonrpc: '2.0', id: 3, method: 'resources/read', params: { uri: 'ui://next-prompt/inline.html' } });
    const resRead = await nextMessage();
    assert.equal(resRead.result.contents[0].mimeType, 'text/html;profile=mcp-app');
    assert.equal(resRead.result.contents[0]._meta.ui.prefersBorder, false);
    assert.ok(resRead.result.contents[0].text.includes('<!DOCTYPE html>'));

    sendRpc(proc, {
      jsonrpc: '2.0',
      id: 4,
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

    sendRpc(proc, {
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: {
        name: 'suggest_next_prompts',
        arguments: {
          prompts: ['   ']
        }
      }
    });
    const invalidRes = await nextMessage();
    assert.ok(invalidRes.error || invalidRes.result?.isError, 'whitespace-only prompt must return an error');
  } finally {
    proc.kill();
  }
});
