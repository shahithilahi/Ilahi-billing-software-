import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  BarChart3,
  CreditCard,
  FileCheck2,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Package,
  Plus,
  Receipt,
  Settings,
  ShoppingBag,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { auth, authFetch, logOut, signInWithGoogle } from './lib/firebase.ts';
import type {
  AppSection,
  Business,
  BusinessSettings,
  Customer,
  Expense,
  Invoice,
  InvoiceItemInput,
  PaymentMethod,
  Product,
  PurchaseItemInput,
  Quotation,
  RoleName,
  Supplier,
  WorkspaceData,
} from './types/billing.ts';
import {
  calculateInvoiceTotals,
  deriveInvoiceStatus,
  getStateCode,
  round2,
} from './utils/gst.ts';
import { createSampleWorkspace } from './data/sampleWorkspace.ts';
import { IlahiLogo } from './components/IlahiLogo.tsx';
import { AuthScreen } from './components/AuthScreen.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { InvoicesView, type SaveInvoiceInput } from './components/InvoicesView.tsx';
import { QuotationsCreditView } from './components/QuotationsCreditView.tsx';
import { CustomersView } from './components/CustomersView.tsx';
import { ProductsView } from './components/ProductsView.tsx';
import { PurchasesView } from './components/PurchasesView.tsx';
import { PaymentsView } from './components/PaymentsView.tsx';
import { ExpensesView } from './components/ExpensesView.tsx';
import { ReportsView } from './components/ReportsView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { InvoicePdfModal } from './components/InvoicePdfModal.tsx';
import { Button } from './components/ui.tsx';

const NAV_ITEMS: { key: AppSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'invoices', label: 'Invoices', icon: FileText },
  { key: 'quotations', label: 'Quotations', icon: FileCheck2 },
  { key: 'customers', label: 'Customers', icon: Users },
  { key: 'products', label: 'Products & Stock', icon: Package },
  { key: 'purchases', label: 'Purchases', icon: ShoppingBag },
  { key: 'payments', label: 'Payments', icon: CreditCard },
  { key: 'expenses', label: 'Expenses', icon: Receipt },
  { key: 'reports', label: 'Reports', icon: BarChart3 },
  { key: 'settings', label: 'Settings', icon: Settings },
];

