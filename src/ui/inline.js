import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables
} from '@modelcontextprotocol/ext-apps';
import { normalizePrompts } from '../prompts.mjs';

const headingTextEl = document.getElementById('headingText');
const chipsEl = document.getElementById('chips');
const statusEl = document.getElementById('status');
const editorBarEl = document.getElementById('editorBar');
const editorInputEl = document.getElementById('editorInput');
const editorSendEl = document.getElementById('editorSend');
const editorCancelEl = document.getElementById('editorCancel');

const state = {
  prompts: [],
  phase: 'loading', // 'loading' | 'ready' | 'empty' | 'cancelled' | 'error'
  connected: false,
  canSendMessage: false,
  isSending: false,
  sentText: ''
};

const app = new App({ name: 'Next Prompts', version: '1.1.0' }, {});

function setStatus(text, tone = '') {
  statusEl.textContent = text || '';
  statusEl.className = tone ? `status ${tone}` : 'status';
}

function applyThemeContext(ctx) {
  if (!ctx) return;
  if (ctx.theme) applyDocumentTheme(ctx.theme);
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
}

function openEditor(text) {
  if (!state.connected || !state.canSendMessage || state.isSending) return;
  editorBarEl.hidden = false;
  editorInputEl.value = text || '';
  editorSendEl.disabled = !editorInputEl.value.trim() || state.isSending;
  editorInputEl.focus();
  const len = editorInputEl.value.length;
  try {
    editorInputEl.setSelectionRange(len, len);
  } catch {
    // Ignore selection errors in detached frames
  }
}

function closeEditor() {
  editorBarEl.hidden = true;
  editorInputEl.value = '';
}

async function sendPrompt(text) {
  const clean = String(text || '').trim();
  if (!clean || state.isSending || !state.connected || !state.canSendMessage) return;

  state.isSending = true;
  editorSendEl.disabled = true;
  setStatus('正在发送…', '');
  render();

  try {
    const res = await app.sendMessage({
      role: 'user',
      content: [{ type: 'text', text: clean }]
    });
    if (res?.isError) {
      setStatus('发送未成功，请重试', 'err');
    } else {
      state.sentText = clean;
      closeEditor();
      setStatus('已发送', 'ok');
    }
  } catch (err) {
    setStatus(`发送失败：${err?.message || '未知错误'}`, 'err');
  } finally {
    state.isSending = false;
    editorSendEl.disabled = !editorInputEl.value.trim();
    render();
  }
}

function render() {
  const interactive = state.connected && state.canSendMessage;
  headingTextEl.textContent = interactive ? '点击直接发送下一句' : '下一步建议（只读预览）';
  if (!interactive) {
    closeEditor();
  }
  editorSendEl.hidden = !interactive;

  chipsEl.innerHTML = '';

  if (!state.prompts.length) {
    if (state.phase === 'loading') {
      setStatus('加载候选中…', '');
    } else if (state.phase === 'cancelled') {
      setStatus('已取消生成', '');
    } else if (state.phase === 'empty') {
      setStatus('暂无候选建议', '');
    }
    return;
  }

  state.prompts.forEach((text, index) => {
    const chip = document.createElement('div');
    const isSent = state.sentText === text;
    chip.className = [
      'chip',
      index === 0 ? 'primary' : '',
      interactive ? 'interactive' : '',
      isSent ? 'sent' : ''
    ].filter(Boolean).join(' ');

    const mainBtn = document.createElement('button');
    mainBtn.type = 'button';
    mainBtn.className = 'chip-main';
    mainBtn.disabled = !interactive || state.isSending;
    mainBtn.title = interactive ? '点击直接发送' : '当前视图不支持直接发送';

    const idx = document.createElement('span');
    idx.className = 'idx';
    idx.textContent = isSent ? '✓' : String(index + 1);

    const textSpan = document.createElement('span');
    textSpan.className = 'chip-text';
    textSpan.textContent = text;

    mainBtn.append(idx, textSpan);
    if (interactive) {
      mainBtn.addEventListener('click', () => {
        void sendPrompt(text);
      });
    }

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'chip-edit';
    editBtn.title = '微调后再发送';
    editBtn.textContent = '改';
    editBtn.hidden = !interactive;
    editBtn.disabled = !interactive || state.isSending;
    editBtn.addEventListener('click', () => {
      openEditor(text);
    });

    chip.append(mainBtn, editBtn);
    chipsEl.appendChild(chip);
  });
}

function applyPrompts(rawList, isFinal) {
  const cleaned = normalizePrompts(rawList);
  if (cleaned.length > 0) {
    state.prompts = cleaned;
    state.phase = 'ready';
    if (!state.sentText) setStatus('', '');
  } else if (isFinal) {
    state.prompts = [];
    state.phase = 'empty';
  }
  render();
}

editorInputEl.addEventListener('input', () => {
  editorSendEl.disabled = !editorInputEl.value.trim() || state.isSending;
});

editorInputEl.addEventListener('keydown', (e) => {
  if (e.isComposing) return;
  if (e.key === 'Enter') {
    e.preventDefault();
    void sendPrompt(editorInputEl.value);
  } else if (e.key === 'Escape') {
    e.preventDefault();
    closeEditor();
  }
});

editorSendEl.addEventListener('click', () => {
  void sendPrompt(editorInputEl.value);
});

editorCancelEl.addEventListener('click', closeEditor);

// Register handlers BEFORE app.connect()
app.ontoolinput = (params) => {
  const args = params?.arguments;
  if (args && Array.isArray(args.prompts)) {
    applyPrompts(args.prompts, false);
  }
};

app.ontoolresult = (result) => {
  if (result?.isError) {
    state.prompts = [];
    state.phase = 'error';
    const errText = result?.content?.[0]?.text || '生成候选失败';
    setStatus(errText, 'err');
    render();
    return;
  }
  const prompts = result?.structuredContent?.prompts;
  if (Array.isArray(prompts)) {
    applyPrompts(prompts, true);
  } else if (state.prompts.length === 0) {
    state.phase = 'empty';
    render();
  }
};

app.ontoolcancelled = () => {
  state.phase = 'cancelled';
  render();
};

app.onhostcontextchanged = (ctx) => {
  applyThemeContext(ctx);
};

async function init() {
  render();
  try {
    await app.connect();
    state.connected = true;
    applyThemeContext(app.getHostContext());
    const caps = app.getHostCapabilities() || {};
    state.canSendMessage = Boolean(caps.message);
    render();
  } catch (err) {
    state.connected = false;
    state.canSendMessage = false;
    state.phase = 'error';
    setStatus(`初始化失败：${err?.message || '无法连接宿主'}`, 'err');
    render();
  }
}

void init();
