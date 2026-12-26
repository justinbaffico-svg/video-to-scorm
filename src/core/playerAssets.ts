import { getPlayerTheme, getPlayerThemeCss } from './themes.ts';
import type { CourseMetadata, ScormSettings } from './types.ts';
import { escapeXml } from './utils.ts';

export interface PlayerBundleInput {
  metadata: CourseMetadata;
  settings: ScormSettings;
  hasCaptions: boolean;
  videoRelPath?: string;
  captionsRelPath?: string;
}

export interface GeneratedPlayerFiles {
  'index.html': string;
  'player.css': string;
  'config.js': string;
  'scorm-driver.js': string;
  'player.js': string;
}

export function generatePlayerFiles(input: PlayerBundleInput): GeneratedPlayerFiles {
  const videoSrc = input.videoRelPath ?? 'media/video.mp4';
  const captionsSrc = input.captionsRelPath ?? 'media/captions.vtt';
  const titleEscaped = escapeXml(input.metadata.title || 'Video Training');
  const theme = getPlayerTheme(input.settings.theme);

  const runtimeConfig = {
    title: input.metadata.title || 'Video Training',
    identifier: input.metadata.identifier,
    description: input.metadata.description || '',
    videoSrc,
    captionsSrc: input.hasCaptions ? captionsSrc : null,
    theme: theme.id,
    settings: {
      ...input.settings,
      theme: theme.id,
    },
  };

  const configJs = `window.SCORM_VIDEO_CONFIG = ${JSON.stringify(runtimeConfig, null, 2)};\n`;
  const kickerHtml = theme.kicker
    ? `<span class="theme-kicker">${escapeXml(theme.kicker)}</span>`
    : '';

  const indexHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0" />
  <meta http-equiv="X-UA-Compatible" content="IE=edge" />
  <title>${titleEscaped}</title>
  <link rel="stylesheet" href="player.css" />
</head>
<body>
  <div id="app" class="player-shell" data-theme="${escapeXml(theme.id)}">
    <header class="top-bar">
      <div class="course-info">
        ${kickerHtml}
        <h1 id="course-title" class="course-title">${titleEscaped}</h1>
      </div>
      <div class="top-actions">
        <div id="status-pill" class="status-pill status-incomplete" role="status" aria-live="polite">
          <span class="status-dot"></span>
          <span id="status-text">Watched 0% · Goal ${input.settings.completionPercentage}%</span>
        </div>
        <button id="exit-btn" class="exit-btn" type="button" title="Save progress and exit course"${
          input.settings.showExitButton ? '' : ' hidden'
        }>
          Save &amp; Exit
        </button>
      </div>
    </header>

    <main class="stage-wrap">
      <div id="video-container" class="video-container">
        <video
          id="scorm-video"
          class="video-element"
          playsinline
          preload="metadata"
          controlslist="nodownload noplaybackrate"
          disablepictureinpicture
          oncontextmenu="return false;"
        >
          <source src="${escapeXml(videoSrc)}" type="video/mp4" />
          ${
            input.hasCaptions
              ? `<track id="caption-track" kind="captions" label="Captions" srclang="en" src="${escapeXml(captionsSrc)}" default />`
              : ''
          }
          Your browser does not support HTML5 video playback.
        </video>

        <button id="big-play-btn" class="big-play-btn" type="button" aria-label="Play video">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M8 5.14v13.72a1 1 0 0 0 1.52.85l11.04-6.86a1 1 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14z" fill="currentColor"/>
          </svg>
        </button>

        <div id="resume-banner" class="resume-banner" hidden>
          <span id="resume-text">Resumed where you left off</span>
          <button id="restart-btn" class="banner-link" type="button">Start over</button>
        </div>

        <div id="toast" class="player-toast" role="alert" aria-live="assertive" hidden></div>

        <div id="controls-bar" class="controls-bar">
          <div
            id="timeline"
            class="timeline"
            role="slider"
            aria-label="Video progress"
            aria-valuemin="0"
            aria-valuemax="100"
            aria-valuenow="0"
            tabindex="0"
          >
            <div class="timeline-track">
              <div id="timeline-buffered" class="timeline-buffered"></div>
              <div id="timeline-viewed" class="timeline-viewed" title="Furthest watched point"></div>
              <div id="timeline-current" class="timeline-current"></div>
              <div id="timeline-goal-marker" class="timeline-goal-marker" title="Completion goal"></div>
              <div id="timeline-thumb" class="timeline-thumb"></div>
            </div>
            <div id="timeline-tooltip" class="timeline-tooltip" hidden>00:00</div>
          </div>

          <div class="controls-row">
            <div class="controls-left">
              <button id="play-toggle-btn" class="ctrl-btn" type="button" aria-label="Play">
                <svg id="icon-play" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M8 5v14l11-7z" fill="currentColor"/>
                </svg>
                <svg id="icon-pause" viewBox="0 0 24 24" aria-hidden="true" hidden>
                  <path d="M6 5h4v14H6zm8 0h4v14h-4z" fill="currentColor"/>
                </svg>
              </button>

              <button id="rewind-btn" class="ctrl-btn" type="button" aria-label="Rewind 10 seconds" title="Back 10s">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z" fill="currentColor"/>
                </svg>
              </button>

              <div class="volume-group">
                <button id="mute-btn" class="ctrl-btn" type="button" aria-label="Mute">
                  <svg id="icon-vol-on" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z" fill="currentColor"/>
                  </svg>
                  <svg id="icon-vol-off" viewBox="0 0 24 24" aria-hidden="true" hidden>
                    <path d="M16.5 12A4.5 4.5 0 0 0 14 7.97v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51A8.796 8.796 0 0 0 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06a8.99 8.99 0 0 0 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z" fill="currentColor"/>
                  </svg>
                </button>
                <input id="volume-slider" class="volume-slider" type="range" min="0" max="1" step="0.05" value="1" aria-label="Volume" />
              </div>

              <div class="time-display">
                <span id="current-time">00:00</span>
                <span class="time-sep">/</span>
                <span id="duration-time">00:00</span>
              </div>
            </div>

            <div class="controls-right">
              <span id="scrub-badge" class="scrub-badge" title="Scrubbing policy"></span>

              <select id="speed-select" class="speed-select" aria-label="Playback speed" hidden>
                <option value="0.75">0.75x</option>
                <option value="1" selected>1x</option>
                <option value="1.25">1.25x</option>
                <option value="1.5">1.5x</option>
                <option value="2">2x</option>
              </select>

              <button id="captions-btn" class="ctrl-btn" type="button" aria-label="Toggle captions" title="Captions"${
                input.hasCaptions ? '' : ' hidden'
              }>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M19 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zm-8 7H9.5v-.5h-2v3h2V13H11v1a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v1zm7 0h-1.5v-.5h-2v3h2V13H18v1a1 1 0 0 1-1 1h-3a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v1z" fill="currentColor"/>
                </svg>
              </button>

              <button id="fullscreen-btn" class="ctrl-btn" type="button" aria-label="Toggle fullscreen" title="Fullscreen">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z" fill="currentColor"/>
                </svg>
              </button>
            </div>
          </div>
        </div>
      </div>
    </main>

    <div id="exited-overlay" class="exited-overlay" hidden>
      <div class="exited-card">
        <div id="exited-icon" class="exited-icon">✓</div>
        <h2 id="exited-heading">Progress Saved</h2>
        <p id="exited-message">Your progress has been saved to the LMS. You may safely close this window.</p>
      </div>
    </div>
  </div>

  <script src="config.js"></script>
  <script src="scorm-driver.js"></script>
  <script src="player.js"></script>
</body>
</html>
`;

  const playerCss = `${PLAYER_BASE_CSS}\n${getPlayerThemeCss(theme.id)}`;

  return {
    'index.html': indexHtml,
    'player.css': playerCss,
    'config.js': configJs,
    'scorm-driver.js': SCORM_DRIVER_JS,
    'player.js': PLAYER_JS,
  };
}

const PLAYER_BASE_CSS = `:root {
  --p-bg: #0b0f19;
  --p-text: #f8fafc;
  --p-font-heading: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  --p-font-body: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  --p-header-bg: #111827;
  --p-header-border: rgba(255, 255, 255, 0.08);
  --p-header-text: #f1f5f9;
  --p-title-size: 15px;
  --p-title-tracking: 0;
  --p-title-transform: none;
  --p-kicker-bg: rgba(59, 130, 246, 0.18);
  --p-kicker-text: #93c5fd;
  --p-kicker-border: rgba(59, 130, 246, 0.45);
  --p-pill-bg: rgba(59, 130, 246, 0.14);
  --p-pill-text: #93c5fd;
  --p-pill-border: rgba(59, 130, 246, 0.32);
  --p-pill-dot: #60a5fa;
  --p-done-bg: rgba(16, 185, 129, 0.18);
  --p-done-text: #6ee7b7;
  --p-done-border: rgba(16, 185, 129, 0.4);
  --p-done-dot: #10b981;
  --p-exit-bg: rgba(255, 255, 255, 0.06);
  --p-exit-text: #e2e8f0;
  --p-exit-border: rgba(255, 255, 255, 0.18);
  --p-exit-hover-bg: rgba(255, 255, 255, 0.14);
  --p-exit-hover-text: #ffffff;
  --p-exit-hover-border: rgba(255, 255, 255, 0.3);
  --p-exit-radius: 6px;
  --p-stage-bg: #05070c;
  --p-stage-pad: 0px;
  --p-video-radius: 0px;
  --p-video-border: none;
  --p-video-shadow: none;
  --p-play-bg: rgba(15, 23, 42, 0.82);
  --p-play-border: 2px solid rgba(255, 255, 255, 0.25);
  --p-play-color: #ffffff;
  --p-play-hover-bg: rgba(37, 99, 235, 0.9);
  --p-play-hover-color: #ffffff;
  --p-play-radius: 50%;
  --p-controls-scrim: linear-gradient(to top, rgba(3, 7, 18, 0.94) 0%, rgba(3, 7, 18, 0.68) 60%, transparent 100%);
  --p-track-bg: rgba(255, 255, 255, 0.18);
  --p-buffered-bg: rgba(255, 255, 255, 0.22);
  --p-viewed-bg: rgba(96, 165, 250, 0.42);
  --p-current-bg: #3b82f6;
  --p-completed-bg: #10b981;
  --p-goal-color: rgba(250, 204, 21, 0.85);
  --p-thumb-bg: #ffffff;
  --p-ctrl-text: #f1f5f9;
  --p-ctrl-hover-bg: rgba(255, 255, 255, 0.12);
  --p-ctrl-active: #60a5fa;
  --p-volume-accent: #3b82f6;
  --p-time-text: #cbd5e1;
  --p-time-sep: #64748b;
  --p-badge-bg: rgba(255, 255, 255, 0.07);
  --p-badge-text: #94a3b8;
  --p-badge-border: rgba(255, 255, 255, 0.1);
  --p-select-bg: rgba(15, 23, 42, 0.85);
  --p-select-text: #e2e8f0;
  --p-select-border: rgba(255, 255, 255, 0.18);
  --p-toast-bg: rgba(15, 23, 42, 0.94);
  --p-toast-border: rgba(251, 191, 36, 0.45);
  --p-toast-text: #fde68a;
  --p-exited-backdrop: rgba(9, 13, 22, 0.96);
  --p-exited-bg: #111827;
  --p-exited-border: rgba(255, 255, 255, 0.1);
  --p-exited-text: #f8fafc;
  --p-exited-muted: #94a3b8;
  --p-exited-icon-bg: rgba(16, 185, 129, 0.18);
  --p-exited-icon-color: #34d399;
}

*, *::before, *::after {
  box-sizing: border-box;
}

html, body {
  margin: 0;
  padding: 0;
  width: 100%;
  height: 100%;
  background: var(--p-bg);
  color: var(--p-text);
  font-family: var(--p-font-body);
  overflow: hidden;
  user-select: none;
  -webkit-user-select: none;
}

[hidden] {
  display: none !important;
}

.player-shell {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  background: var(--p-bg);
}

.top-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 18px;
  background: var(--p-header-bg);
  border-bottom: 1px solid var(--p-header-border);
  flex-shrink: 0;
  z-index: 10;
}

