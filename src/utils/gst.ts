import type {
  DateFilterKey,
  InvoiceItemCalculated,
  InvoiceItemInput,
  InvoiceStatus,
  PaymentMethod,
  RoleName,
} from '../types/billing.ts';

export const GST_RATES = [0, 5, 12, 18, 28] as const;

export const PAYMENT_METHODS: PaymentMethod[] = [
  'Cash',
  'UPI',
  'Bank Transfer',
  'Credit Card',
  'Debit Card',
  'Cheque',
  'Credit',
];

export const EXPENSE_CATEGORIES = [
  'Rent',
  'Salary',
  'Electricity',
  'Transport',
  'Marketing',
  'Maintenance',
  'Office Expenses',
  'Other Expenses',
] as const;

export const UNITS = ['PCS', 'NOS', 'BOX', 'KG', 'GM', 'LTR', 'MTR', 'SET', 'PKT', 'HRS', 'SVC'] as const;

export const ROLE_DEFINITIONS: { name: RoleName; description: string; permissions: string[] }[] = [
  {
    name: 'Super Admin',
    description: 'Full access across businesses, security logs, billing, and team permissions.',
    permissions: ['*'],
  },
  {
    name: 'Business Owner',
    description: 'Full control of business profile, GST settings, team roles, invoices, and reports.',
    permissions: ['business:*', 'invoices:*', 'inventory:*', 'reports:*', 'payments:*', 'team:*'],
  },
  {
    name: 'Manager',
    description: 'Manage invoices, customers, suppliers, purchases, inventory, and reports.',
    permissions: ['invoices:*', 'inventory:*', 'customers:*', 'suppliers:*', 'purchases:*', 'reports:read'],
  },
  {
    name: 'Accountant',
    description: 'Manage payments, expenses, GST reports, credit notes, and profit & loss exports.',
    permissions: ['invoices:read', 'payments:*', 'expenses:*', 'credit_notes:*', 'reports:*'],
  },
  {
    name: 'Billing Staff',
    description: 'Create and view invoices, quotations, customers, and record customer payments.',
    permissions: ['invoices:create', 'invoices:read', 'customers:create', 'customers:read', 'payments:create'],
  },
];

export const INDIAN_STATES: { name: string; code: string }[] = [
  { name: 'Andaman and Nicobar Islands', code: '35' },
  { name: 'Andhra Pradesh', code: '37' },
  { name: 'Arunachal Pradesh', code: '12' },
  { name: 'Assam', code: '18' },
  { name: 'Bihar', code: '10' },
  { name: 'Chandigarh', code: '04' },
  { name: 'Chhattisgarh', code: '22' },
  { name: 'Dadra and Nagar Haveli and Daman and Diu', code: '26' },
  { name: 'Delhi', code: '07' },
  { name: 'Goa', code: '30' },
  { name: 'Gujarat', code: '24' },
  { name: 'Haryana', code: '06' },
  { name: 'Himachal Pradesh', code: '02' },
  { name: 'Jammu and Kashmir', code: '01' },
  { name: 'Jharkhand', code: '20' },
  { name: 'Karnataka', code: '29' },
  { name: 'Kerala', code: '32' },
  { name: 'Ladakh', code: '38' },
  { name: 'Lakshadweep', code: '31' },
  { name: 'Madhya Pradesh', code: '23' },
  { name: 'Maharashtra', code: '27' },
  { name: 'Manipur', code: '14' },
  { name: 'Meghalaya', code: '17' },
  { name: 'Mizoram', code: '15' },
  { name: 'Nagaland', code: '13' },
  { name: 'Odisha', code: '21' },
  { name: 'Puducherry', code: '34' },
  { name: 'Punjab', code: '03' },
  { name: 'Rajasthan', code: '08' },
  { name: 'Sikkim', code: '11' },
  { name: 'Tamil Nadu', code: '33' },
  { name: 'Telangana', code: '36' },
  { name: 'Tripura', code: '16' },
  { name: 'Uttar Pradesh', code: '09' },
  { name: 'Uttarakhand', code: '05' },
  { name: 'West Bengal', code: '19' },
];

