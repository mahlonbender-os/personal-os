'use client';

import { useMemo, useState } from 'react';
import { signIn } from 'next-auth/react';
import { Utensils } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Chart } from '@/components/ui/Chart';
import { EmptyState } from '@/components/ui/EmptyState';
import { formatEasternMonthDay, formatEasternWeekday } from '@/lib/dates';
import {
  NUTRITION_TREND_WINDOWS,
  buildNutritionTrend,
  complianceLabel,
  formatMacro,
  formatWhole,
  remainingCaloriesLabel,
  remainingProteinLabel,
  type DayTotals,
  type MealEntry,
  type NutritionPayload,
  type NutritionTrendWindow,
} from '@/lib/mealLogSheet';

function Progress({ value, max, over }: { value: number; max: number; over: boolean }) {
  const pct = max <= 0 ? 0 : Math.max(0, Math.min(1, value / max));
  return (
    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-3">
      <div
        className={`h-full rounded-full ${over ? 'bg-debt' : 'bg-amber'}`}
        style={{ width: `${pct * 100}%` }}
      />
    </div>
  );
}

function MacroStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <p className="t-micro font-semibold uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-0.5 font-mono text-sm text-white">{value}</p>
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2">
      <p className="t-caption text-muted">{label}</p>
      <p className="t-body-sm min-w-0 text-right text-white">{value}</p>
    </div>
  );
}

export function NutritionSignInCard({ unavailable }: { unavailable?: boolean }) {
  if (unavailable) {
    return (
      <Card className="p-4">
        <p className="text-sm text-secondary">Couldn&apos;t reach the meal log. Pull down to retry.</p>
      </Card>
    );
  }
  return (
    <Card className="p-4">
      <p className="text-sm text-secondary">Google sign-in expired. Sign in again to refresh your meal log.</p>
      <button
        type="button"
        onClick={() => signIn('google', { callbackUrl: '/health' })}
        className="mt-3 text-sm font-semibold text-amber"
      >
        Sign in again
      </button>
    </Card>
  );
}

