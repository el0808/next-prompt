import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables
} from '@modelcontextprotocol/ext-apps';
import {
  VERSION,
  MAX_PROMPTS,
  DEFAULT_PREFERENCES,
  normalizePreferences,
  normalizePrompts,
  sanitizeCustomNote
} from '../prompts.mjs';

const STRINGS = {
  zh: {
    htmlLang: 'zh-CN',
    chipSendTitle: '点击直接发送',
    chipReadOnlyTitle: '当前视图不支持直接发送',
    chipEdit: '改',
    chipEditTitle: '微调后再发送',
    editorPlaceholder: '微调后按 Enter 发送',
    send: '发送',
    cancel: '取消',
    settingsLabel: '偏好设置',
    statusLoading: '加载候选中…',
    statusSending: '正在发送…',
    statusSent: '已发送',
    statusSaved: '已保存，下轮生效',
    statusCancelled: '已取消生成',
    statusEmpty: '暂无候选建议',
    statusReadOnly: '只读预览',
    statusSendFailed: '发送未成功，请重试',
    statusSaveFailed: '保存失败',
    statusToolErrorFallback: '生成候选失败',
    statusInitFailed: '初始化失败',
    statusLoadPrefsFailed: '读取偏好失败',
    prefCount: '条数',
    prefDetail: '详细度',
    prefStyle: '风格',
    prefNote: '备注',
    detailBrief: '精简',
    detailBalanced: '适中',
    detailDetailed: '详细',
    styleDefault: '默认',
    styleEngineering: '工程执行',
    styleExploratory: '深入追问',
    styleCasual: '轻松口语',
    notePlaceholder: '可选：如“优先建议补单测”',
    save: '保存',
    clear: '清空',
    reset: '恢复默认'
  },
  en: {
    htmlLang: 'en',
    chipSendTitle: 'Click to send',
    chipReadOnlyTitle: 'Read-only view',
    chipEdit: 'Edit',
    chipEditTitle: 'Edit before sending',
    editorPlaceholder: 'Tweak and press Enter to send',
    send: 'Send',
    cancel: 'Cancel',
    settingsLabel: 'Preferences',
    statusLoading: 'Loading…',
    statusSending: 'Sending…',
    statusSent: 'Sent',
    statusSaved: 'Saved (next turn)',
    statusCancelled: 'Cancelled',
    statusEmpty: 'No suggestions',
    statusReadOnly: 'Read-only preview',
    statusSendFailed: 'Send failed, retry',
    statusSaveFailed: 'Save failed',
    statusToolErrorFallback: 'Failed to load suggestions',
    statusInitFailed: 'Initialization failed',
    statusLoadPrefsFailed: 'Failed to load preferences',
    prefCount: 'Count',
    prefDetail: 'Detail',
    prefStyle: 'Style',
    prefNote: 'Note',
    detailBrief: 'Brief',
    detailBalanced: 'Balanced',
    detailDetailed: 'Detailed',
    styleDefault: 'Default',
    styleEngineering: 'Engineering',
    styleExploratory: 'Exploratory',
    styleCasual: 'Casual',
    notePlaceholder: 'Optional: e.g. "Prefer test follow-ups"',
    save: 'Save',
    clear: 'Clear',
    reset: 'Reset'
  }
};

const DETAIL_LABEL_KEYS = {
  brief: 'detailBrief',
  balanced: 'detailBalanced',
  detailed: 'detailDetailed'
};

const STYLE_LABEL_KEYS = {
  default: 'styleDefault',
  engineering: 'styleEngineering',
  exploratory: 'styleExploratory',
  casual: 'styleCasual'
};

const chipsEl = document.getElementById('chips');
const settingsBtnEl = document.getElementById('settingsBtn');
const statusEl = document.getElementById('status');
const editorBarEl = document.getElementById('editorBar');
const editorInputEl = document.getElementById('editorInput');
const editorSendEl = document.getElementById('editorSend');
const editorCancelEl = document.getElementById('editorCancel');
const settingsDrawerEl = document.getElementById('settingsDrawer');
const prefCountLabelEl = document.getElementById('prefCountLabel');
const prefDetailLabelEl = document.getElementById('prefDetailLabel');
const prefStyleLabelEl = document.getElementById('prefStyleLabel');
const prefNoteLabelEl = document.getElementById('prefNoteLabel');
const noteInputEl = document.getElementById('noteInput');
const noteSaveEl = document.getElementById('noteSave');
const noteClearEl = document.getElementById('noteClear');
const prefsResetEl = document.getElementById('prefsReset');
const segButtons = Array.from(settingsDrawerEl.querySelectorAll('.seg-btn'));

