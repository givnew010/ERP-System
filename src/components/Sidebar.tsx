import React, { useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Building2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Coins,
  FileSpreadsheet,
  FileText,
  FolderTree,
  Home,
  LogOut,
  Package,
  PanelRightClose,
  PanelRightOpen,
  RotateCcw,
  RotateCw,
  Ruler,
  Settings,
  ShoppingBag,
  ShoppingCart,
  Truck,
  UserCheck,
  Users,
  Warehouse as WarehouseIcon,
} from 'lucide-react';
import type { Language, User } from '../types/erp';
import { getText } from '../lib/i18n';
import { DEFAULT_USER_AVATAR } from '../lib/seedData';

export type PageId =
  | 'dashboard'
  | 'customers'
  | 'sales-invoices'
  | 'sales-returns'
  | 'suppliers'
  | 'purchase-invoices'
  | 'purchase-returns'
  | 'categories'
  | 'units'
  | 'products'
  | 'accounts'
  | 'journals'
  | 'inventory-count'
  | 'report-sales'
  | 'report-products'
  | 'report-suppliers'
  | 'report-customers'
  | 'report-financial'
  | 'settings-users'
  | 'settings-currencies'
  | 'settings-branches'
  | 'settings-warehouses';

interface NavGroup {
  id: string;
  labelKey: keyof ReturnType<typeof getText>;
  icon: React.ComponentType<{ className?: string }>;
  items: Array<{
    id: PageId;
    labelKey: keyof ReturnType<typeof getText>;
    icon: React.ComponentType<{ className?: string }>;
  }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    id: 'sales',
    labelKey: 'navSales',
    icon: ShoppingBag,
    items: [
      { id: 'customers', labelKey: 'navCustomers', icon: UserCheck },
      { id: 'sales-invoices', labelKey: 'navSalesInvoices', icon: FileText },
      { id: 'sales-returns', labelKey: 'navSalesReturns', icon: RotateCcw },
    ],
  },
  {
    id: 'purchases',
    labelKey: 'navPurchases',
    icon: ShoppingCart,
    items: [
      { id: 'suppliers', labelKey: 'navSuppliers', icon: Truck },
      { id: 'purchase-invoices', labelKey: 'navPurchaseInvoices', icon: FileSpreadsheet },
      { id: 'purchase-returns', labelKey: 'navPurchaseReturns', icon: RotateCw },
    ],
  },
  {
    id: 'catalog',
    labelKey: 'navProductsSection',
    icon: Package,
    items: [
      { id: 'categories', labelKey: 'navCategories', icon: FolderTree },
      { id: 'units', labelKey: 'navUnits', icon: Ruler },
      { id: 'products', labelKey: 'navProducts', icon: Package },
    ],
  },
  {
    id: 'accounting',
    labelKey: 'navAccountingSection',
    icon: BookOpen,
    items: [
      { id: 'accounts', labelKey: 'navAccounts', icon: FolderTree },
      { id: 'journals', labelKey: 'navJournals', icon: BookOpen },
      { id: 'inventory-count', labelKey: 'navInventoryCount', icon: ClipboardCheck },
    ],
  },
  {
    id: 'reports',
    labelKey: 'navReports',
    icon: BarChart3,
    items: [
      { id: 'report-sales', labelKey: 'navReportSales', icon: BarChart3 },
      { id: 'report-products', labelKey: 'navReportProducts', icon: Package },
      { id: 'report-customers', labelKey: 'navReportCustomers', icon: UserCheck },
      { id: 'report-suppliers', labelKey: 'navReportSuppliers', icon: Truck },
      { id: 'report-financial', labelKey: 'navReportFinancial', icon: FileSpreadsheet },
    ],
  },
  {
    id: 'settings',
    labelKey: 'navSettings',
    icon: Settings,
    items: [
      { id: 'settings-users', labelKey: 'navUsers', icon: Users },
      { id: 'settings-currencies', labelKey: 'navCurrencies', icon: Coins },
      { id: 'settings-branches', labelKey: 'navBranches', icon: Building2 },
      { id: 'settings-warehouses', labelKey: 'navWarehouses', icon: WarehouseIcon },
    ],
  },
];

