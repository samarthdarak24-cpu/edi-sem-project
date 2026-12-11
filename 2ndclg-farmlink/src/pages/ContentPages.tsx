import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { httpContact } from '../system/http';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { SectionLabel } from '../components/ui/SectionHeading';
import { FinalCTA } from '../components/sections/FinalCTA';
import { MarketplacePreview } from '../components/sections/MarketplacePreview';
import { AIIntelligence } from '../components/sections/AIIntelligence';
import { MarketIntelligence } from '../components/sections/MarketIntelligence';
import { GovSchemes } from '../components/sections/GovSchemes';
import { HowItWorks } from '../components/sections/HowItWorks';
import { FPOAggregation } from '../components/sections/FPOAggregation';
import { AIMatching } from '../components/sections/AIMatching';
import { SmartLogistics } from '../components/sections/SmartLogistics';
import { TraceabilitySection } from '../components/sections/TraceabilitySection';
import { FarmerExperience } from '../components/sections/FarmerExperience';
import { BuyerExperience } from '../components/sections/BuyerExperience';
import { FeaturesGrid } from '../components/sections/FeaturesGrid';
import { Testimonials } from '../components/sections/Testimonials';
import { TrustStrip } from '../components/sections/TrustStrip';

const PageHeader: React.FC<{ label: string; title: string; subtitle: string }> = ({ label, title, subtitle }) => (
  <section className="pt-32 sm:pt-36 pb-10 bg-radial-sage">
    <div className="max-w-[1320px] mx-auto px-5 sm:px-8">
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }} className="max-w-3xl">
        <SectionLabel className="mb-4">{label}</SectionLabel>
        <h1 className="font-display font-extrabold tracking-tight text-foreground leading-[1.04] text-[2.5rem] sm:text-[3.5rem] lg:text-[4rem]">
          {title}
        </h1>
        <p className="mt-5 text-lg text-foreground-secondary leading-relaxed">{subtitle}</p>
      </motion.div>
    </div>
  </section>
);

export const MarketplacePage: React.FC = () => (
  <div className="bg-background">
    <PageHeader label="Marketplace" title="The farm-direct exchange." subtitle="Verified batches from farmers and FPOs across India — transparent pricing, lab-checked quality, full traceability." />
    <MarketplacePreview />
    <MarketIntelligence />
    <FinalCTA />
  </div>
);

export const AIInsightsPage: React.FC = () => (
  <div className="bg-background">
    <PageHeader label="AI Insights" title="Intelligence that moves with the market." subtitle="Demand forecasts, fair-price predictions and crop quality assessment — all in one place." />
    <AIIntelligence />
    <MarketIntelligence />
    <GovSchemes />
    <FinalCTA />
  </div>
);

export const HowItWorksPage: React.FC = () => (
  <div className="bg-background">
    <PageHeader label="How It Works" title="From farm to buyer, without friction." subtitle="Six coordinated steps connect supply and demand with intelligence at every stage." />
    <HowItWorks />
    <FPOAggregation />
    <AIMatching />
    <FinalCTA />
  </div>
);

export const AboutPage: React.FC = () => (
  <div className="bg-background">
    <PageHeader label="About KisanNexus" title="Connecting farms to better markets." subtitle="We build the data and trust layer for Indian agricultural commerce — for farmers, FPOs and buyers alike." />
    <TrustStrip />
    <FeaturesGrid />
    <Testimonials />
    <FinalCTA />
  </div>
);

export const TraceabilityPage: React.FC = () => (
  <div className="bg-background">
    <PageHeader label="Traceability" title="Know where your food comes from." subtitle="Every batch carries an immutable digital passport — origin, quality assays and cold-chain telemetry." />
    <TraceabilitySection />
    <SmartLogistics />
    <FinalCTA />
  </div>
);

export const FarmersPage: React.FC = () => (
  <div className="bg-background">
    <PageHeader label="For Farmers" title="Built for farmers. Designed for simplicity." subtitle="Find buyers, know your price and sell with confidence — all from a calm, mobile-first dashboard." />
    <FarmerExperience />
    <MarketplacePreview />
    <AIMatching />
    <FinalCTA />
  </div>
);

