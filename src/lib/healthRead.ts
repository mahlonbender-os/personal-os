import { ACTIVITY_GOALS } from '@/lib/healthGoals';
import {
  HEALTH_METRICS,
  formatHealthValue,
  metricByKey,
  shownValue,
  type DatedValue,
  type HealthCategoryId,
  type HighlightCard,
  type MetricListItem,
  type RingPeriod,
  type RingSnapshot,
  type SeriesPayload,
  type SeriesPoint,
  type SeriesRange,
  type SummaryPayload,
  type WorkoutRecord,
} from '@/lib/healthMetrics';
import { addCalendarDays, addCalendarMonths, easternToday, weekStart } from '@/lib/dates';
import { deriveSleepInBedHours } from '@/lib/healthIngest';
import { parseHealthNumber } from '@/lib/healthTrends';

export type HealthDay = {
  log_date: string;
  values: Record<string, number | null>;
};

export function parseHealthDay(row: Record<string, unknown>): HealthDay {
  const values: Record<string, number | null> = {};
  for (const metric of HEALTH_METRICS) {
    values[metric.key] = parseHealthNumber(row[metric.key]);
  }
  values.sleep_in_bed_hours = deriveSleepInBedHours(
    values.sleep_in_bed_hours,
    values.sleep_total_hours,
    values.sleep_awake_hours,
  );
  return {
    log_date: String(row.log_date ?? '').slice(0, 10),
    values,
  };
}

export const ROLLING_METRIC_KEYS = new Set([
  'weight_lbs',
  'hrv',
  'resting_heart_rate',
  'sleep_total_hours',
  'sleep_in_bed_hours',
]);

export function rollingAverage(points: SeriesPoint[], windowDays = 7): SeriesPoint[] {
  return points.map((point) => {
    const from = addCalendarDays(point.date, -(windowDays - 1));
    const window = points.filter((item) => item.date >= from && item.date <= point.date);
    const sum = window.reduce((total, item) => total + item.value, 0);
    return { date: point.date, value: window.length ? sum / window.length : point.value };
  });
}

function sumBetween(days: HealthDay[], key: string, from: string, to: string): number {
  let total = 0;
  for (const day of days) {
    if (day.log_date < from || day.log_date > to) continue;
    const value = day.values[key];
    if (value != null && Number.isFinite(value)) total += value;
  }
  return total;
}

function daysInMonth(iso: string): number {
  const [year, month] = iso.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function ringPeriod(days: HealthDay[], from: string, to: string, goalDays: number): RingSnapshot {
  return {
    move: sumBetween(days, 'active_calories', from, to),
    exercise: sumBetween(days, 'activity_minutes', from, to),
    stand: sumBetween(days, 'stand_hours', from, to),
    moveGoal: ACTIVITY_GOALS.moveKcal * goalDays,
    exerciseGoal: ACTIVITY_GOALS.exerciseMinutes * goalDays,
    standGoal: ACTIVITY_GOALS.standHours * goalDays,
  };
}

export function buildSummary(days: HealthDay[], today = easternToday()): SummaryPayload {
  const monthFrom = `${today.slice(0, 7)}-01`;
  const periods: Record<RingPeriod, RingSnapshot> = {
    D: ringPeriod(days, today, today, 1),
    W: ringPeriod(days, weekStart(today), today, 7),
    M: ringPeriod(days, monthFrom, today, daysInMonth(today)),
  };
  const week = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const date = addCalendarDays(today, -offset);
    week.push({
      date,
      move: sumBetween(days, 'active_calories', date, date),
      exercise: sumBetween(days, 'activity_minutes', date, date),
      stand: sumBetween(days, 'stand_hours', date, date),
    });
  }
  const todayRow = days.find((day) => day.log_date === today);
  const day: Record<string, number> = {};
  if (todayRow) {
    for (const metric of HEALTH_METRICS) {
      const stored = todayRow.values[metric.key];
      if (stored == null) continue;
      day[metric.key] = shownValue(metric, stored);
    }
  }
  const latest: Record<string, DatedValue> = {};
  const ordered = [...days].sort((a, b) => b.log_date.localeCompare(a.log_date));
  for (const row of ordered) {
    for (const metric of HEALTH_METRICS) {
      if (latest[metric.key]) continue;
      const stored = row.values[metric.key];
      if (stored == null) continue;
      latest[metric.key] = { value: shownValue(metric, stored), date: row.log_date };
    }
  }
  return { date: today, periods, week, day, latest };
}

