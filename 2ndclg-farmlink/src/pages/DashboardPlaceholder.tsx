import React from 'react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BrainCircuit, CheckCircle2, Construction, LoaderCircle, TrendingUp } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { DashboardLayout } from '../components/dashboard/DashboardLayout';
import { Panel, Recommendation } from '../components/dashboard/parts';
import { predictDemand } from '../system/api';
import type { DemandForecast } from '../system/types';

const FORECAST_CROPS = ['Tomato', 'Onion', 'Wheat'] as const;

export const DemandForecastPage: React.FC = () => {
  const [crop, setCrop] = useState<(typeof FORECAST_CROPS)[number]>('Tomato');
  const [forecast, setForecast] = useState<DemandForecast | null>(null);

  useEffect(() => {
    let active = true;
    setForecast(null);
    predictDemand(crop, 'Nashik').then((result) => {
      if (active) setForecast(result);
    });
    return () => { active = false; };
  }, [crop]);

  const chartData = forecast?.history.map((point) => ({
    day: point.day.replace('D', 'Day '),
    demand: point.predicted,
  })) ?? [];

  return (
    <DashboardLayout role="farmer">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-brand-primary"><BrainCircuit className="h-4 w-4" /> AI intelligence</div>
          <h1 className="mt-2 font-display text-2xl font-bold text-foreground">Demand Forecasting</h1>
          <p className="mt-1 text-sm text-foreground-secondary">See which crop has the strongest buying signal over the next 14 days.</p>
        </div>
        <div className="flex rounded-2xl border border-border bg-white p-1" role="tablist" aria-label="Choose crop">
          {FORECAST_CROPS.map((item) => (
            <button
              key={item}
              type="button"
              role="tab"
              aria-selected={crop === item}
              onClick={() => setCrop(item)}
              className={`rounded-xl px-4 py-2 text-sm font-semibold transition-colors ${crop === item ? 'bg-brand-deep text-white' : 'text-foreground-secondary hover:bg-background-secondary'}`}
            >
              {item}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <ForecastMetric label="Current demand" value={forecast ? `${forecast.currentDemand}%` : '--'} />
        <ForecastMetric label="14-day outlook" value={forecast ? `${forecast.predictedDemand}%` : '--'} accent />
        <ForecastMetric label="Expected growth" value={forecast ? `+${forecast.percentageChange}%` : '--'} accent />
        <ForecastMetric label="Confidence" value={forecast ? `${Math.round(forecast.confidence * 100)}%` : '--'} />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        <Panel title={`${crop} demand signal`} subtitle="Forecast index · Nashik" className="lg:col-span-2">
          <div className="h-72">
            {forecast ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 12, right: 12, left: -18, bottom: 0 }}>
                  <defs>
                    <linearGradient id="demandFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#9CCB45" stopOpacity={0.45} />
                      <stop offset="100%" stopColor="#9CCB45" stopOpacity={0.03} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke="rgba(30,50,30,0.08)" />
                  <XAxis dataKey="day" stroke="#8A938A" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis domain={[60, 100]} stroke="#8A938A" fontSize={11} tickLine={false} axisLine={false} tickFormatter={(value) => `${value}%`} />
                  <Tooltip contentStyle={{ background: '#fff', border: '1px solid rgba(30,50,30,0.12)', borderRadius: 12, fontSize: 12 }} formatter={(value) => [`${value}%`, 'Demand index']} />
                  <Area type="monotone" dataKey="demand" stroke="#3F6B3F" strokeWidth={3} fill="url(#demandFill)" dot={{ r: 3, fill: '#9CCB45', strokeWidth: 0 }} />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center gap-2 text-sm text-foreground-secondary"><LoaderCircle className="h-4 w-4 animate-spin" /> Updating forecast...</div>
            )}
          </div>
        </Panel>

        <Panel title="What this means" dark>
          <div className="flex items-center gap-3 text-brand-fresh"><TrendingUp className="h-5 w-5" /><span className="text-sm font-bold">{forecast ? `+${forecast.percentageChange}% expected` : 'Calculating...'}</span></div>
          <p className="mt-4 text-sm leading-relaxed text-white/70">{forecast ? `${crop} demand is moving higher in ${forecast.region}. A listing in the next 7 days can help you meet the strongest buying window.` : 'We are preparing the crop-specific recommendation.'}</p>
          <div className="mt-6 flex items-center gap-2 border-t border-white/10 pt-4 text-xs text-white/55"><CheckCircle2 className="h-4 w-4 text-brand-fresh" /> Simulated AI forecast · refreshed now</div>
        </Panel>
      </div>
    </DashboardLayout>
  );
};

const ForecastMetric: React.FC<{ label: string; value: string; accent?: boolean }> = ({ label, value, accent }) => (
  <div className="rounded-2xl border border-border bg-white p-4">
    <div className="text-[11px] font-semibold uppercase tracking-wider text-foreground-muted">{label}</div>
    <div className={`mt-2 font-display text-2xl font-extrabold ${accent ? 'text-brand-primary' : 'text-foreground'}`}>{value}</div>
  </div>
);

export const DashboardPlaceholder: React.FC<{ role: string; title: string }> = ({ role, title }) => (
  <DashboardLayout role={role}>
    <h1 className="font-display font-bold text-2xl text-foreground">{title}</h1>
    <p className="text-foreground-secondary text-sm mt-1">This module is part of the {role} workspace.</p>

    <div className="grid lg:grid-cols-3 gap-5 mt-6">
      <Panel title={title} subtitle="Module preview" className="lg:col-span-2">
        <div className="rounded-2xl bg-background-secondary/60 border border-dashed border-border p-10 text-center">
          <Construction className="w-8 h-8 text-brand-primary mx-auto mb-3" />
          <p className="text-sm text-foreground-secondary max-w-sm mx-auto">
            The <strong className="text-foreground">{title}</strong> interface is being finalized. Core data, actions and AI insights will appear here.
          </p>
          <Link to={`/${role}/dashboard`} className="inline-block mt-5 px-5 py-2.5 rounded-full bg-brand-deep text-white text-sm font-semibold hover:bg-[#1c2e24] transition-colors">
            Back to Dashboard
          </Link>
        </div>
      </Panel>
      <Panel title="AI Suggestion" dark>
        <Recommendation text={`Use the ${title} module to manage your ${role} activities with KisanNexus's intelligence layer.`} />
      </Panel>
    </div>
  </DashboardLayout>
);
