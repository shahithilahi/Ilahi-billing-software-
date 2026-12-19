import React, { useState } from 'react';
import { ArrowRight, Plus, Trash2 } from 'lucide-react';
import type { CreditNote, InvoiceItemInput, Quotation, WorkspaceData } from '../types/billing.ts';
import {
  formatDateIN,
  formatINR,
  GST_RATES,
  INDIAN_STATES,
  round2,
} from '../utils/gst.ts';
import { Button, EmptyState, Field, inputClass, Modal, StatusLabel } from './ui.tsx';

interface QuotationsCreditViewProps {
  workspace: WorkspaceData;
  onCreateQuotation: (payload: {
    customerId: number | null;
    customerName: string;
    customerState: string;
    quotationDate: string;
    validUntil: string;
    notes: string;
    items: InvoiceItemInput[];
  }) => Promise<void>;
  onDeleteQuotation: (id: number) => Promise<void>;
  onConvertQuotation: (quotation: Quotation) => Promise<void>;
  onCreateCreditNote: (payload: {
    invoiceId: number | null;
    customerName: string;
    noteDate: string;
    reason: string;
    amount: number;
    gstAmount: number;
  }) => Promise<void>;
  onDeleteCreditNote: (id: number) => Promise<void>;
}

export const QuotationsCreditView: React.FC<QuotationsCreditViewProps> = ({
  workspace,
  onCreateQuotation,
  onDeleteQuotation,
  onConvertQuotation,
  onCreateCreditNote,
  onDeleteCreditNote,
}) => {
  const [tab, setTab] = useState<'quotations' | 'credit_notes'>('quotations');
  const [qModal, setQModal] = useState(false);
  const [cnModal, setCnModal] = useState(false);
  const today = new Date().toISOString().slice(0, 10);

  // Quotation state
  const [qCustName, setQCustName] = useState('');
  const [qCustState, setQCustState] = useState(workspace.business.state);
  const [qValid, setQValid] = useState(new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
  const [qItemName, setQItemName] = useState('');
  const [qQty, setQQty] = useState(1);
  const [qPrice, setQPrice] = useState(0);
  const [qGst, setQGst] = useState(18);
  const [qNotes, setQNotes] = useState('');

  // Credit Note state
  const [cnInvId, setCnInvId] = useState<string>('');
  const [cnCustName, setCnCustName] = useState('');
  const [cnReason, setCnReason] = useState('Sales Return');
  const [cnAmount, setCnAmount] = useState(0);
  const [cnGstRate, setCnGstRate] = useState(18);

  const handleSaveQuotation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qCustName.trim() || !qItemName.trim()) return;
    await onCreateQuotation({
      customerId: null,
      customerName: qCustName.trim(),
      customerState: qCustState,
      quotationDate: today,
      validUntil: qValid,
      notes: qNotes,
      items: [
        {
          productId: null,
          name: qItemName.trim(),
          description: '',
          hsnCode: '',
          itemType: 'product',
          quantity: qQty,
          unit: 'PCS',
          unitPrice: qPrice,
          discountPercent: 0,
          gstRate: qGst,
        },
      ],
    });
    setQModal(false);
    setQCustName('');
    setQItemName('');
    setQPrice(0);
  };

  const handleSaveCreditNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cnCustName.trim() || cnAmount <= 0) return;
    const gstAmount = round2((cnAmount * cnGstRate) / 100);
    await onCreateCreditNote({
      invoiceId: cnInvId ? Number(cnInvId) : null,
      customerName: cnCustName.trim(),
      noteDate: today,
      reason: cnReason,
      amount: cnAmount,
      gstAmount,
    });
    setCnModal(false);
    setCnCustName('');
    setCnAmount(0);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Quotations &amp; Credit Notes</h1>
          <p className="mt-1 text-xs text-[#777777] dark:text-neutral-400">
            Issue estimates, convert accepted quotations into GST invoices, and record credit notes for returns.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 rounded-md border border-[#E5E5E5] dark:border-neutral-800 p-0.5">
            <button
              type="button"
              onClick={() => setTab('quotations')}
              className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap ${
                tab === 'quotations'
                  ? 'bg-black text-white dark:bg-white dark:text-black'
                  : 'text-[#555555] dark:text-neutral-400'
              }`}
            >
              Quotations ({workspace.quotations.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('credit_notes')}
              className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap ${
                tab === 'credit_notes'
                  ? 'bg-black text-white dark:bg-white dark:text-black'
                  : 'text-[#555555] dark:text-neutral-400'
              }`}
            >
              Credit Notes ({workspace.creditNotes.length})
            </button>
          </div>
          <Button size="sm" onClick={() => (tab === 'quotations' ? setQModal(true) : setCnModal(true))}>
            <Plus className="h-3.5 w-3.5" />
            {tab === 'quotations' ? 'New Quotation' : 'New Credit Note'}
          </Button>
        </div>
      </div>

      {tab === 'quotations' ? (
        workspace.quotations.length === 0 ? (
          <EmptyState
            title="No quotations created"
            description="Create formal GST estimates for prospective customers and convert them into invoices in one click."
            actionLabel="New Quotation"
            onAction={() => setQModal(true)}
          />
        ) : (
          <div className="overflow-x-auto rounded-lg border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#111111]">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#E5E5E5] dark:border-neutral-800 text-left text-[#777777]">
                  <th className="py-3 px-4 font-medium">Quote #</th>
                  <th className="py-3 px-4 font-medium">Date</th>
                  <th className="py-3 px-4 font-medium">Valid Until</th>
                  <th className="py-3 px-4 font-medium">Customer</th>
                  <th className="py-3 px-4 font-medium text-right">Amount</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {workspace.quotations.map((q) => (
                  <tr key={q.id} className="border-b border-[#E5E5E5] dark:border-neutral-800 last:border-b-0">
                    <td className="py-3 px-4 font-mono font-semibold">{q.quotationNumber}</td>
                    <td className="py-3 px-4 font-mono tabular-nums">{formatDateIN(q.quotationDate)}</td>
                    <td className="py-3 px-4 font-mono tabular-nums">{formatDateIN(q.validUntil)}</td>
                    <td className="py-3 px-4 font-medium">{q.customerName}</td>
                    <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums">
                      {formatINR(q.grandTotal)}
                    </td>
                    <td className="py-3 px-4"><StatusLabel status={q.status} /></td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        {q.status !== 'Converted' ? (
                          <Button size="sm" variant="outline" onClick={() => onConvertQuotation(q)}>
                            Convert
                            <ArrowRight className="h-3 w-3" />
                          </Button>
                        ) : null}
                        <button
                          type="button"
                          aria-label={`Delete quotation ${q.quotationNumber}`}
                          onClick={() => onDeleteQuotation(q.id)}
                          className="rounded p-1.5 text-red-700 hover:bg-red-50 dark:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : workspace.creditNotes.length === 0 ? (
        <EmptyState
          title="No credit notes issued"
          description="Issue GST credit notes when customers return goods or receive post-invoice adjustments."
          actionLabel="New Credit Note"
          onAction={() => setCnModal(true)}
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#111111]">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E5E5E5] dark:border-neutral-800 text-left text-[#777777]">
                <th className="py-3 px-4 font-medium">Credit Note #</th>
                <th className="py-3 px-4 font-medium">Date</th>
                <th className="py-3 px-4 font-medium">Customer</th>
                <th className="py-3 px-4 font-medium">Reason</th>
                <th className="py-3 px-4 font-medium text-right">Taxable</th>
                <th className="py-3 px-4 font-medium text-right">GST</th>
                <th className="py-3 px-4 font-medium text-right">Total</th>
                <th className="py-3 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {workspace.creditNotes.map((cn: CreditNote) => (
                <tr key={cn.id} className="border-b border-[#E5E5E5] dark:border-neutral-800 last:border-b-0">
                  <td className="py-3 px-4 font-mono font-semibold">{cn.creditNoteNumber}</td>
                  <td className="py-3 px-4 font-mono tabular-nums">{formatDateIN(cn.noteDate)}</td>
                  <td className="py-3 px-4 font-medium">{cn.customerName}</td>
                  <td className="py-3 px-4 text-[#555555] dark:text-neutral-400">{cn.reason}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">{formatINR(cn.amount)}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">{formatINR(cn.gstAmount)}</td>
                  <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums">{formatINR(cn.totalAmount)}</td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      aria-label={`Delete credit note ${cn.creditNoteNumber}`}
                      onClick={() => onDeleteCreditNote(cn.id)}
                      className="rounded p-1.5 text-red-700 hover:bg-red-50 dark:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={qModal} onClose={() => setQModal(false)} title="Create Quotation / Estimate" size="md">
        <form onSubmit={handleSaveQuotation} className="space-y-4">
          <Field label="Customer Name *">
            <input type="text" value={qCustName} onChange={(e) => setQCustName(e.target.value)} className={inputClass} required />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="State">
              <select value={qCustState} onChange={(e) => setQCustState(e.target.value)} className={inputClass}>
                {INDIAN_STATES.map((s) => <option key={s.name} value={s.name}>{s.name}</option>)}
              </select>
            </Field>
            <Field label="Valid Until">
              <input type="date" value={qValid} onChange={(e) => setQValid(e.target.value)} className={inputClass} />
            </Field>
          </div>
          <Field label="Item / Service Description *">
            <input type="text" value={qItemName} onChange={(e) => setQItemName(e.target.value)} className={inputClass} required />
          </Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Qty">
              <input type="number" min="1" value={qQty} onChange={(e) => setQQty(Number(e.target.value))} className={`${inputClass} font-mono`} />
            </Field>
            <Field label="Unit Price (₹)">
              <input type="number" min="0" value={qPrice} onChange={(e) => setQPrice(Number(e.target.value))} className={`${inputClass} font-mono`} />
            </Field>
            <Field label="GST %">
              <select value={qGst} onChange={(e) => setQGst(Number(e.target.value))} className={inputClass}>
                {GST_RATES.map((r) => <option key={r} value={r}>{r}%</option>)}
              </select>
            </Field>
          </div>
          <Field label="Notes">
            <input type="text" value={qNotes} onChange={(e) => setQNotes(e.target.value)} className={inputClass} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setQModal(false)}>Cancel</Button>
            <Button type="submit">Save Quotation</Button>
          </div>
        </form>
      </Modal>

      <Modal open={cnModal} onClose={() => setCnModal(false)} title="Issue Credit Note" size="md">
        <form onSubmit={handleSaveCreditNote} className="space-y-4">
          <Field label="Reference Invoice (Optional)">
            <select
              value={cnInvId}
              onChange={(e) => {
                setCnInvId(e.target.value);
                const inv = workspace.invoices.find((i) => i.id === Number(e.target.value));
                if (inv) setCnCustName(inv.customerName);
              }}
              className={inputClass}
            >
              <option value="">None</option>
              {workspace.invoices.map((i) => (
                <option key={i.id} value={i.id}>{i.invoiceNumber} — {i.customerName}</option>
              ))}
            </select>
          </Field>
          <Field label="Customer Name *">
            <input type="text" value={cnCustName} onChange={(e) => setCnCustName(e.target.value)} className={inputClass} required />
          </Field>
          <Field label="Reason">
            <input type="text" value={cnReason} onChange={(e) => setCnReason(e.target.value)} className={inputClass} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Taxable Amount (₹) *">
              <input type="number" min="0.01" step="any" value={cnAmount} onChange={(e) => setCnAmount(Number(e.target.value))} className={`${inputClass} font-mono`} required />
            </Field>
            <Field label="GST Rate %">
              <select value={cnGstRate} onChange={(e) => setCnGstRate(Number(e.target.value))} className={inputClass}>
                {GST_RATES.map((r) => <option key={r} value={r}>{r}%</option>)}
              </select>
            </Field>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCnModal(false)}>Cancel</Button>
            <Button type="submit">Issue Credit Note</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
