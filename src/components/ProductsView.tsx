import React, { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { DatabaseState, Language, Product, ProductUnit } from '../types/erp';
import { TwoPaneLayout } from './TwoPaneLayout';
import { ImportModal } from './ImportModal';
import { getText } from '../lib/i18n';
import { getProductTotalStock } from '../lib/accountingEngine';
import { apiRequest, formatCurrency, formatNumber } from '../lib/api';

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

  const [name, setName] = useState('');
  const [barcode, setBarcode] = useState('');
  const [categoryId, setCategoryId] = useState<number>(db.categories[0]?.id ?? 1);
  const [warehouseId, setWarehouseId] = useState<number>(db.warehouses[0]?.id ?? 1);
  const [isStopped, setIsStopped] = useState(false);
  const [expiryDate, setExpiryDate] = useState('');
  const [notes, setNotes] = useState('');
  const [initialQty, setInitialQty] = useState(0);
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

  const loadProduct = (p: Product) => {
    setName(p.name);
    setBarcode(p.barcode || '');
    setCategoryId(p.categoryId);
    setWarehouseId(p.defaultWarehouseId);
    setIsStopped(p.isStopped);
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

  const handleSelect = (p: Product) => {
    setSelectedId(p.id);
    setIsNew(false);
    setIsEditing(false);
    loadProduct(p);
  };

  const handleNew = () => {
    setIsNew(true);
    setIsEditing(true);
    setName('');
    setBarcode('');
    setCategoryId(db.categories[0]?.id ?? 1);
    setWarehouseId(db.warehouses[0]?.id ?? 1);
    setIsStopped(false);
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
    loadProduct(activeProduct);
    setIsNew(false);
    setIsEditing(true);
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
        name,
        barcode,
        categoryId,
        defaultWarehouseId: warehouseId,
        isStopped,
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
        onNotify(lang === 'ar' ? 'تم حفظ المنتج بنجاح' : 'Product created');
      } else if (activeProduct) {
        const res = await apiRequest<{ product: Product; db: DatabaseState }>(`/api/products/${activeProduct.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onDbChange(res.db);
        onNotify(lang === 'ar' ? 'تم تحديث المنتج بنجاح' : 'Product updated');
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
      const res = await apiRequest<{ db: DatabaseState }>(`/api/products/${activeProduct.id}`, { method: 'DELETE' });
      onDbChange(res.db);
      setSelectedId(res.db.products[0]?.id ?? null);
      onNotify(lang === 'ar' ? 'تم حذف المنتج' : 'Product deleted');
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

  return (
    <>
      <TwoPaneLayout
        lang={lang}
        listTitle={lang === 'ar' ? 'قائمة المنتجات' : 'Products List'}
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
        listCount={filtered.length}
        isEditing={isEditing}
        isNew={isNew}
        canImport
        onNew={handleNew}
        onEdit={handleEdit}
        onSave={handleSave}
        onCancel={() => {
          setIsNew(false);
          setIsEditing(false);
          if (activeProduct) loadProduct(activeProduct);
        }}
        onDelete={handleDelete}
        onImport={() => setImportOpen(true)}
        statusBanner={
          activeProduct && !isNew ? (
            <span className="text-xs text-slate-600">
              {lang === 'ar' ? 'الرصيد الكلي:' : 'Total Stock:'}{' '}
              <strong className="font-mono tabular-nums text-slate-900">{formatNumber(totalBaseStock, 2)}</strong>
            </span>
          ) : null
        }
        listContent={
          filtered.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">{t.noRecords}</div>
          ) : (
            filtered.map((prod) => {
              const selected = activeProduct?.id === prod.id && !isNew;
              const qty = getProductTotalStock(db, prod.id);
              const cat = db.categories.find((c) => c.id === prod.categoryId);
              return (
                <button
                  key={prod.id}
                  type="button"
                  onClick={() => handleSelect(prod)}
                  className={`w-full text-start px-4 py-3 transition-colors flex items-center justify-between gap-2 ${
                    selected ? 'bg-teal-50/90 text-teal-950' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 truncate">{prod.name}</div>
                    <div className="text-xs text-slate-500 mt-0.5 truncate">
                      #{prod.no} · {cat?.name ?? '-'} · {prod.isStopped ? t.statusStopped : t.statusActive}
                    </div>
                  </div>
                  <div className="text-xs font-mono tabular-nums font-semibold text-slate-800 shrink-0">
                    {qty}
                  </div>
                </button>
              );
            })
          )
        }
      >
        {/* Data Fields */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {lang === 'ar' ? 'اسم المنتج' : 'Product Name'} *
            </label>
            <input
              type="text"
              disabled={!isEditing}
              value={isEditing ? name : activeProduct?.name ?? ''}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg disabled:bg-slate-50"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {lang === 'ar' ? 'الباركود' : 'Barcode'}
            </label>
            <input
              type="text"
              disabled={!isEditing}
              value={isEditing ? barcode : activeProduct?.barcode ?? ''}
              onChange={(e) => setBarcode(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg disabled:bg-slate-50"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {lang === 'ar' ? 'التصنيف' : 'Category'}
            </label>
            <select
              disabled={!isEditing}
              value={isEditing ? categoryId : activeProduct?.categoryId ?? ''}
              onChange={(e) => setCategoryId(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg disabled:bg-slate-50"
            >
              {db.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {lang === 'ar' ? 'المستودع الافتراضي' : 'Default Warehouse'}
            </label>
            <select
              disabled={!isEditing}
              value={isEditing ? warehouseId : activeProduct?.defaultWarehouseId ?? ''}
              onChange={(e) => setWarehouseId(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg disabled:bg-slate-50"
            >
              {db.warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {lang === 'ar' ? 'تاريخ الانتهاء' : 'Expiry Date'}
            </label>
            <input
              type="date"
              disabled={!isEditing}
              value={isEditing ? expiryDate : activeProduct?.expiryDate ?? ''}
              onChange={(e) => setExpiryDate(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg disabled:bg-slate-50"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">{t.status}</label>
            <select
              disabled={!isEditing}
              value={(isEditing ? isStopped : activeProduct?.isStopped) ? 'stopped' : 'active'}
              onChange={(e) => setIsStopped(e.target.value === 'stopped')}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg disabled:bg-slate-50"
            >
              <option value="active">{t.statusActive}</option>
              <option value="stopped">{t.statusStopped}</option>
            </select>
          </div>

          {isNew && (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                {lang === 'ar' ? 'الكمية الافتتاحية (الوحدة الأساسية)' : 'Opening Qty (Base Unit)'}
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={initialQty}
                onChange={(e) => setInitialQty(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg"
              />
            </div>
          )}

          <div className="md:col-span-2 xl:col-span-3">
            <label className="block text-xs font-medium text-slate-600 mb-1">{t.notes}</label>
            <input
              type="text"
              disabled={!isEditing}
              value={isEditing ? notes : activeProduct?.notes ?? ''}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg disabled:bg-slate-50"
            />
          </div>
        </div>

        {/* Sub Table: Product Units */}
        <div className="pt-4 border-t border-slate-200 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              {lang === 'ar' ? 'جدول الوحدات والأسعار' : 'Product Units & Pricing'}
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
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-teal-700 bg-teal-50 hover:bg-teal-100 rounded-lg"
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
                  <th className="text-start py-2.5 px-3 font-semibold">{t.unit}</th>
                  <th className="text-start py-2.5 px-3 font-semibold">{lang === 'ar' ? 'النوع' : 'Type'}</th>
                  <th className="text-end py-2.5 px-3 font-semibold">{lang === 'ar' ? 'المكافئ (المعامل)' : 'Factor'}</th>
                  <th className="text-end py-2.5 px-3 font-semibold">{lang === 'ar' ? 'سعر البيع' : 'Sale Price'}</th>
                  <th className="text-end py-2.5 px-3 font-semibold">{lang === 'ar' ? 'سعر الشراء' : 'Purchase Price'}</th>
                  <th className="text-end py-2.5 px-3 font-semibold">{lang === 'ar' ? 'سعر التكلفة' : 'Cost Price'}</th>
                  <th className="text-end py-2.5 px-3 font-semibold">{lang === 'ar' ? 'الكمية المتوفرة' : 'Available Qty'}</th>
                  {isEditing && <th className="py-2.5 px-3" />}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {displayedUnits.map((u, idx) => {
                  const unitObj = db.units.find((un) => un.id === u.unitId);
                  const qtyInUnit = u.factor > 0 ? totalBaseStock / u.factor : 0;
                  return (
                    <tr key={idx}>
                      <td className="py-2 px-3">
                        {isEditing ? (
                          <select
                            value={u.unitId}
                            onChange={(e) => {
                              const copy = [...unitsDraft];
                              copy[idx] = { ...copy[idx], unitId: Number(e.target.value) };
                              setUnitsDraft(copy);
                            }}
                            className="px-2 py-1 text-xs border border-slate-200 rounded"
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
                      <td className="py-2 px-3 text-xs text-slate-600">
                        {u.isBaseUnit ? (lang === 'ar' ? 'افتراضية' : 'Base') : (lang === 'ar' ? 'فرعية' : 'Sub')}
                      </td>
                      <td className="py-2 px-3 text-end font-mono tabular-nums">
                        {isEditing ? (
                          <input
                            type="number"
                            min="0.01"
                            step="0.01"
                            disabled={idx === 0}
                            value={u.factor}
                            onChange={(e) => {
                              const copy = [...unitsDraft];
                              copy[idx] = { ...copy[idx], factor: Number(e.target.value) };
                              setUnitsDraft(copy);
                            }}
                            className="w-20 px-2 py-1 text-xs text-end font-mono border border-slate-200 rounded disabled:bg-slate-50"
                          />
                        ) : (
                          u.factor
                        )}
                      </td>
                      <td className="py-2 px-3 text-end font-mono tabular-nums">
                        {isEditing ? (
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={u.salePrice}
                            onChange={(e) => {
                              const copy = [...unitsDraft];
                              copy[idx] = { ...copy[idx], salePrice: Number(e.target.value) };
                              setUnitsDraft(copy);
                            }}
                            className="w-24 px-2 py-1 text-xs text-end font-mono border border-slate-200 rounded"
                          />
                        ) : (
                          formatCurrency(u.salePrice)
                        )}
                      </td>
                      <td className="py-2 px-3 text-end font-mono tabular-nums">
                        {isEditing ? (
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={u.purchasePrice}
                            onChange={(e) => {
                              const copy = [...unitsDraft];
                              copy[idx] = { ...copy[idx], purchasePrice: Number(e.target.value) };
                              setUnitsDraft(copy);
                            }}
                            className="w-24 px-2 py-1 text-xs text-end font-mono border border-slate-200 rounded"
                          />
                        ) : (
                          formatCurrency(u.purchasePrice)
                        )}
                      </td>
                      <td className="py-2 px-3 text-end font-mono tabular-nums">
                        {isEditing ? (
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={u.costPrice}
                            onChange={(e) => {
                              const copy = [...unitsDraft];
                              copy[idx] = { ...copy[idx], costPrice: Number(e.target.value) };
                              setUnitsDraft(copy);
                            }}
                            className="w-24 px-2 py-1 text-xs text-end font-mono border border-slate-200 rounded"
                          />
                        ) : (
                          formatCurrency(u.costPrice)
                        )}
                      </td>
                      <td className="py-2 px-3 text-end font-mono tabular-nums font-semibold text-slate-900">
                        {formatNumber(qtyInUnit, 2)}
                      </td>
                      {isEditing && (
                        <td className="py-2 px-3 text-center">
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
      </TwoPaneLayout>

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
