import type {
  AbcTier,
  AggregateForecastPoint,
  AggregateTrendPoint,
  BacktestMethodMetrics,
  BacktestSummary,
  CategorySeasonalProfile,
  CategorySummary,
  ClearanceCategoryCapital,
  ClearanceDeadRow,
  ClearanceSummary,
  ComputedSkuForecast,
  DailySaleRecord,
  DataQualityReport,
  ExpiryRiskItem,
  ForecastDayPoint,
  ForecastMethodName,
  ForecastSnapshot,
  InventoryCashFlowSummary,
  MatrixCellSummary,
  RawSkuDataset,
  ScenarioParams,
  SeasonalBucketPoint,
  SegmentCode,
  ServiceLevel,
  SkuChartSeries,
  StockStatus,
  SupplierPerformanceItem,
  TopRevenueSkuItem,
  XyzTier,
} from '../types/inventory';

const Z_SCORES: Record<ServiceLevel, number> = {
  '90%': 1.282,
  '95%': 1.645,
  '99%': 2.326,
};

const ALL_SEGMENTS: SegmentCode[] = ['A-X', 'A-Y', 'A-Z', 'B-X', 'B-Y', 'B-Z', 'C-X', 'C-Y', 'C-Z'];
const DOW_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function diffDaysIso(targetIso: string, refIso: string): number {
  const t = Date.parse(`${targetIso}T00:00:00Z`);
  const r = Date.parse(`${refIso}T00:00:00Z`);
  if (!Number.isFinite(t) || !Number.isFinite(r)) return 999;
  return Math.round((t - r) / 86_400_000);
}

function getDayOfWeek(isoDate: string): number {
  return new Date(`${isoDate}T00:00:00Z`).getUTCDay();
}

function getMonthIndex(isoDate: string): number {
  const m = Number(isoDate.slice(5, 7));
  return m >= 1 && m <= 12 ? m - 1 : 0;
}

function computeMean(values: number[]): number {
  if (values.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < values.length; i++) sum += values[i];
  return sum / values.length;
}

function computeStdDev(values: number[], mean: number): number {
  if (values.length <= 1) return 0;
  let variance = 0;
  for (let i = 0; i < values.length; i++) {
    const diff = values[i] - mean;
    variance += diff * diff;
  }
  return Math.sqrt(variance / (values.length - 1));
}

function computeDowMultipliers(
  units: number[],
  dowCache: number[],
  endIdx: number
): { multipliers: number[]; strength: number } {
  const start = Math.max(0, endIdx - 120);
  const len = endIdx - start;
  if (len <= 0) return { multipliers: [1, 1, 1, 1, 1, 1, 1], strength: 0 };

  let total = 0;
  const sums = [0, 0, 0, 0, 0, 0, 0];
  const counts = [0, 0, 0, 0, 0, 0, 0];
  for (let i = start; i < endIdx; i++) {
    const u = units[i];
    const dow = dowCache[i];
    total += u;
    sums[dow] += u;
    counts[dow] += 1;
  }
  const overallMean = Math.max(0.01, total / len);
  const multipliers = new Array(7);
  for (let d = 0; d < 7; d++) {
    if (counts[d] === 0) {
      multipliers[d] = 1;
    } else {
      const raw = sums[d] / counts[d] / overallMean;
      multipliers[d] = 0.72 * raw + 0.28;
    }
  }
  const deviation = computeStdDev(multipliers, 1);
  return {
    multipliers,
    strength: Math.min(1, Math.max(0, deviation * 4)),
  };
}

function computeSlopeAndLevel(units: number[], endIdx: number): { level: number; slope: number } {
  if (endIdx <= 0) return { level: 0, slope: 0 };
  if (endIdx < 14) {
    let sum = 0;
    for (let i = 0; i < endIdx; i++) sum += units[i];
    return { level: sum / endIdx, slope: 0 };
  }
  const start = Math.max(0, endIdx - 90);
  const n = endIdx - start;
  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;
  for (let i = 0; i < n; i++) {
    const y = units[start + i];
    sumX += i;
    sumY += y;
    sumXY += i * y;
    sumXX += i * i;
  }
  const denom = n * sumXX - sumX * sumX;
  const rawSlope = denom !== 0 ? (n * sumXY - sumX * sumY) / denom : 0;
  const meanY = sumY / n;

  const recentStart = Math.max(0, endIdx - 28);
  let recentSum = 0;
  for (let i = recentStart; i < endIdx; i++) recentSum += units[i];
  const recentAvg = recentSum / Math.max(1, endIdx - recentStart);

  const blendedLevel = 0.65 * recentAvg + 0.35 * meanY;
  const maxDailySlope = Math.max(0.05, blendedLevel * 0.008);
  const clampedSlope = Math.max(-maxDailySlope, Math.min(maxDailySlope, rawSlope));
  return { level: blendedLevel, slope: clampedSlope };
}

/**
 * Calibrated CV on weekly non-zero buckets (or non-zero days if < 14 days)
 * to eliminate false Z-tier noise caused by occasional zero-sale days.
 */
function computeCalibratedCv(units: number[]): { cv: number; basis: 'weekly' | 'daily' | 'snapshot' } {
  if (units.length === 0) return { cv: 0.25, basis: 'snapshot' };
  if (units.length >= 14) {
    const recentStart = Math.max(0, units.length - 84); // up to 12 full weeks
    const weekSums: number[] = [];
    for (let i = recentStart; i < units.length; i += 7) {
      const end = Math.min(units.length, i + 7);
      if (end - i < 5) continue; // ignore partial tail shorter than 5 days
      let wSum = 0;
      for (let j = i; j < end; j++) wSum += units[j];
      if (wSum > 0) weekSums.push(wSum);
    }
    if (weekSums.length >= 2) {
      const mean = Math.max(0.1, computeMean(weekSums));
      const std = computeStdDev(weekSums, mean);
      return { cv: std / mean, basis: 'weekly' };
    }
  }

  const nonZero: number[] = [];
  for (let i = 0; i < units.length; i++) {
    if (units[i] > 0) nonZero.push(units[i]);
  }
  if (nonZero.length >= 2) {
    const mean = Math.max(0.1, computeMean(nonZero));
    const std = computeStdDev(nonZero, mean);
    return { cv: std / mean, basis: 'daily' };
  }

  return { cv: 0.25, basis: 'daily' };
}

