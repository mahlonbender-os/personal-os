'use client';

import { useEffect, useMemo, useState } from 'react';
import { Home } from 'lucide-react';
import PullToRefresh from '@/components/PullToRefresh';
import { Card } from '@/components/ui/Card';
import { Bars, Chart, Gauge } from '@/components/ui/Chart';
import { CountUp } from '@/components/ui/CountUp';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { freshFetch } from '@/lib/freshFetch';
import { addCalendarMonths, easternToday, formatEasternMonthDay } from '@/lib/dates';
import { money } from '@/lib/money';

type EquityPoint = { date?: string; homeValue?: number; mortgage?: number; heloc?: number; equity?: number };

type RealEstateData = {
  homeValue: number;
  helocBalance: number;
  primaryMortgage: number;
  lastUpdated: string;
  history: EquityPoint[];
};

function asNumber(value: unknown): number | null {
  if (value == null || value === '') return null;
  const parsed = parseFloat(String(value));
  return Number.isFinite(parsed) ? parsed : null;
}

function payoffMonths(balance: number, annualPct: number, payment: number): number | null {
  if (!(balance > 0) || !(payment > 0)) return null;
  const monthlyRate = annualPct / 100 / 12;
  if (!(monthlyRate > 0)) return Math.ceil(balance / payment);
  if (payment <= balance * monthlyRate) return null;
  const months = Math.log(payment / (payment - monthlyRate * balance)) / Math.log(1 + monthlyRate);
  return Number.isFinite(months) && months > 0 ? Math.ceil(months) : null;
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
        setError(typeof json?.error === 'string' ? json.error : 'Could not load home numbers');
        return;
      }
      const homeValue = asNumber(json?.homeValue);
      const helocBalance = asNumber(json?.helocBalance);
      const primaryMortgage = asNumber(json?.primaryMortgage);
      if (homeValue === null || helocBalance === null || primaryMortgage === null) {
        setData(null);
        setError('Home value, mortgage, or HELOC is missing');
        return;
      }
      const history = Array.isArray(json?.equityHistory) ? json.equityHistory : [];
      setError('');
      setData({
        homeValue,
        helocBalance,
        primaryMortgage,
        lastUpdated: typeof json?.lastUpdated === 'string' ? json.lastUpdated : '',
        history,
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

  const extra = Math.max(parseFloat(extraPayment) || 0, 0);
  const rate = parseFloat(helocRate);
  const rateOk = Number.isFinite(rate) ? rate : 0;
  const projection = useMemo(() => {
    if (!data) return null;
    return payoffMonths(data.helocBalance, rateOk, extra);
  }, [data, rateOk, extra]);

  const payoffDate = projection != null ? formatEasternMonthDay(addCalendarMonths(easternToday(), projection)) : '';
  const applied = data ? Math.min(extra, Math.max(data.helocBalance, 0)) : 0;
  const monthlyInterestSaved = data && data.helocBalance > 0 ? applied * (rateOk / 100) / 12 : 0;
  const yearlyInterestSaved = monthlyInterestSaved * 12;

  const equityPoints = (data?.history || [])
    .map((point) => ({
      date: String(point?.date || '').slice(0, 10),
      value: parseFloat(String(point?.equity ?? '')),
    }))
    .filter((point) => /^\d{4}-\d{2}-\d{2}$/.test(point.date) && Number.isFinite(point.value));

  const homeValue = data?.homeValue ?? 0;
  const mortgage = data?.primaryMortgage ?? 0;
  const heloc = data?.helocBalance ?? 0;
  const equity = homeValue - mortgage - heloc;
  const availableAt80 = Math.max(0, homeValue * 0.8 - mortgage - heloc);
  const ltv = homeValue > 0 ? ((mortgage + heloc) / homeValue) * 100 : null;

  return (
    <div className="min-h-screen bg-black pb-24 text-white">
      <div className="sticky top-0 z-40 border-b border-hairline bg-black page-top px-4 pb-3">
        <h1 className="t-title text-white">Equity Optimizer</h1>
        <p className="t-caption text-muted">
          {data?.lastUpdated ? `As of ${formatEasternMonthDay(data.lastUpdated)}` : 'Home value and loans'}
        </p>
      </div>
      <PullToRefresh onRefresh={async () => { await getMetrics(true); }}>
        <div className="page-enter mx-auto max-w-md space-y-4 px-4 pt-4">
          {loading ? (
            <div className="space-y-3">
              <Skeleton className="h-40 w-full rounded-2xl" />
              <Skeleton className="h-28 w-full rounded-2xl" />
              <Skeleton className="h-36 w-full rounded-2xl" />
            </div>
          ) : error || !data ? (
            <Card>
              <EmptyState icon={Home} sentence={error || 'Home numbers are missing.'} />
            </Card>
          ) : (
            <>
              <Card hero className="p-4">
                <p className="t-label text-muted">Equity</p>
                <p className="t-num-hero mt-2 text-white">
                  <CountUp value={equity} format={money} />
                </p>
                <p className="t-micro mt-1 text-muted">Home value minus mortgage minus HELOC</p>
                <div className="mt-4 border-t border-hairline pt-3">
                  <p className="t-label text-muted">Available at 80%</p>
                  <p className="mt-1 font-mono text-lg font-bold text-amber">{money(availableAt80)}</p>
                </div>
                <div className="mt-4 grid grid-cols-3 gap-2">
                  <div>
                    <p className="t-micro text-muted">Home</p>
                    <p className="font-mono text-[13px] text-white">{money(homeValue)}</p>
                  </div>
                  <div>
                    <p className="t-micro text-muted">Mortgage</p>
                    <p className="font-mono text-[13px] text-debt">{money(mortgage)}</p>
                  </div>
                  <div>
                    <p className="t-micro text-muted">HELOC</p>
                    <p className="font-mono text-[13px] text-debt">{money(heloc)}</p>
                  </div>
                </div>
              </Card>

              <Card className="p-4">
                <p className="t-label mb-3 text-muted">Home value split</p>
                <Bars
                  groups={[{
                    label: 'Now',
                    bars: [
                      { value: homeValue, color: 'var(--amber)' },
                      { value: mortgage, color: 'var(--red)' },
                      { value: heloc, color: 'rgba(239,68,68,0.55)' },
                    ],
                  }]}
                  formatValue={money}
                />
                <div className="mt-3 h-3 overflow-hidden rounded-full bg-white/5 flex">
                  <div className="h-full bg-amber" style={{ width: `${homeValue > 0 ? (Math.max(equity, 0) / homeValue) * 100 : 0}%` }} />
                  <div className="h-full bg-debt" style={{ width: `${homeValue > 0 ? (mortgage / homeValue) * 100 : 0}%` }} />
                  <div className="h-full bg-debt/60" style={{ width: `${homeValue > 0 ? (heloc / homeValue) * 100 : 0}%` }} />
                </div>
                <div className="mt-2 flex justify-between t-micro text-muted">
                  <span>Equity</span>
                  <span>Mortgage</span>
                  <span>HELOC</span>
                </div>
              </Card>

              <Card className="p-4">
                <p className="t-label mb-2 text-muted">Equity over time</p>
                {equityPoints.length === 0 ? (
                  <EmptyState icon={Home} sentence="No equity history in the daily balances yet." />
                ) : (
                  <Chart points={equityPoints} formatValue={money} ariaLabel="Equity over time" />
                )}
              </Card>

              <Card className="p-4">
                <Gauge
                  value={ltv}
                  label="Loan to value"
                  caption={ltv == null ? 'Home value is missing' : 'Mortgage plus HELOC, divided by home value'}
                  color={ltv != null && ltv > 80 ? 'var(--red)' : 'var(--amber)'}
                />
              </Card>

              <div className="grid grid-cols-1 gap-3">
                <Card className="space-y-4 p-4">
                  <p className="t-label text-muted">Interest shield</p>
                  <div>
                    <label className="t-caption mb-1 block text-secondary">HELOC rate (%)</label>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      value={helocRate}
                      onChange={(event) => setHelocRate(event.target.value)}
                      className="w-full rounded-lg border border-hairline bg-black p-2 font-mono text-white focus:border-amber focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="t-caption mb-1 block text-secondary">Extra payment ($)</label>
                    <input
                      type="number"
                      inputMode="decimal"
                      value={extraPayment}
                      onChange={(event) => setExtraPayment(event.target.value)}
                      className="w-full rounded-lg border border-hairline bg-black p-2 font-mono text-white focus:border-amber focus:outline-none"
                    />
                  </div>
                  <div className="space-y-2 rounded-xl border border-hairline bg-black/40 p-3">
                    <div className="flex items-center justify-between gap-3">
                      <span className="t-caption text-secondary">Each month</span>
                      <span className="font-mono text-[15px] text-money">{money(monthlyInterestSaved)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="t-caption text-secondary">Each year</span>
                      <span className="font-mono text-[15px] text-money">{money(yearlyInterestSaved)}</span>
                    </div>
                  </div>
                </Card>

                <Card className="p-4">
                  <p className="t-label text-muted">HELOC payoff</p>
                  {heloc <= 0 ? (
                    <p className="t-body-sm mt-3 text-secondary">The HELOC balance is already zero.</p>
                  ) : projection == null ? (
                    <p className="t-body-sm mt-3 text-secondary">This extra payment does not cover monthly interest, so there is no payoff date.</p>
                  ) : (
                    <>
                      <p className="t-num-card mt-2 text-white">{payoffDate}</p>
                      <p className="t-micro mt-1 text-muted">{projection} months at this extra payment</p>
                    </>
                  )}
                </Card>
              </div>
            </>
          )}
        </div>
      </PullToRefresh>
    </div>
  );
}
