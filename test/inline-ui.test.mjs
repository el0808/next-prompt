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

async function runHarnessScenario(inlineHtml, scenarioScript, { timeoutMs = 3600, budgetMs = 5000 } = {}) {
  const harnessHtml = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>MCP App Harness</title></head>
<body>
  <iframe id="appFrame" src="/inline.html" style="width:480px;height:260px;border:0"></iframe>
  <pre id="report">PENDING</pre>
  <script>
    const iframe = document.getElementById('appFrame');
    const reportEl = document.getElementById('report');
    const log = {
      initialized: false,
      initializedNotif: false,
      sizeReports: [],
      sentMessages: [],
      toolCalls: [],
      chipTexts: [],
      iframeErrors: [],
      extra: {},
      done: false
    };

    function wait(ms) {
      return new Promise((resolve) => setTimeout(resolve, ms));
    }

    function raf2() {
      return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }

    function findButtonByText(root, label) {
      if (!root) return null;
      return Array.from(root.querySelectorAll('button')).find((el) => el.textContent.trim() === label) || null;
    }

    function finish() {
      if (log.done) return;
      log.done = true;
      try {
        const doc = iframe.contentDocument;
        if (doc) {
          log.chipTexts = Array.from(doc.querySelectorAll('.chip-text')).map((el) => el.textContent);
          log.extra.theme = doc.documentElement.getAttribute('data-theme');
          log.extra.lang = doc.documentElement.lang;
          log.extra.hasHeading = Boolean(doc.getElementById('headingText') || doc.querySelector('.head'));
          const statusEl = doc.getElementById('status');
          log.extra.status = statusEl?.textContent || '';
          log.extra.statusHidden = Boolean(statusEl?.hidden);
          log.extra.statusClass = statusEl?.className || '';
          const settingsBtn = doc.getElementById('settingsBtn');
          log.extra.settingsBtnExists = Boolean(settingsBtn);
          log.extra.settingsBtnHidden = settingsBtn ? Boolean(settingsBtn.hidden) : null;
          log.extra.settingsBtnExpanded = settingsBtn ? settingsBtn.getAttribute('aria-expanded') : null;
          log.extra.settingsBtnInChips = Boolean(
            settingsBtn &&
            doc.getElementById('chips') &&
            settingsBtn.parentElement === doc.getElementById('chips') &&
            doc.getElementById('chips').lastElementChild === settingsBtn
          );
          const drawer = doc.getElementById('settingsDrawer');
          log.extra.drawerHidden = drawer ? Boolean(drawer.hidden) : null;
          log.extra.editHidden = Array.from(doc.querySelectorAll('.chip-edit')).map((el) => el.hidden);
          log.extra.editTexts = Array.from(doc.querySelectorAll('.chip-edit')).map((el) => el.textContent.trim());
          log.extra.mainDisabled = Array.from(doc.querySelectorAll('.chip-main')).map((el) => el.disabled);
          log.extra.bodyText = doc.body?.textContent || '';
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

    setTimeout(finish, ${timeoutMs});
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
        `--virtual-time-budget=${budgetMs}`,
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

test('dist/inline.html contains clean single DOCTYPE, syntactically valid JS, and no middle-dot character in UI source', () => {
  const html = fs.readFileSync(path.join(ROOT, 'dist', 'inline.html'), 'utf8');
  const doctypes = html.match(/<!DOCTYPE html>/gi) || [];
  assert.equal(doctypes.length, 1, `expected exactly 1 <!DOCTYPE html>, found ${doctypes.length}`);

  const scriptMatch = html.match(/<script>([\s\S]*)<\/script>/);
  assert.ok(scriptMatch, 'dist/inline.html must contain an inline <script>');
  assert.doesNotThrow(() => new vm.Script(scriptMatch[1], { filename: 'inline.html' }));

  const srcHtml = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'inline.html'), 'utf8');
  const srcJs = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'inline.js'), 'utf8');
  assert.equal(srcHtml.includes('·'), false, 'src/ui/inline.html must not contain middle dot');
  assert.equal(srcJs.includes('·'), false, 'src/ui/inline.js must not contain middle dot');
});

