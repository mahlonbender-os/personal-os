'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Receipt } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Bars, Chart, CHART_RANGES, Donut, Ring } from '@/components/ui/Chart';
import { CountUp } from '@/components/ui/CountUp';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { freshFetch } from '@/lib/freshFetch';
import { easternToday, formatEasternMonthDay } from '@/lib/dates';
import { money } from '@/lib/money';

const CACHE_KEY = 'finance_overview_v14';

type Flow = { income: number; expenses: number; net: number; savingsRate: number | null };
type Worth = { netWorth: number; totalAssets: number; totalLiabilities: number; mahlonNetWorth: number; asOf?: string };
type Point = { date: string; net_worth: number; mahlon_net_worth?: number };
type Bill = { id: string; name: string; amount: number; due_date: string | null; amount_type?: string; auto_amount?: boolean; card_balance?: boolean; balance_as_of?: string | null };
type Tx = { id: string; merchant: string; amount: number; category?: string; date: string; type?: string };
type Slice = { label: string; value: number };
type Month = { month: string; income: number; expenses: number; savingsRate?: number | null };
type Goal = { id: string; name: string; target_amount: unknown; current_amount: unknown; is_complete?: boolean };

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function readCache() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.cf != null && (!finite(parsed.cf.income) || !finite(parsed.cf.expenses) || !finite(parsed.cf.net))) return null;
    if (parsed.nw != null && (!finite(parsed.nw.netWorth) || !finite(parsed.nw.totalAssets) || !finite(parsed.nw.totalLiabilities))) return null;
    if (!Array.isArray(parsed.tx) || !Array.isArray(parsed.bl) || !Array.isArray(parsed.trend) || !Array.isArray(parsed.nwHistory) || !Array.isArray(parsed.categories)) return null;
    if (parsed.historySource !== 'daily' && parsed.historySource !== 'balances') return null;
    return parsed as {
      cf: Flow | null;
      nw: Worth | null;
      tx: Tx[];
      bl: Bill[];
      trend: Month[];
      nwHistory: Point[];
      historySource: 'daily' | 'balances';
      categories: Slice[];
      goals: Goal[];
    };
  } catch {
    return null;
  }
}

function duePhrase(due: string) {
  const today = easternToday();
  const [y, m, d] = today.split('-').map(Number);
  const [yy, mm, dd] = due.slice(0, 10).split('-').map(Number);
  const days = Math.round((Date.UTC(yy, mm - 1, dd) - Date.UTC(y, m - 1, d)) / 86400000);
  if (days < 0) return 'Overdue';
  if (days === 0) return 'Due today';
  if (days === 1) return 'Due tomorrow';
  return `Due in ${days} days`;
}

function overdue(due: string) {
  return due.slice(0, 10) < easternToday();
}

