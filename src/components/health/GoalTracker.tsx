'use client';

import { Card } from '@/components/ui/Card';
import { formatEasternMonthDay } from '@/lib/dates';
import type { GoalTrackerPayload } from '@/lib/healthGoals';

function Progress({ value, max }: { value: number; max: number }) {
  const pct = max <= 0 ? 0 : Math.max(0, Math.min(1, value / max));
  return (
    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-3">
      <div className="h-full rounded-full bg-amber" style={{ width: `${pct * 100}%` }} />
    </div>
  );
}

function GoalCard({
  label,
  value,
  caption,
  progress,
  max,
}: {
  label: string;
  value: string;
  caption: string;
  progress: number;
  max: number;
}) {
  return (
    <Card className="p-4">
      <p className="t-label text-muted">{label}</p>
      <p className="t-num-card mt-2 text-white">{value}</p>
      <p className="t-caption mt-1 text-secondary">{caption}</p>
      <Progress value={progress} max={max} />
    </Card>
  );
}

export function GoalTracker({ goals }: { goals: GoalTrackerPayload }) {
  const walkTarget = goals.walks.target_min;
  const rolling = goals.weight.rolling_7;
  const checkpoint = goals.weight.next_checkpoint;
  return (
    <section className="space-y-3">
      <p className="t-label px-1 text-muted">2027 goals</p>
      <div className="grid grid-cols-2 gap-3">
        <GoalCard
          label="Gym days"
          value={`${goals.gym.days}/${goals.gym.target}`}
          caption={goals.gym.deload ? 'Deload week · distinct days' : 'This week · distinct days'}
          progress={goals.gym.days}
          max={goals.gym.target}
        />
        <GoalCard
          label="Outdoor walks"
          value={`${goals.walks.count}`}
          caption={`${goals.walks.target_min}–${goals.walks.target_max} walks · 20–30 min`}
          progress={goals.walks.count}
          max={walkTarget}
        />
        <GoalCard
          label="Sleep nights"
          value={`${goals.sleep.nights_hit}/${goals.sleep.target_nights}`}
          caption={`${goals.sleep.in_bed_goal}h in bed · ${goals.sleep.asleep_goal}+h asleep`}
          progress={goals.sleep.nights_hit}
          max={goals.sleep.target_nights}
        />
        <GoalCard
          label="7-day weight"
          value={rolling == null ? '—' : `${rolling.toFixed(1)} lb`}
          caption={
            checkpoint
              ? `${checkpoint.lbs} lb by ${formatEasternMonthDay(checkpoint.date)}`
              : `${goals.weight.goal_lbs} lb by ${formatEasternMonthDay(goals.weight.goal_date)}`
          }
          progress={rolling == null ? 0 : Math.max(0, 250 - rolling)}
          max={Math.max(1, 250 - goals.weight.goal_lbs)}
        />
      </div>
      <p className="t-micro px-1 text-muted">
        Weight uses the 7-day rolling average, not a single weigh-in.
        {goals.weight.latest != null && goals.weight.latest_date
          ? ` Latest ${goals.weight.latest.toFixed(1)} lb on ${formatEasternMonthDay(goals.weight.latest_date)}.`
          : ''}
      </p>
    </section>
  );
}
