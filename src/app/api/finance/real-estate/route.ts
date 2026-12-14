import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { helocBalance, normName } from '@/lib/financeSheet';
import { readEquityHistory, readWorkbook } from '@/lib/financeRead';
import { freshRequested, NO_STORE_HEADERS } from '@/lib/noStore';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const fetchCache = 'force-no-store';

export async function GET(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.accessToken) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const book = await readWorkbook(session.accessToken, freshRequested(request));
  const latest = book?.latestBalance;
  if (!book || !latest) {
    return NextResponse.json({ error: 'Finance sheet is unavailable' }, { status: 502 });
  }

  const find = (needle: string, skip?: string) => {
    const hit = latest.accounts.find((account) => {
      const name = normName(account.name);
      if (skip && name.includes(skip)) return false;
      return name.includes(needle);
    });
    return hit ? Math.abs(hit.value) : null;
  };

  const equityHistory = await readEquityHistory(book);

  return NextResponse.json({
    homeValue: find('home', 'equity'),
    helocBalance: helocBalance(book),
    primaryMortgage: find('mortgage'),
    lastUpdated: latest.date,
    equityHistory,
  }, { headers: NO_STORE_HEADERS });
}
