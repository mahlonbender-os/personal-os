import { NextResponse } from 'next/server';
import { buildLiftsPayload } from '@/lib/healthLifts';
import { loadLiftSessions, loadLiftSets } from '@/lib/healthLoad';
import { NO_STORE, requireHealthUser } from '@/lib/healthServer';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const denied = await requireHealthUser();
  if (denied) return denied;

  const [sessions, sets] = await Promise.all([loadLiftSessions(), loadLiftSets()]);
  const error = sessions.error || sets.error;
  if (error) return NextResponse.json({ error }, { status: 500, ...NO_STORE });

  const payload = buildLiftsPayload(sessions.sessions, sets.sets);
  const id = new URL(request.url).searchParams.get('id');
  if (id) {
    const session = payload.sessions.find((item) => item.id === id)
      ?? (() => {
        const raw = sessions.sessions.find((item) => item.id === id);
        if (!raw) return null;
        const sessionSets = sets.sets.filter((set) => set.session_id === id);
        return {
          ...raw,
          sets: sessionSets,
          volume_lbs: sessionSets.reduce((sum, set) => sum + ((set.weight_lbs ?? 0) * (set.reps ?? 0)), 0),
        };
      })();
    if (!session) return NextResponse.json({ error: 'Not found' }, { status: 404, ...NO_STORE });
    return NextResponse.json({ session }, NO_STORE);
  }

  return NextResponse.json(payload, NO_STORE);
}