function resolveLang(hostLocale) {
  const raw = typeof hostLocale === 'string' && hostLocale.trim()
    ? hostLocale.trim()
    : (typeof navigator !== 'undefined' && typeof navigator.language === 'string' ? navigator.language : '');
  return raw.toLowerCase().startsWith('zh') ? 'zh' : 'en';
}

const initialLang = resolveLang('');
document.documentElement.lang = STRINGS[initialLang].htmlLang;

const state = {
  prompts: [],
  phase: 'loading', // 'loading' | 'ready' | 'empty' | 'cancelled' | 'error'
  connected: false,
  canSendMessage: false,
  canCallServerTools: false,
  isSending: false,
  sentText: '',
  hostLocale: '',
  lang: initialLang,
  drawerOpen: false,
  isLoadingPrefs: false,
  isSavingPrefs: false,
  noteDirty: false,
  preferences: { ...DEFAULT_PREFERENCES },
  notice: null // { key: string, tone: '' | 'ok' | 'err', detail?: string } | null
};

let prefsMutationSeq = 0;
let prefsLoadSeq = 0;

const NOTICE_STRING_KEYS = {
  sent: 'statusSent',
  saved: 'statusSaved',
  sendFailed: 'statusSendFailed',
  saveFailed: 'statusSaveFailed',
  loadPrefsFailed: 'statusLoadPrefsFailed',
  toolError: 'statusToolErrorFallback',
  initError: 'statusInitFailed'
};

const app = new App({ name: 'Next Prompts', version: VERSION }, {});

function t(key) {
  return STRINGS[state.lang][key];
}

function applyHostContext(ctx) {
  if (!ctx) return;
  if (ctx.theme) applyDocumentTheme(ctx.theme);
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
  if (typeof ctx.locale === 'string' && ctx.locale.trim()) {
    state.hostLocale = ctx.locale.trim();
  }
  const nextLang = resolveLang(state.hostLocale);
  const langChanged = nextLang !== state.lang;
  state.lang = nextLang;
  document.documentElement.lang = STRINGS[nextLang].htmlLang;
  if (langChanged) {
    render();
  }
}

function computeStatus() {
  if (state.isSending) {
    return { text: t('statusSending'), tone: '' };
  }
  if (state.notice) {
    const fallbackKey = NOTICE_STRING_KEYS[state.notice.key];
    const text = state.notice.detail || (fallbackKey ? t(fallbackKey) : '');
    if (text) {
      return { text, tone: state.notice.tone || '' };
    }
  }
  if (state.phase === 'cancelled') {
    return { text: t('statusCancelled'), tone: '' };
  }
  if (state.phase === 'empty') {
    return { text: t('statusEmpty'), tone: '' };
  }
  if (state.phase === 'loading' && state.prompts.length === 0) {
    return { text: t('statusLoading'), tone: '' };
  }
  if (state.connected && !state.canSendMessage) {
    return { text: t('statusReadOnly'), tone: '' };
  }
  return { text: '', tone: '' };
}

