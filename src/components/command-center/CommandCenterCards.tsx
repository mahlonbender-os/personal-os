'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Activity,
  CalendarDays,
  CheckSquare,
  CloudSun,
  Fuel,
  LineChart,
  Wallet,
} from 'lucide-react';
import PullToRefresh from '@/components/PullToRefresh';
import FuelLogForm from '@/components/FuelLogForm';
import { Card } from '@/components/ui/Card';
import { Sparkline, type ChartPoint } from '@/components/ui/Chart';
import { CountUp } from '@/components/ui/CountUp';
import { EmptyState } from '@/components/ui/EmptyState';
import { ICON_STROKE } from '@/components/ui/icons';
import { Skeleton } from '@/components/ui/Skeleton';
import { clearStoragePrefix, freshFetch } from '@/lib/freshFetch';
import { analyzeFuel, type SinceLastFull } from '@/lib/fuelStats';
import { money, signedMoney } from '@/lib/money';

const CC_CARDS = ['networth', 'health', 'cash', 'investments', 'fuel', 'calendar', 'tasks', 'weather'] as const;

function easternToday() {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'America/New_York' });
}

function getGreeting() {
  const hour = Number(new Date().toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: 'America/New_York' }));
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
}

function formatDay() {
  return new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    timeZone: 'America/New_York',
  });
}

function daysUntil(date: string) {
  const today = easternToday();
  const [y, m, d] = today.split('-').map(Number);
  const [yy, mm, dd] = date.slice(0, 10).split('-').map(Number);
  const a = Date.UTC(y, m - 1, d);
  const b = Date.UTC(yy, mm - 1, dd);
  return Math.round((b - a) / 86400000);
}

function dueLabel(date: string) {
  const days = daysUntil(date);
  if (days < 0) return `${Math.abs(days)} days overdue`;
  if (days === 0) return 'Due today';
  if (days === 1) return 'Due tomorrow';
  return `Due in ${days} days`;
}

