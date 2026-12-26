import { EMPTY_VIDEO_EDITS, type CropRect, type TimeRange, type VideoEdits } from './types.ts';

/** Cuts shorter than this are ignored (they would only cause a visible stutter). */
const MIN_CUT_SECONDS = 0.1;
/** A crop that keeps at least this much of each side is treated as "no crop". */
const FULL_FRAME_TOLERANCE = 0.002;
/** Smallest crop allowed, as a fraction of each side. */
const MIN_CROP_FRACTION = 0.05;
/** The packaged video must keep at least this many seconds. */
export const MIN_OUTPUT_SECONDS = 1;

const round3 = (n: number) => Math.round(n * 1000) / 1000;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

function finite(n: unknown, fallback: number): number {
  const v = Number(n);
  return Number.isFinite(v) ? v : fallback;
}

function normalizeCrop(raw: unknown): CropRect | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<CropRect>;
  let x = clamp(finite(r.x, 0), 0, 1);
  let y = clamp(finite(r.y, 0), 0, 1);
  let width = clamp(finite(r.width, 1), 0, 1);
  let height = clamp(finite(r.height, 1), 0, 1);
  width = Math.max(MIN_CROP_FRACTION, Math.min(width, 1 - x));
  height = Math.max(MIN_CROP_FRACTION, Math.min(height, 1 - y));
  // If the minimum size pushed the box past the edge, slide it back in.
  x = Math.min(x, 1 - width);
  y = Math.min(y, 1 - height);
  const isFull =
    x <= FULL_FRAME_TOLERANCE &&
    y <= FULL_FRAME_TOLERANCE &&
    x + width >= 1 - FULL_FRAME_TOLERANCE &&
    y + height >= 1 - FULL_FRAME_TOLERANCE;
  if (isFull) return null;
  const r4 = (n: number) => Math.round(n * 10000) / 10000;
  return { x: r4(x), y: r4(y), width: r4(width), height: r4(height) };
}

/**
 * Merge overlapping or touching ranges and drop tiny ones. Input need not be sorted.
 */
export function mergeRanges(ranges: TimeRange[], minLength = MIN_CUT_SECONDS): TimeRange[] {
  const valid = ranges
    .map((r) => ({ start: Math.min(r.start, r.end), end: Math.max(r.start, r.end) }))
    .filter((r) => Number.isFinite(r.start) && Number.isFinite(r.end) && r.end - r.start >= minLength)
    .sort((a, b) => a.start - b.start);
  const out: TimeRange[] = [];
  for (const r of valid) {
    const prev = out[out.length - 1];
    if (prev && r.start <= prev.end) prev.end = Math.max(prev.end, r.end);
    else out.push({ ...r });
  }
  return out;
}

/**
 * Clean up edits from the UI, CLI or API against the source duration: clamp times, merge cuts,
 * drop cuts outside the kept range, and treat a full-frame crop or a to-the-end trim as none.
 */
export function normalizeEdits(raw: Partial<VideoEdits> | null | undefined, durationSeconds: number): VideoEdits {
  if (!raw || typeof raw !== 'object') return { ...EMPTY_VIDEO_EDITS, cuts: [] };
  const duration = durationSeconds > 0 ? durationSeconds : Infinity;

  let trimStart = clamp(finite(raw.trimStart, 0), 0, Number.isFinite(duration) ? duration : Number.MAX_VALUE);
  let trimEnd: number | null = raw.trimEnd == null ? null : finite(raw.trimEnd, NaN);
  if (trimEnd !== null && (!Number.isFinite(trimEnd) || trimEnd >= duration - 0.05)) trimEnd = null;
  if (trimEnd !== null && trimEnd <= trimStart) {
    // Inverted or empty range: keep the start, drop the end.
    trimEnd = null;
  }
  if (trimStart < 0.05) trimStart = 0;

  const end = trimEnd ?? duration;
  const cuts = mergeRanges(
    (Array.isArray(raw.cuts) ? raw.cuts : [])
      .map((c) => ({ start: finite(c?.start, NaN), end: finite(c?.end, NaN) }))
      .map((c) => ({ start: Math.max(trimStart, c.start), end: Math.min(end, c.end) }))
  ).map((c) => ({ start: round3(c.start), end: round3(c.end) }));

  return {
    trimStart: round3(trimStart),
    trimEnd: trimEnd === null ? null : round3(trimEnd),
    cuts,
    crop: normalizeCrop(raw.crop),
  };
}

