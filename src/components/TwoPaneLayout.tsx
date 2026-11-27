import React from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Plus,
  Printer,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { Language } from '../types/erp';
import { getText } from '../lib/i18n';
import { DataSectionSkeleton, useRecordTransitionLoading } from './DataSectionSkeleton';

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
  currentIndex?: number;
  selectedKey?: string | number | null;
  listCount: number;
  listContent: React.ReactNode;
  // Control Section (Operations top buttons)
  isEditing: boolean;
  isNew: boolean;
  hasSelection?: boolean;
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
  currentIndex = 0,
  selectedKey,
  listCount,
  listContent,
  isEditing,
  isNew,
  hasSelection = true,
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
  const isLoadingRecord = useRecordTransitionLoading(selectedKey, isEditing, isNew);

  return (
    <div className="flex flex-col sm:flex-row h-full min-h-0 w-full">
      {/* 1. List Section (القائمة - السجلات المحفوظة) */}
      <section
        aria-label={listTitle}
        className="no-print w-full sm:w-[240px] md:w-[264px] shrink-0 bg-white border-b sm:border-b-0 sm:border-e border-slate-200 flex flex-col max-h-[250px] sm:max-h-none sm:h-full overflow-hidden"
      >
        <div className="p-3.5 space-y-2.5 border-b border-slate-100">
          <h2 className="text-base font-bold text-slate-900">{listTitle}</h2>

          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={lang === 'ar' ? 'ابحث...' : t.searchPlaceholder}
            aria-label={t.searchPlaceholder}
            className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          />

          {filterOptions && onFilterChange && (
            <select
              value={filterValue}
              onChange={(e) => onFilterChange(e.target.value)}
              aria-label={t.allStatuses}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-blue-600"
            >
              {filterOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          )}

          <div className="flex items-center justify-between pt-1 text-xs text-slate-600">
            <button
              type="button"
              onClick={onPrev}
              disabled={!hasPrev}
              aria-label={t.prevRecord}
              className="inline-flex items-center gap-1 px-2 py-1 rounded hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
            >
              {lang === 'ar' ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
              <span>{t.prevRecord}</span>
            </button>

            <span className="font-mono tabular-nums font-medium text-slate-700">
              {listCount === 0 ? '0 / 0' : `${Math.max(1, currentIndex + 1)} / ${listCount}`}
            </span>

            <button
              type="button"
              onClick={onNext}
              disabled={!hasNext}
              aria-label={t.nextRecord}
              className="inline-flex items-center gap-1 px-2 py-1 rounded hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
            >
              <span>{t.nextRecord}</span>
              {lang === 'ar' ? <ChevronLeft className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
          {listContent}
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
            {!isEditing && (
              <button
                type="button"
                onClick={onNew}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>{t.newBtn}</span>
              </button>
            )}

            {isEditing && onSave && (
              <button
                type="button"
                onClick={onSave}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{t.saveBtn}</span>
              </button>
            )}

            {isEditing && onCancel && (
              <button
                type="button"
                onClick={onCancel}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <X className="w-3.5 h-3.5" />
                <span>{t.cancelBtn}</span>
              </button>
            )}

            {!isEditing && !isNew && hasSelection && canEdit && onEdit && !isPosted && (
              <button
                type="button"
                onClick={onEdit}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-slate-900 bg-amber-400 hover:bg-amber-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>{t.editBtn}</span>
              </button>
            )}

            {!isEditing && !isNew && hasSelection && canPost && onPost && !isPosted && (
              <button
                type="button"
                onClick={onPost}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{t.postBtn}</span>
              </button>
            )}

            {!isEditing && !isNew && hasSelection && canDelete && onDelete && !isPosted && (
              <button
                type="button"
                onClick={onDelete}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t.deleteBtn}</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {statusBanner}
            {!isEditing && canPrint && onPrint && !isNew && hasSelection && (
              <button
                type="button"
                onClick={onPrint}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{t.printBtn}</span>
              </button>
            )}
            {!isEditing && canImport && onImport && (
              <button
                type="button"
                onClick={onImport}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{t.importBtn}</span>
              </button>
            )}
          </div>
        </div>

        {/* ب) Data Section (قسم البيانات) */}
        <div className="space-y-4">
          {isLoadingRecord ? <DataSectionSkeleton lang={lang} /> : children}
        </div>
      </section>
    </div>
  );
};
