import React from 'react';

/** Lazy route pages (U-08). Each named export mirrors the original module. */
const from = <T,>(loader: () => Promise<T>, name: keyof T) =>
  React.lazy(() => loader().then((m) => ({ default: m[name] as unknown as React.ComponentType })));

const content = () => import('./ContentPages');
const dashboards = () => import('./Dashboards');
const analytics = () => import('../components/dashboard/analyticsConfigs');
const newRoutes = () => import('./NewRoutes');
const placeholder = () => import('./DashboardPlaceholder');

export const HomePage = from(() => import('./HomePage'), 'HomePage');
export const CompleteLoginPage = from(() => import('./CompleteLoginPage'), 'CompleteLoginPage');
export const CompleteRegisterPage = from(() => import('./CompleteRegisterPage'), 'CompleteRegisterPage');

export const MarketplacePage = from(content, 'MarketplacePage');
export const AIInsightsPage = from(content, 'AIInsightsPage');
export const HowItWorksPage = from(content, 'HowItWorksPage');
export const AboutPage = from(content, 'AboutPage');
export const TraceabilityPage = from(content, 'TraceabilityPage');
export const FarmersPage = from(content, 'FarmersPage');
export const BuyersPage = from(content, 'BuyersPage');
export const FpoPage = from(content, 'FpoPage');
export const ContactPage = from(content, 'ContactPage');

export const AdminDashboard = from(dashboards, 'AdminDashboard');
export const FpoAnalyticsDashboard = from(analytics, 'FpoAnalyticsDashboard');
export const BuyerAnalyticsDashboard = from(analytics, 'BuyerAnalyticsDashboard');
export const LiveFarmerDashboard = from(
  () => import('../components/dashboard/LiveFarmerDashboard'), 'LiveFarmerDashboard',
);

export const DashboardPlaceholder = from(placeholder, 'DashboardPlaceholder');
export const DemandForecastPage = from(placeholder, 'DemandForecastPage');

export const FpoLotsPage = from(newRoutes, 'FpoLotsPage');
export const FpoCertificatesPage = from(newRoutes, 'FpoCertificatesPage');
export const FpoRequirementsPage = from(newRoutes, 'FpoRequirementsPage');
export const FpoTraceabilityPage = from(newRoutes, 'FpoTraceabilityPage');
export const FpoReportsPage = from(newRoutes, 'FpoReportsPage');
export const FpoNotificationsPage = from(newRoutes, 'FpoNotificationsPage');
export const BuyerMatchesPage = from(newRoutes, 'BuyerMatchesPage');
export const BuyerBidsPage = from(newRoutes, 'BuyerBidsPage');
export const BuyerEscrowPage = from(newRoutes, 'BuyerEscrowPage');
export const BuyerLogisticsPage = from(newRoutes, 'BuyerLogisticsPage');
export const BuyerOrderDetailPage = from(newRoutes, 'BuyerOrderDetailPage');
export const BuyerRequirementDetailPage = from(newRoutes, 'BuyerRequirementDetailPage');
export const AdminQualityPage = from(newRoutes, 'AdminQualityPage');
export const AdminTraceabilityPage = from(newRoutes, 'AdminTraceabilityPage');
export const AdminAuditPage = from(newRoutes, 'AdminAuditPage');
