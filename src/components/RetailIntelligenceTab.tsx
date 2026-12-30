import { memo, useMemo } from 'react';
import { AlertTriangle, ArrowLeft, CalendarRange, CheckCircle2, Info, Truck, Wallet, X } from 'lucide-react';
import { formatINR } from '../lib/formatters';
import type { ClearanceSummary, ForecastSnapshot } from '../types/inventory';

interface RetailIntelligenceTabProps {
  snapshot: ForecastSnapshot;
  clearanceSummary: ClearanceSummary;
  onBackToDashboard?: () => void;
}

export const RetailIntelligenceTab = memo(function RetailIntelligenceTab({
  snapshot,
  clearanceSummary,
  onBackToDashboard,
}: RetailIntelligenceTabProps) {
  const cf = snapshot.cashFlowSummary;

  const cashFlowSegments = useMemo(() => {
    const total = Math.max(1, cf.totalInventoryCapital);
    return [
      {
        label: 'Healthy Stock',
        amount: cf.healthyStockCapital,
        pct: (cf.healthyStockCapital / total) * 100,
        color: '#10B981',
      },
      {
        label: 'Low / Critical Stock',
        amount: cf.lowStockCapital,
        pct: (cf.lowStockCapital / total) * 100,
        color: '#F59E0B',
      },
      {
        label: 'Dead / Slow Stock (>60d)',
        amount: cf.deadStockCapital,
        pct: (cf.deadStockCapital / total) * 100,
        color: '#64748B',
      },
    ];
  }, [cf]);

  const weeklyMaxIndex = useMemo(
    () => Math.max(1.2, ...snapshot.seasonalWeeklyPattern.map((p) => p.index)),
    [snapshot.seasonalWeeklyPattern]
  );

  const monthlyMaxIndex = useMemo(
    () => Math.max(1.2, ...snapshot.seasonalMonthlyPattern.map((p) => p.index)),
    [snapshot.seasonalMonthlyPattern]
  );

  const unreliableSuppliers = snapshot.supplierPerformance.filter((s) => !s.isReliable);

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
            aria-label="Close Retail Intelligence"
            title="Return to Dashboard"
            className="inline-flex items-center justify-center w-7 h-7 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* 1. Inventory Cash-Flow Analysis */}
      <section className="border border-outline-variant rounded-md p-4 bg-surface flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-start gap-2.5">
            <Wallet className="w-[18px] h-[18px] text-on-surface shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h3 className="font-headline text-title-md text-on-surface">
                Inventory Cash-Flow &amp; Working Capital Analysis{' '}
                {(!snapshot.hasUnitCost || !snapshot.hasCurrentStock) && (
                  <span className="text-status-low-text">(Est.)</span>
                )}
              </h3>
              <p className="font-body text-body-sm text-on-surface-variant">
                Capital distribution across stock health tiers vs. funded PO outlay and clearance unlock potential.
              </p>
            </div>
          </div>
          <span className="font-mono text-title-md text-on-surface tabular-nums">
            {formatINR(cf.totalInventoryCapital)} On-Hand Cost
          </span>
        </div>

        {/* Stacked Allocation Bar */}
        <div className="flex flex-col gap-1.5">
          <div className="h-3.5 w-full bg-surface-container rounded-full overflow-hidden flex">
            {cashFlowSegments.map((seg) => (
              <div
                key={seg.label}
                title={`${seg.label}: ${formatINR(seg.amount)} (${seg.pct.toFixed(1)}%)`}
                style={{ width: `${Math.max(0, seg.pct)}%`, backgroundColor: seg.color }}
                className="h-full"
              />
            ))}
          </div>
          <p className="font-body text-[11px] text-on-surface-variant">
            On-Hand Cost = Healthy ({formatINR(cf.healthyStockCapital)}) + Low/Critical (
            {formatINR(cf.lowStockCapital)}) + Slow/Dead ({formatINR(cf.deadStockCapital)}). Expiring At-Risk is an overlapping batch subset and is non-additive.
          </p>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="bg-surface-container-low border border-outline-variant rounded-lg p-3">
            <span className="font-body text-[12px] text-on-surface-variant block">Healthy Stock</span>
            <span className="font-mono text-title-md text-status-healthy-text tabular-nums">
              {formatINR(cf.healthyStockCapital)}
            </span>
          </div>
          <div className="bg-surface-container-low border border-outline-variant rounded-lg p-3">
            <span className="font-body text-[12px] text-on-surface-variant block">Slow / Dead Stock</span>
            <span className="font-mono text-title-md text-on-surface tabular-nums">
              {formatINR(cf.deadStockCapital)}
            </span>
          </div>
          <div className="bg-surface-container-low border border-outline-variant rounded-lg p-3">
            <span className="font-body text-[12px] text-on-surface-variant flex items-center gap-1">
              <span>Expiring At-Risk</span>
              <span
                title={
                  clearanceSummary.overlappingDeadExpiryNames.length > 0
                    ? `Non-additive to total capital: overlaps Dead Stock SKUs (${clearanceSummary.overlappingDeadExpiryNames
                        .slice(0, 3)
                        .join(', ')}${clearanceSummary.overlappingDeadExpiryNames.length > 3 ? ', …' : ''}).`
                    : 'Overlaps stock health tiers and is not additive to total On-Hand Cost.'
                }
                className="text-on-surface-variant cursor-help inline-flex"
              >
                <Info className="w-3.5 h-3.5" aria-hidden="true" />
              </span>
            </span>
            <span className="font-mono text-title-md text-status-urgent-text tabular-nums block">
              {formatINR(cf.expiringStockCapital)}
            </span>
            <span className="font-body text-[11px] text-on-surface-variant block mt-0.5">
              Overlaps stock tiers · non-additive
            </span>
          </div>
          <div className="bg-surface-container-low border border-outline-variant rounded-lg p-3">
            <span className="font-body text-[12px] text-on-surface-variant block">Recommended PO Outlay</span>
            <span className="font-mono text-title-md text-on-surface tabular-nums">
              {formatINR(cf.fundedPoOutlay)}
            </span>
          </div>
          <div className="bg-surface-container-low border border-outline-variant rounded-lg p-3">
            <span className="font-body text-[12px] text-on-surface-variant block">PO Profit Protected</span>
            <span className="font-mono text-title-md text-status-healthy-text tabular-nums">
              {formatINR(cf.estimatedProfitProtected)}
            </span>
          </div>
          <div className="bg-surface-container-low border border-outline-variant rounded-lg p-3">
            <span className="font-body text-[12px] text-on-surface-variant flex items-center gap-1">
              <span>Clearance Cash Unlock</span>
              <span
                title={
                  clearanceSummary.nonDeadExpiryCashUnlock > 0
                    ? `Synced with Dead Stock & Margin Radar: Dead Stock (>60d): ${formatINR(
                        clearanceSummary.deadStockCashUnlock
                      )} + ${clearanceSummary.nonDeadExpiryCount} non-overlapping near-expiry batches: ${formatINR(
                        clearanceSummary.nonDeadExpiryCashUnlock
                      )}.`
                    : 'Synced with Dead Stock & Margin Radar: covers Dead Stock (>60d cover) only.'
                }
                className="text-on-surface-variant cursor-help inline-flex"
              >
                <Info className="w-3.5 h-3.5" aria-hidden="true" />
              </span>
            </span>
            <span className="font-mono text-title-md text-status-healthy-text tabular-nums block">
              {formatINR(clearanceSummary.totalClearanceUnlock)}
            </span>
            <span className="font-body text-[11px] text-on-surface-variant block mt-0.5">
              {clearanceSummary.nonDeadExpiryCashUnlock > 0
                ? `Dead Stock (>60d): ${formatINR(
                    clearanceSummary.deadStockCashUnlock
                  )} + Near-Expiry: ${formatINR(clearanceSummary.nonDeadExpiryCashUnlock)}`
                : 'Dead Stock (>60d cover) only'}
            </span>
          </div>
        </div>
      </section>

      {/* 2. Supplier Performance Analysis */}
      <section className="border border-outline-variant rounded-md p-4 bg-surface flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-start gap-2.5">
            <Truck className="w-[18px] h-[18px] text-on-surface shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h3 className="font-headline text-title-md text-on-surface">
                Supplier Performance &amp; Lead-Time Reliability
              </h3>
              <p className="font-body text-body-sm text-on-surface-variant">
                {snapshot.hasSupplier
                  ? `${unreliableSuppliers.length} of ${snapshot.supplierPerformance.length} suppliers flagged for lead-time variance exceeding SLA.`
                  : 'Supplier column not mapped — aggregated under Default Supplier. Map Supplier & Promised_Lead_Time_Days for vendor scoring.'}
              </p>
            </div>
          </div>
        </div>

        <div className="border border-outline-variant rounded-xl overflow-hidden">
          <div className="overflow-auto max-h-[380px]">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-10 bg-surface-container-low/95 backdrop-blur-xs shadow-[inset_0_-1px_0_var(--sp-outline-variant)]">
                <tr>
                  <th className="px-4 py-2.5 font-label text-label-sm uppercase text-on-surface-variant">
                    Supplier
                  </th>
                  <th className="px-4 py-2.5 font-label text-label-sm uppercase text-on-surface-variant text-right">
                    SKUs
                  </th>
                  <th className="px-4 py-2.5 font-label text-label-sm uppercase text-on-surface-variant text-right">
                    Promised LT
                  </th>
                  <th className="px-4 py-2.5 font-label text-label-sm uppercase text-on-surface-variant text-right">
                    Actual LT
                  </th>
                  <th className="px-4 py-2.5 font-label text-label-sm uppercase text-on-surface-variant text-right">
                    Delay Var.
                  </th>
                  <th className="px-4 py-2.5 font-label text-label-sm uppercase text-on-surface-variant text-right">
                    On-Time %
                  </th>
                  <th className="px-4 py-2.5 font-label text-label-sm uppercase text-on-surface-variant text-right">
                    Buffer Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant">
                {snapshot.supplierPerformance.map((sup) => (
                  <tr key={sup.supplier} className="hover:bg-surface-container-low/70">
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        {sup.isReliable ? (
                          <CheckCircle2 className="w-4 h-4 text-status-healthy shrink-0" aria-hidden="true" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 text-status-low shrink-0" aria-hidden="true" />
                        )}
                        <div>
                          <div className="font-body text-body-sm font-semibold text-on-surface">
                            {sup.supplier}
                          </div>
                          <div className="font-mono text-[11px] text-on-surface-variant">
                            {sup.urgentSkuCount} critical SKUs · {formatINR(sup.totalPoCost)} open PO
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-body-sm text-on-surface tabular-nums">
                      {sup.skuCount.toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-body-sm text-on-surface-variant tabular-nums">
                      {sup.avgPromisedLeadTime.toFixed(1)}d
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-body-sm text-on-surface tabular-nums">
                      {sup.avgActualLeadTime.toFixed(1)}d
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-body-sm text-status-low-text tabular-nums">
                      +{sup.delayVarianceDays.toFixed(1)}d
                    </td>
                    <td
                      className={`px-4 py-2.5 text-right font-mono text-body-sm font-semibold tabular-nums ${
                        sup.isReliable ? 'text-status-healthy-text' : 'text-status-urgent-text'
                      }`}
                    >
                      {sup.onTimePct}%
                    </td>
                    <td className="px-4 py-2.5 text-right font-body text-body-sm">
                      {sup.recommendedBufferDays > 0 ? (
                        <span className="font-mono text-status-low-text font-semibold">
                          +{sup.recommendedBufferDays}d safety buffer
                        </span>
                      ) : (
                        <span className="text-status-healthy-text">SLA On-Track</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* 3. Seasonal Demand Analysis */}
      <section className="border border-outline-variant rounded-md p-4 bg-surface flex flex-col gap-4">
        <div className="flex items-start gap-2.5">
          <CalendarRange className="w-[18px] h-[18px] text-on-surface shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <h3 className="font-headline text-title-md text-on-surface">
              Seasonal Demand &amp; Peak Preparation Index
            </h3>
            <p className="font-body text-body-sm text-on-surface-variant">
              {snapshot.isTimeSeries
                ? 'Weekly and monthly seasonality indices (1.00 = baseline day) across historical POS demand.'
                : 'Time-series dates unavailable in snapshot mode — displaying baseline indices.'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Weekly Index Bars */}
          <div className="bg-surface-container-low border border-outline-variant rounded-xl p-4 flex flex-col gap-2.5">
            <span className="font-label text-label-sm text-on-surface">Weekly Day-of-Week Index</span>
            <div className="grid grid-cols-7 gap-2 items-end h-28 pt-3">
              {snapshot.seasonalWeeklyPattern.map((pt) => {
                const hPct = Math.max(15, Math.min(100, (pt.index / weeklyMaxIndex) * 100));
                const isPeak = pt.index >= 1.08;
                return (
                  <div
                    key={pt.label}
                    className="group relative flex flex-col items-center justify-end h-full gap-1 cursor-default"
                  >
                    <div
                      role="tooltip"
                      className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 absolute -top-8 left-1/2 -translate-x-1/2 bg-surface border border-outline-variant rounded-md px-2 py-1 shadow-sm font-mono text-[10px] text-on-surface whitespace-nowrap z-20"
                    >
                      {pt.label}: {pt.index.toFixed(2)}x · {pt.avgUnits.toFixed(1)} u/d
                    </div>
                    <span className="font-mono text-[10px] text-on-surface-variant tabular-nums">
                      {pt.index.toFixed(2)}x
                    </span>
                    <div className="w-full flex-1 flex items-end">
                      <div
                        className={`w-full rounded-t-md transition-all duration-150 group-hover:opacity-90 ${
                          isPeak ? 'bg-status-healthy' : 'bg-primary/80'
                        }`}
                        style={{ height: `${hPct}%` }}
                      />
                    </div>
                    <span className="font-mono text-[11px] text-on-surface">{pt.label}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Monthly / Festival Index Bars */}
          <div className="bg-surface-container-low border border-outline-variant rounded-xl p-4 flex flex-col gap-2.5">
            <span className="font-label text-label-sm text-on-surface">Monthly / Festival Seasonality Index</span>
            <div className="flex items-end gap-2 h-28 pt-3 overflow-x-auto">
              {snapshot.seasonalMonthlyPattern.map((pt) => {
                const hPct = Math.max(15, Math.min(100, (pt.index / monthlyMaxIndex) * 100));
                const isPeak = pt.index >= 1.08;
                return (
                  <div
                    key={pt.label}
                    className="group relative flex-1 min-w-[26px] flex flex-col items-center justify-end h-full gap-1 cursor-default"
                  >
                    <div
                      role="tooltip"
                      className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 absolute -top-8 left-1/2 -translate-x-1/2 bg-surface border border-outline-variant rounded-md px-2 py-1 shadow-sm font-mono text-[10px] text-on-surface whitespace-nowrap z-20"
                    >
                      {pt.label}: {pt.index.toFixed(2)}x · {pt.avgUnits.toFixed(1)} u/d
                    </div>
                    <span className="font-mono text-[10px] text-on-surface-variant tabular-nums">
                      {pt.index.toFixed(2)}
                    </span>
                    <div className="w-full flex-1 flex items-end">
                      <div
                        className={`w-full rounded-t-md transition-all duration-150 group-hover:opacity-90 ${
                          isPeak ? 'bg-status-low' : 'bg-primary/75'
                        }`}
                        style={{ height: `${hPct}%` }}
                      />
                    </div>
                    <span className="font-mono text-[11px] text-on-surface">{pt.label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Category Seasonality Table */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {snapshot.seasonalCategories.slice(0, 6).map((cat) => (
            <div
              key={cat.category}
              className="border border-outline-variant rounded-lg p-3 bg-surface-container-low flex flex-col gap-1"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-body text-body-sm font-semibold text-on-surface truncate">
                  {cat.category}
                </span>
                <span className="font-mono text-[12px] font-semibold text-status-healthy-text tabular-nums shrink-0">
                  {cat.peakIndex.toFixed(2)}x ({cat.peakLabel})
                </span>
              </div>
              <p className="font-mono text-[11px] text-on-surface-variant tabular-nums">
                Weekend lift: {cat.weekendLiftPct >= 0 ? `+${cat.weekendLiftPct}%` : `${cat.weekendLiftPct}%`} ·
                30D Rev: {formatINR(cat.forecast30dRevenue)}
              </p>
              <p className="font-body text-[12px] text-on-surface mt-0.5">{cat.recommendedAction}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
});
