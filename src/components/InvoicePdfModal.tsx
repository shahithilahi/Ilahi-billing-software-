import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Download, Mail, Printer, Share2, X } from 'lucide-react';
import type {
  Business,
  BusinessSettings,
  Invoice,
  InvoiceTemplateType,
} from '../types/billing.ts';
import {
  buildUpiUri,
  formatDateIN,
  formatINR,
  safeWhatsAppUrl,
  summarizeGstSlabs,
} from '../utils/gst.ts';
import { generateInvoicePdf } from '../utils/pdfExport.ts';
import { Button, StatusLabel } from './ui.tsx';
import { IlahiLogo } from './IlahiLogo.tsx';

interface InvoicePdfModalProps {
  invoice: Invoice | null;
  business: Business;
  settings: BusinessSettings;
  initialTemplate?: InvoiceTemplateType;
  onClose: () => void;
}

const TEMPLATES: { key: InvoiceTemplateType; label: string; title: string }[] = [
  { key: 'gst_tax', label: 'GST Tax Invoice', title: 'TAX INVOICE' },
  { key: 'standard', label: 'Standard Invoice', title: 'INVOICE' },
  { key: 'retail', label: 'Retail Bill', title: 'RETAIL BILL' },
  { key: 'proforma', label: 'Proforma Invoice', title: 'PROFORMA INVOICE' },
  { key: 'estimate', label: 'Estimate / Quotation', title: 'ESTIMATE / QUOTATION' },
  { key: 'receipt', label: 'Payment Receipt', title: 'PAYMENT RECEIPT' },
  { key: 'credit_note', label: 'Credit Note', title: 'CREDIT NOTE' },
];