function txTone(tx: Tx) {
  const type = (tx.type || '').toLowerCase();
  if (type.includes('transfer') || tx.category === 'Transfer') return 'text-transfer';
  const amount = parseFloat(String(tx.amount));
  if (amount > 0 || tx.category === 'Income') return 'text-money';
  if (amount < 0) return 'text-debt';
  return 'text-transfer';
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export default function FinanceOverview({
  onRefresh,
  onRefreshDone,
  onNavigate,
}: {
  onRefresh: number;
  onRefreshDone: (epoch: number) => void;
  onNavigate: (tab: string) => void;
}) {
  const [cashFlow, setCashFlow] = useState<Flow | null>(null);
  const [netWorth, setNetWorth] = useState<Worth | null>(null);
  const [history, setHistory] = useState<Point[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [transactions, setTransactions] = useState<Tx[]>([]);
  const [trend, setTrend] = useState<Month[]>([]);
  const [categories, setCategories] = useState<Slice[]>([]);
  const [merchants, setMerchants] = useState<{ merchant: string; total: number }[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [historySource, setHistorySource] = useState<'daily' | 'balances'>('balances');
  const [showMahlon, setShowMahlon] = useState(true);
  const [range, setRange] = useState('1Y');
  const [loading, setLoading] = useState(true);
  const generation = useRef(0);
  const doneRef = useRef(onRefreshDone);
  doneRef.current = onRefreshDone;

  const load = useCallback(async (fresh: boolean, stillCurrent: () => boolean) => {
    try { localStorage.removeItem('finance_overview_v13'); } catch { /* ignore */ }
    if (!fresh) {
      const cached = readCache();
      if (cached) {
        setCashFlow(cached.cf);
        setNetWorth(cached.nw);
        setHistory(cached.nwHistory);
        setBills(cached.bl);
        setTransactions(cached.tx);
        setTrend(cached.trend);
        setCategories(cached.categories);
        setGoals(Array.isArray(cached.goals) ? cached.goals : []);
        setHistorySource(cached.historySource);
        setLoading(false);
      } else {
        try { localStorage.removeItem(CACHE_KEY); } catch { /* ignore */ }
      }
    }
    try {
      const [cfRes, nwRes, txRes, blRes, goalsRes, trendRes, budgetRes, merchantRes] = await Promise.all([
        freshFetch('/api/finance/cash-flow', { fresh }),
        freshFetch('/api/finance/net-worth', { fresh }),
        freshFetch('/api/finance/transactions?limit=5', { fresh }),
        freshFetch('/api/finance/bills', { fresh }),
        freshFetch('/api/finance/savings', { fresh }),
        freshFetch('/api/finance/cashflow-trend', { fresh }),
        freshFetch('/api/finance/budget', { fresh }),
        freshFetch('/api/finance/merchants', { fresh }),
      ]);
      const [cfData, nwData, txData, blData, goalsData, trendData, budgetData, merchantData] = await Promise.all([
        cfRes.json(), nwRes.json(), txRes.json(), blRes.json(), goalsRes.json(), trendRes.json(), budgetRes.json(), merchantRes.json(),
      ]);
      if (!stillCurrent()) return;
      const ym = easternToday().slice(0, 7);
      const months = Array.isArray(cfData?.months) ? cfData.months : [];
      const cur = months.find((month: { rawHeader?: string }) => month?.rawHeader === ym);
      const cf: Flow | null = cur ? {
        income: parseFloat(String(cur.income)),
        expenses: parseFloat(String((cur.essentials || 0) + (cur.discretionary || 0))),
        net: parseFloat(String(cur.net)),
        savingsRate: cur.savingsRate == null ? null : parseFloat(String(cur.savingsRate)),
      } : null;
      const nw: Worth | null = nwData && Number.isFinite(parseFloat(String(nwData.netWorth))) ? {
        netWorth: parseFloat(String(nwData.netWorth)),
        totalAssets: parseFloat(String(nwData.totalAssets)),
        totalLiabilities: parseFloat(String(nwData.totalLiabilities)),
        mahlonNetWorth: parseFloat(String(nwData.mahlonNetWorth)),
        asOf: nwData.asOf,
      } : null;
      const nwHistory = Array.isArray(nwData?.history) ? nwData.history : [];
      const historySource = nwData?.historySource === 'daily' ? 'daily' : 'balances';
      const tx = Array.isArray(txData?.transactions) ? txData.transactions : [];
      const bl = Array.isArray(blData?.bills) ? blData.bills : [];
      const trendMonths = Array.isArray(trendData?.months) ? trendData.months : [];
      const items = Array.isArray(budgetData?.items) ? budgetData.items : [];
      const slices: Slice[] = items
        .filter((item: { section?: string; actual?: unknown }) => item?.section !== 'income')
        .map((item: { category?: string; actual?: unknown }) => ({
          label: String(item?.category || 'Other'),
          value: Math.abs(parseFloat(String(item?.actual ?? '')) || 0),
        }))
        .filter((slice: Slice) => slice.value > 0);
      const goalRows = Array.isArray(goalsData?.goals) ? goalsData.goals : [];
      if (cf && [cf.income, cf.expenses, cf.net].every(Number.isFinite)) setCashFlow(cf);
      if (nw) setNetWorth(nw);
      setHistory(nwHistory);
      setHistorySource(historySource);
      setTransactions(tx);
      setBills(bl);
      setTrend(trendMonths);
      setCategories(slices);
      setGoals(goalRows);
      setMerchants(Array.isArray(merchantData?.merchants) ? merchantData.merchants : []);
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify({
          cf, nw, tx, bl, trend: trendMonths, nwHistory, historySource, categories: slices, goals: goalRows,
        }));
      } catch { /* ignore */ }
    } finally {
      if (stillCurrent()) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const id = ++generation.current;
    const fresh = onRefresh > 0;
    const stillCurrent = () => generation.current === id;
    load(fresh, stillCurrent).catch(() => {}).finally(() => {
      if (stillCurrent() && fresh) doneRef.current(onRefresh);
    });
  }, [load, onRefresh]);

  const points = history
    .map((point) => ({ date: String(point?.date || '').slice(0, 10), value: parseFloat(String(point?.net_worth ?? '')) }))
    .filter((point) => /^\d{4}-\d{2}-\d{2}$/.test(point.date) && Number.isFinite(point.value));
  const mahlonPoints = history
    .map((point) => ({ date: String(point?.date || '').slice(0, 10), value: parseFloat(String(point?.mahlon_net_worth ?? '')) }))
    .filter((point) => /^\d{4}-\d{2}-\d{2}$/.test(point.date) && Number.isFinite(point.value));

  const timeline = [...bills]
    .filter((bill) => bill?.due_date)
    .sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)));

  const groups = trend.slice(-6).map((month) => ({
    label: MONTHS[(Number(String(month.month).slice(5, 7)) || 1) - 1] || month.month,
    bars: [
      { value: parseFloat(String(month.income)) || 0, color: 'var(--green)' },
      { value: parseFloat(String(month.expenses)) || 0, color: 'var(--red)' },
    ],
  }));

  if (loading && !netWorth && points.length === 0) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-64 w-full rounded-2xl" />
        <Skeleton className="h-40 w-full rounded-2xl" />
        <Skeleton className="h-36 w-full rounded-2xl" />
      </div>
    );
  }

  return (
    <div className="page-enter space-y-4">
      <Card hero className="p-4" onClick={() => onNavigate('networth')}>
        <p className="t-label text-muted">Net worth</p>
        <p className="t-num-hero mt-2 text-white">
          {netWorth ? <CountUp value={netWorth.netWorth} format={money} /> : '—'}
        </p>
        {netWorth?.asOf ? <p className="t-micro mt-1 text-muted">As of {netWorth.asOf}</p> : null}
        {netWorth && Number.isFinite(netWorth.mahlonNetWorth) ? (
          <div className="mt-3 border-t border-hairline pt-3">
            <p className="t-label text-transfer">Mahlon only</p>
            <p className="mt-0.5 font-mono text-lg font-bold text-money">{money(netWorth.mahlonNetWorth)}</p>
            <p className="t-micro mt-1 text-muted">
              {historySource === 'daily' ? 'From the latest daily snapshot' : 'From the balances sheet'}
            </p>
          </div>
        ) : null}
        {netWorth ? (
          <div className="mt-3 flex gap-4 font-mono text-[13px]">
            <span className="text-money">Assets {money(netWorth.totalAssets)}</span>
            <span className="text-debt">Liabilities {money(netWorth.totalLiabilities)}</span>
          </div>
        ) : null}
        <div className="mt-4" onClick={(event) => event.stopPropagation()}>
          <Chart
            points={points}
            overlay={showMahlon && mahlonPoints.length ? { points: mahlonPoints, color: 'var(--green)' } : undefined}
            formatValue={money}
            ranges={CHART_RANGES.map((item) => ({ ...item }))}
            range={range}
            onRange={setRange}
            ariaLabel="Net worth"
          />
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="t-micro flex items-center gap-1.5 text-muted">
              <span className="h-2 w-2 rounded-full bg-amber" />
              Sheet net worth
            </span>
            {mahlonPoints.length ? (
              <button
                type="button"
                onClick={() => setShowMahlon((on) => !on)}
                className={`t-micro flex items-center gap-1.5 ${showMahlon ? 'text-money' : 'text-muted'}`}
              >
                <span className={`h-2 w-2 rounded-full ${showMahlon ? 'bg-money' : 'bg-white/20'}`} />
                Mahlon only
              </button>
            ) : null}
          </div>
        </div>
      </Card>

      <Card className="p-4">
        <p className="t-label mb-3 text-muted">Cash flow</p>
        <div className="grid grid-cols-[1fr_auto] items-center gap-3">
          <Bars groups={groups} formatValue={money} />
          <Ring
            value={cashFlow?.savingsRate ?? null}
            label="Saved"
            caption={cashFlow?.savingsRate == null ? 'No rate this month' : 'Savings rate'}
            color={cashFlow?.savingsRate != null && cashFlow.savingsRate < 0 ? 'var(--red)' : 'var(--green)'}
          />
        </div>
        {cashFlow ? (
          <div className="mt-3 grid grid-cols-2 gap-2 border-t border-hairline pt-3">
            <div>
              <p className="t-micro text-muted">Income</p>
              <p className="font-mono text-[15px] text-money">{money(cashFlow.income)}</p>
            </div>
            <div>
              <p className="t-micro text-muted">Spending</p>
              <p className="font-mono text-[15px] text-debt">{money(cashFlow.expenses)}</p>
            </div>
          </div>
        ) : null}
      </Card>

      <Card className="overflow-hidden" onClick={() => onNavigate('bills')}>
        <div className="px-4 py-3">
          <p className="t-label text-muted">Bills</p>
        </div>
        {timeline.length === 0 ? (
          <EmptyState icon={Receipt} sentence="No bills on the calendar." />
        ) : (
          timeline.slice(0, 6).map((bill, index) => {
            const due = String(bill.due_date);
            const late = overdue(due);
            return (
              <div key={bill.id || index} className="list-in flex items-center justify-between gap-3 border-t border-hairline px-4 py-3" style={{ animationDelay: `${index * 35}ms` }}>
                <div className="min-w-0">
                  <p className="t-body-sm truncate text-white">{bill.name}</p>
                  <p className={`t-micro ${late ? 'text-debt' : 'text-muted'}`}>{duePhrase(due)} · {formatEasternMonthDay(due)}</p>
                </div>
                <div className="max-w-[50%] shrink-0 text-right">
                  <p className={`font-mono text-[15px] ${late ? 'text-debt' : 'text-secondary'}`}>{money(bill.amount)}</p>
                  {bill.card_balance ? (
                    <p className="t-micro text-muted break-words">{bill.balance_as_of ? `as of ${bill.balance_as_of}` : 'balance'}</p>
                  ) : null}
                </div>
              </div>
            );
          })
        )}
      </Card>

      <Card className="p-4">
        <p className="t-label mb-3 text-muted">Spending</p>
        <Donut slices={categories} formatValue={money} />
      </Card>

      <Card className="overflow-hidden">
        <div className="px-4 py-3">
          <p className="t-label text-muted">Merchants</p>
        </div>
        {merchants.length === 0 ? (
          <EmptyState icon={Receipt} sentence="No merchant totals for this month." />
        ) : merchants.slice(0, 8).map((merchant, index) => (
          <div key={merchant.merchant} className="flex items-center gap-3 border-t border-hairline px-4 py-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-3 font-mono text-[13px] text-amber">
              {(merchant.merchant || '?').trim().charAt(0).toUpperCase()}
            </div>
            <p className="t-body-sm min-w-0 flex-1 truncate text-white">{merchant.merchant}</p>
            <p className="shrink-0 font-mono text-[15px] text-secondary">{money(merchant.total)}</p>
          </div>
        ))}
      </Card>

      {goals.length > 0 ? (
        <Card className="p-4">
          <p className="t-label mb-3 text-muted">Savings goals</p>
          <div className="space-y-3">
            {goals.map((goal) => {
              const target = parseFloat(String(goal.target_amount));
              const current = parseFloat(String(goal.current_amount));
              const pct = target > 0 ? Math.min(100, (current / target) * 100) : 0;
              return (
                <div key={goal.id}>
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="t-body-sm text-white">{goal.name}</p>
                    <p className="font-mono text-[13px] text-secondary">{money(current)} / {money(target)}</p>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/5">
                    <div className="h-full rounded-full bg-amber" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      ) : null}

      <Card className="overflow-hidden" onClick={() => onNavigate('transactions')}>
        <div className="px-4 py-3">
          <p className="t-label text-muted">Recent</p>
        </div>
        {transactions.length === 0 ? (
          <EmptyState icon={Receipt} sentence="No recent transactions." />
        ) : transactions.map((tx) => (
          <div key={tx.id} className="flex items-center justify-between gap-3 border-t border-hairline px-4 py-3">
            <div className="min-w-0">
              <p className="t-body-sm truncate text-white">{tx.merchant}</p>
              <p className="t-micro text-muted">{tx.category || 'Transfer'} · {formatEasternMonthDay(tx.date)}</p>
            </div>
            <p className={`shrink-0 font-mono text-[15px] ${txTone(tx)}`}>{money(tx.amount)}</p>
          </div>
        ))}
      </Card>
    </div>
  );
}
