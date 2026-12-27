// Post-production for the PriceClean demo:
//   raw/base-1440x810.mp4 + raw/timeline.json  →  30 s captioned master + 9:16 cut + soundtrack
//
// Usage (from the priceclean folder, after marketing/record-demo.mjs):
//   node marketing/build-video.mjs
//
// Needs: playwright-core (for rendering caption/brand cards with the app fonts), ffmpeg + ffprobe.
// Outputs:
//   marketing/priceclean-demo.mp4            1440×900, 30 fps, captions + original soundtrack
//   marketing/priceclean-demo-vertical.mp4   1080×1920, 30 fps, branded frame, captions + soundtrack
//   marketing/priceclean-demo-poster.jpg     hero frame from the captioned master
//   marketing/priceclean-demo-poster-vertical.jpg
//   marketing/raw/*                          intermediates (git-ignored)

import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const RAW = path.join(HERE, 'raw');
const BASE = path.join(RAW, 'base-1440x810.mp4');
const TIMELINE = JSON.parse(fs.readFileSync(path.join(RAW, 'timeline.json'), 'utf8'));
const TARGET = TIMELINE.targetSeconds || 30;
const FPS = 30;

for (const p of [BASE]) if (!fs.existsSync(p)) throw new Error(`Missing ${p}. Run marketing/record-demo.mjs first.`);

const DIRS = { bands: path.join(RAW, 'bands'), vcues: path.join(RAW, 'vcues') };
for (const d of Object.values(DIRS)) fs.mkdirSync(d, { recursive: true });

// ---------------------------------------------------------------------------- fonts (exact app fonts)
const b64 = (file) => fs.readFileSync(path.join(ROOT, file)).toString('base64');
const FONT_CSS = `
@font-face{font-family:'Manrope';font-style:normal;font-weight:200 800;src:url(data:font/woff2;base64,${b64('node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2')}) format('woff2');}
@font-face{font-family:'Fraunces';font-style:normal;font-weight:100 900;src:url(data:font/woff2;base64,${b64('node_modules/@fontsource-variable/fraunces/files/fraunces-latin-wght-normal.woff2')}) format('woff2');}
`;

// ---------------------------------------------------------------------------- cue cards
const CL = Object.fromEntries(TIMELINE.clicks.map((c) => [c.label, c.t]));
const at = (label) => {
  if (typeof CL[label] !== 'number') throw new Error(`Timeline is missing click "${label}"`);
  return CL[label];
};
const marks = Object.fromEntries(TIMELINE.marks.map((m) => [m.label, m.t]));

