import React, { useMemo, useState } from 'react';
import type { Customer, DatabaseState, Language, Supplier } from '../types/erp';
import { TwoPaneLayout } from './TwoPaneLayout';
import { ImportModal } from './ImportModal';
import { getText } from '../lib/i18n';
import { computePartyStatement } from '../lib/accountingEngine';
import { apiRequest, formatCurrency } from '../lib/api';

interface PartnersViewProps {
  mode: 'customer' | 'supplier';
  db: DatabaseState;
  lang: Language;
  currentUserId: number;
  onDbChange: (db: DatabaseState) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

interface PartnerFormState {
  name: string;
  phone: string;
  email: string;
  address: string;
  commercialReg: string;
  taxNumber: string;
  partnerType: string;
  openingBalance: number;
  balanceType: 'debit' | 'credit';
  isActive: boolean;
}

export const PartnersView: React.FC<PartnersViewProps> = ({
  mode,
  db,
  lang,
  currentUserId,
  onDbChange,
  onNotify,
}) => {
  const t = getText(lang);
  const records: Array<Customer | Supplier> = mode === 'customer' ? db.customers : db.suppliers;

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedId, setSelectedId] = useState<number | null>(records[0]?.id ?? null);
  const [isEditing, setIsEditing] = useState(false);
  const [isNew, setIsNew] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  const emptyForm = (): PartnerFormState => ({
    name: '',
    phone: '',
    email: '',
    address: '',
    commercialReg: '',
    taxNumber: '',
    partnerType: mode === 'customer' ? 'شركات' : 'مورد عام',
    openingBalance: 0,
    balanceType: mode === 'customer' ? 'debit' : 'credit',
    isActive: true,
  });

