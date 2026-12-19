import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Download,
  Pencil,
  Plus,
  ScanBarcode,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type { Product, WorkspaceData } from '../types/billing.ts';
import {
  downloadCsv,
  formatDateIN,
  formatINR,
  GST_RATES,
  round2,
  UNITS,
} from '../utils/gst.ts';
import { Button, ConfirmDialog, EmptyState, Field, inputClass, Modal, StatusLabel } from './ui.tsx';

interface ProductsViewProps {
  workspace: WorkspaceData;
  onSaveProduct: (payload: Omit<Product, 'id' | 'businessId' | 'createdAt'> & { id?: number }) => Promise<void>;
  onDeleteProduct: (id: number) => Promise<void>;
  onAdjustStock: (productId: number, quantityChange: number, movementType: string, note: string) => Promise<void>;
  onBulkImport: (rows: Partial<Product>[]) => Promise<void>;
}

const emptyProduct = {
  categoryId: null as number | null,
  name: '',
  productCode: '',
  sku: '',
  barcode: '',
  categoryName: 'General',
  hsnCode: '',
  itemType: 'product' as 'product' | 'service',
  description: '',
  purchasePrice: 0,
  sellingPrice: 0,
  gstRate: 18,
  unit: 'PCS',
  openingStock: 0,
  currentStock: 0,
  minStockLevel: 5,
};

