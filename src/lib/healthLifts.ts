import { weekStart } from '@/lib/dates';
import { parseHealthNumber } from '@/lib/healthTrends';

export type LiftSession = {
  id: string;
  session_date: string;
  workout_type: string;
  name: string;
  duration_minutes: number | null;
  calories_burned: number | null;
  distance_miles: number | null;
  avg_heart_rate: number | null;
  notes: string | null;
};

export type LiftSet = {
  id: string;
  session_id: string;
  exercise_name: string;
  set_number: number | null;
  reps: number | null;
  weight_lbs: number | null;
  notes: string | null;
  muscle_group: string | null;
};

export type ExercisePr = {
  exercise_name: string;
  estimated_1rm: number;
  weight_lbs: number;
  reps: number;
  session_date: string;
  muscle_group: string | null;
};

export type VolumeBucket = {
  key: string;
  label: string;
  volume_lbs: number;
};

export type SplitBucket = {
  key: string;
  label: string;
  sessions: number;
  sets: number;
  volume_lbs: number;
};

export type LiftsPayload = {
  sessions: Array<LiftSession & { sets: LiftSet[]; volume_lbs: number }>;
  prs: ExercisePr[];
  weekly: VolumeBucket[];
  monthly: VolumeBucket[];
  splits: {
    workout_type: SplitBucket[];
    name: SplitBucket[];
    muscle_group: SplitBucket[];
  };
  session_dates: string[];
};

export function epley1rm(weight: number, reps: number): number {
  if (!Number.isFinite(weight) || !Number.isFinite(reps)) return 0;
  if (reps <= 1) return weight;
  return weight * (1 + reps / 30);
}

export function parseLiftSession(row: Record<string, unknown>): LiftSession {
  return {
    id: String(row.id ?? ''),
    session_date: String(row.session_date ?? '').slice(0, 10),
    workout_type: String(row.workout_type || 'Lift'),
    name: String(row.name || row.workout_type || 'Lift'),
    duration_minutes: parseHealthNumber(row.duration_minutes),
    calories_burned: parseHealthNumber(row.calories_burned),
    distance_miles: parseHealthNumber(row.distance_miles),
    avg_heart_rate: parseHealthNumber(row.avg_heart_rate),
    notes: row.notes ? String(row.notes) : null,
  };
}

export function parseLiftSet(row: Record<string, unknown>): LiftSet {
  return {
    id: String(row.id ?? ''),
    session_id: String(row.session_id ?? ''),
    exercise_name: String(row.exercise_name || 'Exercise'),
    set_number: parseHealthNumber(row.set_number),
    reps: parseHealthNumber(row.reps),
    weight_lbs: parseHealthNumber(row.weight_lbs),
    notes: row.notes ? String(row.notes) : null,
    muscle_group: row.muscle_group ? String(row.muscle_group) : null,
  };
}

function setVolume(set: LiftSet): number {
  if (set.weight_lbs == null || set.reps == null) return 0;
  return set.weight_lbs * set.reps;
}

function nearlyEqual(a: number, b: number): boolean {
  return Math.abs(a - b) < 0.05;
}

/** Keep the earliest session date when two estimated 1RMs tie. */
export function exercisePrs(sessions: LiftSession[], sets: LiftSet[]): ExercisePr[] {
  const sessionById = new Map(sessions.map((session) => [session.id, session]));
  const best = new Map<string, ExercisePr>();
  for (const set of sets) {
    if (set.weight_lbs == null || set.reps == null || set.reps <= 0) continue;
    const session = sessionById.get(set.session_id);
    if (!session) continue;
    const estimated = epley1rm(set.weight_lbs, set.reps);
    const current = best.get(set.exercise_name);
    const candidate: ExercisePr = {
      exercise_name: set.exercise_name,
      estimated_1rm: estimated,
      weight_lbs: set.weight_lbs,
      reps: set.reps,
      session_date: session.session_date,
      muscle_group: set.muscle_group,
    };
    if (!current) {
      best.set(set.exercise_name, candidate);
      continue;
    }
    if (estimated > current.estimated_1rm && !nearlyEqual(estimated, current.estimated_1rm)) {
      best.set(set.exercise_name, candidate);
      continue;
    }
    if (nearlyEqual(estimated, current.estimated_1rm) && session.session_date < current.session_date) {
      best.set(set.exercise_name, candidate);
    }
  }
  return Array.from(best.values()).sort((a, b) => b.estimated_1rm - a.estimated_1rm || a.exercise_name.localeCompare(b.exercise_name));
}