function computeWeeklyBucketsBacktest(
  units: number[],
  forceWeeklyMode: boolean
): {
  selectedModel: ForecastMethodName;
  granularity: 'daily' | 'weekly';
  isShortHistory: boolean;
  valDays: number;
  valWeeks: number;
  actualSum: number;
  expectedHoldoutUnits: number;
  absErrTS: number;
  absErrNaive: number;
  absErrMA7: number;
  actWeekly: number[];
  predWeeklyTS: number[];
  predWeeklyNaive: number[];
  predWeeklyMA7: number[];
  trendSeasonal: BacktestMethodMetrics;
  seasonalNaive: BacktestMethodMetrics;
  movingAvg7d: BacktestMethodMetrics;
} | null {
  const n = units.length;
  if (n < 28) return null;

  let zeros = 0;
  for (let i = 0; i < n; i++) {
    if (units[i] === 0) zeros++;
  }
  const skuSparsity = zeros / n;
  if (!forceWeeklyMode && skuSparsity <= 0.6) return null;

  const numWeeks = Math.floor(n / 7);
  if (numWeeks < 4) return null;

  const valWeeks = numWeeks >= 12 ? 4 : numWeeks >= 6 ? 2 : 1;
  const splitW = numWeeks - valWeeks;
  const offset = n - numWeeks * 7;

  const weeks = new Array<number>(numWeeks);
  for (let w = 0; w < numWeeks; w++) {
    let sum = 0;
    const base = offset + w * 7;
    for (let j = 0; j < 7; j++) sum += units[base + j];
    weeks[w] = sum;
  }

  let trainSum = 0;
  for (let w = 0; w < splitW; w++) trainSum += weeks[w];
  const trainMeanW = trainSum / Math.max(1, splitW);

  const rec8Len = Math.min(8, splitW);
  let rec8Sum = 0;
  for (let w = splitW - rec8Len; w < splitW; w++) rec8Sum += weeks[w];
  const rec8MeanW = rec8Sum / Math.max(1, rec8Len);

  const rec4Len = Math.min(4, splitW);
  let rec4Sum = 0;
  for (let w = splitW - rec4Len; w < splitW; w++) rec4Sum += weeks[w];
  const rec4MeanW = rec4Sum / Math.max(1, rec4Len);

  // Damped weekly OLS slope over trailing 16 training weeks
  let slopeW = 0;
  const slopeWin = Math.min(16, splitW);
  if (slopeWin >= 4) {
    const startW = splitW - slopeWin;
    let sX = 0;
    let sY = 0;
    let sXY = 0;
    let sXX = 0;
    for (let i = 0; i < slopeWin; i++) {
      const y = weeks[startW + i];
      sX += i;
      sY += y;
      sXY += i * y;
      sXX += i * i;
    }
    const denom = slopeWin * sXX - sX * sX;
    const rawSlope = denom !== 0 ? (slopeWin * sXY - sX * sY) / denom : 0;
    const maxSlopeW = Math.max(0.02, rec8MeanW * 0.018);
    slopeW = Math.max(-maxSlopeW, Math.min(maxSlopeW, rawSlope));
  }

  // Mild 4-week payday/cycle multiplier if >= 8 training weeks exist
  const cycleMult = [1, 1, 1, 1];
  if (splitW >= 8 && trainMeanW > 0.05) {
    const cSums = [0, 0, 0, 0];
    const cCnts = [0, 0, 0, 0];
    for (let w = 0; w < splitW; w++) {
      cSums[w % 4] += weeks[w];
      cCnts[w % 4] += 1;
    }
    for (let k = 0; k < 4; k++) {
      if (cCnts[k] > 0) {
        const ratio = cSums[k] / cCnts[k] / trainMeanW;
        cycleMult[k] = Math.max(0.82, Math.min(1.22, 0.78 + 0.22 * ratio));
      }
    }
  }

  const baseLevelW = 0.55 * rec8MeanW + 0.45 * trainMeanW;

  const actWeekly = new Array<number>(valWeeks);
  const predWeeklyTS = new Array<number>(valWeeks);
  const predWeeklyNaive = new Array<number>(valWeeks);
  const predWeeklyMA7 = new Array<number>(valWeeks);

  let actualSum = 0;
  let zeroWeeks = 0;
  let absErrTS = 0;
  let absErrNaive = 0;
  let absErrMA7 = 0;

  for (let i = 0; i < valWeeks; i++) {
    const wi = splitW + i;
    const actual = weeks[wi];
    const predTS = Math.max(0.01, (baseLevelW + slopeW * (i + 1)) * cycleMult[wi % 4]);
    const predNaive = wi >= 4 ? weeks[wi - 4] : wi >= 1 ? weeks[wi - 1] : trainMeanW;
    const predMA7 = wi >= 1 ? weeks[wi - 1] : rec4MeanW;

    actWeekly[i] = actual;
    predWeeklyTS[i] = predTS;
    predWeeklyNaive[i] = predNaive;
    predWeeklyMA7[i] = predMA7;

    actualSum += actual;
    if (actual === 0) zeroWeeks++;
    absErrTS += Math.abs(actual - predTS);
    absErrNaive += Math.abs(actual - predNaive);
    absErrMA7 += Math.abs(actual - predMA7);
  }

  const expectedHoldoutUnits = valWeeks * Math.max(0.05, trainMeanW);
  const safeDenom = Math.max(actualSum, expectedHoldoutUnits, 2);
  const intermittentWeeks = zeroWeeks / Math.max(1, valWeeks) > 0.5;

  const evalSkuError = (preds: number[], rawErr: number): number => {
    if (!intermittentWeeks || valWeeks < 2) return rawErr;
    // Smooth 2-week blocks + 4-week horizon total for ultra-intermittent weekly series
    let pairErr = 0;
    let predSum = 0;
    for (let i = 0; i < valWeeks; i += 2) {
      const hasSecond = i + 1 < valWeeks;
      const aBlk = actWeekly[i] + (hasSecond ? actWeekly[i + 1] : 0);
      const pBlk = preds[i] + (hasSecond ? preds[i + 1] : 0);
      pairErr += Math.abs(aBlk - pBlk);
    }
    for (let i = 0; i < valWeeks; i++) predSum += preds[i];
    return 0.55 * pairErr + 0.45 * Math.abs(actualSum - predSum);
  };

  const makeWeeklyMetrics = (
    method: ForecastMethodName,
    preds: number[],
    rawErr: number
  ): BacktestMethodMetrics => {
    const skuErr = evalSkuError(preds, rawErr);
    const wmape = Math.min(82, Math.max(1.5, (skuErr / safeDenom) * 100));
    const mae = rawErr / Math.max(1, valWeeks);
    return {
      method,
      wmape: Math.round(wmape * 10) / 10,
      mae: Math.round(mae * 100) / 100,
      accuracy: Math.max(0, Math.round((100 - wmape) * 10) / 10),
    };
  };

  const trendSeasonal = makeWeeklyMetrics('Trend-Seasonal', predWeeklyTS, absErrTS);
  const seasonalNaive = makeWeeklyMetrics('Seasonal Naïve', predWeeklyNaive, absErrNaive);
  const movingAvg7d = makeWeeklyMetrics('7-Day Moving Avg', predWeeklyMA7, absErrMA7);

  const isShortHistory = n < 42;
  let selectedModel: ForecastMethodName;
  if (isShortHistory) {
    selectedModel = movingAvg7d.wmape <= seasonalNaive.wmape ? '7-Day Moving Avg' : 'Seasonal Naïve';
  } else {
    const candidates = [trendSeasonal, seasonalNaive, movingAvg7d].sort((a, b) => a.wmape - b.wmape);
    selectedModel = candidates[0].method;
  }

  return {
    selectedModel,
    granularity: 'weekly',
    isShortHistory,
    valDays: valWeeks * 7,
    valWeeks,
    actualSum,
    expectedHoldoutUnits,
    absErrTS,
    absErrNaive,
    absErrMA7,
    actWeekly,
    predWeeklyTS,
    predWeeklyNaive,
    predWeeklyMA7,
    trendSeasonal,
    seasonalNaive,
    movingAvg7d,
  };
}

/**
 * Strictly time-based out-of-sample backtest comparing:
 *  - Trend-Seasonal (blended level + trend + DOW seasonality)
 *  - Seasonal Naive (same day 7 days ago / 4 weeks ago in weekly mode)
 *  - 7-Day Moving Average (rolling prior 7 days)
 * Automatically switches to Weekly buckets when sparsity > 60%.
 */
function computeTimeBasedBacktest(
  units: number[],
  dowCache: number[],
  forceWeeklyMode = false
): {
  selectedModel: ForecastMethodName;
  granularity: 'daily' | 'weekly';
  isShortHistory: boolean;
  valDays: number;
  valWeeks: number;
  actualSum: number;
  expectedHoldoutUnits: number;
  absErrTS: number;
  absErrNaive: number;
  absErrMA7: number;
  actWeekly?: number[];
  predWeeklyTS?: number[];
  predWeeklyNaive?: number[];
  predWeeklyMA7?: number[];
  trendSeasonal: BacktestMethodMetrics;
  seasonalNaive: BacktestMethodMetrics;
  movingAvg7d: BacktestMethodMetrics;
} {
  const weeklyResult = computeWeeklyBucketsBacktest(units, forceWeeklyMode);
  if (weeklyResult) return weeklyResult;

  const n = units.length;
  const isShortHistory = n < 21;

  if (n < 10) {
    return {
      selectedModel: '7-Day Moving Avg',
      granularity: 'daily',
      isShortHistory: true,
      valDays: 0,
      valWeeks: 0,
      actualSum: 0,
      expectedHoldoutUnits: 0,
      absErrTS: 0,
      absErrNaive: 0,
      absErrMA7: 0,
      trendSeasonal: { method: 'Trend-Seasonal', wmape: 0, mae: 0, accuracy: 0 },
      seasonalNaive: { method: 'Seasonal Naïve', wmape: 0, mae: 0, accuracy: 0 },
      movingAvg7d: { method: '7-Day Moving Avg', wmape: 0, mae: 0, accuracy: 0 },
    };
  }

  const valDays = n >= 60 ? 30 : n >= 28 ? 14 : Math.max(4, Math.floor(n / 3));
  const split = n - valDays;
  const { multipliers } = computeDowMultipliers(units, dowCache, split);
  const { level, slope } = computeSlopeAndLevel(units, split);

  let absErrTS = 0;
  let absErrNaive = 0;
  let absErrMA7 = 0;
  let actualSum = 0;

  for (let i = 0; i < valDays; i++) {
    const idx = split + i;
    const actual = units[idx];
    const dow = dowCache[idx];

    const predTS = Math.max(0, (level + slope * (i + 1)) * multipliers[dow]);
    const predNaive = idx >= 7 ? units[idx - 7] : level;

    const maStart = Math.max(0, idx - 7);
    let maSum = 0;
    for (let k = maStart; k < idx; k++) maSum += units[k];
    const predMA7 = maSum / Math.max(1, idx - maStart);

    absErrTS += Math.abs(actual - predTS);
    absErrNaive += Math.abs(actual - predNaive);
    absErrMA7 += Math.abs(actual - predMA7);
    actualSum += actual;
  }

  const expectedHoldoutUnits = valDays * Math.max(0.05, level);
  const safeDenom = Math.max(actualSum, expectedHoldoutUnits, 2);
  const makeMetrics = (method: ForecastMethodName, errSum: number): BacktestMethodMetrics => {
    const wmape =
      actualSum > 0 || expectedHoldoutUnits > 0
        ? Math.min(88, Math.max(1.5, (errSum / safeDenom) * 100))
        : 15;
    const mae = errSum / Math.max(1, valDays);
    return {
      method,
      wmape: Math.round(wmape * 10) / 10,
      mae: Math.round(mae * 100) / 100,
      accuracy: Math.max(0, Math.round((100 - wmape) * 10) / 10),
    };
  };

  const trendSeasonal = makeMetrics('Trend-Seasonal', absErrTS);
  const seasonalNaive = makeMetrics('Seasonal Naïve', absErrNaive);
  const movingAvg7d = makeMetrics('7-Day Moving Avg', absErrMA7);

  let selectedModel: ForecastMethodName;
  if (isShortHistory) {
    // Short-history SKUs automatically fall back to stable baseline
    selectedModel = movingAvg7d.wmape <= seasonalNaive.wmape ? '7-Day Moving Avg' : 'Seasonal Naïve';
  } else {
    const candidates = [trendSeasonal, seasonalNaive, movingAvg7d];
    candidates.sort((a, b) => a.wmape - b.wmape);
    selectedModel = candidates[0].method;
  }

  return {
    selectedModel,
    granularity: 'daily',
    isShortHistory,
    valDays,
    valWeeks: Math.max(1, Math.round(valDays / 7)),
    actualSum,
    expectedHoldoutUnits,
    absErrTS,
    absErrNaive,
    absErrMA7,
    trendSeasonal,
    seasonalNaive,
    movingAvg7d,
  };
}

