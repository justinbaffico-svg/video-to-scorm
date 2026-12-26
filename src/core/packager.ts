import archiver from 'archiver';
import { createWriteStream } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { editedDuration, hasEdits, hasTimeEdits, keepSegments, normalizeEdits, remapVtt } from './edits.ts';
import { generateImsManifest } from './manifest.ts';
import { generatePlayerFiles } from './playerAssets.ts';
import { prepareScormVideo, probeVideo } from './transcoder.ts';
import {
  SUPPORTED_CAPTION_EXTENSIONS,
  SUPPORTED_VIDEO_EXTENSIONS,
  type PackageJobInput,
  type PackageJobResult,
} from './types.ts';
import {
  filenameToTitle,
  makeManifestIdentifier,
  normalizeSettings,
  slugify,
  srtToVtt,
} from './utils.ts';

/**
 * Build a complete SCORM 1.2 or SCORM 2004 .zip package from a source video file.
 */
export async function buildScormPackage(job: PackageJobInput): Promise<PackageJobResult> {
  const settings = normalizeSettings(job.settings);
  const title = job.metadata.title?.trim() || filenameToTitle(job.inputVideoPath);
  const identifier = makeManifestIdentifier(job.metadata.identifier || title, 'course');

  job.onProgress?.('probing', 2, 'Inspecting video stream...');
  const probe = await probeVideo(job.inputVideoPath);
  const edits = normalizeEdits(job.edits, probe.durationSeconds);
  const segments = hasTimeEdits(edits) ? keepSegments(edits, probe.durationSeconds) : null;

  const metadata = {
    title,
    identifier,
    description: job.metadata.description ?? '',
    durationSeconds: segments ? editedDuration(edits, probe.durationSeconds) : probe.durationSeconds,
  };

  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'video-to-scorm-'));

  try {
    const preparedVideoPath = path.join(tempDir, 'video.mp4');

    const { transcoded } = await prepareScormVideo({
      inputPath: job.inputVideoPath,
      outputPath: preparedVideoPath,
      probe,
      compression: settings.compression,
      edits: hasEdits(edits) ? edits : undefined,
      optimizeForSlides: settings.optimizeForSlides,
      onProgress: (pct, detail) => {
        // Map video preparation to 5% -> 82% of overall progress
        const mapped = Math.round(5 + (pct / 100) * 77);
        job.onProgress?.('transcoding', mapped, detail);
      },
    });

    job.onProgress?.('packaging', 85, 'Generating SCORM player and manifest...');

    let vttContent: string | null = null;
    if (job.captionsPath) {
      const rawCaptions = await fs.readFile(job.captionsPath, 'utf8');
      vttContent = srtToVtt(rawCaptions);
      // Keep captions in sync with trimmed and cut video
      if (segments) vttContent = remapVtt(vttContent, segments);
    }

    const hasCaptions = Boolean(vttContent);
    const playerFiles = generatePlayerFiles({
      metadata,
      settings,
      hasCaptions,
      videoRelPath: 'media/video.mp4',
      captionsRelPath: 'media/captions.vtt',
    });

    const manifestFilesList = [
      'index.html',
      'player.css',
      'config.js',
      'scorm-driver.js',
      'player.js',
      'media/video.mp4',
    ];
    if (hasCaptions) {
      manifestFilesList.push('media/captions.vtt');
    }

    const manifestXml = generateImsManifest({
      metadata,
      settings,
      files: manifestFilesList,
    });

    await fs.mkdir(path.dirname(job.outputZipPath), { recursive: true });

    job.onProgress?.('packaging', 90, 'Writing SCORM .zip archive...');

    await new Promise<void>((resolve, reject) => {
      const output = createWriteStream(job.outputZipPath);
      const archive = archiver('zip', {
        zlib: { level: 1 }, // Fast Deflate: 100% LMS compatibility + near-instant packaging for MP4s
      });

      output.on('close', () => resolve());
      output.on('error', (err) => reject(err));
      archive.on('error', (err) => reject(err));

      archive.pipe(output);

      // Root manifest required by SCORM 1.2 & 2004 (Cornerstone OnDemand, Absorb LMS, etc.)
      archive.append(manifestXml, { name: 'imsmanifest.xml' });

      for (const [name, content] of Object.entries(playerFiles)) {
        archive.append(content, { name });
      }

      if (vttContent) {
        archive.append(vttContent, { name: 'media/captions.vtt' });
      }

      archive.file(preparedVideoPath, { name: 'media/video.mp4' });
      void archive.finalize();
    });

    const zipStat = await fs.stat(job.outputZipPath);

    // Standalone copy of the finished video (copy-on-write clone on APFS, so near-instant)
    let savedVideoPath: string | undefined;
    if (job.saveVideoPath) {
      await fs.mkdir(path.dirname(job.saveVideoPath), { recursive: true });
      await fs.copyFile(preparedVideoPath, job.saveVideoPath);
      savedVideoPath = job.saveVideoPath;
    }

    job.onProgress?.('done', 100, 'SCORM package ready');

    return {
      outputZipPath: job.outputZipPath,
      zipSizeBytes: zipStat.size,
      transcoded,
      savedVideoPath,
      probe,
      metadata,
      settings,
    };
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }
}

