export type StockStatus = 'Urgent Stockout' | 'Low Stock' | 'Healthy' | 'Overstock / Dead';

export type AbcTier = 'A' | 'B' | 'C';
export type XyzTier = 'X' | 'Y' | 'Z';
export type SegmentCode = `${AbcTier}-${XyzTier}`;

export type ServiceLevel = '90%' | '95%' | '99%';

export type WorkspaceTab = 'reorder' | 'explorer' | 'deadstock' | 'intelligence' | 'powerbi';

export type CanonicalField =
  | 'date'
  | 'skuId'
  | 'productName'
  | 'category'
  | 'unitsSold'
  | 'unitCost'
  | 'sellingPrice'
  | 'currentStock'
  | 'leadTimeDays'
  | 'supplier'
  | 'promisedLeadTimeDays'
  | 'expiryDate'
  | 'storeId';

export type ColumnMapping = Partial<Record<CanonicalField, number>>;

export type ForecastMethodName = 'Trend-Seasonal' | 'Seasonal Naïve' | '7-Day Moving Avg';

export interface DailySaleRecord {
  date: string; // YYYY-MM-DD
  units: number;
}

export interface RawSkuDataset {
  skuId: string;
  productName: string;
  category: string;
  unitCost: number | null;
  sellingPrice: number | null;
  currentStock: number | null;
  leadTimeDays: number;
  promisedLeadTimeDays?: number | null;
  leadTimeSamples?: number[];
  supplier?: string;
  storeId?: string;
  expiryDate?: string | null;
  history: DailySaleRecord[]; // sorted ascending by date (empty if snapshot without Date)
  snapshotUnitsSold?: number | null; // used when Date is missing but Units_Sold is present
}

export interface DataQualityReport {
  sourceName: string;
  isSample: boolean;
  totalRows: number;
  cleanedRows: number;
  missingDatesFilled: number;
  returnRowsCount: number;
  returnUnitsTotal: number;
  skuCount: number;
  dateStart: string;
  dateEnd: string;
  historyDays: number;
  hasDate: boolean;
  hasUnitsSold: boolean;
  hasCurrentStock: boolean;
  hasUnitCost: boolean;
  hasSellingPrice: boolean;
  hasCategory: boolean;
  hasLeadTime: boolean;
  hasSupplier: boolean;
  hasExpiryDate: boolean;
  autoFilledFields: string[];
  missingEstimatedColumns: string[];
  stores?: string[];
}

export interface ScenarioParams {
  demandSurgePct: number; // -20 to +50
  leadTimeDelayDays: number; // 0 to +10
  serviceLevel: ServiceLevel;
  budgetCapEnabled: boolean;
  budgetCapAmount: number;
  defaultLeadTimeDays: number; // used when Lead_Time_Days column is missing (default 7)
}

export interface ForecastDayPoint {
  date: string;
  units: number;
  lower: number;
  upper: number;
  projectedRevenue: number;
}

export interface SkuChartSeries {
  skuId: string;
  history90d: DailySaleRecord[];
  forecast30d: ForecastDayPoint[];
}

export interface BacktestMethodMetrics {
  method: ForecastMethodName;
  wmape: number;
  mae: number;
  accuracy: number;
}

export interface BacktestSummary {
  winningMethod: ForecastMethodName;
  backtestWindowDays: number;
  backtestWindowWeeks: number;
  backtestGranularity: 'daily' | 'weekly';
  backtestHoldoutLabel: string;
  hasValidBacktest: boolean;
  sparsityPct: number;
  shortHistoryCount: number;
  trendSeasonal: BacktestMethodMetrics;
  seasonalNaive: BacktestMethodMetrics;
  movingAvg7d: BacktestMethodMetrics;
  deltaVsNaivePct: number;
  deltaVsMaPct: number;
}

export interface ComputedSkuForecast {
  skuId: string;
  productName: string;
  category: string;
  supplier: string;
  storeId?: string;
  unitCost: number;
  sellingPrice: number;
  unitMargin: number;
  marginPct: number;
  currentStock: number;
  baseLeadTimeDays: number;
  promisedLeadTimeDays: number;
  effectiveLeadTimeDays: number;
  avgDailyDemand: number;
  dailyStdDev: number;
  cv: number;
  cvBasis: 'weekly' | 'daily' | 'snapshot';
  seasonalityStrength: number; // 0 to 1
  wmape: number; // %
  mae: number; // units/day or units/week
  forecastAccuracy: number; // 100 - wmape
  selectedModel: ForecastMethodName;
  backtestGranularity: 'daily' | 'weekly';
  isShortHistory: boolean;
  modelMetrics: {
    trendSeasonal: BacktestMethodMetrics;
    seasonalNaive: BacktestMethodMetrics;
    movingAvg7d: BacktestMethodMetrics;
  };
  trendPct: number; // vs prior 30 days
  forecast30dUnits: number;
  forecast30dRevenue: number;
  prior30dRevenue: number;
  totalObservedRevenue: number;
  safetyStock: number;
  reorderPoint: number;
  daysCover: number;
  recommendedOrderQty: number;
  poCost: number;
  expectedPoMargin: number;
  profitProtected: number;
  marginPerRupee: number;
  abcTier: AbcTier;
  xyzTier: XyzTier;
  segment: SegmentCode;
  status: StockStatus;
  tiedCapital: number;
  suggestedMarkdownPct: number;
  expiryDate: string | null;
  daysToExpiry: number | null;
  expiryRiskBucket: '7d' | '14d' | '30d' | null;
  expiryAtRiskUnits: number;
  expiryAtRiskValue: number;
  isEstimatedStock: boolean;
  isEstimatedCost: boolean;
  isEstimatedPrice: boolean;
  isEstimatedDemand: boolean;
  // Budget cap allocation
  fundedByBudget: boolean;
  budgetPriorityRank: number;
}