function renderStatus() {
  const { text, tone } = computeStatus();
  statusEl.textContent = text;
  statusEl.className = tone ? `status ${tone}` : 'status';
  statusEl.hidden = !text;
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

function closeDrawer() {
  state.drawerOpen = false;
  state.isLoadingPrefs = false;
  state.noteDirty = false;
  render();
}

async function fetchFreshPreferences() {
  if (!state.connected || !state.canCallServerTools) return;
  const startMutationSeq = prefsMutationSeq;
  const loadSeq = ++prefsLoadSeq;
  state.isLoadingPrefs = true;
  render();
  try {
    const res = await app.callServerTool({
      name: 'app_get_preferences',
      arguments: {}
    });
    if (loadSeq !== prefsLoadSeq || startMutationSeq !== prefsMutationSeq) return;
    if (res?.isError) {
      state.notice = { key: 'loadPrefsFailed', tone: 'err' };
      return;
    }
    if (state.notice?.key === 'loadPrefsFailed') {
      state.notice = null;
    }
    if (res?.structuredContent?.preferences) {
      state.preferences = normalizePreferences(res.structuredContent.preferences);
      if (!state.noteDirty) {
        noteInputEl.value = state.preferences.customNote;
      }
    }
  } catch {
    if (loadSeq !== prefsLoadSeq || startMutationSeq !== prefsMutationSeq) return;
    state.notice = { key: 'loadPrefsFailed', tone: 'err' };
  } finally {
    if (loadSeq === prefsLoadSeq) {
      state.isLoadingPrefs = false;
      render();
    }
  }
}

async function toggleDrawer() {
  if (!state.connected || !state.canCallServerTools) return;
  state.drawerOpen = !state.drawerOpen;
  if (state.drawerOpen) {
    state.noteDirty = false;
    noteInputEl.value = state.preferences.customNote;
    await fetchFreshPreferences();
  } else {
    state.isLoadingPrefs = false;
    state.noteDirty = false;
    render();
  }
}

async function savePreferencesPatch(patch, { closeOnSuccess = false } = {}) {
  if (!state.connected || !state.canCallServerTools || state.isSavingPrefs || state.isLoadingPrefs) return;
  prefsMutationSeq += 1;
  state.isSavingPrefs = true;
  render();

  try {
    const res = await app.callServerTool({
      name: 'app_save_preferences',
      arguments: patch
    });
    if (res?.isError) {
      state.notice = { key: 'saveFailed', tone: 'err' };
    } else {
      const nextPrefs = res?.structuredContent?.preferences
        ? normalizePreferences(res.structuredContent.preferences)
        : (patch.reset
          ? { ...DEFAULT_PREFERENCES }
          : normalizePreferences(patch, state.preferences));
      state.preferences = nextPrefs;
      if (!state.noteDirty || Object.prototype.hasOwnProperty.call(patch, 'customNote') || patch.reset) {
        noteInputEl.value = state.preferences.customNote;
        state.noteDirty = false;
      }
      if (closeOnSuccess) {
        state.drawerOpen = false;
      }
      state.notice = { key: 'saved', tone: 'ok' };
    }
  } catch {
    state.notice = { key: 'saveFailed', tone: 'err' };
  } finally {
    state.isSavingPrefs = false;
    render();
  }
}

async function sendPrompt(text) {
  const clean = String(text || '').trim();
  if (!clean || state.isSending || !state.connected || !state.canSendMessage) return;

  state.isSending = true;
  editorSendEl.disabled = true;
  render();

  try {
    const res = await app.sendMessage({
      role: 'user',
      content: [{ type: 'text', text: clean }]
    });
    if (res?.isError) {
      state.notice = { key: 'sendFailed', tone: 'err' };
    } else {
      state.sentText = clean;
      closeEditor();
      state.notice = { key: 'sent', tone: 'ok' };
    }
  } catch {
    state.notice = { key: 'sendFailed', tone: 'err' };
  } finally {
    state.isSending = false;
    editorSendEl.disabled = !editorInputEl.value.trim();
    render();
  }
}

function renderDrawer(canUseTools) {
  if (!canUseTools) {
    state.drawerOpen = false;
    state.noteDirty = false;
  }

  settingsBtnEl.hidden = !canUseTools;
  settingsBtnEl.setAttribute('aria-label', t('settingsLabel'));
  settingsBtnEl.title = t('settingsLabel');
  settingsBtnEl.setAttribute('aria-expanded', String(canUseTools && state.drawerOpen));
  settingsBtnEl.classList.toggle('open', canUseTools && state.drawerOpen);

  settingsDrawerEl.hidden = !(canUseTools && state.drawerOpen);

  prefCountLabelEl.textContent = t('prefCount');
  prefDetailLabelEl.textContent = t('prefDetail');
  prefStyleLabelEl.textContent = t('prefStyle');
  prefNoteLabelEl.textContent = t('prefNote');
  noteInputEl.placeholder = t('notePlaceholder');
  noteSaveEl.textContent = t('save');
  noteClearEl.textContent = t('clear');
  prefsResetEl.textContent = t('reset');

  const drawerBusy = state.isSavingPrefs || state.isLoadingPrefs;
  for (const btn of segButtons) {
    const key = btn.dataset.prefKey;
    const rawVal = btn.dataset.prefValue;
    let isActive = false;
    if (key === 'count') {
      isActive = state.preferences.count === Number(rawVal);
    } else if (key === 'detail') {
      btn.textContent = t(DETAIL_LABEL_KEYS[rawVal]);
      isActive = state.preferences.detail === rawVal;
    } else if (key === 'style') {
      btn.textContent = t(STYLE_LABEL_KEYS[rawVal]);
      isActive = state.preferences.style === rawVal;
    }
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-pressed', String(isActive));
    btn.disabled = drawerBusy;
  }

  noteInputEl.disabled = drawerBusy;
  noteSaveEl.disabled = drawerBusy;
  noteClearEl.disabled = drawerBusy;
  prefsResetEl.disabled = drawerBusy;
}

function render() {
  const interactive = state.connected && state.canSendMessage;
  const canUseTools = state.connected && state.canCallServerTools;

  if (!interactive) {
    closeEditor();
  }

  editorInputEl.placeholder = t('editorPlaceholder');
  editorSendEl.textContent = t('send');
  editorCancelEl.textContent = t('cancel');
  editorSendEl.hidden = !interactive;
  editorSendEl.disabled = !editorInputEl.value.trim() || state.isSending;

  renderDrawer(canUseTools);

  chipsEl.querySelectorAll('.chip').forEach((node) => node.remove());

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
    mainBtn.title = interactive ? t('chipSendTitle') : t('chipReadOnlyTitle');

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
    editBtn.title = t('chipEditTitle');
    editBtn.textContent = t('chipEdit');
    editBtn.hidden = !interactive;
    editBtn.disabled = !interactive || state.isSending;
    editBtn.addEventListener('click', () => {
      openEditor(text);
    });

    chip.append(mainBtn, editBtn);
    chipsEl.insertBefore(chip, settingsBtnEl);
  });

  chipsEl.hidden = state.prompts.length === 0 && !canUseTools;
  renderStatus();
}

