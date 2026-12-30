import { memo, useMemo, useState } from 'react';
import { ArrowLeft, CalendarOff, Info, Search, X } from 'lucide-react';
import { buildSmoothSvgPath, formatINR, formatNumber, formatShortDate } from '../lib/formatters';
import type { ComputedSkuForecast, ForecastSnapshot, ScenarioParams, SkuChartSeries } from '../types/inventory';

interface ForecastExplorerTabProps {
  snapshot: ForecastSnapshot;
  params: ScenarioParams;
  selectedSkuId: string;
  selectedSeries: SkuChartSeries | null;
  onSelectSku: (skuId: string) => void;
  onBackToDashboard?: () => void;
}

interface ChartPoint {
  index: number;
  date: string;
  type: 'history' | 'forecast';
  value: number;
  lower?: number;
  upper?: number;
  x: number;
  y: number;
}

export const ForecastExplorerTab = memo(function ForecastExplorerTab({
  snapshot,
  params,
  selectedSkuId,
  selectedSeries,
  onSelectSku,
  onBackToDashboard,
}: ForecastExplorerTabProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [skuFilter, setSkuFilter] = useState('');

  const sku: ComputedSkuForecast | undefined = useMemo(() => {
    return snapshot.skus.find((s) => s.skuId === selectedSkuId) ?? snapshot.skus[0];
  }, [snapshot.skus, selectedSkuId]);

  const selectableOptions = useMemo(() => {
    const q = skuFilter.trim().toLowerCase();
    const matches: ComputedSkuForecast[] = [];
    for (let i = 0; i < snapshot.skus.length; i++) {
      const item = snapshot.skus[i];
      if (!q || `${item.skuId} ${item.productName} ${item.category}`.toLowerCase().includes(q)) {
        matches.push(item);
        if (matches.length >= 150) break;
      }
    }
    if (sku && !matches.some((m) => m.skuId === sku.skuId)) {
      matches.unshift(sku);
    }
    return matches;
  }, [snapshot.skus, skuFilter, sku]);

  const width = 880;
  const height = 290;
  const padLeft = 52;
  const padRight = 24;
  const padTop = 28;
  const padBottom = 42;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const chartData = useMemo(() => {
    if (
      !sku ||
      !selectedSeries ||
      selectedSeries.skuId !== sku.skuId ||
      selectedSeries.history90d.length === 0 ||
      selectedSeries.forecast30d.length === 0
    ) {
      return null;
    }
    const hist = selectedSeries.history90d;
    const fore = selectedSeries.forecast30d;
    const totalPoints = hist.length + fore.length;

    const avgDailyReorderThreshold = sku.reorderPoint / Math.max(1, sku.effectiveLeadTimeDays);

    const maxDataVal = Math.max(
      avgDailyReorderThreshold * 1.15,
      ...hist.map((d) => d.units),
      ...fore.map((d) => d.upper),
      10
    );
    const yMax = Math.ceil(maxDataVal / 5) * 5;
    const yMin = 0;

    const xOf = (idx: number) => padLeft + (idx / Math.max(1, totalPoints - 1)) * plotW;
    const yOf = (val: number) => padTop + plotH - ((val - yMin) / Math.max(1, yMax - yMin)) * plotH;

    const points: ChartPoint[] = [
      ...hist.map((d, i) => ({
        index: i,
        date: d.date,
        type: 'history' as const,
        value: d.units,
        x: xOf(i),
        y: yOf(d.units),
      })),
      ...fore.map((d, i) => ({
        index: hist.length + i,
        date: d.date,
        type: 'forecast' as const,
        value: d.units,
        lower: d.lower,
        upper: d.upper,
        x: xOf(hist.length + i),
        y: yOf(d.units),
      })),
    ];

    const histPts = points.filter((p) => p.type === 'history');
    const histPath = buildSmoothSvgPath(histPts);
    const histAreaPath =
      histPts.length > 0
        ? `${histPath} L ${histPts[histPts.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${histPts[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
        : '';

    const lastHist = points[hist.length - 1];
    const forePoints = points.filter((p) => p.type === 'forecast');
    const foreCurvePts = [lastHist, ...forePoints].filter((p): p is ChartPoint => Boolean(p));
    const forePath = buildSmoothSvgPath(foreCurvePts);

    const ciTop = [
      `${lastHist.x.toFixed(1)},${lastHist.y.toFixed(1)}`,
      ...forePoints.map((p) => `${p.x.toFixed(1)},${yOf(p.upper ?? p.value).toFixed(1)}`),
    ];
    const ciBottom = [
      ...forePoints
        .slice()
        .reverse()
        .map((p) => `${p.x.toFixed(1)},${yOf(p.lower ?? p.value).toFixed(1)}`),
      `${lastHist.x.toFixed(1)},${lastHist.y.toFixed(1)}`,
    ];
    const ciPolygon = [...ciTop, ...ciBottom].join(' ');

    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((frac) => {
      const v = Math.round(yMin + (yMax - yMin) * frac);
      return { value: v, y: yOf(v) };
    });

    const todayX = lastHist?.x ?? padLeft + plotW * 0.75;
    const reorderLineY = Math.max(padTop, Math.min(padTop + plotH, yOf(avgDailyReorderThreshold)));

    return {
      points,
      histPath,
      histAreaPath,
      forePath,
      ciPolygon,
      yTicks,
      todayX,
      reorderLineY,
      avgDailyReorderThreshold,
    };
  }, [sku, selectedSeries]);

  if (!sku) {
    return (
      <div className="p-8 text-center text-on-surface-variant">
        No SKU data available. Load sample data or upload a CSV to explore forecasts.
      </div>
    );
  }

  const hoveredPoint = chartData && hoveredIdx !== null ? chartData.points[hoveredIdx] : null;
  const tooltipLeftPct = hoveredPoint ? Math.min(82, Math.max(8, (hoveredPoint.x / width) * 100)) : 50;

  const modelComparisons = [
    sku.modelMetrics.trendSeasonal,
    sku.modelMetrics.seasonalNaive,
    sku.modelMetrics.movingAvg7d,
  ];

  return (
    <div className="flex flex-col gap-4">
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
          <div className="flex items-center gap-2">
            <span className="hidden sm:inline font-mono text-[11px] text-on-surface-variant">
              SKU Detail · Press Esc to exit
            </span>
            <button
              type="button"
              onClick={onBackToDashboard}
              aria-label="Close SKU Forecast Detail"
              title="Close detail view (Esc)"
              className="inline-flex items-center justify-center w-7 h-7 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Selector & Quick Metric Readouts */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-[260px] flex-1 max-w-xl flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="sku-select" className="font-label text-label-sm text-on-surface-variant">
              Inspect SKU {snapshot.isTimeSeries ? 'Forecast' : 'Snapshot'}
            </label>
            {snapshot.skus.length > 150 && (
              <span className="font-body text-[11px] text-on-surface-variant">
                Showing {selectableOptions.length} of {snapshot.skus.length.toLocaleString('en-IN')} SKUs
              </span>
            )}
          </div>
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
            {snapshot.skus.length > 50 && (
              <div className="relative w-full sm:w-48 shrink-0">
                <Search
                  className="w-4 h-4 text-on-surface-variant absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={skuFilter}
                  onChange={(e) => setSkuFilter(e.target.value)}
                  placeholder="Find SKU..."
                  aria-label="Filter SKU list"
                  className="w-full pl-8 pr-2.5 py-2 rounded-lg border border-outline-variant bg-surface-container-low font-body text-body-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                />
              </div>
            )}
            <select
              id="sku-select"
              value={sku.skuId}
              onChange={(e) => {
                onSelectSku(e.target.value);
                setHoveredIdx(null);
              }}
              className="w-full rounded-lg border border-outline-variant bg-surface-container-low px-3 py-2 font-body text-body-md text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
            >
              {selectableOptions.map((item) => (
                <option key={item.skuId} value={item.skuId}>
                  {item.skuId} — {item.productName} ({item.status})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-5">
          <div>
            <span className="font-label text-label-sm text-on-surface-variant block">Safety Stock</span>
            <span className="font-mono text-title-md text-on-surface tabular-nums">
              {sku.safetyStock.toFixed(1)} units
            </span>
          </div>
          <div>
            <span className="font-label text-label-sm text-on-surface-variant block">Reorder Point</span>
            <span className="font-mono text-title-md text-status-urgent-text tabular-nums">
              {sku.reorderPoint.toFixed(1)} units
            </span>
          </div>
          <div>
            <span className="font-label text-label-sm text-on-surface-variant block">30D Forecast</span>
            <span className="font-mono text-title-md text-on-surface tabular-nums">
              {formatNumber(sku.forecast30dUnits)} units
            </span>
          </div>
          <div>
            <span className="font-label text-label-sm text-on-surface-variant block">
              On Hand {sku.isEstimatedStock ? '(Est.)' : ''} / Cover
            </span>
            <span className="font-mono text-title-md text-on-surface tabular-nums">
              {formatNumber(sku.currentStock)} ({sku.daysCover.toFixed(1)}d)
            </span>
          </div>
        </div>
      </div>

      {/* Time-Series Chart OR Snapshot Notice */}
      {snapshot.isTimeSeries && chartData ? (
        <div className="border border-outline-variant rounded-md p-4 bg-surface relative">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="font-headline text-title-md text-on-surface">
                90-Day Historical Sales &amp; 30-Day Demand Forecast ({sku.selectedModel})
              </h3>
              <p className="font-body text-body-sm text-on-surface-variant">
                {sku.category} · {sku.supplier} · Segment {sku.segment} · Lead time {sku.effectiveLeadTimeDays}d
                {params.demandSurgePct !== 0
                  ? ` · Surge ${params.demandSurgePct >= 0 ? '+' : ''}${params.demandSurgePct}%`
                  : ''}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 font-body text-body-sm text-on-surface-variant">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 h-0.5 bg-primary inline-block" /> Historical (90d)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 h-0.5 bg-status-healthy inline-block" /> Forecast (30d)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-sm bg-status-healthy/20 inline-block" /> {params.serviceLevel} CI
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 h-0.5 bg-status-urgent inline-block" /> Reorder Threshold
              </span>
            </div>
          </div>

          <div className="relative w-full">
            <svg
              viewBox={`0 0 ${width} ${height}`}
              className="w-full h-auto block select-none"
              role="img"
              aria-label={`90-day historical sales and 30-day demand forecast for ${sku.productName}`}
              onMouseLeave={() => setHoveredIdx(null)}
            >
              <defs>
                <linearGradient id="explorer-hist-grad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--sp-primary)" stopOpacity={0.18} />
                  <stop offset="100%" stopColor="var(--sp-primary)" stopOpacity={0.01} />
                </linearGradient>
              </defs>

              {chartData.yTicks.map((tick) => (
                <g key={tick.value}>
                  <line
                    x1={padLeft}
                    y1={tick.y}
                    x2={width - padRight}
                    y2={tick.y}
                    stroke={tick.value === 0 ? 'var(--sp-outline)' : 'var(--sp-outline-variant)'}
                    strokeWidth={1}
                  />
                  <text
                    x={padLeft - 8}
                    y={tick.y + 4}
                    textAnchor="end"
                    fill="var(--sp-on-surface-variant)"
                    fontSize="11"
                    fontFamily="Red Hat Mono, monospace"
                  >
                    {tick.value}
                  </text>
                </g>
              ))}

              <line
                x1={padLeft}
                y1={chartData.reorderLineY}
                x2={width - padRight}
                y2={chartData.reorderLineY}
                stroke="var(--sp-urgent)"
                strokeWidth={1.5}
                strokeDasharray="5 5"
              />
              <text
                x={padLeft + 8}
                y={Math.max(16, chartData.reorderLineY - 7)}
                fill="var(--sp-urgent-text)"
                fontSize="11"
                fontWeight="600"
                fontFamily="Instrument Sans, sans-serif"
              >
                Daily Reorder Velocity ({chartData.avgDailyReorderThreshold.toFixed(1)} u/day)
              </text>

              <line
                x1={chartData.todayX}
                y1={padTop}
                x2={chartData.todayX}
                y2={padTop + plotH}
                stroke="var(--sp-outline)"
                strokeWidth={1}
                strokeDasharray="3 3"
              />
              <text
                x={chartData.todayX + 6}
                y={padTop + 12}
                fill="var(--sp-on-surface-variant)"
                fontSize="11"
                fontFamily="Instrument Sans, sans-serif"
              >
                Forecast Horizon (30d)
              </text>

              <polygon points={chartData.ciPolygon} fill="var(--sp-healthy)" fillOpacity={0.14} />

              {chartData.histAreaPath && (
                <path d={chartData.histAreaPath} fill="url(#explorer-hist-grad)" />
              )}

              <path
                fill="none"
                stroke="var(--sp-primary)"
                strokeWidth={2.25}
                strokeLinecap="round"
                strokeLinejoin="round"
                d={chartData.histPath}
              />

              <path
                fill="none"
                stroke="var(--sp-healthy)"
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray="6 4"
                d={chartData.forePath}
              />

              {hoveredPoint && (
                <g pointerEvents="none">
                  <line
                    x1={hoveredPoint.x}
                    y1={padTop}
                    x2={hoveredPoint.x}
                    y2={padTop + plotH}
                    stroke="var(--sp-outline)"
                    strokeWidth={1}
                    strokeDasharray="2 2"
                  />
                  <circle
                    cx={hoveredPoint.x}
                    cy={hoveredPoint.y}
                    r={5}
                    fill={hoveredPoint.type === 'forecast' ? 'var(--sp-healthy)' : 'var(--sp-primary)'}
                    stroke="var(--sp-surface)"
                    strokeWidth={2}
                  />
                </g>
              )}

              {chartData.points.map((pt) => {
                const stepW = plotW / Math.max(1, chartData.points.length - 1);
                return (
                  <rect
                    key={pt.index}
                    x={pt.x - stepW / 2}
                    y={padTop}
                    width={Math.max(4, stepW)}
                    height={plotH}
                    fill="transparent"
                    onMouseEnter={() => setHoveredIdx(pt.index)}
                  />
                );
              })}

              <text
                x={padLeft}
                y={height - 14}
                fill="var(--sp-on-surface-variant)"
                fontSize="11"
                fontFamily="Red Hat Mono, monospace"
              >
                -90d
              </text>
              <text
                x={padLeft + plotW * 0.37}
                y={height - 14}
                textAnchor="middle"
                fill="var(--sp-on-surface-variant)"
                fontSize="11"
                fontFamily="Red Hat Mono, monospace"
              >
                -45d
              </text>
              <text
                x={chartData.todayX}
                y={height - 14}
                textAnchor="middle"
                fill="var(--sp-on-surface-variant)"
                fontSize="11"
                fontFamily="Red Hat Mono, monospace"
              >
                Today
              </text>
              <text
                x={width - padRight}
                y={height - 14}
                textAnchor="end"
                fill="var(--sp-on-surface-variant)"
                fontSize="11"
                fontFamily="Red Hat Mono, monospace"
              >
                +30d
              </text>
            </svg>

            {hoveredPoint && (
              <div
                style={{ left: `${tooltipLeftPct}%` }}
                className="pointer-events-none absolute top-2 -translate-x-1/2 bg-surface border border-outline-variant rounded-md px-3 py-2 shadow-sm text-body-sm z-10 whitespace-nowrap"
              >
                <div className="font-mono text-[11px] text-on-surface-variant">
                  {formatShortDate(hoveredPoint.date)} ·{' '}
                  {hoveredPoint.type === 'forecast' ? 'Forecast' : 'Actual'}
                </div>
                <div className="font-mono text-mono-md text-on-surface tabular-nums">
                  {hoveredPoint.value.toFixed(1)} units ({formatINR(hoveredPoint.value * sku.sellingPrice)})
                </div>
                {hoveredPoint.type === 'forecast' &&
                  hoveredPoint.lower !== undefined &&
                  hoveredPoint.upper !== undefined && (
                    <div className="font-mono text-[11px] text-status-healthy-text tabular-nums">
                      {params.serviceLevel} CI: {hoveredPoint.lower.toFixed(1)} – {hoveredPoint.upper.toFixed(1)}
                    </div>
                  )}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="border border-dashed border-outline rounded-md p-8 text-center bg-surface-container-low">
          <CalendarOff className="w-7 h-7 text-on-surface-variant mx-auto mb-2" aria-hidden="true" />
          <h3 className="font-headline text-title-md text-on-surface">
            Time-Series Chart Unavailable (Snapshot Mode)
          </h3>
          <p className="font-body text-body-sm text-on-surface-variant mt-1 max-w-xl mx-auto">
            {snapshot.isTimeSeries
              ? 'Loading 90-day SKU series...'
              : 'This CSV does not include both Date and Units_Sold history, so it is evaluated as an inventory snapshot. Reorder points and stock health remain active.'}
          </p>
        </div>
      )}

      {/* Time-Based Backtest Comparison Strip (Model vs Seasonal Naïve vs 7D Moving Avg) */}
      <div className="border border-outline-variant rounded-md p-4 bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <h3 className="font-headline text-title-md text-on-surface">
              Time-Based Backtest Model Selection
            </h3>
            <div className="relative group">
              <button
                type="button"
                aria-label="Backtest methodology details"
                className="text-on-surface-variant hover:text-on-surface inline-flex items-center"
              >
                <Info className="w-4 h-4" aria-hidden="true" />
              </button>
              <div
                role="tooltip"
                className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-150 absolute left-0 top-full mt-1.5 w-72 bg-surface border border-outline-variant rounded-md p-2.5 shadow-sm z-40 font-body text-[11px] text-on-surface-variant"
              >
                {snapshot.backtestSummary.backtestGranularity === 'weekly'
                  ? `Sparsity ${snapshot.backtestSummary.sparsityPct.toFixed(1)}% (>60% zero days): evaluated strictly out-of-sample on Weekly buckets (${snapshot.backtestSummary.backtestWindowWeeks}w holdout) with smoothed intermittent error so zero-sales days do not inflate WMAPE.`
                  : `Evaluated strictly out-of-sample on the trailing ${snapshot.backtestSummary.backtestWindowDays} days after training on earlier history. Short-history SKUs (<21 days) fall back to 7-Day Moving Avg or Seasonal Naïve.`}
              </div>
            </div>
          </div>
          <span className="font-mono text-body-sm text-on-surface-variant">
            {snapshot.backtestSummary.backtestHoldoutLabel} ·{' '}
            {sku.isShortHistory
              ? 'Short history fallback active'
              : `Auto-selected: ${sku.selectedModel}`}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {modelComparisons.map((m) => {
            const isWinner = m.method === sku.selectedModel;
            const maeUnit = sku.backtestGranularity === 'weekly' ? 'u/wk' : 'u/d';
            const canScore = snapshot.isTimeSeries && snapshot.backtestSummary.hasValidBacktest;
            return (
              <div
                key={m.method}
                className={`rounded-lg border p-3 flex flex-col gap-1 ${
                  isWinner
                    ? 'border-primary bg-surface-container-low'
                    : 'border-outline-variant bg-surface'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-label-sm text-on-surface">{m.method}</span>
                  {isWinner && (
                    <span className="font-mono text-[11px] font-semibold text-status-healthy-text">
                      Selected
                    </span>
                  )}
                </div>
                <div className="flex items-baseline justify-between gap-2 mt-1 font-mono tabular-nums">
                  <span className="text-title-md text-on-surface">
                    {!snapshot.isTimeSeries
                      ? 'Snapshot'
                      : canScore
                      ? `${m.accuracy.toFixed(1)}% acc`
                      : 'Fallback (<7d)'}
                  </span>
                  <span className="text-[12px] text-on-surface-variant">
                    {canScore
                      ? `WMAPE ${m.wmape.toFixed(1)}% · MAE ${m.mae.toFixed(2)} ${maeUnit}`
                      : 'Needs ≥21d history'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Model Diagnostics & Economics Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-surface-container-low border border-outline-variant rounded-lg p-3">
          <span className="font-label text-label-sm text-on-surface-variant block">Active Accuracy</span>
          <span className="font-mono text-title-md text-status-healthy-text tabular-nums">
            {!snapshot.isTimeSeries
              ? 'Snapshot'
              : snapshot.backtestSummary.hasValidBacktest
              ? `${sku.forecastAccuracy.toFixed(1)}%`
              : 'Fallback'}
          </span>
          <span className="font-body text-body-sm text-on-surface-variant block">
            {!snapshot.isTimeSeries
              ? 'Date column optional'
              : snapshot.backtestSummary.hasValidBacktest
              ? `WMAPE ${sku.wmape.toFixed(1)}% · MAE ${sku.mae.toFixed(2)} ${
                  sku.backtestGranularity === 'weekly' ? 'u/wk' : 'u/d'
                }`
              : 'Insufficient history (<7d holdout)'}
          </span>
        </div>

        <div className="bg-surface-container-low border border-outline-variant rounded-lg p-3">
          <span className="font-label text-label-sm text-on-surface-variant block">Volatility (CV)</span>
          <span className="font-mono text-title-md text-on-surface tabular-nums">{sku.cv.toFixed(2)}</span>
          <span className="font-body text-body-sm text-on-surface-variant block">
            Tier {sku.xyzTier} ({sku.cvBasis}) · Seasonality {Math.round(sku.seasonalityStrength * 100)}%
          </span>
        </div>

        <div className="bg-surface-container-low border border-outline-variant rounded-lg p-3">
          <span className="font-label text-label-sm text-on-surface-variant block">
            Projected 30D Revenue {sku.isEstimatedPrice ? '(Est.)' : ''}
          </span>
          <span className="font-mono text-title-md text-on-surface tabular-nums">
            {formatINR(sku.forecast30dRevenue)}
          </span>
          <span className="font-body text-body-sm text-on-surface-variant block">
            {formatINR(sku.sellingPrice)} / unit · {sku.marginPct.toFixed(0)}% margin
          </span>
        </div>

        <div className="bg-surface-container-low border border-outline-variant rounded-lg p-3">
          <span className="font-label text-label-sm text-on-surface-variant block">
            Recommended PO {sku.isEstimatedCost || sku.isEstimatedStock ? '(Est.)' : ''}
          </span>
          <span className="font-mono text-title-md text-on-surface tabular-nums">
            {formatNumber(sku.recommendedOrderQty)} units
          </span>
          <span className="font-body text-body-sm text-on-surface-variant block">
            {formatINR(sku.poCost)} · {formatINR(sku.profitProtected)} profit prot.
          </span>
        </div>
      </div>
    </div>
  );
});
