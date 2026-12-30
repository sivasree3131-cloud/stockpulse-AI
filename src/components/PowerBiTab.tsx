import { memo, useMemo, useState } from 'react';
import { ArrowLeft, BarChart3, CalendarOff, Check, Copy, Download, ExternalLink, X } from 'lucide-react';
import {
  buildSmoothSvgPath,
  downloadCsvFile,
  formatINR,
  formatNumber,
  formatShortDate,
} from '../lib/formatters';
import type { ForecastSnapshot, StockStatus } from '../types/inventory';

interface PowerBiTabProps {
  snapshot: ForecastSnapshot;
  embedUrl: string;
  isExportingFact: boolean;
  onChangeEmbedUrl: (url: string) => void;
  onDownloadFactCsv: () => void;
  onInspectSku?: (skuId: string) => void;
  onNotify: (message: string) => void;
  onBackToDashboard?: () => void;
}

const DAX_MEASURES = [
  {
    name: 'Predicted 30D Revenue',
    formula:
      'SUMX(FILTER(Fact_Daily_Forecasts, Fact_Daily_Forecasts[Record_Type] = "Forecast"), Fact_Daily_Forecasts[Projected_Revenue_INR])',
  },
  {
    name: 'Total PO Cost',
    formula: 'SUM(Dim_SKU_Master[PO_Cost_INR])',
  },
  {
    name: 'Urgent SKU Count',
    formula: 'CALCULATE(COUNTROWS(Dim_SKU_Master), Dim_SKU_Master[Status] = "Urgent Stockout")',
  },
];

const STATUS_DOT_COLOR: Record<StockStatus, string> = {
  'Urgent Stockout': '#EF4444',
  'Low Stock': '#F59E0B',
  Healthy: '#10B981',
  'Overstock / Dead': '#64748B',
};

