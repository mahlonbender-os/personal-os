import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const CALENDAR = 'https://www.googleapis.com/calendar/v3';

function logGoogleError(label: string, status: number | undefined, message: string) {
  console.error(label, message || 'unknown', status !== undefined ? `status=${status}` : '');
}

export async function DELETE(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.accessToken) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const eventId = searchParams.get('eventId');
    const calendarId = searchParams.get('calendarId') || 'primary';

    if (!eventId) {
      return NextResponse.json({ error: 'Event ID required' }, { status: 400 });
    }

    const res = await fetch(
      `${CALENDAR}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${session.accessToken}` },
      },
    );

    if (!res.ok && res.status !== 204) {
      let message = res.statusText;
      try {
        const payload = await res.json();
        message = payload?.error?.message || message;
      } catch {
        message = res.statusText;
      }
      logGoogleError('Delete event error:', res.status, message);
      return NextResponse.json({ error: message || 'Failed to delete event' }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    const err = error as Error;
    logGoogleError('Delete event error:', undefined, err.message);
    return NextResponse.json({ error: err.message || 'Failed to delete event' }, { status: 500 });
  }
}
