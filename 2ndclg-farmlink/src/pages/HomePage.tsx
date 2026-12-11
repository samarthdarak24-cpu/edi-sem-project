import React from 'react';
import { Hero } from '../components/sections/Hero';
import { TrustStrip } from '../components/sections/TrustStrip';
import { HowItWorks } from '../components/sections/HowItWorks';
import { AIIntelligence } from '../components/sections/AIIntelligence';
import { MarketplacePreview } from '../components/sections/MarketplacePreview';
import { AIMatching } from '../components/sections/AIMatching';
import { FPOAggregation } from '../components/sections/FPOAggregation';
import { SmartLogistics } from '../components/sections/SmartLogistics';
import { TraceabilitySection } from '../components/sections/TraceabilitySection';
import { FarmerExperience } from '../components/sections/FarmerExperience';
import { BuyerExperience } from '../components/sections/BuyerExperience';
import { MarketIntelligence } from '../components/sections/MarketIntelligence';
import { GovSchemes } from '../components/sections/GovSchemes';
import { FeaturesGrid } from '../components/sections/FeaturesGrid';
import { Testimonials } from '../components/sections/Testimonials';
import { FinalCTA } from '../components/sections/FinalCTA';

export const HomePage: React.FC = () => {
  return (
    <>
      <Hero />
      <TrustStrip />
      <HowItWorks />
      <AIIntelligence />
      <MarketplacePreview />
      <AIMatching />
      <FPOAggregation />
      <SmartLogistics />
      <TraceabilitySection />
      <FarmerExperience />
      <BuyerExperience />
      <MarketIntelligence />
      <GovSchemes />
      <FeaturesGrid />
      <Testimonials />
      <FinalCTA />
    </>
  );
};
