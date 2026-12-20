import { easternDateFromHealthPoint, easternToday, healthTimestamp } from '@/lib/dates';
import { HEALTH_USER_ID } from '@/lib/healthUser';

const KG_TO_LB = 2.2046226218;
const KM_PER_MILE = 1.609344;
const MILES_PER_KM = 0.621371;
const FEET_PER_METER = 3.280839895;

const NON_METRIC_FIELDS = new Set(['user_id', 'log_date', 'source', 'raw_payload']);

const METRIC_ALIASES: Record<string, string> = {
  apple_standtime: 'apple_stand_time',
  walking_heart_rate: 'walking_heart_rate_average',
  environmental_audio: 'environmental_audio_exposure',
  headphone_audio: 'headphone_audio_exposure',
};

export type OverlapWorkoutRow = {
  workout_uuid: string;
  workout_type: string;
  started_at: string;
};

export type HealthIngestDb = {
  from: (table: string) => {
    upsert: (
      values: Record<string, unknown>,
      options: { onConflict: string },
    ) => Promise<{ error: { message: string } | null }>;
  };
  findOverlappingWorkouts: (args: {
    userId: string;
    workoutType: string;
    startedAt: string;
    windowMs: number;
  }) => Promise<{ data: OverlapWorkoutRow[]; error: { message: string } | null }>;
};

export type IngestPlan = {
  mode: 'v2' | 'flat';
  metricNames: string[];
  workoutTypes: string[];
  logs: Record<string, unknown>[];
  workouts: Record<string, unknown>[];
  flatSkipped: boolean;
  flatDate: string | null;
};

type Bucket = { units: string; points: Record<string, unknown>[] };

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

/** Wrist temperature is usually an absolute reading. A small Celsius number is a delta from baseline. */
function toWristFahrenheit(qty: number, units: string): number {
  const celsius = units.includes('celsius') || units.includes('degc') || units === 'c' || units.includes('°c');
  if (!celsius) return qty;
  if (Math.abs(qty) < 15) return (qty * 9) / 5;
  return (qty * 9) / 5 + 32;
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
  if (units.includes('kj') || units.includes('kilojoule')) return qty / 4.184;
  return qty;
}

const MILE_STEP_MAX = 0.00068;

export function toKilometers(qty: number, units: string, steps?: number | null): number {
  const u = units.toLowerCase().trim();
  if (u.includes('kilometer') || u.includes('km')) return qty;
  if (u.includes('mile') || u === 'mi' || /\bmi\b/.test(u)) return qty * KM_PER_MILE;
  if (u.includes('meter') || u === 'm' || /\bm\b/.test(u)) return qty / 1000;
  if (u.includes('yard') || /\byd\b/.test(u)) return qty * 0.0009144;
  if (u.includes('foot') || u.includes('feet') || /\bft\b/.test(u)) return qty * 0.0003048;
  // Missing or unrecognized units: infer from distance per step when steps exist.
  // Typical mile/step is ~0.0005–0.0006; typical km/step is ~0.0008–0.001.
  if (steps != null && Number.isFinite(steps) && steps > 0) {
    return qty / steps < MILE_STEP_MAX ? qty * KM_PER_MILE : qty;
  }
  // Live HAE has been storing true kilometers; do not inflate when steps are absent.
  return qty;
}

/** Apple Watch often omits InBed. Time in bed is asleep plus awake. */
export function deriveSleepInBedHours(
  inBedHours: number | null,
  sleepTotalHours: number | null,
  sleepAwakeHours: number | null,
): number | null {
  if (inBedHours != null && Number.isFinite(inBedHours) && inBedHours > 0) return inBedHours;
  if (sleepTotalHours == null || !Number.isFinite(sleepTotalHours)) return inBedHours;
  return Number((sleepTotalHours + (sleepAwakeHours ?? 0)).toFixed(2));
}

export function isOtherWorkoutType(workoutType: string): boolean {
  const name = workoutType.trim().toLowerCase().replace(/[\s_-]+/g, '');
  return name === 'other' || name === 'hkworkoutactivitytypeother' || name.endsWith('activitytypeother');
}

export function toMiles(qty: number, units: string): number {
  const u = units.toLowerCase();
  if (u.includes('kilometer') || u.includes('km')) return qty * MILES_PER_KM;
  if (u.includes('mile') || /\bmi\b/.test(u)) return qty;
  if (u.includes('meter') || u === 'm' || /\bm\b/.test(u)) return qty / 1609.344;
  if (u.includes('yard') || /\byd\b/.test(u)) return qty / 1760;
  if (u.includes('foot') || u.includes('feet') || /\bft\b/.test(u)) return qty / 5280;
  return qty;
}

