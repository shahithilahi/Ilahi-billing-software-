import React, { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, Printer } from 'lucide-react';
import type { WorkspaceData } from '../types/billing.ts';
import {
  downloadCsv,
  downloadExcelXml,
  formatDateIN,
  formatINR,
  isWithinDateFilter,
  round2,
  summarizeGstSlabs,
} from '../utils/gst.ts';
import { generateReportPdf } from '../utils/pdfExport.ts';
import { Button } from './ui.tsx';

interface ReportsViewProps {
  workspace: WorkspaceData;
}

type ReportKey =
  | 'daily_sales'
  | 'weekly_sales'
  | 'monthly_sales'
  | 'annual_sales'
  | 'gst'
  | 'purchase'
  | 'expense'
  | 'pnl'
  | 'customer_outstanding'
  | 'supplier_outstanding'
  | 'stock'
  | 'product_performance'
  | 'payment';

const REPORT_LIST: { key: ReportKey; label: string }[] = [
  { key: 'daily_sales', label: 'Daily Sales Report' },
  { key: 'weekly_sales', label: 'Weekly Sales Report' },
  { key: 'monthly_sales', label: 'Monthly Sales Report' },
  { key: 'annual_sales', label: 'Annual Sales Report' },
  { key: 'gst', label: 'GST Summary Report' },
  { key: 'purchase', label: 'Purchase Report' },
  { key: 'expense', label: 'Expense Report' },
  { key: 'pnl', label: 'Profit & Loss Report' },
  { key: 'customer_outstanding', label: 'Customer Outstanding' },
  { key: 'supplier_outstanding', label: 'Supplier Outstanding' },
  { key: 'stock', label: 'Stock Report' },
  { key: 'product_performance', label: 'Product Performance' },
  { key: 'payment', label: 'Payment Report' },
];

