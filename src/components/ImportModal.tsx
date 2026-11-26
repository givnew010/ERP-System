import React, { useState } from 'react';
import { FileUp, Upload, X } from 'lucide-react';
import type { Language } from '../types/erp';

interface ImportModalProps {
  open: boolean;
  onClose: () => void;
  entity: 'products' | 'customers' | 'suppliers';
  lang: Language;
  onImport: (csvText: string) => Promise<void>;
}

const TEMPLATES: Record<'products' | 'customers' | 'suppliers', string> = {
  products: 'name,barcode,salePrice,purchasePrice,quantity,notes\nلوحة مفاتيح ميكانيكية,628100100201,280,190,15,مفاتيح زرقاء مضيئة\nفأرة لاسلكية احترافية,628100100202,140,85,30,دقة 4000 DPI',
  customers: 'name,phone,email,address,openingBalance,balanceType\nشركة البنيان الحديثة,0504455667,info@bunyan.sa,حي الملقا الرياض,3500,debit\nمؤسسة السحاب للتجارة,0553322110,ap@sahab.sa,طريق الملك جدة,0,debit',
  suppliers: 'name,phone,email,address,openingBalance,balanceType\nشركة المدار للتقنية,0119988776,sales@almadar.sa,الرياض,4200,credit\nمؤسسة الوفاق التجارية,0124433221,orders@wifaq.sa,جدة,0,credit',
};

export const ImportModal: React.FC<ImportModalProps> = ({ open, onClose, entity, lang, onImport }) => {
  const [csvText, setCsvText] = useState(TEMPLATES[entity]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  if (!open) return null;

  const titleMap = {
    products: lang === 'ar' ? 'استيراد المنتجات (CSV)' : 'Import Products (CSV)',
    customers: lang === 'ar' ? 'استيراد العملاء (CSV)' : 'Import Customers (CSV)',
    suppliers: lang === 'ar' ? 'استيراد الموردين (CSV)' : 'Import Suppliers (CSV)',
  };

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setCsvText(reader.result);
    };
    reader.readAsText(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await onImport(csvText);
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={titleMap[entity]}
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
    >
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <h3 className="text-sm font-bold text-slate-900">{titleMap[entity]}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label={lang === 'ar' ? 'إغلاق' : 'Close'}
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer">
              <FileUp className="w-4 h-4" />
              <span>{lang === 'ar' ? 'رفع ملف CSV' : 'Upload CSV File'}</span>
              <input type="file" accept=".csv,.txt" onChange={handleFile} className="hidden" />
            </label>
            <button
              type="button"
              onClick={() => setCsvText(TEMPLATES[entity])}
              className="text-xs font-medium text-teal-700 hover:underline"
            >
              {lang === 'ar' ? 'استعادة نموذج البيانات التجريبي' : 'Load Sample Template'}
            </button>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">
              {lang === 'ar' ? 'بيانات CSV (السطر الأول للعناوين)' : 'CSV Data (First row headers)'}
            </label>
            <textarea
              rows={7}
              dir="ltr"
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              className="w-full p-3 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
            />
          </div>

          {error && (
            <div className="p-3 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg">
              {error}
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
          >
            {lang === 'ar' ? 'إلغاء' : 'Cancel'}
          </button>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg disabled:opacity-50"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{loading ? (lang === 'ar' ? 'جاري الاستيراد...' : 'Importing...') : (lang === 'ar' ? 'تنفيذ الاستيراد' : 'Import Now')}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
