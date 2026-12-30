import { inspectPosCsv, parsePosCsvWithMapping, type CsvInspection } from '../lib/csvParser';
import { computeSkuChartSeries, runForecastEngine } from '../lib/forecastEngine';
import { generateSampleRetailDataset } from '../lib/sampleData';
import type {
  ColumnMapping,
  DataQualityReport,
  ForecastSnapshot,
  RawSkuDataset,
  ScenarioParams,
  SkuChartSeries,
} from '../types/inventory';

export type WorkerRequest =
  | {
      type: 'LOAD_SAMPLE';
      requestId: number;
      skuCount: number;
      params: ScenarioParams;
      selectedSkuId?: string;
      storeFilter?: string;
    }
  | {
      type: 'INSPECT_CSV';
      requestId: number;
      csvText: string;
      fileName: string;
    }
  | {
      type: 'APPLY_MAPPING';
      requestId: number;
      csvText: string;
      fileName: string;
      mapping: ColumnMapping;
      params: ScenarioParams;
      selectedSkuId?: string;
      storeFilter?: string;
    }
  | {
      type: 'RECOMPUTE';
      requestId: number;
      params: ScenarioParams;
      selectedSkuId?: string;
      storeFilter?: string;
    }
  | {
      type: 'GET_SKU_SERIES';
      requestId: number;
      skuId: string;
      params: ScenarioParams;
    }
  | {
      type: 'EXPORT_FACT_CSV';
      requestId: number;
      params: ScenarioParams;
      storeFilter?: string;
    };

export type WorkerResponse =
  | {
      type: 'DATASET_READY';
      requestId: number;
      snapshot: ForecastSnapshot;
      quality: DataQualityReport;
      selectedSeries: SkuChartSeries | null;
      inspection?: CsvInspection;
    }
  | {
      type: 'CSV_INSPECTED';
      requestId: number;
      inspection: CsvInspection;
    }
  | {
      type: 'SKU_SERIES_READY';
      requestId: number;
      series: SkuChartSeries;
    }
  | {
      type: 'FACT_CSV_READY';
      requestId: number;
      csvContent: string;
      rowCount: number;
    }
  | {
      type: 'ERROR';
      requestId: number;
      message: string;
    };

let activeDatasets: RawSkuDataset[] = [];
let activeQuality: DataQualityReport | null = null;

function getScopedDatasets(storeFilter?: string): RawSkuDataset[] {
  if (!storeFilter || storeFilter === 'ALL') return activeDatasets;
  const matched = activeDatasets.filter((d) => d.storeId === storeFilter);
  return matched.length > 0 ? matched : activeDatasets;
}

function getScopedQuality(scoped: RawSkuDataset[]): DataQualityReport {
  if (!activeQuality) {
    return {
      sourceName: 'Dataset',
      isSample: false,
      totalRows: 0,
      cleanedRows: 0,
      missingDatesFilled: 0,
      returnRowsCount: 0,
      returnUnitsTotal: 0,
      skuCount: scoped.length,
      dateStart: 'Snapshot',
      dateEnd: 'Current',
      historyDays: 0,
      hasDate: false,
      hasUnitsSold: false,
      hasCurrentStock: false,
      hasUnitCost: false,
      hasSellingPrice: false,
      hasCategory: false,
      hasLeadTime: false,
      hasSupplier: false,
      hasExpiryDate: false,
      autoFilledFields: [],
      missingEstimatedColumns: [],
    };
  }
  return {
    ...activeQuality,
    skuCount: scoped.length,
  };
}

