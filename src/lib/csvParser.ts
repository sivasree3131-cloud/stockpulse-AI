import type {
  CanonicalField,
  ColumnMapping,
  DataQualityReport,
  RawSkuDataset,
} from '../types/inventory';

export const COLUMN_ALIASES: Record<CanonicalField, string[]> = {
  date: ['date', 'order_date', 'sale_date', 'txn_date', 'transaction_date', 'timestamp', 'day', 'period'],
  skuId: ['sku', 'sku_id', 'item_id', 'product_id', 'code', 'barcode', 'id', 'asin'],
  productName: ['product', 'product_name', 'item', 'item_name', 'title', 'name', 'description'],
  category: ['category', 'cat', 'group', 'department', 'type', 'brand', 'class'],
  unitsSold: ['units_sold', 'qty', 'quantity', 'sold', 'sales_qty', 'volume', 'demand', 'units'],
  unitCost: ['unit_cost', 'cost_per_unit', 'cogs', 'cost_price', 'purchase_price', 'buy_price', 'cost'],
  sellingPrice: ['selling_price', 'price', 'mrp', 'unit_price', 'sale_price', 'rate', 'revenue_per_unit'],
  currentStock: [
    'current_stock',
    'stock',
    'stock_on_hand',
    'soh',
    'on_hand',
    'inventory',
    'closing_stock',
    'available_qty',
    'balance',
  ],
  leadTimeDays: ['lead_time', 'lead_time_days', 'leadtime', 'lt_days', 'delivery_days', 'supplier_days'],
  supplier: ['supplier', 'vendor', 'supplier_name', 'vendor_name', 'distributor', 'manufacturer'],
  promisedLeadTimeDays: [
    'promised_lead_time',
    'promised_lead_time_days',
    'promised_lt',
    'sla_days',
    'expected_lead_time',
  ],
  expiryDate: ['expiry_date', 'expiry', 'exp_date', 'best_before', 'use_by', 'batch_expiry', 'shelf_life_date'],
  storeId: ['store_id', 'store', 'branch_id', 'branch', 'outlet', 'location', 'shop_id', 'warehouse'],
};

export interface CsvInspection {
  fileName: string;
  csvText: string;
  rawHeaders: string[];
  normalizedHeaders: string[];
  sampleRows: string[][];
  autoMapping: ColumnMapping;
  confidentMapping: boolean;
  totalDataRows: number;
}

export interface CsvParseResult {
  datasets: RawSkuDataset[];
  quality: DataQualityReport;
}

export function normalizeHeader(h: string): string {
  return h
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_')
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
}

export function splitCsvLine(line: string, delimiter = ','): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function detectDelimiter(headerLine: string): string {
  const candidates = [',', ';', '\t', '|'];
  let best = ',';
  let bestCount = 0;
  for (const delim of candidates) {
    const count = splitCsvLine(headerLine, delim).length;
    if (count > bestCount) {
      bestCount = count;
      best = delim;
    }
  }
  return best;
}

const MONTHS_MAP: Record<string, string> = {
  jan: '01',
  feb: '02',
  mar: '03',
  apr: '04',
  may: '05',
  jun: '06',
  jul: '07',
  aug: '08',
  sep: '09',
  sept: '09',
  oct: '10',
  nov: '11',
  dec: '12',
};

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1) return false;
  const maxDays = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return day <= maxDays;
}

export type DateOrderPreference = 'DMY' | 'MDY';

export function detectDateOrder(samples: string[]): DateOrderPreference {
  let dmyEvidence = 0;
  let mdyEvidence = 0;
  for (let i = 0; i < samples.length; i++) {
    const cleaned = samples[i].trim();
    if (!cleaned) continue;
    const m = cleaned.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(?:[T\s].*)?$/);
    if (!m) continue;
    const p1 = Number(m[1]);
    const p2 = Number(m[2]);
    if (p1 > 12 && p2 >= 1 && p2 <= 12) dmyEvidence++;
    else if (p2 > 12 && p1 >= 1 && p1 <= 12) mdyEvidence++;
  }
  return mdyEvidence > dmyEvidence ? 'MDY' : 'DMY';
}

