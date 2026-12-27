// Records the PriceClean demo with Playwright + Chrome, then prepares the
// 30-second silent base master and a timeline of every click for the editor.
//
// Usage (from the priceclean folder):
//   npm run preview -- --port 4173 --strictPort      # in another terminal
//   npm i --no-save playwright-core
//   node marketing/record-demo.mjs                   # records + builds base master
//   node marketing/build-video.mjs                   # captions, music, vertical cut
//
// Outputs:
//   marketing/raw/capture.webm              raw Playwright capture
//   marketing/raw/base-1440x810.mp4         30 s silent, 30 fps H.264 master
//   marketing/raw/timeline.json             click + marker times in final seconds

import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RAW_DIR = path.join(HERE, 'raw');
const BASE = process.env.DEMO_URL || 'http://localhost:4173';
const SIZE = { width: 1440, height: 810 };
const TARGET_SECONDS = 30;

fs.rmSync(RAW_DIR, { recursive: true, force: true });
fs.mkdirSync(RAW_DIR, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const clicks = [];
const marks = [];
const startedAt = Date.now();
// Video recording starts when the page is created, not when the browser launches.
// Wall-clock event times are mapped to video time relative to this moment so the
// caption/SFX timeline stays aligned even when Chrome takes a few seconds to boot.
let videoStartWall = startedAt;
const now = () => (Date.now() - startedAt) / 1000;
const mark = (label) => {
  const wall = Date.now();
  const t = (wall - startedAt) / 1000;
  marks.push({ label, wall });
  console.log(`${t.toFixed(1).padStart(5)}s  ${label}`);
};

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const context = await browser.newContext({
  viewport: SIZE,
  deviceScaleFactor: 1,
  acceptDownloads: true,
  recordVideo: { dir: RAW_DIR, size: SIZE },
});

// Draw a visible pointer + click ripple in the page so the recording shows where we click.
await context.addInitScript(() => {
  const mount = () => {
    if (document.getElementById('__demo-cursor')) return;
    const style = document.createElement('style');
    style.textContent = `
      html { scroll-behavior: auto !important; }
      #__demo-cursor { position: fixed; left: 0; top: 0; z-index: 2147483647; pointer-events: none; width: 27px; height: 27px;
        filter: drop-shadow(0 2px 3px rgba(0,0,0,0.35)); will-change: transform; }
      .__demo-ripple { position: fixed; z-index: 2147483646; pointer-events: none; width: 10px; height: 10px; border-radius: 999px;
        border: 2px solid rgba(15,85,63,0.85); background: rgba(15,85,63,0.18); transform: translate(-50%, -50%);
        animation: __demo-ripple 520ms ease-out forwards; }
      @keyframes __demo-ripple { 0% { width: 10px; height: 10px; opacity: 0.9; } 100% { width: 64px; height: 64px; opacity: 0; } }
    `;
    document.documentElement.appendChild(style);
    const cursor = document.createElement('div');
    cursor.id = '__demo-cursor';
    cursor.innerHTML =
      '<svg width="27" height="27" viewBox="0 0 27 27" xmlns="http://www.w3.org/2000/svg"><path d="M4.5 3.2 L4.5 21.6 L9.7 16.9 L13 24.1 L16.2 22.6 L12.8 15.6 L19.7 15.3 Z" fill="#ffffff" stroke="#0d1f19" stroke-width="1.7" stroke-linejoin="round"/></svg>';
    document.documentElement.appendChild(cursor);
    let frame = 0;
    window.addEventListener(
      'mousemove',
      (event) => {
        const x = event.clientX;
        const y = event.clientY;
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
          cursor.style.transform = `translate(${x - 4}px, ${y - 3}px)`;
        });
      },
      true,
    );
    window.addEventListener(
      'mousedown',
      (event) => {
        const ripple = document.createElement('span');
        ripple.className = '__demo-ripple';
        ripple.style.left = `${event.clientX}px`;
        ripple.style.top = `${event.clientY}px`;
        document.documentElement.appendChild(ripple);
        window.setTimeout(() => ripple.remove(), 650);
      },
      true,
    );
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
});

videoStartWall = Date.now();
const page = await context.newPage();
const downloadPromise = new Promise((resolve) => page.once('download', resolve));

let cursor = { x: 1040, y: 430 };
await page.mouse.move(cursor.x, cursor.y);

async function moveTo(x, y, duration = 600) {
  const steps = Math.max(2, Math.round(duration / 18));
  const from = { ...cursor };
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    const nx = from.x + (x - from.x) * eased;
    const ny = from.y + (y - from.y) * eased;
    await page.mouse.move(nx, ny);
    cursor = { x: nx, y: ny };
    await sleep(15);
  }
}

