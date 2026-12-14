import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const CALENDAR = 'https://www.googleapis.com/calendar/v3';

function logGoogleError(label: string, status: number | undefined, message: string) {
  console.error(label, message || 'unknown', status !== undefined ? `status=${status}` : '');
}

async function googleJson(token: string, url: string, init?: RequestInit) {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });
  if (!res.ok) {
    let message = res.statusText;
    try {
      const body = await res.json();
      message = body?.error?.message || message;
    } catch {
      message = res.statusText;
    }
    const error = new Error(message) as Error & { status?: number };
    error.status = res.status;
    throw error;
  }
  if (res.status === 204) return null;
  return res.json();
}

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.accessToken) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const daysAhead = parseInt(searchParams.get('days') || '14', 10);
    const token = session.accessToken;

    const now = new Date();
    const future = new Date();
    future.setDate(future.getDate() + daysAhead);

    const calList = await googleJson(token, `${CALENDAR}/users/me/calendarList`);
    const calendars = calList?.items || [];
    const allEvents: Record<string, unknown>[] = [];

    for (const cal of calendars) {
      if (!cal?.id) continue;
      try {
        const params = new URLSearchParams({
          timeMin: now.toISOString(),
          timeMax: future.toISOString(),
          singleEvents: 'true',
          orderBy: 'startTime',
          maxResults: '50',
        });
        const eventsResponse = await googleJson(
          token,
          `${CALENDAR}/calendars/${encodeURIComponent(cal.id)}/events?${params}`,
        );
        const events = eventsResponse?.items || [];
        events.forEach((event: any) => {
          allEvents.push({
            id: event.id,
            calendarId: cal.id,
            calendarName: cal.summary,
            calendarColor: cal.backgroundColor,
            title: event.summary || '(No title)',
            description: event.description || null,
            location: event.location || null,
            start: event.start?.dateTime || event.start?.date,
            end: event.end?.dateTime || event.end?.date,
            allDay: !event.start?.dateTime,
            status: event.status,
            htmlLink: event.htmlLink,
          });
        });
      } catch (error) {
        const err = error as Error & { status?: number };
        logGoogleError(`Error fetching calendar ${cal.id}:`, err.status, err.message);
      }
    }

    allEvents.sort((a, b) => new Date(String(a.start)).getTime() - new Date(String(b.start)).getTime());
    return NextResponse.json({ events: allEvents, calendars });
  } catch (error) {
    const err = error as Error & { status?: number };
    logGoogleError('Calendar events error:', err.status, err.message);
    return NextResponse.json({ error: err.message || 'Failed to fetch events' }, { status: 500 });
  }
}