export default function App() {
  const [darkMode, setDarkMode] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [isPreview, setIsPreview] = useState(false);
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [workspace, setWorkspace] = useState<WorkspaceData | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [toastMsg, setToastMsg] = useState('');
  const [section, setSection] = useState<AppSection>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [startCreateInvoice, setStartCreateInvoice] = useState(false);
  const [previewInvoice, setPreviewInvoice] = useState<Invoice | null>(null);

  // Sync dark mode class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  // Honor ?autostart=1 for instant sample workspace inspection
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      setIsPreview(true);
      setWorkspace(createSampleWorkspace());
    }
  }, []);

  const flash = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((cur) => (cur === msg ? '' : cur));
    }, 3200);
  }, []);

  const loadCloudWorkspace = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await authFetch('/api/workspace');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load workspace.');
      setBusinesses(data.businesses || []);
      setWorkspace(data.workspace);
      setIsPreview(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reach billing server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFbUser(user);
      setAuthReady(true);
      if (user) {
        loadCloudWorkspace();
      }
    });
    return () => unsub();
  }, [loadCloudWorkspace]);

  const handleGoogleSignIn = async () => {
    await signInWithGoogle();
  };

  const handleStartPreview = () => {
    setErrorMsg('');
    setIsPreview(true);
    setWorkspace(createSampleWorkspace());
    setSection('dashboard');
  };

  const handleLogout = async () => {
    if (isPreview && !fbUser) {
      setIsPreview(false);
      setWorkspace(null);
      return;
    }
    await logOut();
    setFbUser(null);
    setWorkspace(null);
    setBusinesses([]);
    setIsPreview(false);
  };

  const apiMutate = async (url: string, init: RequestInit) => {
    setErrorMsg('');
    const res = await authFetch(url, init);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Request failed.');
    if (data.workspace) {
      setWorkspace(data.workspace);
    }
    return data;
  };

  // Unified CRUD handlers supporting both PostgreSQL Cloud API & Local Sample Preview
  const handleSaveInvoice = async (payload: SaveInvoiceInput) => {
    if (!workspace) return;
    if (!isPreview) {
      const url = payload.id ? `/api/invoices/${payload.id}` : '/api/invoices';
      const method = payload.id ? 'PUT' : 'POST';
      await apiMutate(url, { method, body: JSON.stringify(payload) });
      flash(payload.id ? 'Invoice updated.' : 'Invoice saved to cloud.');
      return;
    }

    const calc = calculateInvoiceTotals(
      payload.items,
      workspace.business.state,
      payload.customerState,
      payload.shippingCharges,
      payload.additionalCharges,
      true,
    );
    const nextNum = workspace.settings.nextInvoiceNumber;
    const invNum = payload.invoiceNumber || `${workspace.settings.invoicePrefix}-${String(nextNum).padStart(3, '0')}`;
    const existing = payload.id ? workspace.invoices.find((i) => i.id === payload.id) : undefined;
    const paid = existing?.amountPaid || 0;
    const derived = deriveInvoiceStatus(calc.grandTotal, paid, payload.dueDate, payload.status);
    const newInv: Invoice = {
      id: payload.id || Date.now(),
      businessId: workspace.business.id,
      customerId: payload.customerId,
      invoiceNumber: invNum,
      invoiceType: payload.invoiceType,
      invoiceDate: payload.invoiceDate,
      dueDate: payload.dueDate,
      customerName: payload.customerName,
      customerMobile: payload.customerMobile,
      customerEmail: payload.customerEmail,
      customerAddress: payload.customerAddress,
      customerGstin: payload.customerGstin,
      customerState: payload.customerState,
      businessState: workspace.business.state,
      isInterState: calc.isInterState,
      subtotal: calc.subtotal,
      discountTotal: calc.discountTotal,
      taxableAmount: calc.taxableAmount,
      cgstTotal: calc.cgstTotal,
      sgstTotal: calc.sgstTotal,
      igstTotal: calc.igstTotal,
      gstTotal: calc.gstTotal,
      shippingCharges: calc.shippingCharges,
      additionalCharges: calc.additionalCharges,
      roundOff: calc.roundOff,
      grandTotal: calc.grandTotal,
      amountPaid: paid,
      balanceDue: round2(Math.max(0, calc.grandTotal - paid)),
      amountInWords: calc.amountInWords,
      status: derived,
      notes: payload.notes,
      terms: payload.terms,
      stockDeducted: derived !== 'Draft' && derived !== 'Cancelled',
      items: calc.items,
      createdAt: payload.invoiceDate,
    };

    const nextProducts = workspace.products.map((p) => {
      if (!newInv.stockDeducted || existing) return p;
      const line = calc.items.find((it) => it.productId === p.id && it.itemType === 'product');
      return line ? { ...p, currentStock: round2(p.currentStock - line.quantity) } : p;
    });

    setWorkspace({
      ...workspace,
      products: nextProducts,
      settings: payload.id ? workspace.settings : { ...workspace.settings, nextInvoiceNumber: nextNum + 1 },
      invoices: payload.id
        ? workspace.invoices.map((i) => (i.id === payload.id ? newInv : i))
        : [newInv, ...workspace.invoices],
    });
    flash(payload.id ? 'Invoice updated.' : `Invoice ${invNum} created.`);
  };

  const handleDeleteInvoice = async (id: number) => {
    if (!workspace) return;
    if (!isPreview) {
      await apiMutate(`/api/invoices/${id}`, { method: 'DELETE' });
      flash('Invoice deleted.');
      return;
    }
    const target = workspace.invoices.find((i) => i.id === id);
    const nextProducts = workspace.products.map((p) => {
      if (!target || !target.stockDeducted) return p;
      const line = target.items.find((it) => it.productId === p.id && it.itemType === 'product');
      return line ? { ...p, currentStock: round2(p.currentStock + line.quantity) } : p;
    });
    setWorkspace({
      ...workspace,
      products: nextProducts,
      invoices: workspace.invoices.filter((i) => i.id !== id),
    });
    flash('Invoice deleted and stock restored.');
  };

  const handleSaveCustomer = async (
    payload: Omit<Customer, 'id' | 'businessId' | 'createdAt'> & { id?: number },
  ): Promise<Customer> => {
    if (!workspace) throw new Error('No workspace loaded');
    if (!isPreview) {
      const url = payload.id ? `/api/customers/${payload.id}` : '/api/customers';
      const data = await apiMutate(url, {
        method: payload.id ? 'PUT' : 'POST',
        body: JSON.stringify(payload),
      });
      await loadCloudWorkspace();
      flash(payload.id ? 'Customer updated.' : 'Customer added.');
      return data.customer;
    }
    const saved: Customer = {
      ...payload,
      id: payload.id || Date.now(),
      businessId: workspace.business.id,
      createdAt: new Date().toISOString().slice(0, 10),
    };
    setWorkspace({
      ...workspace,
      customers: payload.id
        ? workspace.customers.map((c) => (c.id === payload.id ? saved : c))
        : [saved, ...workspace.customers],
    });
    flash(payload.id ? 'Customer updated.' : 'Customer added.');
    return saved;
  };

  const handleDeleteCustomer = async (id: number) => {
    if (!workspace) return;
    if (!isPreview) {
      await apiMutate(`/api/customers/${id}`, { method: 'DELETE' });
      await loadCloudWorkspace();
      flash('Customer deleted.');
      return;
    }
    setWorkspace({ ...workspace, customers: workspace.customers.filter((c) => c.id !== id) });
    flash('Customer deleted.');
  };

  const handleSaveProduct = async (
    payload: Omit<Product, 'id' | 'businessId' | 'createdAt'> & { id?: number },
  ) => {
    if (!workspace) return;
    if (!isPreview) {
      const url = payload.id ? `/api/products/${payload.id}` : '/api/products';
      await apiMutate(url, {
        method: payload.id ? 'PUT' : 'POST',
        body: JSON.stringify(payload),
      });
      await loadCloudWorkspace();
      flash(payload.id ? 'Product updated.' : 'Product added.');
      return;
    }
    const saved: Product = {
      ...payload,
      id: payload.id || Date.now(),
      businessId: workspace.business.id,
      createdAt: new Date().toISOString().slice(0, 10),
    };
    setWorkspace({
      ...workspace,
      products: payload.id
        ? workspace.products.map((p) => (p.id === payload.id ? saved : p))
        : [saved, ...workspace.products],
    });
    flash(payload.id ? 'Product updated.' : 'Product added.');
  };

  const handleDeleteProduct = async (id: number) => {
    if (!workspace) return;
    if (!isPreview) {
      await apiMutate(`/api/products/${id}`, { method: 'DELETE' });
      await loadCloudWorkspace();
      flash('Product deleted.');
      return;
    }
    setWorkspace({ ...workspace, products: workspace.products.filter((p) => p.id !== id) });
    flash('Product deleted.');
  };

  const handleAdjustStock = async (
    productId: number,
    quantityChange: number,
    movementType: string,
    note: string,
  ) => {
    if (!workspace) return;
    if (!isPreview) {
      await apiMutate(`/api/products/${productId}/adjust-stock`, {
        method: 'POST',
        body: JSON.stringify({ quantityChange, movementType, note }),
      });
      await loadCloudWorkspace();
      flash('Stock updated.');
      return;
    }
    const prod = workspace.products.find((p) => p.id === productId);
    if (!prod) return;
    const balanceAfter = round2(prod.currentStock + quantityChange);
    setWorkspace({
      ...workspace,
      products: workspace.products.map((p) => (p.id === productId ? { ...p, currentStock: balanceAfter } : p)),
      stockMovements: [
        {
          id: Date.now(),
          businessId: workspace.business.id,
          productId,
          productName: prod.name,
          movementType: movementType as 'adjustment',
          quantityChange,
          balanceAfter,
          referenceType: 'manual',
          referenceId: null,
          note,
          createdAt: new Date().toISOString().slice(0, 10),
        },
        ...workspace.stockMovements,
      ],
    });
    flash('Stock adjusted.');
  };

  const handleBulkImportProducts = async (rows: Partial<Product>[]) => {
    if (!workspace) return;
    if (!isPreview) {
      await apiMutate('/api/products/bulk-import', {
        method: 'POST',
        body: JSON.stringify({ products: rows }),
      });
      await loadCloudWorkspace();
      flash(`Imported ${rows.length} products.`);
      return;
    }
    const created: Product[] = rows
      .filter((r) => r.name)
      .map((r, i) => ({
        id: Date.now() + i,
        businessId: workspace.business.id,
        categoryId: null,
        name: r.name || 'Imported Item',
        productCode: '',
        sku: r.sku || '',
        barcode: r.barcode || '',
        categoryName: r.categoryName || 'General',
        hsnCode: r.hsnCode || '',
        itemType: 'product',
        description: '',
        purchasePrice: Number(r.purchasePrice) || 0,
        sellingPrice: Number(r.sellingPrice) || 0,
        gstRate: Number(r.gstRate) || 18,
        unit: r.unit || 'PCS',
        openingStock: Number(r.openingStock) || 0,
        currentStock: Number(r.currentStock) || 0,
        minStockLevel: Number(r.minStockLevel) || 5,
        createdAt: new Date().toISOString().slice(0, 10),
      }));
    setWorkspace({ ...workspace, products: [...created, ...workspace.products] });
    flash(`Imported ${created.length} products.`);
  };

  const handleRecordPayment = async (payload: {
    direction?: 'in' | 'out';
    invoiceId?: number | null;
    purchaseId?: number | null;
    supplierId?: number | null;
    partyName?: string;
    amount: number;
    method: PaymentMethod;
    paymentDate: string;
    referenceNo: string;
    notes?: string;
  }) => {
    if (!workspace) return;
    if (!isPreview) {
      await apiMutate('/api/payments', { method: 'POST', body: JSON.stringify(payload) });
      flash('Payment recorded.');
      return;
    }
    const direction = payload.direction || 'in';
    const inv = payload.invoiceId ? workspace.invoices.find((i) => i.id === payload.invoiceId) : undefined;
    const pur = payload.purchaseId ? workspace.purchases.find((p) => p.id === payload.purchaseId) : undefined;

    const nextInvoices = workspace.invoices.map((i) => {
      if (direction === 'in' && inv && i.id === inv.id) {
        const amountPaid = round2(i.amountPaid + payload.amount);
        const balanceDue = round2(Math.max(0, i.grandTotal - amountPaid));
        const status = deriveInvoiceStatus(i.grandTotal, amountPaid, i.dueDate, 'Unpaid');
        return { ...i, amountPaid, balanceDue, status };
      }
      return i;
    });

    const nextPurchases = workspace.purchases.map((p) => {
      if (direction === 'out' && pur && p.id === pur.id) {
        const amountPaid = round2(p.amountPaid + payload.amount);
        const balanceDue = round2(Math.max(0, p.grandTotal - amountPaid));
        const status = amountPaid >= p.grandTotal - 0.009 ? 'Paid' : 'Partially Paid';
        return { ...p, amountPaid, balanceDue, status };
      }
      return p;
    });

    setWorkspace({
      ...workspace,
      invoices: nextInvoices,
      purchases: nextPurchases,
      payments: [
        {
          id: Date.now(),
          businessId: workspace.business.id,
          receiptNumber: `RCP-${String(workspace.payments.length + 1).padStart(3, '0')}`,
          direction,
          invoiceId: payload.invoiceId ?? null,
          customerId: inv?.customerId ?? null,
          purchaseId: payload.purchaseId ?? null,
          supplierId: payload.supplierId ?? null,
          partyName: payload.partyName || inv?.customerName || pur?.supplierName || 'Customer',
          amount: payload.amount,
          method: payload.method,
          paymentDate: payload.paymentDate,
          referenceNo: payload.referenceNo,
          notes: payload.notes || '',
          createdAt: payload.paymentDate,
        },
        ...workspace.payments,
      ],
    });
    flash('Payment recorded.');
  };

  const handleDeletePayment = async (id: number) => {
    if (!workspace) return;
    if (!isPreview) {
      await apiMutate(`/api/payments/${id}`, { method: 'DELETE' });
      flash('Payment deleted.');
      return;
    }
    const target = workspace.payments.find((p) => p.id === id);
    const nextInvoices = workspace.invoices.map((i) => {
      if (target?.invoiceId && i.id === target.invoiceId && target.direction === 'in') {
        const amountPaid = round2(Math.max(0, i.amountPaid - target.amount));
        const balanceDue = round2(Math.max(0, i.grandTotal - amountPaid));
        return { ...i, amountPaid, balanceDue, status: deriveInvoiceStatus(i.grandTotal, amountPaid, i.dueDate, 'Unpaid') };
      }
      return i;
    });
    setWorkspace({
      ...workspace,
      invoices: nextInvoices,
      payments: workspace.payments.filter((p) => p.id !== id),
    });
    flash('Payment deleted.');
  };

  const handleSaveSupplier = async (
    payload: Omit<Supplier, 'id' | 'businessId' | 'createdAt'> & { id?: number },
  ) => {
    if (!workspace) return;
    if (!isPreview) {
      await apiMutate('/api/suppliers', { method: 'POST', body: JSON.stringify(payload) });
      await loadCloudWorkspace();
      flash('Supplier added.');
      return;
    }
    const s: Supplier = {
      ...payload,
      id: payload.id || Date.now(),
      businessId: workspace.business.id,
      createdAt: new Date().toISOString().slice(0, 10),
    };
    setWorkspace({ ...workspace, suppliers: [s, ...workspace.suppliers] });
    flash('Supplier added.');
  };

  const handleDeleteSupplier = async (id: number) => {
    if (!workspace) return;
    if (!isPreview) {
      await apiMutate(`/api/suppliers/${id}`, { method: 'DELETE' });
      await loadCloudWorkspace();
      flash('Supplier deleted.');
      return;
    }
    setWorkspace({ ...workspace, suppliers: workspace.suppliers.filter((s) => s.id !== id) });
    flash('Supplier deleted.');
  };

  const handleCreatePurchase = async (payload: {
    supplierId: number | null;
    supplierName: string;
    supplierGstin: string;
    supplierState: string;
    purchaseType: 'bill' | 'order' | 'return';
    purchaseDate: string;
    dueDate: string;
    notes: string;
    items: PurchaseItemInput[];
  }) => {
    if (!workspace) return;
    if (!isPreview) {
      await apiMutate('/api/purchases', { method: 'POST', body: JSON.stringify(payload) });
      flash('Purchase recorded.');
      return;
    }
    const subtotal = round2(payload.items.reduce((s, it) => s + it.quantity * it.unitPrice, 0));
    const gstTotal = round2(payload.items.reduce((s, it) => s + (it.quantity * it.unitPrice * it.gstRate) / 100, 0));
    const grandTotal = round2(subtotal + gstTotal);
    const purNum = `${workspace.settings.purchasePrefix}-${String(workspace.settings.nextPurchaseNumber).padStart(3, '0')}`;
    const nextProducts = workspace.products.map((p) => {
      if (payload.purchaseType === 'order') return p;
      const line = payload.items.find((it) => it.productId === p.id);
      if (!line) return p;
      const delta = payload.purchaseType === 'return' ? -line.quantity : line.quantity;
      return { ...p, currentStock: round2(p.currentStock + delta) };
    });
    setWorkspace({
      ...workspace,
      products: nextProducts,
      settings: { ...workspace.settings, nextPurchaseNumber: workspace.settings.nextPurchaseNumber + 1 },
      purchases: [
        {
          id: Date.now(),
          businessId: workspace.business.id,
          ...payload,
          purchaseNumber: purNum,
          subtotal,
          gstTotal,
          grandTotal,
          amountPaid: 0,
          balanceDue: grandTotal,
          status: payload.purchaseType === 'order' ? 'Ordered' : payload.purchaseType === 'return' ? 'Returned' : 'Unpaid',
          items: payload.items.map((it) => ({
            ...it,
            gstAmount: round2((it.quantity * it.unitPrice * it.gstRate) / 100),
            lineTotal: round2(it.quantity * it.unitPrice * (1 + it.gstRate / 100)),
          })),
          createdAt: payload.purchaseDate,
        },
        ...workspace.purchases,
      ],
    });
    flash(`Purchase ${purNum} saved.`);
  };

  const handleDeletePurchase = async (id: number) => {
    if (!workspace) return;
    if (!isPreview) {
      await apiMutate(`/api/purchases/${id}`, { method: 'DELETE' });
      flash('Purchase deleted.');
      return;
    }
    setWorkspace({ ...workspace, purchases: workspace.purchases.filter((p) => p.id !== id) });
    flash('Purchase deleted.');
  };

  const handleSaveExpense = async (
    payload: Omit<Expense, 'id' | 'businessId' | 'createdAt'> & { id?: number },
  ) => {
    if (!workspace) return;
    if (!isPreview) {
      const url = payload.id ? `/api/expenses/${payload.id}` : '/api/expenses';
      await apiMutate(url, {
        method: payload.id ? 'PUT' : 'POST',
        body: JSON.stringify(payload),
      });
      flash(payload.id ? 'Expense updated.' : 'Expense saved.');
      return;
    }
    const saved: Expense = {
      ...payload,
      id: payload.id || Date.now(),
      businessId: workspace.business.id,
      createdAt: payload.expenseDate,
    };
    setWorkspace({
      ...workspace,
      expenses: payload.id
        ? workspace.expenses.map((e) => (e.id === payload.id ? saved : e))
        : [saved, ...workspace.expenses],
    });
    flash(payload.id ? 'Expense updated.' : 'Expense recorded.');
  };

  const handleDeleteExpense = async (id: number) => {
    if (!workspace) return;
    if (!isPreview) {
      await apiMutate(`/api/expenses/${id}`, { method: 'DELETE' });
      flash('Expense deleted.');
      return;
    }
    setWorkspace({ ...workspace, expenses: workspace.expenses.filter((e) => e.id !== id) });
    flash('Expense deleted.');
  };

  const handleCreateQuotation = async (payload: {
    customerId: number | null;
    customerName: string;
    customerState: string;
    quotationDate: string;
    validUntil: string;
    notes: string;
    items: InvoiceItemInput[];
  }) => {
    if (!workspace) return;
    if (!isPreview) {
      await apiMutate('/api/quotations', { method: 'POST', body: JSON.stringify(payload) });
      flash('Quotation created.');
      return;
    }
    const calc = calculateInvoiceTotals(payload.items, workspace.business.state, payload.customerState);
    const num = `${workspace.settings.quotationPrefix}-${String(workspace.settings.nextQuotationNumber).padStart(3, '0')}`;
    setWorkspace({
      ...workspace,
      settings: { ...workspace.settings, nextQuotationNumber: workspace.settings.nextQuotationNumber + 1 },
      quotations: [
        {
          id: Date.now(),
          businessId: workspace.business.id,
          quotationNumber: num,
          customerId: payload.customerId,
          customerName: payload.customerName,
          customerState: payload.customerState,
          quotationDate: payload.quotationDate,
          validUntil: payload.validUntil,
          items: calc.items,
          taxableAmount: calc.taxableAmount,
          gstTotal: calc.gstTotal,
          grandTotal: calc.grandTotal,
          status: 'Open',
          convertedInvoiceId: null,
          notes: payload.notes,
          createdAt: payload.quotationDate,
        },
        ...workspace.quotations,
      ],
    });
    flash(`Quotation ${num} created.`);
  };

  const handleConvertQuotation = async (q: Quotation) => {
    const today = new Date().toISOString().slice(0, 10);
    await handleSaveInvoice({
      customerId: q.customerId,
      invoiceType: 'gst_tax',
      invoiceDate: today,
      dueDate: new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10),
      customerName: q.customerName,
      customerMobile: '',
      customerEmail: '',
      customerAddress: '',
      customerGstin: '',
      customerState: q.customerState,
      shippingCharges: 0,
      additionalCharges: 0,
      status: 'Unpaid',
      notes: `Converted from ${q.quotationNumber}`,
      terms: workspace?.settings.termsAndConditions || '',
      items: q.items,
    });
    setSection('invoices');
  };

  const handleSaveSettings = async (
    business: Partial<Business>,
    settings: Partial<BusinessSettings>,
  ) => {
    if (!workspace) return;
    if (!isPreview) {
      await apiMutate('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({ business, settings }),
      });
      return;
    }
    setWorkspace({
      ...workspace,
      business: { ...workspace.business, ...business, stateCode: getStateCode(business.state || workspace.business.state) || '27' },
      settings: { ...workspace.settings, ...settings },
    });
  };

  const handleInviteMember = async (email: string, displayName: string, roleName: RoleName) => {
    if (!workspace) return;
    if (!isPreview) {
      await apiMutate('/api/team', {
        method: 'POST',
        body: JSON.stringify({ email, displayName, roleName }),
      });
      await loadCloudWorkspace();
      flash('Team member added.');
      return;
    }
    setWorkspace({
      ...workspace,
      team: [
        ...workspace.team,
        {
          id: Date.now(),
          businessId: workspace.business.id,
          userId: null,
          invitedEmail: email,
          displayName,
          roleName,
          status: 'invited',
          createdAt: new Date().toISOString().slice(0, 10),
        },
      ],
    });
    flash('Team member invited.');
  };

  const handleRemoveMember = async (id: number) => {
    if (!workspace) return;
    if (!isPreview) {
      await apiMutate(`/api/team/${id}`, { method: 'DELETE' });
      await loadCloudWorkspace();
      return;
    }
    setWorkspace({ ...workspace, team: workspace.team.filter((m) => m.id !== id) });
  };

  const handleSeedSample = async () => {
    if (!isPreview) {
      await apiMutate('/api/business/seed-sample', { method: 'POST' });
      flash('Sample dataset loaded into PostgreSQL.');
      return;
    }
    setWorkspace(createSampleWorkspace());
    flash('Sample dataset reloaded.');
  };

  const handleClearSample = async () => {
    if (!workspace) return;
    if (!isPreview) {
      await apiMutate('/api/business/clear-sample', { method: 'POST' });
      flash('Sample data removed from PostgreSQL.');
      return;
    }
    setWorkspace({
      ...workspace,
      customers: [],
      suppliers: [],
      products: [],
      invoices: [],
      payments: [],
      purchases: [],
      expenses: [],
      stockMovements: [],
      quotations: [],
      creditNotes: [],
      business: { ...workspace.business, hasSampleData: false },
    });
    flash('Sample data cleared.');
  };

  const handleCreateBusiness = async (name: string, state: string, gstin: string) => {
    await apiMutate('/api/businesses', {
      method: 'POST',
      body: JSON.stringify({ name, state, gstin }),
    });
    await loadCloudWorkspace();
    flash(`Switched to ${name}.`);
  };

  const handleSwitchBusiness = async (bizId: number) => {
    await apiMutate('/api/businesses/switch', {
      method: 'POST',
      body: JSON.stringify({ businessId: bizId }),
    });
    flash('Business switched.');
  };

  // Loading state while resolving auth
  if (!authReady && !isPreview) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white dark:bg-[#0a0a0a] text-sm text-[#777777]">
        Loading ILAHI Billings Software…
      </div>
    );
  }

  // Unauthenticated sign-in / landing screen
  if (!workspace) {
    return (
      <AuthScreen
        onGoogleSignIn={handleGoogleSignIn}
        onStartPreview={handleStartPreview}
        darkMode={darkMode}
        onToggleDark={() => setDarkMode((v) => !v)}
        error={errorMsg}
      />
    );
  }

  const activeNavLabel = NAV_ITEMS.find((i) => i.key === section)?.label || 'Dashboard';

  const SidebarContent = (
    <div className="flex h-full flex-col">
      <div className="px-4 py-5 border-b border-[#E5E5E5] dark:border-neutral-800">
        <IlahiLogo subtitle="Billings Software" />
        {businesses.length > 1 && !isPreview ? (
          <select
            aria-label="Switch business workspace"
            value={workspace.business.id}
            onChange={(e) => handleSwitchBusiness(Number(e.target.value))}
            className="mt-3 w-full rounded-md border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-neutral-950 px-2.5 py-1.5 text-xs font-medium"
          >
            {businesses.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
        ) : null}
      </div>
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5" aria-label="Primary navigation">
        {NAV_ITEMS.map(({ key, label, icon: Icon }) => {
          const active = section === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => {
                setSection(key);
                setMobileNavOpen(false);
              }}
              className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-black text-white dark:bg-white dark:text-black'
                  : 'text-[#555555] dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-900 hover:text-black dark:hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>
      <div className="border-t border-[#E5E5E5] dark:border-neutral-800 p-4 space-y-3">
        <div className="text-[11px] leading-snug">
          <div className="font-semibold truncate">{isPreview ? 'Sample Preview' : fbUser?.displayName || fbUser?.email}</div>
          <div className="text-[#777777] dark:text-neutral-500 truncate">
            {isPreview ? 'Local interactive mode' : workspace.business.roleName || 'Business Owner'}
          </div>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center justify-center gap-2 rounded-md border border-[#E5E5E5] dark:border-neutral-800 px-3 py-1.5 text-xs font-medium text-[#555555] hover:text-black hover:bg-neutral-50 dark:text-neutral-400 dark:hover:text-white dark:hover:bg-neutral-900"
        >
          <LogOut className="h-3.5 w-3.5" />
          {isPreview ? 'Exit Preview' : 'Sign Out'}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#FAFAFA] dark:bg-[#0a0a0a] text-black dark:text-white flex">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:w-60 lg:flex-col lg:fixed lg:inset-y-0 border-r border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#111111]">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen ? (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/50" onClick={() => setMobileNavOpen(false)} />
          <aside className="relative flex w-64 max-w-[80vw] flex-col bg-white dark:bg-[#111111] border-r border-[#E5E5E5] dark:border-neutral-800">
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Close navigation menu"
              className="absolute right-3 top-4 rounded p-1.5 text-[#555555] hover:bg-neutral-100 dark:hover:bg-neutral-800"
            >
              <X className="h-4 w-4" />
            </button>
            {SidebarContent}
          </aside>
        </div>
      ) : null}

      {/* Main Content Shell */}
      <div className="flex-1 lg:pl-60 flex flex-col min-w-0">
        <header className="no-print sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-[#E5E5E5] dark:border-neutral-800 bg-white/95 dark:bg-[#111111]/95 backdrop-blur px-4 sm:px-6 h-14">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden rounded-md p-2 text-[#555555] hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="text-sm font-semibold truncate">{activeNavLabel}</div>
            {isPreview ? (
              <span className="hidden sm:inline text-xs text-[#777777] dark:text-neutral-400">
                · Sample Workspace
              </span>
            ) : null}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setDarkMode((v) => !v)}
              aria-label="Toggle dark mode"
              className="rounded-md p-2 text-[#555555] hover:bg-neutral-100 hover:text-black dark:text-neutral-400 dark:hover:bg-neutral-900 dark:hover:text-white"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            {isPreview ? (
              <Button size="sm" variant="outline" onClick={handleGoogleSignIn} className="hidden sm:inline-flex">
                Sign In to Sync
              </Button>
            ) : null}
            <Button
              size="sm"
              onClick={() => {
                setSection('invoices');
                setStartCreateInvoice(true);
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">New Invoice</span>
              <span className="sm:hidden">Bill</span>
            </Button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {errorMsg ? (
            <div
              role="alert"
              className="no-print mb-5 rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
            >
              {errorMsg}
            </div>
          ) : null}

          {toastMsg ? (
            <div
              role="status"
              className="no-print mb-5 rounded-md border border-[#E5E5E5] bg-black px-4 py-2 text-xs text-white dark:bg-white dark:text-black w-fit"
            >
              {toastMsg}
            </div>
          ) : null}

          {loading ? (
            <div className="py-12 text-center text-xs text-[#777777]">Synchronizing workspace…</div>
          ) : section === 'dashboard' ? (
            <DashboardView
              workspace={workspace}
              darkMode={darkMode}
              onNavigate={setSection}
              onCreateInvoice={() => {
                setSection('invoices');
                setStartCreateInvoice(true);
              }}
              onViewInvoice={(inv) => setPreviewInvoice(inv)}
            />
          ) : section === 'invoices' ? (
            <InvoicesView
              workspace={workspace}
              startCreating={startCreateInvoice}
              onResetStartCreating={() => setStartCreateInvoice(false)}
              onSaveInvoice={handleSaveInvoice}
              onDeleteInvoice={handleDeleteInvoice}
              onQuickAddCustomer={handleSaveCustomer}
              onRecordPayment={(p) => handleRecordPayment({ ...p, direction: 'in' })}
              onViewInvoice={(inv) => setPreviewInvoice(inv)}
            />
          ) : section === 'quotations' ? (
            <QuotationsCreditView
              workspace={workspace}
              onCreateQuotation={handleCreateQuotation}
              onDeleteQuotation={async (id) => {
                if (!isPreview) {
                  await apiMutate(`/api/quotations/${id}`, { method: 'DELETE' });
                } else {
                  setWorkspace({ ...workspace, quotations: workspace.quotations.filter((q) => q.id !== id) });
                }
              }}
              onConvertQuotation={handleConvertQuotation}
              onCreateCreditNote={async (payload) => {
                if (!isPreview) {
                  await apiMutate('/api/credit-notes', { method: 'POST', body: JSON.stringify(payload) });
                } else {
                  const num = `${workspace.settings.creditNotePrefix}-${String(workspace.settings.nextCreditNoteNumber).padStart(3, '0')}`;
                  setWorkspace({
                    ...workspace,
                    settings: { ...workspace.settings, nextCreditNoteNumber: workspace.settings.nextCreditNoteNumber + 1 },
                    creditNotes: [
                      {
                        id: Date.now(),
                        businessId: workspace.business.id,
                        invoiceId: payload.invoiceId,
                        customerId: null,
                        creditNoteNumber: num,
                        noteDate: payload.noteDate,
                        customerName: payload.customerName,
                        reason: payload.reason,
                        amount: payload.amount,
                        gstAmount: payload.gstAmount,
                        totalAmount: round2(payload.amount + payload.gstAmount),
                        status: 'Issued',
                        createdAt: payload.noteDate,
                      },
                      ...workspace.creditNotes,
                    ],
                  });
                }
                flash('Credit note issued.');
              }}
              onDeleteCreditNote={async (id) => {
                if (!isPreview) {
                  await apiMutate(`/api/credit-notes/${id}`, { method: 'DELETE' });
                } else {
                  setWorkspace({ ...workspace, creditNotes: workspace.creditNotes.filter((c) => c.id !== id) });
                }
              }}
            />
          ) : section === 'customers' ? (
            <CustomersView
              workspace={workspace}
              onSaveCustomer={async (c) => {
                await handleSaveCustomer(c);
              }}
              onDeleteCustomer={handleDeleteCustomer}
            />
          ) : section === 'products' ? (
            <ProductsView
              workspace={workspace}
              onSaveProduct={handleSaveProduct}
              onDeleteProduct={handleDeleteProduct}
              onAdjustStock={handleAdjustStock}
              onBulkImport={handleBulkImportProducts}
            />
          ) : section === 'purchases' ? (
            <PurchasesView
              workspace={workspace}
              onSaveSupplier={handleSaveSupplier}
              onDeleteSupplier={handleDeleteSupplier}
              onCreatePurchase={handleCreatePurchase}
              onDeletePurchase={handleDeletePurchase}
              onPaySupplier={(p) => handleRecordPayment({ ...p, direction: 'out' })}
            />
          ) : section === 'payments' ? (
            <PaymentsView
              workspace={workspace}
              onRecordPayment={handleRecordPayment}
              onDeletePayment={handleDeletePayment}
            />
          ) : section === 'expenses' ? (
            <ExpensesView
              workspace={workspace}
              onSaveExpense={handleSaveExpense}
              onDeleteExpense={handleDeleteExpense}
            />
          ) : section === 'reports' ? (
            <ReportsView workspace={workspace} />
          ) : (
            <SettingsView
              workspace={workspace}
              isPreview={isPreview}
              onSaveSettings={handleSaveSettings}
              onInviteMember={handleInviteMember}
              onRemoveMember={handleRemoveMember}
              onSeedSample={handleSeedSample}
              onClearSample={handleClearSample}
              onCreateBusiness={handleCreateBusiness}
            />
          )}
        </main>
      </div>

      {/* A4 Invoice Viewer & PDF/Print/WhatsApp Modal */}
      <InvoicePdfModal
        invoice={previewInvoice}
        business={workspace.business}
        settings={workspace.settings}
        onClose={() => setPreviewInvoice(null)}
      />
    </div>
  );
}