function toFeet(qty: number, units: string): number {
  const u = units.toLowerCase();
  if (u.includes('meter') || u === 'm' || /\bm\b/.test(u)) return qty * FEET_PER_METER;
  return qty;
}

function toFeetPerSecond(qty: number, units: string): number {
  const u = units.toLowerCase().replace(/\s+/g, '');
  if (u.includes('m/s') || u.includes('mps') || u.includes('meter')) return qty * FEET_PER_METER;
  return qty;
}

function toMinutes(qty: number, units: string): number {
  const u = units.toLowerCase();
  if (u.includes('ms') || u.includes('millisecond')) return qty / 60000;
  if (u.includes('hour') || u === 'h' || u === 'hr' || /\bhr\b/.test(u)) return qty * 60;
  if (u.includes('sec') || u === 's') return qty / 60;
  return qty;
}

function toInches(qty: number, units: string): number {
  const u = units.toLowerCase();
  if (u.includes('cm') || u.includes('centimeter')) return qty / 2.54;
  if (u.includes('mm') || u.includes('millimeter')) return qty / 25.4;
  if (u.includes('meter') || u === 'm' || /\bm\b/.test(u)) return qty * 39.37007874;
  return qty;
}

function toMph(qty: number, units: string): number {
  const u = units.toLowerCase().replace(/\s+/g, '');
  if (u.includes('km/h') || u.includes('kmh') || u.includes('kph')) return qty * MILES_PER_KM;
  if (u.includes('m/s') || u.includes('mps')) return qty * 2.236936;
  return qty;
}

function toMeters(qty: number, units: string): number {
  const u = units.toLowerCase();
  if (u.includes('kilometer') || u.includes('km')) return qty * 1000;
  if (u.includes('mile') || /\bmi\b/.test(u)) return qty * 1609.344;
  if (u.includes('foot') || u.includes('feet') || /\bft\b/.test(u)) return qty * 0.3048;
  if (u.includes('yard') || /\byd\b/.test(u)) return qty * 0.9144;
  if (u.includes('cm') || u.includes('centimeter')) return qty / 100;
  return qty;
}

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

function canonicalName(name: string): string {
  const key = name.trim().toLowerCase();
  return METRIC_ALIASES[key] || key;
}

function take(
  mm: Record<string, Bucket>,
  name: string,
  how: 'sum' | 'avg' | 'latest',
  convert: (qty: number, units: string) => number,
): number | null {
  const bucket = mm[name];
  if (!bucket) return null;
  const qty = how === 'sum' ? qtySum(bucket) : how === 'avg' ? qtyAvg(bucket) : qtyLatest(bucket);
  if (qty == null) return null;
  const next = convert(qty, bucket.units);
  return Number.isFinite(next) ? next : null;
}

function rounded(value: number | null): number | null {
  return value == null ? null : Math.round(value);
}

function readMeasure(value: unknown): { qty: number; units: string } | null {
  if (typeof value === 'number' && Number.isFinite(value)) return { qty: value, units: '' };
  if (typeof value === 'string') {
    const qty = finite(value);
    return qty == null ? null : { qty, units: '' };
  }
  if (Array.isArray(value)) {
    let sum = 0;
    let units = '';
    let any = false;
    for (const item of value) {
      const parsed = readMeasure(item);
      if (!parsed) continue;
      sum += parsed.qty;
      units = units || parsed.units;
      any = true;
    }
    return any ? { qty: sum, units } : null;
  }
  if (value && typeof value === 'object') {
    const rec = value as Record<string, unknown>;
    const qty = finite(rec.qty ?? rec.value ?? rec.quantity);
    if (qty == null) return null;
    return { qty, units: unitsOf(rec.units) };
  }
  return null;
}

function firstMeasure(record: Record<string, unknown>, keys: string[]): { qty: number; units: string } | null {
  for (const key of keys) {
    if (record[key] == null) continue;
    const parsed = readMeasure(record[key]);
    if (parsed) return parsed;
  }
  return null;
}