export function rangeStart(range: SeriesRange, today: string): string {
  if (range === 'D') return today;
  if (range === 'W') return addCalendarDays(today, -6);
  if (range === 'M') return addCalendarDays(today, -29);
  if (range === '6M') return addCalendarMonths(today, -6);
  return addCalendarMonths(today, -12);
}

export function buildSeries(days: HealthDay[], key: string, range: SeriesRange, today = easternToday()): SeriesPayload | null {
  const metric = metricByKey(key);
  if (!metric) return null;
  const from = rangeStart(range, today);
  const lookback = ROLLING_METRIC_KEYS.has(metric.key) ? addCalendarDays(from, -6) : from;
  const allPoints: SeriesPoint[] = [];
  const ordered = [...days].sort((a, b) => a.log_date.localeCompare(b.log_date));
  for (const row of ordered) {
    if (row.log_date < lookback || row.log_date > today) continue;
    const stored = row.values[metric.key];
    if (stored == null) continue;
    allPoints.push({ date: row.log_date, value: shownValue(metric, stored) });
  }
  const points = allPoints.filter((point) => point.date >= from);
  const values = points.map((point) => point.value);
  const sum = values.reduce((total, value) => total + value, 0);
  const rolling = ROLLING_METRIC_KEYS.has(metric.key)
    ? rollingAverage(allPoints).filter((point) => point.date >= from)
    : null;
  return {
    metric: metric.key,
    label: metric.label,
    unit: metric.unit,
    decimals: metric.decimals,
    bpm: metric.bpm === true,
    color: metric.color,
    range,
    from,
    to: today,
    points,
    rolling,
    min: values.length ? Math.min(...values) : null,
    avg: values.length ? sum / values.length : null,
    max: values.length ? Math.max(...values) : null,
    latest: points.length ? points[points.length - 1] : null,
  };
}

type HighlightSpec = {
  key: string;
  source: 'steps' | 'sleep' | 'resting_heart_rate' | 'hrv' | 'walking_heart_rate' | 'active_calories' | 'weight_lbs' | 'vo2_max';
};

const HIGHLIGHTS: HighlightSpec[] = [
  { key: 'steps', source: 'steps' },
  { key: 'sleep', source: 'sleep' },
  { key: 'resting_heart_rate', source: 'resting_heart_rate' },
  { key: 'hrv', source: 'hrv' },
  { key: 'walking_heart_rate', source: 'walking_heart_rate' },
  { key: 'active_calories', source: 'active_calories' },
  { key: 'weight_lbs', source: 'weight_lbs' },
  { key: 'vo2_max', source: 'vo2_max' },
];

const HIGHLIGHT_WINDOWS: { window: '7d' | '30d' | '90d'; days: number }[] = [
  { window: '7d', days: 7 },
  { window: '30d', days: 30 },
  { window: '90d', days: 90 },
];

function sleepHours(day: HealthDay): number | null {
  const total = day.values.sleep_total_hours;
  if (total != null) return total;
  const minutes = day.values.sleep_duration_minutes;
  return minutes == null ? null : minutes / 60;
}

function highlightValue(day: HealthDay, source: HighlightSpec['source']): number | null {
  if (source === 'sleep') return sleepHours(day);
  const metric = metricByKey(source);
  const stored = day.values[source];
  if (!metric || stored == null) return null;
  return shownValue(metric, stored);
}

function average(values: number[]): number | null {
  if (!values.length) return null;
  return values.reduce((total, value) => total + value, 0) / values.length;
}