export function hasTimeEdits(edits: VideoEdits | null | undefined): boolean {
  return Boolean(edits && (edits.trimStart > 0 || edits.trimEnd !== null || edits.cuts.length > 0));
}

export function hasEdits(edits: VideoEdits | null | undefined): boolean {
  return Boolean(edits && (hasTimeEdits(edits) || edits.crop));
}

/**
 * The parts of the source that end up in the package, in order (source seconds).
 */
export function keepSegments(edits: VideoEdits, durationSeconds: number): TimeRange[] {
  const start = edits.trimStart;
  const end = edits.trimEnd ?? durationSeconds;
  const segments: TimeRange[] = [];
  let cursor = start;
  for (const cut of edits.cuts) {
    if (cut.start > cursor) segments.push({ start: cursor, end: Math.min(cut.start, end) });
    cursor = Math.max(cursor, cut.end);
    if (cursor >= end) break;
  }
  if (cursor < end) segments.push({ start: cursor, end });
  return segments.filter((s) => s.end - s.start > 0.001);
}

export function editedDuration(edits: VideoEdits, durationSeconds: number): number {
  return keepSegments(edits, durationSeconds).reduce((sum, s) => sum + (s.end - s.start), 0);
}

/**
 * Convert a fractional crop to even pixel values for FFmpeg (H.264 4:2:0 needs even sizes).
 */
export function cropToPixels(crop: CropRect, frameWidth: number, frameHeight: number) {
  const even = (n: number) => Math.max(2, Math.floor(n / 2) * 2);
  const w = even(crop.width * frameWidth);
  const h = even(crop.height * frameHeight);
  const x = Math.min(frameWidth - w, Math.max(0, Math.round(crop.x * frameWidth)));
  const y = Math.min(frameHeight - h, Math.max(0, Math.round(crop.y * frameHeight)));
  return { w, h, x: x - (x % 2), y: y - (y % 2) };
}

// ---------------------------------------------------------------------------
// Captions
// ---------------------------------------------------------------------------
const VTT_TIME = /(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})/;

function parseVttTime(s: string): number | null {
  const m = VTT_TIME.exec(s.trim());
  if (!m) return null;
  const h = Number(m[1] || 0);
  const min = Number(m[2]);
  const sec = Number(m[3]);
  const ms = Number(m[4].padEnd(3, '0'));
  return h * 3600 + min * 60 + sec + ms / 1000;
}

