import React, { useEffect, useState } from 'react';
import {
  User, Building2, Phone, Mail, MapPin, ShieldCheck, Save, Loader2,
  KeyRound, Bell, BellOff, AlertTriangle, CheckCircle2,
} from 'lucide-react';
import { DashboardLayout } from '../components/dashboard/DashboardLayout';
import { useToast } from '../components/dashboard/ui';
import { ErrorState } from '../components/ui/ErrorState';
import { httpAuth, httpFarmer, httpBuyer, httpFpo } from '../system/http';

type Role = 'farmer' | 'fpo' | 'buyer' | 'admin';

/**
 * The backend is inconsistent: most routes wrap their payload in
 * `{success, data}`, but `/auth/me` and a few profile routes return the object
 * bare. Unwrap defensively so callers never have to care.
 */
function unwrap<T = any>(res: any): { ok: boolean; data: T | null; message?: string } {
  if (res == null) return { ok: false, data: null };
  if (typeof res === 'object' && 'success' in res) {
    return res.success
      ? { ok: true, data: (res.data ?? null) as T }
      : { ok: false, data: null, message: res.message };
  }
  return { ok: true, data: res as T };
}

interface SettingsView {
  account: { name: string; email: string; phone: string; role: string; createdAt?: string };
  profile: Record<string, any> | null;
  profileSource: 'farmer' | 'buyer' | 'fpo' | null;
}

/**
 * Account + role-profile settings.
 *
 * Everything is loaded from and written back to the backend:
 *   GET/PUT /api/auth/profile       — name, phone
 *   PUT     /api/auth/password      — password change
 *   GET/PUT /api/{farmer|buyer|fpo}/profile — role-specific fields
 *
 * There is no local-only state: the Save button is disabled until the form is
 * dirty and the toast only reports success after the server accepted the write.
 */
