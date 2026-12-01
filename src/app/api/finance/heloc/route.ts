import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { buildHelocHistory, firstApr, helocAsOf, helocBalance, helocDebt } from '@/lib/financeSheet';
import { readTransactions, readWorkbook } from '@/lib/financeRead';
import { freshRequested, NO_STORE_HEADERS } from '@/lib/noStore';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const fetchCache = 'force-no-store';

export async function GET(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const fresh = freshRequested(request);
  const [book, transactions] = await Promise.all([
    readWorkbook(session.accessToken, fresh),
    readTransactions(session.accessToken, fresh),
  ]);

  const balance = book ? helocBalance(book) : 0;
  const debt = book ? helocDebt(book) : undefined;
  const complete = book?.latestBalance;

  return NextResponse.json({
    transactions: buildHelocHistory(transactions, balance),
    balance,
    creditLimit: debt?.creditLimit ?? null,
    apr: firstApr(debt?.apr),
    breeHelocShare: complete?.breeHelocShare ?? 0,
    mahlonHelocShare: complete?.mahlonHelocShare ?? 0,
    asOf: book ? helocAsOf(book) : null,
  }, { headers: NO_STORE_HEADERS });
}
