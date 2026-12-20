'use client';

import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Dumbbell } from 'lucide-react';
import { formatEasternMonthDay, formatEasternWeekday } from '@/lib/dates';
import { formatVolume, type LiftSession, type LiftSet, type LiftsPayload } from '@/lib/healthLifts';

export function LiftList({
  payload,
  onOpen,
}: {
  payload: LiftsPayload;
  onOpen: (id: string) => void;
}) {
  if (payload.sessions.length === 0 && payload.prs.length === 0) {
    return (
      <Card>
        <EmptyState icon={Dumbbell} sentence="No lift sessions yet. They show up after a gym log is saved." />
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      {payload.prs.length > 0 ? (
        <section className="space-y-2">
          <p className="t-label px-1 text-muted">Exercise PRs</p>
          <Card className="overflow-hidden">
            {payload.prs.slice(0, 12).map((pr, index) => (
              <div key={pr.exercise_name} className={`px-4 py-3 ${index > 0 ? 'border-t border-hairline' : ''}`}>
                <div className="flex items-baseline justify-between gap-2">
                  <p className="t-body-sm min-w-0 truncate text-white">{pr.exercise_name}</p>
                  <p className="t-caption shrink-0 font-mono text-amber">{pr.estimated_1rm.toFixed(1)} lb</p>
                </div>
                <p className="t-micro mt-1 text-muted">
                  {pr.weight_lbs} lb × {pr.reps} · {formatEasternMonthDay(pr.session_date)}
                  {pr.muscle_group ? ` · ${pr.muscle_group}` : ''}
                </p>
              </div>
            ))}
          </Card>
        </section>
      ) : null}

      {payload.weekly.length > 0 ? (
        <section className="space-y-2">
          <p className="t-label px-1 text-muted">Weekly volume</p>
          <Card className="overflow-hidden">
            {payload.weekly.slice(0, 6).map((row, index) => (
              <div key={row.key} className={`flex items-center justify-between gap-3 px-4 py-3 ${index > 0 ? 'border-t border-hairline' : ''}`}>
                <p className="t-caption text-secondary">Week of {formatEasternMonthDay(row.key)}</p>
                <p className="t-caption font-mono text-white">{formatVolume(row.volume_lbs)}</p>
              </div>
            ))}
          </Card>
        </section>
      ) : null}

      {payload.monthly.length > 0 ? (
        <section className="space-y-2">
          <p className="t-label px-1 text-muted">Monthly volume</p>
          <Card className="overflow-hidden">
            {payload.monthly.slice(0, 6).map((row, index) => (
              <div key={row.key} className={`flex items-center justify-between gap-3 px-4 py-3 ${index > 0 ? 'border-t border-hairline' : ''}`}>
                <p className="t-caption text-secondary">{row.label}</p>
                <p className="t-caption font-mono text-white">{formatVolume(row.volume_lbs)}</p>
              </div>
            ))}
          </Card>
        </section>
      ) : null}

      {payload.splits.muscle_group.length > 0 ? (
        <section className="space-y-2">
          <p className="t-label px-1 text-muted">Split / focus</p>
          <Card className="overflow-hidden">
            {payload.splits.workout_type.slice(0, 4).map((row, index) => (
              <div key={`type-${row.key}`} className={`flex items-center justify-between gap-3 px-4 py-3 ${index > 0 ? 'border-t border-hairline' : ''}`}>
                <p className="t-body-sm text-white">{row.label}</p>
                <p className="t-caption font-mono text-muted">{row.sessions} sessions</p>
              </div>
            ))}
            {payload.splits.muscle_group.slice(0, 6).map((row) => (
              <div key={`muscle-${row.key}`} className="flex items-center justify-between gap-3 border-t border-hairline px-4 py-3">
                <p className="t-caption text-secondary">{row.label}</p>
                <p className="t-caption font-mono text-white">{formatVolume(row.volume_lbs)}</p>
              </div>
            ))}
          </Card>
        </section>
      ) : null}

      {payload.sessions.length > 0 ? (
        <section className="space-y-2">
          <p className="t-label px-1 text-muted">Recent lift sessions</p>
          <Card className="overflow-hidden">
            {payload.sessions.map((session, index) => (
              <button
                key={session.id}
                type="button"
                onClick={() => onOpen(session.id)}
                className={`press flex w-full items-center gap-3 px-4 py-3 text-left ${index > 0 ? 'border-t border-hairline' : ''}`}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate t-body-sm text-white">{session.name}</span>
                  <span className="block t-caption text-secondary">
                    {formatEasternWeekday(session.session_date)}
                    {session.workout_type ? ` · ${session.workout_type}` : ''}
                  </span>
                </span>
                <span className="t-caption shrink-0 font-mono text-muted">{formatVolume(session.volume_lbs)}</span>
              </button>
            ))}
          </Card>
        </section>
      ) : null}
    </div>
  );
}

export function LiftDetail({
  session,
}: {
  session: LiftSession & { sets: LiftSet[]; volume_lbs: number };
}) {
  return (
    <div className="space-y-4">
      <div>
        <p className="t-num-hero text-white">{formatVolume(session.volume_lbs)}</p>
        <p className="t-caption mt-2 text-secondary">
          {formatEasternWeekday(session.session_date)}
          {session.workout_type ? ` · ${session.workout_type}` : ''}
        </p>
        {session.duration_minutes != null ? (
          <p className="t-micro mt-1 text-muted">{Math.round(session.duration_minutes)} min</p>
        ) : null}
      </div>
      {session.sets.length === 0 ? (
        <p className="t-caption text-muted">No sets logged for this session.</p>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-hairline">
          {session.sets.map((set, index) => (
            <div key={set.id} className={`px-4 py-3 ${index > 0 ? 'border-t border-hairline' : ''}`}>
              <div className="flex items-baseline justify-between gap-2">
                <p className="t-body-sm min-w-0 truncate text-white">{set.exercise_name}</p>
                <p className="t-caption shrink-0 font-mono text-white">
                  {set.weight_lbs == null ? '—' : `${set.weight_lbs} lb`}
                  {set.reps == null ? '' : ` × ${set.reps}`}
                </p>
              </div>
              <p className="t-micro mt-1 text-muted">
                Set {set.set_number ?? index + 1}
                {set.muscle_group ? ` · ${set.muscle_group}` : ''}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
