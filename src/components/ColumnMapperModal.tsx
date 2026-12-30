import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, ArrowLeft, CheckCircle2, Columns3, X } from 'lucide-react';
import { hasMinimumRequiredMapping, type CsvInspection } from '../lib/csvParser';
import type { CanonicalField, ColumnMapping } from '../types/inventory';

interface ColumnMapperModalProps {
  inspection: CsvInspection;
  initialMapping?: ColumnMapping;
  onApply: (mapping: ColumnMapping) => void;
  onCancel: () => void;
}

interface FieldMeta {
  key: CanonicalField;
  label: string;
  hint: string;
}

const CANONICAL_FIELDS: FieldMeta[] = [
  {
    key: 'skuId',
    label: 'SKU_ID',
    hint: 'Identifier · Auto-derived from Product_Name if skipped',
  },
  {
    key: 'productName',
    label: 'Product_Name',
    hint: 'Identifier · Falls back to SKU_ID if skipped',
  },
  {
    key: 'unitsSold',
    label: 'Units_Sold',
    hint: 'Demand quantity · Negatives flagged as returns',
  },
  {
    key: 'currentStock',
    label: 'Current_Stock',
    hint: 'On-hand inventory · Estimated 10d cycle stock if skipped',
  },
  {
    key: 'date',
    label: 'Date',
    hint: 'Optional · Treated as current snapshot if skipped',
  },
  {
    key: 'category',
    label: 'Category',
    hint: 'Optional · Defaults to "Uncategorized" if skipped',
  },
  {
    key: 'unitCost',
    label: 'Unit_Cost',
    hint: 'Optional · Estimated from price or baseline ₹120 if skipped',
  },
  {
    key: 'sellingPrice',
    label: 'Selling_Price',
    hint: 'Optional · Estimated from cost or baseline ₹175 if skipped',
  },
  {
    key: 'leadTimeDays',
    label: 'Lead_Time_Days',
    hint: 'Optional · Defaults to 7 days (editable) if skipped',
  },
  {
    key: 'supplier',
    label: 'Supplier',
    hint: 'Optional · Enables Supplier Performance & buffer tracking',
  },
  {
    key: 'promisedLeadTimeDays',
    label: 'Promised_Lead_Time_Days',
    hint: 'Optional · Compares vendor SLA vs. actual lead time',
  },
  {
    key: 'expiryDate',
    label: 'Expiry_Date',
    hint: 'Optional · Enables 7/14/30d perishable expiry risk flags',
  },
  {
    key: 'storeId',
    label: 'Store_ID',
    hint: 'Optional · Enables Store/Branch selector filtering (S001–S005)',
  },
];