export function NutritionTab({
  payload,
  onOpenMeal,
  onOpenDay,
}: {
  payload: NutritionPayload;
  onOpenMeal: (id: string) => void;
  onOpenDay: (date: string) => void;
}) {
  const today = payload.todayTotals;
  const calorieOver = today.caloriesLeft < 0;
  const proteinOver = today.proteinLeft < 0;
  const loggedDays = payload.days.filter((day) => day.mealsLogged > 0 || day.calories > 0);
  const [trendWindow, setTrendWindow] = useState<NutritionTrendWindow>(7);
  const trend = useMemo(
    () => buildNutritionTrend(payload.days, payload.today, payload.targets, trendWindow),
    [payload.days, payload.today, payload.targets, trendWindow],
  );
  const showRollingOverlay = trend.loggedDays.length >= 2;

  return (
    <div className="space-y-6">
      <Card hero className="p-4">
        <p className="t-label text-muted">Today</p>
        <div className="mt-3">
          <div className="flex items-baseline justify-between gap-2">
            <p className="t-body-sm text-white">Calories</p>
            <p className="t-caption font-mono text-muted">
              {formatWhole(today.calories)} / {formatWhole(today.calorieTarget)} kcal
            </p>
          </div>
          <p className="t-num-hero mt-2 text-white">{formatWhole(today.calories)}</p>
          <p className={`t-caption mt-1 ${calorieOver ? 'text-debt' : 'text-amber'}`}>
            {remainingCaloriesLabel(today.calories, today.calorieTarget)}
          </p>
          <Progress value={today.calories} max={today.calorieTarget} over={calorieOver} />
        </div>
        <div className="mt-4">
          <div className="flex items-baseline justify-between gap-2">
            <p className="t-body-sm text-white">Protein</p>
            <p className="t-caption font-mono text-muted">
              {formatMacro(today.protein)} / {formatMacro(today.proteinTarget)} g
            </p>
          </div>
          <p className="t-num-card mt-2 text-white">{formatMacro(today.protein)} g</p>
          <p className={`t-caption mt-1 ${proteinOver ? 'text-debt' : 'text-amber'}`}>
            {remainingProteinLabel(today.protein, today.proteinTarget)}
          </p>
          <Progress value={today.protein} max={today.proteinTarget} over={proteinOver} />
        </div>
        <div className="mt-4 grid grid-cols-3 gap-3">
          <MacroStat label="Carbs" value={`${formatMacro(today.carbs)} g`} />
          <MacroStat label="Fat" value={`${formatMacro(today.fat)} g`} />
          <MacroStat label="Fiber" value={`${formatMacro(today.fiber)} g`} />
          <MacroStat label="Sodium" value={`${formatWhole(today.sodium)} mg`} />
          <MacroStat label="Meals" value={String(today.mealsLogged)} />
        </div>
      </Card>

      <section className="space-y-2">
        <p className="t-label px-1 text-muted">Today&apos;s meals</p>
        {today.meals.length === 0 ? (
          <Card>
            <EmptyState icon={Utensils} sentence="No meals logged yet today." />
          </Card>
        ) : (
          <Card className="overflow-hidden">
            {today.meals.map((meal, index) => (
              <MealRow key={meal.id} meal={meal} index={index} onOpen={onOpenMeal} />
            ))}
          </Card>
        )}
      </section>

      <section className="space-y-2">
        <p className="t-label px-1 text-muted">Nutrition Trends</p>
        <Card className="p-4">
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-surface-3 p-1">
            {NUTRITION_TREND_WINDOWS.map((days) => (
              <button
                key={days}
                type="button"
                onClick={() => setTrendWindow(days)}
                className={`press rounded-lg py-1.5 t-caption font-semibold ${
                  trendWindow === days ? 'bg-amber text-black' : 'text-muted'
                }`}
              >
                {days}D
              </button>
            ))}
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3">
            <div>
              <p className="t-micro font-semibold uppercase tracking-wide text-muted">7-day calories</p>
              <p className="mt-1 font-mono text-sm text-white">
                {trend.rolling7.days === 0 ? '—' : `${formatWhole(trend.rolling7.calories)} kcal`}
              </p>
              <p className="t-micro mt-0.5 text-muted">
                Target {formatWhole(payload.targets.calories)}
                {trend.rolling7.days > 0 ? ` · ${trend.rolling7.days} ${trend.rolling7.days === 1 ? 'day' : 'days'}` : ''}
              </p>
            </div>
            <div>
              <p className="t-micro font-semibold uppercase tracking-wide text-muted">7-day protein</p>
              <p className="mt-1 font-mono text-sm text-white">
                {trend.rolling7.days === 0 ? '—' : `${formatMacro(trend.rolling7.protein)} g`}
              </p>
              <p className="t-micro mt-0.5 text-muted">
                Target {formatMacro(payload.targets.protein)} g
              </p>
            </div>
            {trendWindow !== 7 ? (
              <>
                <div>
                  <p className="t-micro font-semibold uppercase tracking-wide text-muted">{trendWindow}-day calories</p>
                  <p className="mt-1 font-mono text-sm text-white">
                    {trend.windowAverage.days === 0 ? '—' : `${formatWhole(trend.windowAverage.calories)} kcal`}
                  </p>
                  <p className="t-micro mt-0.5 text-muted">
                    {trend.windowAverage.days > 0
                      ? `${trend.windowAverage.days} logged ${trend.windowAverage.days === 1 ? 'day' : 'days'}`
                      : 'No logged days'}
                  </p>
                </div>
                <div>
                  <p className="t-micro font-semibold uppercase tracking-wide text-muted">{trendWindow}-day protein</p>
                  <p className="mt-1 font-mono text-sm text-white">
                    {trend.windowAverage.days === 0 ? '—' : `${formatMacro(trend.windowAverage.protein)} g`}
                  </p>
                  <p className="t-micro mt-0.5 text-muted">
                    Target {formatMacro(payload.targets.protein)} g
                  </p>
                </div>
              </>
            ) : null}
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3">
            <div>
              <p className="t-micro font-semibold uppercase tracking-wide text-muted">Calorie target</p>
              <p className="mt-1 font-mono text-sm text-white">
                {complianceLabel(trend.compliance.calorieHits, trend.compliance.days)}
              </p>
              <p className="t-micro mt-0.5 text-muted">Days at or under {formatWhole(payload.targets.calories)} kcal</p>
            </div>
            <div>
              <p className="t-micro font-semibold uppercase tracking-wide text-muted">Protein target</p>
              <p className="mt-1 font-mono text-sm text-white">
                {complianceLabel(trend.compliance.proteinHits, trend.compliance.days)}
              </p>
              <p className="t-micro mt-0.5 text-muted">Days at or over {formatMacro(payload.targets.protein)} g</p>
            </div>
          </div>

          <div className="mt-5">
            <div className="flex items-baseline justify-between gap-2">
              <p className="t-caption text-white">Calories</p>
              <p className="t-micro text-muted">Target {formatWhole(payload.targets.calories)} kcal</p>
            </div>
            {trend.caloriePoints.length === 0 ? (
              <p className="t-micro py-6 text-center text-muted">No calorie days in this window</p>
            ) : (
              <Chart
                points={trend.caloriePoints}
                color="var(--amber)"
                formatValue={(value) => `${formatWhole(value)} kcal`}
                overlay={showRollingOverlay ? { points: trend.calorieRolling, color: 'var(--text-secondary)' } : undefined}
                overlaySolid
                referenceLine={{
                  value: payload.targets.calories,
                  color: 'rgba(255,255,255,0.55)',
                }}
                height={168}
                ariaLabel="Calorie trend"
              />
            )}
          </div>

          <div className="mt-4">
            <div className="flex items-baseline justify-between gap-2">
              <p className="t-caption text-white">Protein</p>
              <p className="t-micro text-muted">Target {formatMacro(payload.targets.protein)} g</p>
            </div>
            {trend.proteinPoints.length === 0 ? (
              <p className="t-micro py-6 text-center text-muted">No protein days in this window</p>
            ) : (
              <Chart
                points={trend.proteinPoints}
                color="var(--chart-2)"
                formatValue={(value) => `${formatMacro(value)} g`}
                overlay={showRollingOverlay ? { points: trend.proteinRolling, color: 'var(--text-secondary)' } : undefined}
                overlaySolid
                referenceLine={{
                  value: payload.targets.protein,
                  color: 'rgba(255,255,255,0.55)',
                }}
                height={168}
                ariaLabel="Protein trend"
              />
            )}
          </div>

          {trend.caption ? (
            <p className="t-caption mt-3 text-secondary">{trend.caption}</p>
          ) : showRollingOverlay ? (
            <p className="t-micro mt-3 text-muted">Solid line is the trailing 7-day average of logged days.</p>
          ) : null}
        </Card>
      </section>

      <section className="space-y-2">
        <p className="t-label px-1 text-muted">Daily log</p>
        {loggedDays.length === 0 ? (
          <Card>
            <EmptyState icon={Utensils} sentence="No logged days yet." />
          </Card>
        ) : (
          <Card className="overflow-hidden">
            {loggedDays.map((day, index) => (
              <button
                key={day.date}
                type="button"
                onClick={() => onOpenDay(day.date)}
                className={`press flex w-full items-start gap-3 px-4 py-3 text-left ${index > 0 ? 'border-t border-hairline' : ''}`}
              >
                <span className="min-w-0 flex-1">
                  <span className="block t-body-sm text-white">{formatEasternWeekday(day.date)}</span>
                  <span className="mt-0.5 block t-caption text-secondary">
                    {formatWhole(day.calories)} / {formatWhole(day.calorieTarget)} kcal
                    {' · '}
                    {formatMacro(day.protein)} / {formatMacro(day.proteinTarget)} g protein
                  </span>
                  <span className="mt-0.5 block t-micro text-muted">
                    {formatMacro(day.carbs)} g carbs · {formatMacro(day.fat)} g fat · {day.mealsLogged} meals
                  </span>
                </span>
              </button>
            ))}
          </Card>
        )}
      </section>
    </div>
  );
}