export const BuyersPage: React.FC = () => (
  <div className="bg-background">
    <PageHeader label="For Buyers" title="Procurement made intelligent." subtitle="Source verified produce with clear pricing, quality reports and reliable delivery." />
    <BuyerExperience />
    <MarketplacePreview />
    <FinalCTA />
  </div>
);

export const FpoPage: React.FC = () => (
  <div className="bg-background">
    <PageHeader label="For FPOs" title="Small farms. Collective strength." subtitle="Aggregate member produce, manage packhouses and fulfill large institutional orders." />
    <FPOAggregation />
    <AIMatching />
    <MarketplacePreview />
    <FinalCTA />
  </div>
);

export const ContactPage: React.FC = () => {
  const [form, setForm] = useState({ name: '', email: '', phone: '', organization: '', message: '' });
  const [status, setStatus] = useState<{ kind: 'idle' | 'busy' | 'sent' | 'error'; text: string }>({ kind: 'idle', text: '' });
  const fieldClass = 'mt-1.5 w-full h-12 px-4 rounded-xl bg-white border border-border focus:outline-none focus:border-brand-fresh focus:ring-2 focus:ring-brand-fresh/30';
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((prev) => ({ ...prev, [key]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !/^\S+@\S+\.\S+$/.test(form.email) || form.message.trim().length < 10) {
      setStatus({ kind: 'error', text: 'Enter your name, a valid email and a message of at least 10 characters.' });
      return;
    }
    setStatus({ kind: 'busy', text: 'Sending…' });
    const res = await httpContact.send(form);
    if (!res.success) {
      setStatus({ kind: 'error', text: res.message ?? 'Could not send your message. Please try again.' });
      return;
    }
    setForm({ name: '', email: '', phone: '', organization: '', message: '' });
    setStatus({ kind: 'sent', text: res.message ?? 'Message received.' });
  };

  return (
    <div className="bg-background">
      <PageHeader label="Contact" title="Let's talk about your harvest." subtitle="Reach the KisanNexus team for partnerships, onboarding or support." />
      <section className="pb-20">
        <div className="max-w-[1320px] mx-auto px-5 sm:px-8">
          <div className="glass-card rounded-[2rem] p-8 sm:p-12 max-w-3xl mx-auto">
            <form className="grid sm:grid-cols-2 gap-5" onSubmit={submit}>
              {([['name', 'Full Name', 'text'], ['email', 'Email', 'email'], ['phone', 'Phone', 'tel'], ['organization', 'Organization', 'text']] as const).map(([key, label, type]) => (
                <div key={key}>
                  <label htmlFor={`contact-${key}`} className="text-xs font-semibold text-foreground-secondary">{label}</label>
                  <input id={`contact-${key}`} name={key} type={type} value={form[key]} onChange={set(key)} className={fieldClass} />
                </div>
              ))}
              <div className="sm:col-span-2">
                <label htmlFor="contact-message" className="text-xs font-semibold text-foreground-secondary">Message</label>
                <textarea id="contact-message" name="message" rows={4} value={form.message} onChange={set('message')} className="mt-1.5 w-full p-4 rounded-xl bg-white border border-border focus:outline-none focus:border-brand-fresh focus:ring-2 focus:ring-brand-fresh/30" />
              </div>
              <div className="sm:col-span-2">
                <button type="submit" disabled={status.kind === 'busy'} className="inline-flex items-center gap-2 px-7 py-3.5 rounded-full bg-brand-deep text-white font-semibold hover:bg-[#1c2e24] transition-all disabled:opacity-60">
                  {status.kind === 'busy' ? 'Sending…' : 'Send Message'} <ArrowUpRight className="w-4 h-4" />
                </button>
                {status.text && (
                  <p role="status" className={`mt-3 text-sm ${status.kind === 'error' ? 'text-red-600' : 'text-emerald-700'}`}>{status.text}</p>
                )}
              </div>
            </form>
            <div className="mt-8 pt-6 border-t border-border flex items-center gap-4 text-sm text-foreground-secondary">
              <span>Toll-Free Kisan Helpdesk</span>
              <a href="mailto:support@KisanNexus.in" className="text-brand-deep font-semibold hover:underline">support@KisanNexus.in</a>
            </div>
          </div>
        </div>
      </section>
      <FinalCTA />
    </div>
  );
};