export const InvoicePdfModal: React.FC<InvoicePdfModalProps> = ({
  invoice,
  business,
  settings,
  initialTemplate,
  onClose,
}) => {
  const [template, setTemplate] = useState<InvoiceTemplateType>(
    initialTemplate || settings.defaultTemplate || 'gst_tax',
  );
  const [qrUrl, setQrUrl] = useState<string>('');

  useEffect(() => {
    if (!invoice || !settings.upiId) {
      setQrUrl('');
      return;
    }
    const amt = invoice.balanceDue > 0 ? invoice.balanceDue : invoice.grandTotal;
    const uri = buildUpiUri(settings.upiId, business.name, amt, invoice.invoiceNumber);
    QRCode.toDataURL(uri, { width: 160, margin: 1 })
      .then((url) => setQrUrl(url))
      .catch(() => setQrUrl(''));
  }, [invoice, settings.upiId, business.name]);

  if (!invoice) return null;

  const activeMeta = TEMPLATES.find((t) => t.key === template) || TEMPLATES[0];
  const slabs = summarizeGstSlabs(invoice.items);

  const handlePrint = () => {
    window.print();
  };

  const handlePdf = () => {
    generateInvoicePdf(invoice, business, settings, template, qrUrl);
  };

  const handleWhatsApp = () => {
    const msg = [
      `*${activeMeta.title} — ${invoice.invoiceNumber}*`,
      `From: ${business.name}`,
      `Date: ${formatDateIN(invoice.invoiceDate)}`,
      `Total: ${formatINR(invoice.grandTotal)}`,
      `Paid: ${formatINR(invoice.amountPaid)}`,
      `Balance Due: ${formatINR(invoice.balanceDue)}`,
      settings.upiId ? `UPI ID: ${settings.upiId}` : '',
      'Thank you for your business.',
    ]
      .filter(Boolean)
      .join('\n');
    const link = document.createElement('a');
    link.href = safeWhatsAppUrl(invoice.customerMobile, msg);
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.click();
  };

  const handleEmail = () => {
    const subject = encodeURIComponent(`${activeMeta.title} ${invoice.invoiceNumber} from ${business.name}`);
    const body = encodeURIComponent(
      `Dear ${invoice.customerName},\n\nPlease find the summary for ${invoice.invoiceNumber} dated ${formatDateIN(invoice.invoiceDate)}.\nGrand Total: ${formatINR(invoice.grandTotal)}\nBalance Due: ${formatINR(invoice.balanceDue)}\n\nRegards,\n${business.name}`,
    );
    const link = document.createElement('a');
    link.href = `mailto:${encodeURIComponent(invoice.customerEmail || '')}?subject=${subject}&body=${body}`;
    link.click();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-neutral-100/95 dark:bg-black/90 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={`Invoice Preview ${invoice.invoiceNumber}`}
    >
      {/* Toolbar (hidden during print) */}
      <div className="no-print sticky top-0 z-10 border-b border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#111111] px-4 py-3">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Select invoice template"
              value={template}
              onChange={(e) => setTemplate(e.target.value as InvoiceTemplateType)}
              className="rounded-md border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-neutral-950 px-3 py-1.5 text-xs font-medium text-black dark:text-white"
            >
              {TEMPLATES.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.label}
                </option>
              ))}
            </select>
            <span className="text-xs text-[#777777] dark:text-neutral-400">
              {invoice.invoiceNumber} · <StatusLabel status={invoice.status} />
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={handlePrint}>
              <Printer className="h-3.5 w-3.5" />
              Print A4
            </Button>
            <Button size="sm" onClick={handlePdf}>
              <Download className="h-3.5 w-3.5" />
              Download PDF
            </Button>
            <Button size="sm" variant="outline" onClick={handleWhatsApp}>
              <Share2 className="h-3.5 w-3.5" />
              WhatsApp
            </Button>
            <Button size="sm" variant="outline" onClick={handleEmail}>
              <Mail className="h-3.5 w-3.5" />
              Email
            </Button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close invoice preview"
              className="rounded-md p-1.5 text-[#555555] hover:bg-neutral-100 hover:text-black dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* A4 Paper Surface */}
      <div className="flex-1 p-4 sm:p-8 flex justify-center">
        <article className="print-surface w-full max-w-[210mm] min-h-[270mm] bg-white text-black border border-[#E5E5E5] p-6 sm:p-10 flex flex-col justify-between">
          <div className="space-y-6">
            {/* Header */}
            <header className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-black pb-5">
              <div className="space-y-2">
                {business.logoUrl ? (
                  <img
                    src={business.logoUrl}
                    alt={`${business.name} logo`}
                    referrerPolicy="no-referrer"
                    className="h-12 w-auto object-contain"
                  />
                ) : (
                  <IlahiLogo subtitle="ILAHI Billings Software" />
                )}
                <div className="pt-1">
                  <h1 className="text-lg font-bold tracking-tight">{business.name}</h1>
                  <p className="text-xs text-[#555555]">{business.address}</p>
                  <p className="text-xs text-[#555555]">
                    {[business.city, business.state, business.pincode].filter(Boolean).join(', ')}
                  </p>
                  <p className="text-xs text-[#555555]">
                    {[business.phone, business.email].filter(Boolean).join(' · ')}
                  </p>
                  {business.gstin ? (
                    <p className="text-xs font-mono font-medium mt-0.5">GSTIN: {business.gstin}</p>
                  ) : null}
                </div>
              </div>
              <div className="sm:text-right space-y-1">
                <div className="text-xl font-bold tracking-tight">{activeMeta.title}</div>
                <div className="text-xs font-mono">
                  <span className="text-[#777777]">Number: </span>
                  <span className="font-semibold">{invoice.invoiceNumber}</span>
                </div>
                <div className="text-xs font-mono tabular-nums">
                  <span className="text-[#777777]">Date: </span>
                  {formatDateIN(invoice.invoiceDate)}
                </div>
                <div className="text-xs font-mono tabular-nums">
                  <span className="text-[#777777]">Due Date: </span>
                  {formatDateIN(invoice.dueDate)}
                </div>
                <div className="text-xs pt-1">
                  <span className="text-[#777777]">Status: </span>
                  <StatusLabel status={invoice.status} />
                </div>
              </div>
            </header>

            {/* Bill To & Supply Metadata */}
            <section className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs">
              <div>
                <div className="text-[11px] font-semibold text-[#777777] mb-1">Bill To</div>
                <div className="text-sm font-bold">{invoice.customerName}</div>
                {invoice.customerAddress ? (
                  <p className="text-[#444444] mt-0.5">{invoice.customerAddress}</p>
                ) : null}
                <p className="text-[#444444] mt-0.5">
                  State: {invoice.customerState}
                  {invoice.customerMobile ? ` · ${invoice.customerMobile}` : ''}
                </p>
                {invoice.customerEmail ? (
                  <p className="text-[#444444]">{invoice.customerEmail}</p>
                ) : null}
                {invoice.customerGstin ? (
                  <p className="font-mono font-medium mt-1">GSTIN: {invoice.customerGstin}</p>
                ) : null}
              </div>
              <div className="sm:text-right space-y-1">
                <div className="text-[11px] font-semibold text-[#777777] mb-1">Place of Supply</div>
                <div className="font-medium">{invoice.customerState}</div>
                <div className="text-[#555555]">
                  {invoice.isInterState ? 'Inter-State Supply (IGST)' : 'Intra-State Supply (CGST + SGST)'}
                </div>
                <div className="text-[#555555]">
                  Financial Year: {settings.financialYear} · Currency: {settings.currency} ({settings.currencySymbol})
                </div>
              </div>
            </section>

            {/* Items Table */}
            <section className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-y border-black bg-neutral-100 text-left">
                    <th className="py-2 px-2 font-semibold">#</th>
                    <th className="py-2 px-2 font-semibold">Item / Description</th>
                    {template !== 'retail' && <th className="py-2 px-2 font-semibold">HSN/SAC</th>}
                    <th className="py-2 px-2 font-semibold text-right">Qty</th>
                    <th className="py-2 px-2 font-semibold text-right">Rate</th>
                    {template !== 'retail' && <th className="py-2 px-2 font-semibold text-right">Disc%</th>}
                    <th className="py-2 px-2 font-semibold text-right">GST%</th>
                    {template !== 'retail' && <th className="py-2 px-2 font-semibold text-right">Taxable</th>}
                    <th className="py-2 px-2 font-semibold text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {invoice.items.map((it, idx) => (
                    <tr key={idx} className="border-b border-[#E5E5E5]">
                      <td className="py-2.5 px-2 font-mono tabular-nums align-top">{idx + 1}</td>
                      <td className="py-2.5 px-2 align-top">
                        <div className="font-medium">{it.name}</div>
                        {it.description ? (
                          <div className="text-[11px] text-[#666666]">{it.description}</div>
                        ) : null}
                      </td>
                      {template !== 'retail' && (
                        <td className="py-2.5 px-2 font-mono align-top">{it.hsnCode || '—'}</td>
                      )}
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums align-top whitespace-nowrap">
                        {it.quantity} {it.unit}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums align-top whitespace-nowrap">
                        {formatINR(it.unitPrice)}
                      </td>
                      {template !== 'retail' && (
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums align-top">
                          {it.discountPercent}%
                        </td>
                      )}
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums align-top">
                        {it.gstRate}%
                      </td>
                      {template !== 'retail' && (
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums align-top whitespace-nowrap">
                          {formatINR(it.taxableAmount)}
                        </td>
                      )}
                      <td className="py-2.5 px-2 text-right font-mono font-medium tabular-nums align-top whitespace-nowrap">
                        {formatINR(it.lineTotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            {/* GST Summary & Totals */}
            <section className="grid grid-cols-1 sm:grid-cols-12 gap-6 items-start">
              <div className="sm:col-span-7 space-y-4">
                {slabs.length > 0 && template !== 'retail' ? (
                  <div>
                    <div className="text-[11px] font-semibold text-[#777777] mb-1.5">
                      GST Breakdown Summary
                    </div>
                    <table className="w-full border border-[#E5E5E5] text-[11px]">
                      <thead>
                        <tr className="bg-neutral-50 border-b border-[#E5E5E5] text-left">
                          <th className="py-1.5 px-2 font-semibold">GST Rate</th>
                          <th className="py-1.5 px-2 font-semibold text-right">Taxable</th>
                          {invoice.isInterState ? (
                            <th className="py-1.5 px-2 font-semibold text-right">IGST</th>
                          ) : (
                            <>
                              <th className="py-1.5 px-2 font-semibold text-right">CGST</th>
                              <th className="py-1.5 px-2 font-semibold text-right">SGST</th>
                            </>
                          )}
                          <th className="py-1.5 px-2 font-semibold text-right">Total Tax</th>
                        </tr>
                      </thead>
                      <tbody>
                        {slabs.map((s) => (
                          <tr key={s.gstRate} className="border-b border-[#E5E5E5] last:border-b-0">
                            <td className="py-1.5 px-2 font-mono">{s.gstRate}%</td>
                            <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                              {formatINR(s.taxableAmount)}
                            </td>
                            {invoice.isInterState ? (
                              <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                                {formatINR(s.igstAmount)}
                              </td>
                            ) : (
                              <>
                                <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                                  {formatINR(s.cgstAmount)}
                                </td>
                                <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                                  {formatINR(s.sgstAmount)}
                                </td>
                              </>
                            )}
                            <td className="py-1.5 px-2 text-right font-mono font-medium tabular-nums">
                              {formatINR(s.gstAmount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}

                <div className="border-t border-[#E5E5E5] pt-3">
                  <div className="text-[11px] font-semibold text-[#777777]">Amount in Words</div>
                  <div className="mt-0.5 text-xs font-medium">{invoice.amountInWords}</div>
                </div>
              </div>

              <div className="sm:col-span-5 text-xs space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-[#666666]">Subtotal</span>
                  <span className="font-mono tabular-nums">{formatINR(invoice.subtotal)}</span>
                </div>
                {invoice.discountTotal > 0 ? (
                  <div className="flex justify-between">
                    <span className="text-[#666666]">Discount</span>
                    <span className="font-mono tabular-nums">− {formatINR(invoice.discountTotal)}</span>
                  </div>
                ) : null}
                <div className="flex justify-between">
                  <span className="text-[#666666]">Taxable Amount</span>
                  <span className="font-mono tabular-nums">{formatINR(invoice.taxableAmount)}</span>
                </div>
                {invoice.isInterState ? (
                  <div className="flex justify-between">
                    <span className="text-[#666666]">IGST</span>
                    <span className="font-mono tabular-nums">{formatINR(invoice.igstTotal)}</span>
                  </div>
                ) : (
                  <>
                    <div className="flex justify-between">
                      <span className="text-[#666666]">CGST</span>
                      <span className="font-mono tabular-nums">{formatINR(invoice.cgstTotal)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#666666]">SGST</span>
                      <span className="font-mono tabular-nums">{formatINR(invoice.sgstTotal)}</span>
                    </div>
                  </>
                )}
                {invoice.shippingCharges > 0 ? (
                  <div className="flex justify-between">
                    <span className="text-[#666666]">Shipping</span>
                    <span className="font-mono tabular-nums">{formatINR(invoice.shippingCharges)}</span>
                  </div>
                ) : null}
                {invoice.additionalCharges > 0 ? (
                  <div className="flex justify-between">
                    <span className="text-[#666666]">Additional Charges</span>
                    <span className="font-mono tabular-nums">{formatINR(invoice.additionalCharges)}</span>
                  </div>
                ) : null}
                {invoice.roundOff !== 0 ? (
                  <div className="flex justify-between">
                    <span className="text-[#666666]">Round Off</span>
                    <span className="font-mono tabular-nums">{formatINR(invoice.roundOff)}</span>
                  </div>
                ) : null}
                <div className="flex justify-between border-t border-black pt-2 mt-2 text-sm font-bold">
                  <span>Grand Total</span>
                  <span className="font-mono tabular-nums">{formatINR(invoice.grandTotal)}</span>
                </div>
                <div className="flex justify-between text-[11px] pt-1">
                  <span className="text-[#666666]">Amount Paid</span>
                  <span className="font-mono tabular-nums text-emerald-700">
                    {formatINR(invoice.amountPaid)}
                  </span>
                </div>
                <div className="flex justify-between text-[11px] font-semibold">
                  <span>Balance Due</span>
                  <span className="font-mono tabular-nums">
                    {formatINR(invoice.balanceDue)}
                  </span>
                </div>
              </div>
            </section>
          </div>

          {/* Footer: Bank Details, UPI QR, Terms, Signature */}
          <footer className="mt-10 border-t border-[#E5E5E5] pt-5 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-6 items-end text-xs">
              <div className="sm:col-span-5 space-y-1">
                <div className="text-[11px] font-semibold text-[#777777]">Payment &amp; Bank Details</div>
                {settings.bankName ? <div>Bank: {settings.bankName}</div> : null}
                {settings.bankAccount ? (
                  <div className="font-mono">A/C: {settings.bankAccount}</div>
                ) : null}
                {settings.ifsc ? <div className="font-mono">IFSC: {settings.ifsc}</div> : null}
                {settings.upiId ? <div className="font-mono">UPI: {settings.upiId}</div> : null}
              </div>
              <div className="sm:col-span-3 flex flex-col items-start sm:items-center">
                {qrUrl ? (
                  <>
                    <img
                      src={qrUrl}
                      alt="UPI payment QR code"
                      className="h-24 w-24 border border-[#E5E5E5] p-1 bg-white"
                    />
                    <span className="mt-1 text-[10px] text-[#777777]">Scan to Pay via UPI</span>
                  </>
                ) : null}
              </div>
              <div className="sm:col-span-4 sm:text-right">
                <div className="text-xs font-semibold">For {business.name}</div>
                <div className="h-12" />
                <div className="border-t border-[#CCCCCC] pt-1 text-[11px] text-[#555555]">
                  {settings.signatureName || 'Authorised Signatory'}
                </div>
              </div>
            </div>

            <div className="border-t border-[#E5E5E5] pt-3 flex flex-col sm:flex-row sm:items-end justify-between gap-4 text-[10px] text-[#666666]">
              <div className="whitespace-pre-line max-w-lg">
                <span className="font-semibold text-black block mb-0.5">Terms &amp; Conditions</span>
                {invoice.terms || settings.termsAndConditions}
              </div>
              <div className="sm:text-right shrink-0">
                <div>{settings.invoiceFooter}</div>
                <div className="mt-0.5 font-medium text-black">ILAHI Billings Software</div>
              </div>
            </div>
          </footer>
        </article>
      </div>
    </div>
  );
};