export function parseDateValue(raw: string, preferredOrder: DateOrderPreference = 'DMY'): string | null {
  const cleaned = raw.trim();
  if (!cleaned) return null;

  // YYYY-MM-DD or YYYY/MM/DD or YYYY.MM.DD or ISO timestamp
  const ymd = cleaned.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s].*)?$/);
  if (ymd) {
    const y = Number(ymd[1]);
    const m = Number(ymd[2]);
    const d = Number(ymd[3]);
    if (isValidCalendarDate(y, m, d)) {
      return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // DD-MM-YYYY, DD/MM/YYYY, DD.MM.YYYY, or MM/DD/YYYY (with optional timestamp)
  const dmy = cleaned.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(?:[T\s].*)?$/);
  if (dmy) {
    const p1 = Number(dmy[1]);
    const p2 = Number(dmy[2]);
    let year = Number(dmy[3]);
    if (year < 100) year += year >= 70 ? 1900 : 2000;
    let day = p1;
    let month = p2;
    if (p1 > 12 && p2 <= 12) {
      day = p1;
      month = p2;
    } else if (p2 > 12 && p1 <= 12) {
      month = p1;
      day = p2;
    } else if (preferredOrder === 'MDY') {
      month = p1;
      day = p2;
    }
    if (isValidCalendarDate(year, month, day)) {
      return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  // DD MMM YYYY or DD-MMM-YYYY
  const dMonY = cleaned.match(/^(\d{1,2})[\s-]+([a-zA-Z]{3,4})[\s,-]+(\d{2,4})$/);
  if (dMonY) {
    const day = Number(dMonY[1]);
    const mon = MONTHS_MAP[dMonY[2].toLowerCase()];
    let year = Number(dMonY[3]);
    if (year < 100) year += year >= 70 ? 1900 : 2000;
    if (mon && isValidCalendarDate(year, Number(mon), day)) {
      return `${String(year).padStart(4, '0')}-${mon}-${String(day).padStart(2, '0')}`;
    }
  }

  // MMM DD, YYYY
  const monDY = cleaned.match(/^([a-zA-Z]{3,4})[\s-]+(\d{1,2})[\s,]+(\d{2,4})$/);
  if (monDY) {
    const mon = MONTHS_MAP[monDY[1].toLowerCase()];
    const day = Number(monDY[2]);
    let year = Number(monDY[3]);
    if (year < 100) year += year >= 70 ? 1900 : 2000;
    if (mon && isValidCalendarDate(year, Number(mon), day)) {
      return `${String(year).padStart(4, '0')}-${mon}-${String(day).padStart(2, '0')}`;
    }
  }

  const parsed = new Date(cleaned);
  if (!Number.isNaN(parsed.getTime()) && parsed.getUTCFullYear() >= 1990 && parsed.getUTCFullYear() <= 2100) {
    return parsed.toISOString().slice(0, 10);
  }

  return null;
}

export function parseNumeric(raw: string | undefined): number | null {
  if (raw === undefined || raw === null) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '-' || trimmed.toLowerCase() === 'na' || trimmed.toLowerCase() === 'n/a') {
    return null;
  }
  const isParenNeg = /^\(.*\)$/.test(trimmed);
  const cleaned = trimmed
    .replace(/(?:^|\s)(?:rs\.?|inr|usd|eur|gbp)(?=\s|\d|$)/gi, '')
    .replace(/(?<=\d)\s*(?:rs\.?|inr|usd|eur|gbp)$/gi, '')
    .replace(/[₹$€£,\s()]/g, '')
    .trim();
  if (!cleaned) return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n)) return null;
  return isParenNeg ? -Math.abs(n) : n;
}

