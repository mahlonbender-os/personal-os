import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { authOptions } from '@/lib/auth';
import { HEALTH_USER_ID } from '@/lib/healthUser';

export const NO_STORE = { headers: { 'Cache-Control': 'no-store' } };

export function healthDb(): SupabaseClient {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  );
}

export async function requireHealthUser(): Promise<NextResponse | null> {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, ...NO_STORE });
  return null;
}

export { HEALTH_USER_ID };