const cueDefs = [
  {
    id: 'landing',
    step: 1,
    stepLabel: 'STEP 01 · INPUT',
    start: 0,
    end: at('load-sample') + 0.33,
    band: 'Load a messy supplier list — or paste text',
    headline: 'Supplier list in.<br><em>Store-ready CSV</em> out.',
    chips: ['Excel', 'CSV', 'PDF', 'WhatsApp paste'],
    chipsAmber: [],
    sub: '100% in your browser — your files never leave your computer.',
  },
  {
    id: 'sample',
    step: 2,
    stepLabel: 'STEP 02 · CLEAN & MAP',
    start: null,
    end: at('step:Input') + 0.2,
    band: 'Sample loaded: 15 messy products, auto-cleaned',
    headline: 'Messy sample,<br><em>cleaned.</em>',
    title: '15 products cleaned in one click',
    sub: '',
  },
  {
    id: 'raw',
    step: 1,
    stepLabel: 'STEP 01 · INPUT',
    start: null,
    end: at('step:Clean & Map') + 0.3,
    band: 'Title rows, mixed currencies, blanks and subtotals',
    headline: 'Real mess?<br><em>No problem.</em>',
    chips: ['Title rows', 'Rs. 1,450 / PKR 2,100', 'Blank lines', 'Subtotals'],
    chipsAmber: [],
    sub: 'That is the actual sample supplier sheet — untouched.',
  },
  {
    id: 'mapping',
    step: 2,
    stepLabel: 'STEP 02 · CLEAN & MAP',
    start: null,
    end: marks['leaving mapping grid'] ?? 11.4, // page starts scrolling from the mapping grid to skipped rows here
    band: 'Pick the header row — columns map themselves',
    headline: 'Pick the header.<br><em>Columns map.</em>',
    headlineClass: 'small',
    title: 'SKU · Name · Price · Category · Stock · Barcode',
    sub: 'Save the mapping as a <b>supplier template</b> for next month.',
  },
  {
    id: 'skipped',
    step: 2,
    stepLabel: 'STEP 02 · CLEAN & MAP',
    start: null,
    end: at('continue-rules') + 0.27,
    band: 'Blanks & subtotals skipped — inspect them anytime',
    headline: 'Blanks &amp; subtotals<br><em>skipped.</em>',
    headlineClass: 'small',
    title: '23 source rows → 15 clean products',
    sub: 'Open <b>Inspect skipped</b> to see every blank line, subtotal and total left out.',
  },
  {
    id: 'rules',
    step: 3,
    stepLabel: 'STEP 03 · PRICE RULES',
    start: null,
    end: at('hike-7') + 0.23,
    band: 'Apply +7% — or any margin — in one click',
    headline: 'Apply your margin<br>in <em>one click.</em>',
    headlineClass: 'small',
    title: '+7% bulk hike',
    sub: 'Or fixed fee, rounding to .99 / .95, SKU prefix and suffix.',
  },
  {
    id: 'hike',
    step: 3,
    stepLabel: 'STEP 03 · PRICE RULES',
    start: null,
    end: at('review-export') + 0.28,
    band: '1,450 → 1,551.50: old price, new price and diff, live',
    headline: '1,450 <em>→ 1,551.50</em>',
    title: 'Old price, new price, diff — live.',
    sub: 'Round, edit any row inline, or type a manual New Price override.',
  },
  {
    id: 'export',
    step: 4,
    stepLabel: 'STEP 04 · EXPORT',
    start: null,
    end: at('download-csv') + 0.23,
    band: 'Export to Shopify, WooCommerce or Daraz',
    headline: 'Export to<br><em>your store.</em>',
    chips: ['Shopify', 'WooCommerce', 'Daraz / POS'],
    chipsAmber: [0],
    sub: 'Exact schemas · CSV with BOM or XLSX · test batch or full file.',
  },
  {
    id: 'csv',
    step: 4,
    stepLabel: 'STEP 04 · EXPORT',
    start: null,
    end: TARGET,
    band: 'Clean CSV out — your files never leave this tab',
    headline: 'Clean CSV out.<br><em>Ready to import.</em>',
    headlineClass: 'small',
    title: 'priceclean-shopify-test-25…csv',
    sub: '15 rows · 10 Shopify columns · generated locally in this tab.',
  },
];
cueDefs.forEach((c, i) => {
  if (c.start === null) c.start = i === 0 ? 0 : cueDefs[i - 1].end;
});
const CUES = cueDefs.map((c, i) => ({
  ...c,
  start: Number(c.start.toFixed(2)),
  end: Number((i === cueDefs.length - 1 ? TARGET : c.end).toFixed(2)),
  bandPng: path.join(DIRS.bands, `band-${String(i + 1).padStart(2, '0')}.png`),
  vcuePng: path.join(DIRS.vcues, `vcue-${String(i + 1).padStart(2, '0')}.png`),
}));
console.log('cues:', CUES.map((c) => `${c.id} ${c.start.toFixed(2)}–${c.end.toFixed(2)}`).join(' | '));

// ---------------------------------------------------------------------------- HTML templates
const TAG_SVG = `<svg viewBox="0 0 64 64" width="36" height="36" aria-hidden="true"><path d="M35.2 13.5H21.5a4 4 0 0 0-4 4v13.7l17.6 17.6a4 4 0 0 0 5.66 0l11.3-11.3a4 4 0 0 0 0-5.66L35.2 13.5Z" fill="#0B3A2C"/><circle cx="27.2" cy="25.2" r="3.4" fill="#F2C879"/></svg>`;
const SHIELD_SVG = `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/></svg>`;

