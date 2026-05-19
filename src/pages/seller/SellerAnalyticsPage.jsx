import { useEffect, useMemo, useState } from 'react';
import Button from '../../components/ui/Button';
import Spinner from '../../components/ui/Spinner';
import { sellerAPI } from '../../services/api';
import { currency, getOrderStatus } from '../../utils/formatters';

const RANGE_OPTIONS = [
  { key: '7', label: '7 Days' },
  { key: '30', label: '30 Days' },
  { key: '365', label: '1 Year' },
];

function chartMax(data) {
  return Math.max(1, ...data.map((item) => Number(item.value) || 0));
}

function Card({ title, caption, children, style }) {
  return (
    <section
      style={{
        background: 'var(--sv-bg-card)',
        border: '1px solid var(--sv-border-light)',
        borderRadius: 16,
        boxShadow: '0 1px 4px rgba(15,23,42,0.06)',
        overflow: 'hidden',
        ...style,
      }}
    >
      <div style={{ padding: 16, background: 'var(--sv-bg-section)', borderBottom: '1px solid var(--sv-row-divider)' }}>
        <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 18, fontWeight: 800, color: 'var(--sv-text)' }}>
          {title}
        </h2>
        {caption ? <p style={{ marginTop: 8, fontSize: 13, color: 'var(--sv-text-secondary)' }}>{caption}</p> : null}
      </div>
      <div style={{ padding: 16 }}>{children}</div>
    </section>
  );
}

function EmptyState({ title, description }) {
  return (
    <div style={{ padding: 16, borderRadius: 14, border: '1px dashed var(--sv-border)', background: 'var(--sv-bg-section)' }}>
      <p style={{ fontSize: 14, fontWeight: 800, color: 'var(--sv-text)' }}>{title}</p>
      <p style={{ marginTop: 8, fontSize: 13, color: 'var(--sv-text-secondary)' }}>{description}</p>
    </div>
  );
}

function VerticalBarChart({ data, valueFormatter = (value) => value }) {
  const max = chartMax(data);
  const visible = data.slice(0, 8);

  if (!visible.some((item) => Number(item.value) > 0)) {
    return (
      <EmptyState
        title="No distribution data available yet."
        description="Add products to start tracking category distribution."
      />
    );
  }

  return (
    <div className="seller-bar-chart" role="img" aria-label="Bar chart">
      {visible.map((item, index) => {
        const value = Number(item.value) || 0;
        const height = Math.max(8, Math.round((value / max) * 100));
        return (
          <div className="seller-bar-chart__item" key={`${item.label}-${index}`}>
            <span className="seller-bar-chart__value">{valueFormatter(value)}</span>
            <div className="seller-bar-chart__track">
              <div
                className="seller-bar-chart__bar"
                style={{
                  height: `${height}%`,
                  background: index % 2 === 0 ? 'var(--sv-money)' : 'var(--sv-accent-mid)',
                }}
              />
            </div>
            <span className="seller-bar-chart__label" title={item.label}>{item.label}</span>
          </div>
        );
      })}
    </div>
  );
}