function addSplit(map: Map<string, SplitBucket>, key: string, volume: number, sets: number) {
  const label = key || 'Unspecified';
  const current = map.get(label) ?? { key: label, label, sessions: 0, sets: 0, volume_lbs: 0 };
  current.sessions += 1;
  current.sets += sets;
  current.volume_lbs += volume;
  map.set(label, current);
}

export function buildLiftsPayload(sessions: LiftSession[], sets: LiftSet[]): LiftsPayload {
  const setsBySession = new Map<string, LiftSet[]>();
  for (const set of sets) {
    const list = setsBySession.get(set.session_id) ?? [];
    list.push(set);
    setsBySession.set(set.session_id, list);
  }
  for (const list of Array.from(setsBySession.values())) {
    list.sort((a, b) => (a.set_number ?? 0) - (b.set_number ?? 0) || a.exercise_name.localeCompare(b.exercise_name));
  }

  const detailed = [...sessions]
    .sort((a, b) => b.session_date.localeCompare(a.session_date) || b.id.localeCompare(a.id))
    .map((session) => {
      const sessionSets = setsBySession.get(session.id) ?? [];
      const volume = sessionSets.reduce((sum, set) => sum + setVolume(set), 0);
      return { ...session, sets: sessionSets, volume_lbs: volume };
    });

  const weeklyMap = new Map<string, number>();
  const monthlyMap = new Map<string, number>();
  const typeMap = new Map<string, SplitBucket>();
  const nameMap = new Map<string, SplitBucket>();
  const muscleMap = new Map<string, SplitBucket>();

  for (const session of detailed) {
    const week = weekStart(session.session_date);
    const month = session.session_date.slice(0, 7);
    weeklyMap.set(week, (weeklyMap.get(week) ?? 0) + session.volume_lbs);
    monthlyMap.set(month, (monthlyMap.get(month) ?? 0) + session.volume_lbs);
    addSplit(typeMap, session.workout_type, session.volume_lbs, session.sets.length);
    addSplit(nameMap, session.name, session.volume_lbs, session.sets.length);
    const muscles = new Map<string, { volume: number; sets: number }>();
    for (const set of session.sets) {
      const key = set.muscle_group || 'Unspecified';
      const current = muscles.get(key) ?? { volume: 0, sets: 0 };
      current.volume += setVolume(set);
      current.sets += 1;
      muscles.set(key, current);
    }
    for (const [key, value] of Array.from(muscles.entries())) {
      addSplit(muscleMap, key, value.volume, value.sets);
    }
  }

  const weekly = Array.from(weeklyMap.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .slice(0, 12)
    .map(([key, volume]) => ({ key, label: key, volume_lbs: volume }));
  const monthly = Array.from(monthlyMap.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .slice(0, 12)
    .map(([key, volume]) => ({ key, label: key, volume_lbs: volume }));

  const sortSplits = (map: Map<string, SplitBucket>) =>
    Array.from(map.values()).sort((a, b) => b.volume_lbs - a.volume_lbs || a.label.localeCompare(b.label));

  return {
    sessions: detailed.slice(0, 40),
    prs: exercisePrs(sessions, sets),
    weekly,
    monthly,
    splits: {
      workout_type: sortSplits(typeMap),
      name: sortSplits(nameMap),
      muscle_group: sortSplits(muscleMap),
    },
    session_dates: Array.from(new Set(sessions.map((session) => session.session_date))).sort(),
  };
}

export function formatVolume(lbs: number): string {
  const rounded = Math.round(lbs);
  const pounds = `${rounded.toLocaleString('en-US')} lb`;
  if (rounded < 2000) return pounds;
  const tons = rounded / 2000;
  return `${pounds} · ${tons.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} tons`;
}

export function isLiftsPayload(value: unknown): value is LiftsPayload {
  if (!value || typeof value !== 'object') return false;
  const payload = value as LiftsPayload;
  return Array.isArray(payload.sessions) && Array.isArray(payload.prs) && Array.isArray(payload.weekly) && Array.isArray(payload.monthly);
}
