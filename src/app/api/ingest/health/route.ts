import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { easternDateFromHealthPoint, easternToday } from '@/lib/dates';

export const dynamic = 'force-dynamic';

const USER_ID = 'b0572935-26c9-44b5-8645-229bf5b78743';
const KG_TO_LB = 2.2046226218;

const NON_METRIC_FIELDS = new Set(['user_id', 'log_date', 'source', 'raw_payload']);

function hasAnyMappedMetric(record: object): boolean {
  return Object.entries(record).some(([key, value]) => {
    if (NON_METRIC_FIELDS.has(key)) return false;
    if (typeof value === 'number') return Number.isFinite(value);
    return value !== null && value !== undefined && value !== '';
  });
}

function finite(value: unknown): number | null {
  const n = parseFloat(String(value ?? ''));
  return Number.isFinite(n) ? n : null;
}

/** Drop nulls so an upsert cannot wipe a column that already has a value. */
function withoutNulls(record: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if (value === null || value === undefined || value === '') continue;
    out[key] = value;
  }
  return out;
}

function unitsOf(units: unknown): string {
  return typeof units === 'string' ? units.toLowerCase() : '';
}

function toPounds(qty: number, units: string): number {
  if (units.includes('kg')) return qty * KG_TO_LB;
  return qty;
}

function toPercent(qty: number, units: string): number {
  const fraction = qty > 0 && qty <= 1;
  if (units.includes('%') || units.includes('percent')) {
    return fraction && qty < 1 ? qty * 100 : qty;
  }
  return fraction ? qty * 100 : qty;
}

function toMilliliters(qty: number, units: string): number {
  if (units.includes('ml') || units.includes('millil')) return qty;
  if (units === 'l' || units.includes('liter') || units.includes('litre')) return qty * 1000;
  if (units.includes('fl') || units.includes('ounce') || units === 'oz') return qty * 29.5735295625;
  if (units.includes('cup')) return qty * 240;
  return qty;
}

function toFahrenheit(qty: number, units: string): number {
  const celsius = units.includes('celsius') || units.includes('degc') || units === 'c' || units.includes('°c');
  return celsius ? (qty * 9) / 5 + 32 : qty;
}

function toMgDl(qty: number, units: string): number {
  if (units.includes('mmol')) return qty * 18.0182;
  return qty;
}

function toGrams(qty: number, units: string): number {
  if (units.includes('oz') || units.includes('ounce')) return qty * 28.3495;
  return qty;
}

function toKcal(qty: number, units: string): number {
  if (units.includes('kj')) return qty / 4.184;
  return qty;
}

type Bucket = { units: string; points: Record<string, unknown>[] };

function qtyValues(bucket: Bucket | undefined): number[] {
  if (!bucket) return [];
  return bucket.points
    .map((point) => finite(point.qty))
    .filter((value): value is number => value != null);
}

function qtySum(bucket: Bucket | undefined): number | null {
  const vals = qtyValues(bucket);
  if (!vals.length) return null;
  return vals.reduce((sum, value) => sum + value, 0);
}

function qtyAvg(bucket: Bucket | undefined): number | null {
  const vals = qtyValues(bucket);
  if (!vals.length) return null;
  return vals.reduce((sum, value) => sum + value, 0) / vals.length;
}

function qtyLatest(bucket: Bucket | undefined): number | null {
  const vals = qtyValues(bucket);
  return vals.length ? vals[vals.length - 1] : null;
}

