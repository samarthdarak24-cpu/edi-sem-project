// ---------------------------------------------------------------------------
// Unified Profile page — farmer, FPO and buyer.
//
// One full-page experience replaces the cramped header dropdown editor:
//   * a profile hero (cover + avatar upload + role/verification badges)
//   * grouped, editable information cards with a single Save action
//   * role-specific business/farm details
//   * a security section for changing the password
//
// Every value is read from and written back to the backend. Nothing is a
// local-only placeholder: the Save button is disabled until the form is
// dirty, and success is reported only after the server accepts the write.
// ---------------------------------------------------------------------------

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2, Camera, CheckCircle2, ChevronRight, KeyRound, Loader2,
  Mail, MapPin, Pencil, Phone, Save, ShieldCheck, Store, Tractor,
  User as UserIcon, X,
} from 'lucide-react';
import { DashboardLayout } from '../components/dashboard/DashboardLayout';
import { useToast } from '../components/dashboard/ui';
import { httpAuth, httpBuyer, httpFarmer, httpFpo } from '../system/http';

type Role = 'farmer' | 'fpo' | 'buyer';

const INDIAN_STATES = [
  'Maharashtra', 'Karnataka', 'Madhya Pradesh', 'Gujarat', 'Rajasthan',
  'Punjab', 'Haryana', 'Uttar Pradesh', 'Tamil Nadu', 'Andhra Pradesh',
  'Kerala', 'West Bengal', 'Bihar', 'Odisha', 'Telangana', 'Jharkhand',
];

const ROLE_META: Record<Role, { label: string; icon: React.ElementType; home: string; subtitle: string }> = {
  farmer: { label: 'Farmer profile', icon: Tractor, home: '/farmer/dashboard', subtitle: 'Your identity and farm details used across every certificate and transaction.' },
  fpo: { label: 'FPO profile', icon: Building2, home: '/fpo/dashboard', subtitle: 'Your organisation details shown to member farmers and buyers.' },
  buyer: { label: 'Buyer profile', icon: Store, home: '/buyer/dashboard', subtitle: 'Your business details shown on orders and supplier enquiries.' },
};

/** Extract a role-profile `data` object from the backend's two response shapes. */
function unwrap<T = any>(res: any): T | null {
  if (res?.success === false) return null;
  if (res?.data && typeof res.data === 'object') {
    // some endpoints wrap profile inside `data.profile`
    return (res.data.profile ?? res.data) as T;
  }
  return (res ?? null) as T | null;
}

interface FormState {
  name: string;
  phone: string;
  address: string;
  district: string;
  state: string;
  pincode: string;
  businessName: string;
  businessType: string;
  gstin: string;
  totalLandArea: string;
  landUnit: string;
}

const EMPTY_FORM: FormState = {
  name: '', phone: '', address: '', district: '', state: '', pincode: '',
  businessName: '', businessType: '', gstin: '', totalLandArea: '', landUnit: 'acres',
};

function initials(name: string) {
  return (name || '?').split(/\s+/).map((n) => n[0]).slice(0, 2).join('').toUpperCase();
}