export function hasMinimumRequiredMapping(mapping: ColumnMapping): boolean {
  const hasIdentifier = mapping.skuId !== undefined || mapping.productName !== undefined;
  const hasMetric = mapping.unitsSold !== undefined || mapping.currentStock !== undefined;
  return hasIdentifier && hasMetric;
}

export function autoMapHeaders(rawHeaders: string[]): {
  mapping: ColumnMapping;
  confident: boolean;
} {
  const normalized = rawHeaders.map(normalizeHeader);
  const mapping: ColumnMapping = {};
  const usedCols = new Set<number>();

  // Pass 1: exact alias matches in priority alias order (so unit_cost beats generic cost)
  (Object.keys(COLUMN_ALIASES) as CanonicalField[]).forEach((field) => {
    const aliases = COLUMN_ALIASES[field];
    for (let a = 0; a < aliases.length; a++) {
      const alias = aliases[a];
      const idx = normalized.findIndex((h, i) => !usedCols.has(i) && h === alias);
      if (idx !== -1) {
        mapping[field] = idx;
        usedCols.add(idx);
        break;
      }
    }
  });

  // Pass 2: scored soft token matches for unmapped fields (longest/word-boundary alias wins)
  interface FuzzyCandidate {
    field: CanonicalField;
    colIdx: number;
    score: number;
  }
  const candidates: FuzzyCandidate[] = [];
  (Object.keys(COLUMN_ALIASES) as CanonicalField[]).forEach((field) => {
    if (mapping[field] !== undefined) return;
    const aliases = COLUMN_ALIASES[field];
    normalized.forEach((h, colIdx) => {
      if (usedCols.has(colIdx) || !h) return;
      let bestScore = 0;
      for (let a = 0; a < aliases.length; a++) {
        const alias = aliases[a];
        if (alias.length < 3) continue;
        if (h.includes(alias) || alias.includes(h)) {
          const isWordBoundary = new RegExp(`(?:^|_)${alias}(?:_|$)`).test(h);
          const score = (isWordBoundary ? 1000 : 0) + alias.length * 10 + (aliases.length - a);
          if (score > bestScore) bestScore = score;
        }
      }
      if (bestScore > 0) {
        candidates.push({ field, colIdx, score: bestScore });
      }
    });
  });

  candidates.sort((a, b) => b.score - a.score);
  let usedFuzzyForRequired = false;
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    if (mapping[c.field] !== undefined || usedCols.has(c.colIdx)) continue;
    mapping[c.field] = c.colIdx;
    usedCols.add(c.colIdx);
    if (
      c.field === 'skuId' ||
      c.field === 'productName' ||
      c.field === 'unitsSold' ||
      c.field === 'currentStock'
    ) {
      usedFuzzyForRequired = true;
    }
  }

  const confident = hasMinimumRequiredMapping(mapping) && !usedFuzzyForRequired;
  return { mapping, confident };
}

export function inspectPosCsv(csvText: string, fileName: string): CsvInspection {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    throw new Error('CSV must contain a header row and at least one data row.');
  }

  const delimiter = detectDelimiter(lines[0]);
  const rawHeaders = splitCsvLine(lines[0], delimiter).map((h) => h.replace(/^\uFEFF/, '').trim());
  const normalizedHeaders = rawHeaders.map(normalizeHeader);
  const sampleRows = lines.slice(1, 5).map((l) => splitCsvLine(l, delimiter));
  const { mapping, confident } = autoMapHeaders(rawHeaders);

  return {
    fileName,
    csvText,
    rawHeaders,
    normalizedHeaders,
    sampleRows,
    autoMapping: mapping,
    confidentMapping: confident,
    totalDataRows: lines.length - 1,
  };
}

function slugifySkuId(name: string, index: number): string {
  const clean = name
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 12);
  return clean ? `SKU-${clean}` : `SKU-${String(index + 1).padStart(3, '0')}`;
}

