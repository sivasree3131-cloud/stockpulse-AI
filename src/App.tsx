import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Columns3,
  Download,
  X,
} from 'lucide-react';
import { ColumnMapperModal } from './components/ColumnMapperModal';
import { DeadStockTab } from './components/DeadStockTab';
import { ForecastExplorerTab } from './components/ForecastExplorerTab';
import { KpiRow } from './components/KpiRow';
import { LoginPage } from './components/LoginPage';
import { MorningBriefing } from './components/MorningBriefing';
import { PowerBiTab } from './components/PowerBiTab';
import { ReorderTab } from './components/ReorderTab';
import { RetailIntelligenceTab } from './components/RetailIntelligenceTab';
import { ScenarioSidebar } from './components/ScenarioSidebar';
import { TopBar } from './components/TopBar';
import { WorkspaceAuthModal } from './components/WorkspaceAuthModal';
import {
  buildSampleTemplateCsv,
  inspectPosCsv,
  parsePosCsvWithMapping,
  type CsvInspection,
} from './lib/csvParser';
import {
  computeClearanceUnlockSummary,
  computeSkuChartSeries,
  runForecastEngine,
} from './lib/forecastEngine';
import { downloadCsvString } from './lib/formatters';
import { generateSampleRetailDataset } from './lib/sampleData';
import type {
  ColumnMapping,
  DataQualityReport,
  ForecastSnapshot,
  ScenarioParams,
  SegmentCode,
  SkuChartSeries,
  StockStatus,
  WorkspaceSession,
  WorkspaceTab,
} from './types/inventory';
import type { WorkerRequest, WorkerResponse } from './workers/forecastWorker';

interface NavHistoryEntry {
  activeTab: WorkspaceTab;
  storeFilter: string;
  selectedSkuId: string;
  reorderSegment: SegmentCode | 'ALL';
  reorderStatus: 'ALL' | StockStatus;
}

function isSameNavEntry(a: NavHistoryEntry, b: NavHistoryEntry): boolean {
  return (
    a.activeTab === b.activeTab &&
    a.storeFilter === b.storeFilter &&
    a.selectedSkuId === b.selectedSkuId &&
    a.reorderSegment === b.reorderSegment &&
    a.reorderStatus === b.reorderStatus
  );
}

const STORAGE_KEY_SCENARIO = 'stockpulse_scenario_v1';
const STORAGE_KEY_MARKDOWNS = 'stockpulse_markdowns_v1';
const STORAGE_KEY_PBI_URL = 'stockpulse_pbi_url_v1';
const STORAGE_KEY_THEME = 'stockpulse_theme_v1';

function loadSavedTheme(): 'light' | 'dark' {
  try {
    return localStorage.getItem(STORAGE_KEY_THEME) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

const DEFAULT_SCENARIO: ScenarioParams = {
  demandSurgePct: 0,
  leadTimeDelayDays: 0,
  serviceLevel: '95%',
  budgetCapEnabled: false,
  budgetCapAmount: 75000,
  defaultLeadTimeDays: 7,
};

const DEMO_SESSION: WorkspaceSession = {
  email: 'demo@stockpulse.ai',
  workspaceName: 'Retail Store Preview',
  role: 'Demo Analyst',
  isDemo: true,
  signedInAt: '2026-12-28T00:00:00.000Z',
};

interface ToastState {
  message: string;
  tone: 'success' | 'error';
}

const WORKSPACE_TABS: Array<{ id: WorkspaceTab; label: string }> = [
  { id: 'reorder', label: 'Smart Reorder & PO Generator' },
  { id: 'explorer', label: 'SKU Forecast Explorer' },
  { id: 'deadstock', label: 'Dead Stock & Margin Radar' },
  { id: 'intelligence', label: 'Retail Intelligence' },
  { id: 'powerbi', label: 'Power BI Analytics Hub' },
];

function loadSavedScenario(): ScenarioParams {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SCENARIO);
    if (!raw) return DEFAULT_SCENARIO;
    const parsed = JSON.parse(raw) as Partial<ScenarioParams>;
    return {
      demandSurgePct:
        typeof parsed.demandSurgePct === 'number'
          ? Math.max(-20, Math.min(50, parsed.demandSurgePct))
          : 0,
      leadTimeDelayDays:
        typeof parsed.leadTimeDelayDays === 'number'
          ? Math.max(0, Math.min(10, parsed.leadTimeDelayDays))
          : 0,
      serviceLevel:
        parsed.serviceLevel === '90%' || parsed.serviceLevel === '95%' || parsed.serviceLevel === '99%'
          ? parsed.serviceLevel
          : '95%',
      budgetCapEnabled: Boolean(parsed.budgetCapEnabled),
      budgetCapAmount:
        typeof parsed.budgetCapAmount === 'number' && parsed.budgetCapAmount >= 0
          ? parsed.budgetCapAmount
          : 75000,
      defaultLeadTimeDays:
        typeof parsed.defaultLeadTimeDays === 'number' && parsed.defaultLeadTimeDays >= 1
          ? Math.min(60, parsed.defaultLeadTimeDays)
          : 7,
    };
  } catch {
    return DEFAULT_SCENARIO;
  }
}

