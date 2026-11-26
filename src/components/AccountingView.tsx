import React, { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { Account, DatabaseState, JournalEntry, Language } from '../types/erp';
import { TwoPaneLayout } from './TwoPaneLayout';
import { getText } from '../lib/i18n';
import { apiRequest, formatCurrency } from '../lib/api';

interface AccountingViewProps {
  mode: 'accounts' | 'journals';
  db: DatabaseState;
  lang: Language;
  currentUserId: number;
  onDbChange: (db: DatabaseState) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export const AccountingView: React.FC<AccountingViewProps> = ({
  mode,
  db,
  lang,
  currentUserId,
  onDbChange,
  onNotify,
}) => {
  const t = getText(lang);

  // Chart of Accounts state
  const [accSearch, setAccSearch] = useState('');
  const [accTypeFilter, setAccTypeFilter] = useState('all');
  const [selectedAccId, setSelectedAccId] = useState<number | null>(db.accounts[0]?.id ?? null);
  const [accNew, setAccNew] = useState(false);
  const [accCode, setAccCode] = useState('');
  const [accName, setAccName] = useState('');
  const [accNameEn, setAccNameEn] = useState('');
  const [accType, setAccType] = useState<Account['type']>('ASSET');
  const [accParentId, setAccParentId] = useState<number | ''>(1);

  // Journals state
  const [jSearch, setJSearch] = useState('');
  const [jFilter, setJFilter] = useState('all');
  const [selectedJournalId, setSelectedJournalId] = useState<number | null>(db.journalEntries[0]?.id ?? null);
  const [jNew, setJNew] = useState(false);
  const [jDate, setJDate] = useState(new Date().toISOString().slice(0, 10));
  const [jDesc, setJDesc] = useState('');
  const [jLines, setJLines] = useState<Array<{ accountId: number; debit: number; credit: number; note: string }>>([
    { accountId: 2, debit: 0, credit: 0, note: '' },
    { accountId: 3, debit: 0, credit: 0, note: '' },
  ]);

  const filteredAccounts = useMemo(() => {
    const q = accSearch.trim().toLowerCase();
    return db.accounts.filter((a) => {
      if (accTypeFilter !== 'all' && a.type !== accTypeFilter) return false;
      if (!q) return true;
      return a.code.includes(q) || a.name.toLowerCase().includes(q) || a.nameEn.toLowerCase().includes(q);
    });
  }, [db.accounts, accSearch, accTypeFilter]);

  const activeAccount = db.accounts.find((a) => a.id === selectedAccId) ?? filteredAccounts[0] ?? null;
  const accIdx = activeAccount ? filteredAccounts.findIndex((a) => a.id === activeAccount.id) : -1;

  const filteredJournals = useMemo(() => {
    const q = jSearch.trim().toLowerCase();
    return db.journalEntries.filter((j) => {
      if (jFilter !== 'all' && j.sourceType !== jFilter) return false;
      if (!q) return true;
      return String(j.no).includes(q) || j.description.toLowerCase().includes(q) || j.date.includes(q);
    });
  }, [db.journalEntries, jSearch, jFilter]);

  const activeJournal = db.journalEntries.find((j) => j.id === selectedJournalId) ?? filteredJournals[0] ?? null;
  const jIdx = activeJournal ? filteredJournals.findIndex((j) => j.id === activeJournal.id) : -1;

  if (mode === 'accounts') {
    const handleSaveAccount = async () => {
      try {
        const res = await apiRequest<{ account: Account; db: DatabaseState }>('/api/accounts', {
          method: 'POST',
          body: JSON.stringify({
            code: accCode,
            name: accName,
            nameEn: accNameEn || accName,
            type: accType,
            normalBalance: accType === 'ASSET' || accType === 'EXPENSE' ? 'DEBIT' : 'CREDIT',
            parentId: accParentId === '' ? null : Number(accParentId),
            isLeaf: true,
            userId: currentUserId,
          }),
        });
        onDbChange(res.db);
        setSelectedAccId(res.account.id);
        setAccNew(false);
        onNotify(lang === 'ar' ? 'تمت إضافة الحساب بنجاح' : 'Account added');
      } catch (err) {
        onNotify((err as Error).message, 'error');
      }
    };

    const handleDeleteAccount = async () => {
      if (!activeAccount) return;
      try {
        const res = await apiRequest<{ db: DatabaseState }>(`/api/accounts/${activeAccount.id}`, { method: 'DELETE' });
        onDbChange(res.db);
        setSelectedAccId(res.db.accounts[0]?.id ?? null);
        onNotify(lang === 'ar' ? 'تم حذف الحساب' : 'Account deleted');
      } catch (err) {
        onNotify((err as Error).message, 'error');
      }
    };

    return (
      <TwoPaneLayout
        lang={lang}
        listTitle={lang === 'ar' ? 'الشجرة المحاسبية (1000 - 6000)' : 'Chart of Accounts'}
        searchQuery={accSearch}
        onSearchChange={setAccSearch}
        filterValue={accTypeFilter}
        onFilterChange={setAccTypeFilter}
        filterOptions={[
          { value: 'all', label: t.allStatuses },
          { value: 'ASSET', label: lang === 'ar' ? '1000 الأصول' : 'Assets' },
          { value: 'LIABILITY', label: lang === 'ar' ? '2000 الخصوم' : 'Liabilities' },
          { value: 'REVENUE', label: lang === 'ar' ? '3000 الإيرادات' : 'Revenue' },
          { value: 'EXPENSE', label: lang === 'ar' ? '4000 المصاريف' : 'Expenses' },
          { value: 'EQUITY', label: lang === 'ar' ? '5000 حقوق الملكية' : 'Equity' },
        ]}
        hasPrev={accIdx > 0}
        hasNext={accIdx >= 0 && accIdx < filteredAccounts.length - 1}
        onPrev={() => accIdx > 0 && setSelectedAccId(filteredAccounts[accIdx - 1].id)}
        onNext={() => accIdx < filteredAccounts.length - 1 && setSelectedAccId(filteredAccounts[accIdx + 1].id)}
        listCount={filteredAccounts.length}
        isEditing={accNew}
        isNew={accNew}
        canEdit={false}
        onNew={() => {
          setAccNew(true);
          setAccCode('');
          setAccName('');
          setAccNameEn('');
          setAccType('ASSET');
          setAccParentId(1);
        }}
        onSave={handleSaveAccount}
        onCancel={() => setAccNew(false)}
        onDelete={handleDeleteAccount}
        listContent={filteredAccounts.map((acc) => {
          const selected = activeAccount?.id === acc.id && !accNew;
          return (
            <button
              key={acc.id}
              type="button"
              onClick={() => {
                setSelectedAccId(acc.id);
                setAccNew(false);
              }}
              className={`w-full text-start px-4 py-2.5 transition-colors flex items-center justify-between gap-2 ${
                selected ? 'bg-teal-50/90 text-teal-950' : 'hover:bg-slate-50'
              } ${!acc.isLeaf ? 'bg-slate-50/80 font-bold' : 'ps-7'}`}
            >
              <div className="min-w-0">
                <div className="text-sm text-slate-900 truncate">
                  <span className="font-mono text-xs text-slate-500 me-2">{acc.code}</span>
                  {lang === 'ar' ? acc.name : acc.nameEn}
                </div>
              </div>
              {acc.isLeaf && (
                <span className="text-xs font-mono tabular-nums font-medium text-slate-700 shrink-0">
                  {formatCurrency(acc.balance)}
                </span>
              )}
            </button>
          );
        })}
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">{t.code} *</label>
            <input
              type="text"
              disabled={!accNew}
              value={accNew ? accCode : activeAccount?.code ?? ''}
              onChange={(e) => setAccCode(e.target.value)}
              placeholder="e.g. 4201"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">{t.name} *</label>
            <input
              type="text"
              disabled={!accNew}
              value={accNew ? accName : activeAccount?.name ?? ''}
              onChange={(e) => setAccName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {lang === 'ar' ? 'تصنيف الحساب' : 'Account Type'}
            </label>
            <select
              disabled={!accNew}
              value={accNew ? accType : activeAccount?.type ?? 'ASSET'}
              onChange={(e) => setAccType(e.target.value as Account['type'])}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg disabled:bg-slate-50"
            >
              <option value="ASSET">{lang === 'ar' ? 'أصول' : 'Asset'}</option>
              <option value="LIABILITY">{lang === 'ar' ? 'خصوم' : 'Liability'}</option>
              <option value="EQUITY">{lang === 'ar' ? 'حقوق ملكية' : 'Equity'}</option>
              <option value="REVENUE">{lang === 'ar' ? 'إيرادات' : 'Revenue'}</option>
              <option value="EXPENSE">{lang === 'ar' ? 'مصاريف' : 'Expense'}</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {lang === 'ar' ? 'الحساب الأب' : 'Parent Account'}
            </label>
            <select
              disabled={!accNew}
              value={accNew ? accParentId : activeAccount?.parentId ?? ''}
              onChange={(e) => setAccParentId(e.target.value ? Number(e.target.value) : '')}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg disabled:bg-slate-50"
            >
              <option value="">{lang === 'ar' ? 'رئيسي' : 'Root'}</option>
              {db.accounts
                .filter((a) => !a.isLeaf)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.code} - {lang === 'ar' ? a.name : a.nameEn}
                  </option>
                ))}
            </select>
          </div>
        </div>

        {/* Complete Chart Overview Sub-Table */}
        <div className="pt-4 border-t border-slate-200 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">
            {lang === 'ar' ? 'ملخص أرصدة الحسابات' : 'Accounts Balance Sheet Summary'}
          </h3>
          <div className="border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="text-start py-2.5 px-3 font-semibold">{t.code}</th>
                  <th className="text-start py-2.5 px-3 font-semibold">{t.name}</th>
                  <th className="text-start py-2.5 px-3 font-semibold">{lang === 'ar' ? 'الطبيعة' : 'Normal'}</th>
                  <th className="text-end py-2.5 px-3 font-semibold">{t.balance}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {db.accounts.map((a) => (
                  <tr key={a.id} className={!a.isLeaf ? 'bg-slate-50/70 font-semibold' : ''}>
                    <td className="py-2 px-3 font-mono text-xs text-slate-600">{a.code}</td>
                    <td className="py-2 px-3 text-slate-900">{lang === 'ar' ? a.name : a.nameEn}</td>
                    <td className="py-2 px-3 text-xs text-slate-500">
                      {a.normalBalance === 'DEBIT' ? t.debit : t.credit}
                    </td>
                    <td className="py-2 px-3 text-end font-mono tabular-nums font-semibold text-slate-900">
                      {a.isLeaf ? formatCurrency(a.balance) : '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </TwoPaneLayout>
    );
  }

  // Journal Entries Mode
  const totalDebit = jLines.reduce((s, l) => s + (Number(l.debit) || 0), 0);
  const totalCredit = jLines.reduce((s, l) => s + (Number(l.credit) || 0), 0);

  const handleSaveJournal = async () => {
    try {
      const res = await apiRequest<{ entry: JournalEntry; db: DatabaseState }>('/api/journal-entries', {
        method: 'POST',
        body: JSON.stringify({
          date: jDate,
          description: jDesc,
          userId: currentUserId,
          branchId: 1,
          lines: jLines,
        }),
      });
      onDbChange(res.db);
      setSelectedJournalId(res.entry.id);
      setJNew(false);
      onNotify(lang === 'ar' ? 'تم ترحيل القيد المحاسبي بنجاح' : 'Journal entry posted');
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  return (
    <TwoPaneLayout
      lang={lang}
      listTitle={lang === 'ar' ? 'دفتر القيود اليومية' : 'Journal Entries'}
      searchQuery={jSearch}
      onSearchChange={setJSearch}
      filterValue={jFilter}
      onFilterChange={setJFilter}
      filterOptions={[
        { value: 'all', label: t.allStatuses },
        { value: 'SALE', label: lang === 'ar' ? 'مبيعات' : 'Sales' },
        { value: 'PURCHASE', label: lang === 'ar' ? 'مشتريات' : 'Purchases' },
        { value: 'ADJUSTMENT', label: lang === 'ar' ? 'تسويات جردية' : 'Adjustments' },
        { value: 'MANUAL', label: lang === 'ar' ? 'قيود يدوية' : 'Manual' },
      ]}
      hasPrev={jIdx > 0}
      hasNext={jIdx >= 0 && jIdx < filteredJournals.length - 1}
      onPrev={() => jIdx > 0 && setSelectedJournalId(filteredJournals[jIdx - 1].id)}
      onNext={() => jIdx < filteredJournals.length - 1 && setSelectedJournalId(filteredJournals[jIdx + 1].id)}
      listCount={filteredJournals.length}
      isEditing={jNew}
      isNew={jNew}
      canEdit={false}
      canDelete={false}
      isPosted={!jNew}
      onNew={() => {
        setJNew(true);
        setJDate(new Date().toISOString().slice(0, 10));
        setJDesc('');
        setJLines([
          { accountId: 2, debit: 0, credit: 0, note: '' },
          { accountId: 3, debit: 0, credit: 0, note: '' },
        ]);
      }}
      onSave={handleSaveJournal}
      onCancel={() => setJNew(false)}
      listContent={filteredJournals.map((entry) => {
        const selected = activeJournal?.id === entry.id && !jNew;
        const sumDebit = entry.lines.reduce((s, l) => s + l.debit, 0);
        return (
          <button
            key={entry.id}
            type="button"
            onClick={() => {
              setSelectedJournalId(entry.id);
              setJNew(false);
            }}
            className={`w-full text-start px-4 py-3 transition-colors flex items-center justify-between gap-2 ${
              selected ? 'bg-teal-50/90 text-teal-950' : 'hover:bg-slate-50'
            }`}
          >
            <div className="min-w-0">
              <div className="text-sm font-semibold text-slate-900 truncate">
                #{entry.no} · {entry.description}
              </div>
              <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                {entry.date} · {entry.sourceType}
              </div>
            </div>
            <div className="text-xs font-mono tabular-nums font-semibold text-slate-800 shrink-0">
              {formatCurrency(sumDebit)}
            </div>
          </button>
        );
      })}
    >
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">{t.date}</label>
          <input
            type="date"
            disabled={!jNew}
            value={jNew ? jDate : activeJournal?.date ?? ''}
            onChange={(e) => setJDate(e.target.value)}
            className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg disabled:bg-slate-50"
          />
        </div>
        <div className="md:col-span-2">
          <label className="block text-xs font-medium text-slate-600 mb-1">
            {lang === 'ar' ? 'البيان / الوصف' : 'Description'}
          </label>
          <input
            type="text"
            disabled={!jNew}
            value={jNew ? jDesc : activeJournal?.description ?? ''}
            onChange={(e) => setJDesc(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg disabled:bg-slate-50"
          />
        </div>
      </div>

      <div className="pt-4 border-t border-slate-200 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">
            {lang === 'ar' ? 'تفاصيل أطراف القيد' : 'Journal Lines'}
          </h3>
          {jNew && (
            <button
              type="button"
              onClick={() => setJLines([...jLines, { accountId: 2, debit: 0, credit: 0, note: '' }])}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-teal-700 bg-teal-50 rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t.addRowBtn}</span>
            </button>
          )}
        </div>

        <div className="border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
              <tr>
                <th className="text-start py-2.5 px-3 font-semibold">{lang === 'ar' ? 'الحساب' : 'Account'}</th>
                <th className="text-end py-2.5 px-3 font-semibold">{t.debit}</th>
                <th className="text-end py-2.5 px-3 font-semibold">{t.credit}</th>
                <th className="text-start py-2.5 px-3 font-semibold">{t.notes}</th>
                {jNew && <th className="py-2.5 px-3" />}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(jNew ? jLines : activeJournal?.lines ?? []).map((line, idx) => {
                const acc = db.accounts.find((a) => a.id === line.accountId);
                return (
                  <tr key={idx}>
                    <td className="py-2 px-3">
                      {jNew ? (
                        <select
                          value={line.accountId}
                          onChange={(e) => {
                            const copy = [...jLines];
                            copy[idx] = { ...copy[idx], accountId: Number(e.target.value) };
                            setJLines(copy);
                          }}
                          className="w-full px-2 py-1 text-xs border border-slate-200 rounded"
                        >
                          {db.accounts
                            .filter((a) => a.isLeaf)
                            .map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.code} - {lang === 'ar' ? a.name : a.nameEn}
                              </option>
                            ))}
                        </select>
                      ) : (
                        <span className="font-medium text-slate-900">
                          <span className="font-mono text-xs text-slate-500 me-2">{acc?.code}</span>
                          {lang === 'ar' ? acc?.name : acc?.nameEn}
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-3 text-end font-mono tabular-nums">
                      {jNew ? (
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={line.debit}
                          onChange={(e) => {
                            const copy = [...jLines];
                            copy[idx] = { ...copy[idx], debit: Number(e.target.value), credit: 0 };
                            setJLines(copy);
                          }}
                          className="w-28 px-2 py-1 text-xs text-end font-mono border border-slate-200 rounded"
                        />
                      ) : (
                        formatCurrency(line.debit)
                      )}
                    </td>
                    <td className="py-2 px-3 text-end font-mono tabular-nums">
                      {jNew ? (
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={line.credit}
                          onChange={(e) => {
                            const copy = [...jLines];
                            copy[idx] = { ...copy[idx], credit: Number(e.target.value), debit: 0 };
                            setJLines(copy);
                          }}
                          className="w-28 px-2 py-1 text-xs text-end font-mono border border-slate-200 rounded"
                        />
                      ) : (
                        formatCurrency(line.credit)
                      )}
                    </td>
                    <td className="py-2 px-3 text-xs text-slate-600">
                      {jNew ? (
                        <input
                          type="text"
                          value={line.note}
                          onChange={(e) => {
                            const copy = [...jLines];
                            copy[idx] = { ...copy[idx], note: e.target.value };
                            setJLines(copy);
                          }}
                          className="w-full px-2 py-1 text-xs border border-slate-200 rounded"
                        />
                      ) : (
                        line.note || '-'
                      )}
                    </td>
                    {jNew && (
                      <td className="py-2 px-3 text-center">
                        {jLines.length > 2 && (
                          <button
                            type="button"
                            onClick={() => setJLines(jLines.filter((_, i) => i !== idx))}
                            className="p-1 text-rose-600 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="bg-slate-50 border-t border-slate-200 font-bold text-xs">
              <tr>
                <td className="py-2.5 px-3">{t.total}</td>
                <td className="py-2.5 px-3 text-end font-mono tabular-nums">
                  {formatCurrency(
                    jNew
                      ? totalDebit
                      : (activeJournal?.lines.reduce((s, l) => s + l.debit, 0) ?? 0),
                  )}
                </td>
                <td className="py-2.5 px-3 text-end font-mono tabular-nums">
                  {formatCurrency(
                    jNew
                      ? totalCredit
                      : (activeJournal?.lines.reduce((s, l) => s + l.credit, 0) ?? 0),
                  )}
                </td>
                <td colSpan={jNew ? 2 : 1} className="py-2.5 px-3 text-xs">
                  {jNew && (
                    <span className={Math.abs(totalDebit - totalCredit) < 0.01 && totalDebit > 0 ? 'text-emerald-700' : 'text-rose-700'}>
                      {Math.abs(totalDebit - totalCredit) < 0.01 && totalDebit > 0
                        ? (lang === 'ar' ? 'القيد متوازن' : 'Balanced')
                        : (lang === 'ar' ? 'القيد غير متوازن' : 'Unbalanced')}
                    </span>
                  )}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </TwoPaneLayout>
  );
};
