import path from 'node:path';
import { isValidPlayerTheme } from './themes.ts';
import {
  DEFAULT_SCORM_SETTINGS,
  type CompletionVerb,
  type CompressionPreset,
  type ScormSettings,
  type ScormVersion,
  type ScrubMode,
} from './types.ts';

/**
 * Derive a clean human-readable course title from a video filename.
 */
export function filenameToTitle(filePathOrName: string): string {
  const ext = path.extname(filePathOrName);
  const base = path.basename(filePathOrName, ext);
  const cleaned = base
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'Video Training Course';
  return cleaned.replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
}

/**
 * Create a filesystem-safe slug for zip output names.
 */
export function slugify(input: string): string {
  const slug = input
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'video-course';
}

/**
 * Create a strict XML ID / NCName compliant identifier for imsmanifest.xml.
 * Cornerstone OnDemand and SCORM XSD schemas require identifiers to start with a letter
 * and contain only ASCII letters, digits, underscores, hyphens, or periods.
 */
export function makeManifestIdentifier(input: string, prefix = 'course'): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z]/g, '') || 'course';
  const body = slugify(input).replace(/-/g, '_').slice(0, 64);
  return `${cleanPrefix}_${body}`;
}

/**
 * Escape text for safe inclusion in XML elements and attributes.
 */
export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Format seconds into ISO 8601 duration (PT#H#M#S) for SCORM metadata & SCORM 2004.
 */
export function formatIso8601Duration(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds || 0));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  let result = 'PT';
  if (hours > 0) result += `${hours}H`;
  if (minutes > 0) result += `${minutes}M`;
  result += `${seconds}S`;
  return result;
}

/**
 * Format seconds into HH:MM:SS or MM:SS for UI display.
 */
export function formatDurationHuman(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds || 0));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

/**
 * Convert SubRip (.srt) subtitle text into WebVTT (.vtt) format for HTML5 <track>.
 */
export function srtToVtt(input: string): string {
  const normalized = input.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (normalized.startsWith('WEBVTT')) {
    return normalized + '\n';
  }
  // Convert SRT timestamp commas (00:01:12,340 --> 00:01:15,000) to WebVTT dots
  const body = normalized.replace(
    /(\d{2}:\d{2}:\d{2}),(\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2}),(\d{3})/g,
    '$1.$2 --> $3.$4'
  );
  return `WEBVTT\n\n${body}\n`;
}

const VALID_SCRUB_MODES = new Set<ScrubMode>(['none', 'viewed', 'free']);
const VALID_SCORM_VERSIONS = new Set<ScormVersion>(['1.2', '2004-3rd', '2004-4th']);
const VALID_COMPRESSIONS = new Set<CompressionPreset>(['none', '1080p', '720p', '480p']);
const VALID_VERBS = new Set<CompletionVerb>(['completed', 'passed']);

/**
 * Sanitize and merge partial settings against defaults.
 */
export function normalizeSettings(partial?: Partial<ScormSettings>): ScormSettings {
  const merged = { ...DEFAULT_SCORM_SETTINGS, ...partial };
  const rawPct = Number(merged.completionPercentage);
  const completionPercentage = Number.isFinite(rawPct)
    ? Math.min(100, Math.max(1, Math.round(rawPct)))
    : DEFAULT_SCORM_SETTINGS.completionPercentage;

  return {
    theme: isValidPlayerTheme(merged.theme) ? merged.theme : DEFAULT_SCORM_SETTINGS.theme,
    completionPercentage,
    scrubMode: VALID_SCRUB_MODES.has(merged.scrubMode) ? merged.scrubMode : DEFAULT_SCORM_SETTINGS.scrubMode,
    scormVersion: VALID_SCORM_VERSIONS.has(merged.scormVersion)
      ? merged.scormVersion
      : DEFAULT_SCORM_SETTINGS.scormVersion,
    compression: VALID_COMPRESSIONS.has(merged.compression)
      ? merged.compression
      : DEFAULT_SCORM_SETTINGS.compression,
    resumePlayback: Boolean(merged.resumePlayback),
    unlockScrubOnComplete: Boolean(merged.unlockScrubOnComplete),
    allowPlaybackSpeed: Boolean(merged.allowPlaybackSpeed),
    autoplay: Boolean(merged.autoplay),
    completionVerb: VALID_VERBS.has(merged.completionVerb)
      ? merged.completionVerb
      : DEFAULT_SCORM_SETTINGS.completionVerb,
    reportScore: Boolean(merged.reportScore),
    showExitButton: Boolean(merged.showExitButton),
    optimizeForSlides: Boolean(merged.optimizeForSlides),
  };
}

