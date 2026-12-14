import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { createClient } from '@supabase/supabase-js';
import { easternToday } from '@/lib/dates';
import { buildRetirementPayload, parseRetirementBalance, sumContributionAmounts } from '@/lib/retirement';

export const dynamic = 'force-dynamic';

const USER_ID = 'b0572935-26c9-44b5-8645-229bf5b78743';

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  // Contribution rows used to live on `transactions` with category 401K.
  // Those payroll rows were archived, so a live-table sum is 0 even when
  // balance snapshots exist. Read both, and parse NUMERIC strings.
  const [snapResult, liveResult, archiveResult] = await Promise.all([
    supabase
      .from('retirement_snapshots')
      .select('snapshot_date, balance')
      .eq('user_id', USER_ID)
      .order('snapshot_date', { ascending: true })
      .limit(10000),
    supabase
      .from('transactions')
      .select('id, amount')
      .eq('user_id', USER_ID)
      .eq('category', '401K'),
    supabase
      .from('transactions_archive')
      .select('id, amount')
      .eq('user_id', USER_ID)
      .eq('category', '401K'),
  ]);

  if (snapResult.error) return NextResponse.json({ error: snapResult.error.message }, { status: 500 });
  if (liveResult.error) return NextResponse.json({ error: liveResult.error.message }, { status: 500 });
  const archiveMissing = archiveResult.error?.code === '42P01'
    || /does not exist/i.test(archiveResult.error?.message || '');
  if (archiveResult.error && !archiveMissing) {
    return NextResponse.json({ error: archiveResult.error.message }, { status: 500 });
  }

  const snapshots = (snapResult.data || []).flatMap((row) => {
    const balance = parseRetirementBalance(row.balance);
    if (balance == null) return [];
    return [{ date: String(row.snapshot_date).slice(0, 10), balance }];
  });

  const seen = new Set<string>();
  const amounts: unknown[] = [];
  const archived = archiveMissing ? [] : (archiveResult.data || []);
  for (const row of [...(liveResult.data || []), ...archived]) {
    const id = String(row.id ?? '');
    if (id && seen.has(id)) continue;
    if (id) seen.add(id);
    amounts.push(row.amount);
  }

  return NextResponse.json(
    buildRetirementPayload(snapshots, easternToday(), sumContributionAmounts(amounts)),
    { headers: { 'Cache-Control': 'no-store, max-age=0' } },
  );
}
