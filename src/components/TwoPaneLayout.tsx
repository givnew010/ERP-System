import React from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Plus,
  Printer,
  Save,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { Language } from '../types/erp';
import { getText } from '../lib/i18n';

export interface ListFilterOption {
  value: string;
  label: string;
}

interface TwoPaneLayoutProps {
  lang: Language;
  listTitle: string;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  filterValue?: string;
  onFilterChange?: (val: string) => void;
  filterOptions?: ListFilterOption[];
  hasPrev: boolean;
  hasNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  listCount: number;
  listContent: React.ReactNode;
  // Action Bar (Content Section top)
  isEditing: boolean;
  isNew: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  canPost?: boolean;
  canPrint?: boolean;
  canImport?: boolean;
  isPosted?: boolean;
  onNew: () => void;
  onEdit?: () => void;
  onSave?: () => void;
  onCancel?: () => void;
  onDelete?: () => void;
  onPost?: () => void;
  onPrint?: () => void;
  onImport?: () => void;
  statusBanner?: React.ReactNode;
  children: React.ReactNode;
}

export const TwoPaneLayout: React.FC<TwoPaneLayoutProps> = ({
  lang,
  listTitle,
  searchQuery,
  onSearchChange,
  filterValue,
  onFilterChange,
  filterOptions,
  hasPrev,
  hasNext,
  onPrev,
  onNext,
  listCount,
  listContent,
  isEditing,
  isNew,
  canEdit = true,
  canDelete = true,
  canPost = false,
  canPrint = false,
  canImport = false,
  isPosted = false,
  onNew,
  onEdit,
  onSave,
  onCancel,
  onDelete,
  onPost,
  onPrint,
  onImport,
  statusBanner,
  children,
}) => {
  const t = getText(lang);

  return (
    <div className="flex flex-col lg:flex-row gap-4 h-full min-h-0">
      {/* List Section (Right in Arabic RTL, Left in English LTR automatically via flex-row in dir=rtl/ltr) */}
      <section
        aria-label={listTitle}
        className="no-print w-full lg:w-[340px] xl:w-[370px] shrink-0 bg-white border border-slate-200 rounded-xl flex flex-col min-h-[280px] lg:min-h-0 overflow-hidden"
      >
        <div className="p-4 border-b border-slate-200 space-y-3 bg-slate-50/70">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">{listTitle}</h2>
            <span className="text-xs font-mono tabular-nums text-slate-500">{listCount}</span>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute top-2.5 start-3 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={t.searchPlaceholder}
              aria-label={t.searchPlaceholder}
              className="w-full ps-9 pe-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            {filterOptions && onFilterChange ? (
              <select
                value={filterValue}
                onChange={(e) => onFilterChange(e.target.value)}
                aria-label={t.allStatuses}
                className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-teal-600"
              >
                {filterOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            ) : (
              <div className="flex-1" />
            )}

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={onPrev}
                disabled={!hasPrev}
                aria-label={t.prevRecord}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
              >
                {lang === 'ar' ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
                <span>{t.prevRecord}</span>
              </button>
              <button
                type="button"
                onClick={onNext}
                disabled={!hasNext}
                aria-label={t.nextRecord}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
              >
                <span>{t.nextRecord}</span>
                {lang === 'ar' ? <ChevronLeft className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {listContent}
        </div>
      </section>

      {/* Content Section */}
      <section className="flex-1 bg-white border border-slate-200 rounded-xl flex flex-col min-w-0 overflow-hidden">
        {/* Top Action Bar */}
        <div className="no-print px-5 py-3.5 border-b border-slate-200 bg-slate-50/50 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onNew}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t.newBtn}</span>
            </button>

            {isEditing && onSave && (
              <button
                type="button"
                onClick={onSave}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{t.saveBtn}</span>
              </button>
            )}

            {isEditing && onCancel && (
              <button
                type="button"
                onClick={onCancel}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <X className="w-3.5 h-3.5" />
                <span>{t.cancelBtn}</span>
              </button>
            )}

            {!isEditing && !isNew && canEdit && onEdit && !isPosted && (
              <button
                type="button"
                onClick={onEdit}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>{t.editBtn}</span>
              </button>
            )}

            {!isEditing && !isNew && canPost && onPost && !isPosted && (
              <button
                type="button"
                onClick={onPost}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{t.postBtn}</span>
              </button>
            )}

            {!isEditing && !isNew && canDelete && onDelete && !isPosted && (
              <button
                type="button"
                onClick={onDelete}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t.deleteBtn}</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {statusBanner}
            {canPrint && onPrint && !isNew && (
              <button
                type="button"
                onClick={onPrint}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{t.printBtn}</span>
              </button>
            )}
            {canImport && onImport && (
              <button
                type="button"
                onClick={onImport}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{t.importBtn}</span>
              </button>
            )}
          </div>
        </div>

        {/* Main Fields + Sub Tables */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">{children}</div>
      </section>
    </div>
  );
};
