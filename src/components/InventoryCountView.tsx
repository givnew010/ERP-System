import React, { useMemo, useState } from 'react';
import type { DatabaseState, InventoryAdjustment, InventoryAdjustmentItem, Language } from '../types/erp';
import { TwoPaneLayout } from './TwoPaneLayout';
import { getText } from '../lib/i18n';
import { getProductTotalStock } from '../lib/accountingEngine';
import { apiRequest, formatCurrency, formatNumber } from '../lib/api';

interface InventoryCountViewProps {
  db: DatabaseState;
  lang: Language;
  currentUserId: number;
  onDbChange: (db: DatabaseState) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export const InventoryCountView: React.FC<InventoryCountViewProps> = ({
  db,
  lang,
  currentUserId,
  onDbChange,
  onNotify,
}) => {
  const t = getText(lang);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedId, setSelectedId] = useState<number | null>(db.inventoryAdjustments[0]?.id ?? null);
  const [isEditing, setIsEditing] = useState(false);
  const [isNew, setIsNew] = useState(false);

  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [warehouseId, setWarehouseId] = useState<number>(db.warehouses[0]?.id ?? 1);
  const [note, setNote] = useState('');
  const [itemsDraft, setItemsDraft] = useState<InventoryAdjustmentItem[]>([]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.inventoryAdjustments.filter((a) => {
      if (statusFilter === 'draft' && a.status !== 'draft') return false;
      if (statusFilter === 'posted' && a.status !== 'posted') return false;
      if (!q) return true;
      return String(a.no).includes(q) || a.date.includes(q) || (a.note || '').toLowerCase().includes(q);
    });
  }, [db.inventoryAdjustments, search, statusFilter]);

  const activeAdj = useMemo(
    () => db.inventoryAdjustments.find((a) => a.id === selectedId) ?? filtered[0] ?? null,
    [db.inventoryAdjustments, selectedId, filtered],
  );
  const currentIdx = activeAdj ? filtered.findIndex((a) => a.id === activeAdj.id) : -1;

  const buildItemsForWarehouse = (whId: number): InventoryAdjustmentItem[] =>
    db.products.map((p, idx) => {
      const sysQty = getProductTotalStock(db, p.id, whId);
      const baseUnit = db.productUnits.find((pu) => pu.productId === p.id && pu.isBaseUnit)
        ?? db.productUnits.find((pu) => pu.productId === p.id);
      const costBase = baseUnit ? baseUnit.costPrice / (baseUnit.factor || 1) : 0;
      return {
        id: idx + 1,
        productId: p.id,
        productUnitId: baseUnit?.id ?? null,
        systemQtyBase: sysQty,
        actualQtyBase: sysQty,
        quantityDifference: 0,
        unitCostBase: costBase,
        valueDifference: 0,
        reason: '',
      };
    });

  const handleNew = () => {
    const whId = db.warehouses[0]?.id ?? 1;
    setIsNew(true);
    setIsEditing(true);
    setDate(new Date().toISOString().slice(0, 10));
    setWarehouseId(whId);
    setNote('');
    setItemsDraft(buildItemsForWarehouse(whId));
  };

  const handleSave = async () => {
    try {
      const res = await apiRequest<{ adjustment: InventoryAdjustment; db: DatabaseState }>('/api/inventory-adjustments', {
        method: 'POST',
        body: JSON.stringify({
          date,
          warehouseId,
          branchId: db.warehouses.find((w) => w.id === warehouseId)?.branchId ?? 1,
          note,
          userId: currentUserId,
          items: itemsDraft,
        }),
      });
      onDbChange(res.db);
      setSelectedId(res.adjustment.id);
      setIsNew(false);
      setIsEditing(false);
      onNotify(lang === 'ar' ? 'تم حفظ محضر الجرد كمسودة' : 'Inventory count saved');
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const handlePost = async () => {
    if (!activeAdj) return;
    try {
      const res = await apiRequest<{ db: DatabaseState }>(`/api/inventory-adjustments/${activeAdj.id}/post`, {
        method: 'POST',
        body: JSON.stringify({ userId: currentUserId }),
      });
      onDbChange(res.db);
      onNotify(lang === 'ar' ? 'تم اعتماد الجرد وتسوية المخزون والحسابات' : 'Adjustment posted');
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const handleDelete = async () => {
    if (!activeAdj) return;
    try {
      const res = await apiRequest<{ db: DatabaseState }>(`/api/inventory-adjustments/${activeAdj.id}`, {
        method: 'DELETE',
      });
      onDbChange(res.db);
      setSelectedId(res.db.inventoryAdjustments[0]?.id ?? null);
      onNotify(lang === 'ar' ? 'تم حذف محضر الجرد' : 'Deleted');
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const rows = isEditing ? itemsDraft : activeAdj?.items ?? [];

  return (
    <TwoPaneLayout
      lang={lang}
      listTitle={lang === 'ar' ? 'الجرد المخزني' : 'Inventory Counts'}
      searchQuery={search}
      onSearchChange={setSearch}
      filterValue={statusFilter}
      onFilterChange={setStatusFilter}
      filterOptions={[
        { value: 'all', label: t.allStatuses },
        { value: 'draft', label: t.draftOnly },
        { value: 'posted', label: t.postedOnly },
      ]}
      hasPrev={currentIdx > 0}
      hasNext={currentIdx >= 0 && currentIdx < filtered.length - 1}
      onPrev={() => currentIdx > 0 && setSelectedId(filtered[currentIdx - 1].id)}
      onNext={() => currentIdx < filtered.length - 1 && setSelectedId(filtered[currentIdx + 1].id)}
      currentIndex={currentIdx}
      selectedKey={activeAdj?.id ?? null}
      listCount={filtered.length}
      hasSelection={Boolean(activeAdj)}
      isEditing={isEditing}
      isNew={isNew}
      canEdit={false}
      canPost
      isPosted={!isNew && activeAdj?.status === 'posted'}
      onNew={handleNew}
      onSave={handleSave}
      onCancel={() => {
        setIsNew(false);
        setIsEditing(false);
      }}
      onDelete={handleDelete}
      onPost={handlePost}
      listContent={
        filtered.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500">{t.noRecords}</div>
        ) : (
          filtered.map((adj) => {
            const wh = db.warehouses.find((w) => w.id === adj.warehouseId);
            const selected = activeAdj?.id === adj.id && !isNew;
            return (
              <button
                key={adj.id}
                type="button"
                onClick={() => {
                  setSelectedId(adj.id);
                  setIsNew(false);
                  setIsEditing(false);
                }}
                className={`w-full text-start px-3 py-2 rounded-lg text-sm transition-colors flex items-center justify-between gap-2 ${
                  selected
                    ? 'bg-sky-200/80 text-slate-900 font-semibold'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <span className="truncate">
                  <span className="font-mono tabular-nums me-2">{adj.no}</span>
                  <span>{wh?.name ?? adj.date}</span>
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
      {!activeAdj && !isNew ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <p className="text-sm text-slate-500">
            {lang === 'ar' ? 'لا توجد محاضر جرد مسجلة بعد. ابدأ بإنشاء جرد مخزني جديد.' : 'No inventory counts yet.'}
          </p>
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
              {lang === 'ar' ? 'بيانات محضر الجرد المحدد' : 'Selected Inventory Count Details'}
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">{t.date}</label>
                <input
                  type="date"
                  disabled={!isEditing}
                  value={isEditing ? date : activeAdj?.date ?? ''}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-600 focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">{t.warehouse}</label>
                <select
                  disabled={!isEditing}
                  value={isEditing ? warehouseId : activeAdj?.warehouseId ?? 1}
                  onChange={(e) => {
                    const wh = Number(e.target.value);
                    setWarehouseId(wh);
                    setItemsDraft(buildItemsForWarehouse(wh));
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-600 focus:outline-none focus:border-blue-600"
                >
                  {db.warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">{t.notes}</label>
                <input
                  type="text"
                  disabled={!isEditing}
                  value={isEditing ? note : activeAdj?.note ?? ''}
                  onChange={(e) => setNote(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-600 focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              {lang === 'ar' ? 'مطابقة الكميات الفعلية مقابل النظام' : 'Physical Count vs System Stock'}
            </h3>
            <div className="border border-slate-200 rounded-lg overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-200/75 border-b border-slate-200 text-xs text-slate-700">
                  <tr>
                    <th className="text-start py-2.5 px-3 font-bold">{t.product}</th>
                    <th className="text-end py-2.5 px-3 font-bold">{lang === 'ar' ? 'الكمية بالنظام' : 'System Qty'}</th>
                    <th className="text-end py-2.5 px-3 font-bold">{lang === 'ar' ? 'الكمية الفعلية' : 'Actual Qty'}</th>
                    <th className="text-end py-2.5 px-3 font-bold">{lang === 'ar' ? 'الفرق' : 'Variance'}</th>
                    <th className="text-end py-2.5 px-3 font-bold">{lang === 'ar' ? 'الأثر المالي' : 'Value Impact'}</th>
                    <th className="text-start py-2.5 px-3 font-bold">{lang === 'ar' ? 'السبب' : 'Reason'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((row, idx) => {
                    const prod = db.products.find((p) => p.id === row.productId);
                    const diff = row.actualQtyBase - row.systemQtyBase;
                    const valueDiff = diff * row.unitCostBase;
                    return (
                      <tr key={row.productId} className="odd:bg-white even:bg-slate-100/70">
                        <td className="py-2.5 px-3 font-medium text-slate-900">{prod?.name ?? '-'}</td>
                        <td className="py-2.5 px-3 text-end font-mono tabular-nums text-slate-600">
                          {formatNumber(row.systemQtyBase, 2)}
                        </td>
                        <td className="py-2.5 px-3 text-end font-mono tabular-nums">
                          {isEditing ? (
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={row.actualQtyBase}
                              onChange={(e) => {
                                const actual = Number(e.target.value);
                                const copy = [...itemsDraft];
                                copy[idx] = {
                                  ...copy[idx],
                                  actualQtyBase: actual,
                                  quantityDifference: actual - copy[idx].systemQtyBase,
                                  valueDifference: (actual - copy[idx].systemQtyBase) * copy[idx].unitCostBase,
                                };
                                setItemsDraft(copy);
                              }}
                              className="w-24 px-2 py-1 text-xs text-end font-mono border border-slate-200 rounded bg-white"
                            />
                          ) : (
                            formatNumber(row.actualQtyBase, 2)
                          )}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-end font-mono tabular-nums font-semibold ${
                            diff > 0 ? 'text-emerald-700' : diff < 0 ? 'text-rose-700' : 'text-slate-500'
                          }`}
                        >
                          {diff > 0 ? `+${formatNumber(diff, 2)}` : formatNumber(diff, 2)}
                        </td>
                        <td className="py-2.5 px-3 text-end font-mono tabular-nums">
                          {formatCurrency(valueDiff)}
                        </td>
                        <td className="py-2.5 px-3">
                          {isEditing ? (
                            <input
                              type="text"
                              value={row.reason || ''}
                              onChange={(e) => {
                                const copy = [...itemsDraft];
                                copy[idx] = { ...copy[idx], reason: e.target.value };
                                setItemsDraft(copy);
                              }}
                              placeholder={lang === 'ar' ? 'سبب التسوية' : 'Reason'}
                              className="w-full px-2 py-1 text-xs border border-slate-200 rounded bg-white"
                            />
                          ) : (
                            <span className="text-xs text-slate-600">{row.reason || '-'}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </TwoPaneLayout>
  );
};
