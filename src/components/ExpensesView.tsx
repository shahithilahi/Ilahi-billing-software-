import React, { useMemo, useRef, useState } from 'react';
import { Pencil, Plus, Trash2, Upload } from 'lucide-react';
import type { Expense, PaymentMethod, WorkspaceData } from '../types/billing.ts';
import {
  EXPENSE_CATEGORIES,
  formatDateIN,
  formatINR,
  PAYMENT_METHODS,
  round2,
} from '../utils/gst.ts';
import { Button, EmptyState, Field, inputClass, Modal } from './ui.tsx';

interface ExpensesViewProps {
  workspace: WorkspaceData;
  onSaveExpense: (payload: Omit<Expense, 'id' | 'businessId' | 'createdAt'> & { id?: number }) => Promise<void>;
  onDeleteExpense: (id: number) => Promise<void>;
}

export const ExpensesView: React.FC<ExpensesViewProps> = ({
  workspace,
  onSaveExpense,
  onDeleteExpense,
}) => {
  const [catFilter, setCatFilter] = useState('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | undefined>();
  const today = new Date().toISOString().slice(0, 10);
  const receiptInputRef = useRef<HTMLInputElement | null>(null);

  const [categoryName, setCategoryName] = useState<string>('Office Expenses');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [expenseDate, setExpenseDate] = useState(today);
  const [vendorName, setVendorName] = useState('');
  const [receiptUrl, setReceiptUrl] = useState('');
  const [notes, setNotes] = useState('');

  const filtered = useMemo(
    () => workspace.expenses.filter((e) => catFilter === 'All' || e.categoryName === catFilter),
    [workspace.expenses, catFilter],
  );

  const todayTotal = round2(
    workspace.expenses.filter((e) => e.expenseDate === today).reduce((s, e) => s + e.amount, 0),
  );
  const monthTotal = round2(
    workspace.expenses
      .filter((e) => e.expenseDate.slice(0, 7) === today.slice(0, 7))
      .reduce((s, e) => s + e.amount, 0),
  );
  const allTotal = round2(filtered.reduce((s, e) => s + e.amount, 0));

  const openAdd = () => {
    setEditingId(undefined);
    setCategoryName('Office Expenses');
    setTitle('');
    setAmount(0);
    setPaymentMethod('UPI');
    setExpenseDate(today);
    setVendorName('');
    setReceiptUrl('');
    setNotes('');
    setModalOpen(true);
  };

  const openEdit = (e: Expense) => {
    setEditingId(e.id);
    setCategoryName(e.categoryName);
    setTitle(e.title);
    setAmount(e.amount);
    setPaymentMethod(e.paymentMethod);
    setExpenseDate(e.expenseDate);
    setVendorName(e.vendorName);
    setReceiptUrl(e.receiptUrl);
    setNotes(e.notes);
    setModalOpen(true);
  };

  const handleReceiptFile = (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    if (!file || !file.type.startsWith('image/') || file.size > 2_000_000) return;
    const reader = new FileReader();
    reader.onload = () => setReceiptUrl(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || amount <= 0) return;
    await onSaveExpense({
      id: editingId,
      categoryId: null,
      categoryName,
      title: title.trim(),
      amount,
      paymentMethod,
      expenseDate,
      vendorName: vendorName.trim(),
      receiptUrl,
      notes: notes.trim(),
    });
    setModalOpen(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Expenses</h1>
          <p className="mt-1 text-xs text-[#777777] dark:text-neutral-400">
            Log operating expenses across categories, attach receipt images, and track daily &amp; monthly spend.
          </p>
        </div>
        <Button size="sm" onClick={openAdd}>
          <Plus className="h-3.5 w-3.5" />
          Record Expense
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 border-t border-l border-[#E5E5E5] dark:border-neutral-800 rounded-md overflow-hidden">
        <div className="border-r border-b border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#111111] p-4">
          <div className="text-[11px] text-[#777777]">Today&apos;s Expenses</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums">{formatINR(todayTotal)}</div>
        </div>
        <div className="border-r border-b border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#111111] p-4">
          <div className="text-[11px] text-[#777777]">This Month</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums">{formatINR(monthTotal)}</div>
        </div>
        <div className="border-r border-b border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#111111] p-4">
          <div className="text-[11px] text-[#777777]">Filtered Total</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums">{formatINR(allTotal)}</div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1 rounded-md border border-[#E5E5E5] dark:border-neutral-800 p-0.5 w-fit">
        {(['All', ...EXPENSE_CATEGORIES] as const).map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCatFilter(cat)}
            className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap ${
              catFilter === cat
                ? 'bg-black text-white dark:bg-white dark:text-black'
                : 'text-[#555555] dark:text-neutral-400'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No expenses found"
          description="Record business expenses to keep Profit & Loss reports accurate."
          actionLabel="Record Expense"
          onAction={openAdd}
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#111111]">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E5E5E5] dark:border-neutral-800 text-left text-[#777777]">
                <th className="py-3 px-4 font-medium">Date</th>
                <th className="py-3 px-4 font-medium">Title</th>
                <th className="py-3 px-4 font-medium">Category</th>
                <th className="py-3 px-4 font-medium">Vendor</th>
                <th className="py-3 px-4 font-medium">Method</th>
                <th className="py-3 px-4 font-medium text-right">Amount</th>
                <th className="py-3 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((e) => (
                <tr key={e.id} className="border-b border-[#E5E5E5] dark:border-neutral-800 last:border-b-0">
                  <td className="py-3 px-4 font-mono tabular-nums">{formatDateIN(e.expenseDate)}</td>
                  <td className="py-3 px-4 font-medium">{e.title}</td>
                  <td className="py-3 px-4 text-[#555555] dark:text-neutral-400">{e.categoryName}</td>
                  <td className="py-3 px-4 text-[#777777]">{e.vendorName || '—'}</td>
                  <td className="py-3 px-4 text-[#555555] dark:text-neutral-400">{e.paymentMethod}</td>
                  <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums">{formatINR(e.amount)}</td>
                  <td className="py-3 px-4 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Edit expense ${e.title}`}
                        onClick={() => openEdit(e)}
                        className="rounded p-1.5 text-[#555555] hover:bg-neutral-100 hover:text-black dark:text-neutral-400 dark:hover:bg-neutral-800"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete expense ${e.title}`}
                        onClick={() => onDeleteExpense(e.id)}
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
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editingId ? 'Edit Expense' : 'Record Expense'} size="md">
        <form onSubmit={handleSubmit} className="space-y-4">
          <Field label="Expense Title *">
            <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} required />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Category">
              <select value={categoryName} onChange={(e) => setCategoryName(e.target.value)} className={inputClass}>
                {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </Field>
            <Field label="Amount (₹) *">
              <input type="number" min="0.01" step="any" value={amount} onChange={(e) => setAmount(Number(e.target.value))} className={`${inputClass} font-mono`} required />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Expense Date">
              <input type="date" value={expenseDate} onChange={(e) => setExpenseDate(e.target.value)} className={inputClass} />
            </Field>
            <Field label="Payment Method">
              <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)} className={inputClass}>
                {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Vendor / Payee">
            <input type="text" value={vendorName} onChange={(e) => setVendorName(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Receipt Image (PNG/JPG, max 2 MB)">
            <div className="flex items-center gap-3">
              <input ref={receiptInputRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleReceiptFile} />
              <Button type="button" variant="outline" size="sm" onClick={() => receiptInputRef.current?.click()}>
                <Upload className="h-3.5 w-3.5" />
                Upload Receipt
              </Button>
              {receiptUrl ? (
                <img src={receiptUrl} alt="Receipt preview" className="h-10 w-10 rounded border border-[#E5E5E5] object-cover" />
              ) : null}
            </div>
          </Field>
          <Field label="Notes">
            <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClass} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit">{editingId ? 'Save Changes' : 'Save Expense'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