export function buildHighlights(days: HealthDay[], today = easternToday()): HighlightCard[] {
  const spanFrom = addCalendarDays(today, -89);
  const cards: HighlightCard[] = [];
  for (const spec of HIGHLIGHTS) {
    const metric = metricByKey(spec.source === 'sleep' ? 'sleep_total_hours' : spec.source);
    if (!metric) continue;
    const windowPoints: SeriesPoint[] = [];
    const ordered = [...days].sort((a, b) => a.log_date.localeCompare(b.log_date));
    for (const day of ordered) {
      if (day.log_date < spanFrom || day.log_date > today) continue;
      const value = highlightValue(day, spec.source);
      if (value == null || !Number.isFinite(value)) continue;
      windowPoints.push({ date: day.log_date, value });
    }
    if (windowPoints.length === 0) continue;
    const averages = HIGHLIGHT_WINDOWS.map(({ window, days: span }) => {
      const from = addCalendarDays(today, -(span - 1));
      const values = windowPoints.filter((point) => point.date >= from).map((point) => point.value);
      const samples = values.length;
      return {
        window,
        samples,
        value: samples >= 3 ? average(values) : null,
      };
    });
    cards.push({
      key: spec.key,
      label: metric.label,
      unit: spec.source === 'sleep' ? 'hr' : metric.unit,
      decimals: spec.source === 'sleep' ? 1 : metric.decimals,
      bpm: metric.bpm === true && spec.source !== 'sleep',
      color: metric.color,
      points: windowPoints,
      averages,
    });
  }
  return cards;
}

export function buildMetricList(days: HealthDay[]): MetricListItem[] {
  const latest = buildSummary(days).latest;
  const items: MetricListItem[] = [];
  for (const metric of HEALTH_METRICS) {
    const found = latest[metric.key];
    if (!found) continue;
    items.push({
      key: metric.key,
      label: metric.label,
      unit: metric.unit,
      category: metric.category,
      decimals: metric.decimals,
      bpm: metric.bpm === true,
      value: found.value,
      date: found.date,
    });
  }
  items.sort((a, b) => a.label.localeCompare(b.label));
  return items;
}

export function metricsInCategory(category: HealthCategoryId, latest: Record<string, DatedValue>): { metric: (typeof HEALTH_METRICS)[number]; value: DatedValue }[] {
  const rows = [];
  for (const metric of HEALTH_METRICS) {
    if (metric.category !== category) continue;
    const value = latest[metric.key];
    if (!value || !Number.isFinite(value.value)) continue;
    rows.push({ metric, value });
  }
  return rows;
}

function finiteOrNull(value: unknown): number | null {
  return parseHealthNumber(value);
}

function roundBpm(value: number | null): number | null {
  return value == null ? null : Math.round(value);
}

export function parseWorkout(row: Record<string, unknown>): WorkoutRecord {
  const duration = finiteOrNull(row.duration_seconds);
  return {
    id: String(row.id ?? ''),
    workout_uuid: String(row.workout_uuid ?? ''),
    workout_date: String(row.workout_date ?? '').slice(0, 10),
    started_at: row.started_at ? String(row.started_at) : '',
    ended_at: row.ended_at ? String(row.ended_at) : null,
    workout_type: String(row.workout_type || 'Workout'),
    duration_seconds: duration == null ? null : Math.round(duration),
    active_kcal: finiteOrNull(row.active_kcal),
    total_kcal: finiteOrNull(row.total_kcal),
    distance_mi: finiteOrNull(row.distance_mi),
    avg_heart_rate: roundBpm(finiteOrNull(row.avg_heart_rate)),
    min_heart_rate: roundBpm(finiteOrNull(row.min_heart_rate)),
    max_heart_rate: roundBpm(finiteOrNull(row.max_heart_rate)),
    elevation_up_ft: finiteOrNull(row.elevation_up_ft),
    is_indoor: typeof row.is_indoor === 'boolean' ? row.is_indoor : null,
    source_name: row.source_name ? String(row.source_name) : null,
  };
}

function isRing(value: unknown): value is RingSnapshot {
  if (!value || typeof value !== 'object') return false;
  const ring = value as RingSnapshot;
  return [ring.move, ring.exercise, ring.stand, ring.moveGoal, ring.exerciseGoal, ring.standGoal]
    .every((item) => typeof item === 'number' && Number.isFinite(item));
}

