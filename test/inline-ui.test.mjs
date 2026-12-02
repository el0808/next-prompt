import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import vm from 'node:vm';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function resolveChromeBin() {
  const candidates = [
    process.env.CHROME_BIN,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser'
  ].filter(Boolean);
  return candidates.find((p) => fs.existsSync(p)) || '';
}

const CHROME_BIN = resolveChromeBin();

function decodeHtmlEntities(str) {
  return str
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

async function runHarnessScenario(inlineHtml, scenarioScript) {
  const harnessHtml = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>MCP App Harness</title></head>
<body>
  <iframe id="appFrame" src="/inline.html" style="width:480px;height:150px;border:0"></iframe>
  <pre id="report">PENDING</pre>
  <script>
    const iframe = document.getElementById('appFrame');
    const reportEl = document.getElementById('report');
    const log = {
      initialized: false,
      initializedNotif: false,
      sizeReports: [],
      sentMessages: [],
      chipTexts: [],
      iframeErrors: [],
      extra: {},
      done: false
    };

    function finish() {
      if (log.done) return;
      log.done = true;
      try {
        const doc = iframe.contentDocument;
        if (doc) {
          log.chipTexts = Array.from(doc.querySelectorAll('.chip-text')).map(el => el.textContent);
          log.extra.theme = doc.documentElement.getAttribute('data-theme');
          log.extra.heading = doc.getElementById('headingText')?.textContent || '';
          log.extra.status = doc.getElementById('status')?.textContent || '';
          log.extra.editHidden = Array.from(doc.querySelectorAll('.chip-edit')).map(el => el.hidden);
          log.extra.mainDisabled = Array.from(doc.querySelectorAll('.chip-main')).map(el => el.disabled);
        }
      } catch (e) {
        log.iframeErrors.push(String(e));
      }
      reportEl.textContent = JSON.stringify(log);
    }

    iframe.addEventListener('load', () => {
      try {
        iframe.contentWindow.addEventListener('error', (ev) => {
          log.iframeErrors.push(ev.message || String(ev.error || 'error'));
        });
        iframe.contentWindow.addEventListener('unhandledrejection', (ev) => {
          log.iframeErrors.push(String(ev.reason));
        });
      } catch (e) {
        log.iframeErrors.push(String(e));
      }
    });

    ${scenarioScript}

    setTimeout(finish, 2600);
  </script>
</body>
</html>`;

  const server = http.createServer((req, res) => {
    if (req.url === '/inline.html') {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline';"
      });
      res.end(inlineHtml);
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(harnessHtml);
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  try {
    const { stdout: dumped } = await execFileAsync(
      CHROME_BIN,
      [
        '--headless=new',
        '--disable-gpu',
        '--no-sandbox',
        '--virtual-time-budget=4000',
        '--dump-dom',
        `http://127.0.0.1:${port}/`
      ],
      { encoding: 'utf8', timeout: 15000, maxBuffer: 8 * 1024 * 1024 }
    );
    const match = dumped.match(/<pre id="report">([\s\S]*?)<\/pre>/);
    assert.ok(match, 'harness must emit JSON report');
    return JSON.parse(decodeHtmlEntities(match[1]));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('dist/inline.html contains clean single DOCTYPE and syntactically valid JS', () => {
  const html = fs.readFileSync(path.join(ROOT, 'dist', 'inline.html'), 'utf8');
  const doctypes = html.match(/<!DOCTYPE html>/gi) || [];
  assert.equal(doctypes.length, 1, `expected exactly 1 <!DOCTYPE html>, found ${doctypes.length}`);

  const scriptMatch = html.match(/<script>([\s\S]*)<\/script>/);
  assert.ok(scriptMatch, 'dist/inline.html must contain an inline <script>');
  assert.doesNotThrow(() => new vm.Script(scriptMatch[1], { filename: 'inline.html' }));
});

