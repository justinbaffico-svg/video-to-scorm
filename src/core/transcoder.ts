import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  cropToPixels,
  editedDuration,
  hasEdits,
  keepSegments,
  MIN_OUTPUT_SECONDS,
  suggestFromSilences,
} from './edits.ts';
import type { AudioAnalysis, CompressionPreset, TimeRange, VideoEdits, VideoProbeInfo } from './types.ts';

type H264EncoderType = 'libx264' | 'h264_videotoolbox' | 'libopenh264';

let cachedEncoder: H264EncoderType | null = null;

function execCapture(cmd: string, args: string[]): Promise<{ stdout: string; stderr: string; code: number }> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.on('error', (err) => reject(err));
    child.on('close', (code) => resolve({ stdout, stderr, code: code ?? 1 }));
  });
}

/**
 * Detect available FFmpeg H.264 encoder on this machine.
 */
export async function detectH264Encoder(): Promise<H264EncoderType> {
  if (cachedEncoder) return cachedEncoder;

  const { stdout, code } = await execCapture('ffmpeg', ['-hide_banner', '-encoders']);
  if (code !== 0) {
    throw new Error('FFmpeg does not appear to be installed or accessible in PATH.');
  }

  if (/\blibx264\b/.test(stdout)) {
    cachedEncoder = 'libx264';
  } else if (/\bh264_videotoolbox\b/.test(stdout)) {
    cachedEncoder = 'h264_videotoolbox';
  } else if (/\blibopenh264\b/.test(stdout)) {
    cachedEncoder = 'libopenh264';
  } else {
    throw new Error(
      'No supported H.264 encoder found in FFmpeg (checked libx264, h264_videotoolbox, libopenh264).'
    );
  }
  return cachedEncoder;
}

/**
 * Inspect a video file with ffprobe and determine whether it can be passed through directly.
 */
export async function probeVideo(filePath: string): Promise<VideoProbeInfo> {
  const stat = await fs.stat(filePath);
  const args = [
    '-v',
    'error',
    '-print_format',
    'json',
    '-show_format',
    '-show_streams',
    filePath,
  ];

  const { stdout, stderr, code } = await execCapture('ffprobe', args);
  if (code !== 0) {
    throw new Error(`Failed to inspect video "${path.basename(filePath)}": ${stderr.trim() || 'ffprobe error'}`);
  }

  const parsed = JSON.parse(stdout) as {
    streams?: Array<{
      codec_type?: string;
      codec_name?: string;
      width?: number;
      height?: number;
      pix_fmt?: string;
      duration?: string;
      avg_frame_rate?: string;
      r_frame_rate?: string;
    }>;
    format?: {
      format_name?: string;
      duration?: string;
    };
  };

  const streams = parsed.streams ?? [];
  const videoStream = streams.find((s) => s.codec_type === 'video');
  if (!videoStream) {
    throw new Error(`File "${path.basename(filePath)}" does not contain a recognizable video stream.`);
  }

  const audioStream = streams.find((s) => s.codec_type === 'audio');
  const formatName = parsed.format?.format_name ?? '';
  const durationSeconds =
    Number(parsed.format?.duration) || Number(videoStream.duration) || 0;

  const videoCodec = (videoStream.codec_name ?? 'unknown').toLowerCase();
  const pixelFormat = (videoStream.pix_fmt ?? 'unknown').toLowerCase();
  const audioCodec = audioStream?.codec_name ? audioStream.codec_name.toLowerCase() : null;
  const width = Number(videoStream.width) || 0;
  const height = Number(videoStream.height) || 0;

  const ext = path.extname(filePath).toLowerCase();
  const isMp4Ext = ext === '.mp4' || ext === '.m4v';
  const isMp4Container = formatName.includes('mp4') || formatName.includes('mov');
  const isCompatibleVideo = videoCodec === 'h264' && (pixelFormat === 'yuv420p' || pixelFormat === 'yuvj420p');
  const isCompatibleAudio = audioCodec === null || audioCodec === 'aac' || audioCodec === 'mp3';

  const isWebReadyMp4 = Boolean(isMp4Ext && isMp4Container && isCompatibleVideo && isCompatibleAudio);
  const frameRate = parseFrameRate(videoStream.avg_frame_rate) || parseFrameRate(videoStream.r_frame_rate);

  return {
    filePath,
    fileName: path.basename(filePath),
    fileSizeBytes: stat.size,
    formatName,
    durationSeconds,
    width,
    height,
    videoCodec,
    pixelFormat,
    audioCodec,
    isWebReadyMp4,
    frameRate,
  };
}