export function getStateCode(stateName: string): string {
  const normalized = stateName.trim().toLowerCase();
  const match = INDIAN_STATES.find((s) => s.name.toLowerCase() === normalized);
  return match ? match.code : '';
}

export function round2(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
}

export function isInterStateSupply(businessState: string, customerState: string): boolean {
  const b = businessState.trim().toLowerCase();
  const c = customerState.trim().toLowerCase();
  if (!b || !c) return false;
  return b !== c;
}

export function calculateLineItem(
  item: InvoiceItemInput,
  isInterState: boolean,
): InvoiceItemCalculated {
  const qty = Math.max(0, Number(item.quantity) || 0);
  const price = Math.max(0, Number(item.unitPrice) || 0);
  const discPct = Math.min(100, Math.max(0, Number(item.discountPercent) || 0));
  const gstRate = Math.max(0, Number(item.gstRate) || 0);

  const gross = round2(qty * price);
  const discountAmount = round2((gross * discPct) / 100);
  const taxableAmount = round2(Math.max(0, gross - discountAmount));
  const gstAmount = round2((taxableAmount * gstRate) / 100);

  let cgstAmount = 0;
  let sgstAmount = 0;
  let igstAmount = 0;

  if (isInterState) {
    igstAmount = gstAmount;
  } else {
    cgstAmount = round2(gstAmount / 2);
    sgstAmount = round2(gstAmount - cgstAmount);
  }

  const lineTotal = round2(taxableAmount + gstAmount);

  return {
    ...item,
    quantity: qty,
    unitPrice: price,
    discountPercent: discPct,
    gstRate,
    discountAmount,
    taxableAmount,
    cgstAmount,
    sgstAmount,
    igstAmount,
    gstAmount,
    lineTotal,
  };
}

export interface InvoiceTotalsResult {
  isInterState: boolean;
  items: InvoiceItemCalculated[];
  subtotal: number;
  discountTotal: number;
  taxableAmount: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  gstTotal: number;
  shippingCharges: number;
  additionalCharges: number;
  rawTotal: number;
  roundOff: number;
  grandTotal: number;
  amountInWords: string;
}

export function calculateInvoiceTotals(
  items: InvoiceItemInput[],
  businessState: string,
  customerState: string,
  shippingCharges = 0,
  additionalCharges = 0,
  autoRoundOff = true,
): InvoiceTotalsResult {
  const interState = isInterStateSupply(businessState, customerState);
  const computedItems = items.map((item) => calculateLineItem(item, interState));

  const subtotal = round2(
    computedItems.reduce((sum, i) => sum + round2(i.quantity * i.unitPrice), 0),
  );
  const discountTotal = round2(computedItems.reduce((sum, i) => sum + i.discountAmount, 0));
  const taxableAmount = round2(computedItems.reduce((sum, i) => sum + i.taxableAmount, 0));
  const cgstTotal = round2(computedItems.reduce((sum, i) => sum + i.cgstAmount, 0));
  const sgstTotal = round2(computedItems.reduce((sum, i) => sum + i.sgstAmount, 0));
  const igstTotal = round2(computedItems.reduce((sum, i) => sum + i.igstAmount, 0));
  const gstTotal = round2(computedItems.reduce((sum, i) => sum + i.gstAmount, 0));

  const ship = round2(Math.max(0, Number(shippingCharges) || 0));
  const addl = round2(Math.max(0, Number(additionalCharges) || 0));
  const rawTotal = round2(taxableAmount + gstTotal + ship + addl);
  const grandTotal = autoRoundOff ? Math.round(rawTotal) : rawTotal;
  const roundOff = round2(grandTotal - rawTotal);

  return {
    isInterState: interState,
    items: computedItems,
    subtotal,
    discountTotal,
    taxableAmount,
    cgstTotal,
    sgstTotal,
    igstTotal,
    gstTotal,
    shippingCharges: ship,
    additionalCharges: addl,
    rawTotal,
    roundOff,
    grandTotal,
    amountInWords: numberToIndianWords(grandTotal),
  };
}