function heartStats(record: Record<string, unknown>): { avg: number | null; min: number | null; max: number | null } {
  const direct = {
    avg: finite(record.avgHeartRate ?? record.averageHeartRate),
    min: finite(record.minHeartRate),
    max: finite(record.maxHeartRate),
  };
  const raw = record.heartRate ?? record.heart_rate;
  if (Array.isArray(raw)) {
    const nums = raw
      .map((item) => {
        if (typeof item === 'number') return finite(item);
        if (item && typeof item === 'object') {
          const point = item as Record<string, unknown>;
          return finite(point.qty ?? point.bpm ?? point.value ?? point.Avg);
        }
        return null;
      })
      .filter((value): value is number => value != null && value > 0 && value < 300);
    if (nums.length) {
      const sum = nums.reduce((total, value) => total + value, 0);
      return {
        avg: direct.avg ?? sum / nums.length,
        min: direct.min ?? Math.min(...nums),
        max: direct.max ?? Math.max(...nums),
      };
    }
  } else if (raw && typeof raw === 'object') {
    const hr = raw as Record<string, unknown>;
    return {
      avg: finite(hr.avg ?? hr.Avg ?? hr.average) ?? direct.avg,
      min: finite(hr.min ?? hr.Min) ?? direct.min,
      max: finite(hr.max ?? hr.Max) ?? direct.max,
    };
  }
  return direct;
}

function readDurationSeconds(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.round(value);
  const parsed = readMeasure(value);
  if (!parsed) return null;
  const units = parsed.units.toLowerCase();
  if (units.includes('min')) return Math.round(parsed.qty * 60);
  if (units.includes('hour') || units === 'hr') return Math.round(parsed.qty * 3600);
  return Math.round(parsed.qty);
}

function readIndoor(record: Record<string, unknown>): boolean | null {
  const value = record.isIndoor ?? record.indoor;
  if (typeof value === 'boolean') return value;
  if (value === 'true' || value === 1) return true;
  if (value === 'false' || value === 0) return false;
  const location = String(record.location ?? '').toLowerCase();
  if (location.includes('indoor')) return true;
  if (location.includes('outdoor')) return false;
  return null;
}

function readSource(value: unknown): string | null {
  if (typeof value === 'string' && value.trim()) return value.trim().slice(0, 200);
  if (value && typeof value === 'object' && 'name' in value) {
    const name = (value as { name?: unknown }).name;
    if (typeof name === 'string' && name.trim()) return name.trim().slice(0, 200);
  }
  return null;
}

function num(...vals: unknown[]): number | null {
  for (const value of vals) {
    const parsed = finite(value);
    if (parsed != null) return parsed;
  }
  return null;
}

function int(...vals: unknown[]): number | null {
  const parsed = num(...vals);
  return parsed == null ? null : Math.round(parsed);
}

function v2Envelope(body: unknown): Record<string, unknown> | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const data = (body as { data?: unknown }).data;
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const record = data as Record<string, unknown>;
  if (Array.isArray(record.metrics) || Array.isArray(record.workouts)) return record;
  return null;
}

