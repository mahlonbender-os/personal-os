import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { createClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';

const USER_ID = 'b0572935-26c9-44b5-8645-229bf5b78743';
const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' };

function getSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

type FuelWrite = {
  date: string;
  gallons: number | null;
  price_per_gallon: number | null;
  total_cost: number | null;
  odometer: number | null;
  station: string | null;
  notes: string | null;
  full_tank?: boolean;
};

function bad(message: string) {
  return NextResponse.json({ error: message }, { status: 400 });
}

function readNumber(value: unknown): number | null | undefined {
  if (value == null || value === '') return null;
  const n = parseFloat(String(value));
  return Number.isFinite(n) ? n : undefined;
}

function readInt(value: unknown): number | null | undefined {
  if (value == null || value === '') return null;
  const n = parseInt(String(value), 10);
  return Number.isFinite(n) ? n : undefined;
}

function readText(value: unknown): string | null {
  if (value == null) return null;
  const text = String(value).trim();
  return text || null;
}

function parseFuelBody(body: unknown): FuelWrite | NextResponse {
  if (!body || typeof body !== 'object') return bad('Invalid fuel entry');
  const row = body as Record<string, unknown>;
  const date = typeof row.date === 'string' ? row.date.slice(0, 10) : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return bad('Date is invalid');
  const gallons = readNumber(row.gallons);
  const price = readNumber(row.price_per_gallon);
  const total = readNumber(row.total_cost);
  const odometer = readInt(row.odometer);
  if (gallons === undefined) return bad('Gallons are invalid');
  if (price === undefined) return bad('Price per gallon is invalid');
  if (total === undefined) return bad('Total is invalid');
  if (odometer === undefined) return bad('Odometer is invalid');
  if (row.full_tank != null && typeof row.full_tank !== 'boolean') return bad('Filled to full is invalid');
  const entry: FuelWrite = {
    date,
    gallons,
    price_per_gallon: price,
    total_cost: total,
    odometer,
    station: readText(row.station),
    notes: readText(row.notes),
  };
  if (typeof row.full_tank === 'boolean') entry.full_tank = row.full_tank;
  return entry;
}

function columnMissing(error: { message?: string; code?: string } | null): boolean {
  if (!error) return false;
  const message = String(error.message || '');
  const code = String(error.code || '');
  return /full_tank/i.test(message) || code === 'PGRST204' || code === '42703';
}

function withoutFullTank(entry: FuelWrite): Omit<FuelWrite, 'full_tank'> {
  const { full_tank, notes, ...rest } = entry;
  if (full_tank !== false) return { ...rest, notes };
  if (/not full|partial/i.test(notes || '')) return { ...rest, notes };
  return { ...rest, notes: notes ? `${notes} Not full` : 'Not full' };
}

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('vehicle_fuel')
    .select('*')
    .eq('user_id', USER_ID)
    .order('date', { ascending: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data, { headers: NO_STORE });
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return bad('Invalid fuel entry');
  }
  const parsed = parseFuelBody(body);
  if (parsed instanceof NextResponse) return parsed;

  const supabase = getSupabase();
  const inserted = await supabase
    .from('vehicle_fuel')
    .insert({ ...parsed, user_id: USER_ID })
    .select()
    .single();
  if (!inserted.error) return NextResponse.json(inserted.data, { headers: NO_STORE });
  if (!columnMissing(inserted.error) || parsed.full_tank == null) {
    return NextResponse.json({ error: inserted.error.message }, { status: 500 });
  }

  const retry = await supabase
    .from('vehicle_fuel')
    .insert({ ...withoutFullTank(parsed), user_id: USER_ID })
    .select()
    .single();
  if (retry.error) return NextResponse.json({ error: retry.error.message }, { status: 500 });
  return NextResponse.json(retry.data, { headers: NO_STORE });
}

export async function PUT(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const id = new URL(request.url).searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return bad('Invalid fuel entry');
  }
  const parsed = parseFuelBody(body);
  if (parsed instanceof NextResponse) return parsed;

  const supabase = getSupabase();
  const updated = await supabase
    .from('vehicle_fuel')
    .update(parsed)
    .eq('id', id)
    .eq('user_id', USER_ID)
    .select()
    .single();
  if (!updated.error) return NextResponse.json(updated.data, { headers: NO_STORE });
  if (!columnMissing(updated.error) || parsed.full_tank == null) {
    return NextResponse.json({ error: updated.error.message }, { status: 500 });
  }

  const retry = await supabase
    .from('vehicle_fuel')
    .update(withoutFullTank(parsed))
    .eq('id', id)
    .eq('user_id', USER_ID)
    .select()
    .single();
  if (retry.error) return NextResponse.json({ error: retry.error.message }, { status: 500 });
  return NextResponse.json(retry.data, { headers: NO_STORE });
}

export async function DELETE(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const id = new URL(request.url).searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 });
  const supabase = getSupabase();
  const { error } = await supabase
    .from('vehicle_fuel')
    .delete()
    .eq('id', id)
    .eq('user_id', USER_ID);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true }, { headers: NO_STORE });
}
