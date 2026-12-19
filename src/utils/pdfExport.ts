import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  Business,
  BusinessSettings,
  Invoice,
  InvoiceTemplateType,
} from '../types/billing.ts';
import { formatDateIN, round2, summarizeGstSlabs } from './gst.ts';

const TEMPLATE_TITLES: Record<InvoiceTemplateType, string> = {
  standard: 'INVOICE',
  gst_tax: 'TAX INVOICE',
  retail: 'RETAIL BILL',
  proforma: 'PROFORMA INVOICE',
  estimate: 'ESTIMATE / QUOTATION',
  receipt: 'PAYMENT RECEIPT',
  credit_note: 'CREDIT NOTE',
};

function money(val: number): string {
  return `Rs. ${new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(round2(val))}`;
}

export function generateInvoicePdf(
  invoice: Invoice,
  business: Business,
  settings: BusinessSettings,
  template: InvoiceTemplateType,
  qrDataUrl?: string,
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const title = TEMPLATE_TITLES[template] || 'TAX INVOICE';

  // Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(0, 0, 0);
  doc.text(business.name || 'ILAHI Billings Software', 14, 18);

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(80, 80, 80);
  const addrLines = [
    business.address,
    [business.city, business.state, business.pincode].filter(Boolean).join(', '),
    [business.phone ? `Tel: ${business.phone}` : '', business.email].filter(Boolean).join('  |  '),
    business.gstin ? `GSTIN: ${business.gstin}` : '',
  ].filter(Boolean);
  let y = 24;
  for (const line of addrLines) {
    doc.text(line, 14, y);
    y += 4.5;
  }

  // Right document title & metadata
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(0, 0, 0);
  doc.text(title, pageWidth - 14, 18, { align: 'right' });

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(`No: ${invoice.invoiceNumber}`, pageWidth - 14, 24, { align: 'right' });
  doc.text(`Date: ${formatDateIN(invoice.invoiceDate)}`, pageWidth - 14, 28.5, { align: 'right' });
  doc.text(`Due: ${formatDateIN(invoice.dueDate)}`, pageWidth - 14, 33, { align: 'right' });
  doc.text(`Status: ${invoice.status}`, pageWidth - 14, 37.5, { align: 'right' });

  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.4);
  doc.line(14, Math.max(y + 2, 42), pageWidth - 14, Math.max(y + 2, 42));

  // Bill To section
  const billY = Math.max(y + 8, 48);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('BILL TO', 14, billY);
  doc.setFontSize(10.5);
  doc.text(invoice.customerName, 14, billY + 5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(70, 70, 70);
  const custLines = [
    invoice.customerAddress,
    `State: ${invoice.customerState} (${invoice.isInterState ? 'Inter-State / IGST' : 'Intra-State / CGST+SGST'})`,
    invoice.customerGstin ? `GSTIN: ${invoice.customerGstin}` : '',
    [invoice.customerMobile, invoice.customerEmail].filter(Boolean).join('  |  '),
  ].filter(Boolean);
  let cy = billY + 9.5;
  for (const line of custLines) {
    doc.text(line, 14, cy);
    cy += 4;
  }

  // Items Table
  const tableHead =
    template === 'retail'
      ? [['#', 'Item', 'Qty', 'Rate', 'GST %', 'Amount']]
      : [['#', 'Item / Description', 'HSN/SAC', 'Qty', 'Unit Price', 'Disc%', 'GST%', 'Taxable', 'Total']];

  const tableBody = invoice.items.map((it, idx) =>
    template === 'retail'
      ? [
          String(idx + 1),
          it.name,
          `${it.quantity} ${it.unit}`,
          money(it.unitPrice),
          `${it.gstRate}%`,
          money(it.lineTotal),
        ]
      : [
          String(idx + 1),
          it.description ? `${it.name}\n${it.description}` : it.name,
          it.hsnCode || '-',
          `${it.quantity} ${it.unit}`,
          money(it.unitPrice),
          `${it.discountPercent}%`,
          `${it.gstRate}%`,
          money(it.taxableAmount),
          money(it.lineTotal),
        ],
  );

  autoTable(doc, {
    startY: Math.max(cy + 4, 68),
    head: tableHead,
    body: tableBody,
    theme: 'grid',
    headStyles: { fillColor: [0, 0, 0], textColor: [255, 255, 255], fontSize: 8 },
    bodyStyles: { fontSize: 8, textColor: [20, 20, 20] },
    styles: { cellPadding: 2.5, lineColor: [220, 220, 220], lineWidth: 0.2 },
    margin: { left: 14, right: 14 },
  });

  const afterTableY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 140;

  // Tax Summary Table on left, Grand Totals on right
  const slabs = summarizeGstSlabs(invoice.items);
  if (slabs.length > 0 && template !== 'retail') {
    autoTable(doc, {
      startY: afterTableY + 6,
      head: [
        invoice.isInterState
          ? ['GST%', 'Taxable', 'IGST']
          : ['GST%', 'Taxable', 'CGST', 'SGST'],
      ],
      body: slabs.map((s) =>
        invoice.isInterState
          ? [`${s.gstRate}%`, money(s.taxableAmount), money(s.igstAmount)]
          : [`${s.gstRate}%`, money(s.taxableAmount), money(s.cgstAmount), money(s.sgstAmount)],
      ),
      theme: 'grid',
      headStyles: { fillColor: [240, 240, 240], textColor: [0, 0, 0], fontSize: 7.5 },
      bodyStyles: { fontSize: 7.5 },
      margin: { left: 14, right: 108 },
      styles: { cellPadding: 2, lineColor: [220, 220, 220], lineWidth: 0.2 },
    });
  }

  let ty = afterTableY + 8;
  const txLabel = pageWidth - 68;
  const txVal = pageWidth - 14;
  doc.setFontSize(8.5);
  doc.setTextColor(60, 60, 60);
  const summaryRows: [string, string][] = [
    ['Subtotal', money(invoice.subtotal)],
    ...(invoice.discountTotal > 0 ? [['Discount', `- ${money(invoice.discountTotal)}`] as [string, string]] : []),
    ['Taxable Amount', money(invoice.taxableAmount)],
    ...(invoice.isInterState
      ? [['IGST', money(invoice.igstTotal)] as [string, string]]
      : [
          ['CGST', money(invoice.cgstTotal)] as [string, string],
          ['SGST', money(invoice.sgstTotal)] as [string, string],
        ]),
    ...(invoice.shippingCharges > 0 ? [['Shipping', money(invoice.shippingCharges)] as [string, string]] : []),
    ...(invoice.additionalCharges > 0 ? [['Additional Charges', money(invoice.additionalCharges)] as [string, string]] : []),
    ...(invoice.roundOff !== 0 ? [['Round Off', money(invoice.roundOff)] as [string, string]] : []),
  ];

  for (const [label, val] of summaryRows) {
    doc.setFont('helvetica', 'normal');
    doc.text(label, txLabel, ty);
    doc.text(val, txVal, ty, { align: 'right' });
    ty += 5;
  }

  doc.setDrawColor(0, 0, 0);
  doc.line(txLabel, ty - 1, txVal, ty - 1);
  ty += 4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(0, 0, 0);
  doc.text('Grand Total', txLabel, ty);
  doc.text(money(invoice.grandTotal), txVal, ty, { align: 'right' });
  ty += 5.5;
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.text(`Paid: ${money(invoice.amountPaid)}`, txLabel, ty);
  doc.text(`Balance Due: ${money(invoice.balanceDue)}`, txVal, ty, { align: 'right' });

  // Amount in words
  const wordsY = Math.max(ty + 10, afterTableY + 46);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('Amount in Words:', 14, wordsY);
  doc.setFont('helvetica', 'normal');
  doc.text(invoice.amountInWords, 14, wordsY + 4.5, { maxWidth: 120 });

  // Bank & UPI QR
  const bankY = wordsY + 13;
  if (settings.bankName || settings.upiId) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('Bank & UPI Payment Details', 14, bankY);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    let by = bankY + 4.5;
    if (settings.bankName) {
      doc.text(`Bank: ${settings.bankName}`, 14, by);
      by += 4;
    }
    if (settings.bankAccount) {
      doc.text(`A/C No: ${settings.bankAccount}  |  IFSC: ${settings.ifsc}`, 14, by);
      by += 4;
    }
    if (settings.upiId) {
      doc.text(`UPI ID: ${settings.upiId}`, 14, by);
    }
  }

  if (qrDataUrl && settings.upiId && invoice.balanceDue > 0) {
    try {
      doc.addImage(qrDataUrl, 'PNG', pageWidth - 46, bankY - 2, 26, 26);
      doc.setFontSize(7);
      doc.text('Scan to Pay (UPI)', pageWidth - 33, bankY + 27, { align: 'center' });
    } catch {
      // ignore QR embed error
    }
  }

  // Terms & Signature
  const footerY = Math.min(262, bankY + 34);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.text('Terms & Conditions', 14, footerY);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(90, 90, 90);
  doc.text(invoice.terms || settings.termsAndConditions, 14, footerY + 4, { maxWidth: 118 });

  doc.setTextColor(0, 0, 0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.text(`For ${business.name}`, pageWidth - 14, footerY + 2, { align: 'right' });
  doc.line(pageWidth - 62, footerY + 18, pageWidth - 14, footerY + 18);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.text(settings.signatureName || 'Authorised Signatory', pageWidth - 14, footerY + 22, { align: 'right' });

  doc.setFontSize(7);
  doc.setTextColor(120, 120, 120);
  doc.text(settings.invoiceFooter || 'Generated by ILAHI Billings Software', pageWidth / 2, 288, { align: 'center' });

  doc.save(`${invoice.invoiceNumber}-${template}.pdf`);
}

export function generateReportPdf(
  title: string,
  businessName: string,
  subtitle: string,
  headers: string[],
  rows: (string | number)[][],
  summaryLine?: string,
): void {
  const doc = new jsPDF({ orientation: headers.length > 6 ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(businessName || 'ILAHI Billings Software', 14, 16);
  doc.setFontSize(11);
  doc.text(title, 14, 22);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(90, 90, 90);
  doc.text(subtitle, 14, 27);

  autoTable(doc, {
    startY: 32,
    head: [headers],
    body: rows.map((r) => r.map((c) => String(c))),
    theme: 'grid',
    headStyles: { fillColor: [0, 0, 0], textColor: [255, 255, 255], fontSize: 8 },
    bodyStyles: { fontSize: 7.5, textColor: [20, 20, 20] },
    margin: { left: 14, right: 14 },
  });

  if (summaryLine) {
    const endY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 60;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(0, 0, 0);
    doc.text(summaryLine, 14, endY + 8);
  }

  doc.save(`${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.pdf`);
}
