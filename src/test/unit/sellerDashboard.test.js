import { describe, expect, it } from 'vitest';
import {
  buildCategoryBars,
  buildCompletionRate,
  buildRevenueSummary,
  chartMaxValue,
  formatSellerAmount,
  getStockLevel,
  normalizeChartRows,
  sampleChartLabels,
  sumChartValues,
} from '../../utils/sellerDashboard';

describe('sellerDashboard helpers', () => {
  it('normalizes chart rows and sums values', () => {
    const rows = normalizeChartRows([
      { label: 'Mon', value: '10' },
      { label: 'Tue', value: 5 },
    ]);

    expect(rows).toEqual([
      { label: 'Mon', value: 10, category: undefined },
      { label: 'Tue', value: 5, category: undefined },
    ]);
    expect(sumChartValues(rows)).toBe(15);
    expect(chartMaxValue(rows)).toBe(10);
  });

  it('samples chart labels without dropping the last point', () => {
    const rows = Array.from({ length: 10 }, (_, index) => ({
      label: `Day ${index + 1}`,
      value: index,
    }));

    const labels = sampleChartLabels(rows, 4);
    expect(labels[0]).toBe('Day 1');
    expect(labels[labels.length - 1]).toBe('Day 10');
  });

  it('builds revenue summary with formatted amounts', () => {
    const summary = buildRevenueSummary(
      [{ label: 'Mon', value: 100 }, { label: 'Tue', value: 250 }],
      (amount) => formatSellerAmount(amount, 'PHP'),
    );

    expect(summary.total).toContain('350');
    expect(summary.peakDaily).toContain('250');
  });

  it('builds category bars relative to the largest category', () => {
    const bars = buildCategoryBars([
      { label: 'Tools', value: 10 },
      { label: 'Furniture', value: 5 },
    ]);

    expect(bars[0].percent).toBe(100);
    expect(bars[1].percent).toBe(50);
    expect(bars[0].displayValue).toBe('10');
  });

  it('computes order completion rate from metrics', () => {
    expect(buildCompletionRate({ completedOrders: 3, activeOrders: 1 })).toEqual({
      rate: '75.0%',
      progressPercent: 75,
      completed: 3,
      active: 1,
    });
    expect(buildCompletionRate({ completedOrders: 0, activeOrders: 0 }).rate).toBe('0%');
  });

  it('classifies stock levels for inventory health', () => {
    expect(getStockLevel(2)).toBe('critical');
    expect(getStockLevel(4)).toBe('warning');
    expect(getStockLevel(10)).toBe('ok');
  });
});
