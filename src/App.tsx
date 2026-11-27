import { useCallback, useEffect, useState } from 'react';
import type { DatabaseState, Language, User } from './types/erp';
import { apiRequest, setAuthToken, setUnauthorizedHandler } from './lib/api';
import { Sidebar, type PageId } from './components/Sidebar';
import { TopHeader } from './components/TopHeader';
import { DashboardView } from './components/DashboardView';
import { PartnersView } from './components/PartnersView';
import { TaxonomyView } from './components/TaxonomyView';
import { ProductsView } from './components/ProductsView';
import { InvoicesView } from './components/InvoicesView';
import { InventoryCountView } from './components/InventoryCountView';
import { AccountingView } from './components/AccountingView';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { LoginScreen } from './components/LoginScreen';

export default function App() {
  const [db, setDb] = useState<DatabaseState | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [needsAdminSetup, setNeedsAdminSetup] = useState(false);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [error, setError] = useState('');
  const [lang, setLang] = useState<Language>('ar');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activePage, setActivePage] = useState<PageId>('dashboard');
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);

  const clearSessionState = useCallback(() => {
    setAuthToken(null);
    setCurrentUser(null);
    setDb(null);
    setActivePage('dashboard');
  }, []);

  const refreshAuthStatus = useCallback(async () => {
    setAuthChecking(true);
    setError('');
    try {
      const status = await apiRequest<{ needsAdminSetup: boolean }>('/api/auth/status');
      setNeedsAdminSetup(Boolean(status.needsAdminSetup));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setAuthChecking(false);
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearSessionState();
      void refreshAuthStatus();
    });
    return () => {
      setUnauthorizedHandler(null);
    };
  }, [clearSessionState, refreshAuthStatus]);

  useEffect(() => {
    void refreshAuthStatus();
  }, [refreshAuthStatus]);

  const notify = (msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ msg, type });
    setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 4000);
  };

  const handleLoginSuccess = async ({ token, user }: { token: string; user: User }) => {
    setAuthToken(token);
    setCurrentUser(user);
    setNeedsAdminSetup(false);
    setError('');
    setLoadingWorkspace(true);
    try {
      const data = await apiRequest<DatabaseState>('/api/bootstrap');
      setDb(data);
      setActivePage('dashboard');
    } catch (err) {
      clearSessionState();
      setError((err as Error).message);
    } finally {
      setLoadingWorkspace(false);
    }
  };

  const handleLogout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network/401 errors during logout cleanup
    } finally {
      clearSessionState();
      await refreshAuthStatus();
    }
  };

  if (authChecking || loadingWorkspace) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-md space-y-3">
          <div className="h-6 bg-slate-200 rounded animate-pulse w-1/2 mx-auto" />
          <div className="h-32 bg-slate-200/70 rounded-xl animate-pulse" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-rose-200 rounded-xl p-6 max-w-md text-center space-y-3">
          <p className="text-sm font-semibold text-rose-700">{error}</p>
          <button
            type="button"
            onClick={() => void refreshAuthStatus()}
            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg"
          >
            {lang === 'ar' ? 'إعادة المحاولة' : 'Retry'}
          </button>
        </div>
      </div>
    );
  }

  if (!currentUser || !db) {
    return (
      <LoginScreen
        lang={lang}
        needsAdminSetup={needsAdminSetup}
        onToggleLang={() => setLang((prev) => (prev === 'ar' ? 'en' : 'ar'))}
        onLoginSuccess={(payload) => void handleLoginSuccess(payload)}
      />
    );
  }

  const activeBranch = db.branches.find((b) => b.id === currentUser.branchId) ?? db.branches[0];

  const renderPage = () => {
    switch (activePage) {
      case 'dashboard':
        return <DashboardView db={db} lang={lang} onNavigate={setActivePage} />;
      case 'customers':
        return (
          <PartnersView
            key="customers"
            mode="customer"
            db={db}
            lang={lang}
            currentUserId={currentUser.id}
            onDbChange={setDb}
            onNotify={notify}
          />
        );
      case 'suppliers':
        return (
          <PartnersView
            key="suppliers"
            mode="supplier"
            db={db}
            lang={lang}
            currentUserId={currentUser.id}
            onDbChange={setDb}
            onNotify={notify}
          />
        );
      case 'categories':
        return (
          <TaxonomyView
            key="categories"
            mode="category"
            db={db}
            lang={lang}
            currentUserId={currentUser.id}
            onDbChange={setDb}
            onNotify={notify}
          />
        );
      case 'units':
        return (
          <TaxonomyView
            key="units"
            mode="unit"
            db={db}
            lang={lang}
            currentUserId={currentUser.id}
            onDbChange={setDb}
            onNotify={notify}
          />
        );
      case 'products':
        return (
          <ProductsView
            db={db}
            lang={lang}
            currentUserId={currentUser.id}
            onDbChange={setDb}
            onNotify={notify}
          />
        );
      case 'sales-invoices':
        return (
          <InvoicesView
            key="sales-invoices"
            mode="sales"
            db={db}
            lang={lang}
            currentUserId={currentUser.id}
            onDbChange={setDb}
            onNotify={notify}
          />
        );
      case 'sales-returns':
        return (
          <InvoicesView
            key="sales-returns"
            mode="sales-return"
            db={db}
            lang={lang}
            currentUserId={currentUser.id}
            onDbChange={setDb}
            onNotify={notify}
          />
        );
      case 'purchase-invoices':
        return (
          <InvoicesView
            key="purchase-invoices"
            mode="purchase"
            db={db}
            lang={lang}
            currentUserId={currentUser.id}
            onDbChange={setDb}
            onNotify={notify}
          />
        );
      case 'purchase-returns':
        return (
          <InvoicesView
            key="purchase-returns"
            mode="purchase-return"
            db={db}
            lang={lang}
            currentUserId={currentUser.id}
            onDbChange={setDb}
            onNotify={notify}
          />
        );
      case 'inventory-count':
        return (
          <InventoryCountView
            db={db}
            lang={lang}
            currentUserId={currentUser.id}
            onDbChange={setDb}
            onNotify={notify}
          />
        );
      case 'accounts':
        return (
          <AccountingView
            key="accounts"
            mode="accounts"
            db={db}
            lang={lang}
            currentUserId={currentUser.id}
            onDbChange={setDb}
            onNotify={notify}
          />
        );
      case 'journals':
        return (
          <AccountingView
            key="journals"
            mode="journals"
            db={db}
            lang={lang}
            currentUserId={currentUser.id}
            onDbChange={setDb}
            onNotify={notify}
          />
        );
      case 'report-sales':
        return <ReportsView key="report-sales" mode="sales" db={db} lang={lang} />;
      case 'report-products':
        return <ReportsView key="report-products" mode="products" db={db} lang={lang} />;
      case 'report-customers':
        return <ReportsView key="report-customers" mode="customers" db={db} lang={lang} />;
      case 'report-suppliers':
        return <ReportsView key="report-suppliers" mode="suppliers" db={db} lang={lang} />;
      case 'report-financial':
        return <ReportsView key="report-financial" mode="financial" db={db} lang={lang} />;
      case 'settings-users':
        return <SettingsView key="users" mode="users" db={db} lang={lang} onDbChange={setDb} onNotify={notify} />;
      case 'settings-currencies':
        return <SettingsView key="currencies" mode="currencies" db={db} lang={lang} onDbChange={setDb} onNotify={notify} />;
      case 'settings-branches':
        return <SettingsView key="branches" mode="branches" db={db} lang={lang} onDbChange={setDb} onNotify={notify} />;
      case 'settings-warehouses':
        return <SettingsView key="warehouses" mode="warehouses" db={db} lang={lang} onDbChange={setDb} onNotify={notify} />;
    }
  };

  return (
    <div className="min-h-screen h-screen bg-slate-50 text-slate-900 flex overflow-hidden">
      <Sidebar
        activePage={activePage}
        onSelectPage={setActivePage}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        user={currentUser}
        onLogout={() => void handleLogout()}
        lang={lang}
      />

      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <TopHeader
          activePage={activePage}
          lang={lang}
          onToggleLang={() => {
            setToast(null);
            setLang((prev) => (prev === 'ar' ? 'en' : 'ar'));
          }}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          branch={activeBranch}
          onQuickNewSale={() => setActivePage('sales-invoices')}
        />

        <main
          className={
            activePage !== 'dashboard' && !activePage.startsWith('report-')
              ? 'flex-1 overflow-y-auto sm:overflow-hidden min-h-0'
              : 'flex-1 p-3 sm:p-5 overflow-y-auto min-h-0'
          }
        >
          {renderPage()}
        </main>
      </div>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`no-print fixed top-3 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-lg border text-xs font-semibold shadow-sm flex items-center gap-3 ${
            toast.type === 'error'
              ? 'bg-rose-50 text-rose-800 border-rose-200'
              : 'bg-emerald-50 text-emerald-800 border-emerald-200'
          }`}
        >
          <span>{toast.msg}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label={lang === 'ar' ? 'إغلاق الإشعار' : 'Dismiss'}
            className="text-current opacity-60 hover:opacity-100"
          >
            ×
          </button>
        </div>
      )}
    </div>
  );
}