async function centerOf(locator) {
  const box = await locator.boundingBox();
  if (!box || box.y < 0 || box.y + box.height > SIZE.height) {
    throw new Error('Target is not visible for the pointer: ' + JSON.stringify(box));
  }
  return { x: box.x + box.width * 0.48, y: box.y + box.height * 0.5 };
}

async function glideTo(locator, { duration = 550, settle = 220 } = {}) {
  const target = await centerOf(locator);
  await moveTo(target.x, target.y, duration);
  await sleep(settle);
  return target;
}

async function press(locator, { duration = 440, settle = 160, label = 'click' } = {}) {
  await glideTo(locator, { duration, settle });
  await page.mouse.down();
  clicks.push({ label, wall: Date.now() });
  await sleep(70);
  await page.mouse.up();
}

async function scrollToY(targetY, duration = 520) {
  const maxY = await page.evaluate(() => Math.max(0, document.documentElement.scrollHeight - window.innerHeight));
  const endY = Math.max(0, Math.min(targetY, maxY));
  await page.evaluate(
    ({ endY: y, duration: d }) =>
      new Promise((resolve) => {
        const startY = window.scrollY;
        const t0 = performance.now();
        const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
        const tick = (nowMs) => {
          const p = Math.min(1, (nowMs - t0) / d);
          window.scrollTo(0, startY + (y - startY) * ease(p));
          if (p < 1) requestAnimationFrame(tick);
          else resolve();
        };
        requestAnimationFrame(tick);
      }),
    { endY, duration },
  );
}

async function scrollToTopOf(locator, offset = 86, duration = 520) {
  const y = await locator.evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
  await scrollToY(y - offset, duration);
}

async function scrollToBottomOf(locator, marginBottom = 104, duration = 450) {
  const bottom = await locator.evaluate((el) => el.getBoundingClientRect().bottom + window.scrollY);
  const viewport = await page.evaluate(() => window.innerHeight);
  await scrollToY(bottom - viewport + marginBottom, duration);
}

const byRole = (role, name) => page.getByRole(role, { name });
const stepper = (label) => page.locator('nav[aria-label="PriceClean steps"] button').filter({ hasText: label });

async function clickStepper(label, nextSelector) {
  await scrollToY(0, 420);
  await sleep(100);
  await press(stepper(label), { duration: 360, settle: 120, label: `step:${label}` });
  await page.locator(nextSelector).first().waitFor({ timeout: 5000 });
}

let rawPath = null;
try {
  // ---------------------------------------------------------------- 1 · landing
  await page.goto(BASE, { waitUntil: 'networkidle' });
  mark('landing loaded');
  await sleep(1100);
  // rest cursor on an empty spot, then glide to Load Sample Data in the header
  await page.mouse.move(1000, 430);
  cursor = { x: 1000, y: 430 };
  await sleep(150);
  await press(byRole('button', 'Load Sample Data').first(), { duration: 700, settle: 220, label: 'load-sample' });
  await page.locator('#header-row-select').waitFor();
  mark('sample loaded → Step 2');
  await sleep(350);

  // ---------------------------------------------------------------- 2 · messy sheet
  await clickStepper('Input', 'input[aria-label="Choose a supplier price list file"]');
  await sleep(250);
  const rawCard = page.locator('.card').filter({ hasText: 'Raw preview' }).first();
  await scrollToTopOf(rawCard, 92, 600);
  mark('showing messy raw sheet');
  await sleep(600);
  // let the pointer rest on the messy price column so the currency mix is noticed
  await moveTo(1000, 610, 450);
  await sleep(1100);

  // ---------------------------------------------------------------- 3 · clean & map
  await clickStepper('Clean & Map', '#map-sku');
  await sleep(200);
  await scrollToTopOf(page.locator('#map-sku'), 120, 560);
  mark('mapping grid');
  await moveTo(430, 600, 450);
  await sleep(900);

  mark('leaving mapping grid');
  await scrollToTopOf(page.locator('.card').filter({ hasText: 'Auto-skip blank' }).last(), 86, 520);
  await sleep(250);
  await press(byRole('button', /Inspect skipped/), { duration: 360, settle: 140, label: 'inspect-skipped' });
  mark('inspect skipped opened');
  await sleep(1200);

  await scrollToTopOf(byRole('heading', 'Cleaned preview'), 96, 520);
  await moveTo(760, 560, 450);
  mark('cleaned preview');
  await sleep(950);

  // ---------------------------------------------------------------- 4 · apply +7%
  const continueToRules = byRole('button', /Continue to Price Rules/);
  await scrollToBottomOf(continueToRules, 104, 450);
  await press(continueToRules, { duration: 380, settle: 160, label: 'continue-rules' });
  await page.locator('#rule-percent').waitFor();
  mark('Step 3 price rules');
  await sleep(350);

  const bulkCard = page.locator('.card').filter({ hasText: 'Bulk pricing rules' }).first();
  await scrollToTopOf(bulkCard, 74, 450);
  await sleep(150);
  await press(byRole('button', /Reset rules/), { duration: 380, settle: 150, label: 'reset-rules' });
  mark('rules reset to 0%');
  await sleep(500);
  await press(byRole('button', '+7%', { exact: true }), { duration: 420, settle: 180, label: 'hike-7' });
  mark('+7% applied');
  await sleep(350);

  await scrollToTopOf(byRole('heading', 'Before vs. after'), 84, 620);
  await moveTo(1060, 470, 500);
  mark('before/after table visible');
  await sleep(1400);

  // ---------------------------------------------------------------- 5 · export CSV
  const reviewExport = byRole('button', /Review & Export/);
  await scrollToBottomOf(reviewExport, 104, 450);
  await press(reviewExport, { duration: 380, settle: 160, label: 'review-export' });
  await page.locator('#vendor-name').waitFor();
  mark('Step 4 export');
  await sleep(400);

  await scrollToTopOf(page.getByText('2 · Export options').first(), 90, 560);
  await sleep(300);
  await press(byRole('button', /Download CSV/), { duration: 420, settle: 180, label: 'download-csv' });

  const download = await Promise.race([downloadPromise, sleep(4000).then(() => null)]);
  mark(`CSV downloaded${download ? ` (${download.suggestedFilename()})` : ' (download event not seen)'}`);
  await sleep(350);

  await scrollToTopOf(byRole('heading', 'Export preview'), 86, 650);
  await moveTo(860, 520, 500);
  mark('export preview visible');
  await sleep(2100);

  // settle a final frame before closing so the recorder flushes the last moment
  await sleep(500);
  mark('recording finished');
} finally {
  rawPath = await page.video().path().catch(() => null);
  await context.close();
  await browser.close();
}

