import { memo, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, CalendarClock, ChevronLeft, ChevronRight, Download, Info, X } from 'lucide-react';
import { downloadCsvFile, formatINR, formatNumber } from '../lib/formatters';
import type { ClearanceSummary, ForecastSnapshot } from '../types/inventory';

interface DeadStockTabProps {
  snapshot: ForecastSnapshot;
  clearanceSummary: ClearanceSummary;
  onChangeMarkdown: (skuId: string, pct: number) => void;
  onNotify: (message: string) => void;
  onBackToDashboard?: () => void;
}

function markdownBadgeClass(pct: number): string {
  if (pct >= 30) return 'bg-status-urgent-bg text-status-urgent-text';
  if (pct >= 20) return 'bg-status-low-bg text-status-low-text';
  return 'bg-status-dead-bg text-status-dead-text';
}

const DEAD_PAGE_SIZE = 50;

export const DeadStockTab = memo(function DeadStockTab({
  snapshot,
  clearanceSummary,
  onChangeMarkdown,
  onNotify,
  onBackToDashboard,
}: DeadStockTabProps) {
  const [page, setPage] = useState(1);
  const [expiryFilter, setExpiryFilter] = useState<'ALL' | '7d' | '14d' | '30d'>('ALL');

  useEffect(() => {
    setPage(1);
  }, [snapshot.deadStockSkus.length]);

  const {
    deadRows,
    deadStockCashUnlock,
    nonDeadExpiryCashUnlock,
    totalClearanceUnlock,
    nonDeadExpiryCount,
    overlappingDeadExpiryNames,
    categoryCapital,
  } = clearanceSummary;
  const totalTiedCapital = snapshot.totalTiedCapital;
  const totalCashUnlock = totalClearanceUnlock;

  const filteredExpiry = useMemo(() => {
    if (expiryFilter === 'ALL') return snapshot.expiryRiskItems;
    return snapshot.expiryRiskItems.filter((item) => item.bucket === expiryFilter);
  }, [snapshot.expiryRiskItems, expiryFilter]);

  const totalPages = Math.max(1, Math.ceil(deadRows.length / DEAD_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageStart = (safePage - 1) * DEAD_PAGE_SIZE;
  const pageRows = useMemo(
    () => deadRows.slice(pageStart, pageStart + DEAD_PAGE_SIZE),
    [deadRows, pageStart]
  );

  const isEst = !snapshot.hasUnitCost || !snapshot.hasCurrentStock;
  const cf = snapshot.cashFlowSummary;

  const handleExportClearance = () => {
    if (deadRows.length === 0) {
      onNotify('No dead-stock SKUs to export under the current scenario.');
      return;
    }
    const headers = [
      'SKU_ID',
      'Product_Name',
      'Category',
      'On_Hand_Units',
      'Days_Cover',
      'Unit_Cost_INR',
      'Original_Price_INR',
      'Tied_Capital_INR',
      'Applied_Markdown_Pct',
      'Clearance_Price_INR',
      'Est_Cash_Unlock_INR',
      'Est_Days_To_Clear',
    ];
    const rows = deadRows.map((r) => [
      r.skuId,
      r.productName,
      r.category,
      r.currentStock,
      r.daysCover.toFixed(1),
      r.unitCost,
      r.sellingPrice,
      r.tiedCapital,
      r.markdownPct,
      Math.round(r.discountedPrice),
      r.estCashUnlock,
      r.estDaysToClear,
    ]);
    const today = new Date().toISOString().slice(0, 10);
    downloadCsvFile(`StockPulse_Clearance_Plan_${today}.csv`, headers, rows);
    onNotify(
      `Exported ${deadRows.length.toLocaleString('en-IN')} clearance markdown items (${formatINR(totalCashUnlock)} est. unlock).`
    );
  };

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
            aria-label="Close Dead Stock Radar"
            title="Return to Dashboard"
            className="inline-flex items-center justify-center w-7 h-7 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Inventory Cash-Flow Summary Strip */}
      <section aria-label="Inventory Cash-Flow Analysis" className="flex flex-col gap-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-headline text-title-md text-on-surface">
            Inventory Cash-Flow Summary {isEst && <span className="text-status-low-text">(Est.)</span>}
          </h3>
          <span className="font-mono text-body-sm text-on-surface-variant tabular-nums">
            Total Inventory Capital: <strong className="text-on-surface">{formatINR(cf.totalInventoryCapital)}</strong>
          </span>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="bg-surface-container-low border border-outline-variant rounded-lg p-3.5">
            <span className="font-label text-label-sm uppercase text-on-surface-variant block">
              Healthy Stock Capital
            </span>
            <p className="font-mono text-headline-md text-on-surface mt-1 tabular-nums">
              {formatINR(cf.healthyStockCapital)}
            </p>
          </div>
          <div className="bg-surface-container-low border border-outline-variant rounded-lg p-3.5">
            <span className="font-label text-label-sm uppercase text-on-surface-variant block">
              Slow / Dead Capital
            </span>
            <p className="font-mono text-headline-md text-status-dead-text mt-1 tabular-nums">
              {formatINR(totalTiedCapital)}
            </p>
          </div>
          <div className="bg-surface-container-low border border-outline-variant rounded-lg p-3.5">
            <span className="font-label text-label-sm uppercase text-on-surface-variant flex items-center gap-1">
              <span>Expiring At-Risk Value</span>
              <span
                title={
                  overlappingDeadExpiryNames.length > 0
                    ? `Non-additive: includes overlapping Dead Stock SKUs (${overlappingDeadExpiryNames
                        .slice(0, 3)
                        .join(', ')}${overlappingDeadExpiryNames.length > 3 ? ', …' : ''}).`
                    : 'Non-additive batch risk across stock health tiers.'
                }
                className="text-on-surface-variant cursor-help inline-flex"
              >
                <Info className="w-3.5 h-3.5" aria-hidden="true" />
              </span>
            </span>
            <p className="font-mono text-headline-md text-status-urgent-text mt-1 tabular-nums">
              {formatINR(cf.expiringStockCapital)}
            </p>
            <span className="font-body text-[11px] text-on-surface-variant block mt-0.5">
              Overlaps stock tiers · non-additive
            </span>
          </div>
          <div className="bg-surface-container-low border border-outline-variant rounded-lg p-3.5">
            <span className="font-label text-label-sm uppercase text-on-surface-variant block">
              Recommended PO Outlay
            </span>
            <p className="font-mono text-headline-md text-on-surface mt-1 tabular-nums">
              {formatINR(cf.fundedPoOutlay)}
            </p>
          </div>
          <div className="bg-surface-container-low border border-outline-variant rounded-lg p-3.5 col-span-2 lg:col-span-1">
            <span className="font-label text-label-sm uppercase text-on-surface-variant flex items-center gap-1">
              <span>Est. Clearance Unlock</span>
              <span
                title={
                  nonDeadExpiryCashUnlock > 0
                    ? `Combines Dead Stock (>60d cover): ${formatINR(
                        deadStockCashUnlock
                      )} plus ${nonDeadExpiryCount} non-overlapping near-expiry batches: ${formatINR(
                        nonDeadExpiryCashUnlock
                      )}.`
                    : 'Covers Dead Stock (>60d cover) SKUs only; no double-counting.'
                }
                className="text-on-surface-variant cursor-help inline-flex"
              >
                <Info className="w-3.5 h-3.5" aria-hidden="true" />
              </span>
            </span>
            <p className="font-mono text-headline-md text-status-healthy-text mt-1 tabular-nums">
              {formatINR(totalCashUnlock)}
            </p>
            <span className="font-body text-[11px] text-on-surface-variant block mt-0.5">
              {nonDeadExpiryCashUnlock > 0
                ? `Dead Stock (>60d): ${formatINR(deadStockCashUnlock)} + Near-Expiry: ${formatINR(
                    nonDeadExpiryCashUnlock
                  )}`
                : 'Dead Stock (>60d cover) only'}
            </span>
          </div>
        </div>
      </section>

      {/* Expiry-Date Risk Detection Panel */}
      <section aria-label="Expiry-Date Risk Detection" className="border border-outline-variant rounded-md p-4 bg-surface flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <CalendarClock className="w-[18px] h-[18px] text-status-urgent shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h3 className="font-headline text-title-md text-on-surface">
                Expiry-Date Risk Detection
              </h3>
              <p className="font-body text-body-sm text-on-surface-variant">
                {snapshot.hasExpiryDate
                  ? `${snapshot.expiryRiskItems.length.toLocaleString(
                      'en-IN'
                    )} batches have stock exceeding projected sales before expiry (${formatINR(
                      cf.expiringStockCapital
                    )} at-risk).`
                  : 'Expiry_Date column not in CSV — upload or remap Expiry_Date to flag 7/14/30d perishable risk.'}
              </p>
            </div>
          </div>

          {snapshot.hasExpiryDate && (
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-surface-container border border-outline-variant">
              {(['ALL', '7d', '14d', '30d'] as const).map((bucket) => (
                <button
                  key={bucket}
                  type="button"
                  onClick={() => setExpiryFilter(bucket)}
                  className={`px-2.5 py-1 rounded-md font-mono text-[12px] transition-colors ${
                    expiryFilter === bucket
                      ? 'bg-surface text-on-surface border border-outline-variant font-semibold'
                      : 'text-on-surface-variant hover:text-on-surface border border-transparent'
                  }`}
                >
                  {bucket === 'ALL' ? 'All ≤30d' : `≤${bucket}`}
                </button>
              ))}
            </div>
          )}
        </div>

        {snapshot.hasExpiryDate && (
          <div className="border border-outline-variant rounded-md overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-surface-container-low border-b border-outline-variant">
                  <tr>
                    <th className="px-3.5 py-2.5 font-label text-label-sm uppercase text-on-surface-variant">
                      SKU &amp; Batch
                    </th>
                    <th className="px-3.5 py-2.5 font-label text-label-sm uppercase text-on-surface-variant">
                      Window
                    </th>
                    <th className="px-3.5 py-2.5 font-label text-label-sm uppercase text-on-surface-variant text-right">
                      On Hand
                    </th>
                    <th className="px-3.5 py-2.5 font-label text-label-sm uppercase text-on-surface-variant text-right">
                      Sales Before Exp.
                    </th>
                    <th className="px-3.5 py-2.5 font-label text-label-sm uppercase text-on-surface-variant text-right">
                      At-Risk Units
                    </th>
                    <th className="px-3.5 py-2.5 font-label text-label-sm uppercase text-on-surface-variant text-right">
                      At-Risk Value
                    </th>
                    <th className="px-3.5 py-2.5 font-label text-label-sm uppercase text-on-surface-variant text-right">
                      Suggested Markdown
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant">
                  {filteredExpiry.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-6 text-center text-body-sm text-on-surface-variant">
                        No at-risk batches in the selected expiry window.
                      </td>
                    </tr>
                  ) : (
                    filteredExpiry.slice(0, 20).map((item) => (
                      <tr key={`${item.skuId}-${item.expiryDate}`} className="hover:bg-surface-container-low/70">
                        <td className="px-3.5 py-2.5">
                          <div className="font-body text-body-sm font-semibold text-on-surface">
                            {item.productName}
                          </div>
                          <div className="font-mono text-[11px] text-on-surface-variant">
                            {item.skuId} · Exp {item.expiryDate} ({item.daysToExpiry}d)
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded-full font-mono text-[11px] ${
                              item.bucket === '7d'
                                ? 'bg-status-urgent-bg text-status-urgent-text'
                                : item.bucket === '14d'
                                ? 'bg-status-low-bg text-status-low-text'
                                : 'bg-surface-container text-on-surface-variant'
                            }`}
                          >
                            ≤{item.bucket}
                          </span>
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-mono text-body-sm text-on-surface tabular-nums">
                          {formatNumber(item.currentStock)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-mono text-body-sm text-on-surface-variant tabular-nums">
                          {formatNumber(item.projectedSalesBeforeExpiry)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-mono text-body-sm font-semibold text-status-urgent-text tabular-nums">
                          {formatNumber(item.atRiskUnits)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-mono text-body-sm text-on-surface tabular-nums">
                          {formatINR(item.atRiskValue)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-mono text-body-sm text-status-low-text tabular-nums">
                          -{item.suggestedMarkdownPct}% clearance
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Dead Stock Category Capital Breakdown */}
      {deadRows.length > 0 && (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-headline text-title-md text-on-surface">
              Dead-Stock Markdown Simulator ({deadRows.length.toLocaleString('en-IN')} SKUs &gt; 60d Cover)
            </h3>
            <button
              type="button"
              onClick={handleExportClearance}
              className="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg bg-surface text-on-surface border border-outline-variant font-label text-label-lg hover:bg-surface-container transition-colors whitespace-nowrap"
            >
              <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Download Clearance Plan (CSV)</span>
            </button>
          </div>
          {categoryCapital.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
              {categoryCapital.map((cat) => (
                <div key={cat.category} className="space-y-1">
                  <div className="flex items-center justify-between text-body-sm">
                    <span className="text-on-surface font-medium truncate">{cat.category}</span>
                    <span className="font-mono text-on-surface-variant tabular-nums">
                      {formatINR(cat.capital)} ({cat.pct.toFixed(0)}%)
                    </span>
                  </div>
                  <div className="h-2 w-full bg-surface-container rounded-full overflow-hidden">
                    <div className="h-full bg-status-dead rounded-full" style={{ width: `${cat.pct}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Dead Stock Table */}
      <div className="border border-outline-variant rounded-md overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-surface-container-low border-b border-outline-variant">
              <tr>
                <th scope="col" className="px-4 py-3 font-label text-label-sm uppercase text-on-surface-variant">
                  Product
                </th>
                <th scope="col" className="px-4 py-3 font-label text-label-sm uppercase text-on-surface-variant text-right">
                  On Hand {isEst ? '(Est.)' : ''}
                </th>
                <th scope="col" className="px-4 py-3 font-label text-label-sm uppercase text-on-surface-variant text-right">
                  Days Cover
                </th>
                <th scope="col" className="px-4 py-3 font-label text-label-sm uppercase text-on-surface-variant text-right">
                  Tied Capital {isEst ? '(Est.)' : ''}
                </th>
                <th scope="col" className="px-4 py-3 font-label text-label-sm uppercase text-on-surface-variant text-center">
                  Suggested Markdown
                </th>
                <th scope="col" className="px-4 py-3 font-label text-label-sm uppercase text-on-surface-variant text-right">
                  Est. Cash Unlock
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant">
              {pageRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-body-md text-on-surface-variant">
                    No SKUs are flagged as overstock or dead stock under the current scenario.
                  </td>
                </tr>
              ) : (
                pageRows.map((row) => (
                  <tr key={row.skuId} className="hover:bg-surface-container-low transition-colors">
                    <td className="px-4 py-3">
                      <div className="font-body text-body-md font-semibold text-on-surface">
                        {row.productName}
                      </div>
                      <div className="font-mono text-body-sm text-on-surface-variant">
                        {row.skuId} · {row.category} · MRP {formatINR(row.sellingPrice)}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-mono-md text-on-surface tabular-nums">
                      {formatNumber(row.currentStock)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-mono-md text-status-dead-text tabular-nums">
                      {row.daysCover.toFixed(1)}d
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-mono-md text-on-surface tabular-nums">
                      {formatINR(row.tiedCapital)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col items-center gap-1.5 min-w-[140px]">
                        <span
                          className={`px-2.5 py-0.5 rounded-full font-mono text-label-sm tabular-nums ${markdownBadgeClass(
                            row.markdownPct
                          )}`}
                        >
                          -{row.markdownPct}%
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={50}
                          step={5}
                          value={row.markdownPct}
                          aria-label={`Markdown percentage for ${row.productName}`}
                          onChange={(e) => onChangeMarkdown(row.skuId, Number(e.target.value))}
                          className="w-28"
                        />
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="font-mono text-mono-md text-status-healthy-text tabular-nums font-semibold">
                        {formatINR(row.estCashUnlock)}
                      </div>
                      <div className="font-mono text-[11px] text-on-surface-variant tabular-nums">
                        {formatINR(row.discountedPrice)}/u · ~{row.estDaysToClear}d clear
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {deadRows.length > DEAD_PAGE_SIZE && (
          <div className="bg-surface-container-low border-t border-outline-variant px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-body-sm text-on-surface-variant">
            <span>
              Showing{' '}
              <strong className="text-on-surface">
                {pageStart + 1}–{Math.min(pageStart + DEAD_PAGE_SIZE, deadRows.length)}
              </strong>{' '}
              of <strong className="text-on-surface">{deadRows.length.toLocaleString('en-IN')}</strong> dead-stock SKUs
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                aria-label="Previous page"
                className="inline-flex items-center justify-center w-7 h-7 rounded border border-outline-variant bg-surface text-on-surface disabled:opacity-40 hover:bg-surface-container"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              </button>
              <span className="font-mono text-[12px] text-on-surface tabular-nums px-1">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                aria-label="Next page"
                className="inline-flex items-center justify-center w-7 h-7 rounded border border-outline-variant bg-surface text-on-surface disabled:opacity-40 hover:bg-surface-container"
              >
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
});
