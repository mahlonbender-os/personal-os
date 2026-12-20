'use client';

import { useEffect, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Activity, Bike, Dumbbell, Footprints, HeartPulse, Mountain, PersonStanding, Waves } from 'lucide-react';
import { ICON_STROKE } from '@/components/ui/icons';
import { Skeleton } from '@/components/ui/Skeleton';
import { addCalendarDays, formatEasternMonthDay, formatEasternTime, formatEasternWeekday, weekStart } from '@/lib/dates';
import { freshFetch } from '@/lib/freshFetch';
import type { WorkoutRecord } from '@/lib/healthMetrics';
import { isWorkoutRecord } from '@/lib/healthRead';
import type { CountedWorkout } from '@/lib/healthWorkouts';
import { parseHealthNumber } from '@/lib/healthTrends';
import { Card } from '@/components/ui/Card';

export function workoutIcon(type: string): LucideIcon {
  const name = type.toLowerCase();
  if (name.includes('hik')) return Mountain;
  if (name.includes('run')) return PersonStanding;
  if (name.includes('walk')) return Footprints;
  if (name.includes('cycl') || name.includes('bike')) return Bike;
  if (name.includes('swim')) return Waves;
  if (name.includes('strength') || name.includes('core') || name.includes('functional')) return Dumbbell;
  if (name.includes('yoga') || name.includes('mind') || name.includes('cooldown')) return HeartPulse;
  return Activity;
}

export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

function num(value: unknown): number | null {
  return parseHealthNumber(value);
}

function statLine(workout: WorkoutRecord): string {
  const parts: string[] = [];
  const duration = num(workout.duration_seconds);
  const kcal = num(workout.active_kcal);
  const miles = num(workout.distance_mi);
  const hr = num(workout.avg_heart_rate);
  if (duration != null) parts.push(formatDuration(duration));
  if (kcal != null) parts.push(`${Math.round(kcal).toLocaleString('en-US')} kcal`);
  if (miles != null) parts.push(`${miles.toFixed(2)} mi`);
  if (hr != null) parts.push(`${Math.round(hr)} bpm`);
  return parts.join(' · ');
}

export function groupWorkouts(workouts: CountedWorkout[], today: string) {
  const groups = new Map<string, CountedWorkout[]>();
  for (const workout of workouts) {
    const key = weekStart(workout.workout_date);
    const list = groups.get(key);
    if (list) list.push(workout);
    else groups.set(key, [workout]);
  }
  return Array.from(groups.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([start, items]) => ({
      start,
      label: start === weekStart(today)
        ? 'This week'
        : `${formatEasternMonthDay(start)} – ${formatEasternMonthDay(addCalendarDays(start, 6))}`,
      items: [...items].sort((a, b) => String(b.started_at).localeCompare(String(a.started_at))),
    }));
}

