import { memo, useState } from 'react';
import { ChevronDown, ChevronUp, Sparkles } from 'lucide-react';
import { formatINR, formatPercent } from '../lib/formatters';
import type { ForecastSnapshot, MorningBriefingData, WorkspaceTab } from '../types/inventory';

interface MorningBriefingProps {
  briefing: MorningBriefingData;
  snapshot: ForecastSnapshot;
  onNavigateTab: (tab: WorkspaceTab) => void;
}

export const MorningBriefing = memo(function MorningBriefing({
  briefing,
  snapshot,
  onNavigateTab,
}: MorningBriefingProps) {
  const [expanded, setExpanded] = useState(false);

  const urgentLabel =
    briefing.urgentNames.length > 0 ? briefing.urgentNames.join(', ') : 'No critical stockout SKUs';
  const deadLabel =
    briefing.deadStockNames.length > 0 ? briefing.deadStockNames.join(' & ') : 'slow-moving inventory';
  const isEst = !snapshot.hasUnitCost || !snapshot.hasCurrentStock;

  return (
    <section
      aria-label="AI Morning Briefing"
      className="bg-surface border border-outline-variant rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden"
    >
      <div className="px-4 py-2.5 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          className="flex items-center gap-2.5 min-w-0 flex-1 text-left group"
        >
          <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-primary-container text-primary shrink-0">
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
          </span>
          <span className="font-label text-[12px] font-semibold text-on-surface whitespace-nowrap">
            AI Morning Briefing
          </span>
          <span className="hidden sm:inline text-on-surface-variant text-[12px] truncate">
            · Critical:{' '}
            <strong className="font-mono text-status-urgent-text tabular-nums">
              {briefing.urgentCount.toLocaleString('en-IN')} SKUs
            </strong>{' '}
            ({formatINR(briefing.urgentPoTotal)} PO{isEst ? ' Est.' : ''})
            {briefing.topCategory ? ` · Top Driver: ${briefing.topCategory.category}` : ''}
            {` · Dead Stock: ${formatINR(briefing.deadStockCapital)}`}
          </span>
        </button>

        <div className="flex items-center gap-3 shrink-0">
          <span className="hidden lg:inline font-mono text-[11px] text-on-surface-variant whitespace-nowrap">
            {snapshot.isTimeSeries
              ? `${snapshot.backtestSummary.winningMethod} · ${snapshot.backtestSummary.backtestHoldoutLabel}`
              : 'Snapshot briefing'}
          </span>
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-outline-variant bg-surface-container-low text-on-surface-variant hover:text-on-surface hover:bg-surface-container font-label text-[11px] transition-colors whitespace-nowrap"
          >
            <span>{expanded ? 'Collapse' : 'Details'}</span>
            {expanded ? (
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="px-4 pb-3.5 pt-2 border-t border-outline-variant bg-surface-container-low/50">
          <ul className="space-y-1.5 font-body text-body-sm text-on-surface list-disc pl-5">
            <li>
              <strong>
                Critical Stockout Risk ({briefing.urgentCount.toLocaleString('en-IN')} SKUs, Cover ≤ Lead Time):
              </strong>{' '}
              {briefing.urgentCount > 0 ? (
                <>
                  {urgentLabel} require immediate replenishment—priority POs total{' '}
                  <span className="font-mono tabular-nums">{formatINR(briefing.urgentPoTotal)}</span>
                  {isEst ? ' (Est.)' : ''} ({snapshot.lowStockCount.toLocaleString('en-IN')} additional in Low Stock
                  watchlist).
                </>
              ) : (
                <>
                  Zero SKUs at critical stockout cover ({snapshot.lowStockCount.toLocaleString('en-IN')} SKUs on Low
                  Stock watchlist).
                </>
              )}
            </li>

            {briefing.topCategory && (
              <li>
                <strong>Top Revenue Driver — {briefing.topCategory.category}:</strong> Projected at{' '}
                <span className="font-mono tabular-nums">{formatINR(briefing.topCategory.forecastRevenue)}</span> (
                {briefing.topCategory.sharePct.toFixed(1)}% share)
                {snapshot.isTimeSeries && snapshot.hasSellingPrice && (
                  <>
                    , trending{' '}
                    <span
                      className={
                        briefing.topCategory.trendPct >= 0
                          ? 'text-status-healthy-text font-semibold'
                          : 'text-status-urgent-text font-semibold'
                      }
                    >
                      {formatPercent(briefing.topCategory.trendPct)}
                    </span>{' '}
                    vs. prior 30 days
                  </>
                )}
                .
              </li>
            )}

            <li>
              <strong>
                Dead-Stock &amp; Expiry Cash Unlock ({briefing.deadStockCount.toLocaleString('en-IN')} SKUs &gt; 60d):
              </strong>{' '}
              {briefing.deadStockCount > 0 || briefing.expiringSkuCount > 0 ? (
                <>
                  <span className="font-mono tabular-nums">{formatINR(briefing.deadStockCapital)}</span> tied in{' '}
                  {deadLabel}
                  {briefing.expiringSkuCount > 0 && (
                    <>
                      {' '}
                      plus <span className="font-mono tabular-nums">{formatINR(briefing.expiringAtRiskValue)}</span>{' '}
                      across {briefing.expiringSkuCount.toLocaleString('en-IN')} expiring batches
                    </>
                  )}
                  —review clearance markdowns in{' '}
                  <button
                    type="button"
                    onClick={() => onNavigateTab('deadstock')}
                    className="underline decoration-outline hover:decoration-primary font-semibold text-primary transition-colors"
                  >
                    Cash Flow &amp; Dead Stock Radar
                  </button>
                  {briefing.unreliableSupplierCount > 0 && (
                    <>
                      {' '}
                      · {briefing.unreliableSupplierCount} unreliable{' '}
                      {briefing.unreliableSupplierCount === 1 ? 'supplier' : 'suppliers'} flagged in{' '}
                      <button
                        type="button"
                        onClick={() => onNavigateTab('intelligence')}
                        className="underline decoration-outline hover:decoration-primary font-semibold text-primary transition-colors"
                      >
                        Retail Intelligence
                      </button>
                    </>
                  )}
                  .
                </>
              ) : (
                <>No SKUs exceed 60 days of cover or face near-term batch expiry under the current scenario.</>
              )}
            </li>
          </ul>
        </div>
      )}
    </section>
  );
});