if (!rawPath || !fs.existsSync(rawPath)) {
  throw new Error('No raw video was produced.');
}

const capturePath = path.join(RAW_DIR, 'capture.webm');
fs.copyFileSync(rawPath, capturePath);
fs.rmSync(rawPath, { force: true });

const rawDuration = Number(
  execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', capturePath])
    .toString()
    .trim(),
);
const speed = rawDuration > TARGET_SECONDS + 0.4 ? rawDuration / TARGET_SECONDS : 1;
console.log(`raw capture: ${rawDuration.toFixed(2)}s → pacing at ${speed.toFixed(3)}x`);

// 30-second silent base master (still perfect quality for the caption/audio pass).
const basePath = path.join(RAW_DIR, 'base-1440x810.mp4');
const videoFilter = `${speed > 1 ? `setpts=PTS/${speed.toFixed(5)},` : ''}fps=30`;
execFileSync(
  'ffmpeg',
  [
    '-y',
    '-i',
    capturePath,
    '-vf',
    videoFilter,
    '-t',
    String(TARGET_SECONDS),
    '-an',
    '-c:v',
    'libx264',
    '-preset',
    'medium',
    '-crf',
    '16',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    basePath,
  ],
  { stdio: 'pipe' },
);

// Events are logged on wall-clock; convert to seconds into the video file, then
// apply the same pacing speed-up as the base master.
const CAPTURE_LAG_SECONDS = 0;
const toFinal = (wallMs) =>
  Math.min(TARGET_SECONDS, Math.max(0, (wallMs - videoStartWall) / 1000 - CAPTURE_LAG_SECONDS) / speed);
const timeline = {
  rawDuration,
  speed,
  targetSeconds: TARGET_SECONDS,
  clicks: clicks.map((c) => ({
    label: c.label,
    t: Number(toFinal(c.wall).toFixed(3)),
    rawT: Number(((c.wall - startedAt) / 1000).toFixed(3)),
  })),
  marks: marks.map((m) => ({
    label: m.label,
    t: Number(toFinal(m.wall).toFixed(3)),
    rawT: Number(((m.wall - startedAt) / 1000).toFixed(3)),
  })),
};
fs.writeFileSync(path.join(RAW_DIR, 'timeline.json'), JSON.stringify(timeline, null, 2));

console.log('base master:', basePath);
console.log('timeline:   ', path.join(RAW_DIR, 'timeline.json'));
for (const c of timeline.clicks) console.log(`  click ${c.t.toFixed(2).padStart(5)}s  ${c.label}`);
console.log('next: node marketing/build-video.mjs');