export async function POST(request: Request) {
  const authHeader = request.headers.get('authorization');
  const bearerSecret = authHeader?.replace(/^Bearer\s+/i, '').trim();
  const customSecret = request.headers.get('x-ingest-secret');
  const provided = bearerSecret || customSecret;

  if (provided !== process.env.HEALTH_INGEST_SECRET) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: any;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  const num = (...vals: any[]): number | null => {
    for (const v of vals) {
      const n = parseFloat(v);
      if (!isNaN(n)) return n;
    }
    return null;
  };

  const int = (...vals: any[]): number | null => {
    const n = num(...vals);
    return n === null ? null : Math.round(n);
  };

  if (body?.data?.metrics && Array.isArray(body.data.metrics)) {
    const metrics: any[] = body.data.metrics;
    const names = Array.from(new Set(metrics.map((metric) => String(metric?.name || '')).filter(Boolean))).sort();
    console.log('[health ingest] metric names', names.join(', '));

    const dateMap: Record<string, Record<string, Bucket>> = {};

    for (const metric of metrics) {
      const name = String(metric?.name || '');
      if (!name) continue;
      const units = unitsOf(metric?.units);
      for (const point of (metric.data || [])) {
        const dateStr = easternDateFromHealthPoint(point?.date);
        if (!dateStr) continue;
        if (!dateMap[dateStr]) dateMap[dateStr] = {};
        if (!dateMap[dateStr][name]) dateMap[dateStr][name] = { units, points: [] };
        dateMap[dateStr][name].points.push(point);
      }
    }

    const dates = Object.keys(dateMap);
    if (dates.length === 0) {
      return NextResponse.json({ ok: true, dates_processed: 0 });
    }

    const upserted: string[] = [];
    const errors: string[] = [];

    for (const logDate of dates) {
      const mm = dateMap[logDate];
      const bucket = (name: string) => mm[name];

      const sleepData = bucket('sleep_analysis')?.points || [];
      const sleep = sleepData.reduce<{ asleep: number; core: number; deep: number; rem: number; awake: number; inBed: number }>(
        (acc, s) => ({
          asleep: acc.asleep + (parseFloat(String(s.asleep ?? '')) || 0),
          core: acc.core + (parseFloat(String(s.core ?? '')) || 0),
          deep: acc.deep + (parseFloat(String(s.deep ?? '')) || 0),
          rem: acc.rem + (parseFloat(String(s.rem ?? '')) || 0),
          awake: acc.awake + (parseFloat(String(s.awake ?? '')) || 0),
          inBed: acc.inBed + (parseFloat(String(s.inBed ?? '')) || 0),
        }),
        { asleep: 0, core: 0, deep: 0, rem: 0, awake: 0, inBed: 0 },
      );
      const hasSleep = sleepData.length > 0;

      const hrData = bucket('heart_rate')?.points || [];
      const hrAvgVals = hrData.map((d: any) => parseFloat(d.Avg)).filter((n: number) => !isNaN(n));
      const hrMinVals = hrData.map((d: any) => parseFloat(d.Min)).filter((n: number) => !isNaN(n));
      const hrMaxVals = hrData.map((d: any) => parseFloat(d.Max)).filter((n: number) => !isNaN(n));
      const hrAvg = hrAvgVals.length > 0
        ? hrAvgVals.reduce((a: number, b: number) => a + b, 0) / hrAvgVals.length
        : null;
      const hrMin = hrMinVals.length > 0 ? Math.min(...hrMinVals) : null;
      const hrMax = hrMaxVals.length > 0 ? Math.max(...hrMaxVals) : null;

      const activeCals = qtySum(bucket('active_energy'));
      const basalCals = qtySum(bucket('basal_energy_burned'));
      const totalCals = activeCals !== null && basalCals !== null
        ? activeCals + basalCals
        : activeCals ?? basalCals;

      const weight = qtyLatest(bucket('weight_body_mass'));
      const lean = qtyLatest(bucket('lean_body_mass'));
      const fat = qtyLatest(bucket('body_fat_percentage'));
      const bmi = qtyLatest(bucket('body_mass_index'));
      const glucose = qtyLatest(bucket('blood_glucose'));
      const temp = qtyLatest(bucket('body_temperature'));
      const water = qtySum(bucket('dietary_water'));
      const energy = qtySum(bucket('dietary_energy'));
      const protein = qtySum(bucket('protein'));
      const carbs = qtySum(bucket('carbohydrates'));
      const fatGrams = qtySum(bucket('total_fat'));

      const bpPoints = bucket('blood_pressure')?.points || [];
      let systolic: number | null = null;
      let diastolic: number | null = null;
      for (let i = bpPoints.length - 1; i >= 0; i -= 1) {
        const point = bpPoints[i];
        const sys = finite(point.systolic ?? point.Systolic);
        const dia = finite(point.diastolic ?? point.Diastolic);
        if (sys != null && dia != null) {
          systolic = sys;
          diastolic = dia;
          break;
        }
      }

      const weightUnits = bucket('weight_body_mass')?.units || '';
      const leanUnits = bucket('lean_body_mass')?.units || '';
      const fatUnits = bucket('body_fat_percentage')?.units || '';
      const glucoseUnits = bucket('blood_glucose')?.units || '';
      const tempUnits = bucket('body_temperature')?.units || '';
      const waterUnits = bucket('dietary_water')?.units || '';
      const energyUnits = bucket('dietary_energy')?.units || '';
      const proteinUnits = bucket('protein')?.units || '';
      const carbUnits = bucket('carbohydrates')?.units || '';
      const fatGramUnits = bucket('total_fat')?.units || '';

      const record = withoutNulls({
        user_id: USER_ID,
        log_date: logDate,
        source: 'health_auto_export',

        steps: int(qtySum(bucket('step_count'))),
        active_calories: int(activeCals),
        total_calories: int(totalCals),
        bmr: num(basalCals),
        distance_km: num(qtySum(bucket('walking_running_distance'))),
        flights_climbed: int(qtySum(bucket('flights_climbed'))),
        activity_minutes: int(qtySum(bucket('apple_exercise_time'))),
        stand_hours: int(qtySum(bucket('apple_stand_hour'))),

        sleep_total_hours: hasSleep ? ((sleep.deep + sleep.rem + sleep.core) || null) : null,
        sleep_core_hours: hasSleep ? (sleep.core || null) : null,
        sleep_deep_hours: hasSleep ? (sleep.deep || null) : null,
        sleep_rem_hours: hasSleep ? (sleep.rem || null) : null,
        sleep_awake_hours: hasSleep ? (sleep.awake || null) : null,
        sleep_in_bed_hours: hasSleep ? (sleep.inBed || null) : null,
        sleep_duration_minutes: hasSleep ? (Math.round((sleep.deep + sleep.rem + sleep.core) * 60) || null) : null,

        heart_rate_avg: hrAvg,
        heart_rate_min: hrMin,
        heart_rate_max: hrMax,
        resting_heart_rate: int(qtyLatest(bucket('resting_heart_rate'))),
        hrv: num(qtyAvg(bucket('heart_rate_variability'))),

        spo2: num(qtyAvg(bucket('blood_oxygen_saturation'))),
        respiratory_rate: num(qtyAvg(bucket('respiratory_rate'))),
        vo2_max: num(qtyLatest(bucket('vo2_max'))),

        weight_lbs: weight == null ? null : toPounds(weight, weightUnits),
        bmi,
        body_fat_pct: fat == null ? null : toPercent(fat, fatUnits),
        lean_body_mass_lbs: lean == null ? null : toPounds(lean, leanUnits),
        blood_pressure_systolic: systolic,
        blood_pressure_diastolic: diastolic,
        blood_glucose: glucose == null ? null : toMgDl(glucose, glucoseUnits),
        body_temperature: temp == null ? null : toFahrenheit(temp, tempUnits),
        water_ml: water == null ? null : toMilliliters(water, waterUnits),
        calories_dietary: energy == null ? null : toKcal(energy, energyUnits),
        protein_g: protein == null ? null : toGrams(protein, proteinUnits),
        carbs_g: carbs == null ? null : toGrams(carbs, carbUnits),
        fat_g: fatGrams == null ? null : toGrams(fatGrams, fatGramUnits),
      });

      if (!hasAnyMappedMetric(record)) continue;

      const { error } = await supabase
        .from('health_logs')
        .upsert(record, { onConflict: 'user_id,log_date' });

      if (error) {
        console.error(`[health ingest] Supabase error for ${logDate}:`, error.message);
        errors.push(logDate);
      } else {
        upserted.push(logDate);
      }
    }

    return NextResponse.json({
      ok: errors.length === 0,
      dates_processed: upserted.length,
      dates: upserted,
      errors,
    });
  }

  console.log('[health ingest] metric names', 'legacy-flat');

  const rawDate = body.date ?? body.log_date ?? '';
  const logDate = easternDateFromHealthPoint(rawDate) ?? easternToday();

  const record = withoutNulls({
    user_id: USER_ID,
    log_date: logDate,
    source: 'apple_watch_shortcut',
    raw_payload: body,

    steps: int(body.steps, body.stepCount),
    active_calories: int(body.active_calories, body.activeCalories),
    total_calories: int(body.total_calories, body.totalCalories),
    bmr: num(body.bmr, body.basalMetabolicRate),
    distance_km: num(body.distance_km, body.distanceKm),
    flights_climbed: int(body.flights_climbed, body.flightsClimbed),
    activity_minutes: int(body.activity_minutes, body.exercise_minutes, body.exerciseTime),
    stand_hours: int(body.stand_hours, body.standHours),

    sleep_duration_minutes: (() => {
      const mins = num(body.sleep_duration_minutes, body.sleepMinutes);
      if (mins !== null) return mins;
      const hrs = num(body.sleep_total_hours, body.sleepTotal);
      return hrs !== null ? Math.round(hrs * 60) : null;
    })(),
    sleep_total_hours: num(body.sleep_total_hours, body.sleepTotal),
    sleep_core_hours: num(body.sleep_core_hours, body.sleepCore),
    sleep_deep_hours: num(body.sleep_deep_hours, body.sleepDeep),
    sleep_rem_hours: num(body.sleep_rem_hours, body.sleepRem),
    sleep_awake_hours: num(body.sleep_awake_hours, body.sleepAwake),
    sleep_in_bed_hours: num(body.sleep_in_bed_hours, body.sleepInBed),

    resting_heart_rate: int(body.resting_heart_rate, body.restingHeartRate),
    heart_rate_avg: num(body.heart_rate_avg, body.heartRateAvg, body.heart_rate),
    heart_rate_min: num(body.heart_rate_min, body.heartRateMin),
    heart_rate_max: num(body.heart_rate_max, body.heartRateMax),
    hrv: num(body.hrv, body.heartRateVariability, body.HRV),

    spo2: num(body.spo2, body.blood_oxygen, body.oxygenSaturation, body.bloodOxygen),
    respiratory_rate: num(body.respiratory_rate, body.respiratoryRate),
    vo2_max: num(body.vo2_max, body.vo2Max, body.VO2Max),

    weight_lbs: num(body.weight_lbs, body.weightLbs),
    bmi: num(body.bmi, body.BMI),
    body_fat_pct: num(body.body_fat_pct, body.bodyFat),
    lean_body_mass_lbs: num(body.lean_body_mass_lbs, body.leanBodyMass),
    blood_pressure_systolic: num(body.blood_pressure_systolic, body.bloodPressureSystolic),
    blood_pressure_diastolic: num(body.blood_pressure_diastolic, body.bloodPressureDiastolic),
    blood_glucose: num(body.blood_glucose, body.bloodGlucose),
    body_temperature: num(body.body_temperature, body.bodyTemperature),
    water_ml: num(body.water_ml, body.hydration),
    calories_dietary: num(body.calories_dietary, body.dietaryCalories),
    protein_g: num(body.protein_g, body.dietaryProtein),
    carbs_g: num(body.carbs_g, body.dietaryCarbohydrates),
    fat_g: num(body.fat_g, body.dietaryFatTotal),
  });

  if (!hasAnyMappedMetric(record)) {
    return NextResponse.json({ ok: true, skipped: true, log_date: logDate, source: 'apple_watch_shortcut' });
  }

  const { error } = await supabase
    .from('health_logs')
    .upsert(record, { onConflict: 'user_id,log_date' });

  if (error) {
    console.error('[health ingest] Supabase error:', error.message);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, log_date: logDate, source: 'apple_watch_shortcut' });
}
