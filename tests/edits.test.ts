import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import {
  cropToPixels,
  editedDuration,
  hasEdits,
  keepSegments,
  normalizeEdits,
  parseTimecode,
  parseTimeRange,
  remapVtt,
  suggestFromSilences,
} from '../src/core/edits.ts';
import { buildScormPackage } from '../src/core/packager.ts';
import { analyzeAudio, detectH264Encoder, probeVideo } from '../src/core/transcoder.ts';
import { DEFAULT_SCORM_SETTINGS } from '../src/core/types.ts';

const execFileAsync = promisify(execFile);

test('normalizeEdits clamps times, merges cuts and drops no-op edits', () => {
  const e = normalizeEdits(
    {
      trimStart: -5,
      trimEnd: 200,
      cuts: [
        { start: 30, end: 40 },
        { start: 35, end: 50 },
        { start: 70, end: 70.05 }, // too short
        { start: 95, end: 130 }, // runs past the end
      ],
      crop: { x: 0, y: 0, width: 1, height: 1 }, // full frame
    },
    100
  );
  assert.equal(e.trimStart, 0);
  assert.equal(e.trimEnd, null);
  assert.deepEqual(e.cuts, [
    { start: 30, end: 50 },
    { start: 95, end: 100 },
  ]);
  assert.equal(e.crop, null);
  assert.equal(hasEdits(normalizeEdits({}, 100)), false);
});

test('normalizeEdits drops an end before the start and keeps a real crop', () => {
  const e = normalizeEdits({ trimStart: 50, trimEnd: 20, crop: { x: 0.9, y: 0, width: 0.5, height: 1 } }, 100);
  assert.equal(e.trimStart, 50);
  assert.equal(e.trimEnd, null);
  assert.ok(e.crop);
  assert.ok(e.crop!.x + e.crop!.width <= 1.0001, 'crop stays inside the frame');
});

test('keepSegments and editedDuration remove head, tail and cuts', () => {
  const edits = normalizeEdits({ trimStart: 10, trimEnd: 90, cuts: [{ start: 20, end: 30 }, { start: 50, end: 60 }] }, 100);
  assert.deepEqual(keepSegments(edits, 100), [
    { start: 10, end: 20 },
    { start: 30, end: 50 },
    { start: 60, end: 90 },
  ]);
  assert.equal(editedDuration(edits, 100), 60);
});

test('remapVtt shifts cues, clips cues across cuts and drops removed ones', () => {
  const vtt = [
    'WEBVTT',
    '',
    '1',
    '00:00:05.000 --> 00:00:08.000',
    'In the trimmed head',
    '',
    '2',
    '00:00:12.000 --> 00:00:14.000',
    'Kept',
    '',
    '3',
    '00:00:18.000 --> 00:00:33.000 line:90%',
    'Spans the cut',
    '',
  ].join('\n');
  const segs = keepSegments(normalizeEdits({ trimStart: 10, cuts: [{ start: 20, end: 30 }] }, 100), 100);
  const out = remapVtt(vtt, segs);
  assert.doesNotMatch(out, /trimmed head/);
  assert.match(out, /00:00:02\.000 --> 00:00:04\.000\nKept/);
  // 18-20 maps to 8-10 and 30-33 maps to 10-13; the two pieces touch, so they join into one cue
  assert.match(out, /00:00:08\.000 --> 00:00:13\.000 line:90%\nSpans the cut/);
});

test('suggestFromSilences trims only the dead air at the front and back', () => {
  const s = suggestFromSilences(
    [
      { start: 0, end: 8 },
      { start: 48, end: 68 }, // middle pause: left alone
      { start: 108, end: 120 },
    ],
    120,
    { padSeconds: 0.5 }
  );
  assert.equal(s.trimStart, 7.5);
  assert.equal(s.trimEnd, 108.5);
  assert.deepEqual(suggestFromSilences([{ start: 40, end: 50 }], 120), { trimStart: 0, trimEnd: null });
});

test('cropToPixels returns even sizes inside the frame', () => {
  const c = cropToPixels({ x: 0.1, y: 0.05, width: 0.7915, height: 0.9 }, 1920, 1080);
  for (const v of [c.w, c.h, c.x, c.y]) assert.equal(v % 2, 0);
  assert.ok(c.x + c.w <= 1920 && c.y + c.h <= 1080);
});