test('dist/inline.html completes MCP App handshake, theme switch, click-send, and edit-send under strict CSP', {
  skip: !CHROME_BIN
}, async () => {
  const inlineHtml = fs.readFileSync(path.join(ROOT, 'dist', 'inline.html'), 'utf8');
  const report = await runHarnessScenario(inlineHtml, `
    window.addEventListener('message', (event) => {
      const msg = event.data;
      if (!msg || msg.jsonrpc !== '2.0') return;
      if (msg.method === 'ui/initialize') {
        log.initialized = true;
        iframe.contentWindow.postMessage({
          jsonrpc: '2.0',
          id: msg.id,
          result: {
            protocolVersion: msg.params?.protocolVersion || '2026-01-26',
            hostInfo: { name: 'antigravity-harness', version: '1.0.0' },
            hostCapabilities: { message: {}, serverTools: {}, updateModelContext: {} },
            hostContext: {
              theme: 'dark',
              platform: 'web',
              displayMode: 'inline',
              styles: { variables: { '--color-background-primary': '#1e1e1e', '--color-text-primary': '#f4f4f5' } }
            }
          }
        }, '*');
        return;
      }
      if (msg.method === 'ui/notifications/initialized') {
        log.initializedNotif = true;
        iframe.contentWindow.postMessage({
          jsonrpc: '2.0',
          method: 'ui/notifications/host-context-changed',
          params: { theme: 'light', styles: { variables: { '--color-background-primary': '#ffffff' } } }
        }, '*');
        iframe.contentWindow.postMessage({
          jsonrpc: '2.0',
          method: 'ui/notifications/tool-result',
          params: {
            content: [{ type: 'text', text: 'Rendered 3 options' }],
            structuredContent: {
              prompts: ['选项一：中值滤波演示', '选项二：对比高斯噪声', '选项三：再出一道练习题']
            }
          }
        }, '*');
        setTimeout(() => {
          const doc = iframe.contentDocument;
          doc.querySelector('.chip-main')?.click();
          setTimeout(() => {
            const editBtns = doc.querySelectorAll('.chip-edit');
            editBtns[1]?.click();
            const input = doc.getElementById('editorInput');
            input.value = '选项二（已微调）';
            input.dispatchEvent(new iframe.contentWindow.Event('input', { bubbles: true }));
            input.dispatchEvent(new iframe.contentWindow.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
            setTimeout(() => {
              requestAnimationFrame(() => requestAnimationFrame(finish));
            }, 220);
          }, 180);
        }, 180);
        return;
      }
      if (msg.method === 'ui/notifications/size-changed') {
        log.sizeReports.push(msg.params);
        return;
      }
      if (msg.method === 'ui/message') {
        log.sentMessages.push(msg.params);
        iframe.contentWindow.postMessage({ jsonrpc: '2.0', id: msg.id, result: {} }, '*');
      }
    });
  `);

  assert.deepEqual(report.iframeErrors, []);
  assert.equal(report.initialized, true);
  assert.equal(report.initializedNotif, true);
  assert.equal(report.extra.theme, 'light');
  assert.deepEqual(report.chipTexts, ['选项一：中值滤波演示', '选项二：对比高斯噪声', '选项三：再出一道练习题']);
  assert.ok(report.sizeReports.length > 0 && report.sizeReports.at(-1).height > 30);
  assert.deepEqual(report.sentMessages, [
    { role: 'user', content: [{ type: 'text', text: '选项一：中值滤波演示' }] },
    { role: 'user', content: [{ type: 'text', text: '选项二（已微调）' }] }
  ]);
});

test('dist/inline.html gates send/edit controls when message capability is absent and handles cancellation cleanly', {
  skip: !CHROME_BIN
}, async () => {
  const inlineHtml = fs.readFileSync(path.join(ROOT, 'dist', 'inline.html'), 'utf8');
  const report = await runHarnessScenario(inlineHtml, `
    window.addEventListener('message', (event) => {
      const msg = event.data;
      if (!msg || msg.jsonrpc !== '2.0') return;
      if (msg.method === 'ui/initialize') {
        log.initialized = true;
        iframe.contentWindow.postMessage({
          jsonrpc: '2.0',
          id: msg.id,
          result: {
            protocolVersion: msg.params?.protocolVersion || '2026-01-26',
            hostInfo: { name: 'antigravity-harness', version: '1.0.0' },
            hostCapabilities: {},
            hostContext: { theme: 'dark', platform: 'web', displayMode: 'inline' }
          }
        }, '*');
        return;
      }
      if (msg.method === 'ui/notifications/initialized') {
        log.initializedNotif = true;
        iframe.contentWindow.postMessage({
          jsonrpc: '2.0',
          method: 'ui/notifications/tool-cancelled',
          params: { reason: 'cancelled' }
        }, '*');
        setTimeout(() => {
          log.extra.cancelledStatus = iframe.contentDocument.getElementById('status')?.textContent || '';
          iframe.contentWindow.postMessage({
            jsonrpc: '2.0',
            method: 'ui/notifications/tool-result',
            params: {
              content: [{ type: 'text', text: 'ok' }],
              structuredContent: { prompts: ['只读预览选项'] }
            }
          }, '*');
          setTimeout(finish, 180);
        }, 120);
      }
    });
  `);

  assert.deepEqual(report.iframeErrors, []);
  assert.equal(report.extra.theme, 'dark');
  assert.equal(report.extra.cancelledStatus, '已取消生成');
  assert.equal(report.extra.heading, '下一步建议（只读预览）');
  assert.deepEqual(report.extra.editHidden, [true]);
  assert.deepEqual(report.extra.mainDisabled, [true]);
});