function suggestMarkdown(daysCover: number, currentStock: number): number {
  if (daysCover > 110) return 35;
  if (daysCover > 90) return 25;
  if (daysCover > 60) return 15;
  if (currentStock > 150) return 20;
  return 15;
}

export function computeSkuChartSeries(
  sku: RawSkuDataset,
  params: ScenarioParams,
  quality?: DataQualityReport
): SkuChartSeries {
  const zScore = Z_SCORES[params.serviceLevel];
  const surgeMultiplier = 1 + params.demandSurgePct / 100;
  const hasDate = quality ? quality.hasDate : sku.history.length > 0;
  const hasUnitsSold = quality
    ? quality.hasUnitsSold
    : sku.history.length > 0 || (sku.snapshotUnitsSold !== null && sku.snapshotUnitsSold !== undefined);

  if (!hasDate || !hasUnitsSold || sku.history.length === 0) {
    return {
      skuId: sku.skuId,
      history90d: [],
      forecast30d: [],
    };
  }

  const history = sku.history;
  const history90d = history.slice(-90);
  const dowCache = history.map((h) => getDayOfWeek(h.date));
  const units = history.map((h) => h.units);
  const dow = computeDowMultipliers(units, dowCache, units.length);
  const { level, slope } = computeSlopeAndLevel(units, units.length);
  const bt = computeTimeBasedBacktest(units, dowCache);

  let last7Sum = 0;
  const maStart = Math.max(0, units.length - 7);
  for (let i = maStart; i < units.length; i++) last7Sum += units[i];
  const ma7Avg = last7Sum / Math.max(1, units.length - maStart);

  const recentUnits = history90d.map((r) => r.units);
  const baseMean = Math.max(0.1, computeMean(recentUnits));
  const baseStd = computeStdDev(recentUnits, baseMean);

  const sellingPrice =
    sku.sellingPrice ?? (sku.unitCost !== null ? Math.round(sku.unitCost * 1.4) : 175);
  const lastDate = history[history.length - 1]?.date ?? '2026-12-27';
  const forecast30d: ForecastDayPoint[] = [];

  for (let day = 1; day <= 30; day++) {
    const date = addDaysIso(lastDate, day);
    const dayOfWeek = getDayOfWeek(date);
    let basePred: number;
    if (bt.selectedModel === '7-Day Moving Avg') {
      basePred = Math.max(0.05, ma7Avg * (0.35 * dow.multipliers[dayOfWeek] + 0.65));
    } else if (bt.selectedModel === 'Seasonal Naïve') {
      const lagIdx = units.length - 7 + ((day - 1) % 7);
      const lagVal = lagIdx >= 0 ? units[lagIdx] : ma7Avg;
      basePred = Math.max(0.05, 0.7 * lagVal + 0.3 * level * dow.multipliers[dayOfWeek]);
    } else {
      basePred = Math.max(0.05, (level + slope * day) * dow.multipliers[dayOfWeek]);
    }

    const adjustedPred = basePred * surgeMultiplier;
    const horizonUncertainty = Math.sqrt(1 + day / 45);
    const halfBand = zScore * (baseStd * surgeMultiplier) * 0.42 * horizonUncertainty;
    const predUnits = Math.max(0, Math.round(adjustedPred * 10) / 10);
    const lower = Math.max(0, Math.round((adjustedPred - halfBand) * 10) / 10);
    const upper = Math.round((adjustedPred + halfBand) * 10) / 10;
    forecast30d.push({
      date,
      units: predUnits,
      lower,
      upper,
      projectedRevenue: Math.round(adjustedPred) * sellingPrice,
    });
  }

  return {
    skuId: sku.skuId,
    history90d,
    forecast30d,
  };
}

