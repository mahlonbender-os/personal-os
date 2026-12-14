'use client';

import { useState, useEffect, useCallback, useRef, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { Repeat, Search } from 'lucide-react';
import { ICON_STROKE } from '@/components/ui/icons';
import PullToRefresh from '@/components/PullToRefresh';
import Modal from '@/components/Modal';
import { FormError, FormSection } from '@/components/form/FormSection';
import { FormRow } from '@/components/form/FormRow';
import HELOCInterestShield from '@/components/finance/HELOCInterestShield';
import { NetWorthTrend } from '@/components/finance/NetWorthTrend';
import FinanceOverview from '@/components/finance/FinanceOverview';
import { Card as UiCard } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { SignInAgainCard, savedStamp } from '@/components/finance/SignInAgainCard';
import { clearStoragePrefix, freshFetch } from '@/lib/freshFetch';
import { formatEasternMonthDay, formatLongDate } from '@/lib/dates';
import { readLastGood, readNewestLastGood, responseGate, writeLastGood, type GateCode } from '@/lib/lastGood';

// ─── Types ────────────────────────────────────────────────────────────────────

interface Transaction {
  id: string;
  date: string;
  merchant: string;
  account: string;
  amount: number;
  category: string;
  month: string;
  owner?: string;
  type?: string;
  status?: string;
  source?: string;
}

interface Bill {
  id: string;
  name: string;
  category: string;
  amount: number;
  due_day: number | null;
  due_date: string | null;
  payment_account: string;
  status: string;
  amount_type?: string;
  owner?: string;
  notes?: string;
  autopay?: boolean;
  fund_from_heloc?: boolean;
  statement_due?: string | null;
  auto_amount?: boolean;
  auto_updated?: string;
  current_balance?: number | null;
  balance_as_of?: string | null;
  card_balance?: boolean;
}

interface NetWorthAccount {
  name: string;
  value: number;
  type: 'asset' | 'liability';
  limit?: number;
}

interface BudgetItem {
  category: string;
  section: 'income' | 'essentials' | 'discretionary';
  budget: number;
  actual: number;
  remaining: number;
  over: number;
  percent: number;
}

interface CashFlowMonth {
  month: string;
  rawHeader: string;
  income: number;
  essentials: number;
  discretionary: number;
  net: number;
}

interface NetWorthSnapshot {
  date: string;
  net_worth: number;
  assets: number;
  liabilities: number;
  mahlon_net_worth?: number;
}

interface CreditScore {
  id: string;
  score: number;
  score_date: string;
  bureau: string;
  source: string;
  notes: string;
}

interface CreditHeadline {
  score: number;
  score_date: string;
  bureau: string;
  model: string;
  source: string;
  stale: boolean;
  origin: 'sheet';
}

interface HelocTransaction {
  id: string;
  transaction_date: string;
  transaction_type: 'payment' | 'draw';
  amount: number;
  running_balance: number;
  description: string;
  owner?: string;
  pending?: boolean;
}

interface Subscription {
  id: string;
  name: string;
  amount: number;
  billing_cycle: string;
  next_charge_date: string | null;
  category: string;
  is_active: boolean;
  notes: string;
  payment_account?: string;
  autopay?: boolean;
}

interface SavingsGoal {
  id: string;
  name: string;
  target_amount: number;
  current_amount: number;
  target_date: string | null;
  notes: string | null;
  is_complete: boolean;
}

type Tab = 'overview' | 'budget' | 'transactions' | 'bills' | 'networth' | 'credit' | 'heloc' | 'subscriptions';

// ─── Constants ────────────────────────────────────────────────────────────────

const CACHE_VERSION = 'v13';

const CATEGORY_COLORS: Record<string, string> = {
  'Knox 🐾': '#f59e0b',
  Housing: '#6366f1',
  'Dining Out': 'var(--red)',
  Transportation: '#3b82f6',
  Groceries: 'var(--green)',
  Electric: '#eab308',
  Internet: '#8b5cf6',
  Phone: '#06b6d4',
  Gym: '#f97316',
  'Student Loan': '#64748b',
  'UGI Gas': '#f59e0b',
  Water: '#0ea5e9',
  'Car Insurance': '#84cc16',
  Subscriptions: '#a855f7',
  Personal: '#ec4899',
  Entertainment: '#14b8a6',
  Income: 'var(--green)',
  Bree: '#f43f5e',
  HSA: '#06b6d4',
  'Roth IRA': '#8b5cf6',
  '401K': '#6366f1',
  'Other Exp.': '#94a3b8',
  'Other Inc.': '#34d399',
  Transfer: '#94a3b8',
};

const INCOME_CATEGORIES = ['Income', 'Bonus', 'Other Inc.'];

const CATEGORIES_LIST = [
  'Income', 'Dining', 'Entertainment', 'Clothing', 'Personal Care', 'Hobbies & Tech',
  'Transportation', 'Groceries', 'Knox', 'Housing', 'Utilities', 'Insurance',
  'Subscriptions', 'Health/Gym', 'Debt Interest', 'Travel', 'Gifts', 'Home',
  'Shopping', 'Alcohol', 'Other', 'Transfer',
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function catColor(cat: string) { return CATEGORY_COLORS[cat] || '#94a3b8'; }

function fmt(n: number) {
  const value = Number(n);
  if (!Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(value));
}

function fmtDate(s: string) {
  if (!s) return '';
  return new Date(s + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function billAmountLabel(bill: { amount?: number | null; amount_type?: string | null; auto_amount?: boolean; card_balance?: boolean }): string {
  const type = String(bill.amount_type || '').toLowerCase();
  const amount = typeof bill.amount === 'number' ? bill.amount : Number(bill.amount);
  if (bill.card_balance && Number.isFinite(amount)) return fmt(amount);
  if (bill.auto_amount && amount > 0) return fmt(amount);
  if (type.startsWith('var') || !amount) return type === 'payroll' ? 'Payroll' : 'Varies';
  return fmt(amount);
}

function easternDay(offset = 0): string {
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/New_York' });
  const [y, m, d] = today.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + offset));
  return `${utc.getUTCFullYear()}-${String(utc.getUTCMonth() + 1).padStart(2, '0')}-${String(utc.getUTCDate()).padStart(2, '0')}`;
}

function dueWithinDays(due: string | null | undefined, days: number): boolean {
  if (!due) return false;
  const today = easternDay(0);
  return due >= today && due <= easternDay(days);
}

function monthLabel(key: string) {
  if (!key) return '';
  if (!key.includes('-')) return key;
  const [y, m] = key.split('-');
  return new Date(parseInt(y), parseInt(m) - 1, 1).toLocaleString('default', { month: 'long', year: 'numeric' });
}

function monthlyEquiv(amount: number, cycle: string): number {
  switch (cycle) {
    case 'annual': return amount / 12;
    case 'quarterly': return amount / 3;
    case 'weekly': return (amount * 52) / 12;
    default: return amount;
  }
}

function cycleLabel(cycle: string): string {
  switch (cycle) {
    case 'annual': return 'Annual';
    case 'quarterly': return 'Quarterly';
    case 'weekly': return 'Weekly';
    default: return 'Monthly';
  }
}

function txColor(tx: { category?: string; amount?: number; type?: string }): string {
  const type = (tx.type || '').trim().toLowerCase();
  const category = tx.category || '';
  if (type.includes('transfer') || category === 'Transfer') return 'text-transfer';
  // The sheet keeps the sign: income is positive, spending is negative.
  // A positive amount is not enough to call a row income, so expenses stay red either way.
  if (type === 'income' || INCOME_CATEGORIES.includes(category)) return 'text-money';
  return 'text-debt';
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isBillRecord(bill: unknown): bill is Bill {
  if (!bill || typeof bill !== 'object') return false;
  const row = bill as Bill;
  const amount = parseFloat(String(row.amount));
  return typeof row.id === 'string' && typeof row.name === 'string' && Number.isFinite(amount) && typeof row.autopay === 'boolean';
}

function isBillsPayload(data: unknown): data is { bills: Bill[]; breeBills: Bill[] } {
  if (!data || typeof data !== 'object') return false;
  const row = data as { bills?: unknown; breeBills?: unknown };
  return Array.isArray(row.bills) && row.bills.every(isBillRecord) && Array.isArray(row.breeBills) && row.breeBills.every(isBillRecord);
}

type BudgetPayload = {
  month: string;
  currentMonth: string;
  availableMonths: string[];
  items: BudgetItem[];
  totalIncomeBudget: number;
  totalIncomeActual: number;
  totalExpenseBudget: number;
  totalExpenseActual: number;
  projectedCashFlow: number;
  actualCashFlow: number;
  savingsRate: number | null;
  breeSpending: number;
};

function isBudgetPayload(data: unknown): data is BudgetPayload {
  if (!data || typeof data !== 'object') return false;
  const row = data as BudgetPayload;
  if (typeof row.month !== 'string' || typeof row.currentMonth !== 'string' || !Array.isArray(row.availableMonths) || !Array.isArray(row.items)) return false;
  if (!row.availableMonths.every((month) => typeof month === 'string')) return false;
  if (!row.items.every((item) => item && typeof item.category === 'string' && typeof item.section === 'string' && isFiniteNumber(item.budget) && isFiniteNumber(item.actual))) return false;
  const totals = [row.totalIncomeBudget, row.totalIncomeActual, row.totalExpenseBudget, row.totalExpenseActual, row.projectedCashFlow, row.actualCashFlow, row.breeSpending];
  return totals.every(isFiniteNumber) && (row.savingsRate == null || isFiniteNumber(row.savingsRate));
}

function isSubsPayload(data: unknown): data is { subscriptions: Subscription[] } {
  if (!data || typeof data !== 'object') return false;
  const rows = (data as { subscriptions?: unknown }).subscriptions;
  if (!Array.isArray(rows)) return false;
  return rows.every((sub) => {
    if (!sub || typeof sub !== 'object') return false;
    const row = sub as Subscription;
    return typeof row.id === 'string' && typeof row.name === 'string' && Number.isFinite(parseFloat(String(row.amount))) && typeof row.autopay === 'boolean';
  });
}

function readBillsCache(): Bill[] | null {
  try {
    const raw = localStorage.getItem(`finance_bills_${CACHE_VERSION}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || !parsed.every(isBillRecord)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function ordinal(day: number): string {
  const n = Math.trunc(Math.abs(day));
  const mod100 = n % 100;
  const suffix = mod100 >= 11 && mod100 <= 13 ? 'th' : n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th';
  return `${n}${suffix}`;
}

function billSubtitle(bill: Bill): string {
  const account = bill.payment_account || bill.category || '';
  if (!bill.due_date && bill.due_day) {
    const due = `Due the ${ordinal(bill.due_day)}`;
    return account ? `${due} · ${account}` : due;
  }
  return account;
}

function clearFinanceCache() {
  clearStoragePrefix('finance_');
}

function useFinanceReload(
  onRefresh: number,
  onRefreshDone: ((epoch: number) => void) | undefined,
  load: (fresh: boolean, stillCurrent?: () => boolean) => Promise<void>,
) {
  const doneRef = useRef(onRefreshDone);
  doneRef.current = onRefreshDone;
  const generation = useRef(0);
  useEffect(() => {
    const id = ++generation.current;
    const fresh = onRefresh > 0;
    const stillCurrent = () => generation.current === id;
    load(fresh, stillCurrent).catch(() => { /* The tab already recorded the failure. */ }).finally(() => {
      if (stillCurrent() && fresh) doneRef.current?.(onRefresh);
    });
  }, [load, onRefresh]);
}

// ─── Shared UI ────────────────────────────────────────────────────────────────

function Spinner() {
  return (
    <div className="space-y-3">
      <Skeleton className="h-36 w-full rounded-2xl" />
      <Skeleton className="h-28 w-full rounded-2xl" />
      <Skeleton className="h-24 w-full rounded-2xl" />
    </div>
  );
}

function Card({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <UiCard className={className}>{children}</UiCard>;
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <p className="t-label mb-2 px-1 text-muted">{children}</p>;
}

function DeleteSheet({ onCancel, onConfirm, deleting, message }: { onCancel: () => void; onConfirm: () => void; deleting: boolean; message?: string }) {
  return (
    <Modal
      title="Delete this entry?"
      onClose={onCancel}
      align="sheet"
      footer={
        <div className="flex gap-3">
          <button type="button" onClick={onCancel} className="flex-1 py-3 rounded-xl bg-surface-3 text-white text-base font-semibold">Cancel</button>
          <button type="button" onClick={onConfirm} disabled={deleting} className="flex-1 py-3 rounded-xl bg-debt text-white text-base font-semibold disabled:opacity-40">
            {deleting ? 'Deleting…' : 'Delete'}
          </button>
        </div>
      }
    >
      <p className="text-center text-sm text-transfer">{message || 'This cannot be undone.'}</p>
    </Modal>
  );
}

// ─── Budget Tab ───────────────────────────────────────────────────────────────

function BudgetTab({ onRefresh, onRefreshDone }: { onRefresh: number; onRefreshDone: (epoch: number) => void }) {
  const [items, setItems] = useState<BudgetItem[]>([]);
  const [totalIncomeBudget, setTotalIncomeBudget] = useState(0);
  const [totalIncomeActual, setTotalIncomeActual] = useState(0);
  const [totalExpenseBudget, setTotalExpenseBudget] = useState(0);
  const [totalExpenseActual, setTotalExpenseActual] = useState(0);
  const [projectedCashFlow, setProjectedCashFlow] = useState(0);
  const [actualCashFlow, setActualCashFlow] = useState(0);
  const [savingsRate, setSavingsRate] = useState<number | null>(null);
  const [breeSpending, setBreeSpending] = useState(0);
  const [selectedMonth, setSelectedMonth] = useState('');
  const [currentMonth, setCurrentMonth] = useState('');
  const [availableMonths, setAvailableMonths] = useState<string[]>([]);
  const [historicalMonths, setHistoricalMonths] = useState<CashFlowMonth[]>([]);
  const [loading, setLoading] = useState(true);
  const [ready, setReady] = useState(false);
  const [gate, setGate] = useState<GateCode | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);

  const applyBudget = useCallback((data: BudgetPayload) => {
    setItems(data.items);
    setTotalIncomeBudget(data.totalIncomeBudget);
    setTotalIncomeActual(data.totalIncomeActual);
    setTotalExpenseBudget(data.totalExpenseBudget);
    setTotalExpenseActual(data.totalExpenseActual);
    setProjectedCashFlow(data.projectedCashFlow);
    setActualCashFlow(data.actualCashFlow);
    setSavingsRate(data.savingsRate == null ? null : data.savingsRate);
    setBreeSpending(data.breeSpending);
    setSelectedMonth(data.month);
    setCurrentMonth(data.currentMonth);
    setAvailableMonths(data.availableMonths);
    setReady(true);
  }, []);

  const load = useCallback(async (month?: string, fresh = false, stillCurrent: () => boolean = () => true) => {
    setLoading(true);
    const cacheKey = month ? `lastgood_budget_v1_${month}` : '';
    if (!fresh) {
      const warm = cacheKey ? readLastGood(cacheKey, isBudgetPayload) : readNewestLastGood('lastgood_budget_v1_', isBudgetPayload);
      if (warm && stillCurrent()) applyBudget(warm.data);
    }
    try {
      const url = month ? `/api/finance/budget?month=${month}` : '/api/finance/budget';
      const data = await freshFetch(url, { fresh }).then(r => r.json());
      if (!stillCurrent()) return;
      const code = responseGate(data);
      if (code || !isBudgetPayload(data)) {
        const fallback = readLastGood(`lastgood_budget_v1_${month || ''}`, isBudgetPayload)
          || readNewestLastGood('lastgood_budget_v1_', isBudgetPayload);
        if (fallback) {
          applyBudget(fallback.data);
          setSavedAt(fallback.savedAt);
        } else if (month) {
          setReady(false);
        }
        setGate(code ?? 'sheet_unavailable');
        return;
      }
      applyBudget(data);
      setGate(null);
      setSavedAt(null);
      writeLastGood(`lastgood_budget_v1_${data.month}`, data);
      try {
        const cfData = await freshFetch('/api/finance/cash-flow', { fresh }).then(r => r.json());
        if (!stillCurrent()) return;
        if (!responseGate(cfData) && Array.isArray(cfData.months)) {
          const targetMonthIndex = cfData.months.findIndex((m: CashFlowMonth) => m.rawHeader === (month || data.month));
          if (targetMonthIndex !== -1) {
            const sliceStart = Math.max(0, targetMonthIndex - 5);
            setHistoricalMonths(cfData.months.slice(sliceStart, targetMonthIndex + 1));
          } else {
            setHistoricalMonths(cfData.months.slice(-6));
          }
        }
      } catch { /* The budget numbers are already on screen. */ }
    } catch {
      if (!stillCurrent()) return;
      const fallback = readLastGood(`lastgood_budget_v1_${month || ''}`, isBudgetPayload)
        || readNewestLastGood('lastgood_budget_v1_', isBudgetPayload);
      if (fallback) {
        applyBudget(fallback.data);
        setSavedAt(fallback.savedAt);
      }
      setGate('sheet_unavailable');
    } finally { if (stillCurrent()) setLoading(false); }
  }, [applyBudget]);

  const reload = useCallback((fresh: boolean, stillCurrent?: () => boolean) => load(undefined, fresh, stillCurrent), [load]);
  useFinanceReload(onRefresh, onRefreshDone, reload);

  if (!ready) {
    if (gate) {
      return (
        <div className="space-y-3">
          <SignInAgainCard code={gate} />
        </div>
      );
    }
    return (
      <div className="space-y-4">
        <Card className="p-4 animate-pulse space-y-3">
          <div className="h-3 w-24 bg-surface-3 rounded" />
          <div className="grid grid-cols-2 gap-3">
            <div className="h-12 bg-surface-3 rounded" />
            <div className="h-12 bg-surface-3 rounded" />
          </div>
        </Card>
        <div className="flex justify-center py-6"><Spinner /></div>
      </div>
    );
  }

  const incomeItems = items.filter(i => i.section === 'income');
  const essentialItems = items.filter(i => i.section === 'essentials');
  const countedEssentials = essentialItems.filter(i => i.category !== 'Housing');
  const discretionaryItems = items.filter(i => i.section === 'discretionary');

  function CashFlowTrendChart() {
    if (historicalMonths.length < 2) return null;
    const maxVal = Math.max(...historicalMonths.map(m => Math.max(m.income, m.essentials + m.discretionary, 1)));
    return (
      <div>
        <SectionLabel>Historical Cash Flow</SectionLabel>
        <Card className="p-4 space-y-4">
          <div className="h-28 flex items-end justify-between gap-2 pt-2 px-1">
            {historicalMonths.map((m, i) => {
              const totalExp = m.essentials + m.discretionary;
              const incHeight = (m.income / maxVal) * 100;
              const expHeight = (totalExp / maxVal) * 100;
              const labelShort = m.month.split(' ')[0].substring(0, 3);
              return (
                <div key={i} className="flex-1 flex flex-col items-center h-full justify-end">
                  <div className="flex items-end justify-center gap-1.5 w-full h-full pb-1">
                    <div className="w-[7px] bg-money rounded-t-sm" style={{ height: `${Math.max(incHeight, 2)}%` }} />
                    <div className="w-[7px] bg-debt rounded-t-sm" style={{ height: `${Math.max(expHeight, 2)}%` }} />
                  </div>
                  <span className="text-[12px] text-muted font-semibold uppercase mt-1">{labelShort}</span>
                </div>
              );
            })}
          </div>
          <div className="flex items-center justify-center gap-4 text-[12px] border-t border-hairline pt-2 text-muted">
            <div className="flex items-center gap-1.5"><div className="w-2 h-2 rounded-full bg-money" /><span>Income</span></div>
            <div className="flex items-center gap-1.5"><div className="w-2 h-2 rounded-full bg-debt" /><span>Expenses</span></div>
          </div>
        </Card>
      </div>
    );
  }

  function BudgetSection({ title, rows, totalBudget, totalActual }: { title: string; rows: BudgetItem[]; totalBudget: number; totalActual: number }) {
    const isIncome = title === 'Income';
    const pct = totalBudget > 0 ? Math.min(Math.round((totalActual / totalBudget) * 100), 100) : 0;
    return (
      <div>
        <div className="flex items-baseline justify-between gap-3 mb-2 px-1">
          <p className="text-[12px] font-semibold text-muted uppercase tracking-widest shrink-0">{title}</p>
          {isIncome && totalBudget <= 0 ? (
            <p className="text-[12px] font-mono text-right text-money">{fmt(totalActual)}</p>
          ) : (
            <p className="text-[12px] text-muted font-mono text-right truncate">{fmt(totalActual)} / {fmt(totalBudget)}</p>
          )}
        </div>
        <Card className="overflow-hidden">
          {rows.map((item, idx) => (
            <div key={item.category} className={`px-4 py-3 ${idx !== rows.length - 1 ? 'border-b border-hairline' : ''}`}>
              <div className="flex items-center justify-between mb-1.5">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: catColor(item.category) }} />
                  <p className="text-sm font-medium text-secondary truncate">{item.category}</p>
                </div>
                <p className={`text-[12px] font-semibold font-mono shrink-0 ml-2 text-right leading-tight ${isIncome ? 'text-money' : 'text-secondary'}`}>
                  {fmt(item.actual)}
                  {(!isIncome || item.budget > 0) && (
                    <span className="block text-[11px] text-muted font-normal">of {fmt(item.budget)}</span>
                  )}
                </p>
              </div>
              {!(isIncome && item.budget <= 0) && (
                <div className="h-[3px] bg-surface-3 rounded-full overflow-hidden">
                  <div className={`h-full rounded-full transition-all ${isIncome ? 'bg-money' : item.percent >= 100 ? 'bg-debt' : item.percent >= 80 ? 'bg-[#f59e0b]' : ''}`}
                    style={{ width: `${Math.min(item.percent, 100)}%`, backgroundColor: (!isIncome && item.percent < 80) ? catColor(item.category) : undefined }} />
                </div>
              )}
              {!isIncome && item.over > 0 && <p className="text-[11px] text-debt mt-0.5">{fmt(item.over)} over</p>}
              {item.category === 'Housing' && (
                <p className="text-[11px] text-muted mt-0.5">Mortgage, not counted in totals (same as your sheet)</p>
              )}
            </div>
          ))}
          {!(isIncome && totalBudget <= 0) && (
            <div className="px-4 py-2 bg-surface-3 border-t border-hairline">
              <div className="h-[3px] bg-[#222] rounded-full overflow-hidden">
                <div className={`h-full rounded-full ${isIncome ? 'bg-money' : pct >= 100 ? 'bg-debt' : pct >= 80 ? 'bg-[#f59e0b]' : 'bg-amber'}`} style={{ width: `${Math.min(pct, 100)}%` }} />
              </div>
              <div className="flex justify-between mt-1">
                <p className="text-[11px] text-muted">{pct}% used</p>
                {!isIncome && (
                  <p className={`text-[11px] font-medium ${totalActual > totalBudget ? 'text-debt' : 'text-money'}`}>
                    {totalActual > totalBudget ? `${fmt(totalActual - totalBudget)} over` : `${fmt(totalBudget - totalActual)} left`}
                  </p>
                )}
              </div>
            </div>
          )}
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-4 animate-fadeIn">
      {gate ? (
        <div className="space-y-2">
          <SignInAgainCard code={gate} />
          {savedAt ? <p className="t-micro px-1 text-muted">{savedStamp(savedAt)}</p> : null}
        </div>
      ) : null}
      <Card className="p-4">
        <div className="flex items-center justify-between mb-3">
          <p className="text-[12px] font-semibold text-muted uppercase tracking-widest">
            {selectedMonth === currentMonth ? 'This Month' : monthLabel(selectedMonth)}
          </p>
          <select value={selectedMonth} onChange={e => load(e.target.value, true)} className="text-[11px] text-amber bg-transparent border-none outline-none cursor-pointer">
            {availableMonths.map(m => <option key={m} value={m}>{monthLabel(m)}</option>)}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="min-w-0">
            <p className="text-[11px] text-muted mb-0.5">Income</p>
            <p className="text-sm font-bold text-money font-mono leading-tight break-words">{fmt(totalIncomeActual)}</p>
            {totalIncomeBudget > 0 ? <p className="text-[11px] text-muted font-mono break-words">of {fmt(totalIncomeBudget)}</p> : null}
          </div>
          <div className="min-w-0">
            <p className="text-[11px] text-muted mb-0.5">Expenses</p>
            <p className="text-sm font-bold text-debt font-mono leading-tight break-words">{fmt(totalExpenseActual)}</p>
            <p className="text-[11px] text-muted font-mono break-words">of {fmt(totalExpenseBudget)}</p>
          </div>
          <div className="min-w-0 col-span-2">
            <p className="text-[11px] text-muted mb-0.5">Cash Flow</p>
            <p className={`text-sm font-bold font-mono leading-tight break-words ${actualCashFlow >= 0 ? 'text-money' : 'text-debt'}`}>{fmt(actualCashFlow)}</p>
            <p className="text-[11px] text-muted font-mono break-words">of {fmt(projectedCashFlow)}</p>
          </div>
        </div>
        {savingsRate != null && (
          <p className={`text-[11px] font-mono mt-3 ${savingsRate >= 0 ? 'text-money' : 'text-debt'}`}>
            Savings rate {savingsRate.toFixed(1)}%
          </p>
        )}
        {breeSpending > 0 && (
          <p className="text-[11px] text-transfer font-mono mt-1">Bree spending, excluded {fmt(breeSpending)}</p>
        )}
      </Card>
      {loading ? (
        <div className="flex justify-center py-8"><Spinner /></div>
      ) : (
        <>
          <CashFlowTrendChart />
          {incomeItems.length > 0 && <BudgetSection title="Income" rows={incomeItems} totalBudget={totalIncomeBudget} totalActual={totalIncomeActual} />}
          {essentialItems.length > 0 && <BudgetSection title="Essentials" rows={essentialItems} totalBudget={countedEssentials.reduce((s, i) => s + i.budget, 0)} totalActual={countedEssentials.reduce((s, i) => s + i.actual, 0)} />}
          {discretionaryItems.length > 0 && <BudgetSection title="Discretionary" rows={discretionaryItems} totalBudget={discretionaryItems.reduce((s, i) => s + i.budget, 0)} totalActual={discretionaryItems.reduce((s, i) => s + i.actual, 0)} />}
        </>
      )}
    </div>
  );
}

// ─── Transactions Tab ─────────────────────────────────────────────────────────

function TransactionsTab({ onRefresh, onRefreshDone, searchQuery, selectedCategory, onCategories }: { onRefresh: number; onRefreshDone: (epoch: number) => void; searchQuery: string; selectedCategory: string; onCategories: (categories: string[]) => void }) {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (fresh: boolean, stillCurrent: () => boolean = () => true) => {
    setLoading(true);
    try {
      const data = await freshFetch('/api/finance/transactions?limit=2000&owner=all', { fresh }).then(r => r.json());
      if (!stillCurrent()) return;
      setTransactions(data.transactions || []);
    } catch (e) { console.error('Failed to load transactions:', e); }
    finally { if (stillCurrent()) setLoading(false); }
  }, []);

  useFinanceReload(onRefresh, onRefreshDone, load);

  const mine = transactions.filter(tx => (tx.owner || '').toLowerCase() !== 'bree');
  const breeTx = transactions.filter(tx => (tx.owner || '').toLowerCase() === 'bree');
  const categories = ['All', ...Array.from(new Set(mine.map(t => t.category))).sort()];
  const categoryKey = categories.join('|');
  useEffect(() => { onCategories(categories); }, [categoryKey, onCategories]);
  const filtered = mine.filter(tx => {
    const matchCat = selectedCategory === 'All' || tx.category === selectedCategory;
    const matchSearch = !searchQuery || tx.merchant.toLowerCase().includes(searchQuery.toLowerCase());
    return matchCat && matchSearch;
  });

  const grouped = filtered.reduce<Record<string, Transaction[]>>((acc, tx) => {
    const key = tx.date ? tx.date.substring(0, 7) : 'Unknown';
    if (!acc[key]) acc[key] = [];
    acc[key].push(tx);
    return acc;
  }, {});

  const sortedMonths = Object.keys(grouped).sort((a, b) => b.localeCompare(a));

  function monthTotal(txs: Transaction[]) {
    return txs.reduce((sum, tx) => {
      const type = (tx.type || '').toLowerCase();
      if (type.includes('transfer') || tx.category === 'Transfer') return sum;
      return sum + (Number(tx.amount) || 0);
    }, 0);
  }

  return (
    <div className="animate-fadeIn">
      <div className="space-y-4">
        {loading ? (
          <div className="flex justify-center py-12"><Spinner /></div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-12">
            <p className="text-sm text-transfer">{mine.length === 0 ? 'No transactions yet' : 'Nothing matches that search'}</p>
            <p className="text-[11px] text-muted mt-1">{mine.length === 0 ? 'Pull down to refresh.' : 'Try a different name or category.'}</p>
          </div>
        ) : (
          sortedMonths.map(monthKey => {
            const monthTxs = grouped[monthKey];
            const total = monthTotal(monthTxs);
            return (
              <div key={monthKey}>
                <div className="flex justify-between items-baseline gap-3 mb-2 px-1">
                  <p className="text-[12px] font-semibold text-muted uppercase tracking-widest truncate">{monthLabel(monthKey)}</p>
                  <div className="flex items-center gap-2 shrink-0">
                    <p className="text-[12px] text-muted">{monthTxs.length} tx</p>
                    <p className={`text-[11px] font-semibold font-mono ${total >= 0 ? 'text-money' : 'text-debt'}`}>{fmt(total)}</p>
                  </div>
                </div>
                <Card className="overflow-hidden">
                  {monthTxs.map((tx, idx) => (
                    <div key={tx.id} className={`flex items-center px-4 py-3 gap-3 ${idx !== monthTxs.length - 1 ? 'border-b border-hairline' : ''}`}>
                      <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: catColor(tx.category) }} />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-secondary truncate">{tx.merchant}</p>
                        <div className="flex items-center gap-1.5 mt-0.5 overflow-hidden">
                          <span className="text-[11px] px-1.5 py-0.5 rounded-full flex-shrink-0"
                            style={{ backgroundColor: catColor(tx.category) + '20', color: catColor(tx.category) }}>
                            {tx.category || 'Transfer'}
                          </span>
                          <span className="text-[11px] text-muted flex-shrink-0">{fmtDate(tx.date)}</span>
                          {tx.status && tx.status.toLowerCase() === 'pending' && <span className="text-[11px] text-amber flex-shrink-0">Pending</span>}
                          {tx.owner && tx.owner.toLowerCase() === 'shared' && <span className="text-[11px] text-transfer flex-shrink-0">Shared</span>}
                          {tx.account && <span className="text-[11px] text-muted truncate min-w-0">{tx.account}</span>}
                        </div>
                      </div>
                      <p className={`text-sm font-semibold flex-shrink-0 ml-2 font-mono ${txColor(tx)}`}>{fmt(tx.amount)}</p>
                    </div>
                  ))}
                </Card>
              </div>
            );
          })
        )}
        {breeTx.length > 0 && (
          <div>
            <div className="flex justify-between items-baseline gap-3 mb-2 px-1">
              <p className="text-[12px] font-semibold text-muted uppercase tracking-widest truncate">Bree, excluded from spending</p>
              <p className="text-[12px] text-muted shrink-0">{breeTx.length}</p>
            </div>
            <Card className="overflow-hidden">
              {breeTx.slice(0, 12).map((tx, idx) => (
                <div key={tx.id} className={`flex items-center px-4 py-3 gap-3 ${idx !== Math.min(breeTx.length, 12) - 1 ? 'border-b border-hairline' : ''}`}>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-transfer truncate">{tx.merchant}</p>
                    <p className="text-[11px] text-muted">{tx.category} · {fmtDate(tx.date)}</p>
                  </div>
                  <p className="text-sm font-mono text-transfer">{fmt(tx.amount)}</p>
                </div>
              ))}
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Bills Tab ────────────────────────────────────────────────────────────────

function billKnownAmount(bill: Bill): number {
  const amount = parseFloat(String(bill.amount ?? ''));
  return Number.isFinite(amount) ? Math.abs(amount) : 0;
}

function isFixedBill(bill: Bill): boolean {
  return String(bill.amount_type || '').toLowerCase().startsWith('fix');
}

function BillsTab({ onRefresh, onRefreshDone, onOpenBill }: { onRefresh: number; onRefreshDone: (epoch: number) => void; onOpenBill: (bill: Bill) => void }) {
  const [bills, setBills] = useState<Bill[]>([]);
  const [breeBills, setBreeBills] = useState<Bill[]>([]);
  const [loading, setLoading] = useState(true);
  const [ready, setReady] = useState(false);
  const [gate, setGate] = useState<GateCode | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);

  const showBills = useCallback((payload: { bills: Bill[]; breeBills: Bill[] }) => {
    setBills(payload.bills);
    setBreeBills(payload.breeBills);
    setReady(true);
  }, []);

  const load = useCallback(async (fresh: boolean, stillCurrent: () => boolean = () => true) => {
    try { localStorage.removeItem('finance_bills_v12'); } catch {}
    if (!fresh) {
      const cached = readBillsCache();
      const last = readLastGood('lastgood_bills_v1', isBillsPayload);
      if (last && stillCurrent()) showBills(last.data);
      else if (cached && stillCurrent()) { setBills(cached); setReady(true); }
      else { try { localStorage.removeItem(`finance_bills_${CACHE_VERSION}`); } catch {} }
      if ((cached || last) && stillCurrent()) setLoading(false);
    }
    try {
      const data = await freshFetch('/api/finance/bills', { fresh }).then(r => r.json());
      if (!stillCurrent()) return;
      const code = responseGate(data);
      if (code || !isBillsPayload(data)) {
        const last = readLastGood('lastgood_bills_v1', isBillsPayload);
        if (last) {
          showBills(last.data);
          setSavedAt(last.savedAt);
        }
        setGate(code ?? 'sheet_unavailable');
        return;
      }
      showBills(data);
      setGate(null);
      setSavedAt(null);
      writeLastGood('lastgood_bills_v1', data);
      if (data.bills.every(isBillRecord)) {
        try { localStorage.setItem(`finance_bills_${CACHE_VERSION}`, JSON.stringify(data.bills)); } catch {}
      }
    } catch {
      if (!stillCurrent()) return;
      const last = readLastGood('lastgood_bills_v1', isBillsPayload);
      if (last) {
        showBills(last.data);
        setSavedAt(last.savedAt);
      }
      setGate('sheet_unavailable');
    } finally { if (stillCurrent()) setLoading(false); }
  }, [showBills]);

  useFinanceReload(onRefresh, onRefreshDone, load);

  const fixedMonthly = bills.filter(isFixedBill).reduce((sum, bill) => sum + billKnownAmount(bill), 0);
  const cardBills = bills.filter((bill) => bill.card_balance);
  const cardsTotal = cardBills.reduce((sum, bill) => sum + billKnownAmount(bill), 0);
  const variableKnown = bills.filter((bill) => !bill.card_balance && !isFixedBill(bill) && bill.auto_amount).reduce((sum, bill) => {
    const amount = billKnownAmount(bill);
    return amount > 0 ? sum + amount : sum;
  }, 0);
  const dueSoon = bills.filter(b => dueWithinDays(b.due_date, 7));
  const dueLater = bills.filter(b => !dueWithinDays(b.due_date, 7));

  function BillRow({ bill, idx, total }: { bill: Bill; idx: number; total: number }) {
    return (
      <div
        onClick={() => onOpenBill(bill)}
        className={`flex cursor-pointer items-center px-4 py-3 gap-3 min-w-0 active:bg-surface-3 ${idx !== total - 1 ? 'border-b border-hairline' : ''}`}
      >
        <div className="w-12 shrink-0 text-center">
          <span className="text-[11px] font-bold text-muted">{bill.due_date ? fmtDate(bill.due_date) : ''}</span>
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-secondary truncate">{bill.name}</p>
          <p className="text-[11px] text-muted truncate">{billSubtitle(bill)}</p>
          {(bill.autopay || bill.fund_from_heloc) ? (
            <p className="mt-0.5 flex flex-wrap gap-x-2">
              {bill.autopay ? <span className="text-[11px] text-money">Autopay</span> : null}
              {bill.fund_from_heloc ? <span className="text-[11px] text-amber">Fund from HELOC first</span> : null}
            </p>
          ) : null}
          {bill.statement_due ? (
            <p className="text-[11px] text-muted">Statement due {formatEasternMonthDay(bill.statement_due)}</p>
          ) : null}
        </div>
        <div className="text-right shrink-0 max-w-[46%]">
          <p className="text-sm font-semibold text-amber font-mono">{billAmountLabel(bill)}</p>
          {bill.card_balance && bill.balance_as_of ? (
            <p className="text-[11px] text-muted mt-0.5 leading-tight">as of {bill.balance_as_of}</p>
          ) : bill.auto_amount && bill.auto_updated ? (
            <p className="text-[11px] text-muted mt-0.5 leading-tight">auto · updated {formatEasternMonthDay(bill.auto_updated)}</p>
          ) : null}
        </div>
      </div>
    );
  }

  if (!ready) {
    if (gate) return <SignInAgainCard code={gate} />;
    return (
      <div className="space-y-4">
        <Card className="p-4 animate-pulse space-y-2">
          <div className="h-3 w-32 bg-surface-3 rounded" />
          <div className="h-8 w-36 bg-surface-3 rounded" />
        </Card>
        <div className="flex justify-center py-6"><Spinner /></div>
      </div>
    );
  }

  return (
    <div className="space-y-4 animate-fadeIn">
      {gate ? (
        <div className="space-y-2">
          <SignInAgainCard code={gate} />
          {savedAt ? <p className="t-micro px-1 text-muted">{savedStamp(savedAt)}</p> : null}
        </div>
      ) : null}
      {bills.length > 0 && (
        <Card className="p-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0">
              <p className="text-[12px] font-semibold uppercase tracking-widest text-muted">Fixed monthly</p>
              <p className="mt-1 font-mono text-lg font-bold text-white">{fmt(fixedMonthly)}</p>
            </div>
            {cardBills.length > 0 ? (
              <div className="min-w-0">
                <p className="text-[12px] font-semibold uppercase tracking-widest text-muted leading-tight">Cards (current balances)</p>
                <p className="mt-1 font-mono text-lg font-bold text-white">{fmt(cardsTotal)}</p>
              </div>
            ) : (
              <div className="min-w-0">
                <p className="text-[12px] font-semibold uppercase tracking-widest text-muted">Cards and variable</p>
                <p className="mt-1 font-mono text-lg font-bold text-white">{fmt(variableKnown)}</p>
                <p className="text-[11px] text-muted">latest known</p>
              </div>
            )}
          </div>
          {cardBills.length > 0 && variableKnown > 0 ? (
            <div className="mt-3 border-t border-hairline pt-3">
              <p className="text-[12px] font-semibold uppercase tracking-widest text-muted">Variable, latest known</p>
              <p className="mt-1 font-mono text-lg font-bold text-white">{fmt(variableKnown)}</p>
            </div>
          ) : null}
        </Card>
      )}
      {loading ? <div className="flex justify-center py-8"><Spinner /></div> : bills.length === 0 ? (
        <div className="rounded-2xl bg-surface-2 border border-hairline px-4 py-8 text-center">
          <p className="text-sm text-transfer">No upcoming bills</p>
          <p className="text-[11px] text-muted mt-1">Pull down to refresh.</p>
        </div>
      ) : (
        <>
          {dueSoon.length > 0 && (
            <div>
              <p className="text-[12px] font-semibold text-amber uppercase tracking-widest mb-2 px-1">Due Within 7 Days</p>
              <Card className="overflow-hidden border-amber/20">
                {dueSoon.map((bill, idx) => <BillRow key={bill.id} bill={bill} idx={idx} total={dueSoon.length} />)}
              </Card>
            </div>
          )}
          {dueLater.length > 0 && (
            <div>
              <p className="text-[12px] font-semibold text-muted uppercase tracking-widest mb-2 px-1">Coming Up</p>
              <Card className="overflow-hidden">
                {dueLater.map((bill, idx) => <BillRow key={bill.id} bill={bill} idx={idx} total={dueLater.length} />)}
              </Card>
            </div>
          )}
        </>
      )}
      {breeBills.length > 0 && (
        <div>
          <p className="text-[12px] font-semibold text-muted uppercase tracking-widest mb-2 px-1">Bree, not in your bills</p>
          <Card className="overflow-hidden">
            {breeBills.map((bill, idx) => <BillRow key={bill.id} bill={bill} idx={idx} total={breeBills.length} />)}
          </Card>
        </div>
      )}
    </div>
  );
}

function BillDetailModal({ bill, onClose }: { bill: Bill; onClose: () => void }) {
  return (
    <Modal title={bill.name} onClose={onClose}>
      <div className="space-y-3">
        <FormSection>
          <FormRow label="Paid from">{bill.payment_account || '—'}</FormRow>
          <FormRow label="Owner">{bill.owner || '—'}</FormRow>
          <FormRow label="Due day">{bill.due_day ? String(bill.due_day) : '—'}</FormRow>
          <FormRow label="Amount type">{bill.amount_type || '—'}</FormRow>
          <FormRow label="Amount">{billAmountLabel(bill)}</FormRow>
          {bill.card_balance && bill.balance_as_of ? <FormRow label="As of">{bill.balance_as_of}</FormRow> : null}
          <FormRow label="Autopay">{bill.autopay ? 'Yes' : 'No'}</FormRow>
          <FormRow label="Fund from HELOC first">{bill.fund_from_heloc ? 'Yes' : 'No'}</FormRow>
        </FormSection>
        <FormSection title="Notes">
          <div className="max-h-48 overflow-y-auto whitespace-pre-wrap px-4 py-3 text-sm text-secondary">
            {bill.notes && bill.notes.trim() ? bill.notes : '—'}
          </div>
        </FormSection>
      </div>
    </Modal>
  );
}

// ─── Net Worth Tab ────────────────────────────────────────────────────────────

// Cashback rates for credit cards — fuzzy-matched against sheet account names
const CARD_DETAILS: Record<string, {
  limit: number;
  baseRate: number;
  annualFee: number;
  categories: { label: string; rate: string }[];
}> = {
  '1stFinancial': {
    limit: 3150,
    baseRate: 1,
    annualFee: 0,
    categories: [],
  },
  'Apple': {
    limit: 8100,
    baseRate: 2,
    annualFee: 0,
    categories: [{ label: 'Apple purchases', rate: '3%' }],
  },
  'American Express Blue Cash Preferred': {
    limit: 35000,
    baseRate: 1,
    annualFee: 95,
    categories: [
      { label: 'Groceries', rate: '6%' },
      { label: 'Streaming', rate: '6%' },
      { label: 'Gas', rate: '3%' },
      { label: 'Transit', rate: '3%' },
    ],
  },
  "Capital One BJ's": {
    limit: 8000,
    baseRate: 1.5,
    annualFee: 0,
    categories: [
      { label: "BJ's", rate: '5%' },
      { label: 'Gas', rate: '15¢/gal' },
    ],
  },
  'Capital One Savor': {
    limit: 11150,
    baseRate: 1,
    annualFee: 0,
    categories: [
      { label: 'Dining', rate: '3%' },
      { label: 'Entertainment', rate: '3%' },
      { label: 'Groceries', rate: '3%' },
    ],
  },
  'Chase Sapphire Preferred': {
    limit: 12300,
    baseRate: 1,
    annualFee: 95,
    categories: [
      { label: 'Dining', rate: '3x' },
      { label: 'Travel', rate: '2x' },
    ],
  },
};

// Fuzzy match for cashback rates — handles curly apostrophes, minor name diffs
function getCardInfo(name: string) {
  if (!name) return null;
  if (CARD_DETAILS[name]) return CARD_DETAILS[name];
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, ' ').trim();
  const normName = norm(name);
  const key = Object.keys(CARD_DETAILS).find(k => {
    const normKey = norm(k);
    return normKey === normName || normName.includes(normKey) || normKey.includes(normName);
  });
  return key ? CARD_DETAILS[key] : null;
}

// Determine account class from name — drives expanded detail layout
function getAcctMeta(name: string, isLiability: boolean, limit: number): {
  typeLabel: string; emoji: string;
  isRevolving: boolean; isInvestment: boolean; isLoan: boolean; isChecking: boolean; isHome: boolean;
} {
  const n = name.toLowerCase();
  if (n.includes('heloc'))     return { typeLabel: 'Home Equity Line of Credit', emoji: '🏠', isRevolving: true,  isInvestment: false, isLoan: false, isChecking: false, isHome: false };
  if (n.includes('hsa'))       return { typeLabel: 'Health Savings Account',     emoji: '🏥', isRevolving: false, isInvestment: true,  isLoan: false, isChecking: false, isHome: false };
  if (n.includes('roth'))      return { typeLabel: 'Roth IRA',                   emoji: '📈', isRevolving: false, isInvestment: true,  isLoan: false, isChecking: false, isHome: false };
  if (n.includes('401'))       return { typeLabel: '401(k) Retirement',          emoji: '💼', isRevolving: false, isInvestment: true,  isLoan: false, isChecking: false, isHome: false };
  if (n.includes('fidelity'))  return { typeLabel: 'Brokerage Account',          emoji: '📊', isRevolving: false, isInvestment: true,  isLoan: false, isChecking: false, isHome: false };
  if (n.includes('aidvantage'))return { typeLabel: 'Student Loan',               emoji: '🎓', isRevolving: false, isInvestment: false, isLoan: true,  isChecking: false, isHome: false };
  if (n.includes('wells'))     return { typeLabel: 'Mortgage / Loan',            emoji: '🏦', isRevolving: false, isInvestment: false, isLoan: true,  isChecking: false, isHome: false };
  if (n.includes('checking') || n.includes('cash mgmt')) return { typeLabel: 'Cash', emoji: '🏦', isRevolving: false, isInvestment: false, isLoan: false, isChecking: true, isHome: false };
  if (n.includes('savings')) return { typeLabel: 'Savings Account', emoji: '🏦', isRevolving: false, isInvestment: false, isLoan: false, isChecking: true, isHome: false };
  if (n.includes('fundrise')) return { typeLabel: 'Fundrise', emoji: '📈', isRevolving: false, isInvestment: true, isLoan: false, isChecking: false, isHome: false };
  if (n.includes('zestimate') || (n.includes('home') && !isLiability))
                               return { typeLabel: 'Home Value (Zillow)',         emoji: '🏡', isRevolving: false, isInvestment: false, isLoan: false, isChecking: false, isHome: true  };
  // Liability with a credit limit = credit card
  if (isLiability && limit > 0) return { typeLabel: 'Credit Card',              emoji: '💳', isRevolving: true,  isInvestment: false, isLoan: false, isChecking: false, isHome: false };
  return { typeLabel: isLiability ? 'Liability' : 'Asset', emoji: '💰', isRevolving: false, isInvestment: false, isLoan: false, isChecking: false, isHome: false };
}

function NetWorthTab({ onRefresh, onRefreshDone }: { onRefresh: number; onRefreshDone: (epoch: number) => void }) {
  const [data, setData] = useState<{ accounts: NetWorthAccount[]; totalAssets: number; totalLiabilities: number; netWorth: number; mahlonNetWorth?: number; asOf?: string; history?: NetWorthSnapshot[]; historySource?: 'daily' | 'balances' } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedAccount, setExpandedAccount] = useState<string | null>(null);
  // Monthly activity per account — fetched once when tab loads
  const [monthlyActivity, setMonthlyActivity] = useState<Record<string, { income: number; expenses: number; txCount: number }>>({});

  const load = useCallback(async (fresh: boolean, stillCurrent: () => boolean = () => true) => {
    setLoading(true); setError(null);
    try {
      const [nwRes, txRes] = await Promise.all([
        freshFetch('/api/finance/net-worth', { fresh }),
        freshFetch('/api/finance/transactions?limit=400', { fresh }),
      ]);
      const [d, txData] = await Promise.all([nwRes.json(), txRes.json()]);
      if (!stillCurrent()) return;
      if (d.error) throw new Error(d.error);
      setData(d);

      // Build per-account activity for current month
      const currentMonth = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/New_York' }).substring(0, 7);
      const activity: Record<string, { income: number; expenses: number; txCount: number }> = {};
      (txData.transactions || []).forEach((tx: Transaction) => {
        if (!tx.month?.startsWith(currentMonth)) return;
        if (!tx.account) return;
        if (!activity[tx.account]) activity[tx.account] = { income: 0, expenses: 0, txCount: 0 };
        const amt = parseFloat(String(tx.amount));
        if (amt > 0) activity[tx.account].income += amt;
        else activity[tx.account].expenses += Math.abs(amt);
        activity[tx.account].txCount += 1;
      });
      setMonthlyActivity(activity);
    } catch (e: unknown) { setError(e instanceof Error ? e.message : 'Failed to load'); }
    finally { if (stillCurrent()) setLoading(false); }
  }, []);

  useFinanceReload(onRefresh, onRefreshDone, load);

  if (loading) return <div className="flex justify-center py-12"><Spinner /></div>;
  if (error) return <Card className="p-4 text-sm text-debt">Unable to load — pull down to refresh</Card>;
  if (!data) return null;

  const assets = data.accounts.filter(a => a.type === 'asset');
  const liabilities = data.accounts.filter(a => a.type === 'liability');
  const historyList = data.history || [];

  function toggle(name: string) {
    if (navigator.vibrate) navigator.vibrate(6);
    setExpandedAccount(prev => prev === name ? null : name);
  }

  function NetWorthSparkline() {
    return (
      <NetWorthTrend
        points={historyList.map((point) => ({
          date: point.date,
          net_worth: Number(point.net_worth),
          mahlon_net_worth: point.mahlon_net_worth,
        }))}
        source={data?.historySource}
      />
    );
  }

  // Rich expanded detail panel — content varies by account type
  function AccountDetail({ acct, isLiability }: { acct: NetWorthAccount; isLiability: boolean }) {
    const balance = Math.abs(parseFloat(String(acct.value)));
    const limit = acct.limit ?? 0;
    const meta = getAcctMeta(acct.name, isLiability, limit);
    const activity = monthlyActivity[acct.name];
    const cardInfo = (meta.isRevolving && !meta.typeLabel.includes('Equity')) ? getCardInfo(acct.name) : null;
    const util = limit > 0 ? (balance / limit) * 100 : 0;
    const utilHigh = util > 30;
    const available = limit > 0 ? limit - balance : 0;

    return (
      <div className="bg-surface border-t border-hairline divide-y divide-hairline">

        {/* Account type badge row */}
        <div className="px-4 py-2.5 flex items-center gap-2">
          <span className="text-base">{meta.emoji}</span>
          <span className="text-[11px] font-semibold text-muted uppercase tracking-wide">{meta.typeLabel}</span>
        </div>

        {/* Revolving credit (cards + HELOC): utilization bar + available */}
        {meta.isRevolving && limit > 0 && (
          <div className="px-4 py-3 space-y-2">
            <div className="flex justify-between text-[11px] mb-1">
              <span className="text-muted">{fmt(balance)} balance</span>
              <span className={`font-bold font-mono ${utilHigh ? 'text-debt' : 'text-money'}`}>{util.toFixed(1)}%</span>
              <span className="text-muted">{fmt(limit)} limit</span>
            </div>
            <div className="h-[3px] bg-surface-3 rounded-full overflow-hidden">
              <div className={`h-full rounded-full ${utilHigh ? 'bg-debt' : 'bg-money'}`} style={{ width: `${Math.min(util, 100)}%` }} />
            </div>
            <p className="text-[11px] text-muted">
              <span className="text-money font-semibold font-mono">{fmt(available)}</span> available
            </p>
          </div>
        )}

        {/* Cashback rates — credit cards only */}
        {cardInfo && (
          <div className="px-4 py-3 flex flex-wrap gap-1.5">
            <span className="text-[11px] px-2 py-1 rounded-full bg-amber/10 text-amber font-semibold">Base {cardInfo.baseRate}%</span>
            {cardInfo.categories.map(cat => (
              <span key={cat.label} className="text-[11px] px-2 py-1 rounded-full bg-money/10 text-money font-semibold">{cat.label} {cat.rate}</span>
            ))}
            {cardInfo.annualFee > 0 && (
              <span className="text-[11px] px-2 py-1 rounded-full bg-surface-3 text-muted">${cardInfo.annualFee}/yr fee</span>
            )}
          </div>
        )}

        {/* Investment accounts: class hint */}
        {meta.isInvestment && (
          <div className="px-4 py-3">
            <p className="text-[11px] text-muted">
              {acct.name.toLowerCase().includes('hsa') && 'Tax-advantaged · Medical expenses or retirement'}
              {acct.name.toLowerCase().includes('roth') && 'Tax-free growth · Qualified withdrawals tax-free'}
              {acct.name.toLowerCase().includes('401') && 'Tax-deferred · Employer-sponsored retirement'}
              {acct.name.toLowerCase().includes('fidelity') && 'Taxable brokerage · See Investments for holdings'}
            </p>
          </div>
        )}

        {/* Loan accounts */}
        {meta.isLoan && (
          <div className="px-4 py-3">
            <p className="text-[11px] text-muted">Remaining balance <span className="text-debt font-semibold font-mono">{fmt(balance)}</span></p>
          </div>
        )}

        {/* Home value note */}
        {meta.isHome && (
          <div className="px-4 py-3">
            <p className="text-[11px] text-muted">Estimated market value via Zillow · Updates on sync</p>
          </div>
        )}

        {/* Monthly activity — shown for all accounts that have transactions */}
        {activity && activity.txCount > 0 && (
          <div className="px-4 py-3">
            <p className="text-[12px] text-muted mb-2 uppercase tracking-wide font-semibold">This Month · {activity.txCount} transaction{activity.txCount !== 1 ? 's' : ''}</p>
            <div className="flex gap-6">
              {activity.income > 0 && (
                <div>
                  <p className="text-[11px] text-muted mb-0.5">In / Credits</p>
                  <p className="text-sm font-bold text-money font-mono">{fmt(activity.income)}</p>
                </div>
              )}
              {activity.expenses > 0 && (
                <div>
                  <p className="text-[11px] text-muted mb-0.5">Out / Charges</p>
                  <p className="text-sm font-bold text-debt font-mono">{fmt(activity.expenses)}</p>
                </div>
              )}
              {activity.income > 0 && activity.expenses > 0 && (
                <div>
                  <p className="text-[11px] text-muted mb-0.5">Net</p>
                  <p className={`text-sm font-bold font-mono ${activity.income - activity.expenses >= 0 ? 'text-money' : 'text-debt'}`}>
                    {fmt(activity.income - activity.expenses)}
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

      </div>
    );
  }

  function AccountRow({ acct, isLiability, isLast }: { acct: NetWorthAccount; isLiability: boolean; isLast: boolean }) {
    const isExpanded = expandedAccount === acct.name;
    const dotColor = isLiability ? 'bg-debt' : 'bg-money';
    const valColor = isLiability ? 'text-debt' : 'text-money';
    const meta = getAcctMeta(acct.name, isLiability, acct.limit ?? 0);

    return (
      <div>
        <div
          className={`flex items-center px-4 py-3 gap-3 cursor-pointer active:bg-surface-3 transition-colors ${!isLast || isExpanded ? 'border-b border-hairline' : ''}`}
          onClick={() => toggle(acct.name)}
        >
          <span className="text-sm flex-shrink-0">{meta.emoji}</span>
          <div className="flex-1 min-w-0">
            <p className="text-sm text-secondary truncate">{acct.name}</p>
            <p className="text-[11px] text-muted">{meta.typeLabel}</p>
          </div>
          <span className={`text-[11px] text-muted mr-1 flex-shrink-0 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`}>▾</span>
          <p className={`text-sm font-semibold font-mono flex-shrink-0 ${valColor}`}>{fmt(acct.value)}</p>
        </div>
        {isExpanded && (
          <div className={!isLast ? 'border-b border-hairline' : ''}>
            <AccountDetail acct={acct} isLiability={isLiability} />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4 animate-fadeIn">
      <div className="rounded-2xl bg-gradient-to-br from-[#1a1000] to-[#111] border border-amber/20 p-4">
        <p className="text-amber/60 text-sm mb-1">Net Worth</p>
        <p className="t-num-hero text-white">{fmt(data.netWorth)}</p>
        {data.asOf && <p className="text-[11px] text-muted mt-1 font-mono">as of {data.asOf}</p>}
        {isFiniteNumber(data.mahlonNetWorth) && (
          <div className="mt-3">
            <p className="text-[12px] uppercase tracking-widest text-transfer">Mahlon only</p>
            <p className="text-lg font-bold text-money font-mono">{fmt(data.mahlonNetWorth)}</p>
          </div>
        )}
        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="bg-white/5 rounded-xl p-3">
            <p className="text-muted text-[11px]">Total Assets</p>
            <p className="text-white font-bold font-mono">{fmt(data.totalAssets)}</p>
          </div>
          <div className="bg-white/5 rounded-xl p-3">
            <p className="text-muted text-[11px]">Total Liabilities</p>
            <p className="text-white font-bold font-mono">{fmt(data.totalLiabilities)}</p>
          </div>
        </div>
      </div>

      <NetWorthSparkline />

      {assets.length > 0 && (
        <div>
          <SectionLabel>Assets</SectionLabel>
          <Card className="overflow-hidden">
            {assets.map((acct, idx) => (
              <AccountRow key={acct.name} acct={acct} isLiability={false} isLast={idx === assets.length - 1} />
            ))}
          </Card>
        </div>
      )}

      {liabilities.length > 0 && (
        <div>
          <SectionLabel>Liabilities</SectionLabel>
          <Card className="overflow-hidden">
            {liabilities.map((acct, idx) => (
              <AccountRow key={acct.name} acct={acct} isLiability={true} isLast={idx === liabilities.length - 1} />
            ))}
          </Card>
        </div>
      )}
    </div>
  );
}

// ─── Credit Tab ───────────────────────────────────────────────────────────────

function readHeadline(value: unknown): CreditHeadline | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as CreditHeadline;
  const score = parseInt(String(row.score), 10);
  const date = String(row.score_date || '').slice(0, 10);
  if (!Number.isFinite(score) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  return {
    score,
    score_date: date,
    bureau: String(row.bureau || ''),
    model: String(row.model || ''),
    source: String(row.source || ''),
    stale: row.stale === true,
    origin: 'sheet',
  };
}

function CreditTab({ onRefresh, onRefreshDone, onLogScore }: { onRefresh: number; onRefreshDone: (epoch: number) => void; onLogScore: () => void }) {
  const [scores, setScores] = useState<CreditScore[]>([]);
  const [headline, setHeadline] = useState<CreditHeadline | null>(null);
  const [accounts, setAccounts] = useState<{ name: string; balance: number; limit: number; asOf?: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async (fresh: boolean, stillCurrent: () => boolean = () => true) => {
    setLoading(true);
    try {
      const [creditRes, acctRes] = await Promise.all([
        freshFetch('/api/finance/credit', { fresh }),
        freshFetch('/api/finance/accounts', { fresh }),
      ]);
      const [creditData, acctData] = await Promise.all([creditRes.json(), acctRes.json()]);
      if (!stillCurrent()) return;
      setScores(creditData.scores || []);
      setHeadline(readHeadline(creditData.headline));
      setAccounts((acctData.accounts || []).filter((a: { limit: number }) => parseFloat(String(a.limit)) > 0));
    } catch (e) { console.error(e); }
    finally { if (stillCurrent()) setLoading(false); }
  }, []);

  useFinanceReload(onRefresh, onRefreshDone, load);

  async function handleDelete() {
    if (!deleteId) return;
    setDeleting(true);
    await fetch(`/api/finance/credit?id=${deleteId}`, { method: 'DELETE' });
    setDeleting(false);
    setDeleteId(null);
    setExpandedId(null);
    load(true);
  }

  function scoreColor(s: number) {
    if (s >= 750) return 'var(--green)';
    if (s >= 700) return 'var(--amber)';
    if (s >= 650) return '#f59e0b';
    return 'var(--red)';
  }
  function scoreLabel(s: number) {
    if (s >= 800) return 'Exceptional';
    if (s >= 750) return 'Very Good';
    if (s >= 700) return 'Good';
    if (s >= 650) return 'Fair';
    return 'Poor';
  }

  const loggedScore = scores[0];
  const shownScore = headline?.score ?? loggedScore?.score;
  if (loading) return <div className="flex justify-center py-12"><Spinner /></div>;

  return (
    <>
      <div className="space-y-4 animate-fadeIn">
        <Card className="p-4 text-center">
          {shownScore != null ? (
            <>
              <p className="text-[12px] font-semibold text-muted uppercase tracking-widest mb-2">Credit Score</p>
              <p className="text-[56px] font-extrabold leading-none" style={{ color: scoreColor(shownScore), fontFamily: 'system-ui' }}>
                {shownScore}
              </p>
              <p className="text-sm font-semibold mt-1" style={{ color: scoreColor(shownScore) }}>{scoreLabel(shownScore)}</p>
              {headline ? (
                <div className="mt-2 space-y-1">
                  <p className="text-[11px] text-muted">
                    Last updated {formatLongDate(headline.score_date)}
                    {headline.stale ? <span className="ml-2 font-semibold uppercase tracking-wide text-amber">stale</span> : null}
                  </p>
                  <p className="text-[11px] text-muted">
                    {[headline.bureau, headline.model, headline.source].filter(Boolean).join(' · ')}
                  </p>
                </div>
              ) : loggedScore ? (
                <div className="flex flex-wrap justify-center gap-x-2 gap-y-1 mt-2 text-[11px] text-muted">
                  <span>{loggedScore.bureau}</span><span>·</span>
                  <span>{fmtDate(loggedScore.score_date)}</span>
                  {loggedScore.source && <><span>·</span><span>{loggedScore.source}</span></>}
                </div>
              ) : null}
            </>
          ) : (
            <div className="py-6">
              <p className="text-sm text-transfer">No scores yet</p>
              <p className="text-[11px] text-muted mt-1">Log a score to start tracking.</p>
            </div>
          )}
          <button type="button" onClick={onLogScore} className="press mt-4 w-full rounded-xl border border-hairline py-2.5 text-sm font-semibold text-amber">
            Log score
          </button>
        </Card>

        {shownScore != null && (
          <Card className="p-4">
            <p className="text-[12px] font-semibold text-muted uppercase tracking-widest mb-3">Score Range</p>
            <div className="relative h-3 rounded-full overflow-hidden" style={{ background: 'linear-gradient(to right, #ef4444 0%, #f59e0b 25%, #f0a050 50%, #22c55e 80%)' }}>
              <div className="absolute top-0 w-3 h-3 rounded-full bg-white border-2 border-[#111] shadow-lg"
                style={{ left: `calc(${Math.min(Math.max((shownScore - 300) / 550, 0), 1) * 100}% - 6px)` }} />
            </div>
            <div className="flex justify-between mt-1.5 text-[11px] text-muted">
              <span>300 Poor</span><span>580</span><span>670</span><span>740</span><span>850 Exc.</span>
            </div>
          </Card>
        )}

        {accounts.length > 0 && (
          <div>
            <SectionLabel>Card Utilization</SectionLabel>
            <Card className="overflow-hidden">
              {accounts.map((acct, idx) => {
                const bal = parseFloat(String(acct.balance));
                const lim = parseFloat(String(acct.limit));
                const util = lim > 0 ? (bal / lim) * 100 : 0;
                const utilHigh = util > 30;
                return (
                  <div key={idx} className={`px-4 py-3 ${idx !== accounts.length - 1 ? 'border-b border-hairline' : ''}`}>
                    <div className="flex items-center justify-between mb-1.5">
                      <p className="text-sm text-secondary truncate flex-1 mr-2">{acct.name}</p>
                      <p className={`text-sm font-bold font-mono flex-shrink-0 ${utilHigh ? 'text-debt' : 'text-money'}`}>{util.toFixed(1)}%</p>
                    </div>
                    <div className="h-[3px] bg-surface-3 rounded-full overflow-hidden">
                      <div className={`h-full rounded-full ${utilHigh ? 'bg-debt' : 'bg-money'}`} style={{ width: `${Math.min(util, 100)}%` }} />
                    </div>
                    <div className="flex justify-between gap-2 mt-1 text-[11px] text-muted min-w-0">
                      <span className="truncate">{fmt(bal)} used</span><span className="truncate text-right">{fmt(lim)} limit</span>
                    </div>
                    {acct.asOf ? <p className="text-[11px] text-muted mt-0.5">as of {acct.asOf}</p> : null}
                  </div>
                );
              })}
            </Card>
          </div>
        )}

        {scores.length > 0 && (
          <div>
            <SectionLabel>Score History</SectionLabel>
            <Card className="overflow-hidden">
              {scores.map((score, idx) => (
                <div key={score.id}>
                  <div className={`flex items-center px-4 py-3 gap-3 cursor-pointer active:bg-surface-3 transition-colors ${idx !== scores.length - 1 || expandedId === score.id ? 'border-b border-hairline' : ''}`}
                    onClick={() => setExpandedId(expandedId === score.id ? null : score.id)}>
                    <div className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0" style={{ backgroundColor: scoreColor(score.score) + '20' }}>
                      <span className="text-xs font-bold font-mono" style={{ color: scoreColor(score.score) }}>{score.score}</span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-secondary">{score.bureau}</p>
                      <p className="text-[11px] text-muted">{fmtDate(score.score_date)}{score.source ? ` · ${score.source}` : ''}</p>
                    </div>
                    <span className="text-[11px] font-semibold flex-shrink-0" style={{ color: scoreColor(score.score) }}>{scoreLabel(score.score)}</span>
                  </div>
                  {expandedId === score.id && (
                    <div className={`px-4 py-3 bg-surface flex items-center gap-3 ${idx !== scores.length - 1 ? 'border-b border-hairline' : ''}`}>
                      {score.notes ? <p className="flex-1 text-[11px] text-muted italic">{score.notes}</p> : <div className="flex-1" />}
                      <button onClick={() => setDeleteId(score.id)} className="text-xs font-semibold text-debt active:opacity-70 px-3 py-2 rounded-lg bg-debt/10">Delete</button>
                    </div>
                  )}
                </div>
              ))}
            </Card>
          </div>
        )}
      </div>
      {deleteId && <DeleteSheet onCancel={() => setDeleteId(null)} onConfirm={handleDelete} deleting={deleting} message="This cannot be undone." />}
    </>
  );
}

// ─── HELOC Tab ────────────────────────────────────────────────────────────────

function HelocTab({ onRefresh, onRefreshDone }: { onRefresh: number; onRefreshDone: (epoch: number) => void }) {
  const [transactions, setTransactions] = useState<HelocTransaction[]>([]);
  const [summary, setSummary] = useState<{ balance: number; creditLimit: number | null; apr: number | null; breeHelocShare: number; mahlonHelocShare: number; asOf: string | null } | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (fresh: boolean, stillCurrent: () => boolean = () => true) => {
    setLoading(true);
    try {
      const data = await freshFetch('/api/finance/heloc', { fresh }).then(r => r.json());
      if (!stillCurrent()) return;
      setTransactions(data.transactions || []);
      setSummary({
        balance: Number.isFinite(Number(data.balance)) ? Number(data.balance) : 0,
        creditLimit: typeof data.creditLimit === 'number' && Number.isFinite(data.creditLimit) ? data.creditLimit : null,
        apr: typeof data.apr === 'number' ? data.apr : null,
        breeHelocShare: Number.isFinite(Number(data.breeHelocShare)) ? Number(data.breeHelocShare) : 0,
        mahlonHelocShare: Number.isFinite(Number(data.mahlonHelocShare)) ? Number(data.mahlonHelocShare) : 0,
        asOf: data.asOf || null,
      });
    } catch (e) { console.error(e); }
    finally { if (stillCurrent()) setLoading(false); }
  }, []);

  useFinanceReload(onRefresh, onRefreshDone, load);

  if (loading) return <div className="flex justify-center py-12"><Spinner /></div>;

  return (
    <div className="space-y-4 animate-fadeIn">
      
      {summary && (
        <Card className="p-4">
          <p className="text-[12px] font-semibold text-muted uppercase tracking-widest">Members 1st HELOC</p>
          <p className="text-2xl font-bold text-debt font-mono mt-1 tracking-tight break-words">{fmt(summary.balance)}</p>
          <p className="text-[11px] text-muted mt-1 font-mono break-words">
            {summary.apr != null ? `${summary.apr.toFixed(2)}% APR` : 'APR unavailable'}
            {summary.creditLimit != null ? ` · limit ${fmt(summary.creditLimit)}` : ''}
            {summary.asOf ? ` · ${summary.asOf}` : ''}
          </p>
          <div className="grid grid-cols-2 gap-3 mt-3">
            <div>
              <p className="text-[11px] text-muted">Mahlon share</p>
              <p className="text-sm font-mono text-white">{fmt(summary.mahlonHelocShare)}</p>
            </div>
            <div>
              <p className="text-[11px] text-muted">Bree share</p>
              <p className="text-sm font-mono text-transfer">{fmt(summary.breeHelocShare)}</p>
            </div>
          </div>
        </Card>
      )}

      <HELOCInterestShield refreshToken={onRefresh} />

      {transactions.length === 0 ? (
        <div className="rounded-2xl bg-surface-2 border border-hairline px-4 py-8 text-center">
          <p className="text-sm text-transfer">No HELOC transactions yet</p>
          <p className="text-[11px] text-muted mt-1">Pull down to refresh.</p>
        </div>
      ) : (
        <div>
          <SectionLabel>HELOC Transaction History</SectionLabel>
          <Card className="overflow-hidden">
            {transactions.map((tx, idx) => {
              const isPayment = tx.transaction_type === 'payment';
              const color = isPayment ? 'var(--green)' : 'var(--red)';
              const bree = (tx.owner || '').trim().toLowerCase() === 'bree';
              return (
                <div key={tx.id} className={`flex items-start px-4 py-3 gap-3 min-w-0 ${idx !== transactions.length - 1 ? 'border-b border-hairline' : ''}`}>
                  <div className="shrink-0 w-[4.75rem] flex flex-col items-start gap-1">
                    <span className="text-[11px] font-bold px-1.5 py-0.5 rounded" style={{ backgroundColor: color + '20', color }}>
                      {isPayment ? 'Payment' : 'Draw'}
                    </span>
                    {tx.pending && (
                      <span className="text-[11px] font-bold px-1.5 py-0.5 rounded bg-amber/15 text-amber">Pending</span>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-secondary truncate">{tx.description || (isPayment ? 'Payment' : 'Draw')}</p>
                    <p className="text-[11px] text-muted truncate">
                      {fmtDate(tx.transaction_date)}
                      {bree ? ' · Bree' : ''}
                      {Number.isFinite(tx.running_balance) ? ` · bal ${fmt(tx.running_balance)}` : ''}
                    </p>
                  </div>
                  <p className="text-sm font-semibold font-mono shrink-0" style={{ color }}>{fmt(tx.amount)}</p>
                </div>
              );
            })}
          </Card>
        </div>
      )}
    </div>
  );
}

// ─── Subscriptions Tab ────────────────────────────────────────────────────────

function SubscriptionsTab({ onRefresh, onRefreshDone }: { onRefresh: number; onRefreshDone?: (epoch: number) => void }) {
  const [subs, setSubs] = useState<Subscription[]>([]);
  const [loading, setLoading] = useState(true);
  const [ready, setReady] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [gate, setGate] = useState<GateCode | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);

  const load = useCallback(async (fresh: boolean, stillCurrent: () => boolean = () => true) => {
    if (!fresh) {
      const warm = readLastGood('lastgood_subs_v1', isSubsPayload);
      if (warm && stillCurrent()) {
        setSubs(warm.data.subscriptions);
        setReady(true);
        setLoading(false);
      }
    } else {
      setLoading(true);
    }
    try {
      const data = await freshFetch('/api/finance/subscriptions', { fresh }).then(r => r.json());
      if (!stillCurrent()) return;
      const code = responseGate(data);
      if (code || !isSubsPayload(data)) {
        const last = readLastGood('lastgood_subs_v1', isSubsPayload);
        if (last) {
          setSubs(last.data.subscriptions);
          setSavedAt(last.savedAt);
          setReady(true);
        }
        setGate(code ?? 'sheet_unavailable');
        return;
      }
      setSubs(data.subscriptions);
      setReady(true);
      setGate(null);
      setSavedAt(null);
      writeLastGood('lastgood_subs_v1', data);
    } catch {
      if (!stillCurrent()) return;
      const last = readLastGood('lastgood_subs_v1', isSubsPayload);
      if (last) {
        setSubs(last.data.subscriptions);
        setSavedAt(last.savedAt);
        setReady(true);
      }
      setGate('sheet_unavailable');
    } finally { if (stillCurrent()) setLoading(false); }
  }, []);

  useFinanceReload(onRefresh, onRefreshDone, load);

  const activeSubs = subs.filter(s => s.is_active);
  const monthlyTotal = activeSubs.reduce((sum, s) => sum + monthlyEquiv(parseFloat(String(s.amount)), s.billing_cycle), 0);
  const annualTotal = monthlyTotal * 12;

  function subSubtitle(sub: Subscription): string {
    const parts = [cycleLabel(sub.billing_cycle)];
    if (sub.next_charge_date) parts.push(`next ${formatEasternMonthDay(sub.next_charge_date)}`);
    if (sub.payment_account) parts.push(sub.payment_account);
    return parts.join(' · ');
  }

  function SubRow({ sub, last }: { sub: Subscription; last: boolean }) {
    const isExpanded = expandedId === sub.id;
    return (
      <div>
        <div
          className={`flex cursor-pointer items-center gap-3 px-4 py-3 active:bg-surface-3 ${last && !isExpanded ? '' : 'border-b border-hairline'}`}
          onClick={() => setExpandedId(isExpanded ? null : sub.id)}
        >
          <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: catColor(sub.category) }} />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-secondary truncate">{sub.name}</p>
            <p className="text-[11px] text-muted truncate">{subSubtitle(sub)}</p>
            {sub.autopay ? <p className="text-[11px] text-money">Autopay</p> : null}
          </div>
          <p className="shrink-0 font-mono text-sm font-semibold text-amber">{fmt(parseFloat(String(sub.amount)))}</p>
        </div>
        {isExpanded && (
          <div className={`bg-surface px-4 py-3 ${last ? '' : 'border-b border-hairline'}`}>
            <p className="line-clamp-4 whitespace-pre-wrap text-[11px] text-muted">{sub.notes && sub.notes.trim() ? sub.notes : 'No note on this bill.'}</p>
          </div>
        )}
      </div>
    );
  }

  if (!ready) {
    if (gate) return <SignInAgainCard code={gate} />;
    return <div className="flex justify-center py-12"><Spinner /></div>;
  }

  return (
    <div className="space-y-4 animate-fadeIn">
      {gate ? (
        <div className="space-y-2">
          <SignInAgainCard code={gate} />
          {savedAt ? <p className="t-micro px-1 text-muted">{savedStamp(savedAt)}</p> : null}
        </div>
      ) : null}
      <Card className="p-4">
        <p className="text-[12px] font-semibold text-muted uppercase tracking-widest mb-3">Active Subscriptions</p>
        <div className="grid grid-cols-3 gap-2 text-center">
          <div><p className="text-[12px] text-muted mb-0.5">Monthly</p><p className="text-base font-bold text-amber font-mono">{fmt(monthlyTotal)}</p></div>
          <div><p className="text-[11px] text-muted mb-0.5">Annual</p><p className="text-base font-bold text-white font-mono">{fmt(annualTotal)}</p></div>
          <div><p className="text-[11px] text-muted mb-0.5">Count</p><p className="text-base font-bold text-white">{activeSubs.length}</p></div>
        </div>
      </Card>
      {loading ? <div className="flex justify-center py-8"><Spinner /></div> : subs.length === 0 ? (
        <Card><EmptyState icon={Repeat} sentence="No subscriptions in your Bills sheet." /></Card>
      ) : (
        <Card className="overflow-hidden">
          {subs.map((sub, index) => <SubRow key={sub.id} sub={sub} last={index === subs.length - 1} />)}
        </Card>
      )}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

function FinancePageInner() {
  const { data: session, status } = useSession();
  const searchParams = useSearchParams();
  const initialTab = (searchParams.get('tab') as Tab) || 'overview';
  const [activeTab, setActiveTab] = useState<Tab>(initialTab);
  const [refreshCount, setRefreshCount] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const refreshEpoch = useRef(0);
  const refreshWaiter = useRef<((epoch: number) => void) | null>(null);
  const [txSearch, setTxSearch] = useState('');
  const [txCategory, setTxCategory] = useState('All');
  const [txCategories, setTxCategories] = useState<string[]>(['All']);
  const [subscriptionCount, setSubscriptionCount] = useState<number | null>(null);
  const [subsFailed, setSubsFailed] = useState(false);
  const [openBill, setOpenBill] = useState<Bill | null>(null);

  // ── Log Score modal ──────────────────────────────────────────────────────
  const [showAddScore, setShowAddScore] = useState(false);
  const [scoreForm, setScoreForm] = useState({ date: '', score: '', bureau: 'Experian', source: 'Credit Karma', notes: '' });
  const [scoreSaving, setScoreSaving] = useState(false);
  const [scoreError, setScoreError] = useState('');

  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/New_York' });

  async function handleAddScore() {
    setScoreError('');
    if (!scoreForm.score || !scoreForm.date) { setScoreError('Score and date are required.'); return; }
    setScoreSaving(true);
    try {
      const res = await fetch('/api/finance/credit', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(scoreForm),
      });
      if (!res.ok) { const d = await res.json(); throw new Error(d.error || 'Failed'); }
      setShowAddScore(false);
      setScoreForm({ date: today, score: '', bureau: 'Experian', source: 'Credit Karma', notes: '' });
      setRefreshCount(c => c + 1);
    } catch (e: unknown) { setScoreError(e instanceof Error ? e.message : 'Something went wrong.'); }
    finally { setScoreSaving(false); }
  }

  const onRefreshDone = useCallback((epoch: number) => {
    refreshWaiter.current?.(epoch);
  }, []);

  const handleRefresh = useCallback(() => {
    if (refreshWaiter.current) return Promise.resolve();
    setSyncing(true);
    clearFinanceCache();
    const epoch = refreshEpoch.current + 1;
    refreshEpoch.current = epoch;
    setRefreshCount(epoch);
    return new Promise<void>((resolve) => {
      const finish = (seen?: number) => {
        if (seen != null && seen !== epoch) return;
        if (refreshEpoch.current !== epoch) return;
        refreshWaiter.current = null;
        setSyncing(false);
        resolve();
      };
      refreshWaiter.current = finish;
      window.setTimeout(() => finish(), 20000);
    });
  }, []);

  useEffect(() => {
    let active = true;
    freshFetch('/api/finance/subscriptions', { fresh: refreshCount > 0 })
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        if (responseGate(data) || !Array.isArray(data?.subscriptions)) {
          setSubsFailed(true);
          return;
        }
        setSubsFailed(false);
        setSubscriptionCount(data.subscriptions.length);
      })
      .catch(() => { if (active) setSubsFailed(true); });
    return () => { active = false; };
  }, [refreshCount]);

  useEffect(() => {
    if (!subsFailed && subscriptionCount === 0 && activeTab === 'subscriptions') setActiveTab('overview');
  }, [subscriptionCount, activeTab, subsFailed]);

  if (status === 'loading') return <div className="min-h-screen flex items-center justify-center bg-black"><Spinner /></div>;
  if (!session) return <div className="min-h-screen flex items-center justify-center bg-black"><p className="text-muted">Please sign in</p></div>;

  const tabs: { id: Tab; label: string }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'budget', label: 'Budget' },
    { id: 'transactions', label: 'Transactions' },
    { id: 'bills', label: 'Bills' },
    { id: 'networth', label: 'Net Worth' },
    { id: 'credit', label: 'Credit' },
    { id: 'heloc', label: 'HELOC' },
    ...(subsFailed || subscriptionCount === null || subscriptionCount > 0
      ? [{ id: 'subscriptions' as Tab, label: 'Subscriptions' }]
      : []),
  ];

  return (
    <div className="fixed inset-0 bg-black flex flex-col overflow-hidden select-none">

      <div className="flex-shrink-0 bg-black border-b border-hairline z-40">
        <div className="page-top px-4 pb-3">
          <h1 className="t-title text-white">Finance</h1>
          {syncing ? <p className="t-micro mt-1 text-amber">Refreshing…</p> : null}
          <div className="mt-3 flex gap-1 overflow-x-auto scrollbar-hide rounded-xl bg-surface-2 p-1">
            {tabs.map(tab => (
              <button key={tab.id} type="button" onClick={() => setActiveTab(tab.id)}
                className={`press flex-shrink-0 rounded-lg px-3 py-1.5 text-[13px] font-medium ${activeTab === tab.id ? 'bg-surface-3 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]' : 'text-muted'}`}>
                {tab.label}
              </button>
            ))}
          </div>
        </div>
        {activeTab === 'transactions' && (
          <div className="bg-black px-4 pt-3 pb-3 space-y-2">
            <div className="relative">
              <Search size={16} strokeWidth={ICON_STROKE} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input type="text" placeholder="Search transactions…" value={txSearch}
                onChange={e => setTxSearch(e.target.value)}
                className="w-full pl-8 pr-9 py-2.5 rounded-xl bg-surface-2 border border-hairline text-base text-secondary placeholder-muted outline-none focus:border-amber" />
              {txSearch && (
                <button type="button" onClick={() => setTxSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted text-sm active:text-white">✕</button>
              )}
            </div>
            <div className="flex gap-2 overflow-x-auto scrollbar-hide pb-0.5">
              {txCategories.map(cat => (
                <button key={cat || 'blank'} type="button" onClick={() => setTxCategory(cat)}
                  className={`flex-shrink-0 text-[11px] font-semibold px-3 py-1.5 rounded-full border transition-colors ${
                    txCategory === cat
                      ? 'bg-amber/15 border-amber/40 text-amber'
                      : 'bg-surface-2 border-hairline text-muted'
                  }`}>
                  {cat || 'Transfer'}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Tab content */}
      <div className="flex-1 overflow-hidden relative bg-black">
        <div className="h-full overflow-y-auto overflow-x-hidden overscroll-contain px-4 pt-4 pb-24 scrollbar-hide">
          <PullToRefresh onRefresh={handleRefresh}>
            {activeTab === 'overview' && <FinanceOverview onRefresh={refreshCount} onRefreshDone={onRefreshDone} onNavigate={(id) => setActiveTab(id as Tab)} />}
            {activeTab === 'budget' && <BudgetTab onRefresh={refreshCount} onRefreshDone={onRefreshDone} />}
            {activeTab === 'transactions' && (
              <TransactionsTab
                onRefresh={refreshCount}
                onRefreshDone={onRefreshDone}
                searchQuery={txSearch}
                selectedCategory={txCategory}
                onCategories={setTxCategories}
              />
            )}
            {activeTab === 'bills' && <BillsTab onRefresh={refreshCount} onRefreshDone={onRefreshDone} onOpenBill={setOpenBill} />}
            {activeTab === 'networth' && <NetWorthTab onRefresh={refreshCount} onRefreshDone={onRefreshDone} />}
            {activeTab === 'credit' && <CreditTab onRefresh={refreshCount} onRefreshDone={onRefreshDone} onLogScore={() => { setScoreForm(f => ({ ...f, date: today })); setShowAddScore(true); }} />}
            {activeTab === 'heloc' && <HelocTab onRefresh={refreshCount} onRefreshDone={onRefreshDone} />}
            {activeTab === 'subscriptions' && <SubscriptionsTab onRefresh={refreshCount} onRefreshDone={onRefreshDone} />}
          </PullToRefresh>
        </div>
      </div>

      {openBill && <BillDetailModal bill={openBill} onClose={() => setOpenBill(null)} />}

      {showAddScore && (
        <Modal
          title="Log Credit Score"
          onClose={() => setShowAddScore(false)}
          headerRight={
            <button type="button" onClick={handleAddScore} disabled={scoreSaving} className="text-base font-semibold text-amber disabled:opacity-40">
              {scoreSaving ? 'Saving…' : 'Save'}
            </button>
          }
        >
          <div className="space-y-3">
            <FormSection>
              <FormRow label="Date" type="date" value={scoreForm.date} onChange={(value) => setScoreForm(f => ({ ...f, date: value }))} />
              <FormRow label="Score" type="number" inputMode="numeric" placeholder="750" min="300" max="850" value={scoreForm.score} onChange={(value) => setScoreForm(f => ({ ...f, score: value }))} />
            </FormSection>
            <FormSection>
              <FormRow label="Bureau" type="select" value={scoreForm.bureau} onChange={(value) => setScoreForm(f => ({ ...f, bureau: value }))} options={['Experian', 'Equifax', 'TransUnion']} />
              <FormRow label="Source" value={scoreForm.source} placeholder="Credit Karma, Experian app…" onChange={(value) => setScoreForm(f => ({ ...f, source: value }))} />
            </FormSection>
            <FormSection>
              <FormRow label="Notes" value={scoreForm.notes} placeholder="Optional" onChange={(value) => setScoreForm(f => ({ ...f, notes: value }))} />
            </FormSection>
            <FormError>{scoreError}</FormError>
          </div>
        </Modal>
      )}

    </div>
  );
}

export default function FinancePage() {
  return (
    <Suspense fallback={null}>
      <FinancePageInner />
    </Suspense>
  );
}