#!/usr/bin/env node
import { Command } from 'commander';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { buildScormPackage, discoverVideos } from '../core/packager.ts';
import { getPlayerTheme, PLAYER_THEMES } from '../core/themes.ts';
import { hasEdits, normalizeEdits, parseTimecode, parseTimeRange } from '../core/edits.ts';
import { analyzeAudio, detectH264Encoder, probeVideo } from '../core/transcoder.ts';
import {
  DEFAULT_SCORM_SETTINGS,
  type CompletionVerb,
  type CompressionPreset,
  type PlayerThemeId,
  type ScormVersion,
  type ScrubMode,
  type TimeRange,
  type VideoEdits,
} from '../core/types.ts';
import { formatDurationHuman, normalizeSettings, slugify } from '../core/utils.ts';
import { startServer } from '../server/index.ts';

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const val = bytes / Math.pow(1024, idx);
  return `${idx === 0 ? val : val.toFixed(1)} ${units[idx]}`;
}

const program = new Command();

program
  .name('video-to-scorm')
  .description(
    'Convert MP4 and video files into SCORM 1.2 / 2004 LMS packages (Cornerstone OnDemand, Absorb LMS, and all major LMSs)'
  )
  .version('1.0.0');

program
  .command('ui')
  .description('Launch the local Web UI with batch drag-and-drop and live SCORM LMS simulator')
  .option('-p, --port <port>', 'Port to listen on', '3456')
  .option('-o, --output <dir>', 'Default output folder for SCORM .zip packages', './output')
  .option('--open', 'Automatically open browser on launch', false)
  .action(async (opts: { port: string; output: string; open?: boolean }) => {
    const requestedPort = Number(opts.port) || 3456;
    const { port } = await startServer({
      port: requestedPort,
      defaultOutputDir: opts.output,
    });
    const url = `http://localhost:${port}`;
    console.log('\n============================================================');
    console.log('  Video to SCORM Studio');
    console.log(`  Web UI:        ${url}`);
    console.log(`  Output Folder: ${path.resolve(opts.output)}`);
    console.log('  Press Ctrl+C to stop');
    console.log('============================================================\n');

    if (opts.open) {
      const opener =
        process.platform === 'darwin'
          ? 'open'
          : process.platform === 'win32'
            ? 'start'
            : 'xdg-open';
      spawn(opener, [url], { detached: true, stdio: 'ignore' }).unref();
    }
  });

