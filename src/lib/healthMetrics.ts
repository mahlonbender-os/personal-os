export type HealthCategoryId =
  | 'activity'
  | 'heart'
  | 'sleep'
  | 'body'
  | 'mobility'
  | 'hearing'
  | 'mindfulness'
  | 'nutrition';

export type MetricDef = {
  key: string;
  label: string;
  unit: string;
  category: HealthCategoryId;
  decimals: number;
  bpm?: boolean;
  color: string;
  /** Stored column -> number shown on screen. Distance is stored in km. */
  toDisplay?: (stored: number) => number;
};

const MILES_PER_KM = 0.621371;

export const HEALTH_CATEGORIES: { id: HealthCategoryId; label: string }[] = [
  { id: 'activity', label: 'Activity' },
  { id: 'heart', label: 'Heart' },
  { id: 'sleep', label: 'Sleep' },
  { id: 'body', label: 'Body' },
  { id: 'mobility', label: 'Mobility' },
  { id: 'hearing', label: 'Hearing' },
  { id: 'mindfulness', label: 'Mindfulness' },
  { id: 'nutrition', label: 'Nutrition' },
];

export const HEALTH_METRICS: MetricDef[] = [
  { key: 'steps', label: 'Steps', unit: 'steps', category: 'activity', decimals: 0, color: 'var(--chart-2)' },
  { key: 'active_calories', label: 'Active Energy', unit: 'kcal', category: 'activity', decimals: 0, color: 'var(--red)' },
  { key: 'total_calories', label: 'Total Energy', unit: 'kcal', category: 'activity', decimals: 0, color: 'var(--red)' },
  { key: 'bmr', label: 'Resting Energy', unit: 'kcal', category: 'activity', decimals: 0, color: 'var(--amber)' },
  { key: 'distance_km', label: 'Distance', unit: 'mi', category: 'activity', decimals: 2, color: 'var(--green)', toDisplay: (km) => km * MILES_PER_KM },
  { key: 'flights_climbed', label: 'Flights Climbed', unit: 'floors', category: 'activity', decimals: 0, color: 'var(--chart-4)' },
  { key: 'activity_minutes', label: 'Exercise Minutes', unit: 'min', category: 'activity', decimals: 0, color: 'var(--green)' },
  { key: 'stand_hours', label: 'Stand Hours', unit: 'hr', category: 'activity', decimals: 0, color: 'var(--chart-2)' },
  { key: 'stand_minutes', label: 'Stand Minutes', unit: 'min', category: 'activity', decimals: 0, color: 'var(--chart-2)' },
  { key: 'move_minutes', label: 'Move Minutes', unit: 'min', category: 'activity', decimals: 0, color: 'var(--red)' },
  { key: 'daylight_minutes', label: 'Time in Daylight', unit: 'min', category: 'activity', decimals: 0, color: 'var(--chart-5)' },
  { key: 'physical_effort', label: 'Physical Effort', unit: 'kcal/kg/hr', category: 'activity', decimals: 1, color: 'var(--amber)' },

  { key: 'heart_rate_avg', label: 'Heart Rate', unit: 'bpm', category: 'heart', decimals: 0, bpm: true, color: 'var(--red)' },
  { key: 'heart_rate_min', label: 'Heart Rate Min', unit: 'bpm', category: 'heart', decimals: 0, bpm: true, color: 'var(--chart-2)' },
  { key: 'heart_rate_max', label: 'Heart Rate Max', unit: 'bpm', category: 'heart', decimals: 0, bpm: true, color: 'var(--red)' },
  { key: 'resting_heart_rate', label: 'Resting Heart Rate', unit: 'bpm', category: 'heart', decimals: 0, bpm: true, color: 'var(--red)' },
  { key: 'hrv', label: 'Heart Rate Variability', unit: 'ms', category: 'heart', decimals: 0, color: 'var(--chart-3)' },
  { key: 'walking_heart_rate', label: 'Walking Heart Rate', unit: 'bpm', category: 'heart', decimals: 0, bpm: true, color: 'var(--red)' },
  { key: 'cardio_recovery', label: 'Cardio Recovery', unit: 'bpm', category: 'heart', decimals: 0, bpm: true, color: 'var(--chart-4)' },
  { key: 'respiratory_rate', label: 'Respiratory Rate', unit: 'breaths/min', category: 'heart', decimals: 1, color: 'var(--chart-2)' },
  { key: 'spo2', label: 'Blood Oxygen', unit: '%', category: 'heart', decimals: 1, color: 'var(--chart-2)' },
  { key: 'vo2_max', label: 'VO₂ Max', unit: 'ml/kg/min', category: 'heart', decimals: 1, color: 'var(--green)' },
  { key: 'blood_pressure_systolic', label: 'Blood Pressure Systolic', unit: 'mmHg', category: 'heart', decimals: 0, color: 'var(--red)' },
  { key: 'blood_pressure_diastolic', label: 'Blood Pressure Diastolic', unit: 'mmHg', category: 'heart', decimals: 0, color: 'var(--red)' },

  { key: 'sleep_total_hours', label: 'Sleep', unit: 'hr', category: 'sleep', decimals: 1, color: 'var(--chart-3)' },
  { key: 'sleep_duration_minutes', label: 'Sleep Duration', unit: 'min', category: 'sleep', decimals: 0, color: 'var(--chart-3)' },
  { key: 'sleep_core_hours', label: 'Core Sleep', unit: 'hr', category: 'sleep', decimals: 1, color: '#818cf8' },
  { key: 'sleep_deep_hours', label: 'Deep Sleep', unit: 'hr', category: 'sleep', decimals: 1, color: '#6366f1' },
  { key: 'sleep_rem_hours', label: 'REM Sleep', unit: 'hr', category: 'sleep', decimals: 1, color: '#a78bfa' },
  { key: 'sleep_awake_hours', label: 'Awake', unit: 'hr', category: 'sleep', decimals: 1, color: 'var(--amber)' },
  { key: 'sleep_in_bed_hours', label: 'Time in Bed', unit: 'hr', category: 'sleep', decimals: 1, color: 'var(--chart-3)' },
  { key: 'breathing_disturbances', label: 'Breathing Disturbances', unit: '', category: 'sleep', decimals: 1, color: 'var(--chart-3)' },

  { key: 'weight_lbs', label: 'Weight', unit: 'lb', category: 'body', decimals: 1, color: 'var(--amber)' },
  { key: 'bmi', label: 'BMI', unit: '', category: 'body', decimals: 1, color: 'var(--amber)' },
  { key: 'body_fat_pct', label: 'Body Fat', unit: '%', category: 'body', decimals: 1, color: 'var(--chart-4)' },
  { key: 'lean_body_mass_lbs', label: 'Lean Mass', unit: 'lb', category: 'body', decimals: 1, color: 'var(--green)' },
  { key: 'waist_in', label: 'Waist', unit: 'in', category: 'body', decimals: 1, color: 'var(--amber)' },
  { key: 'wrist_temperature', label: 'Wrist Temperature', unit: '°F', category: 'body', decimals: 1, color: 'var(--chart-4)' },
  { key: 'body_temperature', label: 'Body Temperature', unit: '°F', category: 'body', decimals: 1, color: 'var(--chart-4)' },
  { key: 'blood_glucose', label: 'Blood Glucose', unit: 'mg/dL', category: 'body', decimals: 0, color: 'var(--chart-5)' },

  { key: 'walking_speed_mph', label: 'Walking Speed', unit: 'mph', category: 'mobility', decimals: 2, color: 'var(--green)' },
  { key: 'walking_step_length_in', label: 'Step Length', unit: 'in', category: 'mobility', decimals: 1, color: 'var(--green)' },
  { key: 'walking_asymmetry_pct', label: 'Walking Asymmetry', unit: '%', category: 'mobility', decimals: 1, color: 'var(--amber)' },
  { key: 'walking_double_support_pct', label: 'Double Support', unit: '%', category: 'mobility', decimals: 1, color: 'var(--amber)' },
  { key: 'stair_speed_up', label: 'Stair Speed Up', unit: 'ft/s', category: 'mobility', decimals: 2, color: 'var(--chart-2)' },
  { key: 'stair_speed_down', label: 'Stair Speed Down', unit: 'ft/s', category: 'mobility', decimals: 2, color: 'var(--chart-2)' },
  { key: 'six_min_walk_distance', label: 'Six-Minute Walk', unit: 'm', category: 'mobility', decimals: 0, color: 'var(--green)' },

  { key: 'environmental_audio_db', label: 'Environmental Sound', unit: 'dB', category: 'hearing', decimals: 0, color: 'var(--chart-5)' },
  { key: 'headphone_audio_db', label: 'Headphone Audio', unit: 'dB', category: 'hearing', decimals: 0, color: 'var(--chart-5)' },

  { key: 'mindful_minutes', label: 'Mindful Minutes', unit: 'min', category: 'mindfulness', decimals: 0, color: 'var(--chart-3)' },

  { key: 'water_ml', label: 'Water', unit: 'ml', category: 'nutrition', decimals: 0, color: 'var(--chart-2)' },
  { key: 'calories_dietary', label: 'Dietary Energy', unit: 'kcal', category: 'nutrition', decimals: 0, color: 'var(--amber)' },
  { key: 'protein_g', label: 'Protein', unit: 'g', category: 'nutrition', decimals: 0, color: 'var(--green)' },
  { key: 'carbs_g', label: 'Carbohydrates', unit: 'g', category: 'nutrition', decimals: 0, color: 'var(--chart-5)' },
  { key: 'fat_g', label: 'Fat', unit: 'g', category: 'nutrition', decimals: 0, color: 'var(--chart-4)' },
];