.course-info {
  min-width: 0;
  flex: 1;
  display: flex;
  align-items: center;
  gap: 10px;
}

.theme-kicker {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 4px;
  font-family: var(--p-font-heading);
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  background: var(--p-kicker-bg);
  color: var(--p-kicker-text);
  border: 1px solid var(--p-kicker-border);
  flex-shrink: 0;
}

.course-title {
  margin: 0;
  font-family: var(--p-font-heading);
  font-size: var(--p-title-size);
  font-weight: 700;
  letter-spacing: var(--p-title-tracking);
  text-transform: var(--p-title-transform);
  color: var(--p-header-text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.top-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}

.status-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 5px 11px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.01em;
  transition: background-color 0.25s ease, color 0.25s ease, border-color 0.25s ease;
}

.status-incomplete {
  background: var(--p-pill-bg);
  color: var(--p-pill-text);
  border: 1px solid var(--p-pill-border);
}

.status-incomplete .status-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--p-pill-dot);
}

.status-completed {
  background: var(--p-done-bg);
  color: var(--p-done-text);
  border: 1px solid var(--p-done-border);
}

.status-completed .status-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--p-done-dot);
  box-shadow: 0 0 8px var(--p-done-dot);
}

.exit-btn {
  appearance: none;
  border: 1px solid var(--p-exit-border);
  background: var(--p-exit-bg);
  color: var(--p-exit-text);
  font-family: var(--p-font-body);
  font-size: 12px;
  font-weight: 600;
  padding: 6px 12px;
  border-radius: var(--p-exit-radius);
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
}