test('parseTimecode and parseTimeRange read CLI times', () => {
  assert.equal(parseTimecode('90'), 90);
  assert.equal(parseTimecode('1:30.5'), 90.5);
  assert.equal(parseTimecode('1:02:03'), 3723);
  assert.equal(parseTimecode('1:3x'), null);
  assert.deepEqual(parseTimeRange('12:00-14:30'), { start: 720, end: 870 });
  assert.equal(parseTimeRange('5-2'), null);
});

test('End-to-end: dead air detection, then a trimmed, cut, cropped, slide-optimized package', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'scorm-edits-'));
  try {
    const encoder = await detectH264Encoder();
    // 12 s at 30 fps: silence 0-2 s, tone 2-5 s, silence 5-7 s, tone 7-10 s, silence 10-12 s
    const src = path.join(tmpDir, 'webinar.mp4');
    await execFileAsync('ffmpeg', [
      '-y', '-hide_banner', '-loglevel', 'error',
      '-f', 'lavfi', '-i', 'testsrc=duration=12:size=640x360:rate=30',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=12:sample_rate=48000',
      '-af', "volume='if(between(t,2,5)+between(t,7,10),1,0)':eval=frame",
      '-c:v', encoder, '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-movflags', '+faststart', src,
    ]);
    const captions = path.join(tmpDir, 'webinar.vtt');
    await fs.writeFile(captions, 'WEBVTT\n\n00:00:08.000 --> 00:00:09.000\nSecond part\n', 'utf8');

    const probe = await probeVideo(src);
    const audio = await analyzeAudio(src, probe.durationSeconds);
    assert.equal(audio.hasAudio, true);
    assert.ok(Math.abs(audio.suggestedTrimStart - 1.25) < 0.15, `start ${audio.suggestedTrimStart}`);
    assert.ok(audio.suggestedTrimEnd !== null && Math.abs(audio.suggestedTrimEnd - 10.75) < 0.15, `end ${audio.suggestedTrimEnd}`);
    assert.ok(audio.peaks.length > 0 && Math.max(...audio.peaks) > 0.5);

    const zip = path.join(tmpDir, 'out', 'webinar.zip');
    const mp4 = path.join(tmpDir, 'out', 'webinar.mp4');
    const result = await buildScormPackage({
      inputVideoPath: src,
      outputZipPath: zip,
      captionsPath: captions,
      metadata: { title: 'Webinar', identifier: 'webinar' },
      settings: { ...DEFAULT_SCORM_SETTINGS, optimizeForSlides: true },
      edits: {
        trimStart: audio.suggestedTrimStart,
        trimEnd: audio.suggestedTrimEnd,
        cuts: [{ start: 5.5, end: 6.5 }],
        crop: { x: 0, y: 0, width: 0.5, height: 1 },
      },
      saveVideoPath: mp4,
    });

    // 1.25 -> 10.75 is 9.5 s, minus the 1 s cut
    assert.ok(Math.abs((result.metadata.durationSeconds ?? 0) - 8.5) < 0.05);
    assert.equal(result.savedVideoPath, mp4);

    const out = await probeVideo(mp4);
    assert.equal(out.width, 320, 'cropped to the left half');
    assert.equal(out.height, 360);
    assert.equal(out.frameRate, 15, 'slide mode reduces the frame rate');
    assert.ok(Math.abs(out.durationSeconds - 8.5) < 0.15, `duration ${out.durationSeconds}`);

    const extractDir = path.join(tmpDir, 'x');
    await execFileAsync('unzip', ['-q', zip, '-d', extractDir]);
    const vtt = await fs.readFile(path.join(extractDir, 'media', 'captions.vtt'), 'utf8');
    // 8 s in the source, minus the trimmed head and the 1 s cut
    const cueStart = 8 - audio.suggestedTrimStart - 1;
    const m = /(\d\d):(\d\d):(\d\d\.\d{3}) --> /.exec(vtt);
    assert.ok(m, 'caption cue kept');
    const got = Number(m![1]) * 3600 + Number(m![2]) * 60 + Number(m![3]);
    assert.ok(Math.abs(got - cueStart) < 0.002, `cue at ${got}, expected ${cueStart}`);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
});