export const HEALTH_METRIC_KEYS = HEALTH_METRICS.map((metric) => metric.key);

const BY_KEY = new Map(HEALTH_METRICS.map((metric) => [metric.key, metric]));

export function metricByKey(key: string): MetricDef | null {
  return BY_KEY.get(key) ?? null;
}

export function shownValue(metric: MetricDef, stored: number): number {
  const next = metric.toDisplay ? metric.toDisplay(stored) : stored;
  if (!Number.isFinite(next)) return stored;
  return metric.bpm ? Math.round(next) : next;
}

export function formatHealthValue(value: number, metric: Pick<MetricDef, 'decimals' | 'bpm'>): string {
  if (!Number.isFinite(value)) return '—';
  if (metric.bpm) return Math.round(value).toLocaleString('en-US');
  if (metric.decimals <= 0) return Math.round(value).toLocaleString('en-US');
  return value.toLocaleString('en-US', {
    minimumFractionDigits: metric.decimals,
    maximumFractionDigits: metric.decimals,
  });
}

export const SERIES_RANGES = ['D', 'W', 'M', '6M', 'Y'] as const;
export type SeriesRange = (typeof SERIES_RANGES)[number];

export function parseSeriesRange(value: string | null): SeriesRange | null {
  if (value === 'D' || value === 'W' || value === 'M' || value === '6M' || value === 'Y') return value;
  return null;
}