export function isSummaryPayload(value: unknown): value is SummaryPayload {
  if (!value || typeof value !== 'object') return false;
  const payload = value as SummaryPayload;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(payload.date || '')) return false;
  if (!payload.periods || !isRing(payload.periods.D) || !isRing(payload.periods.W) || !isRing(payload.periods.M)) return false;
  if (!Array.isArray(payload.week) || payload.week.length !== 7) return false;
  if (!payload.day || typeof payload.day !== 'object' || !payload.latest || typeof payload.latest !== 'object') return false;
  return payload.week.every((day) => /^\d{4}-\d{2}-\d{2}$/.test(day?.date || '') && isRing({
    move: day.move,
    exercise: day.exercise,
    stand: day.stand,
    moveGoal: 1,
    exerciseGoal: 1,
    standGoal: 1,
  }));
}

function isPoint(value: unknown): value is SeriesPoint {
  if (!value || typeof value !== 'object') return false;
  const point = value as SeriesPoint;
  return /^\d{4}-\d{2}-\d{2}$/.test(point.date || '') && typeof point.value === 'number' && Number.isFinite(point.value);
}

export function isSeriesPayload(value: unknown): value is SeriesPayload {
  if (!value || typeof value !== 'object') return false;
  const payload = value as SeriesPayload;
  if (!metricByKey(payload.metric)) return false;
  if (payload.range !== 'D' && payload.range !== 'W' && payload.range !== 'M' && payload.range !== '6M' && payload.range !== 'Y') return false;
  if (!Array.isArray(payload.points) || !payload.points.every(isPoint)) return false;
  if (payload.rolling != null && (!Array.isArray(payload.rolling) || !payload.rolling.every(isPoint))) return false;
  return true;
}

const HIGHLIGHT_WINDOW_NAMES = new Set(['7d', '30d', '90d']);

export function isHighlightCard(value: unknown): value is HighlightCard {
  if (!value || typeof value !== 'object') return false;
  const card = value as HighlightCard;
  if (typeof card.key !== 'string' || typeof card.label !== 'string') return false;
  if (!Array.isArray(card.averages) || card.averages.length === 0) return false;
  const averagesOk = card.averages.every((avg) => {
    if (!avg || typeof avg !== 'object') return false;
    if (!HIGHLIGHT_WINDOW_NAMES.has(avg.window)) return false;
    if (typeof avg.samples !== 'number' || !Number.isFinite(avg.samples)) return false;
    return avg.value == null || (typeof avg.value === 'number' && Number.isFinite(avg.value));
  });
  if (!averagesOk) return false;
  return Array.isArray(card.points) && card.points.every(isPoint);
}

export function isMetricList(value: unknown): value is MetricListItem[] {
  if (!Array.isArray(value)) return false;
  return value.every((item) => {
    if (!item || typeof item !== 'object') return false;
    const row = item as MetricListItem;
    return typeof row.key === 'string' && metricByKey(row.key) != null && typeof row.value === 'number' && /^\d{4}-\d{2}-\d{2}$/.test(row.date || '');
  });
}

export function isWorkoutRecord(value: unknown): value is WorkoutRecord {
  if (!value || typeof value !== 'object') return false;
  const row = value as WorkoutRecord;
  return typeof row.id === 'string' && typeof row.workout_type === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.workout_date || '');
}

export function isWorkoutList(value: unknown): value is WorkoutRecord[] {
  return Array.isArray(value) && value.every(isWorkoutRecord);
}

export function isHighlightsResponse(value: unknown): value is { cards: HighlightCard[] } {
  if (!value || typeof value !== 'object') return false;
  const cards = (value as { cards?: unknown }).cards;
  return Array.isArray(cards) && cards.every(isHighlightCard);
}

export function isMetricsResponse(value: unknown): value is { metrics: MetricListItem[] } {
  if (!value || typeof value !== 'object') return false;
  return isMetricList((value as { metrics?: unknown }).metrics);
}

export function isWorkoutsResponse(value: unknown): value is { workouts: WorkoutRecord[] } {
  if (!value || typeof value !== 'object') return false;
  return isWorkoutList((value as { workouts?: unknown }).workouts);
}

export function formatMaybe(value: number | null, decimals: number, bpm = false): string {
  if (value == null || !Number.isFinite(value)) return '—';
  return formatHealthValue(value, { decimals, bpm });
}
