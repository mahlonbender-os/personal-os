import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { applyAutoAmounts, type BillAmountRow } from '@/lib/billAmounts';
import { applyBillCardBalance, readLatestDailyBalances, readWorkbook, serviceClient, upcomingBills } from '@/lib/financeRead';
import { FINANCE_USER_ID, easternToday } from '@/lib/financeSheet';
import { financeGate } from '@/lib/financeGate';
import { freshRequested, NO_STORE_HEADERS } from '@/lib/noStore';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const fetchCache = 'force-no-store';

/** Live amounts for Varies bills. A failed read leaves the list exactly as built. */
async function readBillAmounts(): Promise<BillAmountRow[] | null> {
  try {
    const supabase = serviceClient();
    const { data, error } = await supabase
      .from('bill_amounts')
      .select('bill_name, amount, due_date, source, as_of')
      .eq('user_id', FINANCE_USER_ID);
    if (error) {
      console.error(`[finance] bill_amounts_read_failed ${String(error.message || 'read failed').slice(0, 180)}`);
      return null;
    }
    return (data || []).map((row) => ({
      bill_name: row.bill_name,
      amount: row.amount,
      due_date: row.due_date,
      source: row.source,
      as_of: row.as_of,
    }));
  } catch (err) {
    const message = err instanceof Error ? err.message : 'read failed';
    console.error(`[finance] bill_amounts_read_failed ${message.slice(0, 180)}`);
    return null;
  }
}

export async function GET(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.accessToken) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const today = easternToday();
  const book = await readWorkbook(session.accessToken, freshRequested(request));
  const blocked = financeGate(session, book);
  if (blocked || !book) {
    return blocked ?? NextResponse.json(
      { error: 'Finance sheet is unavailable', code: 'sheet_unavailable' },
      { status: 502, headers: NO_STORE_HEADERS },
    );
  }

  const bills = upcomingBills(book, today);
  const mine = bills.filter((bill) => bill.owner.trim().toLowerCase() !== 'bree');
  const bree = bills.filter((bill) => bill.owner.trim().toLowerCase() === 'bree');
  const [amounts, daily] = await Promise.all([readBillAmounts(), readLatestDailyBalances()]);
  const withBalances = <T extends Parameters<typeof applyBillCardBalance>[0]>(rows: T[]) => (
    applyAutoAmounts(rows.map((bill) => applyBillCardBalance(bill, daily)), amounts, today)
  );
  return NextResponse.json(
    {
      bills: withBalances(mine),
      breeBills: withBalances(bree),
    },
    { headers: NO_STORE_HEADERS },
  );
}