export function parsePosCsvWithMapping(
  csvText: string,
  fileName: string,
  mapping: ColumnMapping,
  defaultLeadTimeDays = 7
): CsvParseResult {
  if (!hasMinimumRequiredMapping(mapping)) {
    throw new Error(
      'Please map at least a Product/SKU identifier (SKU_ID or Product_Name) and either Units_Sold or Current_Stock.'
    );
  }

  const lines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    throw new Error('CSV must contain a header row and at least one data row.');
  }

  const delimiter = detectDelimiter(lines[0]);

  const hasDateCol = mapping.date !== undefined;
  const hasUnitsSoldCol = mapping.unitsSold !== undefined;
  const hasCurrentStockCol = mapping.currentStock !== undefined;
  const hasUnitCostCol = mapping.unitCost !== undefined;
  const hasSellingPriceCol = mapping.sellingPrice !== undefined;
  const hasCategoryCol = mapping.category !== undefined;
  const hasLeadTimeCol = mapping.leadTimeDays !== undefined;
  const hasSupplierCol = mapping.supplier !== undefined;
  const hasPromisedLtCol = mapping.promisedLeadTimeDays !== undefined;
  const hasExpiryCol = mapping.expiryDate !== undefined;
  const hasStoreCol = mapping.storeId !== undefined;

  interface SkuBucket {
    skuId: string;
    productName: string;
    category: string;
    supplier: string;
    storeId?: string;
    unitCost: number | null;
    sellingPrice: number | null;
    currentStock: number | null;
    leadTimeDays: number;
    promisedLeadTimeDays: number | null;
    leadTimeSamples: number[];
    expiryDate: string | null;
    salesByDate: Map<string, number>;
    snapshotUnitsSold: number;
    lastDate: string;
  }

  const buckets = new Map<string, SkuBucket>();
  const storeSet = new Set<string>();
  let totalRows = 0;
  let cleanedRows = 0;
  let returnRowsCount = 0;
  let returnUnitsTotal = 0;
  let validDatesFound = 0;
  let globalMinDate = '9999-12-31';
  let globalMaxDate = '0000-01-01';

  // Pre-detect DMY vs MDY date column order so ambiguous dates like 01-02-2022 or 01/05/2022 stay consistent
  let dateOrder: DateOrderPreference = 'DMY';
  let expiryDateOrder: DateOrderPreference = 'DMY';
  if (hasDateCol || hasExpiryCol) {
    const sampleDateCells: string[] = [];
    const sampleExpiryCells: string[] = [];
    const scanLimit = Math.min(lines.length, 501);
    for (let i = 1; i < scanLimit; i++) {
      const cells = splitCsvLine(lines[i], delimiter);
      if (hasDateCol) sampleDateCells.push(cells[mapping.date!] ?? '');
      if (hasExpiryCol) sampleExpiryCells.push(cells[mapping.expiryDate!] ?? '');
    }
    if (hasDateCol) dateOrder = detectDateOrder(sampleDateCells);
    if (hasExpiryCol) expiryDateOrder = detectDateOrder(sampleExpiryCells);
  }

  for (let i = 1; i < lines.length; i++) {
    const cells = splitCsvLine(lines[i], delimiter);
    totalRows++;

    const rawSku = mapping.skuId !== undefined ? (cells[mapping.skuId] ?? '').trim() : '';
    const rawName = mapping.productName !== undefined ? (cells[mapping.productName] ?? '').trim() : '';
    if (!rawSku && !rawName) continue;

    const skuId = rawSku || slugifySkuId(rawName, i);
    const productName = rawName || rawSku;

    const rawCategory = hasCategoryCol ? (cells[mapping.category!] ?? '').trim() : '';
    const category = rawCategory || 'Uncategorized';

    const rawSupplier = hasSupplierCol ? (cells[mapping.supplier!] ?? '').trim() : '';
    const supplier = rawSupplier || 'Default Supplier';

    const rawStore = hasStoreCol ? (cells[mapping.storeId!] ?? '').trim() : '';
    if (rawStore) storeSet.add(rawStore);
    const bucketKey = rawStore ? `${rawStore}::${skuId}` : skuId;

    const parsedDate = hasDateCol ? parseDateValue(cells[mapping.date!] ?? '', dateOrder) : null;
    if (parsedDate) {
      validDatesFound++;
      if (parsedDate < globalMinDate) globalMinDate = parsedDate;
      if (parsedDate > globalMaxDate) globalMaxDate = parsedDate;
    }

    const parsedExpiry = hasExpiryCol
      ? parseDateValue(cells[mapping.expiryDate!] ?? '', expiryDateOrder)
      : null;

    let units = 0;
    if (hasUnitsSoldCol) {
      const parsedUnits = parseNumeric(cells[mapping.unitsSold!]);
      if (parsedUnits !== null && parsedUnits < 0) {
        returnRowsCount++;
        returnUnitsTotal += Math.abs(Math.round(parsedUnits));
        units = 0;
      } else {
        units = Math.max(0, Math.round(parsedUnits ?? 0));
      }
    }

    const parsedCost = hasUnitCostCol ? parseNumeric(cells[mapping.unitCost!]) : null;
    const unitCost = parsedCost !== null && parsedCost > 0 ? parsedCost : null;

    const parsedPrice = hasSellingPriceCol ? parseNumeric(cells[mapping.sellingPrice!]) : null;
    const sellingPrice = parsedPrice !== null && parsedPrice > 0 ? parsedPrice : null;

    const parsedStock = hasCurrentStockCol ? parseNumeric(cells[mapping.currentStock!]) : null;
    const currentStock = parsedStock !== null ? Math.max(0, Math.round(parsedStock)) : null;

    const parsedLeadTime = hasLeadTimeCol ? parseNumeric(cells[mapping.leadTimeDays!]) : null;
    const leadTimeDays =
      parsedLeadTime !== null && parsedLeadTime >= 1
        ? Math.min(90, Math.round(parsedLeadTime))
        : defaultLeadTimeDays;

    const parsedPromisedLt = hasPromisedLtCol ? parseNumeric(cells[mapping.promisedLeadTimeDays!]) : null;
    const promisedLt =
      parsedPromisedLt !== null && parsedPromisedLt >= 1
        ? Math.min(90, Math.round(parsedPromisedLt))
        : null;

    let bucket = buckets.get(bucketKey);
    if (!bucket) {
      bucket = {
        skuId,
        productName,
        category,
        supplier,
        storeId: rawStore || undefined,
        unitCost,
        sellingPrice,
        currentStock,
        leadTimeDays,
        promisedLeadTimeDays: promisedLt,
        leadTimeSamples: parsedLeadTime !== null && parsedLeadTime >= 1 ? [leadTimeDays] : [],
        expiryDate: parsedExpiry,
        salesByDate: new Map(),
        snapshotUnitsSold: units,
        lastDate: parsedDate ?? '',
      };
      buckets.set(bucketKey, bucket);
    } else {
      if (rawSupplier && bucket.supplier === 'Default Supplier') {
        bucket.supplier = rawSupplier;
      }
      if (parsedExpiry && (!bucket.expiryDate || parsedExpiry < bucket.expiryDate)) {
        bucket.expiryDate = parsedExpiry;
      }
      if (parsedLeadTime !== null && parsedLeadTime >= 1) {
        bucket.leadTimeSamples.push(leadTimeDays);
      }
      if (promisedLt !== null && bucket.promisedLeadTimeDays === null) {
        bucket.promisedLeadTimeDays = promisedLt;
      }
      if (parsedDate && parsedDate >= bucket.lastDate) {
        bucket.lastDate = parsedDate;
        if (currentStock !== null) bucket.currentStock = currentStock;
        if (unitCost !== null) bucket.unitCost = unitCost;
        if (sellingPrice !== null) bucket.sellingPrice = sellingPrice;
        if (parsedLeadTime !== null) bucket.leadTimeDays = leadTimeDays;
      } else {
        if (currentStock !== null && bucket.currentStock === null) bucket.currentStock = currentStock;
        if (unitCost !== null && bucket.unitCost === null) bucket.unitCost = unitCost;
        if (sellingPrice !== null && bucket.sellingPrice === null) bucket.sellingPrice = sellingPrice;
        if (!parsedDate) {
          bucket.snapshotUnitsSold += units;
        }
      }
    }

    if (parsedDate && hasUnitsSoldCol) {
      bucket.salesByDate.set(parsedDate, (bucket.salesByDate.get(parsedDate) ?? 0) + units);
    }

    cleanedRows++;
  }

  if (buckets.size === 0) {
    throw new Error('No valid product/SKU rows were found with the selected column mapping.');
  }

  const hasValidDates = hasDateCol && validDatesFound > 0 && globalMinDate <= globalMaxDate;
  const allDates: string[] = [];
  if (hasValidDates) {
    const end = new Date(`${globalMaxDate}T00:00:00Z`);
    let cursor = new Date(`${globalMinDate}T00:00:00Z`);
    const spanDays = Math.round((end.getTime() - cursor.getTime()) / 86_400_000);
    if (spanDays > 3650) {
      cursor = new Date(end.getTime());
      cursor.setUTCDate(cursor.getUTCDate() - 3650);
      globalMinDate = cursor.toISOString().slice(0, 10);
    }
    let safety = 0;
    while (cursor <= end && safety <= 3660) {
      allDates.push(cursor.toISOString().slice(0, 10));
      cursor.setUTCDate(cursor.getUTCDate() + 1);
      safety++;
    }
  }

  let missingDatesFilled = 0;
  let anyUnitCost = false;
  let anySellingPrice = false;
  let anyCurrentStock = false;
  let anyCategory = false;
  let anyLeadTime = false;
  let anySupplier = false;
  let anyExpiryDate = false;

  const skuIdCounts = new Map<string, number>();
  buckets.forEach((b) => {
    skuIdCounts.set(b.skuId, (skuIdCounts.get(b.skuId) ?? 0) + 1);
  });

  const datasets: RawSkuDataset[] = Array.from(buckets.values()).map((bucket) => {
    if (bucket.unitCost !== null) anyUnitCost = true;
    if (bucket.sellingPrice !== null) anySellingPrice = true;
    if (bucket.currentStock !== null) anyCurrentStock = true;
    if (bucket.category !== 'Uncategorized') anyCategory = true;
    if (hasLeadTimeCol) anyLeadTime = true;
    if (bucket.supplier !== 'Default Supplier') anySupplier = true;
    if (bucket.expiryDate !== null) anyExpiryDate = true;

    const history =
      hasValidDates && hasUnitsSoldCol
        ? allDates.map((date) => {
            const existing = bucket.salesByDate.get(date);
            if (existing === undefined) {
              missingDatesFilled++;
              return { date, units: 0 };
            }
            return { date, units: existing };
          })
        : [];

    const hasDupAcrossStores = (skuIdCounts.get(bucket.skuId) ?? 0) > 1 && bucket.storeId;
    const effectiveSkuId = hasDupAcrossStores ? `${bucket.skuId} (${bucket.storeId})` : bucket.skuId;

    return {
      skuId: effectiveSkuId,
      productName: bucket.productName,
      category: bucket.category,
      supplier: bucket.supplier,
      storeId: bucket.storeId,
      unitCost: bucket.unitCost,
      sellingPrice: bucket.sellingPrice,
      currentStock: bucket.currentStock,
      leadTimeDays: bucket.leadTimeDays,
      promisedLeadTimeDays: bucket.promisedLeadTimeDays,
      leadTimeSamples: bucket.leadTimeSamples.length > 0 ? bucket.leadTimeSamples : undefined,
      expiryDate: bucket.expiryDate,
      history,
      snapshotUnitsSold: !hasValidDates && hasUnitsSoldCol ? bucket.snapshotUnitsSold : null,
    };
  });

  const sortedStores = Array.from(storeSet).sort((a, b) => a.localeCompare(b));

  const autoFilledFields: string[] = [];
  const missingEstimatedColumns: string[] = [];
  if (!hasValidDates) {
    autoFilledFields.push('Date (snapshot mode)');
  }
  if (!anyCategory) autoFilledFields.push('Category → "Uncategorized"');
  if (!anyLeadTime) autoFilledFields.push(`Lead_Time_Days → ${defaultLeadTimeDays}d`);
  if (!anySupplier) autoFilledFields.push('Supplier → "Default Supplier"');
  if (!anyExpiryDate) autoFilledFields.push('Expiry_Date (not tracked)');
  if (!anyCurrentStock) {
    autoFilledFields.push('Current_Stock → estimated');
    missingEstimatedColumns.push('Current_Stock');
  }
  if (!anyUnitCost) {
    autoFilledFields.push('Unit_Cost → estimated');
    missingEstimatedColumns.push('Unit_Cost');
  }
  if (!anySellingPrice) {
    autoFilledFields.push('Selling_Price → estimated');
    missingEstimatedColumns.push('Selling_Price');
  }
  if (!hasUnitsSoldCol) {
    autoFilledFields.push('Units_Sold → estimated');
    missingEstimatedColumns.push('Units_Sold');
  }

  return {
    datasets,
    quality: {
      sourceName: fileName,
      isSample: false,
      totalRows,
      cleanedRows,
      missingDatesFilled,
      returnRowsCount,
      returnUnitsTotal,
      skuCount: datasets.length,
      dateStart: hasValidDates ? globalMinDate : 'Snapshot',
      dateEnd: hasValidDates ? globalMaxDate : 'Current',
      historyDays: hasValidDates ? allDates.length : 0,
      hasDate: hasValidDates,
      hasUnitsSold: hasUnitsSoldCol,
      hasCurrentStock: anyCurrentStock,
      hasUnitCost: anyUnitCost,
      hasSellingPrice: anySellingPrice,
      hasCategory: anyCategory,
      hasLeadTime: anyLeadTime,
      hasSupplier: anySupplier,
      hasExpiryDate: anyExpiryDate,
      autoFilledFields,
      missingEstimatedColumns,
      stores: sortedStores.length > 0 ? sortedStores : undefined,
    },
  };
}

