import React, { useMemo, useState } from 'react';
import {
  Copy,
  Eye,
  IndianRupee,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import type {
  Customer,
  Invoice,
  InvoiceItemInput,
  InvoiceStatus,
  PaymentMethod,
  WorkspaceData,
} from '../types/billing.ts';
import {
  calculateInvoiceTotals,
  formatDateIN,
  formatINR,
  GST_RATES,
  INDIAN_STATES,
  PAYMENT_METHODS,
  UNITS,
} from '../utils/gst.ts';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  Field,
  inputClass,
  Modal,
  StatusLabel,
} from './ui.tsx';

export interface SaveInvoiceInput {
  id?: number;
  customerId: number | null;
  invoiceNumber?: string;
  invoiceType: string;
  invoiceDate: string;
  dueDate: string;
  customerName: string;
  customerMobile: string;
  customerEmail: string;
  customerAddress: string;
  customerGstin: string;
  customerState: string;
  shippingCharges: number;
  additionalCharges: number;
  status: InvoiceStatus;
  notes: string;
  terms: string;
  items: InvoiceItemInput[];
}

interface InvoicesViewProps {
  workspace: WorkspaceData;
  startCreating?: boolean;
  onResetStartCreating?: () => void;
  onSaveInvoice: (payload: SaveInvoiceInput) => Promise<void>;
  onDeleteInvoice: (id: number) => Promise<void>;
  onQuickAddCustomer: (c: Omit<Customer, 'id' | 'businessId' | 'createdAt'>) => Promise<Customer>;
  onRecordPayment: (payload: {
    invoiceId: number;
    amount: number;
    method: PaymentMethod;
    paymentDate: string;
    referenceNo: string;
    notes: string;
  }) => Promise<void>;
  onViewInvoice: (invoice: Invoice) => void;
}

const emptyLine = (defaultTax = 18): InvoiceItemInput => ({
  productId: null,
  name: '',
  description: '',
  hsnCode: '',
  itemType: 'product',
  quantity: 1,
  unit: 'PCS',
  unitPrice: 0,
  discountPercent: 0,
  gstRate: defaultTax,
});

