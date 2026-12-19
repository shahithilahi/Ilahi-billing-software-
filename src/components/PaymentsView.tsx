import React, { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { PaymentMethod, WorkspaceData } from '../types/billing.ts';
import { formatDateIN, formatINR, PAYMENT_METHODS, round2 } from '../utils/gst.ts';
import { Button, EmptyState, Field, inputClass, Modal } from './ui.tsx';

interface PaymentsViewProps {
  workspace: WorkspaceData;
  onRecordPayment: (payload: {
    direction: 'in' | 'out';
    invoiceId: number | null;
    partyName: string;
    amount: number;
    method: PaymentMethod;
    paymentDate: string;
    referenceNo: string;
    notes: string;
  }) => Promise<void>;
  onDeletePayment: (id: number) => Promise<void>;
}

export const PaymentsView: React.FC<PaymentsViewProps> = ({
  workspace,
  onRecordPayment,
  onDeletePayment,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [methodFilter, setMethodFilter] = useState('All');
  const today = new Date().toISOString().slice(0, 10);

  const [invoiceId, setInvoiceId] = useState<string>('');
  const [partyName, setPartyName] = useState('');
  const [amount, setAmount] = useState(0);
  const [method, setMethod] = useState<PaymentMethod>('UPI');
  const [paymentDate, setPaymentDate] = useState(today);
  const [refNo, setRefNo] = useState('');
  const [notes, setNotes] = useState('');

  const unpaidInvoices = useMemo(
    () => workspace.invoices.filter((i) => i.balanceDue > 0 && i.status !== 'Cancelled'),
    [workspace.invoices],
  );

  const filtered = useMemo(
    () =>
      workspace.payments.filter((p) => methodFilter === 'All' || p.method === methodFilter),
    [workspace.payments, methodFilter],
  );

  const totalReceived = round2(
    workspace.payments.filter((p) => p.direction === 'in').reduce((s, p) => s + p.amount, 0),
  );
  const totalPaidOut = round2(
    workspace.payments.filter((p) => p.direction === 'out').reduce((s, p) => s + p.amount, 0),
  );
  const totalPending = round2(unpaidInvoices.reduce((s, i) => s + i.balanceDue, 0));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (amount <= 0) return;
    await onRecordPayment({
      direction: 'in',
      invoiceId: invoiceId ? Number(invoiceId) : null,
      partyName: partyName.trim() || 'Customer',
      amount,
      method,
      paymentDate,
      referenceNo: refNo.trim(),
      notes: notes.trim(),
    });
    setModalOpen(false);
    setInvoiceId('');
    setPartyName('');
    setAmount(0);
    setRefNo('');
    setNotes('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Payments &amp; Receipts</h1>
          <p className="mt-1 text-xs text-[#777777] dark:text-neutral-400">
            Track full, partial, advance, and multi-mode payments across Cash, UPI, Bank Transfer, Card, Cheque, and Credit.
          </p>
        </div>
        <Button size="sm" onClick={() => setModalOpen(true)}>
          <Plus className="h-3.5 w-3.5" />
          Record Payment
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 border-t border-l border-[#E5E5E5] dark:border-neutral-800 rounded-md overflow-hidden">
        <div className="border-r border-b border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#111111] p-4">
          <div className="text-[11px] text-[#777777]">Total Received</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
            {formatINR(totalReceived)}
          </div>
        </div>
        <div className="border-r border-b border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#111111] p-4">
          <div className="text-[11px] text-[#777777]">Pending Receivables</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400">
            {formatINR(totalPending)}
          </div>
        </div>
        <div className="border-r border-b border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#111111] p-4">
          <div className="text-[11px] text-[#777777]">Supplier Payouts</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums">{formatINR(totalPaidOut)}</div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1 rounded-md border border-[#E5E5E5] dark:border-neutral-800 p-0.5 w-fit">
        {(['All', ...PAYMENT_METHODS] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMethodFilter(m)}
            className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap ${
              methodFilter === m
                ? 'bg-black text-white dark:bg-white dark:text-black'
                : 'text-[#555555] dark:text-neutral-400'
            }`}
          >
            {m}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No payments recorded"
          description="Record full, partial, or advance payments against invoices."
          actionLabel="Record Payment"
          onAction={() => setModalOpen(true)}
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#111111]">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E5E5E5] dark:border-neutral-800 text-left text-[#777777]">
                <th className="py-3 px-4 font-medium">Receipt #</th>
                <th className="py-3 px-4 font-medium">Date</th>
                <th className="py-3 px-4 font-medium">Party</th>
                <th className="py-3 px-4 font-medium">Method</th>
                <th className="py-3 px-4 font-medium">Reference</th>
                <th className="py-3 px-4 font-medium text-right">Amount</th>
                <th className="py-3 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => (
                <tr key={p.id} className="border-b border-[#E5E5E5] dark:border-neutral-800 last:border-b-0">
                  <td className="py-3 px-4 font-mono font-semibold">{p.receiptNumber}</td>
                  <td className="py-3 px-4 font-mono tabular-nums">{formatDateIN(p.paymentDate)}</td>
                  <td className="py-3 px-4 font-medium">{p.partyName}</td>
                  <td className="py-3 px-4 text-[#555555] dark:text-neutral-400">{p.method}</td>
                  <td className="py-3 px-4 font-mono text-[#777777]">{p.referenceNo || '—'}</td>
                  <td
                    className={`py-3 px-4 text-right font-mono font-semibold tabular-nums ${
                      p.direction === 'in'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-red-700 dark:text-red-400'
                    }`}
                  >
                    {p.direction === 'in' ? '+' : '−'} {formatINR(p.amount)}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      aria-label={`Delete receipt ${p.receiptNumber}`}
                      onClick={() => onDeletePayment(p.id)}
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

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Record Customer / Advance Payment" size="md">
        <form onSubmit={handleSubmit} className="space-y-4">
          <Field label="Link Invoice (Optional for Advance)">
            <select
              value={invoiceId}
              onChange={(e) => {
                setInvoiceId(e.target.value);
                const inv = unpaidInvoices.find((i) => i.id === Number(e.target.value));
                if (inv) {
                  setPartyName(inv.customerName);
                  setAmount(inv.balanceDue);
                }
              }}
              className={inputClass}
            >
              <option value="">Advance / General Receipt</option>
              {unpaidInvoices.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.invoiceNumber} — {i.customerName} (Due {formatINR(i.balanceDue, false)})
                </option>
              ))}
            </select>
          </Field>
          <Field label="Customer / Party Name *">
            <input type="text" value={partyName} onChange={(e) => setPartyName(e.target.value)} className={inputClass} required />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Amount (₹) *">
              <input type="number" min="0.01" step="any" value={amount} onChange={(e) => setAmount(Number(e.target.value))} className={`${inputClass} font-mono`} required />
            </Field>
            <Field label="Payment Method">
              <select value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)} className={inputClass}>
                {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Payment Date">
              <input type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} className={inputClass} />
            </Field>
            <Field label="Reference / UTR">
              <input type="text" value={refNo} onChange={(e) => setRefNo(e.target.value)} className={inputClass} />
            </Field>
          </div>
          <Field label="Notes">
            <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClass} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit">Save Receipt</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