export function WorkoutList({
  workouts,
  today,
  onOpen,
  counts,
}: {
  workouts: CountedWorkout[];
  today: string;
  onOpen: (id: string) => void;
  counts?: {
    week_gym_days: number;
    week_walks: number;
    month_gym_days: number;
    month_walks: number;
  } | null;
}) {
  const groups = groupWorkouts(workouts, today);
  return (
    <div className="space-y-5">
      {counts ? (
        <div className="grid grid-cols-2 gap-3">
          <Card className="p-4">
            <p className="t-label text-muted">Gym days</p>
            <p className="t-num-card mt-2 text-white">{counts.week_gym_days}</p>
            <p className="t-caption mt-1 text-secondary">This week · {counts.month_gym_days} this month</p>
          </Card>
          <Card className="p-4">
            <p className="t-label text-muted">Outdoor walks</p>
            <p className="t-num-card mt-2 text-white">{counts.week_walks}</p>
            <p className="t-caption mt-1 text-secondary">This week · {counts.month_walks} this month</p>
          </Card>
        </div>
      ) : null}
      {groups.map((group) => (
        <section key={group.start} className="space-y-2">
          <p className="t-label px-1 text-muted">{group.label}</p>
          <div className="overflow-hidden rounded-2xl border border-hairline bg-surface-2">
            {group.items.map((workout, index) => {
              const Icon = workoutIcon(workout.workout_type);
              const line = statLine(workout);
              return (
                <button
                  key={workout.id || workout.workout_uuid}
                  type="button"
                  onClick={() => onOpen(workout.id)}
                  className={`press flex w-full items-center gap-3 px-4 py-3 text-left ${
                    index > 0 ? 'border-t border-hairline' : ''
                  }`}
                >
                  <Icon strokeWidth={ICON_STROKE} size={20} className="shrink-0 text-amber" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate t-body-sm text-white">
                      {workout.workout_type}
                      {workout.merged_count && workout.merged_count > 1 ? ` · ${workout.merged_count} segments` : ''}
                    </span>
                    <span className="block t-caption text-secondary">
                      {formatEasternWeekday(workout.workout_date)}
                      {workout.started_at ? ` · ${formatEasternTime(workout.started_at)}` : ''}
                    </span>
                    {line ? <span className="block t-micro text-muted">{line}</span> : null}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-hairline bg-surface-3 px-3 py-3">
      <p className="t-micro text-muted">{label}</p>
      <p className="t-body-sm mt-1 font-mono text-white">{value}</p>
    </div>
  );
}

export function WorkoutDetail({ id, fallback }: { id: string; fallback?: CountedWorkout }) {
  const merged = (fallback?.merged_count ?? 1) > 1;
  const [workout, setWorkout] = useState<CountedWorkout | null>(fallback ?? null);
  const [loading, setLoading] = useState(!fallback);

  useEffect(() => {
    if (merged) {
      setWorkout(fallback ?? null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await freshFetch(`/api/health/workouts?id=${encodeURIComponent(id)}`);
        if (!res.ok || cancelled) return;
        const json: unknown = await res.json();
        const row = json && typeof json === 'object' ? (json as { workout?: unknown }).workout : null;
        if (isWorkoutRecord(row)) setWorkout(row);
      } catch {
        // The list row stays on screen when the detail read fails.
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [fallback, id, merged]);

  if (loading && !workout) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-16 w-full rounded-xl" />
        <Skeleton className="h-24 w-full rounded-xl" />
      </div>
    );
  }
  if (!workout) return null;

  const duration = num(workout.duration_seconds);
  const kcal = num(workout.active_kcal);
  const total = num(workout.total_kcal);
  const miles = num(workout.distance_mi);
  const avg = num(workout.avg_heart_rate);
  const min = num(workout.min_heart_rate);
  const max = num(workout.max_heart_rate);
  const elevation = num(workout.elevation_up_ft);
  const facts = [
    duration != null ? { label: 'Duration', value: formatDuration(duration) } : null,
    kcal != null ? { label: 'Active', value: `${Math.round(kcal).toLocaleString('en-US')} kcal` } : null,
    total != null ? { label: 'Total', value: `${Math.round(total).toLocaleString('en-US')} kcal` } : null,
    miles != null ? { label: 'Distance', value: `${miles.toFixed(2)} mi` } : null,
    avg != null ? { label: 'Avg HR', value: `${Math.round(avg)} bpm` } : null,
    min != null ? { label: 'Min HR', value: `${Math.round(min)} bpm` } : null,
    max != null ? { label: 'Max HR', value: `${Math.round(max)} bpm` } : null,
    elevation != null ? { label: 'Elevation', value: `${Math.round(elevation).toLocaleString('en-US')} ft` } : null,
  ].filter((fact): fact is { label: string; value: string } => fact != null);

  return (
    <div className="space-y-4">
      <div>
        <p className="t-num-hero text-white">{duration != null ? formatDuration(duration) : workout.workout_type}</p>
        <p className="t-caption mt-2 text-secondary">
          {formatEasternWeekday(workout.workout_date)}
          {workout.started_at ? ` · ${formatEasternTime(workout.started_at)}` : ''}
          {workout.ended_at ? ` – ${formatEasternTime(workout.ended_at)}` : ''}
        </p>
        <p className="t-micro mt-1 text-muted">
          {workout.is_indoor == null ? '' : workout.is_indoor ? 'Indoor' : 'Outdoor'}
          {workout.source_name ? `${workout.is_indoor == null ? '' : ' · '}${workout.source_name}` : ''}
          {workout.merged_count && workout.merged_count > 1 ? ` · ${workout.merged_count} segments` : ''}
        </p>
      </div>
      {facts.length > 0 ? (
        <div className="grid grid-cols-2 gap-2">
          {facts.map((fact) => <Fact key={fact.label} label={fact.label} value={fact.value} />)}
        </div>
      ) : null}
    </div>
  );
}
