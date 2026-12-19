import React, { useMemo, useState } from 'react';
import { Download, Eye, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import type { Customer, WorkspaceData } from '../types/billing.ts';
import { downloadCsv, formatDateIN, formatINR, INDIAN_STATES, round2 } from '../utils/gst.ts';
import { Button, ConfirmDialog, EmptyState, Field, inputClass, Modal, StatusLabel } from './ui.tsx';

interface CustomersViewProps {
  workspace: WorkspaceData;
  onSaveCustomer: (payload: Omit<Customer, 'id' | 'businessId' | 'createdAt'> & { id?: number }) => Promise<void>;
  onDeleteCustomer: (id: number) => Promise<void>;
}

const emptyCustomer = (state: string) => ({
  name: '',
  mobile: '',
  email: '',
  billingAddress: '',
  shippingAddress: '',
  gstin: '',
  state,
  customerType: 'Business' as 'Business' | 'Retail' | 'Wholesale',
  openingBalance: 0,
});

export const CustomersView: React.FC<CustomersViewProps> = ({
  workspace,
  onSaveCustomer,
  onDeleteCustomer,
}) => {
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | undefined>();
  const [form, setForm] = useState(emptyCustomer(workspace.business.state));
  const [historyCust, setHistoryCust] = useState<Customer | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Customer | null>(null);

  const enriched = useMemo(() => {
    return workspace.customers.map((c) => {
      const custInvoices = workspace.invoices.filter(
        (i) => i.customerId === c.id || i.customerName.toLowerCase() === c.name.toLowerCase(),
      );
      const totalBilled = round2(
        custInvoices.filter((i) => i.status !== 'Cancelled' && i.status !== 'Draft').reduce((s, i) => s + i.grandTotal, 0),
      );
      const pending = round2(
        c.openingBalance +
          custInvoices.filter((i) => i.status !== 'Cancelled' && i.status !== 'Draft').reduce((s, i) => s + i.balanceDue, 0),
      );
      return { ...c, totalBilled, pending, invoiceCount: custInvoices.length };
    });
  }, [workspace.customers, workspace.invoices]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return enriched;
    return enriched.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.mobile.includes(q) ||
        c.gstin.toLowerCase().includes(q) ||
        c.state.toLowerCase().includes(q),
    );
  }, [enriched, search]);

  const openAdd = () => {
    setEditingId(undefined);
    setForm(emptyCustomer(workspace.business.state));
    setModalOpen(true);
  };

  const openEdit = (c: Customer) => {
    setEditingId(c.id);
    setForm({
      name: c.name,
      mobile: c.mobile,
      email: c.email,
      billingAddress: c.billingAddress,
      shippingAddress: c.shippingAddress,
      gstin: c.gstin,
      state: c.state,
      customerType: c.customerType,
      openingBalance: c.openingBalance,
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    await onSaveCustomer({ id: editingId, ...form, gstin: form.gstin.toUpperCase() });
    setModalOpen(false);
  };

  const exportCsv = () => {
    downloadCsv(
      'ilahi-customers',
      ['Name', 'Mobile', 'Email', 'GSTIN', 'State', 'Type', 'Opening Balance', 'Total Billed', 'Outstanding'],
      filtered.map((c) => [
        c.name,
        c.mobile,
        c.email,
        c.gstin,
        c.state,
        c.customerType,
        c.openingBalance,
        c.totalBilled,
        c.pending,
      ]),
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Customers</h1>
          <p className="mt-1 text-xs text-[#777777] dark:text-neutral-400">
            Maintain GSTIN records, state codes, opening balances, purchase history, and receivables.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={exportCsv}>
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </Button>
          <Button size="sm" onClick={openAdd}>
            <Plus className="h-3.5 w-3.5" />
            Add Customer
          </Button>
        </div>
      </div>

      <div className="relative max-w-sm">
        <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#777777]" />
        <input
          type="search"
          aria-label="Search customers"
          placeholder="Search name, mobile, GSTIN, state…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className={`${inputClass} pl-9`}
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No customers found"
          description="Add your first B2B or retail customer to speed up GST billing."
          actionLabel="Add Customer"
          onAction={openAdd}
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#111111]">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E5E5E5] dark:border-neutral-800 text-left text-[#777777]">
                <th className="py-3 px-4 font-medium">Customer</th>
                <th className="py-3 px-4 font-medium">Contact</th>
                <th className="py-3 px-4 font-medium">GSTIN / State</th>
                <th className="py-3 px-4 font-medium">Type</th>
                <th className="py-3 px-4 font-medium text-right">Billed</th>
                <th className="py-3 px-4 font-medium text-right">Outstanding</th>
                <th className="py-3 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => (
                <tr key={c.id} className="border-b border-[#E5E5E5] dark:border-neutral-800 last:border-b-0 hover:bg-neutral-50 dark:hover:bg-neutral-900/50">
                  <td className="py-3 px-4">
                    <div className="font-semibold">{c.name}</div>
                    <div className="text-[11px] text-[#777777]">{c.invoiceCount} invoices</div>
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-mono">{c.mobile || '—'}</div>
                    <div className="text-[11px] text-[#777777]">{c.email || '—'}</div>
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-mono">{c.gstin || 'Unregistered'}</div>
                    <div className="text-[11px] text-[#777777]">{c.state}</div>
                  </td>
                  <td className="py-3 px-4 text-[#555555] dark:text-neutral-400">{c.customerType}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">{formatINR(c.totalBilled)}</td>
                  <td className={`py-3 px-4 text-right font-mono font-semibold tabular-nums ${c.pending > 0 ? 'text-amber-700 dark:text-amber-400' : ''}`}>
                    {formatINR(c.pending)}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={`View history for ${c.name}`}
                        onClick={() => setHistoryCust(c)}
                        className="rounded p-1.5 text-[#555555] hover:bg-neutral-100 hover:text-black dark:text-neutral-400 dark:hover:bg-neutral-800"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Edit ${c.name}`}
                        onClick={() => openEdit(c)}
                        className="rounded p-1.5 text-[#555555] hover:bg-neutral-100 hover:text-black dark:text-neutral-400 dark:hover:bg-neutral-800"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${c.name}`}
                        onClick={() => setDeleteTarget(c)}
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

      {/* Add/Edit Customer Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editingId ? 'Edit Customer' : 'Add Customer'} size="lg">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Customer Name *">
              <input type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputClass} required />
            </Field>
            <Field label="Customer Type">
              <select
                value={form.customerType}
                onChange={(e) => setForm({ ...form, customerType: e.target.value as 'Business' | 'Retail' | 'Wholesale' })}
                className={inputClass}
              >
                <option value="Business">Business (B2B)</option>
                <option value="Wholesale">Wholesale</option>
                <option value="Retail">Retail (B2C)</option>
              </select>
            </Field>
            <Field label="Mobile Number">
              <input type="text" value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Email">
              <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputClass} />
            </Field>
            <Field label="GSTIN">
              <input type="text" value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })} placeholder="27AABCU9603R1ZM" className={`${inputClass} font-mono`} />
            </Field>
            <Field label="State">
              <select value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} className={inputClass}>
                {INDIAN_STATES.map((s) => <option key={s.name} value={s.name}>{s.name} ({s.code})</option>)}
              </select>
            </Field>
            <Field label="Opening Balance (₹)">
              <input type="number" step="any" value={form.openingBalance} onChange={(e) => setForm({ ...form, openingBalance: Number(e.target.value) })} className={`${inputClass} font-mono`} />
            </Field>
          </div>
          <Field label="Billing Address">
            <textarea rows={2} value={form.billingAddress} onChange={(e) => setForm({ ...form, billingAddress: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Shipping Address">
            <textarea rows={2} value={form.shippingAddress} onChange={(e) => setForm({ ...form, shippingAddress: e.target.value })} className={inputClass} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit">{editingId ? 'Save Changes' : 'Create Customer'}</Button>
          </div>
        </form>
      </Modal>

      {/* Customer Purchase & Payment History Modal */}
      <Modal
        open={Boolean(historyCust)}
        onClose={() => setHistoryCust(null)}
        title={historyCust?.name || ''}
        subtitle={historyCust ? `${historyCust.state} · ${historyCust.gstin || 'Unregistered'} · ${historyCust.mobile}` : ''}
        size="xl"
      >
        {historyCust ? (
          <div className="space-y-6 text-xs">
            <div>
              <h3 className="font-semibold mb-2">Purchase / Invoice History</h3>
              <div className="border border-[#E5E5E5] dark:border-neutral-800 rounded-md overflow-hidden">
                <table className="w-full">
                  <thead>
                    <tr className="bg-neutral-50 dark:bg-neutral-950 border-b border-[#E5E5E5] dark:border-neutral-800 text-left text-[#777777]">
                      <th className="p-2.5">Invoice #</th>
                      <th className="p-2.5">Date</th>
                      <th className="p-2.5 text-right">Total</th>
                      <th className="p-2.5 text-right">Due</th>
                      <th className="p-2.5 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {workspace.invoices
                      .filter((i) => i.customerId === historyCust.id || i.customerName === historyCust.name)
                      .map((i) => (
                        <tr key={i.id} className="border-b border-[#E5E5E5] dark:border-neutral-800 last:border-b-0">
                          <td className="p-2.5 font-mono font-medium">{i.invoiceNumber}</td>
                          <td className="p-2.5 font-mono">{formatDateIN(i.invoiceDate)}</td>
                          <td className="p-2.5 text-right font-mono tabular-nums">{formatINR(i.grandTotal)}</td>
                          <td className="p-2.5 text-right font-mono tabular-nums">{formatINR(i.balanceDue)}</td>
                          <td className="p-2.5 text-right"><StatusLabel status={i.status} /></td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div>
              <h3 className="font-semibold mb-2">Payment History</h3>
              <div className="border border-[#E5E5E5] dark:border-neutral-800 rounded-md overflow-hidden">
                <table className="w-full">
                  <thead>
                    <tr className="bg-neutral-50 dark:bg-neutral-950 border-b border-[#E5E5E5] dark:border-neutral-800 text-left text-[#777777]">
                      <th className="p-2.5">Receipt</th>
                      <th className="p-2.5">Date</th>
                      <th className="p-2.5">Method</th>
                      <th className="p-2.5 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {workspace.payments
                      .filter((p) => p.customerId === historyCust.id || p.partyName === historyCust.name)
                      .map((p) => (
                        <tr key={p.id} className="border-b border-[#E5E5E5] dark:border-neutral-800 last:border-b-0">
                          <td className="p-2.5 font-mono">{p.receiptNumber}</td>
                          <td className="p-2.5 font-mono">{formatDateIN(p.paymentDate)}</td>
                          <td className="p-2.5">{p.method}</td>
                          <td className="p-2.5 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                            {formatINR(p.amount)}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete ${deleteTarget?.name || 'Customer'}?`}
        message="This will remove the customer from your directory. Existing saved invoices retain their customer snapshot."
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await onDeleteCustomer(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
};
