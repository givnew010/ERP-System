import React, { useState } from 'react';
import { Lock, LogIn, User as UserIcon } from 'lucide-react';
import type { Language, User } from '../types/erp';
import { getText } from '../lib/i18n';
import { apiRequest } from '../lib/api';

interface LoginScreenProps {
  lang: Language;
  onLoginSuccess: (user: User) => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ lang, onLoginSuccess }) => {
  const t = getText(lang);
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('123');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{ user: User }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      });
      onLoginSuccess(res.user);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-8 space-y-6">
        <div className="space-y-2 text-center">
          <div className="w-12 h-12 mx-auto rounded-xl bg-teal-700 text-white flex items-center justify-center font-bold text-xl">
            م
          </div>
          <h1 className="text-xl font-bold text-slate-900">{t.loginTitle}</h1>
          <p className="text-xs text-slate-500">{t.loginSubtitle}</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="login-user" className="block text-xs font-medium text-slate-700 mb-1.5">
              {t.username}
            </label>
            <div className="relative">
              <UserIcon className="w-4 h-4 text-slate-400 absolute top-2.5 start-3" />
              <input
                id="login-user"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                className="w-full ps-9 pe-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
              />
            </div>
          </div>

          <div>
            <label htmlFor="login-pass" className="block text-xs font-medium text-slate-700 mb-1.5">
              {t.password}
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute top-2.5 start-3" />
              <input
                id="login-pass"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="w-full ps-9 pe-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
              />
            </div>
          </div>

          {error && (
            <div className="p-3 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors disabled:opacity-50"
          >
            <LogIn className="w-4 h-4" />
            <span>{t.signIn}</span>
          </button>
        </form>

        <div className="pt-4 border-t border-slate-100 text-xs text-slate-500 text-center">
          <span>{lang === 'ar' ? 'بيانات الدخول التجريبية: admin / 123' : 'Demo credentials: admin / 123'}</span>
        </div>
      </div>
    </div>
  );
};