function parseFrameRate(value: string | undefined): number {
  if (!value) return 0;
  const [num, den] = value.split('/').map(Number);
  const fps = den ? num / den : num;
  return Number.isFinite(fps) && fps > 0 && fps < 1000 ? Math.round(fps * 100) / 100 : 0;
}

export interface PrepareVideoOptions {
  inputPath: string;
  outputPath: string;
  probe: VideoProbeInfo;
  compression: CompressionPreset;
  /** Trim, cut and crop edits (forces a re-encode when present) */
  edits?: VideoEdits;
  /** Encode for slides and screen shares: 15 fps, long GOP, higher compression, mono speech audio */
  optimizeForSlides?: boolean;
  onProgress?: (percent: number, detail: string) => void;
}

/** Frame rate used for slide-optimized output. */
const SLIDES_FPS = 15;
/** Keyframe every 10 seconds in slide mode: still slides cost almost nothing between keyframes. */
const SLIDES_GOP_SECONDS = 10;

function getSlidesBitrateArgs(compression: CompressionPreset, probeHeight: number): string[] {
  const h = getTargetMaxHeight(compression) ?? (probeHeight || 1080);
  if (h <= 480) return ['-b:v', '350k', '-maxrate', '700k', '-bufsize', '1400k'];
  if (h <= 720) return ['-b:v', '600k', '-maxrate', '1200k', '-bufsize', '2400k'];
  return ['-b:v', '900k', '-maxrate', '1800k', '-bufsize', '3600k'];
}

function getTargetMaxHeight(compression: CompressionPreset): number | null {
  switch (compression) {
    case '1080p':
      return 1080;
    case '720p':
      return 720;
    case '480p':
      return 480;
    default:
      return null;
  }
}

function getBitrateArgs(compression: CompressionPreset, probeHeight: number): string[] {
  const effectiveHeight =
    compression === '480p'
      ? 480
      : compression === '720p'
        ? 720
        : compression === '1080p'
          ? 1080
          : probeHeight || 1080;

  if (effectiveHeight <= 480) {
    return ['-b:v', '1000k', '-maxrate', '1400k', '-bufsize', '2400k'];
  }
  if (effectiveHeight <= 720) {
    return ['-b:v', '2200k', '-maxrate', '3000k', '-bufsize', '5000k'];
  }
  return ['-b:v', '4200k', '-maxrate', '5800k', '-bufsize', '9000k'];
}

/**
 * Prepare a browser/LMS-ready H.264 + AAC MP4 with +faststart.
 * Uses fast stream-copy remuxing when input is already web-ready, compression === 'none' and there
 * are no edits or slide optimization; otherwise transcodes with the best available H.264 encoder,
 * applying trims, cuts, crop, scaling and frame-rate reduction in one pass with live progress.
 */
