import { DEFAULT_PLAYER_THEME, type PlayerThemeId } from './themes.ts';

export type { PlayerThemeId };

export type ScrubMode = 'none' | 'viewed' | 'free';

export type ScormVersion = '1.2' | '2004-3rd' | '2004-4th';

export type CompressionPreset = 'none' | '1080p' | '720p' | '480p';

export type CompletionVerb = 'completed' | 'passed';

export interface ScormSettings {
  /** Visual wrapper theme bundled into the exported SCORM player */
  theme: PlayerThemeId;
  /** Required percentage of unique video content watched to mark complete (1 - 100) */
  completionPercentage: number;
  /** Scrubbing restriction policy: 'none' (locked), 'viewed' (up to max watched), 'free' (unrestricted) */
  scrubMode: ScrubMode;
  /** SCORM package specification version */
  scormVersion: ScormVersion;
  /** Video compression / target resolution preset ('none' keeps compatible MP4s untouched) */
  compression: CompressionPreset;
  /** Save bookmark and watched segments in LMS so learners resume where they left off */
  resumePlayback: boolean;
  /** Allow free scrubbing once the learner has achieved completion */
  unlockScrubOnComplete: boolean;
  /** Allow learner to change playback speed (0.75x - 2x) */
  allowPlaybackSpeed: boolean;
  /** Attempt autoplay on course launch */
  autoplay: boolean;
  /** Status verb reported to LMS upon reaching threshold ('completed' or 'passed') */
  completionVerb: CompletionVerb;
  /** Also report watched percentage as cmi.core.score.raw / cmi.score */
  reportScore: boolean;
  /** Show a 'Save & Exit' button in the player header for popup LMS windows */
  showExitButton: boolean;
  /**
   * Encode for mostly-still content (webinars, slides, screen shares): 15 fps, long keyframe
   * interval, higher compression and mono speech audio. Always re-encodes. Much smaller files.
   */
  optimizeForSlides: boolean;
}

export const DEFAULT_SCORM_SETTINGS: ScormSettings = {
  theme: DEFAULT_PLAYER_THEME,
  completionPercentage: 90,
  scrubMode: 'viewed',
  scormVersion: '1.2',
  compression: 'none',
  resumePlayback: true,
  unlockScrubOnComplete: true,
  allowPlaybackSpeed: false,
  autoplay: false,
  completionVerb: 'completed',
  reportScore: false,
  showExitButton: true,
  optimizeForSlides: false,
};

/** A span of source-video time, in seconds. */
export interface TimeRange {
  start: number;
  end: number;
}

/** Crop rectangle as fractions (0 to 1) of the source frame, so it is resolution-independent. */
export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Per-video edits applied during the build. All times are in source-video seconds.
 * Any edit forces a re-encode (frame-accurate cuts and cropping cannot be stream-copied).
 */
export interface VideoEdits {
  /** Where the packaged video starts (0 = from the beginning) */
  trimStart: number;
  /** Where the packaged video ends (null = to the end of the source) */
  trimEnd: number | null;
  /** Sections removed from the middle */
  cuts: TimeRange[];
  /** Keep only this region of the frame (null = full frame) */
  crop: CropRect | null;
}

export const EMPTY_VIDEO_EDITS: VideoEdits = {
  trimStart: 0,
  trimEnd: null,
  cuts: [],
  crop: null,
};

/** Result of reading a video's audio to find dead air. */
export interface AudioAnalysis {
  hasAudio: boolean;
  durationSeconds: number;
  /** Silent stretches found (source seconds) */
  silences: TimeRange[];
  /** Normalized loudness envelope (0 to 1) across the whole video, for drawing a waveform */
  peaks: number[];
  /** Suggested start point: where the talking starts, minus a short lead-in */
  suggestedTrimStart: number;
  /** Suggested end point: where the talking stops, plus a short tail (null = keep to the end) */
  suggestedTrimEnd: number | null;
}

export interface CourseMetadata {
  title: string;
  identifier: string;
  description?: string;
  durationSeconds?: number;
}

export interface VideoProbeInfo {
  filePath: string;
  fileName: string;
  fileSizeBytes: number;
  formatName: string;
  durationSeconds: number;
  width: number;
  height: number;
  videoCodec: string;
  pixelFormat: string;
  audioCodec: string | null;
  /** True when input is already a browser-compatible H.264 MP4 (yuv420p + aac/mp3/none) */
  isWebReadyMp4: boolean;
  /** Average frames per second (0 when unknown) */
  frameRate?: number;
}

export interface PackageJobInput {
  inputVideoPath: string;
  outputZipPath: string;
  metadata: CourseMetadata;
  settings: ScormSettings;
  captionsPath?: string;
  /** Trim, cut and crop edits for this video */
  edits?: VideoEdits;
  /** Also save the finished (edited, compressed) MP4 here, outside the .zip */
  saveVideoPath?: string;
  onProgress?: (stage: 'probing' | 'transcoding' | 'packaging' | 'done', percent: number, detail: string) => void;
}

export interface PackageJobResult {
  outputZipPath: string;
  zipSizeBytes: number;
  transcoded: boolean;
  /** Where the standalone MP4 was saved, when saveVideoPath was given */
  savedVideoPath?: string;
  probe: VideoProbeInfo;
  metadata: CourseMetadata;
  settings: ScormSettings;
}

export const SUPPORTED_VIDEO_EXTENSIONS = [
  '.mp4',
  '.mov',
  '.m4v',
  '.mkv',
  '.avi',
  '.webm',
  '.wmv',
  '.flv',
  '.mpeg',
  '.mpg',
  '.ts',
] as const;

export const SUPPORTED_CAPTION_EXTENSIONS = ['.vtt', '.srt'] as const;