function findSeries(
  skuId: string | undefined,
  fallbackSkuId: string | undefined,
  params: ScenarioParams,
  datasetsToSearch: RawSkuDataset[] = activeDatasets
): SkuChartSeries | null {
  if (datasetsToSearch.length === 0) return null;
  const target =
    (skuId ? datasetsToSearch.find((d) => d.skuId === skuId) : undefined) ??
    (fallbackSkuId ? datasetsToSearch.find((d) => d.skuId === fallbackSkuId) : undefined) ??
    datasetsToSearch[0];
  if (!target) return null;
  return computeSkuChartSeries(target, params, activeQuality ?? undefined);
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;
  try {
    switch (msg.type) {
      case 'LOAD_SAMPLE': {
        const sample = generateSampleRetailDataset(msg.skuCount);
        activeDatasets = sample.datasets;
        activeQuality = sample.quality;
        const scoped = getScopedDatasets(msg.storeFilter);
        const scopedQuality = getScopedQuality(scoped);
        const snapshot = runForecastEngine(scoped, msg.params, scopedQuality);
        const fallbackId = snapshot.skus[0]?.skuId;
        const selectedSeries = findSeries(msg.selectedSkuId, fallbackId, msg.params, scoped);
        const res: WorkerResponse = {
          type: 'DATASET_READY',
          requestId: msg.requestId,
          snapshot,
          quality: scopedQuality,
          selectedSeries,
        };
        self.postMessage(res);
        break;
      }

      case 'INSPECT_CSV': {
        const inspection = inspectPosCsv(msg.csvText, msg.fileName);
        const res: WorkerResponse = {
          type: 'CSV_INSPECTED',
          requestId: msg.requestId,
          inspection,
        };
        self.postMessage(res);
        break;
      }

      case 'APPLY_MAPPING': {
        const parsed = parsePosCsvWithMapping(
          msg.csvText,
          msg.fileName,
          msg.mapping,
          msg.params.defaultLeadTimeDays
        );
        activeDatasets = parsed.datasets;
        activeQuality = parsed.quality;
        const scoped = getScopedDatasets(msg.storeFilter);
        const scopedQuality = getScopedQuality(scoped);
        const snapshot = runForecastEngine(scoped, msg.params, scopedQuality);
        const fallbackId = snapshot.skus[0]?.skuId;
        const selectedSeries = findSeries(msg.selectedSkuId, fallbackId, msg.params, scoped);
        const res: WorkerResponse = {
          type: 'DATASET_READY',
          requestId: msg.requestId,
          snapshot,
          quality: scopedQuality,
          selectedSeries,
        };
        self.postMessage(res);
        break;
      }

      case 'RECOMPUTE': {
        if (activeDatasets.length === 0) {
          const sample = generateSampleRetailDataset(25);
          activeDatasets = sample.datasets;
          activeQuality = sample.quality;
        }
        const scoped = getScopedDatasets(msg.storeFilter);
        const scopedQuality = getScopedQuality(scoped);
        const snapshot = runForecastEngine(scoped, msg.params, scopedQuality);
        const fallbackId = snapshot.skus[0]?.skuId;
        const selectedSeries = findSeries(msg.selectedSkuId, fallbackId, msg.params, scoped);
        const res: WorkerResponse = {
          type: 'DATASET_READY',
          requestId: msg.requestId,
          snapshot,
          quality: scopedQuality,
          selectedSeries,
        };
        self.postMessage(res);
        break;
      }

      case 'GET_SKU_SERIES': {
        const series = findSeries(msg.skuId, undefined, msg.params) ?? {
          skuId: msg.skuId,
          history90d: [],
          forecast30d: [],
        };
        const res: WorkerResponse = {
          type: 'SKU_SERIES_READY',
          requestId: msg.requestId,
          series,
        };
        self.postMessage(res);
        break;
      }

      case 'EXPORT_FACT_CSV': {
        const lines: string[] = [
          'Date,SKU_ID,Category,Record_Type,Actual_Units,Forecast_Units,Lower_CI,Upper_CI,Projected_Revenue_INR',
        ];
        const escapeCell = (val: string | number) => {
          const str = String(val);
          return str.includes(',') || str.includes('"') ? `"${str.replace(/"/g, '""')}"` : str;
        };
        const scopedExport = getScopedDatasets(msg.storeFilter);
        for (const sku of scopedExport) {
          const price =
            sku.sellingPrice ?? (sku.unitCost !== null ? Math.round(sku.unitCost * 1.4) : 175);
          const catEsc = escapeCell(sku.category);
          const idEsc = escapeCell(sku.skuId);
          for (const h of sku.history) {
            lines.push(
              `${h.date},${idEsc},${catEsc},Actual,${h.units},,,,${Math.round(h.units * price)}`
            );
          }
          const series = computeSkuChartSeries(sku, msg.params, activeQuality ?? undefined);
          for (const f of series.forecast30d) {
            lines.push(
              `${f.date},${idEsc},${catEsc},Forecast,,${f.units},${f.lower},${f.upper},${f.projectedRevenue}`
            );
          }
        }
        const res: WorkerResponse = {
          type: 'FACT_CSV_READY',
          requestId: msg.requestId,
          csvContent: lines.join('\n'),
          rowCount: lines.length - 1,
        };
        self.postMessage(res);
        break;
      }
    }
  } catch (err) {
    const res: WorkerResponse = {
      type: 'ERROR',
      requestId: msg.requestId,
      message: err instanceof Error ? err.message : 'Worker processing error.',
    };
    self.postMessage(res);
  }
};
