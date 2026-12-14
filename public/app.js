const STORAGE_KEYS = {
  theme: 'linguabridge_theme',
  sourceLang: 'linguabridge_source_lang',
  targetLang: 'linguabridge_target_lang',
  autoTranslate: 'linguabridge_auto_translate',
  history: 'linguabridge_history',
};

const QUICK_SOURCE_CODES = ['auto', 'en', 'es', 'fr', 'de', 'hi'];
const QUICK_TARGET_CODES = ['es', 'en', 'fr', 'de', 'ja', 'hi', 'ar'];

const SAMPLE_PHRASES = {
  greeting: 'Hello! How are you doing today? I am excited to learn a new language.',
  travel: 'Excuse me, could you tell me the quickest way to the nearest train station?',
  business: 'Thank you for sending the proposal. Let us schedule a call tomorrow to review the timeline.',
  tech: 'The translation API responds quickly and supports automatic language detection.',
};

const state = {
  languages: [],
  languageMap: new Map(),
  maxTextLength: 5000,
  detectedSourceLanguage: null,
  lastTranslatedText: '',
  activeRequestController: null,
  debounceTimer: null,
  speakingTarget: null, // 'source' | 'target' | null
  recognition: null,
  isListening: false,
  history: [],
};

const els = {
  serverStatusDot: document.getElementById('serverStatusDot'),
  providerSelect: document.getElementById('providerSelect'),
  themeToggleBtn: document.getElementById('themeToggleBtn'),
  themeIconSun: document.getElementById('themeIconSun'),
  themeIconMoon: document.getElementById('themeIconMoon'),
  sourceLangSelect: document.getElementById('sourceLangSelect'),
  targetLangSelect: document.getElementById('targetLangSelect'),
  sourceQuickPills: document.getElementById('sourceQuickPills'),
  targetQuickPills: document.getElementById('targetQuickPills'),
  swapLangBtn: document.getElementById('swapLangBtn'),
  sourceText: document.getElementById('sourceText'),
  detectedLangBadge: document.getElementById('detectedLangBadge'),
  pasteBtn: document.getElementById('pasteBtn'),
  clearBtn: document.getElementById('clearBtn'),
  speakSourceBtn: document.getElementById('speakSourceBtn'),
  copySourceBtn: document.getElementById('copySourceBtn'),
  micBtn: document.getElementById('micBtn'),
  charCount: document.getElementById('charCount'),
  autoTranslateToggle: document.getElementById('autoTranslateToggle'),
  translateBtn: document.getElementById('translateBtn'),
  providerBadge: document.getElementById('providerBadge'),
  speechRateSelect: document.getElementById('speechRateSelect'),
  loadingState: document.getElementById('loadingState'),
  errorBanner: document.getElementById('errorBanner'),
  errorMessage: document.getElementById('errorMessage'),
  retryBtn: document.getElementById('retryBtn'),
  translatedOutput: document.getElementById('translatedOutput'),
  speakTargetBtn: document.getElementById('speakTargetBtn'),
  copyTargetBtn: document.getElementById('copyTargetBtn'),
  copyTargetLabel: document.getElementById('copyTargetLabel'),
  latencyBadge: document.getElementById('latencyBadge'),
  historyList: document.getElementById('historyList'),
  clearHistoryBtn: document.getElementById('clearHistoryBtn'),
  toast: document.getElementById('toast'),
};

let toastTimer = null;

function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.classList.add('hidden');
  }, 2200);
}

function applyTheme(theme) {
  const normalized = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', normalized);
  els.themeIconSun.classList.toggle('hidden', normalized === 'dark');
  els.themeIconMoon.classList.toggle('hidden', normalized === 'light');
  localStorage.setItem(STORAGE_KEYS.theme, normalized);
}

function getLanguageName(code) {
  if (!code) return '';
  if (code === 'auto') return 'Auto-Detect';
  return state.languageMap.get(code)?.name || code;
}

function getSpeechLocale(code) {
  if (!code || code === 'auto') return 'en-US';
  return state.languageMap.get(code)?.speechCode || code;
}

function isRtlLanguage(code) {
  return Boolean(state.languageMap.get(code)?.rtl);
}

function updateTextDirections() {
  const effectiveSource =
    els.sourceLangSelect.value === 'auto'
      ? state.detectedSourceLanguage
      : els.sourceLangSelect.value;
  els.sourceText.dir = isRtlLanguage(effectiveSource) ? 'rtl' : 'ltr';
  els.translatedOutput.dir = isRtlLanguage(els.targetLangSelect.value) ? 'rtl' : 'ltr';
}

