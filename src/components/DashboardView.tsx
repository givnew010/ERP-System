import React from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BookOpen,
  ClipboardCheck,
  FileText,
  Package,
  ShoppingCart,
  TrendingUp,
} from 'lucide-react';
import type { DatabaseState, Language } from '../types/erp';
import type { PageId } from './Sidebar';
import { computeFinancialSummary, getProductTotalStock } from '../lib/accountingEngine';
import { formatCurrency } from '../lib/api';

interface DashboardViewProps {
  db: DatabaseState;
  lang: Language;
  onNavigate: (page: PageId) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({ db, lang, onNavigate }) => {
  const summary = computeFinancialSummary(db);
  const arBalance = db.customers.reduce((s, c) => s + c.currentBalance, 0);
  const apBalance = db.suppliers.reduce((s, p) => s + p.currentBalance, 0);
  const postedSales = db.salesInvoices.filter((i) => i.status === 'posted');
  const postedPurchases = db.purchaseInvoices.filter((i) => i.status === 'posted');

  const lowStockProducts = db.products
    .map((p) => ({ product: p, qty: getProductTotalStock(db, p.id) }))
    .sort((a, b) => a.qty - b.qty)
    .slice(0, 5);

  const kpis = [
    {
      label: lang === 'ar' ? 'صافي الإيرادات' : 'Net Revenue',
      value: formatCurrency(summary.netRevenue),
      sub: `${postedSales.length} ${lang === 'ar' ? 'فواتير مرحلة' : 'posted sales'}`,
    },
    {
      label: lang === 'ar' ? 'صافي الربح التشغيلي' : 'Net Profit',
      value: formatCurrency(summary.netProfit),
      sub: `${lang === 'ar' ? 'مجمل الربح:' : 'Gross:'} ${formatCurrency(summary.grossProfit)}`,
    },
    {
      label: lang === 'ar' ? 'قيمة المخزون الحالي' : 'Inventory Value',
      value: formatCurrency(summary.stockValuation),
      sub: `${db.products.length} ${lang === 'ar' ? 'أصناف معرفة' : 'catalog items'}`,
    },
    {
      label: lang === 'ar' ? 'ذمم العملاء / الموردين' : 'Receivables / Payables',
      value: formatCurrency(arBalance),
      sub: `${lang === 'ar' ? 'للموردين:' : 'AP:'} ${formatCurrency(apBalance)}`,
    },
  ];

  const shortcuts: Array<{ id: PageId; label: string; desc: string; icon: React.ComponentType<{ className?: string }> }> = [
    {
      id: 'sales-invoices',
      label: lang === 'ar' ? 'فاتورة مبيعات جديدة' : 'Sales Invoice',
      desc: lang === 'ar' ? 'إصدار وترحيل المبيعات' : 'Issue and post sales',
      icon: FileText,
    },
    {
      id: 'purchase-invoices',
      label: lang === 'ar' ? 'فاتورة مشتريات' : 'Purchase Invoice',
      desc: lang === 'ar' ? 'توريد المخزون والموردين' : 'Record supplier purchases',
      icon: ShoppingCart,
    },
    {
      id: 'products',
      label: lang === 'ar' ? 'إدارة المنتجات' : 'Products Catalog',
      desc: lang === 'ar' ? 'الوحدات والأسعار والكميات' : 'Units, pricing and stock',
      icon: Package,
    },
    {
      id: 'inventory-count',
      label: lang === 'ar' ? 'الجرد المخزني' : 'Inventory Count',
      desc: lang === 'ar' ? 'مطابقة الكميات الفعلية' : 'Reconcile physical stock',
      icon: ClipboardCheck,
    },
    {
      id: 'journals',
      label: lang === 'ar' ? 'القيود اليومية' : 'Journal Entries',
      desc: lang === 'ar' ? 'دفتر اليومية والقيود اليدوية' : 'General ledger postings',
      icon: BookOpen,
    },
    {
      id: 'report-financial',
      label: lang === 'ar' ? 'التقارير المالية' : 'Financial Reports',
      desc: lang === 'ar' ? 'ميزان المراجعة وقائمة الدخل' : 'Trial balance & P&L',
      icon: TrendingUp,
    },
  ];

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
            <div className="text-xs font-medium text-slate-500">{kpi.label}</div>
            <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums">{kpi.value}</div>
            <div className="text-xs text-slate-500">{kpi.sub}</div>
          </div>
        ))}
      </div>

      {/* Quick Module Actions */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900">
            {lang === 'ar' ? 'الوصول السريع للعمليات' : 'Quick Operations'}
          </h2>
          <span className="text-xs text-slate-500">
            {lang === 'ar' ? 'اختر الشاشة للبدء المباشر' : 'Jump directly to a module'}
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {shortcuts.map((sc) => {
            const Icon = sc.icon;
            return (
              <button
                key={sc.id}
                type="button"
                onClick={() => onNavigate(sc.id)}
                className="flex items-start gap-3 p-3.5 text-start border border-slate-200 rounded-lg hover:border-teal-600 hover:bg-teal-50/30 transition-colors"
              >
                <div className="w-9 h-9 rounded-lg bg-slate-100 text-teal-700 flex items-center justify-center shrink-0">
                  <Icon className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900">{sc.label}</div>
                  <div className="text-xs text-slate-500 mt-0.5">{sc.desc}</div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Recent Operations + Stock Overview */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              {lang === 'ar' ? 'أحدث الفواتير المسجلة' : 'Recent Invoices'}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('sales-invoices')}
              className="text-xs font-medium text-teal-700 hover:underline"
            >
              {lang === 'ar' ? 'عرض الكل' : 'View All'}
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {[
              ...db.salesInvoices.slice(0, 3).map((inv) => ({
                key: `s-${inv.id}`,
                type: lang === 'ar' ? 'مبيعات' : 'Sale',
                no: inv.no,
                date: inv.date,
                party: db.customers.find((c) => c.id === inv.customerId)?.name ?? (lang === 'ar' ? 'عميل نقدي' : 'Cash'),
                amount: inv.netAmount,
                status: inv.status,
                isSale: true,
              })),
              ...postedPurchases.slice(0, 2).map((inv) => ({
                key: `p-${inv.id}`,
                type: lang === 'ar' ? 'مشتريات' : 'Purchase',
                no: inv.no,
                date: inv.date,
                party: db.suppliers.find((s) => s.id === inv.supplierId)?.name ?? '-',
                amount: inv.netAmount,
                status: inv.status,
                isSale: false,
              })),
            ].map((row) => (
              <div key={row.key} className="px-5 py-3 flex items-center justify-between gap-3 text-sm">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center shrink-0 text-slate-700">
                    {row.isSale ? <ArrowUpRight className="w-4 h-4 text-emerald-600" /> : <ArrowDownLeft className="w-4 h-4 text-amber-600" />}
                  </div>
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 truncate">
                      {row.type} #{row.no} · {row.party}
                    </div>
                    <div className="text-xs text-slate-500 font-mono tabular-nums">
                      {row.date} · {row.status === 'posted' ? (lang === 'ar' ? 'مرحلة' : 'Posted') : (lang === 'ar' ? 'مسودة' : 'Draft')}
                    </div>
                  </div>
                </div>
                <div className="font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                  {formatCurrency(row.amount)}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              {lang === 'ar' ? 'أرصدة المخزون الحالية' : 'Current Stock Levels'}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('products')}
              className="text-xs font-medium text-teal-700 hover:underline"
            >
              {lang === 'ar' ? 'إدارة الأصناف' : 'Manage Products'}
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="text-start py-2.5 px-4 font-semibold">{lang === 'ar' ? 'المنتج' : 'Product'}</th>
                  <th className="text-start py-2.5 px-4 font-semibold">{lang === 'ar' ? 'التصنيف' : 'Category'}</th>
                  <th className="text-end py-2.5 px-4 font-semibold">{lang === 'ar' ? 'الكمية المتوفرة' : 'Qty'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lowStockProducts.map(({ product, qty }) => {
                  const cat = db.categories.find((c) => c.id === product.categoryId);
                  return (
                    <tr key={product.id} className="hover:bg-slate-50/80">
                      <td className="py-2.5 px-4 font-medium text-slate-900">{product.name}</td>
                      <td className="py-2.5 px-4 text-xs text-slate-500">{cat?.name ?? '-'}</td>
                      <td className="py-2.5 px-4 text-end font-mono tabular-nums font-semibold text-slate-900">
                        {qty}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
};