function HorizontalBarChart({ data, valueFormatter = (value) => value, mode = 'default' }) {
  const max = chartMax(data);
  const visible = data.slice(0, 8);

  if (!visible.length || !visible.some((item) => Number(item.value) >= 0)) {
    return (
      <EmptyState
        title="No data available yet."
        description="Once you have orders, charts will populate automatically."
      />
    );
  }

  return (
    <div className="seller-horizontal-chart" role="img" aria-label="Horizontal bar chart">
      {visible.map((item, index) => {
        const value = Number(item.value) || 0;
        const width = Math.max(5, Math.round((value / max) * 100));
        const color = mode === 'stock'
          ? (value <= 2 ? 'var(--sv-danger)' : 'var(--sv-warn)')
          : (index % 2 === 0 ? 'var(--sv-money)' : 'var(--sv-accent-mid)');
        return (
          <div className="seller-horizontal-chart__row" key={`${item.label}-${index}`}>
            <div className="seller-horizontal-chart__meta">
              <span title={item.label}>{item.label}</span>
              <strong>{valueFormatter(value)}</strong>
            </div>
            <div className="seller-horizontal-chart__track">
              <div className="seller-horizontal-chart__bar" style={{ width: `${width}%`, background: color }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function LineChart({ data, valueFormatter = (value) => value, area = false, maxPoints = 30, width = 640, height = 220 }) {
  const padX = 18;
  const padY = 22;
  const visible = data.slice(-maxPoints);
  const max = chartMax(visible);

  if (!visible.some((item) => Number(item.value) > 0)) {
    return (
      <EmptyState
        title="No trend data available yet."
        description="Complete orders to start tracking trends over time."
      />
    );
  }

  const points = visible.map((item, index) => {
    const x = padX + (index * (width - padX * 2)) / Math.max(1, visible.length - 1);
    const y = height - padY - ((Number(item.value) || 0) / max) * (height - padY * 2);
    return { x, y, ...item, value: Number(item.value) || 0 };
  });
  const line = points.map((point) => `${point.x},${point.y}`).join(' ');
  const areaPoints = `${padX},${height - padY} ${line} ${width - padX},${height - padY}`;

  return (
    <div className="seller-line-chart" role="img" aria-label="Line chart">
      <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
        <line x1={padX} y1={height - padY} x2={width - padX} y2={height - padY} />
        <line x1={padX} y1={padY} x2={padX} y2={height - padY} />
        {area ? <polygon points={areaPoints} /> : null}
        <polyline points={line} />
        {points.map((point, index) => (
          <circle key={`${point.label}-${index}`} cx={point.x} cy={point.y} r="3">
            <title>{`${point.label}: ${valueFormatter(point.value)}`}</title>
          </circle>
        ))}
      </svg>
      <div className="seller-line-chart__labels">
        <span>{visible[0]?.label}</span>
        <span>{visible[visible.length - 1]?.label}</span>
      </div>
    </div>
  );
}

export default function SellerAnalyticsPage() {
  const [range, setRange] = useState('30');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [charts, setCharts] = useState({});

  useEffect(() => {
    let ignore = false;

    async function load() {
      try {
        setLoading(true);
        setError('');
        const data = await sellerAPI.dashboard({ range });
        if (ignore) return;
        setCharts(data.charts ?? {});
      } catch (err) {
        if (!ignore) setError(err.message ?? 'Failed to load analytics.');
      } finally {
        if (!ignore) setLoading(false);
      }
    }

    load();
    return () => { ignore = true; };
  }, [range]);

  const orderStatusData = useMemo(
    () => (charts.ordersByStatus ?? []).map((item) => ({
      ...item,
      label: getOrderStatus(item.label).label,
    })),
    [charts.ordersByStatus]
  );

  if (loading) {
    return (
      <div style={{ minHeight: '45vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Spinner size="lg" />
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ borderRadius: 12, padding: 16, background: 'rgba(239,68,68,0.06)', border: '1px solid rgba(239,68,68,0.2)' }}>
        <p style={{ color: 'var(--sv-danger-text-color)', fontSize: 14 }}>{error}</p>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, paddingBottom: 32 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16 }}>
        <div>
          <h1 className="seller-portal-page-title">Analytics</h1>
          <p style={{ marginTop: 8, fontSize: 14, color: 'var(--sv-text-secondary)' }}>
            Deep performance insights across revenue, orders, and inventory.
          </p>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <p style={{ fontSize: 12, fontWeight: 800, color: 'var(--sv-dim)', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
            Date Range
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {RANGE_OPTIONS.map((option) => (
              <Button
                key={option.key}
                size="sm"
                variant={range === option.key ? 'primary' : 'secondary'}
                onClick={() => setRange(option.key)}
              >
                {option.label}
              </Button>
            ))}
          </div>
        </div>
      </div>

      <Card
        title="Revenue Over Time"
        caption="Completed-order revenue trends for the selected date range."
        style={{ minHeight: 320 }}
      >
        <LineChart data={charts.revenueByDay ?? []} valueFormatter={currency} area maxPoints={range === '365' ? 120 : 30} width={700} height={240} />
      </Card>

      <div style={{ display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))' }}>
        <Card title="Orders Trend" caption="Active orders across the selected date range.">
          <LineChart data={charts.ordersByDay ?? []} maxPoints={range === '365' ? 120 : 30} width={520} height={210} />
        </Card>
        <Card title="Product Distribution" caption="Inventory by category.">
          <VerticalBarChart data={charts.productsByCategory ?? []} />
        </Card>
      </div>

      <div style={{ display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
        <Card title="Order Status Mix" caption="Current workload by status.">
          <HorizontalBarChart data={orderStatusData} />
        </Card>
        <Card title="Low Stock Insights" caption="Products with the lowest remaining stock.">
          <HorizontalBarChart
            data={charts.lowStockProducts ?? []}
            mode="stock"
            valueFormatter={(value) => `${value} left`}
          />
        </Card>
        <Card title="Best Selling Products" caption="Top items by revenue (coming from completed orders).">
          <EmptyState
            title="No best-seller data available yet."
            description="Complete orders to start tracking which products drive the most revenue."
          />
        </Card>
      </div>
    </div>
  );
}
