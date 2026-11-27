import React, { useState } from 'react';
import {
  AlertCircle,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Lock,
  LogIn,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import type { Language, User } from '../types/erp';
import { getText } from '../lib/i18n';
import { apiRequest } from '../lib/api';

interface LoginScreenProps {
  lang: Language;
  needsAdminSetup: boolean;
  onToggleLang: () => void;
  onLoginSuccess: (payload: { token: string; user: User }) => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  lang,
  needsAdminSetup,
  onToggleLang,
  onLoginSuccess,
}) => {
  const t = getText(lang);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!username.trim() || !password) {
      setError(
        lang === 'ar' ? 'يرجى إدخال اسم المستخدم وكلمة المرور' : 'Please enter your username and password',
      );
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: User }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: username.trim(), password }),
      });
      onLoginSuccess(res);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleSetupAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password.length < 6) {
      setError(
        lang === 'ar'
          ? 'يجب أن تتكون كلمة المرور من 6 أحرف على الأقل'
          : 'Password must be at least 6 characters long',
      );
      return;
    }
    if (password !== confirmPassword) {
      setError(
        lang === 'ar' ? 'كلمتا المرور غير متطابقتين' : 'Passwords do not match',
      );
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: User }>('/api/auth/setup-admin', {
        method: 'POST',
        body: JSON.stringify({ password }),
      });
      onLoginSuccess(res);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const toggleLanguage = () => {
    setError('');
    onToggleLang();
  };

  return (
    <div className="min-h-screen bg-slate-50 grid grid-cols-1 lg:grid-cols-12">
      {/* Authentication Form Column */}
      <section className="lg:col-span-5 bg-white flex flex-col justify-between p-6 sm:p-10 lg:p-14 border-b lg:border-b-0 lg:border-e border-slate-200">
        {/* Top Bar: Brand + Language Switch */}
        <header className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-teal-700 text-white flex items-center justify-center font-bold text-base shrink-0">
              م
            </div>
            <span className="font-bold text-lg text-slate-900 tracking-tight whitespace-nowrap">
              {t.appName}
            </span>
          </div>

          <button
            type="button"
            onClick={toggleLanguage}
            className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            <Globe className="w-3.5 h-3.5" />
            <span>{lang === 'ar' ? 'EN' : 'عربي'}</span>
          </button>
        </header>

        {/* Main Auth Card Content */}
        <div className="w-full max-w-md mx-auto my-auto py-8 space-y-6">
          <div className="space-y-2">
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight text-balance">
              {needsAdminSetup ? t.setupAdminTitle : t.loginTitle}
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              {needsAdminSetup ? t.setupAdminSubtitle : t.loginSubtitle}
            </p>
          </div>

          {needsAdminSetup ? (
            <form onSubmit={handleSetupAdminSubmit} className="space-y-4" noValidate>
              <div className="p-3.5 rounded-lg border border-teal-200 bg-teal-50/70 text-xs text-teal-900 leading-relaxed flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                <span>
                  {lang === 'ar'
                    ? 'التشغيل الأول: اختر كلمة مرور قوية لحساب مدير النظام (admin) لتأمين الدخول وحماية البيانات المحاسبية.'
                    : 'First launch: choose a password (min 6 characters) for the primary administrator account (admin) to secure workspace access.'}
                </span>
              </div>

              <div>
                <label htmlFor="setup-username" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t.username}
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-slate-400 absolute top-3 start-3 pointer-events-none" />
                  <input
                    id="setup-username"
                    type="text"
                    value="admin"
                    disabled
                    className="w-full ps-9 pe-3 py-2.5 text-sm font-mono bg-slate-100 text-slate-700 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="setup-password" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t.password}
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute top-3 start-3 pointer-events-none" />
                  <input
                    id="setup-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="new-password"
                    required
                    minLength={6}
                    placeholder={lang === 'ar' ? '6 أحرف على الأقل' : 'At least 6 characters'}
                    className="w-full ps-9 pe-11 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? t.hidePassword : t.showPassword}
                    className="absolute top-1.5 end-1.5 p-2 text-slate-500 hover:text-slate-800 rounded-md transition-colors"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="setup-confirm" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t.confirmPassword}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute top-3 start-3 pointer-events-none" />
                  <input
                    id="setup-confirm"
                    type={showConfirm ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    autoComplete="new-password"
                    required
                    minLength={6}
                    placeholder={lang === 'ar' ? 'أعد إدخال كلمة المرور' : 'Re-enter password'}
                    className="w-full ps-9 pe-11 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirm((prev) => !prev)}
                    aria-label={showConfirm ? t.hidePassword : t.showPassword}
                    className="absolute top-1.5 end-1.5 p-2 text-slate-500 hover:text-slate-800 rounded-md transition-colors"
                  >
                    {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="p-3 text-xs font-medium text-rose-800 bg-rose-50 border border-rose-200 rounded-lg flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>{loading ? (lang === 'ar' ? 'جاري الحفظ...' : 'Saving...') : t.setupAdminSubmit}</span>
              </button>
            </form>
          ) : (
            <form onSubmit={handleLoginSubmit} className="space-y-4" noValidate>
              <div>
                <label htmlFor="login-user" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t.usernameOrEmail}
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-slate-400 absolute top-3 start-3 pointer-events-none" />
                  <input
                    id="login-user"
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    autoComplete="username"
                    required
                    placeholder={lang === 'ar' ? 'مثال: admin' : 'e.g. admin'}
                    className="w-full ps-9 pe-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="login-pass" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t.password}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute top-3 start-3 pointer-events-none" />
                  <input
                    id="login-pass"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                    required
                    placeholder="••••••••"
                    className="w-full ps-9 pe-11 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? t.hidePassword : t.showPassword}
                    className="absolute top-1.5 end-1.5 p-2 text-slate-500 hover:text-slate-800 rounded-md transition-colors"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="p-3 text-xs font-medium text-rose-800 bg-rose-50 border border-rose-200 rounded-lg flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
              >
                <LogIn className="w-4 h-4 shrink-0" />
                <span>{loading ? (lang === 'ar' ? 'جاري التحقق...' : 'Signing in...') : t.signIn}</span>
              </button>
            </form>
          )}
        </div>

        {/* Quiet Footer */}
        <footer className="pt-4 border-t border-slate-100 flex items-center gap-2 text-xs text-slate-500">
          <span className="font-medium text-slate-700 whitespace-nowrap">{t.appName}</span>
          <span aria-hidden="true">·</span>
          <span className="truncate">{t.appSubtitle}</span>
        </footer>
      </section>

      {/* Brand & Accounting Architecture Showcase Column */}
      <aside
        aria-label={lang === 'ar' ? 'لمحة عن النظام' : 'System Overview'}
        className="lg:col-span-7 hidden lg:flex flex-col justify-between bg-slate-900 text-slate-100 p-12 xl:p-16 relative overflow-hidden"
      >
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[linear-gradient(to_right,rgba(148,163,184,0.06)_1px,transparent_1px),linear-gradient(to_bottom,rgba(148,163,184,0.06)_1px,transparent_1px)] bg-[size:48px_48px] pointer-events-none"
        />

        <div className="relative space-y-4 max-w-2xl">
          <div className="flex items-center gap-2 text-xs font-medium text-teal-400">
            <span>{t.appSubtitle}</span>
            <span aria-hidden="true">·</span>
            <span>{lang === 'ar' ? 'معايير القيد المزدوج' : 'Double-Entry Ledger'}</span>
          </div>
          <h2 className="text-3xl xl:text-4xl font-bold text-white leading-tight text-balance">
            {lang === 'ar'
              ? 'إدارة محاسبية ومخزنية مترابطة بدقة عالية'
              : 'Unified accounting and inventory control with double-entry precision'}
          </h2>
          <p className="text-sm text-slate-300 leading-relaxed max-w-xl">
            {lang === 'ar'
              ? 'ترحيل فوري لفواتير المبيعات والمشتريات، ضبط آلي لتكلفة المخزون المرجحة، وتقارير مالية جاهزة للمراجعة والتدقيق.'
              : 'Post sales and purchase invoices with automated journal entries, weighted stock valuation, and audit-ready financial reports.'}
          </p>
        </div>

        {/* Grounded Ledger Preview Surface (Single Elevation) */}
        <div className="relative my-8 bg-slate-800/75 border border-slate-700/80 rounded-xl p-6 max-w-2xl space-y-4">
          <div className="flex items-center justify-between gap-4 border-b border-slate-700/80 pb-3">
            <span className="text-sm font-semibold text-white">
              {lang === 'ar' ? 'نموذج ترحيل القيد المحاسبي' : 'Automated Posting Preview'}
            </span>
            <span dir="ltr" className="text-xs font-mono tabular-nums text-slate-400">#JE-104</span>
          </div>

          <div className="overflow-hidden">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-slate-400 border-b border-slate-700/60">
                  <th className="text-start py-2 font-medium">{lang === 'ar' ? 'الحساب' : 'Account'}</th>
                  <th className="text-start py-2 font-medium">{lang === 'ar' ? 'البيان' : 'Memo'}</th>
                  <th className="text-end py-2 font-medium">{t.debit}</th>
                  <th className="text-end py-2 font-medium">{t.credit}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700/40 text-slate-200">
                <tr>
                  <td className="py-2.5">
                    <span className="font-mono tabular-nums text-slate-300">1101</span>
                    <span className="mx-1.5 text-slate-500" aria-hidden="true">·</span>
                    <span>{lang === 'ar' ? 'الصندوق' : 'Cash'}</span>
                  </td>
                  <td className="py-2.5 text-slate-300">{lang === 'ar' ? 'تحصيل مبيعات نقدية' : 'Cash sale receipt'}</td>
                  <td className="py-2.5 text-end font-mono tabular-nums">1,150.00</td>
                  <td className="py-2.5 text-end font-mono tabular-nums text-slate-400">0.00</td>
                </tr>
                <tr>
                  <td className="py-2.5">
                    <span className="font-mono tabular-nums text-slate-300">3101</span>
                    <span className="mx-1.5 text-slate-500" aria-hidden="true">·</span>
                    <span>{lang === 'ar' ? 'المبيعات' : 'Sales'}</span>
                  </td>
                  <td className="py-2.5 text-slate-300">{lang === 'ar' ? 'إيراد مبيعات الأصناف' : 'Goods revenue'}</td>
                  <td className="py-2.5 text-end font-mono tabular-nums text-slate-400">0.00</td>
                  <td className="py-2.5 text-end font-mono tabular-nums">1,000.00</td>
                </tr>
                <tr>
                  <td className="py-2.5">
                    <span className="font-mono tabular-nums text-slate-300">6101</span>
                    <span className="mx-1.5 text-slate-500" aria-hidden="true">·</span>
                    <span>{lang === 'ar' ? 'ضريبة المخرجات' : 'Output VAT'}</span>
                  </td>
                  <td className="py-2.5 text-slate-300">{lang === 'ar' ? 'ضريبة القيمة المضافة 15%' : 'VAT 15%'}</td>
                  <td className="py-2.5 text-end font-mono tabular-nums text-slate-400">0.00</td>
                  <td className="py-2.5 text-end font-mono tabular-nums">150.00</td>
                </tr>
              </tbody>
              <tfoot>
                <tr className="border-t border-slate-600 text-white font-semibold">
                  <td colSpan={2} className="pt-3">{lang === 'ar' ? 'الإجمالي المتوازن' : 'Balanced Total'}</td>
                  <td className="pt-3 text-end font-mono tabular-nums text-teal-400">1,150.00</td>
                  <td className="pt-3 text-end font-mono tabular-nums text-teal-400">1,150.00</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* Bottom Feature Grid */}
        <div className="relative border-t border-slate-800 pt-6 grid grid-cols-3 gap-6 max-w-2xl">
          <div className="space-y-1">
            <div className="text-xs font-semibold text-white">
              {lang === 'ar' ? 'تعدد الفروع والمستودعات' : 'Multi-Branch Stock'}
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              {lang === 'ar' ? 'تتبع الأرصدة والوحدات والتكلفة في كل مستودع.' : 'Track balances, units, and cost per warehouse.'}
            </p>
          </div>
          <div className="space-y-1">
            <div className="text-xs font-semibold text-white">
              {lang === 'ar' ? 'قيود يومية متوازنة' : 'Balanced Ledgers'}
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              {lang === 'ar' ? 'ترحيل تلقائي للفواتير والمردودات والجرد.' : 'Automated posting for invoices and stock counts.'}
            </p>
          </div>
          <div className="space-y-1">
            <div className="text-xs font-semibold text-white">
              {lang === 'ar' ? 'جلسات دخول محمية' : 'Verified Sessions'}
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              {lang === 'ar' ? 'توثيق الخادم لجميع العمليات وسجل التدقيق.' : 'Server-verified tokens and full audit trail.'}
            </p>
          </div>
        </div>
      </aside>
    </div>
  );
};
