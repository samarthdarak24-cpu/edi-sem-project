import React, { useState, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, useLocation } from 'react-router-dom';
import { AppProvider } from './context/AppContext';
import { InitialLoader } from './components/InitialLoader';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
// The modals pull in framer-motion (and canvas-confetti). They are typed
// React.lazy components and are only mounted when their context state is set,
// so neither dependency enters the first-load graph (U-08).
const ProductDetailModal = React.lazy(() =>
  import('./components/ProductDetailModal').then((m) => ({ default: m.ProductDetailModal })),
);
const QuoteRequestModal = React.lazy(() =>
  import('./components/QuoteRequestModal').then((m) => ({ default: m.QuoteRequestModal })),
);
// The voice widget pulls in the OpenAI SDK and the Pipecat transport, which are
// dead weight for anyone who never opens the microphone. Loading it lazily keeps
// them out of the first-load bundle (U-08).
const VoiceAssistant = React.lazy(() =>
  import('./components/VoiceAssistant/VoiceAssistant').then((m) => ({ default: m.VoiceAssistant })),
);
import { httpAuth } from './system/http';
import { useApp } from './context/AppContext';
// Typed lazy wrapper: the generic helper in LazyExports erases props, so keep
// this one explicit to preserve { role, title } on the placeholder (U-08).
const DashboardPlaceholder = React.lazy(() =>
  import('./pages/DashboardPlaceholder').then((m) => ({ default: m.DashboardPlaceholder })),
);
import {
  HomePage, CompleteLoginPage, CompleteRegisterPage,
  MarketplacePage, AIInsightsPage, HowItWorksPage, AboutPage,
  TraceabilityPage, FarmersPage, BuyersPage, FpoPage, ContactPage,
  AdminDashboard, FpoAnalyticsDashboard, BuyerAnalyticsDashboard, LiveFarmerDashboard,
  DemandForecastPage,
  FpoLotsPage, FpoCertificatesPage, FpoRequirementsPage, FpoTraceabilityPage, FpoReportsPage, FpoNotificationsPage,
  BuyerMatchesPage, BuyerBidsPage, BuyerEscrowPage, BuyerLogisticsPage,
  BuyerOrderDetailPage, BuyerRequirementDetailPage,
  AdminQualityPage, AdminTraceabilityPage, AdminAuditPage,
} from './pages/LazyExports';
import { ToastProvider } from './components/dashboard/ui';
// U-08: the dashboard module is ~5,600 lines and pulls in charts/motion/icons.
// Load it only when a /farmer /fpo /buyer /admin route is actually rendered.
const DashboardZone = React.lazy(() => import('./pages/DashboardZone'));
// Unified profile page (farmer / FPO / buyer). Lazy like the other dashboard
// screens so it stays out of the landing-page bundle.
const ProfilePage = React.lazy(() => import('./pages/ProfilePage'));
import { AuthProvider } from './system/AuthContext';
import { AppModeProvider } from './system/AppModeContext';
// SystemProvider reads the Dexie-backed store. Loading it after the intro
// loader keeps the IndexedDB layer out of the first-load graph (U-08).
const SystemProvider = React.lazy(() =>
  import('./system/SystemContext').then((m) => ({ default: m.SystemProvider })),
);
// Warm the deferred provider/store in parallel with the entry chunk. Without
// this, the post-loader render pays an extra Slow-3G round trip (U-08).
void import('./system/SystemContext');
import { RoleRoute, type GuardRole } from './system/RouteGuards';

/** Lowercase URL prefix → the role the section belongs to. */
const SECTION_ROLE: Record<'farmer' | 'fpo' | 'buyer' | 'admin', GuardRole> = {
  farmer: 'FARMER', fpo: 'FPO', buyer: 'BUYER', admin: 'ADMIN',
};

