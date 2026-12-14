'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import PullToRefresh from '@/components/PullToRefresh';
import { freshFetch } from '@/lib/freshFetch';
import TrendLine from '@/components/TrendLine';
import { easternToday, formatLongDate } from '@/lib/dates';
import {
  BALANCE_RANGES,
  filterSnapshots,
  isRetirementPayload,
  type BalanceRange,
  type RetirementChange,
  type RetirementPayload,
} from '@/lib/retirement';

const CACHE_KEY = 'retirement-401k-v2';

function money(value: number): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value);
}

function signedMoney(value: number): string {
  const body = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Math.abs(value));
  if (value > 0) return `+${body}`;
  if (value < 0) return `-${body}`;
  return body;
}

function signedPct(value: number): string {
  const body = `${Math.abs(value).toFixed(1)}%`;
  if (value > 0) return `+${body}`;
  if (value < 0) return `-${body}`;
  return body;
}

function readCache(): RetirementPayload | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { v?: number; data?: unknown };
    if (parsed.v !== 2 || !isRetirementPayload(parsed.data)) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

function writeCache(data: RetirementPayload) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ v: 2, data }));
  } catch {
    // Ignore a full cache.
  }
}

function ContributionsCard({ total }: { total: number | null }) {
  return (
    <div className="bg-surface-2 border border-hairline rounded-2xl p-4 text-center">
      <div className="text-transfer text-xs font-semibold uppercase tracking-wider mb-1">Contributions</div>
      {total == null ? (
        <>
          <div className="text-2xl font-mono font-bold text-muted">—</div>
          <p className="text-[11px] text-muted mt-1">No contribution amounts are on file.</p>
        </>
      ) : (
        <div className="text-2xl font-mono font-bold text-white">{money(total)}</div>
      )}
    </div>
  );
}

function ChangeCell({ label, change }: { label: string; change: RetirementChange | null }) {
  const tone = !change || change.delta === 0 ? 'var(--text-muted)' : change.delta > 0 ? 'var(--green)' : 'var(--red)';
  return (
    <div className="bg-surface-2 border border-hairline rounded-2xl p-3 text-center">
      <p className="text-[12px] font-semibold text-muted uppercase tracking-wider">{label}</p>
      {change ? (
        <>
          <p className="text-sm font-mono font-bold mt-1" style={{ color: tone }}>{signedMoney(change.delta)}</p>
          {change.pct != null && (
            <p className="text-[11px] font-mono mt-0.5" style={{ color: tone }}>{signedPct(change.pct)}</p>
          )}
        </>
      ) : (
        <p className="text-sm font-mono font-bold text-muted mt-1">—</p>
      )}
    </div>
  );
}

