import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { normName } from '@/lib/financeSheet';
import { currentCardBalance, readLatestDailyBalances, readWorkbook } from '@/lib/financeRead';
import { freshRequested } from '@/lib/noStore';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const fetchCache = 'force-no-store';

export async function GET(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.accessToken) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const book = await readWorkbook(session.accessToken, freshRequested(request));
  if (!book) {
    return NextResponse.json({ error: 'Finance sheet is unavailable' }, { status: 502 });
  }

  const daily = await readLatestDailyBalances();
  const accounts = book.debts
    .filter((debt) => {
      const name = normName(debt.name);
      if (name.includes('heloc') || name.includes('mortgage') || name.includes('student') || name.includes('aidvantage')) {
        return false;
      }
      return (debt.creditLimit || 0) > 0;
    })
    .map((debt) => {
      const current = currentCardBalance(debt.name, book.bills, daily);
      return {
        name: debt.name,
        balance: current ? current.amount : Math.abs(debt.balance),
        limit: debt.creditLimit,
        utilization: debt.utilization,
        apr: debt.apr,
        notes: debt.notes,
        ...(current?.asOf ? { asOf: current.asOf } : {}),
      };
    });

  return NextResponse.json({ accounts }, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
}
