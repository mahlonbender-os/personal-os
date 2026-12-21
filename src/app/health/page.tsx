'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AudioLines,
  Brain,
  ChevronDown,
  Dumbbell,
  Footprints,
  HeartPulse,
  Moon,
  Scale,
  Utensils,
  type LucideIcon,
} from 'lucide-react';
import PullToRefresh from '@/components/PullToRefresh';
import Modal from '@/components/Modal';
import { ActivityRings, WeekRingStrip } from '@/components/health/ActivityRings';
import { GoalTracker } from '@/components/health/GoalTracker';
import { LiftDetail, LiftList } from '@/components/health/Lifts';
import { MetricDetail, clearSeriesCache } from '@/components/health/MetricDetail';
import { MealDetail, NutritionDayDetail, NutritionSignInCard, NutritionTab } from '@/components/health/Nutrition';
import { WorkoutDetail, WorkoutList } from '@/components/health/Workouts';
import { YearCompare } from '@/components/health/YearCompare';
import { Card } from '@/components/ui/Card';
import { Donut, Sparkline } from '@/components/ui/Chart';
import { EmptyState } from '@/components/ui/EmptyState';
import { Skeleton } from '@/components/ui/Skeleton';
import { ICON_STROKE } from '@/components/ui/icons';
import { clearStorageKeys, freshFetch } from '@/lib/freshFetch';
import { easternToday, formatEasternMonthDay, formatEasternWeekday } from '@/lib/dates';
import { isGoalTrackerPayload, type GoalTrackerPayload } from '@/lib/healthGoals';
import { isLiftsPayload, type LiftsPayload } from '@/lib/healthLifts';
import { isNutritionPayload, type NutritionPayload } from '@/lib/mealLogSheet';
import {
  HEALTH_CATEGORIES,
  formatHealthValue,
  metricByKey,
  type HealthCategoryId,
  type HighlightCard,
  type MetricListItem,
  type RingPeriod,
  type SummaryPayload,
} from '@/lib/healthMetrics';
import {
  isHighlightCard,
  isHighlightsResponse,
  isMetricList,
  isMetricsResponse,
  isSummaryPayload,
  isWorkoutList,
  metricsInCategory,
} from '@/lib/healthRead';
import { parseHealthNumber } from '@/lib/healthTrends';
import type { CountedWorkout } from '@/lib/healthWorkouts';
import { isYoyPayload, type YoyPayload } from '@/lib/healthYoy';

const SUMMARY_KEY = 'health-summary-v1';
const HIGHLIGHTS_KEY = 'health-highlights-v2';
const WORKOUTS_KEY = 'health-workouts-v3';
const METRICS_KEY = 'health-metrics-v1';
const GOALS_KEY = 'health-goals-v1';
const YOY_KEY = 'health-yoy-v1';
const LIFTS_KEY = 'health-lifts-v2';
const NUTRITION_KEY = 'health-nutrition-v1';
const RETIRED_KEYS = [
  'health-module-latest',
  'health-module-latest-v2',
  'health-module-history',
  'health-trends-v1',
  'health-highlights-v1',
  'health-workouts-v1',
  'health-workouts-v2',
  'health-lifts-v1',
];

const TABS = [
  { id: 'summary', label: 'Summary' },
  { id: 'workouts', label: 'Workouts' },
  { id: 'lifts', label: 'Lifts' },
  { id: 'nutrition', label: 'Nutrition' },
] as const;

type HealthTab = (typeof TABS)[number]['id'];
type ModalState =
  | { kind: 'metric'; key: string }
  | { kind: 'workout'; id: string }
  | { kind: 'lift'; id: string }
  | { kind: 'meal'; id: string }
  | { kind: 'nutrition-day'; date: string }
  | { kind: 'all' };

type NutritionGate = 'reauth' | 'sheet_unavailable';

type WorkoutCounts = {
  week_gym_days: number;
  week_walks: number;
  month_gym_days: number;
  month_walks: number;
};