export function deriveInvoiceStatus(
  grandTotal: number,
  amountPaid: number,
  dueDate: string,
  requestedStatus: InvoiceStatus = 'Unpaid',
  todayStr?: string,
): InvoiceStatus {
  if (requestedStatus === 'Cancelled') return 'Cancelled';
  if (requestedStatus === 'Draft' && amountPaid <= 0) return 'Draft';

  const total = round2(Math.max(0, grandTotal));
  const paid = round2(Math.max(0, amountPaid));

  if (total > 0 && paid >= total - 0.009) {
    return 'Paid';
  }
  if (paid > 0 && paid < total) {
    return 'Partially Paid';
  }

  const today = todayStr || new Date().toISOString().slice(0, 10);
  if (dueDate && dueDate < today && total > 0) {
    return 'Overdue';
  }
  return 'Unpaid';
}

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];

const TENS = [
  '',
  '',
  'Twenty',
  'Thirty',
  'Forty',
  'Fifty',
  'Sixty',
  'Seventy',
  'Eighty',
  'Ninety',
];

function twoDigitsToWords(n: number): string {
  if (n < 20) return ONES[n];
  const ten = Math.floor(n / 10);
  const one = n % 10;
  return one > 0 ? `${TENS[ten]} ${ONES[one]}` : TENS[ten];
}

function integerToIndianWords(num: number): string {
  if (num === 0) return 'Zero';
  let n = Math.floor(Math.abs(num));
  const parts: string[] = [];

  const crore = Math.floor(n / 10000000);
  if (crore > 0) {
    parts.push(`${integerToIndianWords(crore)} Crore`);
    n %= 10000000;
  }

  const lakh = Math.floor(n / 100000);
  if (lakh > 0) {
    parts.push(`${twoDigitsToWords(lakh)} Lakh`);
    n %= 100000;
  }

  const thousand = Math.floor(n / 1000);
  if (thousand > 0) {
    parts.push(`${twoDigitsToWords(thousand)} Thousand`);
    n %= 1000;
  }

  const hundred = Math.floor(n / 100);
  if (hundred > 0) {
    parts.push(`${ONES[hundred]} Hundred`);
    n %= 100;
  }

  if (n > 0) {
    parts.push(twoDigitsToWords(n));
  }

  return parts.join(' ');
}

export function numberToIndianWords(amount: number): string {
  const safe = round2(Math.max(0, Number(amount) || 0));
  const rupees = Math.floor(safe);
  const paise = Math.round((safe - rupees) * 100);

  if (rupees === 0 && paise === 0) {
    return 'Zero Rupees Only';
  }

  const rupeeText = rupees > 0 ? `${integerToIndianWords(rupees)} Rupee${rupees === 1 ? '' : 's'}` : '';
  const paiseText = paise > 0 ? `${twoDigitsToWords(paise)} Paise` : '';

  if (rupeeText && paiseText) {
    return `INR ${rupeeText} and ${paiseText} Only`;
  }
  return `INR ${rupeeText || paiseText} Only`;
}

export function formatINR(amount: number, showDecimals = true): string {
  const num = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  }).format(num);
}

export function formatNumberIN(amount: number, decimals = 0): string {
  const num = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(num);
}

