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
- **PDF handling** — selectable text is extracted locally with `pdfjs-dist`. Table columns are learned from the horizontal coverage of text runs across the whole document, wrapped cells join back into one row, repeated page headers/footers and footer notes after a `GRAND TOTAL` line are dropped, and a two-line header (`Item Code` / `/SKU`) is folded together. Scanned-image PDFs produce a clear warning (no OCR is attempted).
- **Load Sample Data** — a deliberately messy pharmacy price list (title rows, mixed `Rs. 1,450` / `PKR 2,100.00` / `1,120/-` formats, blank lines, subtotal rows) with a +7% rule preset.
- **Price Hike / Update Mode** (optional) — upload your existing store inventory CSV/XLSX alongside the new supplier list.

### Step 2 · Clean & Map
- Choose the real **header row** (dropdown or row number); rows above it are ignored as titles/notes.
- **Auto-skip** blank rows, section headings (such as `---SECTION A---`) and rows labelled Subtotal / Total / Grand Total — including qualified labels like `Subtotal (Section A — …)`. An "Inspect skipped (N)" panel shows what was skipped, with a switch to include those rows if you prefer.
- Map source columns to **SKU, Product Name, Cost / Price, Category, Stock, Barcode, Description**. Name and Price are required to continue; SKU is strongly recommended.
- Prices are cleaned deterministically (`Rs. 1,450` → `1450`, `1,120/-` → `1120`, `Rs. 590.00*` → `590.00`); supplier footnote markers (`* † ‡ § ¶`) are stripped from prices and from the ends of mapped text fields. Issues flagged: non-numeric price, missing name, missing SKU, duplicate SKU.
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

### Hard stress test (regression fixture)

[`scripts/fixtures/PriceClean_Hard_Stress_Test.pdf`](scripts/fixtures/PriceClean_Hard_Stress_Test.pdf) is a 4-page synthetic pharma trade list (AL-NOOR PHARMA) built to break PDF import: 54 product rows, 5 section dividers, 3 subtotal/total rows, wrapped descriptions/barcodes/prices, mixed currency formats, a two-line header, repeated page headers/footers, footnote `*` markers, 5 bad-price traps (`TBD`, `Ask Sales`, `Out of Stock`, `0.00`, `-150.00`), one missing SKU, one case-insensitive duplicate (`phm-104` / `PHM-104`), and footer notes after the grand total.

The unmodified build was run first and every failure was logged before changing code. It returned **149 rows × 1 column**, guessed Row 3 (`SUBJECT: Revised Wholesale Trade Price List…`) as the header, mapped only Price to column A, showed 50 garbage rows, skipped only blank rows and disabled Continue — while still showing a success toast.

What the stress test found and fixed:

1. **PDF columns collapsed into one cell** — the old banding merged every text run across all rows. Replaced with whole-document column detection in `src/lib/pdfExtract.ts` (per-point horizontal coverage of multi-segment lines, 20% threshold).
2. **Single-cell prose scored as a header** — `scoreHeaderCandidate` now requires at least two non-empty cells, so the real Row 8 header is detected.
3. **Dishonest success feedback** — the upload toast now reports the detected header row, and switches to an info warning when Product Name / Price are not detected. The PDF note reports column/page counts and warns when only one column was found.
4. **Qualified subtotals not skipped** — `Subtotal (Section A — …)` and `GRAND TOTAL (Reference Check …)` now match; product names like "Total Care Shampoo" still don't.
5. **Section headings and page furniture imported as products** — section headings are recognised and auto-skipped (reason "Section heading"); repeated headers/footers and anything after the grand-total row are dropped during PDF extraction.
6. **Wrapped lines split into separate rows** — continuation lines merge back into their row (digit/barcode fragments concatenate; hyphenated words join cleanly; a missing-SKU row with descriptive text and a numeric price stays its own row).
7. **Two-line header left half-merged** — `/SKU` and `/Ref` fold into `Item Code /SKU` and `Barcode /Ref`, so all six columns auto-map.
8. **Footnote markers broke prices and leaked into names** — `Rs. 590.00*` now parses as `590.00`; trailing `*` markers are removed from mapped fields.