const CATEGORY_ICONS: Record<HealthCategoryId, LucideIcon> = {
  activity: Activity,
  heart: HeartPulse,
  sleep: Moon,
  body: Scale,
  mobility: Footprints,
  hearing: AudioLines,
  mindfulness: Brain,
  nutrition: Utensils,
};

const SLEEP_STAGES = [
  { key: 'sleep_deep_hours', label: 'Deep', color: 'var(--chart-3)' },
  { key: 'sleep_rem_hours', label: 'REM', color: 'var(--chart-4)' },
  { key: 'sleep_core_hours', label: 'Core', color: 'var(--chart-2)' },
  { key: 'sleep_awake_hours', label: 'Awake', color: 'var(--amber)' },
];

function readStored<T>(key: string, accept: (value: unknown) => value is T): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { v?: unknown; payload?: unknown };
    if (parsed.v !== 1 || !accept(parsed.payload)) return null;
    return parsed.payload;
  } catch {
    return null;
  }
}

function writeStored(key: string, payload: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify({ v: 1, payload }));
  } catch {
    // A blocked cache still leaves the network read in place.
  }
}

function isHighlightList(value: unknown): value is HighlightCard[] {
  return Array.isArray(value) && value.every(isHighlightCard);
}

function isWorkoutCounts(value: unknown): value is WorkoutCounts {
  if (!value || typeof value !== 'object') return false;
  const counts = value as WorkoutCounts;
  return [counts.week_gym_days, counts.week_walks, counts.month_gym_days, counts.month_walks]
    .every((item) => typeof item === 'number' && Number.isFinite(item));
}

function isWorkoutsPayload(value: unknown): value is { workouts: CountedWorkout[]; counts?: WorkoutCounts } {
  if (!value || typeof value !== 'object') return false;
  const payload = value as { workouts?: unknown; counts?: unknown };
  if (!isWorkoutList(payload.workouts)) return false;
  return payload.counts == null || isWorkoutCounts(payload.counts);
}