function populateLanguageSelects() {
  els.sourceLangSelect.innerHTML = '';
  els.targetLangSelect.innerHTML = '';

  const autoOption = document.createElement('option');
  autoOption.value = 'auto';
  autoOption.textContent = 'Detect Language (Auto)';
  els.sourceLangSelect.appendChild(autoOption);

  for (const lang of state.languages) {
    const label =
      lang.nativeName && lang.nativeName !== lang.name
        ? `${lang.name} (${lang.nativeName})`
        : lang.name;

    const srcOpt = document.createElement('option');
    srcOpt.value = lang.code;
    srcOpt.textContent = label;
    els.sourceLangSelect.appendChild(srcOpt);

    const tgtOpt = document.createElement('option');
    tgtOpt.value = lang.code;
    tgtOpt.textContent = label;
    els.targetLangSelect.appendChild(tgtOpt);
  }

  const savedSource = localStorage.getItem(STORAGE_KEYS.sourceLang) || 'auto';
  const savedTarget = localStorage.getItem(STORAGE_KEYS.targetLang) || 'es';

  els.sourceLangSelect.value =
    savedSource === 'auto' || state.languageMap.has(savedSource) ? savedSource : 'auto';
  els.targetLangSelect.value = state.languageMap.has(savedTarget) ? savedTarget : 'es';
}

function renderQuickPills() {
  const buildPills = (container, codes, currentVal, onSelect) => {
    container.innerHTML = '';
    for (const code of codes) {
      if (code !== 'auto' && !state.languageMap.has(code)) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `quick-pill${currentVal === code ? ' active' : ''}`;
      btn.textContent = code === 'auto' ? 'Auto' : getLanguageName(code);
      btn.addEventListener('click', () => onSelect(code));
      container.appendChild(btn);
    }
  };

  buildPills(els.sourceQuickPills, QUICK_SOURCE_CODES, els.sourceLangSelect.value, (code) => {
    els.sourceLangSelect.value = code;
    onLanguageChange();
  });

  buildPills(els.targetQuickPills, QUICK_TARGET_CODES, els.targetLangSelect.value, (code) => {
    els.targetLangSelect.value = code;
    onLanguageChange();
  });
}

function updateSourceUiState() {
  const text = els.sourceText.value;
  const hasText = text.trim().length > 0;
  els.charCount.textContent = `${text.length} / ${state.maxTextLength}`;
  els.charCount.classList.toggle('warn', text.length > state.maxTextLength * 0.9);
  els.clearBtn.disabled = text.length === 0;
  els.copySourceBtn.disabled = !hasText;
  els.speakSourceBtn.disabled = !hasText || !('speechSynthesis' in window);
}

function setOutputLoading(isLoading) {
  els.loadingState.classList.toggle('hidden', !isLoading);
  els.translateBtn.disabled = isLoading;
  if (isLoading) {
    els.translatedOutput.classList.add('hidden');
    els.errorBanner.classList.add('hidden');
  } else {
    els.translatedOutput.classList.remove('hidden');
  }
}

function clearOutput() {
  state.lastTranslatedText = '';
  state.detectedSourceLanguage = null;
  els.detectedLangBadge.classList.add('hidden');
  els.providerBadge.classList.add('hidden');
  els.latencyBadge.textContent = '';
  els.errorBanner.classList.add('hidden');
  els.translatedOutput.textContent = 'Translation will appear here...';
  els.translatedOutput.classList.add('empty');
  els.copyTargetBtn.disabled = true;
  els.speakTargetBtn.disabled = true;
  updateTextDirections();
}

function showTranslationError(message) {
  els.errorMessage.textContent = message;
  els.errorBanner.classList.remove('hidden');
}

