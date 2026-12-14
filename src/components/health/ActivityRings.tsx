'use client';

import { CountUp } from '@/components/ui/CountUp';
import { ACTIVITY_GOALS } from '@/lib/healthGoals';
import type { RingPeriod, RingSnapshot, WeekRing } from '@/lib/healthMetrics';
import { formatEasternWeekday } from '@/lib/dates';

const MOVE = 'var(--red)';
const EXERCISE = 'var(--green)';
const STAND = 'var(--chart-2)';

function RingsSvg({
  move,
  exercise,
  stand,
  moveGoal,
  exerciseGoal,
  standGoal,
  size,
  fluid = false,
}: RingSnapshot & { size: number; fluid?: boolean }) {
  const stroke = size >= 120 ? 12 : 9;
  const gap = size >= 120 ? 7 : 3;
  const center = size / 2;
  const outer = center - stroke / 2 - 1;
  const rings = [
    { value: move, max: moveGoal, color: MOVE },
    { value: exercise, max: exerciseGoal, color: EXERCISE },
    { value: stand, max: standGoal, color: STAND },
  ];
  const label = `Move ${Math.round(move)} of ${Math.round(moveGoal)} kilocalories, Exercise ${Math.round(exercise)} of ${Math.round(exerciseGoal)} minutes, Stand ${Math.round(stand)} of ${Math.round(standGoal)} hours`;
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      width={fluid ? undefined : size}
      height={fluid ? undefined : size}
      className={fluid ? 'h-auto w-full' : undefined}
      role="img"
      aria-label={label}
    >
      {rings.map((ring, index) => {
        const radius = outer - index * (stroke + gap);
        if (radius <= 2) return null;
        const circ = 2 * Math.PI * radius;
        const pct = ring.max > 0 ? Math.max(0, Math.min(1, ring.value / ring.max)) : 0;
        return (
          <g key={ring.color}>
            <circle cx={center} cy={center} r={radius} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={stroke} />
            <circle
              cx={center}
              cy={center}
              r={radius}
              fill="none"
              stroke={ring.color}
              strokeWidth={stroke}
              strokeLinecap="round"
              strokeDasharray={`${circ * pct} ${circ}`}
              transform={`rotate(-90 ${center} ${center})`}
            />
          </g>
        );
      })}
    </svg>
  );
}

function whole(value: number): string {
  return Math.round(value).toLocaleString('en-US');
}

export function ActivityRings({
  period,
  onPeriod,
  snapshot,
  dateLabel,
}: {
  period: RingPeriod;
  onPeriod: (period: RingPeriod) => void;
  snapshot: RingSnapshot;
  dateLabel: string;
}) {
  const rows = [
    { label: 'Move', value: snapshot.move, goal: snapshot.moveGoal, unit: 'kcal', color: MOVE },
    { label: 'Exercise', value: snapshot.exercise, goal: snapshot.exerciseGoal, unit: 'min', color: EXERCISE },
    { label: 'Stand', value: snapshot.stand, goal: snapshot.standGoal, unit: 'hr', color: STAND },
  ];
  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-3">
        <p className="t-caption text-secondary">{dateLabel}</p>
        <div className="flex gap-1">
          {(['D', 'W', 'M'] as const).map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => onPeriod(id)}
              className={`press rounded-full border px-2.5 py-1 t-micro font-semibold ${
                period === id ? 'border-amber/40 bg-amber/15 text-amber' : 'border-hairline text-muted'
              }`}
            >
              {id}
            </button>
          ))}
        </div>
      </div>
      <div className="flex items-center gap-4">
        <div className="shrink-0">
          <RingsSvg {...snapshot} size={148} />
        </div>
        <div className="min-w-0 flex-1 space-y-3">
          {rows.map((row) => (
            <div key={row.label} className="min-w-0">
              <p className="t-micro font-semibold" style={{ color: row.color }}>{row.label}</p>
              <p className="t-num-card text-white">
                <CountUp value={row.value} format={whole} />
              </p>
              <p className="t-micro text-muted">of {whole(row.goal)} {row.unit}</p>
            </div>
          ))}
        </div>
      </div>
      <p className="t-micro mt-3 text-muted">
        Goals {ACTIVITY_GOALS.moveKcal.toLocaleString('en-US')} kcal · {ACTIVITY_GOALS.exerciseMinutes} min · {ACTIVITY_GOALS.standHours} hr
        {period === 'D' ? ' a day' : period === 'W' ? ', multiplied by 7' : ', multiplied by the days in the month'}
      </p>
    </div>
  );
}

export function WeekRingStrip({ days, today }: { days: WeekRing[]; today: string }) {
  return (
    <div className="grid grid-cols-7 gap-1">
      {days.map((day) => {
        const label = formatEasternWeekday(day.date).slice(0, 3);
        const current = day.date === today;
        return (
          <div key={day.date} className="flex flex-col items-center">
            <RingsSvg
              move={day.move}
              exercise={day.exercise}
              stand={day.stand}
              moveGoal={ACTIVITY_GOALS.moveKcal}
              exerciseGoal={ACTIVITY_GOALS.exerciseMinutes}
              standGoal={ACTIVITY_GOALS.standHours}
              size={100}
              fluid
            />
            <p className={`t-micro mt-1 ${current ? 'text-white' : 'text-muted'}`}>{label}</p>
          </div>
        );
      })}
    </div>
  );
}