function bandHtml(cue) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${FONT_CSS}
  *{box-sizing:border-box;margin:0;padding:0}
  html,body{width:1440px;height:90px;overflow:hidden;font-family:'Manrope',sans-serif;-webkit-font-smoothing:antialiased}
  .band{width:1440px;height:90px;display:flex;align-items:center;gap:22px;padding:0 40px;color:#F7F5EE;
    background:linear-gradient(90deg,#07261D 0%,#0B3729 42%,#104A38 100%)}
  .step{display:flex;align-items:center;gap:11px;color:#F2C879;font-weight:800;font-size:16px;letter-spacing:.13em;white-space:nowrap}
  .step i{width:9px;height:9px;border-radius:50%;background:#F2C879;display:block}
  .step::after{content:'';width:1.5px;height:26px;background:rgba(247,245,238,.22);margin-left:16px}
  .cap{flex:1;min-width:0;font-weight:700;font-size:25px;letter-spacing:-.012em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .logo{font-family:'Fraunces',serif;font-weight:700;font-size:27px;letter-spacing:-.01em;white-space:nowrap}
  </style></head><body><div class="band">
    <div class="step"><i></i>${cue.stepLabel}</div>
    <div class="cap">${cue.band}</div>
    <div class="logo">PriceClean.</div>
  </div></body></html>`;
}

function verticalBgHtml() {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${FONT_CSS}
  *{box-sizing:border-box;margin:0;padding:0}
  html,body{width:1080px;height:1920px;overflow:hidden;font-family:'Manrope',sans-serif;-webkit-font-smoothing:antialiased}
  body{position:relative;background:
    radial-gradient(760px 560px at 104% 78%, rgba(242,200,121,.30), rgba(242,200,121,0) 70%),
    radial-gradient(760px 640px at -6% 64%, rgba(15,85,63,.13), rgba(15,85,63,0) 70%),
    radial-gradient(600px 420px at 50% 108%, rgba(242,200,121,.14), rgba(242,200,121,0) 70%),
    #F5F3EC}
  .dots{position:absolute;left:64px;top:1236px;width:180px;height:1px;opacity:0}
  .frame{position:absolute;left:22px;top:612px;width:1036px;height:595px;border-radius:34px;background:#FFFFFF;
    border:1.5px solid rgba(11,58,44,.10);
    box-shadow:0 46px 84px -28px rgba(11,58,44,.42), 0 8px 22px -12px rgba(11,58,44,.16), inset 0 0 0 1px rgba(255,255,255,.8)}
  .hr{position:absolute;left:64px;right:64px;top:1746px;height:1.5px;background:rgba(11,58,44,.13)}
  .footer{position:absolute;left:64px;right:64px;top:1786px;height:96px;display:flex;align-items:center;justify-content:space-between}
  .url{display:flex;align-items:center;gap:13px;background:#0B3A2C;color:#F7F5EE;border-radius:999px;padding:20px 32px;font-weight:800;font-size:28px;letter-spacing:.005em;box-shadow:0 14px 26px -14px rgba(11,58,44,.6)}
  .url i{display:block;width:11px;height:11px;border-radius:50%;background:#F2C879}
  .foot{text-align:right}
  .foot b{display:flex;align-items:center;justify-content:flex-end;gap:9px;font-size:27px;font-weight:800;color:#0B3A2C;letter-spacing:-.01em}
  .foot span{display:block;margin-top:5px;font-size:22px;font-weight:600;color:#566B62}
  </style></head><body>
    <div class="frame"></div>
    <div class="hr"></div>
    <div class="footer">
      <div class="url"><i></i>priceclean.vercel.app</div>
      <div class="foot"><b>${SHIELD_SVG}100% browser-based</b><span>Your files never leave your computer.</span></div>
    </div>
  </body></html>`;
}

function verticalCueHtml(cue) {
  const bars = [1, 2, 3, 4]
    .map((n) => `<span class="${n <= cue.step ? 'on' : ''}"></span>`)
    .join('');
  const chips = cue.chips?.length
    ? `<div class="chips">${cue.chips
        .map((c, i) => `<span class="${cue.chipsAmber?.includes(i) ? 'amber' : ''}">${c}</span>`)
        .join('')}</div>`
    : '';
  const title = cue.title ? `<div class="title">${cue.title}</div>` : '';
  const sub = cue.sub ? `<div class="sub">${cue.sub}</div>` : '';
  return `<!doctype html><html><head><meta charset="utf-8"><style>${FONT_CSS}
  *{box-sizing:border-box;margin:0;padding:0}
  html,body{width:1080px;height:1920px;background:transparent;overflow:hidden;font-family:'Manrope',sans-serif;-webkit-font-smoothing:antialiased}
  .top{position:absolute;left:0;top:0;width:1080px;height:596px;border-radius:0 0 64px 64px;overflow:hidden;color:#F7F5EE;
    background:linear-gradient(140deg,#07261D 0%,#0B3A2C 46%,#10503C 100%)}
  .b1{position:absolute;right:-190px;top:-240px;width:560px;height:560px;border-radius:50%;
    background:radial-gradient(circle,rgba(242,200,121,.28),rgba(242,200,121,0) 68%)}
  .b2{position:absolute;left:-180px;bottom:-280px;width:500px;height:500px;border-radius:50%;
    background:radial-gradient(circle,rgba(167,216,196,.22),rgba(167,216,196,0) 68%)}
  .top-in{position:relative;height:100%;padding:56px 64px 0}
  .brand{display:flex;align-items:center;justify-content:space-between;height:62px}
  .brand-left{display:flex;align-items:center;gap:18px}
  .mark{width:58px;height:58px;border-radius:17px;background:#F2C879;display:flex;align-items:center;justify-content:center;box-shadow:0 10px 22px -10px rgba(0,0,0,.5)}
  .word{font-family:'Fraunces',serif;font-weight:700;font-size:47px;letter-spacing:-.015em}
  .pill{display:flex;align-items:center;gap:12px;border:1.5px solid rgba(247,245,238,.30);background:rgba(247,245,238,.07);border-radius:999px;padding:13px 24px;font-size:22px;font-weight:700;color:#D8ECE1;letter-spacing:.005em}
  .step{display:inline-flex;align-items:center;gap:12px;margin-top:34px;padding:11px 24px 11px 20px;border-radius:999px;background:rgba(242,200,121,.14);border:1.5px solid rgba(242,200,121,.5);color:#F2C879;font-size:21px;font-weight:800;letter-spacing:.15em}
  .step i{display:block;width:10px;height:10px;border-radius:50%;background:#F2C879}
  h1{margin-top:24px;font-family:'Fraunces',serif;font-weight:640;font-size:80px;line-height:1.02;letter-spacing:-.024em;max-width:960px;text-wrap:balance}
  h1.small{font-size:69px}
  h1.xsmall{font-size:60px}
  h1 em{font-style:normal;color:#F2C879}
  .bars{position:absolute;left:64px;right:64px;bottom:28px;display:flex;gap:12px}
  .bars span{flex:1;height:6px;border-radius:4px;background:rgba(247,245,238,.20)}
  .bars span.on{background:#F2C879}
  .bottom{position:absolute;left:64px;right:64px;top:1256px;color:#0B3A2C}
  .rule{width:86px;height:8px;border-radius:6px;background:#E9B85C;margin-bottom:26px}
  .chips{display:flex;flex-wrap:wrap;gap:14px}
  .chips span{background:#FFFFFF;border:2px solid #D8E3D9;border-radius:999px;padding:14px 30px;font-weight:800;font-size:35px;line-height:1.2;color:#0F4E3B;box-shadow:0 12px 24px -14px rgba(11,58,44,.35);white-space:nowrap}
  .chips span.amber{background:#F2C879;border-color:#F2C879;color:#0B3A2C}
  .title{font-family:'Fraunces',serif;font-weight:640;font-size:61px;line-height:1.08;letter-spacing:-.02em;color:#0B3A2C}
  .title + .sub{margin-top:22px}
  .chips + .title{margin-top:24px}
  .sub{margin-top:24px;font-weight:600;font-size:31px;line-height:1.4;color:#4E635A;max-width:930px}
  .sub b{color:#0F4E3B;font-weight:800}
  </style></head><body>
    <div class="top">
      <div class="b1"></div><div class="b2"></div>
      <div class="top-in">
        <div class="brand">
          <div class="brand-left"><div class="mark">${TAG_SVG}</div><div class="word">PriceClean.</div></div>
          <div class="pill">${SHIELD_SVG}100% browser-based</div>
        </div>
        <div class="step"><i></i>${cue.stepLabel}</div>
        <h1 class="${cue.headlineClass || ''}">${cue.headline}</h1>
      </div>
      <div class="bars">${bars}</div>
    </div>
    <div class="bottom">
      <div class="rule"></div>
      ${chips}${title}${sub}
    </div>
  </body></html>`;
}

// ---------------------------------------------------------------------------- render PNG cards
async function renderCards() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const shoot = async (html, width, height, outPath, transparent) => {
      const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
      await page.setContent(html, { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: outPath, omitBackground: transparent, type: 'png' });
      await page.close();
    };
    for (const cue of CUES) {
      await shoot(bandHtml(cue), 1440, 90, cue.bandPng, false);
      await shoot(verticalCueHtml(cue), 1080, 1920, cue.vcuePng, true);
    }
    await shoot(verticalBgHtml(), 1080, 1920, path.join(RAW, 'vertical-bg.png'), false);
  } finally {
    await browser.close();
  }
  console.log('cards rendered:', CUES.length * 2 + 1, 'PNGs');
}

// ---------------------------------------------------------------------------- original soundtrack (synthesised)
function buildSoundtrack(outPath) {
  const SR = 48000;
  const N = Math.round(SR * TARGET);
  const L = new Float64Array(N);
  const R = new Float64Array(N);
  const TAU = Math.PI * 2;
  const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const clamp01 = (x) => Math.min(1, Math.max(0, x));

  const add = (startSec, durSec, pan, fn) => {
    const s0 = Math.max(0, Math.round(startSec * SR));
    const s1 = Math.min(N, Math.round((startSec + durSec) * SR));
    if (s1 <= s0) return;
    // equal-power pan, unity at centre
    const ang = ((pan + 1) * Math.PI) / 4;
    const gl = Math.cos(ang) * Math.SQRT2;
    const gr = Math.sin(ang) * Math.SQRT2;
    for (let i = s0; i < s1; i += 1) {
      const v = fn((i - s0) / SR, i - s0);
      L[i] += v * gl;
      R[i] += v * gr;
    }
  };

  const partialTone = ({ partials, freq, attack, decay, release, dur, amp, detune = 0 }) => (t) => {
    const f = freq * Math.pow(2, detune / 1200);
    let v = 0;
    for (const [m, a] of partials) v += a * Math.sin(TAU * f * m * t);
    let env = 1;
    if (attack > 0) env *= Math.min(1, t / attack);
    if (decay) env *= Math.exp(-t / decay);
    if (release > 0) env *= clamp01((dur - t) / release) ** 1.5;
    return v * env * amp;
  };

  // ---- harmony plan: 12 bars at 96 bpm (bar = 2.5 s, three 10 s loops, last bar resolves to D)
  const BEAT = 0.625;
  const BAR = 2.5;
  const bars = [
    { root: 38, arp: [62, 66, 69, 73], pad: [50, 54, 57, 61], name: 'Dmaj7' }, // D
    { root: 35, arp: [59, 62, 66, 69], pad: [47, 50, 54, 57], name: 'Bm7' }, // Bm7
    { root: 43, arp: [55, 59, 62, 66], pad: [43, 47, 50, 54], name: 'Gmaj7' }, // Gmaj7
    { root: 45, arp: [57, 62, 64, 67], pad: [45, 50, 52, 55], name: 'A7sus' }, // A7sus4
  ];
  const arrangement = [0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 0]; // last bar = D

  const padPartials = [[1, 1], [2, 0.16], [3, 0.06]];
  const pluckPartials = [[1, 1], [2, 0.34], [3, 0.12], [4, 0.045]];
  const bassPartials = [[1, 1], [2, 0.26], [3, 0.07]];

  arrangement.forEach((chIdx, bar) => {
    const t0 = bar * BAR;
    const ch = bars[chIdx];
    const loop = Math.floor(bar / 4);
    const isLast = bar === arrangement.length - 1;

    // Pad: two slightly detuned voices per chord tone, overlapping into the next bar.
    if (t0 < TARGET - 0.2) {
      const padDur = Math.min(BAR + 0.7, TARGET - t0);
      ch.pad.forEach((m, idx) => {
        const pan = [-0.42, 0.34, -0.18, 0.46][idx] ?? 0;
        const amp = 0.036 * (idx === 0 ? 1.15 : 1);
        add(t0, padDur, pan - 0.12, partialTone({ partials: padPartials, freq: midi(m), attack: 0.55, release: 0.95, dur: padDur, amp, detune: -4 }));
        add(t0, padDur, pan + 0.12, partialTone({ partials: padPartials, freq: midi(m), attack: 0.6, release: 0.95, dur: padDur, amp, detune: +5 }));
      });
    }

    // Bass: syncopated root notes.
    if (t0 >= 2.5) {
      const hits = isLast ? [[0, 1.35, 1.0], [2, 0.95, 0.8]] : [[0, 0.95, 1.0], [1.5, 0.42, 0.62], [2.5, 0.8, 0.85]];
      for (const [b, dur, g] of hits) {
        add(t0 + b * BEAT, Math.min(dur, TARGET - (t0 + b * BEAT)), 0, (t) => {
          const f = midi(ch.root);
          const env = Math.min(1, t / 0.012) * Math.exp(-t / (dur * 0.55)) * clamp01((dur - t) / 0.07);
          const v = Math.sin(TAU * f * t) + 0.26 * Math.sin(TAU * 2 * f * t) + 0.07 * Math.sin(TAU * 3 * f * t);
          return v * env * 0.135 * g;
        });
      }
    }

    // Arpeggio / marimba pluck on eighth notes (from bar 2 onward it gains a counter pattern).
    if (t0 >= 1.25 || bar === 0) {
      const pattern = [0, 1, 2, 3, 2, 1, 2, 3];
      for (let e = 0; e < 8; e += 1) {
        const t = t0 + e * (BEAT / 2);
        if (t >= TARGET - 0.35) continue;
        if (bar === 0 && e < 2) continue; // let the first bar breathe in
        const note = ch.arp[pattern[e]];
        const amp = 0.062 * (e % 2 === 0 ? 1 : 0.8) * (loop === 2 && !isLast ? 1.07 : 1);
        const pan = e % 2 === 0 ? -0.28 : 0.28;
        const dur = 0.5;
        const voice = partialTone({ partials: pluckPartials, freq: midi(note), attack: 0.004, decay: 0.165, release: 0.12, dur, amp });
        add(t, dur, pan, voice);
        add(t + BEAT / 2, dur, -pan * 0.9, (tt) => voice(tt) * 0.27); // dotted echo
        add(t + BEAT, dur, pan * 0.8, (tt) => voice(tt) * 0.1);
      }
    }

    // Soft kick on beats 1 and 3.
    if (t0 >= 2.5) {
      const kicks = isLast ? [0, 2] : [0, 2, 3.5];
      for (const b of kicks) {
        const tClick = t0 + b * BEAT;
        if (tClick > TARGET - 0.5) continue;
        const g = b === 3.5 ? 0.55 : 1;
        add(tClick, 0.42, 0, (t) => {
          const phase = TAU * (46 * t + 84 * 0.038 * (1 - Math.exp(-t / 0.038)));
          const env = Math.min(1, t / 0.002) * Math.exp(-t / 0.145);
          return Math.sin(phase) * env * 0.17 * g;
        });
      }
    }

    // Rim / soft clap on beats 2 and 4, plus 16th-note shaker.
    if (t0 >= 2.5) {
      let seed = 1337 + bar * 31;
      const rnd = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296 * 2 - 1;
      };
      for (const b of [1, 3]) {
        const tClick = t0 + b * BEAT;
        if (tClick > TARGET - 0.4) continue;
        add(tClick, 0.16, 0.08, (t) => {
          const noise = rnd();
          return (noise * 0.8 * Math.exp(-t / 0.032) + Math.sin(TAU * 196 * t) * 0.5 * Math.exp(-t / 0.045)) * 0.05;
        });
      }
      // shaker on 16ths (skip the resolve bar's tail)
      for (let s = 0; s < 16; s += 1) {
        const tHit = t0 + s * (BEAT / 4);
        if (tHit > TARGET - 0.6) continue;
        const accent = [0.42, 0.18, 0.72, 0.22][s % 4] * (s % 2 === 0 ? 1 : 0.8);
        let prevNoise = 0;
        add(tHit, 0.07, s % 2 === 0 ? -0.24 : 0.24, (t) => {
          const n = rnd();
          const hp = n - prevNoise;
          prevNoise = n;
          return hp * Math.exp(-t / 0.016) * 0.034 * accent;
        });
      }
    }
  });

  // Final resolving shimmer (last bar): gentle rising pluck sparkle.
  [74, 78, 81, 86].forEach((m, i) => {
    const t = TARGET - 2.35 + i * 0.14;
    add(t, 1.4, i % 2 === 0 ? -0.3 : 0.3, partialTone({ partials: pluckPartials, freq: midi(m), attack: 0.006, decay: 0.5, release: 0.5, dur: 1.4, amp: 0.038 }));
  });

  // ---- SFX: mouse clicks from the timeline
  for (const c of TIMELINE.clicks) {
    if (c.t > TARGET - 0.4) continue;
    add(c.t, 0.09, 0, (t) => {
      const body = Math.sin(TAU * 230 * t) * Math.exp(-t / 0.02) * 0.115;
      const tick = Math.sin(TAU * 1650 * t) * Math.exp(-t / 0.007) * 0.082;
      return body + tick;
    });
  }

  // ---- SFX: download success chime (D major arpeggio), right after the Download CSV click
  const chimeAt = at('download-csv') + 0.1;
  [86, 90, 93, 98].forEach((m, i) => {
    const t = chimeAt + i * 0.085;
    const amp = [0.078, 0.074, 0.07, 0.04][i];
    add(t, 1.8, [-0.22, 0.12, -0.08, 0.22][i], partialTone({ partials: [[1, 1], [2, 0.22], [3, 0.06]], freq: midi(m), attack: 0.005, decay: 0.48, release: 0.5, dur: 1.8, amp }));
  });

  // ---- master: gentle high-pass (DC / rumble), global fade in/out, normalise
  const fadeIn = 0.18;
  const fadeOutStart = TARGET - 1.15;
  let peak = 0;
  for (let i = 0; i < N; i += 1) {
    const t = i / SR;
    let g = 1;
    if (t < fadeIn) g *= t / fadeIn;
    if (t > fadeOutStart) g *= Math.max(0, 1 - (t - fadeOutStart) / (TARGET - fadeOutStart)) ** 1.2;
    L[i] *= g;
    R[i] *= g;
    peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  }
  const gain = 0.75 / peak; // ≈ -15 LUFS, true peak around -2.5 dBTP: an audible but comfortable bed under the click SFX
  const pcm = Buffer.alloc(44 + N * 4);
  pcm.write('RIFF', 0);
  pcm.writeUInt32LE(36 + N * 4, 4);
  pcm.write('WAVE', 8);
  pcm.write('fmt ', 12);
  pcm.writeUInt32LE(16, 16);
  pcm.writeUInt16LE(1, 20);
  pcm.writeUInt16LE(2, 22);
  pcm.writeUInt32LE(SR, 24);
  pcm.writeUInt32LE(SR * 4, 28);
  pcm.writeUInt16LE(4, 32);
  pcm.writeUInt16LE(16, 34);
  pcm.write('data', 36);
  pcm.writeUInt32LE(N * 4, 40);
  for (let i = 0; i < N; i += 1) {
    const l = L[i] * gain;
    const r = R[i] * gain;
    pcm.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(l * 32767))), 44 + i * 4);
    pcm.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(r * 32767))), 46 + i * 4);
  }
  fs.writeFileSync(outPath, pcm);
  console.log(`soundtrack: ${outPath} (pre-normalise peak ${peak.toFixed(3)}, gain ${gain.toFixed(2)})`);
}

