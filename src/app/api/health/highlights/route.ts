import { NextResponse } from 'next/server';
import { addCalendarDays, easternToday } from '@/lib/dates';
import { loadHealthDays } from '@/lib/healthLoad';
import { buildHighlights } from '@/lib/healthRead';
import { NO_STORE, requireHealthUser } from '@/lib/healthServer';

export const dynamic = 'force-dynamic';

export async function GET() {
  const denied = await requireHealthUser();
  if (denied) return denied;

  const today = easternToday();
  const since = addCalendarDays(today, -89);
  const { days, error } = await loadHealthDays(today, since);
  if (error) return NextResponse.json({ error }, { status: 500, ...NO_STORE });
  return NextResponse.json({ cards: buildHighlights(days, today) }, NO_STORE);
}
