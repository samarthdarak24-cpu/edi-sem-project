import React from 'react';
import { DashboardLayout } from './DashboardLayout';
import FpoDashboard from './FpoDashboard';
import BuyerDashboard from './BuyerDashboard';

/* ============================ PAGE WRAPPERS ============================ */
// These wrappers render the live, backend-driven dashboards. The previously
// hardcoded *_ANALYTICS_CONFIG objects (and the orphan FarmerAnalyticsDashboard
// that rendered them) were removed — every figure now comes from the synced
// store / REST API rather than static literals.
export const FpoAnalyticsDashboard: React.FC = () => (
  <DashboardLayout role="fpo">
    <FpoDashboard />
  </DashboardLayout>
);

export const BuyerAnalyticsDashboard: React.FC = () => (
  <DashboardLayout role="buyer">
    <BuyerDashboard />
  </DashboardLayout>
);