function planLogs(metrics: unknown[]): { names: string[]; logs: Record<string, unknown>[] } {
  const names = Array.from(new Set(metrics.map((metric) => {
    if (!metric || typeof metric !== 'object') return '';
    return String((metric as { name?: unknown }).name || '');
  }).filter(Boolean))).sort();

  const dateMap: Record<string, Record<string, Bucket>> = {};
  for (const metric of metrics) {
    if (!metric || typeof metric !== 'object') continue;
    const rawName = String((metric as { name?: unknown }).name || '');
    if (!rawName) continue;
    const name = canonicalName(rawName);
    const units = unitsOf((metric as { units?: unknown }).units);
    const points = Array.isArray((metric as { data?: unknown }).data)
      ? (metric as { data: unknown[] }).data
      : [];
    for (const point of points) {
      if (!point || typeof point !== 'object') continue;
      const dateStr = easternDateFromHealthPoint((point as { date?: unknown }).date);
      if (!dateStr) continue;
      if (!dateMap[dateStr]) dateMap[dateStr] = {};
      if (!dateMap[dateStr][name]) dateMap[dateStr][name] = { units, points: [] };
      if (!dateMap[dateStr][name].units && units) dateMap[dateStr][name].units = units;
      dateMap[dateStr][name].points.push(point as Record<string, unknown>);
    }
  }

  const logs: Record<string, unknown>[] = [];
  for (const logDate of Object.keys(dateMap).sort()) {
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
    const hrAvgVals = hrData.map((d) => parseFloat(String(d.Avg))).filter((n) => !Number.isNaN(n));
    const hrMinVals = hrData.map((d) => parseFloat(String(d.Min))).filter((n) => !Number.isNaN(n));
    const hrMaxVals = hrData.map((d) => parseFloat(String(d.Max))).filter((n) => !Number.isNaN(n));
    const hrAvg = hrAvgVals.length > 0
      ? hrAvgVals.reduce((a, b) => a + b, 0) / hrAvgVals.length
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

    const distanceQty = qtySum(bucket('walking_running_distance'));
    const distanceUnits = bucket('walking_running_distance')?.units || '';

    const record = withoutNulls({
      user_id: HEALTH_USER_ID,
      log_date: logDate,
      source: 'health_auto_export',

      steps: int(qtySum(bucket('step_count'))),
      active_calories: int(activeCals),
      total_calories: int(totalCals),
      bmr: num(basalCals),
      distance_km: distanceQty == null ? null : toKilometers(distanceQty, distanceUnits, qtySum(bucket('step_count'))),
      flights_climbed: int(qtySum(bucket('flights_climbed'))),
      activity_minutes: int(qtySum(bucket('apple_exercise_time'))),
      stand_hours: int(qtySum(bucket('apple_stand_hour'))),

      stand_minutes: rounded(take(mm, 'apple_stand_time', 'sum', toMinutes)),
      move_minutes: rounded(take(mm, 'apple_move_time', 'sum', toMinutes)),
      daylight_minutes: rounded(take(mm, 'time_in_daylight', 'sum', toMinutes)),
      physical_effort: take(mm, 'physical_effort', 'avg', (qty) => qty),
      walking_heart_rate: take(mm, 'walking_heart_rate_average', 'avg', (qty) => qty),
      cardio_recovery: take(mm, 'heart_rate_recovery_one_minute', 'avg', (qty) => qty),
      wrist_temperature: take(mm, 'apple_sleeping_wrist_temperature', 'latest', toWristFahrenheit),
      breathing_disturbances: take(mm, 'breathing_disturbances', 'sum', (qty) => qty),
      waist_in: take(mm, 'waist_circumference', 'latest', toInches),
      walking_speed_mph: take(mm, 'walking_speed', 'avg', toMph),
      walking_step_length_in: take(mm, 'walking_step_length', 'avg', toInches),
      walking_asymmetry_pct: take(mm, 'walking_asymmetry_percentage', 'avg', toPercent),
      walking_double_support_pct: take(mm, 'walking_double_support_percentage', 'avg', toPercent),
      stair_speed_up: take(mm, 'stair_speed_up', 'avg', toFeetPerSecond),
      stair_speed_down: take(mm, 'stair_speed_down', 'avg', toFeetPerSecond),
      six_min_walk_distance: take(mm, 'six_minute_walking_test_distance', 'latest', toMeters),
      environmental_audio_db: take(mm, 'environmental_audio_exposure', 'avg', (qty) => qty),
      headphone_audio_db: take(mm, 'headphone_audio_exposure', 'avg', (qty) => qty),
      mindful_minutes: rounded(take(mm, 'mindful_minutes', 'sum', toMinutes)),

      sleep_total_hours: hasSleep ? ((sleep.deep + sleep.rem + sleep.core) || null) : null,
      sleep_core_hours: hasSleep ? (sleep.core || null) : null,
      sleep_deep_hours: hasSleep ? (sleep.deep || null) : null,
      sleep_rem_hours: hasSleep ? (sleep.rem || null) : null,
      sleep_awake_hours: hasSleep ? (sleep.awake || null) : null,
      sleep_in_bed_hours: hasSleep
        ? deriveSleepInBedHours(
          sleep.inBed || null,
          (sleep.deep + sleep.rem + sleep.core) || null,
          sleep.awake || null,
        )
        : null,
      sleep_duration_minutes: hasSleep ? (Math.round((sleep.deep + sleep.rem + sleep.core) * 60) || null) : null,

      heart_rate_avg: hrAvg,
      heart_rate_min: hrMin,
      heart_rate_max: hrMax,
      resting_heart_rate: int(qtyLatest(bucket('resting_heart_rate'))),
      hrv: num(qtyAvg(bucket('heart_rate_variability'))),

      spo2: num(qtyAvg(bucket('blood_oxygen_saturation'))),
      respiratory_rate: num(qtyAvg(bucket('respiratory_rate'))),
      vo2_max: num(qtyLatest(bucket('vo2_max'))),

      weight_lbs: weight == null ? null : toPounds(weight, bucket('weight_body_mass')?.units || ''),
      bmi,
      body_fat_pct: fat == null ? null : toPercent(fat, bucket('body_fat_percentage')?.units || ''),
      lean_body_mass_lbs: lean == null ? null : toPounds(lean, bucket('lean_body_mass')?.units || ''),
      blood_pressure_systolic: systolic,
      blood_pressure_diastolic: diastolic,
      blood_glucose: glucose == null ? null : toMgDl(glucose, bucket('blood_glucose')?.units || ''),
      body_temperature: temp == null ? null : toFahrenheit(temp, bucket('body_temperature')?.units || ''),
      water_ml: water == null ? null : toMilliliters(water, bucket('dietary_water')?.units || ''),
      calories_dietary: energy == null ? null : toKcal(energy, bucket('dietary_energy')?.units || ''),
      protein_g: protein == null ? null : toGrams(protein, bucket('protein')?.units || ''),
      carbs_g: carbs == null ? null : toGrams(carbs, bucket('carbohydrates')?.units || ''),
      fat_g: fatGrams == null ? null : toGrams(fatGrams, bucket('total_fat')?.units || ''),
    });

    if (!hasAnyMappedMetric(record)) continue;
    logs.push(record);
  }

  return { names, logs };
}