test('dist/inline.html renders headerless compact layout, hides idle status, switches theme, and sends clicked/edited prompts under strict CSP', {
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
              locale: 'zh-CN',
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

        (async () => {
          await wait(140);
          const doc = iframe.contentDocument;
          const statusEl = doc.getElementById('status');
          log.extra.idleStatusText = statusEl?.textContent || '';
          log.extra.idleStatusHidden = Boolean(statusEl?.hidden);

          doc.querySelector('.chip-main')?.click();
          await wait(120);
          log.extra.afterClickStatus = statusEl?.textContent || '';
          log.extra.afterClickStatusHidden = Boolean(statusEl?.hidden);

          const editBtns = doc.querySelectorAll('.chip-edit');
          editBtns[1]?.click();
          const input = doc.getElementById('editorInput');
          input.value = '选项二（已微调）';
          input.dispatchEvent(new iframe.contentWindow.Event('input', { bubbles: true }));
          input.dispatchEvent(new iframe.contentWindow.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
          await wait(150);
          await raf2();
          finish();
        })();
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
  assert.equal(report.extra.hasHeading, false, 'permanent top header must be removed');
  assert.equal(report.extra.idleStatusHidden, true, 'status must be hidden when idle');
  assert.equal(report.extra.idleStatusText, '');
  assert.equal(report.extra.afterClickStatus, '已发送');
  assert.equal(report.extra.afterClickStatusHidden, false);
  assert.equal(report.extra.settingsBtnExists, true);
  assert.equal(report.extra.settingsBtnHidden, false);
  assert.equal(report.extra.settingsBtnExpanded, 'false');
  assert.equal(report.extra.settingsBtnInChips, true, '#settingsBtn must sit at the end of .chips');
  assert.equal(report.extra.theme, 'light');
  assert.equal(report.extra.lang, 'zh-CN');
  assert.deepEqual(report.chipTexts, ['选项一：中值滤波演示', '选项二：对比高斯噪声', '选项三：再出一道练习题']);
  assert.ok(report.sizeReports.length > 0 && report.sizeReports.at(-1).height > 24);
  assert.deepEqual(report.sentMessages, [
    { role: 'user', content: [{ type: 'text', text: '选项一：中值滤波演示' }] },
    { role: 'user', content: [{ type: 'text', text: '选项二（已微调）' }] }
  ]);
  assert.equal(report.extra.bodyText.includes('·'), false);
});

test('dist/inline.html switches all UI strings live between zh-CN and en-US via host-context-changed', {
  skip: !CHROME_BIN
}, async () => {
  const inlineHtml = fs.readFileSync(path.join(ROOT, 'dist', 'inline.html'), 'utf8');
  const report = await runHarnessScenario(inlineHtml, `
    const prefs = { count: 3, detail: 'balanced', style: 'default', customNote: '' };

    function snapshotLocale(doc) {
      const drawer = doc.getElementById('settingsDrawer');
      const statusEl = doc.getElementById('status');
      return {
        lang: doc.documentElement.lang,
        editTexts: Array.from(doc.querySelectorAll('.chip-edit')).map((el) => el.textContent.trim()),
        editorPlaceholder: doc.getElementById('editorInput')?.placeholder || '',
        editorSend: doc.getElementById('editorSend')?.textContent.trim() || '',
        editorCancel: doc.getElementById('editorCancel')?.textContent.trim() || '',
        settingsAriaLabel: doc.getElementById('settingsBtn')?.getAttribute('aria-label') || '',
        drawerText: drawer ? drawer.textContent.replace(/\\s+/g, ' ').trim() : '',
        notePlaceholder: doc.getElementById('noteInput')?.placeholder || '',
        statusText: statusEl?.textContent.trim() || '',
        statusHidden: Boolean(statusEl?.hidden)
      };
    }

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
            hostCapabilities: { message: {}, serverTools: {} },
            hostContext: { theme: 'dark', locale: 'zh-CN', platform: 'web', displayMode: 'inline' }
          }
        }, '*');
        return;
      }
      if (msg.method === 'tools/call') {
        log.toolCalls.push(msg.params);
        if (msg.params?.name === 'app_save_preferences') {
          Object.assign(prefs, msg.params.arguments || {});
        }
        iframe.contentWindow.postMessage({
          jsonrpc: '2.0',
          id: msg.id,
          result: {
            content: [{ type: 'text', text: 'ok' }],
            structuredContent: { preferences: { ...prefs }, ruleSynced: true }
          }
        }, '*');
        return;
      }
      if (msg.method === 'ui/notifications/initialized') {
        log.initializedNotif = true;
        iframe.contentWindow.postMessage({
          jsonrpc: '2.0',
          method: 'ui/notifications/tool-result',
          params: {
            content: [{ type: 'text', text: 'Rendered 2 options' }],
            structuredContent: { prompts: ['First option', 'Second option'] }
          }
        }, '*');

        (async () => {
          await wait(120);
          const doc = iframe.contentDocument;
          doc.querySelector('.chip-edit')?.click();
          doc.getElementById('settingsBtn')?.click();
          await wait(120);
          const briefBtn = findButtonByText(doc.getElementById('settingsDrawer'), '精简');
          briefBtn?.click();
          await wait(120);
          log.extra.zh = snapshotLocale(doc);

          iframe.contentWindow.postMessage({
            jsonrpc: '2.0',
            method: 'ui/notifications/host-context-changed',
            params: { locale: 'en-US' }
          }, '*');
          await wait(120);
          log.extra.en = snapshotLocale(doc);
          await raf2();
          finish();
        })();
      }
    });
  `);

  assert.deepEqual(report.iframeErrors, []);
  const { zh, en } = report.extra;
  assert.ok(zh && en, 'must capture both zh and en snapshots');

  assert.equal(zh.lang, 'zh-CN');
  assert.deepEqual(zh.editTexts, ['改', '改']);
  assert.equal(zh.editorPlaceholder, '微调后按 Enter 发送');
  assert.equal(zh.editorSend, '发送');
  assert.equal(zh.editorCancel, '取消');
  assert.equal(zh.notePlaceholder, '可选：如“优先建议补单测”');
  assert.equal(zh.statusText, '已保存，下轮生效');
  assert.equal(zh.statusHidden, false);
  for (const label of ['条数', '详细度', '精简', '适中', '详细', '风格', '默认', '工程执行', '深入追问', '轻松口语', '备注', '保存', '清空', '恢复默认']) {
    assert.ok(zh.drawerText.includes(label), `zh drawer must include "${label}", got: ${zh.drawerText}`);
  }
  assert.equal(zh.drawerText.includes('·'), false);

  assert.equal(en.lang, 'en');
  assert.deepEqual(en.editTexts, ['Edit', 'Edit']);
  assert.equal(en.editorPlaceholder, 'Tweak and press Enter to send');
  assert.equal(en.editorSend, 'Send');
  assert.equal(en.editorCancel, 'Cancel');
  assert.equal(en.notePlaceholder, 'Optional: e.g. "Prefer test follow-ups"');
  assert.equal(en.statusText, 'Saved (next turn)');
  assert.equal(en.statusHidden, false);
  for (const label of ['Count', 'Detail', 'Brief', 'Balanced', 'Detailed', 'Style', 'Default', 'Engineering', 'Exploratory', 'Casual', 'Note', 'Save', 'Clear', 'Reset']) {
    assert.ok(en.drawerText.includes(label), `en drawer must include "${label}", got: ${en.drawerText}`);
  }
  assert.equal(en.drawerText.includes('·'), false);
});

test('dist/inline.html settings drawer hydrates fresh preferences on every open and saves presets, custom note, clear, reset, and handles save error', {
  skip: !CHROME_BIN
}, async () => {
  const inlineHtml = fs.readFileSync(path.join(ROOT, 'dist', 'inline.html'), 'utf8');
  const report = await runHarnessScenario(inlineHtml, `
    const defaults = { count: 3, detail: 'balanced', style: 'default', customNote: '' };
    let serverPrefs = { count: 4, detail: 'detailed', style: 'engineering', customNote: 'Check edge cases' };
    let failNextSave = false;

    function pressedLabels(drawer) {
      return Array.from(drawer.querySelectorAll('button[aria-pressed="true"]')).map((el) => el.textContent.trim());
    }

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
            hostCapabilities: { message: {}, serverTools: {} },
            hostContext: { theme: 'light', locale: 'en-US', platform: 'web', displayMode: 'inline' }
          }
        }, '*');
        return;
      }
      if (msg.method === 'tools/call') {
        log.toolCalls.push(msg.params);
        if (msg.params?.name === 'app_get_preferences') {
          iframe.contentWindow.postMessage({
            jsonrpc: '2.0',
            id: msg.id,
            result: {
              content: [{ type: 'text', text: 'ok' }],
              structuredContent: { preferences: { ...serverPrefs }, defaults: { ...defaults } }
            }
          }, '*');
          return;
        }
        if (msg.params?.name === 'app_save_preferences') {
          if (failNextSave) {
            failNextSave = false;
            iframe.contentWindow.postMessage({
              jsonrpc: '2.0',
              id: msg.id,
              result: {
                isError: true,
                content: [{ type: 'text', text: 'Write failed' }]
              }
            }, '*');
            return;
          }
          const args = msg.params.arguments || {};
          if (args.reset) {
            serverPrefs = { ...defaults };
          }
          if (typeof args.count === 'number') serverPrefs.count = args.count;
          if (typeof args.detail === 'string') serverPrefs.detail = args.detail;
          if (typeof args.style === 'string') serverPrefs.style = args.style;
          if (typeof args.customNote === 'string') serverPrefs.customNote = args.customNote;
          iframe.contentWindow.postMessage({
            jsonrpc: '2.0',
            id: msg.id,
            result: {
              content: [{ type: 'text', text: 'saved' }],
              structuredContent: { preferences: { ...serverPrefs }, defaults: { ...defaults }, ruleSynced: true }
            }
          }, '*');
          return;
        }
      }
      if (msg.method === 'ui/notifications/initialized') {
        log.initializedNotif = true;
        iframe.contentWindow.postMessage({
          jsonrpc: '2.0',
          method: 'ui/notifications/tool-result',
          params: {
            content: [{ type: 'text', text: 'Rendered 2 options' }],
            structuredContent: { prompts: ['Run unit tests', 'Check diff'] }
          }
        }, '*');

        (async () => {
          await wait(120);
          const doc = iframe.contentDocument;
          const settingsBtn = doc.getElementById('settingsBtn');
          const drawer = doc.getElementById('settingsDrawer');
          const noteInput = doc.getElementById('noteInput');
          const statusEl = doc.getElementById('status');

          log.extra.noteMaxLength = noteInput?.maxLength;

          // 1. Open drawer -> fetches app_get_preferences
          settingsBtn.click();
          await wait(120);
          log.extra.openExpanded = settingsBtn.getAttribute('aria-expanded');
          log.extra.openDrawerHidden = drawer.hidden;
          log.extra.hydratedPressed = pressedLabels(drawer);
          log.extra.hydratedNote = noteInput.value;

          // 2. Click count=2, detail=brief, style=casual
          findButtonByText(drawer, '2').click();
          await wait(90);
          log.extra.afterCountStatus = statusEl.textContent.trim();
          log.extra.afterCountStatusHidden = statusEl.hidden;

          findButtonByText(drawer, 'Brief').click();
          await wait(90);

          findButtonByText(drawer, 'Casual').click();
          await wait(90);
          log.extra.afterPresetsPressed = pressedLabels(drawer);

          // 3. Custom note via Enter -> saves and auto-closes drawer
          noteInput.value = 'Prefer unit tests';
          noteInput.dispatchEvent(new iframe.contentWindow.Event('input', { bubbles: true }));
          noteInput.dispatchEvent(new iframe.contentWindow.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
          await wait(90);
          log.extra.afterEnterDrawerHidden = drawer.hidden;
          log.extra.afterEnterExpanded = settingsBtn.getAttribute('aria-expanded');

          // Reopen for Save button check
          settingsBtn.click();
          await wait(120);

          // 4. Custom note via Save button -> saves and auto-closes drawer
          noteInput.value = 'Include benchmarks';
          noteInput.dispatchEvent(new iframe.contentWindow.Event('input', { bubbles: true }));
          findButtonByText(drawer, 'Save').click();
          await wait(90);
          log.extra.afterSaveDrawerHidden = drawer.hidden;
          log.extra.afterSaveExpanded = settingsBtn.getAttribute('aria-expanded');
          log.extra.afterSaveStatus = statusEl.textContent.trim();

          // Reopen for Clear / Reset
          settingsBtn.click();
          await wait(120);

          // 5. Clear custom note
          findButtonByText(drawer, 'Clear').click();
          await wait(90);
          log.extra.afterClearNote = noteInput.value;

          // 6. Reset defaults
          findButtonByText(drawer, 'Reset').click();
          await wait(90);
          log.extra.afterResetPressed = pressedLabels(drawer);

          // 7. Close & reopen -> fresh fetch picks up external update
          settingsBtn.click();
          await wait(60);
          log.extra.closedExpanded = settingsBtn.getAttribute('aria-expanded');
          log.extra.closedDrawerHidden = drawer.hidden;

          serverPrefs = { count: 1, detail: 'detailed', style: 'exploratory', customNote: 'From another turn' };
          settingsBtn.click();
          await wait(120);
          log.extra.reopenedPressed = pressedLabels(drawer);
          log.extra.reopenedNote = noteInput.value;

          // 8. Failed Save keeps drawer open and shows error status
          failNextSave = true;
          noteInput.value = 'Unsaved draft';
          noteInput.dispatchEvent(new iframe.contentWindow.Event('input', { bubbles: true }));
          findButtonByText(drawer, 'Save').click();
          await wait(100);
          log.extra.failedSaveStatus = statusEl.textContent.trim();
          log.extra.failedSaveClass = statusEl.className;
          log.extra.failedSaveDrawerHidden = drawer.hidden;

          await raf2();
          finish();
        })();
      }
    });
  `, { timeoutMs: 4200, budgetMs: 6000 });

  assert.deepEqual(report.iframeErrors, []);
  assert.equal(report.extra.noteMaxLength, 120);
  assert.equal(report.extra.openExpanded, 'true');
  assert.equal(report.extra.openDrawerHidden, false);
  assert.deepEqual(report.extra.hydratedPressed, ['4', 'Detailed', 'Engineering']);
  assert.equal(report.extra.hydratedNote, 'Check edge cases');

  assert.equal(report.extra.afterCountStatus, 'Saved (next turn)');
  assert.equal(report.extra.afterCountStatusHidden, false);
  assert.deepEqual(report.extra.afterPresetsPressed, ['2', 'Brief', 'Casual']);
  assert.equal(report.extra.afterEnterDrawerHidden, true, 'pressing Enter in note input must close drawer on success');
  assert.equal(report.extra.afterEnterExpanded, 'false');
  assert.equal(report.extra.afterSaveDrawerHidden, true, 'clicking Save must close drawer on success');
  assert.equal(report.extra.afterSaveExpanded, 'false');
  assert.equal(report.extra.afterSaveStatus, 'Saved (next turn)');
  assert.equal(report.extra.afterClearNote, '');
  assert.deepEqual(report.extra.afterResetPressed, ['3', 'Balanced', 'Default']);

  assert.equal(report.extra.closedExpanded, 'false');
  assert.equal(report.extra.closedDrawerHidden, true);
  assert.deepEqual(report.extra.reopenedPressed, ['1', 'Detailed', 'Exploratory']);
  assert.equal(report.extra.reopenedNote, 'From another turn');

  assert.equal(report.extra.failedSaveStatus, 'Save failed');
  assert.ok(report.extra.failedSaveClass.includes('err'));
  assert.equal(report.extra.failedSaveDrawerHidden, false, 'failed Save must keep drawer open');

  assert.deepEqual(
    report.toolCalls.map(({ name, arguments: args }) => ({ name, arguments: args })),
    [
      { name: 'app_get_preferences', arguments: {} },
      { name: 'app_save_preferences', arguments: { count: 2 } },
      { name: 'app_save_preferences', arguments: { detail: 'brief' } },
      { name: 'app_save_preferences', arguments: { style: 'casual' } },
      { name: 'app_save_preferences', arguments: { customNote: 'Prefer unit tests' } },
      { name: 'app_get_preferences', arguments: {} },
      { name: 'app_save_preferences', arguments: { customNote: 'Include benchmarks' } },
      { name: 'app_get_preferences', arguments: {} },
      { name: 'app_save_preferences', arguments: { customNote: '' } },
      { name: 'app_save_preferences', arguments: { reset: true } },
      { name: 'app_get_preferences', arguments: {} },
      { name: 'app_save_preferences', arguments: { customNote: 'Unsaved draft' } }
    ]
  );
});

test('dist/inline.html hides settingsBtn when serverTools capability is absent while keeping send/edit interactive', {
  skip: !CHROME_BIN
}, async () => {
  const inlineHtml = fs.readFileSync(path.join(ROOT, 'dist', 'inline.html'), 'utf8');
  const report = await runHarnessScenario(inlineHtml, `
    let messageCount = 0;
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
            hostCapabilities: { message: {} },
            hostContext: { theme: 'dark', locale: 'en-US', platform: 'web', displayMode: 'inline' }
          }
        }, '*');
        return;
      }
      if (msg.method === 'tools/call') {
        log.toolCalls.push(msg.params);
        return;
      }
      if (msg.method === 'ui/message') {
        log.sentMessages.push(msg.params);
        messageCount += 1;
        iframe.contentWindow.postMessage({
          jsonrpc: '2.0',
          id: msg.id,
          result: messageCount === 1 ? {} : { isError: true }
        }, '*');
        return;
      }
      if (msg.method === 'ui/notifications/initialized') {
        log.initializedNotif = true;
        iframe.contentWindow.postMessage({
          jsonrpc: '2.0',
          method: 'ui/notifications/tool-result',
          params: {
            content: [{ type: 'text', text: 'ok' }],
            structuredContent: { prompts: ['Option A', 'Option B'] }
          }
        }, '*');
        (async () => {
          await wait(120);
          const doc = iframe.contentDocument;
          const statusEl = doc.getElementById('status');
          log.extra.idleStatusHidden = statusEl.hidden;

          const mains = doc.querySelectorAll('.chip-main');
          mains[0].click();
          await wait(100);
          log.extra.sentStatus = statusEl.textContent.trim();

          mains[1].click();
          await wait(100);
          log.extra.errStatus = statusEl.textContent.trim();
          log.extra.errClass = statusEl.className;

          await raf2();
          finish();
        })();
      }
    });
  `);

  assert.deepEqual(report.iframeErrors, []);
  assert.equal(report.extra.settingsBtnHidden, true, '#settingsBtn must be hidden when serverTools is absent');
  assert.equal(report.extra.drawerHidden, true);
  assert.deepEqual(report.toolCalls, []);
  assert.equal(report.extra.idleStatusHidden, true);
  assert.deepEqual(report.extra.editHidden, [false, false]);
  assert.deepEqual(report.extra.mainDisabled, [false, false]);
  assert.equal(report.extra.sentStatus, 'Sent');
  assert.equal(report.extra.errStatus, 'Send failed, retry');
  assert.ok(report.extra.errClass.includes('err'));
});

test('dist/inline.html gates send/edit controls and localizes cancellation and read-only status when message capability is absent', {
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
            hostContext: { theme: 'dark', locale: 'zh-CN', platform: 'web', displayMode: 'inline' }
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
        (async () => {
          await wait(120);
          const doc = iframe.contentDocument;
          const statusEl = doc.getElementById('status');
          log.extra.cancelledStatusZh = statusEl?.textContent.trim() || '';
          log.extra.cancelledHidden = Boolean(statusEl?.hidden);

          iframe.contentWindow.postMessage({
            jsonrpc: '2.0',
            method: 'ui/notifications/tool-result',
            params: {
              content: [{ type: 'text', text: 'ok' }],
              structuredContent: { prompts: ['只读预览选项'] }
            }
          }, '*');
          await wait(120);
          log.extra.readOnlyStatusZh = statusEl?.textContent.trim() || '';
          log.extra.readOnlyHidden = Boolean(statusEl?.hidden);

          iframe.contentWindow.postMessage({
            jsonrpc: '2.0',
            method: 'ui/notifications/host-context-changed',
            params: { locale: 'en-US' }
          }, '*');
          await wait(120);
          log.extra.readOnlyStatusEn = statusEl?.textContent.trim() || '';

          await raf2();
          finish();
        })();
      }
    });
  `);

  assert.deepEqual(report.iframeErrors, []);
  assert.equal(report.extra.theme, 'dark');
  assert.equal(report.extra.hasHeading, false);
  assert.equal(report.extra.settingsBtnHidden, true);
  assert.equal(report.extra.cancelledStatusZh, '已取消生成');
  assert.equal(report.extra.cancelledHidden, false);
  assert.equal(report.extra.readOnlyStatusZh, '只读预览');
  assert.equal(report.extra.readOnlyHidden, false);
  assert.equal(report.extra.readOnlyStatusEn, 'Read-only preview');
  assert.deepEqual(report.extra.editHidden, [true]);
  assert.deepEqual(report.extra.mainDisabled, [true]);
});

test('dist/inline.html falls back to navigator.language when hostContext.locale is omitted', {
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
            hostCapabilities: { message: {}, serverTools: {} },
            hostContext: { theme: 'light', platform: 'web', displayMode: 'inline' }
          }
        }, '*');
        return;
      }
      if (msg.method === 'ui/notifications/initialized') {
        log.initializedNotif = true;
        iframe.contentWindow.postMessage({
          jsonrpc: '2.0',
          method: 'ui/notifications/tool-result',
          params: {
            content: [{ type: 'text', text: 'ok' }],
            structuredContent: { prompts: ['Fallback check'] }
          }
        }, '*');
        (async () => {
          await wait(120);
          log.extra.navigatorLang = iframe.contentWindow.navigator.language || '';
          await raf2();
          finish();
        })();
      }
    });
  `);

  assert.deepEqual(report.iframeErrors, []);
  const expectZh = String(report.extra.navigatorLang || '').toLowerCase().startsWith('zh');
  assert.equal(report.extra.lang, expectZh ? 'zh-CN' : 'en');
  assert.deepEqual(report.extra.editTexts, [expectZh ? '改' : 'Edit']);
});

