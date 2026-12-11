import React from 'react';
import * as DP from './DashboardPages';
import { DashboardPlaceholder } from './DashboardPlaceholder';

export type Zone = 'farmer' | 'fpo' | 'buyer' | 'admin';

/**
 * Route-level code splitting (U-08).
 *
 * `DashboardPages` is a ~5,600-line module that pulls in framer-motion,
 * recharts, the whole icon set and every role's screens. Importing it from
 * `App.tsx` put all of that into the first-load bundle even for a farmer who
 * never leaves the landing page. This adapter is dynamically imported only
 * when a dashboard route is actually rendered; the role/page lookup is the
 * same object that App.tsx used before.
 */
export default function DashboardZone({ zone, page }: { zone: Zone; page: string }) {
  const groups: Record<Zone, Record<string, React.ComponentType>> = {
    farmer: DP.FarmerPages as unknown as Record<string, React.ComponentType>,
    fpo: DP.FpoPages as unknown as Record<string, React.ComponentType>,
    buyer: DP.BuyerPages as unknown as Record<string, React.ComponentType>,
    admin: DP.AdminPages as unknown as Record<string, React.ComponentType>,
  };
  const Component = groups[zone]?.[page];
  if (!Component) return <DashboardPlaceholder role={zone} title={page} />;
  return <Component />;
}
