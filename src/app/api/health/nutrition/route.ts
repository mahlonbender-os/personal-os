import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { loadNutritionPayload } from '@/lib/mealLogSheet';
import { freshRequested, NO_STORE_HEADERS } from '@/lib/noStore';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const fetchCache = 'force-no-store';

export async function GET(request: Request) {
  const session = await getServerSession(authOptions);
  if (session?.error === 'RefreshTokenError') {
    return NextResponse.json(
      { error: 'Google sign-in expired', code: 'reauth' },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }
  if (!session?.accessToken) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: NO_STORE_HEADERS });
  }

  try {
    const payload = await loadNutritionPayload(session.accessToken, { fresh: freshRequested(request) });
    return NextResponse.json(payload, { headers: NO_STORE_HEADERS });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Meal log sheet read failed';
    console.error(`[health] meal_log_sheet_failed ${message.slice(0, 180)}`);
    return NextResponse.json(
      { error: 'Meal log sheet is unavailable', code: 'sheet_unavailable' },
      { status: 502, headers: NO_STORE_HEADERS },
    );
  }
}