interface SidebarProps {
  activePage: PageId;
  onSelectPage: (page: PageId) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  user: User;
  onLogout: () => void;
  lang: Language;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activePage,
  onSelectPage,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  user,
  onLogout,
  lang,
}) => {
  const t = getText(lang);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    sales: true,
    purchases: true,
    catalog: true,
    accounting: true,
    reports: false,
    settings: false,
  });

  const toggleGroup = (groupId: string) => {
    setOpenGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  const handleSelect = (page: PageId) => {
    onSelectPage(page);
    onCloseMobile();
  };

  return (
    <>
      {mobileOpen && (
        <div
          onClick={onCloseMobile}
          className="md:hidden fixed inset-0 z-40 bg-slate-900/50"
          aria-hidden="true"
        />
      )}
      <aside
        aria-label={lang === 'ar' ? 'القائمة الجانبية' : 'Sidebar Navigation'}
        className={`no-print ${
          mobileOpen ? 'fixed inset-y-0 start-0 z-50 flex' : 'hidden md:flex md:static'
        } flex-col bg-slate-900 text-slate-200 border-slate-800 shrink-0 ${
          lang === 'ar' ? 'border-l' : 'border-r'
        } ${collapsed ? 'w-[72px]' : 'w-[264px]'}`}
      >
      {/* Brand + Collapse Button */}
      <div className="h-16 px-4 flex items-center justify-between border-b border-slate-800 shrink-0">
        {!collapsed && (
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-teal-600 flex items-center justify-center text-white font-bold text-sm shrink-0">
              م
            </div>
            <span className="font-bold text-base text-white tracking-tight truncate whitespace-nowrap">
              {t.appName}
            </span>
          </div>
        )}
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={collapsed ? t.expandSidebar : t.collapseSidebar}
          title={collapsed ? t.expandSidebar : t.collapseSidebar}
          className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors shrink-0 mx-auto"
        >
          {collapsed ? (
            lang === 'ar' ? <PanelRightOpen className="w-5 h-5" /> : <ChevronRight className="w-5 h-5" />
          ) : (
            lang === 'ar' ? <PanelRightClose className="w-5 h-5" /> : <ChevronLeft className="w-5 h-5" />
          )}
        </button>
      </div>

      {/* Navigation Items */}
      <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-1">
        <button
          type="button"
          onClick={() => handleSelect('dashboard')}
          aria-label={t.navDashboard}
          title={t.navDashboard}
          className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
            activePage === 'dashboard'
              ? 'bg-teal-600 text-white'
              : 'text-slate-300 hover:bg-slate-800 hover:text-white'
          } ${collapsed ? 'justify-center px-0' : ''}`}
        >
          <Home className="w-4 h-4 shrink-0" />
          {!collapsed && <span className="truncate">{t.navDashboard}</span>}
        </button>

        {NAV_GROUPS.map((group) => {
          const GroupIcon = group.icon;
          const isGroupOpen = openGroups[group.id];
          const hasActiveChild = group.items.some((it) => it.id === activePage);

          if (collapsed) {
            return (
              <div key={group.id} className="pt-2 border-t border-slate-800/80 space-y-1">
                {group.items.map((item) => {
                  const ItemIcon = item.icon;
                  const active = activePage === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelect(item.id)}
                      aria-label={t[item.labelKey]}
                      title={t[item.labelKey]}
                      className={`w-full flex items-center justify-center p-2.5 rounded-lg transition-colors ${
                        active
                          ? 'bg-teal-600 text-white'
                          : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      <ItemIcon className="w-4 h-4 shrink-0" />
                    </button>
                  );
                })}
              </div>
            );
          }

          return (
            <div key={group.id} className="pt-1">
              <button
                type="button"
                onClick={() => toggleGroup(group.id)}
                aria-expanded={isGroupOpen}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  hasActiveChild ? 'text-teal-400' : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <GroupIcon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{t[group.labelKey]}</span>
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-150 shrink-0 ${
                    isGroupOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {isGroupOpen && (
                <div className="mt-1 space-y-0.5 pe-1 ps-3">
                  {group.items.map((item) => {
                    const ItemIcon = item.icon;
                    const active = activePage === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onSelectPage(item.id)}
                        className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-teal-600 text-white font-medium'
                            : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                        }`}
                      >
                        <ItemIcon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{t[item.labelKey]}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      {/* Current User Profile + Logout */}
      <div className="p-3 border-t border-slate-800 bg-slate-950/50 shrink-0">
        {!collapsed ? (
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src={user.avatarUrl || DEFAULT_USER_AVATAR}
                alt={user.name}
                referrerPolicy="no-referrer"
                className="w-9 h-9 rounded-lg object-cover border border-slate-700 shrink-0"
              />
              <div className="min-w-0">
                <div className="text-sm font-semibold text-white truncate">{user.name}</div>
                <div className="text-xs text-slate-400 truncate">{user.role}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={onLogout}
              aria-label={t.logout}
              title={t.logout}
              className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition-colors shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2">
            <img
              src={user.avatarUrl || DEFAULT_USER_AVATAR}
              alt={user.name}
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-lg object-cover border border-slate-700"
            />
            <button
              type="button"
              onClick={onLogout}
              aria-label={t.logout}
              title={t.logout}
              className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </aside>
    </>
  );
};
