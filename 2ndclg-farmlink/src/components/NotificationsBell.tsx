import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, BellOff } from 'lucide-react';
import { getAuthToken } from '../system/http';
import { db, emit } from '../system/store';
import { getActorIds } from '../system/session';
import { t, useLang } from '../i18n/index.ts';

type BellRole = 'farmer' | 'fpo' | 'buyer' | 'admin';

interface Notice {
  id: string;
  title?: string;
  message: string;
  read: boolean;
  createdAt?: string;
}

async function apiFetch(path: string, init: RequestInit = {}): Promise<any> {
  const token = getAuthToken();
  const response = await fetch(path, {
    ...init,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });
  let payload: any = null;
  try { payload = await response.json(); } catch { /* empty body */ }
  if (!response.ok) throw new Error(payload?.message || `HTTP ${response.status}`);
  return payload?.data ?? payload;
}

function asArray(value: any): any[] {
  if (Array.isArray(value)) return value;
  if (Array.isArray(value?.notifications)) return value.notifications;
  if (Array.isArray(value?.items)) return value.items;
  return [];
}

function normalise(raw: any): Notice {
  return {
    id: String(raw?.id ?? raw?._id ?? ''),
    title: raw?.title ? String(raw.title) : undefined,
    message: String(raw?.message ?? raw?.title ?? 'Notification'),
    read: Boolean(raw?.read),
    createdAt: raw?.createdAt ? String(raw.createdAt) : undefined,
  };
}

function storeNotices(role: BellRole): Notice[] {
  try {
    const userId = getActorIds(role === 'admin' ? 'FARMER' : role.toUpperCase() as 'FARMER' | 'FPO' | 'BUYER').userId;
    return db.notifications.filter((n) => n.userId === userId).map((n) => normalise(n));
  } catch {
    return [];
  }
}

/**
 * Notification bell. Calls the canonical /api/notifications endpoints first;
 * the Express backend currently exposes role-scoped feeds instead, so those
 * are tried second, and the local store is the last offline fallback. A
 * missing endpoint never breaks the page.
 */
export const NotificationsBell: React.FC<{ role: BellRole }> = ({ role }) => {
  const { lang } = useLang();
  const [open, setOpen] = useState(false);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [unread, setUnread] = useState(0);
  const [unavailable, setUnavailable] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    let list: any = null;
    let count: any = null;

    try { list = await apiFetch('/api/notifications'); } catch { /* endpoint not deployed */ }
    try {
      count = await apiFetch('/api/notifications/unread-count');
    } catch { /* endpoint not deployed */ }

    if (list === null) {
      try { list = await apiFetch(`/api/${role}/notifications?limit=20`); } catch { /* offline */ }
    }
    if (count === null && list !== null) {
      count = { unread: asArray(list).filter((n) => !n.read).length };
    }

    if (list !== null) {
      const next = asArray(list).map(normalise);
      setNotices(next);
      setUnread(Number(count?.count ?? count?.unread ?? count?.unreadCount ?? next.filter((n) => !n.read).length) || 0);
      setUnavailable(false);
      return;
    }

    const fallback = storeNotices(role);
    setNotices(fallback);
    setUnread(fallback.filter((n) => !n.read).length);
    setUnavailable(true);
  }, [role]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const markStored = useCallback((ids?: string[]) => {
    const userId = getActorIds(role === 'admin' ? 'FARMER' : role.toUpperCase() as 'FARMER' | 'FPO' | 'BUYER').userId;
    db.notifications.forEach((n) => {
      if (n.userId === userId && (!ids || ids.includes(n.id))) n.read = true;
    });
    emit();
  }, [role]);

  const markRead = useCallback(async (id: string) => {
    setNotices((prev) => prev.map((n) => n.id === id ? { ...n, read: true } : n));
    setUnread((prev) => Math.max(0, prev - 1));
    markStored([id]);
    try {
      await apiFetch(`/api/notifications/${encodeURIComponent(id)}/read`, { method: 'PUT' });
    } catch {
      try { await apiFetch(`/api/${role}/notifications/${encodeURIComponent(id)}/read`, { method: 'PUT' }); }
      catch { /* local state stands */ }
    }
  }, [markStored, role]);

  const markAll = useCallback(async () => {
    const ids = notices.filter((n) => !n.read).map((n) => n.id);
    setNotices((prev) => prev.map((n) => ({ ...n, read: true })));
    setUnread(0);
    markStored(ids);
    try {
      await apiFetch('/api/notifications/read-all', { method: 'PUT' });
    } catch {
      try { await apiFetch(`/api/${role}/notifications/read-all`, { method: 'PUT' }); }
      catch { /* local state stands */ }
    }
  }, [markStored, notices, role]);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => { setOpen((v) => !v); void load(); }}
        aria-label={t('notifications.title', lang)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="w-12 h-12 min-w-[48px] min-h-[48px] rounded-full bg-white border border-border grid place-items-center text-foreground-secondary hover:text-brand-deep relative transition-all active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-fresh"
      >
        <Bell className="w-5 h-5" aria-hidden="true" />
        {unread > 0 && (
          <span className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-brand-fresh border border-white text-[10px] font-bold text-brand-deep grid place-items-center">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div role="menu" aria-label={t('notifications.title', lang)}
          className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] bg-white border border-border rounded-2xl shadow-xl z-[70] overflow-hidden">
          <div className="p-3 border-b border-border flex justify-between items-center bg-background-secondary">
            <span className="text-xs font-bold text-foreground">
              {t('notifications.title', lang)} ({unread})
            </span>
            {unread > 0 && (
              <button type="button" onClick={() => void markAll()}
                className="min-h-[48px] px-2 text-xs font-bold text-brand-deep hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-fresh">
                {t('notifications.markAll', lang)}
              </button>
            )}
          </div>
          <div className="max-h-60 overflow-y-auto divide-y divide-border/50">
            {unavailable && (
              <p className="p-3 text-[11px] text-amber-700" role="status">
                {t('notifications.unavailable', lang)}
              </p>
            )}
            {notices.length === 0 ? (
              <div className="p-6 text-center text-xs text-foreground-secondary flex flex-col items-center gap-2">
                <BellOff className="w-6 h-6 opacity-30" aria-hidden="true" />
                <span>{t('notifications.empty', lang)}</span>
              </div>
            ) : notices.map((n) => (
              <button type="button" role="menuitem" key={n.id} onClick={() => void markRead(n.id)}
                className={`w-full text-left p-3 text-xs hover:bg-brand-sage/5 transition-colors min-h-[48px] ${!n.read ? 'bg-brand-fresh/5 font-semibold' : ''}`}>
                <span className="flex justify-between items-start gap-1">
                  <span className="text-foreground leading-relaxed">
                    {n.title && <strong className="block">{n.title}</strong>}{n.message}
                  </span>
                  {!n.read && <span className="w-1.5 h-1.5 bg-brand-fresh rounded-full shrink-0 mt-1" aria-label="unread" />}
                </span>
                {n.createdAt && <span className="text-[9px] text-foreground-muted block mt-1.5">{n.createdAt}</span>}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default NotificationsBell;
