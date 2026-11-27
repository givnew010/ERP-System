import React, { useEffect, useRef, useState } from 'react';
import type { Language } from '../types/erp';

export function useRecordTransitionLoading(
  activeKey: string | number | null | undefined,
  isEditing: boolean,
  isNew: boolean,
  durationMs = 280,
): boolean {
  const [isLoading, setIsLoading] = useState(false);
  const prevKeyRef = useRef<string | number | null | undefined>(activeKey);
  const wasNewRef = useRef<boolean>(isNew);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (isEditing || isNew) {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      setIsLoading(false);
      prevKeyRef.current = activeKey;
      wasNewRef.current = isNew;
      return;
    }

    const keyChanged = prevKeyRef.current !== activeKey;
    const cameFromNew = wasNewRef.current && !isNew;
    prevKeyRef.current = activeKey;
    wasNewRef.current = isNew;

    if (keyChanged && activeKey != null && !cameFromNew) {
      if (timerRef.current) clearTimeout(timerRef.current);
      setIsLoading(true);
      timerRef.current = setTimeout(() => {
        setIsLoading(false);
        timerRef.current = null;
      }, durationMs);
    }
  }, [activeKey, isEditing, isNew, durationMs]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  return isLoading;
}

export const DataSectionSkeleton: React.FC<{ lang: Language }> = ({ lang }) => {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={lang === 'ar' ? 'جاري تحميل بيانات السجل' : 'Loading record data'}
      data-testid="data-section-skeleton"
      className="space-y-4 animate-pulse"
    >
      {/* Card 1 Skeleton: Main Form Fields */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="h-4 w-36 bg-slate-200 rounded" />
          <span className="text-xs text-slate-400 font-medium">
            {lang === 'ar' ? 'جاري استرجاع البيانات...' : 'Retrieving data...'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="space-y-2">
              <div className="h-3 w-16 bg-slate-200 rounded" />
              <div className="h-9 w-full bg-slate-100 border border-slate-200/70 rounded-lg" />
            </div>
          ))}
        </div>

        <div className="space-y-2">
          <div className="h-3 w-20 bg-slate-200 rounded" />
          <div className="h-16 w-full bg-slate-100 border border-slate-200/70 rounded-lg" />
        </div>
      </div>

      {/* Card 2 Skeleton: Details Table */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="h-4 w-32 bg-slate-200 rounded" />
        <div className="border border-slate-200 rounded-lg overflow-hidden">
          <div className="bg-slate-200/75 px-3 py-3 grid grid-cols-6 gap-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-3 bg-slate-300/80 rounded" />
            ))}
          </div>
          <div className="divide-y divide-slate-100">
            {Array.from({ length: 4 }).map((_, rowIdx) => (
              <div
                key={rowIdx}
                className={`px-3 py-3 grid grid-cols-6 gap-3 ${
                  rowIdx % 2 === 0 ? 'bg-white' : 'bg-slate-100/70'
                }`}
              >
                {Array.from({ length: 6 }).map((_, colIdx) => (
                  <div key={colIdx} className="h-3.5 bg-slate-200/80 rounded" />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
