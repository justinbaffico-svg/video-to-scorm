import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { detectH264Encoder } from '../src/core/transcoder.ts';
import { startServer } from '../src/server/index.ts';

const execFileAsync = promisify(execFile);

test('Output folder: a file path is refused, and a build into a bad folder fails the videos, not the server', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'scorm-outdir-'));
  const { port, server } = await startServer({ port: 0, defaultOutputDir: path.join(tmpDir, 'out') });
  const base = `http://127.0.0.1:${port}`;
  const json = (url: string, method: string, body?: unknown) =>
    fetch(base + url, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });

  try {
    const encoder = await detectH264Encoder();
    const videoDir = path.join(tmpDir, 'videos');
    await fs.mkdir(videoDir);
    await execFileAsync('ffmpeg', [
      '-y', '-hide_banner', '-loglevel', 'error',
      '-f', 'lavfi', '-i', 'testsrc=duration=1:size=320x180:rate=15',
      '-c:v', encoder, '-pix_fmt', 'yuv420p', path.join(videoDir, 'clip.mp4'),
    ]);
    const aFile = path.join(videoDir, 'clip.mp4');

    // 1. Pasting a file path as the output folder is refused and changes nothing
    const before = (await (await json('/api/state', 'GET')).json()) as { outputDir: string };
    const bad = await json('/api/settings', 'PATCH', { outputDir: aFile });
    assert.equal(bad.status, 400);
    assert.match(((await bad.json()) as { error: string }).error, /is a file, not a folder/);
    const after = (await (await json('/api/state', 'GET')).json()) as { outputDir: string };
    assert.equal(after.outputDir, before.outputDir);

    // 2. The folder turns into a file after it was chosen: the build fails cleanly
    const target = path.join(tmpDir, 'target');
    assert.equal((await json('/api/settings', 'PATCH', { outputDir: target })).status, 200);
    await fs.rm(target, { recursive: true, force: true });
    await fs.writeFile(target, 'not a folder');

    await json('/api/videos/scan-path', 'POST', { targetPath: videoDir });
    assert.equal((await json('/api/build', 'POST', {})).status, 202);

    let state: { isBatchRunning: boolean; items: Array<{ status: string; errorMessage?: string }> } | null = null;
    for (let i = 0; i < 50; i++) {
      await new Promise((r) => setTimeout(r, 100));
      state = (await (await json('/api/state', 'GET')).json()) as typeof state;
      if (state && !state.isBatchRunning && state.items.every((it) => it.status === 'error' || it.status === 'done')) break;
    }
    assert.ok(state, 'server still answers');
    assert.equal(state!.isBatchRunning, false);
    assert.equal(state!.items[0].status, 'error');
    assert.match(state!.items[0].errorMessage ?? '', /is a file, not a folder/);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
});