function applyPrompts(rawList, isFinal) {
  const cleaned = normalizePrompts(rawList, isFinal ? MAX_PROMPTS : state.preferences.count);
  if (cleaned.length > 0) {
    state.prompts = cleaned;
    state.phase = 'ready';
    if (!state.sentText && state.notice?.key !== 'saved') {
      state.notice = null;
    }
  } else if (isFinal) {
    state.prompts = [];
    state.phase = 'empty';
    if (state.notice?.key !== 'saved') {
      state.notice = null;
    }
  }
  render();
}

settingsBtnEl.addEventListener('click', () => {
  void toggleDrawer();
});

for (const btn of segButtons) {
  btn.addEventListener('click', () => {
    const key = btn.dataset.prefKey;
    const rawVal = btn.dataset.prefValue;
    if (key === 'count') {
      void savePreferencesPatch({ count: Number(rawVal) });
    } else if (key === 'detail') {
      void savePreferencesPatch({ detail: rawVal });
    } else if (key === 'style') {
      void savePreferencesPatch({ style: rawVal });
    }
  });
}

noteInputEl.addEventListener('input', () => {
  state.noteDirty = true;
});

noteInputEl.addEventListener('keydown', (e) => {
  if (e.isComposing) return;
  if (e.key === 'Enter') {
    e.preventDefault();
    void savePreferencesPatch({ customNote: sanitizeCustomNote(noteInputEl.value) }, { closeOnSuccess: true });
  } else if (e.key === 'Escape') {
    e.preventDefault();
    closeDrawer();
  }
});

noteSaveEl.addEventListener('click', () => {
  void savePreferencesPatch({ customNote: sanitizeCustomNote(noteInputEl.value) }, { closeOnSuccess: true });
});

noteClearEl.addEventListener('click', () => {
  void savePreferencesPatch({ customNote: '' });
});

prefsResetEl.addEventListener('click', () => {
  void savePreferencesPatch({ reset: true });
});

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
    const errText = result?.content?.[0]?.text || '';
    state.notice = { key: 'toolError', tone: 'err', detail: errText };
    render();
    return;
  }
  if (result?.structuredContent?.preferences && !state.drawerOpen && !state.isSavingPrefs) {
    state.preferences = normalizePreferences(result.structuredContent.preferences);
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
  state.notice = null;
  render();
};

app.onhostcontextchanged = (ctx) => {
  applyHostContext(ctx);
};

async function init() {
  render();
  try {
    await app.connect();
    state.connected = true;
    applyHostContext(app.getHostContext());
    const caps = app.getHostCapabilities() || {};
    state.canSendMessage = Boolean(caps.message);
    state.canCallServerTools = Boolean(caps.serverTools);
    render();
  } catch (err) {
    state.connected = false;
    state.canSendMessage = false;
    state.canCallServerTools = false;
    state.phase = 'error';
    state.notice = {
      key: 'initError',
      tone: 'err',
      detail: err?.message ? `${t('statusInitFailed')}: ${err.message}` : ''
    };
    render();
  }
}

void init();
