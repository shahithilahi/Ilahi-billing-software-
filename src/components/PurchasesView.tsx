import React, { useMemo, useState } from 'react';
import { IndianRupee, Plus, Trash2 } from 'lucide-react';
import type {
  PaymentMethod,
  PurchaseItemInput,
  Supplier,
  WorkspaceData,
} from '../types/billing.ts';
import {
  formatDateIN,
  formatINR,
  GST_RATES,
  INDIAN_STATES,
  PAYMENT_METHODS,
  round2,
  UNITS,
} from '../utils/gst.ts';
import { Button, EmptyState, Field, inputClass, Modal, StatusLabel } from './ui.tsx';

interface PurchasesViewProps {
  workspace: WorkspaceData;
  onSaveSupplier: (payload: Omit<Supplier, 'id' | 'businessId' | 'createdAt'> & { id?: number }) => Promise<void>;
  onDeleteSupplier: (id: number) => Promise<void>;
  onCreatePurchase: (payload: {
    supplierId: number | null;
    supplierName: string;
    supplierGstin: string;
    supplierState: string;
    purchaseType: 'bill' | 'order' | 'return';
    purchaseDate: string;
    dueDate: string;
    notes: string;
    items: PurchaseItemInput[];
  }) => Promise<void>;
  onDeletePurchase: (id: number) => Promise<void>;
  onPaySupplier: (payload: {
    purchaseId: number;
    supplierId: number | null;
    partyName: string;
    amount: number;
    method: PaymentMethod;
    paymentDate: string;
    referenceNo: string;
  }) => Promise<void>;
}