.exit-btn:hover {
  background: var(--p-exit-hover-bg);
  color: var(--p-exit-hover-text);
  border-color: var(--p-exit-hover-border);
}

.stage-wrap {
  flex: 1;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--p-stage-bg);
  padding: var(--p-stage-pad);
  position: relative;
}

.video-container {
  position: relative;
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #000;
  border-radius: var(--p-video-radius);
  border: var(--p-video-border);
  box-shadow: var(--p-video-shadow);
  overflow: hidden;
}

.video-container:fullscreen,
.video-container:-webkit-full-screen {
  border: none !important;
  border-radius: 0 !important;
  box-shadow: none !important;
}

.video-element {
  width: 100%;
  height: 100%;
  max-height: 100%;
  object-fit: contain;
  outline: none;
}

.big-play-btn {
  position: absolute;
  width: 72px;
  height: 72px;
  border-radius: var(--p-play-radius);
  border: var(--p-play-border);
  background: var(--p-play-bg);
  color: var(--p-play-color);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  backdrop-filter: blur(8px);
  transition: transform 0.18s ease, background 0.18s ease, color 0.18s ease;
  z-index: 4;
}

.big-play-btn svg {
  width: 34px;
  height: 34px;
  margin-left: 3px;
}

.big-play-btn:hover {
  transform: scale(1.07);
  background: var(--p-play-hover-bg);
  color: var(--p-play-hover-color);
}

.resume-banner {
  position: absolute;
  top: 16px;
  left: 50%;
  transform: translateX(-50%);
  background: rgba(15, 23, 42, 0.92);
  border: 1px solid rgba(148, 163, 184, 0.28);
  color: #e2e8f0;
  padding: 7px 14px;
  border-radius: 999px;
  font-size: 12.5px;
  display: flex;
  align-items: center;
  gap: 10px;
  z-index: 6;
  backdrop-filter: blur(8px);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
}

.banner-link {
  background: none;
  border: none;
  color: var(--p-ctrl-active);
  font-weight: 600;
  font-size: 12.5px;
  cursor: pointer;
  padding: 0;
  text-decoration: underline;
}

.player-toast {
  position: absolute;
  bottom: 84px;
  left: 50%;
  transform: translateX(-50%);
  background: var(--p-toast-bg);
  border: 1px solid var(--p-toast-border);
  color: var(--p-toast-text);
  padding: 8px 14px;
  border-radius: 8px;
  font-size: 12.5px;
  font-weight: 500;
  z-index: 7;
  pointer-events: none;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
  white-space: nowrap;
}

.controls-bar {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  padding: 22px 16px 12px;
  background: var(--p-controls-scrim);
  transition: opacity 0.25s ease;
  z-index: 5;
}

.video-container.controls-idle .controls-bar {
  opacity: 0;
}

.video-container.controls-idle {
  cursor: none;
}

.timeline {
  position: relative;
  height: 18px;
  display: flex;
  align-items: center;
  cursor: pointer;
  margin-bottom: 6px;
  outline: none;
}

.timeline.scrub-locked {
  cursor: not-allowed;
}

.timeline-track {
  position: relative;
  width: 100%;
  height: 5px;
  background: var(--p-track-bg);
  border-radius: 999px;
  transition: height 0.12s ease;
}

.timeline:hover .timeline-track {
  height: 7px;
}

.timeline-buffered {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 0%;
  background: var(--p-buffered-bg);
  border-radius: 999px;
}

.timeline-viewed {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 0%;
  background: var(--p-viewed-bg);
  border-radius: 999px;
}

.timeline-current {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 0%;
  background: var(--p-current-bg);
  border-radius: 999px;
}

.status-completed-theme .timeline-current {
  background: var(--p-completed-bg);
}

.timeline-goal-marker {
  position: absolute;
  top: -3px;
  bottom: -3px;
  width: 2.5px;
  background: var(--p-goal-color);
  border-radius: 1px;
  transform: translateX(-1px);
  pointer-events: none;
}

.timeline-thumb {
  position: absolute;
  top: 50%;
  left: 0%;
  width: 13px;
  height: 13px;
  border-radius: 50%;
  background: var(--p-thumb-bg);
  box-shadow: 0 1px 5px rgba(0, 0, 0, 0.55);
  transform: translate(-50%, -50%) scale(0.85);
  transition: transform 0.12s ease;
  pointer-events: none;
}

.timeline:hover .timeline-thumb {
  transform: translate(-50%, -50%) scale(1.1);
}

.timeline.scrub-locked .timeline-thumb {
  display: none;
}

.timeline-tooltip {
  position: absolute;
  bottom: 22px;
  transform: translateX(-50%);
  background: rgba(15, 23, 42, 0.95);
  color: #f8fafc;
  font-size: 11px;
  font-weight: 600;
  padding: 3px 7px;
  border-radius: 4px;
  pointer-events: none;
  white-space: nowrap;
  border: 1px solid rgba(255, 255, 255, 0.12);
}

.controls-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.controls-left,
.controls-right {
  display: flex;
  align-items: center;
  gap: 8px;
}

.ctrl-btn {
  appearance: none;
  background: transparent;
  border: none;
  color: var(--p-ctrl-text);
  width: 34px;
  height: 34px;
  border-radius: 6px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  padding: 0;
  transition: background 0.15s ease, color 0.15s ease;
}

.ctrl-btn:hover {
  background: var(--p-ctrl-hover-bg);
}

.ctrl-btn.active {
  color: var(--p-ctrl-active);
}

.ctrl-btn svg {
  width: 21px;
  height: 21px;
}

.volume-group {
  display: flex;
  align-items: center;
  gap: 4px;
}

.volume-slider {
  width: 68px;
  accent-color: var(--p-volume-accent);
  cursor: pointer;
}

.time-display {
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
  color: var(--p-time-text);
  margin-left: 4px;
}

.time-sep {
  margin: 0 3px;
  color: var(--p-time-sep);
}

.scrub-badge {
  font-size: 11px;
  font-weight: 600;
  color: var(--p-badge-text);
  background: var(--p-badge-bg);
  border: 1px solid var(--p-badge-border);
  padding: 3px 8px;
  border-radius: 999px;
}

.speed-select {
  background: var(--p-select-bg);
  color: var(--p-select-text);
  border: 1px solid var(--p-select-border);
  border-radius: 5px;
  padding: 3px 6px;
  font-size: 12px;
  cursor: pointer;
}

.exited-overlay {
  position: fixed;
  inset: 0;
  background: var(--p-exited-backdrop);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 50;
  padding: 20px;
}

.exited-card {
  max-width: 420px;
  text-align: center;
  background: var(--p-exited-bg);
  color: var(--p-exited-text);
  border: 1px solid var(--p-exited-border);
  border-radius: 14px;
  padding: 32px 28px;
}

.exited-icon {
  width: 52px;
  height: 52px;
  border-radius: 50%;
  background: var(--p-exited-icon-bg);
  color: var(--p-exited-icon-color);
  font-size: 24px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 14px;
}

