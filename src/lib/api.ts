export async function apiRequest<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers ?? {}),
    },
    ...options,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'حدث خطأ أثناء تنفيذ العملية');
  }
  return data as T;
}

export function formatCurrency(amount: number, symbol = 'ر.س'): string {
  const val = Number.isFinite(amount) ? amount : 0;
  return `${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${symbol}`;
}

export function formatNumber(value: number, decimals = 2): string {
  const val = Number.isFinite(value) ? value : 0;
  return val.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}
