# BMO Cover-Screen Wallpaper — Galaxy Z Flip

An animated **BMO** wallpaper for the **Samsung Galaxy Z Flip** cover screen.
The face is a tiny, looping animation — it blinks, winks, glances around, and
reacts — rendered entirely from code (HTML5 Canvas), then baked into a seamless
4K-quality MP4.

> Unofficial fan art. BMO is a character from *Adventure Time*. See [LICENSE](LICENSE).

![BMO wallpaper preview](preview.png)

---

## What's in the box

| File | What it is |
|------|------------|
| `beemo-4k.mp4` | **The wallpaper** — ready to use. 1440×1496, 60 fps, ~16.6 s seamless loop. |
| `beemo.html` | The animation itself — open it in any browser to watch it live. |
| `capture.mjs` | Script that renders `beemo.html` to a frame sequence and encodes the MP4. |
| `LICENSE` | MIT (code) + a note about the character. |

The video is **1440 × 1496** — exactly the Galaxy Z Flip 5 cover-screen aspect
ratio (720 × 748) at 2× for crispness. No 4K waste: Android would just crop a
true-4K file down to the cover screen anyway.

---

## Just want the wallpaper?

Grab **`beemo-4k.mp4`** and set it as your cover-screen wallpaper.

The Z Flip cover screen doesn't accept video wallpapers from the stock settings,
so use one of these:

1. **Good Lock → Cover Screen / Wonderland** (Samsung's official app) — some One UI
   versions support video or GIF backgrounds on the cover screen.
2. **A video-wallpaper app** from the Play Store (e.g. "Video Live Wallpaper") —
   load `beemo-4k.mp4` and set it for the cover/AOD.
3. If an app only accepts **GIF**, convert it:
   ```bash
   ffmpeg -i beemo-4k.mp4 beemo.gif
   ```

> Cover-screen video support depends on your One UI + Good Lock version.

---

## Want to build / customize it?

You need **Node.js** and a real **ffmpeg** on your PATH.

```bash
npm install playwright       # the headless browser used to render frames
npx playwright install chromium
# install ffmpeg too (https://ffmpeg.org) — e.g. winget install Gyan.FFmpeg on Windows

node capture.mjs             # renders frames -> encodes beemo-4k.mp4 (60 fps)
node capture.mjs --fps 30    # smaller file
node capture.mjs --frames-only   # just the PNG frames, encode yourself
```

To preview without rendering, just open **`beemo.html`** in a browser.

### Tweak the look

Everything is parametric in `beemo.html` — no image assets. Common edits:

- **Colors** → the `COL` object (face, buttons, background).
- **Outline thickness** → `OUTLINE_W`.
- **Eye size / position** → `EYE.r`, `EYE.dy`. **Mouth** → `MOUTH.cy`, `drawMouth`.
- **Buttons** (D-pad, triangle, circles, bar, LED) → the `BODY` object (absolute coords).
- **Animation / timing** → the `TIMELINE` array (read top-to-bottom as the performance);
  durations are the `HOLD` / `GLIDE` / `BLINK` constants above it.
- **LED breathing speed** → the `2 * Math.PI * 2 * phase` term in `renderAt`
  (the last integer = breaths per loop; keep it whole so the loop stays seamless).

The loop is **seamless**: the first and last frame are identical, so the MP4
repeats with no visible jump.

---

## How it works

```
beemo.html  (Canvas animation, deterministic via window.__BMO.renderAt(ms))
     │   capture.mjs drives a headless Chromium, stepping time frame-by-frame
     ▼
frames/frame_00000.png …      (lossless PNG sequence, one full loop)
     │   ffmpeg encodes H.264, yuv420p, +faststart
     ▼
beemo-4k.mp4                  (seamless looping wallpaper)
```

Rendering is **deterministic** — frames come from `renderAt(exactMs)`, not
wall-clock timing — so every build produces an identical, perfectly-looping file.

---

## License

Code: **MIT** — see [LICENSE](LICENSE). The BMO character is not covered by it;
this is fan art and is not affiliated with the rights holders.

Contributions welcome — open an issue or PR.
