/* ============================================================================
   capture.mjs — render beemo.html to a frame sequence, then encode to MP4.

   Why frame-by-frame instead of a screen recording:
   - Deterministic: we call window.__BMO.renderAt(t) for each exact frame time,
     so the result never depends on wall-clock jitter or dropped rAF frames.
   - Lossless source: each frame is a full-res PNG; ffmpeg does the only lossy
     step (H.264), once, at the end.
   - Perfect loop: we render exactly the frames [0 .. loopMs) — NOT including
     loopMs itself — because frame@loopMs == frame@0. Including both would
     duplicate the seam frame and cause a tiny hitch on repeat.

   Usage:
     node capture.mjs               # 30 fps, encodes MP4 if ffmpeg is found
     node capture.mjs --fps 60      # override fps
     node capture.mjs --frames-only # write PNGs, skip encoding

   Output:
     frames/frame_00000.png ...     # intermediate (kept; delete if you like)
     beemo-1440.mp4                   # final video
============================================================================ */

import { chromium } from 'playwright';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import os from 'node:os';

const HERE = dirname(fileURLToPath(import.meta.url));
const HTML = 'file:///' + join(HERE, 'beemo.html').replace(/\\/g, '/');
const FRAMES_DIR = join(HERE, 'frames');
const OUT_MP4 = join(HERE, 'beemo-1440.mp4');

/* ---- args -------------------------------------------------------------- */
const argv = process.argv.slice(2);
const getFlag = (name) => argv.includes(name);
const getVal  = (name, def) => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : def;
};
const FPS = parseInt(getVal('--fps', '60'), 10);
const FRAMES_ONLY = getFlag('--frames-only');

/* ---- locate ffmpeg ----------------------------------------------------- */
/* NOTE: We deliberately do NOT use Playwright's bundled ffmpeg. That build is
   compiled with --disable-everything and only supports a VP8 pipe for screen
   recording — it has no libx264, no MP4 muxer, and can't even read a %05d
   frame sequence from disk. We require a real ffmpeg.
   Install one:  winget install --id=Gyan.FFmpeg -e   (then reopen the shell) */
async function findFfmpeg() {
  // on PATH?
  const probe = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['ffmpeg']);
  if (probe.status === 0) {
    const p = probe.stdout.toString().split(/\r?\n/)[0].trim();
    if (p && !p.includes('ms-playwright')) return p; // skip the crippled bundle
  }
  // common Windows install locations (winget/choco/scoop/manual)
  const guesses = [
    join(os.homedir(), 'scoop', 'shims', 'ffmpeg.exe'),
    'C:\\ffmpeg\\bin\\ffmpeg.exe',
    join(process.env.ProgramData || 'C:\\ProgramData', 'chocolatey', 'bin', 'ffmpeg.exe'),
  ];
  for (const g of guesses) if (existsSync(g)) return g;
  // winget installs under LOCALAPPDATA but only add PATH after a shell restart,
  // so probe the package dir directly (covers the freshly-installed case).
  const wingetGlobBase = join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Packages');
  if (existsSync(wingetGlobBase)) {
    const { readdirSync } = await import('node:fs');
    for (const pkg of readdirSync(wingetGlobBase)) {
      if (!/ffmpeg/i.test(pkg)) continue;
      const pkgDir = join(wingetGlobBase, pkg);
      for (const sub of readdirSync(pkgDir)) {
        const exe = join(pkgDir, sub, 'bin', 'ffmpeg.exe');
        if (existsSync(exe)) return exe;
      }
    }
  }
  return null;
}

/* ---- render frames ----------------------------------------------------- */
async function renderFrames() {
  if (existsSync(FRAMES_DIR)) rmSync(FRAMES_DIR, { recursive: true, force: true });
  mkdirSync(FRAMES_DIR, { recursive: true });

  const browser = await chromium.launch();
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  await page.goto(HTML, { waitUntil: 'load' });

  const { loopMs, width, height } = await page.evaluate(() => ({
    loopMs: window.__BMO.loopMs, width: window.__BMO.width, height: window.__BMO.height,
  }));
  await page.setViewportSize({ width, height });
  await page.evaluate(() => window.__BMO.pause());

  const frameCount = Math.round((loopMs / 1000) * FPS);
  const msPerFrame = loopMs / frameCount; // exact, so last frame + 1 == loop start

  console.log(`canvas ${width}x${height} | loop ${(loopMs/1000).toFixed(2)}s | ${FPS}fps | ${frameCount} frames`);

  for (let i = 0; i < frameCount; i++) {
    const t = i * msPerFrame;
    await page.evaluate((ms) => window.__BMO.renderAt(ms), t);
    const name = 'frame_' + String(i).padStart(5, '0') + '.png';
    await page.screenshot({ path: join(FRAMES_DIR, name), clip: { x: 0, y: 0, width, height } });
    if (i % 30 === 0) process.stdout.write(`\r  rendered ${i}/${frameCount}`);
  }
  process.stdout.write(`\r  rendered ${frameCount}/${frameCount}\n`);
  await browser.close();
  return { frameCount };
}

/* ---- encode ------------------------------------------------------------ */
function encode(ffmpeg) {
  // yuv420p + even dimensions = maximally compatible (phones, players).
  // -movflags +faststart lets it start instantly. CRF 16 = visually lossless
  // for flat art. The frame sequence already represents one full loop.
  const args = [
    '-y',
    '-framerate', String(FPS),
    '-i', join(FRAMES_DIR, 'frame_%05d.png'),
    '-c:v', 'libx264',
    '-pix_fmt', 'yuv420p',
    '-crf', '16',
    '-preset', 'slow',
    '-movflags', '+faststart',
    OUT_MP4,
  ];
  console.log('\nffmpeg', args.join(' '));
  const r = spawnSync(ffmpeg, args, { stdio: 'inherit' });
  return r.status === 0;
}

/* ---- main -------------------------------------------------------------- */
const { frameCount } = await renderFrames();

if (FRAMES_ONLY) {
  console.log(`\nWrote ${frameCount} PNGs to frames/. Skipping encode (--frames-only).`);
  console.log('Encode later with any ffmpeg:');
  console.log(`  ffmpeg -y -framerate ${FPS} -i frames/frame_%05d.png -c:v libx264 -pix_fmt yuv420p -crf 16 -movflags +faststart beemo-1440.mp4`);
  process.exit(0);
}

const ffmpeg = await findFfmpeg();
if (!ffmpeg) {
  console.log('\n⚠ ffmpeg not found. Frames are in frames/. Install ffmpeg, then:');
  console.log(`  ffmpeg -y -framerate ${FPS} -i frames/frame_%05d.png -c:v libx264 -pix_fmt yuv420p -crf 16 -movflags +faststart beemo-1440.mp4`);
  process.exit(0);
}

console.log('using ffmpeg:', ffmpeg);
const ok = encode(ffmpeg);
console.log(ok ? `\n✓ Done -> ${OUT_MP4}` : '\n✗ ffmpeg failed (see output above).');
process.exit(ok ? 0 : 1);
