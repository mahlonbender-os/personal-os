import { addCalendarDays, easternToday } from '@/lib/dates';

export type FuelEntry = {
  id?: string;
  date?: string | null;
  odometer?: unknown;
  gallons?: unknown;
  total_cost?: unknown;
  price_per_gallon?: unknown;
  station?: string | null;
  notes?: string | null;
  full_tank?: unknown;
};

export type Tank = {
  id: string;
  date: string;
  odometer: number;
  gallons: number;
  totalCost: number | null;
  price: number | null;
  station: string;
  miles: number;
  mpg: number;
  costPerMile: number | null;
  suspect: boolean;
};

export type FillStat = {
  mpg: number | null;
  milesSinceLast: number | null;
  costPerMile: number | null;
  isFull: boolean;
  suspect: boolean;
};

export type SinceLastFull = {
  odometer: number;
  gallons: number;
  cost: number;
};

/** Boolean column wins. Until it exists, "not full" or "partial" in the notes means a partial fill. */
export function isFullTank(entry: { full_tank?: unknown; notes?: string | null }): boolean {
  if (typeof entry.full_tank === 'boolean') return entry.full_tank;
  if (/not full|partial/i.test(String(entry.notes || ''))) return false;
  return true;
}

function num(value: unknown): number | null {
  if (value == null || value === '') return null;
  const n = parseFloat(String(value));
  return Number.isFinite(n) ? n : null;
}

function priceOf(gallons: number | null, total: number | null, listed: number | null): number | null {
  if (listed != null && listed > 0) return listed;
  if (gallons != null && gallons > 0 && total != null && total > 0) return total / gallons;
  return null;
}

function finiteCost(value: number | null): number {
  return value != null && Number.isFinite(value) ? value : 0;
}

type Row = {
  id: string;
  date: string;
  odometer: number | null;
  gallons: number | null;
  totalCost: number | null;
  listedPrice: number | null;
  station: string;
  notes: string;
  full: boolean;
};

function windowStats(list: Tank[]) {
  const miles = list.reduce((sum, tank) => sum + tank.miles, 0);
  const gallons = list.reduce((sum, tank) => sum + tank.gallons, 0);
  const cost = list.reduce((sum, tank) => sum + finiteCost(tank.totalCost), 0);
  return {
    mpg: gallons > 0 ? miles / gallons : null,
    costPerMile: miles > 0 ? cost / miles : null,
  };
}

