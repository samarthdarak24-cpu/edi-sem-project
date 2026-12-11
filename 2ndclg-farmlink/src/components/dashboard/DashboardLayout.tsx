import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, ShoppingBag, Sprout, Package, FileText, TrendingUp,
  BadgeDollarSign, CreditCard, Landmark, MessageSquare, Settings, Users,
  Layers, Boxes, Truck, BarChart3, Bell, Search, LogOut, ChevronRight,
  Shield, TrendingDown, MapPin, CheckCircle, BellOff, X, User, Phone, Save, Edit3, Loader2, Mail,
  Plus, ListOrdered, Brain, Tractor, ShieldCheck, ScrollText, Banknote,
} from 'lucide-react';
import Logo from '../Logo';
import { LanguageSwitcher } from '../LanguageSwitcher';
import { useSystem } from '../../system/SystemContext';
import { useAuth } from '../../system/AuthContext';
import { useAppMode } from '../../system/AppModeContext';
import { useLang } from '../../i18n/index.ts';
import { httpFarmer } from '../../system/http';
import { db, emit } from '../../system/store';
import { getActorIds } from '../../system/session';
import { getNotifications, markNotificationRead, markAllNotificationsRead, getCurrentUser, getFarmerProfile, updateFarmerProfile, getFpoProfile, updateFpoProfile, getBuyerProfile, updateBuyerProfile } from '../../system/api-client';
import { syncNow } from '../../system/backend-sync';
import { connectRealtime } from '../../system/realtime';

const navByRole: Record<string, { label: string; icon: React.ElementType; to: string; badge?: string; newBadge?: boolean }[]> = {
  farmer: [
    { label: 'nav.dashboard', icon: LayoutDashboard, to: '/farmer/dashboard' },
    { label: 'nav.myProduce', icon: ListOrdered, to: '/farmer/produce' },
    { label: 'nav.addProduce', icon: Plus, to: '/farmer/produce' },
    { label: 'nav.orders', icon: FileText, to: '/farmer/orders' },
    { label: 'nav.smartLogistics', icon: Truck, to: '/farmer/logistics', newBadge: true },
    { label: 'nav.aiIntelligence', icon: Brain, to: '/farmer/ai-intelligence', newBadge: true },
    { label: 'nav.payments', icon: CreditCard, to: '/farmer/payments' },
    { label: 'nav.liveMandi', icon: TrendingDown, to: '/farmer/price' },
    { label: 'nav.qualityVerify', icon: ShieldCheck, to: '/farmer/quality-verify' },
    { label: 'nav.traceability', icon: MapPin, to: '/farmer/traceability' },
    { label: 'nav.govSchemes', icon: ScrollText, to: '/farmer/schemes' },
    { label: 'My Profile', icon: User, to: '/farmer/profile' },
    { label: 'nav.settings', icon: Settings, to: '/farmer/farm' },
  ],
  fpo: [
    { label: 'nav.dashboard', icon: LayoutDashboard, to: '/fpo/dashboard' },
    { label: 'nav.marketplace', icon: ShoppingBag, to: '/fpo/marketplace' },
    { label: 'nav.farmers', icon: Users, to: '/fpo/farmers' },
    { label: 'nav.produce', icon: Package, to: '/fpo/produce' },
    { label: 'nav.inventory', icon: Boxes, to: '/fpo/inventory' },
    { label: 'nav.orders', icon: FileText, to: '/fpo/orders' },
    { label: 'nav.quality', icon: Shield, to: '/fpo/quality' },
    { label: 'nav.payments', icon: CreditCard, to: '/fpo/payments' },
    { label: 'nav.logistics', icon: Truck, to: '/fpo/logistics' },
    { label: 'nav.aiInsights', icon: BarChart3, to: '/fpo/ai-insights' },
    { label: 'nav.blockchain', icon: Shield, to: '/fpo/blockchain' },
    { label: 'My Profile', icon: User, to: '/fpo/profile' },
  ],
  buyer: [
    { label: 'nav.dashboard', icon: LayoutDashboard, to: '/buyer/dashboard' },
    { label: 'nav.marketplace', icon: ShoppingBag, to: '/buyer/marketplace' },
    { label: 'nav.requirements', icon: Layers, to: '/buyer/requirements' },
    { label: 'nav.orders', icon: FileText, to: '/buyer/orders' },
    { label: 'nav.quality', icon: Shield, to: '/buyer/quality' },
    { label: 'nav.payments', icon: CreditCard, to: '/buyer/payments' },
    { label: 'nav.suppliers', icon: Users, to: '/buyer/suppliers' },
    { label: 'nav.traceability', icon: MapPin, to: '/buyer/traceability' },
    { label: 'nav.aiInsights', icon: BarChart3, to: '/buyer/ai-insights' },
    { label: 'nav.blockchain', icon: Shield, to: '/buyer/blockchain' },
    { label: 'My Profile', icon: User, to: '/buyer/profile' },
  ],
  admin: [
    { label: 'nav.dashboard', icon: LayoutDashboard, to: '/admin/dashboard' },
    { label: 'nav.users', icon: Users, to: '/admin/users' },
    { label: 'nav.farmers', icon: Sprout, to: '/admin/farmers' },
    { label: 'nav.fpos', icon: Layers, to: '/admin/fpos' },
    { label: 'nav.buyers', icon: ShoppingBag, to: '/admin/buyers' },
    { label: 'nav.produce', icon: Package, to: '/admin/produce' },
    { label: 'nav.orders', icon: FileText, to: '/admin/orders' },
    { label: 'nav.payments', icon: CreditCard, to: '/admin/payments' },
    { label: 'nav.settlements', icon: Banknote, to: '/admin/settlements' },
    { label: 'nav.verification', icon: BadgeDollarSign, to: '/admin/verification' },
    { label: 'nav.reports', icon: BarChart3, to: '/admin/reports' },
    { label: 'nav.schemes', icon: Landmark, to: '/admin/schemes' },
    { label: 'nav.analytics', icon: BarChart3, to: '/admin/analytics' },
    { label: 'nav.liveMandi', icon: TrendingDown, to: '/admin/mandi' },
    { label: 'nav.blockchain', icon: Shield, to: '/admin/blockchain' },
  ],
};