export const InvoicesView: React.FC<InvoicesViewProps> = ({
  workspace,
  startCreating = false,
  onResetStartCreating,
  onSaveInvoice,
  onDeleteInvoice,
  onQuickAddCustomer,
  onRecordPayment,
  onViewInvoice,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | InvoiceStatus>('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [builderOpen, setBuilderOpen] = useState(startCreating);
  const [editingId, setEditingId] = useState<number | undefined>();
  const [deleteTarget, setDeleteTarget] = useState<Invoice | null>(null);
  const [paymentTarget, setPaymentTarget] = useState<Invoice | null>(null);
  const [quickCustOpen, setQuickCustOpen] = useState(false);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  // Invoice form state
  const today = new Date().toISOString().slice(0, 10);
  const plus15 = new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10);
  const nextNumber = `${workspace.settings.invoicePrefix}-${String(workspace.settings.nextInvoiceNumber).padStart(3, '0')}`;

  const [invoiceNumber, setInvoiceNumber] = useState(nextNumber);
  const [invoiceType, setInvoiceType] = useState('gst_tax');
  const [invoiceDate, setInvoiceDate] = useState(today);
  const [dueDate, setDueDate] = useState(plus15);
  const [customerId, setCustomerId] = useState<number | null>(null);
  const [customerName, setCustomerName] = useState('');
  const [customerMobile, setCustomerMobile] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [customerGstin, setCustomerGstin] = useState('');
  const [customerState, setCustomerState] = useState(workspace.business.state);
  const [shippingCharges, setShippingCharges] = useState(0);
  const [additionalCharges, setAdditionalCharges] = useState(0);
  const [status, setStatus] = useState<InvoiceStatus>('Unpaid');
  const [notes, setNotes] = useState('');
  const [terms, setTerms] = useState(workspace.settings.termsAndConditions);
  const [items, setItems] = useState<InvoiceItemInput[]>([emptyLine(workspace.settings.defaultTaxRate)]);

  // Payment modal state
  const [payAmount, setPayAmount] = useState(0);
  const [payMethod, setPayMethod] = useState<PaymentMethod>('UPI');
  const [payDate, setPayDate] = useState(today);
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');

  // Quick customer state
  const [qcName, setQcName] = useState('');
  const [qcMobile, setQcMobile] = useState('');
  const [qcEmail, setQcEmail] = useState('');
  const [qcGstin, setQcGstin] = useState('');
  const [qcState, setQcState] = useState(workspace.business.state);
  const [qcAddress, setQcAddress] = useState('');

  React.useEffect(() => {
    if (startCreating) {
      openCreate();
      onResetStartCreating?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startCreating]);

  const openCreate = () => {
    setEditingId(undefined);
    setInvoiceNumber(`${workspace.settings.invoicePrefix}-${String(workspace.settings.nextInvoiceNumber).padStart(3, '0')}`);
    setInvoiceType(workspace.settings.defaultTemplate || 'gst_tax');
    setInvoiceDate(today);
    setDueDate(plus15);
    setCustomerId(null);
    setCustomerName('');
    setCustomerMobile('');
    setCustomerEmail('');
    setCustomerAddress('');
    setCustomerGstin('');
    setCustomerState(workspace.business.state);
    setShippingCharges(0);
    setAdditionalCharges(0);
    setStatus('Unpaid');
    setNotes('');
    setTerms(workspace.settings.termsAndConditions);
    setItems([emptyLine(workspace.settings.defaultTaxRate)]);
    setFormError('');
    setBuilderOpen(true);
  };

  const openEdit = (inv: Invoice, duplicate = false) => {
    setEditingId(duplicate ? undefined : inv.id);
    setInvoiceNumber(
      duplicate
        ? `${workspace.settings.invoicePrefix}-${String(workspace.settings.nextInvoiceNumber).padStart(3, '0')}`
        : inv.invoiceNumber,
    );
    setInvoiceType(inv.invoiceType);
    setInvoiceDate(duplicate ? today : inv.invoiceDate);
    setDueDate(duplicate ? plus15 : inv.dueDate);
    setCustomerId(inv.customerId);
    setCustomerName(inv.customerName);
    setCustomerMobile(inv.customerMobile);
    setCustomerEmail(inv.customerEmail);
    setCustomerAddress(inv.customerAddress);
    setCustomerGstin(inv.customerGstin);
    setCustomerState(inv.customerState);
    setShippingCharges(inv.shippingCharges);
    setAdditionalCharges(inv.additionalCharges);
    setStatus(duplicate ? 'Unpaid' : inv.status);
    setNotes(inv.notes);
    setTerms(inv.terms || workspace.settings.termsAndConditions);
    setItems(
      inv.items.map((it) => ({
        productId: it.productId,
        name: it.name,
        description: it.description,
        hsnCode: it.hsnCode,
        itemType: it.itemType,
        quantity: it.quantity,
        unit: it.unit,
        unitPrice: it.unitPrice,
        discountPercent: it.discountPercent,
        gstRate: it.gstRate,
      })),
    );
    setFormError('');
    setBuilderOpen(true);
  };

  const selectCustomer = (idStr: string) => {
    const id = Number(idStr);
    const c = workspace.customers.find((x) => x.id === id);
    if (!c) {
      setCustomerId(null);
      return;
    }
    setCustomerId(c.id);
    setCustomerName(c.name);
    setCustomerMobile(c.mobile);
    setCustomerEmail(c.email);
    setCustomerAddress(c.billingAddress);
    setCustomerGstin(c.gstin);
    setCustomerState(c.state);
  };

  const selectProductForLine = (idx: number, prodIdStr: string) => {
    const p = workspace.products.find((x) => x.id === Number(prodIdStr));
    if (!p) return;
    setItems((prev) =>
      prev.map((it, i) =>
        i === idx
          ? {
              ...it,
              productId: p.id,
              name: p.name,
              description: p.description,
              hsnCode: p.hsnCode,
              itemType: p.itemType,
              unit: p.unit,
              unitPrice: p.sellingPrice,
              gstRate: p.gstRate,
            }
          : it,
      ),
    );
  };

  const updateLine = <K extends keyof InvoiceItemInput>(
    idx: number,
    key: K,
    val: InvoiceItemInput[K],
  ) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, [key]: val } : it)));
  };

  const liveTotals = useMemo(
    () =>
      calculateInvoiceTotals(
        items,
        workspace.business.state,
        customerState,
        shippingCharges,
        additionalCharges,
        true,
      ),
    [items, workspace.business.state, customerState, shippingCharges, additionalCharges],
  );

  const filteredInvoices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workspace.invoices.filter((inv) => {
      if (statusFilter !== 'All' && inv.status !== statusFilter) return false;
      if (dateFrom && inv.invoiceDate < dateFrom) return false;
      if (dateTo && inv.invoiceDate > dateTo) return false;
      if (q) {
        return (
          inv.invoiceNumber.toLowerCase().includes(q) ||
          inv.customerName.toLowerCase().includes(q) ||
          inv.customerGstin.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [workspace.invoices, search, statusFilter, dateFrom, dateTo]);

  const handleSubmitInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!customerName.trim()) {
      setFormError('Please select or enter a customer name.');
      return;
    }
    const validItems = items.filter((it) => it.name.trim().length > 0 && it.quantity > 0);
    if (validItems.length === 0) {
      setFormError('Add at least one valid product or service line item.');
      return;
    }
    setSaving(true);
    try {
      await onSaveInvoice({
        id: editingId,
        customerId,
        invoiceNumber: invoiceNumber.trim(),
        invoiceType,
        invoiceDate,
        dueDate,
        customerName: customerName.trim(),
        customerMobile: customerMobile.trim(),
        customerEmail: customerEmail.trim(),
        customerAddress: customerAddress.trim(),
        customerGstin: customerGstin.trim().toUpperCase(),
        customerState,
        shippingCharges: Number(shippingCharges) || 0,
        additionalCharges: Number(additionalCharges) || 0,
        status,
        notes,
        terms,
        items: validItems,
      });
      setBuilderOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save invoice.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qcName.trim()) return;
    const created = await onQuickAddCustomer({
      name: qcName.trim(),
      mobile: qcMobile.trim(),
      email: qcEmail.trim(),
      billingAddress: qcAddress.trim(),
      shippingAddress: qcAddress.trim(),
      gstin: qcGstin.trim().toUpperCase(),
      state: qcState,
      customerType: qcGstin.trim() ? 'Business' : 'Retail',
      openingBalance: 0,
    });
    setCustomerId(created.id);
    setCustomerName(created.name);
    setCustomerMobile(created.mobile);
    setCustomerEmail(created.email);
    setCustomerAddress(created.billingAddress);
    setCustomerGstin(created.gstin);
    setCustomerState(created.state);
    setQuickCustOpen(false);
    setQcName('');
    setQcMobile('');
    setQcEmail('');
    setQcGstin('');
    setQcAddress('');
  };

  const handlePaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentTarget || payAmount <= 0) return;
    await onRecordPayment({
      invoiceId: paymentTarget.id,
      amount: payAmount,
      method: payMethod,
      paymentDate: payDate,
      referenceNo: payRef,
      notes: payNotes,
    });
    setPaymentTarget(null);
    setPayRef('');
    setPayNotes('');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Invoices &amp; GST Billing</h1>
          <p className="mt-1 text-xs text-[#777777] dark:text-neutral-400">
            Create GST tax invoices with automatic CGST+SGST / IGST calculation, stock deduction, and A4 PDFs.
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="h-4 w-4" />
          Create New Invoice
        </Button>
      </div>

      {/* Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#777777]" />
          <input
            type="search"
            aria-label="Search invoices"
            placeholder="Search invoice #, customer, GSTIN…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className={`${inputClass} pl-9`}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            aria-label="Filter from date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="rounded-md border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-neutral-950 px-2.5 py-1.5 text-xs"
          />
          <span className="text-xs text-[#777777]">to</span>
          <input
            type="date"
            aria-label="Filter to date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="rounded-md border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-neutral-950 px-2.5 py-1.5 text-xs"
          />
          <div className="flex flex-wrap items-center gap-1 rounded-md border border-[#E5E5E5] dark:border-neutral-800 p-0.5">
            {(['All', 'Paid', 'Partially Paid', 'Unpaid', 'Overdue', 'Draft', 'Cancelled'] as const).map(
              (s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStatusFilter(s)}
                  className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
                    statusFilter === s
                      ? 'bg-black text-white dark:bg-white dark:text-black'
                      : 'text-[#555555] dark:text-neutral-400 hover:text-black dark:hover:text-white'
                  }`}
                >
                  {s}
                </button>
              ),
            )}
          </div>
        </div>
      </div>

      {/* Table */}
      {filteredInvoices.length === 0 ? (
        <EmptyState
          title="No invoices found"
          description="Create your first GST invoice or adjust the active search and status filters."
          actionLabel="Create New Invoice"
          onAction={openCreate}
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#111111]">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E5E5E5] dark:border-neutral-800 text-left text-[#777777] dark:text-neutral-400">
                <th className="py-3 px-4 font-medium">Invoice #</th>
                <th className="py-3 px-4 font-medium">Date</th>
                <th className="py-3 px-4 font-medium">Customer</th>
                <th className="py-3 px-4 font-medium">Supply</th>
                <th className="py-3 px-4 font-medium text-right">Taxable</th>
                <th className="py-3 px-4 font-medium text-right">GST</th>
                <th className="py-3 px-4 font-medium text-right">Grand Total</th>
                <th className="py-3 px-4 font-medium text-right">Balance</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredInvoices.map((inv) => (
                <tr
                  key={inv.id}
                  className="border-b border-[#E5E5E5] dark:border-neutral-800 last:border-b-0 hover:bg-neutral-50 dark:hover:bg-neutral-900/50"
                >
                  <td className="py-3 px-4 font-mono font-semibold whitespace-nowrap">
                    {inv.invoiceNumber}
                  </td>
                  <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap text-[#555555] dark:text-neutral-400">
                    {formatDateIN(inv.invoiceDate)}
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-medium truncate max-w-[200px]">{inv.customerName}</div>
                    <div className="text-[11px] text-[#777777]">{inv.customerState}</div>
                  </td>
                  <td className="py-3 px-4 text-[#555555] dark:text-neutral-400 whitespace-nowrap">
                    {inv.isInterState ? 'IGST' : 'CGST+SGST'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                    {formatINR(inv.taxableAmount)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                    {formatINR(inv.gstTotal)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                    {formatINR(inv.grandTotal)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                    {formatINR(inv.balanceDue)}
                  </td>
                  <td className="py-3 px-4">
                    <StatusLabel status={inv.status} />
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        title="View / PDF / Print"
                        aria-label={`View invoice ${inv.invoiceNumber}`}
                        onClick={() => onViewInvoice(inv)}
                        className="rounded p-1.5 text-[#555555] hover:bg-neutral-100 hover:text-black dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                      {inv.balanceDue > 0 && inv.status !== 'Cancelled' ? (
                        <button
                          type="button"
                          title="Record Payment"
                          aria-label={`Record payment for ${inv.invoiceNumber}`}
                          onClick={() => {
                            setPaymentTarget(inv);
                            setPayAmount(inv.balanceDue);
                          }}
                          className="rounded p-1.5 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40"
                        >
                          <IndianRupee className="h-3.5 w-3.5" />
                        </button>
                      ) : null}
                      <button
                        type="button"
                        title="Edit Invoice"
                        aria-label={`Edit invoice ${inv.invoiceNumber}`}
                        onClick={() => openEdit(inv, false)}
                        className="rounded p-1.5 text-[#555555] hover:bg-neutral-100 hover:text-black dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Duplicate Invoice"
                        aria-label={`Duplicate invoice ${inv.invoiceNumber}`}
                        onClick={() => openEdit(inv, true)}
                        className="rounded p-1.5 text-[#555555] hover:bg-neutral-100 hover:text-black dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Delete Invoice"
                        aria-label={`Delete invoice ${inv.invoiceNumber}`}
                        onClick={() => setDeleteTarget(inv)}
                        className="rounded p-1.5 text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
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

      {/* Create / Edit Invoice Modal */}
      <Modal
        open={builderOpen}
        onClose={() => setBuilderOpen(false)}
        title={editingId ? `Edit Invoice ${invoiceNumber}` : 'Create New GST Invoice'}
        subtitle={`Business State: ${workspace.business.state} · Supply Mode: ${liveTotals.isInterState ? 'Inter-State (IGST)' : 'Intra-State (CGST + SGST)'}`}
        size="2xl"
      >
        <form onSubmit={handleSubmitInvoice} className="space-y-6">
          {formError ? (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
              {formError}
            </div>
          ) : null}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Field label="Invoice Number">
              <input
                type="text"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                className={`${inputClass} font-mono`}
                required
              />
            </Field>
            <Field label="Invoice Template Type">
              <select
                value={invoiceType}
                onChange={(e) => setInvoiceType(e.target.value)}
                className={inputClass}
              >
                <option value="gst_tax">GST Tax Invoice</option>
                <option value="standard">Standard Invoice</option>
                <option value="retail">Retail Bill</option>
                <option value="proforma">Proforma Invoice</option>
              </select>
            </Field>
            <Field label="Invoice Date">
              <input
                type="date"
                value={invoiceDate}
                onChange={(e) => setInvoiceDate(e.target.value)}
                className={inputClass}
                required
              />
            </Field>
            <Field label="Due Date">
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className={inputClass}
                required
              />
            </Field>
          </div>

          {/* Customer Section */}
          <div className="border-t border-[#E5E5E5] dark:border-neutral-800 pt-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold">Customer Details</h3>
              <button
                type="button"
                onClick={() => setQuickCustOpen(true)}
                className="text-xs font-medium underline underline-offset-4 hover:opacity-75"
              >
                + Add new customer
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <Field label="Select Existing Customer">
                <select
                  value={customerId || ''}
                  onChange={(e) => selectCustomer(e.target.value)}
                  className={inputClass}
                >
                  <option value="">Walk-in / Custom Customer</option>
                  {workspace.customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.state})
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Customer Name *">
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Enter customer or company name"
                  className={inputClass}
                  required
                />
              </Field>
              <Field label="Customer State (Place of Supply)">
                <select
                  value={customerState}
                  onChange={(e) => setCustomerState(e.target.value)}
                  className={inputClass}
                >
                  {INDIAN_STATES.map((s) => (
                    <option key={s.name} value={s.name}>
                      {s.name} ({s.code})
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Customer GSTIN">
                <input
                  type="text"
                  value={customerGstin}
                  onChange={(e) => setCustomerGstin(e.target.value.toUpperCase())}
                  placeholder="27AABCA1234F1Z2"
                  className={`${inputClass} font-mono`}
                />
              </Field>
              <Field label="Mobile Number">
                <input
                  type="text"
                  value={customerMobile}
                  onChange={(e) => setCustomerMobile(e.target.value)}
                  placeholder="98XXXXXXXX"
                  className={inputClass}
                />
              </Field>
              <Field label="Email">
                <input
                  type="email"
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  placeholder="billing@company.in"
                  className={inputClass}
                />
              </Field>
              <Field label="Billing Address" className="sm:col-span-2">
                <input
                  type="text"
                  value={customerAddress}
                  onChange={(e) => setCustomerAddress(e.target.value)}
                  placeholder="Street, City, Pincode"
                  className={inputClass}
                />
              </Field>
            </div>
          </div>

          {/* Line Items */}
          <div className="border-t border-[#E5E5E5] dark:border-neutral-800 pt-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold">Line Items (Products &amp; Custom Services)</h3>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setItems((prev) => [...prev, emptyLine(workspace.settings.defaultTaxRate)])}
              >
                <Plus className="h-3.5 w-3.5" />
                Add Item
              </Button>
            </div>
            <div className="overflow-x-auto border border-[#E5E5E5] dark:border-neutral-800 rounded-md">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#E5E5E5] dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 text-left text-[#777777]">
                    <th className="p-2 font-medium min-w-[210px]">Product / Service</th>
                    <th className="p-2 font-medium w-24">HSN/SAC</th>
                    <th className="p-2 font-medium w-20">Qty</th>
                    <th className="p-2 font-medium w-20">Unit</th>
                    <th className="p-2 font-medium w-28">Rate (₹)</th>
                    <th className="p-2 font-medium w-20">Disc%</th>
                    <th className="p-2 font-medium w-20">GST%</th>
                    <th className="p-2 font-medium text-right w-28">Line Total</th>
                    <th className="p-2 w-10" />
                  </tr>
                </thead>
                <tbody>
                  {items.map((item, idx) => {
                    const calc = liveTotals.items[idx];
                    return (
                      <tr key={idx} className="border-b border-[#E5E5E5] dark:border-neutral-800 last:border-b-0 align-top">
                        <td className="p-2 space-y-1">
                          <select
                            aria-label={`Select product for row ${idx + 1}`}
                            value={item.productId || ''}
                            onChange={(e) => selectProductForLine(idx, e.target.value)}
                            className="w-full rounded border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-neutral-950 px-2 py-1 text-xs"
                          >
                            <option value="">Custom item / service…</option>
                            {workspace.products.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name} — ₹{p.sellingPrice} ({p.gstRate}% GST)
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            placeholder="Item or service name"
                            value={item.name}
                            onChange={(e) => updateLine(idx, 'name', e.target.value)}
                            className="w-full rounded border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-neutral-950 px-2 py-1 text-xs"
                            required
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="text"
                            value={item.hsnCode}
                            onChange={(e) => updateLine(idx, 'hsnCode', e.target.value)}
                            placeholder="HSN"
                            className="w-full rounded border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-neutral-950 px-2 py-1 text-xs font-mono"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            min="0.01"
                            step="any"
                            value={item.quantity}
                            onChange={(e) => updateLine(idx, 'quantity', Number(e.target.value))}
                            className="w-full rounded border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-neutral-950 px-2 py-1 text-xs font-mono tabular-nums"
                          />
                        </td>
                        <td className="p-2">
                          <select
                            value={item.unit}
                            onChange={(e) => updateLine(idx, 'unit', e.target.value)}
                            className="w-full rounded border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-neutral-950 px-1.5 py-1 text-xs"
                          >
                            {UNITS.map((u) => (
                              <option key={u} value={u}>{u}</option>
                            ))}
                          </select>
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={item.unitPrice}
                            onChange={(e) => updateLine(idx, 'unitPrice', Number(e.target.value))}
                            className="w-full rounded border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-neutral-950 px-2 py-1 text-xs font-mono tabular-nums"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="any"
                            value={item.discountPercent}
                            onChange={(e) => updateLine(idx, 'discountPercent', Number(e.target.value))}
                            className="w-full rounded border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-neutral-950 px-2 py-1 text-xs font-mono tabular-nums"
                          />
                        </td>
                        <td className="p-2">
                          <select
                            value={item.gstRate}
                            onChange={(e) => updateLine(idx, 'gstRate', Number(e.target.value))}
                            className="w-full rounded border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-neutral-950 px-1.5 py-1 text-xs font-mono"
                          >
                            {GST_RATES.map((r) => (
                              <option key={r} value={r}>{r}%</option>
                            ))}
                          </select>
                        </td>
                        <td className="p-2 text-right font-mono font-medium tabular-nums pt-3 whitespace-nowrap">
                          {formatINR(calc?.lineTotal || 0)}
                        </td>
                        <td className="p-2 pt-2.5 text-center">
                          {items.length > 1 ? (
                            <button
                              type="button"
                              aria-label={`Remove row ${idx + 1}`}
                              onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                              className="text-[#777777] hover:text-red-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Summary & Additional Charges */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 border-t border-[#E5E5E5] dark:border-neutral-800 pt-4">
            <div className="lg:col-span-7 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Field label="Shipping Charges (₹)">
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={shippingCharges}
                    onChange={(e) => setShippingCharges(Number(e.target.value))}
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                </Field>
                <Field label="Additional Charges (₹)">
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={additionalCharges}
                    onChange={(e) => setAdditionalCharges(Number(e.target.value))}
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                </Field>
                <Field label="Initial Status">
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as InvoiceStatus)}
                    className={inputClass}
                  >
                    <option value="Unpaid">Unpaid</option>
                    <option value="Draft">Draft (No Stock Deduction)</option>
                    <option value="Cancelled">Cancelled</option>
                  </select>
                </Field>
              </div>
              <Field label="Invoice Notes">
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional customer note"
                  className={inputClass}
                />
              </Field>
              <div className="text-xs text-[#555555] dark:text-neutral-400">
                <span className="font-semibold text-black dark:text-white">Amount in Words: </span>
                {liveTotals.amountInWords}
              </div>
            </div>

            <div className="lg:col-span-5 space-y-2 text-xs rounded-md bg-neutral-50 dark:bg-neutral-950 border border-[#E5E5E5] dark:border-neutral-800 p-4">
              <div className="flex justify-between">
                <span className="text-[#777777]">Subtotal</span>
                <span className="font-mono tabular-nums">{formatINR(liveTotals.subtotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#777777]">Discount</span>
                <span className="font-mono tabular-nums">− {formatINR(liveTotals.discountTotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#777777]">Taxable Amount</span>
                <span className="font-mono tabular-nums">{formatINR(liveTotals.taxableAmount)}</span>
              </div>
              {liveTotals.isInterState ? (
                <div className="flex justify-between">
                  <span className="text-[#777777]">IGST (Inter-State)</span>
                  <span className="font-mono tabular-nums">{formatINR(liveTotals.igstTotal)}</span>
                </div>
              ) : (
                <>
                  <div className="flex justify-between">
                    <span className="text-[#777777]">CGST (Intra-State)</span>
                    <span className="font-mono tabular-nums">{formatINR(liveTotals.cgstTotal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#777777]">SGST (Intra-State)</span>
                    <span className="font-mono tabular-nums">{formatINR(liveTotals.sgstTotal)}</span>
                  </div>
                </>
              )}
              <div className="flex justify-between">
                <span className="text-[#777777]">Round Off</span>
                <span className="font-mono tabular-nums">{formatINR(liveTotals.roundOff)}</span>
              </div>
              <div className="flex justify-between border-t border-black dark:border-white pt-2.5 mt-2 text-base font-bold">
                <span>Grand Total</span>
                <span className="font-mono tabular-nums">{formatINR(liveTotals.grandTotal)}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[#E5E5E5] dark:border-neutral-800 pt-4">
            <Button type="button" variant="outline" onClick={() => setBuilderOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving…' : editingId ? 'Update Invoice' : 'Save Invoice'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Quick Add Customer Modal */}
      <Modal open={quickCustOpen} onClose={() => setQuickCustOpen(false)} title="Quick Add Customer" size="md">
        <form onSubmit={handleQuickCustomer} className="space-y-4">
          <Field label="Customer Name *">
            <input type="text" value={qcName} onChange={(e) => setQcName(e.target.value)} className={inputClass} required />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Mobile">
              <input type="text" value={qcMobile} onChange={(e) => setQcMobile(e.target.value)} className={inputClass} />
            </Field>
            <Field label="State">
              <select value={qcState} onChange={(e) => setQcState(e.target.value)} className={inputClass}>
                {INDIAN_STATES.map((s) => (
                  <option key={s.name} value={s.name}>{s.name}</option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="GSTIN (Optional)">
            <input type="text" value={qcGstin} onChange={(e) => setQcGstin(e.target.value)} className={`${inputClass} font-mono`} />
          </Field>
          <Field label="Email">
            <input type="email" value={qcEmail} onChange={(e) => setQcEmail(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Billing Address">
            <input type="text" value={qcAddress} onChange={(e) => setQcAddress(e.target.value)} className={inputClass} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setQuickCustOpen(false)}>Cancel</Button>
            <Button type="submit">Add Customer</Button>
          </div>
        </form>
      </Modal>

      {/* Record Payment Modal */}
      <Modal
        open={Boolean(paymentTarget)}
        onClose={() => setPaymentTarget(null)}
        title={`Record Payment · ${paymentTarget?.invoiceNumber || ''}`}
        subtitle={paymentTarget ? `Customer: ${paymentTarget.customerName} · Balance Due: ${formatINR(paymentTarget.balanceDue)}` : ''}
        size="md"
      >
        <form onSubmit={handlePaySubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Amount (₹) *">
              <input
                type="number"
                min="0.01"
                step="any"
                max={paymentTarget?.balanceDue}
                value={payAmount}
                onChange={(e) => setPayAmount(Number(e.target.value))}
                className={`${inputClass} font-mono tabular-nums`}
                required
              />
            </Field>
            <Field label="Payment Method">
              <select value={payMethod} onChange={(e) => setPayMethod(e.target.value as PaymentMethod)} className={inputClass}>
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Payment Date">
              <input type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} className={inputClass} required />
            </Field>
            <Field label="Reference / UTR #">
              <input type="text" value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="UPI / NEFT Ref" className={inputClass} />
            </Field>
          </div>
          <Field label="Notes">
            <input type="text" value={payNotes} onChange={(e) => setPayNotes(e.target.value)} placeholder="Partial or full settlement" className={inputClass} />
          </Field>
          <p className="text-[11px] text-[#777777]">
            Invoice status automatically updates to Paid only when recorded payments cover the full grand total.
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setPaymentTarget(null)}>Cancel</Button>
            <Button type="submit">Save Payment</Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete ${deleteTarget?.invoiceNumber || 'Invoice'}?`}
        message="Deleting this invoice removes it permanently and restores deducted product stock."
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await onDeleteInvoice(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
};