export function parsePosCsv(csvText: string, fileName: string, defaultLeadTimeDays = 7): CsvParseResult {
  const inspection = inspectPosCsv(csvText, fileName);
  return parsePosCsvWithMapping(csvText, fileName, inspection.autoMapping, defaultLeadTimeDays);
}

export function buildSampleTemplateCsv(): string {
  const headers = [
    'Date',
    'SKU_ID',
    'Product_Name',
    'Category',
    'Units_Sold',
    'Unit_Cost',
    'Selling_Price',
    'Current_Stock',
    'Lead_Time_Days',
    'Supplier',
    'Promised_Lead_Time_Days',
    'Expiry_Date',
  ].join(',');

  const skus = [
    {
      skuId: 'SKU-101',
      productName: 'Basmati Rice 5kg',
      category: 'Groceries',
      unitCost: 280,
      sellingPrice: 390,
      closingStock: 62,
      leadTime: 5,
      promisedLt: 4,
      supplier: 'Kaveri Agro Foods',
      expiryDate: '2027-06-15',
      baseDemand: 15,
      weekendBoost: 4,
    },
    {
      skuId: 'SKU-201',
      productName: 'Filter Coffee Powder 500g',
      category: 'Beverages',
      unitCost: 215,
      sellingPrice: 295,
      closingStock: 44,
      leadTime: 7,
      promisedLt: 5,
      supplier: 'Deccan Beverages Co.',
      expiryDate: '2027-01-14',
      baseDemand: 11,
      weekendBoost: 3,
    },
    {
      skuId: 'SKU-301',
      productName: 'Fresh Full Cream Milk 1L',
      category: 'Dairy',
      unitCost: 48,
      sellingPrice: 66,
      closingStock: 360,
      leadTime: 2,
      promisedLt: 2,
      supplier: 'Sahyadri Dairy Collective',
      expiryDate: '2027-01-03',
      baseDemand: 41,
      weekendBoost: 7,
    },
    {
      skuId: 'SKU-401',
      productName: 'Roasted California Almonds 500g',
      category: 'Snacks & Staples',
      unitCost: 340,
      sellingPrice: 475,
      closingStock: 42,
      leadTime: 8,
      promisedLt: 4,
      supplier: 'Apex FMCG Distributors',
      expiryDate: '2027-01-18',
      baseDemand: 8,
      weekendBoost: 3,
    },
    {
      skuId: 'SKU-501',
      productName: 'Herbal Aloe Shampoo 500ml',
      category: 'Personal Care',
      unitCost: 185,
      sellingPrice: 280,
      closingStock: 156,
      leadTime: 7,
      promisedLt: 6,
      supplier: 'Vindhya Personal Care',
      expiryDate: '',
      baseDemand: 6,
      weekendBoost: 2,
    },
  ];

  const days = 30;
  const endDate = new Date(Date.UTC(2026, 11, 27));
  const startDate = new Date(endDate);
  startDate.setUTCDate(endDate.getUTCDate() - (days - 1));

  const rows: string[] = [];
  skus.forEach((sku, skuIdx) => {
    // Generate daily sales first so closingStock on day 29 matches target closingStock cleanly
    const dailyUnits: number[] = [];
    for (let d = 0; d < days; d++) {
      const cur = new Date(startDate);
      cur.setUTCDate(startDate.getUTCDate() + d);
      const dow = cur.getUTCDay();
      const isWeekend = dow === 0 || dow === 6;
      const isFriday = dow === 5;
      const pseudoNoise = Math.round(Math.sin(d * 1.9 + skuIdx * 2.3) * Math.max(1, sku.baseDemand * 0.14));
      const trend = Math.round((d / days) * Math.max(2, sku.baseDemand * 0.15));
      const units = Math.max(
        1,
        sku.baseDemand + (isWeekend ? sku.weekendBoost : isFriday ? 1 : 0) + trend + pseudoNoise
      );
      dailyUnits.push(units);
    }

    // Track stock backwards from target closingStock on final day
    const stocks = new Array<number>(days);
    stocks[days - 1] = sku.closingStock;
    for (let d = days - 2; d >= 0; d--) {
      // Simulate periodic store replenishment receipts so stock stays realistic
      const replenished = d % 10 === 4 ? sku.baseDemand * 10 : 0;
      stocks[d] = Math.max(10, stocks[d + 1] + dailyUnits[d + 1] - replenished);
    }

    for (let d = 0; d < days; d++) {
      const cur = new Date(startDate);
      cur.setUTCDate(startDate.getUTCDate() + d);
      const isoDate = cur.toISOString().slice(0, 10);
      rows.push(
        [
          isoDate,
          sku.skuId,
          sku.productName,
          sku.category,
          dailyUnits[d],
          sku.unitCost,
          sku.sellingPrice,
          stocks[d],
          sku.leadTime,
          sku.supplier,
          sku.promisedLt,
          sku.expiryDate,
        ].join(',')
      );
    }
  });

  return [headers, ...rows].join('\n');
}
