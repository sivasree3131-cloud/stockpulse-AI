import { useEffect, useState } from 'react';
import { ArrowLeft, Building2, LogOut, ShieldCheck, UserCheck, X } from 'lucide-react';
import type { WorkspaceSession } from '../types/inventory';

interface WorkspaceAuthModalProps {
  session: WorkspaceSession;
  onSignIn: (next: WorkspaceSession) => void;
  onContinueDemo: () => void;
  onSignOut: () => void;
  onClose: () => void;
}

export function WorkspaceAuthModal({
  session,
  onSignIn,
  onContinueDemo,
  onSignOut,
  onClose,
}: WorkspaceAuthModalProps) {
  const [email, setEmail] = useState(session.isDemo ? '' : session.email);
  const [workspaceName, setWorkspaceName] = useState(
    session.isDemo ? 'Flagship Retail Store' : session.workspaceName
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [onClose]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim();
    const cleanWorkspace = workspaceName.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Enter a valid work email address.');
      return;
    }
    if (!cleanWorkspace) {
      setError('Enter a store or workspace name.');
      return;
    }
    onSignIn({
      email: cleanEmail,
      workspaceName: cleanWorkspace,
      role: 'Inventory Lead',
      isDemo: false,
      signedInAt: new Date().toISOString(),
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-[1px] flex items-center justify-center p-4"
    >
      <div className="bg-surface border border-outline-variant rounded-xl w-full max-w-md shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-outline-variant flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-surface-container text-on-surface flex items-center justify-center shrink-0 mt-0.5">
              <Building2 className="w-[18px] h-[18px]" aria-hidden="true" />
            </div>
            <div>
              <h2 id="auth-modal-title" className="font-headline text-headline-md text-on-surface">
                Switch Workspace
              </h2>
              <p className="font-body text-body-sm text-on-surface-variant">
                Update your store profile or switch back to the Demo Analyst preview.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Switch Workspace modal"
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 flex flex-col gap-4">
          <div className="bg-surface-container-low border border-outline-variant rounded-lg px-3 py-2.5 flex items-center justify-between gap-2 text-body-sm">
            <div className="min-w-0">
              <span className="text-on-surface-variant block text-[11px]">Active Session</span>
              <span className="font-semibold text-on-surface truncate block">
                {session.email} · {session.workspaceName}
              </span>
            </div>
            <ShieldCheck className="w-4 h-4 text-status-healthy shrink-0" aria-hidden="true" />
          </div>

          <div>
            <label htmlFor="auth-email" className="font-label text-label-sm text-on-surface block mb-1">
              Work Email
            </label>
            <input
              id="auth-email"
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setError(null);
              }}
              placeholder="analyst@retailstore.in"
              className="w-full rounded-lg border border-outline-variant bg-surface-container-low px-3 py-2 font-body text-body-md text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
            />
          </div>

          <div>
            <label htmlFor="auth-workspace" className="font-label text-label-sm text-on-surface block mb-1">
              Store / Workspace Name
            </label>
            <input
              id="auth-workspace"
              type="text"
              value={workspaceName}
              onChange={(e) => {
                setWorkspaceName(e.target.value);
                setError(null);
              }}
              placeholder="Indiranagar Flagship Store"
              className="w-full rounded-lg border border-outline-variant bg-surface-container-low px-3 py-2 font-body text-body-md text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
            />
          </div>

          {error && <p className="font-body text-body-sm text-status-urgent-text">{error}</p>}

          <div className="flex flex-col gap-2 pt-1">
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-primary text-on-primary font-label text-label-lg hover:opacity-90 transition-opacity"
            >
              <span>Apply Workspace Profile</span>
            </button>

            {!session.isDemo && (
              <button
                type="button"
                onClick={onContinueDemo}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-outline-variant bg-surface text-on-surface font-label text-label-lg hover:bg-surface-container transition-colors"
              >
                <UserCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Switch to Demo Analyst</span>
              </button>
            )}

            <button
              type="button"
              onClick={onSignOut}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-outline-variant bg-surface text-status-urgent-text font-label text-label-lg hover:bg-status-urgent-bg transition-colors"
            >
              <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Sign out</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 font-body text-body-sm text-on-surface-variant hover:text-on-surface transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Back to Dashboard</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