// ---------------------------------------------------------------------------- ffmpeg helpers
function run(args, label) {
  try {
    execFileSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', ...args], { stdio: 'pipe' });
  } catch (error) {
    console.error(`ffmpeg failed (${label}):`, error.stderr?.toString() || error.message);
    throw error;
  }
}

function mux(silentPath, soundtrackPath, outPath) {
  run(
    [
      '-i',
      silentPath,
      '-i',
      soundtrackPath,
      '-map',
      '0:v:0',
      '-map',
      '1:a:0',
      '-c:v',
      'copy',
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-ar',
      '48000',
      '-t',
      String(TARGET),
      '-movflags',
      '+faststart',
      outPath,
    ],
    `mux ${path.basename(outPath)}`,
  );
}

function buildLandscape(soundtrackPath, outPath) {
  const silent = path.join(RAW, 'landscape-silent.mp4');
  const inputs = ['-i', BASE];
  CUES.forEach((c) => inputs.push('-i', c.bandPng));
  let fc = '[0:v]pad=1440:900:0:0:color=0x0B2E24[v0];';
  let prev = 'v0';
  CUES.forEach((c, i) => {
    const next = `v${i + 1}`;
    fc += `[${prev}][${i + 1}:v]overlay=0:810:enable='gte(t,${c.start})*lt(t,${c.end})'[${next}];`;
    prev = next;
  });
  fc += `[${prev}]format=yuv420p[vout]`;
  run(
    [
      ...inputs,
      '-filter_complex',
      fc,
      '-map',
      '[vout]',
      '-t',
      String(TARGET),
      '-r',
      String(FPS),
      '-c:v',
      'libx264',
      '-preset',
      'slow',
      '-crf',
      '25', // screen content at 1440x900 stays crisp and keeps the committed file around 3.5 MB
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      silent,
    ],
    'landscape video',
  );
  mux(silent, soundtrackPath, outPath);
}

