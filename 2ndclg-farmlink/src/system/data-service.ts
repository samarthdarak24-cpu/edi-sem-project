// Unified Data Service - switches between Demo (Dexie) and Live (Backend API) modes
import * as demoApi from './api';
import * as liveApi from './api-client';
import { useAppMode } from './AppModeContext';

// Hook that returns the correct API based on current mode
export function useDataService() {
  const { mode } = useAppMode();
  
  return {
    mode,
    isLive: mode === 'live',
    isDemo: mode === 'demo',
    
    // Dashboard
    getDashboardStats: mode === 'live' ? liveApi.getDashboardStats : demoApi.getDashboard,
    
    // Marketplace
    getListings: mode === 'live' ? liveApi.getListings : demoApi.getMarketplaceListings,
    getListing: mode === 'live' ? liveApi.getListing : demoApi.getMarketplaceListing,
    
    // Orders
    getOrders: mode === 'live' ? liveApi.getOrders : demoApi.getOrders,
    getOrder: mode === 'live' ? liveApi.getOrder : demoApi.getOrder,
    updateOrderStatus: mode === 'live' ? liveApi.updateOrderStatus : demoApi.updateOrderStatus,
    // Reserves stock, creates the order + escrow payment and notifies the seller,
    // so the order immediately appears on the FPO / farmer side.
    placeOrder: mode === 'live' ? liveApi.createOrder : demoApi.placeOrder,
    
    // Payments
    getPayments: mode === 'live' ? liveApi.getPayments : demoApi.getPayments,
    
    // Produce
    getProduce: mode === 'live' ? liveApi.getProduce : demoApi.getProduce,
    addProduce: mode === 'live' ? liveApi.addProduce : demoApi.addProduce,
    
    // Quality
    analyzeQuality: mode === 'live' ? liveApi.analyzeQuality : demoApi.scanQuality,
    getQualityScans: mode === 'live' ? liveApi.getQualityScans : demoApi.getQualityScans,
    
    // Notifications
    getNotifications: mode === 'live' ? liveApi.getNotifications : demoApi.getNotifications,
    markNotificationRead: mode === 'live' ? liveApi.markNotificationRead : demoApi.markNotificationRead,
    markAllNotificationsRead: mode === 'live' ? liveApi.markAllNotificationsRead : demoApi.markAllNotificationsRead,
    
    // Market/Mandi
    getMarkets: mode === 'live' ? liveApi.getMarkets : demoApi.getMarkets,
    getMarketPrices: mode === 'live' ? liveApi.getMarketPrices : demoApi.getMarketPrices,
    getPriceHistory: mode === 'live' ? liveApi.getPriceHistory : demoApi.getPriceHistory,
    
    // AI
    getDemandForecast: mode === 'live' ? liveApi.getDemandForecast : demoApi.getDemandForecast,
    getPricePrediction: mode === 'live' ? liveApi.getPricePrediction : demoApi.getPricePrediction,
    getAIInsights: mode === 'live' ? liveApi.getAIInsights : demoApi.getAIInsights,
  };
}

// Synchronous check for non-React contexts
export function getDataService(mode: 'demo' | 'live') {
  return {
    getListings: mode === 'live' ? liveApi.getListings : demoApi.getMarketplaceListings,
    getOrders: mode === 'live' ? liveApi.getOrders : demoApi.getOrders,
    getPayments: mode === 'live' ? liveApi.getPayments : demoApi.getPayments,
    getNotifications: mode === 'live' ? liveApi.getNotifications : demoApi.getNotifications,
    placeOrder: mode === 'live' ? liveApi.createOrder : demoApi.placeOrder,
  };
}
