import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, ArrowUpRight } from 'lucide-react';
import type {
  AppSection,
  DateFilterKey,
  Invoice,
  WorkspaceData,
} from '../types/billing.ts';
import {
  formatDateIN,
  formatINR,
  isWithinDateFilter,
  round2,
} from '../utils/gst.ts';
import { StatusLabel } from './ui.tsx';

interface DashboardViewProps {
  workspace: WorkspaceData;
  darkMode: boolean;
  onNavigate: (section: AppSection) => void;
  onCreateInvoice: () => void;
  onViewInvoice: (invoice: Invoice) => void;
}

const DATE_FILTERS: { key: DateFilterKey; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: 'this_week', label: 'This Week' },
  { key: 'this_month', label: 'This Month' },
  { key: 'this_year', label: 'This Year' },
  { key: 'all_time', label: 'All Time' },
  { key: 'custom', label: 'Custom' },
];

export const DashboardView: React.FC<DashboardViewProps> = ({
  workspace,
  darkMode,
  onNavigate,
  onCreateInvoice,
  onViewInvoice,
}) => {
  const [dateFilter, setDateFilter] = useState<DateFilterKey>('all_time');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');

  const todayStr = new Date().toISOString().slice(0, 10);
  const currentMonth = todayStr.slice(0, 7);

  const axisColor = darkMode ? '#a3a3a3' : '#666666';
  const gridColor = darkMode ? '#262626' : '#ececec';
  const primaryBar = darkMode ? '#f5f5f5' : '#000000';
  const secondaryBar = darkMode ? '#525252' : '#9ca3af';
  const piePalette = darkMode
    ? ['#ffffff', '#a3a3a3', '#737373', '#525252', '#404040', '#262626']
    : ['#000000', '#404040', '#737373', '#a3a3a3', '#d4d4d4', '#e5e5e5'];

  const activeInvoices = useMemo(
    () => workspace.invoices.filter((i) => i.status !== 'Cancelled' && i.status !== 'Draft'),
    [workspace.invoices],
  );

  const filteredInvoices = useMemo(
    () =>
      activeInvoices.filter((i) =>
        isWithinDateFilter(i.invoiceDate, dateFilter, customFrom, customTo, todayStr),
      ),
    [activeInvoices, dateFilter, customFrom, customTo, todayStr],
  );

  const filteredExpenses = useMemo(
    () =>
      workspace.expenses.filter((e) =>
        isWithinDateFilter(e.expenseDate, dateFilter, customFrom, customTo, todayStr),
      ),
    [workspace.expenses, dateFilter, customFrom, customTo, todayStr],
  );

  const filteredPurchases = useMemo(
    () =>
      workspace.purchases.filter((p) =>
        isWithinDateFilter(p.purchaseDate, dateFilter, customFrom, customTo, todayStr),
      ),
    [workspace.purchases, dateFilter, customFrom, customTo, todayStr],
  );

  const metrics = useMemo(() => {
    const todaysSales = round2(
      activeInvoices
        .filter((i) => i.invoiceDate === todayStr)
        .reduce((s, i) => s + i.grandTotal, 0),
    );
    const totalSales = round2(filteredInvoices.reduce((s, i) => s + i.grandTotal, 0));
    const monthlyRevenue = round2(
      activeInvoices
        .filter((i) => i.invoiceDate.slice(0, 7) === currentMonth)
        .reduce((s, i) => s + i.grandTotal, 0),
    );
    const totalExpenses = round2(filteredExpenses.reduce((s, e) => s + e.amount, 0));
    const totalPurchases = round2(filteredPurchases.reduce((s, p) => s + p.grandTotal, 0));
    const netProfit = round2(totalSales - totalExpenses);
    const paidInvoices = filteredInvoices.filter((i) => i.status === 'Paid').length;
    const unpaidInvoices = filteredInvoices.filter(
      (i) => i.status === 'Unpaid' || i.status === 'Partially Paid' || i.status === 'Overdue',
    ).length;
    const pendingPayments = round2(filteredInvoices.reduce((s, i) => s + i.balanceDue, 0));
    const inventoryValue = round2(
      workspace.products
        .filter((p) => p.itemType === 'product')
        .reduce((s, p) => s + Math.max(0, p.currentStock) * p.purchasePrice, 0),
    );
    const lowStockProducts = workspace.products.filter(
      (p) => p.itemType === 'product' && p.currentStock <= p.minStockLevel,
    );

    return {
      todaysSales,
      totalSales,
      monthlyRevenue,
      totalExpenses,
      netProfit,
      totalCustomers: workspace.customers.length,
      totalProducts: workspace.products.length,
      totalInvoices: filteredInvoices.length,
      paidInvoices,
      unpaidInvoices,
      pendingPayments,
      totalPurchases,
      inventoryValue,
      lowStockProducts,
    };
  }, [activeInvoices, filteredInvoices, filteredExpenses, filteredPurchases, workspace.products, workspace.customers, todayStr, currentMonth]);

  // Chart 1: Daily Sales (last 10 days with activity or recent 7 days)
  const dailySalesData = useMemo(() => {
    const map = new Map<string, number>();
    for (let i = 9; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      map.set(d.toISOString().slice(0, 10), 0);
    }
    for (const inv of activeInvoices) {
      if (map.has(inv.invoiceDate)) {
        map.set(inv.invoiceDate, round2((map.get(inv.invoiceDate) || 0) + inv.grandTotal));
      }
    }
    return Array.from(map.entries()).map(([date, sales]) => ({
      date: formatDateIN(date).slice(0, 5),
      sales,
    }));
  }, [activeInvoices]);

  // Chart 2, 4, 5: Monthly Sales, Revenue vs Expenses, Profit Analysis
  const monthlyData = useMemo(() => {
    const map = new Map<string, { month: string; sales: number; expenses: number; profit: number }>();
    for (const inv of activeInvoices) {
      const key = inv.invoiceDate.slice(0, 7);
      const entry = map.get(key) || { month: key, sales: 0, expenses: 0, profit: 0 };
      entry.sales = round2(entry.sales + inv.grandTotal);
      map.set(key, entry);
    }
    for (const exp of workspace.expenses) {
      const key = exp.expenseDate.slice(0, 7);
      const entry = map.get(key) || { month: key, sales: 0, expenses: 0, profit: 0 };
      entry.expenses = round2(entry.expenses + exp.amount);
      map.set(key, entry);
    }
    return Array.from(map.values())
      .sort((a, b) => a.month.localeCompare(b.month))
      .map((row) => ({
        ...row,
        label: row.month.slice(5) + '/' + row.month.slice(2, 4),
        profit: round2(row.sales - row.expenses),
      }));
  }, [activeInvoices, workspace.expenses]);

  // Chart 3: Yearly Sales
  const yearlySalesData = useMemo(() => {
    const map = new Map<string, number>();
    for (const inv of activeInvoices) {
      const yr = inv.invoiceDate.slice(0, 4);
      map.set(yr, round2((map.get(yr) || 0) + inv.grandTotal));
    }
    return Array.from(map.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([year, sales]) => ({ year, sales }));
  }, [activeInvoices]);

  // Chart 6: Payment Analysis
  const paymentAnalysisData = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of workspace.payments.filter((x) => x.direction === 'in')) {
      map.set(p.method, round2((map.get(p.method) || 0) + p.amount));
    }
    return Array.from(map.entries()).map(([name, value]) => ({ name, value }));
  }, [workspace.payments]);

  // Chart 7: Top Selling Products
  const topProductsData = useMemo(() => {
    const map = new Map<string, number>();
    for (const inv of activeInvoices) {
      for (const it of inv.items) {
        const key = it.name.length > 18 ? it.name.slice(0, 18) + '…' : it.name;
        map.set(key, round2((map.get(key) || 0) + it.lineTotal));
      }
    }
    return Array.from(map.entries())
      .map(([name, revenue]) => ({ name, revenue }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);
  }, [activeInvoices]);

  const outstandingInvoices = activeInvoices.filter((i) => i.balanceDue > 0).slice(0, 5);
  const recentInvoices = workspace.invoices.slice(0, 5);
  const recentPayments = workspace.payments.slice(0, 5);
  const recentCustomers = workspace.customers.slice(0, 5);

  const kpis: { label: string; value: string; tone?: 'default' | 'green' | 'amber' | 'red' }[] = [
    { label: "Today's Sales", value: formatINR(metrics.todaysSales, false) },
    { label: 'Total Sales', value: formatINR(metrics.totalSales, false) },
    { label: 'Monthly Revenue', value: formatINR(metrics.monthlyRevenue, false) },
    { label: 'Total Expenses', value: formatINR(metrics.totalExpenses, false) },
    {
      label: 'Net Profit',
      value: formatINR(metrics.netProfit, false),
      tone: metrics.netProfit >= 0 ? 'green' : 'red',
    },
    { label: 'Pending Payments', value: formatINR(metrics.pendingPayments, false), tone: metrics.pendingPayments > 0 ? 'amber' : 'default' },
    { label: 'Total Purchases', value: formatINR(metrics.totalPurchases, false) },
    { label: 'Inventory Value', value: formatINR(metrics.inventoryValue, false) },
    { label: 'Total Customers', value: String(metrics.totalCustomers) },
    { label: 'Total Products', value: String(metrics.totalProducts) },
    { label: 'Total Invoices', value: String(metrics.totalInvoices) },
    { label: 'Paid Invoices', value: String(metrics.paidInvoices), tone: 'green' },
    { label: 'Unpaid Invoices', value: String(metrics.unpaidInvoices), tone: metrics.unpaidInvoices > 0 ? 'red' : 'default' },
    {
      label: 'Low Stock Alerts',
      value: String(metrics.lowStockProducts.length),
      tone: metrics.lowStockProducts.length > 0 ? 'amber' : 'default',
    },
  ];

  const toneClass = (tone?: string) => {
    if (tone === 'green') return 'text-emerald-700 dark:text-emerald-400';
    if (tone === 'amber') return 'text-amber-700 dark:text-amber-400';
    if (tone === 'red') return 'text-red-700 dark:text-red-400';
    return 'text-black dark:text-white';
  };

  const formatCompactINR = (val: number) => {
    if (Math.abs(val) >= 100000) return `₹${(val / 100000).toFixed(1).replace(/\.0$/, '')}L`;
    if (Math.abs(val) >= 1000) return `₹${Math.round(val / 1000)}k`;
    return `₹${val}`;
  };

  return (
    <div className="space-y-8">
      {/* Page Title & Date Filters */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Business Overview</h1>
          <p className="mt-1 text-xs text-[#777777] dark:text-neutral-400">
            {workspace.business.name} · {workspace.business.state}
            {workspace.business.gstin ? ` · GSTIN ${workspace.business.gstin}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1 rounded-md border border-[#E5E5E5] dark:border-neutral-800 p-1 bg-neutral-50 dark:bg-neutral-950">
          {DATE_FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setDateFilter(f.key)}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                dateFilter === f.key
                  ? 'bg-black text-white dark:bg-white dark:text-black'
                  : 'text-[#555555] dark:text-neutral-400 hover:text-black dark:hover:text-white'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {dateFilter === 'custom' ? (
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <label className="flex items-center gap-2">
            <span className="text-[#777777]">From</span>
            <input
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="rounded-md border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-neutral-950 px-2.5 py-1.5 text-xs"
            />
          </label>
          <label className="flex items-center gap-2">
            <span className="text-[#777777]">To</span>
            <input
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              className="rounded-md border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-neutral-950 px-2.5 py-1.5 text-xs"
            />
          </label>
        </div>
      ) : null}

      {/* 14 KPI Grid (Flat hairline grid, zero nested card clutter) */}
      <section aria-label="Key business metrics">
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 border-t border-l border-[#E5E5E5] dark:border-neutral-800 rounded-md overflow-hidden">
          {kpis.map((kpi) => (
            <div
              key={kpi.label}
              title={`${kpi.label}: ${kpi.value}`}
              className="border-r border-b border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#111111] p-3.5 min-w-0"
            >
              <div className="text-[11px] font-medium text-[#777777] dark:text-neutral-400 truncate">
                {kpi.label}
              </div>
              <div
                className={`mt-1.5 text-[15px] xl:text-base font-bold tracking-tight font-mono tabular-nums truncate ${toneClass(kpi.tone)}`}
              >
                {kpi.value}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Primary Charts Row */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-lg border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#111111] p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold">Revenue vs Expenses</h2>
            <span className="text-[11px] text-[#777777] dark:text-neutral-400">Monthly (₹)</span>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyData}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="label" tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={formatCompactINR} tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} width={50} />
                <Tooltip
                  formatter={(v: unknown) => formatINR(Number(v))}
                  contentStyle={{
                    backgroundColor: darkMode ? '#141414' : '#ffffff',
                    borderColor: darkMode ? '#262626' : '#e5e5e5',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="sales" name="Revenue" fill={primaryBar} radius={[3, 3, 0, 0]} />
                <Bar dataKey="expenses" name="Expenses" fill={secondaryBar} radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-lg border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#111111] p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold">Daily Sales (Last 10 Days)</h2>
            <span className="text-[11px] text-[#777777] dark:text-neutral-400">Billed Value (₹)</span>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={dailySalesData}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="date" tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={formatCompactINR} tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} width={50} />
                <Tooltip
                  formatter={(v: unknown) => formatINR(Number(v))}
                  contentStyle={{
                    backgroundColor: darkMode ? '#141414' : '#ffffff',
                    borderColor: darkMode ? '#262626' : '#e5e5e5',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="sales"
                  name="Daily Sales"
                  stroke={primaryBar}
                  strokeWidth={2}
                  fill={darkMode ? '#262626' : '#e5e5e5'}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Secondary Charts Row */}
      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
        <div className="rounded-lg border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#111111] p-5">
          <h2 className="text-sm font-semibold mb-4">Monthly Sales Trend</h2>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={monthlyData}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="label" tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis hide />
                <Tooltip formatter={(v: unknown) => formatINR(Number(v))} />
                <Line type="monotone" dataKey="sales" name="Sales" stroke={primaryBar} strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-lg border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#111111] p-5">
          <h2 className="text-sm font-semibold mb-4">Profit Analysis</h2>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyData}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="label" tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis hide />
                <Tooltip formatter={(v: unknown) => formatINR(Number(v))} />
                <Bar dataKey="profit" name="Net Profit" fill={darkMode ? '#10b981' : '#15803d'} radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-lg border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#111111] p-5">
          <h2 className="text-sm font-semibold mb-4">Payment Analysis</h2>
          <div className="h-52">
            {paymentAnalysisData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-[#777777]">
                No payments recorded yet
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={paymentAnalysisData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={42}
                    outerRadius={68}
                    paddingAngle={2}
                  >
                    {paymentAnalysisData.map((_, idx) => (
                      <Cell key={idx} fill={piePalette[idx % piePalette.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v: unknown) => formatINR(Number(v))} />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="rounded-lg border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#111111] p-5">
          <h2 className="text-sm font-semibold mb-4">Top Selling Products</h2>
          <div className="h-52 space-y-3 overflow-y-auto pr-1">
            {topProductsData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-[#777777]">
                No product sales yet
              </div>
            ) : (
              topProductsData.map((p, idx) => {
                const maxVal = topProductsData[0]?.revenue || 1;
                const pct = Math.max(8, Math.round((p.revenue / maxVal) * 100));
                return (
                  <div key={p.name} className="space-y-1">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="truncate font-medium">
                        {idx + 1}. {p.name}
                      </span>
                      <span className="font-mono tabular-nums text-[#555555] dark:text-neutral-400 shrink-0">
                        {formatINR(p.revenue, false)}
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-black dark:bg-white rounded-full"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </section>

      {/* Yearly Sales Strip */}
      <section className="rounded-lg border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#111111] p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold">Yearly Sales Summary</h2>
          <span className="text-xs text-[#777777] dark:text-neutral-400">
            Financial Year {workspace.settings.financialYear}
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {yearlySalesData.length === 0 ? (
            <p className="text-xs text-[#777777]">Create invoices to see annual totals.</p>
          ) : (
            yearlySalesData.map((y) => (
              <div
                key={y.year}
                className="flex items-center justify-between border-t border-[#E5E5E5] dark:border-neutral-800 pt-3"
              >
                <span className="text-xs font-medium text-[#777777] dark:text-neutral-400">
                  Calendar Year {y.year}
                </span>
                <span className="text-base font-bold font-mono tabular-nums">
                  {formatINR(y.sales, false)}
                </span>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Alerts & Operational Tables */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Invoices */}
        <div className="rounded-lg border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#111111] overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#E5E5E5] dark:border-neutral-800 px-5 py-3.5">
            <h2 className="text-sm font-semibold">Recent Invoices</h2>
            <button
              type="button"
              onClick={() => onNavigate('invoices')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#555555] hover:text-black dark:text-neutral-400 dark:hover:text-white"
            >
              View all <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#E5E5E5] dark:border-neutral-800 text-left text-[#777777] dark:text-neutral-400">
                  <th className="py-2.5 px-4 font-medium">Invoice</th>
                  <th className="py-2.5 px-4 font-medium">Customer</th>
                  <th className="py-2.5 px-4 font-medium text-right">Total</th>
                  <th className="py-2.5 px-4 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody>
                {recentInvoices.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-[#777777]">
                      No invoices yet
                    </td>
                  </tr>
                ) : (
                  recentInvoices.map((inv) => (
                    <tr
                      key={inv.id}
                      onClick={() => onViewInvoice(inv)}
                      className="cursor-pointer border-b border-[#E5E5E5] dark:border-neutral-800 last:border-b-0 hover:bg-neutral-50 dark:hover:bg-neutral-900/60"
                    >
                      <td className="py-2.5 px-4 font-mono font-medium whitespace-nowrap">
                        {inv.invoiceNumber}
                      </td>
                      <td className="py-2.5 px-4 truncate max-w-[180px]">{inv.customerName}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatINR(inv.grandTotal, false)}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <StatusLabel status={inv.status} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Low Stock & Outstanding Alerts */}
        <div className="space-y-6">
          <div className="rounded-lg border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#111111] p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                Low Stock Notifications
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('products')}
                className="text-xs font-medium text-[#555555] hover:text-black dark:text-neutral-400 dark:hover:text-white"
              >
                Manage stock
              </button>
            </div>
            {metrics.lowStockProducts.length === 0 ? (
              <p className="text-xs text-[#777777]">All products are above minimum stock levels.</p>
            ) : (
              <ul className="divide-y divide-[#E5E5E5] dark:divide-neutral-800 text-xs">
                {metrics.lowStockProducts.slice(0, 5).map((p) => (
                  <li key={p.id} className="flex items-center justify-between py-2 gap-3">
                    <span className="font-medium truncate">{p.name}</span>
                    <span className="font-mono tabular-nums text-amber-700 dark:text-amber-400 whitespace-nowrap">
                      {p.currentStock} / min {p.minStockLevel} {p.unit}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-lg border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#111111] p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold">Outstanding Payment Alerts</h2>
              <button
                type="button"
                onClick={() => onNavigate('payments')}
                className="text-xs font-medium text-[#555555] hover:text-black dark:text-neutral-400 dark:hover:text-white"
              >
                Record payment
              </button>
            </div>
            {outstandingInvoices.length === 0 ? (
              <p className="text-xs text-[#777777]">No pending receivables.</p>
            ) : (
              <ul className="divide-y divide-[#E5E5E5] dark:divide-neutral-800 text-xs">
                {outstandingInvoices.map((inv) => (
                  <li key={inv.id} className="flex items-center justify-between py-2 gap-3">
                    <div className="min-w-0">
                      <div className="font-medium truncate">{inv.customerName}</div>
                      <div className="text-[11px] text-[#777777] font-mono">
                        {inv.invoiceNumber} · Due {formatDateIN(inv.dueDate)}
                      </div>
                    </div>
                    <span className="font-mono font-semibold tabular-nums text-red-700 dark:text-red-400 whitespace-nowrap">
                      {formatINR(inv.balanceDue, false)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>

      {/* Recent Transactions & Recent Customers */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-lg border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#111111] p-5">
          <h2 className="text-sm font-semibold mb-3">Recent Transactions</h2>
          {recentPayments.length === 0 ? (
            <p className="text-xs text-[#777777]">No payment entries yet.</p>
          ) : (
            <ul className="divide-y divide-[#E5E5E5] dark:divide-neutral-800 text-xs">
              {recentPayments.map((p) => (
                <li key={p.id} className="flex items-center justify-between py-2.5 gap-3">
                  <div className="min-w-0">
                    <div className="font-medium truncate">{p.partyName}</div>
                    <div className="text-[11px] text-[#777777]">
                      {p.receiptNumber} · {p.method} · {formatDateIN(p.paymentDate)}
                    </div>
                  </div>
                  <span
                    className={`font-mono font-semibold tabular-nums whitespace-nowrap ${
                      p.direction === 'in'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-red-700 dark:text-red-400'
                    }`}
                  >
                    {p.direction === 'in' ? '+' : '−'} {formatINR(p.amount, false)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-lg border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#111111] p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold">Recent Customers</h2>
            <button
              type="button"
              onClick={() => onNavigate('customers')}
              className="text-xs font-medium text-[#555555] hover:text-black dark:text-neutral-400 dark:hover:text-white"
            >
              View directory
            </button>
          </div>
          {recentCustomers.length === 0 ? (
            <p className="text-xs text-[#777777]">No customers added yet.</p>
          ) : (
            <ul className="divide-y divide-[#E5E5E5] dark:divide-neutral-800 text-xs">
              {recentCustomers.map((c) => (
                <li key={c.id} className="flex items-center justify-between py-2.5 gap-3">
                  <div className="min-w-0">
                    <div className="font-medium truncate">{c.name}</div>
                    <div className="text-[11px] text-[#777777]">
                      {c.state} · {c.customerType}
                      {c.gstin ? ` · ${c.gstin}` : ''}
                    </div>
                  </div>
                  <span className="text-[11px] font-mono text-[#777777] whitespace-nowrap">
                    {c.mobile || '—'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
};