const ScrollToTop: React.FC = () => {
  const { pathname, state } = useLocation();
  const [prevPathname, setPrevPathname] = useState(pathname);
  
  useEffect(() => {
    // Only scroll to top when pathname actually changes (not on initial render)
    if (pathname !== prevPathname) {
      // Don't scroll if the state has a scroll flag set to false
      if (state && (state as any).preserveScroll) {
        setPrevPathname(pathname);
        return;
      }
      
      // Use requestAnimationFrame to ensure DOM is ready
      requestAnimationFrame(() => {
        window.scrollTo({ top: 0, behavior: 'instant' });
      });
      
      setPrevPathname(pathname);
    }
  }, [pathname, state, prevPathname]);
  
  return null;
};

const subRoutes: Record<string, { seg: string; label: string }[]> = {
  farmer: [
    { seg: 'marketplace', label: 'Marketplace' }, { seg: 'farm', label: 'My Farm' },
    { seg: 'produce', label: 'Produce' }, { seg: 'orders', label: 'Orders' },
    { seg: 'logistics', label: 'Smart Logistics' }, { seg: 'ai-intelligence', label: 'AI Intelligence' },
    { seg: 'ai-insights', label: 'AI Insights' }, { seg: 'demand', label: 'Demand Forecast' },
    { seg: 'price', label: 'Price Prediction' }, { seg: 'quality-verify', label: 'Quality Verify' },
    { seg: 'traceability', label: 'Traceability' }, { seg: 'payments', label: 'Payments' },
    { seg: 'schemes', label: 'Schemes' }, { seg: 'assistant', label: 'AI Assistant' },
    { seg: 'profile', label: 'My Profile' },
    { seg: 'settings', label: 'Settings' }, { seg: 'blockchain', label: 'Blockchain' },
  ],
  fpo: [
    { seg: 'farmers', label: 'Farmers' }, { seg: 'produce', label: 'Produce' },
    { seg: 'stock-hub', label: 'Stock Hub' }, { seg: 'aggregation', label: 'Aggregation' },
    { seg: 'lots', label: 'Aggregated Lots' }, { seg: 'listings', label: 'Listings' },
    { seg: 'inventory', label: 'Inventory' }, { seg: 'notifications', label: 'Notifications' },
    { seg: 'profile', label: 'Profile' }, { seg: 'settlements', label: 'Settlements' },
    { seg: 'orders', label: 'Orders' }, { seg: 'buyers', label: 'Buyers' },
    { seg: 'marketplace', label: 'Marketplace' },
    { seg: 'requirements', label: 'Buyer Requirements' },
    { seg: 'quality', label: 'Quality' }, { seg: 'certificates', label: 'Certificates' },
    { seg: 'payments', label: 'Payments' }, { seg: 'logistics', label: 'Logistics' },
    { seg: 'traceability', label: 'Traceability' },
    { seg: 'analytics', label: 'Analytics' }, { seg: 'reports', label: 'Reports' },
    { seg: 'ai-insights', label: 'AI Insights' },
    { seg: 'schemes', label: 'Schemes' }, { seg: 'assistant', label: 'AI Assistant' },
    { seg: 'settings', label: 'Settings' },
    { seg: 'blockchain', label: 'Blockchain' },
  ],
  buyer: [
    { seg: 'marketplace', label: 'Marketplace' }, { seg: 'orders', label: 'Orders' },
    { seg: 'suppliers', label: 'Suppliers' }, { seg: 'procurement', label: 'Procurement Hub' },
    { seg: 'bulk-procurement', label: 'Bulk Procurement' }, { seg: 'insights', label: 'Insights' },
    { seg: 'profile', label: 'Profile' },
    { seg: 'requirements', label: 'Requirements' }, { seg: 'matches', label: 'Supplier Matches' },
    { seg: 'bids', label: 'Supplier Bids' },
    { seg: 'quality', label: 'Quality' }, { seg: 'traceability', label: 'Traceability' },
    { seg: 'payments', label: 'Payments' }, { seg: 'escrow', label: 'Escrow' },
    { seg: 'logistics', label: 'Logistics' },
    { seg: 'analytics', label: 'Analytics' },
    { seg: 'ai-insights', label: 'AI Insights' }, { seg: 'schemes', label: 'Schemes' },
    { seg: 'assistant', label: 'AI Assistant' }, { seg: 'blockchain', label: 'Blockchain' },
    { seg: 'settings', label: 'Settings' },
  ],
  admin: [
    { seg: 'users', label: 'Users' }, { seg: 'farmers', label: 'Farmers' },
    { seg: 'fpos', label: 'FPOs' }, { seg: 'buyers', label: 'Buyers' },
    { seg: 'produce', label: 'Produce' }, { seg: 'orders', label: 'Orders' },
    { seg: 'payments', label: 'Payments' }, { seg: 'settlements', label: 'Settlements' },
    { seg: 'verification', label: 'Verification' },
    { seg: 'quality', label: 'Quality Analytics' },
    { seg: 'traceability', label: 'Traceability' }, { seg: 'audit', label: 'Audit Trail' },
    { seg: 'reports', label: 'Reports' }, { seg: 'schemes', label: 'Schemes' },
    { seg: 'analytics', label: 'Analytics' }, { seg: 'mandi', label: 'Live Mandi' },
    { seg: 'blockchain', label: 'Blockchain' }, { seg: 'settings', label: 'Settings' },
  ],
};

