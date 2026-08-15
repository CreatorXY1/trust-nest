import { currency } from './formatters';

export const ANALYTICS_RANGE_OPTIONS = [
  { label: '7D', value: 7 },
  { label: '30D', value: 30 },
  { label: '1Y', value: 365 },
];

export const DASHBOARD_RANGE_OPTIONS = [
  { label: '7D', value: 7 },
  { label: '14D', value: 14 },
  { label: '30D', value: 30 },
  { label: '1Y', value: 365 },
];

export function formatSellerAmount(amount, currencyCode = 'PHP') {
  const numeric = Number(amount ?? 0);
  return currency(Number.isFinite(numeric) ? numeric : 0, currencyCode || 'PHP');
}

export function normalizeChartRows(rows = []) {
  return (rows ?? []).map((row) => ({
    label: row.label ?? '',
    value: Number(row.value ?? 0),
    category: row.category,
  }));
}

export function sumChartValues(rows = []) {
  return normalizeChartRows(rows).reduce((sum, row) => sum + row.value, 0);
}

export function peakChartValue(rows = []) {
  const values = normalizeChartRows(rows).map((row) => row.value);
  return values.length ? Math.max(...values) : 0;
}

export function sampleChartLabels(rows = [], maxLabels = 6) {
  const normalized = normalizeChartRows(rows);
  if (!normalized.length) return [];
  if (normalized.length <= maxLabels) return normalized.map((row) => row.label);

  const step = Math.max(1, Math.floor((normalized.length - 1) / (maxLabels - 1)));
  const labels = [];
  for (let i = 0; i < normalized.length; i += step) {
    labels.push(normalized[i].label);
  }
  const last = normalized[normalized.length - 1].label;
  if (labels[labels.length - 1] !== last) labels.push(last);
  return labels;
}

export function buildRevenueSummary(revenueByDay, formatAmount) {
  const rows = normalizeChartRows(revenueByDay);
  const total = sumChartValues(rows);
  const peak = peakChartValue(rows);
  return {
    total: formatAmount(total),
    peakDaily: formatAmount(peak),
  };
}

export function getStockLevel(stock) {
  const value = Number(stock ?? 0);
  if (value <= 2) return 'critical';
  if (value <= 5) return 'warning';
  return 'ok';
}

export function stockBarPercent(stock, maxStock = 20) {
  const value = Number(stock ?? 0);
  return Math.max(8, Math.min(100, Math.round((value / maxStock) * 100)));
}

const CATEGORY_COLORS = ['cyan', 'pink'];

export function categoryColor(index) {
  return CATEGORY_COLORS[index % CATEGORY_COLORS.length];
}

export function buildCategoryBars(categories = []) {
  const rows = normalizeChartRows(categories);
  const max = Math.max(...rows.map((row) => row.value), 1);
  return rows.map((row, index) => ({
    name: row.label,
    value: row.value,
    displayValue: String(row.value),
    percent: Math.round((row.value / max) * 100),
    color: categoryColor(index),
  }));
}

export function buildCompletionRate(metrics = {}) {
  const completed = Number(metrics.completedOrders ?? 0);
  const active = Number(metrics.activeOrders ?? 0);
  const total = completed + active;
  if (!total) return { rate: '0%', progressPercent: 0, completed: 0, active: 0 };
  const rate = (completed / total) * 100;
  return {
    rate: `${rate.toFixed(1)}%`,
    progressPercent: Math.round(rate),
    completed,
    active,
  };
}

export function chartMaxValue(rows = []) {
  return Math.max(...normalizeChartRows(rows).map((row) => row.value), 1);
}
