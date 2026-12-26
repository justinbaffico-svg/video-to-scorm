import archiver from 'archiver';
import busboy from 'busboy';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildScormPackage, discoverVideos } from '../core/packager.ts';
import { generatePlayerFiles } from '../core/playerAssets.ts';
import { isValidPlayerTheme, PLAYER_THEMES } from '../core/themes.ts';
import { editedDuration, hasEdits, MIN_OUTPUT_SECONDS, normalizeEdits } from '../core/edits.ts';
import { analyzeAudio, probeVideo } from '../core/transcoder.ts';
import {
  DEFAULT_SCORM_SETTINGS,
  EMPTY_VIDEO_EDITS,
  SUPPORTED_CAPTION_EXTENSIONS,
  SUPPORTED_VIDEO_EXTENSIONS,
  type AudioAnalysis,
  type CropRect,
  type ScormSettings,
  type VideoEdits,
  type VideoProbeInfo,
} from '../core/types.ts';
import {
  filenameToTitle,
  makeManifestIdentifier,
  normalizeSettings,
  slugify,
  srtToVtt,
} from '../core/utils.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const DEMO_DIR = path.resolve(__dirname, '../../assets/demo');
const DEMO_VIDEO_PATH = path.join(DEMO_DIR, 'demo-walkthrough.mp4');
const DEMO_CAPTIONS_PATH = path.join(DEMO_DIR, 'demo-walkthrough.vtt');

async function fileExists(targetPath: string): Promise<boolean> {
  try {
    const st = await fs.stat(targetPath);
    return st.isFile();
  } catch {
    return false;
  }
}

export interface QueuedVideoItem {
  id: string;
  sourcePath: string;
  isTempUpload: boolean;
  captionsPath?: string;
  isTempCaption?: boolean;
  captionsName?: string;
  title: string;
  identifier: string;
  description: string;
  useCustomSettings: boolean;
  customSettings: ScormSettings;
  probe: VideoProbeInfo;
  /** Trim, cut and crop edits applied at build time */
  edits: VideoEdits;
  /** Length of the packaged video after edits */
  editedDurationSeconds: number;
  status: 'ready' | 'queued' | 'building' | 'done' | 'error';
  progress: number;
  statusDetail: string;
  outputZipPath?: string;
  outputZipName?: string;
  zipSizeBytes?: number;
  /** The finished MP4 on its own (kept for this session) and its download name */
  outputVideoPath?: string;
  outputVideoName?: string;
  transcoded?: boolean;
  errorMessage?: string;
}

export interface ServerOptions {
  port?: number;
  defaultOutputDir?: string;
}

/**
 * Make sure a path can hold the packages: creates it if missing.
 * Returns a plain-language problem, or null when the folder is ready.
 */
async function outputDirProblem(dir: string): Promise<string | null> {
  const existing = await fs.stat(dir).catch(() => null);
  if (existing && !existing.isDirectory()) {
    return `"${dir}" is a file, not a folder. Choose the folder the packages should be saved in.`;
  }
  try {
    await fs.mkdir(dir, { recursive: true });
    return null;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'EEXIST' || code === 'ENOTDIR') {
      return `"${dir}" runs through a file, not a folder. Choose a folder for the packages.`;
    }
    if (code === 'EACCES' || code === 'EPERM') return `There is no permission to save in "${dir}". Choose another folder.`;
    return `Could not use the folder "${dir}": ${err instanceof Error ? err.message : String(err)}`;
  }
}

function expandHome(inputPath: string): string {
  const trimmed = inputPath.trim();
  if (trimmed === '~') return os.homedir();
  if (trimmed.startsWith('~/') || trimmed.startsWith('~\\')) {
    return path.join(os.homedir(), trimmed.slice(2));
  }
  return path.resolve(trimmed);
}