export const ReportsView: React.FC<ReportsViewProps> = ({ workspace }) => {
  const [selected, setSelected] = useState<ReportKey>('gst');
  const todayStr = new Date().toISOString().slice(0, 10);

  const activeInvoices = useMemo(
    () => workspace.invoices.filter((i) => i.status !== 'Cancelled' && i.status !== 'Draft'),
    [workspace.invoices],
  );

  const reportData = useMemo(() => {
    const label = REPORT_LIST.find((r) => r.key === selected)?.label || 'Report';
    let headers: string[] = [];
    let rows: (string | number)[][] = [];
    let summary = '';

    if (selected === 'daily_sales' || selected === 'weekly_sales' || selected === 'monthly_sales' || selected === 'annual_sales') {
      const filterMap = {
        daily_sales: 'today',
        weekly_sales: 'this_week',
        monthly_sales: 'this_month',
        annual_sales: 'this_year',
      } as const;
      const list = activeInvoices.filter((i) =>
        isWithinDateFilter(i.invoiceDate, filterMap[selected], undefined, undefined, todayStr),
      );
      headers = ['Invoice #', 'Date', 'Customer', 'Taxable (₹)', 'GST (₹)', 'Total (₹)', 'Status'];
      rows = list.map((i) => [
        i.invoiceNumber,
        formatDateIN(i.invoiceDate),
        i.customerName,
        i.taxableAmount,
        i.gstTotal,
        i.grandTotal,
        i.status,
      ]);
      const sum = round2(list.reduce((s, i) => s + i.grandTotal, 0));
      summary = `Invoices: ${list.length} · Total Sales: ${formatINR(sum)}`;
    } else if (selected === 'gst') {
      const allItems = activeInvoices.flatMap((i) => i.items);
      const slabs = summarizeGstSlabs(allItems);
      headers = ['GST Slab', 'Taxable Value (₹)', 'CGST (₹)', 'SGST (₹)', 'IGST (₹)', 'Total GST (₹)'];
      rows = slabs.map((s) => [
        `${s.gstRate}%`,
        s.taxableAmount,
        s.cgstAmount,
        s.sgstAmount,
        s.igstAmount,
        s.gstAmount,
      ]);
      const totalTax = round2(slabs.reduce((s, x) => s + x.gstAmount, 0));
      summary = `Total Output GST Liability: ${formatINR(totalTax)} (Informational summary — no government portal filing claim)`;
    } else if (selected === 'purchase') {
      headers = ['Purchase #', 'Type', 'Date', 'Supplier', 'Subtotal (₹)', 'GST (₹)', 'Total (₹)', 'Status'];
      rows = workspace.purchases.map((p) => [
        p.purchaseNumber,
        p.purchaseType,
        formatDateIN(p.purchaseDate),
        p.supplierName,
        p.subtotal,
        p.gstTotal,
        p.grandTotal,
        p.status,
      ]);
      summary = `Total Purchases: ${formatINR(round2(workspace.purchases.reduce((s, p) => s + p.grandTotal, 0)))}`;
    } else if (selected === 'expense') {
      headers = ['Date', 'Title', 'Category', 'Vendor', 'Method', 'Amount (₹)'];
      rows = workspace.expenses.map((e) => [
        formatDateIN(e.expenseDate),
        e.title,
        e.categoryName,
        e.vendorName || '—',
        e.paymentMethod,
        e.amount,
      ]);
      summary = `Total Expenses: ${formatINR(round2(workspace.expenses.reduce((s, e) => s + e.amount, 0)))}`;
    } else if (selected === 'pnl') {
      const rev = round2(activeInvoices.reduce((s, i) => s + i.taxableAmount, 0));
      const gstCollected = round2(activeInvoices.reduce((s, i) => s + i.gstTotal, 0));
      const purchases = round2(workspace.purchases.filter((p) => p.purchaseType === 'bill').reduce((s, p) => s + p.subtotal, 0));
      const exp = round2(workspace.expenses.reduce((s, e) => s + e.amount, 0));
      const creditTotal = round2(workspace.creditNotes.reduce((s, c) => s + c.amount, 0));
      const net = round2(rev - creditTotal - purchases - exp);
      headers = ['Particulars', 'Category', 'Amount (₹)'];
      rows = [
        ['Taxable Sales Revenue', 'Income', rev],
        ['Less: Credit Notes / Sales Returns', 'Deduction', -creditTotal],
        ['Less: Purchase Bills (Excl. GST)', 'Direct Cost', -purchases],
        ['Less: Operating Expenses', 'Overhead', -exp],
        ['Net Profit / (Loss)', 'Result', net],
        ['Memo: Output GST Collected', 'Tax Liability', gstCollected],
      ];
      summary = `Net Profit / (Loss): ${formatINR(net)}`;
    } else if (selected === 'customer_outstanding') {
      headers = ['Customer', 'State', 'GSTIN', 'Opening (₹)', 'Invoice Due (₹)', 'Total Outstanding (₹)'];
      rows = workspace.customers
        .map((c) => {
          const invDue = round2(
            activeInvoices
              .filter((i) => i.customerId === c.id || i.customerName === c.name)
              .reduce((s, i) => s + i.balanceDue, 0),
          );
          const total = round2(c.openingBalance + invDue);
          return [c.name, c.state, c.gstin || 'Unregistered', c.openingBalance, invDue, total];
        })
        .filter((r) => Number(r[5]) > 0);
      summary = `Total Receivable: ${formatINR(round2(rows.reduce((s, r) => s + Number(r[5]), 0)))}`;
    } else if (selected === 'supplier_outstanding') {
      headers = ['Supplier', 'State', 'GSTIN', 'Opening (₹)', 'Bill Due (₹)', 'Total Payable (₹)'];
      rows = workspace.suppliers
        .map((s) => {
          const due = round2(
            workspace.purchases
              .filter((p) => p.supplierId === s.id || p.supplierName === s.name)
              .reduce((sum, p) => sum + p.balanceDue, 0),
          );
          return [s.name, s.state, s.gstin || '—', s.openingBalance, due, round2(s.openingBalance + due)];
        })
        .filter((r) => Number(r[5]) > 0);
      summary = `Total Payable: ${formatINR(round2(rows.reduce((s, r) => s + Number(r[5]), 0)))}`;
    } else if (selected === 'stock') {
      headers = ['Product', 'SKU', 'HSN', 'Current Stock', 'Unit', 'Purchase Rate (₹)', 'Stock Value (₹)'];
      const prods = workspace.products.filter((p) => p.itemType === 'product');
      rows = prods.map((p) => [
        p.name,
        p.sku || '—',
        p.hsnCode || '—',
        p.currentStock,
        p.unit,
        p.purchasePrice,
        round2(Math.max(0, p.currentStock) * p.purchasePrice),
      ]);
      summary = `Total Inventory Value: ${formatINR(round2(rows.reduce((s, r) => s + Number(r[6]), 0)))}`;
    } else if (selected === 'product_performance') {
      const map = new Map<string, { qty: number; rev: number; tax: number }>();
      for (const inv of activeInvoices) {
        for (const it of inv.items) {
          const cur = map.get(it.name) || { qty: 0, rev: 0, tax: 0 };
          cur.qty = round2(cur.qty + it.quantity);
          cur.rev = round2(cur.rev + it.taxableAmount);
          cur.tax = round2(cur.tax + it.gstAmount);
          map.set(it.name, cur);
        }
      }
      headers = ['Product / Service', 'Units Sold', 'Taxable Revenue (₹)', 'GST (₹)', 'Total Value (₹)'];
      rows = Array.from(map.entries())
        .sort((a, b) => b[1].rev - a[1].rev)
        .map(([name, val]) => [name, val.qty, val.rev, val.tax, round2(val.rev + val.tax)]);
      summary = `Unique Items Billed: ${rows.length}`;
    } else {
      headers = ['Receipt #', 'Date', 'Direction', 'Party', 'Method', 'Reference', 'Amount (₹)'];
      rows = workspace.payments.map((p) => [
        p.receiptNumber,
        formatDateIN(p.paymentDate),
        p.direction === 'in' ? 'Received' : 'Paid Out',
        p.partyName,
        p.method,
        p.referenceNo || '—',
        p.amount,
      ]);
      summary = `Total Entries: ${rows.length}`;
    }

    return { label, headers, rows, summary };
  }, [selected, activeInvoices, workspace, todayStr]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Reports &amp; Analytics</h1>
          <p className="mt-1 text-xs text-[#777777] dark:text-neutral-400">
            Generate live reports from database records and export to PDF, Excel, CSV, or Print.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => window.print()}
          >
            <Printer className="h-3.5 w-3.5" />
            Print
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => downloadCsv(`ilahi-${selected}`, reportData.headers, reportData.rows)}
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => downloadExcelXml(`ilahi-${selected}`, reportData.label, reportData.headers, reportData.rows)}
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Excel
          </Button>
          <Button
            size="sm"
            onClick={() =>
              generateReportPdf(
                reportData.label,
                workspace.business.name,
                `Generated ${formatDateIN(todayStr)} · FY ${workspace.settings.financialYear}`,
                reportData.headers,
                reportData.rows,
                reportData.summary,
              )
            }
          >
            <Download className="h-3.5 w-3.5" />
            PDF
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <aside className="no-print lg:col-span-3 space-y-1 border border-[#E5E5E5] dark:border-neutral-800 rounded-lg p-2 bg-white dark:bg-[#111111] h-fit">
          {REPORT_LIST.map((r) => (
            <button
              key={r.key}
              type="button"
              onClick={() => setSelected(r.key)}
              className={`w-full text-left px-3 py-2 text-xs font-medium rounded-md transition-colors ${
                selected === r.key
                  ? 'bg-black text-white dark:bg-white dark:text-black'
                  : 'text-[#555555] dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-900 hover:text-black dark:hover:text-white'
              }`}
            >
              {r.label}
            </button>
          ))}
        </aside>

        <section className="print-surface lg:col-span-9 rounded-lg border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#111111] overflow-hidden">
          <div className="border-b border-[#E5E5E5] dark:border-neutral-800 px-5 py-4">
            <h2 className="text-base font-bold">{reportData.label}</h2>
            <p className="mt-0.5 text-xs text-[#777777] dark:text-neutral-400">
              {workspace.business.name} · Generated {formatDateIN(todayStr)} · {reportData.summary}
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#E5E5E5] dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 text-left text-[#777777]">
                  {reportData.headers.map((h) => (
                    <th
                      key={h}
                      className={`py-2.5 px-4 font-medium whitespace-nowrap ${h.includes('(₹)') || h === 'Units Sold' || h === 'Current Stock' ? 'text-right' : ''}`}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {reportData.rows.length === 0 ? (
                  <tr>
                    <td colSpan={reportData.headers.length} className="py-10 text-center text-[#777777]">
                      No records match this report yet.
                    </td>
                  </tr>
                ) : (
                  reportData.rows.map((row, idx) => (
                    <tr key={idx} className="border-b border-[#E5E5E5] dark:border-neutral-800 last:border-b-0">
                      {row.map((cell, ci) => {
                        const isNum = typeof cell === 'number';
                        return (
                          <td
                            key={ci}
                            className={`py-2.5 px-4 whitespace-nowrap ${isNum ? 'text-right font-mono tabular-nums' : ''}`}
                          >
                            {isNum && reportData.headers[ci].includes('(₹)')
                              ? formatINR(cell)
                              : String(cell)}
                          </td>
                        );
                      })}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
};
