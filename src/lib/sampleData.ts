import type { DataQualityReport, RawSkuDataset } from '../types/inventory';

interface SkuSeed {
  skuId: string;
  productName: string;
  category: string;
  supplier: string;
  unitCost: number;
  sellingPrice: number;
  currentStock: number;
  leadTimeDays: number;
  promisedLeadTimeDays: number;
  leadTimeSamples: number[];
  expiryOffsetDays: number | null;
  baseDailyDemand: number;
  volatility: number;
  trendMonthly: number;
  weekendLift: number;
}

const SKU_SEEDS: SkuSeed[] = [
  // Groceries (5) - Kaveri Agro Foods (reliable SLA: ~94% on-time)
  { skuId: 'SKU-101', productName: 'Basmati Rice 5kg', category: 'Groceries', supplier: 'Kaveri Agro Foods', unitCost: 280, sellingPrice: 390, currentStock: 62, leadTimeDays: 5, promisedLeadTimeDays: 5, leadTimeSamples: [5, 5, 5, 5], expiryOffsetDays: 140, baseDailyDemand: 14.5, volatility: 0.08, trendMonthly: 0.032, weekendLift: 1.18 },
  { skuId: 'SKU-102', productName: 'Cold-Pressed Groundnut Oil 1L', category: 'Groceries', supplier: 'Kaveri Agro Foods', unitCost: 165, sellingPrice: 225, currentStock: 108, leadTimeDays: 5, promisedLeadTimeDays: 5, leadTimeSamples: [5, 5, 6, 5], expiryOffsetDays: 95, baseDailyDemand: 11.4, volatility: 0.21, trendMonthly: 0.025, weekendLift: 1.16 },
  { skuId: 'SKU-103', productName: 'Whole Wheat Atta 10kg', category: 'Groceries', supplier: 'Kaveri Agro Foods', unitCost: 340, sellingPrice: 435, currentStock: 185, leadTimeDays: 4, promisedLeadTimeDays: 4, leadTimeSamples: [4, 4, 4, 4], expiryOffsetDays: 68, baseDailyDemand: 9.2, volatility: 0.09, trendMonthly: 0.022, weekendLift: 1.18 },
  { skuId: 'SKU-104', productName: 'Toor Dal Premium 1kg', category: 'Groceries', supplier: 'Kaveri Agro Foods', unitCost: 125, sellingPrice: 170, currentStock: 92, leadTimeDays: 5, promisedLeadTimeDays: 5, leadTimeSamples: [5, 5, 5, 4], expiryOffsetDays: 110, baseDailyDemand: 9.4, volatility: 0.23, trendMonthly: 0.02, weekendLift: 1.12 },
  { skuId: 'SKU-105', productName: 'Organic Quinoa Pouch 500g', category: 'Groceries', supplier: 'Apex FMCG Distributors', unitCost: 210, sellingPrice: 320, currentStock: 178, leadTimeDays: 10, promisedLeadTimeDays: 6, leadTimeSamples: [9, 11, 10, 12], expiryOffsetDays: 24, baseDailyDemand: 2.1, volatility: 0.44, trendMonthly: -0.015, weekendLift: 1.06 },

  // Beverages (5) - Deccan Beverages Co. (moderate delays: ~70% on-time)
  { skuId: 'SKU-201', productName: 'Filter Coffee Powder 500g', category: 'Beverages', supplier: 'Deccan Beverages Co.', unitCost: 215, sellingPrice: 295, currentStock: 44, leadTimeDays: 5, promisedLeadTimeDays: 5, leadTimeSamples: [5, 6, 5, 5], expiryOffsetDays: 72, baseDailyDemand: 10.6, volatility: 0.1, trendMonthly: 0.028, weekendLift: 1.16 },
  { skuId: 'SKU-202', productName: 'Masala Chai Leaf 500g', category: 'Beverages', supplier: 'Deccan Beverages Co.', unitCost: 140, sellingPrice: 195, currentStock: 940, leadTimeDays: 4, promisedLeadTimeDays: 4, leadTimeSamples: [4, 4, 5, 4], expiryOffsetDays: 88, baseDailyDemand: 14.5, volatility: 0.09, trendMonthly: 0.02, weekendLift: 1.12 },
  { skuId: 'SKU-203', productName: 'Raw Honey Glass Jar 500g', category: 'Beverages', supplier: 'Deccan Beverages Co.', unitCost: 230, sellingPrice: 340, currentStock: 148, leadTimeDays: 7, promisedLeadTimeDays: 6, leadTimeSamples: [6, 7, 8, 7], expiryOffsetDays: 150, baseDailyDemand: 5.2, volatility: 0.22, trendMonthly: 0.02, weekendLift: 1.14 },
  { skuId: 'SKU-204', productName: 'Cold Brew Concentrate 1L', category: 'Beverages', supplier: 'Deccan Beverages Co.', unitCost: 190, sellingPrice: 280, currentStock: 132, leadTimeDays: 7, promisedLeadTimeDays: 5, leadTimeSamples: [6, 8, 7, 9], expiryOffsetDays: 11, baseDailyDemand: 5.8, volatility: 0.42, trendMonthly: 0.028, weekendLift: 1.24 },
  { skuId: 'SKU-205', productName: 'Matcha Green Tea Tin 100g', category: 'Beverages', supplier: 'Deccan Beverages Co.', unitCost: 240, sellingPrice: 380, currentStock: 184, leadTimeDays: 10, promisedLeadTimeDays: 7, leadTimeSamples: [9, 11, 10, 12], expiryOffsetDays: 21, baseDailyDemand: 2.0, volatility: 0.24, trendMonthly: -0.014, weekendLift: 1.08 },

  // Dairy (5) - Sahyadri Dairy Collective (fast & reliable: ~92% on-time)
  { skuId: 'SKU-301', productName: 'Fresh Full Cream Milk 1L', category: 'Dairy', supplier: 'Sahyadri Dairy Collective', unitCost: 48, sellingPrice: 66, currentStock: 115, leadTimeDays: 2, promisedLeadTimeDays: 2, leadTimeSamples: [2, 2, 2, 2], expiryOffsetDays: 5, baseDailyDemand: 41.0, volatility: 0.07, trendMonthly: 0.022, weekendLift: 1.14 },
  { skuId: 'SKU-302', productName: 'Cultured Unsalted Butter 500g', category: 'Dairy', supplier: 'Sahyadri Dairy Collective', unitCost: 215, sellingPrice: 285, currentStock: 92, leadTimeDays: 3, promisedLeadTimeDays: 3, leadTimeSamples: [3, 3, 3, 3], expiryOffsetDays: 18, baseDailyDemand: 8.0, volatility: 0.12, trendMonthly: 0.018, weekendLift: 1.18 },
  { skuId: 'SKU-303', productName: 'Greek Yogurt Plain 400g', category: 'Dairy', supplier: 'Sahyadri Dairy Collective', unitCost: 85, sellingPrice: 125, currentStock: 190, leadTimeDays: 3, promisedLeadTimeDays: 3, leadTimeSamples: [3, 4, 3, 3], expiryOffsetDays: 10, baseDailyDemand: 9.2, volatility: 0.2, trendMonthly: 0.024, weekendLift: 1.16 },
  { skuId: 'SKU-304', productName: 'Artisan Paneer Block 200g', category: 'Dairy', supplier: 'Sahyadri Dairy Collective', unitCost: 68, sellingPrice: 98, currentStock: 108, leadTimeDays: 2, promisedLeadTimeDays: 2, leadTimeSamples: [2, 2, 2, 2], expiryOffsetDays: 6, baseDailyDemand: 10.6, volatility: 0.22, trendMonthly: 0.016, weekendLift: 1.26 },
  { skuId: 'SKU-305', productName: 'Imported Aged Cheddar 250g', category: 'Dairy', supplier: 'Apex FMCG Distributors', unitCost: 290, sellingPrice: 440, currentStock: 196, leadTimeDays: 12, promisedLeadTimeDays: 7, leadTimeSamples: [10, 14, 13, 12], expiryOffsetDays: 26, baseDailyDemand: 1.65, volatility: 0.48, trendMonthly: -0.018, weekendLift: 1.1 },

  // Snacks & Staples (5) - Apex FMCG Distributors (frequent supplier delays)
  { skuId: 'SKU-401', productName: 'Roasted California Almonds 500g', category: 'Snacks & Staples', supplier: 'Apex FMCG Distributors', unitCost: 340, sellingPrice: 475, currentStock: 42, leadTimeDays: 8, promisedLeadTimeDays: 5, leadTimeSamples: [7, 9, 8, 10], expiryOffsetDays: 115, baseDailyDemand: 8.4, volatility: 0.21, trendMonthly: 0.026, weekendLift: 1.22 },
  { skuId: 'SKU-402', productName: 'Multigrain Oats Pack 1kg', category: 'Snacks & Staples', supplier: 'Apex FMCG Distributors', unitCost: 130, sellingPrice: 185, currentStock: 155, leadTimeDays: 7, promisedLeadTimeDays: 5, leadTimeSamples: [6, 8, 7, 9], expiryOffsetDays: 90, baseDailyDemand: 8.6, volatility: 0.11, trendMonthly: 0.018, weekendLift: 1.1 },
  { skuId: 'SKU-403', productName: 'Dark Chocolate 70% Bar 100g', category: 'Snacks & Staples', supplier: 'Apex FMCG Distributors', unitCost: 95, sellingPrice: 150, currentStock: 265, leadTimeDays: 8, promisedLeadTimeDays: 5, leadTimeSamples: [7, 9, 8, 8], expiryOffsetDays: 13, baseDailyDemand: 11.2, volatility: 0.4, trendMonthly: 0.022, weekendLift: 1.24 },
  { skuId: 'SKU-404', productName: 'Sea Salt Kettle Chips 150g', category: 'Snacks & Staples', supplier: 'Apex FMCG Distributors', unitCost: 42, sellingPrice: 70, currentStock: 340, leadTimeDays: 6, promisedLeadTimeDays: 4, leadTimeSamples: [5, 7, 6, 8], expiryOffsetDays: 29, baseDailyDemand: 14.2, volatility: 0.23, trendMonthly: 0.016, weekendLift: 1.28 },
  { skuId: 'SKU-405', productName: 'Truffle Flavored Popcorn 120g', category: 'Snacks & Staples', supplier: 'Apex FMCG Distributors', unitCost: 115, sellingPrice: 180, currentStock: 162, leadTimeDays: 9, promisedLeadTimeDays: 6, leadTimeSamples: [8, 10, 9, 11], expiryOffsetDays: 19, baseDailyDemand: 2.0, volatility: 0.46, trendMonthly: -0.016, weekendLift: 1.16 },

  // Personal Care (5) - Vindhya Personal Care (non-perishable, reliable on-time ~88%)
  { skuId: 'SKU-501', productName: 'Herbal Aloe Shampoo 500ml', category: 'Personal Care', supplier: 'Vindhya Personal Care', unitCost: 185, sellingPrice: 280, currentStock: 34, leadTimeDays: 6, promisedLeadTimeDays: 6, leadTimeSamples: [6, 6, 6, 7], expiryOffsetDays: null, baseDailyDemand: 5.9, volatility: 0.12, trendMonthly: 0.02, weekendLift: 1.12 },
  { skuId: 'SKU-502', productName: 'Shea Butter Body Lotion 400ml', category: 'Personal Care', supplier: 'Vindhya Personal Care', unitCost: 170, sellingPrice: 265, currentStock: 72, leadTimeDays: 6, promisedLeadTimeDays: 6, leadTimeSamples: [6, 6, 7, 6], expiryOffsetDays: null, baseDailyDemand: 5.4, volatility: 0.21, trendMonthly: 0.02, weekendLift: 1.12 },
  { skuId: 'SKU-503', productName: 'Sensitive Care Toothpaste 200g', category: 'Personal Care', supplier: 'Vindhya Personal Care', unitCost: 82, sellingPrice: 125, currentStock: 230, leadTimeDays: 5, promisedLeadTimeDays: 5, leadTimeSamples: [5, 5, 5, 5], expiryOffsetDays: null, baseDailyDemand: 7.4, volatility: 0.08, trendMonthly: 0.016, weekendLift: 1.08 },
  { skuId: 'SKU-504', productName: 'Activated Charcoal Face Wash 150ml', category: 'Personal Care', supplier: 'Vindhya Personal Care', unitCost: 110, sellingPrice: 180, currentStock: 142, leadTimeDays: 5, promisedLeadTimeDays: 5, leadTimeSamples: [5, 5, 6, 5], expiryOffsetDays: null, baseDailyDemand: 4.8, volatility: 0.41, trendMonthly: 0.018, weekendLift: 1.16 },
  { skuId: 'SKU-505', productName: 'Luxury Sandalwood Beard Oil 50ml', category: 'Personal Care', supplier: 'Vindhya Personal Care', unitCost: 210, sellingPrice: 360, currentStock: 168, leadTimeDays: 7, promisedLeadTimeDays: 7, leadTimeSamples: [7, 7, 7, 8], expiryOffsetDays: null, baseDailyDemand: 1.3, volatility: 0.49, trendMonthly: -0.022, weekendLift: 1.05 },
];

