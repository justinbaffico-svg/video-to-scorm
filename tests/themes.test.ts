import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { buildScormPackage } from '../src/core/packager.ts';
import { generatePlayerFiles } from '../src/core/playerAssets.ts';
import {
  DEFAULT_PLAYER_THEME,
  getPlayerTheme,
  getPlayerThemeCss,
  isValidPlayerTheme,
  PLAYER_THEMES,
} from '../src/core/themes.ts';
import { probeVideo } from '../src/core/transcoder.ts';
import { DEFAULT_SCORM_SETTINGS } from '../src/core/types.ts';
import { normalizeSettings } from '../src/core/utils.ts';
import { startServer } from '../src/server/index.ts';

const execFileAsync = promisify(execFile);

test('Theme catalog ships 9 Standard themes (incl. Load Path) and 6 Fun themes (incl. Arcade Cabinet)', () => {
  assert.equal(PLAYER_THEMES.length, 15);

  const standard = PLAYER_THEMES.filter((t) => t.category === 'standard');
  const fun = PLAYER_THEMES.filter((t) => t.category === 'fun');
  assert.equal(standard.length, 9);
  assert.equal(fun.length, 6);

  const ids = new Set(PLAYER_THEMES.map((t) => t.id));
  assert.equal(ids.size, 15, 'All theme IDs must be unique');

  // Verify industrial theme (orange, black, grey)
  const loadPath = getPlayerTheme('load-path');
  assert.equal(loadPath.id, 'load-path');
  assert.equal(loadPath.category, 'standard');
  assert.equal(loadPath.palette.accent.toUpperCase(), '#F15A22');

  // Verify Arcade Cabinet fun theme
  const arcade = getPlayerTheme('arcade-cabinet');
  assert.equal(arcade.id, 'arcade-cabinet');
  assert.equal(arcade.category, 'fun');

  // Every theme must be 100% self-contained (zero external URLs) and provide swatches + font stacks
  for (const theme of PLAYER_THEMES) {
    assert.equal(theme.swatches.length, 5, `${theme.id} should provide 5 palette swatches`);
    assert.ok(theme.fonts.headingStack.length > 0);
    assert.ok(theme.fonts.bodyStack.length > 0);
    const css = getPlayerThemeCss(theme.id);
    assert.ok(css.includes(':root'), `${theme.id} CSS should define custom properties`);
    assert.doesNotMatch(css, /https?:\/\//i, `${theme.id} CSS must not rely on external CDN URLs`);
  }
});

test('Cozy Dusk, Cozy Dawn, High Contrast and Chalkboard ship complete metadata and player CSS', () => {
  const expected = [
    { id: 'cozy-dusk', category: 'standard', isLight: false, accent: '#E2B657' },
    { id: 'cozy-dawn', category: 'standard', isLight: true, accent: '#6A4C9C' },
    { id: 'high-contrast', category: 'standard', isLight: false, accent: '#FFD400' },
    { id: 'chalkboard', category: 'fun', isLight: false, accent: '#F4DF7A' },
  ] as const;

  // Every --p-* variable the default case leaves to the base CSS must still be set by these themes
  const requiredVars = [
    'bg', 'text', 'header-bg', 'header-text', 'kicker-bg', 'kicker-text', 'pill-bg', 'pill-text',
    'done-bg', 'done-text', 'exit-bg', 'exit-text', 'exit-hover-bg', 'exit-hover-text', 'stage-bg',
    'video-border', 'play-bg', 'play-color', 'controls-scrim', 'current-bg', 'completed-bg',
    'ctrl-text', 'ctrl-active', 'time-text', 'badge-text', 'select-text', 'toast-text',
    'exited-backdrop', 'exited-bg', 'exited-text', 'exited-muted',
  ];

  for (const { id, category, isLight, accent } of expected) {
    assert.equal(isValidPlayerTheme(id), true, `${id} should be a valid theme id`);
    const theme = getPlayerTheme(id);
    assert.equal(theme.id, id);
    assert.equal(theme.category, category);
    assert.equal(theme.isLight, isLight);
    assert.equal(theme.palette.accent.toUpperCase(), accent);
    assert.doesNotMatch(theme.tagline, /[\u2014!]/, `${id} tagline should have no em dashes or exclamation marks`);

    const css = getPlayerThemeCss(id);
    assert.match(css, new RegExp(accent, 'i'), `${id} CSS should contain its accent colour`);
    assert.match(css, new RegExp(`Theme: ${theme.name}`));
    for (const v of requiredVars) {
      assert.match(css, new RegExp(`--p-${v}:`), `${id} CSS should define --p-${v}`);
    }
  }

  assert.equal(getPlayerTheme('cozy-dusk').badge, 'Cozy');
  assert.equal(getPlayerTheme('high-contrast').badge, 'Accessible');
  assert.equal(getPlayerTheme('chalkboard').kicker, 'LESSON');
  assert.match(getPlayerThemeCss('high-contrast'), /:focus-visible/);

  const chalkFiles = generatePlayerFiles({
    metadata: { title: 'Chalk Talk', identifier: 'chalk_talk' },
    settings: { ...DEFAULT_SCORM_SETTINGS, theme: 'chalkboard' },
    hasCaptions: false,
  });
  assert.match(chalkFiles['index.html'], /data-theme="chalkboard"/);
  assert.match(chalkFiles['index.html'], /class="theme-kicker">LESSON<\/span>/);
  assert.match(chalkFiles['player.css'], /#f4df7a/i);
});

test('normalizeSettings validates wrapper themes and falls back safely', () => {
  assert.equal(isValidPlayerTheme('load-path'), true);
  assert.equal(isValidPlayerTheme('arcade-cabinet'), true);
  assert.equal(isValidPlayerTheme('not-a-theme'), false);

  const valid = normalizeSettings({ theme: 'arcade-cabinet' });
  assert.equal(valid.theme, 'arcade-cabinet');

  const fallback = normalizeSettings({ theme: 'unknown-theme' as never });
  assert.equal(fallback.theme, DEFAULT_PLAYER_THEME);
});

test('generatePlayerFiles embeds selected wrapper theme HTML attribute, CSS variables, and config', () => {
  const loadPathFiles = generatePlayerFiles({
    metadata: { title: 'Continuous Load Path', identifier: 'load_path_101' },
    settings: { ...DEFAULT_SCORM_SETTINGS, theme: 'load-path' },
    hasCaptions: false,
  });

  assert.match(loadPathFiles['index.html'], /data-theme="load-path"/);
  assert.match(loadPathFiles['index.html'], /class="theme-kicker">STRUCTURAL<\/span>/);
  assert.match(loadPathFiles['player.css'], /#f15a22/i);
  assert.match(loadPathFiles['config.js'], /"theme": "load-path"/);

  const arcadeFiles = generatePlayerFiles({
    metadata: { title: 'Safety Quest', identifier: 'safety_quest' },
    settings: { ...DEFAULT_SCORM_SETTINGS, theme: 'arcade-cabinet' },
    hasCaptions: false,
  });

  assert.match(arcadeFiles['index.html'], /data-theme="arcade-cabinet"/);
  assert.match(arcadeFiles['index.html'], /1UP · COIN-OP/);
  assert.match(arcadeFiles['player.css'], /#ff2a85/i);
  assert.match(arcadeFiles['player.css'], /#00f0ff/i);
});

test('Built-in demo video placeholder is web-ready H.264 MP4 and publishes cleanly with chosen theme', async () => {
  const demoMp4 = path.resolve('assets/demo/demo-walkthrough.mp4');
  const demoVtt = path.resolve('assets/demo/demo-walkthrough.vtt');

  const probe = await probeVideo(demoMp4);
  assert.equal(probe.isWebReadyMp4, true, 'Demo walkthrough MP4 must be web-ready H.264');
  assert.equal(probe.width, 1280);
  assert.equal(probe.height, 720);
  assert.ok(probe.durationSeconds >= 25 && probe.durationSeconds <= 60);

  const vttText = await fs.readFile(demoVtt, 'utf8');
  assert.ok(vttText.startsWith('WEBVTT'));
  assert.match(vttText, /So you need a SCORM package/i);
  assert.match(vttText, /completed\. YAY!/i);

  // Build an actual SCORM .zip with Load Path theme and verify theme CSS & config inside the archive
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'scorm-theme-zip-'));
  try {
    const outZip = path.join(tmpDir, 'demo-load-path.zip');
    await buildScormPackage({
      inputVideoPath: demoMp4,
      outputZipPath: outZip,
      captionsPath: demoVtt,
      metadata: { title: 'Demo Load Path', identifier: 'demo_load_path' },
      settings: { ...DEFAULT_SCORM_SETTINGS, theme: 'load-path' },
    });

    const extractDir = path.join(tmpDir, 'extracted');
    await execFileAsync('unzip', ['-q', outZip, '-d', extractDir]);

    const html = await fs.readFile(path.join(extractDir, 'index.html'), 'utf8');
    const css = await fs.readFile(path.join(extractDir, 'player.css'), 'utf8');
    const cfg = await fs.readFile(path.join(extractDir, 'config.js'), 'utf8');

    assert.match(html, /data-theme="load-path"/);
    assert.match(css, /Theme: Load Path/);
    assert.match(cfg, /"theme": "load-path"/);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
});

test('Server exposes 15 themes, zero-upload /preview/demo/* routes, and POST /api/videos/add-demo', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'scorm-demo-srv-'));
  const { port, server } = await startServer({ port: 0, defaultOutputDir: tmpDir });

  try {
    const baseUrl = `http://127.0.0.1:${port}`;

    // 1. /api/state exposes all 15 themes & demoAvailable
    const stateRes = await fetch(`${baseUrl}/api/state`);
    assert.equal(stateRes.status, 200);
    const stateJson = (await stateRes.json()) as {
      demoAvailable: boolean;
      themes: Array<{ id: string }>;
      globalSettings: { theme: string };
    };
    assert.equal(stateJson.demoAvailable, true);
    assert.equal(stateJson.themes.length, PLAYER_THEMES.length);
    assert.equal(stateJson.themes.length, 15);
    assert.equal(stateJson.globalSettings.theme, DEFAULT_PLAYER_THEME);

    // 2. Switching global theme updates /preview/demo/index.html & player.css immediately
    const patchRes = await fetch(`${baseUrl}/api/settings`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ globalSettings: { theme: 'load-path' } }),
    });
    assert.equal(patchRes.status, 200);

    const demoHtml = await (await fetch(`${baseUrl}/preview/demo/index.html`)).text();
    assert.match(demoHtml, /data-theme="load-path"/);

    const demoCss = await (await fetch(`${baseUrl}/preview/demo/player.css`)).text();
    assert.match(demoCss, /Theme: Load Path/);

    // 3. Query param override works for instant theme previewing
    const arcadeCss = await (await fetch(`${baseUrl}/preview/demo/player.css?theme=arcade-cabinet`)).text();
    assert.match(arcadeCss, /Theme: Arcade Cabinet/);

    // 4. Demo video streams with 206 Partial Content & captions serve as text/vtt
    const rangeRes = await fetch(`${baseUrl}/preview/demo/media/video.mp4`, {
      headers: { Range: 'bytes=0-511' },
    });
    assert.equal(rangeRes.status, 206);
    assert.equal((await rangeRes.arrayBuffer()).byteLength, 512);

    const vttRes = await fetch(`${baseUrl}/preview/demo/media/captions.vtt`);
    assert.equal(vttRes.status, 200);
    assert.match(await vttRes.text(), /^WEBVTT/);

    // 5. POST /api/videos/add-demo queues demo item cleanly
    const addRes = await fetch(`${baseUrl}/api/videos/add-demo`, { method: 'POST' });
    assert.equal(addRes.status, 200);
    const addJson = (await addRes.json()) as { state: { items: Array<{ title: string }> } };
    assert.equal(addJson.state.items.length, 1);
    assert.match(addJson.state.items[0].title, /Demo Walkthrough/);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
});
