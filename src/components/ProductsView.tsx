import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Edit3,
  Plus,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { DatabaseState, Language, Product, ProductUnit } from '../types/erp';
import { ImportModal } from './ImportModal';
import { DataSectionSkeleton, useRecordTransitionLoading } from './DataSectionSkeleton';
import { getText } from '../lib/i18n';
import { getProductTotalStock } from '../lib/accountingEngine';
import { apiRequest, formatNumber } from '../lib/api';

interface ProductsViewProps {
  db: DatabaseState;
  lang: Language;
  currentUserId: number;
  onDbChange: (db: DatabaseState) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

interface UnitDraft {
  id?: number;
  unitId: number;
  isBaseUnit: boolean;
  factor: number;
  salePrice: number;
  purchasePrice: number;
  costPrice: number;
}

export const ProductsView: React.FC<ProductsViewProps> = ({
  db,
  lang,
  currentUserId,
  onDbChange,
  onNotify,
}) => {
  const t = getText(lang);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedId, setSelectedId] = useState<number | null>(db.products[0]?.id ?? null);
  const [isEditing, setIsEditing] = useState(false);
  const [isNew, setIsNew] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  const [no, setNo] = useState<number>(1001);
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState<number | ''>('');
  const [barcode, setBarcode] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [notes, setNotes] = useState('');
  const [initialQty, setInitialQty] = useState<number>(0);
  const [unitsDraft, setUnitsDraft] = useState<UnitDraft[]>([]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.products.filter((p) => {
      if (statusFilter === 'active' && p.isStopped) return false;
      if (statusFilter === 'stopped' && !p.isStopped) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        String(p.no).includes(q) ||
        (p.barcode || '').toLowerCase().includes(q)
      );
    });
  }, [db.products, search, statusFilter]);

  const activeProduct = useMemo(
    () => db.products.find((p) => p.id === selectedId) ?? filtered[0] ?? null,
    [db.products, selectedId, filtered],
  );

  const currentIdx = activeProduct ? filtered.findIndex((p) => p.id === activeProduct.id) : -1;
  const isLoadingRecord = useRecordTransitionLoading(activeProduct?.id ?? null, isEditing, isNew);

  const loadProductIntoForm = (p: Product) => {
    setNo(p.no);
    setName(p.name);
    setCategoryId(p.categoryId);
    setBarcode(p.barcode || '');
    setExpiryDate(p.expiryDate || '');
    setNotes(p.notes || '');
    setInitialQty(getProductTotalStock(db, p.id));
    const pUnits = db.productUnits.filter((pu) => pu.productId === p.id);
    setUnitsDraft(
      pUnits.map((pu) => ({
        id: pu.id,
        unitId: pu.unitId,
        isBaseUnit: pu.isBaseUnit,
        factor: pu.factor,
        salePrice: pu.salePrice,
        purchasePrice: pu.purchasePrice,
        costPrice: pu.costPrice,
      })),
    );
  };

  useEffect(() => {
    if (!isEditing && activeProduct) {
      loadProductIntoForm(activeProduct);
    }
  }, [activeProduct?.id]);

  const handleSelect = (p: Product) => {
    setSelectedId(p.id);
    setIsNew(false);
    setIsEditing(false);
    loadProductIntoForm(p);
  };

  const handleNew = () => {
    const maxNo = db.products.reduce((m, p) => Math.max(m, p.no), 1000);
    setIsNew(true);
    setIsEditing(true);
    setNo(maxNo + 1);
    setName('');
    setCategoryId('');
    setBarcode('');
    setExpiryDate('');
    setNotes('');
    setInitialQty(0);
    setUnitsDraft([
      {
        unitId: db.units[0]?.id ?? 1,
        isBaseUnit: true,
        factor: 1,
        salePrice: 0,
        purchasePrice: 0,
        costPrice: 0,
      },
    ]);
  };

  const handleEdit = () => {
    if (!activeProduct) return;
    loadProductIntoForm(activeProduct);
    setIsNew(false);
    setIsEditing(true);
  };

  const handleCancel = () => {
    setIsNew(false);
    setIsEditing(false);
    if (activeProduct) {
      loadProductIntoForm(activeProduct);
    }
  };

  const handleSave = async () => {
    if (!name.trim()) {
      onNotify(lang === 'ar' ? 'اسم المنتج مطلوب' : 'Product name is required', 'error');
      return;
    }
    if (!unitsDraft.length) {
      onNotify(lang === 'ar' ? 'يجب إضافة وحدة واحدة على الأقل' : 'At least one unit is required', 'error');
      return;
    }
    try {
      const payload = {
        no: Number(no) || undefined,
        name: name.trim(),
        barcode,
        categoryId: categoryId === '' ? (db.categories[0]?.id ?? 1) : Number(categoryId),
        defaultWarehouseId: activeProduct?.defaultWarehouseId ?? db.warehouses[0]?.id ?? 1,
        isStopped: isNew ? false : (activeProduct?.isStopped ?? false),
        expiryDate,
        notes,
        initialQty,
        units: unitsDraft,
        userId: currentUserId,
      };
      if (isNew) {
        const res = await apiRequest<{ product: Product; db: DatabaseState }>('/api/products', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onDbChange(res.db);
        setSelectedId(res.product.id);
        loadProductIntoForm(res.product);
        onNotify(lang === 'ar' ? 'تم حفظ المنتج بنجاح' : 'Product saved');
      } else if (activeProduct) {
        const res = await apiRequest<{ product: Product; db: DatabaseState }>(`/api/products/${activeProduct.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onDbChange(res.db);
        loadProductIntoForm(res.product);
        onNotify(lang === 'ar' ? 'تم تحديث بيانات المنتج بنجاح' : 'Product updated');
      }
      setIsNew(false);
      setIsEditing(false);
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const handleDelete = async () => {
    if (!activeProduct) return;
    try {
      const res = await apiRequest<{ db: DatabaseState }>(`/api/products/${activeProduct.id}`, {
        method: 'DELETE',
      });
      onDbChange(res.db);
      const nextProd = res.db.products[0] ?? null;
      setSelectedId(nextProd?.id ?? null);
      if (nextProd) loadProductIntoForm(nextProd);
      onNotify(lang === 'ar' ? 'تم حذف المنتج بنجاح' : 'Product deleted');
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const displayedUnits: Array<UnitDraft | ProductUnit> = isEditing
    ? unitsDraft
    : activeProduct
      ? db.productUnits.filter((pu) => pu.productId === activeProduct.id)
      : [];

  const totalBaseStock = activeProduct && !isNew ? getProductTotalStock(db, activeProduct.id) : initialQty;

  const displayNo = isEditing ? no : activeProduct?.no ?? '';
  const displayName = isEditing ? name : activeProduct?.name ?? '';
  const displayCategoryId = isEditing ? categoryId : activeProduct?.categoryId ?? '';
  const displayBarcode = isEditing ? barcode : activeProduct?.barcode ?? '';
  const displayExpiry = isEditing ? expiryDate : activeProduct?.expiryDate ?? '';
  const displayNotes = isEditing ? notes : activeProduct?.notes ?? '';

  return (
    <>
      <div className="flex flex-col sm:flex-row h-full min-h-0 w-full">
        {/* 1. List Section (القائمة - السجلات المحفوظة) */}
        <section
          aria-label={lang === 'ar' ? 'قائمة المنتجات' : 'Products List'}
          className="no-print w-full sm:w-[240px] md:w-[264px] shrink-0 bg-white border-b sm:border-b-0 sm:border-e border-slate-200 flex flex-col max-h-[250px] sm:max-h-none sm:h-full overflow-hidden"
        >
          <div className="p-3.5 space-y-2.5 border-b border-slate-100">
            <h2 className="text-base font-bold text-slate-900">
              {lang === 'ar' ? 'المنتجات' : 'Products'}
            </h2>

            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={lang === 'ar' ? 'ابحث...' : 'Search...'}
              aria-label={lang === 'ar' ? 'بحث في المنتجات' : 'Search products'}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label={t.allStatuses}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-blue-600"
            >
              <option value="all">{t.allStatuses}</option>
              <option value="active">{t.activeOnly}</option>
              <option value="stopped">{t.stoppedOnly}</option>
            </select>

            <div className="flex items-center justify-between pt-1 text-xs text-slate-600">
              <button
                type="button"
                onClick={() => currentIdx > 0 && handleSelect(filtered[currentIdx - 1])}
                disabled={currentIdx <= 0}
                className="inline-flex items-center gap-1 px-2 py-1 rounded hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
              >
                {lang === 'ar' ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
                <span>{t.prevRecord}</span>
              </button>

              <span className="font-mono tabular-nums font-medium text-slate-700">
                {filtered.length === 0 ? '0 / 0' : `${Math.max(1, currentIdx + 1)} / ${filtered.length}`}
              </span>

              <button
                type="button"
                onClick={() => currentIdx < filtered.length - 1 && handleSelect(filtered[currentIdx + 1])}
                disabled={currentIdx < 0 || currentIdx >= filtered.length - 1}
                className="inline-flex items-center gap-1 px-2 py-1 rounded hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
              >
                <span>{t.nextRecord}</span>
                {lang === 'ar' ? <ChevronLeft className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
            {filtered.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">{t.noRecords}</div>
            ) : (
              filtered.map((prod) => {
                const selected = activeProduct?.id === prod.id && !isNew;
                return (
                  <button
                    key={prod.id}
                    type="button"
                    onClick={() => handleSelect(prod)}
                    className={`w-full text-start px-3 py-2 rounded-lg text-sm transition-colors flex items-center justify-between gap-2 ${
                      selected
                        ? 'bg-sky-200/80 text-slate-900 font-semibold'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span className="truncate">
                      <span className="font-mono tabular-nums me-2">{prod.no}</span>
                      <span>{prod.name}</span>
                    </span>
                    <span className="text-xs font-mono tabular-nums text-slate-500 shrink-0">
                      {selected ? '—' : ''}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* 2. Operations Section (قسم العمليات: قسم التحكم + قسم البيانات) */}
        <section
          aria-label={lang === 'ar' ? 'قسم العمليات' : 'Operations Section'}
          className="flex-1 flex flex-col gap-4 min-w-0 sm:h-full sm:overflow-y-auto p-3.5 sm:p-5 bg-slate-50"
        >
          {/* أ) Control Section (قسم التحكم - الأزرار) */}
          <div className="no-print flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              {!isEditing ? (
                <>
                  <button
                    type="button"
                    onClick={handleNew}
                    className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{t.newBtn}</span>
                  </button>

                  {activeProduct && (
                    <button
                      type="button"
                      onClick={handleEdit}
                      className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-slate-900 bg-amber-400 hover:bg-amber-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>{t.editBtn}</span>
                    </button>
                  )}

                  {activeProduct && (
                    <button
                      type="button"
                      onClick={handleDelete}
                      className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{t.deleteBtn}</span>
                    </button>
                  )}
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleSave}
                    className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{t.saveBtn}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleCancel}
                    className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>{t.cancelBtn}</span>
                  </button>
                </>
              )}
            </div>

            {!isEditing && (
              <button
                type="button"
                onClick={() => setImportOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{t.importBtn}</span>
              </button>
            )}
          </div>

          {/* ب) Data Section (قسم البيانات) */}
          {isLoadingRecord ? (
            <DataSectionSkeleton lang={lang} />
          ) : !activeProduct && !isNew ? (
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
            <div className="space-y-4">
              {/* Card 1: بيانات المنتج المحدد */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <h3 className="text-sm font-bold text-slate-900">
                  {lang === 'ar' ? 'بيانات المنتج المحدد' : 'Selected Product Details'}
                </h3>

                {/* Exact 5 fields in Row 1 matching screenshot order & proportions */}
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-[88px_1.5fr_1.1fr_1fr_1fr] gap-3">
                  <div>
                    <label htmlFor="prod-no" className="block text-xs font-medium text-slate-600 mb-1.5">
                      {lang === 'ar' ? 'الرقم' : 'No.'}
                    </label>
                    <input
                      id="prod-no"
                      type="number"
                      disabled={!isEditing}
                      value={displayNo}
                      onChange={(e) => setNo(Number(e.target.value))}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-600 focus:outline-none focus:border-blue-600"
                    />
                  </div>

                  <div>
                    <label htmlFor="prod-name" className="block text-xs font-medium text-slate-600 mb-1.5">
                      {lang === 'ar' ? 'الاسم' : 'Name'}
                    </label>
                    <input
                      id="prod-name"
                      type="text"
                      disabled={!isEditing}
                      value={displayName}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-700 focus:outline-none focus:border-blue-600"
                    />
                  </div>

                  <div>
                    <label htmlFor="prod-category" className="block text-xs font-medium text-slate-600 mb-1.5">
                      {lang === 'ar' ? 'التصنيف' : 'Category'}
                    </label>
                    <select
                      id="prod-category"
                      disabled={!isEditing}
                      value={displayCategoryId}
                      onChange={(e) => setCategoryId(e.target.value ? Number(e.target.value) : '')}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-600 focus:outline-none focus:border-blue-600"
                    >
                      <option value="">{lang === 'ar' ? 'ابحث واختر...' : 'Search & select...'}</option>
                      {db.categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="prod-barcode" className="block text-xs font-medium text-slate-600 mb-1.5">
                      {lang === 'ar' ? 'الباركود' : 'Barcode'}
                    </label>
                    <input
                      id="prod-barcode"
                      type="text"
                      disabled={!isEditing}
                      value={displayBarcode}
                      onChange={(e) => setBarcode(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-600 focus:outline-none focus:border-blue-600"
                    />
                  </div>

                  <div>
                    <label htmlFor="prod-expiry" className="block text-xs font-medium text-slate-600 mb-1.5">
                      {lang === 'ar' ? 'تاريخ الانتهاء' : 'Expiry Date'}
                    </label>
                    <input
                      id="prod-expiry"
                      type="date"
                      disabled={!isEditing}
                      value={displayExpiry}
                      onChange={(e) => setExpiryDate(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-600 focus:outline-none focus:border-blue-600"
                    />
                  </div>
                </div>

                {/* Row 2: ملاحظة */}
                <div>
                  <label htmlFor="prod-notes" className="block text-xs font-medium text-slate-600 mb-1.5">
                    {lang === 'ar' ? 'ملاحظة' : 'Note'}
                  </label>
                  <textarea
                    id="prod-notes"
                    rows={2}
                    disabled={!isEditing}
                    value={displayNotes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder={lang === 'ar' ? 'ملاحظة للمنتج' : 'Product note'}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-600 focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              {/* Card 2: تفاصيل المنتج */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900">
                    {lang === 'ar' ? 'تفاصيل المنتج' : 'Product Details'}
                  </h3>

                  {isEditing && (
                    <button
                      type="button"
                      onClick={() =>
                        setUnitsDraft([
                          ...unitsDraft,
                          {
                            unitId: db.units[0]?.id ?? 1,
                            isBaseUnit: unitsDraft.length === 0,
                            factor: unitsDraft.length === 0 ? 1 : 6,
                            salePrice: 0,
                            purchasePrice: 0,
                            costPrice: 0,
                          },
                        ])
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{t.addRowBtn}</span>
                    </button>
                  )}
                </div>

                <div className="border border-slate-200 rounded-lg overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-200/75 border-b border-slate-200 text-xs text-slate-700">
                      <tr>
                        <th className="text-start py-2.5 px-3 font-bold">#</th>
                        <th className="text-start py-2.5 px-3 font-bold">{t.unit}</th>
                        <th className="text-end py-2.5 px-3 font-bold">{lang === 'ar' ? 'المكافئ' : 'Factor'}</th>
                        <th className="text-start py-2.5 px-3 font-bold">{lang === 'ar' ? 'النوع' : 'Type'}</th>
                        <th className="text-end py-2.5 px-3 font-bold">{lang === 'ar' ? 'الكمية الحالية' : 'Current Qty'}</th>
                        <th className="text-end py-2.5 px-3 font-bold">{lang === 'ar' ? 'سعر الشراء' : 'Purchase Price'}</th>
                        <th className="text-end py-2.5 px-3 font-bold">{lang === 'ar' ? 'سعر التكلفة' : 'Cost Price'}</th>
                        <th className="text-end py-2.5 px-3 font-bold">{lang === 'ar' ? 'سعر البيع' : 'Sale Price'}</th>
                        {isEditing && <th className="py-2.5 px-2" />}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {displayedUnits.map((u, idx) => {
                        const unitObj = db.units.find((un) => un.id === u.unitId);
                        const qtyInUnit = u.factor > 0 ? totalBaseStock / u.factor : 0;
                        return (
                          <tr key={idx} className="odd:bg-white even:bg-slate-100/70">
                            <td className="py-2.5 px-3 font-mono tabular-nums text-xs text-slate-600">
                              {idx + 1}
                            </td>
                            <td className="py-2.5 px-3">
                              {isEditing ? (
                                <select
                                  value={u.unitId}
                                  aria-label={`${t.unit} ${idx + 1}`}
                                  onChange={(e) => {
                                    const copy = [...unitsDraft];
                                    copy[idx] = { ...copy[idx], unitId: Number(e.target.value) };
                                    setUnitsDraft(copy);
                                  }}
                                  className="px-2 py-1 text-xs border border-slate-200 rounded bg-white"
                                >
                                  {db.units.map((un) => (
                                    <option key={un.id} value={un.id}>
                                      {un.name}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <span className="font-medium text-slate-900">{unitObj?.name ?? '-'}</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-end font-mono tabular-nums">
                              {isEditing ? (
                                <input
                                  type="number"
                                  min="0.01"
                                  step="0.01"
                                  disabled={idx === 0}
                                  aria-label={`${lang === 'ar' ? 'المكافئ' : 'Factor'} ${idx + 1}`}
                                  value={u.factor}
                                  onChange={(e) => {
                                    const copy = [...unitsDraft];
                                    copy[idx] = { ...copy[idx], factor: Number(e.target.value) };
                                    setUnitsDraft(copy);
                                  }}
                                  className="w-20 px-2 py-1 text-xs text-end font-mono border border-slate-200 rounded bg-white disabled:bg-slate-100"
                                />
                              ) : (
                                u.factor
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-xs text-slate-700">
                              {u.isBaseUnit ? (lang === 'ar' ? 'أساسية' : 'Base') : (lang === 'ar' ? 'فرعية' : 'Sub')}
                            </td>
                            <td className="py-2.5 px-3 text-end font-mono tabular-nums text-slate-800">
                              {isEditing && isNew && idx === 0 ? (
                                <input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  aria-label={lang === 'ar' ? 'الكمية الحالية' : 'Current Qty'}
                                  value={initialQty}
                                  onChange={(e) => setInitialQty(Number(e.target.value))}
                                  className="w-20 px-2 py-1 text-xs text-end font-mono border border-slate-200 rounded bg-white"
                                />
                              ) : (
                                formatNumber(qtyInUnit, 0)
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-end font-mono tabular-nums">
                              {isEditing ? (
                                <input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  aria-label={`${lang === 'ar' ? 'سعر الشراء' : 'Purchase Price'} ${idx + 1}`}
                                  value={u.purchasePrice}
                                  onChange={(e) => {
                                    const copy = [...unitsDraft];
                                    copy[idx] = { ...copy[idx], purchasePrice: Number(e.target.value) };
                                    setUnitsDraft(copy);
                                  }}
                                  className="w-24 px-2 py-1 text-xs text-end font-mono border border-slate-200 rounded bg-white"
                                />
                              ) : (
                                formatNumber(u.purchasePrice, 2)
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-end font-mono tabular-nums">
                              {isEditing ? (
                                <input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  aria-label={`${lang === 'ar' ? 'سعر التكلفة' : 'Cost Price'} ${idx + 1}`}
                                  value={u.costPrice}
                                  onChange={(e) => {
                                    const copy = [...unitsDraft];
                                    copy[idx] = { ...copy[idx], costPrice: Number(e.target.value) };
                                    setUnitsDraft(copy);
                                  }}
                                  className="w-24 px-2 py-1 text-xs text-end font-mono border border-slate-200 rounded bg-white"
                                />
                              ) : (
                                formatNumber(u.costPrice, 2)
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-end font-mono tabular-nums font-medium text-slate-900">
                              {isEditing ? (
                                <input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  aria-label={`${lang === 'ar' ? 'سعر البيع' : 'Sale Price'} ${idx + 1}`}
                                  value={u.salePrice}
                                  onChange={(e) => {
                                    const copy = [...unitsDraft];
                                    copy[idx] = { ...copy[idx], salePrice: Number(e.target.value) };
                                    setUnitsDraft(copy);
                                  }}
                                  className="w-24 px-2 py-1 text-xs text-end font-mono border border-slate-200 rounded bg-white"
                                />
                              ) : (
                                formatNumber(u.salePrice, 2)
                              )}
                            </td>
                            {isEditing && (
                              <td className="py-2.5 px-2 text-center">
                                {idx > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => setUnitsDraft(unitsDraft.filter((_, i) => i !== idx))}
                                    aria-label={t.removeRowBtn}
                                    className="p-1 text-rose-600 hover:bg-rose-50 rounded"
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
                  </table>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>

      <ImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        entity="products"
        lang={lang}
        onImport={async (csvText) => {
          const res = await apiRequest<{ imported: number; db: DatabaseState }>('/api/import/products', {
            method: 'POST',
            body: JSON.stringify({ csvText, userId: currentUserId }),
          });
          onDbChange(res.db);
          onNotify(lang === 'ar' ? `تم استيراد ${res.imported} صنف بنجاح` : `Imported ${res.imported} products`);
        }}
      />
    </>
  );
};