const roleLabel: Record<string, string> = {
  farmer: 'Farmer', fpo: 'FPO', buyer: 'Buyer', admin: 'Admin',
};

export const DashboardLayout: React.FC<{ role: string; children: React.ReactNode }> = ({ role, children }) => {
  const { t } = useLang();
  const nav = navByRole[role] || navByRole.farmer;
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { toggleMode } = useAppMode();
  // Real sign-out. The header's "Logout" control used to be a bare
  // <Link to="/login">, which navigated to the login page but never cleared the
  // token or the cached user. The browser therefore stayed authenticated: the
  // next visit to a dashboard still resolved the previous account while the
  // token on disk was stale, so every request 401'd and every page came up
  // empty — the classic "logged out but nothing works" state.
  const { logout } = useAuth();
  const [user, setUser] = useState<any>(getCurrentUser());
  const [mobileOpen, setMobileOpen] = useState(false);
  const { version: storeVersion } = useSystem();

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<{ category: string; label: string; to: string }[]>([]);
  const [showSearchDropdown, setShowSearchDropdown] = useState(false);

  const [profile, setProfile] = useState<any>(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileSaving, setProfileSaving] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [editForm, setEditForm] = useState({
    name: '', phone: '', email: '', village: '', district: '', state: '', pincode: '', address: ''
  });
  const profileRef = useRef<HTMLDivElement>(null);

  // Notifications belong to whoever is signed in. This used to be pinned to
  // 'U-F102', so the bell was empty for every other account.
  const sessionUserId = getActorIds(
    role === 'admin' ? 'FARMER' : (role.toUpperCase() as 'FARMER' | 'FPO' | 'BUYER')
  ).userId;

  const notifications = useMemo(
    () => db.notifications.filter(n => n.userId === sessionUserId),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [storeVersion, sessionUserId]
  );
  // Real unread count — the badge previously showed a hardcoded minimum of 8
  // for farmers to match a design mock, which contradicted the actual data.
  const unreadCount = notifications.filter(n => !n.read).length;
  const [showNotifications, setShowNotifications] = useState(false);

  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults([]);
      return;
    }
    const q = searchQuery.toLowerCase();
    const results: { category: string; label: string; to: string }[] = [];

    // Results must land on the signed-in role's own pages — these used to be
    // hardcoded to /farmer/*, so a buyer or FPO clicking a hit was sent to a
    // route they cannot access.
    const produceTo = role === 'buyer' ? '/buyer/marketplace' : `/${role}/produce`;
    const mandiTo = role === 'farmer' ? '/farmer/price'
      : role === 'fpo' ? '/fpo/analytics'
        : role === 'admin' ? '/admin/mandi' : '/buyer/marketplace';

    db.produce.forEach(p => {
      if (p.cropName.toLowerCase().includes(q)) {
        results.push({ category: 'Produce', label: `${p.cropName} (${p.availableQuantity} KG available)`, to: produceTo });
      }
    });

    db.orders.forEach(o => {
      const cropName = (o.items?.[0] as any)?.produce?.cropName || o.items?.[0]?.produceId || 'Produce';
      const ref = String(o.orderNumber ?? o.id);
      if (ref.toLowerCase().includes(q) || cropName.toLowerCase().includes(q)) {
        results.push({ category: 'Order', label: `Order ${ref} - ${cropName}`, to: `/${role}/orders` });
      }
    });

    db.marketPrices.forEach(m => {
      if (m.crop.toLowerCase().includes(q) || m.mandi.toLowerCase().includes(q)) {
        results.push({ category: 'Mandi', label: `${m.mandi} - ${m.crop} price`, to: mandiTo });
      }
    });

    db.governmentSchemes.forEach(s => {
      if (s.name.toLowerCase().includes(q) || s.description.toLowerCase().includes(q)) {
        results.push({ category: 'Scheme', label: s.name, to: `/${role}/schemes` });
      }
    });

    setSearchResults(results.slice(0, 5));
  }, [searchQuery]);

  useEffect(() => {
    const loadProfile = async () => {
      setProfileLoading(true);
      try {
        let data: any = null;
        if (role === 'farmer') {
          data = await getFarmerProfile();
        } else if (role === 'fpo') {
          data = await getFpoProfile();
        } else if (role === 'buyer') {
          data = await getBuyerProfile();
        }
        if (data?.profile) {
          setProfile(data.profile);
          setEditForm({
            name: data.profile.user?.name || data.profile.name || '',
            phone: data.profile.user?.phone || '',
            email: data.profile.user?.email || '',
            village: data.profile.village || '',
            district: data.profile.district || '',
            state: data.profile.state || '',
            pincode: data.profile.pincode || '',
            address: data.profile.address || data.profile.contactPerson || '',
          });
        }
      } catch { /* ignore */ }
      setProfileLoading(false);
    };
    loadProfile();
  }, [role]);

  const handleProfileSave = async () => {
    setProfileSaving(true);
    try {
      if (role === 'farmer') {
        await updateFarmerProfile({
          village: editForm.village,
          district: editForm.district,
          state: editForm.state,
          pincode: editForm.pincode,
        });
      } else if (role === 'fpo') {
        await updateFpoProfile({
          name: editForm.name,
          contactPerson: editForm.address,
          district: editForm.district,
          state: editForm.state,
          pincode: editForm.pincode,
          address: editForm.address,
        });
      } else if (role === 'buyer') {
        await updateBuyerProfile({
          businessName: editForm.name,
          address: editForm.address,
          district: editForm.district,
          state: editForm.state,
          pincode: editForm.pincode,
        });
      }
      setProfile(prev => prev ? { ...prev, ...editForm } : prev);
      setEditMode(false);
    } catch { /* ignore */ }
    setProfileSaving(false);
  };

  const handleProfileCancel = () => {
    if (profile) {
      setEditForm({
        name: profile.user?.name || profile.name || '',
        phone: profile.user?.phone || '',
        email: profile.user?.email || '',
        village: profile.village || '',
        district: profile.district || '',
        state: profile.state || '',
        pincode: profile.pincode || '',
        address: profile.address || profile.contactPerson || '',
      });
    }
    setEditMode(false);
  };

  // Update the store immediately for snappy UI, then persist to the backend so
  // the read state survives a reload (previously only the in-memory store was
  // touched, so every notification came back unread after a refresh).
  const handleMarkAllNotificationsRead = async () => {
    db.notifications.forEach(n => { if (n.userId === sessionUserId) n.read = true; });
    emit();
    try { await markAllNotificationsRead(); } catch { /* offline: local state stands */ }
  };

  const handleMarkNotificationRead = async (nId: string) => {
    const notif = db.notifications.find(n => n.id === nId);
    if (notif) {
      notif.read = true;
      emit();
    }
    try { await markNotificationRead(nId); } catch { /* offline: local state stands */ }
  };

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) setShowProfile(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // Primary: live WebSocket channel. The server pushes order/payment/quality/
  // shipment events; each push re-syncs the store so the open dashboard updates
  // without a manual refresh.
  useEffect(() => {
    const uid = getCurrentUser()?.id;
    if (!uid) return;
    const disconnect = connectRealtime(uid, role.toUpperCase());
    return disconnect;
  }, [role]);

  // Safety net: if the socket is unavailable (proxy/firewall), fall back to a
  // slow poll while the tab is visible so data still refreshes eventually.
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') syncNow().catch(() => {});
    }, 60000);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="min-h-screen bg-background flex">
      {/* Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col bg-brand-dark text-white/80 p-5 sticky top-0 h-screen">
        <Link to="/" className="px-1 mb-6">
          <Logo size="sm" tagline="Smart Farming, Better Future" />
        </Link>

        {/* Profile card */}
        <div className="rounded-2xl bg-white/5 border border-white/10 p-3.5 mb-5">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-full overflow-hidden bg-brand-fresh/20 grid place-items-center text-brand-fresh font-display font-extrabold text-sm shrink-0">
              {role === 'farmer' ? (
                <img src="/farmer.jpj.jpg" alt="Farmer" className="w-full h-full object-cover" onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }} />
              ) : null}
              {(role !== 'farmer') && ((user?.name?.[0] ?? 'U'))}
            </div>
            <div className="min-w-0 flex-1">
              <div className="font-display font-bold text-white text-[13px] truncate">{user?.name ?? 'Guest'}</div>
              <div className="text-[10.5px] text-white/55 truncate">{role === 'farmer' ? 'Progressive Farmer' : role === 'fpo' ? 'FPO Manager' : role === 'buyer' ? 'Procurement Lead' : 'Administrator'}</div>
            </div>
            <span className="px-2 py-0.5 rounded-full bg-brand-fresh/20 text-brand-fresh text-[9px] font-bold uppercase tracking-wider flex items-center gap-1">
              <CheckCircle className="w-2.5 h-2.5" /> Verified
            </span>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto hide-scrollbar space-y-1 pr-1">
          {nav.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.to;
            const isNotifications = item.label === 'Notifications' && role === 'farmer';
            const badgeCount = isNotifications && unreadCount > 0 ? String(unreadCount) : null;
            return (
              <Link
                key={`${item.label}-${item.to}`}
                to={item.to}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-medium transition-all ${
                  active ? 'bg-brand-fresh/20 text-brand-fresh' : 'text-white/65 hover:bg-white/5 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="flex-1">{t(item.label)}</span>
                {item.newBadge && (
                  <span className="px-1.5 py-0.5 rounded-md bg-brand-fresh/25 text-brand-fresh text-[9px] font-bold uppercase tracking-wider">new</span>
                )}
                {badgeCount && (
                  <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-brand-fresh text-brand-dark text-[10px] font-extrabold grid place-items-center">{badgeCount}</span>
                )}
                {active && <ChevronRight className="w-3.5 h-3.5" />}
              </Link>
            );
          })}
        </nav>

        <Link to="/farmer/farm" className="mt-4 flex items-center gap-2 px-3 py-2.5 rounded-xl text-[13px] text-white/55 hover:bg-white/5 hover:text-white transition-colors">
          <Settings className="w-4 h-4" /> Settings
        </Link>
      </aside>

      {/* Main */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-background/85 backdrop-blur-xl border-b border-border px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 flex-1">
            <button onClick={() => setMobileOpen((v) => !v)} className="lg:hidden p-2 -ml-2 text-foreground-secondary">
              <span className="block w-5 h-0.5 bg-current mb-1" /><span className="block w-5 h-0.5 bg-current mb-1" /><span className="block w-5 h-0.5 bg-current" />
            </button>
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-foreground-muted" />
              <input
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setShowSearchDropdown(true);
                }}
                onFocus={() => setShowSearchDropdown(true)}
                placeholder="Search crops, orders, suppliers..."
                className="w-full h-10 pl-10 pr-4 rounded-full bg-white border border-border text-sm focus:outline-none focus:border-brand-fresh"
              />

              {showSearchDropdown && searchQuery.trim() && (
                <div className="absolute top-full left-0 right-0 mt-2 bg-white border border-border rounded-2xl shadow-xl z-50 overflow-hidden">
                  <div className="p-2 border-b border-border flex justify-between items-center bg-background-secondary">
                    <span className="text-[10px] font-bold text-foreground-secondary uppercase tracking-wider">Search Results</span>
                    <button onClick={() => setShowSearchDropdown(false)} className="text-foreground-secondary hover:text-foreground">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="max-h-60 overflow-y-auto">
                    {searchResults.length === 0 ? (
                      <div className="p-4 text-xs text-foreground-secondary text-center">No results found for "{searchQuery}"</div>
                    ) : (
                      searchResults.map((r, i) => (
                        <button
                          key={i}
                          onClick={() => {
                            navigate(r.to);
                            setShowSearchDropdown(false);
                            setSearchQuery('');
                          }}
                          className="w-full text-left px-4 py-2.5 hover:bg-brand-sage/10 flex items-center justify-between text-sm transition-colors border-b border-border/30 last:border-b-0"
                        >
                          <div>
                            <span className="text-[10px] font-bold uppercase tracking-wider text-brand-deep px-1.5 py-0.5 bg-brand-fresh/10 rounded mr-2">{r.category}</span>
                            <span className="text-foreground font-medium">{r.label}</span>
                          </div>
                          <ChevronRight className="w-3.5 h-3.5 text-foreground-secondary" />
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3">
            <LanguageSwitcher compact />
            {/* Notifications Bell */}
            <div className="relative">
              <button
                onClick={() => setShowNotifications(!showNotifications)}
                className="w-10 h-10 rounded-full bg-white border border-border grid place-items-center text-foreground-secondary hover:text-brand-deep relative transition-all active:scale-95"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute top-2 right-2.5 w-2.5 h-2.5 rounded-full bg-brand-fresh border border-white animate-pulse" />
                )}
              </button>

              {showNotifications && (
                <div className="absolute right-0 mt-2 w-80 bg-white border border-border rounded-2xl shadow-xl z-50 overflow-hidden">
                  <div className="p-3 border-b border-border flex justify-between items-center bg-background-secondary">
                    <span className="text-xs font-bold text-foreground">Notifications ({unreadCount})</span>
                    {unreadCount > 0 && (
                      <button onClick={handleMarkAllNotificationsRead} className="text-[10px] font-bold text-brand-deep hover:underline">
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-60 overflow-y-auto divide-y divide-border/50">
                    {notifications.length === 0 ? (
                      <div className="p-6 text-center text-xs text-foreground-secondary flex flex-col items-center gap-2">
                        <BellOff className="w-6 h-6 opacity-30" />
                        <span>No notifications yet</span>
                      </div>
                    ) : (
                      notifications.map(n => (
                        <div
                          key={n.id}
                          className={`p-3 text-xs hover:bg-brand-sage/5 transition-colors cursor-pointer ${!n.read ? 'bg-brand-fresh/5 font-semibold' : ''}`}
                          onClick={() => handleMarkNotificationRead(n.id)}
                        >
                          <div className="flex justify-between items-start gap-1">
                            <p className="text-foreground leading-relaxed">{n.message}</p>
                            {!n.read && <span className="w-1.5 h-1.5 bg-brand-fresh rounded-full shrink-0 mt-1" />}
                          </div>
                          <span className="text-[9px] text-foreground-muted block mt-1.5">{n.createdAt}</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* User Profile */}
            <div className="relative" ref={profileRef}>
              <button
                onClick={() => setShowProfile(!showProfile)}
                className="flex items-center gap-3 hover:bg-gray-50 rounded-xl px-2 py-1.5 transition-colors"
              >
                <div className="text-right hidden sm:block">
                  {profileLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin text-gray-400 mx-auto" />
                  ) : editMode ? (
                    <div className="flex items-center gap-1">
                      <button
                        onClick={(e) => { e.stopPropagation(); handleProfileSave(); }}
                        disabled={profileSaving}
                        className="p-1 rounded-lg hover:bg-green-50 transition-colors"
                      >
                        {profileSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin text-green-600" /> : <Save className="w-3.5 h-3.5 text-green-600" />}
                      </button>
                      <button
                        onClick={(e) => { e.stopPropagation(); handleProfileCancel(); }}
                        className="p-1 rounded-lg hover:bg-gray-100 transition-colors"
                      >
                        <X className="w-3.5 h-3.5 text-gray-500" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="text-sm font-bold text-foreground leading-tight">{profile?.user?.name || profile?.name || user?.name || 'User'}</div>
                      <div className="text-[11px] text-foreground-secondary">
                        {profile ? [profile.village, profile.district, profile.state].filter(Boolean).join(', ') || [profile.address, profile.district, profile.state].filter(Boolean).join(', ') || 'View profile' : 'View profile'}
                      </div>
                    </>
                  )}
                </div>
                <div className="w-10 h-10 rounded-full overflow-hidden border border-brand-fresh/40 shrink-0 bg-brand-fresh/20 grid place-items-center text-brand-deep font-bold text-sm">
                  {profile?.user?.avatar || profile?.avatar || user?.avatar ? (
                    <img
                      src={profile?.user?.avatar || profile?.avatar || user?.avatar}
                      alt={`${user?.name || 'User'}'s profile photo`}
                      className="w-full h-full object-cover"
                      onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                    />
                  ) : (
                    <>{user?.name?.charAt(0)?.toUpperCase() || 'U'}</>
                  )}
                </div>
              </button>

              {showProfile && !profileLoading && (
                <div className="absolute right-0 mt-2 w-80 bg-white border border-border rounded-2xl shadow-xl z-50 overflow-hidden">
                  {editMode ? (
                    <div className="p-4 space-y-3 max-h-[70vh] overflow-y-auto">
                      <div className="flex items-center justify-between mb-2">
                        <span className="font-bold text-sm text-foreground">Edit Profile</span>
                      </div>
                      <div>
                        <label className="text-[10px] font-semibold text-foreground-secondary uppercase tracking-wider mb-1 block">Name</label>
                        <div className="relative">
                          <User className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-foreground-muted" />
                          <input
                            value={editForm.name}
                            onChange={e => setEditForm({ ...editForm, name: e.target.value })}
                            className="w-full h-9 pl-9 pr-3 rounded-lg border border-border text-sm focus:border-brand-fresh focus:ring-1 focus:ring-brand-fresh/20 outline-none"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="text-[10px] font-semibold text-foreground-secondary uppercase tracking-wider mb-1 block">Phone</label>
                        <div className="relative">
                          <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-foreground-muted" />
                          <input
                            value={editForm.phone}
                            onChange={e => setEditForm({ ...editForm, phone: e.target.value })}
                            className="w-full h-9 pl-9 pr-3 rounded-lg border border-border text-sm focus:border-brand-fresh focus:ring-1 focus:ring-brand-fresh/20 outline-none"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="text-[10px] font-semibold text-foreground-secondary uppercase tracking-wider mb-1 block">Village / Address</label>
                        <div className="relative">
                          <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-foreground-muted" />
                          <input
                            value={editForm.address || editForm.village}
                            onChange={e => setEditForm({ ...editForm, address: e.target.value, village: e.target.value })}
                            className="w-full h-9 pl-9 pr-3 rounded-lg border border-border text-sm focus:border-brand-fresh focus:ring-1 focus:ring-brand-fresh/20 outline-none"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="text-[10px] font-semibold text-foreground-secondary uppercase tracking-wider mb-1 block">District</label>
                        <div className="relative">
                          <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-foreground-muted" />
                          <input
                            value={editForm.district}
                            onChange={e => setEditForm({ ...editForm, district: e.target.value })}
                            className="w-full h-9 pl-9 pr-3 rounded-lg border border-border text-sm focus:border-brand-fresh focus:ring-1 focus:ring-brand-fresh/20 outline-none"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="text-[10px] font-semibold text-foreground-secondary uppercase tracking-wider mb-1 block">State</label>
                          <input
                            value={editForm.state}
                            onChange={e => setEditForm({ ...editForm, state: e.target.value })}
                            className="w-full h-9 px-3 rounded-lg border border-border text-sm focus:border-brand-fresh focus:ring-1 focus:ring-brand-fresh/20 outline-none"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-semibold text-foreground-secondary uppercase tracking-wider mb-1 block">Pincode</label>
                          <input
                            value={editForm.pincode}
                            onChange={e => setEditForm({ ...editForm, pincode: e.target.value })}
                            className="w-full h-9 px-3 rounded-lg border border-border text-sm focus:border-brand-fresh focus:ring-1 focus:ring-brand-fresh/20 outline-none"
                          />
                        </div>
                      </div>
                      <button
                        onClick={handleProfileSave}
                        disabled={profileSaving}
                        className="w-full h-10 mt-2 bg-brand-deep text-white rounded-lg text-sm font-semibold hover:bg-brand-deep/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                      >
                        {profileSaving ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Saving...</span>
                          </>
                        ) : (
                          <>
                            <Save className="w-4 h-4" />
                            <span>Save Changes</span>
                          </>
                        )}
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="px-4 py-3 border-b border-border flex items-center justify-between">
                        <div>
                          <p className="font-bold text-sm text-foreground">{profile?.user?.name || profile?.name || user?.name || 'User'}</p>
                          <p className="text-xs text-foreground-secondary">{profile?.user?.email || user?.email || ''}</p>
                        </div>
                        <button
                          onClick={() => { setShowProfile(false); navigate(`/${role}/profile`); }}
                          className="text-[10px] font-semibold px-3 py-1.5 rounded-full bg-brand-deep text-white hover:bg-brand-deep/90 transition-colors flex items-center gap-1"
                        >
                          <Edit3 className="w-3 h-3" />
                          Edit
                        </button>
                      </div>
                      <div className="px-4 py-3 space-y-2">
                        {profile && (
                          <>
                            <div className="flex items-center gap-2 text-xs text-foreground-secondary">
                              <Phone className="w-3.5 h-3.5 text-foreground-muted" />
                              <span>{profile.user?.phone || 'Not set'}</span>
                            </div>
                            <div className="flex items-center gap-2 text-xs text-foreground-secondary">
                              <Mail className="w-3.5 h-3.5 text-foreground-muted" />
                              <span>{profile.user?.email || 'Not set'}</span>
                            </div>
                            <div className="flex items-center gap-2 text-xs text-foreground-secondary">
                              <MapPin className="w-3.5 h-3.5 text-foreground-muted" />
                              <span>{[profile.village, profile.district, profile.state].filter(Boolean).join(', ') || [profile.address, profile.district, profile.state].filter(Boolean).join(', ') || 'Not set'}</span>
                            </div>
                            {profile.pincode && (
                              <div className="flex items-center gap-2 text-xs text-foreground-secondary">
                                <span className="text-foreground-muted font-mono text-[10px] font-semibold">PIN</span>
                                <span>{profile.pincode}</span>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                      <div className="py-1 border-t border-border">
                        <button
                          onClick={() => { toggleMode(); }}
                          className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-foreground-secondary hover:bg-background-secondary/50 transition-colors"
                        >
                          <Settings className="w-4 h-4" />
                          Switch Mode
                        </button>
                        <button
                          type="button"
                          onClick={() => { logout(); navigate('/login'); }}
                          className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-red-600 hover:bg-red-50 transition-colors"
                        >
                          <LogOut className="w-4 h-4" />
                          Logout
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>

        {/* mobile nav */}
        {mobileOpen && (
          <div className="lg:hidden bg-brand-dark text-white p-4 space-y-1">
            {nav.map((item) => {
              const Icon = item.icon;
              return (
                <Link key={item.to} to={item.to} onClick={() => setMobileOpen(false)} className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-white/70">
                  <Icon className="w-4 h-4" /> {t(item.label)}
                </Link>
              );
            })}
          </div>
        )}

        {/* App.tsx already owns the page-level <main>; nesting a second one
            produced invalid HTML and broke assistive-tech landmark queries. */}
        <div className="flex-1 p-5 sm:p-8 max-w-[1400px] w-full mx-auto">{children}</div>
      </div>
    </div>
  );
};