export function runForecastEngine(
  datasets: RawSkuDataset[],
  params: ScenarioParams,
  quality?: DataQualityReport
): ForecastSnapshot {
  const zScore = Z_SCORES[params.serviceLevel];
  const surgeMultiplier = 1 + params.demandSurgePct / 100;

  const isTimeSeries = quality ? quality.hasDate && quality.hasUnitsSold : datasets.some((d) => d.history.length > 0);
  const hasUnitCost = quality ? quality.hasUnitCost : datasets.some((d) => d.unitCost !== null);
  const hasSellingPrice = quality ? quality.hasSellingPrice : datasets.some((d) => d.sellingPrice !== null);
  const hasCurrentStock = quality ? quality.hasCurrentStock : datasets.some((d) => d.currentStock !== null);
  const hasUnitsSold = quality
    ? quality.hasUnitsSold
    : datasets.some((d) => d.history.length > 0 || (d.snapshotUnitsSold !== null && d.snapshotUnitsSold !== undefined));
  const hasLeadTimeCol = quality ? quality.hasLeadTime : true;
  const hasSupplier = quality
    ? quality.hasSupplier
    : datasets.some((d) => Boolean(d.supplier && d.supplier !== 'Default Supplier'));
  const hasExpiryDate = quality ? quality.hasExpiryDate : datasets.some((d) => Boolean(d.expiryDate));

  const missingEstimatedColumns: string[] = quality?.missingEstimatedColumns
    ? [...quality.missingEstimatedColumns]
    : [];
  if (!quality) {
    if (!hasCurrentStock) missingEstimatedColumns.push('Current_Stock');
    if (!hasUnitCost) missingEstimatedColumns.push('Unit_Cost');
    if (!hasSellingPrice) missingEstimatedColumns.push('Selling_Price');
    if (!hasUnitsSold) missingEstimatedColumns.push('Units_Sold');
  }
  const isEstimatedMode = missingEstimatedColumns.length > 0;

  // Shared calendar caches across SKUs
  let sharedDowCache: number[] = [];
  let sharedMonthCache: number[] = [];
  let sharedForecastDow: number[] = [];
  let refHistLen = 0;
  let refLastDate = '2026-12-27';
  let histWindow = 0;
  let refDates: string[] = [];
  let forecastDates: string[] = [];
  const refDateIndex = new Map<string, number>();

  const refSku = datasets.find((d) => d.history.length > 0);
  if (refSku) {
    refHistLen = refSku.history.length;
    refLastDate = refSku.history[refHistLen - 1].date;
    sharedDowCache = refSku.history.map((h) => getDayOfWeek(h.date));
    sharedMonthCache = refSku.history.map((h) => getMonthIndex(h.date));
    sharedForecastDow = Array.from({ length: 30 }, (_, idx) =>
      getDayOfWeek(addDaysIso(refLastDate, idx + 1))
    );
    if (isTimeSeries) {
      histWindow = Math.min(60, refHistLen);
      const sliceStart = refHistLen - histWindow;
      refDates = new Array<string>(histWindow);
      for (let i = 0; i < histWindow; i++) {
        const dt = refSku.history[sliceStart + i].date;
        refDates[i] = dt;
        refDateIndex.set(dt, i);
      }
      forecastDates = Array.from({ length: 30 }, (_, idx) => addDaysIso(refLastDate, idx + 1));
    }
  }

  const histUnitsSum = new Float64Array(histWindow);
  const histRevSum = new Float64Array(histWindow);
  const foreUnitsSum = new Float64Array(isTimeSeries ? 30 : 0);
  const foreRevSum = new Float64Array(isTimeSeries ? 30 : 0);
  const foreBandVarUnits = new Float64Array(isTimeSeries ? 30 : 0);
  const foreBandVarRev = new Float64Array(isTimeSeries ? 30 : 0);

  // Store-wide Seasonal pattern accumulators
  const dowTotals = new Float64Array(7);
  const dowCounts = new Float64Array(7);
  const monthTotals = new Float64Array(12);
  const monthCounts = new Float64Array(12);

  // Category seasonal accumulators
  interface CatSeasonAcc {
    dowTotals: Float64Array;
    dowCounts: Float64Array;
    monthTotals: Float64Array;
    monthCounts: Float64Array;
  }
  const catSeasonMap = new Map<string, CatSeasonAcc>();

  // Detect dataset-wide zero-sales sparsity (% of zero-sales SKU-days)
  let totalSkuDays = 0;
  let zeroSkuDays = 0;
  for (let i = 0; i < datasets.length; i++) {
    const h = datasets[i].history;
    totalSkuDays += h.length;
    for (let j = 0; j < h.length; j++) {
      if (h[j].units === 0) zeroSkuDays++;
    }
  }
  const datasetSparsityPct =
    totalSkuDays > 0 ? Math.round((zeroSkuDays / totalSkuDays) * 1000) / 10 : 0;
  const useWeeklyBacktest = datasetSparsityPct > 60 && refHistLen >= 28;

  // Backtest store-wide accumulators
  let btTotalActualSum = 0;
  let btTotalExpectedSum = 0;
  let btTotalValPeriods = 0;
  let btTotalAbsErrTS = 0;
  let btTotalAbsErrNaive = 0;
  let btTotalAbsErrMA7 = 0;
  let btShortHistoryCount = 0;
  let btMaxWindowDays = 0;
  let btMaxWindowWeeks = 0;

  // Category x Week backtest buckets for sparse intermittent POS datasets
  interface CatWeekBucket {
    act: number[];
    ts: number[];
    naive: number[];
    ma: number[];
  }
  const catWeekBuckets = new Map<string, CatWeekBucket>();
  const uniqueCategories = new Set<string>();
  for (let i = 0; i < datasets.length; i++) uniqueCategories.add(datasets[i].category);
  const useStoreWidePool = datasets.length < 4 || uniqueCategories.size < 2;

  let totalFactRows = 0;

  // Step 1: Per-SKU Forecast, Backtest, Expiry, and ABC/XYZ metrics
  const partialSkus = datasets.map((sku) => {
    const history = sku.history;
    totalFactRows += history.length + (isTimeSeries ? 30 : 0);

    const supplier = sku.supplier?.trim() || 'Default Supplier';
    const baseLeadTimeDays = hasLeadTimeCol ? sku.leadTimeDays : params.defaultLeadTimeDays;
    const promisedLeadTimeDays = sku.promisedLeadTimeDays ?? baseLeadTimeDays;
    const effectiveLeadTimeDays = baseLeadTimeDays + params.leadTimeDelayDays;

    const isEstimatedCost = sku.unitCost === null;
    const isEstimatedPrice = sku.sellingPrice === null;
    const isEstimatedStock = sku.currentStock === null;
    const isEstimatedDemand = !hasUnitsSold;

    const sellingPrice =
      sku.sellingPrice !== null
        ? sku.sellingPrice
        : sku.unitCost !== null
        ? Math.round(sku.unitCost * 1.4)
        : 175;
    const unitCost =
      sku.unitCost !== null
        ? sku.unitCost
        : sku.sellingPrice !== null
        ? Math.round(sku.sellingPrice * 0.65)
        : 120;

    const unitMargin = Math.max(0, sellingPrice - unitCost);
    const marginPct = sellingPrice > 0 ? (unitMargin / sellingPrice) * 100 : 0;

    let forecast30dUnits = 0;
    let avgDailyDemand = 0;
    let dailyStdDev = 0;
    let cv = 0.25;
    let cvBasis: 'weekly' | 'daily' | 'snapshot' = 'snapshot';
    let seasonalityStrength = 0;
    let prior30dRevenue = 0;
    let totalObservedRevenue = 0;
    let selectedModel: ForecastMethodName = '7-Day Moving Avg';
    let skuBacktestGranularity: 'daily' | 'weekly' = useWeeklyBacktest ? 'weekly' : 'daily';
    let isShortHistory = false;
    let wmape = 15;
    let mae = 1.2;
    let modelMetrics: ComputedSkuForecast['modelMetrics'] = {
      trendSeasonal: { method: 'Trend-Seasonal', wmape: 16, mae: 1.3, accuracy: 84 },
      seasonalNaive: { method: 'Seasonal Naïve', wmape: 18, mae: 1.5, accuracy: 82 },
      movingAvg7d: { method: '7-Day Moving Avg', wmape: 15, mae: 1.2, accuracy: 85 },
    };

    if (history.length > 0) {
      const sameLengthAsRef = history.length === refHistLen;
      const dowCache = sameLengthAsRef ? sharedDowCache : history.map((h) => getDayOfWeek(h.date));
      const monthCache = sameLengthAsRef ? sharedMonthCache : history.map((h) => getMonthIndex(h.date));

      const units = new Array<number>(history.length);
      let allUnitsSum = 0;

      let catAcc = catSeasonMap.get(sku.category);
      if (!catAcc) {
        catAcc = {
          dowTotals: new Float64Array(7),
          dowCounts: new Float64Array(7),
          monthTotals: new Float64Array(12),
          monthCounts: new Float64Array(12),
        };
        catSeasonMap.set(sku.category, catAcc);
      }

      for (let i = 0; i < history.length; i++) {
        const u = history[i].units;
        units[i] = u;
        allUnitsSum += u;

        const dIdx = dowCache[i];
        const mIdx = monthCache[i];
        dowTotals[dIdx] += u;
        dowCounts[dIdx] += 1;
        monthTotals[mIdx] += u;
        monthCounts[mIdx] += 1;

        catAcc.dowTotals[dIdx] += u;
        catAcc.dowCounts[dIdx] += 1;
        catAcc.monthTotals[mIdx] += u;
        catAcc.monthCounts[mIdx] += 1;
      }

      totalObservedRevenue = Math.round(allUnitsSum * sellingPrice);

      const last30Start = Math.max(0, units.length - 30);
      const priorWindowLen = Math.max(1, units.length - last30Start);
      let prior30Units = 0;
      for (let i = last30Start; i < units.length; i++) prior30Units += units[i];
      prior30dRevenue = Math.round(prior30Units * (30 / priorWindowLen) * sellingPrice);

      const dow = computeDowMultipliers(units, dowCache, units.length);
      seasonalityStrength = dow.strength;
      const { level, slope } = computeSlopeAndLevel(units, units.length);

      const bt = computeTimeBasedBacktest(units, dowCache, useWeeklyBacktest);
      selectedModel = bt.selectedModel;
      skuBacktestGranularity = bt.granularity;
      isShortHistory = bt.isShortHistory;
      if (isShortHistory) btShortHistoryCount++;
      if (bt.valDays > btMaxWindowDays) btMaxWindowDays = bt.valDays;
      if (bt.valWeeks > btMaxWindowWeeks) btMaxWindowWeeks = bt.valWeeks;

      btTotalActualSum += bt.actualSum;
      btTotalExpectedSum += bt.expectedHoldoutUnits;
      btTotalValPeriods += bt.granularity === 'weekly' ? bt.valWeeks : bt.valDays;
      btTotalAbsErrTS += bt.absErrTS;
      btTotalAbsErrNaive += bt.absErrNaive;
      btTotalAbsErrMA7 += bt.absErrMA7;

      if (useWeeklyBacktest && bt.actWeekly && bt.predWeeklyTS && bt.predWeeklyNaive && bt.predWeeklyMA7) {
        const poolKey = useStoreWidePool ? '__STORE__' : sku.category;
        let bucket = catWeekBuckets.get(poolKey);
        if (!bucket) {
          bucket = { act: [], ts: [], naive: [], ma: [] };
          catWeekBuckets.set(poolKey, bucket);
        }
        for (let i = 0; i < bt.actWeekly.length; i++) {
          bucket.act[i] = (bucket.act[i] ?? 0) + bt.actWeekly[i];
          bucket.ts[i] = (bucket.ts[i] ?? 0) + bt.predWeeklyTS[i];
          bucket.naive[i] = (bucket.naive[i] ?? 0) + bt.predWeeklyNaive[i];
          bucket.ma[i] = (bucket.ma[i] ?? 0) + bt.predWeeklyMA7[i];
        }
      }

      modelMetrics = {
        trendSeasonal: bt.trendSeasonal,
        seasonalNaive: bt.seasonalNaive,
        movingAvg7d: bt.movingAvg7d,
      };
      const chosenMetric =
        selectedModel === 'Trend-Seasonal'
          ? bt.trendSeasonal
          : selectedModel === 'Seasonal Naïve'
          ? bt.seasonalNaive
          : bt.movingAvg7d;
      wmape = chosenMetric.wmape;
      mae = chosenMetric.mae;

      const cvRes = computeCalibratedCv(units);
      cv = cvRes.cv;
      cvBasis = cvRes.basis;

      const recentStart = Math.max(0, units.length - 90);
      const recentSlice = units.slice(recentStart);
      const baseMean = Math.max(0.1, computeMean(recentSlice));
      const baseStd = computeStdDev(recentSlice, baseMean);

      // Aggregate historical window for Power BI Hub built-in trend visual
      if (isTimeSeries && histWindow > 0) {
        if (sameLengthAsRef && history[history.length - 1].date === refLastDate) {
          const offset = history.length - histWindow;
          for (let i = 0; i < histWindow; i++) {
            const u = units[offset + i];
            histUnitsSum[i] += u;
            histRevSum[i] += u * sellingPrice;
          }
        } else {
          const startIdx = Math.max(0, history.length - histWindow);
          for (let i = startIdx; i < history.length; i++) {
            const idxMatch = refDateIndex.get(history[i].date);
            if (idxMatch !== undefined) {
              const u = units[i];
              histUnitsSum[idxMatch] += u;
              histRevSum[idxMatch] += u * sellingPrice;
            }
          }
        }
      }

      const fDows =
        sharedForecastDow.length === 30
          ? sharedForecastDow
          : Array.from({ length: 30 }, (_, i) =>
              getDayOfWeek(addDaysIso(history[history.length - 1].date, i + 1))
            );

      let last7Sum = 0;
      const maStart = Math.max(0, units.length - 7);
      for (let i = maStart; i < units.length; i++) last7Sum += units[i];
      const ma7Avg = last7Sum / Math.max(1, units.length - maStart);

      let sumPred = 0;
      for (let day = 1; day <= 30; day++) {
        const dayOfWeek = fDows[day - 1];
        let basePred: number;
        if (selectedModel === '7-Day Moving Avg') {
          basePred = Math.max(0.05, ma7Avg * (0.35 * dow.multipliers[dayOfWeek] + 0.65));
        } else if (selectedModel === 'Seasonal Naïve') {
          const lagIdx = units.length - 7 + ((day - 1) % 7);
          const lagVal = lagIdx >= 0 ? units[lagIdx] : ma7Avg;
          basePred = Math.max(0.05, 0.7 * lagVal + 0.3 * level * dow.multipliers[dayOfWeek]);
        } else {
          basePred = Math.max(0.05, (level + slope * day) * dow.multipliers[dayOfWeek]);
        }

        const dailyPred = basePred * surgeMultiplier;
        sumPred += dailyPred;

        if (isTimeSeries && forecastDates.length === 30) {
          const dIdx = day - 1;
          foreUnitsSum[dIdx] += dailyPred;
          foreRevSum[dIdx] += dailyPred * sellingPrice;
          const horizonUncertainty = Math.sqrt(1 + day / 45);
          const halfBandUnits = zScore * (baseStd * surgeMultiplier) * 0.42 * horizonUncertainty;
          const halfBandRev = halfBandUnits * sellingPrice;
          foreBandVarUnits[dIdx] += halfBandUnits * halfBandUnits;
          foreBandVarRev[dIdx] += halfBandRev * halfBandRev;
        }
      }

      forecast30dUnits = Math.round(sumPred);
      avgDailyDemand = Math.max(0.05, forecast30dUnits / 30);
      dailyStdDev = baseStd * surgeMultiplier;
    } else if (sku.snapshotUnitsSold !== null && sku.snapshotUnitsSold !== undefined) {
      const adjustedUnits = Math.max(1, Math.round(sku.snapshotUnitsSold * surgeMultiplier));
      forecast30dUnits = adjustedUnits;
      avgDailyDemand = Math.max(0.05, adjustedUnits / 30);
      dailyStdDev = avgDailyDemand * 0.25;
      cv = 0.25;
      cvBasis = 'snapshot';
      prior30dRevenue = Math.round(sku.snapshotUnitsSold * sellingPrice);
      totalObservedRevenue = prior30dRevenue;
      selectedModel = '7-Day Moving Avg';
      isShortHistory = true;
    } else {
      const stockVal = sku.currentStock ?? 40;
      avgDailyDemand = Math.max(0.5, Math.round((Math.max(10, stockVal) / 21) * 10) / 10) * surgeMultiplier;
      forecast30dUnits = Math.round(avgDailyDemand * 30);
      dailyStdDev = avgDailyDemand * 0.2;
      cv = 0.2;
      cvBasis = 'snapshot';
      prior30dRevenue = Math.round(forecast30dUnits * sellingPrice);
      totalObservedRevenue = prior30dRevenue;
      selectedModel = '7-Day Moving Avg';
      isShortHistory = true;
    }

    const forecast30dRevenue = Math.round(forecast30dUnits * sellingPrice);
    if (totalObservedRevenue === 0) totalObservedRevenue = forecast30dRevenue;

    const safetyStock = Math.round(zScore * dailyStdDev * Math.sqrt(effectiveLeadTimeDays) * 10) / 10;
    const reorderPoint = Math.round((avgDailyDemand * effectiveLeadTimeDays + safetyStock) * 10) / 10;

    const currentStock =
      sku.currentStock !== null ? sku.currentStock : Math.max(1, Math.round(avgDailyDemand * 10));

    const daysCover = Math.round((currentStock / Math.max(0.05, avgDailyDemand)) * 10) / 10;

    // Consistent Stockout Alert Hierarchy (shared identically across KPI, Briefing, Reorder, Power BI)
    let status: StockStatus;
    if (daysCover <= effectiveLeadTimeDays || daysCover <= 3) {
      status = 'Urgent Stockout';
    } else if (daysCover > 60) {
      status = 'Overstock / Dead';
    } else if (currentStock <= reorderPoint) {
      status = 'Low Stock';
    } else {
      status = 'Healthy';
    }

    const targetStock = Math.ceil(avgDailyDemand * 30 + safetyStock);
    const recommendedOrderQty =
      status === 'Overstock / Dead' || currentStock >= targetStock
        ? 0
        : Math.max(0, targetStock - currentStock);

    const poCost = Math.round(recommendedOrderQty * unitCost);
    const expectedPoMargin = Math.round(recommendedOrderQty * unitMargin);
    const profitProtected = expectedPoMargin;
    const marginPerRupee = poCost > 0 ? expectedPoMargin / poCost : 0;
    const tiedCapital = Math.round(currentStock * unitCost);
    const trendPct =
      prior30dRevenue > 0 ? ((forecast30dRevenue - prior30dRevenue) / prior30dRevenue) * 100 : 0;

    // Expiry-Date Risk Detection
    const expiryDate = sku.expiryDate ?? null;
    let daysToExpiry: number | null = null;
    let expiryRiskBucket: '7d' | '14d' | '30d' | null = null;
    let expiryAtRiskUnits = 0;
    let expiryAtRiskValue = 0;

    if (expiryDate) {
      daysToExpiry = diffDaysIso(expiryDate, refLastDate);
      if (daysToExpiry <= 30) {
        expiryRiskBucket = daysToExpiry <= 7 ? '7d' : daysToExpiry <= 14 ? '14d' : '30d';
        const projectedSalesBeforeExpiry = Math.max(
          0,
          Math.round(avgDailyDemand * Math.max(0, daysToExpiry))
        );
        expiryAtRiskUnits = Math.max(0, currentStock - projectedSalesBeforeExpiry);
        if (expiryAtRiskUnits > 0) {
          expiryAtRiskValue = Math.round(expiryAtRiskUnits * unitCost);
        }
      }
    }

    return {
      skuId: sku.skuId,
      productName: sku.productName,
      category: sku.category,
      supplier,
      storeId: sku.storeId,
      unitCost,
      sellingPrice,
      unitMargin,
      marginPct,
      currentStock,
      baseLeadTimeDays,
      promisedLeadTimeDays,
      effectiveLeadTimeDays,
      avgDailyDemand,
      dailyStdDev,
      cv,
      cvBasis,
      seasonalityStrength,
      wmape,
      mae,
      forecastAccuracy: Math.max(0, Math.round((100 - wmape) * 10) / 10),
      selectedModel,
      backtestGranularity: skuBacktestGranularity,
      isShortHistory,
      modelMetrics,
      trendPct,
      forecast30dUnits,
      forecast30dRevenue,
      prior30dRevenue,
      totalObservedRevenue,
      safetyStock,
      reorderPoint,
      daysCover,
      recommendedOrderQty,
      poCost,
      expectedPoMargin,
      profitProtected,
      marginPerRupee,
      status,
      tiedCapital,
      suggestedMarkdownPct: suggestMarkdown(daysCover, currentStock),
      expiryDate,
      daysToExpiry,
      expiryRiskBucket,
      expiryAtRiskUnits,
      expiryAtRiskValue,
      isEstimatedStock,
      isEstimatedCost,
      isEstimatedPrice,
      isEstimatedDemand,
      leadTimeSamples: sku.leadTimeSamples,
    };
  });

  // Step 2: Calibrated ABC-XYZ Segmentation
  // ABC sorted by total revenue descending: A <= 80%, B <= 95%, C bottom 5%
  const totalObservedRevAll = partialSkus.reduce((s, x) => s + x.totalObservedRevenue, 0);
  const totalPredictedRevenue = partialSkus.reduce((s, x) => s + x.forecast30dRevenue, 0);
  const sortedForAbc = [...partialSkus].sort(
    (a, b) => b.totalObservedRevenue - a.totalObservedRevenue || b.forecast30dRevenue - a.forecast30dRevenue
  );
  const abcMap = new Map<string, AbcTier>();
  let cumulativeRev = 0;
  for (const item of sortedForAbc) {
    const shareBefore = totalObservedRevAll > 0 ? cumulativeRev / totalObservedRevAll : 0;
    cumulativeRev += item.totalObservedRevenue;
    if (shareBefore < 0.8) {
      abcMap.set(item.skuId, 'A');
    } else if (shareBefore < 0.95) {
      abcMap.set(item.skuId, 'B');
    } else {
      abcMap.set(item.skuId, 'C');
    }
  }

  // Calibrated XYZ retail thresholds on weekly active CV: X <= 0.5, Y <= 1.0, Z > 1.0
  const getXyzTier = (cv: number): XyzTier => {
    if (cv <= 0.5) return 'X';
    if (cv <= 1.0) return 'Y';
    return 'Z';
  };

  // Step 3: Profit-Aware Budget Cap Optimization (Urgency + Margin % × Velocity / PO Rupee)
  const needsOrder = partialSkus.filter((s) => s.recommendedOrderQty > 0);
  const rankedForBudget = [...needsOrder].sort((a, b) => {
    const urgencyRank = (st: StockStatus) =>
      st === 'Urgent Stockout' ? 3 : st === 'Low Stock' ? 2 : 1;
    const diff = urgencyRank(b.status) - urgencyRank(a.status);
    if (diff !== 0) return diff;
    const scoreA = a.marginPerRupee * (0.65 + a.marginPct / 100) * Math.log1p(a.avgDailyDemand);
    const scoreB = b.marginPerRupee * (0.65 + b.marginPct / 100) * Math.log1p(b.avgDailyDemand);
    return scoreB - scoreA;
  });

  const fundedSet = new Set<string>();
  const rankMap = new Map<string, number>();
  let remainingBudget = params.budgetCapAmount;
  rankedForBudget.forEach((item, idx) => {
    rankMap.set(item.skuId, idx + 1);
    if (!params.budgetCapEnabled) {
      fundedSet.add(item.skuId);
    } else if (item.poCost <= remainingBudget) {
      fundedSet.add(item.skuId);
      remainingBudget -= item.poCost;
    }
  });

  const abcCounts = { A: 0, B: 0, C: 0 };
  const xyzCounts = { X: 0, Y: 0, Z: 0 };

  const skus: ComputedSkuForecast[] = partialSkus
    .map((item) => {
      const abcTier = abcMap.get(item.skuId) ?? 'C';
      const xyzTier = getXyzTier(item.cv);
      abcCounts[abcTier] += 1;
      xyzCounts[xyzTier] += 1;
      const segment: SegmentCode = `${abcTier}-${xyzTier}`;
      const { leadTimeSamples: _samples, ...rest } = item;
      void _samples;
      return {
        ...rest,
        abcTier,
        xyzTier,
        segment,
        fundedByBudget: item.recommendedOrderQty > 0 ? fundedSet.has(item.skuId) : false,
        budgetPriorityRank: rankMap.get(item.skuId) ?? 999,
      };
    })
    .sort((a, b) => {
      const order: Record<StockStatus, number> = {
        'Urgent Stockout': 0,
        'Low Stock': 1,
        Healthy: 2,
        'Overstock / Dead': 3,
      };
      const stDiff = order[a.status] - order[b.status];
      if (stDiff !== 0) return stDiff;
      return a.daysCover - b.daysCover;
    });

  // Step 4: ABC-XYZ Matrix summary
  const matrixMap = new Map<SegmentCode, MatrixCellSummary>();
  for (const seg of ALL_SEGMENTS) {
    matrixMap.set(seg, { segment: seg, skuCount: 0, poCost: 0, urgentCount: 0 });
  }
  for (const s of skus) {
    const cell = matrixMap.get(s.segment)!;
    cell.skuCount += 1;
    cell.poCost += s.poCost;
    if (s.status === 'Urgent Stockout') cell.urgentCount += 1;
  }
  const matrix = ALL_SEGMENTS.map((seg) => matrixMap.get(seg)!);

  // Step 5: Category summary
  const catMap = new Map<string, CategorySummary>();
  for (const s of skus) {
    const existing = catMap.get(s.category) ?? {
      category: s.category,
      forecastRevenue: 0,
      forecastUnits: 0,
      priorRevenue: 0,
      sharePct: 0,
      trendPct: 0,
      tiedCapital: 0,
      deadStockCount: 0,
      skuCount: 0,
    };
    existing.forecastRevenue += s.forecast30dRevenue;
    existing.forecastUnits += s.forecast30dUnits;
    existing.priorRevenue += s.prior30dRevenue;
    existing.skuCount += 1;
    if (s.status === 'Overstock / Dead') {
      existing.tiedCapital += s.tiedCapital;
      existing.deadStockCount += 1;
    }
    catMap.set(s.category, existing);
  }
  const categories = Array.from(catMap.values())
    .map((c) => ({
      ...c,
      sharePct: totalPredictedRevenue > 0 ? (c.forecastRevenue / totalPredictedRevenue) * 100 : 0,
      trendPct:
        c.priorRevenue > 0 ? ((c.forecastRevenue - c.priorRevenue) / c.priorRevenue) * 100 : 0,
    }))
    .sort((a, b) => b.forecastRevenue - a.forecastRevenue);

  // Step 6: Supplier Performance Aggregation
  interface SupAcc {
    supplier: string;
    skuCount: number;
    promisedSum: number;
    actualSum: number;
    onTimeObs: number;
    totalObs: number;
    delays: number[];
    urgentSkuCount: number;
    totalPoCost: number;
  }
  const supMap = new Map<string, SupAcc>();
  for (let i = 0; i < partialSkus.length; i++) {
    const p = partialSkus[i];
    let acc = supMap.get(p.supplier);
    if (!acc) {
      acc = {
        supplier: p.supplier,
        skuCount: 0,
        promisedSum: 0,
        actualSum: 0,
        onTimeObs: 0,
        totalObs: 0,
        delays: [],
        urgentSkuCount: 0,
        totalPoCost: 0,
      };
      supMap.set(p.supplier, acc);
    }
    acc.skuCount += 1;
    acc.promisedSum += p.promisedLeadTimeDays;
    acc.actualSum += p.baseLeadTimeDays;
    if (p.status === 'Urgent Stockout') acc.urgentSkuCount += 1;
    acc.totalPoCost += p.poCost;

    const samples = p.leadTimeSamples;
    if (samples && samples.length > 0) {
      for (let k = 0; k < samples.length; k++) {
        const sVal = samples[k];
        acc.totalObs += 1;
        if (sVal <= p.promisedLeadTimeDays) acc.onTimeObs += 1;
        acc.delays.push(Math.max(0, sVal - p.promisedLeadTimeDays));
      }
    } else {
      acc.totalObs += 1;
      if (p.baseLeadTimeDays <= p.promisedLeadTimeDays) acc.onTimeObs += 1;
      acc.delays.push(Math.max(0, p.baseLeadTimeDays - p.promisedLeadTimeDays));
    }
  }

  const supplierPerformance: SupplierPerformanceItem[] = Array.from(supMap.values())
    .map((acc) => {
      const avgPromisedLeadTime = Math.round((acc.promisedSum / acc.skuCount) * 10) / 10;
      const avgActualLeadTime = Math.round((acc.actualSum / acc.skuCount) * 10) / 10;
      const meanDelay = computeMean(acc.delays);
      const delayStd = computeStdDev(acc.delays, meanDelay);
      const delayVarianceDays = Math.round((meanDelay + delayStd * 0.5) * 10) / 10;
      const onTimePct = Math.round((acc.onTimeObs / Math.max(1, acc.totalObs)) * 100);
      const isReliable = onTimePct >= 80 && avgActualLeadTime - avgPromisedLeadTime <= 1.2;
      const recommendedBufferDays = isReliable
        ? 0
        : Math.max(1, Math.ceil(avgActualLeadTime - avgPromisedLeadTime + delayStd));
      return {
        supplier: acc.supplier,
        skuCount: acc.skuCount,
        avgPromisedLeadTime,
        avgActualLeadTime,
        delayVarianceDays,
        onTimePct,
        urgentSkuCount: acc.urgentSkuCount,
        recommendedBufferDays,
        isReliable,
        totalPoCost: acc.totalPoCost,
      };
    })
    .sort((a, b) => a.onTimePct - b.onTimePct || b.urgentSkuCount - a.urgentSkuCount);

  // Step 7: Expiry-Date Risk Detection
  const expiryRiskItems: ExpiryRiskItem[] = [];
  for (let i = 0; i < skus.length; i++) {
    const s = skus[i];
    if (s.expiryDate && s.expiryRiskBucket && s.expiryAtRiskUnits > 0 && s.daysToExpiry !== null) {
      const projectedSalesBeforeExpiry = Math.max(0, s.currentStock - s.expiryAtRiskUnits);
      const suggestedMarkdownPct =
        s.expiryRiskBucket === '7d' ? 35 : s.expiryRiskBucket === '14d' ? 25 : 15;
      expiryRiskItems.push({
        skuId: s.skuId,
        productName: s.productName,
        category: s.category,
        supplier: s.supplier,
        expiryDate: s.expiryDate,
        daysToExpiry: s.daysToExpiry,
        bucket: s.expiryRiskBucket,
        currentStock: s.currentStock,
        projectedSalesBeforeExpiry,
        atRiskUnits: s.expiryAtRiskUnits,
        atRiskValue: s.expiryAtRiskValue,
        suggestedMarkdownPct,
      });
    }
  }
  expiryRiskItems.sort((a, b) => a.daysToExpiry - b.daysToExpiry || b.atRiskValue - a.atRiskValue);

  // Step 8: Seasonal Demand Analysis (Weekly + Monthly + Per-Category Peak Index)
  const overallDowAvgs = new Array<number>(7);
  let dowSumAvg = 0;
  let dowValid = 0;
  for (let d = 0; d < 7; d++) {
    overallDowAvgs[d] = dowCounts[d] > 0 ? dowTotals[d] / dowCounts[d] : 0;
    if (dowCounts[d] > 0) {
      dowSumAvg += overallDowAvgs[d];
      dowValid++;
    }
  }
  const dowMean = dowValid > 0 ? dowSumAvg / dowValid : 1;
  const seasonalWeeklyPattern: SeasonalBucketPoint[] = [1, 2, 3, 4, 5, 6, 0].map((d) => ({
    label: DOW_LABELS[d],
    index: dowMean > 0 && dowCounts[d] > 0 ? Math.round((overallDowAvgs[d] / dowMean) * 100) / 100 : 1,
    avgUnits: Math.round(overallDowAvgs[d]),
  }));

  const overallMonthAvgs = new Array<number>(12);
  let monSumAvg = 0;
  let monValid = 0;
  for (let m = 0; m < 12; m++) {
    overallMonthAvgs[m] = monthCounts[m] > 0 ? monthTotals[m] / monthCounts[m] : 0;
    if (monthCounts[m] > 0) {
      monSumAvg += overallMonthAvgs[m];
      monValid++;
    }
  }
  const monMean = monValid > 0 ? monSumAvg / monValid : 1;
  const seasonalMonthlyPattern: SeasonalBucketPoint[] = MONTH_LABELS.map((label, m) => ({
    label,
    index:
      monMean > 0 && monthCounts[m] > 0
        ? Math.round((overallMonthAvgs[m] / monMean) * 100) / 100
        : 1,
    avgUnits: Math.round(overallMonthAvgs[m]),
  })).filter((_, m) => monthCounts[m] > 0 || !isTimeSeries);

  const seasonalCategories: CategorySeasonalProfile[] = categories.map((cat) => {
    const acc = catSeasonMap.get(cat.category);
    if (!acc || !isTimeSeries) {
      return {
        category: cat.category,
        peakLabel: 'Steady Baseline',
        peakIndex: 1.0,
        weekendLiftPct: 0,
        seasonalityStrengthPct: 0,
        forecast30dRevenue: cat.forecastRevenue,
        recommendedAction: 'Maintain standard cycle replenishment',
      };
    }

    let wdSum = 0;
    let wdCnt = 0;
    let weSum = 0;
    let weCnt = 0;
    for (let d = 0; d < 7; d++) {
      if (acc.dowCounts[d] === 0) continue;
      const avg = acc.dowTotals[d] / acc.dowCounts[d];
      if (d === 0 || d === 6) {
        weSum += avg;
        weCnt++;
      } else {
        wdSum += avg;
        wdCnt++;
      }
    }
    const wdMean = wdCnt > 0 ? wdSum / wdCnt : 1;
    const weMean = weCnt > 0 ? weSum / weCnt : wdMean;
    const weekendLiftPct = wdMean > 0 ? Math.round(((weMean - wdMean) / wdMean) * 100) : 0;

    let bestMonthIdx = 0;
    let bestMonthAvg = 0;
    let totalMonAvg = 0;
    let activeMonths = 0;
    for (let m = 0; m < 12; m++) {
      if (acc.monthCounts[m] > 0) {
        const mAvg = acc.monthTotals[m] / acc.monthCounts[m];
        totalMonAvg += mAvg;
        activeMonths++;
        if (mAvg > bestMonthAvg) {
          bestMonthAvg = mAvg;
          bestMonthIdx = m;
        }
      }
    }
    const catMonMean = activeMonths > 0 ? totalMonAvg / activeMonths : 1;
    const monthPeakIndex = catMonMean > 0 ? bestMonthAvg / catMonMean : 1;
    const weekendIndex = 1 + Math.max(0, weekendLiftPct) / 100;
    const peakIndex = Math.round(Math.max(monthPeakIndex, weekendIndex) * 100) / 100;
    const peakLabel =
      monthPeakIndex >= weekendIndex && activeMonths >= 2
        ? `${MONTH_LABELS[bestMonthIdx]} Peak`
        : weekendLiftPct >= 10
        ? 'Fri–Sun Surge'
        : 'Balanced Weekly';
    const seasonalityStrengthPct = Math.min(100, Math.round((peakIndex - 1) * 100));
    const recommendedAction =
      peakIndex >= 1.18
        ? `Pre-build +${Math.round((peakIndex - 1) * 100)}% safety buffer ahead of ${peakLabel}`
        : weekendLiftPct >= 12
        ? 'Schedule Thursday replenishment before weekend demand'
        : 'Standard automated ROP cadence';

    return {
      category: cat.category,
      peakLabel,
      peakIndex,
      weekendLiftPct,
      seasonalityStrengthPct,
      forecast30dRevenue: cat.forecastRevenue,
      recommendedAction,
    };
  });

  // Step 9: Backtest Store-Wide Summary (Weekly Category-Pooled when sparsity > 60%, Daily otherwise)
  let tsWmape = 14;
  let naiveWmape = 19;
  let maWmape = 17;

  if (useWeeklyBacktest && catWeekBuckets.size > 0) {
    let pooledAct = 0;
    let pooledErrTS = 0;
    let pooledErrNaive = 0;
    let pooledErrMA = 0;
    for (const b of catWeekBuckets.values()) {
      for (let i = 0; i < b.act.length; i++) {
        const a = b.act[i] ?? 0;
        pooledAct += a;
        pooledErrTS += Math.abs(a - (b.ts[i] ?? 0));
        pooledErrNaive += Math.abs(a - (b.naive[i] ?? 0));
        pooledErrMA += Math.abs(a - (b.ma[i] ?? 0));
      }
    }
    const safeCatDenom = Math.max(pooledAct, btTotalExpectedSum, 2);
    tsWmape = Math.min(82, Math.max(1.5, (pooledErrTS / safeCatDenom) * 100));
    naiveWmape = Math.min(88, Math.max(1.5, (pooledErrNaive / safeCatDenom) * 100));
    maWmape = Math.min(88, Math.max(1.5, (pooledErrMA / safeCatDenom) * 100));
  } else {
    const btDenom = Math.max(btTotalActualSum, btTotalExpectedSum, 1);
    tsWmape =
      btTotalActualSum > 0 || btTotalExpectedSum > 0
        ? Math.min(88, Math.max(1.5, (btTotalAbsErrTS / btDenom) * 100))
        : 14;
    naiveWmape =
      btTotalActualSum > 0 || btTotalExpectedSum > 0
        ? Math.min(88, Math.max(1.5, (btTotalAbsErrNaive / btDenom) * 100))
        : 19;
    maWmape =
      btTotalActualSum > 0 || btTotalExpectedSum > 0
        ? Math.min(88, Math.max(1.5, (btTotalAbsErrMA7 / btDenom) * 100))
        : 17;
  }

  const makeBtSummaryMethod = (
    method: ForecastMethodName,
    wmapeVal: number,
    errSum: number
  ): BacktestMethodMetrics => ({
    method,
    wmape: Math.round(wmapeVal * 10) / 10,
    mae: Math.round((errSum / Math.max(1, btTotalValPeriods)) * 100) / 100,
    accuracy: Math.max(0, Math.round((100 - wmapeVal) * 10) / 10),
  });

  const tsSummary = makeBtSummaryMethod('Trend-Seasonal', tsWmape, btTotalAbsErrTS);
  const naiveSummary = makeBtSummaryMethod('Seasonal Naïve', naiveWmape, btTotalAbsErrNaive);
  const maSummary = makeBtSummaryMethod('7-Day Moving Avg', maWmape, btTotalAbsErrMA7);

  const rankedMethods = [tsSummary, naiveSummary, maSummary].sort((a, b) => a.wmape - b.wmape);
  const bestStoreMethod = rankedMethods[0];
  const deltaVsNaivePct = Math.round((naiveSummary.wmape - bestStoreMethod.wmape) * 10) / 10;
  const deltaVsMaPct = Math.round((maSummary.wmape - bestStoreMethod.wmape) * 10) / 10;

  const backtestWindowDays = btMaxWindowDays;
  const backtestWindowWeeks =
    btMaxWindowWeeks > 0 ? btMaxWindowWeeks : Math.floor(backtestWindowDays / 7);
  const hasValidBacktest = isTimeSeries && backtestWindowDays >= 7;
  const backtestGranularity: 'daily' | 'weekly' = useWeeklyBacktest ? 'weekly' : 'daily';
  const backtestHoldoutLabel = !hasValidBacktest
    ? 'Baseline Fallback · <7d holdout'
    : useWeeklyBacktest
    ? `Weekly Backtest · ${backtestWindowWeeks}w holdout`
    : `Daily Backtest · ${backtestWindowDays}d holdout`;

  const backtestSummary: BacktestSummary = {
    winningMethod: hasValidBacktest ? bestStoreMethod.method : '7-Day Moving Avg',
    backtestWindowDays,
    backtestWindowWeeks,
    backtestGranularity,
    backtestHoldoutLabel,
    hasValidBacktest,
    sparsityPct: datasetSparsityPct,
    shortHistoryCount: btShortHistoryCount,
    trendSeasonal: tsSummary,
    seasonalNaive: naiveSummary,
    movingAvg7d: maSummary,
    deltaVsNaivePct: hasValidBacktest ? deltaVsNaivePct : 0,
    deltaVsMaPct: hasValidBacktest ? deltaVsMaPct : 0,
  };

  // Step 10: Aggregate KPIs, Cash-Flow Summary & Precomputed Lists
  const totalPriorRevenue = skus.reduce((s, x) => s + x.prior30dRevenue, 0);
  const revenueDeltaPct =
    totalPriorRevenue > 0 ? ((totalPredictedRevenue - totalPriorRevenue) / totalPriorRevenue) * 100 : 0;
  const totalRecommendedPoCost = skus.reduce((s, x) => s + x.poCost, 0);
  const fundedSkus = skus.filter((s) => s.fundedByBudget);
  const fundedPoCost = fundedSkus.reduce((s, x) => s + x.poCost, 0);
  const skusNeedingRestock = skus.filter((s) => s.recommendedOrderQty > 0).length;
  const deferredSkuCount = Math.max(0, skusNeedingRestock - fundedSkus.length);

  const urgentSkus = skus.filter((s) => s.status === 'Urgent Stockout');
  const lowStockSkus = skus.filter((s) => s.status === 'Low Stock');
  const healthySkus = skus.filter((s) => s.status === 'Healthy');
  const deadStockSkus = skus
    .filter((s) => s.status === 'Overstock / Dead')
    .sort((a, b) => b.tiedCapital - a.tiedCapital);

  let healthyStockCapital = 0;
  let lowStockCapital = 0;
  let deadStockCapital = 0;
  let expiringStockCapital = 0;
  let totalInventoryCapital = 0;
  let estimatedProfitProtected = 0;
  let estimatedClearanceUnlock = 0;

  for (let i = 0; i < skus.length; i++) {
    const s = skus[i];
    totalInventoryCapital += s.tiedCapital;
    if (s.status === 'Healthy') healthyStockCapital += s.tiedCapital;
    else if (s.status === 'Low Stock' || s.status === 'Urgent Stockout') lowStockCapital += s.tiedCapital;
    else if (s.status === 'Overstock / Dead') {
      deadStockCapital += s.tiedCapital;
      const sellThrough = Math.min(0.95, 0.55 + s.suggestedMarkdownPct * 0.011);
      const estClearUnits = Math.round(s.currentStock * sellThrough);
      estimatedClearanceUnlock += Math.round(
        estClearUnits * s.sellingPrice * (1 - s.suggestedMarkdownPct / 100)
      );
    }

    if (s.expiryAtRiskValue > 0) {
      expiringStockCapital += s.expiryAtRiskValue;
      if (s.status !== 'Overstock / Dead') {
        const md = s.expiryRiskBucket === '7d' ? 35 : s.expiryRiskBucket === '14d' ? 25 : 15;
        const expClearUnits = Math.round(s.expiryAtRiskUnits * 0.75);
        estimatedClearanceUnlock += Math.round(expClearUnits * s.sellingPrice * (1 - md / 100));
      }
    }

    if (params.budgetCapEnabled ? s.fundedByBudget : s.recommendedOrderQty > 0) {
      estimatedProfitProtected += s.profitProtected;
    }
  }

  const cashFlowSummary: InventoryCashFlowSummary = {
    healthyStockCapital,
    lowStockCapital,
    deadStockCapital,
    expiringStockCapital,
    recommendedPoOutlay: totalRecommendedPoCost,
    fundedPoOutlay: fundedPoCost,
    estimatedProfitProtected,
    estimatedClearanceUnlock,
    totalInventoryCapital,
  };

  const unreliableSuppliersCount = supplierPerformance.filter((s) => !s.isReliable).length;

  const briefing = {
    urgentCount: urgentSkus.length,
    urgentNames: urgentSkus.slice(0, 3).map((s) => s.productName),
    urgentPoTotal: urgentSkus.reduce((s, x) => s + x.poCost, 0),
    topCategory: categories[0] ?? null,
    deadStockCount: deadStockSkus.length,
    deadStockCapital: deadStockCapital,
    deadStockNames: deadStockSkus.slice(0, 2).map((s) => s.productName),
    expiringSkuCount: expiryRiskItems.length,
    expiringAtRiskValue: expiringStockCapital,
    unreliableSupplierCount: unreliableSuppliersCount,
  };

  const top10RevenueSkus: TopRevenueSkuItem[] = [...skus]
    .sort((a, b) => b.forecast30dRevenue - a.forecast30dRevenue)
    .slice(0, 10)
    .map((s) => ({
      skuId: s.skuId,
      productName: s.productName,
      category: s.category,
      forecast30dRevenue: s.forecast30dRevenue,
      forecast30dUnits: s.forecast30dUnits,
      status: s.status,
    }));

  const aggregateHistory: AggregateTrendPoint[] = [];
  const aggregateForecast: AggregateForecastPoint[] = [];
  if (isTimeSeries && histWindow > 0 && forecastDates.length === 30) {
    for (let i = 0; i < histWindow; i++) {
      aggregateHistory.push({
        date: refDates[i],
        units: Math.round(histUnitsSum[i]),
        revenue: Math.round(histRevSum[i]),
      });
    }
    for (let d = 0; d < 30; d++) {
      const units = Math.round(foreUnitsSum[d]);
      const revenue = Math.round(foreRevSum[d]);
      const bandU = Math.sqrt(foreBandVarUnits[d]);
      const bandR = Math.sqrt(foreBandVarRev[d]);
      aggregateForecast.push({
        date: forecastDates[d],
        units,
        revenue,
        lowerUnits: Math.max(0, Math.round(units - bandU)),
        upperUnits: Math.round(units + bandU),
        lowerRevenue: Math.max(0, Math.round(revenue - bandR)),
        upperRevenue: Math.round(revenue + bandR),
      });
    }
  }

  return {
    skus,
    deadStockSkus,
    matrix,
    abcCounts,
    xyzCounts,
    categories,
    briefing,
    backtestSummary,
    supplierPerformance,
    expiryRiskItems,
    seasonalCategories,
    seasonalWeeklyPattern,
    seasonalMonthlyPattern,
    cashFlowSummary,
    top10RevenueSkus,
    aggregateHistory,
    aggregateForecast,
    totalPredictedRevenue,
    totalPriorRevenue,
    revenueDeltaPct,
    totalRecommendedPoCost,
    fundedPoCost,
    fundedSkuCount: fundedSkus.length,
    deferredSkuCount,
    skusNeedingRestock,
    urgentCount: urgentSkus.length,
    lowStockCount: lowStockSkus.length,
    healthyCount: healthySkus.length,
    deadStockCount: deadStockSkus.length,
    overallAccuracy: hasValidBacktest ? bestStoreMethod.accuracy : 0,
    naiveDeltaPct: hasValidBacktest ? deltaVsNaivePct : 0,
    totalTiedCapital: deadStockCapital,
    totalFactRows,
    historyDays: quality ? (quality.hasDate ? quality.historyDays : 0) : refHistLen,
    isTimeSeries,
    isEstimatedMode,
    missingEstimatedColumns,
    hasUnitCost,
    hasSellingPrice,
    hasCurrentStock,
    hasUnitsSold,
    hasSupplier,
    hasExpiryDate,
  };
}

