import { memo, useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Download,
  LineChart,
  Search,
  X,
} from 'lucide-react';
import { downloadCsvFile, formatINR, formatNumber } from '../lib/formatters';
import type {
  ComputedSkuForecast,
  ForecastSnapshot,
  ScenarioParams,
  SegmentCode,
  StockStatus,
} from '../types/inventory';
import { StatusBadge } from './StatusBadge';

interface ReorderTabProps {
  snapshot: ForecastSnapshot;
  params: ScenarioParams;
  activeSegment: SegmentCode | 'ALL';
  statusFilter: 'ALL' | StockStatus;
  onChangeSegment: (segment: SegmentCode | 'ALL') => void;
  onChangeStatusFilter: (status: 'ALL' | StockStatus) => void;
  onClearFilters: () => void;
  onInspectSku: (skuId: string) => void;
  onNotify: (message: string) => void;
}

type SortKey =
  | 'status'
  | 'productName'
  | 'segment'
  | 'currentStock'
  | 'daysCover'
  | 'reorderPoint'
  | 'recommendedOrderQty'
  | 'poCost'
  | 'profitProtected';
type StatusFilter = 'ALL' | StockStatus;

const STATUS_RANK: Record<StockStatus, number> = {
  'Urgent Stockout': 0,
  'Low Stock': 1,
  Healthy: 2,
  'Overstock / Dead': 3,
};

const DAYS_COLOR: Record<StockStatus, string> = {
  'Urgent Stockout': 'text-status-urgent-text',
  'Low Stock': 'text-status-low-text',
  Healthy: 'text-status-healthy-text',
  'Overstock / Dead': 'text-status-dead-text',
};

const PAGE_SIZE_OPTIONS = [50, 100, 250];

