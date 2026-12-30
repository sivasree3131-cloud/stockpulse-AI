import { memo } from 'react';
import { ArrowLeft, Columns3, Database, Download, RotateCcw, SlidersHorizontal, Upload, X } from 'lucide-react';
import { formatINR } from '../lib/formatters';
import type { DataQualityReport, ForecastSnapshot, ScenarioParams, ServiceLevel } from '../types/inventory';

interface ScenarioSidebarProps {
  params: ScenarioParams;
  snapshot: ForecastSnapshot;
  quality: DataQualityReport;
  canRemapColumns: boolean;
  onChange: (next: ScenarioParams) => void;
  onReset: () => void;
  onClose: () => void;
  onLoadSample25: () => void;
  onLoad10kSample: () => void;
  onTriggerUploadCsv: () => void;
  onRemapColumns: () => void;
  onDownloadTemplate: () => void;
}

const SERVICE_LEVELS: ServiceLevel[] = ['90%', '95%', '99%'];

export const ScenarioSidebar = memo(function ScenarioSidebar({
  params,
  snapshot,
  quality,
  canRemapColumns,
  onChange,
  onReset,
  onClose,
  onLoadSample25,
  onLoad10kSample,
  onTriggerUploadCsv,
  onRemapColumns,
  onDownloadTemplate,
}: ScenarioSidebarProps) {
  const isModified =
    params.demandSurgePct !== 0 ||
    params.leadTimeDelayDays !== 0 ||
    params.serviceLevel !== '95%' ||
    params.budgetCapEnabled ||
    params.defaultLeadTimeDays !== 7;

  const fundedCost = snapshot.fundedPoCost;
  const budgetUtilizationPct =
    params.budgetCapEnabled && params.budgetCapAmount > 0
      ? Math.min(100, (fundedCost / params.budgetCapAmount) * 100)
      : 0;

  return (
    <aside
      aria-label="What-If Simulator & Dataset Controls"
      className="w-[310px] max-w-[88vw] h-full bg-surface border-r border-outline-variant p-4 flex flex-col gap-4 overflow-y-auto"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-outline-variant">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
          <div>
            <h2 className="font-headline text-title-md text-on-surface leading-tight">
              Simulator &amp; Data
            </h2>
            <p className="font-body text-[11px] text-on-surface-variant">
              Live scenario &amp; CSV controls
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {isModified && (
            <button
              type="button"
              onClick={onReset}
              title="Reset simulator to baseline"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-outline-variant bg-surface-container-low text-on-surface-variant hover:text-on-surface hover:bg-surface-container font-label text-[11px] transition-colors"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              Reset
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Simulator & Dataset Drawer"
            className="inline-flex items-center justify-center w-7 h-7 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <button
        type="button"
        onClick={onClose}
        className="-mt-2 inline-flex items-center gap-1.5 self-start font-label text-[12px] text-primary hover:underline underline-offset-2"
      >
        <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Back to Dashboard</span>
      </button>

      {/* Active Dataset & Upload CSV Controls */}
      <div className="bg-surface-container-low border border-outline-variant rounded-xl p-3.5 flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-label text-[12px] font-semibold text-on-surface">Active Dataset</span>
          <span className="font-mono text-[11px] text-primary font-medium tabular-nums">
            {quality.skuCount.toLocaleString('en-IN')} SKUs
          </span>
        </div>
        <div>
          <p className="font-body text-body-sm font-medium text-on-surface truncate" title={quality.sourceName}>
            {quality.sourceName}
          </p>
          <p className="font-mono text-[11px] text-on-surface-variant tabular-nums mt-0.5">
            {quality.hasDate ? `${quality.dateStart} → ${quality.dateEnd}` : 'Inventory Snapshot (No Date)'}
          </p>
        </div>

        {quality.missingDatesFilled > 0 && (
          <p className="text-[11px] text-status-low-text">
            {quality.missingDatesFilled.toLocaleString('en-IN')} missing dates auto-filled
          </p>
        )}
        {quality.returnRowsCount > 0 && (
          <p className="text-[11px] text-status-low-text">
            {quality.returnRowsCount} return {quality.returnRowsCount === 1 ? 'row' : 'rows'} separated (
            {quality.returnUnitsTotal} units)
          </p>
        )}
        {quality.autoFilledFields.length > 0 && (
          <p className="text-[11px] text-on-surface-variant">
            Auto-handled: {quality.autoFilledFields.join(' · ')}
          </p>
        )}

        <div className="grid grid-cols-1 gap-1.5 pt-1">
          <button
            type="button"
            onClick={onTriggerUploadCsv}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-primary text-on-primary font-label text-[12px] font-semibold hover:opacity-95 transition-opacity"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Upload Stock / POS CSV</span>
          </button>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={onLoadSample25}
              className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border border-outline-variant bg-surface text-on-surface font-label text-[11px] hover:bg-surface-container transition-colors whitespace-nowrap"
            >
              <Database className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>25-SKU Sample</span>
            </button>
            <button
              type="button"
              onClick={onLoad10kSample}
              className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg border border-outline-variant bg-surface text-on-surface font-label text-[11px] hover:bg-surface-container transition-colors whitespace-nowrap"
            >
              <Database className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>10K Preview</span>
            </button>
          </div>

          {canRemapColumns && (
            <button
              type="button"
              onClick={onRemapColumns}
              className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-outline-variant bg-surface text-on-surface font-label text-[12px] hover:bg-surface-container transition-colors"
            >
              <Columns3 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Remap CSV Columns</span>
            </button>
          )}
          <button
            type="button"
            onClick={onDownloadTemplate}
            className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-outline-variant bg-surface text-on-surface font-label text-[12px] hover:bg-surface-container transition-colors"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Sample CSV Template</span>
          </button>
        </div>
      </div>

      {/* Demand Surge Slider */}
      <div className="bg-surface-container-low border border-outline-variant rounded-xl p-3.5 flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="surge-slider" className="font-label text-[12px] font-semibold text-on-surface">
            Demand Surge
          </label>
          <span className="font-mono text-mono-md text-primary tabular-nums font-semibold">
            {params.demandSurgePct >= 0 ? `+${params.demandSurgePct}%` : `${params.demandSurgePct}%`}
          </span>
        </div>
        <input
          id="surge-slider"
          type="range"
          min={-20}
          max={50}
          step={5}
          value={params.demandSurgePct}
          onChange={(e) => onChange({ ...params, demandSurgePct: Number(e.target.value) })}
          className="w-full"
        />
        <div className="flex justify-between font-body text-[11px] text-on-surface-variant">
          <span>-20%</span>
          <span>Diwali / Weekend</span>
          <span>+50%</span>
        </div>
      </div>

      {/* Lead-Time Delay Slider */}
      <div className="bg-surface-container-low border border-outline-variant rounded-xl p-3.5 flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="delay-slider" className="font-label text-[12px] font-semibold text-on-surface">
            Lead-Time Delay
          </label>
          <span className="font-mono text-mono-md text-on-surface tabular-nums font-semibold">
            +{params.leadTimeDelayDays} days
          </span>
        </div>
        <input
          id="delay-slider"
          type="range"
          min={0}
          max={10}
          step={1}
          value={params.leadTimeDelayDays}
          onChange={(e) => onChange({ ...params, leadTimeDelayDays: Number(e.target.value) })}
          className="w-full"
        />
        <div className="flex justify-between font-body text-[11px] text-on-surface-variant">
          <span>+0d</span>
          <span>Supplier buffer</span>
          <span>+10d</span>
        </div>

        {!quality.hasLeadTime && (
          <div className="pt-2 mt-1 border-t border-outline-variant flex items-center justify-between gap-2">
            <label htmlFor="default-lt-input" className="font-body text-body-sm text-on-surface-variant">
              Default Lead Time (d)
            </label>
            <input
              id="default-lt-input"
              type="number"
              min={1}
              max={60}
              value={params.defaultLeadTimeDays}
              onChange={(e) =>
                onChange({
                  ...params,
                  defaultLeadTimeDays: Math.max(1, Math.min(60, Number(e.target.value) || 7)),
                })
              }
              className="w-16 rounded-md border border-outline-variant bg-surface px-2 py-1 font-mono text-body-sm text-on-surface text-right tabular-nums"
            />
          </div>
        )}
      </div>

      {/* Service Level Segmented Control */}
      <div className="bg-surface-container-low border border-outline-variant rounded-xl p-3.5 flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="font-label text-[12px] font-semibold text-on-surface">
            Service Level (Z-Score)
          </span>
          <span className="font-mono text-[11px] text-on-surface-variant tabular-nums">
            {params.serviceLevel === '90%' ? 'Z=1.28' : params.serviceLevel === '95%' ? 'Z=1.65' : 'Z=2.33'}
          </span>
        </div>
        <div className="grid grid-cols-3 gap-1 bg-surface-container p-1 rounded-lg border border-outline-variant">
          {SERVICE_LEVELS.map((sl) => {
            const active = params.serviceLevel === sl;
            return (
              <button
                key={sl}
                type="button"
                aria-pressed={active}
                onClick={() => onChange({ ...params, serviceLevel: sl })}
                className={`py-1.5 rounded-md font-mono text-body-sm transition-colors ${
                  active
                    ? 'bg-surface text-primary border border-outline-variant font-semibold shadow-2xs'
                    : 'text-on-surface-variant hover:text-on-surface border border-transparent'
                }`}
              >
                {sl}
              </button>
            );
          })}
        </div>
      </div>

      {/* Restocking Budget Cap */}
      <div className="bg-surface-container-low border border-outline-variant rounded-xl p-3.5 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="budget-toggle" className="font-label text-[12px] font-semibold text-on-surface">
            Restocking Budget Cap
          </label>
          <input
            id="budget-toggle"
            type="checkbox"
            checked={params.budgetCapEnabled}
            onChange={(e) => onChange({ ...params, budgetCapEnabled: e.target.checked })}
            className="w-4 h-4 rounded border-outline text-primary accent-primary focus:ring-primary"
          />
        </div>
        <div>
          <label htmlFor="budget-input" className="font-body text-[11px] text-on-surface-variant block mb-1">
            Available Cash (₹)
          </label>
          <input
            id="budget-input"
            type="number"
            min={0}
            step={5000}
            value={params.budgetCapAmount}
            disabled={!params.budgetCapEnabled}
            onChange={(e) =>
              onChange({ ...params, budgetCapAmount: Math.max(0, Number(e.target.value) || 0) })
            }
            className="w-full rounded-lg border border-outline-variant bg-surface px-3 py-1.5 font-mono text-mono-md text-on-surface disabled:opacity-50 tabular-nums focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
          />
        </div>

        {params.budgetCapEnabled ? (
          <div className="flex flex-col gap-1.5 pt-1 border-t border-outline-variant">
            <div className="flex items-center justify-between text-body-sm">
              <span className="text-on-surface-variant">Allocated</span>
              <span className="font-mono text-on-surface tabular-nums">
                {formatINR(fundedCost)} / {formatINR(params.budgetCapAmount)}
              </span>
            </div>
            <div className="w-full h-1.5 bg-surface-container-high rounded-full overflow-hidden">
              <div
                className="h-full bg-primary transition-all duration-150 rounded-full"
                style={{ width: `${budgetUtilizationPct}%` }}
              />
            </div>
            <p className="font-body text-[11px] text-on-surface-variant">
              Funding <strong className="text-on-surface">{snapshot.fundedSkuCount}</strong> priority SKUs ·{' '}
              <strong className="text-on-surface">{snapshot.deferredSkuCount}</strong> deferred
            </p>
            <p className="font-body text-[11px] text-status-healthy-text">
              Profit Protected:{' '}
              <strong className="font-mono tabular-nums">
                {formatINR(snapshot.cashFlowSummary.estimatedProfitProtected)}
              </strong>
            </p>
          </div>
        ) : (
          <p className="font-body text-[11px] text-on-surface-variant">
            Ranks highest gross-margin × velocity SKUs per PO rupee within your cash cap.
          </p>
        )}
      </div>
    </aside>
  );
});