/**
 * Bridges the REST backend into the in-memory store the dashboards render from.
 *
 * Runs once the store has finished hydrating from IndexedDB, then re-runs on
 * every dashboard entry so a freshly logged-in role (and any mutations made in
 * another tab) are reflected. Failures are swallowed inside the sync module —
 * the seeded dataset stays in place when the backend is unreachable.
 */
const BackendSync: React.FC = () => {
  const { pathname } = useLocation();
  const isDashboard = /^\/(farmer|fpo|buyer|admin)(\/|$)/.test(pathname);

  useEffect(() => {
    let cancelled = false;
    // The store + sync module are ~40 KB gzip; fetch them only when a dashboard
    // is actually in play instead of on every first load (U-08).
    Promise.all([import('./system/store'), import('./system/backend-sync')])
      .then(([{ whenReady }, { syncOnce }]) =>
        whenReady.then(() => { if (!cancelled) return syncOnce(); }))
      .catch(() => { /* store hydration failed — keep demo data */ });
    return () => { cancelled = true; };
  }, [isDashboard]);

  return null;
};

const ForgotPassword: React.FC = () => {
  const [identifier, setIdentifier] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [status, setStatus] = useState<{ kind: 'idle' | 'busy' | 'sent' | 'done' | 'error'; message: string }>({
    kind: 'idle',
    message: '',
  });

  const request = async () => {
    if (!identifier.trim()) {
      setStatus({ kind: 'error', message: 'Enter your registered mobile or email.' });
      return;
    }
    setStatus({ kind: 'busy', message: 'Sending…' });
    const res: any = await httpAuth.forgotPassword(identifier.trim());
    if (!res?.success) {
      setStatus({ kind: 'error', message: res?.error ?? 'Could not send the reset link.' });
      return;
    }
    const token = res.data?.resetToken ?? '';
    setResetToken(token);
    setStatus({
      kind: 'sent',
      message: token
        // No mail/SMS transport is configured, so the token comes back inline.
        ? 'Reset link ready. This demo has no mail service, so set your new password below.'
        : (res.data?.message ?? 'If that account exists, a reset link has been sent.'),
    });
  };

  const submitNewPassword = async () => {
    if (newPassword.length < 6) {
      setStatus({ kind: 'error', message: 'Use at least 6 characters.' });
      return;
    }
    setStatus({ kind: 'busy', message: 'Updating…' });
    const res: any = await httpAuth.resetPassword(resetToken, newPassword);
    if (!res?.success) {
      setStatus({ kind: 'error', message: res?.error ?? 'Could not update the password.' });
      return;
    }
    setStatus({ kind: 'done', message: res.data?.message ?? 'Password updated. You can sign in now.' });
  };

  const tone =
    status.kind === 'error' ? 'text-red-600' : status.kind === 'done' ? 'text-emerald-700' : 'text-foreground-secondary';

  return (
    <div className="min-h-screen bg-radial-sage flex items-center justify-center px-5 pt-20">
      <div className="glass-card rounded-3xl p-8 max-w-md w-full text-center">
        <h1 className="font-display font-bold text-2xl text-foreground">Reset Password</h1>
        <p className="text-sm text-foreground-secondary mt-2">
          Enter your registered mobile or email and we'll send a reset link.
        </p>

        {status.kind !== 'done' && !resetToken && (
          <>
            <input
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && request()}
              placeholder="Mobile or Email"
              className="mt-5 w-full h-12 px-4 rounded-xl bg-white border border-border focus:outline-none focus:border-brand-fresh"
            />
            <button
              onClick={request}
              disabled={status.kind === 'busy'}
              className="mt-4 w-full h-12 rounded-xl bg-brand-deep text-white font-semibold hover:bg-[#1c2e24] transition-colors disabled:opacity-60"
            >
              {status.kind === 'busy' ? 'Sending…' : 'Send Reset Link'}
            </button>
          </>
        )}

        {resetToken && status.kind !== 'done' && (
          <>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && submitNewPassword()}
              placeholder="New password (6+ characters)"
              className="mt-5 w-full h-12 px-4 rounded-xl bg-white border border-border focus:outline-none focus:border-brand-fresh"
            />
            <button
              onClick={submitNewPassword}
              disabled={status.kind === 'busy'}
              className="mt-4 w-full h-12 rounded-xl bg-brand-deep text-white font-semibold hover:bg-[#1c2e24] transition-colors disabled:opacity-60"
            >
              {status.kind === 'busy' ? 'Updating…' : 'Set New Password'}
            </button>
          </>
        )}

        {status.message && <p className={`text-xs mt-3 ${tone}`}>{status.message}</p>}

        <a href="/login" className="inline-block text-xs font-medium text-brand-deep mt-5 hover:underline">
          Back to sign in
        </a>
      </div>
    </div>
  );
};