program
  .command('convert')
  .description('Batch convert a video file or folder of videos into SCORM .zip packages')
  .argument('<input>', 'Path to a video file or directory containing videos')
  .option('-o, --output <dir>', 'Directory where SCORM .zip files will be saved', './output')
  .option(
    '-c, --completion <percent>',
    'Required percentage of unique video watched to complete (1-100)',
    String(DEFAULT_SCORM_SETTINGS.completionPercentage)
  )
  .option(
    '-s, --scrub <mode>',
    'Scrubbing policy: none | viewed | free',
    DEFAULT_SCORM_SETTINGS.scrubMode
  )
  .option(
    '-t, --theme <theme>',
    'Wrapper theme ID (run "themes" command to list all 15 Standard & Fun themes)',
    DEFAULT_SCORM_SETTINGS.theme
  )
  .option(
    '--scorm <version>',
    'SCORM version: 1.2 | 2004-3rd | 2004-4th',
    DEFAULT_SCORM_SETTINGS.scormVersion
  )
  .option(
    '--compression <preset>',
    'Video sizing/compression: none | 1080p | 720p | 480p',
    DEFAULT_SCORM_SETTINGS.compression
  )
  .option(
    '--status-verb <verb>',
    'LMS completion status verb: completed | passed',
    DEFAULT_SCORM_SETTINGS.completionVerb
  )
  .option('--no-resume', 'Disable saving resume bookmark & watched progress between sessions')
  .option('--no-unlock-on-complete', 'Keep scrubbing restrictions active even after completion')
  .option('--allow-speed', 'Allow learner playback speed selector (0.75x - 2x)', false)
  .option('--autoplay', 'Attempt video autoplay on launch', false)
  .option('--report-score', 'Report watched % as SCORM score (0-100)', false)
  .option('--no-exit-button', 'Hide the Save & Exit button in the player header')
  .option('--title <title>', 'Custom course title (when converting a single video file)')
  .option('--captions <file>', 'Attach .srt or .vtt captions file (when converting a single video file)')
  .option('--auto-trim', 'Find the dead air before and after the talking and trim it off (every video)', false)
  .option('--trim-start <time>', 'Start the video here, e.g. 45 or 1:30 (single video file)')
  .option('--trim-end <time>', 'End the video here, e.g. 58:10 (single video file)')
  .option(
    '--cut <range>',
    'Remove a section from the middle, e.g. 12:00-14:30; repeat for more (single video file)',
    (value: string, prev: string[]) => [...prev, value],
    [] as string[]
  )
  .option('--crop <W:H:X:Y>', 'Keep only this region in pixels, e.g. 1440:1080:0:0 (every video)')
  .option('--slides', 'Optimize for slides and screen shares: 15 fps, speech audio, much smaller files', false)
  .option('--save-mp4', 'Also save the finished .mp4 next to each .zip', false)
  .action(
    async (
      inputPath: string,
      opts: {
        output: string;
        completion: string;
        scrub: ScrubMode;
        theme: PlayerThemeId;
        scorm: ScormVersion;
        compression: CompressionPreset;
        statusVerb: CompletionVerb;
        resume: boolean;
        unlockOnComplete: boolean;
        allowSpeed: boolean;
        autoplay: boolean;
        reportScore: boolean;
        exitButton: boolean;
        title?: string;
        captions?: string;
        autoTrim: boolean;
        trimStart?: string;
        trimEnd?: string;
        cut: string[];
        crop?: string;
        slides: boolean;
        saveMp4: boolean;
      }
    ) => {
      // Validate edit flags up front so a typo fails before any encoding starts
      const fail = (msg: string) => {
        console.error(`Error: ${msg}`);
        process.exit(1);
      };
      const trimStart = opts.trimStart !== undefined ? parseTimecode(opts.trimStart) : null;
      if (opts.trimStart !== undefined && trimStart === null) fail(`--trim-start "${opts.trimStart}" is not a time like 45 or 1:30.`);
      const trimEnd = opts.trimEnd !== undefined ? parseTimecode(opts.trimEnd) : null;
      if (opts.trimEnd !== undefined && trimEnd === null) fail(`--trim-end "${opts.trimEnd}" is not a time like 58:10.`);
      const cuts: TimeRange[] = [];
      for (const c of opts.cut) {
        const r = parseTimeRange(c);
        if (!r) fail(`--cut "${c}" is not a range like 12:00-14:30.`);
        else cuts.push(r);
      }
      let cropPx: { w: number; h: number; x: number; y: number } | null = null;
      if (opts.crop) {
        const m = /^(\d+):(\d+):(\d+):(\d+)$/.exec(opts.crop.trim());
        if (!m) fail(`--crop "${opts.crop}" must be W:H:X:Y in pixels, e.g. 1440:1080:0:0.`);
        else cropPx = { w: Number(m[1]), h: Number(m[2]), x: Number(m[3]), y: Number(m[4]) };
      }
      const perVideoEdits = trimStart !== null || trimEnd !== null || cuts.length > 0;

      const settings = normalizeSettings({
        theme: opts.theme,
        completionPercentage: Number(opts.completion),
        scrubMode: opts.scrub,
        scormVersion: opts.scorm,
        compression: opts.compression,
        completionVerb: opts.statusVerb,
        resumePlayback: opts.resume,
        unlockScrubOnComplete: opts.unlockOnComplete,
        allowPlaybackSpeed: opts.allowSpeed,
        autoplay: opts.autoplay,
        reportScore: opts.reportScore,
        showExitButton: opts.exitButton,
        optimizeForSlides: opts.slides,
      });

      const outDir = path.resolve(opts.output);
      const discovered = await discoverVideos(inputPath);

      if (discovered.length === 0) {
        console.error(`No supported video files found at: ${inputPath}`);
        process.exit(1);
      }
      if (perVideoEdits && discovered.length > 1) {
        fail('--trim-start, --trim-end and --cut work on a single video file. Use --auto-trim for a folder.');
      }

      const activeTheme = getPlayerTheme(settings.theme);
      console.log(`\nFound ${discovered.length} video(s) to package:`);
      console.log(
        `Policy: Theme=${activeTheme.name} (${activeTheme.id}) | ${settings.completionPercentage}% completion | Scrub: ${settings.scrubMode} | SCORM ${settings.scormVersion} | Compression: ${settings.compression}\n`
      );

      let succeeded = 0;
      let failed = 0;

      for (let i = 0; i < discovered.length; i++) {
        const item = discovered[i];
        const title = discovered.length === 1 && opts.title ? opts.title : item.suggestedTitle;
        const captionsPath =
          discovered.length === 1 && opts.captions ? path.resolve(opts.captions) : item.captionsPath;
        const verSuffix = settings.scormVersion === '1.2' ? 'scorm12' : 'scorm2004';
        const zipName = `${slugify(title)}-${verSuffix}.zip`;
        const outputZipPath = path.join(outDir, zipName);

        const prefix = `[${i + 1}/${discovered.length}]`;
        process.stdout.write(`${prefix} ${title} ... `);

        try {
          let edits: VideoEdits | undefined;
          if (opts.autoTrim || perVideoEdits || cropPx) {
            const probe = await probeVideo(item.videoPath);
            edits = { trimStart: trimStart ?? 0, trimEnd: trimEnd ?? null, cuts, crop: null };
            // Dead air fills in whichever end was not set by hand
            if (opts.autoTrim && (trimStart === null || trimEnd === null)) {
              if (process.stdout.isTTY) process.stdout.write('finding dead air... ');
              const a = await analyzeAudio(item.videoPath, probe.durationSeconds);
              if (trimStart === null) edits.trimStart = a.suggestedTrimStart;
              if (trimEnd === null) edits.trimEnd = a.suggestedTrimEnd;
            }
            if (cropPx && probe.width && probe.height) {
              edits.crop = {
                x: cropPx.x / probe.width,
                y: cropPx.y / probe.height,
                width: cropPx.w / probe.width,
                height: cropPx.h / probe.height,
              };
            }
            edits = normalizeEdits(edits, probe.durationSeconds);
          }

          const result = await buildScormPackage({
            inputVideoPath: item.videoPath,
            outputZipPath,
            captionsPath,
            edits,
            saveVideoPath: opts.saveMp4 ? outputZipPath.replace(/\.zip$/i, '.mp4') : undefined,
            metadata: {
              title,
              identifier: title,
            },
            settings,
            onProgress: (_stage, pct, detail) => {
              if (process.stdout.isTTY) {
                process.stdout.clearLine(0);
                process.stdout.cursorTo(0);
                process.stdout.write(`${prefix} ${title} — ${pct}% (${detail})`);
              }
            },
          });

          if (process.stdout.isTTY) {
            process.stdout.clearLine(0);
            process.stdout.cursorTo(0);
          }
          console.log(
            `${prefix} ✓ ${title} -> ${path.basename(result.outputZipPath)} (${formatBytes(result.zipSizeBytes)}, ${
              result.transcoded ? 'transcoded H.264' : 'passthrough'
            }${
              edits && hasEdits(edits)
                ? `, ${formatDurationHuman(result.metadata.durationSeconds ?? 0)} after edits`
                : ''
            })`
          );
          if (result.savedVideoPath) console.log(`${' '.repeat(prefix.length)}   + ${path.basename(result.savedVideoPath)}`);
          succeeded++;
        } catch (err) {
          if (process.stdout.isTTY) {
            process.stdout.clearLine(0);
            process.stdout.cursorTo(0);
          }
          console.error(
            `${prefix} ✗ ${title} FAILED: ${err instanceof Error ? err.message : String(err)}`
          );
          failed++;
        }
      }

      console.log(`\nDone! ${succeeded} succeeded${failed > 0 ? `, ${failed} failed` : ''}.`);
      console.log(`Output directory: ${outDir}\n`);
      if (failed > 0) process.exit(1);
    }
  );