export default function HealthPage() {
  const [tab, setTab] = useState<HealthTab>('summary');
  const [period, setPeriod] = useState<RingPeriod>('D');
  const [openCategory, setOpenCategory] = useState<HealthCategoryId | null>(null);
  const [summary, setSummary] = useState<SummaryPayload | null>(null);
  const [highlights, setHighlights] = useState<HighlightCard[]>([]);
  const [workouts, setWorkouts] = useState<CountedWorkout[]>([]);
  const [workoutCounts, setWorkoutCounts] = useState<WorkoutCounts | null>(null);
  const [metrics, setMetrics] = useState<MetricListItem[]>([]);
  const [goals, setGoals] = useState<GoalTrackerPayload | null>(null);
  const [yoy, setYoy] = useState<YoyPayload | null>(null);
  const [lifts, setLifts] = useState<LiftsPayload | null>(null);
  const [nutrition, setNutrition] = useState<NutritionPayload | null>(null);
  const [nutritionGate, setNutritionGate] = useState<NutritionGate | null>(null);
  const [booting, setBooting] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [modal, setModal] = useState<ModalState | null>(null);
  const closeModal = useCallback(() => setModal(null), []);

  const applyPayloads = useCallback(async (fresh: boolean) => {
    const [summaryRes, highlightRes, workoutRes, metricRes, goalsRes, yoyRes, liftsRes, nutritionRes] = await Promise.all([
      freshFetch('/api/health/summary', { fresh }).then((res) => (res.ok ? res.json() : null)).catch(() => null),
      freshFetch('/api/health/highlights', { fresh }).then((res) => (res.ok ? res.json() : null)).catch(() => null),
      freshFetch('/api/health/workouts', { fresh }).then((res) => (res.ok ? res.json() : null)).catch(() => null),
      freshFetch('/api/health/metrics', { fresh }).then((res) => (res.ok ? res.json() : null)).catch(() => null),
      freshFetch('/api/health/goals', { fresh }).then((res) => (res.ok ? res.json() : null)).catch(() => null),
      freshFetch('/api/health/yoy', { fresh }).then((res) => (res.ok ? res.json() : null)).catch(() => null),
      freshFetch('/api/health/lifts', { fresh }).then((res) => (res.ok ? res.json() : null)).catch(() => null),
      freshFetch('/api/health/nutrition', { fresh }).then((res) => res.json().catch(() => null)).catch(() => null),
    ]);
    if (isSummaryPayload(summaryRes)) {
      setSummary(summaryRes);
      writeStored(SUMMARY_KEY, summaryRes);
    }
    if (isHighlightsResponse(highlightRes)) {
      setHighlights(highlightRes.cards);
      writeStored(HIGHLIGHTS_KEY, highlightRes.cards);
    }
    if (isWorkoutsPayload(workoutRes)) {
      setWorkouts(workoutRes.workouts);
      setWorkoutCounts(workoutRes.counts ?? null);
      writeStored(WORKOUTS_KEY, workoutRes);
    }
    if (isMetricsResponse(metricRes)) {
      setMetrics(metricRes.metrics);
      writeStored(METRICS_KEY, metricRes.metrics);
    }
    if (isGoalTrackerPayload(goalsRes)) {
      setGoals(goalsRes);
      writeStored(GOALS_KEY, goalsRes);
    }
    if (isYoyPayload(yoyRes)) {
      setYoy(yoyRes);
      writeStored(YOY_KEY, yoyRes);
    }
    if (isLiftsPayload(liftsRes)) {
      setLifts(liftsRes);
      writeStored(LIFTS_KEY, liftsRes);
    }
    if (nutritionRes && typeof nutritionRes === 'object' && (nutritionRes as { code?: unknown }).code === 'reauth') {
      setNutritionGate('reauth');
    } else if (nutritionRes && typeof nutritionRes === 'object' && (nutritionRes as { code?: unknown }).code === 'sheet_unavailable') {
      setNutritionGate('sheet_unavailable');
    } else if (isNutritionPayload(nutritionRes)) {
      setNutrition(nutritionRes);
      setNutritionGate(null);
      writeStored(NUTRITION_KEY, nutritionRes);
    } else if (nutritionRes) {
      setNutritionGate('sheet_unavailable');
    }
  }, []);

  useEffect(() => {
    clearStorageKeys(RETIRED_KEYS);
    const cachedSummary = readStored(SUMMARY_KEY, isSummaryPayload);
    const cachedHighlights = readStored(HIGHLIGHTS_KEY, isHighlightList);
    const cachedWorkouts = readStored(WORKOUTS_KEY, isWorkoutsPayload);
    const cachedMetrics = readStored(METRICS_KEY, isMetricList);
    const cachedGoals = readStored(GOALS_KEY, isGoalTrackerPayload);
    const cachedYoy = readStored(YOY_KEY, isYoyPayload);
    const cachedLifts = readStored(LIFTS_KEY, isLiftsPayload);
    const cachedNutrition = readStored(NUTRITION_KEY, isNutritionPayload);
    if (cachedSummary) setSummary(cachedSummary);
    if (cachedHighlights) setHighlights(cachedHighlights);
    if (cachedWorkouts) {
      setWorkouts(cachedWorkouts.workouts);
      setWorkoutCounts(cachedWorkouts.counts ?? null);
    }
    if (cachedMetrics) setMetrics(cachedMetrics);
    if (cachedGoals) setGoals(cachedGoals);
    if (cachedYoy) setYoy(cachedYoy);
    if (cachedLifts) setLifts(cachedLifts);
    if (cachedNutrition) setNutrition(cachedNutrition);
    if (cachedSummary || cachedWorkouts || cachedNutrition) setBooting(false);
    applyPayloads(false).finally(() => setBooting(false));
  }, [applyPayloads]);

  const handleRefresh = async () => {
    setRefreshing(true);
    clearStorageKeys([...RETIRED_KEYS, SUMMARY_KEY, HIGHLIGHTS_KEY, WORKOUTS_KEY, METRICS_KEY, GOALS_KEY, YOY_KEY, LIFTS_KEY, NUTRITION_KEY]);
    clearSeriesCache();
    try {
      await applyPayloads(true);
    } finally {
      setRefreshing(false);
    }
  };

  const latest = summary?.latest;
  const hasData = Boolean(latest && Object.keys(latest).length > 0) || workouts.length > 0 || Boolean(lifts?.sessions.length);
  const today = summary?.date || easternToday();
  const snapshot = summary?.periods[period];

  const ordered: Array<{ kind: 'category'; id: HealthCategoryId; label: string } | { kind: 'workouts' }> = [];
  for (const category of HEALTH_CATEGORIES) {
    if (category.id === 'nutrition' && workouts.length > 0) ordered.push({ kind: 'workouts' });
    if (latest && metricsInCategory(category.id, latest).length > 0) {
      ordered.push({ kind: 'category', id: category.id, label: category.label });
    }
  }

  const sleepSlices = SLEEP_STAGES
    .map((stage) => ({
      label: stage.label,
      color: stage.color,
      value: parseHealthNumber(summary?.day?.[stage.key]) || 0,
    }))
    .filter((stage) => stage.value > 0);

  const liftSession = modal?.kind === 'lift'
    ? lifts?.sessions.find((item) => item.id === modal.id)
    : null;
  const nutritionMeals = nutrition
    ? [...nutrition.todayTotals.meals, ...nutrition.days.flatMap((day) => day.meals)]
    : [];
  const openMeal = modal?.kind === 'meal'
    ? nutritionMeals.find((item) => item.id === modal.id)
    : null;
  const openDay = modal?.kind === 'nutrition-day'
    ? (nutrition?.days.find((day) => day.date === modal.date) || (nutrition?.todayTotals.date === modal.date ? nutrition.todayTotals : null))
    : null;

  const modalTitle = modal?.kind === 'all'
    ? 'All Data'
    : modal?.kind === 'metric'
      ? (metricByKey(modal.key)?.label || 'Metric')
      : modal?.kind === 'workout'
        ? (workouts.find((item) => item.id === modal.id)?.workout_type || 'Workout')
        : modal?.kind === 'lift'
          ? (liftSession?.name || 'Lift')
          : modal?.kind === 'meal'
            ? (openMeal?.meal || 'Meal')
            : modal?.kind === 'nutrition-day'
              ? (openDay ? formatEasternWeekday(openDay.date) : 'Day')
              : '';

  return (
    <div className="fixed inset-0 flex flex-col overflow-hidden bg-black text-white select-none">
      <div className="z-30 flex-shrink-0 border-b border-hairline bg-black page-top px-4 pb-3">
        <div className="mb-3">
          <h1 className="t-title text-white">Health</h1>
          {refreshing ? (
            <p className="t-micro mt-0.5 font-semibold text-amber">Refreshing…</p>
          ) : (
            <p className="t-caption mt-0.5 text-muted">{today ? formatEasternWeekday(today) : 'Apple Watch'}</p>
          )}
        </div>
        <div className="grid grid-cols-4 gap-1 rounded-xl bg-surface-3 p-1">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                if (navigator.vibrate) navigator.vibrate(8);
              }}
              className={`press rounded-lg py-1.5 t-caption font-semibold ${
                tab === item.id ? 'bg-amber text-black' : 'text-muted'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-4 pb-24 pt-4 scrollbar-hide">
        <PullToRefresh onRefresh={handleRefresh}>
          {booting && !hasData && tab !== 'nutrition' ? (
            <div className="space-y-3">
              <Skeleton className="h-52 w-full rounded-2xl" />
              <Skeleton className="h-24 w-full rounded-2xl" />
              <Skeleton className="h-40 w-full rounded-2xl" />
            </div>
          ) : tab === 'nutrition' ? (
            <div className="space-y-4">
              {nutritionGate ? <NutritionSignInCard unavailable={nutritionGate === 'sheet_unavailable'} /> : null}
              {nutrition ? (
                <NutritionTab
                  payload={nutrition}
                  onOpenMeal={(id) => setModal({ kind: 'meal', id })}
                  onOpenDay={(date) => setModal({ kind: 'nutrition-day', date })}
                />
              ) : nutritionGate ? null : (
                <Card>
                  <EmptyState icon={Utensils} sentence="Meal log is still loading." />
                </Card>
              )}
            </div>
          ) : !hasData ? (
            <Card>
              <EmptyState icon={Activity} sentence="No health data yet. Pull down to refresh." />
            </Card>
          ) : tab === 'workouts' ? (
            workouts.length === 0 ? (
              <Card>
                <EmptyState icon={Dumbbell} sentence="No workouts yet. They show up after Apple Watch sends a workout." />
              </Card>
            ) : (
              <WorkoutList
                workouts={workouts}
                today={today}
                counts={workoutCounts}
                onOpen={(id) => setModal({ kind: 'workout', id })}
              />
            )
          ) : tab === 'lifts' ? (
            lifts ? (
              <LiftList payload={lifts} onOpen={(id) => setModal({ kind: 'lift', id })} />
            ) : (
              <Card>
                <EmptyState icon={Dumbbell} sentence="Lift history is still loading." />
              </Card>
            )
          ) : (
            <div className="space-y-6">
              {goals ? <GoalTracker goals={goals} /> : null}

              {snapshot ? (
                <Card hero className="p-4">
                  <ActivityRings
                    period={period}
                    onPeriod={setPeriod}
                    snapshot={snapshot}
                    dateLabel={period === 'D' ? 'Today' : period === 'W' ? 'This week' : 'This month'}
                  />
                </Card>
              ) : null}

              {summary?.week ? (
                <Card className="p-3">
                  <p className="t-label mb-2 px-1 text-muted">Last 7 days</p>
                  <WeekRingStrip days={summary.week} today={today} />
                </Card>
              ) : null}

              {highlights.length > 0 ? (
                <section className="space-y-3">
                  <p className="t-label px-1 text-muted">Highlights</p>
                  {highlights.map((card) => (
                    <Card key={card.key} className="p-4">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="t-body-sm text-white">{card.label}</p>
                        {card.unit ? <p className="text-[11px] text-muted">{card.unit}</p> : null}
                      </div>
                      <div className="mt-2 grid grid-cols-3 gap-2">
                        {card.averages.map((avg) => {
                          if (avg.samples <= 0) return null;
                          const shown = avg.samples >= 3 ? parseHealthNumber(avg.value) : null;
                          return (
                            <div key={avg.window} className="min-w-0">
                              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">{avg.window}</p>
                              <p className="mt-0.5 font-mono text-sm text-white">
                                {avg.samples < 3 || shown == null
                                  ? <span className="font-sans text-[11px] text-muted">thin data</span>
                                  : formatHealthValue(shown, card)}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                      <div className="mt-2">
                        <Sparkline points={card.points} color={card.color} />
                      </div>
                    </Card>
                  ))}
                </section>
              ) : null}

              {yoy ? <YearCompare payload={yoy} /> : null}

              {ordered.length > 0 ? (
                <section className="space-y-3">
                  <p className="t-label px-1 text-muted">Categories</p>
                  <Card className="overflow-hidden">
                    {ordered.map((row, index) => {
                      if (row.kind === 'workouts') {
                        const latestWorkout = workouts[0];
                        return (
                          <button
                            key="workouts"
                            type="button"
                            onClick={() => setTab('workouts')}
                            className={`press flex w-full items-center gap-3 px-4 py-3 text-left ${index > 0 ? 'border-t border-hairline' : ''}`}
                          >
                            <Dumbbell strokeWidth={ICON_STROKE} size={18} className="shrink-0 text-amber" />
                            <span className="t-body-sm min-w-0 flex-1 text-white">Workouts</span>
                            <span className="t-caption shrink-0 text-muted">
                              {latestWorkout ? latestWorkout.workout_type : `${workouts.length}`}
                            </span>
                            <ChevronDown strokeWidth={ICON_STROKE} size={16} className="shrink-0 -rotate-90 text-muted" />
                          </button>
                        );
                      }
                      const Icon = CATEGORY_ICONS[row.id];
                      const rows = latest ? metricsInCategory(row.id, latest) : [];
                      const first = rows[0];
                      const firstValue = parseHealthNumber(first?.value?.value);
                      const open = openCategory === row.id;
                      return (
                        <div key={row.id} className={index > 0 ? 'border-t border-hairline' : ''}>
                          <button
                            type="button"
                            onClick={() => setOpenCategory(open ? null : row.id)}
                            className="press flex w-full items-center gap-3 px-4 py-3 text-left"
                          >
                            <Icon strokeWidth={ICON_STROKE} size={18} className="shrink-0 text-amber" />
                            <span className="t-body-sm min-w-0 flex-1 text-white">{row.label}</span>
                            {first && firstValue != null ? (
                              <span className="t-caption max-w-[40%] truncate text-muted">
                                {formatHealthValue(firstValue, first.metric)}
                                {first.metric.unit ? ` ${first.metric.unit}` : ''}
                              </span>
                            ) : null}
                            <ChevronDown strokeWidth={ICON_STROKE} size={16} className={`shrink-0 text-muted ${open ? 'rotate-180' : ''}`} />
                          </button>
                          {open ? (
                            <div className="space-y-1 px-4 pb-3">
                              {row.id === 'sleep' && sleepSlices.length > 0 ? (
                                <div className="py-2">
                                  <Donut slices={sleepSlices} formatValue={(value) => `${value.toFixed(1)}h`} />
                                </div>
                              ) : null}
                              {rows.map((item) => {
                                const value = parseHealthNumber(item.value?.value);
                                if (value == null) return null;
                                return (
                                  <button
                                    key={item.metric.key}
                                    type="button"
                                    onClick={() => setModal({ kind: 'metric', key: item.metric.key })}
                                    className="press flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left"
                                  >
                                    <span className="t-body-sm min-w-0 flex-1 text-secondary">{item.metric.label}</span>
                                    <span className="t-caption shrink-0 font-mono text-white">
                                      {formatHealthValue(value, item.metric)}
                                      {item.metric.unit ? ` ${item.metric.unit}` : ''}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </Card>
                </section>
              ) : null}

              {metrics.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setModal({ kind: 'all' })}
                  className="press w-full rounded-2xl border border-hairline bg-surface-2 px-4 py-4 text-left"
                >
                  <span className="t-body-sm text-white">Show All Data</span>
                  <span className="t-caption mt-0.5 block text-muted">{metrics.length} metrics with readings</span>
                </button>
              ) : null}
            </div>
          )}
        </PullToRefresh>
      </div>

      {modal ? (
        <Modal title={modalTitle} onClose={closeModal} align="sheet">
          {modal.kind === 'metric' ? <MetricDetail metricKey={modal.key} /> : null}
          {modal.kind === 'workout' ? (
            <WorkoutDetail id={modal.id} fallback={workouts.find((item) => item.id === modal.id)} />
          ) : null}
          {modal.kind === 'lift' && liftSession ? <LiftDetail session={liftSession} /> : null}
          {modal.kind === 'meal' && openMeal ? <MealDetail meal={openMeal} /> : null}
          {modal.kind === 'nutrition-day' && openDay ? (
            <NutritionDayDetail day={openDay} onOpenMeal={(id) => setModal({ kind: 'meal', id })} />
          ) : null}
          {modal.kind === 'all' ? (
            metrics.length === 0 ? (
              <EmptyState icon={Activity} sentence="No metrics with data yet." />
            ) : (
              <div>
                {metrics.map((item, index) => {
                  const value = parseHealthNumber(item.value);
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setModal({ kind: 'metric', key: item.key })}
                      className={`press flex w-full items-center gap-3 py-3 text-left ${index > 0 ? 'border-t border-hairline' : ''}`}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate t-body-sm text-white">{item.label}</span>
                        <span className="block t-micro text-muted">{formatEasternMonthDay(item.date)}</span>
                      </span>
                      <span className="t-caption shrink-0 font-mono text-white">
                        {value == null ? '—' : formatHealthValue(value, item)}
                        {item.unit ? ` ${item.unit}` : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
            )
          ) : null}
        </Modal>
      ) : null}
    </div>
  );
}