function loadSavedMarkdowns(): Record<string, number> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_MARKDOWNS);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, number>;
  } catch {
    return {};
  }
}

function loadSavedPbiUrl(): string {
  try {
    return localStorage.getItem(STORAGE_KEY_PBI_URL) ?? '';
  } catch {
    return '';
  }
}

export default function App() {
  // Compute initial 25-SKU retail store dataset once synchronously so first paint is instant
  const initialBootstrap = useMemo(() => {
    const sample = generateSampleRetailDataset(25);
    const savedScenario = loadSavedScenario();
    const snap = runForecastEngine(sample.datasets, savedScenario, sample.quality);
    const firstSku = sample.datasets[0];
    const series = firstSku
      ? computeSkuChartSeries(firstSku, savedScenario, sample.quality)
      : null;
    return { sample, savedScenario, snap, series };
  }, []);

  const [scenario, setScenario] = useState<ScenarioParams>(initialBootstrap.savedScenario);
  const [snapshot, setSnapshot] = useState<ForecastSnapshot>(initialBootstrap.snap);
  const [quality, setQuality] = useState<DataQualityReport>(initialBootstrap.sample.quality);
  const [selectedSeries, setSelectedSeries] = useState<SkuChartSeries | null>(
    initialBootstrap.series
  );

  const [markdownOverrides, setMarkdownOverrides] = useState<Record<string, number>>(() =>
    loadSavedMarkdowns()
  );
  const clearanceSummary = useMemo(
    () => computeClearanceUnlockSummary(snapshot, markdownOverrides),
    [snapshot, markdownOverrides]
  );
  const [pbiEmbedUrl, setPbiEmbedUrl] = useState<string>(() => loadSavedPbiUrl());
  // Always start at the Login Page for a fresh session (no auto-login)
  const [session, setSession] = useState<WorkspaceSession | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [theme, setTheme] = useState<'light' | 'dark'>(() => loadSavedTheme());
  const [storeFilter, setStoreFilter] = useState<string>('ALL');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [warningExpanded, setWarningExpanded] = useState(false);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('reorder');
  const [reorderSegment, setReorderSegment] = useState<SegmentCode | 'ALL'>('ALL');
  const [reorderStatus, setReorderStatus] = useState<'ALL' | StockStatus>('ALL');
  const [selectedSkuId, setSelectedSkuId] = useState<string>(
    initialBootstrap.snap.skus[0]?.skuId ?? 'SKU-101'
  );
  const [navHistory, setNavHistory] = useState<NavHistoryEntry[]>([]);
  const [pendingInspection, setPendingInspection] = useState<CsvInspection | null>(null);
  const [lastInspection, setLastInspection] = useState<CsvInspection | null>(null);
  const [lastMapping, setLastMapping] = useState<ColumnMapping | undefined>(undefined);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isExportingFact, setIsExportingFact] = useState(false);
  const [processingLabel, setProcessingLabel] = useState<string>('');
  const [toast, setToast] = useState<ToastState | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const requestIdRef = useRef(0);
  const scenarioTimerRef = useRef<number | null>(null);
  const latestScenarioRef = useRef(scenario);
  const latestSelectedSkuRef = useRef(selectedSkuId);
  const latestStoreFilterRef = useRef(storeFilter);
  const navStateRef = useRef<NavHistoryEntry>({
    activeTab,
    storeFilter,
    selectedSkuId,
    reorderSegment,
    reorderStatus,
  });
  const skipFirstRecomputeRef = useRef(true);

  latestScenarioRef.current = scenario;
  latestSelectedSkuRef.current = selectedSkuId;
  latestStoreFilterRef.current = storeFilter;
  navStateRef.current = {
    activeTab,
    storeFilter,
    selectedSkuId,
    reorderSegment,
    reorderStatus,
  };

  const showToast = useCallback((message: string, tone: 'success' | 'error' = 'success') => {
    setToast({ message, tone });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 4800);
  }, []);

  const postToWorker = useCallback((payload: WorkerRequest) => {
    if (workerRef.current) {
      workerRef.current.postMessage(payload);
    }
  }, []);

  // Initialize Web Worker once and seed initial 25-SKU sample quietly inside worker
  useEffect(() => {
    const worker = new Worker(new URL('./workers/forecastWorker.ts', import.meta.url), {
      type: 'module',
    });
    workerRef.current = worker;

    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const msg = event.data;
      if (msg.type === 'DATASET_READY') {
        if (msg.requestId !== requestIdRef.current && msg.requestId !== 0) {
          // Ignore stale responses from earlier rapid slider moves
          return;
        }
        setSnapshot(msg.snapshot);
        setQuality(msg.quality);
        setSelectedSeries(msg.selectedSeries);
        setIsProcessing(false);
        setProcessingLabel('');
        if (
          msg.snapshot.skus.length > 0 &&
          !msg.snapshot.skus.some((s) => s.skuId === latestSelectedSkuRef.current)
        ) {
          setSelectedSkuId(msg.snapshot.skus[0].skuId);
        }
      } else if (msg.type === 'CSV_INSPECTED') {
        setIsProcessing(false);
        setProcessingLabel('');
        const insp = msg.inspection;
        if (insp.confidentMapping) {
          const reqId = ++requestIdRef.current;
          setIsProcessing(true);
          setProcessingLabel(`Processing ${insp.totalDataRows.toLocaleString('en-IN')} rows...`);
          setLastInspection(insp);
          setLastMapping(insp.autoMapping);
          setStoreFilter('ALL');
          setReorderSegment('ALL');
          setReorderStatus('ALL');
          setNavHistory([]);
          setMarkdownOverrides({});
          setActiveTab('reorder');
          worker.postMessage({
            type: 'APPLY_MAPPING',
            requestId: reqId,
            csvText: insp.csvText,
            fileName: insp.fileName,
            mapping: insp.autoMapping,
            params: latestScenarioRef.current,
            selectedSkuId: latestSelectedSkuRef.current,
            storeFilter: 'ALL',
          } satisfies WorkerRequest);

          const notes: string[] = [];
          if (insp.autoMapping.date === undefined) notes.push('snapshot mode');
          showToast(
            `Loaded ${insp.fileName}${notes.length > 0 ? ` (${notes.join(' · ')})` : ''}.`,
            'success'
          );
        } else {
          setPendingInspection(insp);
        }
      } else if (msg.type === 'SKU_SERIES_READY') {
        setSelectedSeries(msg.series);
      } else if (msg.type === 'FACT_CSV_READY') {
        setIsExportingFact(false);
        downloadCsvString('Fact_Daily_Forecasts.csv', msg.csvContent);
        showToast(
          `Downloaded Fact_Daily_Forecasts.csv (${msg.rowCount.toLocaleString('en-IN')} rows).`,
          'success'
        );
      } else if (msg.type === 'ERROR') {
        setIsProcessing(false);
        setIsExportingFact(false);
        setProcessingLabel('');
        showToast(msg.message, 'error');
      }
    };

    // Seed worker silently with initial 25-SKU sample (requestId 0)
    worker.postMessage({
      type: 'LOAD_SAMPLE',
      requestId: 0,
      skuCount: 25,
      params: initialBootstrap.savedScenario,
      selectedSkuId: initialBootstrap.snap.skus[0]?.skuId,
    } satisfies WorkerRequest);

    return () => {
      worker.terminate();
      workerRef.current = null;
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (scenarioTimerRef.current !== null) window.clearTimeout(scenarioTimerRef.current);
    };
  }, [initialBootstrap, showToast]);

  // Persist scenario, markdowns, PBI URL, session
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_SCENARIO, JSON.stringify(scenario));
    } catch {
      // ignore
    }
  }, [scenario]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_MARKDOWNS, JSON.stringify(markdownOverrides));
    } catch {
      // ignore
    }
  }, [markdownOverrides]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_PBI_URL, pbiEmbedUrl);
    } catch {
      // ignore
    }
  }, [pbiEmbedUrl]);

  // Sync theme class on <html> and persist preference
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem(STORAGE_KEY_THEME, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  // Allow Escape key to close topmost modal/drawer or exit SKU detail view
  useEffect(() => {
    if (!session) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (pendingInspection) {
        setPendingInspection(null);
      } else if (authModalOpen) {
        setAuthModalOpen(false);
      } else if (sidebarOpen) {
        setSidebarOpen(false);
      } else if (activeTab === 'explorer') {
        const prev = navStateRef.current;
        const next: NavHistoryEntry = { ...prev, activeTab: 'reorder' };
        if (!isSameNavEntry(prev, next)) {
          setNavHistory((hist) => [...hist.slice(-29), prev]);
          setActiveTab('reorder');
        }
      }
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [session, pendingInspection, authModalOpen, sidebarOpen, activeTab]);

  // Recompute forecast in worker when What-If Simulator params or store filter change
  useEffect(() => {
    if (skipFirstRecomputeRef.current) {
      skipFirstRecomputeRef.current = false;
      return;
    }
    if (scenarioTimerRef.current !== null) {
      window.clearTimeout(scenarioTimerRef.current);
    }
    scenarioTimerRef.current = window.setTimeout(() => {
      const reqId = ++requestIdRef.current;
      postToWorker({
        type: 'RECOMPUTE',
        requestId: reqId,
        params: scenario,
        selectedSkuId: latestSelectedSkuRef.current,
        storeFilter,
      });
    }, 70);
  }, [scenario, storeFilter, postToWorker]);

  const handleLoadSample = useCallback(
    (skuCount = 25) => {
      const reqId = ++requestIdRef.current;
      setIsProcessing(true);
      setProcessingLabel(
        skuCount >= 1000
          ? `Generating ${skuCount.toLocaleString('en-IN')}-SKU forecast matrix...`
          : 'Loading sample retail store data...'
      );
      setMarkdownOverrides({});
      setStoreFilter('ALL');
      setReorderSegment('ALL');
      setReorderStatus('ALL');
      setNavHistory([]);
      setLastInspection(null);
      setLastMapping(undefined);
      postToWorker({
        type: 'LOAD_SAMPLE',
        requestId: reqId,
        skuCount,
        params: latestScenarioRef.current,
        storeFilter: 'ALL',
      });
      showToast(
        skuCount >= 1000
          ? `Loaded ${skuCount.toLocaleString('en-IN')}-SKU retail chain preview.`
          : 'Loaded sample retail store dataset (25 SKUs · 12-month POS history).',
        'success'
      );
    },
    [postToWorker, showToast]
  );

  const handleUploadCsv = useCallback(
    (file: File) => {
      const reader = new FileReader();
      setIsProcessing(true);
      setProcessingLabel(`Inspecting ${file.name}...`);
      reader.onload = () => {
        try {
          const text = typeof reader.result === 'string' ? reader.result : '';
          const reqId = ++requestIdRef.current;
          if (workerRef.current) {
            postToWorker({
              type: 'INSPECT_CSV',
              requestId: reqId,
              csvText: text,
              fileName: file.name,
            });
          } else {
            const insp = inspectPosCsv(text, file.name);
            setIsProcessing(false);
            if (insp.confidentMapping) {
              const parsed = parsePosCsvWithMapping(
                insp.csvText,
                insp.fileName,
                insp.autoMapping,
                latestScenarioRef.current.defaultLeadTimeDays
              );
              setSnapshot(runForecastEngine(parsed.datasets, latestScenarioRef.current, parsed.quality));
              setQuality(parsed.quality);
            } else {
              setPendingInspection(insp);
            }
          }
        } catch (err) {
          setIsProcessing(false);
          setProcessingLabel('');
          const msg = err instanceof Error ? err.message : 'Could not parse the uploaded CSV file.';
          showToast(msg, 'error');
        }
      };
      reader.onerror = () => {
        setIsProcessing(false);
        setProcessingLabel('');
        showToast('Failed to read the selected CSV file.', 'error');
      };
      reader.readAsText(file);
    },
    [postToWorker, showToast]
  );

  const handleApplyManualMapping = useCallback(
    (mapping: ColumnMapping) => {
      if (!pendingInspection) return;
      const reqId = ++requestIdRef.current;
      setIsProcessing(true);
      setProcessingLabel(`Applying column mapping to ${pendingInspection.fileName}...`);
      setLastInspection(pendingInspection);
      setLastMapping(mapping);
      setStoreFilter('ALL');
      setReorderSegment('ALL');
      setReorderStatus('ALL');
      setNavHistory([]);
      setMarkdownOverrides({});
      setActiveTab('reorder');
      postToWorker({
        type: 'APPLY_MAPPING',
        requestId: reqId,
        csvText: pendingInspection.csvText,
        fileName: pendingInspection.fileName,
        mapping,
        params: latestScenarioRef.current,
        selectedSkuId: latestSelectedSkuRef.current,
        storeFilter: 'ALL',
      });
      setPendingInspection(null);
      showToast(`Applied column mapping to ${pendingInspection.fileName}.`, 'success');
    },
    [pendingInspection, postToWorker, showToast]
  );

  const requestSkuSeries = useCallback(
    (skuId: string) => {
      const reqId = ++requestIdRef.current;
      postToWorker({
        type: 'GET_SKU_SERIES',
        requestId: reqId,
        skuId,
        params: latestScenarioRef.current,
      });
    },
    [postToWorker]
  );

  const navigateWithHistory = useCallback(
    (patch: Partial<NavHistoryEntry>) => {
      const prev = navStateRef.current;
      const next: NavHistoryEntry = { ...prev, ...patch };
      if (isSameNavEntry(prev, next)) return;

      setNavHistory((hist) => [...hist.slice(-29), prev]);

      if (next.activeTab !== prev.activeTab) setActiveTab(next.activeTab);
      if (next.storeFilter !== prev.storeFilter) setStoreFilter(next.storeFilter);
      if (next.reorderSegment !== prev.reorderSegment) setReorderSegment(next.reorderSegment);
      if (next.reorderStatus !== prev.reorderStatus) setReorderStatus(next.reorderStatus);
      if (next.selectedSkuId !== prev.selectedSkuId) {
        setSelectedSkuId(next.selectedSkuId);
        requestSkuSeries(next.selectedSkuId);
      }
    },
    [requestSkuSeries]
  );

  const handleGoBack = useCallback(() => {
    if (navHistory.length === 0) return;
    const previous = navHistory[navHistory.length - 1];
    const current = navStateRef.current;
    setNavHistory((hist) => hist.slice(0, -1));

    setActiveTab(previous.activeTab);
    setStoreFilter(previous.storeFilter);
    setReorderSegment(previous.reorderSegment);
    setReorderStatus(previous.reorderStatus);
    if (previous.selectedSkuId !== current.selectedSkuId) {
      setSelectedSkuId(previous.selectedSkuId);
      requestSkuSeries(previous.selectedSkuId);
    }
  }, [navHistory, requestSkuSeries]);

  const handleBackToDashboard = useCallback(() => {
    navigateWithHistory({ activeTab: 'reorder' });
  }, [navigateWithHistory]);

  const handleSelectSku = useCallback(
    (skuId: string) => {
      navigateWithHistory({ selectedSkuId: skuId });
    },
    [navigateWithHistory]
  );

  const handleInspectSku = useCallback(
    (skuId: string) => {
      navigateWithHistory({ activeTab: 'explorer', selectedSkuId: skuId });
    },
    [navigateWithHistory]
  );

  const handleMarkdownChange = useCallback((skuId: string, pct: number) => {
    setMarkdownOverrides((prev) => ({
      ...prev,
      [skuId]: pct,
    }));
  }, []);

  const handleDownloadFactCsv = useCallback(() => {
    setIsExportingFact(true);
    const reqId = ++requestIdRef.current;
    postToWorker({
      type: 'EXPORT_FACT_CSV',
      requestId: reqId,
      params: latestScenarioRef.current,
      storeFilter: latestStoreFilterRef.current,
    });
  }, [postToWorker]);

  const handleTabKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      navigateWithHistory({ activeTab: WORKSPACE_TABS[(idx + 1) % WORKSPACE_TABS.length].id });
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      navigateWithHistory({
        activeTab: WORKSPACE_TABS[(idx - 1 + WORKSPACE_TABS.length) % WORKSPACE_TABS.length].id,
      });
    }
  };

  const handleDownloadTemplate = useCallback(() => {
    downloadCsvString('StockPulse_Sample_Template.csv', buildSampleTemplateCsv());
    showToast(
      'Downloaded StockPulse_Sample_Template.csv (includes Stock, Cost, Supplier & Expiry_Date).',
      'success'
    );
  }, [showToast]);

  const handleSignOut = useCallback(() => {
    setAuthModalOpen(false);
    setSession(null);
    showToast('Signed out of StockPulse AI.', 'success');
  }, [showToast]);

  const toastElement = toast ? (
    <div
      role={toast.tone === 'error' ? 'alert' : 'status'}
      className={`fixed bottom-4 right-4 z-50 max-w-md flex items-center gap-2.5 px-4 py-3 rounded-lg border shadow-sm text-body-sm ${
        toast.tone === 'error'
          ? 'bg-status-urgent-bg border-status-urgent/30 text-status-urgent-text'
          : 'bg-surface border-outline-variant text-on-surface'
      }`}
    >
      {toast.tone === 'error' ? (
        <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
      ) : (
        <CheckCircle2 className="w-4 h-4 text-status-healthy shrink-0" aria-hidden="true" />
      )}
      <span className="flex-1">{toast.message}</span>
      <button
        type="button"
        onClick={() => setToast(null)}
        aria-label="Dismiss notification"
        className="text-on-surface-variant hover:text-on-surface shrink-0"
      >
        <X className="w-4 h-4" aria-hidden="true" />
      </button>
    </div>
  ) : null;

  if (!session) {
    return (
      <>
        <LoginPage
          onAuthenticate={(nextSession, msg) => {
            setSession(nextSession);
            showToast(msg, 'success');
          }}
        />
        {toastElement}
      </>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-background text-on-background">
      <TopBar
        quality={quality}
        session={session}
        sidebarOpen={sidebarOpen}
        storeFilter={storeFilter}
        availableStores={quality.stores ?? []}
        theme={theme}
        canGoBack={navHistory.length > 0}
        backStepsCount={navHistory.length}
        onGoBack={handleGoBack}
        onToggleSidebar={() => setSidebarOpen((open) => !open)}
        onChangeStoreFilter={(nextStore) => {
          navigateWithHistory({ storeFilter: nextStore });
          showToast(
            nextStore === 'ALL'
              ? 'Showing all store branches combined.'
              : `Filtered forecasts to Store ${nextStore}.`,
            'success'
          );
        }}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        onUploadCsv={handleUploadCsv}
        onOpenAuthModal={() => setAuthModalOpen(true)}
        onSignOut={handleSignOut}
      />

      {/* Non-blocking background worker progress bar */}
      {isProcessing && (
        <div
          role="status"
          className="bg-surface-container border-b border-outline-variant px-4 lg:px-6 py-1.5 flex items-center gap-3 text-body-sm text-on-surface"
        >
          <div className="w-36 h-1.5 bg-surface-container-high rounded-full overflow-hidden shrink-0">
            <div className="h-full w-2/3 bg-primary animate-pulse rounded-full" />
          </div>
          <span className="truncate">{processingLabel || 'Updating demand forecasts...'}</span>
        </div>
      )}

      {/* Slide-over What-If Simulator & Dataset Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 flex" role="dialog" aria-modal="true" aria-label="Simulator and Dataset Drawer">
          <div
            className="fixed inset-0 bg-slate-950/35 backdrop-blur-[1px] transition-opacity"
            onClick={() => setSidebarOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full shadow-2xl">
            <ScenarioSidebar
              params={scenario}
              snapshot={snapshot}
              quality={quality}
              canRemapColumns={Boolean(lastInspection)}
              onChange={setScenario}
              onReset={() => {
                setScenario(DEFAULT_SCENARIO);
                showToast('Reset What-If Simulator to baseline parameters.', 'success');
              }}
              onClose={() => setSidebarOpen(false)}
              onLoadSample25={() => {
                setSidebarOpen(false);
                handleLoadSample(25);
              }}
              onLoad10kSample={() => {
                setSidebarOpen(false);
                handleLoadSample(10000);
              }}
              onTriggerUploadCsv={() => {
                setSidebarOpen(false);
                document.getElementById('csv-upload-input')?.click();
              }}
              onRemapColumns={() => {
                setSidebarOpen(false);
                if (lastInspection) {
                  setPendingInspection(lastInspection);
                }
              }}
              onDownloadTemplate={handleDownloadTemplate}
            />
          </div>
        </div>
      )}

      <div className="flex-1 max-w-[1440px] w-full mx-auto flex flex-col">
        <main className="flex-1 px-4 lg:px-6 py-5 flex flex-col gap-4 min-w-0">
          <MorningBriefing
            briefing={snapshot.briefing}
            snapshot={snapshot}
            onNavigateTab={(tab) => navigateWithHistory({ activeTab: tab })}
          />

          {/* Compact Single-Line Expandable Data-Quality Warning when optional columns are missing */}
          {snapshot.isEstimatedMode && (
            <div
              role="alert"
              className="bg-status-low-bg border border-status-low/35 rounded-xl px-4 py-2.5 text-body-sm text-status-low-text"
            >
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <p className="truncate font-body text-[13px]">
                    <span className="font-semibold">Estimated Mode:</span>{' '}
                    {snapshot.missingEstimatedColumns.join(' & ')} missing — items tagged{' '}
                    <span className="font-mono font-semibold">(Est.)</span> use default assumptions.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {lastInspection && (
                    <button
                      type="button"
                      onClick={() => setPendingInspection(lastInspection)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface border border-outline-variant text-on-surface font-label text-[11px] hover:bg-surface-container transition-colors whitespace-nowrap"
                    >
                      <Columns3 className="w-3 h-3" aria-hidden="true" />
                      <span>Remap Columns</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleDownloadTemplate}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface border border-outline-variant text-on-surface font-label text-[11px] hover:bg-surface-container transition-colors whitespace-nowrap"
                  >
                    <Download className="w-3 h-3" aria-hidden="true" />
                    <span>Template</span>
                  </button>
                  <button
                    type="button"
                    aria-expanded={warningExpanded}
                    onClick={() => setWarningExpanded((prev) => !prev)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-surface/60 font-label text-[11px] text-status-low-text transition-colors whitespace-nowrap"
                  >
                    {warningExpanded ? (
                      <>
                        <span>Hide</span>
                        <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                      </>
                    ) : (
                      <>
                        <span>Details</span>
                        <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </>
                    )}
                  </button>
                </div>
              </div>

              {warningExpanded && (
                <p className="mt-2 pt-2 border-t border-status-low/25 font-body text-[12px] text-status-low-text/90">
                  Reorder quantities, days cover, and PO costs tagged{' '}
                  <span className="font-mono font-semibold">(Est.)</span> use calculated baseline defaults rather than
                  audited stock/cost columns. Map your CSV columns or download the full 30-day sample template to
                  enable exact accounting numbers.
                </p>
              )}
            </div>
          )}

          <KpiRow snapshot={snapshot} params={scenario} />

          {/* Main Workspace (5 Tabs kept mounted for instant 0ms switching) */}
          <section className="flex flex-col">
            <div
              role="tablist"
              aria-label="Workspace modules"
              className="flex flex-wrap items-center gap-1 border-b border-outline-variant"
            >
              {WORKSPACE_TABS.map((tab, idx) => {
                const isSelected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    id={`tab-${tab.id}`}
                    aria-selected={isSelected}
                    aria-controls={`panel-${tab.id}`}
                    tabIndex={isSelected ? 0 : -1}
                    onClick={() => navigateWithHistory({ activeTab: tab.id })}
                    onKeyDown={(e) => handleTabKeyDown(e, idx)}
                    className={`px-4 py-2.5 rounded-t-xl font-label text-label-lg transition-colors whitespace-nowrap relative ${
                      isSelected
                        ? 'border border-b-0 border-outline-variant bg-surface text-primary font-semibold -mb-px'
                        : 'border border-transparent text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div
              role="tabpanel"
              id="panel-reorder"
              aria-labelledby="tab-reorder"
              hidden={activeTab !== 'reorder'}
              className="bg-surface border border-t-0 border-outline-variant rounded-b-xl rounded-tr-xl p-5 shadow-xs"
            >
              <ReorderTab
                snapshot={snapshot}
                params={scenario}
                activeSegment={reorderSegment}
                statusFilter={reorderStatus}
                onChangeSegment={(seg) => navigateWithHistory({ reorderSegment: seg })}
                onChangeStatusFilter={(st) => navigateWithHistory({ reorderStatus: st })}
                onClearFilters={() =>
                  navigateWithHistory({ reorderSegment: 'ALL', reorderStatus: 'ALL' })
                }
                onInspectSku={handleInspectSku}
                onNotify={(msg) => showToast(msg, 'success')}
              />
            </div>

            <div
              role="tabpanel"
              id="panel-explorer"
              aria-labelledby="tab-explorer"
              hidden={activeTab !== 'explorer'}
              className="bg-surface border border-t-0 border-outline-variant rounded-b-xl rounded-tr-xl p-5 shadow-xs"
            >
              <ForecastExplorerTab
                snapshot={snapshot}
                params={scenario}
                selectedSkuId={selectedSkuId}
                selectedSeries={selectedSeries}
                onSelectSku={handleSelectSku}
                onBackToDashboard={handleBackToDashboard}
              />
            </div>

            <div
              role="tabpanel"
              id="panel-deadstock"
              aria-labelledby="tab-deadstock"
              hidden={activeTab !== 'deadstock'}
              className="bg-surface border border-t-0 border-outline-variant rounded-b-xl rounded-tr-xl p-5 shadow-xs"
            >
              <DeadStockTab
                snapshot={snapshot}
                clearanceSummary={clearanceSummary}
                onChangeMarkdown={handleMarkdownChange}
                onNotify={(msg) => showToast(msg, 'success')}
                onBackToDashboard={handleBackToDashboard}
              />
            </div>

            <div
              role="tabpanel"
              id="panel-intelligence"
              aria-labelledby="tab-intelligence"
              hidden={activeTab !== 'intelligence'}
              className="bg-surface border border-t-0 border-outline-variant rounded-b-xl rounded-tr-xl p-5 shadow-xs"
            >
              <RetailIntelligenceTab
                snapshot={snapshot}
                clearanceSummary={clearanceSummary}
                onBackToDashboard={handleBackToDashboard}
              />
            </div>

            <div
              role="tabpanel"
              id="panel-powerbi"
              aria-labelledby="tab-powerbi"
              hidden={activeTab !== 'powerbi'}
              className="bg-surface border border-t-0 border-outline-variant rounded-b-xl rounded-tr-xl p-5 shadow-xs"
            >
              <PowerBiTab
                snapshot={snapshot}
                embedUrl={pbiEmbedUrl}
                isExportingFact={isExportingFact}
                onChangeEmbedUrl={setPbiEmbedUrl}
                onDownloadFactCsv={handleDownloadFactCsv}
                onInspectSku={handleInspectSku}
                onNotify={(msg) => showToast(msg, 'success')}
                onBackToDashboard={handleBackToDashboard}
              />
            </div>
          </section>
        </main>
      </div>

      {/* Column Mapper Modal Fallback */}
      {pendingInspection && (
        <ColumnMapperModal
          key={`${pendingInspection.fileName}-${pendingInspection.rawHeaders.join('|')}-${pendingInspection.totalDataRows}`}
          inspection={pendingInspection}
          initialMapping={
            lastInspection === pendingInspection ? lastMapping : undefined
          }
          onApply={handleApplyManualMapping}
          onCancel={() => setPendingInspection(null)}
        />
      )}

      {/* Workspace Switch Modal */}
      {authModalOpen && (
        <WorkspaceAuthModal
          session={session}
          onSignIn={(next) => {
            setSession(next);
            setAuthModalOpen(false);
            showToast(`Switched workspace to ${next.workspaceName} (${next.email}).`, 'success');
          }}
          onContinueDemo={() => {
            setSession(DEMO_SESSION);
            setAuthModalOpen(false);
            showToast('Active session: Demo Analyst.', 'success');
          }}
          onSignOut={handleSignOut}
          onClose={() => setAuthModalOpen(false)}
        />
      )}

      {/* Inline Toast Feedback */}
      {toastElement}
    </div>
  );
}