export async function startServer(options: ServerOptions = {}): Promise<{ port: number; server: http.Server }> {
  const port = options.port ?? 3456;
  let outputDir = path.resolve(options.defaultOutputDir ?? path.join(process.cwd(), 'output'));
  let globalSettings: ScormSettings = { ...DEFAULT_SCORM_SETTINGS };

  const uploadTempDir = path.join(os.tmpdir(), `video-to-scorm-uploads-${process.pid}`);
  await fs.mkdir(uploadTempDir, { recursive: true });
  // Finished MP4s kept for the "Download .mp4" button; removed with the temp folder on exit
  const builtVideoDir = path.join(uploadTempDir, 'built-videos');
  await fs.mkdir(builtVideoDir, { recursive: true });
  await fs.mkdir(outputDir, { recursive: true });
  const demoAvailable = await fileExists(DEMO_VIDEO_PATH);
  const demoCaptionsAvailable = await fileExists(DEMO_CAPTIONS_PATH);

  const items = new Map<string, QueuedVideoItem>();
  const sseClients = new Set<http.ServerResponse>();
  let isBatchRunning = false;
  // Audio analysis is a few seconds per hour of video; keep it for the session.
  const audioCache = new Map<string, Promise<AudioAnalysis>>();

  function getAudioAnalysis(item: QueuedVideoItem): Promise<AudioAnalysis> {
    let pending = audioCache.get(item.id);
    if (!pending) {
      pending = analyzeAudio(item.sourcePath, item.probe.durationSeconds);
      audioCache.set(item.id, pending);
      pending.catch(() => audioCache.delete(item.id));
    }
    return pending;
  }

  /** Validate and store edits on an item. Returns an error message instead of saving bad edits. */
  function applyEdits(item: QueuedVideoItem, raw: Partial<VideoEdits>): string | null {
    const next = normalizeEdits(raw, item.probe.durationSeconds);
    const length = editedDuration(next, item.probe.durationSeconds);
    if (length < MIN_OUTPUT_SECONDS) {
      return 'Those trims and cuts leave less than 1 second of video.';
    }
    item.edits = next;
    item.editedDurationSeconds = Math.round(length * 1000) / 1000;
    if (item.status === 'done' || item.status === 'error') {
      // The built package no longer matches; mark it for a rebuild.
      item.status = 'ready';
      item.progress = 0;
      item.statusDetail = 'Edited since the last build';
    }
    return null;
  }

  function broadcastState() {
    const payload = JSON.stringify({
      type: 'state',
      data: getSnapshot(),
    });
    for (const client of sseClients) {
      try {
        client.write(`data: ${payload}\n\n`);
      } catch {
        sseClients.delete(client);
      }
    }
  }

  function getSnapshot() {
    return {
      globalSettings,
      outputDir,
      isBatchRunning,
      demoAvailable,
      themes: PLAYER_THEMES,
      items: Array.from(items.values()),
    };
  }

  function sendJson(res: http.ServerResponse, status: number, body: unknown) {
    const json = JSON.stringify(body);
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(json);
  }

  async function readJsonBody<T>(req: http.IncomingMessage): Promise<T> {
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const raw = Buffer.concat(chunks).toString('utf8');
    return (raw ? JSON.parse(raw) : {}) as T;
  }

  async function addVideoFromPath(
    videoPath: string,
    opts: { isTempUpload: boolean; originalName?: string; captionsPath?: string }
  ): Promise<QueuedVideoItem> {
    const probe = await probeVideo(videoPath);
    const displayFile = opts.originalName ?? path.basename(videoPath);
    if (opts.originalName) {
      probe.fileName = opts.originalName;
    }
    const title = filenameToTitle(displayFile);
    const id = crypto.randomUUID();
    const identifier = makeManifestIdentifier(title, 'course');

    const item: QueuedVideoItem = {
      id,
      sourcePath: videoPath,
      isTempUpload: opts.isTempUpload,
      captionsPath: opts.captionsPath,
      captionsName: opts.captionsPath ? path.basename(opts.captionsPath) : undefined,
      title,
      identifier,
      description: '',
      useCustomSettings: false,
      customSettings: { ...globalSettings },
      probe,
      edits: { ...EMPTY_VIDEO_EDITS, cuts: [] },
      editedDurationSeconds: probe.durationSeconds,
      status: 'ready',
      progress: 0,
      statusDetail: probe.isWebReadyMp4 ? 'Web-ready MP4 (fast passthrough)' : `Will convert (${probe.videoCodec.toUpperCase()} -> H.264 MP4)`,
    };

    items.set(id, item);
    return item;
  }

  async function streamFileWithRanges(req: http.IncomingMessage, res: http.ServerResponse, filePath: string, mimeType: string) {
    const stat = await fs.stat(filePath);
    const total = stat.size;
    const rangeHeader = req.headers.range;

    if (rangeHeader) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
      if (match) {
        const start = match[1] ? parseInt(match[1], 10) : 0;
        const end = match[2] ? Math.min(total - 1, parseInt(match[2], 10)) : total - 1;

        if (start >= total || start > end) {
          res.writeHead(416, { 'Content-Range': `bytes */${total}` });
          res.end();
          return;
        }

        res.writeHead(206, {
          'Content-Range': `bytes ${start}-${end}/${total}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': end - start + 1,
          'Content-Type': mimeType,
        });
        createReadStream(filePath, { start, end }).pipe(res);
        return;
      }
    }

    res.writeHead(200, {
      'Content-Length': total,
      'Accept-Ranges': 'bytes',
      'Content-Type': mimeType,
    });
    createReadStream(filePath).pipe(res);
  }

  async function runBuildQueue(targetIds?: string[]) {
    if (isBatchRunning) return;
    isBatchRunning = true;

    const queue = Array.from(items.values()).filter((it) =>
      targetIds && targetIds.length > 0 ? targetIds.includes(it.id) : true
    );

    for (const item of queue) {
      item.status = 'queued';
      item.progress = 0;
      item.statusDetail = 'Queued for packaging...';
      item.errorMessage = undefined;
    }
    broadcastState();

    // Ensure unique zip filenames across batch
    const usedZipNames = new Set<string>();

    try {
      const folderProblem = await outputDirProblem(outputDir);
      if (folderProblem) {
        // Fail the videos, not the server
        for (const item of queue) {
          item.status = 'error';
          item.progress = 0;
          item.errorMessage = folderProblem;
          item.statusDetail = `Failed: ${folderProblem}`;
        }
        return;
      }

      for (const item of queue) {
        if (!items.has(item.id)) continue; // Removed while queued

        item.status = 'building';
        item.progress = 1;
        item.statusDetail = 'Starting...';
        broadcastState();

        const effectiveSettings = normalizeSettings(
          item.useCustomSettings ? item.customSettings : globalSettings
        );

        const verSuffix = effectiveSettings.scormVersion === '1.2' ? 'scorm12' : 'scorm2004';
        let baseSlug = `${slugify(item.title)}-${verSuffix}`;
        let candidateName = `${baseSlug}.zip`;
        let counter = 2;
        while (usedZipNames.has(candidateName.toLowerCase())) {
          candidateName = `${baseSlug}-${counter}.zip`;
          counter++;
        }
        usedZipNames.add(candidateName.toLowerCase());

        const zipOutPath = path.join(outputDir, candidateName);
        const videoOutPath = path.join(builtVideoDir, `${item.id}.mp4`);

        try {
          const result = await buildScormPackage({
            inputVideoPath: item.sourcePath,
            outputZipPath: zipOutPath,
            captionsPath: item.captionsPath,
            edits: item.edits,
            saveVideoPath: videoOutPath,
            metadata: {
              title: item.title,
              identifier: item.identifier,
              description: item.description,
            },
            settings: effectiveSettings,
            onProgress: (_stage, pct, detail) => {
              item.progress = pct;
              item.statusDetail = detail;
              broadcastState();
            },
          });

          item.status = 'done';
          item.progress = 100;
          item.outputZipPath = result.outputZipPath;
          item.outputZipName = candidateName;
          item.zipSizeBytes = result.zipSizeBytes;
          item.transcoded = result.transcoded;
          item.outputVideoPath = result.savedVideoPath;
          item.outputVideoName = `${slugify(item.title)}${hasEdits(item.edits) ? '-edited' : ''}.mp4`;
          item.statusDetail = `Ready · ${candidateName}`;
        } catch (err) {
          item.status = 'error';
          item.errorMessage = err instanceof Error ? err.message : String(err);
          item.statusDetail = `Failed: ${item.errorMessage}`;
        }

        broadcastState();
      }
    } finally {
      isBatchRunning = false;
      broadcastState();
    }
  }

  const server = http.createServer(async (req, res) => {
    try {
      const reqUrl = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
      const pathname = reqUrl.pathname;
      const method = req.method ?? 'GET';

      // SSE endpoint for live progress
      if (method === 'GET' && pathname === '/api/events') {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive',
        });
        res.write(`data: ${JSON.stringify({ type: 'state', data: getSnapshot() })}\n\n`);
        sseClients.add(res);
        req.on('close', () => {
          sseClients.delete(res);
        });
        return;
      }

      // Current snapshot
      if (method === 'GET' && pathname === '/api/state') {
        sendJson(res, 200, getSnapshot());
        return;
      }

      // Theme catalog endpoint
      if (method === 'GET' && pathname === '/api/themes') {
        sendJson(res, 200, { themes: PLAYER_THEMES });
        return;
      }

      // Queue the built-in interactive demo video for testing full SCORM .zip export
      if (method === 'POST' && pathname === '/api/videos/add-demo') {
        if (!demoAvailable) {
          sendJson(res, 404, { error: 'Built-in demo video asset is not present in assets/demo/.' });
          return;
        }
        const item = await addVideoFromPath(DEMO_VIDEO_PATH, {
          isTempUpload: false,
          originalName: 'demo-walkthrough.mp4',
          captionsPath: demoCaptionsAvailable ? DEMO_CAPTIONS_PATH : undefined,
        });
        item.title = 'Video to SCORM Studio — Demo Walkthrough';
        item.identifier = makeManifestIdentifier(item.title, 'course');
        broadcastState();
        sendJson(res, 200, { item, state: getSnapshot() });
        return;
      }

      // Update global settings or output directory
      if (method === 'PATCH' && pathname === '/api/settings') {
        const body = await readJsonBody<{
          globalSettings?: Partial<ScormSettings>;
          outputDir?: string;
          applyToAll?: boolean;
        }>(req);

        // Check the output folder first, so a bad path changes nothing
        if (typeof body.outputDir === 'string' && body.outputDir.trim()) {
          const wanted = expandHome(body.outputDir);
          const problem = await outputDirProblem(wanted);
          if (problem) {
            sendJson(res, 400, { error: problem });
            return;
          }
          outputDir = wanted;
        }

        if (body.globalSettings) {
          globalSettings = normalizeSettings({ ...globalSettings, ...body.globalSettings });
          if (body.applyToAll) {
            for (const item of items.values()) {
              item.useCustomSettings = false;
              item.customSettings = { ...globalSettings };
            }
          }
        }

        broadcastState();
        sendJson(res, 200, getSnapshot());
        return;
      }

      // Drag-and-drop / folder multipart batch upload (videos + optional matching .srt/.vtt captions)
      if (method === 'POST' && pathname === '/api/videos/upload') {
        const added: QueuedVideoItem[] = [];
        const uploadedCaptions = new Map<string, { tempPath: string; origName: string }>();
        const errors: string[] = [];
        const videoExtSet = new Set<string>(SUPPORTED_VIDEO_EXTENSIONS);
        const capExtSet = new Set<string>(SUPPORTED_CAPTION_EXTENSIONS);

        await new Promise<void>((resolve, reject) => {
          const bb = busboy({ headers: req.headers });
          const fileSaves: Array<Promise<void>> = [];

          bb.on('file', (_field, stream, info) => {
            const origName = path.basename(info.filename || 'video.mp4');
            if (origName.startsWith('.')) {
              stream.resume();
              return;
            }
            const ext = path.extname(origName).toLowerCase();

            if (capExtSet.has(ext)) {
              const tempCapPath = path.join(uploadTempDir, `${crypto.randomUUID()}${ext}`);
              const baseKey = path.basename(origName, ext).toLowerCase();
              fileSaves.push(
                (async () => {
                  const out = (await fs.open(tempCapPath, 'w')).createWriteStream();
                  await new Promise<void>((resWrite, rejWrite) => {
                    stream.pipe(out);
                    out.on('close', () => resWrite());
                    out.on('error', rejWrite);
                    stream.on('error', rejWrite);
                  });
                  uploadedCaptions.set(baseKey, { tempPath: tempCapPath, origName });
                })()
              );
              return;
            }

            if (!videoExtSet.has(ext)) {
              stream.resume();
              errors.push(`Skipped unsupported file "${origName}"`);
              return;
            }

            const tempFilePath = path.join(uploadTempDir, `${crypto.randomUUID()}${ext}`);
            const savePromise = (async () => {
              const out = (await fs.open(tempFilePath, 'w')).createWriteStream();
              await new Promise<void>((resWrite, rejWrite) => {
                stream.pipe(out);
                out.on('close', () => resWrite());
                out.on('error', rejWrite);
                stream.on('error', rejWrite);
              });
              try {
                const item = await addVideoFromPath(tempFilePath, {
                  isTempUpload: true,
                  originalName: origName,
                });
                added.push(item);
              } catch (err) {
                await fs.rm(tempFilePath, { force: true }).catch(() => {});
                errors.push(`${origName}: ${err instanceof Error ? err.message : String(err)}`);
              }
            })();

            fileSaves.push(savePromise);
          });

          bb.on('close', () => {
            Promise.all(fileSaves)
              .then(() => resolve())
              .catch(reject);
          });
          bb.on('error', reject);
          req.pipe(bb);
        });

        // Pair any matching .srt / .vtt files uploaded in the batch (either in this request or already queued)
        if (uploadedCaptions.size > 0) {
          for (const item of items.values()) {
            if (!item.captionsPath) {
              const baseKey = path.basename(item.probe.fileName, path.extname(item.probe.fileName)).toLowerCase();
              const cap = uploadedCaptions.get(baseKey);
              if (cap) {
                item.captionsPath = cap.tempPath;
                item.captionsName = cap.origName;
                item.isTempCaption = true;
                uploadedCaptions.delete(baseKey);
              }
            }
          }
          // Clean up any unmatched caption files
          for (const leftover of uploadedCaptions.values()) {
            await fs.rm(leftover.tempPath, { force: true }).catch(() => {});
          }
        }

        broadcastState();
        sendJson(res, 200, { addedCount: added.length, errors, state: getSnapshot() });
        return;
      }

      // Download all built SCORM packages as a single master bundle .zip
      if (method === 'GET' && pathname === '/api/download-all') {
        const builtItems = Array.from(items.values()).filter(
          (i) => i.status === 'done' && i.outputZipPath && i.outputZipName
        );
        if (builtItems.length === 0) {
          sendJson(res, 404, { error: 'No built SCORM packages available to download yet.' });
          return;
        }
        res.writeHead(200, {
          'Content-Type': 'application/zip',
          'Content-Disposition': 'attachment; filename="all-scorm-packages.zip"',
        });
        const bundle = archiver('zip', { store: true });
        bundle.on('error', () => res.destroy());
        bundle.pipe(res);
        for (const item of builtItems) {
          bundle.file(item.outputZipPath!, { name: item.outputZipName! });
        }
        void bundle.finalize();
        return;
      }

      // Local folder / file scan (zero-copy queuing from local disk)
      if (method === 'POST' && pathname === '/api/videos/scan-path') {
        const body = await readJsonBody<{ targetPath?: string; recursive?: boolean }>(req);
        if (!body.targetPath || !body.targetPath.trim()) {
          sendJson(res, 400, { error: 'Please provide a folder or video file path.' });
          return;
        }
        const resolvedTarget = expandHome(body.targetPath);
        const discovered = await discoverVideos(resolvedTarget, Boolean(body.recursive));
        if (discovered.length === 0) {
          sendJson(res, 404, { error: 'No supported video files found in that folder.' });
          return;
        }

        const added: QueuedVideoItem[] = [];
        const errors: string[] = [];
        for (const d of discovered) {
          try {
            const item = await addVideoFromPath(d.videoPath, {
              isTempUpload: false,
              captionsPath: d.captionsPath,
            });
            added.push(item);
          } catch (err) {
            errors.push(`${path.basename(d.videoPath)}: ${err instanceof Error ? err.message : String(err)}`);
          }
        }

        broadcastState();
        sendJson(res, 200, { addedCount: added.length, errors, state: getSnapshot() });
        return;
      }

      // Find the dead air on several videos and trim their heads and tails to it.
      // Leaves cuts and crop alone. Videos without audio are skipped.
      if (method === 'POST' && pathname === '/api/videos/auto-trim') {
        const body = await readJsonBody<{ videoIds?: string[] }>(req);
        const targets = Array.from(items.values()).filter((it) =>
          body.videoIds && body.videoIds.length ? body.videoIds.includes(it.id) : true
        );
        const results: Array<{ id: string; title: string; trimmedSeconds: number; skipped?: string }> = [];
        for (const item of targets) {
          try {
            const a = await getAudioAnalysis(item);
            if (!a.hasAudio) {
              results.push({ id: item.id, title: item.title, trimmedSeconds: 0, skipped: 'no audio' });
              continue;
            }
            const before = item.editedDurationSeconds;
            const err = applyEdits(item, {
              ...item.edits,
              trimStart: a.suggestedTrimStart,
              trimEnd: a.suggestedTrimEnd,
            });
            results.push({
              id: item.id,
              title: item.title,
              trimmedSeconds: err ? 0 : Math.max(0, Math.round((before - item.editedDurationSeconds) * 10) / 10),
              skipped: err ?? undefined,
            });
            broadcastState();
          } catch (err) {
            results.push({
              id: item.id,
              title: item.title,
              trimmedSeconds: 0,
              skipped: err instanceof Error ? err.message : String(err),
            });
          }
        }
        sendJson(res, 200, { results, state: getSnapshot() });
        return;
      }

      // Use one crop on several videos (webinars from the same platform share a layout)
      if (method === 'POST' && pathname === '/api/videos/apply-crop') {
        const body = await readJsonBody<{ crop?: CropRect | null; videoIds?: string[] }>(req);
        let count = 0;
        for (const item of items.values()) {
          if (body.videoIds && body.videoIds.length && !body.videoIds.includes(item.id)) continue;
          if (!applyEdits(item, { ...item.edits, crop: body.crop ?? null })) count++;
        }
        broadcastState();
        sendJson(res, 200, { updated: count, state: getSnapshot() });
        return;
      }

      // One frame as a JPEG, for the editor when the browser cannot play the source format
      const frameMatch = /^\/api\/videos\/([^/]+)\/frame\.jpg$/.exec(pathname);
      if (method === 'GET' && frameMatch) {
        const item = items.get(frameMatch[1]);
        if (!item) {
          sendJson(res, 404, { error: 'Video item not found.' });
          return;
        }
        const dur = item.probe.durationSeconds || 0;
        const t = Math.max(0, Math.min(Math.max(0, dur - 0.1), Number(reqUrl.searchParams.get('t')) || 0));
        const child = spawn(
          'ffmpeg',
          [
            '-hide_banner', '-loglevel', 'error',
            '-ss', t.toFixed(3), '-i', item.sourcePath,
            '-frames:v', '1', '-vf', "scale='min(1280,iw)':-2",
            '-q:v', '4', '-f', 'image2', '-c:v', 'mjpeg', 'pipe:1',
          ],
          { stdio: ['ignore', 'pipe', 'ignore'] }
        );
        const chunks: Buffer[] = [];
        child.stdout.on('data', (c: Buffer) => chunks.push(c));
        await new Promise<void>((resolve) => {
          child.on('close', () => resolve());
          child.on('error', () => resolve());
        });
        const jpeg = Buffer.concat(chunks);
        if (!jpeg.length) {
          sendJson(res, 500, { error: 'Could not read a frame from this video.' });
          return;
        }
        res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store', 'Content-Length': jpeg.length });
        res.end(jpeg);
        return;
      }

      // Read one video's audio: waveform, silences and suggested trim points
      const analyzeMatch = /^\/api\/videos\/([^/]+)\/analyze-audio$/.exec(pathname);
      if (method === 'POST' && analyzeMatch) {
        const item = items.get(analyzeMatch[1]);
        if (!item) {
          sendJson(res, 404, { error: 'Video item not found.' });
          return;
        }
        sendJson(res, 200, await getAudioAnalysis(item));
        return;
      }

      // Attach captions (.srt / .vtt) to a specific video item
      const captionsMatch = /^\/api\/videos\/([^/]+)\/captions$/.exec(pathname);
      if (captionsMatch) {
        const item = items.get(captionsMatch[1]);
        if (!item) {
          sendJson(res, 404, { error: 'Video item not found.' });
          return;
        }

        if (method === 'DELETE') {
          if (item.isTempCaption && item.captionsPath) {
            await fs.rm(item.captionsPath, { force: true }).catch(() => {});
          }
          item.captionsPath = undefined;
          item.captionsName = undefined;
          item.isTempCaption = false;
          broadcastState();
          sendJson(res, 200, item);
          return;
        }

        if (method === 'POST') {
          const capExtSet = new Set<string>(SUPPORTED_CAPTION_EXTENSIONS);
          await new Promise<void>((resolve, reject) => {
            const bb = busboy({ headers: req.headers });
            const saves: Array<Promise<void>> = [];

            bb.on('file', (_field, stream, info) => {
              const origName = path.basename(info.filename || 'captions.vtt');
              const ext = path.extname(origName).toLowerCase();
              if (!capExtSet.has(ext)) {
                stream.resume();
                reject(new Error('Only .vtt or .srt subtitle files are supported.'));
                return;
              }
              const tempCapPath = path.join(uploadTempDir, `${crypto.randomUUID()}${ext}`);
              saves.push(
                (async () => {
                  const out = (await fs.open(tempCapPath, 'w')).createWriteStream();
                  await new Promise<void>((r, j) => {
                    stream.pipe(out);
                    out.on('close', () => r());
                    out.on('error', j);
                  });
                  if (item.isTempCaption && item.captionsPath) {
                    await fs.rm(item.captionsPath, { force: true }).catch(() => {});
                  }
                  item.captionsPath = tempCapPath;
                  item.captionsName = origName;
                  item.isTempCaption = true;
                })()
              );
            });

            bb.on('close', () => Promise.all(saves).then(() => resolve()).catch(reject));
            bb.on('error', reject);
            req.pipe(bb);
          });

          broadcastState();
          sendJson(res, 200, item);
          return;
        }
      }

      // Download generated SCORM .zip
      const downloadMatch = /^\/api\/videos\/([^/]+)\/download$/.exec(pathname);
      if (method === 'GET' && downloadMatch) {
        const item = items.get(downloadMatch[1]);
        if (!item || !item.outputZipPath || !item.outputZipName) {
          sendJson(res, 404, { error: 'SCORM package has not been built yet.' });
          return;
        }
        const stat = await fs.stat(item.outputZipPath);
        res.writeHead(200, {
          'Content-Type': 'application/zip',
          'Content-Length': stat.size,
          'Content-Disposition': `attachment; filename="${item.outputZipName.replace(/"/g, '')}"`,
        });
        createReadStream(item.outputZipPath).pipe(res);
        return;
      }

      // Download the finished MP4 on its own (edited and compressed, same file as in the .zip)
      const videoDownloadMatch = /^\/api\/videos\/([^/]+)\/video$/.exec(pathname);
      if (method === 'GET' && videoDownloadMatch) {
        const item = items.get(videoDownloadMatch[1]);
        if (!item || !item.outputVideoPath || !item.outputVideoName || !(await fileExists(item.outputVideoPath))) {
          sendJson(res, 404, { error: 'Build this video first, then download its MP4.' });
          return;
        }
        const stat = await fs.stat(item.outputVideoPath);
        res.writeHead(200, {
          'Content-Type': 'video/mp4',
          'Content-Length': stat.size,
          'Content-Disposition': `attachment; filename="${item.outputVideoName.replace(/"/g, '')}"`,
        });
        createReadStream(item.outputVideoPath).pipe(res);
        return;
      }

      // Update or delete a single video item
      const itemMatch = /^\/api\/videos\/([^/]+)$/.exec(pathname);
      if (itemMatch) {
        const id = itemMatch[1];
        const item = items.get(id);
        if (!item) {
          sendJson(res, 404, { error: 'Video item not found.' });
          return;
        }

        if (method === 'PATCH') {
          const body = await readJsonBody<{
            title?: string;
            identifier?: string;
            description?: string;
            useCustomSettings?: boolean;
            customSettings?: Partial<ScormSettings>;
            edits?: Partial<VideoEdits> | null;
          }>(req);

          if (body.edits !== undefined) {
            const err = applyEdits(item, body.edits ?? EMPTY_VIDEO_EDITS);
            if (err) {
              sendJson(res, 400, { error: err });
              return;
            }
          }

          if (typeof body.title === 'string') {
            item.title = body.title.trim() || item.title;
            if (!body.identifier) {
              item.identifier = makeManifestIdentifier(item.title, 'course');
            }
          }
          if (typeof body.identifier === 'string' && body.identifier.trim()) {
            item.identifier = makeManifestIdentifier(body.identifier, 'course');
          }
          if (typeof body.description === 'string') {
            item.description = body.description;
          }
          if (typeof body.useCustomSettings === 'boolean') {
            item.useCustomSettings = body.useCustomSettings;
          }
          if (body.customSettings) {
            item.customSettings = normalizeSettings({ ...item.customSettings, ...body.customSettings });
          }

          broadcastState();
          sendJson(res, 200, item);
          return;
        }

        if (method === 'DELETE') {
          items.delete(id);
          audioCache.delete(id);
          if (item.outputVideoPath) await fs.rm(item.outputVideoPath, { force: true }).catch(() => {});
          if (item.isTempUpload) {
            await fs.rm(item.sourcePath, { force: true }).catch(() => {});
          }
          if (item.isTempCaption && item.captionsPath) {
            await fs.rm(item.captionsPath, { force: true }).catch(() => {});
          }
          broadcastState();
          sendJson(res, 200, { ok: true });
          return;
        }
      }

      // Clear all queued videos
      if (method === 'DELETE' && pathname === '/api/videos') {
        for (const item of items.values()) {
          if (item.isTempUpload) {
            await fs.rm(item.sourcePath, { force: true }).catch(() => {});
          }
          if (item.isTempCaption && item.captionsPath) {
            await fs.rm(item.captionsPath, { force: true }).catch(() => {});
          }
          if (item.outputVideoPath) await fs.rm(item.outputVideoPath, { force: true }).catch(() => {});
        }
        items.clear();
        audioCache.clear();
        broadcastState();
        sendJson(res, 200, getSnapshot());
        return;
      }

      // Trigger batch or single build
      if (method === 'POST' && pathname === '/api/build') {
        if (isBatchRunning) {
          sendJson(res, 409, { error: 'A build is already in progress.' });
          return;
        }
        const body = await readJsonBody<{ videoIds?: string[] }>(req);
        runBuildQueue(body.videoIds).catch((err) => {
          // Last resort: a build problem must never take the server down
          console.error('Build queue error:', err);
          isBatchRunning = false;
          broadcastState();
        });
        sendJson(res, 202, { started: true });
        return;
      }

      // macOS native folder chooser helper
      if (method === 'POST' && pathname === '/api/system/pick-folder') {
        if (process.platform !== 'darwin') {
          sendJson(res, 400, { error: 'Native folder picker is only available on macOS.' });
          return;
        }
        const body = await readJsonBody<{ prompt?: string }>(req);
        const promptText = (body.prompt || 'Select folder').replace(/"/g, '');
        const script = `POSIX path of (choose folder with prompt "${promptText}")`;
        const chosen = await new Promise<string | null>((resolve) => {
          const child = spawn('osascript', ['-e', script]);
          let out = '';
          child.stdout.on('data', (c) => {
            out += c.toString();
          });
          child.on('close', (code) => {
            resolve(code === 0 && out.trim() ? out.trim() : null);
          });
          child.on('error', () => resolve(null));
        });
        sendJson(res, 200, { path: chosen });
        return;
      }

      // Reveal output directory in Finder / File Explorer
      if (method === 'POST' && pathname === '/api/system/reveal-output') {
        await fs.mkdir(outputDir, { recursive: true });
        const opener =
          process.platform === 'darwin'
            ? 'open'
            : process.platform === 'win32'
              ? 'explorer'
              : 'xdg-open';
        spawn(opener, [outputDir], { detached: true, stdio: 'ignore' }).unref();
        sendJson(res, 200, { opened: outputDir });
        return;
      }

      // Live SCORM Sandbox Preview routes: /preview/demo/<asset> and /preview/:id/<asset>
      const previewMatch = /^\/preview\/([^/]+)\/(.+)$/.exec(pathname);
      if (method === 'GET' && previewMatch) {
        const targetId = previewMatch[1];
        const subPath = previewMatch[2];
        const themeOverrideParam = reqUrl.searchParams.get('theme');

        const isDemo = targetId === 'demo';
        const item = isDemo ? undefined : items.get(targetId);

        if (isDemo && !demoAvailable) {
          res.writeHead(404);
          res.end('Demo walkthrough video not found');
          return;
        }
        if (!isDemo && !item) {
          res.writeHead(404);
          res.end('Preview item not found');
          return;
        }

        const baseSettings = isDemo
          ? globalSettings
          : item!.useCustomSettings
            ? item!.customSettings
            : globalSettings;

        const effectiveSettings = normalizeSettings({
          ...baseSettings,
          ...(isValidPlayerTheme(themeOverrideParam) ? { theme: themeOverrideParam } : {}),
        });

        const hasCaptions = isDemo ? demoCaptionsAvailable : Boolean(item!.captionsPath);
        const videoSourcePath = isDemo ? DEMO_VIDEO_PATH : item!.sourcePath;
        const captionSourcePath = isDemo
          ? demoCaptionsAvailable
            ? DEMO_CAPTIONS_PATH
            : undefined
          : item!.captionsPath;

        const playerFiles = generatePlayerFiles({
          metadata: isDemo
            ? {
                title: 'Video to SCORM Studio — Interactive Demo',
                identifier: 'video_to_scorm_demo',
                description: 'Built-in interactive walkthrough video for testing themes & LMS tracking.',
              }
            : {
                title: item!.title,
                identifier: item!.identifier,
                description: item!.description,
              },
          settings: effectiveSettings,
          hasCaptions,
          videoRelPath: 'media/video.mp4',
          captionsRelPath: 'media/captions.vtt',
        });

        if (subPath in playerFiles) {
          let content = playerFiles[subPath as keyof typeof playerFiles];
          if (subPath === 'index.html' && isValidPlayerTheme(themeOverrideParam)) {
            content = content.replace(
              'href="player.css"',
              `href="player.css?theme=${encodeURIComponent(themeOverrideParam)}"`
            );
          }
          const mime = subPath.endsWith('.html')
            ? 'text/html; charset=utf-8'
            : subPath.endsWith('.css')
              ? 'text/css; charset=utf-8'
              : 'application/javascript; charset=utf-8';
          res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-store' });
          res.end(content);
          return;
        }

        if (subPath === 'media/captions.vtt' && captionSourcePath) {
          const raw = await fs.readFile(captionSourcePath, 'utf8');
          const vtt = srtToVtt(raw);
          res.writeHead(200, { 'Content-Type': 'text/vtt; charset=utf-8', 'Cache-Control': 'no-store' });
          res.end(vtt);
          return;
        }

        if (subPath === 'media/video.mp4') {
          await streamFileWithRanges(req, res, videoSourcePath, 'video/mp4');
          return;
        }
      }

      // Serve static frontend files from src/server/public
      const safeRel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      const resolvedStatic = path.resolve(PUBLIC_DIR, safeRel);
      if (resolvedStatic.startsWith(PUBLIC_DIR)) {
        try {
          const stat = await fs.stat(resolvedStatic);
          if (stat.isFile()) {
            const ext = path.extname(resolvedStatic).toLowerCase();
            const mimeMap: Record<string, string> = {
              '.html': 'text/html; charset=utf-8',
              '.css': 'text/css; charset=utf-8',
              '.js': 'application/javascript; charset=utf-8',
              '.svg': 'image/svg+xml',
              '.json': 'application/json',
            };
            const content = await fs.readFile(resolvedStatic);
            res.writeHead(200, {
              'Content-Type': mimeMap[ext] ?? 'application/octet-stream',
              'Cache-Control': 'no-cache',
            });
            res.end(content);
            return;
          }
        } catch {
          // Fall through to 404
        }
      }

      sendJson(res, 404, { error: 'Not found' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!res.headersSent) {
        sendJson(res, 500, { error: msg });
      }
    }
  });

  const cleanup = async () => {
    await fs.rm(uploadTempDir, { recursive: true, force: true }).catch(() => {});
  };
  process.once('SIGINT', () => {
    void cleanup().finally(() => process.exit(0));
  });
  process.once('SIGTERM', () => {
    void cleanup().finally(() => process.exit(0));
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve());
  });

  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;
  return { port: actualPort, server };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const envPort = Number(process.env.PORT) || 3456;
  startServer({ port: envPort }).then(({ port }) => {
    console.log(`\nVideo-to-SCORM Studio running at http://localhost:${port}\n`);
  });
}

