export type FieldKey =
  | 'sku'
  | 'name'
  | 'price'
  | 'category'
  | 'stock'
  | 'barcode'
  | 'description';

export type ColumnMapping = Record<FieldKey, number | null>;

export type EditableField = FieldKey | 'newPrice';
export type RowEdit = Partial<Record<EditableField, string>>;
export type RowEdits = Record<string, RowEdit>;

export type SourceKind = 'file' | 'paste' | 'sample';
export type SourceFormat = 'xlsx' | 'xls' | 'csv' | 'pdf' | 'text' | 'sample';

export interface LoadedSheet {
  name: string;
  /** Rectangular-ish string matrix exactly as read from the source. */
  rows: string[][];
}

export interface LoadedSource {
  id: string;
  kind: SourceKind;
  label: string;
  format: SourceFormat;
  sheets: LoadedSheet[];
  activeSheet: number;
  note?: string;
  warnings?: string[];
  sizeLabel?: string;
  pageCount?: number;
}

export type IssueKey =
  | 'missing-name'
  | 'missing-sku'
  | 'duplicate-sku'
  | 'bad-price';

export type IssueCounts = Record<IssueKey, number>;

export interface NormalizedRow {
  id: string;
  /** 1-based row number in the original sheet. */
  sourceRowNumber: number;
  sku: string;
  name: string;
  category: string;
  stock: string;
  barcode: string;
  description: string;
  rawPrice: string;
  cleanedPrice: string;
  basePrice: number | null;
  issues: IssueKey[];
}

export type RoundingMode =
  | 'none'
  | 'nearest-1'
  | 'nearest-5'
  | 'nearest-10'
  | 'nearest-50'
  | 'end-99'
  | 'end-95';

export interface PriceRules {
  percent: string;
  fixed: string;
  rounding: RoundingMode;
  prefix: string;
  suffix: string;
}

export interface PricedRow extends NormalizedRow {
  /** Price after the bulk rules, before any manual override. */
  computedPrice: number | null;
  /** Final selling price (manual override wins). */
  finalPrice: number | null;
  finalPriceText: string;
  hasManualPrice: boolean;
}

export interface SavedTemplate {
  id: string;
  name: string;
  savedAt: string;
  headerRowIndex: number;
  headerSignature: string[];
  mapping: ColumnMapping;
  rules: PriceRules;
  skipSubtotals: boolean;
}

export interface InventoryItem {
  id: string;
  sku: string;
  name: string;
  category: string;
  stock: string;
  barcode: string;
  description: string;
  price: number;
}

export interface InventoryData {
  fileName: string;
  items: InventoryItem[];
  totalRows: number;
  ignoredRows: number;
  warnings: string[];
}

export type MatchStatus = 'updated' | 'unchanged' | 'new';

export interface MatchResult {
  status: MatchStatus;
  existingId: string | null;
  oldPrice: number | null;
  matchBy: 'sku' | 'name' | null;
}

export type ExportRecordStatus =
  | 'supplier'
  | 'updated'
  | 'unchanged'
  | 'new'
  | 'retained';

export interface ExportRecord {
  origin: 'supplier' | 'existing';
  status: ExportRecordStatus;
  sku: string;
  name: string;
  category: string;
  stock: string;
  barcode: string;
  description: string;
  oldPrice: number | null;
  newPrice: number;
  supplierRowId?: string;
}

export interface UpdateResult {
  active: boolean;
  records: ExportRecord[];
  matchByRowId: Record<string, MatchResult>;
  updatedCount: number;
  unchangedCount: number;
  newCount: number;
  retainedCount: number;
  matchedCount: number;
}

export type ExportFormat = 'shopify' | 'woocommerce' | 'daraz';
export type ExportScope = 'test' | 'full';

export interface ExportTable {
  columns: string[];
  rows: string[][];
  objects: Record<string, string>[];
}

export const FIELD_KEYS: FieldKey[] = [
  'sku',
  'name',
  'price',
  'category',
  'stock',
  'barcode',
  'description',
];

export const FIELD_LABELS: Record<FieldKey, string> = {
  sku: 'SKU',
  name: 'Product Name',
  price: 'Cost / Price',
  category: 'Category',
  stock: 'Stock',
  barcode: 'Barcode',
  description: 'Description',
};

export const EMPTY_MAPPING: ColumnMapping = {
  sku: null,
  name: null,
  price: null,
  category: null,
  stock: null,
  barcode: null,
  description: null,
};

export const DEFAULT_RULES: PriceRules = {
  percent: '',
  fixed: '',
  rounding: 'none',
  prefix: '',
  suffix: '',
};
