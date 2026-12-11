import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { 
  LayoutDashboard, 
  Package, 
  ShoppingCart, 
  BrainCircuit, 
  FileText, 
  QrCode, 
  Bell, 
  ArrowUpRight, 
  CheckCircle2, 
  TrendingUp, 
  Users, 
  SlidersHorizontal,
  Layers
} from 'lucide-react';
import { Link } from 'react-router-dom';

export const DashboardPreview: React.FC = () => {
  const [activeSidebar, setActiveSidebar] = useState('dashboard');
  const [dashboardRole, setDashboardRole] = useState<'Farmer' | 'Buyer'>('Farmer');

  return (
    <section className="py-24 sm:py-32 bg-background relative overflow-hidden">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8">
        
        {/* Header */}
        <div className="text-center max-w-3xl mx-auto mb-16">

          <h2 className="text-3xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-foreground leading-[1.05]">
            A Real Platform. <br />
            <span className="text-brand-deep">Not Just Marketing.</span>
          </h2>
          <p className="text-base sm:text-lg text-foreground-secondary mt-4">
            Take a live interactive look inside the KisanNexus command center used daily by farmers, collective packhouses, and corporate procurement teams.
          </p>
        </div>

        {/* Large Desktop Dashboard Mockup */}
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.8 }}
          className="rounded-3xl sm:rounded-4xl border border-border/80 shadow-2xl overflow-hidden bg-white"
        >
          {/* Top Browser Bar */}
          <div className="bg-background-secondary/80 px-4 sm:px-6 py-3 border-b border-border flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 rounded-full bg-red-400/80" />
              <div className="w-3 h-3 rounded-full bg-yellow-400/80" />
              <div className="w-3 h-3 rounded-full bg-green-400/80" />
              <span className="text-[11px] font-mono text-foreground-muted ml-3 hidden sm:inline">
                app.KisanNexus.io/dashboard
              </span>
              <span className="text-[10px] font-mono text-brand-primary bg-brand-subtle px-2 py-0.5 rounded-full hidden md:inline">
                illustrative preview
              </span>
            </div>

            {/* Persona Switcher within Mockup */}
            <div className="flex items-center gap-2">
              <span className="text-xs text-foreground-muted hidden md:inline">Dashboard Mode:</span>
              <div className="flex bg-white rounded-full p-0.5 border border-border text-xs">
                {(['Farmer', 'Buyer'] as const).map((r) => (
                  <button
                    key={r}
                    onClick={() => setDashboardRole(r)}
                    className={`px-3 py-1 rounded-full text-xs font-medium transition-all ${
                      dashboardRole === r 
                        ? 'bg-brand-deep text-white shadow-xs font-semibold' 
                        : 'text-foreground-secondary'
                    }`}
                  >
                    {r} View
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Main Dashboard Layout */}
          <div className="grid grid-cols-1 md:grid-cols-12 min-h-[520px]">
            
            {/* Mock Sidebar */}
            <div className="md:col-span-3 lg:col-span-2 bg-background-secondary/30 p-4 border-r border-border flex flex-col justify-between">
              <div className="space-y-1">
                <div className="px-3 py-2 text-[10px] font-mono text-foreground-muted uppercase tracking-wider">
                  Menu
                </div>
                {[
                  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
                  { id: 'produce', label: dashboardRole === 'Farmer' ? 'My Produce Lots' : 'Procurement RFPs', icon: Package },
                  { id: 'marketplace', label: 'Marketplace', icon: ShoppingCart },
                  { id: 'insights', label: 'AI Insights', icon: BrainCircuit },
                  { id: 'orders', label: 'Active Orders', icon: FileText },
                  { id: 'traceability', label: 'Traceability QR', icon: QrCode },
                ].map((item) => {
                  const Icon = item.icon;
                  const active = activeSidebar === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => setActiveSidebar(item.id)}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-all ${
                        active 
                          ? 'bg-brand-deep text-white font-semibold shadow-xs' 
                          : 'text-foreground-secondary hover:text-foreground hover:bg-background-secondary'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="p-3 rounded-2xl bg-white border border-border text-xs hidden md:block">
                <div className="flex items-center gap-2 text-[11px] font-bold text-brand-deep mb-1">
                  <span className="w-2 h-2 rounded-full bg-brand-fresh animate-ping" />
                  <span>Escrow Active</span>
                </div>
                <div className="text-[10px] text-foreground-secondary">
                  Escrow ledger holds funds until delivery. Simulated in this demo.
                </div>
              </div>
            </div>

            {/* Mock Main Screen */}
            <div className="md:col-span-9 lg:col-span-10 p-6 sm:p-8 flex flex-col justify-between bg-white">
              <div>
                {/* Greeting & Top Stats */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-6 border-b border-border gap-4 mb-6">
                  <div>
                    <h3 className="text-xl sm:text-2xl font-bold text-foreground">
                      Good morning, {dashboardRole === 'Farmer' ? 'Rameshwar' : 'FreshRoots Procurement Lead'} 👋
                    </h3>
                    <p className="text-xs text-foreground-secondary">
                      {dashboardRole === 'Farmer' 
                        ? 'Your Nashik Tomato batch #KNX-00124 is currently matched with 3 verified buyers.'
                        : 'You have 4 active procurement consignments en-route from Nashik & Karnal.'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Link
                      to="/dashboard"
                      className="px-4 py-2 rounded-full bg-brand-light text-brand-deep text-xs font-bold hover:bg-brand-primary hover:text-white transition-all"
                    >
                      Launch Live Web App →
                    </Link>
                  </div>
                </div>

                {/* 4 Metric Cards */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
                  <div className="p-4 rounded-2xl bg-background-secondary/50 border border-border">
                    <div className="text-[11px] text-foreground-muted font-medium">
                      {dashboardRole === 'Farmer' ? 'Produce Listed Value' : 'Total Procured'}
                    </div>
                    <div className="text-xl font-extrabold text-foreground font-mono mt-1">
                      {dashboardRole === 'Farmer' ? '₹2.84 Lakh' : '₹48.50 Lakh'}
                    </div>
                    <div className="text-[10px] text-brand-primary font-semibold mt-1">
                      ↑ 14.2% vs last harvest
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl bg-background-secondary/50 border border-border">
                    <div className="text-[11px] text-foreground-muted font-medium">Active Orders</div>
                    <div className="text-xl font-extrabold text-foreground font-mono mt-1">
                      {dashboardRole === 'Farmer' ? '12 Orders' : '4 Dispatches'}
                    </div>
                    <div className="text-[10px] text-foreground-secondary font-medium mt-1">
                      Escrow secured
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl bg-background-secondary/50 border border-border">
                    <div className="text-[11px] text-foreground-muted font-medium">AI Demand Surge</div>
                    <div className="text-xl font-extrabold text-brand-deep font-mono mt-1">+18.4%</div>
                    <div className="text-[10px] text-brand-fresh font-semibold mt-1">High demand window</div>
                  </div>

                  <div className="p-4 rounded-2xl bg-background-secondary/50 border border-border">
                    <div className="text-[11px] text-foreground-muted font-medium">Target Fair Price</div>
                    <div className="text-xl font-extrabold text-foreground font-mono mt-1">₹2,780/Qtl</div>
                    <div className="text-[10px] text-brand-primary font-semibold mt-1">
                      +₹130 over local mandi
                    </div>
                  </div>
                </div>

                {/* Live Activity Table Preview */}
                <div className="border border-border rounded-2xl overflow-hidden">
                  <div className="bg-background-secondary/40 px-4 py-2.5 border-b border-border flex items-center justify-between text-xs font-bold text-foreground">
                    <span>Recent Order Executions & Escrow Status</span>
                    <span className="text-[11px] font-mono text-brand-primary">ILLUSTRATIVE</span>
                  </div>
                  <div className="divide-y divide-border/60 text-xs">
                    {[
                      { id: '#TRD-901', item: 'Tomato Grade A (5,000 KG)', partner: 'PureBite Foods Ltd.', amount: '₹1,39,000', status: 'In Cold Transit', badge: 'bg-blue-50 text-blue-700 border-blue-200' },
                      { id: '#TRD-902', item: 'Red Onion (18,000 KG)', partner: 'FreshRoots Retail', amount: '₹5,67,000', status: 'Payment Released', badge: 'bg-green-50 text-green-700 border-green-200' },
                      { id: '#TRD-903', item: 'Sharbati Wheat (25,000 KG)', partner: 'ITC Agro Millers', amount: '₹8,55,000', status: 'Quality Assayed', badge: 'bg-amber-50 text-amber-700 border-amber-200' },
                    ].map((row, i) => (
                      <div key={i} className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-center gap-3">
                          <span className="font-mono font-bold text-brand-deep">{row.id}</span>
                          <div>
                            <div className="font-semibold text-foreground">{row.item}</div>
                            <div className="text-[11px] text-foreground-muted">{row.partner}</div>
                          </div>
                        </div>
                        <div className="flex items-center gap-4">
                          <span className="font-mono font-bold text-foreground">{row.amount}</span>
                          <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold border ${row.badge}`}>
                            {row.status}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Bottom Footer inside Mockup */}
              <div className="mt-6 pt-4 border-t border-border flex items-center justify-between text-xs text-foreground-muted">
                <span>Traceability records, mandi benchmarks & quality assays</span>
                <span className="font-mono text-brand-deep font-semibold">Preview: Demo Data</span>
              </div>
            </div>

          </div>
        </motion.div>

      </div>
    </section>
  );
};