async function performTranslation({ saveToHistory = true } = {}) {
  const text = els.sourceText.value;
  if (!text.trim()) {
    clearOutput();
    return;
  }

  if (state.activeRequestController) {
    state.activeRequestController.abort();
  }
  const controller = new AbortController();
  state.activeRequestController = controller;

  setOutputLoading(true);
  els.errorBanner.classList.add('hidden');

  const source = els.sourceLangSelect.value;
  const target = els.targetLangSelect.value;
  const provider = els.providerSelect.value;

  try {
    const response = await fetch('/api/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, source, target, provider }),
      signal: controller.signal,
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error || `Request failed with status ${response.status}`);
    }

    state.lastTranslatedText = data.translatedText || '';
    state.detectedSourceLanguage = data.detectedSourceLanguage || null;

    els.translatedOutput.textContent = state.lastTranslatedText;
    els.translatedOutput.classList.remove('empty');
    els.copyTargetBtn.disabled = !state.lastTranslatedText;
    els.speakTargetBtn.disabled =
      !state.lastTranslatedText || !('speechSynthesis' in window);

    if (source === 'auto' && state.detectedSourceLanguage) {
      const confidenceText =
        typeof data.confidence === 'number'
          ? ` (${Math.round(data.confidence * 100)}%)`
          : '';
      els.detectedLangBadge.textContent = `Detected: ${getLanguageName(
        state.detectedSourceLanguage
      )}${confidenceText}`;
      els.detectedLangBadge.classList.remove('hidden');
    } else {
      els.detectedLangBadge.classList.add('hidden');
    }

    els.providerBadge.textContent = data.providerLabel || data.provider || '';
    els.providerBadge.classList.toggle('hidden', !els.providerBadge.textContent);
    els.latencyBadge.textContent =
      typeof data.durationMs === 'number' ? `${data.durationMs} ms` : '';

    updateTextDirections();

    if (saveToHistory && state.lastTranslatedText && text.trim()) {
      addToHistory({
        sourceText: text.trim(),
        translatedText: state.lastTranslatedText,
        sourceLang:
          source === 'auto' ? state.detectedSourceLanguage || 'auto' : source,
        targetLang: target,
        providerLabel: data.providerLabel || data.provider,
      });
    }
  } catch (err) {
    if (err.name === 'AbortError') return;
    showTranslationError(err.message || 'Unable to translate text right now.');
  } finally {
    if (state.activeRequestController === controller) {
      state.activeRequestController = null;
      setOutputLoading(false);
    }
  }
}

function scheduleAutoTranslate() {
  clearTimeout(state.debounceTimer);
  if (!els.sourceText.value.trim()) {
    clearOutput();
    return;
  }
  if (!els.autoTranslateToggle.checked) return;

  state.debounceTimer = setTimeout(() => {
    performTranslation({ saveToHistory: false });
  }, 550);
}

function onLanguageChange() {
  localStorage.setItem(STORAGE_KEYS.sourceLang, els.sourceLangSelect.value);
  localStorage.setItem(STORAGE_KEYS.targetLang, els.targetLangSelect.value);
  renderQuickPills();
  updateTextDirections();
  if (els.sourceText.value.trim()) {
    performTranslation({ saveToHistory: true });
  }
}

function swapLanguages() {
  const currentSource = els.sourceLangSelect.value;
  const currentTarget = els.targetLangSelect.value;

  let nextTarget = currentSource;
  if (nextTarget === 'auto') {
    nextTarget =
      state.detectedSourceLanguage && state.languageMap.has(state.detectedSourceLanguage)
        ? state.detectedSourceLanguage
        : 'en';
  }

  if (currentTarget === nextTarget) {
    showToast('Select two different languages to swap.');
    return;
  }

  els.sourceLangSelect.value = currentTarget;
  els.targetLangSelect.value = nextTarget;

  if (state.lastTranslatedText) {
    els.sourceText.value = state.lastTranslatedText;
    updateSourceUiState();
  }

  onLanguageChange();
}

async function copyText(text, buttonEl, labelEl = null, defaultLabel = 'Copy') {
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const temp = document.createElement('textarea');
    temp.value = text;
    document.body.appendChild(temp);
    temp.select();
    document.execCommand('copy');
    temp.remove();
  }

  buttonEl.classList.add('copied');
  if (labelEl) labelEl.textContent = 'Copied!';
  showToast('Copied to clipboard');

  setTimeout(() => {
    buttonEl.classList.remove('copied');
    if (labelEl) labelEl.textContent = defaultLabel;
  }, 1600);
}

function stopSpeech() {
  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
  state.speakingTarget = null;
  els.speakSourceBtn.classList.remove('speaking');
  els.speakTargetBtn.classList.remove('speaking');
}

function speakText(which) {
  if (!('speechSynthesis' in window)) {
    showToast('Text-to-speech is not supported in this browser.');
    return;
  }

  const wasSame = state.speakingTarget === which;
  stopSpeech();
  if (wasSame) return;

  const text = which === 'source' ? els.sourceText.value.trim() : state.lastTranslatedText.trim();
  if (!text) return;

  const langCode =
    which === 'source'
      ? els.sourceLangSelect.value === 'auto'
        ? state.detectedSourceLanguage || 'en'
        : els.sourceLangSelect.value
      : els.targetLangSelect.value;

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = getSpeechLocale(langCode);
  utterance.rate = Number(els.speechRateSelect.value || 1);

  const voices = window.speechSynthesis.getVoices();
  const baseLang = utterance.lang.split('-')[0].toLowerCase();
  const matchedVoice =
    voices.find((v) => v.lang.toLowerCase() === utterance.lang.toLowerCase()) ||
    voices.find((v) => v.lang.toLowerCase().startsWith(baseLang));
  if (matchedVoice) {
    utterance.voice = matchedVoice;
  }

  const btn = which === 'source' ? els.speakSourceBtn : els.speakTargetBtn;
  state.speakingTarget = which;
  btn.classList.add('speaking');

  utterance.onend = () => stopSpeech();
  utterance.onerror = () => stopSpeech();

  window.speechSynthesis.speak(utterance);
}