export default function RetirementPage() {
  const [data, setData] = useState<RetirementPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [problem, setProblem] = useState<'unauthorized' | 'error' | null>(null);
  const [range, setRange] = useState<BalanceRange>('1Y');
  const today = easternToday();
  const requestId = useRef(0);

  const load = useCallback(async (fresh = false) => {
    const id = ++requestId.current;
    if (fresh) {
      try { localStorage.removeItem(CACHE_KEY); } catch { /* ignore */ }
    }
    const cached = fresh ? null : readCache();
    try {
      const res = await freshFetch('/api/retirement', { fresh });
      if (id !== requestId.current) return;
      if (res.status === 401) {
        setData(null);
        setProblem('unauthorized');
        try { localStorage.removeItem(CACHE_KEY); } catch { /* ignore */ }
        return;
      }
      if (!res.ok) {
        if (!cached) setProblem('error');
        return;
      }
      const json: unknown = await res.json();
      if (id !== requestId.current) return;
      if (!isRetirementPayload(json)) {
        if (!cached) setProblem('error');
        return;
      }
      setData(json);
      setProblem(null);
      writeCache(json);
    } catch {
      if (id !== requestId.current) return;
      if (!cached) setProblem('error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const cached = readCache();
    if (cached) {
      setData(cached);
      setLoading(false);
      setProblem(null);
    }
    load(false);
  }, [load]);

  const latest = data?.latest ?? null;
  const shown = data ? filterSnapshots(data.snapshots, range, today) : [];
  const withYear = range === '1Y' || range === 'All';

  return (
    <div className="min-h-screen bg-black text-white pb-24">
      <div className="sticky top-0 z-30 bg-black border-b border-hairline">
        <div className="page-top px-4 pb-3">
          <h1 className="text-xl font-bold text-white" style={{ fontFamily: 'Syne, sans-serif' }}>
            401(k)
          </h1>
          {refreshing ? (
            <p className="flex items-center gap-1.5 text-[11px] text-amber mt-0.5">
              <span className="w-2.5 h-2.5 border-2 border-amber border-t-transparent rounded-full animate-spin" />
              Refreshing…
            </p>
          ) : (
            <p className="text-[11px] text-muted mt-0.5">Fidelity</p>
          )}
        </div>
      </div>

      <PullToRefresh onRefresh={async () => {
        setRefreshing(true);
        try { await load(true); }
        finally { setRefreshing(false); }
      }}>
        <div className="px-4 pt-4 space-y-3">
          {loading && !data ? (
            <div className="flex justify-center pt-16">
              <div className="w-5 h-5 border-2 border-amber border-t-transparent rounded-full animate-spin" />
            </div>
          ) : problem === 'unauthorized' ? (
            <div className="bg-surface-2 border border-hairline rounded-2xl p-8 text-center text-sm text-muted">
              Sign in to see your 401(k).
            </div>
          ) : problem === 'error' && !data ? (
            <div className="bg-surface-2 border border-hairline rounded-2xl p-8 text-center text-sm text-muted">
              Couldn&apos;t load the 401(k).
            </div>
          ) : !latest ? (
            <div className="space-y-3">
              <div className="bg-surface-2 border border-hairline rounded-2xl p-8 text-center">
                <p className="text-sm text-transfer">Updates daily from Fidelity</p>
              </div>
              {data ? <ContributionsCard total={data.contributionsTotal} /> : null}
            </div>
          ) : (
            <>
              <div className="bg-surface-2 border border-hairline rounded-2xl p-5 text-center">
                <div className="text-transfer text-xs font-semibold uppercase tracking-wider mb-1">Current Balance</div>
                <div className="text-3xl font-mono font-bold text-white">{money(latest.balance)}</div>
                <div className="text-muted text-[11px] font-mono mt-1">as of {formatLongDate(latest.date)}</div>
              </div>

              <ContributionsCard total={data?.contributionsTotal ?? null} />

              <div className="grid grid-cols-3 gap-2">
                <ChangeCell label="1M" change={data?.changes['1M'] ?? null} />
                <ChangeCell label="3M" change={data?.changes['3M'] ?? null} />
                <ChangeCell label="1Y" change={data?.changes['1Y'] ?? null} />
              </div>
              {!data?.changes['1M'] && !data?.changes['3M'] && !data?.changes['1Y'] && (
                <p className="text-[11px] text-muted text-center">Change shows once an older balance is on file.</p>
              )}

              <div className="bg-surface-2 border border-hairline rounded-2xl p-4">
                <div className="flex justify-between items-center mb-3 gap-2">
                  <span className="text-xs font-semibold text-white">Balance</span>
                  <div className="flex flex-wrap justify-end gap-1">
                    {BALANCE_RANGES.map((item) => (
                      <button
                        key={item}
                        type="button"
                        onClick={() => setRange(item)}
                        className={`px-2 py-1 rounded-lg text-[11px] font-mono font-semibold transition-colors ${
                          range === item ? 'bg-amber text-black' : 'bg-surface-3 text-muted'
                        }`}
                      >
                        {item}
                      </button>
                    ))}
                  </div>
                </div>
                {shown.length === 0 ? (
                  <p className="text-[11px] text-muted py-6 text-center">No balance in this range</p>
                ) : (
                  <TrendLine
                    points={shown.map((snapshot) => ({ date: snapshot.date, value: snapshot.balance }))}
                    color="var(--amber)"
                    label="401(k) balance"
                    withYear={withYear}
                    formatValue={(value) => {
                      const abs = Math.abs(value);
                      if (abs >= 1000) return `$${(value / 1000).toFixed(1)}k`;
                      return money(value);
                    }}
                  />
                )}
              </div>
            </>
          )}
        </div>
      </PullToRefresh>
    </div>
  );
}
