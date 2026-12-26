# PriceClean

**Supplier price list in. Store-ready CSV out.** PriceClean turns messy supplier price lists (Excel, CSV, text-based PDF or a pasted WhatsApp message) into clean, import-ready files for Shopify, WooCommerce and Daraz / generic POS — entirely in your browser tabs.

There is **no backend, no database, no account and no AI API**. Every file is read locally with JavaScript; nothing is uploaded anywhere. Saved supplier templates live in your browser's `localStorage`.

**Live app:** [priceclean.vercel.app](https://priceclean.vercel.app)

---

## Demo (30 seconds)

[![PriceClean — messy supplier list to store-ready CSV](marketing/priceclean-demo-poster.jpg)](marketing/priceclean-demo.mp4)

**Load Sample Data → messy sheet → apply +7% → export clean CSV.**

| Cut | File | Notes |
| --- | --- | --- |
| Landscape | [`marketing/priceclean-demo.mp4`](marketing/priceclean-demo.mp4) | 1440×900, 30 fps, 30.0 s, burned-in caption band, original soundtrack + click and download SFX |
| Vertical 9:16 | [`marketing/priceclean-demo-vertical.mp4`](marketing/priceclean-demo-vertical.mp4) | 1080×1920, same 30 s timeline framed with step pills, headlines and the live app window |
| Posters | [`priceclean-demo-poster.jpg`](marketing/priceclean-demo-poster.jpg) · [`priceclean-demo-poster-vertical.jpg`](marketing/priceclean-demo-poster-vertical.jpg) | Hero frames from each cut |

The music and sound effects are synthesised in code (`marketing/build-video.mjs`), so there are no third-party audio licences involved. To rebuild from scratch against the production build:

```bash
npm run preview -- --port 4173 --strictPort   # terminal 1
npm i --no-save playwright-core               # Chromium capture (needs Chrome + ffmpeg on PATH)
node marketing/record-demo.mjs                # records raw capture + base master + timeline.json
node marketing/build-video.mjs                # overlays, soundtrack, landscape + vertical cuts, posters
```

Cue timings live in the `cueDefs` table at the top of `marketing/build-video.mjs`. They are pinned to the measured click times (below), so after re-recording check the logged cue windows before publishing.

---

## What it does

### Step 1 · Input
- **Upload File** — `.xlsx`, `.xls`, `.csv` and text-based `.pdf`, up to 25 MB. Multi-sheet workbooks get a worksheet picker.
- **Paste WhatsApp Text** — deterministic (non-AI) parsing of lines such as `Panadol 500mg - Rs. 1,450`, `Augmentin 625: 2100` or `SKU-101 Brake Pad 3500`; bullets, bold markers, tab-separated tables and markdown pipe tables also work. Each product line needs a trailing numeric price.
- **PDF handling** — selectable text is extracted locally with `pdfjs-dist` and grouped into rows/columns. Scanned-image PDFs produce a clear warning (no OCR is attempted).
- **Load Sample Data** — a deliberately messy pharmacy price list (title rows, mixed `Rs. 1,450` / `PKR 2,100.00` / `1,120/-` formats, blank lines, subtotal rows) with a +7% rule preset.
- **Price Hike / Update Mode** (optional) — upload your existing store inventory CSV/XLSX alongside the new supplier list.

### Step 2 · Clean & Map
- Choose the real **header row** (dropdown or row number); rows above it are ignored as titles/notes.
- **Auto-skip** blank rows and rows labelled Subtotal / Total / Grand Total — with an "Inspect skipped (N)" panel, and a switch to include them if you prefer.
- Map source columns to **SKU, Product Name, Cost / Price, Category, Stock, Barcode, Description**. Name and Price are required to continue; SKU is strongly recommended.
- Prices are cleaned deterministically (`Rs. 1,450` → `1450`, `1,120/-` → `1120`). Issues flagged: non-numeric price, missing name, missing SKU, duplicate SKU.
- **Saved supplier templates** — store header row, column mapping, skip setting and price rules in `localStorage`; reload them in one click next month. Templates survive a page refresh and never leave the browser.

### Step 3 · Price Rules
- Bulk **percent change** (negative values discount) + **fixed fee**, applied in one pass.
- **Rounding modes:** None, Nearest 1, Nearest 5, Nearest 10, Nearest 50, End in .99, End in .95.
- Optional **SKU prefix / suffix** with live preview.
- Live **before/after table**: Old Price, New Price, Diff, status badges; search filter; inline editing of product name, SKU, supplier price and (where relevant) baseline price.
- **Manual New Price override** per row — blank = computed by the rule; clearing it resets to auto. A valid override can rescue a row with a non-numeric supplier price or a zero rule result.
- Live **stats bar**: Total Rows · Valid Rows · Flagged Issues · Updated Prices.

### Update Mode
With an existing inventory loaded:
1. Match supplier rows to store items by **normalized SKU** (trimmed, uppercased, separators removed), then by **normalized exact product name** (case/punctuation/spacing-insensitive, same words).
2. Matched items keep their existing store SKU, name, stock, category and barcode — **only the price is updated**. Unchanged prices are labelled “unchanged”.
3. Store items not present in the new list are **retained as-is** in the export.
4. Supplier rows matching nothing are flagged **new item** and appended (SKU affixes apply to new items only; the original SKU is always used for matching).

The export is the complete updated inventory, ready to re-import.

### Step 4 · Export
Exact column names and order per target:

| Target | Columns |
| --- | --- |
| **Shopify** | `Handle, Title, Vendor, Type, Tags, Published, Variant SKU, Variant Inventory Qty, Variant Price, Status` |
| **WooCommerce** | `Type, SKU, Name, Published, Regular price, Stock, Categories` |
| **Daraz / Generic POS** | `SKU, Product Name, Old Price, New Price, Category, Stock, Barcode` |

- Fill in the **Vendor / store name** for Shopify (defaults to “My Store”).
- Shopify handles are URL-safe, accent-stripped and deduplicated with `-2`, `-3`, … suffixes.
- Export scope: **First 25 rows (Test Import)** or **Full File**.
- Download as **CSV** (UTF-8 with BOM so Excel opens it cleanly) or **.xlsx**.
- Live export preview of the exact rows and columns being downloaded.
- Only rows with a product name and a valid positive final price are exported; rows with missing/duplicate SKUs are still exported (blank SKU) but stay flagged.

---

## Tech stack

- **React 18 + TypeScript + Vite 6**
- **Tailwind CSS 3** (custom paper/pine/coral palette, Manrope + Fraunces fonts via `@fontsource-variable`)
- **xlsx (SheetJS)** for Excel read/write
- **papaparse** for CSV parse/serialize
- **pdfjs-dist** for text-based PDF extraction (worker bundled locally as a Vite asset)
- **lucide-react** icons
- No router, no state library, no server code.

## Getting started

```bash
npm install
npm run dev        # local dev server (Vite)
npm run build      # type-check (tsc --noEmit) + production build → dist/
npm run preview    # preview the production build
npm run typecheck  # TypeScript only
```

Requires Node 18+ (Node 20+ recommended).

## Deploying to Vercel (free tier)

The repo includes a `vercel.json` with framework `vite`, build command `npm run build` and output directory `dist`. Either:

- **Dashboard:** import the repository at [vercel.com/new](https://vercel.com/new) — Vercel auto-detects Vite; no environment variables needed — or
- **CLI:** `npm i -g vercel && vercel` from this folder.

The app is deployed at **[priceclean.vercel.app](https://priceclean.vercel.app)** (Vercel project `priceclean`, production deploy from this folder with the Vercel CLI).

It is a static site: any static host (Netlify, Cloudflare Pages, GitHub Pages, S3) works the same way. There is no API, database or secret to configure.

## Privacy

- Files are read with the browser's `File` API and parsed in memory. No network request carries file contents; after the page has loaded you can turn off Wi-Fi and the whole flow (including export) still works.
- Exports are generated as `Blob` URLs and downloaded directly by your browser.
- The only data that persists is **saved supplier templates** in `localStorage`, which you can delete from Step 2 or clear with your browser's site-data controls.
- The app loads no analytics, fonts, scripts or trackers from third parties.

## Project structure

```
priceclean/
├─ index.html
├─ vite.config.ts / tailwind.config.js / postcss.config.js / tsconfig.json
├─ vercel.json
└─ src/
   ├─ main.tsx / App.tsx / index.css / types.ts
   ├─ components/
   │  ├─ ErrorBoundary.tsx     friendly crash screen
   │  ├─ ui.tsx                Switch, Notice, IssueBadges, StatBar, SectionHeading
   │  ├─ Step1Input.tsx        upload / paste / sample / update-mode inventory
   │  ├─ Step2CleanMap.tsx     header picker, mapping, skip control, templates
   │  ├─ Step3PriceRules.tsx   rules panel, before/after table, inline edits
   │  └─ Step4Export.tsx       format/scope picker, preview, downloads
   └─ lib/
      ├─ pricing.ts            price cleaning, bulk rules, rounding, formatting
      ├─ table.ts              header detection, automapping, normalization, issues
      ├─ paste.ts              deterministic WhatsApp / pasted text parser
      ├─ files.ts              XLSX / CSV / PDF / inventory readers
      ├─ exporters.ts          update-mode merge, export schemas, CSV/XLSX download
      ├─ sample.ts             built-in messy sample supplier list
      ├─ templates.ts          localStorage template persistence
      └─ text.ts               slugify, SKU/name normalizers, small helpers
marketing/
   ├─ record-demo.mjs             Playwright recorder → 30 s base master + click timeline
   ├─ build-video.mjs             captions, original soundtrack, landscape + vertical cuts, posters
   └─ priceclean-demo*.mp4/.jpg   published demo assets (raw intermediates are git-ignored)
```

`scripts/logic.test.ts` is a dependency-light assertion suite for the parsing/pricing/export logic:

```bash
npm test          # 21 checks: price cleaning, rounding, header detection, paste parsing, update matching, export schemas
```

The production build was also exercised end-to-end in Chrome (sample flow, rules, inline edits, CSV/XLSX downloads, update mode, templates, paste, multi-sheet XLSX, text PDF + scanned-PDF/corrupt-file warnings, 390 px mobile layout).

## Notes & limits

- **Scanned PDFs:** PriceClean does not OCR. If a PDF has no selectable text you get a clear message suggesting a text export or the paste tab.
- **Password-protected files** can't be opened; the error tells you so.
- File size limit is 25 MB per upload.
- Very large lists render a capped preview in Step 3 (150 rows, searchable) and Step 4 (200 rows), but **all** rows are cleaned, priced and exported.
- Templates are stored per browser and per origin; they are not synced between devices.
- Product **Description** is mapped and kept in the workspace but is not part of the three export schemas.
- Stock values that are blank or non-numeric export as `0`.