export const ReorderTab = memo(function ReorderTab({
  snapshot,
  params,
  activeSegment,
  statusFilter,
  onChangeSegment,
  onChangeStatusFilter,
  onClearFilters,
  onInspectSku,
  onNotify,
}: ReorderTabProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('status');
  const [sortAsc, setSortAsc] = useState(true);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  const hasActiveFilter =
    activeSegment !== 'ALL' || statusFilter !== 'ALL' || searchQuery.trim().length > 0;

  useEffect(() => {
    setPage(1);
  }, [activeSegment, statusFilter, searchQuery, snapshot.skus.length]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc((prev) => !prev);
    } else {
      setSortKey(key);
      setSortAsc(key === 'status' || key === 'productName' || key === 'segment' || key === 'daysCover');
    }
    setPage(1);
  };

  const { filteredRows, filteredPoTotal, filteredProfitTotal } = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const isDefaultStatusAsc = sortKey === 'status' && sortAsc;
    const isDefaultFilter = activeSegment === 'ALL' && statusFilter === 'ALL' && !q;

    let rows: ComputedSkuForecast[];
    if (isDefaultFilter && isDefaultStatusAsc) {
      rows = snapshot.skus;
    } else {
      const filtered = snapshot.skus.filter((sku) => {
        if (activeSegment !== 'ALL' && sku.segment !== activeSegment) return false;
        if (statusFilter !== 'ALL' && sku.status !== statusFilter) return false;
        if (q) {
          const hay = `${sku.skuId} ${sku.productName} ${sku.category} ${sku.supplier} ${sku.segment}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      rows = [...filtered].sort((a, b) => {
        let cmp = 0;
        switch (sortKey) {
          case 'status':
            cmp = STATUS_RANK[a.status] - STATUS_RANK[b.status] || a.daysCover - b.daysCover;
            break;
          case 'productName':
            cmp = a.productName.localeCompare(b.productName);
            break;
          case 'segment':
            cmp = a.segment.localeCompare(b.segment);
            break;
          case 'currentStock':
            cmp = a.currentStock - b.currentStock;
            break;
          case 'daysCover':
            cmp = a.daysCover - b.daysCover;
            break;
          case 'reorderPoint':
            cmp = a.reorderPoint - b.reorderPoint;
            break;
          case 'recommendedOrderQty':
            cmp = a.recommendedOrderQty - b.recommendedOrderQty;
            break;
          case 'poCost':
            cmp = a.poCost - b.poCost;
            break;
          case 'profitProtected':
            cmp = a.profitProtected - b.profitProtected;
            break;
        }
        return sortAsc ? cmp : -cmp;
      });
    }

    let poSum = 0;
    let profitSum = 0;
    for (let i = 0; i < rows.length; i++) {
      poSum += rows[i].poCost;
      profitSum += rows[i].profitProtected;
    }

    return { filteredRows: rows, filteredPoTotal: poSum, filteredProfitTotal: profitSum };
  }, [snapshot.skus, activeSegment, statusFilter, searchQuery, sortKey, sortAsc]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageStart = (safePage - 1) * pageSize;
  const pageRows = useMemo(
    () => filteredRows.slice(pageStart, pageStart + pageSize),
    [filteredRows, pageStart, pageSize]
  );

  const isEstStock = !snapshot.hasCurrentStock;
  const isEstCost = !snapshot.hasUnitCost;
  const isEstOrder = !snapshot.hasCurrentStock || !snapshot.hasUnitsSold;

  const handleExportPo = () => {
    const exportSkus = snapshot.skus.filter((s) =>
      params.budgetCapEnabled ? s.fundedByBudget && s.recommendedOrderQty > 0 : s.recommendedOrderQty > 0
    );
    if (exportSkus.length === 0) {
      onNotify('No purchase order lines to export under the current filters.');
      return;
    }

    const headers = [
      'SKU_ID',
      'Product_Name',
      'Category',
      'Supplier',
      'Status',
      'ABC_XYZ_Segment',
      'Current_Stock',
      'Stock_Source',
      'Days_Cover',
      'Safety_Stock',
      'Reorder_Point',
      'Effective_Lead_Time_Days',
      'Order_Qty',
      'Unit_Cost_INR',
      'Cost_Source',
      'PO_Cost_INR',
      'Gross_Margin_Pct',
      'Profit_Protected_INR',
      'Budget_Status',
    ];
    const rows = exportSkus.map((s) => [
      s.skuId,
      s.productName,
      s.category,
      s.supplier,
      s.status,
      s.segment,
      s.currentStock,
      s.isEstimatedStock ? 'Estimated (Est.)' : 'Actual',
      s.daysCover.toFixed(1),
      s.safetyStock.toFixed(1),
      s.reorderPoint.toFixed(1),
      s.effectiveLeadTimeDays,
      s.recommendedOrderQty,
      s.unitCost,
      s.isEstimatedCost ? 'Estimated (Est.)' : 'Actual',
      s.poCost,
      s.marginPct.toFixed(1),
      s.profitProtected,
      params.budgetCapEnabled ? (s.fundedByBudget ? 'Funded' : 'Deferred') : 'Unconstrained',
    ]);
    const today = new Date().toISOString().slice(0, 10);
    downloadCsvFile(`StockPulse_Purchase_Order_${today}.csv`, headers, rows);
    const totalExportCost = exportSkus.reduce((s, x) => s + x.poCost, 0);
    onNotify(
      `Exported ${exportSkus.length.toLocaleString('en-IN')} PO lines (${formatINR(totalExportCost)}${
        isEstCost || isEstStock ? ' Est.' : ''
      }).`
    );
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) {
      return <ArrowUpDown className="w-3 h-3 opacity-50 shrink-0" aria-hidden="true" />;
    }
    return sortAsc ? (
      <ArrowUp className="w-3 h-3 shrink-0" aria-hidden="true" />
    ) : (
      <ArrowDown className="w-3 h-3 shrink-0" aria-hidden="true" />
    );
  };

  return (
    <div className="flex flex-col gap-4">
      {/* 3x3 Color-Coded ABC-XYZ Segmentation Heatmap */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="font-headline text-title-md text-on-surface">
              ABC-XYZ Segmentation Heatmap
            </h3>
            <p className="font-body text-body-sm text-on-surface-variant">
              Click any cell to filter PO lines · Hover intensity reflects demand volatility &amp; SKU concentration
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {hasActiveFilter && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  onClearFilters();
                }}
                title={`Return to all ${snapshot.skus.length.toLocaleString('en-IN')} SKUs`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-primary-container text-on-primary-container border border-primary/25 font-label text-[12px] font-semibold hover:bg-primary/15 transition-colors whitespace-nowrap"
              >
                <span>
                  {[
                    activeSegment !== 'ALL' ? activeSegment : null,
                    statusFilter !== 'ALL' ? statusFilter : null,
                    searchQuery.trim() ? `"${searchQuery.trim()}"` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}{' '}
                  · Clear filter
                </span>
                <X className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                onClearFilters();
              }}
              className="px-3 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant font-label text-label-sm text-on-surface hover:bg-surface-container transition-colors whitespace-nowrap"
            >
              Show All ({snapshot.skus.length.toLocaleString('en-IN')} SKUs)
            </button>
          </div>
        </div>

        {(() => {
          const cellBySeg = new Map(snapshot.matrix.map((c) => [c.segment, c]));
          const maxSkuInCell = Math.max(1, ...snapshot.matrix.map((c) => c.skuCount));
          const rowsMeta: Array<{ abc: 'A' | 'B' | 'C'; title: string; count: number }> = [
            { abc: 'A', title: 'Top 80% Rev', count: snapshot.abcCounts.A },
            { abc: 'B', title: 'Next 15% Rev', count: snapshot.abcCounts.B },
            { abc: 'C', title: 'Bottom 5% Rev', count: snapshot.abcCounts.C },
          ];
          const colsMeta: Array<{ xyz: 'X' | 'Y' | 'Z'; title: string; count: number }> = [
            { xyz: 'X', title: 'Steady (CV ≤ 0.5)', count: snapshot.xyzCounts.X },
            { xyz: 'Y', title: 'Variable (≤ 1.0)', count: snapshot.xyzCounts.Y },
            { xyz: 'Z', title: 'Erratic (> 1.0)', count: snapshot.xyzCounts.Z },
          ];

          const getHeatTint = (seg: SegmentCode, count: number): string => {
            if (count === 0) return 'bg-surface-container-low/55 border-outline-variant opacity-75';
            if (seg === 'A-X' || seg === 'B-X') {
              return 'bg-status-healthy-bg/85 border-status-healthy/30 hover:border-status-healthy/60';
            }
            if (seg === 'A-Y' || seg === 'B-Y' || seg === 'C-X') {
              return 'bg-primary-container/70 border-primary/25 hover:border-primary/50';
            }
            if (seg === 'A-Z' || seg === 'B-Z' || seg === 'C-Y') {
              return 'bg-status-low-bg/85 border-status-low/30 hover:border-status-low/60';
            }
            return 'bg-status-urgent-bg/75 border-status-urgent/30 hover:border-status-urgent/60';
          };

          return (
            <div className="overflow-x-auto pb-1">
              <div className="min-w-[560px] grid grid-cols-[120px_1fr_1fr_1fr] gap-2 items-stretch">
                {/* Corner Spacer */}
                <div className="flex items-end pb-1 px-1">
                  <span className="font-mono text-[11px] uppercase tracking-wider text-on-surface-variant">
                    Tier \ Demand
                  </span>
                </div>

                {/* X / Y / Z Column Headers */}
                {colsMeta.map((col) => (
                  <div
                    key={col.xyz}
                    className="px-2.5 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant flex items-center justify-between gap-1"
                  >
                    <span className="font-label text-[12px] font-semibold text-on-surface">
                      {col.xyz} · {col.title}
                    </span>
                    <span className="font-mono text-[11px] text-on-surface-variant tabular-nums">
                      {col.count.toLocaleString('en-IN')}
                    </span>
                  </div>
                ))}

                {/* Rows A, B, C */}
                {rowsMeta.map((row) => (
                  <div key={row.abc} className="contents">
                    <div className="px-2.5 py-2 rounded-lg bg-surface-container-low border border-outline-variant flex flex-col justify-center">
                      <span className="font-label text-[12px] font-semibold text-on-surface">
                        Class {row.abc}
                      </span>
                      <span className="font-body text-[11px] text-on-surface-variant">
                        {row.title} ({row.count.toLocaleString('en-IN')})
                      </span>
                    </div>

                    {colsMeta.map((col) => {
                      const seg = `${row.abc}-${col.xyz}` as SegmentCode;
                      const cell = cellBySeg.get(seg) ?? {
                        segment: seg,
                        skuCount: 0,
                        poCost: 0,
                        urgentCount: 0,
                      };
                      const isSelected = activeSegment === seg;
                      const densityPct = Math.max(8, Math.round((cell.skuCount / maxSkuInCell) * 100));

                      return (
                        <button
                          key={seg}
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() => onChangeSegment(activeSegment === seg ? 'ALL' : seg)}
                          className={`text-left border rounded-xl p-3 transition-all duration-150 flex flex-col justify-between gap-1.5 ${getHeatTint(
                            seg,
                            cell.skuCount
                          )} ${
                            isSelected
                              ? 'ring-2 ring-primary border-primary shadow-xs'
                              : ''
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="font-mono text-label-lg font-semibold text-on-surface">
                              {seg}
                            </span>
                            <span className="font-mono text-[12px] font-semibold text-on-surface tabular-nums">
                              {cell.skuCount.toLocaleString('en-IN')}{' '}
                              <span className="font-body font-normal text-on-surface-variant text-[11px]">
                                {cell.skuCount === 1 ? 'SKU' : 'SKUs'}
                              </span>
                            </span>
                          </div>

                          <div className="w-full h-1 rounded-full bg-surface/65 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-primary/70 transition-all duration-200"
                              style={{ width: `${cell.skuCount > 0 ? densityPct : 0}%` }}
                            />
                          </div>

                          <div className="flex items-center justify-between gap-1.5 text-[11px] tabular-nums">
                            <span className="font-mono text-on-surface-variant truncate">
                              {formatINR(cell.poCost)} {isEstCost || isEstOrder ? 'PO (Est.)' : 'PO'}
                            </span>
                            {cell.urgentCount > 0 && (
                              <span className="font-mono font-semibold text-status-urgent-text whitespace-nowrap">
                                {cell.urgentCount} urgent
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          );
        })()}
      </div>

      {/* Search, Status Filter & Download PO Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search
              className="w-[18px] h-[18px] text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search SKU ID, product, category, or supplier..."
              aria-label="Search SKUs"
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-outline-variant bg-surface-container-low font-body text-body-md text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
            />
          </div>

          <select
            aria-label="Filter by stock status"
            value={statusFilter}
            onChange={(e) => onChangeStatusFilter(e.target.value as StatusFilter)}
            className="rounded-lg border border-outline-variant bg-surface-container-low px-3 py-2 font-body text-body-md text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
          >
            <option value="ALL">All Statuses ({snapshot.skus.length.toLocaleString('en-IN')})</option>
            <option value="Urgent Stockout">
              Critical Stockout ({snapshot.urgentCount.toLocaleString('en-IN')} · Cover ≤ LT)
            </option>
            <option value="Low Stock">
              Low Stock Watchlist ({snapshot.lowStockCount.toLocaleString('en-IN')} · Below ROP)
            </option>
            <option value="Healthy">Healthy ({snapshot.healthyCount.toLocaleString('en-IN')})</option>
            <option value="Overstock / Dead">
              Overstock / Dead ({snapshot.deadStockCount.toLocaleString('en-IN')} · &gt;60d)
            </option>
          </select>

          {hasActiveFilter && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                onClearFilters();
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-primary-container text-on-primary-container border border-primary/25 font-label text-[12px] font-semibold hover:bg-primary/15 transition-colors whitespace-nowrap"
            >
              <span>Clear filter</span>
              <X className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={handleExportPo}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-primary text-on-primary font-label text-label-lg hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
        >
          <Download className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
          <span>Download Purchase Order (CSV)</span>
        </button>
      </div>

      {/* Profit-Aware Budget Cap Status Notice */}
      {params.budgetCapEnabled && (
        <div className="rounded-lg border border-outline-variant bg-surface-container-low px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-body-sm">
          <span className="text-on-surface">
            <strong>Profit-Aware Budget Cap ({formatINR(params.budgetCapAmount)}):</strong> Ranks critical SKUs
            by gross margin % × velocity per PO rupee.
          </span>
          <span className="font-mono text-on-surface-variant tabular-nums">
            {snapshot.fundedSkuCount.toLocaleString('en-IN')} funded ({formatINR(snapshot.fundedPoCost)}
            {isEstCost ? ' Est.' : ''}) ·{' '}
            <strong className="text-status-healthy-text">
              {formatINR(snapshot.cashFlowSummary.estimatedProfitProtected)} profit protected
            </strong>{' '}
            · {snapshot.deferredSkuCount.toLocaleString('en-IN')} deferred
          </span>
        </div>
      )}

      {/* Reorder Action Table with Sticky Header */}
      <div className="border border-outline-variant rounded-xl overflow-hidden bg-surface">
        <div className="overflow-auto max-h-[540px]">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10 bg-surface-container-low/95 backdrop-blur-xs shadow-[inset_0_-1px_0_var(--sp-outline-variant)]">
              <tr>
                <th scope="col" className="px-4 py-3 font-label text-label-sm uppercase text-on-surface-variant">
                  <button
                    type="button"
                    onClick={() => handleSort('status')}
                    className="inline-flex items-center gap-1 hover:text-on-surface"
                  >
                    Status {renderSortIcon('status')}
                  </button>
                </th>
                <th scope="col" className="px-4 py-3 font-label text-label-sm uppercase text-on-surface-variant">
                  <button
                    type="button"
                    onClick={() => handleSort('productName')}
                    className="inline-flex items-center gap-1 hover:text-on-surface"
                  >
                    SKU &amp; Product {renderSortIcon('productName')}
                  </button>
                </th>
                <th scope="col" className="px-4 py-3 font-label text-label-sm uppercase text-on-surface-variant">
                  <button
                    type="button"
                    onClick={() => handleSort('segment')}
                    className="inline-flex items-center gap-1 hover:text-on-surface"
                  >
                    Segment {renderSortIcon('segment')}
                  </button>
                </th>
                <th scope="col" className="px-4 py-3 font-label text-label-sm uppercase text-on-surface-variant text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('currentStock')}
                    className="inline-flex items-center gap-1 hover:text-on-surface ml-auto"
                  >
                    On Hand {isEstStock ? '(Est.)' : ''} {renderSortIcon('currentStock')}
                  </button>
                </th>
                <th scope="col" className="px-4 py-3 font-label text-label-sm uppercase text-on-surface-variant text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('daysCover')}
                    className="inline-flex items-center gap-1 hover:text-on-surface ml-auto"
                  >
                    Days Cover {renderSortIcon('daysCover')}
                  </button>
                </th>
                <th scope="col" className="px-4 py-3 font-label text-label-sm uppercase text-on-surface-variant text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('reorderPoint')}
                    className="inline-flex items-center gap-1 hover:text-on-surface ml-auto"
                  >
                    Reorder Pt {renderSortIcon('reorderPoint')}
                  </button>
                </th>
                <th scope="col" className="px-4 py-3 font-label text-label-sm uppercase text-on-surface-variant text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('recommendedOrderQty')}
                    className="inline-flex items-center gap-1 hover:text-on-surface ml-auto"
                  >
                    Order Qty {isEstOrder ? '(Est.)' : ''} {renderSortIcon('recommendedOrderQty')}
                  </button>
                </th>
                <th scope="col" className="px-4 py-3 font-label text-label-sm uppercase text-on-surface-variant text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('poCost')}
                    className="inline-flex items-center gap-1 hover:text-on-surface ml-auto"
                  >
                    PO Cost {isEstCost || isEstOrder ? '(Est.)' : ''} {renderSortIcon('poCost')}
                  </button>
                </th>
                <th scope="col" className="px-4 py-3 font-label text-label-sm uppercase text-on-surface-variant text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('profitProtected')}
                    className="inline-flex items-center gap-1 hover:text-on-surface ml-auto"
                  >
                    Profit Prot. {renderSortIcon('profitProtected')}
                  </button>
                </th>
                <th scope="col" className="px-3 py-3 font-label text-label-sm uppercase text-on-surface-variant text-right">
                  <span className="sr-only">Inspect</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant">
              {pageRows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-10 text-center text-body-md text-on-surface-variant">
                    No SKUs match your current filter. Try clearing the search query or selecting Show All.
                  </td>
                </tr>
              ) : (
                pageRows.map((sku: ComputedSkuForecast) => {
                  const isDeferred =
                    params.budgetCapEnabled && sku.recommendedOrderQty > 0 && !sku.fundedByBudget;
                  return (
                    <tr
                      key={sku.skuId}
                      onClick={() => onInspectSku(sku.skuId)}
                      className={`hover:bg-primary-container/35 transition-colors cursor-pointer ${
                        isDeferred ? 'opacity-60' : ''
                      }`}
                    >
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="flex flex-col items-start gap-1">
                          <StatusBadge status={sku.status} />
                          {params.budgetCapEnabled && sku.recommendedOrderQty > 0 && (
                            <span
                              className={`font-mono text-[11px] ${
                                sku.fundedByBudget ? 'text-status-healthy-text' : 'text-on-surface-variant'
                              }`}
                            >
                              {sku.fundedByBudget ? `Funded · #${sku.budgetPriorityRank}` : 'Deferred (cap)'}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-body text-body-md font-semibold text-on-surface">
                          {sku.productName}
                        </div>
                        <div className="font-mono text-body-sm text-on-surface-variant">
                          {sku.skuId}
                          {sku.storeId ? ` · ${sku.storeId}` : ''} · {sku.category} · {sku.supplier}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-mono-md text-on-surface whitespace-nowrap">
                        {sku.segment}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-mono-md text-on-surface tabular-nums whitespace-nowrap">
                        {formatNumber(sku.currentStock)}
                        {sku.isEstimatedStock && (
                          <span className="text-[11px] text-status-low-text ml-1">(Est.)</span>
                        )}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-mono text-mono-md tabular-nums whitespace-nowrap ${
                          DAYS_COLOR[sku.status]
                        }`}
                      >
                        {sku.daysCover.toFixed(1)}d
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-mono-md text-on-surface tabular-nums">
                        {formatNumber(Math.round(sku.reorderPoint))}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-mono-md font-semibold text-on-surface tabular-nums whitespace-nowrap">
                        {formatNumber(sku.recommendedOrderQty)}
                        {(sku.isEstimatedStock || sku.isEstimatedDemand) && sku.recommendedOrderQty > 0 && (
                          <span className="text-[11px] font-normal text-status-low-text ml-1">(Est.)</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-mono-md text-on-surface tabular-nums whitespace-nowrap">
                        {formatINR(sku.poCost)}
                        {(sku.isEstimatedCost || sku.isEstimatedStock) && sku.poCost > 0 && (
                          <span className="text-[11px] text-status-low-text ml-1">(Est.)</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-mono-md text-status-healthy-text tabular-nums whitespace-nowrap">
                        {sku.recommendedOrderQty > 0 ? (
                          <>
                            {formatINR(sku.profitProtected)}
                            <span className="block text-[11px] text-on-surface-variant">
                              {sku.marginPct.toFixed(0)}% GM
                            </span>
                          </>
                        ) : (
                          <span className="text-on-surface-variant">—</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onInspectSku(sku.skuId);
                          }}
                          title={`Inspect ${sku.productName} forecast`}
                          aria-label={`Inspect ${sku.productName} forecast`}
                          className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors"
                        >
                          <LineChart className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Footer & Pagination */}
        <div className="bg-surface-container-low border-t border-outline-variant px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-body-sm text-on-surface-variant">
          <span>
            Showing{' '}
            <strong className="text-on-surface">
              {filteredRows.length === 0 ? 0 : pageStart + 1}–{Math.min(pageStart + pageSize, filteredRows.length)}
            </strong>{' '}
            of <strong className="text-on-surface">{filteredRows.length.toLocaleString('en-IN')}</strong> SKUs ·
            Filtered PO:{' '}
            <strong className="font-mono text-on-surface tabular-nums">
              {formatINR(filteredPoTotal)}
              {isEstCost || isEstOrder ? ' (Est.)' : ''}
            </strong>{' '}
            · Profit Protected:{' '}
            <strong className="font-mono text-status-healthy-text tabular-nums">
              {formatINR(filteredProfitTotal)}
            </strong>
          </span>

          {filteredRows.length > 50 && (
            <div className="flex items-center gap-2">
              <select
                aria-label="Rows per page"
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                className="rounded border border-outline-variant bg-surface px-2 py-1 font-mono text-[12px] text-on-surface"
              >
                {PAGE_SIZE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt} / page
                  </option>
                ))}
              </select>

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
          )}
        </div>
      </div>
    </div>
  );
});
