'use client';

import { useState, useEffect, useCallback, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import PullToRefresh from '@/components/PullToRefresh';
import HealthTrends from '@/components/health/HealthTrends';
import { formatEasternWeekday } from '@/lib/dates';
import { clearStorageKeys, freshFetch } from '@/lib/freshFetch';

interface HealthLog {
  log_date: string;
  steps: number | null;
  active_calories: number | null;
  total_calories: number | null;
  bmr: number | null;
  distance_km: number | null;
  flights_climbed: number | null;
  activity_minutes: number | null;
  stand_hours: number | null;
  sleep_duration_minutes: number | null;
  sleep_total_hours: number | null;
  sleep_core_hours: number | null;
  sleep_deep_hours: number | null;
  sleep_rem_hours: number | null;
  sleep_awake_hours: number | null;
  heart_rate_avg: number | null;
  heart_rate_min: number | null;
  heart_rate_max: number | null;
  resting_heart_rate: number | null;
  hrv: number | null;
  spo2: number | null;
  respiratory_rate: number | null;
  vo2_max: number | null;
  weight_lbs: number | null;
}

const TABS = [
  { id: 'today', label: 'Today' },
  { id: 'trends', label: 'Trends' },
] as const;

type HealthTab = (typeof TABS)[number]['id'];

function SectionLabel({ children }: { children: string }) {
  return <p className="text-[10px] font-semibold text-[#444] uppercase tracking-widest px-1">{children}</p>;
}

function HealthPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tabFromUrl: HealthTab = searchParams.get('tab') === 'trends' ? 'trends' : 'today';
  const [activeTab, setActiveTab] = useState<HealthTab>(tabFromUrl);
  const [log, setLog] = useState<HealthLog | null>(null);
  const [asOf, setAsOf] = useState<string | null>(null);
  const [isToday, setIsToday] = useState(false);
  const [history, setHistory] = useState<HealthLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshCount, setRefreshCount] = useState(0);

  useEffect(() => {
    setActiveTab(tabFromUrl);
  }, [tabFromUrl]);

  function selectTab(tab: HealthTab) {
    setActiveTab(tab);
    const params = new URLSearchParams(searchParams.toString());
    if (tab === 'today') params.delete('tab');
    else params.set('tab', tab);
    const query = params.toString();
    router.replace(query ? `/health?${query}` : '/health', { scroll: false });
    if (navigator.vibrate) navigator.vibrate(8);
  }

  const fmt = (val: number | null | undefined, decimals = 1): string => {
    if (val === null || val === undefined) return '--';
    const n = Number(val);
    return isNaN(n) ? '--' : (decimals === 0 ? Math.round(n).toLocaleString() : n.toFixed(decimals));
  };

  const fetchHealthData = useCallback(async (fresh = false) => {
    try {
      const res = await freshFetch('/api/health/latest', { fresh });
      if (res.ok) {
        const data = await res.json();
        const latestLog = data.log || data.latest || null;
        const historicalData = Array.isArray(data.history) ? data.history : [];
        const nextAsOf = data.asOf || latestLog?.log_date || null;
        const nextIsToday = data.isToday === true;
        setLog(latestLog);
        setAsOf(nextAsOf);
        setIsToday(nextIsToday);
        setHistory(historicalData);
        localStorage.setItem('health-module-latest-v2', JSON.stringify({
          log: latestLog,
          asOf: nextAsOf,
          isToday: nextIsToday,
        }));
        localStorage.setItem('health-module-history', JSON.stringify(historicalData));
      }
    } catch (err) {
      console.error('Error reading health telemetry:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const cachedLatest = localStorage.getItem('health-module-latest-v2');
    const cachedHistory = localStorage.getItem('health-module-history');
    if (cachedLatest && cachedHistory) {
      try {
        const parsed = JSON.parse(cachedLatest);
        const cachedLog = parsed && typeof parsed === 'object' && 'log' in parsed ? parsed.log : null;
        setLog(cachedLog);
        setAsOf(parsed?.asOf ?? cachedLog?.log_date ?? null);
        setIsToday(parsed?.isToday === true);
        setHistory(JSON.parse(cachedHistory));
        setLoading(false);
      } catch {
        // A bad cache falls through to the network read.
      }
    }
    fetchHealthData(false);
  }, [fetchHealthData]);

  const handleRefresh = async () => {
    setRefreshing(true);
    clearStorageKeys(['health-module-latest', 'health-module-latest-v2', 'health-module-history', 'health-trends-v1']);
    setRefreshCount((c) => c + 1);
    try {
      await fetchHealthData(true);
    } finally {
      setRefreshing(false);
    }
  };

  const datedLabel = asOf ? formatEasternWeekday(asOf) : '';
  const dateStr = !log || !datedLabel ? '' : isToday ? datedLabel : `As of ${datedLabel}`;

  const last7Days = history.slice(0, 7);

  const getSleepTime = (item: HealthLog | null) => {
    if (!item) return 0;
    return Number(item.sleep_total_hours) || (item.sleep_duration_minutes ? item.sleep_duration_minutes / 60 : 0);
  };

  const todaySleep = getSleepTime(log);
  const avgSleep = last7Days.length
    ? (last7Days.reduce((s, l) => s + getSleepTime(l), 0) / last7Days.length).toFixed(1) : '0.0';

  const sleepStages = log ? [
    { label: 'Deep', val: Number(log.sleep_deep_hours) || 0, color: '#6366f1' },
    { label: 'REM',  val: Number(log.sleep_rem_hours)  || 0, color: '#a78bfa' },
    { label: 'Core', val: Number(log.sleep_core_hours) || 0, color: '#818cf8' },
    { label: 'Awake',val: Number(log.sleep_awake_hours)|| 0, color: '#f0a050' },
  ] : [];
  const sleepTotal = sleepStages.reduce((s, st) => s + st.val, 0);

  const sleepScore = sleepTotal > 0
    ? Math.min(100, Math.round(
        (Math.min(sleepTotal / 8, 1) * 60) +
        (Math.min((Number(log?.sleep_deep_hours) || 0) / sleepTotal / 0.20, 1) * 25) +
        (Math.min((Number(log?.sleep_rem_hours)  || 0) / sleepTotal / 0.25, 1) * 15)
      ))
    : null;

  const scoreColor = sleepScore === null ? '#555'
    : sleepScore >= 80 ? '#22c55e'
    : sleepScore >= 60 ? '#f0a050'
    : '#ef4444';

  return (
    <div className="fixed inset-0 bg-black text-white flex flex-col overflow-hidden select-none">

      <div className="flex-shrink-0 bg-black border-b border-[#1a1a1a] pt-14 px-4 pb-3 z-30">
        <div className="flex justify-between items-baseline mb-3">
          <div className="min-w-0">
            <h1 className="text-xl font-bold tracking-tight text-white font-display">Biometrics</h1>
            {refreshing ? (
              <p className="flex items-center gap-1.5 text-[10px] text-[#f0a050] font-semibold mt-0.5">
                <span className="w-2.5 h-2.5 border-2 border-[#f0a050] border-t-transparent rounded-full animate-spin" />
                Refreshing…
              </p>
            ) : (
              <p className="text-[10px] text-[#555] font-semibold uppercase tracking-wider mt-0.5 truncate">
                {dateStr || 'Apple Watch'}
              </p>
            )}
          </div>
          <div className="text-right shrink-0">
            {loading ? (
              <div className="w-4 h-4 border-2 border-[#f0a050] border-t-transparent rounded-full animate-spin" />
            ) : (
              <span className="text-[9px] font-mono font-medium text-[#22c55e] bg-[#22c55e]/10 px-2.5 py-1 rounded-full border border-[#22c55e]/20">
                Live Data Link
              </span>
            )}
          </div>
        </div>

        <div className="flex gap-1">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => selectTab(tab.id)}
              className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                activeTab === tab.id ? 'bg-[#f0a050] text-black' : 'bg-[#1a1a1a] text-[#555]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-4 pt-4 pb-24 scrollbar-hide">
        <PullToRefresh onRefresh={handleRefresh}>

          {activeTab === 'trends' ? (
            <HealthTrends refreshKey={refreshCount} />
          ) : loading && !log ? (
            <div className="space-y-3">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="bg-[#111] border border-[#1a1a1a] rounded-2xl p-4 animate-pulse">
                  <div className="h-3 w-20 bg-[#1a1a1a] rounded" />
                  <div className="h-7 w-28 bg-[#1a1a1a] rounded mt-3" />
                </div>
              ))}
            </div>
          ) : !log ? (
            <div className="bg-[#111] border border-[#1a1a1a] rounded-2xl p-6 text-center">
              <p className="text-sm text-[#888]">No readings yet</p>
              <p className="text-[11px] text-[#555] mt-1">Pull down to refresh today&apos;s numbers.</p>
            </div>
          ) : (
            <div className="space-y-6">

              <section className="space-y-3">
                <SectionLabel>Activity</SectionLabel>
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="bg-[#111] border border-[#1a1a1a] p-4 rounded-2xl min-w-0">
                      <p className="text-[10px] font-semibold text-[#555] uppercase tracking-wider">Steps</p>
                      <p className="text-2xl font-mono font-bold text-[#60a5fa] mt-2 truncate">
                        {fmt(log.steps, 0)}
                      </p>
                      <div className="w-full bg-sky-950/40 h-1.5 rounded-full mt-4 overflow-hidden">
                        <div className="bg-[#60a5fa] h-full rounded-full" style={{ width: `${Math.min(((log.steps || 0) / 10000) * 100, 100)}%` }} />
                      </div>
                      <p className="text-[9px] text-[#555] mt-1">Goal: 10,000</p>
                    </div>

                    <div className="bg-[#111] border border-[#1a1a1a] p-4 rounded-2xl min-w-0">
                      <p className="text-[10px] font-semibold text-[#555] uppercase tracking-wider">Active Cal</p>
                      <p className="text-2xl font-mono font-bold text-[#ef4444] mt-2 truncate">
                        {fmt(log.active_calories, 0)} <span className="text-xs text-[#555] font-sans font-normal">kcal</span>
                      </p>
                      <div className="w-full bg-[#201111] h-1.5 rounded-full mt-4 overflow-hidden">
                        <div className="bg-[#ef4444] h-full rounded-full" style={{ width: `${Math.min(((Number(log.active_calories) || 0) / 750) * 100, 100)}%` }} />
                      </div>
                      <p className="text-[9px] text-[#555] mt-1">Goal: 750 kcal</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="bg-[#111] border border-[#1a1a1a] p-4 rounded-2xl min-w-0">
                      <p className="text-[10px] font-semibold text-[#555] uppercase tracking-wider">Exercise</p>
                      <p className="text-2xl font-mono font-bold text-[#22c55e] mt-2 truncate">
                        {fmt(log.activity_minutes, 0)} <span className="text-xs text-[#555] font-sans font-normal">min</span>
                      </p>
                      <div className="w-full bg-[#122418] h-1.5 rounded-full mt-4 overflow-hidden">
                        <div className="bg-[#22c55e] h-full rounded-full" style={{ width: `${Math.min(((Number(log.activity_minutes) || 0) / 30) * 100, 100)}%` }} />
                      </div>
                      <p className="text-[9px] text-[#555] mt-1">Goal: 30 min</p>
                    </div>

                    <div className="bg-[#111] border border-[#1a1a1a] p-4 rounded-2xl min-w-0">
                      <p className="text-[10px] font-semibold text-[#555] uppercase tracking-wider">Stand Hours</p>
                      <p className="text-2xl font-mono font-bold text-[#fb923c] mt-2 truncate">
                        {fmt(log.stand_hours, 0)} <span className="text-xs text-[#555] font-sans font-normal">hrs</span>
                      </p>
                      <div className="w-full bg-orange-950/30 h-1.5 rounded-full mt-4 overflow-hidden">
                        <div className="bg-[#fb923c] h-full rounded-full" style={{ width: `${Math.min(((Number(log.stand_hours) || 0) / 12) * 100, 100)}%` }} />
                      </div>
                      <p className="text-[9px] text-[#555] mt-1">Goal: 12 hrs</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="bg-[#111] border border-[#1a1a1a] p-4 rounded-2xl min-w-0">
                      <p className="text-[10px] font-semibold text-[#555] uppercase tracking-wider">Distance</p>
                      <p className="text-2xl font-mono font-bold text-[#34d399] mt-2 truncate">
                        {log.distance_km ? (Number(log.distance_km) * 0.621371).toFixed(2) : '--'}
                        <span className="text-xs text-[#555] font-sans font-normal"> mi</span>
                      </p>
                    </div>

                    <div className="bg-[#111] border border-[#1a1a1a] p-4 rounded-2xl min-w-0">
                      <p className="text-[10px] font-semibold text-[#555] uppercase tracking-wider">Flights</p>
                      <p className="text-2xl font-mono font-bold text-[#f472b6] mt-2 truncate">
                        {fmt(log.flights_climbed, 0)}
                        <span className="text-xs text-[#555] font-sans font-normal"> floors</span>
                      </p>
                    </div>
                  </div>

                  {log.total_calories && (
                    <div className="bg-[#111] border border-[#1a1a1a] p-4 rounded-2xl flex justify-between items-center gap-3">
                      <div className="min-w-0">
                        <p className="text-[10px] font-semibold text-[#555] uppercase tracking-wider">Total Burn</p>
                        <p className="text-sm text-[#ccc] mt-0.5">Active + BMR</p>
                      </div>
                      <p className="text-xl font-mono font-bold text-white shrink-0">
                        {fmt(log.total_calories, 0)} <span className="text-xs text-[#555]">kcal</span>
                      </p>
                    </div>
                  )}
                </div>
              </section>

              <section className="space-y-3">
                <SectionLabel>Sleep</SectionLabel>
                <div className="space-y-4">
                  <div className="bg-[#111] border border-[#1a1a1a] p-4 rounded-2xl">
                    <div className="flex justify-between items-start gap-3">
                      <div className="min-w-0">
                        <p className="text-[10px] font-semibold text-[#555] uppercase tracking-wider">Total Sleep</p>
                        <p className="text-4xl font-mono font-bold text-indigo-400 mt-2">
                          {todaySleep > 0 ? todaySleep.toFixed(1) : '--'}
                          <span className="text-xs font-sans text-[#555] font-medium"> hrs</span>
                        </p>
                      </div>
                      {sleepScore !== null && (
                        <div className="text-right shrink-0">
                          <p className="text-[10px] font-semibold text-[#555] uppercase tracking-wider">Sleep Score</p>
                          <p className="text-3xl font-mono font-bold mt-1" style={{ color: scoreColor }}>
                            {sleepScore}
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="w-full bg-indigo-950/20 h-2 rounded-full mt-5 overflow-hidden">
                      <div
                        className="bg-indigo-400 h-full rounded-full transition-all"
                        style={{ width: `${Math.min((todaySleep / 8) * 100, 100)}%` }}
                      />
                    </div>
                    <div className="flex justify-between mt-1">
                      <p className="text-[9px] text-[#555]">0h</p>
                      <p className="text-[9px] text-[#555]">Goal: 8h</p>
                    </div>
                  </div>

                  {sleepTotal > 0 && (
                    <div className="bg-[#111] border border-[#1a1a1a] p-4 rounded-2xl">
                      <p className="text-[10px] font-semibold text-[#555] uppercase tracking-wider mb-3">Stage Breakdown</p>
                      <div className="flex h-4 rounded-full overflow-hidden w-full">
                        {sleepStages.filter(s => s.val > 0).map((stage) => (
                          <div
                            key={stage.label}
                            style={{
                              width: `${(stage.val / sleepTotal) * 100}%`,
                              backgroundColor: stage.color,
                            }}
                          />
                        ))}
                      </div>
                      <div className="grid grid-cols-2 gap-2 mt-4">
                        {sleepStages.map((stage) => (
                          <div key={stage.label} className="flex items-center gap-2 min-w-0">
                            <div className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: stage.color }} />
                            <span className="text-[10px] text-[#888] truncate">{stage.label}</span>
                            <span className="text-[10px] font-mono ml-auto shrink-0" style={{ color: stage.color }}>
                              {stage.val > 0 ? `${stage.val.toFixed(1)}h` : '--'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="bg-[#111] border border-[#1a1a1a] p-4 rounded-2xl flex justify-between items-center gap-3">
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold text-[#555] uppercase tracking-wider">7-Day Average</p>
                      <p className="text-sm font-mono text-[#ccc] mt-1 truncate">{avgSleep} hrs / night</p>
                    </div>
                    <span className={`text-[10px] font-mono px-2.5 py-1 rounded-full shrink-0 ${
                      Number(avgSleep) >= 7.0
                        ? 'bg-[#22c55e]/10 text-[#22c55e] border border-[#22c55e]/20'
                        : 'bg-[#f0a050]/10 text-[#f0a050] border border-[#f0a050]/20'
                    }`}>
                      {Number(avgSleep) >= 7.0 ? 'Optimal' : 'Deficit'}
                    </span>
                  </div>
                </div>
              </section>

              <section className="space-y-3">
                <SectionLabel>Vitals</SectionLabel>
                <div className="space-y-4">
                  <div className="bg-[#111] border border-[#1a1a1a] p-4 rounded-2xl">
                    <p className="text-[10px] font-semibold text-[#555] uppercase tracking-wider mb-4">Heart Rate</p>
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="min-w-0">
                        <p className="text-[9px] text-[#555] uppercase tracking-wider">Min</p>
                        <p className="text-xl font-mono font-bold text-[#60a5fa] mt-1">{fmt(log.heart_rate_min, 0)}</p>
                        <p className="text-[9px] text-[#555]">bpm</p>
                      </div>
                      <div className="border-x border-[#1a1a1a] min-w-0">
                        <p className="text-[9px] text-[#555] uppercase tracking-wider">Avg</p>
                        <p className="text-xl font-mono font-bold text-[#ef4444] mt-1">{fmt(log.heart_rate_avg, 0)}</p>
                        <p className="text-[9px] text-[#555]">bpm</p>
                      </div>
                      <div className="min-w-0">
                        <p className="text-[9px] text-[#555] uppercase tracking-wider">Max</p>
                        <p className="text-xl font-mono font-bold text-rose-400 mt-1">{fmt(log.heart_rate_max, 0)}</p>
                        <p className="text-[9px] text-[#555]">bpm</p>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="bg-[#111] border border-[#1a1a1a] p-4 rounded-2xl min-w-0">
                      <p className="text-[10px] font-semibold text-[#555] uppercase tracking-wider">Resting HR</p>
                      <p className="text-3xl font-mono font-bold text-[#ef4444] mt-2 truncate">
                        {fmt(log.resting_heart_rate, 0)}
                        <span className="text-xs uppercase tracking-wider text-[#555] font-sans font-semibold"> bpm</span>
                      </p>
                    </div>
                    <div className="bg-[#111] border border-[#1a1a1a] p-4 rounded-2xl min-w-0">
                      <p className="text-[10px] font-semibold text-[#555] uppercase tracking-wider">HRV</p>
                      <p className="text-3xl font-mono font-bold text-purple-400 mt-2 truncate">
                        {fmt(log.hrv, 0)}
                        <span className="text-xs uppercase tracking-wider text-[#555] font-sans font-semibold"> ms</span>
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="bg-[#111] border border-[#1a1a1a] p-4 rounded-2xl min-w-0">
                      <p className="text-[10px] font-semibold text-[#555] uppercase tracking-wider">Blood O₂</p>
                      <p className="text-3xl font-mono font-bold text-sky-400 mt-2 truncate">
                        {fmt(log.spo2, 1)}
                        <span className="text-xs uppercase tracking-wider text-[#555] font-sans font-semibold"> %</span>
                      </p>
                    </div>
                    <div className="bg-[#111] border border-[#1a1a1a] p-4 rounded-2xl min-w-0">
                      <p className="text-[10px] font-semibold text-[#555] uppercase tracking-wider">Resp. Rate</p>
                      <p className="text-3xl font-mono font-bold text-teal-400 mt-2 truncate">
                        {fmt(log.respiratory_rate, 1)}
                        <span className="text-xs uppercase tracking-wider text-[#555] font-sans font-semibold"> /min</span>
                      </p>
                    </div>
                  </div>

                  {log.vo2_max && (
                    <div className="bg-[#111] border border-[#1a1a1a] p-4 rounded-2xl flex justify-between items-center gap-3">
                      <div className="min-w-0">
                        <p className="text-[10px] font-semibold text-[#555] uppercase tracking-wider">VO₂ Max</p>
                        <p className="text-[10px] text-[#555] mt-0.5">Cardio fitness</p>
                      </div>
                      <div className="text-right min-w-0">
                        <p className="text-xl font-mono font-bold text-emerald-400">
                          {fmt(log.vo2_max, 1)}
                          <span className="text-xs text-[#555] font-sans font-normal"> ml/kg/min</span>
                        </p>
                        <p className="text-[9px] text-[#555] mt-0.5">
                          {Number(log.vo2_max) >= 42 ? 'Above Average' : Number(log.vo2_max) >= 35 ? 'Average' : 'Below Average'}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </section>

            </div>
          )}
        </PullToRefresh>
      </div>

    </div>
  );
}

export default function HealthPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-black" />}>
      <HealthPageInner />
    </Suspense>
  );
}