export async function prepareScormVideo(
  options: PrepareVideoOptions
): Promise<{ transcoded: boolean; outputDurationSeconds: number }> {
  const { inputPath, outputPath, probe, compression, onProgress } = options;
  const edits = options.edits && hasEdits(options.edits) ? options.edits : null;
  const slides = Boolean(options.optimizeForSlides);

  await fs.mkdir(path.dirname(outputPath), { recursive: true });

  // Fast path: already H.264 + AAC MP4, nothing to change -> lossless faststart remux
  if (compression === 'none' && !slides && !edits && probe.isWebReadyMp4) {
    onProgress?.(20, 'Optimizing MP4 header (+faststart) without re-encoding...');
    const remuxArgs = [
      '-y',
      '-hide_banner',
      '-loglevel',
      'error',
      '-i',
      inputPath,
      '-c',
      'copy',
      '-movflags',
      '+faststart',
      outputPath,
    ];
    const res = await execCapture('ffmpeg', remuxArgs);
    if (res.code === 0) {
      onProgress?.(100, 'MP4 ready (lossless passthrough)');
      return { transcoded: false, outputDurationSeconds: probe.durationSeconds };
    }
    // If stream copy fails on an unusual container quirk, copy directly
    await fs.copyFile(inputPath, outputPath);
    onProgress?.(100, 'MP4 copied directly');
    return { transcoded: false, outputDurationSeconds: probe.durationSeconds };
  }

  // ---- Time edits: which parts of the source to keep ----
  const segments: TimeRange[] = edits
    ? keepSegments(edits, probe.durationSeconds)
    : [{ start: 0, end: probe.durationSeconds }];
  const outputDuration = edits ? editedDuration(edits, probe.durationSeconds) : probe.durationSeconds;
  if (edits && outputDuration < MIN_OUTPUT_SECONDS) {
    throw new Error('The trims and cuts leave less than 1 second of video. Loosen them and try again.');
  }
  // Seek the input to the first kept frame so the decoder skips the trimmed head entirely.
  const seekStart = edits ? segments[0].start : 0;
  const seekEnd = edits ? segments[segments.length - 1].end : probe.durationSeconds;
  const inputArgs: string[] = [];
  if (edits && seekStart > 0) inputArgs.push('-ss', seekStart.toFixed(3));
  if (edits && (seekStart > 0 || seekEnd < probe.durationSeconds)) {
    inputArgs.push('-t', (seekEnd - seekStart).toFixed(3));
  }

  // ---- Picture: crop, then scale, then frame rate ----
  const encoder = await detectH264Encoder();
  const maxHeight = getTargetMaxHeight(compression);
  const videoChain: string[] = [];
  if (edits?.crop && probe.width > 0 && probe.height > 0) {
    const c = cropToPixels(edits.crop, probe.width, probe.height);
    videoChain.push(`crop=${c.w}:${c.h}:${c.x}:${c.y}`);
  }
  videoChain.push(
    maxHeight
      ? `scale='trunc(oh*a/2)*2':'min(${maxHeight},trunc(ih/2)*2)'`
      : `scale='trunc(iw/2)*2':'trunc(ih/2)*2'`
  );
  const reduceFps = slides && (!probe.frameRate || probe.frameRate > SLIDES_FPS + 0.5);
  if (reduceFps) videoChain.push(`fps=${SLIDES_FPS}`);
  const outFps = reduceFps ? SLIDES_FPS : probe.frameRate || 30;

  const hasAudio = Boolean(probe.audioCodec);
  const filterArgs: string[] = [];
  if (segments.length > 1) {
    // Cut out middle sections: trim each kept part and join them back together.
    const n = segments.length;
    const parts: string[] = [];
    parts.push(`[0:v:0]split=${n}${segments.map((_, i) => `[vs${i}]`).join('')}`);
    if (hasAudio) parts.push(`[0:a:0]asplit=${n}${segments.map((_, i) => `[as${i}]`).join('')}`);
    let concatInputs = '';
    segments.forEach((seg, i) => {
      const s = (seg.start - seekStart).toFixed(3);
      const e = (seg.end - seekStart).toFixed(3);
      parts.push(`[vs${i}]trim=start=${s}:end=${e},setpts=PTS-STARTPTS[v${i}]`);
      concatInputs += `[v${i}]`;
      if (hasAudio) {
        parts.push(`[as${i}]atrim=start=${s}:end=${e},asetpts=PTS-STARTPTS[a${i}]`);
        concatInputs += `[a${i}]`;
      }
    });
    parts.push(`${concatInputs}concat=n=${n}:v=1:a=${hasAudio ? 1 : 0}[vc]${hasAudio ? '[ac]' : ''}`);
    parts.push(`[vc]${videoChain.join(',')}[vout]`);
    filterArgs.push('-filter_complex', parts.join(';'), '-map', '[vout]');
    if (hasAudio) filterArgs.push('-map', '[ac]');
  } else {
    filterArgs.push('-vf', videoChain.join(','), '-map', '0:v:0');
    if (hasAudio) filterArgs.push('-map', '0:a:0');
  }

  // ---- Encoder settings ----
  const gopArgs = slides ? ['-g', String(Math.round(outFps * SLIDES_GOP_SECONDS))] : [];
  const videoCodecArgs: string[] = [];
  if (encoder === 'libx264') {
    const crf = slides ? '28' : compression === 'none' ? '22' : '24';
    videoCodecArgs.push('-c:v', 'libx264', '-preset', slides ? 'medium' : 'fast', '-crf', crf);
    if (slides) videoCodecArgs.push('-tune', 'stillimage');
    videoCodecArgs.push('-profile:v', 'high', '-pix_fmt', 'yuv420p');
  } else if (encoder === 'h264_videotoolbox') {
    videoCodecArgs.push(
      '-c:v',
      'h264_videotoolbox',
      ...(slides ? getSlidesBitrateArgs(compression, probe.height) : getBitrateArgs(compression, probe.height)),
      '-profile:v',
      'high',
      '-pix_fmt',
      'yuv420p',
      '-allow_sw',
      '1'
    );
  } else {
    videoCodecArgs.push(
      '-c:v',
      'libopenh264',
      ...(slides ? getSlidesBitrateArgs(compression, probe.height) : getBitrateArgs(compression, probe.height)),
      '-pix_fmt',
      'yuv420p'
    );
  }

  const audioArgs = hasAudio
    ? slides
      ? ['-c:a', 'aac', '-b:a', '64k', '-ac', '1']
      : ['-c:a', 'aac', '-b:a', '128k', '-ac', '2']
    : ['-an'];

  const args = [
    '-y',
    '-hide_banner',
    '-loglevel',
    'error',
    '-progress',
    'pipe:1',
    '-nostats',
    ...inputArgs,
    '-i',
    inputPath,
    ...filterArgs,
    ...videoCodecArgs,
    ...gopArgs,
    ...audioArgs,
    '-sn',
    '-dn',
    '-movflags',
    '+faststart',
    outputPath,
  ];

  const what = [edits ? 'applying edits' : '', slides ? 'slide-optimized' : ''].filter(Boolean).join(', ');
  onProgress?.(2, `Transcoding to H.264 MP4 (${encoder}${what ? ', ' + what : ''})...`);

  await new Promise<void>((resolve, reject) => {
    const child = spawn('ffmpeg', args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stderr = '';
    let stdoutBuf = '';

    child.stdout.on('data', (chunk) => {
      stdoutBuf += chunk.toString();
      const lines = stdoutBuf.split('\n');
      stdoutBuf = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed.startsWith('out_time_us=') || trimmed.startsWith('out_time_ms=')) {
          const val = Number(trimmed.split('=')[1]);
          if (Number.isFinite(val) && outputDuration > 0) {
            // Note: FFmpeg's -progress reports microseconds in both out_time_us and out_time_ms
            const elapsedSec = val / 1_000_000;
            const pct = Math.min(99, Math.max(2, Math.round((elapsedSec / outputDuration) * 100)));
            onProgress?.(pct, `Transcoding video (${pct}%)...`);
          }
        }
      }
    });

    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    child.on('error', (err) => reject(err));
    child.on('close', (code) => {
      if (code === 0) {
        onProgress?.(100, 'Video transcoding complete');
        resolve();
      } else {
        reject(new Error(`FFmpeg transcode failed (exit ${code}): ${stderr.trim() || 'unknown error'}`));
      }
    });
  });

  return { transcoded: true, outputDurationSeconds: outputDuration };
}

