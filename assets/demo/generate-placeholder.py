#!/usr/bin/env python3
"""
Generate the audioless placeholder slide video (demo-walkthrough.mp4) and matching
WebVTT captions (demo-walkthrough.vtt) for Video to SCORM Studio.

It lets you try every wrapper theme and the simulated LMS before adding your own videos.

Usage:
    python3 assets/demo/generate-placeholder.py
"""

from __future__ import annotations

import os
import subprocess
import tempfile
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

WIDTH = 1280
HEIGHT = 720
FPS = 15
XFADE_SEC = 0.30

OUT_DIR = Path(__file__).resolve().parent
OUT_MP4 = OUT_DIR / "demo-walkthrough.mp4"
OUT_VTT = OUT_DIR / "demo-walkthrough.vtt"


def load_font(candidates: list[tuple[str, int]], size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for font_path, index in candidates:
        if os.path.exists(font_path):
            try:
                return ImageFont.truetype(font_path, size=size, index=index)
            except OSError:
                continue
    return ImageFont.load_default()


SANS_BOLD = [
    ("/System/Library/Fonts/Avenir Next.ttc", 0),
    ("/System/Library/Fonts/HelveticaNeue.ttc", 1),
    ("/System/Library/Fonts/Supplemental/Arial Bold.ttf", 0),
    ("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 0),
]
SANS_MED = [
    ("/System/Library/Fonts/Avenir Next.ttc", 2),
    ("/System/Library/Fonts/HelveticaNeue.ttc", 10),
    ("/System/Library/Fonts/Supplemental/Arial.ttf", 0),
    ("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 0),
]
SANS_REG = [
    ("/System/Library/Fonts/Avenir Next.ttc", 7),
    ("/System/Library/Fonts/HelveticaNeue.ttc", 0),
    ("/System/Library/Fonts/Supplemental/Arial.ttf", 0),
    ("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 0),
]
MONO_BOLD = [
    ("/System/Library/Fonts/Menlo.ttc", 1),
    ("/System/Library/Fonts/SFNSMono.ttf", 0),
    ("/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf", 0),
]


def draw_gradient_bg(img: Image.Image, top_rgb: tuple[int, int, int], bot_rgb: tuple[int, int, int]) -> None:
    draw = ImageDraw.Draw(img)
    for y in range(HEIGHT):
        t = y / max(1, HEIGHT - 1)
        r = int(top_rgb[0] + (bot_rgb[0] - top_rgb[0]) * t)
        g = int(top_rgb[1] + (bot_rgb[1] - top_rgb[1]) * t)
        b = int(top_rgb[2] + (bot_rgb[2] - top_rgb[2]) * t)
        draw.line([(0, y), (WIDTH, y)], fill=(r, g, b))


def wrap_text(draw: ImageDraw.ImageDraw, text: str, font: ImageFont.ImageFont, max_width: int) -> list[str]:
    words = text.split()
    lines: list[str] = []
    curr = ""
    for word in words:
        trial = f"{curr} {word}".strip()
        bbox = draw.textbbox((0, 0), trial, font=font)
        if bbox[2] - bbox[0] <= max_width or not curr:
            curr = trial
        else:
            lines.append(curr)
            curr = word
    if curr:
        lines.append(curr)
    return lines


def draw_pill(
    draw: ImageDraw.ImageDraw,
    xy: tuple[int, int],
    text: str,
    font: ImageFont.ImageFont,
    fill: tuple[int, int, int],
    outline: tuple[int, int, int],
    text_fill: tuple[int, int, int],
    pad_x: int = 16,
    pad_y: int = 8,
) -> tuple[int, int, int, int]:
    bbox = draw.textbbox((0, 0), text, font=font)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]
    x0, y0 = xy
    box = (x0, y0, x0 + tw + pad_x * 2, y0 + th + pad_y * 2)
    draw.rounded_rectangle(box, radius=999, fill=fill, outline=outline, width=2)
    draw.text((x0 + pad_x, y0 + pad_y - bbox[1]), text, font=font, fill=text_fill)
    return box


def draw_chrome(draw: ImageDraw.ImageDraw, slide_idx: int, total: int, accent: tuple[int, int, int]) -> None:
    f_mono = load_font(MONO_BOLD, 15)
    # Subtle grid accents
    for x in range(64, WIDTH, 96):
        draw.line([(x, 0), (x, HEIGHT)], fill=(255, 255, 255, 8) if False else (20, 29, 46), width=1)

    # Top accent bar
    draw.rectangle([0, 0, WIDTH, 6], fill=accent)

    # Top header metadata
    draw.text((64, 34), "VIDEO TO SCORM STUDIO  //  WALKTHROUGH DEMO", font=f_mono, fill=(148, 163, 184))
    draw_pill(
        draw,
        (WIDTH - 365, 26),
        f"PLACEHOLDER SLIDES (NO AUDIO)  ·  {slide_idx}/{total}",
        load_font(MONO_BOLD, 13),
        fill=(22, 32, 50),
        outline=(51, 65, 85),
        text_fill=(203, 213, 225),
        pad_x=14,
        pad_y=7,
    )

    # Bottom step progress bar
    bar_y = HEIGHT - 54
    seg_gap = 12
    total_w = WIDTH - 128
    seg_w = (total_w - seg_gap * (total - 1)) / total
    for i in range(total):
        sx0 = int(64 + i * (seg_w + seg_gap))
        sx1 = int(sx0 + seg_w)
        fill = accent if i < slide_idx else (36, 48, 70)
        draw.rounded_rectangle([sx0, bar_y, sx1, bar_y + 8], radius=4, fill=fill)

    f_foot = load_font(SANS_REG, 15)
    draw.text(
        (64, HEIGHT - 36),
        "Try switching themes or scrubbing policies while watching  ·  Default 90% goal triggers LMS completion on Slide 8",
        font=f_foot,
        fill=(120, 136, 160),
    )


def draw_visual_panel(draw: ImageDraw.ImageDraw, kind: str, accent: tuple[int, int, int]) -> None:
    # Right-hand illustration card
    cx0, cy0, cx1, cy1 = 740, 148, WIDTH - 64, HEIGHT - 116
    draw.rounded_rectangle([cx0, cy0, cx1, cy1], radius=20, fill=(17, 24, 39), outline=(51, 65, 85), width=2)
    f_card_title = load_font(SANS_BOLD, 20)
    f_card_sub = load_font(SANS_REG, 16)
    f_mono = load_font(MONO_BOLD, 15)
    f_big = load_font(SANS_BOLD, 44)

    if kind == "hook":
        draw.text((cx0 + 30, cy0 + 28), "RAW VIDEO FILE", font=f_mono, fill=(148, 163, 184))
        draw.rounded_rectangle([cx0 + 30, cy0 + 68, cx1 - 30, cy0 + 180], radius=14, fill=(26, 36, 56), outline=(71, 85, 105), width=2)
        draw.text((cx0 + 54, cy0 + 98), "training_video.mp4", font=f_card_title, fill=(248, 250, 252))
        draw.text((cx0 + 54, cy0 + 132), "No tracking  ·  No LMS manifest", font=f_card_sub, fill=(148, 163, 184))
        # Arrow
        mid_x = (cx0 + cx1) // 2
        draw.line([(mid_x, cy0 + 196), (mid_x, cy0 + 252)], fill=accent, width=4)
        draw.polygon([(mid_x - 10, cy0 + 244), (mid_x + 10, cy0 + 244), (mid_x, cy0 + 262)], fill=accent)
        # SCORM box
        draw.rounded_rectangle([cx0 + 30, cy0 + 278, cx1 - 30, cy1 - 30], radius=14, fill=(16, 44, 38), outline=(16, 185, 129), width=2)
        draw.text((cx0 + 54, cy0 + 306), "training-video-scorm12.zip", font=f_card_title, fill=(110, 231, 183))
        draw.text((cx0 + 54, cy0 + 340), "imsmanifest.xml + Custom Player + Tracking", font=f_card_sub, fill=(209, 250, 229))

    elif kind == "intro":
        draw.text((cx0 + 30, cy0 + 28), "5 SIMPLE STEPS", font=f_mono, fill=accent)
        steps = [
            "1. Select 1 or dozens of videos",
            "2. Choose a wrapper theme",
            "3. Set completion & scrub rules",
            "4. Preview in live LMS simulator",
            "5. Build universal SCORM .zips",
        ]
        y = cy0 + 78
        for s in steps:
            draw.rounded_rectangle([cx0 + 30, y, cx1 - 30, y + 58], radius=12, fill=(26, 36, 56), outline=(56, 72, 98), width=1)
            draw.text((cx0 + 52, y + 16), s, font=f_card_title, fill=(241, 245, 249))
            y += 72

    elif kind == "batch":
        draw.text((cx0 + 30, cy0 + 28), "BATCH QUEUE", font=f_mono, fill=accent)
        files = [
            ("safety_orientation.mp4", "H.264 Passthrough", (16, 185, 129)),
            ("product_walkthrough.mov", "Auto -> H.264 MP4", (245, 158, 11)),
            ("compliance_2026.mp4", "+ Auto Captions (.srt)", (59, 130, 246)),
            ("+ 24 more videos in folder...", "Zero-copy local scan", (148, 163, 184)),
        ]
        y = cy0 + 76
        for name, badge, col in files:
            draw.rounded_rectangle([cx0 + 30, y, cx1 - 30, y + 76], radius=12, fill=(24, 34, 52), outline=(51, 65, 85), width=1)
            draw.text((cx0 + 48, y + 14), name, font=f_card_title, fill=(248, 250, 252))
            draw.text((cx0 + 48, y + 44), badge, font=f_card_sub, fill=col)
            y += 90

    elif kind == "themes":
        draw.text((cx0 + 30, cy0 + 28), "11 WRAPPER THEMES (6 STANDARD · 5 FUN)", font=f_mono, fill=accent)
        swatches = [
            ("Load Path", "Brand Pick · Orange & Steel", [(17, 18, 20), (38, 41, 46), (241, 90, 34), (156, 163, 175)]),
            ("Midnight Studio", "Standard · Slate & Cobalt", [(11, 15, 25), (17, 24, 39), (59, 130, 246), (16, 185, 129)]),
            ("Arcade Cabinet", "Fun · Neon Coin-Op CRT", [(8, 5, 20), (22, 13, 51), (255, 42, 133), (0, 240, 255)]),
            ("Comic Pop", "Fun · Bold Ink & Halftone", [(254, 249, 195), (250, 204, 21), (239, 68, 68), (37, 99, 235)]),
        ]
        y = cy0 + 74
        for name, desc, cols in swatches:
            draw.rounded_rectangle([cx0 + 30, y, cx1 - 30, y + 78], radius=12, fill=(24, 34, 52), outline=(56, 72, 98), width=1)
            draw.text((cx0 + 48, y + 14), name, font=f_card_title, fill=(248, 250, 252))
            draw.text((cx0 + 48, y + 44), desc, font=f_card_sub, fill=(148, 163, 184))
            sx = cx1 - 166
            for col in cols:
                draw.ellipse([sx, y + 25, sx + 24, y + 49], fill=col, outline=(255, 255, 255), width=1)
                sx += 30
            y += 90

    elif kind == "settings":
        draw.text((cx0 + 30, cy0 + 28), "SCORM TRACKING POLICY", font=f_mono, fill=accent)
        rows = [
            ("Completion Goal", "90% unique content"),
            ("Scrubbing Policy", "Allowed Up to Viewed"),
            ("SCORM Standard", "SCORM 1.2 / 2004"),
            ("Resume Bookmark", "Enabled (suspend_data)"),
            ("Captions Support", "Auto-convert .SRT -> .VTT"),
        ]
        y = cy0 + 78
        for k, v in rows:
            draw.rounded_rectangle([cx0 + 30, y, cx1 - 30, y + 58], radius=10, fill=(24, 34, 52), outline=(51, 65, 85), width=1)
            draw.text((cx0 + 48, y + 18), k, font=f_card_sub, fill=(148, 163, 184))
            draw.text((cx0 + 225, y + 16), v, font=f_card_title, fill=(248, 250, 252))
            y += 72

    elif kind == "preview":
        draw.text((cx0 + 30, cy0 + 28), "LIVE SCORM API MONITOR", font=f_mono, fill=accent)
        logs = [
            ('LMSInitialize("")', (96, 165, 250)),
            ('LMSSetValue("lesson_status", "incomplete")', (203, 213, 225)),
            ('LMSSetValue("lesson_location", "21.4")', (203, 213, 225)),
            ('LMSSetValue("suspend_data", "{p:21.4...}")', (203, 213, 225)),
            ('LMSCommit("")  ->  "true"', (52, 211, 153)),
        ]
        draw.rounded_rectangle([cx0 + 30, cy0 + 72, cx1 - 30, cy1 - 34], radius=12, fill=(7, 11, 19), outline=(51, 65, 85), width=2)
        y = cy0 + 100
        for line, col in logs:
            draw.text((cx0 + 48, y), f"> {line}", font=load_font(MONO_BOLD, 14), fill=col)
            y += 58

    elif kind == "build":
        draw.text((cx0 + 30, cy0 + 28), "EXPORTED SCORM PACKAGES", font=f_mono, fill=(52, 211, 153))
        zips = [
            "01-orientation-scorm12.zip",
            "02-field-safety-scorm12.zip",
            "03-load-path-scorm12.zip",
        ]
        y = cy0 + 82
        for z in zips:
            draw.rounded_rectangle([cx0 + 30, y, cx1 - 30, y + 74], radius=12, fill=(16, 44, 38), outline=(16, 185, 129), width=2)
            draw.text((cx0 + 50, y + 14), z, font=f_card_title, fill=(236, 253, 245))
            draw.text((cx0 + 50, y + 44), "Ready for CSOD · Absorb · Moodle · SCORM Cloud", font=f_card_sub, fill=(110, 231, 183))
            y += 90
        draw.text((cx0 + 30, cy1 - 62), "100% self-contained · zero external CDN calls", font=f_card_sub, fill=(148, 163, 184))

    elif kind == "complete":
        draw.rounded_rectangle([cx0 + 28, cy0 + 28, cx1 - 28, cy1 - 28], radius=16, fill=(10, 46, 36), outline=(16, 185, 129), width=3)
        mid_x = (cx0 + cx1) // 2
        # Big check badge
        draw.ellipse([mid_x - 46, cy0 + 62, mid_x + 46, cy0 + 154], fill=(16, 185, 129))
        draw.line([(mid_x - 20, cy0 + 108), (mid_x - 4, cy0 + 124), (mid_x + 24, cy0 + 90)], fill=(10, 46, 36), width=8)
        draw.text((mid_x, cy0 + 182), "COMPLETED!", font=f_big, fill=(236, 253, 245), anchor="mt")
        draw.text((mid_x, cy0 + 246), 'cmi.core.lesson_status = "completed"', font=f_mono, fill=(110, 231, 183), anchor="mt")
        draw.text((mid_x, cy0 + 292), "LMSCommit() confirmed  ·  YAY!", font=f_card_title, fill=(250, 204, 21), anchor="mt")
        draw.text((mid_x, cy0 + 344), "Watch the confetti splash appear right now!", font=f_card_sub, fill=(209, 250, 229), anchor="mt")


SLIDES = [
    {
        "duration": 4.0,
        "step_pill": "WELCOME",
        "accent": (59, 130, 246),
        "headline": "So you need a SCORM package, and all you have is a video?",
        "sub": "No worries — you don't need authoring software or a single line of code.",
        "visual": "hook",
        "caption": "So you need a SCORM package, and all you have is a video? No worries.",
    },
    {
        "duration": 4.0,
        "step_pill": "MEET THE STUDIO",
        "accent": (14, 165, 233),
        "headline": "With Video to SCORM Studio, it takes just a few clicks.",
        "sub": "Turn any training video into a trackable SCORM 1.2 or 2004 course ready for any LMS.",
        "visual": "intro",
        "caption": "With Video to SCORM Studio, turning videos into LMS-ready SCORM courses takes just a few clicks.",
    },
    {
        "duration": 4.0,
        "step_pill": "STEP 1 · IMPORT",
        "accent": (59, 130, 246),
        "headline": "Select a video — or dozens of videos.",
        "sub": "Drag and drop files, upload an entire folder, or scan a local directory with zero copy.",
        "visual": "batch",
        "caption": "Step 1: Select a video — or dozens of videos at once.",
    },
    {
        "duration": 4.5,
        "step_pill": "STEP 2 · THEME",
        "accent": (241, 90, 34),
        "headline": "Choose a theme — and have fun with it!",
        "sub": "Pick from 6 Standard themes (including Load Path) and 5 Fun themes like Arcade Cabinet.",
        "visual": "themes",
        "caption": "Step 2: Choose a wrapper theme — and have fun with it! Preview palettes and fonts live.",
    },
    {
        "duration": 4.0,
        "step_pill": "STEP 3 · SETTINGS",
        "accent": (139, 92, 246),
        "headline": "Choose your SCORM settings.",
        "sub": "Set your completion threshold, lock or allow timeline scrubbing, and pair captions.",
        "visual": "settings",
        "caption": "Step 3: Choose your settings — completion percentage, scrubbing policy, and SCORM version.",
    },
    {
        "duration": 4.0,
        "step_pill": "STEP 4 · PREVIEW",
        "accent": (6, 182, 212),
        "headline": "Preview your package live.",
        "sub": "Test real SCORM API calls, bookmark resume, and scrubbing rules right in the LMS simulator.",
        "visual": "preview",
        "caption": "Step 4: Preview your package live in the simulated LMS before publishing.",
    },
    {
        "duration": 4.0,
        "step_pill": "STEP 5 · BUILD",
        "accent": (16, 185, 129),
        "headline": "Build your SCORM packages. It's that simple!",
        "sub": "Export standalone .zip packages ready for Cornerstone OnDemand, Absorb LMS, and more.",
        "visual": "build",
        "caption": "Step 5: Build your SCORM packages in one click. It's that simple!",
    },
    {
        "duration": 5.5,
        "step_pill": "COMPLETION TRIGGER",
        "accent": (16, 185, 129),
        "headline": "When the video reaches the completion threshold...",
        "sub": "The LMS receives that the course was completed. YAY!",
        "visual": "complete",
        "caption": "When the video reaches the completion threshold, the LMS receives that the course was completed. YAY!",
    },
]


def render_slide(idx: int, slide: dict, out_png: Path) -> None:
    img = Image.new("RGB", (WIDTH, HEIGHT), (11, 15, 25))
    draw_gradient_bg(img, (10, 15, 28), (16, 24, 42))
    draw = ImageDraw.Draw(img)

    accent: tuple[int, int, int] = slide["accent"]
    draw_chrome(draw, idx + 1, len(SLIDES), accent)

    # Left column text block
    f_pill = load_font(MONO_BOLD, 15)
    f_head = load_font(SANS_BOLD, 48)
    f_sub = load_font(SANS_REG, 24)

    draw_pill(
        draw,
        (64, 154),
        slide["step_pill"],
        f_pill,
        fill=(22, 34, 56),
        outline=accent,
        text_fill=(248, 250, 252),
        pad_x=18,
        pad_y=9,
    )

    y = 224
    for line in wrap_text(draw, slide["headline"], f_head, 620):
        draw.text((64, y), line, font=f_head, fill=(248, 250, 252))
        y += 58

    y += 22
    for line in wrap_text(draw, slide["sub"], f_sub, 610):
        draw.text((64, y), line, font=f_sub, fill=(186, 200, 222))
        y += 34

    draw_visual_panel(draw, slide["visual"], accent)
    img.save(out_png, "PNG")


def format_vtt_ts(seconds: float) -> str:
    ms_total = max(0, int(round(seconds * 1000)))
    hrs = ms_total // 3_600_000
    mins = (ms_total % 3_600_000) // 60_000
    secs = (ms_total % 60_000) // 1000
    ms = ms_total % 1000
    return f"{hrs:02d}:{mins:02d}:{secs:02d}.{ms:03d}"


def write_vtt() -> None:
    lines = ["WEBVTT", ""]
    cursor = 0.0
    for i, slide in enumerate(SLIDES):
        dur = slide["duration"]
        start = max(0.0, cursor)
        end = cursor + dur - (XFADE_SEC if i < len(SLIDES) - 1 else 0.0)
        lines.append(f"{i + 1}")
        lines.append(f"{format_vtt_ts(start)} --> {format_vtt_ts(end)}")
        lines.append(slide["caption"])
        lines.append("")
        cursor = end
    OUT_VTT.write_text("\n".join(lines), encoding="utf-8")


def detect_h264_encoder() -> list[str]:
    out = subprocess.check_output(["ffmpeg", "-hide_banner", "-encoders"], text=True)
    if "libx264" in out:
        return ["-c:v", "libx264", "-preset", "medium", "-crf", "24", "-pix_fmt", "yuv420p"]
    if "h264_videotoolbox" in out:
        return ["-c:v", "h264_videotoolbox", "-q:v", "65", "-pix_fmt", "yuv420p", "-allow_sw", "1"]
    if "libopenh264" in out:
        return ["-c:v", "libopenh264", "-b:v", "450k", "-pix_fmt", "yuv420p"]
    raise RuntimeError("No H.264 encoder available in ffmpeg (checked libx264, h264_videotoolbox, libopenh264)")


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    encoder_args = detect_h264_encoder()
    with tempfile.TemporaryDirectory(prefix="scorm-demo-slides-") as tmp:
        tmp_path = Path(tmp)
        pngs: list[Path] = []
        for idx, slide in enumerate(SLIDES):
            out_png = tmp_path / f"slide_{idx + 1:02d}.png"
            render_slide(idx, slide, out_png)
            pngs.append(out_png)

        # Build FFmpeg command with xfade crossfades between slides
        cmd = ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error"]
        for png, slide in zip(pngs, SLIDES):
            cmd.extend(["-loop", "1", "-t", f"{slide['duration']:.2f}", "-i", str(png)])

        filter_parts: list[str] = []
        for i in range(len(SLIDES)):
            filter_parts.append(f"[{i}:v]fps={FPS},format=yuv420p,setsar=1[v{i}]")

        prev_label = "v0"
        elapsed = SLIDES[0]["duration"]
        for i in range(1, len(SLIDES)):
            offset = elapsed - XFADE_SEC
            out_label = f"xf{i}" if i < len(SLIDES) - 1 else "vout"
            filter_parts.append(
                f"[{prev_label}][v{i}]xfade=transition=fade:duration={XFADE_SEC:.2f}:offset={offset:.2f}[{out_label}]"
            )
            prev_label = out_label
            elapsed = offset + SLIDES[i]["duration"]

        cmd.extend([
            "-filter_complex", ";".join(filter_parts),
            "-map", "[vout]",
            "-an",
            *encoder_args,
            "-movflags", "+faststart",
            str(OUT_MP4),
        ])

        subprocess.run(cmd, check=True)
        write_vtt()

        size_kb = OUT_MP4.stat().st_size / 1024
        print(f"Generated {OUT_MP4} ({size_kb:.1f} KB, {elapsed:.2f}s, audioless H.264)")
        print(f"Generated {OUT_VTT}")


if __name__ == "__main__":
    main()