/**
 * Modal host. Both modals are lazy chunks; mounting them only while their
 * context state is non-null keeps framer-motion/confetti off the critical path.
 */
const LazyModals: React.FC = () => {
  const { selectedProduct, quoteModalProduct } = useApp();
  if (!selectedProduct && !quoteModalProduct) return null;
  return (
    <React.Suspense fallback={null}>
      {selectedProduct && <ProductDetailModal />}
      {quoteModalProduct && <QuoteRequestModal />}
    </React.Suspense>
  );
};

export const App: React.FC = () => {
  const [loaderComplete, setLoaderComplete] = useState(false);

  return (
    <ToastProvider>
      <AuthProvider>
        <AppModeProvider>
          <AppProvider>
            <Router>
              {!loaderComplete && <InitialLoader onComplete={() => setLoaderComplete(true)} />}
              {loaderComplete && (
                <React.Suspense fallback={null}>
                  <SystemProvider>
                    <ScrollToTop />
                    <BackendSync />
                    <AppContent />
                  </SystemProvider>
                </React.Suspense>
              )}
            </Router>
          </AppProvider>
        </AppModeProvider>
      </AuthProvider>
    </ToastProvider>
  );
};

export const AppContent: React.FC = () => {
  const location = useLocation();
  const hideChrome = /^\/(farmer|fpo|buyer|admin)(\/|$)/.test(location.pathname)
    || location.pathname.includes('/login')
    || location.pathname.includes('/register')
    || location.pathname.includes('/forgot-password');

  const routeMap: Record<string, Record<string, React.ReactNode>> = {
    farmer: {
      marketplace: <DashboardZone zone="farmer" page="Marketplace" />,
      farm: <DashboardZone zone="farmer" page="Farm" />, produce: <DashboardZone zone="farmer" page="Produce" />, orders: <DashboardZone zone="farmer" page="Orders" />,
      logistics: <DashboardZone zone="farmer" page="Logistics" />, 'ai-intelligence': <DashboardZone zone="farmer" page="AIIntelligence" />,
      'ai-insights': <DashboardZone zone="farmer" page="AIInsights" />, demand: <DashboardZone zone="farmer" page="Demand" />,
      price: <DashboardZone zone="farmer" page="Price" />, 'quality-verify': <DashboardZone zone="farmer" page="Quality" />,
      traceability: <DashboardZone zone="farmer" page="Traceability" />, payments: <DashboardZone zone="farmer" page="Payments" />,
      schemes: <DashboardZone zone="farmer" page="Schemes" />, assistant: <DashboardZone zone="farmer" page="Assistant" />,
      profile: <ProfilePage role="farmer" />,
      settings: <DashboardZone zone="farmer" page="Settings" />,
      blockchain: <DashboardZone zone="farmer" page="Blockchain" />,
    },
    fpo: {
      farmers: <DashboardZone zone="fpo" page="Farmers" />, produce: <DashboardZone zone="fpo" page="Produce" />,
      'stock-hub': <DashboardZone zone="fpo" page="Aggregation" />,
      aggregation: <DashboardZone zone="fpo" page="Aggregation" />,
      listings: <DashboardZone zone="fpo" page="Produce" />,
      notifications: <FpoNotificationsPage />,
      profile: <ProfilePage role="fpo" />,
      settlements: <DashboardZone zone="fpo" page="Settlements" />,
      lots: <FpoLotsPage />,
      orders: <DashboardZone zone="fpo" page="Orders" />, buyers: <DashboardZone zone="fpo" page="Buyers" />,
      analytics: <DashboardZone zone="fpo" page="Analytics" />,
      schemes: <DashboardZone zone="fpo" page="Schemes" />, assistant: <DashboardZone zone="fpo" page="Assistant" />,
      marketplace: <DashboardZone zone="fpo" page="Marketplace" />,
      inventory: <DashboardZone zone="fpo" page="Inventory" />,
      requirements: <FpoRequirementsPage />,
      quality: <DashboardZone zone="fpo" page="Quality" />,
      certificates: <FpoCertificatesPage />,
      payments: <DashboardZone zone="fpo" page="Payments" />,
      logistics: <DashboardZone zone="fpo" page="Logistics" />,
      traceability: <FpoTraceabilityPage />,
      reports: <FpoReportsPage />,
      'ai-insights': <DashboardZone zone="fpo" page="AiInsights" />,
      settings: <DashboardZone zone="fpo" page="Settings" />,
      blockchain: <DashboardZone zone="fpo" page="Blockchain" />,
    },
    buyer: {
      marketplace: <DashboardZone zone="buyer" page="Marketplace" />, orders: <DashboardZone zone="buyer" page="Orders" />, suppliers: <DashboardZone zone="buyer" page="Suppliers" />,
      procurement: <DashboardZone zone="buyer" page="Procurement" />,
      'bulk-procurement': <DashboardZone zone="buyer" page="Procurement" />,
      insights: <DashboardZone zone="buyer" page="AiInsights" />,
      profile: <ProfilePage role="buyer" />,
      requirements: <DashboardZone zone="buyer" page="Requirements" />,
      matches: <BuyerMatchesPage />,
      bids: <BuyerBidsPage />,
      quality: <DashboardZone zone="buyer" page="Quality" />,
      payments: <DashboardZone zone="buyer" page="Payments" />,
      escrow: <BuyerEscrowPage />,
      logistics: <BuyerLogisticsPage />,
      traceability: <DashboardZone zone="buyer" page="Traceability" />,
      analytics: <BuyerAnalyticsDashboard />,
      'ai-insights': <DashboardZone zone="buyer" page="AiInsights" />,
      schemes: <DashboardZone zone="buyer" page="Schemes" />, assistant: <DashboardZone zone="buyer" page="Assistant" />,
      settings: <DashboardZone zone="buyer" page="Settings" />,
      blockchain: <DashboardZone zone="buyer" page="Blockchain" />,
    },
    admin: {
      users: <DashboardZone zone="admin" page="Users" />, farmers: <DashboardZone zone="admin" page="Farmers" />,
      fpos: <DashboardZone zone="admin" page="Fpos" />, buyers: <DashboardZone zone="admin" page="Buyers" />,
      produce: <DashboardZone zone="admin" page="Produce" />, orders: <DashboardZone zone="admin" page="Orders" />,
      payments: <DashboardZone zone="admin" page="Payments" />, settlements: <DashboardZone zone="admin" page="Settlements" />,
      verification: <DashboardZone zone="admin" page="Verification" />,
      quality: <AdminQualityPage />,
      traceability: <AdminTraceabilityPage />,
      audit: <AdminAuditPage />,
      reports: <DashboardZone zone="admin" page="Reports" />, schemes: <DashboardZone zone="admin" page="Schemes" />, analytics: <DashboardZone zone="admin" page="Analytics" />,
      mandi: <DashboardZone zone="admin" page="MarketPrices" />, blockchain: <DashboardZone zone="admin" page="Blockchain" />,
      settings: <DashboardZone zone="admin" page="Settings" />,
    },
  };
  const placeholderRoutes = (['farmer', 'fpo', 'buyer', 'admin'] as const).flatMap((role) =>
    subRoutes[role].map(({ seg, label }) => (
      <Route
        key={`${role}-${seg}`}
        path={`/${role}/${seg}`}
        element={
          <RoleRoute allow={SECTION_ROLE[role]}>
            {routeMap[role]?.[seg] ?? (role === 'farmer' && seg === 'demand' ? <DemandForecastPage /> : <DashboardPlaceholder role={role} title={label} />)}
          </RoleRoute>
        }
      />
    ))
  );

  return (
    <div className="relative min-h-screen bg-background text-foreground font-sans">
      {!hideChrome && <Navbar />}
      <React.Suspense fallback={<div className="p-8 text-center text-sm text-foreground-secondary">Loading…</div>}>
        <main>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/marketplace" element={<MarketplacePage />} />
          <Route path="/ai-insights" element={<AIInsightsPage />} />
          <Route path="/how-it-works" element={<HowItWorksPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/traceability" element={<TraceabilityPage />} />
          <Route path="/farmers" element={<FarmersPage />} />
          <Route path="/buyers" element={<BuyersPage />} />
          <Route path="/fpo" element={<FpoPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/login" element={<CompleteLoginPage />} />
          <Route path="/register" element={<CompleteRegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />

          <Route path="/farmer/dashboard" element={<RoleRoute allow="FARMER"><LiveFarmerDashboard /></RoleRoute>} />
          <Route path="/fpo/dashboard" element={<RoleRoute allow="FPO"><FpoAnalyticsDashboard /></RoleRoute>} />
          <Route path="/buyer/dashboard" element={<RoleRoute allow="BUYER"><BuyerAnalyticsDashboard /></RoleRoute>} />
          <Route path="/admin/dashboard" element={<RoleRoute allow="ADMIN"><AdminDashboard /></RoleRoute>} />

          {/* Detail routes (path params) — the generated single-segment routes below cannot express these. */}
          <Route path="/buyer/orders/:id" element={<RoleRoute allow="BUYER"><BuyerOrderDetailPage /></RoleRoute>} />
          <Route path="/buyer/requirements/:id" element={<RoleRoute allow="BUYER"><BuyerRequirementDetailPage /></RoleRoute>} />

          {/* Spec alias: /farmer/quality is the documented path; /farmer/quality-verify is kept for existing links. */}
          <Route path="/farmer/quality" element={<RoleRoute allow="FARMER"><DashboardZone zone="farmer" page="Quality" /></RoleRoute>} />

          {placeholderRoutes}

          <Route path="*" element={<HomePage />} />
        </Routes>
        </main>
        {/* Keep the footer in the same Suspense boundary as the route: rendering
            it above an unresolved lazy route caused a large layout shift (U-08). */}
        {!hideChrome && <Footer />}
      </React.Suspense>
      {!hideChrome && <LazyModals />}
      <React.Suspense fallback={null}>
        <VoiceAssistant />
      </React.Suspense>
    </div>
  );
};

export default App;