function buildVertical(soundtrackPath, outPath) {
  const silent = path.join(RAW, 'vertical-silent.mp4');
  const inputs = ['-i', BASE, '-loop', '1', '-framerate', String(FPS), '-i', path.join(RAW, 'vertical-bg.png')];
  CUES.forEach((c) => inputs.push('-i', c.vcuePng));
  let fc = '[0:v]scale=1008:567:flags=lanczos,setsar=1[vscr];';
  fc += '[1:v][vscr]overlay=36:626:shortest=1[b0];';
  let prev = 'b0';
  CUES.forEach((c, i) => {
    const next = `v${i + 1}`;
    fc += `[${prev}][${i + 2}:v]overlay=0:0:enable='gte(t,${c.start})*lt(t,${c.end})'[${next}];`;
    prev = next;
  });
  fc += `[${prev}]format=yuv420p[vout]`;
  run(
    [
      ...inputs,
      '-filter_complex',
      fc,
      '-map',
      '[vout]',
      '-t',
      String(TARGET),
      '-r',
      String(FPS),
      '-c:v',
      'libx264',
      '-preset',
      'slow',
      '-crf',
      '18',
      '-profile:v',
      'high',
      '-level',
      '4.1',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      silent,
    ],
    'vertical video',
  );
  mux(silent, soundtrackPath, outPath);
}