Result on the same PDF after fixes: 6 columns, 70 reconstructed rows, header at Row 8, all six fields mapped, **54 product rows** with **8 skipped** (5 section headings + 3 subtotal/total rows) and **8 flagged** (5 bad price, 1 missing SKU, 2 duplicate SKU). Applying +7% and exporting the full Daraz CSV yields **49 data rows** (`PHM-101` 1450.00 → 1551.50, `PHM-110` 590.00 → 631.30); the five non-positive/non-numeric price rows are excluded, while the missing-SKU and duplicate-SKU rows remain exportable and flagged.

> Note: the PDF's own footer says "44 valid SKUs + 6 deliberate trap rows" and then lists seven trap types; 44 + 6 = 50, not 54. The actual geometry contains 54 product rows — 49 positive-priced rows (47 distinct positive-priced SKU codes + one missing-SKU row + one duplicate row) and 5 bad-price traps. The tests assert the real rows, not the footer note.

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

The app is deployed at **[priceclean.vercel.app](https://priceclean.vercel.app)** (Vercel project `priceclean`, production deploy from this folder with `npx vercel --prod`). GitHub push-to-deploy needs a Vercel GitHub Login Connection / Git integration on the Vercel account; until that is connected, redeploy from this folder with the CLI after pushing to GitHub.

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
      ├─ pdfExtract.ts         column-aware PDF table reconstruction (pure, testable)
      ├─ exporters.ts          update-mode merge, export schemas, CSV/XLSX download
      ├─ sample.ts             built-in messy sample supplier list
      ├─ templates.ts          localStorage template persistence
      └─ text.ts               slugify, SKU/name normalizers, small helpers
scripts/
   ├─ logic.test.ts               25 unit checks for parsing, pricing, mapping and exports
   ├─ pdf.test.ts                 10 checks: PDF extractor + stress fixture end to end
   └─ fixtures/PriceClean_Hard_Stress_Test.pdf   regression fixture (synthetic data)
marketing/
   ├─ record-demo.mjs             Playwright recorder → 30 s base master + click timeline
   ├─ build-video.mjs             captions, original soundtrack, landscape + vertical cuts, posters
   └─ priceclean-demo*.mp4/.jpg   published demo assets (raw intermediates are git-ignored)
```

`scripts/logic.test.ts` is a dependency-light assertion suite for the parsing/pricing/export logic, and `scripts/pdf.test.ts` runs the real stress-test PDF through the PDF extractor and the cleaning/pricing/export pipeline:

```bash
npm test          # 35 checks: 25 logic + 10 PDF fixture checks
```

The production build was also exercised end-to-end in Chrome (sample flow, rules, inline edits, CSV/XLSX downloads, update mode, templates, paste, multi-sheet XLSX, text PDF + scanned-PDF/corrupt-file warnings, 390 px mobile layout). The hard stress-test PDF was re-run end-to-end in Chrome after the fixes: upload → 6 columns / Header Row 8 → inspect 8 skipped rows → +7% → full Daraz CSV download (49 rows, UTF-8 BOM, verified cell by cell).

## Notes & limits

- **Scanned PDFs:** PriceClean does not OCR. If a PDF has no selectable text you get a clear message suggesting a text export or the paste tab.
- **Password-protected files** can't be opened; the error tells you so.
- File size limit is 25 MB per upload.
- Very large lists render a capped preview in Step 3 (150 rows, searchable) and Step 4 (200 rows), but **all** rows are cleaned, priced and exported.
- Templates are stored per browser and per origin; they are not synced between devices.
- Product **Description** is mapped and kept in the workspace but is not part of the three export schemas.
- Stock values that are blank or non-numeric export as `0`.
