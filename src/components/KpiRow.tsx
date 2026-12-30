import { memo, useMemo } from 'react';
import { AlertTriangle, BadgeCheck, Info, ShoppingCart, TrendingUp } from 'lucide-react';
import { buildSmoothSvgPath, formatINR, formatPercent } from '../lib/formatters';
import type { ForecastSnapshot, ScenarioParams } from '../types/inventory';

interface KpiRowProps {
  snapshot: ForecastSnapshot;
  params: ScenarioParams;
}

function MiniSparkline({
  values,
  color,
  label,
}: {
  values: number[];
  color: string;
  label: string;
}) {
  const path = useMemo(() => {
    if (values.length < 2) return '';
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = Math.max(1e-6, max - min);
    const pts = values.map((v, i) => ({
      x: 2 + (i / (values.length - 1)) * 68,
      y: 22 - ((v - min) / span) * 18,
    }));
    return buildSmoothSvgPath(pts);
  }, [values]);

  if (!path) return null;
  return (
    <svg
      viewBox="0 0 72 26"
      className="w-[72px] h-[26px] shrink-0 overflow-visible"
      aria-label={label}
      role="img"
    >
      <path
        d={path}
        fill="none"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export const KpiRow = memo(function KpiRow({ snapshot, params }: KpiRowProps) {
  const displayPoCost = params.budgetCapEnabled ? snapshot.fundedPoCost : snapshot.totalRecommendedPoCost;

  const isEstRevenue = !snapshot.hasSellingPrice || !snapshot.hasUnitsSold;
  const isEstPo = !snapshot.hasUnitCost || !snapshot.hasCurrentStock || !snapshot.hasUnitsSold;
  const isEstStock = !snapshot.hasCurrentStock;

  const hasEnoughHistoryForDelta = snapshot.isTimeSeries && snapshot.historyDays >= 14;
  const bt = snapshot.backtestSummary;

  const revSpark = useMemo(() => {
    const tail = snapshot.aggregateHistory.slice(-10).map((p) => p.revenue);
    const fore = snapshot.aggregateForecast.slice(0, 6).map((p) => p.revenue);
    const combined = [...tail, ...fore];
    return combined.length >= 2 ? combined : [12, 14, 13, 16, 18, 17, 21];
  }, [snapshot.aggregateHistory, snapshot.aggregateForecast]);

  const accSpark = useMemo(
    () => [
      Math.max(40, bt.movingAvg7d.accuracy - 3),
      Math.max(45, bt.seasonalNaive.accuracy),
      Math.max(50, snapshot.overallAccuracy - 2),
      snapshot.overallAccuracy,
    ],
    [bt.movingAvg7d.accuracy, bt.seasonalNaive.accuracy, snapshot.overallAccuracy]
  );

  const poNote = params.budgetCapEnabled
    ? `Capped · ${snapshot.fundedSkuCount}/${snapshot.skusNeedingRestock} funded`
    : `${snapshot.skusNeedingRestock.toLocaleString('en-IN')} SKUs · ${formatINR(
        snapshot.cashFlowSummary.estimatedProfitProtected
      )} margin`;

  return (
    <section
      aria-label="Key Performance Indicators"
      className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch"
    >
      {/* KPI 1: Predicted 30-Day Revenue */}
      <article className="h-full bg-surface border border-outline-variant rounded-xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col justify-between gap-3">
        <header className="flex items-center justify-between gap-2">
          <h3 className="font-label text-[12px] font-medium text-on-surface-variant text-balance">
            Predicted 30D Revenue {isEstRevenue && <span className="text-status-low-text">(Est.)</span>}
          </h3>
          <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-primary-container text-primary shrink-0">
            <TrendingUp className="w-4 h-4" aria-hidden="true" />
          </span>
        </header>

        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="font-mono text-[26px] leading-tight font-bold text-on-surface tabular-nums truncate">
              {formatINR(snapshot.totalPredictedRevenue)}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {isEstRevenue ? (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-status-low-bg text-status-low-text">
                  Estimated economics
                </span>
              ) : !snapshot.isTimeSeries ? (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-surface-container text-on-surface-variant">
                  Snapshot outlook
                </span>
              ) : !hasEnoughHistoryForDelta ? (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-surface-container text-on-surface-variant">
                  Insufficient history (&lt;14d)
                </span>
              ) : (
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-full font-mono text-[11px] font-semibold tabular-nums ${
                    snapshot.revenueDeltaPct >= 0
                      ? 'bg-status-healthy-bg text-status-healthy-text'
                      : 'bg-status-urgent-bg text-status-urgent-text'
                  }`}
                >
                  {formatPercent(snapshot.revenueDeltaPct)} vs. prior 30d
                </span>
              )}
            </div>
          </div>
          <MiniSparkline values={revSpark} color="var(--sp-primary)" label="Revenue trend sparkline" />
        </div>
      </article>

      {/* KPI 2: Recommended Reorder Cost */}
      <article className="h-full bg-surface border border-outline-variant rounded-xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col justify-between gap-3">
        <header className="flex items-center justify-between gap-2">
          <h3 className="font-label text-[12px] font-medium text-on-surface-variant text-balance">
            Recommended Reorder Cost {isEstPo && <span className="text-status-low-text">(Est.)</span>}
          </h3>
          <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-status-healthy-bg text-status-healthy-text shrink-0">
            <ShoppingCart className="w-4 h-4" aria-hidden="true" />
          </span>
        </header>

        <div>
          <p className="font-mono text-[26px] leading-tight font-bold text-on-surface tabular-nums truncate">
            {formatINR(displayPoCost)}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center px-2 py-0.5 rounded-full font-mono text-[11px] font-medium bg-status-healthy-bg text-status-healthy-text tabular-nums">
              {poNote}
            </span>
          </div>
        </div>
      </article>

      {/* KPI 3: Critical Stockout Alerts */}
      <article className="h-full bg-surface border border-outline-variant rounded-xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col justify-between gap-3">
        <header className="flex items-center justify-between gap-2">
          <h3 className="font-label text-[12px] font-medium text-on-surface-variant text-balance">
            Critical Stockout Alerts {isEstStock && <span className="text-status-low-text">(Est.)</span>}
          </h3>
          <span
            className={`inline-flex items-center justify-center w-8 h-8 rounded-lg shrink-0 ${
              snapshot.urgentCount > 0
                ? 'bg-status-urgent-bg text-status-urgent-text'
                : 'bg-status-healthy-bg text-status-healthy-text'
            }`}
          >
            <AlertTriangle className="w-4 h-4" aria-hidden="true" />
          </span>
        </header>

        <div>
          <p className="font-mono text-[26px] leading-tight font-bold text-on-surface tabular-nums">
            {snapshot.urgentCount.toLocaleString('en-IN')}{' '}
            <span className="text-[16px] font-semibold text-on-surface-variant">SKUs</span>
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                snapshot.urgentCount > 0
                  ? 'bg-status-urgent-bg text-status-urgent-text'
                  : 'bg-status-healthy-bg text-status-healthy-text'
              }`}
            >
              {isEstStock ? 'Est. Cover ≤ LT' : 'Cover ≤ Lead Time'}
            </span>
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-status-low-bg text-status-low-text tabular-nums">
              {snapshot.lowStockCount.toLocaleString('en-IN')} Watchlist
            </span>
          </div>
        </div>
      </article>

      {/* KPI 4: Forecast Accuracy */}
      <article className="h-full bg-surface border border-outline-variant rounded-xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col justify-between gap-3">
        <header className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <h3 className="font-label text-[12px] font-medium text-on-surface-variant text-balance">
              Forecast Accuracy
            </h3>
            <div className="relative group shrink-0">
              <button
                type="button"
                aria-label="Explain time-based backtest window"
                className="text-on-surface-variant hover:text-on-surface inline-flex items-center"
              >
                <Info className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <div
                role="tooltip"
                className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-150 absolute right-0 top-full mt-1.5 w-72 bg-surface border border-outline-variant rounded-xl p-3 shadow-md z-40 text-left font-body text-[11px] text-on-surface-variant"
              >
                {bt.backtestGranularity === 'weekly'
                  ? `Zero-inflated POS (${bt.sparsityPct.toFixed(1)}% zero SKU-days): automatically evaluated on Weekly buckets (${bt.backtestWindowWeeks}w out-of-sample holdout) so sparse single-day zeros don't distort accuracy.`
                  : `Time-based out-of-sample backtest: trained on earlier days and validated on the trailing ${bt.backtestWindowDays} days (no random split). Short-history SKUs (<21 days) fall back to 7-Day Moving Average or Seasonal Naïve.`}
              </div>
            </div>
          </div>
          <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-primary-container text-primary shrink-0">
            <BadgeCheck className="w-4 h-4" aria-hidden="true" />
          </span>
        </header>

        {!snapshot.isTimeSeries ? (
          <div>
            <p className="font-mono text-[26px] leading-tight font-bold text-on-surface">Snapshot</p>
            <p className="font-body text-[11px] text-on-surface-variant mt-2">
              Add Date history for backtest score
            </p>
          </div>
        ) : !bt.hasValidBacktest ? (
          <div>
            <p className="font-headline text-[20px] leading-tight font-bold text-on-surface">
              Baseline Fallback
            </p>
            <p className="font-body text-[11px] text-on-surface-variant mt-2">
              Insufficient history (&lt;7d holdout) · 7D MA
            </p>
          </div>
        ) : (
          <div className="flex items-end justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-baseline gap-2">
                <p className="font-mono text-[26px] leading-tight font-bold text-on-surface tabular-nums">
                  {snapshot.overallAccuracy.toFixed(1)}%
                </p>
                <span className="font-mono text-[11px] text-on-surface-variant truncate">
                  {bt.winningMethod}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-full font-mono text-[11px] font-semibold tabular-nums ${
                    bt.deltaVsNaivePct >= 0
                      ? 'bg-status-healthy-bg text-status-healthy-text'
                      : 'bg-status-urgent-bg text-status-urgent-text'
                  }`}
                >
                  {bt.deltaVsNaivePct >= 0
                    ? `+${bt.deltaVsNaivePct.toFixed(1)}%`
                    : `${bt.deltaVsNaivePct.toFixed(1)}%`}{' '}
                  vs. Naïve
                </span>
              </div>
            </div>
            <MiniSparkline values={accSpark} color="var(--sp-healthy)" label="Accuracy benchmark sparkline" />
          </div>
        )}
      </article>
    </section>
  );
});
