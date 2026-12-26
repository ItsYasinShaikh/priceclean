import type { LoadedSource } from '../types';
import { makeId } from './text';

/**
 * A deliberately messy pharmacy / wholesale price list:
 * title + note rows, blank rows, subtotal lines, mixed currency formatting.
 */
const SAMPLE_ROWS: string[][] = [
  ['ABC Pharma & Surgical Supplies — Wholesale Price List', '', '', '', '', ''],
  ['Effective 01 Dec 2026 · Prices in PKR · GST extra · For registered retailers only', '', '', '', '', ''],
  ['', '', '', '', '', ''],
  ['Item Code', 'Product Description', 'Trade Price (PKR)', 'Category', 'Stock Qty', 'Barcode'],
  ['PH-1001', 'Panadol 500mg Tablets (Pack of 10)', 'Rs. 1,450', 'Pain Relief', '120', '8964000123456'],
  ['PH-1002', 'Augmentin 625mg Tablets (Pack of 6)', 'PKR 2,100.00', 'Antibiotics', '36', '8964000123463'],
  ['PH-1003', 'Brufen 400mg Tablets (Pack of 10)', 'Rs 780', 'Pain Relief', '84', '8964000123470'],
  ['PH-1004', 'Ponstan 500mg Capsules (Pack of 10)', '1,120/-', 'Pain Relief', '42', '8964000123487'],
  ['PH-1005', 'Risek 20mg Capsules (Pack of 14)', 'Rs. 1,560.00', 'Gastro', '60', '8964000123494'],
  ['PH-1006', 'Velosef 500mg Capsules (Pack of 12)', 'PKR 1,980', 'Antibiotics', '24', '8964000123500'],
  ['PH-1007', 'Ciproxin 500mg Tablets (Pack of 10)', 'Rs. 1,760', 'Antibiotics', '18', '8964000123517'],
  ['CH-2001', 'Cetirizine 10mg Tablets (Pack of 10)', 'Rs. 260', 'Allergy', '150', '8964000123524'],
  ['', '', '', '', '', ''],
  ['', 'Subtotal', 'PKR 11,010', '', '', ''],
  ['', '', '', '', '', ''],
  ['CH-2002', 'Montelukast 10mg Tablets (Pack of 10)', 'PKR 1,080.00', 'Respiratory', '48', '8964000123531'],
  ['SU-3001', 'Disposable Syringes 5ml (Box of 100)', 'Rs. 1,250/-', 'Surgical', '75', '8964000123548'],
  ['SU-3002', 'Surgical Face Masks 3-Ply (Box of 50)', 'Rs 480', 'Surgical', '210', '8964000123555'],
  ['SU-3003', 'Nitrile Examination Gloves Medium (Box of 100)', 'PKR 1,650', 'Surgical', '64', '8964000123562'],
  ['SU-3004', 'Digital Thermometer (Contactless)', 'Rs. 3,250.00', 'Devices', '32', '8964000123579'],
  ['VIT-4001', 'Vitamin D3 2000IU Softgels (Pack of 60)', 'Rs. 2,450', 'Vitamins', '40', '8964000123586'],
  ['', 'Vitamin C 1000mg Effervescent (Tube of 20)', 'Rs. 690', 'Vitamins', '55', '8964000123593'],
  ['', '', '', '', '', ''],
  ['', 'Grand Total', 'PKR 21,860', '', '', ''],
];

export const SAMPLE_PRODUCT_COUNT = 15;

export function makeSampleSource(): LoadedSource {
  return {
    id: makeId('sample'),
    kind: 'sample',
    label: 'ABC Pharma — sample supplier price list',
    format: 'sample',
    sheets: [{ name: 'Supplier Price List', rows: SAMPLE_ROWS.map((row) => [...row]) }],
    activeSheet: 0,
    sizeLabel: '15 products · 6 columns',
    note: 'Includes title rows, inconsistent currency formatting, blank lines and subtotal rows.',
  };
}