function isValidHttpsUrl(raw: string): boolean {
  if (!raw.trim()) return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function formatCompactINR(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  if (safe >= 10_000_000) return `₹${(safe / 10_000_000).toFixed(1)}Cr`;
  if (safe >= 100_000) return `₹${(safe / 100_000).toFixed(1)}L`;
  if (safe >= 1_000) return `₹${(safe / 1_000).toFixed(1)}K`;
  return `₹${Math.round(safe)}`;
}

function formatCompactUnits(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  if (safe >= 1_000_000) return `${(safe / 1_000_000).toFixed(1)}M`;
  if (safe >= 1_000) return `${(safe / 1_000).toFixed(1)}K`;
  return `${Math.round(safe)}`;
}

export const PowerBiTab = memo(function PowerBiTab({
  snapshot,
  embedUrl,
  isExportingFact,
  onChangeEmbedUrl,
  onDownloadFactCsv,
  onInspectSku,
  onNotify,
  onBackToDashboard,
}: PowerBiTabProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [hoveredTopIdx, setHoveredTopIdx] = useState<number | null>(null);
  const [hoveredHealthKey, setHoveredHealthKey] = useState<string | null>(null);
  const [trendMetric, setTrendMetric] = useState<'revenue' | 'units'>('revenue');
  const [hoveredTrendIdx, setHoveredTrendIdx] = useState<number | null>(null);

  // 1. Top 10 SKUs by Predicted 30-Day Revenue (pre-sorted in engine)
  const top10Chart = useMemo(() => {
    const items = snapshot.top10RevenueSkus;
    const maxRev = Math.max(1, ...items.map((s) => s.forecast30dRevenue));
    const topSum = items.reduce((s, x) => s + x.forecast30dRevenue, 0);
    const shareOfTotalPct =
      snapshot.totalPredictedRevenue > 0 ? (topSum / snapshot.totalPredictedRevenue) * 100 : 0;
    return { items, maxRev, topSum, shareOfTotalPct };
  }, [snapshot.top10RevenueSkus, snapshot.totalPredictedRevenue]);

  // 2. Stock Health Breakdown Donut Geometry
  const healthDonut = useMemo(() => {
    const total = Math.max(0, snapshot.skus.length);
    const segments = [
      {
        key: 'healthy',
        label: 'Healthy',
        count: snapshot.healthyCount,
        color: '#10B981',
      },
      {
        key: 'urgent',
        label: 'Urgent Reorder',
        count: snapshot.urgentCount,
        color: '#EF4444',
      },
      {
        key: 'low',
        label: 'Low Stock',
        count: snapshot.lowStockCount,
        color: '#F59E0B',
      },
      {
        key: 'dead',
        label: 'Dead Stock',
        count: snapshot.deadStockCount,
        color: '#64748B',
      },
    ];

    const radius = 58;
    const circumference = 2 * Math.PI * radius;
    let cumulative = 0;

    const slices = segments.map((seg) => {
      const pct = total > 0 ? (seg.count / total) * 100 : 0;
      const dashLen = total > 0 ? (seg.count / total) * circumference : 0;
      const dashOffset = -cumulative;
      cumulative += dashLen;
      return {
        ...seg,
        pct,
        dashLen,
        dashOffset,
      };
    });

    return { total, radius, circumference, slices };
  }, [
    snapshot.skus.length,
    snapshot.healthyCount,
    snapshot.urgentCount,
    snapshot.lowStockCount,
    snapshot.deadStockCount,
  ]);

  // 3. Aggregate 30-Day Forecast vs. Historical Trend Chart Geometry
  const trendW = 880;
  const trendH = 264;
  const padL = 62;
  const padR = 24;
  const padT = 26;
  const padB = 38;
  const plotW = trendW - padL - padR;
  const plotH = trendH - padT - padB;

  const trendChart = useMemo(() => {
    const hist = snapshot.aggregateHistory;
    const fore = snapshot.aggregateForecast;
    if (!snapshot.isTimeSeries || hist.length === 0 || fore.length === 0) {
      return null;
    }

    const totalPts = hist.length + fore.length;
    const isRev = trendMetric === 'revenue';

    const histVals = hist.map((p) => (isRev ? p.revenue : p.units));
    const foreVals = fore.map((p) => (isRev ? p.revenue : p.units));
    const upperVals = fore.map((p) => (isRev ? p.upperRevenue : p.upperUnits));
    const lowerVals = fore.map((p) => (isRev ? p.lowerRevenue : p.lowerUnits));

    const maxVal = Math.max(...histVals, ...upperVals, 10);
    const yMax = maxVal * 1.12;
    const yMin = 0;

    const xOf = (idx: number) => padL + (idx / Math.max(1, totalPts - 1)) * plotW;
    const yOf = (val: number) => padT + plotH - ((val - yMin) / Math.max(1, yMax - yMin)) * plotH;

    interface TrendPoint {
      index: number;
      date: string;
      type: 'history' | 'forecast';
      value: number;
      units: number;
      revenue: number;
      lower?: number;
      upper?: number;
      x: number;
      y: number;
    }

    const points: TrendPoint[] = [
      ...hist.map((p, i) => ({
        index: i,
        date: p.date,
        type: 'history' as const,
        value: histVals[i],
        units: p.units,
        revenue: p.revenue,
        x: xOf(i),
        y: yOf(histVals[i]),
      })),
      ...fore.map((p, i) => ({
        index: hist.length + i,
        date: p.date,
        type: 'forecast' as const,
        value: foreVals[i],
        units: p.units,
        revenue: p.revenue,
        lower: lowerVals[i],
        upper: upperVals[i],
        x: xOf(hist.length + i),
        y: yOf(foreVals[i]),
      })),
    ];

    const histPts = points.slice(0, hist.length);
    const histPath = buildSmoothSvgPath(histPts);
    const histAreaPath =
      histPts.length > 0
        ? `${histPath} L ${histPts[histPts.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${histPts[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
        : '';

    const lastHist = points[hist.length - 1];
    const forePts = points.slice(hist.length);
    const foreCurvePts = [lastHist, ...forePts].filter((p): p is TrendPoint => Boolean(p));
    const forePath = buildSmoothSvgPath(foreCurvePts);

    const ciTop = [
      `${lastHist.x.toFixed(1)},${lastHist.y.toFixed(1)}`,
      ...forePts.map((p) => `${p.x.toFixed(1)},${yOf(p.upper ?? p.value).toFixed(1)}`),
    ];
    const ciBottom = [
      ...forePts
        .slice()
        .reverse()
        .map((p) => `${p.x.toFixed(1)},${yOf(p.lower ?? p.value).toFixed(1)}`),
      `${lastHist.x.toFixed(1)},${lastHist.y.toFixed(1)}`,
    ];
    const ciPolygon = [...ciTop, ...ciBottom].join(' ');

    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => {
      const val = yMin + (yMax - yMin) * f;
      return { value: val, y: yOf(val) };
    });

    const histAvg =
      histVals.length > 0 ? histVals.reduce((s, v) => s + v, 0) / histVals.length : 0;
    const foreAvg =
      foreVals.length > 0 ? foreVals.reduce((s, v) => s + v, 0) / foreVals.length : 0;

    return {
      points,
      histPath,
      histAreaPath,
      forePath,
      ciPolygon,
      yTicks,
      todayX: lastHist.x,
      histDays: hist.length,
      histAvg,
      foreAvg,
    };
  }, [snapshot.aggregateHistory, snapshot.aggregateForecast, snapshot.isTimeSeries, trendMetric]);

  const handleDownloadDim = () => {
    const headers = [
      'SKU_ID',
      'Product_Name',
      'Category',
      'Supplier',
      'ABC_Tier',
      'XYZ_Tier',
      'ABC_XYZ_Class',
      'Status',
      'Current_Stock',
      'Stock_Source',
      'Days_Cover',
      'Safety_Stock',
      'Reorder_Point',
      'Effective_Lead_Time_Days',
      'Unit_Cost_INR',
      'Cost_Source',
      'Selling_Price_INR',
      'Margin_Pct',
      'Forecast_Method',
      'Forecast_30D_Units',
      'Forecast_30D_Revenue_INR',
      'Recommended_Order_Qty',
      'PO_Cost_INR',
      'Profit_Protected_INR',
      'Expiry_Date',
      'Forecast_Accuracy_Pct',
    ];
    const rows = snapshot.skus.map((s) => [
      s.skuId,
      s.productName,
      s.category,
      s.supplier,
      s.abcTier,
      s.xyzTier,
      s.segment,
      s.status,
      s.currentStock,
      s.isEstimatedStock ? 'Est.' : 'Actual',
      s.daysCover.toFixed(1),
      s.safetyStock.toFixed(1),
      s.reorderPoint.toFixed(1),
      s.effectiveLeadTimeDays,
      s.unitCost,
      s.isEstimatedCost ? 'Est.' : 'Actual',
      s.sellingPrice,
      s.marginPct.toFixed(1),
      s.selectedModel,
      s.forecast30dUnits,
      s.forecast30dRevenue,
      s.recommendedOrderQty,
      s.poCost,
      s.profitProtected,
      s.expiryDate ?? '',
      snapshot.isTimeSeries ? s.forecastAccuracy.toFixed(1) : 'Snapshot',
    ]);
    downloadCsvFile('Dim_SKU_Master.csv', headers, rows);
    onNotify(`Downloaded Dim_SKU_Master.csv (${rows.length.toLocaleString('en-IN')} SKU master records).`);
  };

  const handleCopyDax = async (name: string, formula: string) => {
    try {
      await navigator.clipboard.writeText(`${name} = ${formula}`);
      setCopiedKey(name);
      onNotify(`Copied DAX measure "${name}" to clipboard.`);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      onNotify('Unable to copy automatically — select the formula text manually.');
    }
  };

  const validUrl = isValidHttpsUrl(embedUrl);
  const activeHealthSlice = hoveredHealthKey
    ? healthDonut.slices.find((s) => s.key === hoveredHealthKey) ?? null
    : null;
  const hoveredTrendPoint =
    trendChart && hoveredTrendIdx !== null ? trendChart.points[hoveredTrendIdx] ?? null : null;
  const trendTooltipLeftPct = hoveredTrendPoint
    ? Math.min(82, Math.max(12, (hoveredTrendPoint.x / trendW) * 100))
    : 50;

  const isEstRev = !snapshot.hasSellingPrice || !snapshot.hasUnitsSold;

  return (
    <div className="flex flex-col gap-5">
      {onBackToDashboard && (
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-outline-variant">
          <button
            type="button"
            onClick={onBackToDashboard}
            className="inline-flex items-center gap-1.5 font-label text-[13px] text-primary hover:underline underline-offset-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Back to Dashboard</span>
          </button>
          <button
            type="button"
            onClick={onBackToDashboard}
            aria-label="Close Power BI Analytics Hub"
            title="Return to Dashboard"
            className="inline-flex items-center justify-center w-7 h-7 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Section 1: Built-In Quick Visuals */}
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="font-headline text-headline-md text-on-surface">
              Built-In Analytics Visuals
            </h2>
            <p className="font-body text-body-sm text-on-surface-variant">
              Live store insights synced to your What-If Simulator and active column mapping
              {snapshot.isEstimatedMode ? ' · Estimated defaults active' : ''}.
            </p>
          </div>
          <div className="font-mono text-body-sm text-on-surface-variant tabular-nums">
            {snapshot.skus.length.toLocaleString('en-IN')} SKUs · {formatINR(snapshot.totalPredictedRevenue)}{' '}
            {isEstRev ? 'est. 30D outlook' : '30D outlook'}
          </div>
        </div>

        {/* Row 1: Top 10 SKUs Bar Chart + Stock Health Donut */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {/* Chart 1: Top 10 SKUs by Predicted 30-Day Revenue */}
          <article className="lg:col-span-7 bg-surface border border-outline-variant rounded-md p-4 flex flex-col justify-between gap-3">
            <header className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="font-headline text-title-md text-on-surface">
                  Top 10 SKUs by Predicted 30-Day Revenue
                </h3>
                <p className="font-body text-body-sm text-on-surface-variant">
                  {isEstRev
                    ? 'Estimated revenue using calculated unit economics · Click a bar to inspect'
                    : `Accounts for ${top10Chart.shareOfTotalPct.toFixed(1)}% of store revenue (${formatINR(
                        top10Chart.topSum
                      )}) · Click a bar to inspect`}
                </p>
              </div>
              {hoveredTopIdx !== null && top10Chart.items[hoveredTopIdx] && (
                <div className="font-mono text-[12px] text-on-surface bg-surface-container-low border border-outline-variant rounded px-2.5 py-1 tabular-nums">
                  {top10Chart.items[hoveredTopIdx].skuId} ·{' '}
                  {formatNumber(top10Chart.items[hoveredTopIdx].forecast30dUnits)} u ·{' '}
                  {formatINR(top10Chart.items[hoveredTopIdx].forecast30dRevenue)}
                </div>
              )}
            </header>

            {top10Chart.items.length === 0 ? (
              <div className="flex-1 min-h-[220px] flex items-center justify-center border border-dashed border-outline rounded bg-surface-container-low text-body-sm text-on-surface-variant">
                Upload a stock CSV or load sample data to rank top revenue SKUs.
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {top10Chart.items.map((item, idx) => {
                  const widthPct = Math.max(
                    3,
                    (item.forecast30dRevenue / top10Chart.maxRev) * 100
                  );
                  const isHovered = hoveredTopIdx === idx;
                  return (
                    <button
                      key={item.skuId}
                      type="button"
                      onMouseEnter={() => setHoveredTopIdx(idx)}
                      onMouseLeave={() => setHoveredTopIdx(null)}
                      onClick={() => onInspectSku?.(item.skuId)}
                      className="group w-full text-left grid grid-cols-[minmax(120px,190px)_1fr_auto] items-center gap-3 py-1 rounded hover:bg-surface-container-low px-1.5 -mx-1.5 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="font-body text-body-sm font-medium text-on-surface truncate">
                          {item.productName}
                        </div>
                        <div className="font-mono text-[11px] text-on-surface-variant truncate">
                          {item.skuId} · {item.category}
                        </div>
                      </div>

                      <div className="h-5 bg-surface-container rounded-md overflow-hidden flex items-center">
                        <div
                          className="h-full rounded-md transition-all duration-150"
                          style={{
                            width: `${widthPct}%`,
                            backgroundColor: isHovered ? 'var(--sp-primary-hover)' : 'var(--sp-primary)',
                            opacity: hoveredTopIdx !== null && !isHovered ? 0.45 : 1,
                          }}
                        />
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: STATUS_DOT_COLOR[item.status] }}
                          title={item.status}
                          aria-hidden="true"
                        />
                        <span className="font-mono text-[12px] text-on-surface tabular-nums w-20 text-right">
                          {formatINR(item.forecast30dRevenue)}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </article>

          {/* Chart 2: Stock Health Breakdown (Donut) */}
          <article className="lg:col-span-5 bg-surface border border-outline-variant rounded-md p-4 flex flex-col justify-between gap-4">
            <header>
              <h3 className="font-headline text-title-md text-on-surface">
                Stock Health Breakdown
              </h3>
              <p className="font-body text-body-sm text-on-surface-variant">
                {snapshot.hasCurrentStock
                  ? 'Healthy vs. Urgent Reorder vs. Dead Stock across active SKUs'
                  : 'Estimated from 10-day cycle stock defaults (Current_Stock omitted)'}
              </p>
            </header>

            {healthDonut.total === 0 ? (
              <div className="flex-1 min-h-[220px] flex items-center justify-center border border-dashed border-outline rounded bg-surface-container-low text-body-sm text-on-surface-variant">
                No SKU stock health metrics available yet.
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row lg:flex-col xl:flex-row items-center gap-5 my-auto">
                <div className="relative w-40 h-40 shrink-0">
                  <svg
                    viewBox="0 0 150 150"
                    className="w-full h-full -rotate-90"
                    role="img"
                    aria-label="Stock health breakdown donut chart"
                  >
                    <circle
                      cx={75}
                      cy={75}
                      r={healthDonut.radius}
                      fill="none"
                      stroke="var(--sp-surface-high)"
                      strokeWidth={18}
                    />
                    {healthDonut.slices.map((slice) => {
                      if (slice.count === 0) return null;
                      const isDimmed =
                        hoveredHealthKey !== null && hoveredHealthKey !== slice.key;
                      return (
                        <circle
                          key={slice.key}
                          cx={75}
                          cy={75}
                          r={healthDonut.radius}
                          fill="none"
                          stroke={slice.color}
                          strokeWidth={hoveredHealthKey === slice.key ? 21 : 18}
                          strokeDasharray={`${slice.dashLen} ${healthDonut.circumference}`}
                          strokeDashoffset={slice.dashOffset}
                          opacity={isDimmed ? 0.35 : 1}
                          className="transition-all duration-150 cursor-pointer"
                          onMouseEnter={() => setHoveredHealthKey(slice.key)}
                          onMouseLeave={() => setHoveredHealthKey(null)}
                        />
                      );
                    })}
                  </svg>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-2">
                    <span className="font-mono text-headline-md text-on-surface tabular-nums leading-tight">
                      {activeHealthSlice
                        ? activeHealthSlice.count.toLocaleString('en-IN')
                        : healthDonut.total.toLocaleString('en-IN')}
                    </span>
                    <span className="font-body text-[11px] text-on-surface-variant truncate max-w-[92px]">
                      {activeHealthSlice
                        ? `${activeHealthSlice.pct.toFixed(1)}% · ${activeHealthSlice.label}`
                        : 'Total SKUs'}
                    </span>
                  </div>
                </div>

                <div className="flex-1 w-full divide-y divide-outline-variant">
                  {healthDonut.slices.map((slice) => {
                    const isFocused = hoveredHealthKey === slice.key;
                    return (
                      <div
                        key={slice.key}
                        onMouseEnter={() => setHoveredHealthKey(slice.key)}
                        onMouseLeave={() => setHoveredHealthKey(null)}
                        className={`py-2 flex items-center justify-between gap-2 text-body-sm transition-colors px-1.5 -mx-1.5 rounded ${
                          isFocused ? 'bg-surface-container-low' : ''
                        }`}
                      >
                        <span className="inline-flex items-center gap-2 text-on-surface min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-sm shrink-0"
                            style={{ backgroundColor: slice.color }}
                            aria-hidden="true"
                          />
                          <span className="truncate font-medium">{slice.label}</span>
                        </span>
                        <span className="font-mono text-on-surface tabular-nums whitespace-nowrap">
                          {slice.count.toLocaleString('en-IN')}{' '}
                          <span className="text-on-surface-variant text-[11px]">
                            ({slice.pct.toFixed(1)}%)
                          </span>
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </article>
        </div>

        {/* Row 2: Chart 3 - Store-Wide 30-Day Forecast vs. Historical Trend */}
        <article className="bg-surface border border-outline-variant rounded-md p-4 flex flex-col gap-3 relative">
          <header className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-headline text-title-md text-on-surface">
                30-Day Forecast vs. Historical Trend
              </h3>
              <p className="font-body text-body-sm text-on-surface-variant">
                {trendChart
                  ? `Aggregate daily demand across ${snapshot.skus.length.toLocaleString(
                      'en-IN'
                    )} SKUs · Last ${trendChart.histDays}d actuals vs. 30d forecast`
                  : 'Baseline period vs. 30-day projected outlook (Date history omitted in CSV)'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {trendChart && (
                <div className="hidden sm:flex items-center gap-3 font-body text-body-sm text-on-surface-variant">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-4 h-0.5 bg-primary inline-block" /> Historical
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-4 h-0.5 bg-status-healthy inline-block" /> 30D Forecast
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-sm bg-status-healthy/20 inline-block" /> CI Band
                  </span>
                </div>
              )}

              <div
                role="group"
                aria-label="Trend chart metric"
                className="inline-flex items-center gap-1 p-1 rounded-lg bg-surface-container border border-outline-variant"
              >
                <button
                  type="button"
                  onClick={() => setTrendMetric('revenue')}
                  className={`px-2.5 py-1 rounded-md font-label text-[12px] transition-colors whitespace-nowrap ${
                    trendMetric === 'revenue'
                      ? 'bg-surface text-on-surface border border-outline-variant'
                      : 'text-on-surface-variant hover:text-on-surface border border-transparent'
                  }`}
                >
                  Revenue (₹)
                </button>
                <button
                  type="button"
                  onClick={() => setTrendMetric('units')}
                  className={`px-2.5 py-1 rounded-md font-label text-[12px] transition-colors whitespace-nowrap ${
                    trendMetric === 'units'
                      ? 'bg-surface text-on-surface border border-outline-variant'
                      : 'text-on-surface-variant hover:text-on-surface border border-transparent'
                  }`}
                >
                  Units
                </button>
              </div>
            </div>
          </header>

          {trendChart ? (
            <div className="relative w-full">
              <svg
                viewBox={`0 0 ${trendW} ${trendH}`}
                className="w-full h-auto block select-none"
                role="img"
                aria-label="Store-wide historical sales and 30-day demand forecast line chart"
                onMouseLeave={() => setHoveredTrendIdx(null)}
              >
                <defs>
                  <linearGradient id="pbi-hist-grad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--sp-primary)" stopOpacity={0.18} />
                    <stop offset="100%" stopColor="var(--sp-primary)" stopOpacity={0.01} />
                  </linearGradient>
                </defs>

                {trendChart.yTicks.map((tick) => (
                  <g key={tick.value}>
                    <line
                      x1={padL}
                      y1={tick.y}
                      x2={trendW - padR}
                      y2={tick.y}
                      stroke={tick.value === 0 ? 'var(--sp-outline)' : 'var(--sp-outline-variant)'}
                      strokeWidth={1}
                    />
                    <text
                      x={padL - 8}
                      y={tick.y + 4}
                      textAnchor="end"
                      fill="var(--sp-on-surface-variant)"
                      fontSize="11"
                      fontFamily="Red Hat Mono, monospace"
                    >
                      {trendMetric === 'revenue'
                        ? formatCompactINR(tick.value)
                        : formatCompactUnits(tick.value)}
                    </text>
                  </g>
                ))}

                <line
                  x1={trendChart.todayX}
                  y1={padT}
                  x2={trendChart.todayX}
                  y2={padT + plotH}
                  stroke="var(--sp-outline)"
                  strokeWidth={1}
                  strokeDasharray="3 3"
                />
                <text
                  x={trendChart.todayX + 6}
                  y={padT + 12}
                  fill="var(--sp-on-surface-variant)"
                  fontSize="11"
                  fontFamily="Instrument Sans, sans-serif"
                >
                  Forecast Horizon (+30d)
                </text>

                <polygon points={trendChart.ciPolygon} fill="var(--sp-healthy)" fillOpacity={0.14} />

                {trendChart.histAreaPath && (
                  <path d={trendChart.histAreaPath} fill="url(#pbi-hist-grad)" />
                )}

                <path
                  fill="none"
                  stroke="var(--sp-primary)"
                  strokeWidth={2.25}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d={trendChart.histPath}
                />

                <path
                  fill="none"
                  stroke="var(--sp-healthy)"
                  strokeWidth={2.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeDasharray="6 4"
                  d={trendChart.forePath}
                />

                {hoveredTrendPoint && (
                  <g pointerEvents="none">
                    <line
                      x1={hoveredTrendPoint.x}
                      y1={padT}
                      x2={hoveredTrendPoint.x}
                      y2={padT + plotH}
                      stroke="var(--sp-outline)"
                      strokeWidth={1}
                      strokeDasharray="2 2"
                    />
                    <circle
                      cx={hoveredTrendPoint.x}
                      cy={hoveredTrendPoint.y}
                      r={5}
                      fill={hoveredTrendPoint.type === 'forecast' ? 'var(--sp-healthy)' : 'var(--sp-primary)'}
                      stroke="var(--sp-surface)"
                      strokeWidth={2}
                    />
                  </g>
                )}

                {trendChart.points.map((pt) => {
                  const stepW = plotW / Math.max(1, trendChart.points.length - 1);
                  return (
                    <rect
                      key={pt.index}
                      x={pt.x - stepW / 2}
                      y={padT}
                      width={Math.max(4, stepW)}
                      height={plotH}
                      fill="transparent"
                      onMouseEnter={() => setHoveredTrendIdx(pt.index)}
                    />
                  );
                })}

                <text
                  x={padL}
                  y={trendH - 12}
                  fill="var(--sp-on-surface-variant)"
                  fontSize="11"
                  fontFamily="Red Hat Mono, monospace"
                >
                  -{trendChart.histDays}d
                </text>
                <text
                  x={trendChart.todayX}
                  y={trendH - 12}
                  textAnchor="middle"
                  fill="var(--sp-on-surface-variant)"
                  fontSize="11"
                  fontFamily="Red Hat Mono, monospace"
                >
                  Today
                </text>
                <text
                  x={trendW - padR}
                  y={trendH - 12}
                  textAnchor="end"
                  fill="var(--sp-on-surface-variant)"
                  fontSize="11"
                  fontFamily="Red Hat Mono, monospace"
                >
                  +30d
                </text>
              </svg>

              {hoveredTrendPoint && (
                <div
                  style={{ left: `${trendTooltipLeftPct}%` }}
                  className="pointer-events-none absolute top-2 -translate-x-1/2 bg-surface border border-outline-variant rounded-md px-3 py-2 shadow-sm text-body-sm z-10 whitespace-nowrap"
                >
                  <div className="font-mono text-[11px] text-on-surface-variant">
                    {formatShortDate(hoveredTrendPoint.date)} ·{' '}
                    {hoveredTrendPoint.type === 'forecast' ? '30D Forecast' : 'Historical Actual'}
                  </div>
                  <div className="font-mono text-mono-md text-on-surface tabular-nums">
                    {formatINR(hoveredTrendPoint.revenue)} · {formatNumber(hoveredTrendPoint.units)} units
                  </div>
                </div>
              )}

              <div className="mt-2 pt-2 border-t border-outline-variant flex flex-wrap items-center justify-between gap-2 text-body-sm text-on-surface-variant font-mono tabular-nums">
                <span>
                  Historical Daily Avg:{' '}
                  <strong className="text-on-surface">
                    {trendMetric === 'revenue'
                      ? formatINR(trendChart.histAvg)
                      : `${formatNumber(Math.round(trendChart.histAvg))} u/day`}
                  </strong>
                </span>
                <span>
                  Forecast Daily Avg:{' '}
                  <strong className="text-status-healthy-text">
                    {trendMetric === 'revenue'
                      ? formatINR(trendChart.foreAvg)
                      : `${formatNumber(Math.round(trendChart.foreAvg))} u/day`}
                  </strong>
                </span>
              </div>
            </div>
          ) : (
            <div className="border border-dashed border-outline rounded-md p-5 bg-surface-container-low flex flex-col gap-4">
              <div className="flex items-start gap-3">
                <CalendarOff className="w-5 h-5 text-on-surface-variant shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="font-headline text-title-md text-on-surface">
                    Snapshot Comparison (Date Column Not Mapped)
                  </p>
                  <p className="font-body text-body-sm text-on-surface-variant mt-0.5">
                    Historical daily curves appear when a CSV includes a Date column. Showing baseline period vs.
                    What-If 30-day projected totals across {snapshot.skus.length.toLocaleString('en-IN')} SKUs:
                  </p>
                </div>
              </div>

              {(() => {
                const baselineVal =
                  trendMetric === 'revenue'
                    ? snapshot.totalPriorRevenue
                    : snapshot.skus.reduce((s, x) => s + Math.round(x.prior30dRevenue / Math.max(1, x.sellingPrice)), 0);
                const forecastVal =
                  trendMetric === 'revenue'
                    ? snapshot.totalPredictedRevenue
                    : snapshot.skus.reduce((s, x) => s + x.forecast30dUnits, 0);
                const maxCmp = Math.max(1, baselineVal, forecastVal);
                return (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-body-sm">
                        <span className="text-on-surface-variant">Snapshot Baseline</span>
                        <span className="font-mono text-on-surface tabular-nums font-semibold">
                          {trendMetric === 'revenue'
                            ? formatINR(baselineVal)
                            : `${formatNumber(baselineVal)} units`}
                        </span>
                      </div>
                      <div className="h-3 bg-surface-container rounded-full overflow-hidden">
                        <div
                          className="h-full bg-primary rounded-full"
                          style={{ width: `${Math.max(4, (baselineVal / maxCmp) * 100)}%` }}
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-body-sm">
                        <span className="text-on-surface-variant">30-Day Scenario Outlook</span>
                        <span className="font-mono text-status-healthy-text tabular-nums font-semibold">
                          {trendMetric === 'revenue'
                            ? formatINR(forecastVal)
                            : `${formatNumber(forecastVal)} units`}
                        </span>
                      </div>
                      <div className="h-3 bg-surface-container rounded-full overflow-hidden">
                        <div
                          className="h-full bg-status-healthy rounded-full"
                          style={{ width: `${Math.max(4, (forecastVal / maxCmp) * 100)}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          )}
        </article>
      </div>

      {/* Section 2: Power BI Handoff (Exports, Live Embed, Starter DAX) */}
      <div className="pt-2 border-t border-outline-variant flex flex-col gap-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-headline text-title-md text-on-surface">Power BI Desktop &amp; Cloud Handoff</h3>
          <span className="font-body text-body-sm text-on-surface-variant">
            1:M Star Schema Ready · Dim_SKU_Master → Fact_Daily_Forecasts
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <article className="bg-surface-container-low border border-outline-variant rounded-md p-4 flex flex-col justify-between gap-4">
            <header>
              <span className="font-label text-label-sm uppercase text-on-surface-variant">Fact Table</span>
              <h4 className="font-mono text-title-md text-on-surface mt-1">Fact_Daily_Forecasts.csv</h4>
            </header>
            <p className="font-body text-body-sm text-on-surface-variant">
              {snapshot.totalFactRows.toLocaleString('en-IN')} daily historical &amp; 30-day forecast rows with
              confidence bands and revenue projections.
            </p>
            <footer>
              <button
                type="button"
                disabled={isExportingFact || snapshot.totalFactRows === 0}
                onClick={onDownloadFactCsv}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-primary text-on-primary font-label text-label-lg hover:opacity-90 transition-opacity disabled:opacity-50"
              >
                <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  {isExportingFact ? 'Generating Fact CSV...' : 'Download Fact_Daily_Forecasts.csv'}
                </span>
              </button>
            </footer>
          </article>

          <article className="bg-surface-container-low border border-outline-variant rounded-md p-4 flex flex-col justify-between gap-4">
            <header>
              <span className="font-label text-label-sm uppercase text-on-surface-variant">Dimension Table</span>
              <h4 className="font-mono text-title-md text-on-surface mt-1">Dim_SKU_Master.csv</h4>
            </header>
            <p className="font-body text-body-sm text-on-surface-variant">
              {snapshot.skus.length.toLocaleString('en-IN')} SKU master records with ABC-XYZ class, Safety Stock,
              Reorder Point, and Stock Status.
            </p>
            <footer>
              <button
                type="button"
                onClick={handleDownloadDim}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-primary text-on-primary font-label text-label-lg hover:opacity-90 transition-opacity"
              >
                <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Download Dim_SKU_Master.csv</span>
              </button>
            </footer>
          </article>
        </div>

        {/* Live Power BI Embed URL & Frame */}
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="pbi-embed-input" className="font-label text-label-sm text-on-surface">
              Live Power BI Embed URL
            </label>
            {embedUrl && (
              <button
                type="button"
                onClick={() => onChangeEmbedUrl('')}
                className="inline-flex items-center gap-1 font-body text-body-sm text-on-surface-variant hover:text-on-surface"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
                Clear URL
              </button>
            )}
          </div>

          <input
            id="pbi-embed-input"
            type="url"
            value={embedUrl}
            onChange={(e) => onChangeEmbedUrl(e.target.value)}
            placeholder="https://app.powerbi.com/view?r=..."
            className="w-full rounded-lg border border-outline-variant bg-surface-container-low px-3 py-2 font-mono text-body-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
          />

          {embedUrl.trim() && !validUrl && (
            <p className="font-body text-body-sm text-status-urgent-text">
              Enter a valid HTTPS URL (for example, your published Power BI view link).
            </p>
          )}

          {validUrl ? (
            <div className="border border-outline-variant rounded-md overflow-hidden bg-surface mt-2">
              <div className="bg-surface-container-low border-b border-outline-variant px-3 py-2 flex items-center justify-between gap-2">
                <span className="font-body text-body-sm text-on-surface-variant truncate">
                  Embedded report preview
                </span>
                <a
                  href={embedUrl.trim()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-label text-label-sm text-on-surface hover:underline shrink-0"
                >
                  Open externally <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </div>
              <iframe
                title="Power BI Report Preview"
                src={embedUrl.trim()}
                className="w-full h-[460px] border-0 bg-surface"
                sandbox="allow-scripts allow-same-origin allow-popups"
              />
            </div>
          ) : (
            <div className="border border-dashed border-outline rounded-md p-6 text-center bg-surface-container-low mt-1">
              <BarChart3 className="w-6 h-6 text-on-surface-variant mx-auto mb-1.5" aria-hidden="true" />
              <p className="font-headline text-title-md text-on-surface">Power BI Report Preview Frame</p>
              <p className="font-body text-body-sm text-on-surface-variant mt-1 max-w-xl mx-auto">
                Link <span className="font-mono">Dim_SKU_Master[SKU_ID]</span> →{' '}
                <span className="font-mono">Fact_Daily_Forecasts[SKU_ID]</span> (1:*) in Power BI Desktop and paste
                your published embed URL above.
              </p>
            </div>
          )}
        </div>

        {/* Starter DAX Measures */}
        <div className="border border-outline-variant rounded-md p-4 bg-surface">
          <div className="mb-3">
            <h4 className="font-headline text-title-md text-on-surface">Starter DAX Measures</h4>
            <p className="font-body text-body-sm text-on-surface-variant">
              Copy ready-to-use measures after importing both CSV tables into Power BI Desktop.
            </p>
          </div>
          <div className="divide-y divide-outline-variant">
            {DAX_MEASURES.map((measure) => (
              <div key={measure.name} className="py-2.5 flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="font-label text-label-sm text-on-surface">{measure.name}</p>
                  <p className="font-mono text-[12px] text-on-surface-variant break-all mt-0.5">{measure.formula}</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyDax(measure.name, measure.formula)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-outline-variant bg-surface-container-low text-on-surface font-label text-body-sm hover:bg-surface-container transition-colors shrink-0"
                >
                  {copiedKey === measure.name ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-status-healthy-text" aria-hidden="true" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      Copy
                    </>
                  )}
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
});