test('dist/inline.html preserves all server-returned prompts on tool-result even if settings drawer hydrated a smaller count', {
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
            hostCapabilities: { message: {}, serverTools: {} },
            hostContext: { theme: 'dark', locale: 'zh-CN', platform: 'web', displayMode: 'inline' }
          }
        }, '*');
        return;
      }
      if (msg.method === 'tools/call') {
        iframe.contentWindow.postMessage({
          jsonrpc: '2.0',
          id: msg.id,
          result: {
            content: [{ type: 'text', text: 'ok' }],
            structuredContent: {
              preferences: { count: 2, detail: 'balanced', style: 'default', customNote: '' }
            }
          }
        }, '*');
        return;
      }
      if (msg.method === 'ui/notifications/initialized') {
        log.initializedNotif = true;
        (async () => {
          await wait(100);
          iframe.contentDocument.getElementById('settingsBtn').click();
          await wait(120);
          iframe.contentWindow.postMessage({
            jsonrpc: '2.0',
            method: 'ui/notifications/tool-result',
            params: {
              content: [{ type: 'text', text: 'Rendered 4' }],
              structuredContent: {
                prompts: ['P1', 'P2', 'P3', 'P4'],
                preferences: { count: 4, detail: 'balanced', style: 'default', customNote: '' }
              }
            }
          }, '*');
          await wait(120);
          await raf2();
          finish();
        })();
      }
    });
  `);

  assert.deepEqual(report.iframeErrors, []);
  assert.deepEqual(report.chipTexts, ['P1', 'P2', 'P3', 'P4']);
});
