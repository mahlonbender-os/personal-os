import { NextResponse } from 'next/server';
import { NO_STORE_HEADERS } from '@/lib/noStore';

type GateSession = { error?: string | null } | null;

/** Null when the sheet can be used. Otherwise a response the route should return as-is. */
export function financeGate(session: GateSession, book: unknown): NextResponse | null {
  if (session?.error === 'RefreshTokenError') {
    return NextResponse.json(
      { error: 'Google sign-in expired', code: 'reauth' },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }
  if (book == null) {
    return NextResponse.json(
      { error: 'Finance sheet is unavailable', code: 'sheet_unavailable' },
      { status: 502, headers: NO_STORE_HEADERS },
    );
  }
  return null;
}
