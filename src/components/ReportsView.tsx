import React, { useMemo, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import type { DatabaseState, Language } from '../types/erp';
import {
  computeFinancialSummary,
  computePartyStatement,
  computeTrialBalance,
  getProductTotalStock,
} from '../lib/accountingEngine';
import { formatCurrency, formatNumber } from '../lib/api';
import { getText } from '../lib/i18n';

export type ReportMode = 'sales' | 'products' | 'customers' | 'suppliers' | 'financial';

interface ReportsViewProps {
  mode: ReportMode;
  db: DatabaseState;
  lang: Language;
}

export const ReportsView: React.FC<ReportsViewProps> = ({ mode, db, lang }) => {
  const t = getText(lang);
  const [fromDate, setFromDate] = useState('2026-11-01');
  const [toDate, setToDate] = useState('2026-12-31');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('all');
  const [selectedSupplierId, setSelectedSupplierId] = useState<string>('all');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [selectedWarehouseId, setSelectedWarehouseId] = useState<string>('all');
  const [financialTab, setFinancialTab] = useState<'trial' | 'income' | 'movements' | 'audit'>('trial');

  const filteredSales = useMemo(
    () =>
      db.salesInvoices.filter((inv) => {
        if (inv.date < fromDate || inv.date > toDate) return false;
        if (selectedCustomerId !== 'all' && inv.customerId !== Number(selectedCustomerId)) return false;
        return true;
      }),
    [db.salesInvoices, fromDate, toDate, selectedCustomerId],
  );

  const filteredProducts = useMemo(
    () =>
      db.products.filter((p) => {
        if (selectedCategoryId !== 'all' && p.categoryId !== Number(selectedCategoryId)) return false;
        return true;
      }),
    [db.products, selectedCategoryId],
  );

  const trialBalance = useMemo(() => computeTrialBalance(db), [db]);
  const summary = useMemo(() => computeFinancialSummary(db), [db]);

  const exportCsv = (headers: string[], rows: Array<Array<string | number>>, filename: string) => {
    const csv = [headers.join(','), ...rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))].join('\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrint = () => window.print();

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
      {/* Top Toolbar */}
      <div className="no-print p-4 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {(mode === 'sales' || mode === 'financial') && (
            <>
              <div className="flex items-center gap-1.5 text-xs">
                <label className="text-slate-600">{lang === 'ar' ? 'من:' : 'From:'}</label>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg font-mono"
                />
              </div>
              <div className="flex items-center gap-1.5 text-xs">
                <label className="text-slate-600">{lang === 'ar' ? 'إلى:' : 'To:'}</label>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg font-mono"
                />
              </div>
            </>
          )}

          {mode === 'sales' && (
            <select
              value={selectedCustomerId}
              onChange={(e) => setSelectedCustomerId(e.target.value)}
              className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
            >
              <option value="all">{lang === 'ar' ? 'جميع العملاء' : 'All Customers'}</option>
              {db.customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}

          {mode === 'products' && (
            <>
              <select
                value={selectedCategoryId}
                onChange={(e) => setSelectedCategoryId(e.target.value)}
                className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
              >
                <option value="all">{lang === 'ar' ? 'جميع التصنيفات' : 'All Categories'}</option>
                {db.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <select
                value={selectedWarehouseId}
                onChange={(e) => setSelectedWarehouseId(e.target.value)}
                className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
              >
                <option value="all">{lang === 'ar' ? 'جميع المستودعات' : 'All Warehouses'}</option>
                {db.warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </>
          )}

          {mode === 'customers' && (
            <select
              value={selectedCustomerId}
              onChange={(e) => setSelectedCustomerId(e.target.value)}
              className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
            >
              <option value="all">{lang === 'ar' ? 'جميع العملاء' : 'All Customers'}</option>
              {db.customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}

          {mode === 'suppliers' && (
            <select
              value={selectedSupplierId}
              onChange={(e) => setSelectedSupplierId(e.target.value)}
              className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
            >
              <option value="all">{lang === 'ar' ? 'جميع الموردين' : 'All Suppliers'}</option>
              {db.suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}

          {mode === 'financial' && (
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
              {[
                { id: 'trial', label: lang === 'ar' ? 'ميزان المراجعة' : 'Trial Balance' },
                { id: 'income', label: lang === 'ar' ? 'قائمة الدخل والمركز' : 'Income & Balance' },
                { id: 'movements', label: lang === 'ar' ? 'حركة المخزون' : 'Stock Movements' },
                { id: 'audit', label: lang === 'ar' ? 'سجل المراجعة' : 'Audit Log' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFinancialTab(tab.id as typeof financialTab)}
                  className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                    financialTab === tab.id ? 'bg-white text-slate-900' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{t.printBtn}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (mode === 'sales') {
                exportCsv(
                  ['No', 'Date', 'Customer', 'Status', 'NetAmount'],
                  filteredSales.map((s) => [
                    s.no,
                    s.date,
                    db.customers.find((c) => c.id === s.customerId)?.name ?? 'Cash',
                    s.status,
                    s.netAmount,
                  ]),
                  'sales-report.csv',
                );
              } else if (mode === 'products') {
                exportCsv(
                  ['No', 'Name', 'Category', 'Stock', 'SalePrice', 'CostPrice'],
                  filteredProducts.map((p) => {
                    const pu = db.productUnits.find((u) => u.productId === p.id && u.isBaseUnit);
                    return [
                      p.no,
                      p.name,
                      db.categories.find((c) => c.id === p.categoryId)?.name ?? '',
                      getProductTotalStock(db, p.id),
                      pu?.salePrice ?? 0,
                      pu?.costPrice ?? 0,
                    ];
                  }),
                  'products-report.csv',
                );
              } else {
                exportCsv(
                  ['Code', 'Account', 'Debit', 'Credit', 'Balance'],
                  trialBalance.rows.map((r) => [r.code, r.name, r.totalDebit, r.totalCredit, r.netBalance]),
                  'financial-report.csv',
                );
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {/* Report Body */}
      <div className="p-5 overflow-x-auto">
        {mode === 'sales' && (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
              <tr>
                <th className="text-start py-2.5 px-3 font-semibold">#</th>
                <th className="text-start py-2.5 px-3 font-semibold">{t.date}</th>
                <th className="text-start py-2.5 px-3 font-semibold">{t.customer}</th>
                <th className="text-start py-2.5 px-3 font-semibold">{t.paymentType}</th>
                <th className="text-start py-2.5 px-3 font-semibold">{t.status}</th>
                <th className="text-end py-2.5 px-3 font-semibold">{t.subtotal}</th>
                <th className="text-end py-2.5 px-3 font-semibold">{t.tax}</th>
                <th className="text-end py-2.5 px-3 font-semibold">{t.netTotal}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredSales.map((inv) => (
                <tr key={inv.id}>
                  <td className="py-2.5 px-3 font-mono text-xs">{inv.no}</td>
                  <td className="py-2.5 px-3 font-mono text-xs">{inv.date}</td>
                  <td className="py-2.5 px-3 font-medium">
                    {db.customers.find((c) => c.id === inv.customerId)?.name ?? (lang === 'ar' ? 'عميل نقدي' : 'Cash')}
                  </td>
                  <td className="py-2.5 px-3 text-xs">{inv.paymentType}</td>
                  <td className="py-2.5 px-3 text-xs">{inv.status === 'posted' ? t.statusPosted : t.statusDraft}</td>
                  <td className="py-2.5 px-3 text-end font-mono tabular-nums">{formatCurrency(inv.subtotal)}</td>
                  <td className="py-2.5 px-3 text-end font-mono tabular-nums">{formatCurrency(inv.taxAmount)}</td>
                  <td className="py-2.5 px-3 text-end font-mono tabular-nums font-bold">{formatCurrency(inv.netAmount)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-slate-50 border-t border-slate-200 font-bold text-xs">
              <tr>
                <td colSpan={7} className="py-3 px-3">{t.total}</td>
                <td className="py-3 px-3 text-end font-mono tabular-nums text-sm">
                  {formatCurrency(filteredSales.reduce((s, i) => s + i.netAmount, 0))}
                </td>
              </tr>
            </tfoot>
          </table>
        )}

        {mode === 'products' && (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
              <tr>
                <th className="text-start py-2.5 px-3 font-semibold">#</th>
                <th className="text-start py-2.5 px-3 font-semibold">{t.product}</th>
                <th className="text-start py-2.5 px-3 font-semibold">{lang === 'ar' ? 'التصنيف' : 'Category'}</th>
                <th className="text-end py-2.5 px-3 font-semibold">{lang === 'ar' ? 'الكمية المتوفرة' : 'Available Qty'}</th>
                <th className="text-end py-2.5 px-3 font-semibold">{lang === 'ar' ? 'سعر البيع' : 'Sale Price'}</th>
                <th className="text-end py-2.5 px-3 font-semibold">{lang === 'ar' ? 'سعر التكلفة' : 'Cost Price'}</th>
                <th className="text-end py-2.5 px-3 font-semibold">{lang === 'ar' ? 'قيمة المخزون' : 'Stock Value'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredProducts.map((p) => {
                const whFilter = selectedWarehouseId === 'all' ? undefined : Number(selectedWarehouseId);
                const qty = getProductTotalStock(db, p.id, whFilter);
                const base = db.productUnits.find((pu) => pu.productId === p.id && pu.isBaseUnit) ?? db.productUnits.find((pu) => pu.productId === p.id);
                const cost = base?.costPrice ?? 0;
                return (
                  <tr key={p.id}>
                    <td className="py-2.5 px-3 font-mono text-xs">{p.no}</td>
                    <td className="py-2.5 px-3 font-medium">{p.name}</td>
                    <td className="py-2.5 px-3 text-xs text-slate-500">
                      {db.categories.find((c) => c.id === p.categoryId)?.name ?? '-'}
                    </td>
                    <td className="py-2.5 px-3 text-end font-mono tabular-nums font-semibold">{formatNumber(qty, 2)}</td>
                    <td className="py-2.5 px-3 text-end font-mono tabular-nums">{formatCurrency(base?.salePrice ?? 0)}</td>
                    <td className="py-2.5 px-3 text-end font-mono tabular-nums">{formatCurrency(cost)}</td>
                    <td className="py-2.5 px-3 text-end font-mono tabular-nums font-bold">{formatCurrency(qty * cost)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}

        {(mode === 'customers' || mode === 'suppliers') && (
          <div className="space-y-6">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="text-start py-2.5 px-3 font-semibold">#</th>
                  <th className="text-start py-2.5 px-3 font-semibold">{t.name}</th>
                  <th className="text-start py-2.5 px-3 font-semibold">{t.phone}</th>
                  <th className="text-end py-2.5 px-3 font-semibold">{t.openingBalance}</th>
                  <th className="text-end py-2.5 px-3 font-semibold">{t.currentBalance}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(mode === 'customers' ? db.customers : db.suppliers)
                  .filter((p) => {
                    const sel = mode === 'customers' ? selectedCustomerId : selectedSupplierId;
                    return sel === 'all' || p.id === Number(sel);
                  })
                  .map((p) => (
                    <tr key={p.id}>
                      <td className="py-2.5 px-3 font-mono text-xs">{p.no}</td>
                      <td className="py-2.5 px-3 font-medium">{p.name}</td>
                      <td className="py-2.5 px-3 font-mono text-xs">{p.phone || '-'}</td>
                      <td className="py-2.5 px-3 text-end font-mono tabular-nums">{formatCurrency(p.openingBalance)}</td>
                      <td className="py-2.5 px-3 text-end font-mono tabular-nums font-bold">{formatCurrency(p.currentBalance)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>

            {((mode === 'customers' && selectedCustomerId !== 'all') ||
              (mode === 'suppliers' && selectedSupplierId !== 'all')) && (
              <div className="space-y-2 pt-4 border-t border-slate-200">
                <h3 className="text-sm font-bold text-slate-900">
                  {lang === 'ar' ? 'كشف الحساب التفصيلي' : 'Detailed Account Statement'}
                </h3>
                <table className="w-full text-xs border border-slate-200">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="text-start p-2">{t.date}</th>
                      <th className="text-start p-2">{t.code}</th>
                      <th className="text-start p-2">{lang === 'ar' ? 'البيان' : 'Description'}</th>
                      <th className="text-end p-2">{t.debit}</th>
                      <th className="text-end p-2">{t.credit}</th>
                      <th className="text-end p-2">{t.balance}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {computePartyStatement(
                      db,
                      mode === 'customers' ? 'customer' : 'supplier',
                      Number(mode === 'customers' ? selectedCustomerId : selectedSupplierId),
                    ).map((line, i) => (
                      <tr key={i}>
                        <td className="p-2 font-mono">{line.date}</td>
                        <td className="p-2 font-mono">{line.reference}</td>
                        <td className="p-2">{line.description}</td>
                        <td className="p-2 text-end font-mono tabular-nums">{formatCurrency(line.debit)}</td>
                        <td className="p-2 text-end font-mono tabular-nums">{formatCurrency(line.credit)}</td>
                        <td className="p-2 text-end font-mono tabular-nums font-bold">{formatCurrency(line.runningBalance)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {mode === 'financial' && financialTab === 'trial' && (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
              <tr>
                <th className="text-start py-2.5 px-3 font-semibold">{t.code}</th>
                <th className="text-start py-2.5 px-3 font-semibold">{lang === 'ar' ? 'اسم الحساب' : 'Account'}</th>
                <th className="text-end py-2.5 px-3 font-semibold">{lang === 'ar' ? 'مجموع المدين' : 'Total Debit'}</th>
                <th className="text-end py-2.5 px-3 font-semibold">{lang === 'ar' ? 'مجموع الدائن' : 'Total Credit'}</th>
                <th className="text-end py-2.5 px-3 font-semibold">{lang === 'ar' ? 'صافي الرصيد' : 'Net Balance'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {trialBalance.rows.map((r) => (
                <tr key={r.accountId}>
                  <td className="py-2.5 px-3 font-mono text-xs text-slate-500">{r.code}</td>
                  <td className="py-2.5 px-3 font-medium text-slate-900">{lang === 'ar' ? r.name : r.nameEn}</td>
                  <td className="py-2.5 px-3 text-end font-mono tabular-nums">{formatCurrency(r.totalDebit)}</td>
                  <td className="py-2.5 px-3 text-end font-mono tabular-nums">{formatCurrency(r.totalCredit)}</td>
                  <td className="py-2.5 px-3 text-end font-mono tabular-nums font-bold">{formatCurrency(r.netBalance)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-slate-50 border-t border-slate-200 font-bold text-xs">
              <tr>
                <td colSpan={2} className="py-3 px-3">
                  {t.total} ({trialBalance.isBalanced ? (lang === 'ar' ? 'متوازن' : 'Balanced') : (lang === 'ar' ? 'غير متوازن' : 'Unbalanced')})
                </td>
                <td className="py-3 px-3 text-end font-mono tabular-nums text-sm">{formatCurrency(trialBalance.grandDebit)}</td>
                <td className="py-3 px-3 text-end font-mono tabular-nums text-sm">{formatCurrency(trialBalance.grandCredit)}</td>
                <td className="py-3 px-3" />
              </tr>
            </tfoot>
          </table>
        )}

        {mode === 'financial' && financialTab === 'income' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="border border-slate-200 rounded-lg p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">
                {lang === 'ar' ? 'قائمة الدخل (الأرباح والخسائر)' : 'Income Statement (P&L)'}
              </h3>
              <div className="space-y-2 text-sm divide-y divide-slate-100">
                <div className="pt-2 flex justify-between">
                  <span className="text-slate-600">{lang === 'ar' ? 'إجمالي المبيعات' : 'Gross Sales'}</span>
                  <span className="font-mono tabular-nums">{formatCurrency(summary.totalRevenue)}</span>
                </div>
                <div className="pt-2 flex justify-between">
                  <span className="text-slate-600">{lang === 'ar' ? 'مردود المبيعات' : 'Sales Returns'}</span>
                  <span className="font-mono tabular-nums text-rose-700">({formatCurrency(summary.totalSalesReturns)})</span>
                </div>
                <div className="pt-2 flex justify-between font-semibold">
                  <span>{lang === 'ar' ? 'صافي الإيرادات' : 'Net Revenue'}</span>
                  <span className="font-mono tabular-nums">{formatCurrency(summary.netRevenue)}</span>
                </div>
                <div className="pt-2 flex justify-between">
                  <span className="text-slate-600">{lang === 'ar' ? 'تكلفة المبيعات' : 'COGS'}</span>
                  <span className="font-mono tabular-nums">{formatCurrency(summary.totalCogs)}</span>
                </div>
                <div className="pt-2 flex justify-between font-bold text-base text-teal-800">
                  <span>{lang === 'ar' ? 'صافي الربح' : 'Net Profit'}</span>
                  <span className="font-mono tabular-nums">{formatCurrency(summary.netProfit)}</span>
                </div>
              </div>
            </div>

            <div className="border border-slate-200 rounded-lg p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">
                {lang === 'ar' ? 'ملخص المركز المالي' : 'Balance Sheet Summary'}
              </h3>
              <div className="space-y-2 text-sm divide-y divide-slate-100">
                <div className="pt-2 flex justify-between font-semibold">
                  <span>{lang === 'ar' ? 'إجمالي الأصول' : 'Total Assets'}</span>
                  <span className="font-mono tabular-nums">{formatCurrency(summary.totalAssets)}</span>
                </div>
                <div className="pt-2 flex justify-between">
                  <span className="text-slate-600">{lang === 'ar' ? 'إجمالي الخصوم' : 'Total Liabilities'}</span>
                  <span className="font-mono tabular-nums">{formatCurrency(summary.totalLiabilities)}</span>
                </div>
                <div className="pt-2 flex justify-between">
                  <span className="text-slate-600">{lang === 'ar' ? 'حقوق الملكية + الأرباح' : 'Equity + Retained Profit'}</span>
                  <span className="font-mono tabular-nums">{formatCurrency(summary.totalEquity)}</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {mode === 'financial' && financialTab === 'movements' && (
          <table className="w-full text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
              <tr>
                <th className="text-start py-2.5 px-3 font-semibold">{t.date}</th>
                <th className="text-start py-2.5 px-3 font-semibold">{t.product}</th>
                <th className="text-start py-2.5 px-3 font-semibold">{lang === 'ar' ? 'نوع الحركة' : 'Movement'}</th>
                <th className="text-end py-2.5 px-3 font-semibold">{lang === 'ar' ? 'وارد' : 'In'}</th>
                <th className="text-end py-2.5 px-3 font-semibold">{lang === 'ar' ? 'صادر' : 'Out'}</th>
                <th className="text-end py-2.5 px-3 font-semibold">{lang === 'ar' ? 'الرصيد بعد' : 'After Qty'}</th>
                <th className="text-start py-2.5 px-3 font-semibold">{t.notes}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {db.stockMovements.map((m) => (
                <tr key={m.id}>
                  <td className="py-2 px-3 font-mono">{m.date}</td>
                  <td className="py-2 px-3 font-medium">{db.products.find((p) => p.id === m.productId)?.name}</td>
                  <td className="py-2 px-3 font-mono">{m.movementType}</td>
                  <td className="py-2 px-3 text-end font-mono tabular-nums text-emerald-700">{formatNumber(m.quantityBaseIn, 2)}</td>
                  <td className="py-2 px-3 text-end font-mono tabular-nums text-rose-700">{formatNumber(m.quantityBaseOut, 2)}</td>
                  <td className="py-2 px-3 text-end font-mono tabular-nums font-semibold">{formatNumber(m.afterQtyBase, 2)}</td>
                  <td className="py-2 px-3 text-slate-600">{m.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {mode === 'financial' && financialTab === 'audit' && (
          <table className="w-full text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
              <tr>
                <th className="text-start py-2.5 px-3 font-semibold">{lang === 'ar' ? 'الوقت' : 'Timestamp'}</th>
                <th className="text-start py-2.5 px-3 font-semibold">{lang === 'ar' ? 'الجدول' : 'Table'}</th>
                <th className="text-start py-2.5 px-3 font-semibold">{lang === 'ar' ? 'العملية' : 'Action'}</th>
                <th className="text-start py-2.5 px-3 font-semibold">{lang === 'ar' ? 'التفاصيل' : 'Summary'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {db.auditLogs.map((log) => (
                <tr key={log.id}>
                  <td className="py-2 px-3 font-mono text-slate-500">{log.createdAt.replace('T', ' ').slice(0, 19)}</td>
                  <td className="py-2 px-3 font-mono">{log.tableName}</td>
                  <td className="py-2 px-3 font-semibold">{log.action}</td>
                  <td className="py-2 px-3 text-slate-800">{log.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
