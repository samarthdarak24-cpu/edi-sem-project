import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { CheckCircle2, XCircle, Info, X, Loader2, AlertTriangle } from 'lucide-react';

// ============================================================================
// SHARED UI KIT for the KisanNexus portal pages (FPO / Buyer consoles).
// Every component mirrors the established Farmer-console design tokens:
// bg-white rounded-xl/2xl border-border shadow-card, brand-deep CTAs,
// brand-fresh accents. Use these instead of raw alert()/window.confirm().
// ============================================================================

// ---------- Toasts ----------
type ToastKind = 'success' | 'error' | 'info';
interface Toast { id: number; kind: ToastKind; title: string; message?: string }

const ToastCtx = createContext<{ push: (kind: ToastKind, title: string, message?: string) => void } | null>(null);

// Module-level push so non-component modules can raise toasts without the hook.
// The provider registers its `push` here on mount (and clears it on unmount).
let _push: ((kind: ToastKind, title: string, message?: string) => void) | null = null;
export const toast = {
  success: (title: string, message?: string) => (_push ? _push('success', title, message) : alert(title)),
  error: (title: string, message?: string) => (_push ? _push('error', title, message) : alert(title)),
  info: (title: string, message?: string) => (_push ? _push('info', title, message) : alert(title)),
};

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((kind: ToastKind, title: string, message?: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-3), { id, kind, title, message }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3800);
  }, []);
  // Register the live push handler so the module-level `toast` proxy works.
  useEffect(() => { _push = push; return () => { _push = null; }; }, [push]);
  return (
    <ToastCtx.Provider value={{ push }}>
      {children}
      <div className="fixed bottom-5 right-5 z-[120] flex flex-col gap-2 max-w-sm">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="flex items-start gap-3 rounded-2xl bg-white border border-border shadow-float px-4 py-3 animate-toast-in"
          >
            <span className={`shrink-0 mt-0.5 ${t.kind === 'success' ? 'text-emerald-600' : t.kind === 'error' ? 'text-red-600' : 'text-sky-600'}`}>
              {t.kind === 'success' ? <CheckCircle2 className="w-5 h-5" /> : t.kind === 'error' ? <XCircle className="w-5 h-5" /> : <Info className="w-5 h-5" />}
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-foreground leading-snug">{t.title}</p>
              {t.message && <p className="text-xs text-foreground-secondary mt-0.5 leading-relaxed">{t.message}</p>}
            </div>
            <button onClick={() => setToasts((all) => all.filter((x) => x.id !== t.id))} className="ml-1 text-foreground-muted hover:text-foreground shrink-0" aria-label="Dismiss">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
};

export function useToast() {
  const ctx = useContext(ToastCtx);
  return {
    success: (title: string, msg?: string) => (ctx ? ctx.push('success', title, msg) : alert(title)),
    error: (title: string, msg?: string) => (ctx ? ctx.push('error', title, msg) : alert(title)),
    info: (title: string, msg?: string) => (ctx ? ctx.push('info', title, msg) : alert(title)),
  };
}

// ---------- Modal ----------
export const Modal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  widthClass?: string;
  children: React.ReactNode;
}> = ({ open, onClose, title, subtitle, widthClass = 'max-w-lg', children }) => {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/30 backdrop-blur-sm" onClick={onClose}>
      <div className={`w-full ${widthClass} bg-white rounded-3xl shadow-2xl max-h-[92vh] overflow-y-auto`} onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 bg-white p-5 border-b border-border flex justify-between items-center rounded-t-3xl z-10">
          <div>
            <h3 className="text-lg font-bold text-foreground">{title}</h3>
            {subtitle && <p className="text-xs text-foreground-secondary mt-0.5">{subtitle}</p>}
          </div>
          <button onClick={onClose} className="w-8 h-8 rounded-full bg-background flex items-center justify-center hover:bg-background-secondary transition-colors" aria-label="Close">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
};

// ---------- Confirm dialog ----------
export const ConfirmDialog: React.FC<{
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  tone?: 'danger' | 'default';
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}> = ({ open, title, message, confirmLabel = 'Confirm', tone = 'default', busy = false, onConfirm, onClose }) => {
  if (!open) return null;
  return (
    <Modal open={open} onClose={busy ? () => {} : onClose} title={title} widthClass="max-w-md">
      <div className={`flex items-start gap-3 mb-5 p-4 rounded-2xl ${tone === 'danger' ? 'bg-red-50 border border-red-100' : 'bg-amber-50 border border-amber-100'}`}>
        <AlertTriangle className={`w-5 h-5 shrink-0 mt-0.5 ${tone === 'danger' ? 'text-red-600' : 'text-amber-600'}`} />
        <p className="text-sm text-foreground leading-relaxed">{message}</p>
      </div>
      <div className="flex gap-2">
        <button disabled={busy} onClick={onClose} className="flex-1 h-10 rounded-xl border border-border text-sm font-medium text-foreground hover:bg-background transition-colors disabled:opacity-50">Cancel</button>
        <button
          disabled={busy}
          onClick={onConfirm}
          className={`flex-1 h-10 rounded-xl text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-60 ${tone === 'danger' ? 'bg-red-600 hover:bg-red-700' : 'bg-brand-deep hover:bg-brand-primary'}`}
        >
          {busy && <Loader2 className="w-4 h-4 animate-spin" />} {confirmLabel}
        </button>
      </div>
    </Modal>
  );
};

/* @@PART_B@@ */