export interface DiscoveredVideoItem {
  videoPath: string;
  captionsPath?: string;
  suggestedTitle: string;
  suggestedZipName: string;
}

/**
 * Discover supported video files inside a directory (or single file path),
 * automatically pairing matching .vtt or .srt caption files with the same basename.
 */
export async function discoverVideos(targetPath: string, recursive = false): Promise<DiscoveredVideoItem[]> {
  const resolved = path.resolve(targetPath);
  const stat = await fs.stat(resolved);

  const videoExtSet = new Set<string>(SUPPORTED_VIDEO_EXTENSIONS);

  if (stat.isFile()) {
    const ext = path.extname(resolved).toLowerCase();
    if (!videoExtSet.has(ext)) {
      throw new Error(`Unsupported video extension "${ext}" for file ${path.basename(resolved)}`);
    }
    const captionsPath = await findMatchingCaption(resolved);
    const title = filenameToTitle(resolved);
    return [
      {
        videoPath: resolved,
        captionsPath,
        suggestedTitle: title,
        suggestedZipName: `${slugify(title)}-scorm.zip`,
      },
    ];
  }

  if (!stat.isDirectory()) {
    throw new Error(`Path "${targetPath}" is neither a file nor a directory.`);
  }

  const videoFiles: string[] = [];
  const skipDirs = new Set(['node_modules', 'dist', 'output', '.git', '.tmp-uploads']);

  async function walkDir(dir: string): Promise<void> {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const e of entries) {
      if (e.name.startsWith('.')) continue;
      const fullPath = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (recursive && !skipDirs.has(e.name)) {
          await walkDir(fullPath);
        }
      } else if (e.isFile() && videoExtSet.has(path.extname(e.name).toLowerCase())) {
        videoFiles.push(fullPath);
      }
    }
  }

  await walkDir(resolved);
  videoFiles.sort((a, b) => a.localeCompare(b));

  const items: DiscoveredVideoItem[] = [];
  const usedSlugs = new Map<string, number>();

  for (const videoPath of videoFiles) {
    const captionsPath = await findMatchingCaption(videoPath);
    const title = filenameToTitle(videoPath);
    const baseSlug = slugify(title);
    const count = (usedSlugs.get(baseSlug) ?? 0) + 1;
    usedSlugs.set(baseSlug, count);
    const uniqueSlug = count > 1 ? `${baseSlug}-${count}` : baseSlug;

    items.push({
      videoPath,
      captionsPath,
      suggestedTitle: title,
      suggestedZipName: `${uniqueSlug}-scorm.zip`,
    });
  }

  return items;
}

async function findMatchingCaption(videoPath: string): Promise<string | undefined> {
  const dir = path.dirname(videoPath);
  const base = path.basename(videoPath, path.extname(videoPath));
  for (const capExt of SUPPORTED_CAPTION_EXTENSIONS) {
    const candidate = path.join(dir, `${base}${capExt}`);
    try {
      const st = await fs.stat(candidate);
      if (st.isFile()) return candidate;
    } catch {
      // Not present
    }
  }
  return undefined;
}