function initSpeechRecognition() {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) return;

  els.micBtn.classList.remove('hidden');
  const recognition = new SpeechRec();
  recognition.continuous = false;
  recognition.interimResults = true;
  state.recognition = recognition;

  recognition.onresult = (event) => {
    let transcript = '';
    for (let i = 0; i < event.results.length; i++) {
      transcript += event.results[i][0].transcript;
    }
    els.sourceText.value = transcript;
    updateSourceUiState();
  };

  recognition.onend = () => {
    state.isListening = false;
    els.micBtn.classList.remove('listening');
    if (els.sourceText.value.trim()) {
      performTranslation({ saveToHistory: true });
    }
  };

  recognition.onerror = () => {
    state.isListening = false;
    els.micBtn.classList.remove('listening');
    showToast('Voice input stopped or unavailable.');
  };

  els.micBtn.addEventListener('click', () => {
    if (state.isListening) {
      recognition.stop();
      return;
    }
    const langCode =
      els.sourceLangSelect.value === 'auto' ? 'en' : els.sourceLangSelect.value;
    recognition.lang = getSpeechLocale(langCode);
    state.isListening = true;
    els.micBtn.classList.add('listening');
    recognition.start();
  });
}

function loadHistory() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.history);
    const parsed = raw ? JSON.parse(raw) : [];
    state.history = Array.isArray(parsed) ? parsed : [];
  } catch {
    state.history = [];
  }
  renderHistory();
}

function saveHistory() {
  localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(state.history));
}

function addToHistory(entry) {
  const duplicateIdx = state.history.findIndex(
    (item) =>
      item.sourceText === entry.sourceText &&
      item.targetLang === entry.targetLang &&
      item.sourceLang === entry.sourceLang
  );
  if (duplicateIdx !== -1) {
    state.history.splice(duplicateIdx, 1);
  }
  state.history.unshift({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    ...entry,
  });
  state.history = state.history.slice(0, 12);
  saveHistory();
  renderHistory();
}

function renderHistory() {
  els.historyList.innerHTML = '';
  els.clearHistoryBtn.classList.toggle('hidden', state.history.length === 0);

  if (state.history.length === 0) {
    const emptyMsg = document.createElement('p');
    emptyMsg.className = 'history-empty';
    emptyMsg.textContent = 'Your translated phrases will appear here for quick reuse.';
    els.historyList.appendChild(emptyMsg);
    return;
  }

  for (const item of state.history) {
    const card = document.createElement('div');
    card.className = 'history-card';
    card.tabIndex = 0;

    const top = document.createElement('div');
    top.className = 'history-card-top';

    const langPair = document.createElement('span');
    langPair.textContent = `${getLanguageName(item.sourceLang)} → ${getLanguageName(item.targetLang)}`;

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'history-delete';
    delBtn.title = 'Remove item';
    delBtn.textContent = '×';
    delBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      state.history = state.history.filter((x) => x.id !== item.id);
      saveHistory();
      renderHistory();
    });

    top.appendChild(langPair);
    top.appendChild(delBtn);

    const srcP = document.createElement('p');
    srcP.className = 'history-source';
    srcP.textContent = item.sourceText;

    const tgtP = document.createElement('p');
    tgtP.className = 'history-target';
    tgtP.textContent = item.translatedText;

    card.appendChild(top);
    card.appendChild(srcP);
    card.appendChild(tgtP);

    const restore = () => {
      if (item.sourceLang && (item.sourceLang === 'auto' || state.languageMap.has(item.sourceLang))) {
        els.sourceLangSelect.value = item.sourceLang;
      }
      if (item.targetLang && state.languageMap.has(item.targetLang)) {
        els.targetLangSelect.value = item.targetLang;
      }
      els.sourceText.value = item.sourceText;
      updateSourceUiState();
      renderQuickPills();
      performTranslation({ saveToHistory: false });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    card.addEventListener('click', restore);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        restore();
      }
    });

    els.historyList.appendChild(card);
  }
}

