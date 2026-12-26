import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { buildScormPackage } from '../src/core/packager.ts';
import { detectH264Encoder, probeVideo } from '../src/core/transcoder.ts';
import { DEFAULT_SCORM_SETTINGS } from '../src/core/types.ts';
import { startServer } from '../src/server/index.ts';

const execFileAsync = promisify(execFile);

test('End-to-end packaging: passthrough MP4, odd-dimension MOV transcoding, captions, and HTTP Range server', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'scorm-e2e-'));

  try {
    const encoder = await detectH264Encoder();

    // 1. Generate a web-ready 2-second H.264 + AAC MP4
    const sampleMp4 = path.join(tmpDir, 'orientation_intro.mp4');
    await execFileAsync('ffmpeg', [
      '-y',
      '-f', 'lavfi', '-i', 'testsrc=duration=2:size=640x360:rate=24',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
      '-c:v', encoder,
      '-pix_fmt', 'yuv420p',
      '-c:a', 'aac',
      '-movflags', '+faststart',
      sampleMp4,
    ]);

    // 2. Generate a non-MP4 (.mov) with ODD dimensions (641x361) and QuickTime qtrle video codec + SRT captions
    const sampleMov = path.join(tmpDir, 'screen_recording.mov');
    await execFileAsync('ffmpeg', [
      '-y',
      '-f', 'lavfi', '-i', 'color=c=navy:s=641x361:d=2:r=15',
      '-c:v', 'qtrle',
      sampleMov,
    ]);

    const sampleSrt = path.join(tmpDir, 'screen_recording.srt');
    await fs.writeFile(
      sampleSrt,
      '1\n00:00:00,100 --> 00:00:01,800\nCompliance overview caption.\n',
      'utf8'
    );

    // 3. Test passthrough build on sampleMp4
    const outZip1 = path.join(tmpDir, 'out', 'orientation.zip');
    const res1 = await buildScormPackage({
      inputVideoPath: sampleMp4,
      outputZipPath: outZip1,
      metadata: { title: 'Orientation Intro', identifier: 'orientation_intro' },
      settings: {
        ...DEFAULT_SCORM_SETTINGS,
        completionPercentage: 85,
        scrubMode: 'none',
      },
    });

    assert.equal(res1.transcoded, false, 'Web-ready MP4 should use fast passthrough');
    assert.ok(res1.zipSizeBytes > 1000);

    // Verify root imsmanifest.xml in zip
    const { stdout: zipList1 } = await execFileAsync('unzip', ['-l', outZip1]);
    assert.match(zipList1, /\bimsmanifest\.xml\b/);
    assert.match(zipList1, /\bindex\.html\b/);
    assert.match(zipList1, /\bmedia\/video\.mp4\b/);

    // 4. Test FFmpeg transcode build on odd-dimension .mov + .srt captions
    const outZip2 = path.join(tmpDir, 'out', 'screen-rec.zip');
    const res2 = await buildScormPackage({
      inputVideoPath: sampleMov,
      outputZipPath: outZip2,
      captionsPath: sampleSrt,
      metadata: { title: 'Screen Recording Course', identifier: 'screen_rec' },
      settings: {
        ...DEFAULT_SCORM_SETTINGS,
        completionPercentage: 95,
        scrubMode: 'viewed',
        compression: '480p',
      },
    });

    assert.equal(res2.transcoded, true, 'Non-MP4 .mov must be transcoded to H.264 MP4');

    const extractDir = path.join(tmpDir, 'extracted');
    await execFileAsync('unzip', ['-q', outZip2, '-d', extractDir]);

    const transcodedProbe = await probeVideo(path.join(extractDir, 'media', 'video.mp4'));
    assert.equal(transcodedProbe.videoCodec, 'h264');
    assert.equal(transcodedProbe.width % 2, 0, 'Transcoded width must be divisible by 2');
    assert.equal(transcodedProbe.height % 2, 0, 'Transcoded height must be divisible by 2');
    assert.equal(transcodedProbe.isWebReadyMp4, true);

    const extractedVtt = await fs.readFile(path.join(extractDir, 'media', 'captions.vtt'), 'utf8');
    assert.ok(extractedVtt.startsWith('WEBVTT'));

    const extractedConfig = await fs.readFile(path.join(extractDir, 'config.js'), 'utf8');
    assert.match(extractedConfig, /"completionPercentage": 95/);
    assert.match(extractedConfig, /"scrubMode": "viewed"/);

    // 5. Test Local HTTP Server API & Byte-Range Preview Streaming
    const srvOutDir = path.join(tmpDir, 'srv-out');
    const { port, server } = await startServer({ port: 0, defaultOutputDir: srvOutDir });

    try {
      const baseUrl = `http://127.0.0.1:${port}`;
      const scanRes = await fetch(`${baseUrl}/api/videos/scan-path`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetPath: tmpDir }),
      });
      assert.equal(scanRes.status, 200);
      const scanJson = (await scanRes.json()) as {
        addedCount: number;
        state: { items: Array<{ id: string; captionsName?: string }> };
      };
      assert.equal(scanJson.addedCount, 2);

      // Verify automatic .srt pairing on folder scan
      const movItem = scanJson.state.items.find((it) => it.captionsName === 'screen_recording.srt');
      assert.ok(movItem, 'Folder scan should auto-pair matching .srt file');

      // Verify 206 Partial Content Range streaming for preview player
      const firstId = scanJson.state.items[0].id;
      const rangeRes = await fetch(`${baseUrl}/preview/${firstId}/media/video.mp4`, {
        headers: { Range: 'bytes=0-255' },
      });
      assert.equal(rangeRes.status, 206);
      assert.match(rangeRes.headers.get('content-range') ?? '', /^bytes 0-255\//);
      const buf = await rangeRes.arrayBuffer();
      assert.equal(buf.byteLength, 256);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
});