export function analyzeFuel(entries: FuelEntry[], year: string) {
  const rows = entries
    .map((entry, index) => {
      const date = String(entry.date || '').slice(0, 10);
      const gallons = num(entry.gallons);
      const totalCost = num(entry.total_cost);
      const listedPrice = num(entry.price_per_gallon);
      const odometer = num(entry.odometer);
      return {
        id: entry.id || `${date}-${index}`,
        date,
        odometer,
        gallons,
        totalCost,
        listedPrice,
        station: String(entry.station || '').trim(),
        notes: entry.notes || '',
        full: isFullTank(entry),
      };
    })
    .filter((row) => /^\d{4}-\d{2}-\d{2}$/.test(row.date));

  const ordered = rows
    .filter((row): row is Row & { odometer: number } => row.odometer != null)
    .sort((a, b) => (a.odometer - b.odometer) || a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

  const tanks: Tank[] = [];
  const byId = new Map<string, FillStat>();
  let lastFull: (Row & { odometer: number }) | null = null;
  let lastAny: (Row & { odometer: number }) | null = null;
  let sinceFull: Array<Row & { odometer: number }> = [];

  for (const cur of ordered) {
    const delta = lastAny ? cur.odometer - lastAny.odometer : null;
    const info: FillStat = {
      mpg: null,
      milesSinceLast: delta,
      costPerMile: null,
      isFull: cur.full,
      suspect: false,
    };

    if (!cur.full) {
      if (lastFull) sinceFull.push(cur);
      byId.set(cur.id, info);
      lastAny = cur;
      continue;
    }

    if (lastFull) {
      const miles = cur.odometer - lastFull.odometer;
      const span = [...sinceFull, cur];
      const gallons = span.reduce((sum, row) => sum + (row.gallons != null && row.gallons > 0 ? row.gallons : 0), 0);
      const cost = span.reduce((sum, row) => sum + finiteCost(row.totalCost), 0);
      if (miles > 0 && gallons > 0) {
        const mpg = miles / gallons;
        const costPerMile = cost / miles;
        const suspect = mpg > 50 || mpg < 10;
        info.mpg = mpg;
        info.milesSinceLast = miles;
        info.costPerMile = Number.isFinite(costPerMile) ? costPerMile : null;
        info.suspect = suspect;
        tanks.push({
          id: cur.id,
          date: cur.date,
          odometer: cur.odometer,
          gallons,
          totalCost: cost,
          price: priceOf(cur.gallons, cur.totalCost, cur.listedPrice),
          station: cur.station,
          miles,
          mpg,
          costPerMile: info.costPerMile,
          suspect,
        });
      }
    }

    byId.set(cur.id, info);
    lastFull = cur;
    sinceFull = [];
    lastAny = cur;
  }

  const valid = tanks.filter((tank) => !tank.suspect);
  const life = windowStats(valid);
  const yearTanks = valid.filter((tank) => tank.date.startsWith(year));
  const yearWindow = windowStats(yearTanks);
  const cutoff = addCalendarDays(easternToday(), -90);
  const recent = windowStats(valid.filter((tank) => tank.date >= cutoff));

  const yearSpend = rows.reduce((sum, row) => {
    if (!row.date.startsWith(year) || row.totalCost == null) return sum;
    return sum + Math.abs(row.totalCost);
  }, 0);

  const pricePoints = rows
    .map((row) => ({ date: row.date, value: priceOf(row.gallons, row.totalCost, row.listedPrice) }))
    .filter((point): point is { date: string; value: number } => point.value != null && point.value > 0)
    .sort((a, b) => a.date.localeCompare(b.date));

  const mpgSorted = [...valid].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const mpgPoints = mpgSorted.map((tank) => ({ date: tank.date, value: tank.mpg }));
  const costPerMilePoints = mpgSorted
    .filter((tank) => tank.costPerMile != null)
    .map((tank) => ({ date: tank.date, value: tank.costPerMile as number }));
  const rolling = mpgSorted.map((tank, index) => {
    const window = mpgSorted.slice(Math.max(0, index - 4), index + 1);
    const avg = window.reduce((sum, item) => sum + item.mpg, 0) / window.length;
    return { date: tank.date, value: avg };
  });

  const byMonth = new Map<string, number>();
  rows.forEach((row) => {
    if (row.totalCost == null) return;
    const key = row.date.slice(0, 7);
    byMonth.set(key, (byMonth.get(key) || 0) + Math.abs(row.totalCost));
  });
  const monthly = Array.from(byMonth.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-12)
    .map(([month, value]) => ({ month, value }));

  const stations = new Map<string, { fills: number; spend: number; priceSum: number; priceCount: number }>();
  rows.forEach((row) => {
    if (!row.station) return;
    const current = stations.get(row.station) || { fills: 0, spend: 0, priceSum: 0, priceCount: 0 };
    current.fills += 1;
    if (row.totalCost != null) current.spend += Math.abs(row.totalCost);
    const price = priceOf(row.gallons, row.totalCost, row.listedPrice);
    if (price != null) {
      current.priceSum += price;
      current.priceCount += 1;
    }
    stations.set(row.station, current);
  });
  const leaderboard = Array.from(stations.entries())
    .map(([name, stats]) => ({
      name,
      fills: stats.fills,
      spend: stats.spend,
      avgPrice: stats.priceCount > 0 ? stats.priceSum / stats.priceCount : null,
    }))
    .sort((a, b) => b.spend - a.spend);

  const best = mpgSorted.length ? mpgSorted.reduce((top, tank) => (tank.mpg > top.mpg ? tank : top)) : null;
  const worst = mpgSorted.length > 1 ? mpgSorted.reduce((low, tank) => (tank.mpg < low.mpg ? tank : low)) : null;
  const mpgById = new Map(tanks.filter((tank) => !tank.suspect).map((tank) => [tank.id, tank.mpg]));
  const suspects = tanks.filter((tank) => tank.suspect);

  const sinceLastFull: SinceLastFull | null = lastFull
    ? {
        odometer: lastFull.odometer,
        gallons: sinceFull.reduce((sum, row) => sum + (row.gallons != null && row.gallons > 0 ? row.gallons : 0), 0),
        cost: sinceFull.reduce((sum, row) => sum + finiteCost(row.totalCost), 0),
      }
    : null;

  return {
    rows,
    tanks,
    mpgById,
    byId,
    lifetimeMpg: life.mpg,
    costPerMile: life.costPerMile,
    lifetimeCostPerMile: life.costPerMile,
    yearMpg: yearWindow.mpg,
    yearCostPerMile: yearWindow.costPerMile,
    last90Mpg: recent.mpg,
    last90CostPerMile: recent.costPerMile,
    yearSpend,
    pricePoints,
    mpgPoints,
    costPerMilePoints,
    rolling,
    monthly,
    leaderboard,
    best: best && worst && best.id === worst.id ? best : best,
    worst: worst && best && worst.id !== best.id ? worst : null,
    suspectCount: suspects.length,
    suspects,
    lastFillOdometer: lastAny ? lastAny.odometer : null,
    sinceLastFull,
  };
}