async function loadBackendMetadata() {
  try {
    const [healthRes, langsRes] = await Promise.all([
      fetch('/api/health'),
      fetch('/api/languages'),
    ]);

    if (!healthRes.ok || !langsRes.ok) {
      throw new Error('Failed to connect to backend API.');
    }

    const health = await healthRes.json();
    const langPayload = await langsRes.json();

    state.languages = langPayload.languages || [];
    state.languageMap = new Map(state.languages.map((l) => [l.code, l]));
    state.maxTextLength = health.maxTextLength || 5000;
    els.sourceText.maxLength = state.maxTextLength;

    els.serverStatusDot.classList.add('online');
    els.serverStatusDot.title = `Backend online (${health.providers?.activePrimaryLabel || 'Ready'})`;

    const configured = health.providers?.configured || {};
    for (const option of els.providerSelect.options) {
      if (option.value === 'google-cloud' && !configured['google-cloud']) {
        option.textContent = 'Google Cloud Translate API (needs server key)';
      }
      if (option.value === 'microsoft' && !configured.microsoft) {
        option.textContent = 'Microsoft Translator API (needs server key)';
      }
    }

    populateLanguageSelects();
    renderQuickPills();
    updateSourceUiState();
    updateTextDirections();
  } catch (err) {
    els.serverStatusDot.classList.add('offline');
    showTranslationError(err.message || 'Backend server is unreachable.');
  }
}

function wireEvents() {
  els.themeToggleBtn.addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-theme');
    applyTheme(current === 'dark' ? 'light' : 'dark');
  });

  els.sourceLangSelect.addEventListener('change', onLanguageChange);
  els.targetLangSelect.addEventListener('change', onLanguageChange);
  els.swapLangBtn.addEventListener('click', swapLanguages);

  els.providerSelect.addEventListener('change', () => {
    if (els.sourceText.value.trim()) {
      performTranslation({ saveToHistory: false });
    }
  });

  els.sourceText.addEventListener('input', () => {
    updateSourceUiState();
    scheduleAutoTranslate();
  });

  els.sourceText.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      performTranslation({ saveToHistory: true });
    }
  });

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 's') {
      e.preventDefault();
      swapLanguages();
    }
  });

  els.translateBtn.addEventListener('click', () => performTranslation({ saveToHistory: true }));
  els.retryBtn.addEventListener('click', () => performTranslation({ saveToHistory: true }));

  els.clearBtn.addEventListener('click', () => {
    stopSpeech();
    els.sourceText.value = '';
    updateSourceUiState();
    clearOutput();
    els.sourceText.focus();
  });

  els.pasteBtn.addEventListener('click', async () => {
    try {
      const clipText = await navigator.clipboard.readText();
      if (clipText) {
        els.sourceText.value = clipText.slice(0, state.maxTextLength);
        updateSourceUiState();
        performTranslation({ saveToHistory: true });
      }
    } catch {
      showToast('Clipboard read blocked by browser permissions.');
    }
  });

  els.copySourceBtn.addEventListener('click', () =>
    copyText(els.sourceText.value, els.copySourceBtn)
  );
  els.copyTargetBtn.addEventListener('click', () =>
    copyText(state.lastTranslatedText, els.copyTargetBtn, els.copyTargetLabel, 'Copy Translation')
  );

  els.speakSourceBtn.addEventListener('click', () => speakText('source'));
  els.speakTargetBtn.addEventListener('click', () => speakText('target'));

  document.querySelectorAll('.sample-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      const sample = SAMPLE_PHRASES[chip.dataset.sample];
      if (!sample) return;
      els.sourceText.value = sample;
      updateSourceUiState();
      performTranslation({ saveToHistory: true });
    });
  });

  const savedAuto = localStorage.getItem(STORAGE_KEYS.autoTranslate);
  if (savedAuto !== null) {
    els.autoTranslateToggle.checked = savedAuto === 'true';
  }
  els.autoTranslateToggle.addEventListener('change', () => {
    localStorage.setItem(STORAGE_KEYS.autoTranslate, String(els.autoTranslateToggle.checked));
  });

  els.clearHistoryBtn.addEventListener('click', () => {
    state.history = [];
    saveHistory();
    renderHistory();
  });
}

async function init() {
  const preferredTheme =
    localStorage.getItem(STORAGE_KEYS.theme) ||
    (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  applyTheme(preferredTheme);
  wireEvents();
  initSpeechRecognition();
  loadHistory();
  await loadBackendMetadata();
}

init();
