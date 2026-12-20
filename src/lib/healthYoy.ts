import type { HealthDay } from '@/lib/healthRead';
import type { WorkoutRecord } from '@/lib/healthMetrics';
import { gymDayDates, isOtherWorkoutType, outdoorWalkDayDates } from '@/lib/healthWorkouts';

export type YearStats = {
  year: number;
  gym_days: number;
  outdoor_walk_days: number;
  avg_daily_steps: number | null;
  active_calories: number | null;
  workout_count: number;
  days_with_steps: number;
};

export type YoyPayload = {
  years: YearStats[];
  peak_year: number | null;
  current_year: number;
};

function yearOf(iso: string): number | null {
  const year = Number(iso.slice(0, 4));
  return Number.isFinite(year) ? year : null;
}

export function buildYearOverYear(
  days: HealthDay[],
  workouts: WorkoutRecord[],
  liftDates: string[],
  currentYear: number,
): YoyPayload {
  const usable = workouts.filter((workout) => !isOtherWorkoutType(workout.workout_type));
  const gymDates = gymDayDates(usable, liftDates);
  const walkDates = outdoorWalkDayDates(usable);
  const years = new Set<number>();
  for (const day of days) {
    const year = yearOf(day.log_date);
    if (year) years.add(year);
  }
  for (const workout of usable) {
    const year = yearOf(workout.workout_date);
    if (year) years.add(year);
  }
  years.add(currentYear);

  const stats: YearStats[] = Array.from(years).sort((a, b) => a - b).map((year) => {
    const prefix = String(year);
    const yearDays = days.filter((day) => day.log_date.startsWith(prefix));
    const stepDays = yearDays.filter((day) => day.values.steps != null);
    const stepSum = stepDays.reduce((sum, day) => sum + (day.values.steps ?? 0), 0);
    const calorieDays = yearDays.filter((day) => day.values.active_calories != null);
    const calorieSum = calorieDays.reduce((sum, day) => sum + (day.values.active_calories ?? 0), 0);
    return {
      year,
      gym_days: gymDates.filter((date) => date.startsWith(prefix)).length,
      outdoor_walk_days: walkDates.filter((date) => date.startsWith(prefix)).length,
      avg_daily_steps: stepDays.length ? stepSum / stepDays.length : null,
      active_calories: calorieDays.length ? calorieSum : null,
      workout_count: usable.filter((workout) => workout.workout_date.startsWith(prefix)).length,
      days_with_steps: stepDays.length,
    };
  });

  let peakYear: number | null = null;
  let peakGym = -1;
  for (const row of stats) {
    if (row.year >= currentYear) continue;
    if (row.gym_days > peakGym) {
      peakGym = row.gym_days;
      peakYear = row.year;
    }
  }

  return { years: stats, peak_year: peakYear, current_year: currentYear };
}

export function isYoyPayload(value: unknown): value is YoyPayload {
  if (!value || typeof value !== 'object') return false;
  const payload = value as YoyPayload;
  return Array.isArray(payload.years) && typeof payload.current_year === 'number';
}