function readJson<T>(key: string, check: (value: unknown) => value is T): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!check(parsed)) {
      localStorage.removeItem(key);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

type NetWorthCache = { netWorth: number; asOf: string | null; points: ChartPoint[] };
type CashCache = { net: number | null; income: number | null; expenses: number | null; next: { name: string; due: string; amount: number } | null };
type InvestCache = { totalValue: number; dailyChange: number | null; dailyChangePct: number | null };
type FuelCache = { mpg: number | null; yearSpend: number; name: string };
type HealthCache = { steps: number; calories: number; minutes: number };
type TodayEvent = { title: string; when: string; sort: string };
type TodayTask = { title: string };

function isNetWorth(value: unknown): value is NetWorthCache {
  if (!value || typeof value !== 'object') return false;
  const row = value as NetWorthCache;
  return Number.isFinite(row.netWorth) && Array.isArray(row.points) && row.points.every((p) => p && typeof p.date === 'string' && Number.isFinite(p.value));
}
function isCash(value: unknown): value is CashCache {
  if (!value || typeof value !== 'object') return false;
  const row = value as CashCache;
  if (row.net != null && !Number.isFinite(row.net)) return false;
  if (row.next && (typeof row.next.name !== 'string' || typeof row.next.due !== 'string')) return false;
  return true;
}
function isInvest(value: unknown): value is InvestCache {
  if (!value || typeof value !== 'object') return false;
  return Number.isFinite((value as InvestCache).totalValue);
}
function isFuel(value: unknown): value is FuelCache {
  if (!value || typeof value !== 'object') return false;
  const row = value as FuelCache;
  return (row.mpg == null || Number.isFinite(row.mpg)) && Number.isFinite(row.yearSpend) && typeof row.name === 'string';
}
function isHealth(value: unknown): value is HealthCache {
  if (!value || typeof value !== 'object') return false;
  const row = value as HealthCache;
  return [row.steps, row.calories, row.minutes].every((n) => Number.isFinite(n));
}

function Tile({
  icon: Icon,
  label,
  onClick,
  children,
}: {
  icon: typeof Activity;
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Card onClick={onClick} className="min-h-[132px] p-3">
      <div className="mb-2 flex items-center gap-1.5">
        <Icon size={14} strokeWidth={ICON_STROKE} className="text-amber" />
        <p className="t-label text-muted">{label}</p>
      </div>
      {children}
    </Card>
  );
}

export default function CommandCenterCards() {
  const router = useRouter();
  const [refreshCount, setRefreshCount] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [modal, setModal] = useState<string | null>(null);
  const [fuelHint, setFuelHint] = useState<{ previousOdometer: number | null; sinceLastFull: SinceLastFull | null }>({
    previousOdometer: null,
    sinceLastFull: null,
  });
  const [netWorth, setNetWorth] = useState<NetWorthCache | null>(null);
  const [nwReady, setNwReady] = useState(false);
  const [health, setHealth] = useState<HealthCache | null>(null);
  const [healthReady, setHealthReady] = useState(false);
  const [cash, setCash] = useState<CashCache | null>(null);
  const [cashReady, setCashReady] = useState(false);
  const [invest, setInvest] = useState<InvestCache | null>(null);
  const [investReady, setInvestReady] = useState(false);
  const [fuel, setFuel] = useState<FuelCache | null>(null);
  const [fuelReady, setFuelReady] = useState(false);
  const [events, setEvents] = useState<TodayEvent[]>([]);
  const [tasks, setTasks] = useState<TodayTask[]>([]);
  const [todayReady, setTodayReady] = useState(false);
  const [weather, setWeather] = useState<{ temp: number } | null>(null);
  const epochRef = useRef(0);
  const arrived = useRef(new Set<string>());
  const finishRef = useRef<(() => void) | null>(null);

  const onDone = useCallback((epoch: number, card: string) => {
    if (epoch !== epochRef.current) return;
    arrived.current.add(card);
    if (CC_CARDS.every((name) => arrived.current.has(name))) {
      finishRef.current?.();
      finishRef.current = null;
    }
  }, []);

  useEffect(() => {
    let active = true;
    const fresh = refreshCount > 0;
    if (!fresh) {
      const cached = readJson('cc_networth_v1', isNetWorth);
      if (cached) {
        setNetWorth(cached);
        setNwReady(true);
      }
    }
    freshFetch('/api/finance/net-worth', { fresh })
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        const history = Array.isArray(data?.history) ? data.history : [];
        const points: ChartPoint[] = history
          .map((point: { date?: string; net_worth?: unknown }) => ({
            date: String(point?.date || '').slice(0, 10),
            value: parseFloat(String(point?.net_worth ?? '')),
          }))
          .filter((point: ChartPoint) => /^\d{4}-\d{2}-\d{2}$/.test(point.date) && Number.isFinite(point.value));
        const next: NetWorthCache = {
          netWorth: parseFloat(String(data?.netWorth ?? '')),
          asOf: typeof data?.asOf === 'string' ? data.asOf : null,
          points,
        };
        if (!Number.isFinite(next.netWorth)) return;
        setNetWorth(next);
        try { localStorage.setItem('cc_networth_v1', JSON.stringify(next)); } catch { /* ignore */ }
      })
      .catch(() => {})
      .finally(() => {
        if (!active) return;
        setNwReady(true);
        if (fresh) onDone(refreshCount, 'networth');
      });
    return () => { active = false; };
  }, [refreshCount, onDone]);

  useEffect(() => {
    let active = true;
    const fresh = refreshCount > 0;
    if (!fresh) {
      const cached = readJson('cc_health_v3', isHealth);
      if (cached) {
        setHealth(cached);
        setHealthReady(true);
      }
    }
    freshFetch('/api/health/latest', { fresh })
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        const log = data?.log;
        const next: HealthCache = {
          steps: parseFloat(String(log?.steps ?? 0)) || 0,
          calories: parseFloat(String(log?.active_calories ?? 0)) || 0,
          minutes: parseFloat(String(log?.activity_minutes ?? log?.exercise_minutes ?? 0)) || 0,
        };
        setHealth(next);
        try { localStorage.setItem('cc_health_v3', JSON.stringify(next)); } catch { /* ignore */ }
      })
      .catch(() => {})
      .finally(() => {
        if (!active) return;
        setHealthReady(true);
        if (fresh) onDone(refreshCount, 'health');
      });
    return () => { active = false; };
  }, [refreshCount, onDone]);

  useEffect(() => {
    let active = true;
    const fresh = refreshCount > 0;
    if (!fresh) {
      const cached = readJson('cc_finance_v4', isCash);
      if (cached) {
        setCash(cached);
        setCashReady(true);
      }
    }
    Promise.all([
      freshFetch('/api/finance/cash-flow', { fresh }).then((r) => r.json()),
      freshFetch('/api/finance/bills', { fresh }).then((r) => r.json()),
    ]).then(([flow, bills]) => {
      if (!active) return;
      const ym = easternToday().slice(0, 7);
      const months = Array.isArray(flow?.months) ? flow.months : [];
      const cur = months.find((month: { rawHeader?: string }) => month?.rawHeader === ym);
      const list = Array.isArray(bills?.bills) ? bills.bills : [];
      const today = easternToday();
      const upcoming = list
        .filter((bill: { due_date?: string }) => bill?.due_date && bill.due_date >= today)
        .sort((a: { due_date: string }, b: { due_date: string }) => a.due_date.localeCompare(b.due_date));
      const nextBill = upcoming[0];
      const next: CashCache = {
        income: cur ? parseFloat(String(cur.income)) : null,
        expenses: cur ? parseFloat(String((cur.essentials || 0) + (cur.discretionary || 0))) : null,
        net: cur ? parseFloat(String(cur.net)) : null,
        next: nextBill ? {
          name: String(nextBill.name || 'Bill'),
          due: String(nextBill.due_date),
          amount: Math.abs(parseFloat(String(nextBill.amount ?? 0)) || 0),
        } : null,
      };
      setCash(next);
      try { localStorage.setItem('cc_finance_v4', JSON.stringify(next)); } catch { /* ignore */ }
    }).catch(() => {}).finally(() => {
      if (!active) return;
      setCashReady(true);
      if (fresh) onDone(refreshCount, 'cash');
    });
    return () => { active = false; };
  }, [refreshCount, onDone]);

  useEffect(() => {
    let active = true;
    const fresh = refreshCount > 0;
    if (!fresh) {
      const cached = readJson('cc_investments_v3', isInvest);
      if (cached) {
        setInvest(cached);
        setInvestReady(true);
      }
    }
    freshFetch('/api/cc/investments', { fresh })
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        const next: InvestCache = {
          totalValue: parseFloat(String(data?.totalValue ?? 0)) || 0,
          dailyChange: data?.dailyChange == null ? null : parseFloat(String(data.dailyChange)),
          dailyChangePct: data?.dailyChangePct == null ? null : parseFloat(String(data.dailyChangePct)),
        };
        setInvest(next);
        try { localStorage.setItem('cc_investments_v3', JSON.stringify(next)); } catch { /* ignore */ }
      })
      .catch(() => {})
      .finally(() => {
        if (!active) return;
        setInvestReady(true);
        if (fresh) onDone(refreshCount, 'investments');
      });
    return () => { active = false; };
  }, [refreshCount, onDone]);

  useEffect(() => {
    if (modal !== 'fuel') return;
    let active = true;
    freshFetch('/api/vehicle/fuel')
      .then((r) => r.json())
      .then((rows) => {
        if (!active) return;
        const stats = analyzeFuel(Array.isArray(rows) ? rows : [], easternToday().slice(0, 4));
        setFuelHint({ previousOdometer: stats.lastFillOdometer, sinceLastFull: stats.sinceLastFull });
      })
      .catch(() => {});
    return () => { active = false; };
  }, [modal]);

  useEffect(() => {
    let active = true;
    const fresh = refreshCount > 0;
    if (!fresh) {
      const cached = readJson('cc_fuel_v2', isFuel);
      if (cached) {
        setFuel(cached);
        setFuelReady(true);
      }
    }
    Promise.all([
      freshFetch('/api/vehicle/fuel', { fresh }).then((r) => r.json()).catch(() => []),
      freshFetch('/api/vehicle/info', { fresh }).then((r) => r.json()).catch(() => null),
    ]).then(([fills, info]) => {
      if (!active) return;
      const year = easternToday().slice(0, 4);
      const stats = analyzeFuel(Array.isArray(fills) ? fills : [], year);
      const vehicle = info?.vehicle || info;
      const name = vehicle?.make ? `${vehicle.year || ''} ${vehicle.make}`.trim() : 'Vehicle';
      const next: FuelCache = { mpg: stats.lifetimeMpg, yearSpend: stats.yearSpend, name };
      setFuel(next);
      try { localStorage.setItem('cc_fuel_v2', JSON.stringify(next)); } catch { /* ignore */ }
    }).finally(() => {
      if (!active) return;
      setFuelReady(true);
      if (fresh) onDone(refreshCount, 'fuel');
    });
    return () => { active = false; };
  }, [refreshCount, onDone]);

  useEffect(() => {
    let active = true;
    const fresh = refreshCount > 0;
    let eventsDone = false;
    let tasksDone = false;
    const finish = (which: 'calendar' | 'tasks') => {
      if (which === 'calendar') eventsDone = true;
      if (which === 'tasks') tasksDone = true;
      if (eventsDone && tasksDone) {
        setTodayReady(true);
        if (fresh) {
          onDone(refreshCount, 'calendar');
          onDone(refreshCount, 'tasks');
        }
      }
    };
    freshFetch('/api/calendar/events?days=2', { fresh })
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        const today = easternToday();
        const eventDay = (start: string) => {
          if (/^\d{4}-\d{2}-\d{2}$/.test(start)) return start;
          const parsed = new Date(start);
          if (Number.isNaN(parsed.getTime())) return '';
          return parsed.toLocaleDateString('sv-SE', { timeZone: 'America/New_York' });
        };
        const list = (Array.isArray(data?.events) ? data.events : [])
          .filter((event: { start?: string }) => eventDay(String(event?.start || '')) === today)
          .slice(0, 4)
          .map((event: { title?: string; start?: string; allDay?: boolean }) => {
            const start = String(event.start || '');
            const when = event.allDay
              ? 'Today'
              : new Date(start).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' });
            return { title: event.title || 'Event', when, sort: start };
          });
        setEvents(list);
      })
      .catch(() => {})
      .finally(() => { if (active) finish('calendar'); });

    freshFetch('/api/tasks/lists', { fresh })
      .then((r) => r.json())
      .then(async (data) => {
        const lists = Array.isArray(data?.lists) ? data.lists : [];
        if (!lists.length) {
          if (active) setTasks([]);
          return;
        }
        const preferred = lists.find((list: { title?: string }) => list.title === 'Personal OS') || lists[0];
        const res = await freshFetch(`/api/tasks/items?listId=${preferred.id}&showCompleted=false`, { fresh });
        const payload = await res.json();
        if (!active) return;
        const next = (Array.isArray(payload?.tasks) ? payload.tasks : [])
          .slice(0, 4)
          .map((task: { title?: string }) => ({ title: task.title || 'Task' }));
        setTasks(next);
      })
      .catch(() => {})
      .finally(() => { if (active) finish('tasks'); });
    return () => { active = false; };
  }, [refreshCount, onDone]);

  useEffect(() => {
    let active = true;
    const fresh = refreshCount > 0;
    const finish = () => { if (active && fresh) onDone(refreshCount, 'weather'); };
    if (!('geolocation' in navigator)) {
      finish();
      return;
    }
    const timer = window.setTimeout(finish, 8000);
    navigator.geolocation.getCurrentPosition((pos) => {
      freshFetch(`/api/weather?lat=${pos.coords.latitude}&lon=${pos.coords.longitude}`, { fresh })
        .then((r) => r.json())
        .then((data) => {
          if (!active || data?.current?.tempF == null) return;
          setWeather({ temp: Number(data.current.tempF) });
        })
        .catch(() => {})
        .finally(() => {
          window.clearTimeout(timer);
          finish();
        });
    }, () => {
      window.clearTimeout(timer);
      finish();
    }, { timeout: 8000 });
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [refreshCount, onDone]);

  const handleRefresh = useCallback(() => {
    setSyncing(true);
    try {
      ['cc_networth_v1', 'cc_health_v3', 'cc_finance_v4', 'cc_investments_v3', 'cc_fuel_v2', 'cc_fuel_v1', 'cc_health_v2', 'cc_finance_v3', 'cc_investments_v2', 'cc_vehicle_v1', 'cc_calendar_v1', 'cc_tasks_v1', 'cc_weather_v1', 'news_articles_v2'].forEach((key) => localStorage.removeItem(key));
      clearStoragePrefix('finance_');
    } catch { /* ignore */ }
    const epoch = epochRef.current + 1;
    epochRef.current = epoch;
    arrived.current = new Set();
    setRefreshCount(epoch);
    return new Promise<void>((resolve) => {
      const finish = () => {
        if (epochRef.current !== epoch) return;
        finishRef.current = null;
        setSyncing(false);
        resolve();
      };
      finishRef.current = finish;
      window.setTimeout(finish, 20000);
    });
  }, []);

  const todayItems = [
    ...events.map((event) => ({ kind: 'event' as const, title: event.title, detail: event.when })),
    ...tasks.map((task) => ({ kind: 'task' as const, title: task.title, detail: 'Task' })),
  ];

  return (
    <>
      <div className="fixed inset-0 flex flex-col overflow-hidden bg-black">
        <div className="z-30 flex-shrink-0 border-b border-hairline bg-black page-top px-4 pb-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="t-caption text-muted">{formatDay()}</p>
              <h1 className="t-display truncate text-white">{getGreeting()}, Mahlon</h1>
              {syncing ? <p className="t-micro mt-1 text-amber">Refreshing…</p> : null}
            </div>
            <div
              onClick={() => router.push('/weather')}
              className="press mt-1 flex items-center gap-1.5 rounded-full border border-hairline bg-surface-2 px-3 py-1.5"
            >
              <CloudSun size={14} strokeWidth={ICON_STROKE} className="text-amber" />
              <span className="t-caption font-medium text-secondary">{weather ? `${Math.round(weather.temp)}°` : '—'}</span>
            </div>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-contain">
          <PullToRefresh onRefresh={handleRefresh}>
            <div className="page-enter space-y-4 px-4 pb-24 pt-4">
              {!nwReady && !netWorth ? (
                <Skeleton className="h-52 w-full rounded-2xl" />
              ) : (
                <Card hero className="p-4" onClick={() => router.push('/finance')}>
                  <p className="t-label text-muted">Net worth</p>
                  <p className="t-num-hero mt-2 text-white">
                    {netWorth && Number.isFinite(netWorth.netWorth)
                      ? <CountUp value={netWorth.netWorth} format={money} />
                      : '—'}
                  </p>
                  {netWorth?.asOf ? <p className="t-micro mt-1 text-muted">As of {netWorth.asOf}</p> : null}
                  <div className="mt-3">
                    <Sparkline points={netWorth?.points || []} />
                  </div>
                </Card>
              )}

              <div className="grid grid-cols-2 gap-3">
                {!healthReady && !health ? <Skeleton className="h-[132px] rounded-2xl" /> : (
                  <Tile icon={Activity} label="Health" onClick={() => router.push('/health')}>
                    <p className="t-num-card text-white">{health?.steps ? health.steps.toLocaleString('en-US') : '—'}</p>
                    <p className="t-micro text-muted">steps</p>
                    <p className="t-micro mt-2 text-secondary">
                      {health?.calories ? `${Math.round(health.calories)} cal` : '—'} · {health?.minutes ? `${Math.round(health.minutes)} min` : '—'}
                    </p>
                  </Tile>
                )}
                {!cashReady && !cash ? <Skeleton className="h-[132px] rounded-2xl" /> : (
                  <Tile icon={Wallet} label="Cash" onClick={() => router.push('/finance?tab=bills')}>
                    <p className={`t-num-card ${cash?.net != null && cash.net < 0 ? 'text-debt' : 'text-money'}`}>
                      {cash?.net != null && Number.isFinite(cash.net) ? money(cash.net) : '—'}
                    </p>
                    <p className="t-micro text-muted">this month</p>
                    <p className={`t-micro mt-2 truncate ${cash?.next && daysUntil(cash.next.due) < 0 ? 'text-debt' : 'text-secondary'}`}>
                      {cash?.next ? `${cash.next.name} · ${dueLabel(cash.next.due)}` : 'No bill coming up'}
                    </p>
                  </Tile>
                )}
                {!investReady && !invest ? <Skeleton className="h-[132px] rounded-2xl" /> : (
                  <Tile icon={LineChart} label="Investments" onClick={() => router.push('/investments')}>
                    <p className="t-num-card truncate text-white">{invest && invest.totalValue > 0 ? money(invest.totalValue) : '—'}</p>
                    <p className={`t-micro mt-2 ${invest?.dailyChange != null && invest.dailyChange < 0 ? 'text-debt' : 'text-money'}`}>
                      {invest?.dailyChange == null ? 'Today —' : `${signedMoney(invest.dailyChange)} today`}
                    </p>
                  </Tile>
                )}
                {!fuelReady && !fuel ? <Skeleton className="h-[132px] rounded-2xl" /> : (
                  <Tile icon={Fuel} label="Fuel" onClick={() => router.push('/vehicle?tab=fuel')}>
                    <p className="t-num-card text-white">{fuel?.mpg != null ? fuel.mpg.toFixed(1) : '—'}</p>
                    <p className="t-micro text-muted">lifetime mpg</p>
                    <p className="t-micro mt-2 truncate text-secondary">
                      {fuel?.name || 'Vehicle'} · {money(fuel?.yearSpend || 0)} this year
                    </p>
                  </Tile>
                )}
              </div>

              <Card className="overflow-hidden">
                <div className="flex items-center justify-between px-4 py-3">
                  <p className="t-label text-muted">Today</p>
                  <button type="button" onClick={() => setModal('fuel')} className="t-micro font-semibold text-amber">
                    Log fuel
                  </button>
                </div>
                {!todayReady ? (
                  <div className="space-y-3 px-4 pb-4">
                    <Skeleton className="h-10 w-full" />
                    <Skeleton className="h-10 w-full" />
                    <Skeleton className="h-10 w-full" />
                  </div>
                ) : todayItems.length === 0 ? (
                  <EmptyState icon={CalendarDays} sentence="Nothing on the calendar and no open tasks." />
                ) : (
                  <div>
                    {todayItems.map((item, index) => (
                      <div
                        key={`${item.kind}-${item.title}-${index}`}
                        onClick={() => router.push(item.kind === 'event' ? '/calendar' : '/tasks')}
                        className="press list-in flex cursor-pointer items-center gap-3 border-t border-hairline px-4 py-3"
                        style={{ animationDelay: `${index * 40}ms` }}
                      >
                        {item.kind === 'event'
                          ? <CalendarDays size={16} strokeWidth={ICON_STROKE} className="shrink-0 text-amber" />
                          : <CheckSquare size={16} strokeWidth={ICON_STROKE} className="shrink-0 text-muted" />}
                        <div className="min-w-0 flex-1">
                          <p className="t-body-sm truncate text-white">{item.title}</p>
                          <p className="t-micro text-muted">{item.detail}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          </PullToRefresh>
        </div>
      </div>
      {modal === 'fuel' ? (
        <FuelLogForm
          title="Log Fuel"
          previousOdometer={fuelHint.previousOdometer}
          sinceLastFull={fuelHint.sinceLastFull}
          onClose={() => setModal(null)}
        />
      ) : null}
    </>
  );
}