.exited-card h2 {
  margin: 0 0 8px;
  font-family: var(--p-font-heading);
  font-size: 19px;
}

.exited-card p {
  margin: 0;
  font-size: 14px;
  color: var(--p-exited-muted);
  line-height: 1.5;
}

@media (max-width: 640px) {
  .scrub-badge,
  .volume-slider,
  .theme-kicker {
    display: none;
  }
  .top-bar {
    padding: 8px 12px;
  }
  .course-title {
    font-size: 13.5px;
  }
  .stage-wrap {
    padding: 6px;
  }
}
`;

const SCORM_DRIVER_JS = `(function () {
  'use strict';

  function safeFindApi(win, apiName) {
    var attempts = 0;
    var current = win;
    while (current && attempts < 500) {
      attempts++;
      try {
        if (current[apiName]) return current[apiName];
        if (current.parent && current.parent !== current) {
          current = current.parent;
        } else {
          break;
        }
      } catch (_err) {
        break;
      }
    }
    return null;
  }

  function locateScormApi(preferredVersion) {
    var try2004First = preferredVersion && preferredVersion.indexOf('2004') === 0;
    var order = try2004First ? ['2004', '1.2'] : ['1.2', '2004'];

    for (var i = 0; i < order.length; i++) {
      var ver = order[i];
      var apiName = ver === '2004' ? 'API_1484_11' : 'API';
      var api = safeFindApi(window, apiName);
      if (!api) {
        try {
          if (window.opener) {
            api = safeFindApi(window.opener, apiName);
          }
        } catch (_e) {
          // Cross-origin opener safe ignore
        }
      }
      if (api) {
        return { version: ver, api: api };
      }
    }
    return { version: 'standalone', api: null };
  }

  function formatScorm12Time(totalSeconds) {
    var sec = Math.max(0, Number(totalSeconds) || 0);
    var hours = Math.min(9999, Math.floor(sec / 3600));
    var mins = Math.floor((sec % 3600) / 60);
    var rem = (sec % 60).toFixed(2);
    var pad2 = function (n) { return (n < 10 ? '0' : '') + n; };
    var pad4 = function (n) {
      var s = String(n);
      while (s.length < 4) s = '0' + s;
      return s;
    };
    var remStr = Number(rem) < 10 ? '0' + rem : String(rem);
    return pad4(hours) + ':' + pad2(mins) + ':' + remStr;
  }

  function formatScorm2004Time(totalSeconds) {
    var sec = Math.max(0, Number(totalSeconds) || 0);
    var hours = Math.floor(sec / 3600);
    var mins = Math.floor((sec % 3600) / 60);
    var rem = Math.round((sec % 60) * 100) / 100;
    var out = 'PT';
    if (hours > 0) out += hours + 'H';
    if (mins > 0) out += mins + 'M';
    out += rem + 'S';
    return out;
  }

  function ScormDriver(config) {
    this.config = config || {};
    this.settings = (config && config.settings) || {};
    this.storageKey = 'scorm_standalone_' + ((config && config.identifier) || 'default');
    this.connection = locateScormApi(this.settings.scormVersion || '1.2');
    this.version = this.connection.version;
    this.api = this.connection.api;
    this.initialized = false;
    this.terminated = false;
    this.sessionStartMs = Date.now();
    this.alreadyCompleted = false;
  }

  ScormDriver.prototype.init = function () {
    if (this.initialized) return true;

    if (this.version === '1.2' && this.api) {
      var res12 = String(this.api.LMSInitialize(''));
      this.initialized = res12 === 'true' || res12 === '1';
      if (this.initialized) {
        var status12 = String(this.getValue('cmi.core.lesson_status') || '').toLowerCase();
        if (status12 === 'completed' || status12 === 'passed') {
          this.alreadyCompleted = true;
        } else if (!status12 || status12 === 'not attempted' || status12 === 'unknown') {
          this.setValue('cmi.core.lesson_status', 'incomplete');
          this.setValue('cmi.core.exit', this.settings.resumePlayback ? 'suspend' : '');
          this.commit();
        }
      }
      return this.initialized;
    }

    if (this.version === '2004' && this.api) {
      var res2004 = String(this.api.Initialize(''));
      this.initialized = res2004 === 'true' || res2004 === '1';
      if (this.initialized) {
        var comp = String(this.getValue('cmi.completion_status') || '').toLowerCase();
        var succ = String(this.getValue('cmi.success_status') || '').toLowerCase();
        if (comp === 'completed' || succ === 'passed') {
          this.alreadyCompleted = true;
        } else if (!comp || comp === 'not attempted' || comp === 'unknown') {
          this.setValue('cmi.completion_status', 'incomplete');
          this.setValue('cmi.exit', this.settings.resumePlayback ? 'suspend' : 'normal');
          this.commit();
        }
      }
      return this.initialized;
    }

    // Standalone / preview fallback using localStorage
    this.initialized = true;
    var localState = this._readLocal();
    if (localState && localState.completed) {
      this.alreadyCompleted = true;
    }
    return true;
  };

  ScormDriver.prototype.getValue = function (key) {
    if (!this.initialized || this.terminated) return '';
    try {
      if (this.version === '1.2' && this.api) return String(this.api.LMSGetValue(key) || '');
      if (this.version === '2004' && this.api) return String(this.api.GetValue(key) || '');
    } catch (_e) {
      return '';
    }
    return '';
  };

  ScormDriver.prototype.setValue = function (key, value) {
    if (!this.initialized || this.terminated) return false;
    var strVal = String(value);
    try {
      if (this.version === '1.2' && this.api) {
        return String(this.api.LMSSetValue(key, strVal)) === 'true';
      }
      if (this.version === '2004' && this.api) {
        return String(this.api.SetValue(key, strVal)) === 'true';
      }
    } catch (_e) {
      return false;
    }
    return true;
  };

  ScormDriver.prototype.commit = function () {
    if (!this.initialized || this.terminated) return false;
    try {
      if (this.version === '1.2' && this.api) return String(this.api.LMSCommit('')) === 'true';
      if (this.version === '2004' && this.api) return String(this.api.Commit('')) === 'true';
    } catch (_e) {
      return false;
    }
    return true;
  };

  ScormDriver.prototype._readLocal = function () {
    try {
      var raw = window.localStorage.getItem(this.storageKey);
      return raw ? JSON.parse(raw) : null;
    } catch (_e) {
      return null;
    }
  };

  ScormDriver.prototype._writeLocal = function (data) {
    try {
      window.localStorage.setItem(this.storageKey, JSON.stringify(data));
    } catch (_e) {
      // Ignore private mode storage errors
    }
  };

  ScormDriver.prototype.loadProgress = function () {
    var rawSuspend = '';
    var rawLocation = '';

    if (this.version === '1.2') {
      rawSuspend = this.getValue('cmi.suspend_data');
      rawLocation = this.getValue('cmi.core.lesson_location');
    } else if (this.version === '2004') {
      rawSuspend = this.getValue('cmi.suspend_data');
      rawLocation = this.getValue('cmi.location');
    } else {
      var local = this._readLocal();
      if (local) {
        rawSuspend = local.suspendData || '';
        rawLocation = local.location || '';
      }
    }

    var parsed = {
      position: 0,
      maxViewed: 0,
      completed: this.alreadyCompleted,
      rangesStr: '',
    };

    if (rawSuspend) {
      try {
        var obj = JSON.parse(rawSuspend);
        if (obj && typeof obj === 'object') {
          parsed.position = Number(obj.p) || 0;
          parsed.maxViewed = Number(obj.m) || 0;
          parsed.completed = Boolean(obj.c) || this.alreadyCompleted;
          parsed.rangesStr = typeof obj.r === 'string' ? obj.r : '';
        }
      } catch (_e) {
        // Ignore malformed legacy suspend_data
      }
    }

    if (!parsed.position && rawLocation) {
      var locNum = parseFloat(rawLocation);
      if (isFinite(locNum) && locNum > 0) {
        parsed.position = locNum;
      }
    }

    if (parsed.completed) {
      this.alreadyCompleted = true;
    }

    return parsed;
  };

  ScormDriver.prototype.saveProgress = function (state, forceCommit) {
    if (!this.initialized || this.terminated) return;

    var isDone = Boolean(state.completed) || this.alreadyCompleted;
    if (isDone) this.alreadyCompleted = true;

    var posRounded = Math.round((Number(state.position) || 0) * 10) / 10;
    var maxRounded = Math.round((Number(state.maxViewed) || 0) * 10) / 10;
    var pctRounded = Math.min(100, Math.max(0, Math.round(Number(state.watchedPercent) || 0)));

    var suspendPayload = JSON.stringify({
      v: 1,
      p: posRounded,
      m: maxRounded,
      c: isDone ? 1 : 0,
      r: state.rangesStr || '',
    });

    var elapsedSec = (Date.now() - this.sessionStartMs) / 1000;
    var verb = this.settings.completionVerb === 'passed' ? 'passed' : 'completed';

    if (this.version === '1.2') {
      if (this.settings.resumePlayback) {
        this.setValue('cmi.core.lesson_location', String(posRounded));
        // Enforce SCORM 1.2 4096-character limit
        if (suspendPayload.length <= 4090) {
          this.setValue('cmi.suspend_data', suspendPayload);
        }
      }
      if (this.settings.reportScore) {
        var score12 = isDone ? 100 : pctRounded;
        this.setValue('cmi.core.score.min', '0');
        this.setValue('cmi.core.score.max', '100');
        this.setValue('cmi.core.score.raw', String(score12));
      }
      if (isDone) {
        this.setValue('cmi.core.lesson_status', verb);
        this.setValue('cmi.core.exit', '');
      } else {
        this.setValue('cmi.core.lesson_status', 'incomplete');
        this.setValue('cmi.core.exit', this.settings.resumePlayback ? 'suspend' : '');
      }
      this.setValue('cmi.core.session_time', formatScorm12Time(elapsedSec));
    } else if (this.version === '2004') {
      if (this.settings.resumePlayback) {
        this.setValue('cmi.location', String(posRounded));
        this.setValue('cmi.suspend_data', suspendPayload);
      }
      var scaled = Math.round((pctRounded / 100) * 100) / 100;
      this.setValue('cmi.progress_measure', String(isDone ? 1 : scaled));
      if (this.settings.reportScore) {
        var score2004 = isDone ? 100 : pctRounded;
        this.setValue('cmi.score.min', '0');
        this.setValue('cmi.score.max', '100');
        this.setValue('cmi.score.raw', String(score2004));
        this.setValue('cmi.score.scaled', String(isDone ? 1 : scaled));
      }
      if (isDone) {
        this.setValue('cmi.completion_status', 'completed');
        if (verb === 'passed' || this.settings.reportScore) {
          this.setValue('cmi.success_status', 'passed');
        }
        this.setValue('cmi.exit', 'normal');
      } else {
        this.setValue('cmi.completion_status', 'incomplete');
        this.setValue('cmi.exit', this.settings.resumePlayback ? 'suspend' : 'normal');
      }
      this.setValue('cmi.session_time', formatScorm2004Time(elapsedSec));
    } else {
      this._writeLocal({
        location: String(posRounded),
        suspendData: this.settings.resumePlayback ? suspendPayload : '',
        completed: isDone,
      });
    }

    if (forceCommit) {
      this.commit();
    }
  };

  ScormDriver.prototype.terminate = function (finalState) {
    if (this.terminated || !this.initialized) return;
    if (finalState) {
      this.saveProgress(finalState, true);
    } else {
      this.commit();
    }
    try {
      if (this.version === '1.2' && this.api) {
        this.api.LMSFinish('');
      } else if (this.version === '2004' && this.api) {
        this.api.Terminate('');
      }
    } catch (_e) {
      // Safe ignore on window teardown
    }
    this.terminated = true;
  };

  window.ScormDriver = ScormDriver;
})();
`;

const PLAYER_JS = `(function () {
  'use strict';

  var config = window.SCORM_VIDEO_CONFIG || { settings: {} };
  var settings = config.settings || {};
  var completionGoal = Math.min(100, Math.max(1, Number(settings.completionPercentage) || 90));
  var baseScrubMode = settings.scrubMode || 'viewed';
  var unlockOnComplete = settings.unlockScrubOnComplete !== false;
  var resumePlayback = settings.resumePlayback !== false;
  var allowPlaybackSpeed = Boolean(settings.allowPlaybackSpeed);

  var scorm = new window.ScormDriver(config);
  scorm.init();
  var saved = scorm.loadProgress();

  // Interval tracking state
  var watchedRanges = parseRanges(saved.rangesStr);
  var maxViewedTime = Number(saved.maxViewed) || 0;
  var isCompleted = Boolean(saved.completed);
  var lastPlayhead = 0;
  var isEnforcingSeek = false;
  var lastCommitMs = Date.now();
  var toastTimer = null;
  var idleTimer = null;

  // DOM Elements
  var shell = document.getElementById('app');
  var container = document.getElementById('video-container');
  var video = document.getElementById('scorm-video');
  var bigPlayBtn = document.getElementById('big-play-btn');
  var playToggleBtn = document.getElementById('play-toggle-btn');
  var iconPlay = document.getElementById('icon-play');
  var iconPause = document.getElementById('icon-pause');
  var rewindBtn = document.getElementById('rewind-btn');
  var muteBtn = document.getElementById('mute-btn');
  var iconVolOn = document.getElementById('icon-vol-on');
  var iconVolOff = document.getElementById('icon-vol-off');
  var volumeSlider = document.getElementById('volume-slider');
  var currentTimeEl = document.getElementById('current-time');
  var durationTimeEl = document.getElementById('duration-time');
  var timeline = document.getElementById('timeline');
  var timelineBuffered = document.getElementById('timeline-buffered');
  var timelineViewed = document.getElementById('timeline-viewed');
  var timelineCurrent = document.getElementById('timeline-current');
  var timelineGoalMarker = document.getElementById('timeline-goal-marker');
  var timelineThumb = document.getElementById('timeline-thumb');
  var timelineTooltip = document.getElementById('timeline-tooltip');
  var statusPill = document.getElementById('status-pill');
  var statusText = document.getElementById('status-text');
  var scrubBadge = document.getElementById('scrub-badge');
  var speedSelect = document.getElementById('speed-select');
  var captionsBtn = document.getElementById('captions-btn');
  var fullscreenBtn = document.getElementById('fullscreen-btn');
  var exitBtn = document.getElementById('exit-btn');
  var exitedOverlay = document.getElementById('exited-overlay');
  var exitedHeading = document.getElementById('exited-heading');
  var exitedMessage = document.getElementById('exited-message');
  var resumeBanner = document.getElementById('resume-banner');
  var resumeText = document.getElementById('resume-text');
  var restartBtn = document.getElementById('restart-btn');
  var toastEl = document.getElementById('toast');

  function mergeIntervals(ranges, duration, tolerance) {
    var tol = typeof tolerance === 'number' ? tolerance : 1.0;
    var maxEnd = duration && isFinite(duration) && duration > 0 ? duration : Infinity;
    var valid = [];

    for (var i = 0; i < ranges.length; i++) {
      var s = Number(ranges[i][0]);
      var e = Number(ranges[i][1]);
      if (!isFinite(s) || !isFinite(e)) continue;
      s = Math.max(0, Math.min(s, maxEnd));
      e = Math.max(0, Math.min(e, maxEnd));
      if (e < s) {
        var tmp = s;
        s = e;
        e = tmp;
      }
      if (e - s < 0.01) continue;
      if (s <= 1.0) s = 0;
      valid.push([s, e]);
    }

    if (!valid.length) return [];
    valid.sort(function (a, b) { return a[0] - b[0]; });

    var merged = [valid[0]];
    for (var j = 1; j < valid.length; j++) {
      var prev = merged[merged.length - 1];
      var curr = valid[j];
      if (curr[0] <= prev[1] + tol) {
        prev[1] = Math.max(prev[1], curr[1]);
      } else {
        merged.push([curr[0], curr[1]]);
      }
    }
    return merged;
  }

  function encodeRanges(ranges, duration) {
    var tol = 1.0;
    var list = mergeIntervals(ranges, duration, tol);
    function toStr(arr) {
      var parts = [];
      for (var i = 0; i < arr.length; i++) {
        var s = Math.round(arr[i][0] * 10) / 10;
        var e = Math.round(arr[i][1] * 10) / 10;
        parts.push(s + '-' + e);
      }
      return parts.join(',');
    }
    var out = toStr(list);
    while (out.length > 3200 && list.length > 1) {
      tol *= 2;
      list = mergeIntervals(list, duration, tol);
      out = toStr(list);
    }
    return out;
  }

  function parseRanges(str) {
    if (!str || typeof str !== 'string') return [];
    var parts = str.split(',');
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      var seg = parts[i].split('-');
      var s = Number(seg[0]);
      var e = Number(seg[1]);
      if (isFinite(s) && isFinite(e) && e > s) {
        out.push([s, e]);
      }
    }
    return out;
  }

  function getWatchedSeconds(duration) {
    watchedRanges = mergeIntervals(watchedRanges, duration, 1.0);
    var sum = 0;
    for (var i = 0; i < watchedRanges.length; i++) {
      sum += Math.max(0, watchedRanges[i][1] - watchedRanges[i][0]);
    }
    return duration > 0 ? Math.min(duration, sum) : sum;
  }

  function getEffectiveScrubMode() {
    if (isCompleted && unlockOnComplete) return 'free';
    return baseScrubMode;
  }

  function formatClock(seconds) {
    var s = Math.max(0, Math.floor(Number(seconds) || 0));
    var hrs = Math.floor(s / 3600);
    var mins = Math.floor((s % 3600) / 60);
    var secs = s % 60;
    var pad = function (n) { return (n < 10 ? '0' : '') + n; };
    return hrs > 0 ? hrs + ':' + pad(mins) + ':' + pad(secs) : pad(mins) + ':' + pad(secs);
  }

  function showToast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.hidden = true;
    }, 2400);
  }

  function buildTelemetryState() {
    var dur = video.duration || 0;
    var watchedSec = getWatchedSeconds(dur);
    var watchedPct = dur > 0 ? Math.min(100, (watchedSec / dur) * 100) : 0;
    return {
      position: video.currentTime || 0,
      duration: dur,
      maxViewed: maxViewedTime,
      watchedSeconds: watchedSec,
      watchedPercent: watchedPct,
      completed: isCompleted,
      effectiveScrubMode: getEffectiveScrubMode(),
      rangesStr: encodeRanges(watchedRanges, dur),
    };
  }

  function emitTelemetry(state) {
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({
          type: 'SCORM_VIDEO_TELEMETRY',
          payload: state,
        }, '*');
      }
    } catch (_e) {
      // Ignore cross-frame restrictions
    }
  }

  function updatePolicyUi() {
    var mode = getEffectiveScrubMode();
    if (mode === 'none') {
      timeline.classList.add('scrub-locked');
      rewindBtn.hidden = true;
      scrubBadge.textContent = 'Scrubbing Locked';
    } else if (mode === 'viewed') {
      timeline.classList.remove('scrub-locked');
      rewindBtn.hidden = false;
      scrubBadge.textContent = 'Scrub up to Viewed';
    } else {
      timeline.classList.remove('scrub-locked');
      rewindBtn.hidden = false;
      scrubBadge.textContent = isCompleted && baseScrubMode !== 'free' ? 'Unlocked (Completed)' : 'Free Scrubbing';
    }

    if (allowPlaybackSpeed) {
      speedSelect.hidden = false;
    } else {
      speedSelect.hidden = true;
      if (video.playbackRate !== 1) video.playbackRate = 1;
    }
  }

  function updateProgressUi() {
    var dur = video.duration || 0;
    var cur = video.currentTime || 0;
    currentTimeEl.textContent = formatClock(cur);
    durationTimeEl.textContent = formatClock(dur);

    var curPct = dur > 0 ? Math.min(100, (cur / dur) * 100) : 0;
    var viewedPct = dur > 0 ? Math.min(100, (maxViewedTime / dur) * 100) : 0;

    timelineCurrent.style.width = curPct + '%';
    timelineThumb.style.left = curPct + '%';
    timelineViewed.style.width = (getEffectiveScrubMode() === 'viewed' ? viewedPct : 0) + '%';
    timeline.setAttribute('aria-valuenow', String(Math.round(curPct)));

    if (video.buffered && video.buffered.length > 0 && dur > 0) {
      var bufEnd = video.buffered.end(video.buffered.length - 1);
      timelineBuffered.style.width = Math.min(100, (bufEnd / dur) * 100) + '%';
    }

    var state = buildTelemetryState();
    var displayPct = Math.min(100, Math.floor(state.watchedPercent + 0.05));

    if (isCompleted) {
      statusPill.className = 'status-pill status-completed';
      shell.classList.add('status-completed-theme');
      statusText.textContent = 'Completed ✓ (' + Math.max(displayPct, completionGoal) + '% watched)';
    } else {
      statusPill.className = 'status-pill status-incomplete';
      statusText.textContent = 'Watched ' + displayPct + '% · Goal ' + completionGoal + '%';
    }

    emitTelemetry(state);
    return state;
  }

  function evaluateCompletion(isEndedEvent) {
    var dur = video.duration || 0;
    if (!dur || !isFinite(dur)) return;

    var watchedSec = getWatchedSeconds(dur);
    var pct = (watchedSec / dur) * 100;
    var reached = false;

    if (completionGoal >= 100) {
      reached = pct >= 99.5 || (dur - watchedSec <= 1.0) || (isEndedEvent && pct >= 98.5);
    } else {
      reached = pct + 0.05 >= completionGoal;
    }

    if (reached && !isCompleted) {
      isCompleted = true;
      updatePolicyUi();
      var state = updateProgressUi();
      scorm.saveProgress(state, true);
      lastCommitMs = Date.now();
      showToast('Course completed! Progress saved to LMS.');
    }
  }

  function canSeekTo(targetSec) {
    var mode = getEffectiveScrubMode();
    if (mode === 'free') {
      return { allowed: true, clamped: targetSec };
    }
    if (mode === 'none') {
      return {
        allowed: false,
        clamped: lastPlayhead,
        reason: 'Timeline scrubbing is disabled for this course.',
      };
    }
    // mode === 'viewed'
    if (targetSec <= maxViewedTime + 0.35) {
      return { allowed: true, clamped: Math.max(0, targetSec) };
    }
    return {
      allowed: false,
      clamped: maxViewedTime,
      reason: 'Forward scrubbing is locked beyond ' + formatClock(maxViewedTime) + '.',
    };
  }

  function requestSeek(targetSec) {
    var dur = video.duration || 0;
    if (!dur) return;
    var bounded = Math.max(0, Math.min(dur, targetSec));
    var check = canSeekTo(bounded);

    if (!check.allowed) {
      showToast(check.reason);
      if (getEffectiveScrubMode() === 'viewed' && Math.abs(video.currentTime - check.clamped) > 0.4) {
        isEnforcingSeek = true;
        video.currentTime = check.clamped;
        lastPlayhead = check.clamped;
      }
      return;
    }

    isEnforcingSeek = true;
    video.currentTime = check.clamped;
    lastPlayhead = check.clamped;
    updateProgressUi();
  }

  // Block OS / MediaSession hardware forward-seek bypasses when restricted
  if ('mediaSession' in navigator && navigator.mediaSession) {
    var guardedActions = ['seekforward', 'seekbackward', 'seekto'];
    for (var m = 0; m < guardedActions.length; m++) {
      try {
        navigator.mediaSession.setActionHandler(guardedActions[m], function () {
          // Intentionally intercept hardware seek keys
        });
      } catch (_e) {
        // Unsupported action safe ignore
      }
    }
  }

  // Metadata loaded: set goal marker & restore bookmark if enabled
  video.addEventListener('loadedmetadata', function () {
    timelineGoalMarker.style.left = completionGoal + '%';
    updatePolicyUi();

    var dur = video.duration || 0;
    if (maxViewedTime > dur) maxViewedTime = dur;

    if (resumePlayback && saved.position > 2 && dur > 5 && saved.position < dur - 2) {
      isEnforcingSeek = true;
      video.currentTime = saved.position;
      lastPlayhead = saved.position;
      if (saved.position > maxViewedTime) {
        maxViewedTime = saved.position;
      }
      resumeText.textContent = 'Resumed at ' + formatClock(saved.position);
      resumeBanner.hidden = false;
      setTimeout(function () {
        resumeBanner.hidden = true;
      }, 6500);
    }

    updateProgressUi();

    if (settings.autoplay) {
      var p = video.play();
      if (p && typeof p.catch === 'function') {
        p.catch(function () {
          // Unmuted autoplay blocked by browser policy; wait for user click
        });
      }
    }
  });

  restartBtn.addEventListener('click', function () {
    resumeBanner.hidden = true;
    isEnforcingSeek = true;
    video.currentTime = 0;
    lastPlayhead = 0;
    video.play();
  });

  // Core playback tracking
  video.addEventListener('timeupdate', function () {
    if (isEnforcingSeek) {
      isEnforcingSeek = false;
      lastPlayhead = video.currentTime;
      updateProgressUi();
      return;
    }

    var now = video.currentTime;
    var delta = now - lastPlayhead;
    var maxNaturalStep = Math.max(2.5, 2.2 * (video.playbackRate || 1));

    if (delta > 0 && delta <= maxNaturalStep) {
      watchedRanges.push([lastPlayhead, now]);
      if (now > maxViewedTime) {
        maxViewedTime = now;
      }
      lastPlayhead = now;
    } else if (Math.abs(delta) > maxNaturalStep) {
      // Unexpected jump (e.g., native seek attempt)
      var check = canSeekTo(now);
      if (!check.allowed) {
        isEnforcingSeek = true;
        video.currentTime = check.clamped;
        lastPlayhead = check.clamped;
        showToast(check.reason);
        return;
      }
      lastPlayhead = now;
    } else {
      lastPlayhead = now;
    }

    evaluateCompletion(false);
    var state = updateProgressUi();

    // Periodic heartbeat save every 15s during playback
    if (Date.now() - lastCommitMs >= 15000) {
      scorm.saveProgress(state, true);
      lastCommitMs = Date.now();
    }
  });

  // Guard native seeking event
  video.addEventListener('seeking', function () {
    if (isEnforcingSeek) return;
    var target = video.currentTime;
    if (Math.abs(target - lastPlayhead) <= 0.5) return;

    var check = canSeekTo(target);
    if (!check.allowed) {
      isEnforcingSeek = true;
      video.currentTime = check.clamped;
      lastPlayhead = check.clamped;
      showToast(check.reason);
    } else {
      lastPlayhead = target;
    }
  });

  video.addEventListener('seeked', function () {
    isEnforcingSeek = false;
    updateProgressUi();
  });

  video.addEventListener('ratechange', function () {
    if (!allowPlaybackSpeed && video.playbackRate !== 1) {
      video.playbackRate = 1;
      showToast('Playback speed changes are disabled for this course.');
    }
  });

  video.addEventListener('play', function () {
    bigPlayBtn.hidden = true;
    iconPlay.hidden = true;
    iconPause.hidden = false;
    playToggleBtn.setAttribute('aria-label', 'Pause');
    lastPlayhead = video.currentTime;
  });

  video.addEventListener('pause', function () {
    if (!video.ended) {
      bigPlayBtn.hidden = false;
    }
    iconPlay.hidden = false;
    iconPause.hidden = true;
    playToggleBtn.setAttribute('aria-label', 'Play');
    container.classList.remove('controls-idle');

    var state = updateProgressUi();
    scorm.saveProgress(state, true);
    lastCommitMs = Date.now();
  });

  video.addEventListener('ended', function () {
    var dur = video.duration || 0;
    if (dur > 0 && dur - lastPlayhead > 0 && dur - lastPlayhead <= 3) {
      watchedRanges.push([lastPlayhead, dur]);
      if (dur > maxViewedTime) maxViewedTime = dur;
    }
    evaluateCompletion(true);
    var state = updateProgressUi();
    scorm.saveProgress(state, true);
    lastCommitMs = Date.now();
    bigPlayBtn.hidden = false;
  });

  // Controls interactions
  function togglePlay() {
    resumeBanner.hidden = true;
    if (video.paused || video.ended) {
      if (video.ended) {
        isEnforcingSeek = true;
        video.currentTime = 0;
        lastPlayhead = 0;
      }
      video.play();
    } else {
      video.pause();
    }
  }

  bigPlayBtn.addEventListener('click', togglePlay);
  playToggleBtn.addEventListener('click', togglePlay);
  video.addEventListener('click', togglePlay);

  rewindBtn.addEventListener('click', function () {
    requestSeek(Math.max(0, (video.currentTime || 0) - 10));
  });

  // Timeline click & drag scrubbing
  var isDraggingTimeline = false;

  function clientXToTime(clientX) {
    var rect = timeline.getBoundingClientRect();
    if (!rect.width || !video.duration) return 0;
    var ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return ratio * video.duration;
  }

  timeline.addEventListener('pointerdown', function (e) {
    if (!video.duration) return;
    if (getEffectiveScrubMode() === 'none') {
      showToast('Timeline scrubbing is disabled for this course.');
      return;
    }
    isDraggingTimeline = true;
    if (timeline.setPointerCapture) timeline.setPointerCapture(e.pointerId);
    requestSeek(clientXToTime(e.clientX));
  });

  timeline.addEventListener('pointermove', function (e) {
    if (!video.duration) return;
    var rect = timeline.getBoundingClientRect();
    var ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    timelineTooltip.style.left = (ratio * 100) + '%';
    timelineTooltip.textContent = formatClock(ratio * video.duration);
    timelineTooltip.hidden = false;

    if (isDraggingTimeline) {
      requestSeek(ratio * video.duration);
    }
  });

  timeline.addEventListener('pointerleave', function () {
    if (!isDraggingTimeline) {
      timelineTooltip.hidden = true;
    }
  });

  window.addEventListener('pointerup', function () {
    if (isDraggingTimeline) {
      isDraggingTimeline = false;
      timelineTooltip.hidden = true;
    }
  });

  // Keyboard accessibility
  document.addEventListener('keydown', function (e) {
    if (e.target && (e.target.tagName === 'SELECT' || e.target.tagName === 'INPUT')) return;
    if (e.code === 'Space' || e.code === 'KeyK') {
      e.preventDefault();
      togglePlay();
    } else if (e.code === 'ArrowLeft') {
      e.preventDefault();
      requestSeek((video.currentTime || 0) - 5);
    } else if (e.code === 'ArrowRight') {
      e.preventDefault();
      requestSeek((video.currentTime || 0) + 5);
    } else if (e.code === 'KeyM') {
      e.preventDefault();
      video.muted = !video.muted;
    } else if (e.code === 'KeyF') {
      e.preventDefault();
      toggleFullscreen();
    }
  });

  // Volume & Mute
  muteBtn.addEventListener('click', function () {
    video.muted = !video.muted;
  });

  volumeSlider.addEventListener('input', function () {
    video.volume = Number(volumeSlider.value);
    if (video.volume > 0 && video.muted) video.muted = false;
  });

  video.addEventListener('volumechange', function () {
    var muted = video.muted || video.volume === 0;
    iconVolOn.hidden = muted;
    iconVolOff.hidden = !muted;
    if (!video.muted) {
      volumeSlider.value = String(video.volume);
    }
  });

  // Playback Speed
  speedSelect.addEventListener('change', function () {
    if (allowPlaybackSpeed) {
      video.playbackRate = Number(speedSelect.value) || 1;
    }
  });

  // Captions
  if (captionsBtn && video.textTracks && video.textTracks.length > 0) {
    var track = video.textTracks[0];
    captionsBtn.classList.toggle('active', track.mode === 'showing');
    captionsBtn.addEventListener('click', function () {
      var nextShowing = track.mode !== 'showing';
      track.mode = nextShowing ? 'showing' : 'hidden';
      captionsBtn.classList.toggle('active', nextShowing);
    });
  }

  // Fullscreen (use container so custom controls stay enforced in fullscreen!)
  function toggleFullscreen() {
    var fsDoc = document;
    var fsEl = fsDoc.fullscreenElement || fsDoc.webkitFullscreenElement;
    if (!fsEl) {
      if (container.requestFullscreen) container.requestFullscreen();
      else if (container.webkitRequestFullscreen) container.webkitRequestFullscreen();
    } else {
      if (fsDoc.exitFullscreen) fsDoc.exitFullscreen();
      else if (fsDoc.webkitExitFullscreen) fsDoc.webkitExitFullscreen();
    }
  }
  fullscreenBtn.addEventListener('click', toggleFullscreen);

  // Auto-hide controls on mouse idle while playing
  function resetIdleTimer() {
    container.classList.remove('controls-idle');
    if (idleTimer) clearTimeout(idleTimer);
    if (!video.paused) {
      idleTimer = setTimeout(function () {
        if (!video.paused && !isDraggingTimeline) {
          container.classList.add('controls-idle');
        }
      }, 2800);
    }
  }
  container.addEventListener('mousemove', resetIdleTimer);
  container.addEventListener('touchstart', resetIdleTimer, { passive: true });

  // Save & Exit handler (ideal for Cornerstone OnDemand & Absorb popup windows)
  exitBtn.addEventListener('click', function () {
    video.pause();
    var finalState = updateProgressUi();
    scorm.terminate(finalState);

    exitedHeading.textContent = isCompleted ? 'Course Completed & Saved' : 'Progress Saved';
    exitedMessage.textContent = isCompleted
      ? 'Your completion has been recorded in the LMS. You may safely close this window.'
      : 'Your bookmark has been saved to the LMS. Next time you launch, you will resume where you left off.';
    exitedOverlay.hidden = false;

    try {
      if (window.opener && !window.opener.closed) {
        window.close();
      }
    } catch (_e) {
      // Browser keeps overlay visible if window.close is disallowed
    }
  });

  // Lifecycle persistence hooks
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') {
      scorm.saveProgress(buildTelemetryState(), true);
    }
  });

  function handleUnload() {
    scorm.terminate(buildTelemetryState());
  }

  window.addEventListener('pagehide', handleUnload);
  window.addEventListener('beforeunload', handleUnload);
})();
`;