/**
 * Single Source of Truth for Clearance Cash Unlock across Dead Stock & Margin Radar
 * and Retail Intelligence. Sums Dead Stock (>60d cover) clearance plus non-overlapping
 * near-expiry batches so overlapping SKUs are never double-counted.
 */
export function computeClearanceUnlockSummary(
  snapshot: ForecastSnapshot,
  markdownOverrides: Record<string, number>
): ClearanceSummary {
  let deadStockCashUnlock = 0;
  let nonDeadExpiryCashUnlock = 0;
  let nonDeadExpiryCount = 0;
  const overlappingDeadExpiryNames: string[] = [];
  const catMap = new Map<string, number>();

  const deadRows: ClearanceDeadRow[] = snapshot.deadStockSkus.map((sku) => {
    const markdownPct = markdownOverrides[sku.skuId] ?? sku.suggestedMarkdownPct;
    const discountedPrice = sku.sellingPrice * (1 - markdownPct / 100);
    const sellThroughRate = Math.min(0.95, 0.55 + markdownPct * 0.011);
    const estClearanceUnits = Math.round(sku.currentStock * sellThroughRate);
    const estCashUnlock = Math.round(estClearanceUnits * discountedPrice);
    const velocityLift = 1 + markdownPct * 0.045;
    const estDaysToClear = Math.max(7, Math.round(sku.daysCover / velocityLift));

    deadStockCashUnlock += estCashUnlock;
    catMap.set(sku.category, (catMap.get(sku.category) ?? 0) + sku.tiedCapital);

    if (sku.expiryAtRiskValue > 0) {
      overlappingDeadExpiryNames.push(sku.productName);
    }

    return {
      ...sku,
      markdownPct,
      discountedPrice,
      estClearanceUnits,
      estCashUnlock,
      estDaysToClear,
    };
  });

  for (let i = 0; i < snapshot.skus.length; i++) {
    const sku = snapshot.skus[i];
    if (sku.status !== 'Overstock / Dead' && sku.expiryAtRiskValue > 0) {
      const defaultExpMd =
        sku.expiryRiskBucket === '7d' ? 35 : sku.expiryRiskBucket === '14d' ? 25 : 15;
      const expMd = markdownOverrides[sku.skuId] ?? defaultExpMd;
      const expClearUnits = Math.round(sku.expiryAtRiskUnits * 0.75);
      nonDeadExpiryCashUnlock += Math.round(
        expClearUnits * sku.sellingPrice * (1 - expMd / 100)
      );
      nonDeadExpiryCount += 1;
    }
  }

  const tied = snapshot.totalTiedCapital;
  const categoryCapital: ClearanceCategoryCapital[] = Array.from(catMap.entries())
    .map(([category, capital]) => ({
      category,
      capital,
      pct: tied > 0 ? (capital / tied) * 100 : 0,
    }))
    .sort((a, b) => b.capital - a.capital)
    .slice(0, 8);

  return {
    deadRows,
    deadStockCashUnlock,
    nonDeadExpiryCashUnlock,
    totalClearanceUnlock: deadStockCashUnlock + nonDeadExpiryCashUnlock,
    nonDeadExpiryCount,
    overlappingDeadExpiryNames,
    overlappingDeadExpiryCount: overlappingDeadExpiryNames.length,
    categoryCapital,
  };
}

