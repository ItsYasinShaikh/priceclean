/** Normalize a SKU for matching: trim, uppercase, remove whitespace. */
export function normalizeSku(input: unknown): string {
  return String(input ?? '')
    .replace(/^['"]+/, '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
}

/** Normalize a product name for exact (case/punctuation/space-insensitive) matching. */
export function normalizeName(input: unknown): string {
  return String(input ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

/** Header normalization used for alias detection. */
export function normalizeHeader(input: unknown): string {
  return String(input ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/[_/\\|]+/g, ' ')
    .replace(/[^a-z0-9+#.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Trim trailing empty cells and drop trailing empty rows from a matrix. */
export function trimMatrix(input: string[][]): string[][] {
  const rows = input.map((row) => row.map((cell) => (cell == null ? '' : String(cell))));
  let width = 0;
  for (const row of rows) {
    for (let i = row.length - 1; i >= 0; i -= 1) {
      if (row[i].trim() !== '') {
        width = Math.max(width, i + 1);
        break;
      }
    }
  }
  const rectangular = rows.map((row) => {
    const next = row.slice(0, width);
    while (next.length < width) next.push('');
    return next;
  });
  while (rectangular.length > 0 && rectangular[rectangular.length - 1].every((c) => c.trim() === '')) {
    rectangular.pop();
  }
  return rectangular;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Parse stock quantities for export; blanks / non-numeric values become 0. */
export function normalizeStock(input: unknown): string {
  const raw = String(input ?? '').trim();
  if (!raw) return '0';
  const cleaned = raw.replace(/,/g, '').replace(/[^\d.-]/g, '');
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value < 0) return '0';
  return String(Math.trunc(value));
}

/** URL-safe lowercase handle, e.g. "Panadol 500mg (10s)" → "panadol-500mg-10s". */
export function slugify(input: string): string {
  const base = String(input ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[’']/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');
  return base || 'item';
}

export function makeId(prefix = 'id'): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function todayStamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
