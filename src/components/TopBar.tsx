import { memo, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  ChevronDown,
  LogOut,
  Moon,
  Package,
  PanelLeft,
  Store,
  Sun,
  Upload,
  User,
} from 'lucide-react';
import type { DataQualityReport, WorkspaceSession } from '../types/inventory';

interface TopBarProps {
  quality: DataQualityReport;
  session: WorkspaceSession;
  sidebarOpen: boolean;
  storeFilter: string;
  availableStores: string[];
  theme: 'light' | 'dark';
  canGoBack: boolean;
  backStepsCount?: number;
  onGoBack: () => void;
  onToggleSidebar: () => void;
  onChangeStoreFilter: (storeId: string) => void;
  onToggleTheme: () => void;
  onUploadCsv: (file: File) => void;
  onOpenAuthModal: () => void;
  onSignOut: () => void;
}

export const TopBar = memo(function TopBar({
  quality,
  session,
  sidebarOpen,
  storeFilter,
  availableStores,
  theme,
  canGoBack,
  backStepsCount = 0,
  onGoBack,
  onToggleSidebar,
  onChangeStoreFilter,
  onToggleTheme,
  onUploadCsv,
  onOpenAuthModal,
  onSignOut,
}: TopBarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [menuOpen]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadCsv(file);
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const hasStores = availableStores.length > 0;

  return (
    <header className="bg-surface/95 backdrop-blur-sm border-b border-outline-variant sticky top-0 z-30">
      <div className="max-w-[1440px] mx-auto px-4 lg:px-6 h-14 flex items-center justify-between gap-4">
        {/* Zone 1: Back Arrow + Crisp Wordmark + Drawer Toggle */}
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            disabled={!canGoBack}
            onClick={onGoBack}
            aria-label="Go back one step"
            title={
              canGoBack
                ? `Back one step (${backStepsCount} in history)`
                : 'No previous step in history'
            }
            className={`inline-flex items-center gap-1.5 px-2.5 h-9 rounded-lg border text-label-sm transition-colors duration-150 shrink-0 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-primary ${
              canGoBack
                ? 'bg-surface-container-low text-on-surface border-outline-variant hover:bg-surface-container'
                : 'bg-surface-container-low/50 text-on-surface-variant/50 border-outline-variant/60 cursor-not-allowed'
            }`}
          >
            <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline font-label">Back</span>
          </button>

          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-primary text-on-primary flex items-center justify-center shrink-0 shadow-xs">
              <Package className="w-[17px] h-[17px]" aria-hidden="true" />
            </div>
            <div className="flex items-baseline gap-2.5 min-w-0">
              <h1 className="font-headline text-[17px] leading-tight text-on-surface whitespace-nowrap">
                StockPulse AI
              </h1>
              <span className="hidden md:inline font-mono text-[12px] text-on-surface-variant whitespace-nowrap tabular-nums">
                {quality.skuCount.toLocaleString('en-IN')} SKUs
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleSidebar}
            aria-label={sidebarOpen ? 'Hide Simulator & Dataset Drawer' : 'Open Simulator & Dataset Drawer'}
            aria-expanded={sidebarOpen}
            className={`inline-flex items-center gap-2 px-2.5 h-9 rounded-lg border text-label-sm transition-colors duration-150 shrink-0 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-primary ${
              sidebarOpen
                ? 'bg-primary-container text-on-primary-container border-primary/30'
                : 'bg-surface-container-low text-on-surface border-outline-variant hover:bg-surface-container'
            }`}
          >
            <PanelLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline font-label">Simulator</span>
          </button>
        </div>

        {/* Zone 2 & 3: Store Selector, Theme Switch, Single Primary Upload CTA, Account */}
        <div className="flex items-center gap-2.5 shrink-0">
          {/* Store / Branch Selector */}
          <div className="relative flex items-center">
            <Store
              className="w-3.5 h-3.5 text-on-surface-variant absolute left-2.5 pointer-events-none"
              aria-hidden="true"
            />
            <select
              aria-label="Select store or branch"
              value={hasStores ? storeFilter : 'ALL'}
              disabled={!hasStores}
              onChange={(e) => onChangeStoreFilter(e.target.value)}
              title={
                hasStores
                  ? 'Filter forecasts by Store / Branch'
                  : 'All Stores (upload CSV with Store_ID to filter branches)'
              }
              className="h-9 pl-8 pr-7 rounded-lg border border-outline-variant bg-surface-container-low font-body text-[13px] font-medium text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary disabled:opacity-65 whitespace-nowrap"
            >
              <option value="ALL">All Stores</option>
              {(hasStores ? availableStores : ['S001', 'S002', 'S003', 'S004', 'S005']).map((st) => (
                <option key={st} value={st} disabled={!hasStores}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          {/* Dark / Light Mode Toggle */}
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-outline-variant bg-surface-container-low text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors duration-150 shrink-0 focus-visible:outline-2 focus-visible:outline-primary"
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4 text-status-low" aria-hidden="true" />
            ) : (
              <Moon className="w-4 h-4" aria-hidden="true" />
            )}
          </button>

          {/* Single Primary CTA: Upload CSV */}
          <div className="relative">
            <label
              htmlFor="csv-upload-input"
              className="inline-flex items-center justify-center gap-2 h-9 px-3.5 rounded-lg bg-primary text-on-primary font-label text-[13px] font-semibold shadow-xs hover:opacity-95 transition-opacity duration-150 whitespace-nowrap shrink-0 focus-within:ring-2 focus-within:ring-primary/30"
            >
              <Upload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Upload CSV</span>
            </label>
            <input
              ref={fileInputRef}
              id="csv-upload-input"
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={handleFileChange}
            />
          </div>

          {/* Account Menu */}
          <div ref={menuRef} className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              aria-label="Account and workspace menu"
              className="inline-flex items-center justify-center gap-1.5 h-9 px-2.5 rounded-lg bg-surface-container-low text-on-surface border border-outline-variant font-label text-[13px] hover:bg-surface-container transition-colors duration-150 whitespace-nowrap shrink-0"
            >
              <User className="w-3.5 h-3.5 text-on-surface-variant shrink-0" aria-hidden="true" />
              <span className="hidden md:inline max-w-[120px] truncate">
                {session.isDemo ? 'Demo Analyst' : session.workspaceName}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-on-surface-variant shrink-0" aria-hidden="true" />
            </button>

            {menuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-full mt-1.5 w-60 bg-surface border border-outline-variant rounded-xl shadow-lg py-1.5 z-50"
              >
                <div className="px-3.5 py-2 border-b border-outline-variant">
                  <p className="font-label text-label-sm text-on-surface truncate">
                    {session.workspaceName}
                  </p>
                  <p className="font-body text-body-sm text-on-surface-variant truncate">
                    {session.email} · {session.role}
                  </p>
                </div>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenAuthModal();
                  }}
                  className="w-full text-left px-3.5 py-2 flex items-center gap-2 font-body text-body-sm text-on-surface hover:bg-surface-container transition-colors"
                >
                  <Building2 className="w-4 h-4 text-on-surface-variant shrink-0" aria-hidden="true" />
                  <span>Switch Workspace</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onSignOut();
                  }}
                  className="w-full text-left px-3.5 py-2 flex items-center gap-2 font-body text-body-sm text-status-urgent-text hover:bg-status-urgent-bg transition-colors"
                >
                  <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Sign out</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
});
