import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { MonthlyRow, activeMonths, easternYearMonth, mahlonTransactions, monthTitle } from '@/lib/financeSheet';
import { readWorkbook } from '@/lib/financeRead';
import { financeGate } from '@/lib/financeGate';
import { freshRequested, NO_STORE_HEADERS } from '@/lib/noStore';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const fetchCache = 'force-no-store';

type BudgetItem = {
  category: string;
  section: 'income' | 'essentials' | 'discretionary';
  budget: number;
  actual: number;
  remaining: number;
  over: number;
  percent: number;
};

const ESSENTIALS = new Set([
  'Groceries',
  'Knox',
  'Housing',
  'Utilities',
  'Insurance',
  'Transportation',
  'Health/Gym',
  'Debt Interest',
  'Subscriptions',
]);

export async function GET(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.accessToken) {
    return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
  }

  const book = await readWorkbook(session.accessToken, freshRequested(request));
  const blocked = financeGate(session, book);
  if (blocked || !book) {
    return blocked ?? NextResponse.json(
      { error: 'Finance sheet is unavailable', code: 'sheet_unavailable' },
      { status: 502, headers: NO_STORE_HEADERS },
    );
  }

  const { searchParams } = new URL(request.url);
  const requested = searchParams.get('month');
  const currentMonth = easternYearMonth();
  const rowByMonth = new Map(book.monthly.map((row) => [row.month, row]));
  const monthKeys = new Set(activeMonths(book).map((row) => row.month));
  monthKeys.add(currentMonth);
  const availableMonths = Array.from(monthKeys).sort((a, b) => b.localeCompare(a));
  const targetKey = requested && monthKeys.has(requested) ? requested : currentMonth;
  const target = rowByMonth.get(targetKey) ?? emptyMonth(targetKey, book.categoryBudgets);

  const housingActual = mahlonTransactions(book.transactions)
    .filter((tx) => tx.category === 'Housing' && tx.amount < 0 && tx.month === target.month)
    .reduce((sum, tx) => sum + Math.abs(tx.amount), 0);

  let items = budgetItems(target, book.categoryBudgets).map((item) => (
    item.category === 'Housing' ? withActual(item, housingActual) : item
  ));
  if (housingActual > 0 && !items.some((item) => item.category === 'Housing')) {
    const budget = book.categoryBudgets.Housing ?? 0;
    items = [...items, withActual({
      category: 'Housing',
      section: 'essentials',
      budget,
      actual: 0,
      remaining: 0,
      over: 0,
      percent: 0,
    }, housingActual)];
  }

  const incomeItems = items.filter((item) => item.section === 'income');

  return NextResponse.json({
    month: target.month,
    currentMonth,
    availableMonths,
    items,
    totalIncomeBudget: incomeItems.reduce((sum, item) => sum + item.budget, 0),
    totalIncomeActual: target.income,
    totalExpenseBudget: target.totalBudget,
    totalExpenseActual: target.spending,
    projectedCashFlow: target.income - target.totalBudget,
    actualCashFlow: target.net,
    savingsRate: target.savingsRate,
    breeSpending: target.breeSpending,
    interestFees: target.interestFees,
    extraIncomeCategories: [],
  }, { headers: NO_STORE_HEADERS });
}

function withActual(item: BudgetItem, actual: number): BudgetItem {
  const budget = item.budget;
  return {
    ...item,
    actual,
    remaining: Math.max(0, budget - actual),
    over: Math.max(0, actual - budget),
    percent: budget > 0 ? Math.min(Math.round((actual / budget) * 100), 999) : (actual > 0 ? 100 : 0),
  };
}

function emptyMonth(month: string, budgets: Record<string, number>): MonthlyRow {
  let totalBudget = 0;
  Object.entries(budgets).forEach(([name, value]) => {
    if (name === 'Housing' || !Number.isFinite(value)) return;
    totalBudget += value;
  });
  return {
    month,
    label: monthTitle(month),
    income: 0,
    spending: 0,
    interestFees: 0,
    net: 0,
    savingsRate: null,
    budgetedCatSpend: 0,
    totalBudget,
    budgetRemaining: totalBudget,
    categories: {},
    breeSpending: 0,
    hasData: false,
  };
}

function budgetItems(month: MonthlyRow, budgets: Record<string, number>): BudgetItem[] {
  const items: BudgetItem[] = Object.keys({ ...budgets, ...month.categories }).map((category) => {
    const budget = budgets[category] ?? 0;
    const actual = month.categories[category] ?? 0;
    const section = ESSENTIALS.has(category) ? 'essentials' as const : 'discretionary' as const;
    return {
      category,
      section,
      budget,
      actual,
      remaining: Math.max(0, budget - actual),
      over: Math.max(0, actual - budget),
      percent: budget > 0 ? Math.min(Math.round((actual / budget) * 100), 999) : (actual > 0 ? 100 : 0),
    };
  }).filter((item) => item.budget > 0 || item.actual > 0);

  if (month.income > 0) {
    items.unshift({
      category: 'Income',
      section: 'income',
      budget: 0,
      actual: month.income,
      remaining: 0,
      over: 0,
      percent: 100,
    });
  }
  if (month.interestFees > 0 && !items.some((item) => item.category === 'Interest & Fees')) {
    items.push({
      category: 'Interest & Fees',
      section: 'essentials',
      budget: 0,
      actual: month.interestFees,
      remaining: 0,
      over: month.interestFees,
      percent: 100,
    });
  }
  return items;
}