export const RING_PERIODS = ['D', 'W', 'M'] as const;
export type RingPeriod = (typeof RING_PERIODS)[number];

export type DatedValue = { value: number; date: string };

export type RingSnapshot = {
  move: number;
  exercise: number;
  stand: number;
  moveGoal: number;
  exerciseGoal: number;
  standGoal: number;
};

export type WeekRing = { date: string; move: number; exercise: number; stand: number };

export type SummaryPayload = {
  date: string;
  periods: Record<RingPeriod, RingSnapshot>;
  week: WeekRing[];
  day: Record<string, number>;
  latest: Record<string, DatedValue>;
};

export type SeriesPoint = { date: string; value: number };

export type SeriesPayload = {
  metric: string;
  label: string;
  unit: string;
  decimals: number;
  bpm: boolean;
  color: string;
  range: SeriesRange;
  from: string;
  to: string;
  points: SeriesPoint[];
  rolling?: SeriesPoint[] | null;
  min: number | null;
  avg: number | null;
  max: number | null;
  latest: SeriesPoint | null;
};

export type HighlightWindow = '7d' | '30d' | '90d';

export type HighlightAverage = {
  window: HighlightWindow;
  samples: number;
  /** Null when fewer than 3 days in the window have a reading. */
  value: number | null;
};

export type HighlightCard = {
  key: string;
  label: string;
  unit: string;
  decimals: number;
  bpm: boolean;
  color: string;
  points: SeriesPoint[];
  averages: HighlightAverage[];
};

export type MetricListItem = {
  key: string;
  label: string;
  unit: string;
  category: HealthCategoryId;
  decimals: number;
  bpm: boolean;
  value: number;
  date: string;
};

export type WorkoutRecord = {
  id: string;
  workout_uuid: string;
  workout_date: string;
  started_at: string;
  ended_at: string | null;
  workout_type: string;
  duration_seconds: number | null;
  active_kcal: number | null;
  total_kcal: number | null;
  distance_mi: number | null;
  avg_heart_rate: number | null;
  min_heart_rate: number | null;
  max_heart_rate: number | null;
  elevation_up_ft: number | null;
  is_indoor: boolean | null;
  source_name: string | null;
};

export function healthLogSelect(): string {
  return ['log_date', ...HEALTH_METRIC_KEYS].join(', ');
}
