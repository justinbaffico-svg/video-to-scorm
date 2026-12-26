import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateWatchedSeconds,
  filenameToTitle,
  hasReachedCompletion,
  mergeWatchedIntervals,
  normalizeSettings,
  parseWatchedRanges,
  serializeWatchedRanges,
  srtToVtt,
  type TimeRangeTuple,
} from '../src/core/utils.ts';

test('unique watched intervals ignore skipped gaps when scrubbing freely', () => {
  // Learner watches 0->10s, skips ahead to 80s, watches 80->100s on a 100s video
  const ranges: TimeRangeTuple[] = [
    [0.2, 5.0],
    [5.0, 10.0],
    [80.0, 100.0],
  ];
  const watched = calculateWatchedSeconds(ranges, 100);
  // 0.2 snaps to 0, so [0, 10] + [80, 100] = 30s (30%), NOT 100%!
  assert.equal(watched, 30);
  assert.equal(hasReachedCompletion(watched, 100, 80), false);
  assert.equal(hasReachedCompletion(watched, 100, 30), true);
});

test('100% completion handles sub-second HTML5 video end-of-stream rounding', () => {
  // Watched from 0.25s to 59.7s of a 60.0s video
  const watched = calculateWatchedSeconds([[0.25, 59.7]], 60);
  assert.equal(hasReachedCompletion(watched, 60, 100), true);

  // Missing 5 seconds at the end should NOT pass 100%
  const partial = calculateWatchedSeconds([[0, 55]], 60);
  assert.equal(hasReachedCompletion(partial, 60, 100), false);
});

test('serializeWatchedRanges never exceeds SCORM 1.2 4096-char suspend_data limit', () => {
  const fragmented: TimeRangeTuple[] = [];
  for (let i = 0; i < 900; i++) {
    const start = i * 4;
    fragmented.push([start + 1.23, start + 2.67]);
  }
  const encoded = serializeWatchedRanges(fragmented, 4000, 3200);
  assert.ok(encoded.length <= 3200, `Expected <= 3200 chars, got ${encoded.length}`);

  const roundTrip = parseWatchedRanges(encoded);
  assert.ok(roundTrip.length > 0);
  const merged = mergeWatchedIntervals(roundTrip, 4000);
  assert.ok(merged.length > 0);
});

test('srtToVtt converts SubRip comma timestamps to WebVTT format', () => {
  const srt = `1\r\n00:00:01,250 --> 00:00:04,500\r\nWelcome to safety training.\r\n`;
  const vtt = srtToVtt(srt);
  assert.ok(vtt.startsWith('WEBVTT\n\n'));
  assert.match(vtt, /00:00:01\.250 --> 00:00:04\.500/);
});

test('filenameToTitle and normalizeSettings sanitize inputs cleanly', () => {
  assert.equal(filenameToTitle('/tmp/01_fire-safety_basics.mp4'), '01 Fire Safety Basics');
  const s = normalizeSettings({ completionPercentage: 150, scrubMode: 'invalid' as never });
  assert.equal(s.completionPercentage, 100);
  assert.equal(s.scrubMode, 'viewed');
});
