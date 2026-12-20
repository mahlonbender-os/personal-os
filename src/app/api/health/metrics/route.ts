import { NextResponse } from 'next/server';
import { easternToday } from '@/lib/dates';
import { loadHealthDays } from '@/lib/healthLoad';
import { buildMetricList } from '@/lib/healthRead';
import { NO_STORE, requireHealthUser } from '@/lib/healthServer';

export const dynamic = 'force-dynamic';

export async function GET() {
  const denied = await requireHealthUser();
  if (denied) return denied;

  const today = easternToday();
  const { days, error } = await loadHealthDays(today);
  if (error) return NextResponse.json({ error }, { status: 500, ...NO_STORE });
  return NextResponse.json({ metrics: buildMetricList(days) }, NO_STORE);
}
