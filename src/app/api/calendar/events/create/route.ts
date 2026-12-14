import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const CALENDAR = 'https://www.googleapis.com/calendar/v3';

function logGoogleError(label: string, status: number | undefined, message: string) {
  console.error(label, message || 'unknown', status !== undefined ? `status=${status}` : '');
}

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.accessToken) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const body = await request.json();
    const { title, description, location, start, end, allDay, calendarId } = body;
    const event: Record<string, unknown> = {
      summary: title,
      description: description || undefined,
      location: location || undefined,
    };

    if (allDay) {
      event.start = { date: start };
      event.end = { date: end };
    } else {
      event.start = { dateTime: start, timeZone: 'America/New_York' };
      event.end = { dateTime: end, timeZone: 'America/New_York' };
    }

    const id = encodeURIComponent(calendarId || 'primary');
    const res = await fetch(`${CALENDAR}/calendars/${id}/events`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(event),
    });

    if (!res.ok) {
      let message = res.statusText;
      try {
        const payload = await res.json();
        message = payload?.error?.message || message;
      } catch {
        message = res.statusText;
      }
      logGoogleError('Create event error:', res.status, message);
      return NextResponse.json({ error: message || 'Failed to create event' }, { status: 500 });
    }

    const created = await res.json();
    return NextResponse.json({ event: created });
  } catch (error) {
    const err = error as Error;
    logGoogleError('Create event error:', undefined, err.message);
    return NextResponse.json({ error: err.message || 'Failed to create event' }, { status: 500 });
  }
}