export const ProductsView: React.FC<ProductsViewProps> = ({
  workspace,
  onSaveProduct,
  onDeleteProduct,
  onAdjustStock,
  onBulkImport,
}) => {
  const [tab, setTab] = useState<'catalog' | 'low_stock' | 'movements' | 'profit'>('catalog');
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | undefined>();
  const [form, setForm] = useState(emptyProduct);
  const [adjustTarget, setAdjustTarget] = useState<Product | null>(null);
  const [adjQty, setAdjQty] = useState(1);
  const [adjDir, setAdjDir] = useState<'in' | 'out'>('in');
  const [adjNote, setAdjNote] = useState('Physical stock verification');
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanInput, setScanInput] = useState('');
  const [scanMsg, setScanMsg] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const categories = useMemo(() => {
    const set = new Set<string>(['General']);
    for (const c of workspace.categories) set.add(c.name);
    for (const p of workspace.products) if (p.categoryName) set.add(p.categoryName);
    return Array.from(set);
  }, [workspace.categories, workspace.products]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workspace.products.filter((p) => {
      if (tab === 'low_stock' && !(p.itemType === 'product' && p.currentStock <= p.minStockLevel)) {
        return false;
      }
      if (catFilter !== 'All' && p.categoryName !== catFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.hsnCode.toLowerCase().includes(q)
      );
    });
  }, [workspace.products, tab, catFilter, search]);

  const productProfitRows = useMemo(() => {
    const map = new Map<number, { product: Product; qtySold: number; revenue: number; cost: number; profit: number }>();
    for (const p of workspace.products) {
      map.set(p.id, { product: p, qtySold: 0, revenue: 0, cost: 0, profit: 0 });
    }
    for (const inv of workspace.invoices) {
      if (inv.status === 'Cancelled' || inv.status === 'Draft') continue;
      for (const it of inv.items) {
        if (!it.productId || !map.has(it.productId)) continue;
        const row = map.get(it.productId)!;
        row.qtySold = round2(row.qtySold + it.quantity);
        row.revenue = round2(row.revenue + it.taxableAmount);
        row.cost = round2(row.cost + it.quantity * row.product.purchasePrice);
        row.profit = round2(row.revenue - row.cost);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.profit - a.profit);
  }, [workspace.products, workspace.invoices]);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  const openScanner = async () => {
    setScannerOpen(true);
    setScanMsg('');
    try {
      if (navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
        setScanMsg('Camera active. Enter or scan a barcode below to locate stock instantly.');
      } else {
        setScanMsg('Camera not available in this browser. Type or scan with a USB/Bluetooth barcode reader.');
      }
    } catch {
      setScanMsg('Camera permission denied. Use a USB barcode scanner or type the barcode number manually.');
    }
  };

  const closeScanner = () => {
    stopCamera();
    setScannerOpen(false);
  };

  const handleBarcodeLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const code = scanInput.trim();
    if (!code) return;
    const match = workspace.products.find((p) => p.barcode === code || p.sku.toLowerCase() === code.toLowerCase());
    if (match) {
      setSearch(match.barcode || match.name);
      closeScanner();
      setScanInput('');
    } else {
      setScanMsg(`No product found matching barcode "${code}".`);
    }
  };

  const handleCsvUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const text = String(reader.result || '');
      const lines = text.split(/\r?\n/).filter(Boolean);
      if (lines.length < 2) return;
      const rows = lines.slice(1).map((line) => {
        const cols = line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
        return {
          name: cols[0] || '',
          sku: cols[1] || '',
          barcode: cols[2] || '',
          hsnCode: cols[3] || '',
          categoryName: cols[4] || 'General',
          purchasePrice: Number(cols[5]) || 0,
          sellingPrice: Number(cols[6]) || 0,
          gstRate: Number(cols[7]) || 18,
          unit: cols[8] || 'PCS',
          openingStock: Number(cols[9]) || 0,
          currentStock: Number(cols[9]) || 0,
          minStockLevel: Number(cols[10]) || 5,
        };
      });
      await onBulkImport(rows);
      if (fileRef.current) fileRef.current.value = '';
    };
    reader.readAsText(file);
  };

  const exportCsv = () => {
    downloadCsv(
      'ilahi-products',
      ['Name', 'SKU', 'Barcode', 'HSN', 'Category', 'Purchase Price', 'Selling Price', 'GST%', 'Unit', 'Current Stock', 'Min Stock'],
      workspace.products.map((p) => [
        p.name,
        p.sku,
        p.barcode,
        p.hsnCode,
        p.categoryName,
        p.purchasePrice,
        p.sellingPrice,
        p.gstRate,
        p.unit,
        p.currentStock,
        p.minStockLevel,
      ]),
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    await onSaveProduct({
      id: editingId,
      ...form,
      currentStock: editingId ? form.currentStock : form.openingStock,
    });
    setModalOpen(false);
  };

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget || adjQty <= 0) return;
    const delta = adjDir === 'in' ? adjQty : -adjQty;
    await onAdjustStock(adjustTarget.id, delta, adjDir === 'in' ? 'adjustment' : 'return_out', adjNote);
    setAdjustTarget(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Products &amp; Inventory</h1>
          <p className="mt-1 text-xs text-[#777777] dark:text-neutral-400">
            Track SKUs, HSN codes, GST slabs, barcodes, stock levels, adjustments, and product-wise margins.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={openScanner}>
            <ScanBarcode className="h-3.5 w-3.5" />
            Scan Barcode
          </Button>
          <input ref={fileRef} type="file" accept=".csv" className="hidden" onChange={handleCsvUpload} />
          <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
            <Upload className="h-3.5 w-3.5" />
            Import CSV
          </Button>
          <Button variant="outline" size="sm" onClick={exportCsv}>
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setEditingId(undefined);
              setForm(emptyProduct);
              setModalOpen(true);
            }}
          >
            <Plus className="h-3.5 w-3.5" />
            Add Product
          </Button>
        </div>
      </div>

      {/* Tabs & Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-md border border-[#E5E5E5] dark:border-neutral-800 p-0.5 w-fit">
          {[
            { key: 'catalog', label: `Catalog (${workspace.products.length})` },
            {
              key: 'low_stock',
              label: `Low Stock (${workspace.products.filter((p) => p.itemType === 'product' && p.currentStock <= p.minStockLevel).length})`,
            },
            { key: 'movements', label: 'Stock History' },
            { key: 'profit', label: 'Product Profit' },
          ].map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key as typeof tab)}
              className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap ${
                tab === t.key
                  ? 'bg-black text-white dark:bg-white dark:text-black'
                  : 'text-[#555555] dark:text-neutral-400'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {(tab === 'catalog' || tab === 'low_stock') && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-64">
              <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#777777]" />
              <input
                type="search"
                aria-label="Search products"
                placeholder="Name, SKU, barcode, HSN…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className={`${inputClass} pl-9`}
              />
            </div>
            <select
              aria-label="Filter category"
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="rounded-md border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-neutral-950 px-3 py-2 text-xs"
            >
              <option value="All">All Categories</option>
              {categories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
        )}
      </div>

      {/* Content */}
      {tab === 'movements' ? (
        <div className="overflow-x-auto rounded-lg border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#111111]">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E5E5E5] dark:border-neutral-800 text-left text-[#777777]">
                <th className="py-3 px-4 font-medium">Date</th>
                <th className="py-3 px-4 font-medium">Product</th>
                <th className="py-3 px-4 font-medium">Movement</th>
                <th className="py-3 px-4 font-medium text-right">Change</th>
                <th className="py-3 px-4 font-medium text-right">Balance After</th>
                <th className="py-3 px-4 font-medium">Note</th>
              </tr>
            </thead>
            <tbody>
              {workspace.stockMovements.length === 0 ? (
                <tr><td colSpan={6} className="py-8 text-center text-[#777777]">No stock movements yet</td></tr>
              ) : (
                workspace.stockMovements.map((m) => (
                  <tr key={m.id} className="border-b border-[#E5E5E5] dark:border-neutral-800 last:border-b-0">
                    <td className="py-2.5 px-4 font-mono">{formatDateIN(m.createdAt)}</td>
                    <td className="py-2.5 px-4 font-medium">{m.productName}</td>
                    <td className="py-2.5 px-4 capitalize text-[#555555] dark:text-neutral-400">{m.movementType.replace('_', ' ')}</td>
                    <td className={`py-2.5 px-4 text-right font-mono tabular-nums font-semibold ${m.quantityChange >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>
                      {m.quantityChange >= 0 ? `+${m.quantityChange}` : m.quantityChange}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{m.balanceAfter}</td>
                    <td className="py-2.5 px-4 text-[#777777]">{m.note}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : tab === 'profit' ? (
        <div className="overflow-x-auto rounded-lg border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#111111]">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E5E5E5] dark:border-neutral-800 text-left text-[#777777]">
                <th className="py-3 px-4 font-medium">Product</th>
                <th className="py-3 px-4 font-medium text-right">Qty Sold</th>
                <th className="py-3 px-4 font-medium text-right">Revenue (Taxable)</th>
                <th className="py-3 px-4 font-medium text-right">Est. Cost</th>
                <th className="py-3 px-4 font-medium text-right">Gross Profit</th>
              </tr>
            </thead>
            <tbody>
              {productProfitRows.map((r) => (
                <tr key={r.product.id} className="border-b border-[#E5E5E5] dark:border-neutral-800 last:border-b-0">
                  <td className="py-3 px-4 font-medium">{r.product.name}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">{r.qtySold} {r.product.unit}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">{formatINR(r.revenue)}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">{formatINR(r.cost)}</td>
                  <td className={`py-3 px-4 text-right font-mono font-semibold tabular-nums ${r.profit >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>
                    {formatINR(r.profit)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No products found"
          description={tab === 'low_stock' ? 'All products are well stocked.' : 'Add products or services to speed up billing.'}
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#111111]">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E5E5E5] dark:border-neutral-800 text-left text-[#777777]">
                <th className="py-3 px-4 font-medium">Product / Service</th>
                <th className="py-3 px-4 font-medium">SKU / HSN</th>
                <th className="py-3 px-4 font-medium">Category</th>
                <th className="py-3 px-4 font-medium text-right">Purchase</th>
                <th className="py-3 px-4 font-medium text-right">Selling</th>
                <th className="py-3 px-4 font-medium text-right">GST</th>
                <th className="py-3 px-4 font-medium text-right">Stock</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => {
                const status =
                  p.itemType === 'service'
                    ? 'Active'
                    : p.currentStock <= 0
                      ? 'Out of Stock'
                      : p.currentStock <= p.minStockLevel
                        ? 'Low Stock'
                        : 'Active';
                return (
                  <tr key={p.id} className="border-b border-[#E5E5E5] dark:border-neutral-800 last:border-b-0 hover:bg-neutral-50 dark:hover:bg-neutral-900/50">
                    <td className="py-3 px-4">
                      <div className="font-semibold">{p.name}</div>
                      {p.barcode ? <div className="text-[11px] font-mono text-[#777777]">{p.barcode}</div> : null}
                    </td>
                    <td className="py-3 px-4 font-mono">
                      <div>{p.sku || '—'}</div>
                      <div className="text-[11px] text-[#777777]">HSN {p.hsnCode || '—'}</div>
                    </td>
                    <td className="py-3 px-4 text-[#555555] dark:text-neutral-400">{p.categoryName}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{formatINR(p.purchasePrice)}</td>
                    <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums">{formatINR(p.sellingPrice)}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{p.gstRate}%</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {p.itemType === 'service' ? 'Service' : `${p.currentStock} ${p.unit}`}
                    </td>
                    <td className="py-3 px-4"><StatusLabel status={status} /></td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        {p.itemType === 'product' ? (
                          <button
                            type="button"
                            title="Adjust Stock"
                            aria-label={`Adjust stock for ${p.name}`}
                            onClick={() => {
                              setAdjustTarget(p);
                              setAdjQty(1);
                            }}
                            className="rounded p-1.5 text-[#555555] hover:bg-neutral-100 hover:text-black dark:text-neutral-400 dark:hover:bg-neutral-800"
                          >
                            <ArrowLeftRight className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                        <button
                          type="button"
                          aria-label={`Edit ${p.name}`}
                          onClick={() => {
                            setEditingId(p.id);
                            setForm({
                              categoryId: p.categoryId,
                              name: p.name,
                              productCode: p.productCode,
                              sku: p.sku,
                              barcode: p.barcode,
                              categoryName: p.categoryName,
                              hsnCode: p.hsnCode,
                              itemType: p.itemType,
                              description: p.description,
                              purchasePrice: p.purchasePrice,
                              sellingPrice: p.sellingPrice,
                              gstRate: p.gstRate,
                              unit: p.unit,
                              openingStock: p.openingStock,
                              currentStock: p.currentStock,
                              minStockLevel: p.minStockLevel,
                            });
                            setModalOpen(true);
                          }}
                          className="rounded p-1.5 text-[#555555] hover:bg-neutral-100 hover:text-black dark:text-neutral-400 dark:hover:bg-neutral-800"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${p.name}`}
                          onClick={() => setDeleteTarget(p)}
                          className="rounded p-1.5 text-red-700 hover:bg-red-50 dark:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Product Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editingId ? 'Edit Product' : 'Add Product / Service'} size="lg">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Name *">
              <input type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputClass} required />
            </Field>
            <Field label="Type">
              <select value={form.itemType} onChange={(e) => setForm({ ...form, itemType: e.target.value as 'product' | 'service' })} className={inputClass}>
                <option value="product">Physical Product (Stock Tracked)</option>
                <option value="service">Service</option>
              </select>
            </Field>
            <Field label="Category">
              <input type="text" list="cat-list" value={form.categoryName} onChange={(e) => setForm({ ...form, categoryName: e.target.value })} className={inputClass} />
              <datalist id="cat-list">
                {categories.map((c) => <option key={c} value={c} />)}
              </datalist>
            </Field>
            <Field label="HSN / SAC Code">
              <input type="text" value={form.hsnCode} onChange={(e) => setForm({ ...form, hsnCode: e.target.value })} className={`${inputClass} font-mono`} />
            </Field>
            <Field label="SKU">
              <input type="text" value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} className={`${inputClass} font-mono`} />
            </Field>
            <Field label="Barcode">
              <input type="text" value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} className={`${inputClass} font-mono`} />
            </Field>
            <Field label="Purchase Price (₹)">
              <input type="number" min="0" step="any" value={form.purchasePrice} onChange={(e) => setForm({ ...form, purchasePrice: Number(e.target.value) })} className={`${inputClass} font-mono`} />
            </Field>
            <Field label="Selling Price (₹) *">
              <input type="number" min="0" step="any" value={form.sellingPrice} onChange={(e) => setForm({ ...form, sellingPrice: Number(e.target.value) })} className={`${inputClass} font-mono`} required />
            </Field>
            <Field label="GST Rate %">
              <select value={form.gstRate} onChange={(e) => setForm({ ...form, gstRate: Number(e.target.value) })} className={inputClass}>
                {GST_RATES.map((r) => <option key={r} value={r}>{r}%</option>)}
              </select>
            </Field>
            <Field label="Unit">
              <select value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} className={inputClass}>
                {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
            </Field>
            {form.itemType === 'product' && !editingId ? (
              <Field label="Opening Stock">
                <input type="number" min="0" step="any" value={form.openingStock} onChange={(e) => setForm({ ...form, openingStock: Number(e.target.value) })} className={`${inputClass} font-mono`} />
              </Field>
            ) : null}
            {form.itemType === 'product' ? (
              <Field label="Minimum Stock Alert Level">
                <input type="number" min="0" step="any" value={form.minStockLevel} onChange={(e) => setForm({ ...form, minStockLevel: Number(e.target.value) })} className={`${inputClass} font-mono`} />
              </Field>
            ) : null}
          </div>
          <Field label="Description">
            <input type="text" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={inputClass} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit">{editingId ? 'Save Changes' : 'Create Product'}</Button>
          </div>
        </form>
      </Modal>

      {/* Stock Adjustment Modal */}
      <Modal open={Boolean(adjustTarget)} onClose={() => setAdjustTarget(null)} title={`Adjust Stock · ${adjustTarget?.name || ''}`} size="md">
        <form onSubmit={handleAdjust} className="space-y-4">
          <div className="text-xs text-[#777777]">
            Current Stock: <span className="font-mono font-semibold text-black dark:text-white">{adjustTarget?.currentStock} {adjustTarget?.unit}</span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Direction">
              <select value={adjDir} onChange={(e) => setAdjDir(e.target.value as 'in' | 'out')} className={inputClass}>
                <option value="in">Add Stock (+)</option>
                <option value="out">Reduce / Return (−)</option>
              </select>
            </Field>
            <Field label="Quantity">
              <input type="number" min="0.01" step="any" value={adjQty} onChange={(e) => setAdjQty(Number(e.target.value))} className={`${inputClass} font-mono`} required />
            </Field>
          </div>
          <Field label="Reason / Note">
            <input type="text" value={adjNote} onChange={(e) => setAdjNote(e.target.value)} className={inputClass} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setAdjustTarget(null)}>Cancel</Button>
            <Button type="submit">Update Stock</Button>
          </div>
        </form>
      </Modal>

      {/* Barcode Scanner Modal */}
      <Modal open={scannerOpen} onClose={closeScanner} title="Barcode Scanner" size="md">
        <div className="space-y-4">
          <div className="relative aspect-video w-full overflow-hidden rounded-md bg-black">
            <video ref={videoRef} autoPlay playsInline muted className="h-full w-full object-cover" />
          </div>
          {scanMsg ? <p className="text-xs text-[#555555] dark:text-neutral-400">{scanMsg}</p> : null}
          <form onSubmit={handleBarcodeLookup} className="flex gap-2">
            <input
              type="text"
              placeholder="Scan or type barcode / SKU (e.g. 8901234500101)"
              value={scanInput}
              onChange={(e) => setScanInput(e.target.value)}
              className={`${inputClass} font-mono`}
            />
            <Button type="submit">Find</Button>
          </form>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete ${deleteTarget?.name || 'Product'}?`}
        message="This removes the product from inventory. Existing invoices keep their line item snapshot."
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await onDeleteProduct(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
};
