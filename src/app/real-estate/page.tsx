'use client';

import { useState, useEffect } from 'react';
import PullToRefresh from '@/components/PullToRefresh';
import { freshFetch } from '@/lib/freshFetch';
import { formatEasternMonthDay } from '@/lib/dates';

interface RealEstateData {
  homeValue: number;
  helocBalance: number;
  primaryMortgage: number;
  lastUpdated: string;
}

function money(value: number) {
  return `$${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function asNumber(value: unknown): number | null {
  const parsed = parseFloat(String(value));
  return Number.isFinite(parsed) ? parsed : null;
}

function LoadingCards() {
  return (
    <div className="space-y-4">
      {[0, 1, 2].map((i) => (
        <div key={i} className="bg-[#111] border border-[#1a1a1a] rounded-2xl p-4 animate-pulse space-y-3">
          <div className="h-3 w-24 bg-[#1a1a1a] rounded" />
          <div className="h-8 w-40 bg-[#1a1a1a] rounded" />
          <div className="h-3 bg-[#1a1a1a] rounded w-4/5" />
        </div>
      ))}
    </div>
  );
}

export default function RealEstateOptimizationPage() {
  const [data, setData] = useState<RealEstateData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [extraPayment, setExtraPayment] = useState('500');
  const [helocRate, setHelocRate] = useState('8.25');

  async function getMetrics(fresh = false) {
    try {
      const res = await freshFetch('/api/finance/real-estate', { fresh });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setData(null);
        setError(typeof json.error === 'string' ? json.error : 'Could not load home numbers');
        return;
      }
      const homeValue = asNumber(json.homeValue);
      const helocBalance = asNumber(json.helocBalance);
      const primaryMortgage = asNumber(json.primaryMortgage);
      if (homeValue === null || helocBalance === null || primaryMortgage === null) {
        setData(null);
        setError('Home numbers are missing');
        return;
      }
      setError('');
      setData({
        homeValue,
        helocBalance,
        primaryMortgage,
        lastUpdated: typeof json.lastUpdated === 'string' ? json.lastUpdated : '',
      });
    } catch (err) {
      console.error('Failed to load real estate', err);
      setData(null);
      setError('Could not load home numbers');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    getMetrics();
  }, []);

  const homeValue = data?.homeValue ?? 0;
  const helocBalance = data?.helocBalance ?? 0;
  const primaryMortgage = data?.primaryMortgage ?? 0;
  const totalDebt = primaryMortgage + helocBalance;
  const currentEquity = homeValue - totalDebt;
  const borrowableEquity = Math.max(0, homeValue * 0.8 - primaryMortgage - helocBalance);
  const extraAmount = parseFloat(extraPayment);
  const ratePct = parseFloat(helocRate);
  const extra = Number.isFinite(extraAmount) ? Math.max(extraAmount, 0) : 0;
  const rate = Number.isFinite(ratePct) ? ratePct : 0;
  const applied = Math.min(extra, Math.max(helocBalance, 0));
  const monthlyInterestSaved = helocBalance > 0 ? applied * (rate / 100) / 12 : 0;
  const yearlyInterestSaved = monthlyInterestSaved * 12;
  const debtPct = homeValue > 0 ? (totalDebt / homeValue) * 100 : null;
  const equityPct = homeValue > 0 ? (currentEquity / homeValue) * 100 : null;
  const mortgageWidth = homeValue > 0 ? Math.min(100, (primaryMortgage / homeValue) * 100) : 0;
  const helocWidth = homeValue > 0 ? Math.min(100 - mortgageWidth, (helocBalance / homeValue) * 100) : 0;
  const updatedLabel = data?.lastUpdated ? formatEasternMonthDay(data.lastUpdated) : '';

  return (
    <div className="min-h-screen bg-black text-white pb-24">
      <div className="sticky top-0 z-40 bg-black border-b border-[#1a1a1a] px-4 pt-14 pb-3">
        <h1 className="text-xl font-bold text-white" style={{ fontFamily: 'Syne, system-ui, sans-serif' }}>
          Equity Optimizer
        </h1>
        <p className="text-[11px] text-[#555] mt-0.5">
          {updatedLabel ? `As of ${updatedLabel}` : 'Home value and loans'}
        </p>
      </div>

      <PullToRefresh onRefresh={async () => { await getMetrics(true); }}>
        <div className="px-4 pt-4 space-y-4 max-w-md mx-auto">
          {loading ? (
            <LoadingCards />
          ) : error || !data ? (
            <div className="bg-[#111] border border-[#1a1a1a] rounded-2xl px-4 py-8 text-center">
              <p className="text-sm text-[#888]">Couldn&apos;t load home numbers</p>
              <p className="text-[11px] text-[#555] mt-1">Pull down to try again.</p>
            </div>
          ) : (
            <>
              <div className="bg-[#111] border border-[#1a1a1a] rounded-2xl p-4">
                <p className="text-[10px] font-semibold text-[#444] uppercase tracking-widest">Home value</p>
                <p className="text-3xl font-bold font-mono text-white mt-1">{money(homeValue)}</p>
                <p className="text-[11px] text-[#555] mt-1">From your finance sheet</p>
                <div className="h-px bg-[#1a1a1a] my-3" />
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <p className="text-[10px] text-[#555] uppercase tracking-wider">Mortgage</p>
                    <p className="text-sm font-semibold font-mono text-white mt-0.5">{money(primaryMortgage)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-[#555] uppercase tracking-wider">HELOC</p>
                    <p className="text-sm font-semibold font-mono text-[#ef4444] mt-0.5">{money(helocBalance)}</p>
                  </div>
                </div>
              </div>

              <div className="bg-[#111] border border-[#1a1a1a] rounded-2xl p-4 space-y-3">
                <p className="text-[10px] font-semibold text-[#444] uppercase tracking-widest">Equity</p>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-[11px] text-[#555]">Home equity</p>
                    <p className="text-xl font-bold font-mono text-[#22c55e] mt-0.5">{money(currentEquity)}</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#555]">Available at 80%</p>
                    <p className="text-xl font-bold font-mono text-[#f0a050] mt-0.5">{money(borrowableEquity)}</p>
                  </div>
                </div>
                <div className="w-full h-3 bg-[#1a1a1a] rounded-full overflow-hidden flex">
                  <div className="bg-[#ef4444] h-full" style={{ width: `${mortgageWidth}%` }} />
                  <div className="bg-[#ef4444]/60 h-full" style={{ width: `${helocWidth}%` }} />
                  <div className="bg-[#22c55e] h-full flex-1" />
                </div>
                <div className="flex justify-between text-[10px] font-mono text-[#555]">
                  <span>Debt {debtPct === null ? '—' : `${debtPct.toFixed(0)}%`}</span>
                  <span>Equity {equityPct === null ? '—' : `${equityPct.toFixed(0)}%`}</span>
                </div>
              </div>

              <div className="bg-[#111] border border-[#1a1a1a] rounded-2xl p-4 space-y-4">
                <p className="text-[10px] font-semibold text-[#444] uppercase tracking-widest">HELOC paydown</p>
                <div>
                  <label className="block text-xs text-[#888] mb-1">HELOC rate (%)</label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    value={helocRate}
                    onChange={(e) => setHelocRate(e.target.value)}
                    className="w-full bg-black border border-[#1a1a1a] rounded-lg p-2 font-mono text-base text-white focus:outline-none focus:border-[#f0a050]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#888] mb-1">Extra payment ($)</label>
                  <input
                    type="number"
                    inputMode="decimal"
                    value={extraPayment}
                    onChange={(e) => setExtraPayment(e.target.value)}
                    className="w-full bg-black border border-[#1a1a1a] rounded-lg p-2 font-mono text-base text-white focus:outline-none focus:border-[#f0a050]"
                  />
                </div>
                <div className="bg-black/50 border border-[#1a1a1a] rounded-lg p-3 space-y-2">
                  <p className="text-[10px] font-semibold text-[#444] uppercase tracking-widest">Interest saved</p>
                  <div className="flex justify-between items-center gap-3">
                    <span className="text-xs text-[#888]">Each month</span>
                    <span className="font-mono text-sm font-bold text-[#22c55e]">{money(monthlyInterestSaved)}</span>
                  </div>
                  <div className="flex justify-between items-center gap-3">
                    <span className="text-xs text-[#888]">Each year</span>
                    <span className="font-mono text-sm font-bold text-[#22c55e]">{money(yearlyInterestSaved)}</span>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </PullToRefresh>
    </div>
  );
}