program
  .command('inspect')
  .description('Inspect video file(s) with ffprobe to check codec compatibility and duration')
  .argument('<input>', 'Path to a video file or folder')
  .action(async (inputPath: string) => {
    const encoder = await detectH264Encoder();
    const discovered = await discoverVideos(inputPath);
    console.log(`\nDetected system H.264 encoder: ${encoder}`);
    console.log(`Found ${discovered.length} video file(s):\n`);

    for (const d of discovered) {
      const p = await probeVideo(d.videoPath);
      console.log(`• ${p.fileName}`);
      console.log(
        `  Resolution: ${p.width}x${p.height} | Duration: ${formatDurationHuman(p.durationSeconds)} | Size: ${formatBytes(p.fileSizeBytes)}`
      );
      console.log(
        `  Codecs: video=${p.videoCodec} (${p.pixelFormat}), audio=${p.audioCodec ?? 'none'}`
      );
      console.log(
        `  Pipeline: ${p.isWebReadyMp4 ? 'Instant lossless passthrough' : `Auto-convert via FFmpeg (${encoder})`}`
      );
      if (d.captionsPath) {
        console.log(`  Auto-paired Captions: ${path.basename(d.captionsPath)}`);
      }
      console.log('');
    }
  });

program
  .command('themes')
  .description('List all available SCORM player wrapper themes (Standard & Fun)')
  .action(() => {
    const standard = PLAYER_THEMES.filter((t) => t.category === 'standard');
    const fun = PLAYER_THEMES.filter((t) => t.category === 'fun');

    console.log('\nStandard Wrapper Themes:');
    for (const t of standard) {
      const badge = t.badge ? ` [${t.badge}]` : '';
      console.log(`  • ${t.id.padEnd(18)} ${t.name}${badge} — ${t.tagline}`);
    }
    console.log('\nFun Wrapper Themes:');
    for (const t of fun) {
      const badge = t.badge ? ` [${t.badge}]` : '';
      console.log(`  • ${t.id.padEnd(18)} ${t.name}${badge} — ${t.tagline}`);
    }
    console.log('\nUsage: npm run cli -- convert ./videos --theme load-path\n');
  });

program.parseAsync(process.argv).catch((err) => {
  console.error('Error:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
