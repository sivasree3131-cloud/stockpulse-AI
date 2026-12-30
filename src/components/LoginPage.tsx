import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  Eye,
  EyeOff,
  Grid3X3,
  Layers,
  Loader2,
  Package,
  TrendingUp,
  X,
} from 'lucide-react';
import type { WorkspaceSession } from '../types/inventory';

interface LoginPageProps {
  onAuthenticate: (session: WorkspaceSession, toastMessage: string) => void;
}

type AuthMode = 'signin' | 'signup';
type PendingAction = 'email' | 'google' | 'apple' | null;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const FEATURE_STATS = [
  { label: 'Forecast Engine', value: '30D + CI Bands', icon: TrendingUp },
  { label: 'Scale Tested', value: '10,000+ SKUs', icon: Layers },
  { label: 'Segmentation', value: 'ABC-XYZ Matrix', icon: Grid3X3 },
  { label: 'BI Integration', value: 'Live Charts & DAX', icon: BarChart3 },
];

export function LoginPage({ onAuthenticate }: LoginPageProps) {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [workspaceName, setWorkspaceName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingAction>(null);

  // Forgot password modal state
  const [resetOpen, setResetOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetSending, setResetSending] = useState(false);
  const [resetSentTo, setResetSentTo] = useState<string | null>(null);

  const authTimerRef = useRef<number | null>(null);
  const resetTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (authTimerRef.current !== null) window.clearTimeout(authTimerRef.current);
      if (resetTimerRef.current !== null) window.clearTimeout(resetTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!resetOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setResetOpen(false);
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [resetOpen]);

  const isBusy = pendingAction !== null;

  const completeAuth = (
    action: Exclude<PendingAction, null>,
    nextSession: WorkspaceSession,
    toastMessage: string
  ) => {
    setError(null);
    setPendingAction(action);
    if (authTimerRef.current !== null) window.clearTimeout(authTimerRef.current);
    authTimerRef.current = window.setTimeout(() => {
      setPendingAction(null);
      onAuthenticate(nextSession, toastMessage);
    }, 260);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy) return;

    const cleanEmail = email.trim();
    if (!cleanEmail || !EMAIL_PATTERN.test(cleanEmail)) {
      setError('Enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    const derivedWorkspace =
      workspaceName.trim() ||
      (mode === 'signup' ? 'New Retail Store' : 'Retail Store Preview');

    completeAuth(
      'email',
      {
        email: cleanEmail,
        workspaceName: derivedWorkspace,
        role: mode === 'signup' ? 'Store Owner' : 'Inventory Lead',
        isDemo: false,
        signedInAt: new Date().toISOString(),
      },
      mode === 'signup'
        ? `Account created for ${cleanEmail} — demo workspace ready.`
        : `Signed in as ${cleanEmail} — StockPulse AI workspace ready.`
    );
  };

  const handleOAuthDemo = (provider: 'google' | 'apple') => {
    if (isBusy) return;
    const providerLabel = provider === 'google' ? 'Google' : 'Apple';
    completeAuth(
      provider,
      {
        email: 'demo@stockpulse.ai',
        workspaceName: 'Retail Store Preview',
        role: 'Demo Analyst',
        isDemo: true,
        signedInAt: new Date().toISOString(),
      },
      `Signed in with ${providerLabel} — Demo Analyst session active.`
    );
  };

  const handleOpenReset = () => {
    setResetEmail(email.trim());
    setResetError(null);
    setResetSentTo(null);
    setResetOpen(true);
  };

  const handleResetSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (resetSending) return;
    const clean = resetEmail.trim();
    if (!clean || !EMAIL_PATTERN.test(clean)) {
      setResetError('Enter a valid email address to receive a reset link.');
      return;
    }
    setResetError(null);
    setResetSending(true);
    if (resetTimerRef.current !== null) window.clearTimeout(resetTimerRef.current);
    resetTimerRef.current = window.setTimeout(() => {
      setResetSending(false);
      setResetSentTo(clean);
    }, 260);
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-2 bg-white text-slate-900">
      {/* Left Panel: Dark Navy Slate Showcase */}
      <section className="relative overflow-hidden bg-[#0F172A] text-white px-6 py-8 sm:px-10 sm:py-10 lg:px-12 lg:py-12 flex flex-col justify-between gap-8">
        {/* Subtle grid & radial ambient glow */}
        <svg
          className="pointer-events-none absolute inset-0 w-full h-full opacity-[0.08]"
          aria-hidden="true"
        >
          <defs>
            <pattern id="stockpulse-auth-grid" width="36" height="36" patternUnits="userSpaceOnUse">
              <path d="M 36 0 L 0 0 0 36" fill="none" stroke="#94A3B8" strokeWidth="1" />
            </pattern>
            <radialGradient id="stockpulse-auth-glow" cx="25%" cy="22%" r="72%">
              <stop offset="0%" stopColor="#10B981" stopOpacity="0.24" />
              <stop offset="48%" stopColor="#38BDF8" stopOpacity="0.08" />
              <stop offset="100%" stopColor="#0F172A" stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect width="100%" height="100%" fill="url(#stockpulse-auth-grid)" />
          <rect width="100%" height="100%" fill="url(#stockpulse-auth-glow)" />
        </svg>

        {/* Top Brand Mark */}
        <header className="relative z-10 flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-white/10 border border-white/15 text-white flex items-center justify-center shrink-0">
            <Package className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <span className="font-headline text-[19px] leading-tight text-white tracking-[-0.2px] block">
              StockPulse AI
            </span>
            <span className="font-body text-[12px] text-slate-400 block">
              Shop Stock Forecaster
            </span>
          </div>
        </header>

        {/* Center Hero Copy + Glassmorphic Miniature Forecast Card */}
        <div className="relative z-10 flex flex-col gap-6 max-w-lg my-auto">
          <div className="space-y-3">
            <h1 className="font-headline text-[28px] sm:text-[34px] leading-[1.18] tracking-[-0.4px] text-white text-balance">
              Demand forecasting and smart purchase orders for modern retail teams.
            </h1>
            <p className="font-body text-[15px] leading-[23px] text-slate-300">
              Upload any POS or stock CSV, stress-test supplier lead times, and turn SKU velocity into funded purchase orders.
            </p>
          </div>

          {/* Miniature Glassmorphic Forecast Preview Card */}
          <div className="rounded-xl bg-white/[0.05] backdrop-blur-md border border-white/12 p-4 sm:p-5 shadow-lg">
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
              <div>
                <p className="font-label text-[12px] tracking-[0.2px] text-slate-300">
                  30-Day Store Demand Horizon
                </p>
                <p className="font-mono text-[12px] text-slate-400 mt-0.5 tabular-nums">
                  +18.4% Accuracy · 10K SKUs · 30D CI Bands
                </p>
              </div>
              <span className="font-mono text-[14px] font-medium text-emerald-400 tabular-nums">
                94.2% WMAPE
              </span>
            </div>

            <svg
              viewBox="0 0 360 88"
              className="w-full h-[84px] block overflow-visible"
              role="img"
              aria-label="Miniature store demand forecast sparkline with confidence interval"
            >
              <defs>
                <linearGradient id="preview-ci-grad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10B981" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="#10B981" stopOpacity="0.02" />
                </linearGradient>
              </defs>

              {/* Subtle Horizontal Guides */}
              <line x1="0" y1="22" x2="360" y2="22" stroke="#FFFFFF" strokeOpacity="0.07" strokeWidth="1" />
              <line x1="0" y1="54" x2="360" y2="54" stroke="#FFFFFF" strokeOpacity="0.07" strokeWidth="1" />

              {/* Today Split Line */}
              <line
                x1="216"
                y1="6"
                x2="216"
                y2="82"
                stroke="#94A3B8"
                strokeOpacity="0.35"
                strokeWidth="1"
                strokeDasharray="3 3"
              />

              {/* Confidence Interval Shaded Area */}
              <polygon
                points="216,42 246,31 276,27 306,19 336,14 360,10 360,34 336,37 306,41 276,47 246,49 216,42"
                fill="url(#preview-ci-grad)"
              />

              {/* Historical Demand Curve */}
              <polyline
                fill="none"
                stroke="#CBD5E1"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                points="0,66 28,60 56,64 84,54 112,57 140,48 168,51 196,44 216,42"
              />

              {/* 30-Day Forecast Curve */}
              <polyline
                fill="none"
                stroke="#34D399"
                strokeWidth="2.25"
                strokeDasharray="5 3"
                strokeLinecap="round"
                strokeLinejoin="round"
                points="216,42 246,40 276,37 306,30 336,26 360,22"
              />

              <circle cx="216" cy="42" r="3.5" fill="#FFFFFF" stroke="#0F172A" strokeWidth="1.5" />
              <circle cx="360" cy="22" r="3.5" fill="#34D399" stroke="#0F172A" strokeWidth="1.5" />
            </svg>

            <div className="mt-2 pt-2.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-slate-400 tabular-nums">
              <span>90d Actuals → +30d Outlook</span>
              <span className="text-slate-200">₹42.8L Predicted · 95% Service Level</span>
            </div>
          </div>
        </div>

        {/* Bottom Compact 2x2 Stat Grid */}
        <dl className="relative z-10 grid grid-cols-2 gap-3 max-w-lg">
          {FEATURE_STATS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.label}
                className="rounded-lg border border-white/10 bg-white/[0.03] px-3.5 py-3 flex items-start gap-2.5"
              >
                <Icon className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="min-w-0">
                  <dt className="font-body text-[12px] text-slate-400 truncate">{item.label}</dt>
                  <dd className="font-mono text-[13px] font-medium text-white mt-0.5 tabular-nums truncate">
                    {item.value}
                  </dd>
                </div>
              </div>
            );
          })}
        </dl>
      </section>

      {/* Right Panel: Crisp White Sign-In Form */}
      <main className="bg-white flex items-center justify-center px-6 py-10 sm:px-10 lg:px-12">
        <div className="w-full max-w-[400px]">
          <div className="mb-7">
            <h2 className="font-headline text-[26px] leading-[32px] tracking-[-0.3px] text-slate-900">
              {mode === 'signin' ? 'Sign in to StockPulse AI' : 'Create your workspace'}
            </h2>
            <p className="font-body text-[14px] leading-[20px] text-slate-500 mt-1.5">
              {mode === 'signin'
                ? 'Enter your email and password or continue with a preview session.'
                : 'Create a store profile to open demand forecasts and PO planning.'}
            </p>
          </div>

          <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
            {mode === 'signup' && (
              <div>
                <label
                  htmlFor="login-workspace"
                  className="font-label text-[13px] font-medium text-slate-700 block mb-1.5"
                >
                  Store / Workspace Name
                </label>
                <input
                  id="login-workspace"
                  type="text"
                  value={workspaceName}
                  disabled={isBusy}
                  onChange={(e) => {
                    setWorkspaceName(e.target.value);
                    setError(null);
                  }}
                  placeholder="Indiranagar Flagship Store"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 font-body text-[14px] text-slate-900 placeholder:text-slate-400 shadow-2xs transition-colors focus:outline-none focus:border-slate-900 focus:ring-3 focus:ring-slate-900/10 disabled:opacity-60"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="login-email"
                className="font-label text-[13px] font-medium text-slate-700 block mb-1.5"
              >
                Email
              </label>
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                value={email}
                disabled={isBusy}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setError(null);
                }}
                placeholder="analyst@retailstore.in"
                className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 font-body text-[14px] text-slate-900 placeholder:text-slate-400 shadow-2xs transition-colors focus:outline-none focus:border-slate-900 focus:ring-3 focus:ring-slate-900/10 disabled:opacity-60"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label
                  htmlFor="login-password"
                  className="font-label text-[13px] font-medium text-slate-700"
                >
                  Password
                </label>
                {mode === 'signin' && (
                  <button
                    type="button"
                    onClick={handleOpenReset}
                    className="font-body text-[13px] font-medium text-slate-600 hover:text-slate-900 underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-slate-900 rounded"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                  value={password}
                  disabled={isBusy}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setError(null);
                  }}
                  placeholder={mode === 'signin' ? 'Enter your password' : 'At least 6 characters'}
                  className="w-full rounded-lg border border-slate-200 bg-white pl-3.5 pr-10 py-2.5 font-body text-[14px] text-slate-900 placeholder:text-slate-400 shadow-2xs transition-colors focus:outline-none focus:border-slate-900 focus:ring-3 focus:ring-slate-900/10 disabled:opacity-60"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-7 h-7 rounded-md text-slate-400 hover:text-slate-700 focus-visible:outline-2 focus-visible:outline-slate-900"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Eye className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {error && (
              <p
                role="alert"
                className="font-body text-[13px] text-status-urgent-text bg-status-urgent-bg border border-status-urgent/20 rounded-lg px-3 py-2"
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={isBusy}
              className="mt-1 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#0F172A] text-white font-label text-[14px] font-semibold shadow-xs hover:bg-slate-800 active:bg-slate-950 transition-all duration-150 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
            >
              {pendingAction === 'email' ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>{mode === 'signin' ? 'Signing in...' : 'Creating account...'}</span>
                </>
              ) : (
                <span>{mode === 'signin' ? 'Sign In' : 'Create Account'}</span>
              )}
            </button>
          </form>

          {/* Divider */}
          <div className="my-6 flex items-center gap-3">
            <div className="flex-1 h-px bg-slate-200" />
            <span className="font-body text-[12px] text-slate-400 whitespace-nowrap">
              or continue with
            </span>
            <div className="flex-1 h-px bg-slate-200" />
          </div>

          {/* Outlined Provider Buttons */}
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => handleOAuthDemo('google')}
              className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-lg border border-slate-200 bg-white text-slate-800 font-label text-[13px] font-semibold shadow-2xs hover:bg-slate-50 hover:border-slate-300 hover:shadow-xs transition-all duration-150 whitespace-nowrap disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-slate-900"
            >
              {pendingAction === 'google' ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-8.97Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
              )}
              <span>Continue with Google</span>
            </button>

            <button
              type="button"
              disabled={isBusy}
              onClick={() => handleOAuthDemo('apple')}
              className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-lg border border-slate-200 bg-white text-slate-800 font-label text-[13px] font-semibold shadow-2xs hover:bg-slate-50 hover:border-slate-300 hover:shadow-xs transition-all duration-150 whitespace-nowrap disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-slate-900"
            >
              {pendingAction === 'apple' ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <svg className="w-4 h-4 shrink-0 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43Zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45Z" />
                </svg>
              )}
              <span>Continue with Apple</span>
            </button>
          </div>

          {/* Toggle Sign up / Sign in */}
          <p className="mt-6 text-center font-body text-[13px] text-slate-500">
            {mode === 'signin' ? "Don't have an account? " : 'Already have an account? '}
            <button
              type="button"
              disabled={isBusy}
              onClick={() => {
                setMode((prev) => (prev === 'signin' ? 'signup' : 'signin'));
                setError(null);
              }}
              className="font-semibold text-slate-900 hover:underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-slate-900 rounded"
            >
              {mode === 'signin' ? 'Sign up' : 'Sign in'}
            </button>
          </p>
        </div>
      </main>

      {/* Password Reset Modal */}
      {resetOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setResetOpen(false);
          }}
          className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-[1px] flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3">
              <div>
                <h2 id="reset-modal-title" className="font-headline text-headline-md text-slate-900">
                  Reset Password
                </h2>
                <p className="font-body text-body-sm text-slate-500">
                  Enter your account email and we will send password reset instructions.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setResetOpen(false)}
                aria-label="Close password reset modal"
                className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors shrink-0"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {resetSentTo ? (
              <div className="p-5 flex flex-col gap-4">
                <div className="rounded-lg bg-status-healthy-bg border border-status-healthy/25 px-3.5 py-3 flex items-start gap-2.5 text-body-sm text-status-healthy-text">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Reset instructions prepared for <strong>{resetSentTo}</strong>. You can return to sign in or
                    continue with Google or Apple.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setResetOpen(false)}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#0F172A] text-white font-label text-label-lg hover:bg-slate-800 transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                  <span>Back to Sign In</span>
                </button>
              </div>
            ) : (
              <form onSubmit={handleResetSubmit} noValidate className="p-5 flex flex-col gap-4">
                <div>
                  <label htmlFor="reset-email" className="font-label text-[13px] font-medium text-slate-700 block mb-1.5">
                    Account Email
                  </label>
                  <input
                    id="reset-email"
                    type="email"
                    value={resetEmail}
                    disabled={resetSending}
                    onChange={(e) => {
                      setResetEmail(e.target.value);
                      setResetError(null);
                    }}
                    placeholder="analyst@retailstore.in"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 font-body text-[14px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900 focus:ring-3 focus:ring-slate-900/10"
                  />
                </div>

                {resetError && (
                  <p role="alert" className="font-body text-[13px] text-status-urgent-text">
                    {resetError}
                  </p>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setResetOpen(false)}
                    className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 font-label text-[13px] font-semibold hover:bg-slate-50 transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={resetSending}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#0F172A] text-white font-label text-[13px] font-semibold hover:bg-slate-800 transition-colors disabled:opacity-60"
                  >
                    {resetSending && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                    <span>{resetSending ? 'Sending...' : 'Send Reset Link'}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
