import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { generatePlayerFiles } from '../src/core/playerAssets.ts';
import { DEFAULT_SCORM_SETTINGS } from '../src/core/types.ts';

function createSandboxWithLms(initialStore: Record<string, string>, mode: '1.2' | '2004') {
  const store = { ...initialStore };
  let commits = 0;
  let finished = false;

  const api12 = {
    LMSInitialize: () => 'true',
    LMSGetValue: (k: string) => store[k] ?? '',
    LMSSetValue: (k: string, v: string) => {
      store[k] = String(v);
      return 'true';
    },
    LMSCommit: () => {
      commits++;
      return 'true';
    },
    LMSFinish: () => {
      finished = true;
      return 'true';
    },
  };

  const api2004 = {
    Initialize: () => 'true',
    GetValue: (k: string) => store[k] ?? '',
    SetValue: (k: string, v: string) => {
      store[k] = String(v);
      return 'true';
    },
    Commit: () => {
      commits++;
      return 'true';
    },
    Terminate: () => {
      finished = true;
      return 'true';
    },
  };

  const win: Record<string, unknown> = {
    localStorage: {
      getItem: () => null,
      setItem: () => {},
    },
  };
  win.window = win;
  win.parent = win;
  if (mode === '1.2') {
    win.API = api12;
  } else {
    win.API_1484_11 = api2004;
  }

  const files = generatePlayerFiles({
    metadata: { title: 'Test Course', identifier: 'course_test' },
    settings: {
      ...DEFAULT_SCORM_SETTINGS,
      scormVersion: mode === '1.2' ? '1.2' : '2004-3rd',
      reportScore: true,
    },
    hasCaptions: false,
  });

  vm.createContext(win);
  vm.runInContext(files['config.js'], win);
  vm.runInContext(files['scorm-driver.js'], win);

  return {
    win: win as {
      SCORM_VIDEO_CONFIG: unknown;
      ScormDriver: new (cfg: unknown) => {
        init: () => boolean;
        loadProgress: () => { position: number; maxViewed: number; completed: boolean; rangesStr: string };
        saveProgress: (state: Record<string, unknown>, forceCommit: boolean) => void;
        terminate: (state?: Record<string, unknown>) => void;
      };
    },
    store,
    getCommits: () => commits,
    isFinished: () => finished,
  };
}

test('SCORM 1.2 driver sets incomplete + suspend while in progress, then completed + normal exit on finish', () => {
  const { win, store, getCommits, isFinished } = createSandboxWithLms(
    { 'cmi.core.lesson_status': 'not attempted' },
    '1.2'
  );

  const driver = new win.ScormDriver(win.SCORM_VIDEO_CONFIG);
  assert.equal(driver.init(), true);
  assert.equal(store['cmi.core.lesson_status'], 'incomplete');
  assert.equal(store['cmi.core.exit'], 'suspend');
  assert.equal(getCommits(), 1);

  // Save mid-video progress
  driver.saveProgress(
    { position: 42.5, maxViewed: 50.0, watchedPercent: 50, completed: false, rangesStr: '0-50' },
    true
  );
  assert.equal(store['cmi.core.lesson_location'], '42.5');
  assert.equal(store['cmi.core.score.raw'], '50');
  assert.equal(store['cmi.core.exit'], 'suspend');
  assert.match(store['cmi.core.session_time'], /^\d{4}:\d{2}:\d{2}\.\d{2}$/);

  // Reach completion threshold
  driver.saveProgress(
    { position: 90.0, maxViewed: 90.0, watchedPercent: 90, completed: true, rangesStr: '0-90' },
    true
  );
  assert.equal(store['cmi.core.lesson_status'], 'completed');
  assert.equal(store['cmi.core.score.raw'], '100');
  assert.equal(store['cmi.core.exit'], '');

  driver.terminate();
  assert.equal(isFinished(), true);
});

test('SCORM 1.2 driver NEVER downgrades an already completed course back to incomplete on relaunch (CSOD protection)', () => {
  const { win, store } = createSandboxWithLms(
    {
      'cmi.core.lesson_status': 'completed',
      'cmi.suspend_data': JSON.stringify({ v: 1, p: 12, m: 100, c: 1, r: '0-100' }),
    },
    '1.2'
  );

  const driver = new win.ScormDriver(win.SCORM_VIDEO_CONFIG);
  driver.init();
  const loaded = driver.loadProgress();
  assert.equal(loaded.completed, true);
  assert.equal(loaded.position, 12);

  // Even if caller passes completed: false during early replay, driver preserves 'completed'
  driver.saveProgress(
    { position: 5, maxViewed: 100, watchedPercent: 5, completed: false, rangesStr: '0-5' },
    true
  );
  assert.equal(store['cmi.core.lesson_status'], 'completed');
});

test('SCORM 2004 driver sets completion_status, progress_measure, ISO 8601 session_time, and scaled score', () => {
  const { win, store, isFinished } = createSandboxWithLms(
    { 'cmi.completion_status': 'unknown' },
    '2004'
  );

  const driver = new win.ScormDriver(win.SCORM_VIDEO_CONFIG);
  driver.init();
  assert.equal(store['cmi.completion_status'], 'incomplete');
  assert.equal(store['cmi.exit'], 'suspend');

  driver.saveProgress(
    { position: 120, maxViewed: 120, watchedPercent: 95, completed: true, rangesStr: '0-120' },
    true
  );
  assert.equal(store['cmi.completion_status'], 'completed');
  assert.equal(store['cmi.success_status'], 'passed');
  assert.equal(store['cmi.progress_measure'], '1');
  assert.equal(store['cmi.score.scaled'], '1');
  assert.equal(store['cmi.exit'], 'normal');
  assert.match(store['cmi.session_time'], /^PT/);

  driver.terminate();
  assert.equal(isFinished(), true);
});
