import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildUpiUri,
  calculateInvoiceTotals,
  calculateLineItem,
  deriveInvoiceStatus,
  isInterStateSupply,
  isWithinDateFilter,
  numberToIndianWords,
  summarizeGstSlabs,
} from './gst';

test('intra-state supply splits GST equally into CGST and SGST', () => {
  assert.equal(isInterStateSupply('Maharashtra', 'Maharashtra'), false);
  const item = calculateLineItem(
    {
      productId: 1,
      name: 'Printer Toner',
      description: '',
      hsnCode: '8443',
      itemType: 'product',
      quantity: 2,
      unit: 'PCS',
      unitPrice: 1000,
      discountPercent: 10,
      gstRate: 18,
    },
    false,
  );
  assert.equal(item.discountAmount, 200);
  assert.equal(item.taxableAmount, 1800);
  assert.equal(item.cgstAmount, 162);
  assert.equal(item.sgstAmount, 162);
  assert.equal(item.igstAmount, 0);
  assert.equal(item.gstAmount, 324);
  assert.equal(item.lineTotal, 2124);
});

test('inter-state supply charges full GST as IGST', () => {
  assert.equal(isInterStateSupply('Maharashtra', 'Karnataka'), true);
  const totals = calculateInvoiceTotals(
    [
      {
        productId: 2,
        name: 'LED Monitor 27"',
        description: '',
        hsnCode: '8528',
        itemType: 'product',
        quantity: 1,
        unit: 'PCS',
        unitPrice: 15000,
        discountPercent: 0,
        gstRate: 28,
      },
    ],
    'Maharashtra',
    'Karnataka',
    250,
    50,
    true,
  );
  assert.equal(totals.isInterState, true);
  assert.equal(totals.cgstTotal, 0);
  assert.equal(totals.sgstTotal, 0);
  assert.equal(totals.igstTotal, 4200);
  assert.equal(totals.grandTotal, 19500);
  assert.equal(totals.roundOff, 0);
});

test('round-off handles fractional paise accurately', () => {
  const totals = calculateInvoiceTotals(
    [
      {
        productId: 3,
        name: 'Thermal Paper Roll',
        description: '',
        hsnCode: '4811',
        itemType: 'product',
        quantity: 3,
        unit: 'PKT',
        unitPrice: 99.33,
        discountPercent: 0,
        gstRate: 12,
      },
    ],
    'Tamil Nadu',
    'Tamil Nadu',
    0,
    0,
    true,
  );
  assert.equal(totals.rawTotal, 333.75);
  assert.equal(totals.grandTotal, 334);
  assert.equal(totals.roundOff, 0.25);
});

test('Indian amount in words formats Lakhs and Crores accurately', () => {
  assert.equal(numberToIndianWords(0), 'Zero Rupees Only');
  assert.equal(numberToIndianWords(15250), 'INR Fifteen Thousand Two Hundred Fifty Rupees Only');
  assert.equal(
    numberToIndianWords(1254320.5),
    'INR Twelve Lakh Fifty Four Thousand Three Hundred Twenty Rupees and Fifty Paise Only',
  );
});

test('invoice status never marks Paid until payments cover payable total', () => {
  assert.equal(deriveInvoiceStatus(1000, 0, '2026-12-30', 'Unpaid', '2026-12-19'), 'Unpaid');
  assert.equal(deriveInvoiceStatus(1000, 400, '2026-12-30', 'Paid', '2026-12-19'), 'Partially Paid');
  assert.equal(deriveInvoiceStatus(1000, 999, '2026-12-30', 'Paid', '2026-12-19'), 'Partially Paid');
  assert.equal(deriveInvoiceStatus(1000, 1000, '2026-12-30', 'Unpaid', '2026-12-19'), 'Paid');
  assert.equal(deriveInvoiceStatus(1000, 0, '2026-12-01', 'Unpaid', '2026-12-19'), 'Overdue');
  assert.equal(deriveInvoiceStatus(1000, 0, '2026-12-01', 'Draft', '2026-12-19'), 'Draft');
  assert.equal(deriveInvoiceStatus(1000, 500, '2026-12-01', 'Cancelled', '2026-12-19'), 'Cancelled');
});

test('GST slab summary aggregates multiple line items by tax rate', () => {
  const totals = calculateInvoiceTotals(
    [
      {
        productId: 1,
        name: 'Item A',
        description: '',
        hsnCode: '8471',
        itemType: 'product',
        quantity: 1,
        unit: 'PCS',
        unitPrice: 1000,
        discountPercent: 0,
        gstRate: 18,
      },
      {
        productId: 2,
        name: 'Item B',
        description: '',
        hsnCode: '4820',
        itemType: 'product',
        quantity: 2,
        unit: 'PCS',
        unitPrice: 500,
        discountPercent: 0,
        gstRate: 12,
      },
      {
        productId: 3,
        name: 'Item C',
        description: '',
        hsnCode: '8471',
        itemType: 'product',
        quantity: 1,
        unit: 'PCS',
        unitPrice: 2000,
        discountPercent: 0,
        gstRate: 18,
      },
    ],
    'Maharashtra',
    'Maharashtra',
  );
  const slabs = summarizeGstSlabs(totals.items);
  assert.equal(slabs.length, 2);
  assert.equal(slabs[0].gstRate, 12);
  assert.equal(slabs[0].taxableAmount, 1000);
  assert.equal(slabs[1].gstRate, 18);
  assert.equal(slabs[1].taxableAmount, 3000);
  assert.equal(slabs[1].cgstAmount, 270);
  assert.equal(slabs[1].sgstAmount, 270);
});

test('date filters and UPI URI builder behave deterministically', () => {
  assert.equal(isWithinDateFilter('2026-12-19', 'today', undefined, undefined, '2026-12-19'), true);
  assert.equal(isWithinDateFilter('2026-12-18', 'yesterday', undefined, undefined, '2026-12-19'), true);
  assert.equal(isWithinDateFilter('2026-12-05', 'this_month', undefined, undefined, '2026-12-19'), true);
  assert.equal(isWithinDateFilter('2025-12-19', 'this_year', undefined, undefined, '2026-12-19'), false);
  assert.equal(
    isWithinDateFilter('2026-11-15', 'custom', '2026-11-01', '2026-11-30', '2026-12-19'),
    true,
  );
  const uri = buildUpiUri('ilahi@hdfcbank', 'ILAHI Traders', 2450, 'ILH-001');
  assert.ok(uri.startsWith('upi://pay?pa=ilahi%40hdfcbank'));
  assert.ok(uri.includes('am=2450.00'));
  assert.ok(uri.includes('cu=INR'));
});