const SAMPLE_STORES = ['S001', 'S002', 'S003', 'S004', 'S005'] as const;
const VARIANT_PACKS = ['250g', '500g', '1kg', '2kg', '5kg', 'Family Pack', 'Refill', 'Value Jar', 'Select', 'Reserve'];
const VARIANT_ORIGINS = ['Classic', 'Organic', 'Artisan', 'Daily', 'Golden', 'Fresh', 'Heritage', 'Pure', 'Chef', 'Pantry'];

function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function gaussianRandom(rand: () => number): number {
  const u1 = Math.max(rand(), 1e-6);
  const u2 = rand();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

function addDaysUtc(baseDate: Date, days: number): string {
  const d = new Date(baseDate);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function generateSampleRetailDataset(skuCount = 25): {
  datasets: RawSkuDataset[];
  quality: DataQualityReport;
} {
  const historyDays = skuCount > 500 ? 120 : 365;
  const endDate = new Date(Date.UTC(2026, 11, 27));
  const startDate = new Date(endDate);
  startDate.setUTCDate(endDate.getUTCDate() - (historyDays - 1));

  const dates: string[] = new Array(historyDays);
  const dows: number[] = new Array(historyDays);
  const festivalFactors: number[] = new Array(historyDays);

  for (let i = 0; i < historyDays; i++) {
    const d = new Date(startDate);
    d.setUTCDate(startDate.getUTCDate() + i);
    dates[i] = d.toISOString().slice(0, 10);
    dows[i] = d.getUTCDay();
    const wavePos = skuCount > 500 ? i - 105 : i - 350;
    festivalFactors[i] = 1 + 0.14 * Math.exp(-Math.pow(wavePos / 36, 2));
  }

  const datasets: RawSkuDataset[] = new Array(skuCount);

  for (let skuIndex = 0; skuIndex < skuCount; skuIndex++) {
    const baseSeed = SKU_SEEDS[skuIndex % SKU_SEEDS.length];
    const batch = Math.floor(skuIndex / SKU_SEEDS.length);
    const rand = createSeededRandom(202612 + skuIndex * 997);

    const scaleFactor = batch === 0 ? 1 : 0.45 + rand() * 0.9;
    const stockJitter = batch === 0 ? 1 : 0.4 + rand() * 1.45;
    const skuId = batch === 0 ? baseSeed.skuId : `SKU-${String(1000 + skuIndex)}`;
    const productName =
      batch === 0
        ? baseSeed.productName
        : `${VARIANT_ORIGINS[skuIndex % VARIANT_ORIGINS.length]} ${baseSeed.productName.split(' ').slice(0, 2).join(' ')} ${
            VARIANT_PACKS[(skuIndex + batch) % VARIANT_PACKS.length]
          } #${batch}`;

    const history = new Array(historyDays);
    const baseDemand = baseSeed.baseDailyDemand * scaleFactor;
    const phaseOffset = skuIndex % 4;
    const totalWeeks = Math.ceil(historyDays / 7);
    const weekMultipliers = new Array<number>(totalWeeks);
    for (let w = 0; w < totalWeeks; w++) {
      if (baseSeed.volatility >= 0.35) {
        // Z-tier lumpy / intermittent weekly bursts (yields weekly CV ~1.05 - 1.40)
        const r = rand();
        weekMultipliers[w] = r > 0.72 ? 2.65 : r < 0.25 ? 0.12 : 0.55;
      } else if (baseSeed.volatility >= 0.18) {
        // Y-tier promo/payday elastic cycle (yields weekly CV ~0.58 - 0.85)
        const promoCycle = (w + phaseOffset) % 3 === 0;
        weekMultipliers[w] = promoCycle ? 1.85 : 0.58;
      } else {
        // X-tier steady everyday staples (yields weekly CV ~0.08 - 0.25)
        weekMultipliers[w] = 1 + (rand() - 0.5) * 0.14;
      }
    }

    for (let idx = 0; idx < historyDays; idx++) {
      const monthsFromStart = idx / 30.4;
      const trendFactor = Math.max(0.65, 1 + baseSeed.trendMonthly * (monthsFromStart - historyDays / 60.8));
      const dow = dows[idx];
      const isWeekend = dow === 0 || dow === 6;
      const isFriday = dow === 5;
      const dowFactor = isWeekend
        ? baseSeed.weekendLift
        : isFriday
        ? 1 + (baseSeed.weekendLift - 1) * 0.45
        : 0.95;

      const wIdx = Math.floor(idx / 7);
      const mean = baseDemand * trendFactor * dowFactor * festivalFactors[idx] * weekMultipliers[wIdx];
      const noise = gaussianRandom(rand) * Math.min(0.28, baseSeed.volatility * 0.75) * mean;
      const units = Math.max(0, Math.round(mean + noise));
      history[idx] = { date: dates[idx], units };
    }

    const expiryDate =
      baseSeed.expiryOffsetDays !== null
        ? addDaysUtc(endDate, baseSeed.expiryOffsetDays + (batch % 5) * 4)
        : null;

    datasets[skuIndex] = {
      skuId,
      productName,
      category: baseSeed.category,
      supplier: baseSeed.supplier,
      storeId: SAMPLE_STORES[skuIndex % SAMPLE_STORES.length],
      unitCost: baseSeed.unitCost,
      sellingPrice: baseSeed.sellingPrice,
      currentStock: Math.max(1, Math.round(baseSeed.currentStock * stockJitter)),
      leadTimeDays: baseSeed.leadTimeDays,
      promisedLeadTimeDays: baseSeed.promisedLeadTimeDays,
      leadTimeSamples: baseSeed.leadTimeSamples,
      expiryDate,
      history,
    };
  }

  const quality: DataQualityReport = {
    sourceName:
      skuCount > 500
        ? `Sample Retail Chain (${skuCount.toLocaleString('en-IN')} SKUs)`
        : 'Sample Retail Store (25 SKUs)',
    isSample: true,
    totalRows: skuCount * historyDays,
    cleanedRows: skuCount * historyDays,
    missingDatesFilled: 0,
    returnRowsCount: 0,
    returnUnitsTotal: 0,
    skuCount,
    dateStart: dates[0],
    dateEnd: dates[dates.length - 1],
    historyDays,
    hasDate: true,
    hasUnitsSold: true,
    hasCurrentStock: true,
    hasUnitCost: true,
    hasSellingPrice: true,
    hasCategory: true,
    hasLeadTime: true,
    hasSupplier: true,
    hasExpiryDate: true,
    autoFilledFields: [],
    missingEstimatedColumns: [],
    stores: [...SAMPLE_STORES],
  };

  return { datasets, quality };
}
