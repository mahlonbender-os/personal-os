import { createClient, SupabaseClient } from '@supabase/supabase-js';
import {
  FINANCE_SHEET_SOURCE,
  FINANCE_USER_ID,
  FinanceWorkbook,
  SheetBill,
  SheetTransaction,
  easternToday,
  loadFinanceWorkbook,
  mahlonTransactions,
} from '@/lib/financeSheet';

export function serviceClient(): SupabaseClient {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

export function num(value: unknown): number {
  const n = parseFloat(String(value ?? ''));
  return Number.isFinite(n) ? n : 0;
}

export async function readWorkbook(accessToken?: string | null, fresh = false): Promise<FinanceWorkbook | null> {
  if (!accessToken) return null;
  try {
    return await loadFinanceWorkbook(accessToken, { fresh });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'sheet read failed';
    console.error(`[finance] sheet_read_failed ${message}`);
    return null;
  }
}

function snapshotTxn(row: {
  id: string;
  date: string;
  merchant: string | null;
  account: string | null;
  amount: unknown;
  category: string | null;
  month: string | null;
}): SheetTransaction {
  const date = String(row.date || '').slice(0, 10);
  return {
    id: row.id,
    date,
    merchant: row.merchant || '',
    account: row.account || '',
    amount: num(row.amount),
    category: row.category || '',
    month: row.month || date.slice(0, 7),
    owner: '',
    type: '',
    origin: '',
    status: '',
    notes: '',
    source: FINANCE_SHEET_SOURCE,
  };
}

async function snapshotTransactions(): Promise<SheetTransaction[]> {
  const supabase = serviceClient();
  const { data, error } = await supabase
    .from('transactions')
    .select('id, date, merchant, account, amount, category, month')
    .eq('user_id', FINANCE_USER_ID)
    .eq('source', FINANCE_SHEET_SOURCE)
    .order('date', { ascending: false });
  if (error) {
    console.error(`[finance] snapshot_tx_failed ${error.message}`);
    return [];
  }
  return (data || []).map(snapshotTxn);
}

/** Sheet rows when Google is reachable, otherwise the last finance_sheet snapshot. Never the abandoned sheet. */
export async function readTransactions(accessToken?: string | null, fresh = false): Promise<SheetTransaction[]> {
  const book = await readWorkbook(accessToken, fresh);
  if (book) return book.transactions;
  return snapshotTransactions();
}

export interface HistoryPoint {
  date: string;
  net_worth: number;
  assets: number;
  liabilities: number;
  mahlon_net_worth: number;
}

export async function readNetWorthHistory(book: FinanceWorkbook | null): Promise<{
  history: HistoryPoint[];
  source: 'daily' | 'balances';
}> {
  const supabase = serviceClient();
  const { data, error } = await supabase
    .from('net_worth_daily')
    .select('snapshot_date, total_assets, total_liabilities, net_worth, mahlon_net_worth, balances')
    .eq('user_id', FINANCE_USER_ID)
    .order('snapshot_date', { ascending: true });

  if (!error && data && data.length > 0) {
    const history = data.map((row) => {
      const balances = row.balances && typeof row.balances === 'object'
        ? row.balances as Record<string, unknown>
        : {};
      const netWorth = num(row.net_worth);
      const bjs = num(balances["Capital One BJ's"] ?? balances['Capital One BJ’s']);
      const bree = num(balances['Bree HELOC Share']);
      const mahlon = row.mahlon_net_worth == null || row.mahlon_net_worth === ''
        ? netWorth + bjs + bree
        : num(row.mahlon_net_worth);
      return {
        date: String(row.snapshot_date).slice(0, 10),
        net_worth: netWorth,
        assets: num(row.total_assets),
        liabilities: num(row.total_liabilities),
        mahlon_net_worth: mahlon,
      };
    }).filter((point) => /^\d{4}-\d{2}-\d{2}$/.test(point.date));
    if (history.length > 0) return { history, source: 'daily' };
  }

  const snaps = (book?.balances || []).filter((snap) => snap.complete);
  return {
    source: 'balances',
    history: snaps.map((snap) => ({
      date: snap.date,
      net_worth: snap.netWorth,
      assets: snap.totalAssets,
      liabilities: snap.totalLiabilities,
      mahlon_net_worth: snap.mahlonNetWorth,
    })),
  };
}

export function billPayload(bill: FinanceWorkbook['bills'][number]) {
  return {
    id: bill.id,
    name: bill.name,
    category: bill.category,
    amount: bill.amount,
    due_day: bill.dueDay,
    due_date: bill.dueDate,
    payment_account: bill.paidFrom,
    status: 'Upcoming',
    amount_type: bill.amountType,
    owner: bill.owner,
    notes: bill.notes,
    autopay: bill.autopay,
    fund_from_heloc: bill.fundFromHeloc,
    current_balance: bill.currentBalance,
    balance_as_of: bill.balanceAsOf,
  };
}

/** Trimmed, case-insensitive match. Curly apostrophes fold so BJ's still matches. */
export function balanceMatchKey(name: string): string {
  return name.replace(/[\u2018\u2019\u201B\u2032]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();
}

export type DailyBalances = {
  date: string;
  balances: Record<string, number>;
};

function numericBalances(raw: unknown): Record<string, number> {
  let record: unknown = raw;
  if (typeof raw === 'string') {
    try { record = JSON.parse(raw); } catch { return {}; }
  }
  if (!record || typeof record !== 'object') return {};
  const out: Record<string, number> = {};
  for (const [key, value] of Object.entries(record as Record<string, unknown>)) {
    if (value == null || value === '') continue;
    const n = parseFloat(String(value));
    if (Number.isFinite(n)) out[key] = n;
  }
  return out;
}

function slashDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.slice(0, 10));
  if (!match) return iso;
  return `${Number(match[2])}/${Number(match[3])}/${match[1]}`;
}

