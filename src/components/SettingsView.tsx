import React, { useMemo, useState } from 'react';
import type { Branch, Currency, DatabaseState, Language, User, Warehouse } from '../types/erp';
import { TwoPaneLayout } from './TwoPaneLayout';
import { getText } from '../lib/i18n';
import { apiRequest } from '../lib/api';

export type SettingsMode = 'users' | 'currencies' | 'branches' | 'warehouses';

interface SettingsViewProps {
  mode: SettingsMode;
  db: DatabaseState;
  lang: Language;
  onDbChange: (db: DatabaseState) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  mode,
  db,
  lang,
  onDbChange,
  onNotify,
}) => {
  const t = getText(lang);
  const records: Array<User | Currency | Branch | Warehouse> =
    mode === 'users'
      ? db.users
      : mode === 'currencies'
        ? db.currencies
        : mode === 'branches'
          ? db.branches
          : db.warehouses;

  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(records[0]?.id ?? null);
  const [isEditing, setIsEditing] = useState(false);
  const [isNew, setIsNew] = useState(false);

  const [name, setName] = useState('');
  const [field2, setField2] = useState('');
  const [field3, setField3] = useState('');
  const [field4, setField4] = useState('');
  const [userPassword, setUserPassword] = useState('');
  const [rate, setRate] = useState(1);
  const [branchId, setBranchId] = useState<number>(db.branches[0]?.id ?? 1);
  const [isDefault, setIsDefault] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((r) => !q || r.name.toLowerCase().includes(q));
  }, [records, search]);

  const active = useMemo(
    () => records.find((r) => r.id === selectedId) ?? filtered[0] ?? null,
    [records, selectedId, filtered],
  );
  const currentIdx = active ? filtered.findIndex((r) => r.id === active.id) : -1;

  const loadRecord = (r: User | Currency | Branch | Warehouse) => {
    setName(r.name);
    setUserPassword('');
    if (mode === 'users') {
      const u = r as User;
      setField2(u.username);
      setField3(u.email);
      setField4(u.role);
      setBranchId(u.branchId ?? 1);
    } else if (mode === 'currencies') {
      const c = r as Currency;
      setField2(c.code);
      setField3(c.symbol);
      setRate(c.exchangeRate);
      setIsDefault(c.isDefault);
    } else if (mode === 'branches') {
      const b = r as Branch;
      setField2(b.address || '');
      setField3(b.phone || '');
      setField4(b.managerName || '');
    } else {
      const w = r as Warehouse;
      setField2(w.address || '');
      setField3(w.phone || '');
      setBranchId(w.branchId ?? 1);
    }
  };

  const handleNew = () => {
    setIsNew(true);
    setIsEditing(true);
    setName('');
    setField2('');
    setField3('');
    setField4(mode === 'users' ? 'محاسب مالي' : '');
    setUserPassword('');
    setRate(1);
    setIsDefault(false);
    setBranchId(db.branches[0]?.id ?? 1);
  };

  const endpoint = `/api/${mode}`;

  const handleSave = async () => {
    try {
      let payload: Record<string, unknown> = { name };
      if (mode === 'users') {
        if (isNew && userPassword.length < 6) {
          onNotify(
            lang === 'ar' ? 'كلمة المرور مطلوبة (6 أحرف على الأقل)' : 'Password is required (min 6 characters)',
            'error',
          );
          return;
        }
        payload = {
          name,
          username: field2,
          email: field3,
          role: field4,
          branchId,
          ...(userPassword ? { password: userPassword } : {}),
        };
      } else if (mode === 'currencies') {
        payload = { name, code: field2, symbol: field3, exchangeRate: rate, isDefault };
      } else if (mode === 'branches') {
        payload = { name, address: field2, phone: field3, managerName: field4 };
      } else {
        payload = { name, address: field2, phone: field3, branchId };
      }

      if (isNew) {
        const res = await apiRequest<{ db: DatabaseState }>(endpoint, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onDbChange(res.db);
        onNotify(lang === 'ar' ? 'تم الحفظ بنجاح' : 'Created');
      } else if (active) {
        const res = await apiRequest<{ db: DatabaseState }>(`${endpoint}/${active.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onDbChange(res.db);
        onNotify(lang === 'ar' ? 'تم التحديث بنجاح' : 'Updated');
      }
      setIsNew(false);
      setIsEditing(false);
      setUserPassword('');
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const handleDelete = async () => {
    if (!active) return;
    try {
      const res = await apiRequest<{ db: DatabaseState }>(`${endpoint}/${active.id}`, { method: 'DELETE' });
      onDbChange(res.db);
      setSelectedId(null);
      onNotify(lang === 'ar' ? 'تم الحذف بنجاح' : 'Deleted');
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const titleMap: Record<SettingsMode, string> = {
    users: t.navUsers,
    currencies: t.navCurrencies,
    branches: t.navBranches,
    warehouses: t.navWarehouses,
  };

  const displayName = isEditing ? name : active?.name ?? '';
  const displayF2 = isEditing
    ? field2
    : active
      ? mode === 'users'
        ? (active as User).username
        : mode === 'currencies'
          ? (active as Currency).code
          : (active as Branch | Warehouse).address || ''
      : '';
  const displayF3 = isEditing
    ? field3
    : active
      ? mode === 'users'
        ? (active as User).email
        : mode === 'currencies'
          ? (active as Currency).symbol
          : (active as Branch | Warehouse).phone || ''
      : '';

  return (
    <TwoPaneLayout
      lang={lang}
      listTitle={titleMap[mode]}
      searchQuery={search}
      onSearchChange={setSearch}
      hasPrev={currentIdx > 0}
      hasNext={currentIdx >= 0 && currentIdx < filtered.length - 1}
      onPrev={() => currentIdx > 0 && (setSelectedId(filtered[currentIdx - 1].id), loadRecord(filtered[currentIdx - 1]))}
      onNext={() =>
        currentIdx < filtered.length - 1 &&
        (setSelectedId(filtered[currentIdx + 1].id), loadRecord(filtered[currentIdx + 1]))
      }
      currentIndex={currentIdx}
      selectedKey={active?.id ?? null}
      listCount={filtered.length}
      hasSelection={Boolean(active)}
      isEditing={isEditing}
      isNew={isNew}
      onNew={handleNew}
      onEdit={() => {
        if (!active) return;
        loadRecord(active);
        setIsNew(false);
        setIsEditing(true);
      }}
      onSave={handleSave}
      onCancel={() => {
        setIsNew(false);
        setIsEditing(false);
        if (active) loadRecord(active);
      }}
      onDelete={handleDelete}
      listContent={
        filtered.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500">{t.noRecords}</div>
        ) : (
          filtered.map((item) => {
            const selected = active?.id === item.id && !isNew;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSelectedId(item.id);
                  setIsNew(false);
                  setIsEditing(false);
                  loadRecord(item);
                }}
                className={`w-full text-start px-3 py-2 rounded-lg text-sm transition-colors flex items-center justify-between gap-2 ${
                  selected
                    ? 'bg-sky-200/80 text-slate-900 font-semibold'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <span className="truncate">
                  <span className="font-mono tabular-nums me-2">{item.no}</span>
                  <span>{item.name}</span>
                </span>
                <span className="text-xs font-mono tabular-nums text-slate-500 shrink-0">
                  {selected ? '—' : ''}
                </span>
              </button>
            );
          })
        )
      }
    >
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <h3 className="text-sm font-bold text-slate-900">
          {lang === 'ar' ? `بيانات ${titleMap[mode]} المحدد` : `Selected ${titleMap[mode]} Details`}
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">{t.name} *</label>
            <input
              type="text"
              disabled={!isEditing}
              value={displayName}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-700 focus:outline-none focus:border-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">
              {mode === 'users'
                ? t.username
                : mode === 'currencies'
                  ? (lang === 'ar' ? 'الرمز الدولي (Code)' : 'Code')
                  : t.address}
            </label>
            <input
              type="text"
              disabled={!isEditing}
              value={displayF2}
              onChange={(e) => setField2(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-600 focus:outline-none focus:border-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">
              {mode === 'users'
                ? t.email
                : mode === 'currencies'
                  ? (lang === 'ar' ? 'رمز العملة' : 'Symbol')
                  : t.phone}
            </label>
            <input
              type="text"
              disabled={!isEditing}
              value={displayF3}
              onChange={(e) => setField3(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-600 focus:outline-none focus:border-blue-600"
            />
          </div>

          {mode === 'users' && (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  {lang === 'ar' ? 'الدور الوظيفي' : 'Role'}
                </label>
                <select
                  disabled={!isEditing}
                  value={isEditing ? field4 : (active as User)?.role ?? 'محاسب مالي'}
                  onChange={(e) => setField4(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-600 focus:outline-none focus:border-blue-600"
                >
                  <option value="مدير النظام">{lang === 'ar' ? 'مدير النظام' : 'System Admin'}</option>
                  <option value="محاسب مالي">{lang === 'ar' ? 'محاسب مالي' : 'Accountant'}</option>
                  <option value="أمين مستودع">{lang === 'ar' ? 'أمين مستودع' : 'Warehouse Keeper'}</option>
                  <option value="مندوب مبيعات">{lang === 'ar' ? 'مندوب مبيعات' : 'Sales Rep'}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  {t.password} {isNew ? '*' : ''}
                </label>
                <input
                  type="password"
                  disabled={!isEditing}
                  value={isEditing ? userPassword : ''}
                  onChange={(e) => setUserPassword(e.target.value)}
                  placeholder={
                    isEditing
                      ? isNew
                        ? (lang === 'ar' ? '6 أحرف على الأقل' : 'Min 6 characters')
                        : (lang === 'ar' ? 'اتركه فارغاً للإبقاء على الحالي' : 'Leave blank to keep current')
                      : (active as User)?.hasPassword
                        ? '••••••••'
                        : (lang === 'ar' ? 'غير معيّنة' : 'Not set')
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-600 focus:outline-none focus:border-blue-600"
                />
              </div>
            </>
          )}

          {mode === 'currencies' && (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                {lang === 'ar' ? 'سعر التحويل' : 'Exchange Rate'}
              </label>
              <input
                type="number"
                step="0.0001"
                disabled={!isEditing}
                value={isEditing ? rate : (active as Currency)?.exchangeRate ?? 1}
                onChange={(e) => setRate(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-600 focus:outline-none focus:border-blue-600"
              />
            </div>
          )}

          {(mode === 'warehouses' || mode === 'users') && (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">{t.branch}</label>
              <select
                disabled={!isEditing}
                value={isEditing ? branchId : (active as Warehouse | User)?.branchId ?? 1}
                onChange={(e) => setBranchId(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-600 focus:outline-none focus:border-blue-600"
              >
                {db.branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* Card 2: Overview Sub-table */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <h3 className="text-sm font-bold text-slate-900">
          {lang === 'ar' ? `جدول ${titleMap[mode]}` : `${titleMap[mode]} Overview`}
        </h3>
        <div className="border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-200/75 border-b border-slate-200 text-xs text-slate-700">
              <tr>
                <th className="text-start py-2.5 px-3 font-bold">#</th>
                <th className="text-start py-2.5 px-3 font-bold">{t.name}</th>
                <th className="text-start py-2.5 px-3 font-bold">
                  {mode === 'users'
                    ? (lang === 'ar' ? 'الدور' : 'Role')
                    : mode === 'currencies'
                      ? (lang === 'ar' ? 'سعر التحويل' : 'Rate')
                      : t.phone}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {records.map((r) => (
                <tr key={r.id} className="odd:bg-white even:bg-slate-100/70">
                  <td className="py-2.5 px-3 font-mono text-xs text-slate-600">{r.no}</td>
                  <td className="py-2.5 px-3 font-medium text-slate-900">{r.name}</td>
                  <td className="py-2.5 px-3 text-xs text-slate-600">
                    {mode === 'users'
                      ? (r as User).role
                      : mode === 'currencies'
                        ? (r as Currency).exchangeRate
                        : (r as Branch | Warehouse).phone || '-'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </TwoPaneLayout>
  );
};