export type TimeRangeTuple = [number, number];

/**
 * Merge overlapping or nearly-adjacent watched intervals (within mergeToleranceSec).
 * Also snaps tiny initial gaps (< 1.0s from 0) to 0 so normal playback from the start
 * reaches 100% cleanly without missing 0.1s before the first timeupdate event.
 */
export function mergeWatchedIntervals(
  ranges: TimeRangeTuple[],
  duration = Infinity,
  mergeToleranceSec = 1.0
): TimeRangeTuple[] {
  const valid: TimeRangeTuple[] = [];
  const maxEnd = Number.isFinite(duration) && duration > 0 ? duration : Infinity;

  for (const [rawStart, rawEnd] of ranges) {
    if (!Number.isFinite(rawStart) || !Number.isFinite(rawEnd)) continue;
    let s = Math.max(0, Math.min(rawStart, maxEnd));
    let e = Math.max(0, Math.min(rawEnd, maxEnd));
    if (e < s) [s, e] = [e, s];
    if (e - s < 0.01) continue;
    if (s <= 1.0) s = 0;
    valid.push([s, e]);
  }

  if (valid.length === 0) return [];
  valid.sort((a, b) => a[0] - b[0]);

  const merged: TimeRangeTuple[] = [valid[0]];
  for (let i = 1; i < valid.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = valid[i];
    if (curr[0] <= prev[1] + mergeToleranceSec) {
      prev[1] = Math.max(prev[1], curr[1]);
    } else {
      merged.push([curr[0], curr[1]]);
    }
  }
  return merged;
}

/**
 * Calculate total unique seconds watched across merged intervals.
 */
export function calculateWatchedSeconds(ranges: TimeRangeTuple[], duration = Infinity): number {
  const merged = mergeWatchedIntervals(ranges, duration);
  let total = 0;
  for (const [s, e] of merged) {
    total += Math.max(0, e - s);
  }
  return Number.isFinite(duration) && duration > 0 ? Math.min(duration, total) : total;
}

/**
 * Check if watched percentage satisfies completionPercentage (handling 100% end-of-video tolerance).
 */
export function hasReachedCompletion(
  watchedSeconds: number,
  durationSeconds: number,
  completionPercentage: number
): boolean {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return false;
  const pct = (watchedSeconds / durationSeconds) * 100;
  if (completionPercentage >= 100) {
    // HTML5 video duration / last frame reporting can differ by up to ~0.75s across browsers
    return pct >= 99.5 || durationSeconds - watchedSeconds <= 1.0;
  }
  return pct + 0.05 >= completionPercentage;
}

/**
 * Compactly serialize watched intervals to stay well below SCORM 1.2's 4096-char suspend_data limit.
 * If many disjoint intervals exist, progressively widens merge tolerance until serialized length <= maxChars.
 */
export function serializeWatchedRanges(
  ranges: TimeRangeTuple[],
  duration = Infinity,
  maxChars = 3200
): string {
  let tolerance = 1.0;
  let current = mergeWatchedIntervals(ranges, duration, tolerance);

  const encode = (list: TimeRangeTuple[]) =>
    list.map(([s, e]) => `${Math.round(s * 10) / 10}-${Math.round(e * 10) / 10}`).join(',');

  let encoded = encode(current);
  while (encoded.length > maxChars && current.length > 1) {
    tolerance *= 2;
    current = mergeWatchedIntervals(current, duration, tolerance);
    encoded = encode(current);
  }
  return encoded;
}

/**
 * Parse compact watched range string ("0-45.2,90-120.5") back into tuple array.
 */
export function parseWatchedRanges(serialized: string): TimeRangeTuple[] {
  if (!serialized || typeof serialized !== 'string') return [];
  const result: TimeRangeTuple[] = [];
  for (const part of serialized.split(',')) {
    const [a, b] = part.split('-');
    const s = Number(a);
    const e = Number(b);
    if (Number.isFinite(s) && Number.isFinite(e) && e > s) {
      result.push([s, e]);
    }
  }
  return result;
}
