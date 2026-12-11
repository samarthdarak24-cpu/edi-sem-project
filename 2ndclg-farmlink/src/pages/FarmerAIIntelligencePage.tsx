import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Brain, TrendingUp, TrendingDown, Minus, Zap, CheckCircle2, AlertCircle, Sparkles, MessageSquare, LineChart, Package, Truck, Activity, Target, ChevronDown, Loader2, X } from 'lucide-react';
import { LineChart as RechartsLineChart, Line, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { useToast, Modal } from '../components/dashboard/ui';
import {
  getAIIntelligenceStats,
  getDemandForecast,
  getPricePrediction,
  getAIRecommendations,
  getMarketInsights,
  getAIInsightsFeed,
  askFarmLinkAI,
  type DemandForecast,
  type PricePrediction,
  type AIRecommendation,
  type MarketInsight,
  type AIInsightFeed,
  type AIIntelligenceStats,
} from '../system/ai-intelligence-service';

export const FarmerAIIntelligencePage: React.FC = () => {
  const toast = useToast();
  const navigate = useNavigate();
  const [stats, setStats] = useState<AIIntelligenceStats | null>(null);
  const [demandForecast, setDemandForecast] = useState<DemandForecast | null>(null);
  const [pricePrediction, setPricePrediction] = useState<PricePrediction | null>(null);
  const [recommendations, setRecommendations] = useState<AIRecommendation[]>([]);
  const [marketInsights, setMarketInsights] = useState<MarketInsight[]>([]);
  const [insightsFeed, setInsightsFeed] = useState<AIInsightFeed[]>([]);
  const [loading, setLoading] = useState(true);
  
  // Demand Forecast Controls
  const [selectedCrop, setSelectedCrop] = useState('Tomato');
  const [selectedRegion, setSelectedRegion] = useState('Pune');
  const [selectedPeriod, setSelectedPeriod] = useState<'7d' | '14d' | '30d'>('7d');
  const [forecastLoading, setForecastLoading] = useState(false);
  
  // Price Prediction Controls
  const [priceCrop, setPriceCrop] = useState('Tomato');
  const [priceMarket, setPriceMarket] = useState('Pune');
  const [priceLoading, setPriceLoading] = useState(false);
  
  // AI Assistant
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [assistantMessage, setAssistantMessage] = useState('');
  const [assistantResponse, setAssistantResponse] = useState('');
  const [assistantLoading, setAssistantLoading] = useState(false);

  useEffect(() => {
    loadInitialData();
  }, []);

  const loadInitialData = async () => {
    try {
      setLoading(true);
      const [statsRes, recsRes, insightsRes, feedRes] = await Promise.all([
        getAIIntelligenceStats(),
        getAIRecommendations(),
        getMarketInsights(),
        getAIInsightsFeed(10),
      ]);
      
      if (statsRes.success && statsRes.data) setStats(statsRes.data);
      if (recsRes.success && recsRes.data) setRecommendations(recsRes.data);
      if (insightsRes.success && insightsRes.data) setMarketInsights(insightsRes.data);
      if (feedRes.success && feedRes.data) setInsightsFeed(feedRes.data);
      
      // Load default forecast and prediction
      await Promise.all([
        loadDemandForecast(),
        loadPricePrediction(),
      ]);
    } catch (error) {
      toast.error('Failed to load AI intelligence data');
    } finally {
      setLoading(false);
    }
  };

  const loadDemandForecast = async () => {
    setForecastLoading(true);
    try {
      const res = await getDemandForecast(selectedCrop, selectedRegion, selectedPeriod);
      if (res.success && res.data) {
        setDemandForecast(res.data);
      }
    } catch (error) {
      toast.error('Failed to load demand forecast');
    } finally {
      setForecastLoading(false);
    }
  };

  const loadPricePrediction = async () => {
    setPriceLoading(true);
    try {
      const res = await getPricePrediction(priceCrop, priceMarket);
      if (res.success && res.data) {
        setPricePrediction(res.data);
      }
    } catch (error) {
      toast.error('Failed to load price prediction');
    } finally {
      setPriceLoading(false);
    }
  };

  const handleAskAI = async () => {
    if (!assistantMessage.trim()) return;
    
    setAssistantLoading(true);
    setAssistantResponse('');
    try {
      const res = await askFarmLinkAI(assistantMessage);
      if (res.success && res.data) {
        setAssistantResponse(res.data.response);
      }
    } catch (error) {
      toast.error('Failed to get AI response');
    } finally {
      setAssistantLoading(false);
    }
  };

  const getTrendIcon = (trend: 'UP' | 'DOWN' | 'STABLE') => {
    if (trend === 'UP') return <TrendingUp className="w-4 h-4 text-green-600" />;
    if (trend === 'DOWN') return <TrendingDown className="w-4 h-4 text-red-600" />;
    return <Minus className="w-4 h-4 text-gray-600" />;
  };

  const getTrendColor = (trend: 'UP' | 'DOWN' | 'STABLE') => {
    if (trend === 'UP') return 'text-green-600';
    if (trend === 'DOWN') return 'text-red-600';
    return 'text-gray-600';
  };

  const getPriorityColor = (priority: 'HIGH' | 'MEDIUM' | 'LOW') => {
    if (priority === 'HIGH') return 'bg-red-100 text-red-700';
    if (priority === 'MEDIUM') return 'bg-yellow-100 text-yellow-700';
    return 'bg-blue-100 text-blue-700';
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="text-center">
          <Loader2 className="w-8 h-8 text-brand-fresh animate-spin mx-auto mb-3" />
          <p className="text-sm text-foreground-secondary">Loading AI intelligence...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2 mb-2">
          <h1 className="text-2xl font-bold text-foreground">AI-Powered Intelligence</h1>
          <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-gradient-to-r from-purple-100 to-blue-100 text-purple-700">
            Powered by FarmLink AI
          </span>
        </div>
        <p className="text-sm text-foreground-secondary">
          Make smarter selling, harvesting and logistics decisions with AI-driven insights.
        </p>
      </div>

      {/* Stats Overview */}
      {stats && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-gradient-to-br from-green-50 to-emerald-50 rounded-2xl border border-green-200 p-5">
            <div className="flex items-center justify-between mb-3">
              <div className="w-10 h-10 rounded-xl bg-green-100 flex items-center justify-center">
                <Activity className="w-5 h-5 text-green-600" />
              </div>
              {getTrendIcon(stats.demandForecast.trend)}
            </div>
            <p className="text-xs text-green-700 mb-1 font-medium">Demand Forecast</p>
            <p className="text-2xl font-bold text-foreground mb-1">
              {stats.demandForecast.change > 0 ? '+' : ''}{stats.demandForecast.change}%
            </p>
            <p className="text-xs text-green-600">{stats.demandForecast.crop} • {stats.demandForecast.period}</p>
          </div>

          <div className="bg-gradient-to-br from-blue-50 to-indigo-50 rounded-2xl border border-blue-200 p-5">
            <div className="flex items-center justify-between mb-3">
              <div className="w-10 h-10 rounded-xl bg-blue-100 flex items-center justify-center">
                <TrendingUp className="w-5 h-5 text-blue-600" />
              </div>
              {getTrendIcon(stats.pricePrediction.change > 0 ? 'UP' : stats.pricePrediction.change < 0 ? 'DOWN' : 'STABLE')}
            </div>
            <p className="text-xs text-blue-700 mb-1 font-medium">Price Prediction</p>
            <p className="text-2xl font-bold text-foreground mb-1">₹{stats.pricePrediction.expectedPrice}/qtl</p>
            <p className="text-xs text-blue-600">{stats.pricePrediction.change > 0 ? '+' : ''}{stats.pricePrediction.change}% • {stats.pricePrediction.period}</p>
          </div>

          <div className="bg-gradient-to-br from-purple-50 to-pink-50 rounded-2xl border border-purple-200 p-5">
            <div className="flex items-center justify-between mb-3">
              <div className="w-10 h-10 rounded-xl bg-purple-100 flex items-center justify-center">
                <CheckCircle2 className="w-5 h-5 text-purple-600" />
              </div>
              <span className="px-2 py-0.5 bg-purple-100 text-purple-700 text-xs font-bold rounded">
                Grade {stats.qualityGrade.grade}
              </span>
            </div>
            <p className="text-xs text-purple-700 mb-1 font-medium">Quality Intelligence</p>
            <p className="text-2xl font-bold text-foreground mb-1">{stats.qualityGrade.score}%</p>
            <p className="text-xs text-purple-600">Latest quality score</p>
          </div>

          <div className="bg-gradient-to-br from-orange-50 to-amber-50 rounded-2xl border border-orange-200 p-5">
            <div className="flex items-center justify-between mb-3">
              <div className="w-10 h-10 rounded-xl bg-orange-100 flex items-center justify-center">
                <Truck className="w-5 h-5 text-orange-600" />
              </div>
            </div>
            <p className="text-xs text-orange-700 mb-1 font-medium">Logistics Optimization</p>
            <p className="text-2xl font-bold text-foreground mb-1">
              {stats.logisticsSavings.amount > 0 ? `₹${stats.logisticsSavings.amount.toLocaleString('en-IN')}` : 'No measured savings'}
            </p>
            <p className="text-xs text-orange-600">
              {stats.logisticsSavings.amount > 0
                ? `Potential savings • ${stats.logisticsSavings.percentage}%`
                : 'Flow is already optimal on current single-leg routes'}
            </p>
          </div>
        </div>
      )}

      {/* Top AI Recommendations */}
      {recommendations.length > 0 && (
        <div className="bg-gradient-to-br from-brand-fresh/5 to-brand-deep/5 rounded-2xl border-2 border-brand-fresh/30 p-6">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-brand-fresh to-brand-deep flex items-center justify-center shrink-0">
              <Sparkles className="w-6 h-6 text-white" />
            </div>
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-2">
                <h3 className="text-lg font-bold text-foreground">AI Recommendation</h3>
                <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${getPriorityColor(recommendations[0].priority)}`}>
                  {recommendations[0].priority}
                </span>
              </div>
              <p className="text-sm font-medium text-foreground mb-2">{recommendations[0].title}</p>
              <p className="text-sm text-foreground-secondary mb-3">{recommendations[0].description}</p>
              <div className="flex items-center gap-4">
                <div className="flex items-center gap-2 text-sm">
                  <Target className="w-4 h-4 text-brand-fresh" />
                  <span className="font-medium text-brand-deep">{recommendations[0].impact}</span>
                </div>
                <button
                  onClick={() => navigate(recommendations[0].actionRoute)}
                  className="px-4 py-2 bg-brand-deep text-white text-sm font-medium rounded-xl hover:bg-brand-deep/90 transition-colors"
                >
                  {recommendations[0].actionLabel}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Demand Forecasting */}
      <div className="bg-white rounded-2xl border border-border overflow-hidden">
        <div className="p-5 border-b border-border">
          <h2 className="text-lg font-bold text-foreground mb-3">Demand Forecast</h2>
          <div className="flex flex-wrap gap-3">
            <select
              value={selectedCrop}
              onChange={(e) => setSelectedCrop(e.target.value)}
              className="px-4 py-2 rounded-xl border border-border bg-white text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-brand-fresh"
            >
              <option>Grapes</option>
              <option>Onion</option>
              <option>Tomato</option>
              <option>Wheat</option>
            </select>
            <select
              value={selectedRegion}
              onChange={(e) => setSelectedRegion(e.target.value)}
              className="px-4 py-2 rounded-xl border border-border bg-white text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-brand-fresh"
            >
              <option>Pune</option>
              <option>Nashik</option>
              <option>Mumbai</option>
            </select>
            <select
              value={selectedPeriod}
              onChange={(e) => setSelectedPeriod(e.target.value as '7d' | '14d' | '30d')}
              className="px-4 py-2 rounded-xl border border-border bg-white text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-brand-fresh"
            >
              <option value="7d">7 Days</option>
              <option value="14d">14 Days</option>
              <option value="30d">30 Days</option>
            </select>
            <button
              onClick={loadDemandForecast}
              disabled={forecastLoading}
              className="px-4 py-2 bg-brand-deep text-white text-sm font-medium rounded-xl hover:bg-brand-deep/90 disabled:opacity-50 transition-colors flex items-center gap-2"
            >
              {forecastLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Brain className="w-4 h-4" />}
              Analyze
            </button>
          </div>
        </div>
        
        {demandForecast && !forecastLoading && (
          <div className="p-5">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6">
              <div className="bg-background rounded-xl p-4">
                <p className="text-xs text-foreground-secondary mb-1">Current Demand</p>
                <p className="text-2xl font-bold text-foreground">{demandForecast.currentDemand.toLocaleString()} kg/day</p>
              </div>
              <div className="bg-gradient-to-br from-brand-fresh/10 to-brand-deep/10 rounded-xl p-4">
                <p className="text-xs text-brand-deep mb-1 font-medium">Predicted Demand</p>
                <p className="text-2xl font-bold text-foreground">{demandForecast.predictedDemand.toLocaleString()} kg/day</p>
              </div>
              <div className="bg-background rounded-xl p-4">
                <p className="text-xs text-foreground-secondary mb-1">Expected Change</p>
                <div className="flex items-center gap-2">
                  <p className={`text-2xl font-bold ${getTrendColor(demandForecast.trend)}`}>
                    {demandForecast.change > 0 ? '+' : ''}{demandForecast.change}%
                  </p>
                  {getTrendIcon(demandForecast.trend)}
                </div>
              </div>
            </div>

            <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 mb-6">
              <div className="flex items-start gap-3">
                <Brain className="w-5 h-5 text-blue-600 mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-medium text-blue-900 mb-1">AI Analysis</p>
                  <p className="text-sm text-blue-700">{demandForecast.insights}</p>
                  <p className="text-xs text-blue-600 mt-2">
                    Confidence: {demandForecast.confidence}% • based on {demandForecast.samplesUsed} order record{demandForecast.samplesUsed === 1 ? '' : 's'}
                    {demandForecast.modelVersion ? ` • model ${demandForecast.modelVersion}` : ''}
                  </p>
                </div>
              </div>
            </div>

            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={demandForecast.historicalData}>
                  <defs>
                    <linearGradient id="demandGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.3}/>
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis dataKey="day" stroke="#6b7280" style={{ fontSize: '12px' }} />
                  <YAxis stroke="#6b7280" style={{ fontSize: '12px' }} />
                  <Tooltip 
                    contentStyle={{ backgroundColor: 'white', border: '1px solid #e5e7eb', borderRadius: '12px', padding: '8px 12px' }}
                    labelStyle={{ fontWeight: 'bold', marginBottom: '4px' }}
                  />
                  <Area type="monotone" dataKey="demand" stroke="#10b981" strokeWidth={2} fill="url(#demandGradient)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {!demandForecast && !forecastLoading && (
          <div className="p-8 text-center">
            <Brain className="w-8 h-8 text-foreground-muted mx-auto mb-3" />
            <p className="text-sm font-medium text-foreground mb-1">No demand forecast loaded</p>
            <p className="text-xs text-foreground-secondary">
              Pick a crop and region, then run Analyze to generate a forecast from real order volume.
            </p>
          </div>
        )}

        {demandForecast && demandForecast.samplesUsed === 0 && !forecastLoading && (
          <div className="px-5 pb-5">
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3">
              <AlertCircle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
              <p className="text-xs text-amber-800">
                No orders for this crop in the selected window, so the figures above are a low-confidence
                baseline, not a projection. Try Tomato/Pune or record orders to activate the model.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Price Intelligence */}
      <div className="bg-white rounded-2xl border border-border overflow-hidden">
        <div className="p-5 border-b border-border">
          <h2 className="text-lg font-bold text-foreground mb-3">AI Price Prediction</h2>
          <div className="flex flex-wrap gap-3">
            <select
              value={priceCrop}
              onChange={(e) => setPriceCrop(e.target.value)}
              className="px-4 py-2 rounded-xl border border-border bg-white text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-brand-fresh"
            >
              <option>Grapes</option>
              <option>Onion</option>
              <option>Tomato</option>
              <option>Wheat</option>
            </select>
            <select
              value={priceMarket}
              onChange={(e) => setPriceMarket(e.target.value)}
              className="px-4 py-2 rounded-xl border border-border bg-white text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-brand-fresh"
            >
              <option>Pune</option>
              <option>Nashik</option>
              <option>Mumbai</option>
            </select>
            <button
              onClick={loadPricePrediction}
              disabled={priceLoading}
              className="px-4 py-2 bg-brand-deep text-white text-sm font-medium rounded-xl hover:bg-brand-deep/90 disabled:opacity-50 transition-colors flex items-center gap-2"
            >
              {priceLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Brain className="w-4 h-4" />}
              Predict
            </button>
          </div>
        </div>
        
        {pricePrediction && !priceLoading && (
          <div className="p-5">
            <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 mb-6">
              <div className="bg-background rounded-xl p-4">
                <p className="text-xs text-foreground-secondary mb-1">Current Price</p>
                <p className="text-2xl font-bold text-foreground">₹{pricePrediction.currentPrice}/qtl</p>
              </div>
              <div className="bg-gradient-to-br from-blue-50 to-indigo-50 rounded-xl p-4 border border-blue-200">
                <p className="text-xs text-blue-700 mb-1 font-medium">Predicted Price</p>
                <p className="text-2xl font-bold text-foreground">₹{pricePrediction.predictedPrice}/qtl</p>
              </div>
              <div className="bg-background rounded-xl p-4">
                <p className="text-xs text-foreground-secondary mb-1">Expected Change</p>
                <div className="flex items-center gap-2">
                  <p className={`text-2xl font-bold ${getTrendColor(pricePrediction.trend)}`}>
                    {pricePrediction.change > 0 ? '+' : ''}{pricePrediction.change}%
                  </p>
                  {getTrendIcon(pricePrediction.trend)}
                </div>
              </div>
              <div className="bg-background rounded-xl p-4">
                <p className="text-xs text-foreground-secondary mb-1">Price Range</p>
                <p className="text-lg font-bold text-foreground">₹{pricePrediction.minPrice} - ₹{pricePrediction.maxPrice}/qtl</p>
              </div>
            </div>

            <div className="bg-green-50 border border-green-200 rounded-xl p-4 mb-6">
              <div className="flex items-start gap-3">
                <Zap className="w-5 h-5 text-green-600 mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-medium text-green-900 mb-1">AI Recommendation</p>
                  <p className="text-sm text-green-700">{pricePrediction.recommendation}</p>
                  <p className="text-xs text-green-600 mt-2">
                    Confidence: {pricePrediction.confidence}% • based on {pricePrediction.samples} mandi price record{pricePrediction.samples === 1 ? '' : 's'}
                    {pricePrediction.basis ? ` • ${pricePrediction.basis}` : ''}
                  </p>
                </div>
              </div>
            </div>

            {pricePrediction.priceHistory.length > 0 ? (
              <>
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <RechartsLineChart data={pricePrediction.priceHistory}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis dataKey="date" stroke="#6b7280" style={{ fontSize: '12px' }} />
                      <YAxis domain={['auto', 'auto']} stroke="#6b7280" style={{ fontSize: '12px' }} tickFormatter={(v) => `₹${v}`} />
                      <Tooltip 
                        contentStyle={{ backgroundColor: 'white', border: '1px solid #e5e7eb', borderRadius: '12px', padding: '8px 12px' }}
                        labelStyle={{ fontWeight: 'bold', marginBottom: '4px' }}
                        formatter={(value: any, name: any) => [`₹${Number(value).toLocaleString('en-IN')}`, name]}
                      />
                      <Line type="monotone" dataKey="price" name="Recorded" stroke="#3b82f6" strokeWidth={2} dot={{ fill: '#3b82f6', r: 4 }} connectNulls />
                      <Line type="monotone" dataKey="projected" name="Projected" stroke="#8b5cf6" strokeWidth={2} strokeDasharray="6 4" dot={false} connectNulls />
                    </RechartsLineChart>
                  </ResponsiveContainer>
                </div>
                <p className="text-xs text-foreground-secondary mt-2">
                  Solid = recorded mandi modal prices · dashed = 7-day model projection toward ₹{pricePrediction.predictedPrice}/qtl
                </p>
              </>
            ) : (
              <div className="rounded-xl border border-dashed border-border p-8 text-center">
                <LineChart className="w-8 h-8 text-foreground-muted mx-auto mb-2" />
                <p className="text-sm font-medium text-foreground mb-1">No price history for this market</p>
                <p className="text-xs text-foreground-secondary">
                  {pricePrediction.market} has no recorded trades for {pricePrediction.cropName}. Try Pune or another crop.
                </p>
              </div>
            )}
          </div>
        )}

        {!pricePrediction && !priceLoading && (
          <div className="p-8 text-center">
            <LineChart className="w-8 h-8 text-foreground-muted mx-auto mb-3" />
            <p className="text-sm font-medium text-foreground mb-1">No price prediction loaded</p>
            <p className="text-xs text-foreground-secondary">
              Pick a crop and market, then run Predict to build an outlook from recorded mandi prices.
            </p>
          </div>
        )}
      </div>

      {/* Mandi & Market Insights */}
      <div className="grid grid-cols-1 gap-6">
        <div className="bg-white rounded-2xl border border-border overflow-hidden">
          <div className="p-5 border-b border-border">
            <h2 className="text-lg font-bold text-foreground">Mandi & Market Insights</h2>
            <p className="text-xs text-foreground-secondary mt-0.5">Live market prices and trends</p>
          </div>
          <div className="divide-y divide-border">
            {marketInsights.length === 0 && (
              <div className="p-8 text-center">
                <Activity className="w-8 h-8 text-foreground-muted mx-auto mb-2" />
                <p className="text-sm font-medium text-foreground mb-1">No mandi prices recorded yet</p>
                <p className="text-xs text-foreground-secondary">
                  Once APMC price rows are ingested, crop-level prices, demand and outlooks appear here.
                </p>
              </div>
            )}
            {marketInsights.slice(0, 5).map((insight, idx) => (
              <div key={idx} className="p-4 hover:bg-background/50 transition-colors">
                <div className="flex items-center justify-between">
                  <div className="flex-1">
                    <p className="text-sm font-medium text-foreground">{insight.cropName}</p>
                    <p className="text-xs text-foreground-secondary">{insight.market}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold text-foreground">₹{insight.currentPrice.toLocaleString('en-IN')}/qtl</p>
                    <div className="flex items-center justify-end gap-1">
                      <span className={`text-xs font-medium ${insight.priceChange > 0 ? 'text-green-600' : insight.priceChange < 0 ? 'text-red-600' : 'text-foreground-secondary'}`}>
                        {insight.priceChange > 0 ? '+' : ''}{insight.priceChange}%
                      </span>
                      {getTrendIcon(insight.trend)}
                    </div>
                  </div>
                  <div className="ml-3">
                    <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                      insight.demand === 'HIGH' ? 'bg-green-100 text-green-700' :
                      insight.demand === 'MEDIUM' ? 'bg-yellow-100 text-yellow-700' :
                      'bg-gray-100 text-gray-700'
                    }`}>
                      {insight.demand}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* AI Insights Feed */}
      <div className="bg-white rounded-2xl border border-border overflow-hidden">
        <div className="p-5 border-b border-border">
          <h2 className="text-lg font-bold text-foreground">AI Insights Feed</h2>
          <p className="text-xs text-foreground-secondary mt-0.5">Real-time intelligence updates</p>
        </div>
        <div className="p-5">
          <div className="space-y-4">
            {insightsFeed.length === 0 && (
              <div className="p-4 text-center">
                <Sparkles className="w-8 h-8 text-foreground-muted mx-auto mb-2" />
                <p className="text-sm font-medium text-foreground mb-1">No AI advisories yet</p>
                <p className="text-xs text-foreground-secondary">
                  Demand, price and harvest advisories generated by the backend will appear here.
                </p>
              </div>
            )}
            {insightsFeed.map((insight) => (
              <div key={insight.id} className="flex gap-4">
                <div className="relative">
                  <div className={`w-10 h-10 rounded-full flex items-center justify-center ${
                    insight.type === 'DEMAND' ? 'bg-green-100' :
                    insight.type === 'PRICE' ? 'bg-blue-100' :
                    insight.type === 'LOGISTICS' ? 'bg-orange-100' :
                    'bg-purple-100'
                  }`}>
                    {insight.type === 'DEMAND' ? <Activity className="w-5 h-5 text-green-600" /> :
                     insight.type === 'PRICE' ? <TrendingUp className="w-5 h-5 text-blue-600" /> :
                     insight.type === 'LOGISTICS' ? <Truck className="w-5 h-5 text-orange-600" /> :
                     <CheckCircle2 className="w-5 h-5 text-purple-600" />}
                  </div>
                  <div className="absolute left-5 top-10 w-0.5 h-full bg-border"></div>
                </div>
                <div className="flex-1 pb-4">
                  <div className="flex items-center gap-2 mb-1">
                    <p className="text-sm font-medium text-foreground">{insight.title}</p>
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${getPriorityColor(insight.priority)}`}>
                      {insight.priority}
                    </span>
                  </div>
                  <p className="text-sm text-foreground-secondary mb-2">{insight.message}</p>
                  <p className="text-xs text-foreground-muted">
                    {new Date(insight.timestamp).toLocaleDateString('en-IN', { 
                      month: 'short', 
                      day: 'numeric',
                      hour: 'numeric',
                      minute: 'numeric'
                    })}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Floating AI Assistant Button */}
      <button
        onClick={() => setAssistantOpen(true)}
        className="fixed bottom-6 right-6 w-14 h-14 bg-gradient-to-br from-brand-fresh to-brand-deep text-white rounded-full shadow-2xl hover:scale-110 transition-transform flex items-center justify-center z-50"
      >
        <MessageSquare className="w-6 h-6" />
      </button>


      {/* AI Assistant Modal */}
      <Modal
        open={assistantOpen}
        onClose={() => setAssistantOpen(false)}
        title="Ask FarmLink AI"
        subtitle="Get instant answers to your farming questions"
        widthClass="max-w-2xl"
      >
        <div className="space-y-4">
          <div>
            <textarea
              value={assistantMessage}
              onChange={(e) => setAssistantMessage(e.target.value)}
              placeholder="What should I sell today? Which market has the best price? When should I sell my grapes?"
              className="w-full h-32 px-4 py-3 rounded-xl border border-border bg-white text-sm text-foreground placeholder:text-foreground-muted focus:outline-none focus:ring-2 focus:ring-brand-fresh resize-none"
            />
          </div>

          {assistantResponse && (
            <div className="bg-gradient-to-br from-brand-fresh/5 to-brand-deep/5 rounded-xl p-4 border border-brand-fresh/30">
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-full bg-gradient-to-br from-brand-fresh to-brand-deep flex items-center justify-center shrink-0">
                  <Brain className="w-4 h-4 text-white" />
                </div>
                <div className="flex-1">
                  <p className="text-sm font-medium text-brand-deep mb-1">FarmLink AI</p>
                  <p className="text-sm text-foreground-secondary">{assistantResponse}</p>
                </div>
              </div>
            </div>
          )}

          <div className="flex gap-3">
            <button
              onClick={() => {
                setAssistantOpen(false);
                setAssistantMessage('');
                setAssistantResponse('');
              }}
              className="flex-1 px-4 py-2.5 text-sm font-medium text-foreground bg-background hover:bg-background-secondary rounded-xl transition-colors"
            >
              Close
            </button>
            <button
              onClick={handleAskAI}
              disabled={assistantLoading || !assistantMessage.trim()}
              className="flex-1 px-4 py-2.5 text-sm font-medium text-white bg-brand-deep hover:bg-brand-deep/90 disabled:opacity-50 rounded-xl transition-colors flex items-center justify-center gap-2"
            >
              {assistantLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Thinking...
                </>
              ) : (
                <>
                  <Brain className="w-4 h-4" />
                  Ask AI
                </>
              )}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default FarmerAIIntelligencePage;