export function lookupDailyBalance(balances: Record<string, number>, name: string): number | null {
  const key = balanceMatchKey(name);
  if (!key) return null;
  for (const [label, value] of Object.entries(balances)) {
    if (balanceMatchKey(label) !== key || !Number.isFinite(value)) continue;
    return value;
  }
  return null;
}

function balanceNotTracked(value: string): boolean {
  return value.toLowerCase().includes('not tracked');
}

function isMortgageName(name: string, category = ''): boolean {
  return balanceMatchKey(`${name} ${category}`).includes('mortgage');
}

export type CardBalanceBill = {
  name: string;
  category?: string | null;
  amount: number;
  amount_type?: string | null;
  current_balance?: number | null;
  balance_as_of?: string | null;
  card_balance?: boolean;
};

/**
 * Varies card bills: sheet Current Balance (including 0), then the latest daily
 * snapshot keyed by bill name, then leave the bill as Varies. "not tracked" and
 * mortgage rows are left unchanged.
 */
export function applyBillCardBalance<T extends CardBalanceBill>(bill: T, daily: DailyBalances | null): T {
  const type = String(bill.amount_type || '');
  if (!type.toLowerCase().startsWith('var')) return bill;
  if (isMortgageName(bill.name, bill.category || '')) return bill;
  const asOf = String(bill.balance_as_of || '');
  if (balanceNotTracked(asOf)) return bill;
  if (typeof bill.current_balance === 'number' && Number.isFinite(bill.current_balance)) {
    return { ...bill, amount: bill.current_balance, card_balance: true, balance_as_of: asOf };
  }
  if (!daily) return bill;
  const found = lookupDailyBalance(daily.balances, bill.name);
  if (found == null) return bill;
  return { ...bill, amount: Math.abs(found), card_balance: true, balance_as_of: slashDate(daily.date) };
}

/** Current balance for a debt-tab card, using the same sources as a Varies card bill. */
export function currentCardBalance(name: string, bills: SheetBill[], daily: DailyBalances | null): { amount: number; asOf: string } | null {
  const bill = bills.find((row) => balanceMatchKey(row.name) === balanceMatchKey(name));
  if (bill && balanceNotTracked(bill.balanceAsOf)) return null;
  if (bill && isMortgageName(bill.name, bill.category)) return null;
  if (bill && bill.amountType.toLowerCase().startsWith('var') && bill.currentBalance != null && Number.isFinite(bill.currentBalance)) {
    return { amount: Math.abs(bill.currentBalance), asOf: bill.balanceAsOf };
  }
  if (!daily) return null;
  const found = lookupDailyBalance(daily.balances, name);
  if (found == null) return null;
  return { amount: Math.abs(found), asOf: slashDate(daily.date) };
}

