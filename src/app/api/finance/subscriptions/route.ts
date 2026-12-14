import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { readWorkbook } from '@/lib/financeRead';
import { financeGate } from '@/lib/financeGate';
import { freshRequested, NO_STORE_HEADERS } from '@/lib/noStore';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const fetchCache = 'force-no-store';

export async function GET(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!session.accessToken) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const book = await readWorkbook(session.accessToken, freshRequested(request));
  const blocked = financeGate(session, book);
  if (blocked || !book) {
    return blocked ?? NextResponse.json(
      { error: 'Finance sheet is unavailable', code: 'sheet_unavailable' },
      { status: 502, headers: NO_STORE_HEADERS },
    );
  }

  const subscriptions = book.bills
    .filter((bill) => bill.category === 'Subscriptions' && bill.active)
    .map((bill) => ({
      id: bill.id,
      name: bill.name,
      amount: parseFloat(String(bill.amount)),
      billing_cycle: 'monthly' as const,
      next_charge_date: bill.dueDate,
      category: 'Subscriptions',
      is_active: true,
      notes: bill.notes,
      payment_account: bill.paidFrom,
      autopay: bill.autopay,
    }))
    .sort((a, b) => (a.next_charge_date || '9999').localeCompare(b.next_charge_date || '9999') || a.name.localeCompare(b.name));

  return NextResponse.json({ subscriptions }, { headers: NO_STORE_HEADERS });
}
