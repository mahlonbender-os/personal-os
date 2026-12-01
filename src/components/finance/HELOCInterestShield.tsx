'use client';

import { useState, useEffect } from 'react';
import { freshFetch } from '@/lib/freshFetch';

function fmt(n: number) {
  const value = Number(n);
  if (!Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

interface ShieldMetrics {
  helocRate: number | null;
  currentBalance: number;
  creditLimit: number;
  totalIncomeDeposited: number;
  interestShieldedThisMonth: number;
  estimatedDailyAccrual: number;
  cycleDateRange: { start: string; end: string };
  dataSource: string;
  breeHelocShare?: number;
  mahlonHelocShare?: number;
  asOf?: string;
}

export default function HELOCInterestShield({ refreshToken = 0 }: { refreshToken?: number }) {
  const [data, setData] = useState<ShieldMetrics | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function fetchShieldData() {
      try {
        const res = await freshFetch('/api/heloc-shield', { fresh: refreshToken > 0 });
        if (!active) return;
        if (res.ok) {
          const payload = await res.json();
          setData(payload);
        } else {
          setData(null);
        }
      } catch {
        if (active) setData(null);
      } finally {
        if (active) setLoading(false);
      }
    }

    fetchShieldData();
    return () => { active = false; };
  }, [refreshToken]);

  const handleToggleExpand = () => {
    if (navigator.vibrate) navigator.vibrate(5);
    setExpanded(!expanded);
  };

  if (loading) {
    return (
      <div className="bg-[#111] border border-[#1a1a1a] rounded-2xl p-4 animate-pulse space-y-3">
        <div className="h-4 bg-[#222] rounded w-1/3" />
        <div className="h-8 bg-[#222] rounded w-2/3" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="bg-[#111] border border-[#1a1a1a] rounded-2xl p-4">
        <p className="text-[11px] text-[#555]">HELOC numbers are unavailable until the Finance sheet can be read.</p>
      </div>
    );
  }

  return (
    <div className="bg-[#111] border border-[#1a1a1a] rounded-2xl overflow-hidden transition-all duration-300">
      
      {/* Header Activation Row Layout */}
      <div 
        onClick={handleToggleExpand}
        className="p-4 flex items-start justify-between gap-3 cursor-pointer active:bg-[#161616] transition-colors"
      >
        <div className="min-w-0 flex-1">
          <div className="text-[10px] font-semibold tracking-wider text-[#555] uppercase flex flex-wrap items-center gap-2">
            <span>🛡️ Velocity Banking Core</span>
            <span className="bg-[#f0a050]/10 text-[#f0a050] text-[10px] px-1.5 py-0.5 rounded font-mono font-normal">
              {data.helocRate != null ? `${data.helocRate.toFixed(2)}% APR` : 'APR unavailable'}
            </span>
          </div>
          <div className="text-2xl font-bold font-mono text-[#22c55e] mt-1 tracking-tight break-words">
            {fmt(data.interestShieldedThisMonth)}
          </div>
          <div className="text-[11px] text-[#555] mt-0.5">Avoided Interest This Cycle</div>
          <div className="text-[11px] text-[#ef4444] font-mono mt-1 break-words">Balance {fmt(data.currentBalance)}</div>
        </div>
        <div className="text-right shrink-0">
          <span className="text-[11px] font-bold text-[#f0a050]">
            {expanded ? 'HIDE DETAILS ↑' : 'VIEW ENGINE ↓'}
          </span>
        </div>
      </div>

      {/* Expandable Data Matrix Drawer */}
      {expanded && (
        <div className="px-4 pb-4 pt-2 border-t border-[#161616] bg-black/40 space-y-4">
          
          {/* Visual Progress Stack Grid */}
          <div className="grid grid-cols-2 gap-4">
            <div className="bg-black/60 border border-[#1a1a1a] rounded-xl p-3">
              <span className="text-[10px] text-[#555] block uppercase font-medium">Monthly Injections</span>
              <span className="text-sm font-bold font-mono text-white mt-1 block break-words">
                {fmt(data.totalIncomeDeposited)}
              </span>
            </div>
            <div className="bg-black/60 border border-[#1a1a1a] rounded-xl p-3">
              <span className="text-[10px] text-[#555] block uppercase font-medium">Daily Debt Accrual</span>
              <span className="text-sm font-bold font-mono text-[#ef4444] mt-1 block break-words">
                {fmt(data.estimatedDailyAccrual)}
              </span>
            </div>
          </div>

          {/* Strategic Insight Text Callout Box */}
          <div className="bg-[#1c1c1e]/40 rounded-xl p-3 border border-[#1a1a1a] text-xs text-[#ccc] leading-relaxed">
            <p>
              By sweeping direct deposits immediately to your <span className="text-[#f0a050] font-medium">Members 1st HELOC</span>, you compress daily principal drag. Every dollar held inside the line compounds interest mitigation back into net asset equity.
            </p>
          </div>

          {/* Bounds Date Window Label */}
          <div className="text-[10px] font-mono text-[#555] tracking-tight uppercase flex flex-wrap justify-between gap-x-3 gap-y-1 px-1">
            <span>Mode: Calendar Cycle</span>
            <span className="break-words">Ledger: {data.cycleDateRange.start} → {data.cycleDateRange.end}</span>
          </div>
          
        </div>
      )}
    </div>
  );
}