export interface CategorySummary {
  category: string;
  forecastRevenue: number;
  forecastUnits: number;
  priorRevenue: number;
  sharePct: number;
  trendPct: number;
  tiedCapital: number;
  deadStockCount: number;
  skuCount: number;
}

export interface MatrixCellSummary {
  segment: SegmentCode;
  skuCount: number;
  poCost: number;
  urgentCount: number;
}

export interface MorningBriefingData {
  urgentCount: number;
  urgentNames: string[];
  urgentPoTotal: number;
  topCategory: CategorySummary | null;
  deadStockCount: number;
  deadStockCapital: number;
  deadStockNames: string[];
  expiringSkuCount: number;
  expiringAtRiskValue: number;
  unreliableSupplierCount: number;
}

export interface TopRevenueSkuItem {
  skuId: string;
  productName: string;
  category: string;
  forecast30dRevenue: number;
  forecast30dUnits: number;
  status: StockStatus;
}

export interface AggregateTrendPoint {
  date: string;
  units: number;
  revenue: number;
}

export interface AggregateForecastPoint {
  date: string;
  units: number;
  revenue: number;
  lowerUnits: number;
  upperUnits: number;
  lowerRevenue: number;
  upperRevenue: number;
}

export interface SupplierPerformanceItem {
  supplier: string;
  skuCount: number;
  avgPromisedLeadTime: number;
  avgActualLeadTime: number;
  delayVarianceDays: number;
  onTimePct: number;
  urgentSkuCount: number;
  recommendedBufferDays: number;
  isReliable: boolean;
  totalPoCost: number;
}

export interface ExpiryRiskItem {
  skuId: string;
  productName: string;
  category: string;
  supplier: string;
  expiryDate: string;
  daysToExpiry: number;
  bucket: '7d' | '14d' | '30d';
  currentStock: number;
  projectedSalesBeforeExpiry: number;
  atRiskUnits: number;
  atRiskValue: number;
  suggestedMarkdownPct: number;
}

export interface CategorySeasonalProfile {
  category: string;
  peakLabel: string;
  peakIndex: number;
  weekendLiftPct: number;
  seasonalityStrengthPct: number;
  forecast30dRevenue: number;
  recommendedAction: string;
}

export interface SeasonalBucketPoint {
  label: string;
  index: number;
  avgUnits: number;
}

export interface InventoryCashFlowSummary {
  healthyStockCapital: number;
  lowStockCapital: number;
  deadStockCapital: number;
  expiringStockCapital: number;
  recommendedPoOutlay: number;
  fundedPoOutlay: number;
  estimatedProfitProtected: number;
  estimatedClearanceUnlock: number;
  totalInventoryCapital: number;
}

export interface ClearanceDeadRow extends ComputedSkuForecast {
  markdownPct: number;
  discountedPrice: number;
  estClearanceUnits: number;
  estCashUnlock: number;
  estDaysToClear: number;
}

export interface ClearanceCategoryCapital {
  category: string;
  capital: number;
  pct: number;
}

export interface ClearanceSummary {
  deadRows: ClearanceDeadRow[];
  deadStockCashUnlock: number;
  nonDeadExpiryCashUnlock: number;
  totalClearanceUnlock: number;
  nonDeadExpiryCount: number;
  overlappingDeadExpiryNames: string[];
  overlappingDeadExpiryCount: number;
  categoryCapital: ClearanceCategoryCapital[];
}

export interface ForecastSnapshot {
  skus: ComputedSkuForecast[];
  deadStockSkus: ComputedSkuForecast[];
  matrix: MatrixCellSummary[];
  abcCounts: { A: number; B: number; C: number };
  xyzCounts: { X: number; Y: number; Z: number };
  categories: CategorySummary[];
  briefing: MorningBriefingData;
  backtestSummary: BacktestSummary;
  supplierPerformance: SupplierPerformanceItem[];
  expiryRiskItems: ExpiryRiskItem[];
  seasonalCategories: CategorySeasonalProfile[];
  seasonalWeeklyPattern: SeasonalBucketPoint[];
  seasonalMonthlyPattern: SeasonalBucketPoint[];
  cashFlowSummary: InventoryCashFlowSummary;
  top10RevenueSkus: TopRevenueSkuItem[];
  aggregateHistory: AggregateTrendPoint[];
  aggregateForecast: AggregateForecastPoint[];
  totalPredictedRevenue: number;
  totalPriorRevenue: number;
  revenueDeltaPct: number;
  totalRecommendedPoCost: number;
  fundedPoCost: number;
  fundedSkuCount: number;
  deferredSkuCount: number;
  skusNeedingRestock: number;
  urgentCount: number;
  lowStockCount: number;
  healthyCount: number;
  deadStockCount: number;
  overallAccuracy: number;
  naiveDeltaPct: number;
  totalTiedCapital: number;
  totalFactRows: number;
  historyDays: number;
  isTimeSeries: boolean;
  isEstimatedMode: boolean;
  missingEstimatedColumns: string[];
  hasUnitCost: boolean;
  hasSellingPrice: boolean;
  hasCurrentStock: boolean;
  hasUnitsSold: boolean;
  hasSupplier: boolean;
  hasExpiryDate: boolean;
}

export interface WorkspaceSession {
  email: string;
  workspaceName: string;
  role: string;
  isDemo: boolean;
  signedInAt: string;
}