function planWorkouts(workouts: unknown[]): { types: string[]; rows: Record<string, unknown>[] } {
  const types: string[] = [];
  const rows: Record<string, unknown>[] = [];
  for (const item of workouts) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const workout = item as Record<string, unknown>;
    const workoutType = String(workout.name || workout.activityType || workout.workoutActivityType || 'Workout').trim() || 'Workout';
    if (isOtherWorkoutType(workoutType)) continue;
    const startRaw = workout.start ?? workout.startDate ?? workout.start_time;
    const explicit = String(workout.id || workout.uuid || workout.workoutUUID || '').trim();
    const workoutUuid = explicit || (startRaw != null && String(startRaw).trim() ? `${workoutType}|${String(startRaw)}` : '');
    const startedAt = healthTimestamp(startRaw);
    const workoutDate = easternDateFromHealthPoint(startRaw);
    if (!workoutUuid || !startedAt || !workoutDate) continue;

    const endRaw = workout.end ?? workout.endDate ?? workout.end_time;
    const endedAt = healthTimestamp(endRaw);
    const active = firstMeasure(workout, ['activeEnergyBurned', 'activeEnergy']);
    const total = firstMeasure(workout, ['totalEnergy', 'totalEnergyBurned']);
    const distance = firstMeasure(workout, ['distance']);
    const elevation = firstMeasure(workout, ['elevationUp', 'elevationAscended']);
    const heart = heartStats(workout);
    const indoor = readIndoor(workout);

    types.push(workoutType);
    rows.push(withoutNulls({
      user_id: HEALTH_USER_ID,
      workout_uuid: workoutUuid,
      workout_date: workoutDate,
      started_at: startedAt,
      ended_at: endedAt,
      workout_type: workoutType,
      duration_seconds: readDurationSeconds(workout.duration),
      active_kcal: active ? toKcal(active.qty, active.units) : null,
      total_kcal: total ? toKcal(total.qty, total.units) : null,
      distance_mi: distance ? toMiles(distance.qty, distance.units) : null,
      avg_heart_rate: heart.avg,
      min_heart_rate: heart.min,
      max_heart_rate: heart.max,
      elevation_up_ft: elevation ? toFeet(elevation.qty, elevation.units) : null,
      is_indoor: indoor,
      source_name: readSource(workout.source ?? workout.sourceName),
      updated_at: new Date().toISOString(),
    }));
  }
  return { types, rows };
}

function planFlat(body: Record<string, unknown>): IngestPlan {
  const rawDate = body.date ?? body.log_date ?? '';
  const logDate = easternDateFromHealthPoint(rawDate) ?? easternToday();
  const record = withoutNulls({
    user_id: HEALTH_USER_ID,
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
    sleep_in_bed_hours: deriveSleepInBedHours(
      num(body.sleep_in_bed_hours, body.sleepInBed),
      num(body.sleep_total_hours, body.sleepTotal),
      num(body.sleep_awake_hours, body.sleepAwake),
    ),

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
    return {
      mode: 'flat',
      metricNames: ['legacy-flat'],
      workoutTypes: [],
      logs: [],
      workouts: [],
      flatSkipped: true,
      flatDate: logDate,
    };
  }

  return {
    mode: 'flat',
    metricNames: ['legacy-flat'],
    workoutTypes: [],
    logs: [record],
    workouts: [],
    flatSkipped: false,
    flatDate: logDate,
  };
}

export function planHealthIngest(body: unknown): IngestPlan {
  const data = v2Envelope(body);
  if (data) {
    const metrics = Array.isArray(data.metrics) ? data.metrics : [];
    const workouts = Array.isArray(data.workouts) ? data.workouts : [];
    const logs = planLogs(metrics);
    const planned = planWorkouts(workouts);
    return {
      mode: 'v2',
      metricNames: logs.names,
      workoutTypes: planned.types,
      logs: logs.logs,
      workouts: planned.rows,
      flatSkipped: false,
      flatDate: null,
    };
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return planFlat({});
  }
  return planFlat(body as Record<string, unknown>);
}