export function formatVttTime(totalSeconds: number): string {
  const totalMs = Math.max(0, Math.round(totalSeconds * 1000));
  const h = Math.floor(totalMs / 3_600_000);
  const m = Math.floor((totalMs % 3_600_000) / 60_000);
  const s = Math.floor((totalMs % 60_000) / 1000);
  const ms = totalMs % 1000;
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${p(h)}:${p(m)}:${p(s)}.${p(ms, 3)}`;
}

/**
 * Shift WebVTT cue times so they line up with the edited video. Cues inside removed parts are
 * dropped; a cue that spans a cut keeps only its kept parts (joined back into one cue when the
 * parts touch in the output).
 */
export function remapVtt(vtt: string, segments: TimeRange[]): string {
  const blocks = vtt.replace(/\r\n?/g, '\n').split(/\n{2,}/);
  const out: string[] = [];

  // Output offset of each segment start
  const offsets: number[] = [];
  let acc = 0;
  for (const seg of segments) {
    offsets.push(acc);
    acc += seg.end - seg.start;
  }

  for (const block of blocks) {
    const lines = block.replace(/\n+$/, '').split('\n');
    const timingIdx = lines.findIndex((l) => l.includes('-->'));
    if (timingIdx === -1) {
      // Header, NOTE, STYLE or REGION blocks pass through unchanged
      if (block.trim()) out.push(block);
      continue;
    }
    const [lhs, rhsWithSettings] = lines[timingIdx].split('-->');
    const rhsParts = rhsWithSettings.trim().split(/\s+/);
    const cueStart = parseVttTime(lhs);
    const cueEnd = parseVttTime(rhsParts[0]);
    if (cueStart === null || cueEnd === null) continue;
    const settings = rhsParts.slice(1).join(' ');

    // Collect the kept pieces of this cue in output time
    const pieces: TimeRange[] = [];
    segments.forEach((seg, i) => {
      const s = Math.max(cueStart, seg.start);
      const e = Math.min(cueEnd, seg.end);
      if (e - s > 0.05) {
        const os = offsets[i] + (s - seg.start);
        const oe = offsets[i] + (e - seg.start);
        const prev = pieces[pieces.length - 1];
        if (prev && Math.abs(prev.end - os) < 0.01) prev.end = oe;
        else pieces.push({ start: os, end: oe });
      }
    });

    const id = lines.slice(0, timingIdx);
    const text = lines.slice(timingIdx + 1);
    pieces.forEach((p, i) => {
      const idLines = i === 0 ? id : id.map((l) => `${l}-${i + 1}`);
      const timing = `${formatVttTime(p.start)} --> ${formatVttTime(p.end)}${settings ? ' ' + settings : ''}`;
      out.push([...idLines, timing, ...text].join('\n'));
    });
  }

  return out.join('\n\n') + '\n';
}

// ---------------------------------------------------------------------------
// Dead air
// ---------------------------------------------------------------------------
export interface DeadAirOptions {
  /** Seconds of quiet to keep before the first sound and after the last */
  padSeconds?: number;
}

/**
 * Turn detected silences into a suggested start and end: the dead air before the first sound
 * and after the last. Silences in the middle are left alone.
 */
export function suggestFromSilences(
  silences: TimeRange[],
  durationSeconds: number,
  opts: DeadAirOptions = {}
): { trimStart: number; trimEnd: number | null } {
  const pad = opts.padSeconds ?? 0.75;
  const edgeTolerance = 0.3;

  let trimStart = 0;
  let trimEnd: number | null = null;
  const sorted = [...silences].sort((a, b) => a.start - b.start);

  const lead = sorted.find((s) => s.start <= edgeTolerance);
  if (lead && lead.end < durationSeconds - edgeTolerance) {
    trimStart = Math.max(0, lead.end - pad);
  }
  const tail = [...sorted].reverse().find((s) => s.end >= durationSeconds - edgeTolerance);
  if (tail && tail.start > edgeTolerance) {
    const e = Math.min(durationSeconds, tail.start + pad);
    if (e > trimStart + MIN_OUTPUT_SECONDS) trimEnd = e;
  }

  return {
    trimStart: round3(trimStart),
    trimEnd: trimEnd === null ? null : round3(trimEnd),
  };
}

// ---------------------------------------------------------------------------
// Timecodes for the CLI ("90", "1:30", "1:02:03.5")
// ---------------------------------------------------------------------------
export function parseTimecode(input: string): number | null {
  const s = String(input).trim();
  if (!s) return null;
  if (!/^\d+(?::\d{1,2}){0,2}(?:\.\d+)?$/.test(s)) return null;
  const parts = s.split(':').map(Number);
  let total = 0;
  for (const p of parts) total = total * 60 + p;
  return Number.isFinite(total) ? total : null;
}

/** "1:30-2:45" -> { start: 90, end: 165 } */
export function parseTimeRange(input: string): TimeRange | null {
  const m = /^\s*([\d:.]+)\s*-\s*([\d:.]+)\s*$/.exec(input);
  if (!m) return null;
  const start = parseTimecode(m[1]);
  const end = parseTimecode(m[2]);
  if (start === null || end === null || end <= start) return null;
  return { start, end };
}
