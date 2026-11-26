import React from 'react';
import { Globe, Menu, Plus } from 'lucide-react';
import type { Branch, Language } from '../types/erp';
import type { PageId } from './Sidebar';
import { getText } from '../lib/i18n';

interface TopHeaderProps {
  activePage: PageId;
  lang: Language;
  onToggleLang: () => void;
  onOpenMobileMenu: () => void;
  branch?: Branch;
  onQuickNewSale: () => void;
}

const PAGE_BREADCRUMBS: Record<PageId, { section: string; sectionEn: string; titleKey: keyof ReturnType<typeof getText> }> = {
  dashboard: { section: 'النظام المحاسبي', sectionEn: 'ERP Workspace', titleKey: 'navDashboard' },
  customers: { section: 'المبيعات', sectionEn: 'Sales', titleKey: 'navCustomers' },
  'sales-invoices': { section: 'المبيعات', sectionEn: 'Sales', titleKey: 'navSalesInvoices' },
  'sales-returns': { section: 'المبيعات', sectionEn: 'Sales', titleKey: 'navSalesReturns' },
  suppliers: { section: 'المشتريات', sectionEn: 'Purchases', titleKey: 'navSuppliers' },
  'purchase-invoices': { section: 'المشتريات', sectionEn: 'Purchases', titleKey: 'navPurchaseInvoices' },
  'purchase-returns': { section: 'المشتريات', sectionEn: 'Purchases', titleKey: 'navPurchaseReturns' },
  categories: { section: 'إدارة المنتجات', sectionEn: 'Catalog', titleKey: 'navCategories' },
  units: { section: 'إدارة المنتجات', sectionEn: 'Catalog', titleKey: 'navUnits' },
  products: { section: 'إدارة المنتجات', sectionEn: 'Catalog', titleKey: 'navProducts' },
  accounts: { section: 'المحاسبة والمخزون', sectionEn: 'Accounting', titleKey: 'navAccounts' },
  journals: { section: 'المحاسبة والمخزون', sectionEn: 'Accounting', titleKey: 'navJournals' },
  'inventory-count': { section: 'المحاسبة والمخزون', sectionEn: 'Accounting', titleKey: 'navInventoryCount' },
  'report-sales': { section: 'التقارير', sectionEn: 'Reports', titleKey: 'navReportSales' },
  'report-products': { section: 'التقارير', sectionEn: 'Reports', titleKey: 'navReportProducts' },
  'report-customers': { section: 'التقارير', sectionEn: 'Reports', titleKey: 'navReportCustomers' },
  'report-suppliers': { section: 'التقارير', sectionEn: 'Reports', titleKey: 'navReportSuppliers' },
  'report-financial': { section: 'التقارير', sectionEn: 'Reports', titleKey: 'navReportFinancial' },
  'settings-users': { section: 'الإعدادات', sectionEn: 'Settings', titleKey: 'navUsers' },
  'settings-currencies': { section: 'الإعدادات', sectionEn: 'Settings', titleKey: 'navCurrencies' },
  'settings-branches': { section: 'الإعدادات', sectionEn: 'Settings', titleKey: 'navBranches' },
  'settings-warehouses': { section: 'الإعدادات', sectionEn: 'Settings', titleKey: 'navWarehouses' },
};

export const TopHeader: React.FC<TopHeaderProps> = ({
  activePage,
  lang,
  onToggleLang,
  onOpenMobileMenu,
  branch,
  onQuickNewSale,
}) => {
  const t = getText(lang);
  const meta = PAGE_BREADCRUMBS[activePage];

  return (
    <header className="no-print h-14 md:h-16 bg-white border-b border-slate-200 px-4 md:px-6 flex items-center justify-between gap-3 md:gap-6 shrink-0">
      {/* Zone 1: Contextual Breadcrumb + Mobile Menu Toggle */}
      <div className="flex items-center gap-2 text-sm min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label={lang === 'ar' ? 'فتح القائمة' : 'Open menu'}
          className="md:hidden p-2 -ms-2 rounded-lg text-slate-600 hover:bg-slate-100 shrink-0"
        >
          <Menu className="w-5 h-5" />
        </button>
        <span className="text-slate-500 whitespace-nowrap hidden sm:inline">
          {lang === 'ar' ? meta.section : meta.sectionEn}
        </span>
        <span className="text-slate-300 hidden sm:inline" aria-hidden="true">/</span>
        <h1 className="font-bold text-slate-900 truncate">{t[meta.titleKey]}</h1>
        {branch && (
          <>
            <span className="text-slate-300 hidden lg:inline" aria-hidden="true">·</span>
            <span className="text-xs text-slate-500 hidden lg:inline whitespace-nowrap">{branch.name}</span>
          </>
        )}
      </div>

      {/* Zone 2 & 3: Language Switch + 1 Primary Action */}
      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        <button
          type="button"
          onClick={onToggleLang}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Globe className="w-3.5 h-3.5" />
          <span>{lang === 'ar' ? 'EN' : 'عربي'}</span>
        </button>

        <button
          type="button"
          onClick={onQuickNewSale}
          className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>{lang === 'ar' ? 'فاتورة مبيعات' : 'New Sale'}</span>
        </button>
      </div>
    </header>
  );
};