const probe = (file) =>
  execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration,size:stream=codec_name,width,height,r_frame_rate', '-of', 'json', file])
    .toString()
    .trim();

const poster = (video, atSec, outPath) => {
  run(['-ss', String(atSec), '-i', video, '-frames:v', '1', '-q:v', '2', outPath], `poster ${outPath}`);
};

// ---------------------------------------------------------------------------- run
const audioOnly = process.argv.includes('--audio-only');
const soundtrackPath = path.join(RAW, 'soundtrack.wav');
const landscapeOut = path.join(HERE, 'priceclean-demo.mp4');
const verticalOut = path.join(HERE, 'priceclean-demo-vertical.mp4');

buildSoundtrack(soundtrackPath);
if (audioOnly) {
  mux(path.join(RAW, 'landscape-silent.mp4'), soundtrackPath, landscapeOut);
  mux(path.join(RAW, 'vertical-silent.mp4'), soundtrackPath, verticalOut);
} else {
  await renderCards();
  buildLandscape(soundtrackPath, landscapeOut);
  buildVertical(soundtrackPath, verticalOut);
  // Rest on the Load Sample Data button just before the click: no stray corner cursor.
  const posterAt = Math.max(1.4, at('load-sample') - 0.3);
  poster(landscapeOut, posterAt, path.join(HERE, 'priceclean-demo-poster.jpg'));
  poster(verticalOut, posterAt, path.join(HERE, 'priceclean-demo-poster-vertical.jpg'));
}

console.log('landscape:', probe(landscapeOut));
console.log('vertical: ', probe(verticalOut));
console.log('done.');