function MealRow({
  meal,
  index,
  onOpen,
}: {
  meal: MealEntry;
  index: number;
  onOpen: (id: string) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onOpen(meal.id)}
      className={`press flex w-full items-start gap-3 px-4 py-3 text-left ${index > 0 ? 'border-t border-hairline' : ''}`}
    >
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className="t-body-sm text-white">{meal.meal}</span>
          {meal.time ? <span className="t-caption shrink-0 text-muted">{meal.time}</span> : null}
        </span>
        <span className="mt-0.5 block truncate t-caption text-secondary">{meal.description || 'No description'}</span>
        <span className="mt-0.5 block t-micro text-muted">
          {formatWhole(meal.calories)} kcal · {formatMacro(meal.protein)}P / {formatMacro(meal.carbs)}C / {formatMacro(meal.fat)}F
        </span>
      </span>
    </button>
  );
}

export function MealDetail({ meal }: { meal: MealEntry }) {
  return (
    <div className="space-y-4">
      <div>
        <p className="t-num-hero text-white">{formatWhole(meal.calories)}</p>
        <p className="t-caption mt-2 text-secondary">
          {meal.meal}
          {meal.time ? ` · ${meal.time}` : ''}
          {` · ${formatEasternWeekday(meal.date)}`}
        </p>
      </div>
      <p className="t-body-sm text-white">{meal.description || 'No description'}</p>
      <div className="overflow-hidden rounded-2xl border border-hairline px-4">
        <DetailRow label="Calories" value={`${formatWhole(meal.calories)} kcal`} />
        <div className="border-t border-hairline"><DetailRow label="Protein" value={`${formatMacro(meal.protein)} g`} /></div>
        <div className="border-t border-hairline"><DetailRow label="Carbs" value={`${formatMacro(meal.carbs)} g`} /></div>
        <div className="border-t border-hairline"><DetailRow label="Fat" value={`${formatMacro(meal.fat)} g`} /></div>
        <div className="border-t border-hairline"><DetailRow label="Fiber" value={`${formatMacro(meal.fiber)} g`} /></div>
        <div className="border-t border-hairline"><DetailRow label="Sodium" value={`${formatWhole(meal.sodium)} mg`} /></div>
        <div className="border-t border-hairline"><DetailRow label="Source" value={meal.source || '—'} /></div>
        <div className="border-t border-hairline"><DetailRow label="Notes" value={meal.notes || '—'} /></div>
      </div>
    </div>
  );
}