/** Newest net_worth_daily row. A failed read leaves card bills on the sheet value only. */
export async function readLatestDailyBalances(): Promise<DailyBalances | null> {
  try {
    const supabase = serviceClient();
    const { data, error } = await supabase
      .from('net_worth_daily')
      .select('snapshot_date, balances')
      .eq('user_id', FINANCE_USER_ID)
      .order('snapshot_date', { ascending: false })
      .limit(1);
    if (error) {
      console.error(`[finance] daily_balances_failed ${String(error.message || '').slice(0, 180)}`);
      return null;
    }
    const row = data?.[0];
    if (!row) return null;
    const date = String(row.snapshot_date || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
    return { date, balances: numericBalances(row.balances) };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'daily balances failed';
    console.error(`[finance] daily_balances_failed ${message.slice(0, 180)}`);
    return null;
  }
}

export function upcomingBills(book: FinanceWorkbook, today = easternToday()) {
  return book.bills
    .filter((bill) => bill.active && (!bill.dueDate || bill.dueDate >= addDays(today, -1)))
    .map((bill) => billPayload(bill))
    .sort((a, b) => (a.due_date || '9999').localeCompare(b.due_date || '9999') || a.name.localeCompare(b.name));
}

function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + days));
  const year = utc.getUTCFullYear();
  const month = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const day = String(utc.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export { mahlonTransactions };

export type EquityPoint = {
  date: string;
  homeValue: number;
  mortgage: number;
  heloc: number;
  equity: number;
};

function absOrNull(value: unknown): number | null {
  if (value == null || value === '') return null;
  const n = parseFloat(String(value));
  return Number.isFinite(n) ? Math.abs(n) : null;
}

function pickBalance(balances: Record<string, unknown>, pred: (name: string) => boolean): number | null {
  for (const [key, value] of Object.entries(balances)) {
    if (!pred(key.toLowerCase())) continue;
    const amount = absOrNull(value);
    if (amount != null) return amount;
  }
  return null;
}

function equityPoint(date: string, balances: Record<string, unknown>): EquityPoint | null {
  const homeValue = pickBalance(balances, (name) => name.includes('home') && !name.includes('equity'));
  const mortgage = pickBalance(balances, (name) => name.includes('mortgage'));
  const heloc = pickBalance(balances, (name) => name.includes('heloc') && !name.includes('share'));
  if (homeValue == null || mortgage == null || heloc == null) return null;
  const day = date.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  return { date: day, homeValue, mortgage, heloc, equity: homeValue - mortgage - heloc };
}

/** Home, mortgage, and HELOC from daily balance JSON, then the finance sheet. Read only. */
export async function readEquityHistory(book: FinanceWorkbook | null): Promise<EquityPoint[]> {
  const supabase = serviceClient();
  const { data, error } = await supabase
    .from('net_worth_daily')
    .select('snapshot_date, balances')
    .eq('user_id', FINANCE_USER_ID)
    .order('snapshot_date', { ascending: true });

  if (!error && data && data.length > 0) {
    const points = data
      .map((row) => {
        const balances = row.balances && typeof row.balances === 'object'
          ? row.balances as Record<string, unknown>
          : null;
        if (!balances) return null;
        return equityPoint(String(row.snapshot_date || ''), balances);
      })
      .filter((point): point is EquityPoint => point != null);
    if (points.length > 0) return points;
  }

  return (book?.balances || [])
    .map((snap) => {
      const balances: Record<string, unknown> = { ...(snap.columns || {}) };
      for (const account of snap.accounts || []) balances[account.name] = account.value;
      const namedHeloc = Object.keys(balances).some((key) => {
        const name = key.toLowerCase();
        return name.includes('heloc') && !name.includes('share');
      });
      if (!namedHeloc && snap.helocValue != null) balances.HELOC = snap.helocValue;
      return equityPoint(snap.date, balances);
    })
    .filter((point): point is EquityPoint => point != null);
}