export default function ProfilePage({ role }: { role: Role }) {
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [account, setAccount] = useState<any>(null);
  const [profile, setProfile] = useState<any>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [baseline, setBaseline] = useState<FormState>(EMPTY_FORM);
  const [avatar, setAvatar] = useState<string>('');
  const [avatarBaseline, setAvatarBaseline] = useState<string>('');
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [pwSaving, setPwSaving] = useState(false);
  const meta = ROLE_META[role] || ROLE_META.farmer;
  const RoleIcon = meta.icon;

  const roleClient = role === 'farmer' ? httpFarmer : role === 'buyer' ? httpBuyer : httpFpo;

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [meRes, profileRes] = await Promise.all([httpAuth.me(), roleClient.getProfile()]);
      const me = unwrap<any>(meRes) || {};
      const prof = unwrap<any>(profileRes) || {};
      const user = me.user ?? me;

      const next: FormState = {
        name: user.name || prof.name || prof.fpoName || '',
        phone: user.phone ?? prof.phone ?? '',
        address: user.address ?? prof.address ?? prof.village ?? prof.location ?? '',
        district: user.district ?? prof.district ?? '',
        state: user.state ?? prof.state ?? '',
        pincode: user.pincode ?? prof.pincode ?? '',
        businessName: user.businessName ?? prof.businessName ?? prof.companyName ?? prof.fpoName ?? '',
        businessType: user.businessType ?? prof.businessType ?? '',
        gstin: user.gstin ?? prof.gstin ?? '',
        totalLandArea: prof.totalLandArea != null ? String(prof.totalLandArea) : '',
        landUnit: prof.landUnit || 'acres',
      };
      setAccount(user);
      setProfile(prof);
      setForm(next);
      setBaseline(next);
      const av = user.avatar || prof.avatar || '';
      setAvatar(av);
      setAvatarBaseline(av);
    } catch (e: any) {
      setError(e?.message || 'Could not load your profile. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }, [roleClient]);

  useEffect(() => { void load(); }, [load]);

  const dirty = useMemo(
    () => JSON.stringify(form) !== JSON.stringify(baseline) || avatar !== avatarBaseline,
    [form, baseline, avatar, avatarBaseline],
  );

  const set = (key: keyof FormState, value: string) => setForm((f) => ({ ...f, [key]: value }));

  /** Read the chosen file, downscale it to a square JPEG and preview it. */
  const handleAvatarFile = (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) { toast.error('Please choose an image file.'); return; }
    if (file.size > 8 * 1024 * 1024) { toast.error('Image must be under 8 MB.'); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 480;
        const canvas = document.createElement('canvas');
        canvas.width = size; canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2, sy = (img.height - side) / 2;
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
        setAvatar(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => toast.error('That image could not be opened.');
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      // 1. Account-level fields (name, phone, avatar, shared address/business).
      const accountPatch: Record<string, any> = {};
      if (form.name !== baseline.name) accountPatch.name = form.name.trim();
      if (form.phone !== baseline.phone) accountPatch.phone = form.phone.trim();
      if (avatar !== avatarBaseline) accountPatch.avatar = avatar;
      for (const key of ['address', 'district', 'state', 'pincode', 'businessName', 'businessType', 'gstin'] as const) {
        if (form[key] !== baseline[key]) accountPatch[key] = form[key];
      }
      if (Object.keys(accountPatch).length) {
        const r = await httpAuth.updateProfile(accountPatch as any);
        if (!r.success) throw new Error(r.message || 'Could not update your account');
      }

      // 2. Role-specific fields — keep the role table in sync as well.
      const rolePatch: Record<string, any> = {};
      if (role === 'farmer') {
        for (const key of ['address', 'district', 'state', 'pincode'] as const) {
          if (form[key] !== baseline[key]) rolePatch[key === 'address' ? 'village' : key] = form[key];
        }
        if (form.totalLandArea !== baseline.totalLandArea) rolePatch.totalLandArea = Number(form.totalLandArea) || 0;
        if (form.landUnit !== baseline.landUnit) rolePatch.landUnit = form.landUnit;
      } else if (role === 'buyer') {
        if (form.businessName !== baseline.businessName) rolePatch.companyName = form.businessName;
        if (form.name !== baseline.name) rolePatch.contactPerson = form.name;
        if (form.address !== baseline.address) rolePatch.location = form.address;
        for (const key of ['district', 'state'] as const) {
          if (form[key] !== baseline[key]) rolePatch[key] = form[key];
        }
      } else {
        if (form.name !== baseline.name) rolePatch.name = form.name;
        if (form.phone !== baseline.phone) rolePatch.phone = form.phone;
        for (const key of ['address', 'district', 'state', 'pincode'] as const) {
          if (form[key] !== baseline[key]) rolePatch[key] = form[key];
        }
        if (form.businessName !== baseline.businessName) rolePatch.fpoName = form.businessName;
      }
      if (Object.keys(rolePatch).length) {
        const r = await roleClient.updateProfile(rolePatch);
        if (!r.success) throw new Error(r.message || 'Could not update your profile');
      }

      // Keep the cached session user in sync so the header avatar/name update.
      try {
        const raw = localStorage.getItem('kisanexus_user') || localStorage.getItem('kn_user');
        if (raw) {
          const cached = JSON.parse(raw);
          localStorage.setItem('kisanexus_user', JSON.stringify({ ...cached, name: form.name, phone: form.phone, avatar }));
          localStorage.setItem('kn_user', JSON.stringify({ ...cached, name: form.name, phone: form.phone, avatar }));
        }
      } catch { /* cache is optional */ }

      setBaseline(form);
      setAvatarBaseline(avatar);
      toast.success('Profile saved successfully');
      await load();
    } catch (e: any) {
      setError(e?.message || 'Could not save your profile.');
      toast.error(e?.message || 'Could not save your profile.');
    } finally {
      setSaving(false);
    }
  };

  const changePassword = async () => {
    if (!pw.current || pw.next.length < 6) { toast.error('New password must be at least 6 characters.'); return; }
    if (pw.next !== pw.confirm) { toast.error('New passwords do not match.'); return; }
    setPwSaving(true);
    try {
      const r = await httpAuth.changePassword(pw.current, pw.next);
      if (!r.success) throw new Error(r.message || 'Could not change password');
      toast.success('Password updated');
      setPw({ current: '', next: '', confirm: '' });
    } catch (e: any) {
      toast.error(e?.message || 'Could not change password.');
    } finally { setPwSaving(false); }
  };

  if (loading) {
    return (
      <DashboardLayout role={role}>
        <div className="grid min-h-[50vh] place-items-center">
          <div className="flex items-center gap-2 text-sm text-foreground-secondary">
            <Loader2 className="w-5 h-5 animate-spin" /> Loading your profile…
          </div>
        </div>
      </DashboardLayout>
    );
  }

  const verified = profile?.verificationStatus === 'VERIFIED';
  const locationLine = [form.address, form.district, form.state]
    .filter(Boolean)
    .filter((v, i, a) => a.findIndex((x) => x.toLowerCase() === v.toLowerCase()) === i)
    .join(', ');

  return (
    <DashboardLayout role={role}>
      <div className="space-y-5 max-w-5xl mx-auto pb-24">
        {/* Page heading */}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-brand-fresh">Account</div>
            <h1 className="font-display text-2xl font-bold text-foreground flex items-center gap-2">
              <UserIcon className="w-6 h-6 text-brand-fresh" /> {meta.label}
            </h1>
            <p className="text-sm text-foreground-secondary mt-1">{meta.subtitle}</p>
          </div>
          <a href={meta.home} className="text-sm font-semibold text-brand-primary hover:underline inline-flex items-center gap-1">
            Back to dashboard <ChevronRight className="w-4 h-4" />
          </a>
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 flex items-start gap-2">
            <X className="w-4 h-4 mt-0.5 shrink-0" /> {error}
          </div>
        )}

        {/* Profile hero */}
        <section className="rounded-2xl overflow-hidden border border-border bg-white shadow-card">
          <div className="h-28 sm:h-36 bg-gradient-to-br from-brand-deep via-brand-dark to-brand-primary relative overflow-hidden">
            <div className="absolute -right-10 -top-16 w-56 h-56 rounded-full border-[24px] border-white/5" />
            <div className="absolute right-24 top-8 w-28 h-28 rounded-full border-[14px] border-white/5" />
          </div>
          <div className="px-5 sm:px-7 pb-6 -mt-12 relative">
            <div className="flex flex-col sm:flex-row sm:items-end gap-4">
              <div className="relative group shrink-0">
                <div className="w-28 h-28 sm:w-32 sm:h-32 rounded-full border-4 border-white bg-brand-light/40 overflow-hidden shadow-float grid place-items-center">
                  {avatar ? (
                    <img src={avatar} alt={`${form.name || 'User'}'s profile photo`} className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-3xl font-bold text-brand-deep">{initials(form.name)}</span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="absolute bottom-1 right-1 w-9 h-9 rounded-full bg-brand-deep text-white grid place-items-center shadow-lg hover:bg-brand-primary transition-colors"
                  aria-label="Upload profile photo"
                  title="Upload profile photo"
                >
                  <Camera className="w-4 h-4" />
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => { handleAvatarFile(e.target.files?.[0]); e.target.value = ''; }}
                />
              </div>
              <div className="flex-1 min-w-0 sm:pb-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-foreground truncate">{form.name || 'Your name'}</h2>
                  <span className="inline-flex items-center gap-1 rounded-full bg-brand-light px-2.5 py-1 text-[11px] font-bold text-brand-deep">
                    <RoleIcon className="w-3 h-3" /> {role.toUpperCase()}
                  </span>
                  <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold ${verified ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
                    <ShieldCheck className="w-3 h-3" /> {verified ? 'Verified' : 'Pending verification'}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-foreground-secondary">
                  <span className="inline-flex items-center gap-1.5"><Mail className="w-4 h-4" /> {account?.email || '—'}</span>
                  <span className="inline-flex items-center gap-1.5"><Phone className="w-4 h-4" /> {form.phone || 'Not set'}</span>
                  <span className="inline-flex items-center gap-1.5"><MapPin className="w-4 h-4" /> {locationLine || 'Address not set'}</span>
                </div>
              </div>
              {avatar !== avatarBaseline && (
                <button onClick={() => setAvatar(avatarBaseline)} className="text-xs font-semibold text-foreground-secondary hover:text-foreground inline-flex items-center gap-1">
                  <X className="w-3.5 h-3.5" /> Reset photo
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Personal information */}
        <section className="rounded-2xl border border-border bg-white p-5 sm:p-6 shadow-card">
          <div className="flex items-center gap-2 mb-5">
            <UserIcon className="w-5 h-5 text-brand-fresh" />
            <h2 className="text-lg font-bold text-foreground">Personal information</h2>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Full name" value={form.name} onChange={(v) => set('name', v)} placeholder="Your full name" />
            <Field label="Phone number" value={form.phone} onChange={(v) => set('phone', v)} placeholder="10-digit mobile number" />
            <div>
              <label className="block text-xs font-semibold text-foreground-secondary mb-1.5">Email address</label>
              <div className="h-11 px-3 rounded-xl border border-border bg-background-secondary/50 flex items-center text-sm text-foreground-secondary">
                {account?.email || '—'} <span className="ml-2 text-[10px] uppercase tracking-wide text-foreground-muted">(cannot be changed)</span>
              </div>
            </div>
            <Field label="Pincode" value={form.pincode} onChange={(v) => set('pincode', v)} placeholder="e.g. 422001" />
          </div>
        </section>

        {/* Address */}
        <section className="rounded-2xl border border-border bg-white p-5 sm:p-6 shadow-card">
          <div className="flex items-center gap-2 mb-5">
            <MapPin className="w-5 h-5 text-brand-fresh" />
            <h2 className="text-lg font-bold text-foreground">Address</h2>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label={role === 'farmer' ? 'Village / address' : 'Address'} value={form.address} onChange={(v) => set('address', v)} placeholder="Street, village or locality" />
            <Field label="District" value={form.district} onChange={(v) => set('district', v)} placeholder="District" />
            <div>
              <label className="block text-xs font-semibold text-foreground-secondary mb-1.5">State</label>
              <select
                value={form.state}
                onChange={(e) => set('state', e.target.value)}
                className="w-full h-11 px-3 rounded-xl border border-border bg-white text-sm text-foreground focus:border-brand-fresh focus:ring-2 focus:ring-brand-fresh/20 outline-none"
              >
                <option value="">Select state</option>
                {INDIAN_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
                {form.state && !INDIAN_STATES.includes(form.state) && <option value={form.state}>{form.state}</option>}
              </select>
            </div>
          </div>
        </section>

        {/* Role-specific details */}
        <section className="rounded-2xl border border-border bg-white p-5 sm:p-6 shadow-card">
          <div className="flex items-center gap-2 mb-5">
            <RoleIcon className="w-5 h-5 text-brand-fresh" />
            <h2 className="text-lg font-bold text-foreground">{role === 'farmer' ? 'Farm details' : role === 'fpo' ? 'Organisation details' : 'Business details'}</h2>
          </div>
          {role === 'farmer' ? (
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-foreground-secondary mb-1.5">Farmer ID</label>
                <div className="h-11 px-3 rounded-xl border border-border bg-background-secondary/50 flex items-center text-sm font-semibold text-foreground">
                  {profile?.farmerId || '—'}
                </div>
              </div>
              <Field label="Total land area" value={form.totalLandArea} onChange={(v) => set('totalLandArea', v)} placeholder="e.g. 12.4" />
              <div>
                <label className="block text-xs font-semibold text-foreground-secondary mb-1.5">Land unit</label>
                <select
                  value={form.landUnit}
                  onChange={(e) => set('landUnit', e.target.value)}
                  className="w-full h-11 px-3 rounded-xl border border-border bg-white text-sm text-foreground focus:border-brand-fresh focus:ring-2 focus:ring-brand-fresh/20 outline-none"
                >
                  <option value="acres">Acres</option><option value="hectares">Hectares</option><option value="sqm">Square metres</option>
                </select>
              </div>
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 gap-4">
              <Field
                label={role === 'fpo' ? 'Organisation name' : 'Business name'}
                value={form.businessName}
                onChange={(v) => set('businessName', v)}
                placeholder={role === 'fpo' ? 'e.g. Sahyadri FPO' : 'e.g. Green Basket Traders'}
              />
              {role === 'buyer' && (
                <>
                  <Field label="Business type" value={form.businessType} onChange={(v) => set('businessType', v)} placeholder="e.g. Wholesaler, Retailer" />
                  <Field label="GSTIN" value={form.gstin} onChange={(v) => set('gstin', v)} placeholder="e.g. 27AAPFU0939F1ZV" />
                </>
              )}
              {role === 'fpo' && (
                <div className="grid grid-cols-3 gap-2 sm:col-span-2">
                  <Stat label="Listings" value={profile?.listings ?? 0} />
                  <Stat label="Orders" value={profile?.orders ?? 0} />
                  <Stat label="Stock (kg)" value={profile?.inventoryQuantity ?? 0} />
                </div>
              )}
            </div>
          )}
        </section>

        {/* Security */}
        <section className="rounded-2xl border border-border bg-white p-5 sm:p-6 shadow-card">
          <div className="flex items-center gap-2 mb-1">
            <KeyRound className="w-5 h-5 text-brand-fresh" />
            <h2 className="text-lg font-bold text-foreground">Security</h2>
          </div>
          <p className="text-xs text-foreground-secondary mb-5">Change your password. Use at least 6 characters.</p>
          <div className="grid sm:grid-cols-3 gap-4">
            <Field label="Current password" value={pw.current} onChange={(v) => setPw({ ...pw, current: v })} type="password" placeholder="Current password" />
            <Field label="New password" value={pw.next} onChange={(v) => setPw({ ...pw, next: v })} type="password" placeholder="New password" />
            <Field label="Confirm new password" value={pw.confirm} onChange={(v) => setPw({ ...pw, confirm: v })} type="password" placeholder="Repeat new password" />
          </div>
          <button
            onClick={() => void changePassword()}
            disabled={pwSaving || !pw.current || !pw.next}
            className="mt-4 inline-flex items-center gap-2 rounded-xl border border-border px-4 py-2 text-sm font-semibold text-foreground hover:bg-background-secondary transition-colors disabled:opacity-50"
          >
            {pwSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />} Update password
          </button>
        </section>

        {/* Sticky save bar */}
        <div className="fixed bottom-0 left-0 right-0 lg:left-[264px] z-30 border-t border-border bg-white/90 backdrop-blur px-4 py-3 shadow-float">
          <div className="max-w-5xl mx-auto flex items-center justify-between gap-3">
            <div className="text-xs text-foreground-secondary flex items-center gap-2">
              {dirty ? (
                <><Pencil className="w-4 h-4 text-amber-600" /> You have unsaved changes</>
              ) : (
                <><CheckCircle2 className="w-4 h-4 text-emerald-600" /> All changes saved</>
              )}
            </div>
            <div className="flex items-center gap-2">
              {dirty && (
                <button
                  onClick={() => { setForm(baseline); setAvatar(avatarBaseline); }}
                  disabled={saving}
                  className="rounded-xl border border-border px-4 py-2.5 text-sm font-semibold text-foreground-secondary hover:bg-background-secondary disabled:opacity-50"
                >
                  Cancel
                </button>
              )}
              <button
                onClick={() => void save()}
                disabled={!dirty || saving}
                className="inline-flex items-center gap-2 rounded-xl bg-brand-deep px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-primary transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                {saving ? 'Saving…' : 'Save changes'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}

function Field({ label, value, onChange, placeholder, type = 'text' }: {
  label: string; value: string; onChange: (v: string) => void; placeholder?: string; type?: string;
}) {
  return (
    <div>
      <label className="block text-xs font-semibold text-foreground-secondary mb-1.5">{label}</label>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full h-11 px-3 rounded-xl border border-border bg-white text-sm text-foreground placeholder:text-foreground-muted focus:border-brand-fresh focus:ring-2 focus:ring-brand-fresh/20 outline-none transition-all"
      />
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl bg-background-secondary/60 border border-border p-3">
      <div className="text-lg font-bold text-foreground">{value}</div>
      <div className="text-[11px] text-foreground-secondary">{label}</div>
    </div>
  );
}
