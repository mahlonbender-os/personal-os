export type FuelEntry = {
  id?: string;
  date?: string | null;
  odometer?: unknown;
  gallons?: unknown;
  total_cost?: unknown;
  price_per_gallon?: unknown;
  station?: string | null;
  notes?: string | null;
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
};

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

export function analyzeFuel(entries: FuelEntry[], year: string) {
  const rows = entries
    .map((entry, index) => {
      const date = String(entry.date || '').slice(0, 10);
      return {
        id: entry.id || `${date}-${index}`,
        date,
        odometer: num(entry.odometer),
        gallons: num(entry.gallons),
        totalCost: num(entry.total_cost),
        listedPrice: num(entry.price_per_gallon),
        station: String(entry.station || '').trim(),
        notes: entry.notes || '',
      };
    })
    .filter((row) => /^\d{4}-\d{2}-\d{2}$/.test(row.date));

  const ordered = rows
    .filter((row) => row.odometer != null && row.gallons != null && row.gallons > 0)
    .sort((a, b) => (a.odometer! - b.odometer!) || a.date.localeCompare(b.date));

  const tanks: Tank[] = [];
  for (let i = 1; i < ordered.length; i += 1) {
    const prev = ordered[i - 1];
    const cur = ordered[i];
    const miles = cur.odometer! - prev.odometer!;
    if (!(miles > 0) || !(cur.gallons! > 0)) continue;
    const mpg = miles / cur.gallons!;
    if (!Number.isFinite(mpg)) continue;
    tanks.push({
      id: cur.id,
      date: cur.date,
      odometer: cur.odometer!,
      gallons: cur.gallons!,
      totalCost: cur.totalCost,
      price: priceOf(cur.gallons, cur.totalCost, cur.listedPrice),
      station: cur.station,
      miles,
      mpg,
    });
  }

  const miles = tanks.reduce((sum, tank) => sum + tank.miles, 0);
  const gallons = tanks.reduce((sum, tank) => sum + tank.gallons, 0);
  const intervalCost = tanks.reduce((sum, tank) => sum + (tank.totalCost != null && tank.totalCost > 0 ? tank.totalCost : 0), 0);
  const lifetimeMpg = gallons > 0 ? miles / gallons : null;
  const costPerMile = miles > 0 && intervalCost > 0 ? intervalCost / miles : null;
  const yearSpend = rows.reduce((sum, row) => {
    if (!row.date.startsWith(year) || row.totalCost == null) return sum;
    return sum + Math.abs(row.totalCost);
  }, 0);

  const pricePoints = rows
    .map((row) => ({ date: row.date, value: priceOf(row.gallons, row.totalCost, row.listedPrice) }))
    .filter((point): point is { date: string; value: number } => point.value != null && point.value > 0)
    .sort((a, b) => a.date.localeCompare(b.date));

  const mpgSorted = [...tanks].sort((a, b) => a.date.localeCompare(b.date));
  const mpgPoints = mpgSorted.map((tank) => ({ date: tank.date, value: tank.mpg }));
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

  const mpgById = new Map(tanks.map((tank) => [tank.id, tank.mpg]));

  return {
    rows,
    tanks,
    mpgById,
    lifetimeMpg,
    costPerMile,
    yearSpend,
    pricePoints,
    mpgPoints,
    rolling,
    monthly,
    leaderboard,
    best: best && worst && best.id === worst.id ? best : best,
    worst: worst && best && worst.id !== best.id ? worst : null,
  };
}
