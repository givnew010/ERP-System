import React, { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type {
  DatabaseState,
  InvoicePurchase,
  InvoiceSales,
  Language,
  PaymentMethod,
  PurchaseReturn,
  SalesReturn,
} from '../types/erp';
import { TwoPaneLayout } from './TwoPaneLayout';
import { PrintModal } from './PrintModal';
import { getText } from '../lib/i18n';
import { calculateInvoiceTotals } from '../lib/accountingEngine';
import { apiRequest, formatCurrency, formatNumber } from '../lib/api';

export type InvoiceScreenMode = 'sales' | 'sales-return' | 'purchase' | 'purchase-return';

interface InvoicesViewProps {
  mode: InvoiceScreenMode;
  db: DatabaseState;
  lang: Language;
  currentUserId: number;
  onDbChange: (db: DatabaseState) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

interface LineDraft {
  id?: number;
  productId: number;
  productUnitId: number;
  unitId: number;
  quantity: number;
  price: number;
  discount: number;
}

type AnyDoc = InvoiceSales | SalesReturn | InvoicePurchase | PurchaseReturn;

export const InvoicesView: React.FC<InvoicesViewProps> = ({
  mode,
  db,
  lang,
  currentUserId,
  onDbChange,
  onNotify,
}) => {
  const t = getText(lang);
  const isSalesSide = mode === 'sales' || mode === 'sales-return';
  const isReturn = mode === 'sales-return' || mode === 'purchase-return';

  const docs: AnyDoc[] =
    mode === 'sales'
      ? db.salesInvoices
      : mode === 'sales-return'
        ? db.salesReturns
        : mode === 'purchase'
          ? db.purchaseInvoices
          : db.purchaseReturns;

  const endpointBase =
    mode === 'sales'
      ? '/api/sales-invoices'
      : mode === 'sales-return'
        ? '/api/sales-returns'
        : mode === 'purchase'
          ? '/api/purchase-invoices'
          : '/api/purchase-returns';

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedId, setSelectedId] = useState<number | null>(docs[0]?.id ?? null);
  const [isEditing, setIsEditing] = useState(false);
  const [isNew, setIsNew] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);

  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [partyId, setPartyId] = useState<number | ''>('');
  const [refInvoiceId, setRefInvoiceId] = useState<number | ''>('');
  const [paymentType, setPaymentType] = useState<PaymentMethod>('cash');
  const [warehouseId, setWarehouseId] = useState<number>(db.warehouses[0]?.id ?? 1);
  const [currencyId, setCurrencyId] = useState<number>(db.currencies[0]?.id ?? 1);
  const [taxRate, setTaxRate] = useState<number>(15);
  const [note, setNote] = useState('');
  const [itemsDraft, setItemsDraft] = useState<LineDraft[]>([]);

  const getPartyName = (doc: AnyDoc) => {
    if ('customerId' in doc) {
      return db.customers.find((c) => c.id === doc.customerId)?.name ?? (lang === 'ar' ? 'عميل نقدي' : 'Cash Customer');
    }
    return db.suppliers.find((s) => s.id === doc.supplierId)?.name ?? (lang === 'ar' ? 'مورد نقدي' : 'Cash Supplier');
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return docs.filter((doc) => {
      if (statusFilter === 'draft' && doc.status !== 'draft') return false;
      if (statusFilter === 'posted' && doc.status !== 'posted') return false;
      if (!q) return true;
      return String(doc.no).includes(q) || getPartyName(doc).toLowerCase().includes(q) || doc.date.includes(q);
    });
  }, [docs, search, statusFilter, db.customers, db.suppliers]);

  const activeDoc = useMemo(
    () => docs.find((d) => d.id === selectedId) ?? filtered[0] ?? null,
    [docs, selectedId, filtered],
  );
  const currentIdx = activeDoc ? filtered.findIndex((d) => d.id === activeDoc.id) : -1;

  const createDefaultLine = (): LineDraft => {
    const prod = db.products[0];
    const pu = db.productUnits.find((u) => u.productId === prod?.id) ?? db.productUnits[0];
    return {
      productId: prod?.id ?? 1,
      productUnitId: pu?.id ?? 1,
      unitId: pu?.unitId ?? 1,
      quantity: 1,
      price: isSalesSide ? (pu?.salePrice ?? 0) : (pu?.purchasePrice ?? 0),
      discount: 0,
    };
  };

  const loadDoc = (doc: AnyDoc) => {
    setDate(doc.date);
    setPartyId(('customerId' in doc ? doc.customerId : doc.supplierId) ?? '');
    setRefInvoiceId('saleId' in doc ? doc.saleId : 'purchaseId' in doc ? doc.purchaseId : '');
    setPaymentType(doc.paymentType);
    setWarehouseId(doc.warehouseId);
    setCurrencyId(doc.currencyId);
    setTaxRate(doc.taxRate);
    setNote(doc.note || '');
    setItemsDraft(
      doc.items.map((it) => ({
        id: it.id,
        productId: it.productId,
        productUnitId: it.productUnitId,
        unitId: it.unitId,
        quantity: it.quantity,
        price: it.price,
        discount: it.discount,
      })),
    );
  };

  const handleSelect = (doc: AnyDoc) => {
    setSelectedId(doc.id);
    setIsNew(false);
    setIsEditing(false);
    loadDoc(doc);
  };

  const handleNew = () => {
    setIsNew(true);
    setIsEditing(true);
    setDate(new Date().toISOString().slice(0, 10));
    if (isReturn) {
      const postedRefs = isSalesSide
        ? db.salesInvoices.filter((i) => i.status === 'posted')
        : db.purchaseInvoices.filter((i) => i.status === 'posted');
      const firstRef = postedRefs[0];
      if (firstRef) {
        setRefInvoiceId(firstRef.id);
        setPartyId(('customerId' in firstRef ? firstRef.customerId : firstRef.supplierId) ?? '');
        setWarehouseId(firstRef.warehouseId);
        setPaymentType(firstRef.paymentType);
        setItemsDraft(
          firstRef.items.map((it) => ({
            productId: it.productId,
            productUnitId: it.productUnitId,
            unitId: it.unitId,
            quantity: it.quantity,
            price: it.price,
            discount: 0,
          })),
        );
      } else {
        setRefInvoiceId('');
        setPartyId('');
        setItemsDraft([createDefaultLine()]);
      }
    } else {
      setRefInvoiceId('');
      setPartyId(isSalesSide ? (db.customers[0]?.id ?? '') : (db.suppliers[0]?.id ?? ''));
      setPaymentType('cash');
      setWarehouseId(db.warehouses[0]?.id ?? 1);
      setCurrencyId(db.currencies.find((c) => c.isDefault)?.id ?? 1);
      setTaxRate(15);
      setNote('');
      setItemsDraft([createDefaultLine()]);
    }
  };

  const handleReferenceChange = (refIdVal: number | '') => {
    setRefInvoiceId(refIdVal);
    if (!refIdVal) return;
    const refDoc = isSalesSide
      ? db.salesInvoices.find((i) => i.id === Number(refIdVal))
      : db.purchaseInvoices.find((i) => i.id === Number(refIdVal));
    if (refDoc) {
      setPartyId(('customerId' in refDoc ? refDoc.customerId : refDoc.supplierId) ?? '');
      setWarehouseId(refDoc.warehouseId);
      setPaymentType(refDoc.paymentType);
      setItemsDraft(
        refDoc.items.map((it) => ({
          productId: it.productId,
          productUnitId: it.productUnitId,
          unitId: it.unitId,
          quantity: it.quantity,
          price: it.price,
          discount: 0,
        })),
      );
    }
  };

  const handleSave = async () => {
    if (!itemsDraft.length) {
      onNotify(lang === 'ar' ? 'يجب إضافة صنف واحد على الأقل' : 'Add at least one line item', 'error');
      return;
    }
    if (paymentType === 'credit' && !partyId) {
      onNotify(
        isSalesSide
          ? (lang === 'ar' ? 'يجب اختيار العميل للفاتورة الآجلة' : 'Customer required for credit invoice')
          : (lang === 'ar' ? 'يجب اختيار المورد للفاتورة الآجلة' : 'Supplier required for credit invoice'),
        'error',
      );
      return;
    }
    if (isReturn && !refInvoiceId) {
      onNotify(lang === 'ar' ? 'يجب اختيار الفاتورة المرجعية' : 'Reference invoice is required', 'error');
      return;
    }

    try {
      const payload: Record<string, unknown> = {
        date,
        paymentType,
        warehouseId,
        currencyId,
        taxRate,
        note,
        userId: currentUserId,
        branchId: db.warehouses.find((w) => w.id === warehouseId)?.branchId ?? 1,
        items: itemsDraft,
      };
      if (isSalesSide) {
        payload.customerId = partyId === '' ? null : Number(partyId);
        if (isReturn) payload.saleId = Number(refInvoiceId);
      } else {
        payload.supplierId = partyId === '' ? null : Number(partyId);
        if (isReturn) payload.purchaseId = Number(refInvoiceId);
      }

      if (isNew) {
        const res = await apiRequest<{ invoice?: AnyDoc; db: DatabaseState }>(endpointBase, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onDbChange(res.db);
        if (res.invoice) setSelectedId(res.invoice.id);
        onNotify(lang === 'ar' ? 'تم حفظ المسودة بنجاح' : 'Draft saved');
      } else if (activeDoc) {
        const res = await apiRequest<{ invoice?: AnyDoc; db: DatabaseState }>(`${endpointBase}/${activeDoc.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onDbChange(res.db);
        onNotify(lang === 'ar' ? 'تم تحديث الفاتورة' : 'Invoice updated');
      }
      setIsNew(false);
      setIsEditing(false);
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const handlePost = async () => {
    if (!activeDoc) return;
    try {
      const res = await apiRequest<{ db: DatabaseState }>(`${endpointBase}/${activeDoc.id}/post`, {
        method: 'POST',
        body: JSON.stringify({ userId: currentUserId }),
      });
      onDbChange(res.db);
      onNotify(lang === 'ar' ? 'تم ترحيل الفاتورة وتحديث المخزون والحسابات بنجاح' : 'Posted to ledger and stock');
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const handleDelete = async () => {
    if (!activeDoc) return;
    try {
      const res = await apiRequest<{ db: DatabaseState }>(`${endpointBase}/${activeDoc.id}`, { method: 'DELETE' });
      onDbChange(res.db);
      const nextList =
        mode === 'sales'
          ? res.db.salesInvoices
          : mode === 'sales-return'
            ? res.db.salesReturns
            : mode === 'purchase'
              ? res.db.purchaseInvoices
              : res.db.purchaseReturns;
      setSelectedId(nextList[0]?.id ?? null);
      onNotify(lang === 'ar' ? 'تم الحذف بنجاح' : 'Deleted');
    } catch (err) {
      onNotify((err as Error).message, 'error');
    }
  };

  const displayedItems = isEditing ? itemsDraft : activeDoc?.items ?? [];
  const computed = calculateInvoiceTotals(displayedItems, isEditing ? taxRate : activeDoc?.taxRate ?? 15);
  const activeCurrency = db.currencies.find((c) => c.id === (isEditing ? currencyId : activeDoc?.currencyId)) ?? db.currencies[0];
  const sym = activeCurrency?.symbol ?? '﷼';

  const linkedJournal = useMemo(() => {
    if (!activeDoc || activeDoc.status !== 'posted' || isNew) return null;
    const sourceType =
      mode === 'sales'
        ? 'SALE'
        : mode === 'sales-return'
          ? 'SALES_RETURN'
          : mode === 'purchase'
            ? 'PURCHASE'
            : 'PURCHASE_RETURN';
    return db.journalEntries.find((j) => j.sourceType === sourceType && j.sourceId === activeDoc.id) ?? null;
  }, [db.journalEntries, activeDoc, mode, isNew]);

  const listTitleMap: Record<InvoiceScreenMode, string> = {
    sales: lang === 'ar' ? 'فواتير المبيعات' : 'Sales Invoices',
    'sales-return': lang === 'ar' ? 'مردود المبيعات' : 'Sales Returns',
    purchase: lang === 'ar' ? 'فواتير المشتريات' : 'Purchase Invoices',
    'purchase-return': lang === 'ar' ? 'مردود المشتريات' : 'Purchase Returns',
  };

  const paymentLabels: Record<PaymentMethod, string> = {
    cash: t.paymentCash,
    credit: t.paymentCredit,
    transfer: t.paymentTransfer,
  };

  return (
    <>
      <TwoPaneLayout
        lang={lang}
        listTitle={listTitleMap[mode]}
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
        onPrev={() => currentIdx > 0 && handleSelect(filtered[currentIdx - 1])}
        onNext={() => currentIdx < filtered.length - 1 && handleSelect(filtered[currentIdx + 1])}
        currentIndex={currentIdx}
        selectedKey={activeDoc?.id ?? null}
        listCount={filtered.length}
        hasSelection={Boolean(activeDoc)}
        isEditing={isEditing}
        isNew={isNew}
        canPost
        canPrint
        isPosted={!isNew && activeDoc?.status === 'posted'}
        onNew={handleNew}
        onEdit={() => {
          if (!activeDoc) return;
          loadDoc(activeDoc);
          setIsNew(false);
          setIsEditing(true);
        }}
        onSave={handleSave}
        onCancel={() => {
          setIsNew(false);
          setIsEditing(false);
          if (activeDoc) loadDoc(activeDoc);
        }}
        onDelete={handleDelete}
        onPost={handlePost}
        onPrint={() => setPrintOpen(true)}
        statusBanner={
          activeDoc && !isNew ? (
            <span
              className={`text-xs font-semibold bg-white border border-slate-200 rounded-lg px-3 py-1.5 ${
                activeDoc.status === 'posted' ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {activeDoc.status === 'posted' ? t.statusPosted : t.statusDraft} · #{activeDoc.no}
            </span>
          ) : isNew ? (
            <span className="text-xs font-semibold text-blue-700 bg-white border border-blue-200 rounded-lg px-3 py-1.5">
              {lang === 'ar' ? 'مستند جديد (مسودة)' : 'New Draft'}
            </span>
          ) : null
        }
        listContent={
          filtered.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">{t.noRecords}</div>
          ) : (
            filtered.map((doc) => {
              const selected = activeDoc?.id === doc.id && !isNew;
              return (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => handleSelect(doc)}
                  className={`w-full text-start px-3 py-2 rounded-lg text-sm transition-colors flex items-center justify-between gap-2 ${
                    selected
                      ? 'bg-sky-200/80 text-slate-900 font-semibold'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span className="truncate">
                    <span className="font-mono tabular-nums me-2">{doc.no}</span>
                    <span>{getPartyName(doc)}</span>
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
        {!activeDoc && !isNew ? (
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
            {/* Card 1: Header Data Fields */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <h3 className="text-sm font-bold text-slate-900">
                {lang === 'ar' ? 'بيانات الفاتورة المحددة' : 'Selected Document Details'}
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">
                    {lang === 'ar' ? 'رقم الفاتورة (تلقائي)' : 'Document No. (Auto)'}
                  </label>
                  <input
                    type="text"
                    disabled
                    value={isNew ? (lang === 'ar' ? 'تلقائي عند الحفظ' : 'Auto') : `#${activeDoc?.no ?? ''}`}
                    className="w-full px-3 py-2 text-sm font-mono bg-slate-100 border border-slate-200 rounded-lg text-slate-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">{t.date}</label>
                  <input
                    type="date"
                    disabled={!isEditing}
                    value={isEditing ? date : activeDoc?.date ?? ''}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-600 focus:outline-none focus:border-blue-600"
                  />
                </div>

                {isReturn && (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1.5">
                      {t.referenceInvoice} *
                    </label>
                    <select
                      disabled={!isEditing}
                      value={
                        isEditing
                          ? refInvoiceId
                          : activeDoc && 'saleId' in activeDoc
                            ? activeDoc.saleId
                            : activeDoc && 'purchaseId' in activeDoc
                              ? activeDoc.purchaseId
                              : ''
                      }
                      onChange={(e) => handleReferenceChange(e.target.value ? Number(e.target.value) : '')}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-600 focus:outline-none focus:border-blue-600"
                    >
                      <option value="">{lang === 'ar' ? '-- اختر الفاتورة المرجعية --' : '-- Select Reference --'}</option>
                      {(isSalesSide ? db.salesInvoices : db.purchaseInvoices)
                        .filter((i) => i.status === 'posted')
                        .map((inv) => (
                          <option key={inv.id} value={inv.id}>
                            #{inv.no} ({inv.date}) - {formatCurrency(inv.netAmount)}
                          </option>
                        ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">
                    {isSalesSide ? t.customer : t.supplier}
                  </label>
                  <select
                    disabled={!isEditing}
                    value={
                      isEditing
                        ? partyId
                        : activeDoc
                          ? ('customerId' in activeDoc ? activeDoc.customerId ?? '' : activeDoc.supplierId ?? '')
                          : ''
                    }
                    onChange={(e) => setPartyId(e.target.value ? Number(e.target.value) : '')}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-600 focus:outline-none focus:border-blue-600"
                  >
                    <option value="">{isSalesSide ? (lang === 'ar' ? 'عميل نقدي عام' : 'Walk-in Customer') : (lang === 'ar' ? 'مورد نقدي' : 'Cash Supplier')}</option>
                    {(isSalesSide ? db.customers : db.suppliers).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">{t.paymentType}</label>
                  <select
                    disabled={!isEditing}
                    value={isEditing ? paymentType : activeDoc?.paymentType ?? 'cash'}
                    onChange={(e) => setPaymentType(e.target.value as PaymentMethod)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-600 focus:outline-none focus:border-blue-600"
                  >
                    <option value="cash">{t.paymentCash}</option>
                    <option value="credit">{t.paymentCredit}</option>
                    <option value="transfer">{t.paymentTransfer}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">{t.warehouse}</label>
                  <select
                    disabled={!isEditing}
                    value={isEditing ? warehouseId : activeDoc?.warehouseId ?? 1}
                    onChange={(e) => setWarehouseId(Number(e.target.value))}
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
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">{t.currency}</label>
                  <select
                    disabled={!isEditing}
                    value={isEditing ? currencyId : activeDoc?.currencyId ?? 1}
                    onChange={(e) => setCurrencyId(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-600 focus:outline-none focus:border-blue-600"
                  >
                    {db.currencies.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.symbol})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">{t.notes}</label>
                  <textarea
                    rows={2}
                    disabled={!isEditing}
                    value={isEditing ? note : activeDoc?.note ?? ''}
                    onChange={(e) => setNote(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-600 focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>
            </div>

            {/* Card 2: Line Items */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">
                  {lang === 'ar' ? 'جدول تفاصيل الأصناف' : 'Line Items'}
                </h3>
                {isEditing && (
                  <button
                    type="button"
                    onClick={() => setItemsDraft([...itemsDraft, createDefaultLine()])}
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
                      <th className="text-start py-2.5 px-3 font-bold">{t.product}</th>
                      <th className="text-start py-2.5 px-3 font-bold">{t.unit}</th>
                      <th className="text-end py-2.5 px-3 font-bold">{t.quantity}</th>
                      <th className="text-end py-2.5 px-3 font-bold">{t.price}</th>
                      <th className="text-end py-2.5 px-3 font-bold">{t.discount}</th>
                      <th className="text-end py-2.5 px-3 font-bold">{t.total}</th>
                      {isEditing && <th className="py-2.5 px-3" />}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {displayedItems.map((row, idx) => {
                      const prod = db.products.find((p) => p.id === row.productId);
                      const availUnits = db.productUnits.filter((pu) => pu.productId === row.productId);
                      const unitObj = db.units.find((u) => u.id === row.unitId);
                      const lineTotal = computed.lineTotals[idx] ?? 0;

                      return (
                        <tr key={idx} className="odd:bg-white even:bg-slate-100/70">
                          <td className="py-2.5 px-3">
                            {isEditing ? (
                              <select
                                value={row.productId}
                                onChange={(e) => {
                                  const newProdId = Number(e.target.value);
                                  const firstPu = db.productUnits.find((pu) => pu.productId === newProdId);
                                  const copy = [...itemsDraft];
                                  copy[idx] = {
                                    ...copy[idx],
                                    productId: newProdId,
                                    productUnitId: firstPu?.id ?? 1,
                                    unitId: firstPu?.unitId ?? 1,
                                    price: isSalesSide ? (firstPu?.salePrice ?? 0) : (firstPu?.purchasePrice ?? 0),
                                  };
                                  setItemsDraft(copy);
                                }}
                                className="w-full min-w-[160px] px-2 py-1.5 text-xs border border-slate-200 rounded bg-white"
                              >
                                {db.products.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.name}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span className="font-medium text-slate-900">{prod?.name ?? '-'}</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3">
                            {isEditing ? (
                              <select
                                value={row.productUnitId}
                                onChange={(e) => {
                                  const newPuId = Number(e.target.value);
                                  const pu = availUnits.find((u) => u.id === newPuId);
                                  const copy = [...itemsDraft];
                                  copy[idx] = {
                                    ...copy[idx],
                                    productUnitId: newPuId,
                                    unitId: pu?.unitId ?? copy[idx].unitId,
                                    price: isSalesSide ? (pu?.salePrice ?? 0) : (pu?.purchasePrice ?? 0),
                                  };
                                  setItemsDraft(copy);
                                }}
                                className="px-2 py-1.5 text-xs border border-slate-200 rounded bg-white"
                              >
                                {availUnits.map((pu) => {
                                  const uName = db.units.find((un) => un.id === pu.unitId)?.name ?? '';
                                  return (
                                    <option key={pu.id} value={pu.id}>
                                      {uName} (×{pu.factor})
                                    </option>
                                  );
                                })}
                              </select>
                            ) : (
                              <span className="text-xs text-slate-600">{unitObj?.name ?? '-'}</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-end font-mono tabular-nums">
                            {isEditing ? (
                              <input
                                type="number"
                                min="0.01"
                                step="0.01"
                                value={row.quantity}
                                onChange={(e) => {
                                  const copy = [...itemsDraft];
                                  copy[idx] = { ...copy[idx], quantity: Number(e.target.value) };
                                  setItemsDraft(copy);
                                }}
                                className="w-20 px-2 py-1 text-xs text-end font-mono border border-slate-200 rounded bg-white"
                              />
                            ) : (
                              formatNumber(row.quantity, 2)
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-end font-mono tabular-nums">
                            {isEditing ? (
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={row.price}
                                onChange={(e) => {
                                  const copy = [...itemsDraft];
                                  copy[idx] = { ...copy[idx], price: Number(e.target.value) };
                                  setItemsDraft(copy);
                                }}
                                className="w-24 px-2 py-1 text-xs text-end font-mono border border-slate-200 rounded bg-white"
                              />
                            ) : (
                              formatCurrency(row.price, sym)
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-end font-mono tabular-nums">
                            {isEditing ? (
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={row.discount}
                                onChange={(e) => {
                                  const copy = [...itemsDraft];
                                  copy[idx] = { ...copy[idx], discount: Number(e.target.value) };
                                  setItemsDraft(copy);
                                }}
                                className="w-20 px-2 py-1 text-xs text-end font-mono border border-slate-200 rounded bg-white"
                              />
                            ) : (
                              formatCurrency(row.discount, sym)
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-end font-mono tabular-nums font-semibold text-slate-900">
                            {formatCurrency(lineTotal, sym)}
                          </td>
                          {isEditing && (
                            <td className="py-2.5 px-3 text-center">
                              {itemsDraft.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => setItemsDraft(itemsDraft.filter((_, i) => i !== idx))}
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

              {/* Invoice Totals Summary */}
              <div className="flex justify-end">
                <div className="w-full max-w-xs border border-slate-200 rounded-lg p-4 space-y-2 bg-slate-50/70 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">{t.subtotal}</span>
                    <span className="font-mono tabular-nums font-medium">{formatCurrency(computed.subtotal, sym)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">{t.discount}</span>
                    <span className="font-mono tabular-nums font-medium">{formatCurrency(computed.discountTotal, sym)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">{t.tax}</span>
                    <span className="font-mono tabular-nums font-medium">{formatCurrency(computed.taxAmount, sym)}</span>
                  </div>
                  <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-sm font-bold text-slate-900">
                    <span>{t.netTotal}</span>
                    <span className="font-mono tabular-nums">{formatCurrency(computed.netAmount, sym)}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Linked Journal Entry when Posted */}
            {linkedJournal && (
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <h3 className="text-sm font-bold text-slate-900">
                  {lang === 'ar' ? `القيد المحاسبي المرحل (#${linkedJournal.no})` : `Posted Journal Entry (#${linkedJournal.no})`}
                </h3>
                <div className="border border-slate-200 rounded-lg overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-200/75 border-b border-slate-200 text-slate-700">
                      <tr>
                        <th className="text-start py-2 px-3 font-bold">{lang === 'ar' ? 'الحساب' : 'Account'}</th>
                        <th className="text-end py-2 px-3 font-bold">{t.debit}</th>
                        <th className="text-end py-2 px-3 font-bold">{t.credit}</th>
                        <th className="text-start py-2 px-3 font-bold">{lang === 'ar' ? 'البيان' : 'Note'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {linkedJournal.lines.map((line) => {
                        const acc = db.accounts.find((a) => a.id === line.accountId);
                        return (
                          <tr key={line.id} className="odd:bg-white even:bg-slate-100/70">
                            <td className="py-2 px-3 font-medium text-slate-900">
                              <span className="font-mono text-slate-500 me-1.5">{acc?.code}</span>
                              {lang === 'ar' ? acc?.name : acc?.nameEn}
                            </td>
                            <td className="py-2 px-3 text-end font-mono tabular-nums">{formatCurrency(line.debit, sym)}</td>
                            <td className="py-2 px-3 text-end font-mono tabular-nums">{formatCurrency(line.credit, sym)}</td>
                            <td className="py-2 px-3 text-slate-600">{line.note}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}
      </TwoPaneLayout>

      {activeDoc && (
        <PrintModal
          open={printOpen}
          onClose={() => setPrintOpen(false)}
          title={`${listTitleMap[mode]} #${activeDoc.no}`}
          subtitle={activeDoc.date}
          lang={lang}
        >
          <div className="space-y-6">
            <div className="flex items-start justify-between border-b border-slate-200 pb-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">{t.appName}</h2>
                <p className="text-xs text-slate-500">{t.appSubtitle}</p>
              </div>
              <div className="text-end">
                <div className="font-bold text-base">
                  {listTitleMap[mode]} #{activeDoc.no}
                </div>
                <div className="text-xs text-slate-600 font-mono">{activeDoc.date}</div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 text-xs">
              <div>
                <span className="text-slate-500">{isSalesSide ? t.customer : t.supplier}: </span>
                <strong className="text-slate-900">{getPartyName(activeDoc)}</strong>
              </div>
              <div>
                <span className="text-slate-500">{t.paymentType}: </span>
                <strong className="text-slate-900">{paymentLabels[activeDoc.paymentType]}</strong>
              </div>
            </div>

            <table className="w-full text-xs border border-slate-200">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="text-start p-2">{t.product}</th>
                  <th className="text-start p-2">{t.unit}</th>
                  <th className="text-end p-2">{t.quantity}</th>
                  <th className="text-end p-2">{t.price}</th>
                  <th className="text-end p-2">{t.discount}</th>
                  <th className="text-end p-2">{t.total}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {activeDoc.items.map((it) => {
                  const prod = db.products.find((p) => p.id === it.productId);
                  const unit = db.units.find((u) => u.id === it.unitId);
                  return (
                    <tr key={it.id}>
                      <td className="p-2">{prod?.name}</td>
                      <td className="p-2">{unit?.name}</td>
                      <td className="p-2 text-end font-mono tabular-nums">{it.quantity}</td>
                      <td className="p-2 text-end font-mono tabular-nums">{formatCurrency(it.price, sym)}</td>
                      <td className="p-2 text-end font-mono tabular-nums">{formatCurrency(it.discount, sym)}</td>
                      <td className="p-2 text-end font-mono tabular-nums font-semibold">{formatCurrency(it.total, sym)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            <div className="flex justify-end">
              <div className="w-64 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span>{t.subtotal}:</span>
                  <span className="font-mono tabular-nums">{formatCurrency(activeDoc.subtotal, sym)}</span>
                </div>
                <div className="flex justify-between">
                  <span>{t.discount}:</span>
                  <span className="font-mono tabular-nums">{formatCurrency(activeDoc.discountTotal, sym)}</span>
                </div>
                <div className="flex justify-between">
                  <span>{t.tax}:</span>
                  <span className="font-mono tabular-nums">{formatCurrency(activeDoc.taxAmount, sym)}</span>
                </div>
                <div className="flex justify-between pt-2 border-t border-slate-200 font-bold text-sm">
                  <span>{t.netTotal}:</span>
                  <span className="font-mono tabular-nums">{formatCurrency(activeDoc.netAmount, sym)}</span>
                </div>
              </div>
            </div>
          </div>
        </PrintModal>
      )}
    </>
  );
};