export const PurchasesView: React.FC<PurchasesViewProps> = ({
  workspace,
  onSaveSupplier,
  onDeleteSupplier,
  onCreatePurchase,
  onDeletePurchase,
  onPaySupplier,
}) => {
  const [tab, setTab] = useState<'purchases' | 'suppliers'>('purchases');
  const [purModal, setPurModal] = useState(false);
  const [suppModal, setSuppModal] = useState(false);
  const [payModal, setPayModal] = useState<{ id: number; supplierId: number | null; name: string; due: number } | null>(null);
  const today = new Date().toISOString().slice(0, 10);

  // Purchase form
  const [pSuppId, setPSuppId] = useState<string>('');
  const [pSuppName, setPSuppName] = useState('');
  const [pSuppState, setPSuppState] = useState(workspace.business.state);
  const [pType, setPType] = useState<'bill' | 'order' | 'return'>('bill');
  const [pDate, setPDate] = useState(today);
  const [pProdId, setPProdId] = useState<string>('');
  const [pItemName, setPItemName] = useState('');
  const [pQty, setPQty] = useState(1);
  const [pUnit, setPUnit] = useState('PCS');
  const [pPrice, setPPrice] = useState(0);
  const [pGst, setPGst] = useState(18);
  const [pNotes, setPNotes] = useState('');

  // Supplier form
  const [sName, setSName] = useState('');
  const [sContact, setSContact] = useState('');
  const [sMobile, setSMobile] = useState('');
  const [sEmail, setSEmail] = useState('');
  const [sGstin, setSGstin] = useState('');
  const [sState, setSState] = useState(workspace.business.state);
  const [sAddress, setSAddress] = useState('');
  const [sOpening, setSOpening] = useState(0);

  // Pay modal
  const [payAmt, setPayAmt] = useState(0);
  const [payMethod, setPayMethod] = useState<PaymentMethod>('Bank Transfer');
  const [payRef, setPayRef] = useState('');

  const suppliersWithBal = useMemo(() => {
    return workspace.suppliers.map((s) => {
      const dues = round2(
        s.openingBalance +
          workspace.purchases
            .filter((p) => p.supplierId === s.id || p.supplierName === s.name)
            .reduce((sum, p) => sum + p.balanceDue, 0),
      );
      return { ...s, outstanding: dues };
    });
  }, [workspace.suppliers, workspace.purchases]);

  const handleSavePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pSuppName.trim() || !pItemName.trim()) return;
    await onCreatePurchase({
      supplierId: pSuppId ? Number(pSuppId) : null,
      supplierName: pSuppName.trim(),
      supplierGstin: workspace.suppliers.find((s) => s.id === Number(pSuppId))?.gstin || '',
      supplierState: pSuppState,
      purchaseType: pType,
      purchaseDate: pDate,
      dueDate: pDate,
      notes: pNotes,
      items: [
        {
          productId: pProdId ? Number(pProdId) : null,
          name: pItemName.trim(),
          hsnCode: workspace.products.find((p) => p.id === Number(pProdId))?.hsnCode || '',
          quantity: pQty,
          unit: pUnit,
          unitPrice: pPrice,
          gstRate: pGst,
        },
      ],
    });
    setPurModal(false);
    setPItemName('');
    setPPrice(0);
  };

  const handleSaveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sName.trim()) return;
    await onSaveSupplier({
      name: sName.trim(),
      contactPerson: sContact.trim(),
      mobile: sMobile.trim(),
      email: sEmail.trim(),
      address: sAddress.trim(),
      gstin: sGstin.trim().toUpperCase(),
      state: sState,
      openingBalance: sOpening,
    });
    setSuppModal(false);
    setSName('');
    setSContact('');
    setSMobile('');
    setSEmail('');
    setSGstin('');
    setSAddress('');
    setSOpening(0);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Purchases &amp; Suppliers</h1>
          <p className="mt-1 text-xs text-[#777777] dark:text-neutral-400">
            Record purchase bills, orders, returns, and supplier settlements with automatic inventory updates.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 rounded-md border border-[#E5E5E5] dark:border-neutral-800 p-0.5">
            <button
              type="button"
              onClick={() => setTab('purchases')}
              className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap ${tab === 'purchases' ? 'bg-black text-white dark:bg-white dark:text-black' : 'text-[#555555] dark:text-neutral-400'}`}
            >
              Purchases ({workspace.purchases.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('suppliers')}
              className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap ${tab === 'suppliers' ? 'bg-black text-white dark:bg-white dark:text-black' : 'text-[#555555] dark:text-neutral-400'}`}
            >
              Suppliers ({workspace.suppliers.length})
            </button>
          </div>
          <Button size="sm" onClick={() => (tab === 'purchases' ? setPurModal(true) : setSuppModal(true))}>
            <Plus className="h-3.5 w-3.5" />
            {tab === 'purchases' ? 'Record Purchase' : 'Add Supplier'}
          </Button>
        </div>
      </div>

      {tab === 'purchases' ? (
        workspace.purchases.length === 0 ? (
          <EmptyState
            title="No purchase records yet"
            description="Record supplier purchase bills to automatically increase product stock levels."
            actionLabel="Record Purchase"
            onAction={() => setPurModal(true)}
          />
        ) : (
          <div className="overflow-x-auto rounded-lg border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#111111]">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#E5E5E5] dark:border-neutral-800 text-left text-[#777777]">
                  <th className="py-3 px-4 font-medium">Purchase #</th>
                  <th className="py-3 px-4 font-medium">Type</th>
                  <th className="py-3 px-4 font-medium">Date</th>
                  <th className="py-3 px-4 font-medium">Supplier</th>
                  <th className="py-3 px-4 font-medium text-right">Total</th>
                  <th className="py-3 px-4 font-medium text-right">Balance</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {workspace.purchases.map((p) => (
                  <tr key={p.id} className="border-b border-[#E5E5E5] dark:border-neutral-800 last:border-b-0">
                    <td className="py-3 px-4 font-mono font-semibold">{p.purchaseNumber}</td>
                    <td className="py-3 px-4 capitalize text-[#555555] dark:text-neutral-400">{p.purchaseType}</td>
                    <td className="py-3 px-4 font-mono">{formatDateIN(p.purchaseDate)}</td>
                    <td className="py-3 px-4 font-medium">{p.supplierName}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{formatINR(p.grandTotal)}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{formatINR(p.balanceDue)}</td>
                    <td className="py-3 px-4"><StatusLabel status={p.status} /></td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        {p.balanceDue > 0 && p.purchaseType === 'bill' ? (
                          <button
                            type="button"
                            aria-label={`Pay supplier for ${p.purchaseNumber}`}
                            onClick={() => {
                              setPayModal({ id: p.id, supplierId: p.supplierId, name: p.supplierName, due: p.balanceDue });
                              setPayAmt(p.balanceDue);
                            }}
                            className="rounded p-1.5 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400"
                          >
                            <IndianRupee className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                        <button
                          type="button"
                          aria-label={`Delete purchase ${p.purchaseNumber}`}
                          onClick={() => onDeletePurchase(p.id)}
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
      ) : suppliersWithBal.length === 0 ? (
        <EmptyState title="No suppliers yet" description="Add suppliers to track purchase bills and payables." actionLabel="Add Supplier" onAction={() => setSuppModal(true)} />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#111111]">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E5E5E5] dark:border-neutral-800 text-left text-[#777777]">
                <th className="py-3 px-4 font-medium">Supplier</th>
                <th className="py-3 px-4 font-medium">Contact</th>
                <th className="py-3 px-4 font-medium">GSTIN / State</th>
                <th className="py-3 px-4 font-medium text-right">Outstanding</th>
                <th className="py-3 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {suppliersWithBal.map((s) => (
                <tr key={s.id} className="border-b border-[#E5E5E5] dark:border-neutral-800 last:border-b-0">
                  <td className="py-3 px-4">
                    <div className="font-semibold">{s.name}</div>
                    <div className="text-[11px] text-[#777777]">{s.contactPerson}</div>
                  </td>
                  <td className="py-3 px-4 font-mono">{s.mobile || '—'}</td>
                  <td className="py-3 px-4">
                    <div className="font-mono">{s.gstin || '—'}</div>
                    <div className="text-[11px] text-[#777777]">{s.state}</div>
                  </td>
                  <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums">{formatINR(s.outstanding)}</td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      aria-label={`Delete supplier ${s.name}`}
                      onClick={() => onDeleteSupplier(s.id)}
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

      {/* Purchase Modal */}
      <Modal open={purModal} onClose={() => setPurModal(false)} title="Record Purchase / Order / Return" size="lg">
        <form onSubmit={handleSavePurchase} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label="Type">
              <select value={pType} onChange={(e) => setPType(e.target.value as 'bill' | 'order' | 'return')} className={inputClass}>
                <option value="bill">Purchase Bill (+Stock)</option>
                <option value="order">Purchase Order</option>
                <option value="return">Purchase Return (−Stock)</option>
              </select>
            </Field>
            <Field label="Date">
              <input type="date" value={pDate} onChange={(e) => setPDate(e.target.value)} className={inputClass} />
            </Field>
            <Field label="Select Supplier">
              <select
                value={pSuppId}
                onChange={(e) => {
                  setPSuppId(e.target.value);
                  const s = workspace.suppliers.find((x) => x.id === Number(e.target.value));
                  if (s) {
                    setPSuppName(s.name);
                    setPSuppState(s.state);
                  }
                }}
                className={inputClass}
              >
                <option value="">Custom Supplier</option>
                {workspace.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Supplier Name *">
              <input type="text" value={pSuppName} onChange={(e) => setPSuppName(e.target.value)} className={inputClass} required />
            </Field>
            <Field label="Supplier State">
              <select value={pSuppState} onChange={(e) => setPSuppState(e.target.value)} className={inputClass}>
                {INDIAN_STATES.map((s) => <option key={s.name} value={s.name}>{s.name}</option>)}
              </select>
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 border-t border-[#E5E5E5] dark:border-neutral-800 pt-3">
            <Field label="Link Product (Auto-Updates Stock)">
              <select
                value={pProdId}
                onChange={(e) => {
                  setPProdId(e.target.value);
                  const p = workspace.products.find((x) => x.id === Number(e.target.value));
                  if (p) {
                    setPItemName(p.name);
                    setPPrice(p.purchasePrice);
                    setPUnit(p.unit);
                    setPGst(p.gstRate);
                  }
                }}
                className={inputClass}
              >
                <option value="">Custom item…</option>
                {workspace.products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </Field>
            <Field label="Item Name *">
              <input type="text" value={pItemName} onChange={(e) => setPItemName(e.target.value)} className={inputClass} required />
            </Field>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Field label="Quantity">
              <input type="number" min="0.01" step="any" value={pQty} onChange={(e) => setPQty(Number(e.target.value))} className={`${inputClass} font-mono`} />
            </Field>
            <Field label="Unit">
              <select value={pUnit} onChange={(e) => setPUnit(e.target.value)} className={inputClass}>
                {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
            </Field>
            <Field label="Unit Cost (₹)">
              <input type="number" min="0" step="any" value={pPrice} onChange={(e) => setPPrice(Number(e.target.value))} className={`${inputClass} font-mono`} />
            </Field>
            <Field label="GST %">
              <select value={pGst} onChange={(e) => setPGst(Number(e.target.value))} className={inputClass}>
                {GST_RATES.map((r) => <option key={r} value={r}>{r}%</option>)}
              </select>
            </Field>
          </div>
          <Field label="Notes">
            <input type="text" value={pNotes} onChange={(e) => setPNotes(e.target.value)} className={inputClass} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setPurModal(false)}>Cancel</Button>
            <Button type="submit">Save Purchase</Button>
          </div>
        </form>
      </Modal>

      {/* Supplier Modal */}
      <Modal open={suppModal} onClose={() => setSuppModal(false)} title="Add Supplier" size="md">
        <form onSubmit={handleSaveSupplier} className="space-y-4">
          <Field label="Supplier Name *"><input type="text" value={sName} onChange={(e) => setSName(e.target.value)} className={inputClass} required /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Contact Person"><input type="text" value={sContact} onChange={(e) => setSContact(e.target.value)} className={inputClass} /></Field>
            <Field label="Mobile"><input type="text" value={sMobile} onChange={(e) => setSMobile(e.target.value)} className={inputClass} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="GSTIN"><input type="text" value={sGstin} onChange={(e) => setSGstin(e.target.value)} className={`${inputClass} font-mono`} /></Field>
            <Field label="State">
              <select value={sState} onChange={(e) => setSState(e.target.value)} className={inputClass}>
                {INDIAN_STATES.map((s) => <option key={s.name} value={s.name}>{s.name}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Email"><input type="email" value={sEmail} onChange={(e) => setSEmail(e.target.value)} className={inputClass} /></Field>
          <Field label="Address"><input type="text" value={sAddress} onChange={(e) => setSAddress(e.target.value)} className={inputClass} /></Field>
          <Field label="Opening Balance (₹)"><input type="number" step="any" value={sOpening} onChange={(e) => setSOpening(Number(e.target.value))} className={`${inputClass} font-mono`} /></Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setSuppModal(false)}>Cancel</Button>
            <Button type="submit">Save Supplier</Button>
          </div>
        </form>
      </Modal>

      {/* Pay Supplier Modal */}
      <Modal open={Boolean(payModal)} onClose={() => setPayModal(null)} title={`Pay Supplier · ${payModal?.name || ''}`} size="md">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!payModal || payAmt <= 0) return;
            await onPaySupplier({
              purchaseId: payModal.id,
              supplierId: payModal.supplierId,
              partyName: payModal.name,
              amount: payAmt,
              method: payMethod,
              paymentDate: today,
              referenceNo: payRef,
            });
            setPayModal(null);
            setPayRef('');
          }}
          className="space-y-4"
        >
          <Field label="Amount (₹)">
            <input type="number" min="0.01" max={payModal?.due} step="any" value={payAmt} onChange={(e) => setPayAmt(Number(e.target.value))} className={`${inputClass} font-mono`} required />
          </Field>
          <Field label="Payment Method">
            <select value={payMethod} onChange={(e) => setPayMethod(e.target.value as PaymentMethod)} className={inputClass}>
              {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </Field>
          <Field label="Reference #"><input type="text" value={payRef} onChange={(e) => setPayRef(e.target.value)} className={inputClass} /></Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setPayModal(null)}>Cancel</Button>
            <Button type="submit">Record Payout</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