// ---------------------------------------------------------------------------
// Audio analysis: dead air detection and a waveform envelope, in one decode
// ---------------------------------------------------------------------------
export interface AnalyzeAudioOptions {
  /** Anything quieter than this counts as silence (dBFS). Default -40. */
  noiseDb?: number;
  /** Shortest quiet stretch to report, in seconds. Default 1. */
  minSilenceSeconds?: number;
  /** Seconds of quiet kept before the first sound and after the last. Default 0.75. */
  padSeconds?: number;
  /** Number of waveform columns. Default 1200. */
  buckets?: number;
}

const ENVELOPE_RATE = 2000; // samples per second used for the waveform envelope

/**
 * Read a video's first audio track once: FFmpeg's silencedetect finds the quiet stretches, and a
 * downsampled mono copy of the audio is reduced to a loudness envelope for drawing a waveform.
 * A 1-hour webinar takes a few seconds.
 */
export async function analyzeAudio(
  filePath: string,
  durationSeconds: number,
  opts: AnalyzeAudioOptions = {}
): Promise<AudioAnalysis> {
  const noiseDb = opts.noiseDb ?? -40;
  const minSilence = opts.minSilenceSeconds ?? 1;
  const buckets = Math.max(50, Math.min(4000, Math.round(opts.buckets ?? 1200)));

  const totalSamples = Math.max(1, Math.ceil(durationSeconds * ENVELOPE_RATE));
  const perBucket = Math.max(1, Math.ceil(totalSamples / buckets));
  const bucketMax = new Float64Array(buckets);

  const args = [
    '-hide_banner',
    '-nostats',
    '-i',
    filePath,
    '-map',
    '0:a:0',
    '-af',
    `silencedetect=noise=${noiseDb}dB:d=${minSilence},aresample=${ENVELOPE_RATE},aformat=sample_fmts=s16:channel_layouts=mono`,
    '-f',
    's16le',
    'pipe:1',
  ];

  const { stderr, code, sampleCount } = await new Promise<{ stderr: string; code: number; sampleCount: number }>(
    (resolve, reject) => {
      const child = spawn('ffmpeg', args, { stdio: ['ignore', 'pipe', 'pipe'] });
      let err = '';
      let sampleIndex = 0;
      let carry: Buffer | null = null;
      child.stdout.on('data', (chunk: Buffer) => {
        const buf = carry ? Buffer.concat([carry, chunk]) : chunk;
        const usable = buf.length - (buf.length % 2);
        carry = usable < buf.length ? buf.subarray(usable) : null;
        for (let off = 0; off < usable; off += 2) {
          const v = Math.abs(buf.readInt16LE(off));
          const b = Math.min(buckets - 1, Math.floor(sampleIndex / perBucket));
          if (v > bucketMax[b]) bucketMax[b] = v;
          sampleIndex++;
        }
      });
      child.stderr.on('data', (c) => {
        err += c.toString();
      });
      child.on('error', reject);
      child.on('close', (c) => resolve({ stderr: err, code: c ?? 1, sampleCount: sampleIndex }));
    }
  );

  const noAudio = code !== 0 && /matches no streams|does not contain any stream|Stream map '0:a:0'/i.test(stderr);
  if (noAudio || (code === 0 && sampleCount === 0)) {
    return {
      hasAudio: false,
      durationSeconds,
      silences: [],
      peaks: [],
      suggestedTrimStart: 0,
      suggestedTrimEnd: null,
    };
  }
  if (code !== 0) {
    throw new Error(`Could not read the audio: ${stderr.trim().split('\n').slice(-2).join(' ') || 'ffmpeg error'}`);
  }

  // Parse silencedetect lines
  const silences: TimeRange[] = [];
  let openStart: number | null = null;
  for (const line of stderr.split('\n')) {
    const s = /silence_start:\s*(-?[\d.]+)/.exec(line);
    if (s) {
      openStart = Math.max(0, Number(s[1]));
      continue;
    }
    const e = /silence_end:\s*([\d.]+)/.exec(line);
    if (e && openStart !== null) {
      silences.push({ start: openStart, end: Number(e[1]) });
      openStart = null;
    }
  }
  // A silence still open at the end of the file runs to the end
  if (openStart !== null) silences.push({ start: openStart, end: durationSeconds });

  // Envelope: peak level per column on a -60 dB to 0 dB scale, so quiet speech still shows
  const usedBuckets = Math.min(buckets, Math.max(1, Math.ceil(sampleCount / perBucket)));
  const peaks: number[] = [];
  for (let i = 0; i < buckets; i++) {
    if (i >= usedBuckets) {
      peaks.push(0);
      continue;
    }
    const amp = bucketMax[i] / 32768;
    const db = amp > 0 ? 20 * Math.log10(amp) : -120;
    peaks.push(Math.round(Math.max(0, Math.min(1, (db + 60) / 60)) * 1000) / 1000);
  }

  const suggestion = suggestFromSilences(silences, durationSeconds, { padSeconds: opts.padSeconds });

  return {
    hasAudio: true,
    durationSeconds,
    silences: silences.map((s) => ({ start: Math.round(s.start * 1000) / 1000, end: Math.round(s.end * 1000) / 1000 })),
    peaks,
    suggestedTrimStart: suggestion.trimStart,
    suggestedTrimEnd: suggestion.trimEnd,
  };
}