export function NutritionDayDetail({
  day,
  onOpenMeal,
}: {
  day: DayTotals;
  onOpenMeal: (id: string) => void;
}) {
  return (
    <div className="space-y-4">
      <div>
        <p className="t-num-hero text-white">{formatWhole(day.calories)}</p>
        <p className="t-caption mt-2 text-secondary">{formatEasternWeekday(day.date)}</p>
        <p className="t-micro mt-1 text-muted">
          {remainingCaloriesLabel(day.calories, day.calorieTarget)}
          {' · '}
          {remainingProteinLabel(day.protein, day.proteinTarget)}
        </p>
      </div>
      <div className="overflow-hidden rounded-2xl border border-hairline px-4">
        <DetailRow label="Calories" value={`${formatWhole(day.calories)} / ${formatWhole(day.calorieTarget)} kcal`} />
        <div className="border-t border-hairline">
          <DetailRow label="Protein" value={`${formatMacro(day.protein)} / ${formatMacro(day.proteinTarget)} g`} />
        </div>
        <div className="border-t border-hairline"><DetailRow label="Carbs" value={`${formatMacro(day.carbs)} g`} /></div>
        <div className="border-t border-hairline"><DetailRow label="Fat" value={`${formatMacro(day.fat)} g`} /></div>
        <div className="border-t border-hairline"><DetailRow label="Fiber" value={`${formatMacro(day.fiber)} g`} /></div>
        <div className="border-t border-hairline"><DetailRow label="Sodium" value={`${formatWhole(day.sodium)} mg`} /></div>
        <div className="border-t border-hairline"><DetailRow label="Meals" value={String(day.mealsLogged)} /></div>
      </div>
      {day.meals.length === 0 ? (
        <p className="t-caption text-muted">No individual meals on this day.</p>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-hairline">
          {day.meals.map((meal, index) => (
            <button
              key={meal.id}
              type="button"
              onClick={() => onOpenMeal(meal.id)}
              className={`press flex w-full items-start gap-3 px-4 py-3 text-left ${index > 0 ? 'border-t border-hairline' : ''}`}
            >
              <span className="min-w-0 flex-1">
                <span className="block t-body-sm text-white">
                  {meal.meal}
                  {meal.time ? ` · ${meal.time}` : ''}
                </span>
                <span className="mt-0.5 block t-caption text-secondary">{meal.description || 'No description'}</span>
                <span className="mt-0.5 block t-micro text-muted">
                  {formatWhole(meal.calories)} kcal · {formatMacro(meal.protein)} g protein
                </span>
              </span>
            </button>
          ))}
        </div>
      )}
      <p className="t-micro text-muted">{formatEasternMonthDay(day.date)}</p>
    </div>
  );
}