export const SettingsPage: React.FC<{ role: Role }> = ({ role }) => {
  const toast = useToast();
  const [view, setView] = useState<SettingsView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState<Record<string, any>>({});
  const [saving, setSaving] = useState(false);

  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [pwSaving, setPwSaving] = useState(false);

  const NOTIF_DEFAULTS = {
    orderUpdates: true,
    priceAlerts: true,
    paymentAlerts: true,
    marketing: false,
  };
  type NotifKey = keyof typeof NOTIF_DEFAULTS;
  const [notifPrefs, setNotifPrefs] = useState<Record<NotifKey, boolean>>({ ...NOTIF_DEFAULTS });

  // Notification preferences are device-local by design (see the disclosure
  // under the Notifications heading) — but they must actually persist.
  // Previously they lived in useState only, so every toggle reset on refresh.
  // Keyed by account email so two accounts on one browser don't share prefs.
  const notifStorageKey = view?.account?.email ? `kn_notif_prefs_${view.account.email}` : null;
  useEffect(() => {
    if (!notifStorageKey) return;
    try {
      const raw = localStorage.getItem(notifStorageKey);
      if (raw) setNotifPrefs({ ...NOTIF_DEFAULTS, ...JSON.parse(raw) });
    } catch { /* malformed stored prefs — keep defaults */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notifStorageKey]);

  const toggleNotif = (key: NotifKey) => {
    const next = { ...notifPrefs, [key]: !notifPrefs[key] };
    setNotifPrefs(next);
    if (notifStorageKey) {
      try { localStorage.setItem(notifStorageKey, JSON.stringify(next)); } catch { /* storage blocked */ }
    }
  };

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const me = unwrap(await httpAuth.me());
      const meBody: any = me.data;
      if (!me.ok || !meBody?.id) {
        setError(me.message || 'Could not load your account');
        return;
      }
      const u = meBody.user ?? meBody;

      let profile: Record<string, any> | null = null;
      let source: SettingsView['profileSource'] = null;
      if (role === 'farmer') {
        const r = unwrap(await httpFarmer.getProfile());
        if (r.ok && r.data) { profile = r.data as any; source = 'farmer'; }
      } else if (role === 'buyer') {
        const r = unwrap(await httpBuyer.getProfile());
        if (r.ok && r.data) { profile = r.data as any; source = 'buyer'; }
      } else if (role === 'fpo') {
        const r = unwrap(await httpFpo.getProfile());
        if (r.ok && r.data) { profile = r.data as any; source = 'fpo'; }
      }

      setView({
        account: { name: u.name || '', email: u.email || '', phone: u.phone || '', role: u.role || role.toUpperCase(), createdAt: u.createdAt },
        profile,
        profileSource: source,
      });
      setForm({
        name: u.name || '',
        phone: u.phone || '',
        ...(profile || {}),
      });
    } catch {
      setError('Could not load your settings');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role]);

  const original = React.useMemo<Record<string, any>>(
    () =>
      view
        ? { name: view.account.name || '', phone: view.account.phone || '', ...(view.profile || {}) }
        : {},
    [view],
  );

  const dirty = React.useMemo(
    () => Object.keys(form).some((k) => String(form[k] ?? '') !== String(original[k] ?? '')),
    [form, original],
  );

  const save = async () => {
    setSaving(true);
    try {
      // 1. Account-level fields
      const accountPatch: { name?: string; phone?: string } = {};
      if (String(form.name ?? '') !== String(original.name ?? '')) accountPatch.name = form.name;
      if (String(form.phone ?? '') !== String(original.phone ?? '')) accountPatch.phone = form.phone;

      if (Object.keys(accountPatch).length) {
        const r = unwrap(await httpAuth.updateProfile(accountPatch));
        if (!r.ok) { toast.error(r.message || 'Could not update your account'); return; }
      }

      // 2. Role profile fields — send only what changed
      if (view?.profileSource) {
        const patch: Record<string, any> = {};
        for (const k of Object.keys(form)) {
          if (k === 'name' || k === 'phone') continue;
          if (String(form[k] ?? '') !== String(original[k] ?? '')) patch[k] = form[k];
        }
        if (Object.keys(patch).length) {
          const api =
            view.profileSource === 'farmer' ? httpFarmer :
            view.profileSource === 'buyer' ? httpBuyer : httpFpo;
          const r = unwrap(await api.updateProfile(patch));
          if (!r.ok) { toast.error(r.message || 'Could not update your profile'); return; }
        }
      }

      toast.success('Settings saved');
      await load();
    } catch {
      toast.error('Error saving settings');
    } finally {
      setSaving(false);
    }
  };

  const changePassword = async () => {
    if (pw.next.length < 6) { toast.error('New password must be at least 6 characters'); return; }
    if (pw.next !== pw.confirm) { toast.error('New passwords do not match'); return; }
    setPwSaving(true);
    try {
      const r = unwrap(await httpAuth.changePassword(pw.current, pw.next));
      if (r.ok) {
        toast.success('Password updated');
        setPw({ current: '', next: '', confirm: '' });
      } else {
        toast.error(r.message || 'Could not change the password');
      }
    } catch {
      toast.error('Error changing password');
    } finally {
      setPwSaving(false);
    }
  };

  if (loading) {
    return (
      <DashboardLayout role={role}>
        <div className="flex items-center justify-center h-72">
          <Loader2 className="w-7 h-7 text-brand-fresh animate-spin" />
        </div>
      </DashboardLayout>
    );
  }

  if (error) {
    return (
      <DashboardLayout role={role}>
        <ErrorState message={error} onRetry={load} />
      </DashboardLayout>
    );
  }

  const field = (label: string, key: string, type = 'text', readOnly = false) => (
    <label key={key} className="block">
      <span className="text-xs font-medium text-foreground-secondary">{label}</span>
      <input
        type={type}
        value={form[key] ?? ''}
        readOnly={readOnly}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
        className={`mt-1 w-full h-11 px-3 rounded-xl border border-border ${readOnly ? 'bg-background-secondary text-foreground-muted' : 'bg-white'} focus:outline-none focus:border-brand-fresh`}
        data-testid={`settings-${key}`}
      />
    </label>
  );

  const hasRoleProfile = !!view?.profileSource;

  return (
    <DashboardLayout role={role}>
      <div className="space-y-6 max-w-4xl">
        <div>
          <h1 className="font-display font-bold text-2xl text-foreground">Settings</h1>
          <p className="text-sm text-foreground-secondary mt-1">
            Manage your account, {hasRoleProfile ? 'role profile' : 'security'} and notification preferences.
          </p>
        </div>

        {/* Account */}
        <section className="bg-white rounded-2xl border border-border p-6">
          <div className="flex items-center gap-2 mb-5">
            <User className="w-5 h-5 text-brand-fresh" />
            <h2 className="text-lg font-bold text-foreground">Account</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {field('Full name', 'name')}
            {field('Phone', 'phone', 'tel')}
            <label className="block">
              <span className="text-xs font-medium text-foreground-secondary">Email</span>
              <input
                value={view?.account.email ?? ''}
                readOnly
                className="mt-1 w-full h-11 px-3 rounded-xl border border-border bg-background-secondary text-foreground-muted"
              />
              <span className="text-[11px] text-foreground-muted">Email identifies your account and cannot be changed here.</span>
            </label>
            <label className="block">
              <span className="text-xs font-medium text-foreground-secondary">Role</span>
              <input
                value={view?.account.role ?? ''}
                readOnly
                className="mt-1 w-full h-11 px-3 rounded-xl border border-border bg-background-secondary text-foreground-muted"
              />
            </label>
          </div>
          <div className="flex items-center justify-between mt-5 pt-5 border-t border-border">
            <p className="text-xs text-foreground-secondary flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-brand-fresh" />
              Changes are written to the backend immediately.
            </p>
            <button
              onClick={save}
              disabled={!dirty || saving}
              data-testid="settings-save"
              className="inline-flex items-center gap-2 h-10 px-5 rounded-xl bg-brand-deep text-white text-sm font-semibold hover:bg-brand-primary disabled:opacity-40 transition-colors"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              {saving ? 'Saving…' : 'Save changes'}
            </button>
          </div>
        </section>

        {/* Role profile */}
        {hasRoleProfile && view?.profile && (
          <section className="bg-white rounded-2xl border border-border p-6">
            <div className="flex items-center gap-2 mb-5">
              <Building2 className="w-5 h-5 text-brand-fresh" />
              <h2 className="text-lg font-bold text-foreground">
                {view.profileSource === 'farmer' ? 'Farm profile' : view.profileSource === 'buyer' ? 'Business profile' : 'FPO profile'}
              </h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {Object.entries(view.profile)
                .filter(([k, v]) =>
                  !['id', 'userId', 'createdAt', 'updatedAt'].includes(k) &&
                  (typeof v === 'string' || typeof v === 'number' || v === null),
                )
                .map(([k, v]) => field(
                  k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()),
                  k,
                ))}
            </div>
          </section>
        )}

        {/* Security */}
        <section className="bg-white rounded-2xl border border-border p-6">
          <div className="flex items-center gap-2 mb-5">
            <KeyRound className="w-5 h-5 text-brand-fresh" />
            <h2 className="text-lg font-bold text-foreground">Security</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="block">
              <span className="text-xs font-medium text-foreground-secondary">Current password</span>
              <input type="password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })}
                className="mt-1 w-full h-11 px-3 rounded-xl border border-border bg-white focus:outline-none focus:border-brand-fresh"
                data-testid="settings-current-password" />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-foreground-secondary">New password</span>
              <input type="password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })}
                className="mt-1 w-full h-11 px-3 rounded-xl border border-border bg-white focus:outline-none focus:border-brand-fresh"
                data-testid="settings-new-password" />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-foreground-secondary">Confirm new password</span>
              <input type="password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })}
                className="mt-1 w-full h-11 px-3 rounded-xl border border-border bg-white focus:outline-none focus:border-brand-fresh"
                data-testid="settings-confirm-password" />
            </label>
          </div>
          <button
            onClick={changePassword}
            disabled={pwSaving || !pw.current || !pw.next}
            data-testid="settings-change-password"
            className="mt-4 inline-flex items-center gap-2 h-10 px-5 rounded-xl bg-brand-fresh text-white text-sm font-semibold hover:bg-brand-fresh/90 disabled:opacity-40 transition-colors"
          >
            {pwSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
            Update password
          </button>
        </section>

        {/* Notifications */}
        <section className="bg-white rounded-2xl border border-border p-6">
          <div className="flex items-center gap-2 mb-2">
            <Bell className="w-5 h-5 text-brand-fresh" />
            <h2 className="text-lg font-bold text-foreground">Notifications</h2>
          </div>
          <p className="text-xs text-foreground-secondary mb-4 flex items-start gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0 text-amber-500" />
            Preferences are stored on this device only — no push/SMS provider is connected in this deployment.
          </p>
          <div className="space-y-3">
            {([
              ['orderUpdates', 'Order & shipment updates'],
              ['priceAlerts', 'Mandi price alerts'],
              ['paymentAlerts', 'Payment and escrow events'],
              ['marketing', 'Product news and offers'],
            ] as const).map(([key, label]) => (
              <label key={key} className="flex items-center justify-between py-2 border-b border-border last:border-0 cursor-pointer">
                <span className="text-sm text-foreground">{label}</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={notifPrefs[key]}
                  data-testid={`settings-notif-${key}`}
                  onClick={() => toggleNotif(key)}
                  className={`relative w-11 h-6 rounded-full transition-colors ${notifPrefs[key] ? 'bg-brand-fresh' : 'bg-background-secondary'}`}
                >
                  <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${notifPrefs[key] ? 'left-[22px]' : 'left-0.5'}`} />
                </button>
              </label>
            ))}
          </div>
          <p className="text-xs text-foreground-secondary mt-4 flex items-center gap-1.5">
            {notifPrefs.orderUpdates
              ? <><CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Order updates enabled</>
              : <><BellOff className="w-3.5 h-3.5 text-foreground-muted" /> Order updates muted</>}
          </p>
        </section>
      </div>
    </DashboardLayout>
  );
};

export default SettingsPage;
