import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Users, 
  Building2, 
  ShoppingCart, 
  BrainCircuit, 
  Truck, 
  Store, 
  Sparkles,
  ArrowRight
} from 'lucide-react';

interface EcosystemNode {
  id: string;
  name: string;
  role: string;
  description: string;
  icon: React.ElementType;
  position: string; // for circular/radial positioning
  stat: string;
}

const nodes: EcosystemNode[] = [
  {
    id: 'farmers',
    name: 'FARMERS',
    role: 'Primary Producers',
    description: 'List produce, understand real-time demand, receive crop guidance, and discover verified buyers with escrow-style payment protection (simulated in this demo).',
    icon: Users,
    position: 'top-left',
    stat: '10,000+ Registered Farmers',
  },
  {
    id: 'fpos',
    name: 'FPOs',
    role: 'Producer Collectives',
    description: 'Aggregate smallholder crop volumes, manage village packhouses, access credit facilities, and fulfill institutional bulk contracts.',
    icon: Building2,
    position: 'top-right',
    stat: '120+ Farmer Producer Orgs',
  },
  {
    id: 'buyers',
    name: 'BUYERS',
    role: 'Institutional & Retail',
    description: 'Find verified single-origin produce, inspect quality assay reports, request bespoke quotes, and source in wholesale lots.',
    icon: ShoppingCart,
    position: 'right',
    stat: '500+ Verified Companies',
  },
  {
    id: 'ai',
    name: 'AI ENGINE',
    role: 'Predictive Intelligence',
    description: 'Predict seasonal demand surges, compute mandi fair price indices, and deliver hyper-local agronomic recommendations.',
    icon: BrainCircuit,
    position: 'bottom-right',
    stat: '94.2% Price Forecast Accuracy',
  },
  {
    id: 'logistics',
    name: 'LOGISTICS',
    role: 'Cold Chain Fleet',
    description: 'Refrigerated transit network with IoT temperature logs, automated route optimization, and live farm-gate pickup telemetry.',
    icon: Truck,
    position: 'bottom-left',
    stat: '24–48hr Farm-to-Dock Transit',
  },
  {
    id: 'markets',
    name: 'MARKETS',
    role: 'APMC & Inter-State Mandis',
    description: 'Real-time integration with 1,000+ national APMC mandis and e-NAM to calibrate floor pricing against macro commodity trends.',
    icon: Store,
    position: 'left',
    stat: '1,000+ Mandi Live Feeds',
  },
];

export const Ecosystem: React.FC = () => {
  const [activeNode, setActiveNode] = useState<EcosystemNode>(nodes[0]);

  return (
    <section className="py-24 sm:py-32 bg-[#10271D] text-white relative overflow-hidden">
      
      {/* Background Subtle Radial Glow & Grid */}
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(65,107,66,0.18),transparent_70%)] pointer-events-none" />
      <div className="absolute inset-0 editorial-grid-dark pointer-events-none opacity-20" />

      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        
        {/* Section Header */}
        <div className="text-center max-w-3xl mx-auto mb-16 sm:mb-20">

          <h2 className="text-3xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-white leading-tight">
            One Platform. <br />
            <span className="text-brand-light">An Entire Agricultural Ecosystem.</span>
          </h2>
          <p className="mt-4 text-white/70 text-sm sm:text-base max-w-xl mx-auto">
            Interact with each stakeholder node below to see how KisanNexus synchronizes supply, demand, intelligence, and fulfillment.
          </p>
        </div>

        {/* Central Radial Layout on Desktop / Structured Grid on Mobile */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          
          {/* Left / Node List Selector */}
          <div className="lg:col-span-5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-3">
            {nodes.map((node) => {
              const Icon = node.icon;
              const isActive = activeNode.id === node.id;
              
              return (
                <button
                  key={node.id}
                  onClick={() => setActiveNode(node)}
                  onMouseEnter={() => setActiveNode(node)}
                  className={`p-4 sm:p-5 rounded-2xl border text-left transition-all duration-300 relative group ${
                    isActive 
                      ? 'bg-white/15 border-brand-accent shadow-lg shadow-black/40 -translate-y-1' 
                      : 'bg-white/5 border-white/10 hover:bg-white/10 hover:border-white/20'
                  }`}
                >
                  <div className="flex items-center justify-between mb-3">
                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors ${
                      isActive ? 'bg-brand-accent text-brand-dark' : 'bg-white/10 text-white/80 group-hover:text-white'
                    }`}>
                      <Icon className="w-4 h-4" />
                    </div>
                    {isActive && (
                      <span className="w-2 h-2 rounded-full bg-brand-accent animate-ping" />
                    )}
                  </div>
                  
                  <div className="text-xs font-mono font-bold tracking-wider text-white">
                    {node.name}
                  </div>
                  <div className="text-[11px] text-white/60 font-medium">
                    {node.role}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right: Central Active Focus Display & Interactive Hub */}
          <div className="lg:col-span-7">
            <div className="glass-panel-dark rounded-3xl p-6 sm:p-10 border border-white/20 relative overflow-hidden">
              
              {/* Central Core Branding */}
              <div className="flex items-center justify-between pb-6 border-b border-white/10 mb-6">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-brand-fresh text-brand-dark flex items-center justify-center font-bold font-mono text-xl shadow-md">
                    FL
                  </div>
                  <div>
                    <div className="text-xs font-mono tracking-widest text-brand-accent uppercase font-bold">
                      KisanNexus SYNC CORE
                    </div>
                    <div className="text-lg font-bold text-white">
                      Active Stakeholder Connection
                    </div>
                  </div>
                </div>
                <div className="hidden sm:block text-right">
                  <div className="text-xs font-mono text-white/50">DATA LINK</div>
                  <div className="text-xs font-bold text-brand-light">ACTIVE • 99.9%</div>
                </div>
              </div>

              {/* Dynamic Animated Content of Active Node */}
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeNode.id}
                  initial={{ opacity: 0, y: 15 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -15 }}
                  transition={{ duration: 0.3 }}
                  className="space-y-6"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-brand-accent/20 border border-brand-accent/40 flex items-center justify-center text-brand-accent">
                      <activeNode.icon className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-2xl font-extrabold text-white tracking-tight">
                        {activeNode.name}
                      </h3>
                      <p className="text-xs text-brand-light font-mono uppercase tracking-wider">
                        {activeNode.role}
                      </p>
                    </div>
                  </div>

                  <p className="text-base sm:text-lg text-white/90 leading-relaxed font-normal">
                    "{activeNode.description}"
                  </p>

                  <div className="p-4 rounded-2xl bg-black/30 border border-white/10 flex items-center justify-between">
                    <div>
                      <div className="text-[10px] font-mono text-white/50 uppercase tracking-wider">
                        Ecosystem Footprint
                      </div>
                      <div className="text-sm sm:text-base font-bold text-brand-accent font-mono">
                        {activeNode.stat}
                      </div>
                    </div>
                    <span className="text-xs text-white/70 bg-white/10 px-3 py-1.5 rounded-full font-medium">
                      Verified & Connected
                    </span>
                  </div>
                </motion.div>
              </AnimatePresence>

            </div>
          </div>

        </div>

      </div>
    </section>
  );
};