export function formatDateIN(dateStr: string): string {
  if (!dateStr) return '—';
  const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return dateStr;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function buildUpiUri(
  upiId: string,
  payeeName: string,
  amount: number,
  invoiceNumber: string,
): string {
  const pa = encodeURIComponent(upiId.trim());
  const pn = encodeURIComponent(payeeName.trim() || 'ILAHI Billings');
  const am = round2(Math.max(0, amount)).toFixed(2);
  const tn = encodeURIComponent(`Invoice ${invoiceNumber}`);
  return `upi://pay?pa=${pa}&pn=${pn}&am=${am}&cu=INR&tn=${tn}`;
}

export function safeWhatsAppUrl(mobile: string, message: string): string {
  const digits = mobile.replace(/\D/g, '');
  const normalized = digits.length === 10 ? `91${digits}` : digits;
  const encoded = encodeURIComponent(message);
  return normalized ? `https://wa.me/${normalized}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function isWithinDateFilter(
  dateStr: string,
  filter: DateFilterKey,
  customFrom?: string,
  customTo?: string,
  referenceDateStr?: string,
): boolean {
  if (!dateStr) return false;
  if (filter === 'all_time') return true;
  const d = dateStr.slice(0, 10);
  const refStr = referenceDateStr || new Date().toISOString().slice(0, 10);
  const refDate = new Date(`${refStr}T00:00:00`);

  if (filter === 'today') return d === refStr;

  if (filter === 'yesterday') {
    const y = new Date(refDate);
    y.setDate(y.getDate() - 1);
    return d === y.toISOString().slice(0, 10);
  }

  if (filter === 'this_week') {
    const day = refDate.getDay();
    const diff = day === 0 ? 6 : day - 1;
    const start = new Date(refDate);
    start.setDate(start.getDate() - diff);
    const startStr = start.toISOString().slice(0, 10);
    return d >= startStr && d <= refStr;
  }

  if (filter === 'this_month') {
    return d.slice(0, 7) === refStr.slice(0, 7);
  }

  if (filter === 'this_year') {
    return d.slice(0, 4) === refStr.slice(0, 4);
  }

  if (filter === 'custom') {
    if (customFrom && d < customFrom) return false;
    if (customTo && d > customTo) return false;
    return true;
  }

  return true;
}

export function summarizeGstSlabs(
  items: { gstRate: number; taxableAmount: number; cgstAmount: number; sgstAmount: number; igstAmount: number; gstAmount: number }[],
) {
  const map = new Map<
    number,
    { gstRate: number; taxableAmount: number; cgstAmount: number; sgstAmount: number; igstAmount: number; gstAmount: number }
  >();
  for (const item of items) {
    const key = round2(item.gstRate);
    const existing = map.get(key) || {
      gstRate: key,
      taxableAmount: 0,
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: 0,
      gstAmount: 0,
    };
    existing.taxableAmount = round2(existing.taxableAmount + item.taxableAmount);
    existing.cgstAmount = round2(existing.cgstAmount + item.cgstAmount);
    existing.sgstAmount = round2(existing.sgstAmount + item.sgstAmount);
    existing.igstAmount = round2(existing.igstAmount + item.igstAmount);
    existing.gstAmount = round2(existing.gstAmount + item.gstAmount);
    map.set(key, existing);
  }
  return Array.from(map.values()).sort((a, b) => a.gstRate - b.gstRate);
}

export function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value == null ? '' : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]): void {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function escapeXml(value: string | number | null | undefined): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function downloadExcelXml(
  filename: string,
  sheetName: string,
  headers: string[],
  rows: (string | number)[][],
): void {
  const safeSheet = escapeXml(sheetName.slice(0, 30) || 'Report');
  const headerXml = headers
    .map((h) => `<Cell><Data ss:Type="String">${escapeXml(h)}</Data></Cell>`)
    .join('');
  const bodyXml = rows
    .map(
      (r) =>
        `<Row>${r
          .map((cell) =>
            typeof cell === 'number' && Number.isFinite(cell)
              ? `<Cell><Data ss:Type="Number">${cell}</Data></Cell>`
              : `<Cell><Data ss:Type="String">${escapeXml(cell)}</Data></Cell>`,
          )
          .join('')}</Row>`,
    )
    .join('');

  const xml = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Worksheet ss:Name="${safeSheet}">
  <Table>
   <Row>${headerXml}</Row>
   ${bodyXml}
  </Table>
 </Worksheet>
</Workbook>`;

  const blob = new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.xls') ? filename : `${filename}.xls`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
