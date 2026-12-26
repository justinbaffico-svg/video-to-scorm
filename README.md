# Video to SCORM Studio

Batch-convert `.mp4` and other video formats (`.mov`, `.mkv`, `.avi`, `.webm`, `.m4v`, `.wmv`) into universal **SCORM 1.2** (default) or **SCORM 2004 (3rd / 4th Edition)** `.zip` packages for **Cornerstone OnDemand (CSOD)**, **Absorb LMS**, Moodle, Docebo, Workday, TalentLMS, SAP SuccessFactors, and any SCORM-compliant LMS.

---

## Quick Start

### Requirements

- [Node.js](https://nodejs.org/) 24 or newer (it runs the TypeScript source directly)
- [FFmpeg](https://ffmpeg.org/) with `ffprobe`, both on your `PATH`

```bash
git clone https://github.com/justinbaffico-svg/video-to-scorm.git
cd video-to-scorm
npm install
```

Everything runs on your own computer. The web UI listens only on `127.0.0.1`, and videos are never sent anywhere.

### 1. Launch the Local Web UI (Recommended)

```bash
npm start
```

Then open **http://localhost:3456** (or run `npm start -- --open` to open your browser automatically).

The Web UI follows three steps, top to bottom:

1. **Choose videos.** Paste a folder path (or press **Browse…**) and press **Find videos**. Nothing is uploaded or copied; the videos are read where they are, and a matching `.srt` / `.vtt` next to a video is added as captions. Other ways in: **Upload files**, **Upload a folder**, or drop videos anywhere on the page.
2. **Check and adjust.** Select a video to see it in the real player, reporting to a simulated LMS. The **What the LMS records** panel shows the watched amount against your completion mark, the status, the resume bookmark, and every SCORM call. Settings sit beside the preview and apply to **All videos** or **This video only**:
   - **Look**: 15 themes (9 Standard, 6 Fun). Picking one restyles the player and the whole app, so you see what learners get.
   - **Completion (`1%` to `100%`)**: counts unique seconds watched, not playhead position.
   - **Skipping ahead**: `none` (**No skipping**), `viewed` (**Back only**: learners can go back over what they have watched), `free` (**Anywhere**: completion still needs the watched amount).
   - **Package**: SCORM 1.2, 2004 3rd or 4th edition, and an optional `1080p` / `720p` / `480p` shrink. Web-ready H.264 `.mp4` files pass straight through (`+faststart`, no re-encode); anything else is converted with FFmpeg.
   - **Optimize for slides and screen shares**: for webinars and recorded calls. Re-encodes at 15 fps with a long keyframe interval and mono speech audio. Typically cuts file size by half or more with no visible loss on slides.
   - **Trim and crop** (per video): trim the start and end, cut sections out of the middle, and crop the picture (for example, drop the camera strip from a Teams or webinar recording). **Trim the dead air** reads the audio and sets the start and end to where the talking begins and stops. The timeline shows the audio waveform, and playback can skip the removed parts. **Use this crop on every video** applies one crop to the whole batch. Captions are re-timed to match. Formats the browser cannot play (`.wmv`, `.avi`) show still frames instead.
   - **Trim dead air** (above the video list): runs dead-air detection on every video at once. It only trims the start and end; silences in the middle are left alone.
   - **More options**: resume, unlock skipping after completion, playback speed, autoplay, "Save and exit" button, score reporting, `completed` or `passed`.
3. **Build.** Choose where the packages go in the bottom bar and press **Build SCORM packages**. You get one `.zip` per video, plus **Download all**. **Download .mp4** gives you the finished video on its own (edited and compressed), for YouTube, Panopto or SharePoint.

New here? **How it works** on the start screen has a short walkthrough video and a **guided tour** that runs the whole flow on a built-in sample video.

---

### 2. Batch Convert via CLI

Convert an entire folder of videos at once:

```bash
# Convert all videos in a folder with the Load Path theme, 90% watched required, scrub up to viewed
npm run cli -- convert ~/Movies/TrainingVideos -o ./output -c 90 -s viewed --theme load-path

# List all 15 built-in wrapper themes (Standard & Fun)
npm run cli -- themes

# Lock scrubbing completely and require 100% completion
npm run cli -- convert ~/Movies/Compliance -o ./output -c 100 -s none --theme executive-navy

# Allow free scrubbing, require 80% watched, Arcade Cabinet theme, and compress to 720p
npm run cli -- convert ~/Movies/Onboarding -o ./output -c 80 -s free --theme arcade-cabinet --compression 720p
```

Webinars: trim dead air, crop out a 400 px camera strip on the right of 1920×1080 recordings, shrink for slides, and keep the .mp4 too:

```bash
npm run cli -- convert ~/Movies/Webinars -o ./output --auto-trim --crop 1520:1080:0:0 --slides --save-mp4
```

Single video with hand-picked edits (times as `90`, `1:30` or `1:02:03.5`; repeat `--cut` for more):

```bash
npm run cli -- convert ~/Movies/Webinars/q3-update.mp4 --trim-start 2:15 --trim-end 58:40 --cut 31:10-33:45
```

> **Tip:** When scanning a folder, any `.srt` or `.vtt` subtitle file with the same filename as a video (e.g., `safety.mp4` + `safety.srt`) is automatically paired and bundled as closed captions.

Inspect a folder of videos before converting:

```bash
npm run cli -- inspect ~/Movies/TrainingVideos
```

---

## LMS Compatibility Notes (Cornerstone OnDemand & Absorb LMS)

- **SCORM 1.2 (Default)**: Recommended for both **Cornerstone OnDemand** and **Absorb LMS** unless you specifically need SCORM 2004 sequencing.
- **Root Manifest & Clean Paths**: Every `.zip` places `imsmanifest.xml` at the archive root and normalizes internal media filenames (`media/video.mp4`) so special characters or spaces in source video filenames never cause upload or IIS/CDN playback errors.
- **Bookmarking & Attempt Rollup**:
  - While in progress, sets `cmi.core.lesson_status = "incomplete"` and `cmi.core.exit = "suspend"` while storing watched ranges and playhead bookmark compactly inside SCORM 1.2's strict 4,096-character `cmi.suspend_data` limit.
  - Upon reaching the completion threshold, immediately commits `completed` (or `passed` if selected) and clears `suspend` exit so Cornerstone OnDemand moves the training cleanly to the learner's Completed Transcript.
  - **Completion Protection**: Re-launching an already-completed course for review will **never** overwrite `"completed"` back to `"incomplete"`.

---

## Built-in demo

The app ships with a short silent sample video and captions in `assets/demo/`, so you can try every theme and the simulated LMS before adding your own videos. `assets/demo/generate-placeholder.py` regenerates it.

## Tests

```bash
npm test
```

## About

Built by Justin Baffico. [Project page](https://baffico.me/projects/video-to-scorm/)

## License

[MIT](LICENSE)
