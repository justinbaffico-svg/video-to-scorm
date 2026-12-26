/*
 * Video to SCORM Studio: browser app.
 * Single dependency-free script. The server owns the state and pushes snapshots over SSE;
 * this script renders them idempotently into the markup in index.html (which is the contract).
 */
(() => {
  'use strict';

  // ===========================================================================
  // Constants and small helpers
  // ===========================================================================
  const SETTINGS_KEYS = [
    'theme',
    'completionPercentage',
    'scrubMode',
    'scormVersion',
    'compression',
    'resumePlayback',
    'unlockScrubOnComplete',
    'allowPlaybackSpeed',
    'autoplay',
    'completionVerb',
    'reportScore',
    'showExitButton',
    'optimizeForSlides',
  ];
  // Settings that change what the preview player does (compression only affects the build output).
  const PREVIEW_KEYS = SETTINGS_KEYS.filter(
    (k) => k !== 'theme' && k !== 'compression' && k !== 'optimizeForSlides'
  );
  const DEMO_FILE_NAME = 'demo-walkthrough.mp4';
  const RECENT_KEY = 'v2s.recentFolders';
  const THEME_CACHE_KEY = 'v2s.themeCache';
  const RECENT_MAX = 5;
  const LOG_CAP = 400;
  const ALERT_MS = 7000;
  const SETTINGS_DEBOUNCE_MS = 120;
  const PREVIEW_RELOAD_DEBOUNCE_MS = 500;
  const OVERLAY_TTL_MS = 4000;
  const SUPPORTED_UPLOAD_EXTS = /\.(mp4|mov|m4v|mkv|avi|webm|wmv|flv|mpeg|mpg|ts|srt|vtt)$/i;
  const CAPTION_EXTS = /\.(srt|vtt)$/i;

  const $ = (id) => document.getElementById(id);
  const reducedMotion = () =>
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const scrollBehavior = () => (reducedMotion() ? 'auto' : 'smooth');
  const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

  function storageGet(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (_e) {
      return null;
    }
  }
  function storageSet(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch (_e) {
      /* storage unavailable: ignore */
    }
  }

  function plural(n, one, many) {
    return n + ' ' + (n === 1 ? one : many || one + 's');
  }

  function fmtNumber(n) {
    try {
      return Number(n).toLocaleString('en-US');
    } catch (_e) {
      return String(n);
    }
  }

  function formatBytes(bytes) {
    const b = Number(bytes) || 0;
    if (b <= 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    const idx = Math.min(units.length - 1, Math.floor(Math.log(b) / Math.log(1024)));
    const val = b / Math.pow(1024, idx);
    let str;
    if (idx === 0) str = String(Math.round(val));
    else if (val < 10) str = val.toFixed(1).replace(/\.0$/, '');
    else str = String(Math.round(val));
    return str + ' ' + units[idx];
  }

  const pad2 = (n) => (n < 10 ? '0' : '') + n;

  // 02:14 or 1:02:14 (used for player positions)
  function formatClock(sec) {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    return h > 0 ? h + ':' + pad2(m) + ':' + pad2(r) : pad2(m) + ':' + pad2(r);
  }

  // 4:32 or 1:02:14 (used for video lengths)
  function formatDuration(sec) {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    return h > 0 ? h + ':' + pad2(m) + ':' + pad2(r) : m + ':' + pad2(r);
  }

  // 48 min, 1 h 12 min, 40 sec
  function formatTotalDuration(sec) {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    if (s < 60) return s + ' sec';
    const totalMin = Math.round(s / 60);
    if (totalMin < 60) return totalMin + ' min';
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    return m ? h + ' h ' + m + ' min' : h + ' h';
  }

  function formatSpokenLength(sec) {
    const s = Math.max(1, Math.round(Number(sec) || 0));
    if (s < 60) return plural(s, 'second');
    const m = Math.floor(s / 60);
    const r = s % 60;
    return plural(m, 'minute') + (r ? ' ' + plural(r, 'second') : '');
  }

  // 42%, with one decimal only under 10%
  function formatPct(p) {
    const v = Math.max(0, Math.min(100, Number(p) || 0));
    if (v === 0) return '0%';
    if (v < 10) return v.toFixed(1) + '%';
    return Math.floor(v) + '%';
  }

  function versionLabel(v) {
    if (v === '2004-3rd') return 'SCORM 2004, 3rd edition';
    if (v === '2004-4th') return 'SCORM 2004, 4th edition';
    return 'SCORM 1.2';
  }

  function stripTrailingSlash(p) {
    const s = String(p || '').trim();
    if (s.length > 1 && /[\\/]$/.test(s)) return s.replace(/[\\/]+$/, '') || s;
    return s;
  }

  // Shows the home folder as "~" so paths read the way people type them.
  function displayPath(p) {
    const s = stripTrailingSlash(p);
    return s
      .replace(/^\/Users\/[^/]+(?=\/|$)/, '~')
      .replace(/^\/home\/[^/]+(?=\/|$)/, '~')
      .replace(/^[A-Za-z]:\\Users\\[^\\]+(?=\\|$)/, '~');
  }

  function sentence(msg) {
    const s = String(msg || '').trim();
    if (!s) return '';
    return /[.?]$/.test(s) ? s : s + '.';
  }

  function joinMessages(list) {
    return (list || []).map(sentence).filter(Boolean).join(' ');
  }

  function isShown(el) {
    return Boolean(el) && el.getClientRects().length > 0;
  }

  function setText(el, text) {
    if (el && el.textContent !== text) el.textContent = text;
  }

  function setHidden(el, hidden) {
    if (el && el.hidden !== hidden) el.hidden = hidden;
  }

  function setAttr(el, name, value) {
    if (el && el.getAttribute(name) !== value) el.setAttribute(name, value);
  }

  // Never overwrite a field the user is in.
  function setValue(el, value) {
    if (!el || document.activeElement === el) return;
    const v = String(value);
    if (el.value !== v) el.value = v;
  }

  function setChecked(el, checked) {
    if (!el || document.activeElement === el) return;
    if (el.checked !== checked) el.checked = checked;
  }

  function isDemoItem(item) {
    return Boolean(item && item.probe && item.probe.fileName === DEMO_FILE_NAME);
  }

  function settingsSubset(settings, keys) {
    const out = {};
    keys.forEach((k) => {
      out[k] = settings ? settings[k] : undefined;
    });
    return out;
  }

  // ===========================================================================
  // Elements
  // ===========================================================================
  const el = {
    page: $('page'),
    steps: $('steps'),
    howItWorksBtn: $('how-it-works-btn'),
    themeBtn: $('theme-btn'),
    themeBtnSwatches: $('theme-btn-swatches'),
    themeBtnName: $('theme-btn-name'),

    source: $('source'),
    pathbar: $('pathbar'),
    pathbarLabel: $('pathbar-label'),
    sourcePath: $('source-path'),
    browseSourceBtn: $('browse-source-btn'),
    findVideosBtn: $('find-videos-btn'),
    scanRecursiveCb: $('scan-recursive-cb'),
    recentFolders: $('recent-folders'),
    recentList: $('recent-list'),
    pickFilesBtn: $('pick-files-btn'),
    pickFolderUploadBtn: $('pick-folder-upload-btn'),
    sampleBtn: $('sample-btn'),
    filePicker: $('file-picker'),
    folderPicker: $('folder-picker'),
    sourceStatus: $('source-status'),
    sourceStatusText: $('source-status-text'),
    globalAlert: $('global-alert'),

    howto: $('howto'),
    startTourBtn: $('start-tour-btn'),
    howtoVideo: $('howto-video'),
    playTutorialBtn: $('play-tutorial-btn'),

    workspace: $('workspace'),
    videoCount: $('video-count'),
    clearQueueBtn: $('clear-queue-btn'),
    videoList: $('video-list'),
    videosFoot: $('videos-foot'),

    previewPanel: $('preview-panel'),
    courseTitle: $('course-title'),
    buildOneBtn: $('build-one-btn'),
    downloadOneBtn: $('download-one-btn'),
    downloadMp4Btn: $('download-mp4-btn'),
    previewMeta: $('preview-meta'),
    stage: $('stage'),
    previewIframe: $('preview-iframe'),
    confettiCanvas: $('confetti-canvas'),
    completionSplash: $('completion-splash'),
    splashStatus: $('splash-status'),
    splashWatched: $('splash-watched'),
    splashStandard: $('splash-standard'),
    splashDismissBtn: $('splash-dismiss-btn'),
    splashReplayBtn: $('splash-replay-btn'),
    stageCollapseBtn: $('stage-collapse-btn'),
    simRelaunchBtn: $('sim-relaunch-btn'),
    simResetBtn: $('sim-reset-btn'),
    stageExpandBtn: $('stage-expand-btn'),

    watchMeter: $('watch-meter'),
    watchMeterFill: $('watch-meter-fill'),
    watchMeterGoal: $('watch-meter-goal'),
    inspWatched: $('insp-watched'),
    inspGoal: $('insp-goal'),
    inspStatus: $('insp-status'),
    inspMaxViewed: $('insp-max-viewed'),
    inspLocation: $('insp-location'),
    inspStandard: $('insp-standard'),
    inspSuspendLen: $('insp-suspend-len'),
    logCount: $('log-count'),
    scormApiLog: $('scorm-api-log'),

    editVideoBtn: $('edit-video-btn'),
    editsLabel: $('edits-label'),
    editsOpenBtn: $('edits-open-btn'),
    editsClearBtn: $('edits-clear-btn'),
    autoTrimAllBtn: $('auto-trim-all-btn'),
    optSlides: $('opt-slides'),

    capLabel: $('cap-label'),
    capAddBtn: $('cap-add-btn'),
    capRmBtn: $('cap-rm-btn'),
    capInput: $('cap-input'),
    courseIdentifier: $('course-identifier'),

    settingsPanel: $('settings-panel'),
    scopeGroup: $('scope'),
    scopeNote: $('scope-note'),
    scopeResetBtn: $('scope-reset-btn'),
    lookSwatches: $('look-swatches'),
    lookName: $('look-name'),
    lookTagline: $('look-tagline'),
    lookStrip: $('look-strip'),
    browseThemesBtn: $('browse-themes-btn'),

    completionNumber: $('completion-number'),
    completionSlider: $('completion-slider'),
    completionPresets: $('completion-presets'),
    scrubModeGroup: $('scrub-mode-group'),
    scormVersion: $('scorm-version'),
    compressionSelect: $('compression-select'),
    optResume: $('opt-resume'),
    optUnlockComplete: $('opt-unlock-complete'),
    optSpeed: $('opt-speed'),
    optAutoplay: $('opt-autoplay'),
    optExitBtn: $('opt-exit-btn'),
    optReportScore: $('opt-report-score'),
    completionVerb: $('completion-verb'),

    buildbar: $('buildbar'),
    outputDirInput: $('output-dir-input'),
    browseOutputBtn: $('browse-output-btn'),
    revealOutputBtn: $('reveal-output-btn'),
    buildSummary: $('build-summary'),
    buildProgress: $('build-progress'),
    buildProgressFill: $('build-progress-fill'),
    downloadAllBtn: $('download-all-btn'),
    buildAllBtn: $('build-all-btn'),

    themeDrawer: $('theme-drawer'),
    closeThemeDrawerBtn: $('close-theme-drawer-btn'),
    specThemeName: $('spec-theme-name'),
    specThemeCat: $('spec-theme-cat'),
    specThemeTagline: $('spec-theme-tagline'),
    specSwatches: $('spec-swatches'),
    specFontHeading: $('spec-font-heading'),
    specFontBody: $('spec-font-body'),
    specFontMeta: $('spec-font-meta'),
    themeFilterTabs: $('theme-filter-tabs'),
    themeGrid: $('theme-grid'),

    tutorialDialog: $('tutorial-dialog'),
    closeTutorialBtn: $('close-tutorial-btn'),
    tutorialVideo: $('tutorial-video'),
    tutorialTourBtn: $('tutorial-tour-btn'),

    tour: $('tour'),
    tourSpot: $('tour-spot'),
    tourCard: $('tour-card'),
    tourCount: $('tour-count'),
    tourTitle: $('tour-title'),
    tourBody: $('tour-body'),
    tourSkipBtn: $('tour-skip-btn'),
    tourBackBtn: $('tour-back-btn'),
    tourNextBtn: $('tour-next-btn'),

    dropOverlay: $('drop-overlay'),
    tplVideoRow: $('tpl-video-row'),
    tplThemeCard: $('tpl-theme-card'),
  };

  // Let the step rail move focus to the workspace.
  if (el.workspace && !el.workspace.hasAttribute('tabindex')) el.workspace.setAttribute('tabindex', '-1');

  // ===========================================================================
  // Client state
  // ===========================================================================
  let rawSnapshot = null; // last snapshot exactly as the server sent it
  let appState = {
    globalSettings: null,
    outputDir: '',
    isBatchRunning: false,
    demoAvailable: false,
    themes: [],
    items: [],
  };

  let selectedId = null;
  let pendingSelectId = null; // select this item as soon as it appears in state
  let scope = 'all';
  let scopeForId = undefined; // the selection the scope radio was last derived for
  let themeFilter = 'all';
  let renderedThemeIds = ''; // theme list the strip and grid were built for
  let renderedGridFilter = null;
  let appliedThemeId = null;
  let hasRevealed = false;
  let busy = false; // scanning or uploading
  let autoTrimRunning = false; // "Trim dead air" on every video
  let lastSavedOutputDir = null;
  let wasBatchRunning = false;
  const batchIds = new Set();

  // Optimistic overlays: local edits shown immediately, until the server echoes them.
  // key 'global' or an item id -> { settings, at }
  const overlays = new Map();
  const writeTimers = new Map();
  const stateWaiters = [];

  // Preview bookkeeping
  let lastPreview = null; // { id, key, theme }
  let previewReloadTimer = null;
  let simCmiStore = {};
  // True between a learner reset and the new player's first Initialize call, so the
  // outgoing player's unload-time saves cannot write old progress into the fresh record.
  let simFrozen = false;
  let hasCelebratedCompletion = false;
  let latestWatchedPercent = 0;
  let confettiRafId = null;
  let logRows = 0;

  // ===========================================================================
  // Alerts and API
  // ===========================================================================
  let alertTimer = null;
  function showAlert(msg, opts) {
    const alertEl = el.globalAlert;
    if (!alertEl) return;
    if (alertTimer) clearTimeout(alertTimer);
    if (!msg) {
      alertEl.hidden = true;
      return;
    }
    const info = Boolean(opts && opts.info);
    alertEl.classList.toggle('is-info', info);
    alertEl.setAttribute('role', info ? 'status' : 'alert');
    alertEl.textContent = msg;
    alertEl.hidden = false;
    alertTimer = setTimeout(() => {
      alertEl.hidden = true;
    }, ALERT_MS);
  }
  el.globalAlert.addEventListener('click', () => showAlert(null));

  const OFFLINE_MSG = 'Could not reach the Studio server. Check that it is still running, then try again.';

  async function apiJson(url, method, body) {
    let res;
    try {
      res = await fetch(url, {
        method: method || 'GET',
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (_e) {
      throw new Error(OFFLINE_MSG);
    }
    let data = null;
    try {
      data = await res.json();
    } catch (_e) {
      data = null;
    }
    if (!res.ok) {
      const err = new Error((data && data.error) || 'The request failed (' + res.status + '). Try again.');
      err.status = res.status;
      throw err;
    }
    return data || {};
  }

  function alertError(err) {
    showAlert(sentence((err && err.message) || String(err)));
  }

  // ===========================================================================
  // Themes: the app wears the shared theme (spec 4.7)
  // ===========================================================================
  function hexToRgb(hex) {
    let h = String(hex || '').trim().replace(/^#/, '');
    if (h.length === 3 || h.length === 4) h = h.split('').map((c) => c + c).join('');
    if (!/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(h)) return null;
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }

  function rgbToHex(rgb) {
    return '#' + rgb.map((c) => pad2Hex(Math.round(Math.max(0, Math.min(255, c))))).join('');
  }
  function pad2Hex(n) {
    const s = n.toString(16);
    return s.length < 2 ? '0' + s : s;
  }

  // WCAG 2.x relative luminance
  function luminance(rgb) {
    const lin = (c) => {
      const v = c / 255;
      return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
  }

  function contrastRatio(a, b) {
    const la = luminance(a);
    const lb = luminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }

  function mixRgb(a, b, t) {
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  }

  // #ffffff or #111111, whichever reads better on the accent.
  function computeOnAccent(accentHex) {
    const accent = hexToRgb(accentHex);
    if (!accent) return '#ffffff';
    const white = [255, 255, 255];
    const ink = [17, 17, 17];
    return contrastRatio(white, accent) >= contrastRatio(ink, accent) ? '#ffffff' : '#111111';
  }

  // The accent as a text colour on the surface: mixed toward the text colour in 15% steps until it reaches 4.5:1.
  function computeAccentInk(accentHex, surfaceHex, textHex) {
    const accent = hexToRgb(accentHex);
    const surface = hexToRgb(surfaceHex);
    const text = hexToRgb(textHex);
    if (!accent || !surface || !text) return accentHex;
    if (contrastRatio(accent, surface) >= 4.5) return rgbToHex(accent);
    for (let step = 1; step <= 7; step++) {
      const t = Math.min(1, step * 0.15);
      const mixed = mixRgb(accent, text, t);
      if (contrastRatio(mixed, surface) >= 4.5 || t >= 1) return rgbToHex(mixed);
    }
    return rgbToHex(text);
  }

  function themeVars(theme) {
    const p = theme.palette;
    return {
      '--t-page': p.pageBg,
      '--t-surface': p.surfaceBg,
      '--t-accent': p.accent,
      '--t-accent2': p.accentSecondary,
      '--t-text': p.text,
      '--t-font-heading': theme.fonts.headingStack,
      '--t-font-body': theme.fonts.bodyStack,
      '--t-on-accent': computeOnAccent(p.accent),
      '--t-accent-ink': computeAccentInk(p.accent, p.surfaceBg, p.text),
    };
  }

  function applyAppTheme(theme) {
    if (!theme || !theme.palette || !theme.fonts) return;
    const root = document.documentElement;
    const vars = themeVars(theme);
    const scheme = theme.isLight ? 'light' : 'dark';
    root.dataset.theme = theme.id;
    Object.keys(vars).forEach((k) => root.style.setProperty(k, vars[k]));
    root.style.colorScheme = scheme;
    storageSet(THEME_CACHE_KEY, JSON.stringify({ id: theme.id, vars, scheme }));
    appliedThemeId = theme.id;
  }

  function findTheme(id) {
    const list = appState.themes || [];
    return list.find((t) => t.id === id) || list.find((t) => t.id === 'midnight-studio') || list[0] || null;
  }

  // ===========================================================================
  // Snapshot handling: overlays, selection, render
  // ===========================================================================
  function settingsMatch(actual, wanted) {
    if (!actual) return false;
    return Object.keys(wanted).every((k) => actual[k] === wanted[k]);
  }

  function buildView(raw) {
    const view = JSON.parse(JSON.stringify(raw));
    view.items = view.items || [];
    view.themes = view.themes || [];
    const now = Date.now();
    overlays.forEach((ov, key) => {
      const pendingWrite = writeTimers.has(key) || ov.inFlight;
      if (key === 'global') {
        if (!view.globalSettings) return;
        if (!pendingWrite && (settingsMatch(view.globalSettings, ov.settings) || now - ov.at > OVERLAY_TTL_MS)) {
          overlays.delete(key);
          return;
        }
        Object.assign(view.globalSettings, ov.settings);
      } else {
        const item = view.items.find((i) => i.id === key);
        if (!item) {
          overlays.delete(key);
          return;
        }
        const echoed = item.useCustomSettings && settingsMatch(item.customSettings, ov.settings);
        if (!pendingWrite && (echoed || now - ov.at > OVERLAY_TTL_MS)) {
          overlays.delete(key);
          return;
        }
        item.useCustomSettings = true;
        item.customSettings = Object.assign({}, item.customSettings, ov.settings);
      }
    });
    return view;
  }

  function handleSnapshot(snapshot) {
    if (!snapshot || typeof snapshot !== 'object') return;
    rawSnapshot = snapshot;
    refreshView();
  }

  function refreshView() {
    if (!rawSnapshot) return;
    appState = buildView(rawSnapshot);
    render();
    for (let i = stateWaiters.length - 1; i >= 0; i--) {
      const w = stateWaiters[i];
      let ok = false;
      try {
        ok = w.test(appState);
      } catch (_e) {
        ok = false;
      }
      if (ok) {
        stateWaiters.splice(i, 1);
        clearTimeout(w.timer);
        w.resolve(appState);
      }
    }
  }

  function waitForState(test, timeoutMs) {
    return new Promise((resolve, reject) => {
      if (test(appState)) {
        resolve(appState);
        return;
      }
      const waiter = { test, resolve, timer: null };
      waiter.timer = setTimeout(() => {
        const idx = stateWaiters.indexOf(waiter);
        if (idx >= 0) stateWaiters.splice(idx, 1);
        reject(new Error('The sample video did not show up in time. Try again.'));
      }, timeoutMs || 15000);
      stateWaiters.push(waiter);
    });
  }

  function itemById(id) {
    return (appState.items || []).find((i) => i.id === id) || null;
  }

  function selectedItem() {
    return selectedId ? itemById(selectedId) : null;
  }

  function ensureSelection() {
    const items = appState.items || [];
    if (pendingSelectId && itemById(pendingSelectId)) {
      selectedId = pendingSelectId;
      pendingSelectId = null;
    }
    if (!selectedId || !itemById(selectedId)) {
      selectedId = items.length ? items[0].id : null;
    }
  }

  function selectItem(id, opts) {
    if (!itemById(id)) {
      pendingSelectId = id;
      return;
    }
    if (selectedId === id) {
      if (opts && opts.focus) focusRow(id);
      return;
    }
    selectedId = id;
    render();
    if (opts && opts.focus) focusRow(id);
  }

  function focusRow(id) {
    const li = rowFor(id);
    const btn = li && li.querySelector('.video-row-main');
    if (btn) btn.focus();
  }

  function effectiveSettings(item) {
    if (item && item.useCustomSettings) return item.customSettings;
    return appState.globalSettings;
  }

  // The settings the controls show: shared in "all" scope, the selected video's in "one" scope.
  function scopeSettings() {
    if (scope === 'one') {
      const item = selectedItem();
      if (item) return effectiveSettings(item);
    }
    return appState.globalSettings;
  }

  function render() {
    if (!appState.globalSettings) return;
    ensureSelection();
    deriveScope();

    const sharedTheme = findTheme(appState.globalSettings.theme);
    if (sharedTheme && sharedTheme.id !== appliedThemeId) applyAppTheme(sharedTheme);

    trackBatch();
    renderPageState();
    renderSteps();
    renderSource();
    renderVideoList();
    renderPreviewPanel();
    renderSettings();
    renderThemes();
    renderBuildbar();
    syncPreview();
    if (tour.active) scheduleTourPosition();
  }

  // ===========================================================================
  // Page state and step rail (spec 3)
  // ===========================================================================
  function renderPageState() {
    const loaded = appState.items.length > 0;
    const state = loaded ? 'loaded' : 'empty';
    if (el.page.dataset.state !== state) el.page.dataset.state = state;
    setHidden(el.workspace, !loaded);
    setHidden(el.buildbar, !loaded);
    setHidden(el.howto, loaded);
    setText(el.pathbarLabel, loaded ? 'Add another folder' : 'Folder path');

    if (loaded && !hasRevealed) {
      hasRevealed = true;
      if (!reducedMotion() && typeof el.workspace.animate === 'function') {
        el.workspace.animate(
          [
            { opacity: 0, transform: 'translateY(8px)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 220, easing: 'ease-out' }
        );
      }
    }
    if (!loaded) setFullView(false);
    updateBuildbarHeight();
  }

  function allBuilt() {
    const items = appState.items;
    return items.length > 0 && items.every((i) => i.status === 'done');
  }

  function renderSteps() {
    const loaded = appState.items.length > 0;
    const done = allBuilt();
    const statuses = {
      source: loaded ? 'done' : 'current',
      adjust: !loaded ? 'todo' : done ? 'done' : 'current',
      build: appState.isBatchRunning ? 'current' : done ? 'done' : 'todo',
    };
    if (appState.isBatchRunning && statuses.adjust === 'current') statuses.adjust = 'done';
    el.steps.querySelectorAll('li[data-step]').forEach((li) => {
      const key = li.dataset.step;
      const status = statuses[key] || 'todo';
      if (li.dataset.status !== status) li.dataset.status = status;
      const btn = li.querySelector('.step-btn');
      if (!btn) return;
      btn.disabled = key !== 'source' && !loaded;
      if (status === 'current') btn.setAttribute('aria-current', 'step');
      else btn.removeAttribute('aria-current');
    });
  }

  el.steps.addEventListener('click', (e) => {
    const btn = e.target.closest('.step-btn');
    if (!btn || btn.disabled) return;
    const li = btn.closest('li[data-step]');
    const target =
      li.dataset.step === 'source' ? el.sourcePath : li.dataset.step === 'adjust' ? el.workspace : el.buildAllBtn;
    if (!target || !isShown(target)) return;
    target.scrollIntoView({ behavior: scrollBehavior(), block: li.dataset.step === 'build' ? 'nearest' : 'start' });
    target.focus({ preventScroll: true });
  });

  // ===========================================================================
  // Source: folder path, recent folders, uploads, sample (spec 4.1)
  // ===========================================================================
  function setBusy(text) {
    busy = Boolean(text);
    if (text) setText(el.sourceStatusText, text);
    setHidden(el.sourceStatus, !busy);
    [el.findVideosBtn, el.browseSourceBtn, el.pickFilesBtn, el.pickFolderUploadBtn].forEach((b) => {
      if (b) b.disabled = busy;
    });
  }

  function renderSource() {
    setHidden(el.sampleBtn, !appState.demoAvailable);
    setHidden(el.howtoVideo, !appState.demoAvailable);
  }

  function readRecent() {
    try {
      const list = JSON.parse(storageGet(RECENT_KEY) || '[]');
      return Array.isArray(list) ? list.filter((p) => typeof p === 'string' && p.trim()).slice(0, RECENT_MAX) : [];
    } catch (_e) {
      return [];
    }
  }

  function pushRecent(path) {
    const clean = stripTrailingSlash(path);
    if (!clean) return;
    const list = readRecent().filter((p) => stripTrailingSlash(p) !== clean);
    list.unshift(clean);
    storageSet(RECENT_KEY, JSON.stringify(list.slice(0, RECENT_MAX)));
    renderRecent();
  }

  function renderRecent() {
    const list = readRecent();
    el.recentList.replaceChildren();
    list.forEach((p) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'recent-chip';
      chip.textContent = displayPath(p);
      chip.title = p;
      chip.dataset.path = p;
      el.recentList.appendChild(chip);
    });
    setHidden(el.recentFolders, list.length === 0);
  }

  el.recentList.addEventListener('click', (e) => {
    const chip = e.target.closest('.recent-chip');
    if (!chip || busy) return;
    el.sourcePath.value = chip.dataset.path;
    scanPath(chip.dataset.path);
  });

  async function scanPath(rawPath) {
    const target = String(rawPath || '').trim();
    if (!target) {
      showAlert('Type or paste a folder path first, or use Browse.');
      el.sourcePath.focus();
      return;
    }
    if (busy) return;
    setBusy('Looking for videos in ' + displayPath(target) + '…');
    try {
      const res = await apiJson('/api/videos/scan-path', 'POST', {
        targetPath: target,
        recursive: Boolean(el.scanRecursiveCb && el.scanRecursiveCb.checked),
      });
      pushRecent(target);
      if (res.errors && res.errors.length) {
        showAlert('Some videos could not be added. ' + joinMessages(res.errors));
      }
    } catch (err) {
      if (err.status === 404) {
        showAlert(
          'No videos found in ' +
            displayPath(target) +
            '. Check the path, or turn on Include subfolders if the videos are in folders inside it.'
        );
      } else {
        alertError(err);
      }
    } finally {
      setBusy(null);
    }
  }

  el.pathbar.addEventListener('submit', (e) => {
    e.preventDefault();
    scanPath(el.sourcePath.value);
  });

  async function pickFolder(prompt) {
    try {
      const res = await apiJson('/api/system/pick-folder', 'POST', { prompt });
      return res && res.path ? res.path : null;
    } catch (err) {
      if (err.status === 400) {
        showAlert('Browse only works on a Mac. Type or paste the folder path instead.');
      } else {
        alertError(err);
      }
      return null;
    }
  }

  el.browseSourceBtn.addEventListener('click', async () => {
    if (busy) return;
    const chosen = await pickFolder('Choose the folder with your videos');
    if (!chosen) return;
    el.sourcePath.value = chosen;
    scanPath(chosen);
  });

  // ---- Uploads: videos one at a time, then captions ----
  function uploadRequest(files, label) {
    return new Promise((resolve, reject) => {
      const formData = new FormData();
      files.forEach((f) => formData.append('videos', f, f.name));
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/videos/upload');
      xhr.upload.addEventListener('progress', (e) => {
        if (!e.lengthComputable) return;
        const pct = Math.round((e.loaded / e.total) * 100);
        setText(el.sourceStatusText, pct < 100 ? label + ' (' + pct + '%)' : label + ' (checking the video)');
      });
      xhr.addEventListener('load', () => {
        let res = null;
        try {
          res = JSON.parse(xhr.responseText);
        } catch (_e) {
          reject(new Error('The server sent back something unexpected. Try the upload again.'));
          return;
        }
        if (xhr.status >= 400) {
          reject(new Error((res && res.error) || 'The upload failed. Try again.'));
          return;
        }
        resolve(res || {});
      });
      xhr.addEventListener('error', () => reject(new Error(OFFLINE_MSG)));
      xhr.send(formData);
    });
  }

  async function uploadFiles(rawList) {
    if (!rawList || rawList.length === 0) return;
    if (busy) {
      showAlert('Wait for the current upload or folder scan to finish, then add more.');
      return;
    }
    const allFiles = Array.from(rawList).filter(
      (f) => f && f.name && f.name.charAt(0) !== '.' && SUPPORTED_UPLOAD_EXTS.test(f.name)
    );
    if (allFiles.length === 0) {
      showAlert('None of those files are videos this app can use. Try .mp4, .mov, .mkv, .avi, .webm, .m4v or .wmv.');
      return;
    }
    const videos = allFiles.filter((f) => !CAPTION_EXTS.test(f.name));
    const captions = allFiles.filter((f) => CAPTION_EXTS.test(f.name));
    let errors = [];

    setBusy('Preparing the upload…');
    try {
      for (let i = 0; i < videos.length; i++) {
        const vf = videos[i];
        const label = 'Uploading ' + (i + 1) + ' of ' + videos.length + ': ' + vf.name;
        setText(el.sourceStatusText, label + '…');
        const res = await uploadRequest([vf], label);
        if (res.errors && res.errors.length) errors = errors.concat(res.errors);
      }
      if (captions.length > 0) {
        const label = 'Adding ' + plural(captions.length, 'caption file');
        setText(el.sourceStatusText, label + '…');
        const capRes = await uploadRequest(captions, label);
        if (capRes.errors && capRes.errors.length) errors = errors.concat(capRes.errors);
      }
      if (errors.length) showAlert('Some files were not added. ' + joinMessages(errors));
    } catch (err) {
      alertError(err);
    } finally {
      setBusy(null);
      el.filePicker.value = '';
      el.folderPicker.value = '';
    }
  }

  // Recursively read dropped folders through the FileSystemEntry API.
  function readEntryRecursively(entry) {
    return new Promise((resolve) => {
      if (!entry) {
        resolve([]);
        return;
      }
      if (entry.isFile) {
        entry.file(
          (file) => resolve([file]),
          () => resolve([])
        );
        return;
      }
      if (entry.isDirectory) {
        const reader = entry.createReader();
        let collected = [];
        const readBatch = () => {
          reader.readEntries(
            (batch) => {
              if (!batch || batch.length === 0) {
                Promise.all(collected.map(readEntryRecursively)).then((nested) => {
                  resolve(nested.reduce((acc, arr) => acc.concat(arr), []));
                });
              } else {
                collected = collected.concat(Array.from(batch));
                readBatch();
              }
            },
            () => resolve([])
          );
        };
        readBatch();
        return;
      }
      resolve([]);
    });
  }

  async function extractDroppedFiles(dataTransfer) {
    if (dataTransfer.items && dataTransfer.items.length > 0 && dataTransfer.items[0].webkitGetAsEntry) {
      const entries = [];
      for (let i = 0; i < dataTransfer.items.length; i++) {
        const entry = dataTransfer.items[i].webkitGetAsEntry();
        if (entry) entries.push(entry);
      }
      const nested = await Promise.all(entries.map(readEntryRecursively));
      const flat = nested.reduce((acc, arr) => acc.concat(arr), []);
      if (flat.length > 0) return flat;
    }
    return dataTransfer.files ? Array.from(dataTransfer.files) : [];
  }

  el.pickFilesBtn.addEventListener('click', () => el.filePicker.click());
  el.pickFolderUploadBtn.addEventListener('click', () => el.folderPicker.click());
  el.filePicker.addEventListener('change', () => uploadFiles(el.filePicker.files));
  el.folderPicker.addEventListener('change', () => uploadFiles(el.folderPicker.files));

  // ---- Whole-window drag and drop ----
  let dragDepth = 0;
  function dragHasFiles(e) {
    const types = e.dataTransfer && e.dataTransfer.types;
    if (!types) return false;
    return Array.prototype.indexOf.call(types, 'Files') !== -1;
  }
  function hideDropOverlay() {
    dragDepth = 0;
    setHidden(el.dropOverlay, true);
  }
  window.addEventListener('dragenter', (e) => {
    if (!dragHasFiles(e)) return;
    e.preventDefault();
    dragDepth++;
    setHidden(el.dropOverlay, false);
  });
  window.addEventListener('dragover', (e) => {
    if (!dragHasFiles(e)) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    setHidden(el.dropOverlay, false);
  });
  window.addEventListener('dragleave', (e) => {
    if (!dragHasFiles(e)) return;
    dragDepth = Math.max(0, dragDepth - 1);
    // Fallback for browsers that miscount: the pointer is outside the window.
    const outside =
      e.clientX <= 0 || e.clientY <= 0 || e.clientX >= window.innerWidth || e.clientY >= window.innerHeight;
    if (dragDepth === 0 || outside) hideDropOverlay();
  });
  window.addEventListener('drop', async (e) => {
    if (!dragHasFiles(e)) return;
    e.preventDefault();
    hideDropOverlay();
    const files = await extractDroppedFiles(e.dataTransfer);
    await uploadFiles(files);
  });
  window.addEventListener('dragend', hideDropOverlay);

  // ---- Sample video ----
  async function addOrSelectSample() {
    const existing = appState.items.find(isDemoItem);
    if (existing) {
      selectItem(existing.id);
      return existing.id;
    }
    const res = await apiJson('/api/videos/add-demo', 'POST', {});
    const id = res && res.item && res.item.id;
    if (id) selectItem(id);
    return id || null;
  }

  el.sampleBtn.addEventListener('click', () => {
    addOrSelectSample().catch(alertError);
  });

  // ===========================================================================
  // Videos list (spec 4.2)
  // ===========================================================================
  function rowFor(id) {
    return Array.from(el.videoList.children).find((li) => li.dataset.id === id) || null;
  }

  function createRow(item) {
    const frag = el.tplVideoRow.content.cloneNode(true);
    const li = frag.querySelector('li');
    li.dataset.id = item.id;
    return li;
  }

  function rowStatusText(item) {
    switch (item.status) {
      case 'queued':
        return 'Waiting';
      case 'building':
        return Math.round(Number(item.progress) || 0) + '%';
      case 'done':
        return item.zipSizeBytes ? 'Built, ' + formatBytes(item.zipSizeBytes) : 'Built';
      case 'error':
        return 'Failed';
      default:
        return 'Ready';
    }
  }

  function itemEdits(item) {
    return (item && item.edits) || { trimStart: 0, trimEnd: null, cuts: [], crop: null };
  }

  function hasTimeEdits(item) {
    const e = itemEdits(item);
    return e.trimStart > 0 || e.trimEnd != null || (e.cuts && e.cuts.length > 0);
  }

  function hasEdits(item) {
    return hasTimeEdits(item) || Boolean(itemEdits(item).crop);
  }

  function outputLength(item) {
    const p = (item && item.probe) || {};
    return hasTimeEdits(item) && item.editedDurationSeconds ? item.editedDurationSeconds : Number(p.durationSeconds) || 0;
  }

  function videoMeta(item) {
    const p = item.probe || {};
    const length = hasTimeEdits(item)
      ? formatDuration(outputLength(item)) + ' (was ' + formatDuration(p.durationSeconds) + ')'
      : formatDuration(p.durationSeconds);
    return (p.width || 0) + '×' + (p.height || 0) + ', ' + length + ', ' + formatBytes(p.fileSizeBytes);
  }

  // "Trimmed to 54:10, 2 cuts, cropped" for the extras row
  function editsSummary(item) {
    if (!hasEdits(item)) return 'No edits';
    const e = itemEdits(item);
    const parts = [];
    if (hasTimeEdits(item)) parts.push('Trimmed to ' + formatDuration(outputLength(item)));
    if (e.cuts && e.cuts.length) parts.push(plural(e.cuts.length, 'cut'));
    if (e.crop) parts.push(parts.length ? 'cropped' : 'Cropped');
    return parts.join(', ');
  }

  function updateRow(li, item) {
    if (li.dataset.status !== item.status) li.dataset.status = item.status;
    const isSel = item.id === selectedId;
    li.classList.toggle('is-selected', isSel);
    const main = li.querySelector('.video-row-main');
    if (isSel) {
      li.setAttribute('aria-current', 'true');
      main.setAttribute('aria-current', 'true');
    } else {
      li.removeAttribute('aria-current');
      main.removeAttribute('aria-current');
    }

    setText(li.querySelector('.video-row-title'), item.title);
    let meta = videoMeta(item);
    if (itemEdits(item).crop) meta += ', cropped';
    if (item.useCustomSettings) meta += ', own settings';
    if (item.captionsName) meta += ', captions';
    setText(li.querySelector('.video-row-meta'), meta);

    const statusEl = li.querySelector('.video-row-status');
    setText(statusEl, rowStatusText(item));
    if (item.status === 'error') setAttr(statusEl, 'title', item.errorMessage || item.statusDetail || 'The build failed');
    else if (item.status === 'building' && item.statusDetail) setAttr(statusEl, 'title', item.statusDetail);
    else statusEl.removeAttribute('title');

    const progress = li.querySelector('.video-row-progress');
    const showProgress = item.status === 'queued' || item.status === 'building';
    setHidden(progress, !showProgress);
    if (showProgress) {
      const fill = progress.querySelector('.video-row-progress-fill');
      if (fill) fill.style.width = Math.max(0, Math.min(100, Number(item.progress) || 0)) + '%';
    }

    const dl = li.querySelector('.video-row-download');
    const canDownload = item.status === 'done' && Boolean(item.outputZipName);
    setHidden(dl, !canDownload);
    if (canDownload) {
      setAttr(dl, 'href', '/api/videos/' + encodeURIComponent(item.id) + '/download');
      setAttr(dl, 'download', item.outputZipName);
    } else {
      dl.removeAttribute('href');
    }

    const rm = li.querySelector('.video-row-remove');
    rm.disabled = Boolean(appState.isBatchRunning);
    setAttr(rm, 'aria-label', 'Remove ' + item.title);
  }

  function renderVideoList() {
    const items = appState.items;
    const valid = new Set(items.map((i) => i.id));
    Array.from(el.videoList.children).forEach((li) => {
      if (!valid.has(li.dataset.id)) li.remove();
    });
    items.forEach((item, idx) => {
      let li = rowFor(item.id);
      if (!li) li = createRow(item);
      if (el.videoList.children[idx] !== li) el.videoList.insertBefore(li, el.videoList.children[idx] || null);
      updateRow(li, item);
    });

    setText(el.videoCount, String(items.length));
    const totalSec = items.reduce((s, i) => s + outputLength(i), 0);
    const totalBytes = items.reduce((s, i) => s + (Number(i.probe && i.probe.fileSizeBytes) || 0), 0);
    setText(
      el.videosFoot,
      items.length ? plural(items.length, 'video') + ', ' + formatTotalDuration(totalSec) + ', ' + formatBytes(totalBytes) : ''
    );
    setHidden(el.clearQueueBtn, items.length === 0 || appState.isBatchRunning);
    setHidden(el.autoTrimAllBtn, items.length === 0);
    el.autoTrimAllBtn.disabled = Boolean(appState.isBatchRunning) || autoTrimRunning;
  }

  // ---- Trim dead air on every video ----
  el.autoTrimAllBtn.addEventListener('click', async () => {
    if (autoTrimRunning || appState.isBatchRunning) return;
    autoTrimRunning = true;
    setText(el.autoTrimAllBtn, 'Finding dead air…');
    renderVideoList();
    try {
      const data = await apiJson('/api/videos/auto-trim', 'POST', {});
      const results = data.results || [];
      const trimmed = results.filter((r) => r.trimmedSeconds > 0);
      const removed = trimmed.reduce((s, r) => s + r.trimmedSeconds, 0);
      const noAudio = results.filter((r) => r.skipped === 'no audio').length;
      const failed = results.filter((r) => r.skipped && r.skipped !== 'no audio');
      const msgs = [];
      if (trimmed.length) {
        msgs.push('Trimmed dead air on ' + plural(trimmed.length, 'video') + ', ' + formatTotalDuration(removed) + ' removed in all');
      } else {
        msgs.push('No dead air found at the start or end of any video');
      }
      if (noAudio) msgs.push(plural(noAudio, 'video') + ' had no audio and ' + (noAudio === 1 ? 'was' : 'were') + ' left alone');
      failed.forEach((r) => msgs.push(r.title + ': ' + r.skipped));
      showAlert(joinMessages(msgs) + ' Open Trim and crop on any video to check or adjust.', { info: failed.length === 0 });
    } catch (err) {
      alertError(err);
    } finally {
      autoTrimRunning = false;
      setText(el.autoTrimAllBtn, 'Trim dead air');
      renderVideoList();
    }
  });

  el.videoList.addEventListener('click', (e) => {
    const li = e.target.closest('li[data-id]');
    if (!li) return;
    const id = li.dataset.id;
    if (e.target.closest('.video-row-remove')) {
      if (appState.isBatchRunning) return;
      apiJson('/api/videos/' + encodeURIComponent(id), 'DELETE').catch(alertError);
      return;
    }
    if (e.target.closest('.video-row-main')) selectItem(id);
  });

  el.videoList.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return;
    const items = appState.items;
    if (!items.length) return;
    e.preventDefault();
    const cur = Math.max(0, items.findIndex((i) => i.id === selectedId));
    let next = cur;
    if (e.key === 'ArrowDown') next = Math.min(items.length - 1, cur + 1);
    else if (e.key === 'ArrowUp') next = Math.max(0, cur - 1);
    else if (e.key === 'Home') next = 0;
    else next = items.length - 1;
    selectItem(items[next].id, { focus: true });
  });

  el.clearQueueBtn.addEventListener('click', () => {
    apiJson('/api/videos', 'DELETE').catch(alertError);
  });

  // ===========================================================================
  // Preview panel (spec 4.3)
  // ===========================================================================
  function renderPreviewPanel() {
    const item = selectedItem();
    if (!item) return;
    const eff = effectiveSettings(item) || {};
    const p = item.probe || {};

    setValue(el.courseTitle, item.title);
    setValue(el.courseIdentifier, item.identifier || '');

    const edited = hasEdits(item);
    const converts = !p.isWebReadyMp4 || eff.compression !== 'none' || Boolean(eff.optimizeForSlides) || edited;
    setText(
      el.previewMeta,
      (p.fileName || item.title) +
        ', ' +
        videoMeta(item) +
        '. ' +
        (converts
          ? 'Will be converted to H.264 MP4 during the build.'
          : 'Already web-ready, so it is packaged without re-encoding.') +
        (edited ? ' This preview plays the original; your trims, cuts and crop are applied when you build.' : '')
    );

    setText(el.editsLabel, editsSummary(item));
    setHidden(el.editsClearBtn, !edited);
    el.editVideoBtn.disabled = Boolean(appState.isBatchRunning);
    el.editsOpenBtn.disabled = Boolean(appState.isBatchRunning);

    el.buildOneBtn.disabled = Boolean(appState.isBatchRunning);
    const done = item.status === 'done' && Boolean(item.outputZipName);
    setHidden(el.downloadOneBtn, !done);
    if (done) {
      setAttr(el.downloadOneBtn, 'href', '/api/videos/' + encodeURIComponent(item.id) + '/download');
      setAttr(el.downloadOneBtn, 'download', item.outputZipName);
    } else {
      el.downloadOneBtn.removeAttribute('href');
    }
    const mp4Ready = done && Boolean(item.outputVideoName);
    setHidden(el.downloadMp4Btn, !mp4Ready);
    if (mp4Ready) {
      setAttr(el.downloadMp4Btn, 'href', '/api/videos/' + encodeURIComponent(item.id) + '/video');
      setAttr(el.downloadMp4Btn, 'download', item.outputVideoName);
    } else {
      el.downloadMp4Btn.removeAttribute('href');
    }

    setText(el.capLabel, item.captionsName || 'None attached');
    setHidden(el.capRmBtn, !item.captionsName);

    const goal = Number(eff.completionPercentage) || 90;
    el.watchMeterGoal.style.left = goal + '%';
    setText(el.inspGoal, goal + '%');
    refreshInspectorDom();
  }

  el.courseTitle.addEventListener('change', () => {
    const item = selectedItem();
    if (!item) return;
    const title = el.courseTitle.value.trim();
    if (!title) {
      el.courseTitle.value = item.title;
      return;
    }
    if (title === item.title) return;
    apiJson('/api/videos/' + encodeURIComponent(item.id), 'PATCH', { title }).catch(alertError);
  });

  el.courseIdentifier.addEventListener('change', () => {
    const item = selectedItem();
    if (!item) return;
    const identifier = el.courseIdentifier.value.trim();
    if (!identifier) {
      el.courseIdentifier.value = item.identifier || '';
      return;
    }
    if (identifier === item.identifier) return;
    apiJson('/api/videos/' + encodeURIComponent(item.id), 'PATCH', { identifier }).catch(alertError);
  });

  [el.courseTitle, el.courseIdentifier].forEach((input) => {
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        input.blur();
      }
    });
  });

  el.buildOneBtn.addEventListener('click', () => {
    const item = selectedItem();
    if (!item || appState.isBatchRunning) return;
    apiJson('/api/build', 'POST', { videoIds: [item.id] }).catch(alertError);
  });

  // ---- Captions ----
  el.capAddBtn.addEventListener('click', () => el.capInput.click());
  el.capInput.addEventListener('change', () => {
    const item = selectedItem();
    const file = el.capInput.files && el.capInput.files[0];
    el.capInput.value = '';
    if (!item || !file) return;
    const fd = new FormData();
    fd.append('captions', file);
    fetch('/api/videos/' + encodeURIComponent(item.id) + '/captions', { method: 'POST', body: fd })
      .then((r) => r.json().catch(() => ({})))
      .then((d) => {
        if (d && d.error) showAlert(sentence(d.error));
      })
      .catch(() => showAlert(OFFLINE_MSG));
  });
  el.capRmBtn.addEventListener('click', () => {
    const item = selectedItem();
    if (!item) return;
    apiJson('/api/videos/' + encodeURIComponent(item.id) + '/captions', 'DELETE').catch(alertError);
  });

  // ---- Preview loading and reload rules ----
  function previewKey(item) {
    const eff = effectiveSettings(item);
    return JSON.stringify([settingsSubset(eff, PREVIEW_KEYS), item.captionsName || '']);
  }

  function previewUrl(id, themeId) {
    let url = '/preview/' + encodeURIComponent(id) + '/index.html?t=' + Date.now();
    if (themeId) url += '&theme=' + encodeURIComponent(themeId);
    return url;
  }

  function clearPreviewReloadTimer() {
    if (previewReloadTimer) {
      clearTimeout(previewReloadTimer);
      previewReloadTimer = null;
    }
  }

  function freshLoad(item) {
    clearPreviewReloadTimer();
    resetSimulatedLearner();
    simFrozen = true;
    const eff = effectiveSettings(item);
    lastPreview = { id: item.id, key: previewKey(item), theme: eff ? eff.theme : null };
    el.previewIframe.src = previewUrl(item.id, null);
  }

  function syncPreview() {
    const item = selectedItem();
    if (!item) {
      clearPreviewReloadTimer();
      if (lastPreview) {
        lastPreview = null;
        resetSimulatedLearner();
        el.previewIframe.src = 'about:blank';
      }
      return;
    }
    if (!lastPreview || lastPreview.id !== item.id) {
      freshLoad(item);
      return;
    }
    const key = previewKey(item);
    if (key !== lastPreview.key) {
      // Reset the learner and reload, 500ms after the last change.
      clearPreviewReloadTimer();
      previewReloadTimer = setTimeout(() => {
        previewReloadTimer = null;
        const current = selectedItem();
        if (current) freshLoad(current);
      }, PREVIEW_RELOAD_DEBOUNCE_MS);
      return;
    }
    clearPreviewReloadTimer();
    const eff = effectiveSettings(item);
    const theme = eff ? eff.theme : null;
    if (theme && theme !== lastPreview.theme) {
      // Theme only: keep the learner's progress.
      lastPreview.theme = theme;
      hideCompletionSplash();
      const t = findTheme(theme);
      logScormCall('Theme changed', (t ? t.name : theme) + ', progress kept', true);
      el.previewIframe.src = previewUrl(item.id, theme);
    }
  }

  function reloadKeepingProgress() {
    const item = selectedItem();
    if (!item) return;
    hideCompletionSplash();
    logScormCall('Player reopened', 'saved progress and bookmark kept', true);
    const eff = effectiveSettings(item);
    el.previewIframe.src = previewUrl(item.id, eff ? eff.theme : null);
  }

  function resetAndReloadPreview() {
    const item = selectedItem();
    if (!item) return;
    freshLoad(item);
  }

  el.simRelaunchBtn.addEventListener('click', reloadKeepingProgress);
  el.simResetBtn.addEventListener('click', resetAndReloadPreview);
  el.splashDismissBtn.addEventListener('click', hideCompletionSplash);
  el.splashReplayBtn.addEventListener('click', resetAndReloadPreview);

  // ---- Full view ----
  function isFullView() {
    return el.previewPanel.classList.contains('is-full');
  }
  function setFullView(on) {
    if (on === isFullView()) return;
    el.previewPanel.classList.toggle('is-full', on);
    setHidden(el.stageCollapseBtn, !on);
    el.stageExpandBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    if (on) el.stageCollapseBtn.focus({ preventScroll: true });
    else if (el.previewPanel.contains(document.activeElement) || document.activeElement === document.body) {
      if (isShown(el.stageExpandBtn)) el.stageExpandBtn.focus({ preventScroll: true });
    }
  }
  el.stageExpandBtn.addEventListener('click', () => setFullView(true));
  el.stageCollapseBtn.addEventListener('click', () => setFullView(false));

  // ===========================================================================
  // Simulated LMS (SCORM 1.2 and 2004), inspector, confetti, completion splash
  // ===========================================================================
  function previewSettings() {
    return effectiveSettings(selectedItem());
  }

  function stopConfetti() {
    if (confettiRafId) {
      cancelAnimationFrame(confettiRafId);
      confettiRafId = null;
    }
    const canvas = el.confettiCanvas;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }

  function launchConfetti(colors) {
    const canvas = el.confettiCanvas;
    if (!canvas || reducedMotion()) return;
    stopConfetti();
    const rect = canvas.parentElement.getBoundingClientRect();
    const w = Math.max(300, Math.round(rect.width));
    const h = Math.max(200, Math.round(rect.height));
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const palette = colors && colors.length > 0 ? colors : ['#10b981', '#3b82f6', '#facc15', '#f15a22', '#ec4899'];
    const particles = [];
    const count = 115;
    for (let i = 0; i < count; i++) {
      const fromLeft = i % 2 === 0;
      const startX = fromLeft ? w * (0.15 + Math.random() * 0.25) : w * (0.6 + Math.random() * 0.25);
      const angle = (fromLeft ? -Math.PI * 0.34 : -Math.PI * 0.66) + (Math.random() - 0.5) * 0.85;
      const speed = 6 + Math.random() * 9;
      particles.push({
        x: startX,
        y: h * 0.52 + (Math.random() - 0.5) * 60,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 2.5,
        size: 5 + Math.random() * 6,
        aspect: 0.45 + Math.random() * 0.5,
        color: palette[i % palette.length],
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.24,
        alpha: 1,
      });
    }

    const startMs = performance.now();
    const durationMs = 4200;
    const tick = (now) => {
      const elapsed = now - startMs;
      ctx.clearRect(0, 0, w, h);
      let alive = false;
      for (let j = 0; j < particles.length; j++) {
        const p = particles[j];
        p.vy += 0.22;
        p.vx *= 0.992;
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vrot;
        if (elapsed > durationMs - 1100) p.alpha = Math.max(0, (durationMs - elapsed) / 1100);
        if (p.alpha > 0.01 && p.y < h + 40) {
          alive = true;
          ctx.save();
          ctx.globalAlpha = p.alpha;
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size / 2, -(p.size * p.aspect) / 2, p.size, p.size * p.aspect);
          ctx.restore();
        }
      }
      if (alive && elapsed < durationMs) {
        confettiRafId = requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, w, h);
        confettiRafId = null;
      }
    };
    confettiRafId = requestAnimationFrame(tick);
  }

  function hideCompletionSplash() {
    setHidden(el.completionSplash, true);
    stopConfetti();
  }

  function maybeCelebrateCompletion(standardLabel, statusVal) {
    if (hasCelebratedCompletion || !selectedItem()) return;
    const val = String(statusVal || '').toLowerCase();
    if (val !== 'completed' && val !== 'passed') return;
    hasCelebratedCompletion = true;
    const eff = previewSettings();
    const theme = findTheme(eff ? eff.theme : 'midnight-studio');
    const goal = eff ? Number(eff.completionPercentage) || 90 : 90;
    setText(el.splashStandard, standardLabel);
    setText(el.splashStatus, val);
    setText(el.splashWatched, formatPct(Math.max(latestWatchedPercent, goal)));
    setHidden(el.completionSplash, false);
    launchConfetti(theme ? theme.confettiColors : null);
  }

  function renderWatched() {
    const pct = Math.max(0, Math.min(100, latestWatchedPercent));
    el.watchMeterFill.style.width = pct + '%';
    setAttr(el.watchMeter, 'aria-valuenow', String(Math.round(pct)));
    setText(el.inspWatched, formatPct(pct));
  }

  function resetSimulatedLearner() {
    hasCelebratedCompletion = false;
    latestWatchedPercent = 0;
    hideCompletionSplash();
    simCmiStore = {
      // SCORM 1.2
      'cmi.core.lesson_status': 'not attempted',
      'cmi.core.lesson_location': '',
      'cmi.core.exit': '',
      'cmi.core.session_time': '0000:00:00.00',
      'cmi.suspend_data': '',
      // SCORM 2004
      'cmi.completion_status': 'not attempted',
      'cmi.success_status': 'unknown',
      'cmi.location': '',
      'cmi.exit': '',
    };
    el.scormApiLog.replaceChildren();
    logRows = 0;
    setText(el.logCount, '0');
    setText(el.inspMaxViewed, '00:00');
    renderWatched();
    refreshInspectorDom();
  }

  function logScormCall(fnName, argsStr, isCommit) {
    if (simFrozen) return;
    const row = document.createElement('div');
    row.className = 'log-entry';
    const ts = document.createElement('span');
    ts.textContent = '[' + new Date().toLocaleTimeString([], { hour12: false }) + ']';
    const fn = document.createElement('span');
    fn.className = isCommit ? 'commit' : 'fn';
    fn.textContent = fnName;
    row.appendChild(ts);
    row.appendChild(document.createTextNode(' '));
    row.appendChild(fn);
    row.appendChild(document.createTextNode('(' + argsStr + ')'));
    el.scormApiLog.appendChild(row);
    while (el.scormApiLog.childElementCount > LOG_CAP) el.scormApiLog.firstElementChild.remove();
    logRows = el.scormApiLog.childElementCount;
    setText(el.logCount, String(logRows));
    el.scormApiLog.scrollTop = el.scormApiLog.scrollHeight;
  }

  function refreshInspectorDom() {
    const eff = previewSettings();
    const version = eff ? eff.scormVersion : '1.2';
    const is2004 = String(version).indexOf('2004') === 0;
    setText(el.inspStandard, versionLabel(version));

    const status = is2004
      ? simCmiStore['cmi.success_status'] === 'passed'
        ? 'passed'
        : simCmiStore['cmi.completion_status']
      : simCmiStore['cmi.core.lesson_status'];
    setText(el.inspStatus, status || 'not attempted');
    setAttr(el.inspStatus, 'data-done', status === 'completed' || status === 'passed' ? 'true' : 'false');

    const loc = is2004 ? simCmiStore['cmi.location'] : simCmiStore['cmi.core.lesson_location'];
    setText(el.inspLocation, loc && !isNaN(Number(loc)) ? formatClock(Number(loc)) : loc ? String(loc) : 'None yet');

    const susp = simCmiStore['cmi.suspend_data'] || '';
    const maxChars = is2004 ? 64000 : 4096;
    setText(el.inspSuspendLen, fmtNumber(susp.length) + ' of ' + fmtNumber(maxChars) + ' characters');
  }

  // Expose window.API (SCORM 1.2) and window.API_1484_11 (SCORM 2004) for the preview iframe to discover.
  window.API = {
    LMSInitialize: () => {
      simFrozen = false;
      logScormCall('LMSInitialize', '""', false);
      refreshInspectorDom();
      return 'true';
    },
    LMSGetValue: (k) => {
      const val = simCmiStore[k] || '';
      logScormCall('LMSGetValue', '"' + k + '" -> "' + val + '"', false);
      return val;
    },
    LMSSetValue: (k, v) => {
      if (simFrozen) return 'true';
      simCmiStore[k] = String(v);
      logScormCall('LMSSetValue', '"' + k + '", "' + String(v).slice(0, 80) + '"', false);
      refreshInspectorDom();
      if (k === 'cmi.core.lesson_status') maybeCelebrateCompletion('SCORM 1.2', v);
      return 'true';
    },
    LMSCommit: () => {
      logScormCall('LMSCommit', '""', true);
      refreshInspectorDom();
      return 'true';
    },
    LMSFinish: () => {
      logScormCall('LMSFinish', '""', true);
      refreshInspectorDom();
      return 'true';
    },
    LMSGetLastError: () => '0',
    LMSGetErrorString: () => 'No error',
    LMSGetDiagnostic: () => '',
  };

  window.API_1484_11 = {
    Initialize: () => {
      simFrozen = false;
      logScormCall('Initialize', '""', false);
      refreshInspectorDom();
      return 'true';
    },
    GetValue: (k) => {
      const val = simCmiStore[k] || '';
      logScormCall('GetValue', '"' + k + '" -> "' + val + '"', false);
      return val;
    },
    SetValue: (k, v) => {
      if (simFrozen) return 'true';
      simCmiStore[k] = String(v);
      logScormCall('SetValue', '"' + k + '", "' + String(v).slice(0, 80) + '"', false);
      refreshInspectorDom();
      if (k === 'cmi.completion_status' || k === 'cmi.success_status') {
        const eff = previewSettings();
        maybeCelebrateCompletion(versionLabel(eff ? eff.scormVersion : '2004-4th'), v);
      }
      return 'true';
    },
    Commit: () => {
      logScormCall('Commit', '""', true);
      refreshInspectorDom();
      return 'true';
    },
    Terminate: () => {
      logScormCall('Terminate', '""', true);
      refreshInspectorDom();
      return 'true';
    },
    GetLastError: () => '0',
    GetErrorString: () => 'No error',
    GetDiagnostic: () => '',
  };

  window.addEventListener('message', (e) => {
    if (!e.data || e.data.type !== 'SCORM_VIDEO_TELEMETRY' || !e.data.payload) return;
    if (el.previewIframe.contentWindow && e.source !== el.previewIframe.contentWindow) return;
    const p = e.data.payload;
    latestWatchedPercent = Number(p.watchedPercent) || 0;
    renderWatched();
    setText(el.inspMaxViewed, formatClock(p.maxViewed));
  });

  // ===========================================================================
  // Settings and scope (spec 4.4)
  // ===========================================================================
  function deriveScope() {
    if (scopeForId === selectedId) return;
    scopeForId = selectedId;
    const item = selectedItem();
    scope = item && item.useCustomSettings ? 'one' : 'all';
  }

  function renderSettings() {
    const item = selectedItem();
    const radios = el.scopeGroup.querySelectorAll('input[name="scope"]');
    radios.forEach((r) => {
      if (r.value === 'one') r.disabled = !item;
      setChecked(r, r.value === scope);
    });
    const hasOwn = Boolean(item && item.useCustomSettings);
    let note;
    if (scope === 'one' && item) {
      note = hasOwn ? 'This video has its own settings.' : 'Change anything below and only this video gets it.';
    } else {
      note = 'Every video uses these settings unless you give it its own.';
    }
    setText(el.scopeNote, note);
    setHidden(el.scopeResetBtn, !hasOwn);

    const s = scopeSettings();
    if (!s) return;
    const pct = Number(s.completionPercentage) || 90;
    setValue(el.completionNumber, pct);
    setValue(el.completionSlider, pct);
    el.completionPresets.querySelectorAll('.chip').forEach((chip) => {
      const active = Number(chip.dataset.pct) === pct;
      chip.classList.toggle('is-active', active);
      chip.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    el.scrubModeGroup.querySelectorAll('input[name="scrubMode"]').forEach((r) => {
      setChecked(r, r.value === s.scrubMode);
      const card = r.closest('.choice');
      if (card) card.classList.toggle('is-selected', r.value === s.scrubMode);
    });
    setValue(el.scormVersion, s.scormVersion);
    setValue(el.compressionSelect, s.compression);
    setChecked(el.optSlides, Boolean(s.optimizeForSlides));
    setChecked(el.optResume, Boolean(s.resumePlayback));
    setChecked(el.optUnlockComplete, Boolean(s.unlockScrubOnComplete));
    setChecked(el.optSpeed, Boolean(s.allowPlaybackSpeed));
    setChecked(el.optAutoplay, Boolean(s.autoplay));
    setChecked(el.optExitBtn, Boolean(s.showExitButton));
    setChecked(el.optReportScore, Boolean(s.reportScore));
    setValue(el.completionVerb, s.completionVerb);
  }

  function clampPct(v) {
    const n = Math.round(Number(v));
    if (!isFinite(n) || n <= 0) return null;
    return Math.min(100, Math.max(1, n));
  }

  function collectSettings() {
    const base = scopeSettings() || {};
    const checkedScrub = el.scrubModeGroup.querySelector('input[name="scrubMode"]:checked');
    return {
      theme: base.theme || 'midnight-studio',
      completionPercentage: clampPct(el.completionNumber.value) || Number(base.completionPercentage) || 90,
      scrubMode: checkedScrub ? checkedScrub.value : base.scrubMode || 'viewed',
      scormVersion: el.scormVersion.value,
      compression: el.compressionSelect.value,
      optimizeForSlides: el.optSlides.checked,
      resumePlayback: el.optResume.checked,
      unlockScrubOnComplete: el.optUnlockComplete.checked,
      allowPlaybackSpeed: el.optSpeed.checked,
      autoplay: el.optAutoplay.checked,
      showExitButton: el.optExitBtn.checked,
      reportScore: el.optReportScore.checked,
      completionVerb: el.completionVerb.value,
    };
  }

  // Record a local edit for a target ('global' or an item id), show it at once, write it 120ms later.
  function editSettings(target, patch) {
    const prev = overlays.get(target);
    const settings = Object.assign({}, prev ? prev.settings : {}, patch);
    overlays.set(target, { settings, at: Date.now(), inFlight: false });
    if (writeTimers.has(target)) clearTimeout(writeTimers.get(target));
    writeTimers.set(
      target,
      setTimeout(() => {
        writeTimers.delete(target);
        sendSettings(target);
      }, SETTINGS_DEBOUNCE_MS)
    );
    refreshView();
  }

  async function sendSettings(target) {
    const ov = overlays.get(target);
    if (!ov) return;
    ov.inFlight = true;
    const sent = Object.assign({}, ov.settings);
    try {
      if (target === 'global') {
        await apiJson('/api/settings', 'PATCH', { globalSettings: sent });
      } else {
        await apiJson('/api/videos/' + encodeURIComponent(target), 'PATCH', {
          useCustomSettings: true,
          customSettings: sent,
        });
      }
      const cur = overlays.get(target);
      if (cur) {
        cur.inFlight = false;
        cur.at = Date.now();
      }
    } catch (err) {
      overlays.delete(target);
      alertError(err);
    }
    refreshView();
  }

  function settingsTarget() {
    return scope === 'one' && selectedItem() ? selectedId : 'global';
  }

  function onControlsChanged() {
    const target = settingsTarget();
    // "This video only" always sends every field, so the video gets a full copy of its settings.
    editSettings(target, collectSettings());
  }

  el.completionSlider.addEventListener('input', () => {
    el.completionNumber.value = el.completionSlider.value;
    onControlsChanged();
  });
  el.completionNumber.addEventListener('input', () => {
    const v = clampPct(el.completionNumber.value);
    if (v) el.completionSlider.value = String(v);
  });
  el.completionNumber.addEventListener('change', () => {
    const v = clampPct(el.completionNumber.value) || Number((scopeSettings() || {}).completionPercentage) || 90;
    el.completionNumber.value = String(v);
    el.completionSlider.value = String(v);
    onControlsChanged();
  });
  el.completionNumber.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      el.completionNumber.blur();
    }
  });
  el.completionPresets.addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    el.completionNumber.value = chip.dataset.pct;
    el.completionSlider.value = chip.dataset.pct;
    onControlsChanged();
  });
  el.scrubModeGroup.addEventListener('change', () => {
    el.scrubModeGroup.querySelectorAll('input[name="scrubMode"]').forEach((r) => {
      const card = r.closest('.choice');
      if (card) card.classList.toggle('is-selected', r.checked);
    });
    onControlsChanged();
  });
  [
    el.scormVersion,
    el.compressionSelect,
    el.optSlides,
    el.optResume,
    el.optUnlockComplete,
    el.optSpeed,
    el.optAutoplay,
    el.optExitBtn,
    el.optReportScore,
    el.completionVerb,
  ].forEach((control) => control.addEventListener('change', onControlsChanged));

  el.scopeGroup.addEventListener('change', (e) => {
    const r = e.target.closest('input[name="scope"]');
    if (!r || !r.checked) return;
    scope = r.value === 'one' && selectedItem() ? 'one' : 'all';
    scopeForId = selectedId;
    render();
  });

  el.scopeResetBtn.addEventListener('click', () => {
    const item = selectedItem();
    if (!item) return;
    const id = item.id;
    overlays.delete(id);
    if (writeTimers.has(id)) {
      clearTimeout(writeTimers.get(id));
      writeTimers.delete(id);
    }
    // Show the result straight away; the server echo confirms it.
    const rawItem = rawSnapshot && (rawSnapshot.items || []).find((i) => i.id === id);
    if (rawItem) rawItem.useCustomSettings = false;
    scope = 'all';
    scopeForId = selectedId;
    refreshView();
    apiJson('/api/videos/' + encodeURIComponent(id), 'PATCH', { useCustomSettings: false }).catch(alertError);
  });

  // ===========================================================================
  // Look strip, theme drawer, theme button (spec 4.4 Look, 4.6)
  // ===========================================================================
  function setMiniVars(node, theme, full) {
    const p = theme.palette;
    node.style.setProperty('--m-page', p.pageBg);
    node.style.setProperty('--m-surface', p.surfaceBg);
    node.style.setProperty('--m-accent', p.accent);
    if (full) {
      node.style.setProperty('--m-accent2', p.accentSecondary);
      node.style.setProperty('--m-text', p.text);
      node.style.setProperty('--m-font', theme.fonts.headingStack);
    }
  }

  function buildLookStrip() {
    el.lookStrip.replaceChildren();
    appState.themes.forEach((theme) => {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = 'look-dot';
      dot.setAttribute('role', 'option');
      dot.setAttribute('aria-selected', 'false');
      dot.setAttribute('aria-label', theme.name);
      dot.title = theme.name;
      dot.dataset.themeId = theme.id;
      setMiniVars(dot, theme, false);
      el.lookStrip.appendChild(dot);
    });
  }

  function buildThemeCard(theme) {
    const card = el.tplThemeCard.content.firstElementChild.cloneNode(true);
    card.dataset.themeId = theme.id;
    setMiniVars(card, theme, true);
    setText(card.querySelector('.theme-card-name'), theme.name);
    setText(card.querySelector('.theme-card-font'), theme.fonts.displayName);
    return card;
  }

  function groupLabel(text) {
    const label = document.createElement('p');
    label.className = 'theme-group-label';
    label.setAttribute('role', 'presentation');
    label.textContent = text;
    return label;
  }

  function buildThemeGrid() {
    const themes = appState.themes;
    const standard = themes.filter((t) => t.category === 'standard');
    const fun = themes.filter((t) => t.category === 'fun');
    el.themeGrid.replaceChildren();
    if (themeFilter === 'all') {
      if (standard.length) {
        el.themeGrid.appendChild(groupLabel('Standard'));
        standard.forEach((t) => el.themeGrid.appendChild(buildThemeCard(t)));
      }
      if (fun.length) {
        el.themeGrid.appendChild(groupLabel('Fun'));
        fun.forEach((t) => el.themeGrid.appendChild(buildThemeCard(t)));
      }
    } else {
      (themeFilter === 'fun' ? fun : standard).forEach((t) => el.themeGrid.appendChild(buildThemeCard(t)));
    }
    renderedGridFilter = themeFilter;
  }

  function renderFilterTabs() {
    const themes = appState.themes;
    const counts = {
      all: themes.length,
      standard: themes.filter((t) => t.category === 'standard').length,
      fun: themes.filter((t) => t.category === 'fun').length,
    };
    const labels = { all: 'All', standard: 'Standard', fun: 'Fun' };
    el.themeFilterTabs.querySelectorAll('.tab[data-filter]').forEach((tab) => {
      const f = tab.dataset.filter;
      let count = tab.querySelector('.count');
      if (!count) {
        tab.textContent = (labels[f] || f) + ' ';
        count = document.createElement('span');
        count.className = 'count';
        tab.appendChild(count);
      }
      setText(count, String(counts[f] != null ? counts[f] : 0));
      const selected = f === themeFilter;
      setAttr(tab, 'aria-selected', selected ? 'true' : 'false');
      tab.tabIndex = selected ? 0 : -1;
    });
  }

  function swatchSpan(color) {
    const s = document.createElement('span');
    s.className = 'swatch';
    s.style.background = color;
    return s;
  }

  function renderThemeSpec(theme) {
    setText(el.specThemeName, theme.name);
    setText(el.specThemeCat, theme.category === 'fun' ? 'Fun' : 'Standard');
    setText(el.specThemeTagline, theme.tagline || '');
    if (el.specSwatches.dataset.themeId !== theme.id) {
      el.specSwatches.dataset.themeId = theme.id;
      el.specSwatches.replaceChildren();
      const roles = [
        ['Page', theme.palette.pageBg],
        ['Surface', theme.palette.surfaceBg],
        ['Accent', theme.palette.accent],
        ['Second accent', theme.palette.accentSecondary],
        ['Text', theme.palette.text],
      ];
      roles.forEach(([role, hex]) => {
        const item = document.createElement('div');
        item.className = 'spec-swatch';
        item.title = role + ': ' + String(hex).toUpperCase();
        const chip = document.createElement('span');
        chip.className = 'spec-swatch-chip';
        chip.style.background = hex;
        const roleEl = document.createElement('span');
        roleEl.className = 'spec-swatch-role';
        roleEl.textContent = role;
        const hexEl = document.createElement('span');
        hexEl.className = 'spec-swatch-hex';
        hexEl.textContent = String(hex).toUpperCase();
        item.appendChild(chip);
        item.appendChild(roleEl);
        item.appendChild(hexEl);
        el.specSwatches.appendChild(item);
      });
    }
    setText(el.specFontHeading, theme.fonts.sampleHeading || theme.name);
    el.specFontHeading.style.fontFamily = theme.fonts.headingStack;
    setText(el.specFontBody, theme.fonts.sampleBody || '');
    el.specFontBody.style.fontFamily = theme.fonts.bodyStack;
    setText(el.specFontMeta, 'Headings: ' + theme.fonts.headingLabel + '. Text: ' + theme.fonts.bodyLabel + '.');
  }

  function renderThemes() {
    const themes = appState.themes;
    if (!themes.length) return;
    const ids = themes.map((t) => t.id).join('|');
    if (ids !== renderedThemeIds) {
      renderedThemeIds = ids;
      buildLookStrip();
      buildThemeGrid();
    } else if (renderedGridFilter !== themeFilter) {
      buildThemeGrid();
    }
    renderFilterTabs();

    // Look strip and summary describe the theme of the current scope.
    const scopeTheme = findTheme((scopeSettings() || {}).theme);
    if (scopeTheme) {
      el.lookStrip.querySelectorAll('.look-dot').forEach((dot) => {
        const sel = dot.dataset.themeId === scopeTheme.id;
        dot.classList.toggle('is-selected', sel);
        setAttr(dot, 'aria-selected', sel ? 'true' : 'false');
      });
      setText(el.lookName, scopeTheme.name);
      setText(el.lookTagline, scopeTheme.tagline || '');
      if (el.lookSwatches.dataset.themeId !== scopeTheme.id) {
        el.lookSwatches.dataset.themeId = scopeTheme.id;
        el.lookSwatches.replaceChildren(...scopeTheme.swatches.slice(0, 5).map(swatchSpan));
      }
    }

    // Drawer, top-bar button and spec describe the shared theme.
    const shared = findTheme(appState.globalSettings.theme);
    if (shared) {
      el.themeGrid.querySelectorAll('.theme-card').forEach((card) => {
        const sel = card.dataset.themeId === shared.id;
        card.classList.toggle('is-selected', sel);
        setAttr(card, 'aria-selected', sel ? 'true' : 'false');
      });
      setText(el.themeBtnName, shared.name);
      if (el.themeBtnSwatches.dataset.themeId !== shared.id) {
        el.themeBtnSwatches.dataset.themeId = shared.id;
        el.themeBtnSwatches.replaceChildren(
          ...[shared.palette.pageBg, shared.palette.surfaceBg, shared.palette.accent].map((c) => {
            const d = document.createElement('span');
            d.className = 'theme-btn-dot';
            d.style.background = c;
            return d;
          })
        );
      }
      renderThemeSpec(shared);
    }
  }

  // Apply a theme to the shared settings, re-theming the app at once.
  function setSharedTheme(themeId) {
    const theme = findTheme(themeId);
    if (!theme || theme.id !== themeId) return;
    applyAppTheme(theme);
    editSettings('global', { theme: themeId });
  }

  el.lookStrip.addEventListener('click', (e) => {
    const dot = e.target.closest('.look-dot');
    if (!dot) return;
    const themeId = dot.dataset.themeId;
    const target = settingsTarget();
    if (target === 'global') {
      setSharedTheme(themeId);
    } else {
      const full = Object.assign(settingsSubset(scopeSettings(), SETTINGS_KEYS), { theme: themeId });
      editSettings(target, full);
    }
  });

  el.lookStrip.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const dots = Array.from(el.lookStrip.querySelectorAll('.look-dot'));
    const idx = dots.indexOf(document.activeElement);
    if (idx < 0) return;
    e.preventDefault();
    const next = dots[(idx + (e.key === 'ArrowRight' ? 1 : -1) + dots.length) % dots.length];
    next.focus();
  });

  el.themeGrid.addEventListener('click', (e) => {
    const card = e.target.closest('.theme-card');
    if (!card || !card.dataset.themeId) return;
    setSharedTheme(card.dataset.themeId);
  });

  el.themeFilterTabs.addEventListener('click', (e) => {
    const tab = e.target.closest('.tab[data-filter]');
    if (!tab) return;
    themeFilter = tab.dataset.filter;
    renderThemes();
  });

  el.themeFilterTabs.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const tabs = Array.from(el.themeFilterTabs.querySelectorAll('.tab[data-filter]'));
    const idx = tabs.findIndex((t) => t.dataset.filter === themeFilter);
    const next = tabs[(idx + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
    e.preventDefault();
    themeFilter = next.dataset.filter;
    renderThemes();
    next.focus();
  });

  // ---- Drawer open/close ----
  let drawerOpener = null;
  function isDrawerOpen() {
    return !el.themeDrawer.hidden;
  }
  function openDrawer(opener) {
    if (isDrawerOpen()) return;
    drawerOpener = opener || null;
    el.themeDrawer.hidden = false;
    el.themeBtn.setAttribute('aria-expanded', 'true');
    const selected = el.themeGrid.querySelector('.theme-card.is-selected');
    (selected || el.closeThemeDrawerBtn).focus({ preventScroll: true });
    if (selected && typeof selected.scrollIntoView === 'function') selected.scrollIntoView({ block: 'nearest' });
  }
  function closeDrawer(restoreFocus) {
    if (!isDrawerOpen()) return;
    const hadFocus = el.themeDrawer.contains(document.activeElement);
    el.themeDrawer.hidden = true;
    el.themeBtn.setAttribute('aria-expanded', 'false');
    if (restoreFocus !== false && hadFocus) {
      const back = drawerOpener && isShown(drawerOpener) ? drawerOpener : el.themeBtn;
      back.focus({ preventScroll: true });
    }
    drawerOpener = null;
  }
  el.themeBtn.addEventListener('click', () => {
    if (isDrawerOpen()) closeDrawer();
    else openDrawer(el.themeBtn);
  });
  el.browseThemesBtn.addEventListener('click', () => {
    if (isDrawerOpen()) closeDrawer();
    else openDrawer(el.browseThemesBtn);
  });
  el.closeThemeDrawerBtn.addEventListener('click', () => closeDrawer());
  document.addEventListener('click', (e) => {
    if (!isDrawerOpen()) return;
    const t = e.target;
    if (!(t instanceof Node) || !document.contains(t)) return;
    if (el.themeDrawer.contains(t) || el.themeBtn.contains(t) || el.browseThemesBtn.contains(t)) return;
    if (el.tour.contains(t)) return;
    closeDrawer(false);
  });

  // ===========================================================================
  // Build bar (spec 4.5)
  // ===========================================================================
  function trackBatch() {
    const running = Boolean(appState.isBatchRunning);
    if (running && !wasBatchRunning) batchIds.clear();
    if (running) {
      appState.items.forEach((i) => {
        if (i.status === 'queued' || i.status === 'building') batchIds.add(i.id);
      });
    }
    wasBatchRunning = running;
  }

  function renderBuildbar() {
    const items = appState.items;
    const n = items.length;
    const running = Boolean(appState.isBatchRunning);
    const doneCount = items.filter((i) => i.status === 'done').length;
    const failed = items.filter((i) => i.status === 'error').length;

    setValue(el.outputDirInput, appState.outputDir || '');
    if (lastSavedOutputDir === null) lastSavedOutputDir = appState.outputDir || '';

    let label;
    if (running) {
      const batch = items.filter((i) => batchIds.has(i.id));
      const total = Math.max(1, batch.length);
      const finished = batch.filter((i) => i.status === 'done' || i.status === 'error').length;
      label = 'Building ' + Math.min(total, finished + 1) + ' of ' + total + '…';
      const avg =
        batch.reduce((s, i) => s + (i.status === 'done' || i.status === 'error' ? 100 : Number(i.progress) || 0), 0) / total;
      el.buildProgressFill.style.width = Math.max(0, Math.min(100, avg)) + '%';
    } else if (allBuilt()) {
      label = 'Build again';
    } else {
      label = 'Build ' + plural(n, 'SCORM package');
    }
    setText(el.buildAllBtn, label);
    el.buildAllBtn.disabled = n === 0 || running;
    setHidden(el.buildProgress, !running);

    let summary;
    if (running) {
      const current = items.find((i) => i.status === 'building') || items.find((i) => i.status === 'queued');
      summary = current ? current.title + (current.statusDetail ? ': ' + current.statusDetail : '') : 'Building…';
    } else if (failed > 0) {
      summary = failed + ' failed. Select a video to see why.';
    } else if (allBuilt()) {
      summary = plural(doneCount, 'package') + ' saved to ' + displayPath(appState.outputDir || '');
    } else if (doneCount > 0) {
      summary = doneCount + ' of ' + n + ' built';
    } else {
      summary = plural(n, 'video') + ' ready';
    }
    setText(el.buildSummary, summary);
    if (!running && allBuilt()) setAttr(el.buildSummary, 'title', appState.outputDir || '');
    else el.buildSummary.removeAttribute('title');

    setHidden(el.downloadAllBtn, doneCount === 0 || running);
    setText(el.downloadAllBtn, 'Download all (' + doneCount + ')');
  }

  el.buildAllBtn.addEventListener('click', () => {
    if (appState.isBatchRunning || !appState.items.length) return;
    apiJson('/api/build', 'POST', {}).catch(alertError);
  });

  async function saveOutputDir(value) {
    const v = String(value || '').trim();
    if (!v) {
      el.outputDirInput.value = appState.outputDir || '';
      return;
    }
    if (v === lastSavedOutputDir) return;
    lastSavedOutputDir = v;
    try {
      await apiJson('/api/settings', 'PATCH', { outputDir: v });
    } catch (err) {
      lastSavedOutputDir = null;
      // Put back the folder the server is still using, so the field never shows a path that was refused
      el.outputDirInput.value = appState.outputDir || '';
      alertError(err);
    }
  }

  el.outputDirInput.addEventListener('change', () => saveOutputDir(el.outputDirInput.value));
  el.outputDirInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      saveOutputDir(el.outputDirInput.value);
    }
  });
  el.browseOutputBtn.addEventListener('click', async () => {
    const chosen = await pickFolder('Choose where to save the SCORM packages');
    if (!chosen) return;
    el.outputDirInput.value = chosen;
    saveOutputDir(chosen);
  });
  el.revealOutputBtn.addEventListener('click', () => {
    apiJson('/api/system/reveal-output', 'POST').catch(alertError);
  });

  // Expose the build bar height so CSS can pad the page and size sticky panels.
  function updateBuildbarHeight() {
    const h = el.buildbar.hidden ? 0 : Math.round(el.buildbar.getBoundingClientRect().height);
    document.documentElement.style.setProperty('--buildbar-h', h + 'px');
  }
  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(updateBuildbarHeight).observe(el.buildbar);
  }

  // ===========================================================================
  // How it works: tutorial dialog (spec 4.8)
  // ===========================================================================
  const TUTORIAL_SRC = '/preview/demo/media/video.mp4';

  function setTutorialLength(seconds) {
    if (!seconds || !isFinite(seconds)) return;
    document.querySelectorAll('.howto-video-length').forEach((n) => setText(n, formatSpokenLength(seconds)));
  }

  const posterFrame = el.howtoVideo.querySelector('video');
  if (posterFrame) {
    posterFrame.addEventListener('loadedmetadata', () => setTutorialLength(posterFrame.duration));
  }
  el.tutorialVideo.addEventListener('loadedmetadata', () => setTutorialLength(el.tutorialVideo.duration));

  el.playTutorialBtn.addEventListener('click', () => {
    if (!el.tutorialVideo.getAttribute('src')) el.tutorialVideo.setAttribute('src', TUTORIAL_SRC);
    if (typeof el.tutorialDialog.showModal === 'function') el.tutorialDialog.showModal();
    else el.tutorialDialog.setAttribute('open', '');
    const p = el.tutorialVideo.play();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  });
  el.closeTutorialBtn.addEventListener('click', () => el.tutorialDialog.close());
  el.tutorialDialog.addEventListener('close', () => el.tutorialVideo.pause());
  el.tutorialDialog.addEventListener('click', (e) => {
    // A click on the backdrop lands on the dialog element itself.
    if (e.target === el.tutorialDialog) el.tutorialDialog.close();
  });
  el.tutorialTourBtn.addEventListener('click', () => {
    el.tutorialDialog.close();
    startTour();
  });

  el.howItWorksBtn.addEventListener('click', () => {
    if (appState.items.length === 0) {
      el.howto.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
      el.startTourBtn.focus({ preventScroll: true });
    } else {
      startTour();
    }
  });
  el.startTourBtn.addEventListener('click', () => startTour());

  // ===========================================================================
  // Guided tour (spec 4.8 table)
  // ===========================================================================
  const TOUR_STEPS = [
    {
      key: 'source',
      title: 'Start with a folder',
      body:
        'Paste the path to a folder of videos, or browse to it. The videos stay where they are. For this tour we will use a built-in sample.',
      next: 'Load the sample video',
    },
    {
      key: 'videos',
      title: 'Every video is a course',
      body: 'Each video in the folder becomes one SCORM package. Select one to preview it and to change its title.',
      next: 'Next',
    },
    {
      key: 'look',
      title: 'Pick a look',
      body: 'Choose a theme. The player and this whole app change to match, so you see what learners get. Try a few.',
      next: 'Next',
    },
    {
      key: 'rules',
      title: 'Set the rules',
      body: 'Decide how much of the video counts as complete, and whether learners may skip ahead.',
      next: 'Next',
    },
    {
      key: 'preview',
      title: 'Watch it as a learner',
      body:
        'Press play. This is the real player, and the panel under it shows what your LMS would record. When the watched amount passes your mark, the course is reported complete.',
      next: 'Next',
    },
    {
      key: 'build',
      title: 'Build',
      body: 'Choose where the packages go, then build. You get one .zip per video, ready to upload to your LMS.',
      next: 'Finish',
    },
  ];

  const tour = { active: false, index: 0, busy: false, lastFocus: null, raf: 0 };

  function tourTarget(i) {
    const step = TOUR_STEPS[i];
    return step ? document.querySelector('[data-tour="' + step.key + '"]') : null;
  }
  function tourStepAvailable(i) {
    return isShown(tourTarget(i));
  }
  function findTourStep(from, dir) {
    for (let i = from; i >= 0 && i < TOUR_STEPS.length; i += dir) {
      if (tourStepAvailable(i)) return i;
    }
    return -1;
  }
  // Step 1 adds the sample only when nothing is listed and the sample exists.
  function tourWillLoadSample() {
    return appState.items.length === 0 && Boolean(appState.demoAvailable);
  }

  function startTour() {
    if (!appState.globalSettings) return;
    closeDrawer(false);
    setFullView(false);
    showAlert('');
    if (el.tutorialDialog.open) el.tutorialDialog.close();
    const first = findTourStep(0, 1);
    if (first < 0) return;
    tour.active = true;
    tour.busy = false;
    tour.lastFocus = document.activeElement;
    el.tour.hidden = false;
    showTourStep(first);
  }

  function endTour(finished) {
    if (!tour.active) return;
    tour.active = false;
    tour.busy = false;
    el.tour.hidden = true;
    if (tour.raf) cancelAnimationFrame(tour.raf);
    tour.raf = 0;
    if (finished) {
      showAlert(
        'That is the whole flow. Remove the sample video and point to your own folder when you are ready.',
        { info: true }
      );
    }
    const back = tour.lastFocus;
    tour.lastFocus = null;
    if (back && document.contains(back) && isShown(back) && typeof back.focus === 'function') {
      back.focus({ preventScroll: true });
    }
  }

  function tourCounter(i) {
    if (tourWillLoadSample()) return 'Step ' + (i + 1) + ' of ' + TOUR_STEPS.length;
    const avail = TOUR_STEPS.map((_s, idx) => idx).filter(tourStepAvailable);
    const pos = avail.indexOf(i) + 1;
    return 'Step ' + Math.max(1, pos) + ' of ' + Math.max(1, avail.length);
  }

  function tourNextLabel(i) {
    if (i === 0 && tourWillLoadSample()) return TOUR_STEPS[0].next;
    if (findTourStep(i + 1, 1) < 0) return 'Finish';
    return 'Next';
  }

  function showTourStep(i) {
    tour.index = i;
    const step = TOUR_STEPS[i];
    setText(el.tourCount, tourCounter(i));
    setText(el.tourTitle, step.title);
    setText(el.tourBody, step.body);
    setHidden(el.tourBackBtn, findTourStep(i - 1, -1) < 0);
    setText(el.tourNextBtn, tourNextLabel(i));
    el.tourNextBtn.disabled = false;
    const target = tourTarget(i);
    if (target) target.scrollIntoView({ behavior: scrollBehavior(), block: 'center' });
    positionTour();
    el.tourNextBtn.focus({ preventScroll: true });
    // Settle after smooth scrolling and the workspace reveal.
    setTimeout(scheduleTourPosition, 260);
    setTimeout(scheduleTourPosition, 600);
  }

  async function tourNext() {
    if (!tour.active || tour.busy) return;
    const i = tour.index;
    if (i === 0) {
      if (tourWillLoadSample()) {
        tour.busy = true;
        el.tourNextBtn.disabled = true;
        setText(el.tourNextBtn, 'Loading the sample…');
        try {
          const res = await apiJson('/api/videos/add-demo', 'POST', {});
          const id = res && res.item && res.item.id;
          await waitForState((s) => s.items.some((it) => (id ? it.id === id : isDemoItem(it))), 15000);
          const demo = id ? itemById(id) : appState.items.find(isDemoItem);
          if (demo) selectItem(demo.id);
          await nextFrame();
          await nextFrame();
        } catch (err) {
          tour.busy = false;
          if (!tour.active) return;
          alertError(err);
          showTourStep(0);
          return;
        }
        tour.busy = false;
        if (!tour.active) return;
      } else {
        const demo = appState.items.find(isDemoItem);
        if (demo) selectItem(demo.id);
      }
    }
    const next = findTourStep(i + 1, 1);
    if (next < 0) {
      endTour(TOUR_STEPS[i].key === 'build');
      return;
    }
    showTourStep(next);
  }

  function tourBack() {
    if (!tour.active || tour.busy) return;
    const prev = findTourStep(tour.index - 1, -1);
    if (prev >= 0) showTourStep(prev);
  }

  el.tourNextBtn.addEventListener('click', tourNext);
  el.tourBackBtn.addEventListener('click', tourBack);
  el.tourSkipBtn.addEventListener('click', () => endTour(false));

  function scheduleTourPosition() {
    if (!tour.active || tour.raf) return;
    tour.raf = requestAnimationFrame(() => {
      tour.raf = 0;
      positionTour();
    });
  }

  function positionTour() {
    if (!tour.active) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 12;
    const gap = 12;
    const pad = 8;
    const card = el.tourCard;
    const spot = el.tourSpot;
    const target = tourTarget(tour.index);
    const docked = vw < 760;

    let sb = null;
    if (target && isShown(target)) {
      const r = target.getBoundingClientRect();
      const left = Math.max(4, r.left - pad);
      const top = Math.max(4, r.top - pad);
      const right = Math.min(vw - 4, r.right + pad);
      const bottom = Math.min(vh - 4, r.bottom + pad);
      sb = { left, top, right, bottom, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
      spot.style.visibility = '';
      spot.style.left = sb.left + 'px';
      spot.style.top = sb.top + 'px';
      spot.style.width = sb.width + 'px';
      spot.style.height = sb.height + 'px';
    } else {
      spot.style.visibility = 'hidden';
    }

    card.classList.toggle('is-docked', docked);
    if (docked) {
      card.style.width = vw - margin * 2 + 'px';
      card.style.left = margin + 'px';
      card.style.top = Math.max(margin, vh - card.offsetHeight - margin) + 'px';
      card.dataset.placement = 'docked';
      return;
    }
    card.style.width = '';
    const cw = card.offsetWidth || 340;
    const ch = card.offsetHeight || 200;
    const clampX = (x) => Math.max(margin, Math.min(vw - cw - margin, x));
    const clampY = (y) => Math.max(margin, Math.min(vh - ch - margin, y));
    let left;
    let top;
    let placement;

    if (!sb) {
      placement = 'center';
      left = clampX((vw - cw) / 2);
      top = clampY((vh - ch) / 2);
    } else if (sb.bottom + gap + ch <= vh - margin) {
      placement = 'below';
      top = sb.bottom + gap;
      left = clampX(sb.left);
    } else if (sb.top - gap - ch >= margin) {
      placement = 'above';
      top = sb.top - gap - ch;
      left = clampX(sb.left);
    } else if (sb.right + gap + cw <= vw - margin) {
      placement = 'right';
      left = sb.right + gap;
      top = clampY(sb.top);
    } else if (sb.left - gap - cw >= margin) {
      placement = 'left';
      left = sb.left - gap - cw;
      top = clampY(sb.top);
    } else {
      // The target fills the screen: keep the card inside it, at the bottom.
      placement = 'inside';
      left = clampX(sb.left + gap);
      top = clampY(sb.bottom - gap - ch);
    }
    card.style.left = Math.round(left) + 'px';
    card.style.top = Math.round(top) + 'px';
    card.dataset.placement = placement;
  }

  window.addEventListener('resize', () => {
    scheduleTourPosition();
    updateBuildbarHeight();
  });
  window.addEventListener('scroll', scheduleTourPosition, true);

  // ===========================================================================
  // Trim, cut and crop editor
  // ===========================================================================
  const ED_MIN_LENGTH = 1; // seconds the packaged video must keep
  const ED_MIN_CUT = 0.1;
  const ED_MIN_CROP = 0.05;
  const ed = {
    itemId: null,
    duration: 0,
    frameW: 0,
    frameH: 0,
    draft: null, // { trimStart, trimEnd (null = to the end), cuts: [{ start, end }], crop }
    openedAs: '',
    pendingCutStart: null,
    analysis: null,
    ratio: 'free',
    usingStill: false,
    stillTime: 0,
    stillTimer: null,
    raf: null,
    drag: null,
    cropDrag: null,
    focusKey: null,
  };
  const edAnalysisCache = new Map();
  const edEl = {
    dialog: $('editor-dialog'),
    sub: $('editor-sub'),
    closeBtn: $('editor-close-btn'),
    frame: $('editor-frame'),
    video: $('editor-video'),
    still: $('editor-still'),
    stillNote: $('editor-still-note'),
    cropBox: $('crop-box'),
    cropSize: $('crop-size'),
    playBtn: $('ed-play-btn'),
    time: $('ed-time'),
    total: $('ed-total'),
    skip: $('ed-skip-removed'),
    setStart: $('ed-set-start'),
    setEnd: $('ed-set-end'),
    cutBtn: $('ed-cut-btn'),
    cutCancel: $('ed-cut-cancel'),
    timeline: $('timeline'),
    wave: $('tl-wave'),
    layer: $('tl-layer'),
    playhead: $('tl-playhead'),
    ruler: $('tl-ruler'),
    start: $('ed-start'),
    end: $('ed-end'),
    deadAirBtn: $('ed-dead-air-btn'),
    audioStatus: $('ed-audio-status'),
    cuts: $('ed-cuts'),
    cutsHint: $('ed-cuts-hint'),
    cropOn: $('ed-crop-on'),
    cropTools: $('ed-crop-tools'),
    cropRatio: $('ed-crop-ratio'),
    cropPx: $('ed-crop-px'),
    cropAllBtn: $('ed-crop-all-btn'),
    cropHint: $('ed-crop-hint'),
    summary: $('ed-summary'),
    resetBtn: $('ed-reset-btn'),
    cancelBtn: $('ed-cancel-btn'),
    saveBtn: $('ed-save-btn'),
  };

  const edClamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

  // 1:23.4 or 1:02:03.4
  function fmtEdTime(sec) {
    const t = Math.max(0, Number(sec) || 0);
    const tenths = Math.round(t * 10);
    const whole = Math.floor(tenths / 10);
    const h = Math.floor(whole / 3600);
    const m = Math.floor((whole % 3600) / 60);
    const s = whole % 60;
    return (h > 0 ? h + ':' + pad2(m) : String(m)) + ':' + pad2(s) + '.' + (tenths % 10);
  }

  // Accepts 90, 90.5, 1:30, 1:30.5, 1:02:03
  function parseEdTime(str) {
    const s = String(str || '').trim();
    if (!/^\d+(?::\d{1,2}){0,2}(?:\.\d+)?$/.test(s)) return null;
    return s.split(':').map(Number).reduce((acc, p) => acc * 60 + p, 0);
  }

  function edEnd() {
    return ed.draft.trimEnd == null ? ed.duration : ed.draft.trimEnd;
  }

  // Sort, clip to the kept range and merge overlapping cuts.
  function edTidyCuts() {
    const start = ed.draft.trimStart;
    const end = edEnd();
    const sorted = ed.draft.cuts
      .map((c) => ({ start: Math.max(start, Math.min(c.start, c.end)), end: Math.min(end, Math.max(c.start, c.end)) }))
      .filter((c) => c.end - c.start >= ED_MIN_CUT)
      .sort((a, b) => a.start - b.start);
    const merged = [];
    sorted.forEach((c) => {
      const prev = merged[merged.length - 1];
      if (prev && c.start <= prev.end) prev.end = Math.max(prev.end, c.end);
      else merged.push(c);
    });
    ed.draft.cuts = merged;
  }

  function edSegments() {
    const end = edEnd();
    const segs = [];
    let cursor = ed.draft.trimStart;
    ed.draft.cuts
      .slice()
      .sort((a, b) => a.start - b.start)
      .forEach((c) => {
        if (c.start > cursor) segs.push({ start: cursor, end: Math.min(c.start, end) });
        cursor = Math.max(cursor, c.end);
      });
    if (cursor < end) segs.push({ start: cursor, end });
    return segs.filter((s) => s.end - s.start > 0.001);
  }

  function edKeptLength() {
    return edSegments().reduce((s, seg) => s + seg.end - seg.start, 0);
  }

  function edCleanDraft() {
    const d = ed.draft;
    const r = (n) => Math.round(n * 1000) / 1000;
    return {
      trimStart: d.trimStart < 0.05 ? 0 : r(d.trimStart),
      trimEnd: d.trimEnd == null || d.trimEnd >= ed.duration - 0.05 ? null : r(d.trimEnd),
      cuts: d.cuts.map((c) => ({ start: r(c.start), end: r(c.end) })),
      crop: d.crop ? Object.assign({}, d.crop) : null,
    };
  }

  function edIsDirty() {
    return ed.draft && JSON.stringify(edCleanDraft()) !== ed.openedAs;
  }

  function edCropPixels(crop) {
    const even = (n) => Math.max(2, Math.floor(n / 2) * 2);
    return { w: even(crop.width * ed.frameW), h: even(crop.height * ed.frameH) };
  }

  // ---- Playhead and seeking ----
  function edCurrentTime() {
    return ed.usingStill ? ed.stillTime : Number(edEl.video.currentTime) || 0;
  }

  function edSeek(t) {
    const time = edClamp(t, 0, Math.max(0, ed.duration - 0.04));
    if (ed.usingStill) {
      ed.stillTime = time;
      if (ed.stillTimer) clearTimeout(ed.stillTimer);
      ed.stillTimer = setTimeout(() => {
        ed.stillTimer = null;
        edEl.still.src = '/api/videos/' + encodeURIComponent(ed.itemId) + '/frame.jpg?t=' + time.toFixed(2);
      }, 120);
    } else {
      try {
        edEl.video.currentTime = time;
      } catch (_e) {
        /* not seekable yet */
      }
    }
  }

  function edUseStill() {
    if (ed.usingStill || !ed.itemId) return;
    ed.usingStill = true;
    edEl.video.hidden = true;
    edEl.still.hidden = false;
    edEl.stillNote.hidden = false;
    edEl.playBtn.disabled = true;
    edSeek(ed.draft.trimStart);
  }

  function edTick() {
    ed.raf = requestAnimationFrame(edTick);
    if (!ed.draft) return;
    const v = edEl.video;
    let t = edCurrentTime();
    if (!ed.usingStill && !v.paused && edEl.skip.checked && !ed.drag) {
      const end = edEnd();
      if (t < ed.draft.trimStart - 0.05) {
        edSeek(ed.draft.trimStart);
      } else if (t >= end - 0.02) {
        v.pause();
        edSeek(end - 0.04);
      } else {
        const cut = ed.draft.cuts.find((c) => t >= c.start && t < c.end - 0.03);
        if (cut) edSeek(cut.end);
      }
      t = edCurrentTime();
    }
    const pct = ed.duration > 0 ? (t / ed.duration) * 100 : 0;
    edEl.playhead.style.left = pct + '%';
    setText(edEl.time, fmtEdTime(t));
    if (ed.pendingCutStart != null) {
      const p = edEl.layer.querySelector('.tl-pending');
      if (p) {
        const a = Math.min(ed.pendingCutStart, t);
        const b = Math.max(ed.pendingCutStart, t);
        p.style.left = (a / ed.duration) * 100 + '%';
        p.style.width = ((b - a) / ed.duration) * 100 + '%';
      }
    }
    const playing = !ed.usingStill && !v.paused;
    edEl.playBtn.classList.toggle('is-playing', playing);
    edEl.playBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play');
  }

  function edTogglePlay() {
    if (ed.usingStill) return;
    const v = edEl.video;
    if (v.paused) {
      const t = edCurrentTime();
      if (edEl.skip.checked && (t < ed.draft.trimStart - 0.05 || t >= edEnd() - 0.1)) edSeek(ed.draft.trimStart);
      const p = v.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } else {
      v.pause();
    }
  }

  // ---- Timeline ----
  function edTimeAt(clientX) {
    const r = edEl.timeline.getBoundingClientRect();
    return edClamp(((clientX - r.left) / Math.max(1, r.width)) * ed.duration, 0, ed.duration);
  }

  function edHandle(kind, index, t, label) {
    const h = document.createElement('div');
    h.className = 'tl-handle tl-handle-' + kind;
    h.dataset.kind = kind;
    if (index != null) h.dataset.index = String(index);
    h.tabIndex = 0;
    h.setAttribute('role', 'slider');
    h.setAttribute('aria-label', label);
    h.setAttribute('aria-valuemin', '0');
    h.setAttribute('aria-valuemax', String(Math.round(ed.duration)));
    h.setAttribute('aria-valuenow', String(Math.round(t)));
    h.setAttribute('aria-valuetext', fmtEdTime(t));
    h.style.left = (t / ed.duration) * 100 + '%';
    return h;
  }

  function edRegion(cls, a, b, title) {
    const r = document.createElement('div');
    r.className = 'tl-region ' + cls;
    r.style.left = (a / ed.duration) * 100 + '%';
    r.style.width = (Math.max(0, b - a) / ed.duration) * 100 + '%';
    if (title) r.title = title;
    return r;
  }

  function edRenderTimeline() {
    const active = document.activeElement;
    const refocus =
      active && active.classList && active.classList.contains('tl-handle')
        ? active.dataset.kind + ':' + (active.dataset.index || '')
        : ed.focusKey;
    ed.focusKey = null;

    const L = edEl.layer;
    L.textContent = '';
    const d = ed.draft;
    const end = edEnd();
    if (d.trimStart > 0) L.appendChild(edRegion('tl-out', 0, d.trimStart, 'Removed from the start'));
    if (end < ed.duration) L.appendChild(edRegion('tl-out', end, ed.duration, 'Removed from the end'));
    d.cuts.forEach((c, i) => {
      L.appendChild(edRegion('tl-out tl-cut', c.start, c.end, 'Cut ' + (i + 1)));
      L.appendChild(edHandle('cut-start', i, c.start, 'Cut ' + (i + 1) + ' start'));
      L.appendChild(edHandle('cut-end', i, c.end, 'Cut ' + (i + 1) + ' end'));
    });
    if (ed.pendingCutStart != null) L.appendChild(edRegion('tl-pending', ed.pendingCutStart, ed.pendingCutStart));
    L.appendChild(edHandle('start', null, d.trimStart, 'Start'));
    L.appendChild(edHandle('end', null, end, 'End'));

    if (refocus) {
      const [kind, idx] = refocus.split(':');
      const sel = '.tl-handle[data-kind="' + kind + '"]' + (idx ? '[data-index="' + idx + '"]' : '');
      const h = L.querySelector(sel);
      const lostFocus = !active || active === document.body || active === edEl.dialog || !active.isConnected;
      if (h && (lostFocus || (active.classList && active.classList.contains('tl-handle')))) {
        h.focus({ preventScroll: true });
      }
    }
  }

  function edRenderRuler() {
    edEl.ruler.textContent = '';
    const marks = 6;
    for (let i = 0; i <= marks; i++) {
      const s = document.createElement('span');
      s.style.left = (i / marks) * 100 + '%';
      s.textContent = formatDuration((ed.duration * i) / marks);
      edEl.ruler.appendChild(s);
    }
  }

  function edDrawWave() {
    const c = edEl.wave;
    const rect = c.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (c.width !== w) c.width = w;
    if (c.height !== h) c.height = h;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, w, h);
    const a = ed.analysis;
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--t-accent').trim() || '#3B82F6';
    ctx.fillStyle = accent;
    if (!a || !a.hasAudio || !a.peaks || !a.peaks.length) {
      ctx.globalAlpha = 0.35;
      ctx.fillRect(0, h / 2 - dpr / 2, w, dpr);
      ctx.globalAlpha = 1;
      return;
    }
    ctx.globalAlpha = 0.8;
    const peaks = a.peaks;
    const mid = h / 2;
    for (let x = 0; x < w; x++) {
      const i0 = Math.floor((x / w) * peaks.length);
      const i1 = Math.max(i0 + 1, Math.floor(((x + 1) / w) * peaks.length));
      let v = 0;
      for (let i = i0; i < i1 && i < peaks.length; i++) v = Math.max(v, peaks[i]);
      const bar = Math.max(dpr * 0.5, v * (h * 0.46));
      ctx.fillRect(x, mid - bar, 1, bar * 2);
    }
    ctx.globalAlpha = 1;
  }

  // ---- Panels below the timeline ----
  function edRenderCuts() {
    const list = edEl.cuts;
    list.textContent = '';
    ed.draft.cuts.forEach((c, i) => {
      const li = document.createElement('li');
      li.className = 'ed-cut';
      li.innerHTML =
        '<input class="input input-sm ed-time-input" data-edge="start" aria-label="Cut ' + (i + 1) + ' from" />' +
        '<span class="ed-cut-to">to</span>' +
        '<input class="input input-sm ed-time-input" data-edge="end" aria-label="Cut ' + (i + 1) + ' to" />' +
        '<span class="ed-cut-len"></span>' +
        '<button type="button" class="icon-btn ed-cut-rm" aria-label="Remove cut ' + (i + 1) + '">' +
        '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>';
      li.dataset.index = String(i);
      li.querySelector('[data-edge="start"]').value = fmtEdTime(c.start);
      li.querySelector('[data-edge="end"]').value = fmtEdTime(c.end);
      li.querySelector('.ed-cut-len').textContent = formatDuration(c.end - c.start);
      list.appendChild(li);
    });
    setHidden(edEl.cutsHint, false);
  }

  function edRenderAudio() {
    const a = ed.analysis;
    if (!a) {
      edEl.deadAirBtn.disabled = true;
      return;
    }
    if (!a.hasAudio) {
      setText(edEl.audioStatus, 'This video has no audio track, so there is no dead air to find.');
      edEl.deadAirBtn.disabled = true;
      return;
    }
    const sStart = a.suggestedTrimStart || 0;
    const sEnd = a.suggestedTrimEnd == null ? ed.duration : a.suggestedTrimEnd;
    const headSec = sStart;
    const tailSec = ed.duration - sEnd;
    if (headSec < 0.5 && tailSec < 0.5) {
      setText(edEl.audioStatus, 'No dead air found at the start or end.');
      edEl.deadAirBtn.disabled = true;
      return;
    }
    const applied =
      Math.abs(ed.draft.trimStart - sStart) < 0.05 && Math.abs(edEnd() - sEnd) < 0.05;
    setText(
      edEl.audioStatus,
      'Sound starts near ' + fmtEdTime(sStart) + ' and stops near ' + fmtEdTime(sEnd) + '. ' +
        (applied ? 'Applied.' : 'Trimming removes ' + formatSpokenLength(headSec + tailSec) + ' of silence.')
    );
    edEl.deadAirBtn.disabled = applied;
  }

  function edRenderCrop() {
    const crop = ed.draft.crop;
    setChecked(edEl.cropOn, Boolean(crop));
    setHidden(edEl.cropTools, !crop);
    setHidden(edEl.cropHint, Boolean(crop));
    setHidden(edEl.cropBox, !crop);
    edEl.cropRatio.querySelectorAll('.chip').forEach((chip) => {
      const on = chip.dataset.ratio === ed.ratio;
      chip.classList.toggle('is-active', on);
      chip.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    if (!crop) return;
    const b = edEl.cropBox.style;
    b.left = crop.x * 100 + '%';
    b.top = crop.y * 100 + '%';
    b.width = crop.width * 100 + '%';
    b.height = crop.height * 100 + '%';
    const px = edCropPixels(crop);
    const label = px.w + ' × ' + px.h;
    setText(edEl.cropSize, label);
    setText(edEl.cropPx, label);
  }

  function edRenderSummary(errorText) {
    edEl.summary.classList.toggle('is-error', Boolean(errorText));
    if (errorText) {
      setText(edEl.summary, errorText);
      return;
    }
    const d = edCleanDraft();
    const parts = [];
    const length = edKeptLength();
    if (d.trimStart > 0 || d.trimEnd != null || d.cuts.length) {
      parts.push('New length ' + formatDuration(length) + ' (was ' + formatDuration(ed.duration) + ').');
    }
    if (d.cuts.length) parts.push(plural(d.cuts.length, 'cut') + ' from the middle.');
    if (d.crop) {
      const px = edCropPixels(d.crop);
      parts.push('Cropped to ' + px.w + ' × ' + px.h + '.');
    }
    if (length < ED_MIN_LENGTH) {
      edEl.summary.classList.add('is-error');
      setText(edEl.summary, 'Less than 1 second is left. Loosen the trims or cuts.');
      edEl.saveBtn.disabled = true;
      return;
    }
    edEl.saveBtn.disabled = false;
    setText(edEl.summary, parts.length ? parts.join(' ') : 'No edits. The whole video is packaged as it is.');
  }

  function renderEditor() {
    if (!ed.draft) return;
    edRenderTimeline();
    setValue(edEl.start, fmtEdTime(ed.draft.trimStart));
    setValue(edEl.end, fmtEdTime(edEnd()));
    edRenderCuts();
    edRenderAudio();
    edRenderCrop();
    edRenderSummary();
    const pending = ed.pendingCutStart != null;
    setText(edEl.cutBtn, pending ? '…to here' : 'Cut from here');
    edEl.cutBtn.classList.toggle('is-pending', pending);
    setHidden(edEl.cutCancel, !pending);
  }

  // ---- Edits ----
  function edSetStart(t) {
    ed.draft.trimStart = edClamp(t, 0, edEnd() - ED_MIN_LENGTH);
  }

  function edSetEnd(t) {
    const v = edClamp(t, ed.draft.trimStart + ED_MIN_LENGTH, ed.duration);
    ed.draft.trimEnd = v >= ed.duration - 0.05 ? null : v;
  }

  function edMoveHandle(kind, index, t) {
    const d = ed.draft;
    if (kind === 'start') edSetStart(t);
    else if (kind === 'end') edSetEnd(t);
    else {
      const c = d.cuts[index];
      if (!c) return;
      if (kind === 'cut-start') c.start = edClamp(t, d.trimStart, c.end - ED_MIN_CUT);
      else c.end = edClamp(t, c.start + ED_MIN_CUT, edEnd());
    }
  }

  function edHandleTime(kind, index) {
    if (kind === 'start') return ed.draft.trimStart;
    if (kind === 'end') return edEnd();
    const c = ed.draft.cuts[index];
    return c ? (kind === 'cut-start' ? c.start : c.end) : 0;
  }

  function edCutAction() {
    const t = edCurrentTime();
    if (ed.pendingCutStart == null) {
      ed.pendingCutStart = t;
    } else {
      const a = Math.min(ed.pendingCutStart, t);
      const b = Math.max(ed.pendingCutStart, t);
      ed.pendingCutStart = null;
      if (b - a >= ED_MIN_CUT) {
        ed.draft.cuts.push({ start: a, end: b });
        edTidyCuts();
      }
    }
    renderEditor();
  }

  // ---- Open, save, close ----
  function openEditor(item) {
    if (!item || !edEl.dialog) return;
    const p = item.probe || {};
    const e = itemEdits(item);
    ed.itemId = item.id;
    ed.duration = Number(p.durationSeconds) || 0;
    ed.frameW = Number(p.width) || 16;
    ed.frameH = Number(p.height) || 9;
    ed.draft = {
      trimStart: Number(e.trimStart) || 0,
      trimEnd: e.trimEnd == null ? null : Number(e.trimEnd),
      cuts: (e.cuts || []).map((c) => ({ start: c.start, end: c.end })),
      crop: e.crop ? Object.assign({}, e.crop) : null,
    };
    ed.openedAs = JSON.stringify(edCleanDraft());
    ed.pendingCutStart = null;
    ed.ratio = 'free';
    ed.usingStill = false;
    ed.analysis = edAnalysisCache.get(item.id) || null;

    edEl.frame.style.setProperty('--arw', String(ed.frameW));
    edEl.frame.style.setProperty('--arh', String(ed.frameH));
    setText(edEl.sub, (p.fileName || item.title) + ', ' + (p.width || 0) + '×' + (p.height || 0) + ', ' + formatDuration(ed.duration));
    setText(edEl.total, fmtEdTime(ed.duration));
    edEl.video.hidden = false;
    edEl.still.hidden = true;
    edEl.stillNote.hidden = true;
    edEl.playBtn.disabled = false;
    edEl.video.src = '/preview/' + encodeURIComponent(item.id) + '/media/video.mp4';
    edEl.video.addEventListener('loadedmetadata', () => edSeek(ed.draft ? ed.draft.trimStart : 0), { once: true });

    if (typeof edEl.dialog.showModal === 'function') edEl.dialog.showModal();
    else edEl.dialog.setAttribute('open', '');
    edRenderRuler();
    renderEditor();
    edDrawWave();
    if (!ed.raf) ed.raf = requestAnimationFrame(edTick);

    if (!ed.analysis) {
      setText(edEl.audioStatus, 'Reading the audio…');
      edEl.deadAirBtn.disabled = true;
      const id = item.id;
      apiJson('/api/videos/' + encodeURIComponent(id) + '/analyze-audio', 'POST')
        .then((a) => {
          edAnalysisCache.set(id, a);
          if (ed.itemId !== id) return;
          ed.analysis = a;
          edRenderAudio();
          edDrawWave();
        })
        .catch((err) => {
          if (ed.itemId === id) setText(edEl.audioStatus, sentence(err.message || String(err)));
        });
    }
  }

  function edTeardown() {
    edEl.video.pause();
    edEl.video.removeAttribute('src');
    edEl.video.load();
    if (ed.raf) cancelAnimationFrame(ed.raf);
    ed.raf = null;
    ed.drag = null;
    ed.cropDrag = null;
    ed.itemId = null;
    ed.draft = null;
  }

  function edRequestClose() {
    if (edIsDirty() && !window.confirm('Close without saving your changes to this video?')) return;
    edEl.dialog.close();
  }

  async function edSave() {
    if (!ed.draft) return;
    edTidyCuts();
    const id = ed.itemId;
    edEl.saveBtn.disabled = true;
    try {
      await apiJson('/api/videos/' + encodeURIComponent(id), 'PATCH', { edits: edCleanDraft() });
      edEl.dialog.close();
    } catch (err) {
      edRenderSummary(sentence(err.message || String(err)));
    } finally {
      edEl.saveBtn.disabled = false;
    }
  }

  edEl.dialog.addEventListener('close', edTeardown);
  edEl.dialog.addEventListener('cancel', (e) => {
    // Escape: first drop a half-marked cut, then ask before throwing away changes
    if (ed.pendingCutStart != null) {
      e.preventDefault();
      ed.pendingCutStart = null;
      renderEditor();
      return;
    }
    if (edIsDirty() && !window.confirm('Close without saving your changes to this video?')) e.preventDefault();
  });
  edEl.closeBtn.addEventListener('click', edRequestClose);
  edEl.cancelBtn.addEventListener('click', edRequestClose);
  edEl.saveBtn.addEventListener('click', edSave);
  edEl.resetBtn.addEventListener('click', () => {
    ed.draft = { trimStart: 0, trimEnd: null, cuts: [], crop: null };
    ed.pendingCutStart = null;
    renderEditor();
  });

  edEl.video.addEventListener('error', () => {
    if (ed.itemId && edEl.video.getAttribute('src')) edUseStill();
  });
  edEl.playBtn.addEventListener('click', edTogglePlay);
  edEl.setStart.addEventListener('click', () => {
    edSetStart(edCurrentTime());
    edTidyCuts();
    renderEditor();
  });
  edEl.setEnd.addEventListener('click', () => {
    edSetEnd(edCurrentTime());
    edTidyCuts();
    renderEditor();
  });
  edEl.cutBtn.addEventListener('click', edCutAction);
  edEl.cutCancel.addEventListener('click', () => {
    ed.pendingCutStart = null;
    renderEditor();
  });
  edEl.deadAirBtn.addEventListener('click', () => {
    const a = ed.analysis;
    if (!a || !a.hasAudio) return;
    ed.draft.trimStart = a.suggestedTrimStart || 0;
    ed.draft.trimEnd = a.suggestedTrimEnd == null ? null : a.suggestedTrimEnd;
    edTidyCuts();
    edSeek(ed.draft.trimStart);
    renderEditor();
  });

  [edEl.start, edEl.end].forEach((input) => {
    input.addEventListener('change', () => {
      const t = parseEdTime(input.value);
      if (t != null) {
        if (input === edEl.start) edSetStart(t);
        else edSetEnd(t);
        edTidyCuts();
        edSeek(input === edEl.start ? ed.draft.trimStart : edEnd() - 0.04);
      }
      input.value = '';
      renderEditor();
      input.value = fmtEdTime(input === edEl.start ? ed.draft.trimStart : edEnd());
    });
  });

  edEl.cuts.addEventListener('change', (e) => {
    const input = e.target.closest('input[data-edge]');
    const li = e.target.closest('li[data-index]');
    if (!input || !li) return;
    const c = ed.draft.cuts[Number(li.dataset.index)];
    const t = parseEdTime(input.value);
    if (c && t != null) {
      c[input.dataset.edge] = t;
      edTidyCuts();
      edSeek(t);
    }
    renderEditor();
  });
  edEl.cuts.addEventListener('click', (e) => {
    const rm = e.target.closest('.ed-cut-rm');
    const li = e.target.closest('li[data-index]');
    if (!rm || !li) return;
    ed.draft.cuts.splice(Number(li.dataset.index), 1);
    renderEditor();
  });

  // Timeline: click or drag to scrub, drag a handle to move it
  edEl.timeline.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !ed.draft) return;
    e.preventDefault();
    const h = e.target.closest('.tl-handle');
    edEl.timeline.setPointerCapture(e.pointerId);
    ed.drag = h ? { kind: h.dataset.kind, index: h.dataset.index != null ? Number(h.dataset.index) : null } : { kind: 'seek' };
    if (h) {
      ed.focusKey = h.dataset.kind + ':' + (h.dataset.index || '');
      h.focus({ preventScroll: true });
    }
    if (!ed.usingStill && ed.drag.kind !== 'seek') edEl.video.pause();
    edDragTo(e.clientX);
  });
  function edDragTo(clientX) {
    const t = edTimeAt(clientX);
    if (ed.drag.kind === 'seek') {
      edSeek(t);
      return;
    }
    edMoveHandle(ed.drag.kind, ed.drag.index, t);
    edSeek(edHandleTime(ed.drag.kind, ed.drag.index) - (ed.drag.kind === 'end' || ed.drag.kind === 'cut-start' ? 0.04 : 0));
    renderEditor();
  }
  edEl.timeline.addEventListener('pointermove', (e) => {
    if (ed.drag) edDragTo(e.clientX);
  });
  const edEndDrag = () => {
    if (!ed.drag) return;
    const wasHandle = ed.drag.kind !== 'seek';
    ed.drag = null;
    if (wasHandle) {
      edTidyCuts();
      renderEditor();
    }
  };
  edEl.timeline.addEventListener('pointerup', edEndDrag);
  edEl.timeline.addEventListener('pointercancel', edEndDrag);

  // Handles move with the arrow keys: 1 s, Shift 10 s, Alt 0.1 s
  edEl.timeline.addEventListener('keydown', (e) => {
    const h = e.target.closest('.tl-handle');
    if (!h) return;
    const step = e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
    const kind = h.dataset.kind;
    const index = h.dataset.index != null ? Number(h.dataset.index) : null;
    let t = edHandleTime(kind, index);
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') t -= step;
    else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') t += step;
    else if (e.key === 'Home') t = 0;
    else if (e.key === 'End') t = ed.duration;
    else return;
    e.preventDefault();
    e.stopPropagation();
    edMoveHandle(kind, index, t);
    ed.focusKey = kind + ':' + (index != null ? index : '');
    edSeek(edHandleTime(kind, index));
    renderEditor();
  });

  // Editor shortcuts: Space play/pause, [ start here, ] end here, arrows seek 5 s
  edEl.dialog.addEventListener('keydown', (e) => {
    if (!ed.draft) return;
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'select' || tag === 'textarea') return;
    if (tag === 'button' && (e.key === ' ' || e.key === 'Enter')) return;
    if (e.target.closest && e.target.closest('.tl-handle')) return;
    if (e.key === ' ') {
      e.preventDefault();
      edTogglePlay();
    } else if (e.key === '[') {
      edEl.setStart.click();
    } else if (e.key === ']') {
      edEl.setEnd.click();
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      edSeek(edCurrentTime() + (e.key === 'ArrowLeft' ? -5 : 5));
    }
  });

  // ---- Crop box ----
  function edRatioFrac() {
    if (ed.ratio === '16:9') return (16 / 9) * (ed.frameH / ed.frameW);
    if (ed.ratio === '4:3') return (4 / 3) * (ed.frameH / ed.frameW);
    return 0;
  }

  // Largest box of the locked shape that fits inside the current box, centered on it
  function edFitRatio() {
    const rf = edRatioFrac();
    const c = ed.draft.crop;
    if (!rf || !c) return;
    let w = c.width;
    let h = w / rf;
    if (h > c.height) {
      h = c.height;
      w = h * rf;
    }
    ed.draft.crop = { x: c.x + (c.width - w) / 2, y: c.y + (c.height - h) / 2, width: w, height: h };
  }

  function edCropResize(handle, s, dx, dy) {
    let l = s.x;
    let t = s.y;
    let r = s.x + s.width;
    let b = s.y + s.height;
    if (handle.includes('w')) l = edClamp(l + dx, 0, r - ED_MIN_CROP);
    if (handle.includes('e')) r = edClamp(r + dx, l + ED_MIN_CROP, 1);
    if (handle.includes('n')) t = edClamp(t + dy, 0, b - ED_MIN_CROP);
    if (handle.includes('s')) b = edClamp(b + dy, t + ED_MIN_CROP, 1);
    const rf = edRatioFrac();
    if (!rf) return { x: l, y: t, width: r - l, height: b - t };

    // Keep the shape: anchor the opposite side (or the center for edge handles)
    let w = r - l;
    let h = b - t;
    if (handle === 'n' || handle === 's') w = h * rf;
    else if (handle === 'e' || handle === 'w') h = w / rf;
    else if (w / rf > h) h = w / rf;
    else w = h * rf;
    const ax = handle.includes('w') ? s.x + s.width : handle.includes('e') ? s.x : s.x + s.width / 2;
    const ay = handle.includes('n') ? s.y + s.height : handle.includes('s') ? s.y : s.y + s.height / 2;
    const maxW = handle.includes('w') ? ax : handle.includes('e') ? 1 - ax : 2 * Math.min(ax, 1 - ax);
    const maxH = handle.includes('n') ? ay : handle.includes('s') ? 1 - ay : 2 * Math.min(ay, 1 - ay);
    const k = Math.min(1, maxW / w, maxH / h);
    w *= k;
    h *= k;
    return {
      x: handle.includes('w') ? ax - w : handle.includes('e') ? ax : ax - w / 2,
      y: handle.includes('n') ? ay - h : handle.includes('s') ? ay : ay - h / 2,
      width: w,
      height: h,
    };
  }

  edEl.cropBox.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !ed.draft || !ed.draft.crop) return;
    e.preventDefault();
    e.stopPropagation();
    const handle = e.target.closest('.crop-handle');
    edEl.cropBox.setPointerCapture(e.pointerId);
    ed.cropDrag = {
      handle: handle ? handle.dataset.h : 'move',
      x0: e.clientX,
      y0: e.clientY,
      start: Object.assign({}, ed.draft.crop),
      rect: edEl.frame.getBoundingClientRect(),
    };
  });
  edEl.cropBox.addEventListener('pointermove', (e) => {
    const d = ed.cropDrag;
    if (!d) return;
    const dx = (e.clientX - d.x0) / Math.max(1, d.rect.width);
    const dy = (e.clientY - d.y0) / Math.max(1, d.rect.height);
    if (d.handle === 'move') {
      ed.draft.crop = Object.assign({}, d.start, {
        x: edClamp(d.start.x + dx, 0, 1 - d.start.width),
        y: edClamp(d.start.y + dy, 0, 1 - d.start.height),
      });
    } else {
      ed.draft.crop = edCropResize(d.handle, d.start, dx, dy);
    }
    edRenderCrop();
    edRenderSummary();
  });
  const edEndCropDrag = () => {
    ed.cropDrag = null;
  };
  edEl.cropBox.addEventListener('pointerup', edEndCropDrag);
  edEl.cropBox.addEventListener('pointercancel', edEndCropDrag);

  edEl.cropOn.addEventListener('change', () => {
    ed.draft.crop = edEl.cropOn.checked ? { x: 0.05, y: 0.05, width: 0.9, height: 0.9 } : null;
    ed.ratio = 'free';
    renderEditor();
  });
  edEl.cropRatio.addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    ed.ratio = chip.dataset.ratio;
    edFitRatio();
    renderEditor();
  });
  edEl.cropAllBtn.addEventListener('click', async () => {
    if (!ed.draft || !ed.draft.crop) return;
    try {
      const data = await apiJson('/api/videos/apply-crop', 'POST', { crop: ed.draft.crop });
      edRenderSummary();
      setText(edEl.summary, 'Crop applied to ' + plural(data.updated || 0, 'video') + '. ' + edEl.summary.textContent);
    } catch (err) {
      edRenderSummary(sentence(err.message || String(err)));
    }
  });

  window.addEventListener('resize', () => {
    if (edEl.dialog.open) edDrawWave();
  });

  // ---- Entry points ----
  function openEditorForSelected() {
    const item = selectedItem();
    if (item && !appState.isBatchRunning) openEditor(item);
  }
  el.editVideoBtn.addEventListener('click', openEditorForSelected);
  el.editsOpenBtn.addEventListener('click', openEditorForSelected);
  el.editsClearBtn.addEventListener('click', () => {
    const item = selectedItem();
    if (!item) return;
    apiJson('/api/videos/' + encodeURIComponent(item.id), 'PATCH', { edits: null }).catch(alertError);
  });

  // ===========================================================================
  // Keyboard: Escape priority is tour, then full view, then theme drawer
  // ===========================================================================
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' && e.key !== 'Esc') return;
    if (el.tutorialDialog.open || edEl.dialog.open) return; // dialogs handle their own Escape
    if (tour.active) {
      e.preventDefault();
      endTour(false);
      return;
    }
    if (isFullView()) {
      e.preventDefault();
      setFullView(false);
      return;
    }
    if (isDrawerOpen()) {
      e.preventDefault();
      closeDrawer();
      return;
    }
    if (!el.dropOverlay.hidden) hideDropOverlay();
  });

  // ===========================================================================
  // Start: snapshot, then live updates over SSE
  // ===========================================================================
  function initSse() {
    if (typeof EventSource !== 'function') return;
    const es = new EventSource('/api/events');
    es.onmessage = (ev) => {
      let msg = null;
      try {
        msg = JSON.parse(ev.data);
      } catch (_e) {
        return;
      }
      if (msg && msg.type === 'state') handleSnapshot(msg.data);
    };
    // EventSource reconnects on its own after errors.
  }

  renderRecent();
  setBusy(null);

  apiJson('/api/state', 'GET')
    .then((snap) => handleSnapshot(snap))
    .catch(() => showAlert('Could not reach the Studio server. Check that it is still running, then reload this page.'))
    .finally(initSse);
})();
