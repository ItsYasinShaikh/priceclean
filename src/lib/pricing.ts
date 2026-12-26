import type { PriceRules, RoundingMode } from '../types';

/** Strip currency tokens, thousands separators, trailing /-, footnote markers and stray spaces from a price. */
export function cleanPriceText(input: unknown): string {
  let s = String(input ?? '').replace(/\u00a0/g, ' ').trim();
  if (!s) return '';

  // Currency tokens can sit before or after the number (occasionally both).
  const currencyToken = /(?:rs\.?|pkr|inr|usd|gbp|eur|aed|sar|₨|₹|\$|£|€)/gi;
  s = s.replace(currencyToken, ' ');
  // Footnote markers attached to prices ("Rs. 590.00*", "1,120†", "450§") are annotations, not part of the amount.
  s = s.replace(/[*†‡§¶⁰¹²³⁴⁵⁶⁷⁸⁹]/g, ' ');
  s = s.replace(/\/-+/g, ' ');
  s = s.replace(/,/g, '');
  s = s.replace(/\u2212/g, '-');
  // "1 450" / "1 450.50" — spaces between digit groups are thousands separators.
  s = s.replace(/(\d)[ \t]+(?=\d{3}(?:\D|$))/g, '$1');
  s = s.replace(/\s+/g, ' ').trim();
  // Re-join anything that still has spaces inside a pure number ("1 450" edge cases).
  if (/^[+-]?\d+(?:\.\d+)?(?: [+-]?\d+(?:\.\d+)?)+$/.test(s)) {
    s = s.replace(/ /g, '');
  }
  return s;
}

/**
 * Deterministic price parser. Returns null for blank, non-numeric, or non-finite input.
 * Currency symbols are stripped — never converted.
 */
export function parsePrice(input: unknown): number | null {
  const cleaned = cleanPriceText(input);
  if (!cleaned) return null;
  if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(cleaned)) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

/** Parse a price that must be a positive selling amount. */
export function parsePositivePrice(input: unknown): number | null {
  const value = parsePrice(input);
  return value !== null && value > 0 ? value : null;
}

/** Parse a decimal rule value; blank or malformed values become 0. */
export function parseRuleNumber(input: string): number {
  const cleaned = input.trim().replace(/,/g, '').replace(/%/g, '');
  if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(cleaned)) return 0;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : 0;
}

export function roundTo2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatMoney(value: number): string {
  return roundTo2(value).toFixed(2);
}

export function formatPriceDisplay(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  const fixed = roundTo2(value).toFixed(2);
  return fixed.endsWith('.00') ? fixed.slice(0, -3) : fixed;
}

export function formatSignedMoney(value: number): string {
  const rounded = roundTo2(value);
  if (rounded === 0) return '0';
  const abs = formatPriceDisplay(Math.abs(rounded));
  return `${rounded > 0 ? '+' : '−'}${abs}`;
}

/** Apply an "ends in .99 / .95" ending at or below the current value. */
function roundToEnding(value: number, ending: number): number {
  if (value <= 0) return 0;
  const floor = Math.floor(value + 1e-9);
  let candidate = floor + ending;
  if (candidate > value + 1e-9) candidate -= 1;
  if (candidate <= 0) candidate = ending;
  return roundTo2(candidate);
}

/**
 * Deterministic bulk pricing:
 *   (base × (1 + percent / 100)) + fixed, then the chosen rounding mode.
 */
export function applyPriceRules(base: number, rules: PriceRules): number {
  const percent = parseRuleNumber(rules.percent);
  const fixed = parseRuleNumber(rules.fixed);
  const raw = base * (1 + percent / 100) + fixed;
  if (!Number.isFinite(raw) || raw <= 0) return 0;

  switch (rules.rounding) {
    case 'nearest-1':
      return Math.max(0, roundTo2(Math.round(raw)));
    case 'nearest-5':
      return Math.max(0, roundTo2(Math.round(raw / 5) * 5));
    case 'nearest-10':
      return Math.max(0, roundTo2(Math.round(raw / 10) * 10));
    case 'nearest-50':
      return Math.max(0, roundTo2(Math.round(raw / 50) * 50));
    case 'end-99':
      return roundToEnding(raw, 0.99);
    case 'end-95':
      return roundToEnding(raw, 0.95);
    case 'none':
    default:
      return Math.max(0, roundTo2(raw));
  }
}

export function withSkuAffixes(sku: string, rules: Pick<PriceRules, 'prefix' | 'suffix'>): string {
  const base = sku.trim();
  if (!base) return '';
  return `${rules.prefix.trim()}${base}${rules.suffix.trim()}`;
}

export const ROUNDING_OPTIONS: { value: RoundingMode; label: string; hint: string }[] = [
  { value: 'none', label: 'None', hint: 'Keep exact paisa / cents' },
  { value: 'nearest-1', label: 'Nearest 1', hint: 'Round to whole unit' },
  { value: 'nearest-5', label: 'Nearest 5', hint: 'Round to nearest 5' },
  { value: 'nearest-10', label: 'Nearest 10', hint: 'Round to nearest 10' },
  { value: 'nearest-50', label: 'Nearest 50', hint: 'Round to nearest 50' },
  { value: 'end-99', label: 'End in .99', hint: 'Charm pricing at or below' },
  { value: 'end-95', label: 'End in .95', hint: 'Charm pricing at or below' },
];
