import React, { useMemo, useState } from 'react';
import type { Category, DatabaseState, Language, Unit } from '../types/erp';
import { TwoPaneLayout } from './TwoPaneLayout';
import { getText } from '../lib/i18n';
import { apiRequest } from '../lib/api';

interface TaxonomyViewProps {
  mode: 'category' | 'unit';
  db: DatabaseState;
  lang: Language;
  currentUserId: number;
  onDbChange: (db: DatabaseState) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export const TaxonomyView: React.FC<TaxonomyViewProps> = ({
  mode,
  db,
  lang,
  currentUserId,
  onDbChange,
  onNotify,
}) => {
  const t = getText(lang);
  const records: Array<Category | Unit> = mode === 'category' ? db.categories : db.units;

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedId, setSelectedId] = useState<number | null>(records[0]?.id ?? null);
  const [isEditing, setIsEditing] = useState(false);
  const [isNew, setIsNew] = useState(false);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [parentId, setParentId] = useState<number | ''>('');
  const [isActive, setIsActive] = useState(true);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((r) => {
      if (statusFilter === 'active' && !r.isActive) return false;
      if (statusFilter === 'stopped' && r.isActive) return false;
      if (!q) return true;
      return r.name.toLowerCase().includes(q) || String(r.no).includes(q);
    });
  }, [records, search, statusFilter]);

  const activeRecord = useMemo(
    () => records.find((r) => r.id === selectedId) ?? filtered[0] ?? null,
    [records, selectedId, filtered],
  );
  const currentIdx = activeRecord ? filtered.findIndex((r) => r.id === activeRecord.id) : -1;

  const loadForm = (rec: Category | Unit) => {
    setName(rec.name);
    setDescription(rec.description || '');
    setParentId('parentId' in rec && rec.parentId ? rec.parentId : '');
    setIsActive(rec.isActive);
  };

  const handleSelect = (rec: Category | Unit) => {
    setSelectedId(rec.id);
    setIsNew(false);
    setIsEditing(false);
    loadForm(rec);
  };

  const handleNew = () => {
    setIsNew(true);
    setIsEditing(true);
    setName('');
    setDescription('');
    setParentId('');
    setIsActive(true);
  };

  const handleEdit = () => {
    if (!activeRecord) return;
    loadForm(activeRecord);
    setIsNew(false);
    setIsEditing(true);
  };

  const endpoint = mode === 'category' ? '/api/categories' : '/api/units';

  const handleSave = async () => {
    if (!name.trim()) {
      onNotify(lang === 'ar' ? 'الاسم مطلوب' : 'Name is required', 'error');
      return;
    }
    try {
      const payload = {
        name,
        description,
        parentId: parentId === '' ? null : Number(parentId),
        isActive,
        userId: currentUserId,
      };
      if (isNew) {
        const res = await apiRequest<{ category?: Category; unit?: Unit; db: DatabaseState }>(endpoint, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onDbChange(res.db);
        const created = res.category ?? res.unit;
        if (created) setSelectedId(created.id);
        onNotify(lang === 'ar' ? 'تمت الإضافة بنجاح' : 'Created successfully');
      } else if (activeRecord) {
        const res = await apiRequest<{ db: DatabaseState }>(`${endpoint}/${activeRecord.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onDbChange(res.db);
        onNotify(lang === 'ar' ? 'تم التحديث بنجاح' : 'Updated successfully');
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
      const res = await apiRequest<{ db: DatabaseState }>(`${endpoint}/${activeRecord.id}`, { method: 'DELETE' });
      onDbChange(res.db);
      const next = mode === 'category' ? res.db.categories[0]?.id ?? null : res.db.units[0]?.id ?? null;
      setSelectedId(next);
      onNotify(lang === 'ar' ? 'تم الحذف بنجاح' : 'Deleted successfully');
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const displayName = isEditing ? name : activeRecord?.name ?? '';
  const displayDesc = isEditing ? description : activeRecord?.description ?? '';
  const displayParent: string | number = isEditing
    ? parentId
    : mode === 'category' && activeRecord && 'parentId' in activeRecord && typeof activeRecord.parentId === 'number'
      ? activeRecord.parentId
      : '';
  const displayActive = isEditing ? isActive : activeRecord?.isActive ?? true;

  return (
    <TwoPaneLayout
      lang={lang}
      listTitle={mode === 'category' ? (lang === 'ar' ? 'التصنيفات' : 'Categories') : (lang === 'ar' ? 'الوحدات' : 'Units')}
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
      onNew={handleNew}
      onEdit={handleEdit}
      onSave={handleSave}
      onCancel={() => {
        setIsNew(false);
        setIsEditing(false);
        if (activeRecord) loadForm(activeRecord);
      }}
      onDelete={handleDelete}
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
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <h3 className="text-sm font-bold text-slate-900">
          {mode === 'category'
            ? (lang === 'ar' ? 'بيانات التصنيف المحدد' : 'Selected Category Details')
            : (lang === 'ar' ? 'بيانات الوحدة المحددة' : 'Selected Unit Details')}
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">
              {mode === 'category' ? (lang === 'ar' ? 'اسم التصنيف' : 'Category Name') : (lang === 'ar' ? 'اسم الوحدة' : 'Unit Name')} *
            </label>
            <input
              type="text"
              disabled={!isEditing}
              value={displayName}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-700 focus:outline-none focus:border-blue-600"
            />
          </div>

          {mode === 'category' && (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                {lang === 'ar' ? 'التصنيف الأب' : 'Parent Category'}
              </label>
              <select
                disabled={!isEditing}
                value={displayParent}
                onChange={(e) => setParentId(e.target.value ? Number(e.target.value) : '')}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-600 focus:outline-none focus:border-blue-600"
              >
                <option value="">{lang === 'ar' ? 'بدون (تصنيف رئيسي)' : 'None (Root)'}</option>
                {db.categories
                  .filter((c) => c.id !== activeRecord?.id)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">{t.status}</label>
            <select
              disabled={!isEditing}
              value={displayActive ? 'active' : 'stopped'}
              onChange={(e) => setIsActive(e.target.value === 'active')}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-600 focus:outline-none focus:border-blue-600"
            >
              <option value="active">{t.statusActive}</option>
              <option value="stopped">{t.statusStopped}</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-600 mb-1.5">
              {lang === 'ar' ? 'الوصف' : 'Description'}
            </label>
            <textarea
              rows={2}
              disabled={!isEditing}
              value={displayDesc}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-600 focus:outline-none focus:border-blue-600"
            />
          </div>
        </div>
      </div>

      {/* Card 2: Overview Sub-table */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <h3 className="text-sm font-bold text-slate-900">
          {mode === 'category' ? (lang === 'ar' ? 'جدول التصنيفات' : 'Categories Overview') : (lang === 'ar' ? 'جدول الوحدات' : 'Units Overview')}
        </h3>
        <div className="border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-200/75 border-b border-slate-200 text-xs text-slate-700">
              <tr>
                <th className="text-start py-2.5 px-3 font-bold">#</th>
                <th className="text-start py-2.5 px-3 font-bold">{t.name}</th>
                <th className="text-start py-2.5 px-3 font-bold">{lang === 'ar' ? 'الوصف' : 'Description'}</th>
                <th className="text-start py-2.5 px-3 font-bold">{t.status}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {records.map((r) => (
                <tr key={r.id} className="odd:bg-white even:bg-slate-100/70">
                  <td className="py-2.5 px-3 font-mono tabular-nums text-xs text-slate-600">{r.no}</td>
                  <td className="py-2.5 px-3 font-medium text-slate-900">{r.name}</td>
                  <td className="py-2.5 px-3 text-xs text-slate-600">{r.description || '-'}</td>
                  <td className="py-2.5 px-3 text-xs">{r.isActive ? t.statusActive : t.statusStopped}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </TwoPaneLayout>
  );
};