export function ColumnMapperModal({
  inspection,
  initialMapping,
  onApply,
  onCancel,
}: ColumnMapperModalProps) {
  const [mapping, setMapping] = useState<ColumnMapping>(() => ({
    ...(initialMapping ?? inspection.autoMapping),
  }));

  const isValid = useMemo(() => hasMinimumRequiredMapping(mapping), [mapping]);
  const hasIdentifier = mapping.skuId !== undefined || mapping.productName !== undefined;
  const hasMetric = mapping.unitsSold !== undefined || mapping.currentStock !== undefined;

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [onCancel]);

  const getSamplePreview = (colIdx: number | undefined): string => {
    if (colIdx === undefined) return '—';
    const values = inspection.sampleRows
      .map((row) => (row[colIdx] ?? '').trim())
      .filter((v) => v.length > 0)
      .slice(0, 2);
    return values.length > 0 ? values.join(', ') : 'Empty sample';
  };

  const handleSelectChange = (field: CanonicalField, value: string) => {
    setMapping((prev) => {
      const next = { ...prev };
      if (value === '') {
        delete next[field];
      } else {
        next[field] = Number(value);
      }
      return next;
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="column-mapper-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
      className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-[1px] flex items-center justify-center p-4"
    >
      <div className="bg-surface border border-outline-variant rounded-xl w-full max-w-3xl max-h-[90vh] flex flex-col shadow-xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-outline-variant flex items-start justify-between gap-3 bg-surface">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-surface-container text-on-surface flex items-center justify-center shrink-0 mt-0.5">
              <Columns3 className="w-[18px] h-[18px]" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="column-mapper-title" className="font-headline text-headline-md text-on-surface">
                Map CSV Columns
              </h2>
              <p className="font-body text-body-sm text-on-surface-variant truncate">
                {inspection.fileName} · {inspection.totalDataRows.toLocaleString('en-IN')} rows ·{' '}
                {inspection.rawHeaders.length} columns detected
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container font-label text-[12px] transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Back to Dashboard</span>
            </button>
            <button
              type="button"
              onClick={onCancel}
              aria-label="Close Column Mapper"
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Requirement Status Banner */}
        <div
          className={`px-5 py-2.5 border-b border-outline-variant text-body-sm flex flex-wrap items-center justify-between gap-2 ${
            isValid
              ? 'bg-status-healthy-bg text-status-healthy-text'
              : 'bg-status-low-bg text-status-low-text'
          }`}
        >
          <div className="flex items-center gap-2">
            {isValid ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
            <span>
              {isValid
                ? 'Minimum fields mapped. Missing optional columns will be auto-filled safely.'
                : 'Map at least one identifier (SKU_ID or Product_Name) and either Units_Sold or Current_Stock.'}
            </span>
          </div>
          <div className="font-mono text-[11px] flex items-center gap-3">
            <span>Identifier: {hasIdentifier ? 'OK' : 'Needed'}</span>
            <span>Qty / Stock: {hasMetric ? 'OK' : 'Needed'}</span>
          </div>
        </div>

        {/* Mapping Table */}
        <div className="flex-1 overflow-y-auto p-5">
          <div className="border border-outline-variant rounded-md overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead className="bg-surface-container-low border-b border-outline-variant">
                <tr>
                  <th className="px-3 py-2.5 font-label text-label-sm uppercase text-on-surface-variant">
                    StockPulse Field
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm uppercase text-on-surface-variant">
                    Your CSV Column
                  </th>
                  <th className="px-3 py-2.5 font-label text-label-sm uppercase text-on-surface-variant hidden sm:table-cell">
                    Sample Values
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant">
                {CANONICAL_FIELDS.map((field) => {
                  const selectedIdx = mapping[field.key];
                  return (
                    <tr key={field.key} className="hover:bg-surface-container-low/60">
                      <td className="px-3 py-2.5 align-top">
                        <div className="font-mono text-mono-md text-on-surface">{field.label}</div>
                        <div className="font-body text-[11px] text-on-surface-variant mt-0.5">
                          {field.hint}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 align-middle">
                        <select
                          aria-label={`Map column for ${field.label}`}
                          value={selectedIdx !== undefined ? String(selectedIdx) : ''}
                          onChange={(e) => handleSelectChange(field.key, e.target.value)}
                          className="w-full rounded-lg border border-outline-variant bg-surface px-2.5 py-1.5 font-body text-body-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                        >
                          <option value="">None / Skip</option>
                          {inspection.rawHeaders.map((header, idx) => (
                            <option key={`${header}-${idx}`} value={String(idx)}>
                              {header || `Column ${idx + 1}`}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-3 py-2.5 align-middle font-mono text-[11px] text-on-surface-variant hidden sm:table-cell max-w-[200px] truncate">
                        {getSamplePreview(selectedIdx)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-outline-variant bg-surface-container-low flex flex-wrap items-center justify-between gap-3">
          <span className="font-body text-body-sm text-on-surface-variant">
            Missing Date runs snapshot mode · Missing Lead Time defaults to 7d
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2 rounded-lg border border-outline-variant bg-surface text-on-surface font-label text-label-lg hover:bg-surface-container transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!isValid}
              onClick={() => onApply(mapping)}
              className="px-4 py-2 rounded-lg bg-primary text-on-primary font-label text-label-lg hover:opacity-90 transition-opacity disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Apply Mapping
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
