import {
  DEFAULT_RULES,
  EMPTY_MAPPING,
  FIELD_KEYS,
  type ColumnMapping,
  type PriceRules,
  type RoundingMode,
  type SavedTemplate,
} from '../types';
import { makeId } from './text';

export const TEMPLATE_STORAGE_KEY = 'priceclean.supplier-templates.v1';

const VALID_ROUNDING: RoundingMode[] = [
  'none',
  'nearest-1',
  'nearest-5',
  'nearest-10',
  'nearest-50',
  'end-99',
  'end-95',
];

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function sanitizeRules(input: unknown): PriceRules {
  const raw = (input ?? {}) as Partial<PriceRules>;
  const rounding = VALID_ROUNDING.includes(raw.rounding as RoundingMode) ? (raw.rounding as RoundingMode) : 'none';
  return {
    percent: typeof raw.percent === 'string' ? raw.percent : raw.percent != null ? String(raw.percent) : '',
    fixed: typeof raw.fixed === 'string' ? raw.fixed : raw.fixed != null ? String(raw.fixed) : '',
    rounding,
    prefix: asString(raw.prefix),
    suffix: asString(raw.suffix),
  };
}

function sanitizeMapping(input: unknown): ColumnMapping {
  const raw = (input ?? {}) as Record<string, unknown>;
  const next: ColumnMapping = { ...EMPTY_MAPPING };
  for (const field of FIELD_KEYS) {
    const value = raw[field];
    next[field] = typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null;
  }
  return next;
}

function sanitizeTemplate(input: unknown): SavedTemplate | null {
  if (!input || typeof input !== 'object') return null;
  const raw = input as Record<string, unknown>;
  const name = asString(raw.name).trim();
  if (!name) return null;
  return {
    id: asString(raw.id) || makeId('tpl'),
    name: name.slice(0, 60),
    savedAt: asString(raw.savedAt) || new Date().toISOString(),
    headerRowIndex:
      typeof raw.headerRowIndex === 'number' && Number.isInteger(raw.headerRowIndex) && raw.headerRowIndex >= 0
        ? raw.headerRowIndex
        : 0,
    headerSignature: Array.isArray(raw.headerSignature)
      ? raw.headerSignature.map((cell) => asString(cell))
      : [],
    mapping: sanitizeMapping(raw.mapping),
    rules: raw.rules ? sanitizeRules(raw.rules) : { ...DEFAULT_RULES },
    skipSubtotals: typeof raw.skipSubtotals === 'boolean' ? raw.skipSubtotals : true,
  };
}

/** Load saved supplier templates from localStorage; corrupt entries are silently discarded. */
export function loadTemplates(): SavedTemplate[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(TEMPLATE_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(sanitizeTemplate).filter((entry): entry is SavedTemplate => entry !== null);
  } catch {
    return [];
  }
}

/** Persist templates. Returns false when storage is unavailable or full. */
export function persistTemplates(templates: SavedTemplate[]): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    window.localStorage.setItem(TEMPLATE_STORAGE_KEY, JSON.stringify(templates));
    return true;
  } catch {
    return false;
  }
}