  const [form, setForm] = useState<PartnerFormState>(emptyForm());

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((r) => {
      if (statusFilter === 'active' && !r.isActive) return false;
      if (statusFilter === 'stopped' && r.isActive) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        String(r.no).includes(q) ||
        (r.phone || '').includes(q)
      );
    });
  }, [records, search, statusFilter]);

  const activeRecord = useMemo(
    () => records.find((r) => r.id === selectedId) ?? filtered[0] ?? null,
    [records, selectedId, filtered],
  );

  const currentIdx = activeRecord ? filtered.findIndex((r) => r.id === activeRecord.id) : -1;

  const loadIntoForm = (rec: Customer | Supplier) => {
    setForm({
      name: rec.name,
      phone: rec.phone || '',
      email: rec.email || '',
      address: rec.address || '',
      commercialReg: rec.commercialReg || '',
      taxNumber: 'taxNumber' in rec ? rec.taxNumber || '' : '',
      partnerType: 'customerType' in rec ? rec.customerType || '' : 'supplierType' in rec ? rec.supplierType || '' : '',
      openingBalance: rec.openingBalance,
      balanceType: rec.balanceType,
      isActive: rec.isActive,
    });
  };

  const handleSelect = (rec: Customer | Supplier) => {
    setSelectedId(rec.id);
    setIsNew(false);
    setIsEditing(false);
    loadIntoForm(rec);
  };

  const handleNew = () => {
    setIsNew(true);
    setIsEditing(true);
    setForm(emptyForm());
  };

  const handleEdit = () => {
    if (!activeRecord) return;
    loadIntoForm(activeRecord);
    setIsNew(false);
    setIsEditing(true);
  };

  const handleCancel = () => {
    setIsNew(false);
    setIsEditing(false);
    if (activeRecord) loadIntoForm(activeRecord);
  };

  const endpoint = mode === 'customer' ? '/api/customers' : '/api/suppliers';

  const handleSave = async () => {
    if (!form.name.trim()) {
      onNotify(lang === 'ar' ? 'الاسم حقل إلزامي' : 'Name is required', 'error');
      return;
    }
    try {
      const payload = {
        name: form.name,
        phone: form.phone,
        email: form.email,
        address: form.address,
        commercialReg: form.commercialReg,
        taxNumber: form.taxNumber,
        customerType: form.partnerType,
        supplierType: form.partnerType,
        openingBalance: Number(form.openingBalance) || 0,
        balanceType: form.balanceType,
        isActive: form.isActive,
        userId: currentUserId,
      };
      if (isNew) {
        const res = await apiRequest<{ customer?: Customer; supplier?: Supplier; db: DatabaseState }>(endpoint, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onDbChange(res.db);
        const created = res.customer ?? res.supplier;
        if (created) setSelectedId(created.id);
        onNotify(lang === 'ar' ? 'تم الحفظ بنجاح' : 'Saved successfully');
      } else if (activeRecord) {
        const res = await apiRequest<{ db: DatabaseState }>(`${endpoint}/${activeRecord.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onDbChange(res.db);
        onNotify(lang === 'ar' ? 'تم تحديث البيانات بنجاح' : 'Updated successfully');
      }
      setIsNew(false);
      setIsEditing(false);
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const handleDelete = async () => {
    if (!activeRecord) return;
    try {
      const res = await apiRequest<{ db: DatabaseState }>(`${endpoint}/${activeRecord.id}`, {
        method: 'DELETE',
      });
      onDbChange(res.db);
      const remaining = mode === 'customer' ? res.db.customers : res.db.suppliers;
      setSelectedId(remaining[0]?.id ?? null);
      onNotify(lang === 'ar' ? 'تم الحذف بنجاح' : 'Deleted successfully');
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const statement = useMemo(() => {
    if (!activeRecord || isNew) return [];
    return computePartyStatement(db, mode, activeRecord.id);
  }, [db, mode, activeRecord, isNew]);

  const displayData = isEditing ? form : activeRecord ? {
    name: activeRecord.name,
    phone: activeRecord.phone || '',
    email: activeRecord.email || '',
    address: activeRecord.address || '',
    commercialReg: activeRecord.commercialReg || '',
    taxNumber: 'taxNumber' in activeRecord ? activeRecord.taxNumber || '' : '',
    partnerType: 'customerType' in activeRecord ? activeRecord.customerType || '' : 'supplierType' in activeRecord ? activeRecord.supplierType || '' : '',
    openingBalance: activeRecord.openingBalance,
    balanceType: activeRecord.balanceType,
    isActive: activeRecord.isActive,
  } : emptyForm();

  return (
    <>
      <TwoPaneLayout
        lang={lang}
        listTitle={mode === 'customer' ? (lang === 'ar' ? 'العملاء' : 'Customers') : (lang === 'ar' ? 'الموردين' : 'Suppliers')}
        searchQuery={search}
        onSearchChange={setSearch}
        filterValue={statusFilter}
        onFilterChange={setStatusFilter}
        filterOptions={[
          { value: 'all', label: t.allStatuses },
          { value: 'active', label: t.activeOnly },
          { value: 'stopped', label: t.stoppedOnly },
        ]}
        hasPrev={currentIdx > 0}
        hasNext={currentIdx >= 0 && currentIdx < filtered.length - 1}
        onPrev={() => currentIdx > 0 && handleSelect(filtered[currentIdx - 1])}
        onNext={() => currentIdx < filtered.length - 1 && handleSelect(filtered[currentIdx + 1])}
        currentIndex={currentIdx}
        selectedKey={activeRecord?.id ?? null}
        listCount={filtered.length}
        hasSelection={Boolean(activeRecord)}
        isEditing={isEditing}
        isNew={isNew}
        canImport
        onNew={handleNew}
        onEdit={handleEdit}
        onSave={handleSave}
        onCancel={handleCancel}
        onDelete={handleDelete}
        onImport={() => setImportOpen(true)}
        statusBanner={
          activeRecord && !isNew ? (
            <span className="text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg px-3 py-1.5">
              {t.currentBalance}:{' '}
              <strong className="font-mono tabular-nums text-slate-900">
                {formatCurrency(activeRecord.currentBalance)}
              </strong>
            </span>
          ) : null
        }
        listContent={
          filtered.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">{t.noRecords}</div>
          ) : (
            filtered.map((item) => {
              const selected = activeRecord?.id === item.id && !isNew;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item)}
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
        {!activeRecord && !isNew ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
            <p className="text-sm text-slate-500">{t.noRecords}</p>
            <button
              type="button"
              onClick={handleNew}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg"
            >
              {t.newBtn}
            </button>
          </div>
        ) : (
          <>
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <h3 className="text-sm font-bold text-slate-900">
                {mode === 'customer'
                  ? (lang === 'ar' ? 'بيانات العميل المحدد' : 'Selected Customer Details')
                  : (lang === 'ar' ? 'بيانات المورد المحدد' : 'Selected Supplier Details')}
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">
                    {mode === 'customer' ? (lang === 'ar' ? 'اسم العميل' : 'Customer Name') : (lang === 'ar' ? 'اسم المورد' : 'Supplier Name')} *
                  </label>
                  <input
                    type="text"
                    disabled={!isEditing}
                    value={displayData.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-700 focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">{t.phone}</label>
                  <input
                    type="text"
                    disabled={!isEditing}
                    value={displayData.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-600 focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">{t.email}</label>
                  <input
                    type="email"
                    disabled={!isEditing}
                    value={displayData.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-600 focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">{t.address}</label>
                  <input
                    type="text"
                    disabled={!isEditing}
                    value={displayData.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-600 focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">{t.openingBalance}</label>
                  <input
                    type="number"
                    step="0.01"
                    disabled={!isEditing}
                    value={displayData.openingBalance}
                    onChange={(e) => setForm({ ...form, openingBalance: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-600 focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">{t.balanceType}</label>
                  <select
                    disabled={!isEditing}
                    value={displayData.balanceType}
                    onChange={(e) => setForm({ ...form, balanceType: e.target.value as 'debit' | 'credit' })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-600 focus:outline-none focus:border-blue-600"
                  >
                    <option value="debit">{t.debit}</option>
                    <option value="credit">{t.credit}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">
                    {lang === 'ar' ? 'السجل التجاري' : 'Commercial Reg.'}
                  </label>
                  <input
                    type="text"
                    disabled={!isEditing}
                    value={displayData.commercialReg}
                    onChange={(e) => setForm({ ...form, commercialReg: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-600 focus:outline-none focus:border-blue-600"
                  />
                </div>

                {mode === 'customer' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1.5">
                      {lang === 'ar' ? 'الرقم الضريبي' : 'Tax Number'}
                    </label>
                    <input
                      type="text"
                      disabled={!isEditing}
                      value={displayData.taxNumber}
                      onChange={(e) => setForm({ ...form, taxNumber: e.target.value })}
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-600 focus:outline-none focus:border-blue-600"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">{t.status}</label>
                  <select
                    disabled={!isEditing}
                    value={displayData.isActive ? 'active' : 'stopped'}
                    onChange={(e) => setForm({ ...form, isActive: e.target.value === 'active' })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-600 focus:outline-none focus:border-blue-600"
                  >
                    <option value="active">{t.statusActive}</option>
                    <option value="stopped">{t.statusStopped}</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Card 2: Statement of Account */}
            {!isNew && activeRecord && (
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <h3 className="text-sm font-bold text-slate-900">
                  {lang === 'ar' ? 'كشف الحساب والحركات المرتبطة' : 'Account Statement & Linked Transactions'}
                </h3>
                <div className="border border-slate-200 rounded-lg overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-200/75 border-b border-slate-200 text-xs text-slate-700">
                      <tr>
                        <th className="text-start py-2.5 px-3 font-bold">{t.date}</th>
                        <th className="text-start py-2.5 px-3 font-bold">{t.code}</th>
                        <th className="text-start py-2.5 px-3 font-bold">{lang === 'ar' ? 'البيان' : 'Description'}</th>
                        <th className="text-end py-2.5 px-3 font-bold">{t.debit}</th>
                        <th className="text-end py-2.5 px-3 font-bold">{t.credit}</th>
                        <th className="text-end py-2.5 px-3 font-bold">{t.balance}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {statement.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-6 text-center text-xs text-slate-500">
                            {lang === 'ar' ? 'لا توجد حركات مرحلة لهذا الحساب بعد' : 'No posted transactions yet'}
                          </td>
                        </tr>
                      ) : (
                        statement.map((row, idx) => (
                          <tr key={idx} className="odd:bg-white even:bg-slate-100/70">
                            <td className="py-2.5 px-3 font-mono tabular-nums text-xs text-slate-600">{row.date}</td>
                            <td className="py-2.5 px-3 font-mono tabular-nums text-xs font-medium text-slate-800">{row.reference}</td>
                            <td className="py-2.5 px-3 text-slate-800">{row.description}</td>
                            <td className="py-2.5 px-3 text-end font-mono tabular-nums text-slate-800">{formatCurrency(row.debit)}</td>
                            <td className="py-2.5 px-3 text-end font-mono tabular-nums text-slate-800">{formatCurrency(row.credit)}</td>
                            <td className="py-2.5 px-3 text-end font-mono tabular-nums font-semibold text-slate-900">{formatCurrency(row.runningBalance)}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}
      </TwoPaneLayout>

      <ImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        entity={mode === 'customer' ? 'customers' : 'suppliers'}
        lang={lang}
        onImport={async (csvText) => {
          const res = await apiRequest<{ imported: number; db: DatabaseState }>(
            `/api/import/${mode === 'customer' ? 'customers' : 'suppliers'}`,
            { method: 'POST', body: JSON.stringify({ csvText, userId: currentUserId }) },
          );
          onDbChange(res.db);
          onNotify(lang === 'ar' ? `تم استيراد ${res.imported} سجل بنجاح` : `Imported ${res.imported} records`);
        }}
      />
    </>
  );
};
