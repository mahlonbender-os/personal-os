// Read-only client for Mahlon's Meal Log Google Sheet.
// The app never writes to this spreadsheet. Columns are matched by header name
// so extra columns on the right stay safe.

import { addCalendarDays, easternToday } from '@/lib/dates';

/** Documented default. Override with MEAL_LOG_SHEET_ID. The id is not a secret. */
export const DEFAULT_MEAL_LOG_SHEET_ID = '1n9MNyEOCNyQyuQXDORbVm0LYAosyABcaqhd4Ahk6CGU';

const CACHE_MS = 45_000;

export function mealLogSheetId(): string {
  return process.env.MEAL_LOG_SHEET_ID || DEFAULT_MEAL_LOG_SHEET_ID;
}

export type MealEntry = {
  id: string;
  date: string;
  time: string;
  meal: string;
  description: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sodium: number;
  source: string;
  notes: string;
};

export type NutritionTargets = {
  calories: number;
  protein: number;
  carbs: number | null;
  fat: number | null;
};

export type DayTotals = {
  date: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sodium: number;
  mealsLogged: number;
  calorieTarget: number;
  proteinTarget: number;
  caloriesLeft: number;
  proteinLeft: number;
  meals: MealEntry[];
};

export type AverageBlock = {
  calories: number;
  protein: number;
  days: number;
};

export type SparkPoint = {
  date: string;
  value: number;
};

export const NUTRITION_TREND_WINDOWS = [7, 14, 30] as const;
export type NutritionTrendWindow = (typeof NUTRITION_TREND_WINDOWS)[number];

export type TargetCompliance = {
  days: number;
  calorieHits: number;
  proteinHits: number;
};

export type NutritionTrendModel = {
  windowDays: NutritionTrendWindow;
  loggedDays: DayTotals[];
  caloriePoints: SparkPoint[];
  proteinPoints: SparkPoint[];
  calorieRolling: SparkPoint[];
  proteinRolling: SparkPoint[];
  rolling7: AverageBlock;
  windowAverage: AverageBlock;
  compliance: TargetCompliance;
  caption: string | null;
};

export type NutritionPayload = {
  today: string;
  targets: NutritionTargets;
  todayTotals: DayTotals;
  days: DayTotals[];
  averages: {
    days7: AverageBlock;
    all: AverageBlock;
  };
  calorieSparkline: SparkPoint[];
  proteinSparkline: SparkPoint[];
  fetchedAt: string;
};

export type MealLogTables = {
  meals: string[][];
  dailySummary: string[][];
  targets: string[][];
};

type DailySummaryRow = {
  date: string;
  calories: number;
  calorieTarget: number | null;
  protein: number;
  proteinTarget: number | null;
  carbs: number;
  fat: number;
  mealsLogged: number;
};

export function parseNumber(val: unknown): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (val == null) return 0;
  let s = String(val).trim().replace(/\u2212/g, '-');
  if (!s || s === '—' || s === '-' || s === '–') return 0;
  s = s.replace(/,/g, '').replace(/[^\d.+-]/g, '');
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : 0;
}

export function parseNumberOrNull(val: unknown): number | null {
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (val == null) return null;
  const s = String(val).trim();
  if (!s || s === '—' || s === '-' || s === '–') return null;
  const n = parseNumber(s);
  if (!Number.isFinite(n)) return null;
  if (!/\d/.test(s)) return null;
  return n;
}

/** Minutes from midnight for a sheet time such as "9:52" or "6:10 PM". */
export function mealTimeSortKey(raw: string): number {
  const value = String(raw || '').trim();
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?$/i.exec(value);
  if (!match) return Number.POSITIVE_INFINITY;
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  const meridiem = (match[3] || '').toUpperCase();
  if (meridiem === 'PM' && hour < 12) hour += 12;
  if (meridiem === 'AM' && hour === 12) hour = 0;
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return Number.POSITIVE_INFINITY;
  return hour * 60 + minute;
}

/** Keep a YYYY-MM-DD calendar date as written. Slash dates become ISO. */
export function normalizeSheetDate(raw: string): string {
  const s = String(raw || '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const slash = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (slash) {
    return `${slash[3]}-${slash[1].padStart(2, '0')}-${slash[2].padStart(2, '0')}`;
  }
  return '';
}

export function remainingCaloriesLabel(consumed: number, target: number): string {
  const left = target - consumed;
  if (left >= 0) return `${formatWhole(left)} left`;
  return `${formatWhole(Math.abs(left))} over`;
}

export function remainingProteinLabel(consumed: number, target: number): string {
  const left = target - consumed;
  if (left > 0) return `${formatMacro(left)} g left`;
  if (left === 0) return 'Goal hit';
  return `+${formatMacro(Math.abs(left))} g over`;
}

export function formatWhole(value: number): string {
  return Math.round(value).toLocaleString('en-US');
}

export function formatMacro(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function headerMap(row: string[]): Record<string, number> {
  const map: Record<string, number> = {};
  row.forEach((cell, i) => {
    const key = String(cell || '').trim().toLowerCase();
    if (key && map[key] == null) map[key] = i;
  });
  return map;
}

function lookup(headers: Record<string, number>, name: string): number | undefined {
  return headers[name.trim().toLowerCase()];
}

function cell(row: string[], headers: Record<string, number>, name: string): string {
  const idx = lookup(headers, name);
  if (idx == null || idx >= row.length || row[idx] == null) return '';
  return String(row[idx]).trim();
}

function findHeaderRow(rows: string[][], required: string): number {
  const want = required.trim().toLowerCase();
  const limit = Math.min(rows.length, 8);
  for (let i = 0; i < limit; i++) {
    if ((rows[i] || []).some((c) => String(c || '').trim().toLowerCase() === want)) return i;
  }
  return -1;
}

function asGrid(values: unknown[][] | undefined): string[][] {
  return (values || []).map((row) => (row || []).map((item) => (item == null ? '' : String(item))));
}

export function parseMeals(rows: string[][]): MealEntry[] {
  const headerIdx = findHeaderRow(rows, 'Date');
  if (headerIdx < 0) return [];
  const headers = headerMap(rows[headerIdx] || []);
  if (lookup(headers, 'Meal') == null && lookup(headers, 'Description') == null) return [];
  const out: MealEntry[] = [];
  for (let i = headerIdx + 1; i < rows.length; i++) {
    const row = rows[i] || [];
    const date = normalizeSheetDate(cell(row, headers, 'Date'));
    if (!date) continue;
    const meal = cell(row, headers, 'Meal');
    const description = cell(row, headers, 'Description');
    const calories = parseNumber(cell(row, headers, 'Calories'));
    if (!meal && !description && calories === 0) continue;
    out.push({
      id: `meal-r${i + 1}`,
      date,
      time: cell(row, headers, 'Time'),
      meal: meal || 'Meal',
      description,
      calories,
      protein: parseNumber(cell(row, headers, 'Protein (g)')),
      carbs: parseNumber(cell(row, headers, 'Carbs (g)')),
      fat: parseNumber(cell(row, headers, 'Fat (g)')),
      fiber: parseNumber(cell(row, headers, 'Fiber (g)')),
      sodium: parseNumber(cell(row, headers, 'Sodium (mg)')),
      source: cell(row, headers, 'Source'),
      notes: cell(row, headers, 'Notes'),
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || mealTimeSortKey(a.time) - mealTimeSortKey(b.time) || a.id.localeCompare(b.id));
}

export function parseDailySummary(rows: string[][]): DailySummaryRow[] {
  const headerIdx = findHeaderRow(rows, 'Date');
  if (headerIdx < 0) return [];
  const headers = headerMap(rows[headerIdx] || []);
  const out: DailySummaryRow[] = [];
  for (let i = headerIdx + 1; i < rows.length; i++) {
    const row = rows[i] || [];
    const date = normalizeSheetDate(cell(row, headers, 'Date'));
    if (!date) continue;
    out.push({
      date,
      calories: parseNumber(cell(row, headers, 'Calories')),
      calorieTarget: parseNumberOrNull(cell(row, headers, 'Calorie Target')),
      protein: parseNumber(cell(row, headers, 'Protein (g)')),
      proteinTarget: parseNumberOrNull(cell(row, headers, 'Protein Target')),
      carbs: parseNumber(cell(row, headers, 'Carbs (g)')),
      fat: parseNumber(cell(row, headers, 'Fat (g)')),
      mealsLogged: parseNumber(cell(row, headers, 'Meals Logged')),
    });
  }
  return out;
}

export function parseTargets(rows: string[][]): NutritionTargets {
  const headerIdx = findHeaderRow(rows, 'Metric');
  const targets: NutritionTargets = { calories: 0, protein: 0, carbs: null, fat: null };
  if (headerIdx < 0) return targets;
  const headers = headerMap(rows[headerIdx] || []);
  for (let i = headerIdx + 1; i < rows.length; i++) {
    const row = rows[i] || [];
    const metric = cell(row, headers, 'Metric').toLowerCase();
    const value = parseNumberOrNull(cell(row, headers, 'Daily Target'));
    if (!metric || value == null) continue;
    if (metric === 'calories') targets.calories = value;
    else if (metric === 'protein (g)' || metric === 'protein') targets.protein = value;
    else if (metric === 'carbs (g)' || metric === 'carbs') targets.carbs = value;
    else if (metric === 'fat (g)' || metric === 'fat') targets.fat = value;
  }
  return targets;
}

function emptyDay(date: string, targets: NutritionTargets): DayTotals {
  return {
    date,
    calories: 0,
    protein: 0,
    carbs: 0,
    fat: 0,
    fiber: 0,
    sodium: 0,
    mealsLogged: 0,
    calorieTarget: targets.calories,
    proteinTarget: targets.protein,
    caloriesLeft: targets.calories,
    proteinLeft: targets.protein,
    meals: [],
  };
}

function withRemaining(day: Omit<DayTotals, 'caloriesLeft' | 'proteinLeft'>): DayTotals {
  return {
    ...day,
    caloriesLeft: day.calorieTarget - day.calories,
    proteinLeft: day.proteinTarget - day.protein,
  };
}

function sumMeals(meals: MealEntry[]): Omit<DayTotals, 'date' | 'calorieTarget' | 'proteinTarget' | 'caloriesLeft' | 'proteinLeft' | 'meals'> {
  return meals.reduce(
    (acc, meal) => ({
      calories: acc.calories + meal.calories,
      protein: acc.protein + meal.protein,
      carbs: acc.carbs + meal.carbs,
      fat: acc.fat + meal.fat,
      fiber: acc.fiber + meal.fiber,
      sodium: acc.sodium + meal.sodium,
      mealsLogged: acc.mealsLogged + 1,
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, sodium: 0, mealsLogged: 0 },
  );
}

function averageOf(days: DayTotals[]): AverageBlock {
  if (days.length === 0) return { calories: 0, protein: 0, days: 0 };
  const calories = days.reduce((sum, day) => sum + day.calories, 0) / days.length;
  const protein = days.reduce((sum, day) => sum + day.protein, 0) / days.length;
  return { calories, protein, days: days.length };
}

function loggedDays(days: DayTotals[]): DayTotals[] {
  return days.filter((day) => day.mealsLogged > 0 || day.calories > 0 || day.protein > 0);
}

/** Last 7 Eastern calendar days ending on `today`, inclusive. */
export function lastSevenDayKeys(today: string): string[] {
  return lastNDayKeys(today, 7);
}

/** Last N Eastern calendar days ending on `today`, inclusive. */
export function lastNDayKeys(today: string, days: number): string[] {
  const count = Math.max(0, Math.floor(days));
  const keys: string[] = [];
  for (let offset = count - 1; offset >= 0; offset -= 1) {
    keys.push(addCalendarDays(today.slice(0, 10), -offset));
  }
  return keys;
}

export function isLoggedNutritionDay(day: DayTotals): boolean {
  return day.mealsLogged > 0 || day.calories > 0 || day.protein > 0;
}

/** Logged days inside the last `windowDays` Eastern calendar days ending on `today`. */
export function loggedDaysInWindow(days: DayTotals[], today: string, windowDays: number): DayTotals[] {
  const keys = new Set(lastNDayKeys(today, windowDays));
  return days
    .filter((day) => keys.has(day.date) && isLoggedNutritionDay(day))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Trailing 7-calendar-day average of logged days ending on `asOf`, inclusive. */
export function trailingSevenDayAverage(days: DayTotals[], asOf: string): AverageBlock {
  return averageOf(loggedDaysInWindow(days, asOf, 7));
}

export function rollingSevenDaySeries(
  days: DayTotals[],
  points: { date: string }[],
  metric: 'calories' | 'protein',
): SparkPoint[] {
  return points.map((point) => {
    const avg = trailingSevenDayAverage(days, point.date);
    return { date: point.date, value: metric === 'calories' ? avg.calories : avg.protein };
  });
}

export function targetCompliance(
  logged: DayTotals[],
  targets: { calories: number; protein: number },
): TargetCompliance {
  let calorieHits = 0;
  let proteinHits = 0;
  for (const day of logged) {
    if (day.calories <= targets.calories) calorieHits += 1;
    if (day.protein >= targets.protein) proteinHits += 1;
  }
  return { days: logged.length, calorieHits, proteinHits };
}

export function compliancePercent(hits: number, days: number): number {
  if (days <= 0) return 0;
  return Math.round((hits / days) * 100);
}

export function complianceLabel(hits: number, days: number): string {
  if (days <= 0) return '0/0 days (0%)';
  return `${hits}/${days} days (${compliancePercent(hits, days)}%)`;
}

export function nutritionTrendCaption(loggedCount: number): string | null {
  if (loggedCount <= 0) return 'No days logged in this window';
  if (loggedCount === 1) return '1 day logged — rolling trend builds as more days are added';
  if (loggedCount === 2) return '2 days logged — rolling trend builds as more days are added';
  return null;
}

export function buildNutritionTrend(
  days: DayTotals[],
  today: string,
  targets: { calories: number; protein: number },
  windowDays: NutritionTrendWindow,
): NutritionTrendModel {
  const windowLogged = loggedDaysInWindow(days, today, windowDays);
  return {
    windowDays,
    loggedDays: windowLogged,
    caloriePoints: windowLogged.map((day) => ({ date: day.date, value: day.calories })),
    proteinPoints: windowLogged.map((day) => ({ date: day.date, value: day.protein })),
    calorieRolling: rollingSevenDaySeries(days, windowLogged, 'calories'),
    proteinRolling: rollingSevenDaySeries(days, windowLogged, 'protein'),
    rolling7: trailingSevenDayAverage(days, today),
    windowAverage: averageOf(windowLogged),
    compliance: targetCompliance(windowLogged, targets),
    caption: nutritionTrendCaption(windowLogged.length),
  };
}

export function buildNutritionPayload(tables: MealLogTables, today = easternToday()): NutritionPayload {
  const meals = parseMeals(tables.meals);
  const summaryRows = parseDailySummary(tables.dailySummary);
  const targets = parseTargets(tables.targets);
  const summaryByDate = new Map(summaryRows.map((row) => [row.date, row]));
  const mealsByDate = new Map<string, MealEntry[]>();
  for (const meal of meals) {
    const list = mealsByDate.get(meal.date) || [];
    list.push(meal);
    mealsByDate.set(meal.date, list);
  }

  const dates = Array.from(new Set<string>(Array.from(mealsByDate.keys()).concat(Array.from(summaryByDate.keys()))));
  const days: DayTotals[] = [];
  for (const date of dates) {
    const dayMeals = mealsByDate.get(date) || [];
    const summary = summaryByDate.get(date);
    const calorieTarget = targets.calories || summary?.calorieTarget || 0;
    const proteinTarget = targets.protein || summary?.proteinTarget || 0;
    if (dayMeals.length > 0) {
      const totals = sumMeals(dayMeals);
      days.push(withRemaining({
        date,
        ...totals,
        calorieTarget,
        proteinTarget,
        meals: dayMeals,
      }));
      continue;
    }
    if (!summary) continue;
    days.push(withRemaining({
      date,
      calories: summary.calories,
      protein: summary.protein,
      carbs: summary.carbs,
      fat: summary.fat,
      fiber: 0,
      sodium: 0,
      mealsLogged: summary.mealsLogged,
      calorieTarget,
      proteinTarget,
      meals: [],
    }));
  }

  days.sort((a, b) => b.date.localeCompare(a.date));
  const todayTotals = days.find((day) => day.date === today) || emptyDay(today, {
    ...targets,
    calories: targets.calories || summaryByDate.get(today)?.calorieTarget || 0,
    protein: targets.protein || summaryByDate.get(today)?.proteinTarget || 0,
  });

  const logged = loggedDays(days);
  const weekKeys = new Set(lastSevenDayKeys(today));
  const weekLogged = logged.filter((day) => weekKeys.has(day.date));
  const chronological = [...logged].sort((a, b) => a.date.localeCompare(b.date));

  return {
    today,
    targets: {
      calories: todayTotals.calorieTarget,
      protein: todayTotals.proteinTarget,
      carbs: targets.carbs,
      fat: targets.fat,
    },
    todayTotals,
    days,
    averages: {
      days7: averageOf(weekLogged),
      all: averageOf(logged),
    },
    calorieSparkline: chronological.map((day) => ({ date: day.date, value: day.calories })),
    proteinSparkline: chronological.map((day) => ({ date: day.date, value: day.protein })),
    fetchedAt: new Date().toLocaleString('sv-SE', { timeZone: 'America/New_York' }),
  };
}

function isMealEntry(value: unknown): value is MealEntry {
  if (!value || typeof value !== 'object') return false;
  const meal = value as MealEntry;
  return typeof meal.id === 'string'
    && typeof meal.date === 'string'
    && typeof meal.meal === 'string'
    && typeof meal.description === 'string'
    && typeof meal.calories === 'number'
    && typeof meal.protein === 'number';
}

function isDayTotals(value: unknown): value is DayTotals {
  if (!value || typeof value !== 'object') return false;
  const day = value as DayTotals;
  return typeof day.date === 'string'
    && typeof day.calories === 'number'
    && typeof day.protein === 'number'
    && typeof day.calorieTarget === 'number'
    && typeof day.proteinTarget === 'number'
    && typeof day.caloriesLeft === 'number'
    && typeof day.proteinLeft === 'number'
    && Array.isArray(day.meals)
    && day.meals.every(isMealEntry);
}

function isAverageBlock(value: unknown): value is AverageBlock {
  if (!value || typeof value !== 'object') return false;
  const block = value as AverageBlock;
  return typeof block.calories === 'number' && typeof block.protein === 'number' && typeof block.days === 'number';
}

export function isNutritionPayload(value: unknown): value is NutritionPayload {
  if (!value || typeof value !== 'object') return false;
  const payload = value as NutritionPayload;
  return typeof payload.today === 'string'
    && !!payload.targets
    && typeof payload.targets.calories === 'number'
    && typeof payload.targets.protein === 'number'
    && isDayTotals(payload.todayTotals)
    && Array.isArray(payload.days)
    && payload.days.every(isDayTotals)
    && !!payload.averages
    && isAverageBlock(payload.averages.days7)
    && isAverageBlock(payload.averages.all)
    && Array.isArray(payload.calorieSparkline)
    && Array.isArray(payload.proteinSparkline);
}

let cache: { key: string; at: number; payload: NutritionPayload } | null = null;
let inflight: { key: string; fresh: boolean; promise: Promise<NutritionPayload> } | null = null;
let sheetReadSeq = 0;

export function clearMealLogSheetCache(): void {
  cache = null;
}

async function fetchSheetValues(accessToken: string, ranges: string[]): Promise<{ range?: string; values?: unknown[][] }[]> {
  const sheetId = mealLogSheetId();
  const url = new URL(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}/values:batchGet`);
  for (const range of ranges) url.searchParams.append('ranges', range);
  url.searchParams.set('valueRenderOption', 'FORMATTED_VALUE');
  url.searchParams.set('dateTimeRenderOption', 'FORMATTED_STRING');
  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: 'no-store',
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Meal log sheet read failed (${res.status}): ${body.slice(0, 280)}`);
  }
  const json = await res.json();
  return json.valueRanges || [];
}

export async function loadNutritionPayload(accessToken: string, opts?: { fresh?: boolean; today?: string }): Promise<NutritionPayload> {
  const today = opts?.today || easternToday();
  const key = `${accessToken.slice(-16)}:${today}`;
  const now = Date.now();
  if (!opts?.fresh && cache && cache.key === key && now - cache.at < CACHE_MS) {
    return cache.payload;
  }
  if (!opts?.fresh && inflight && inflight.key === key) return inflight.promise;
  if (opts?.fresh && inflight?.fresh && inflight.key === key) return inflight.promise;

  const ranges = ['Meals!A:Z', "'Daily Summary'!A:Z", 'Targets!A:Z'];
  const ticket = ++sheetReadSeq;
  const promise = (async () => {
    const valueRanges = await fetchSheetValues(accessToken, ranges);
    const grid = (name: string) => {
      const hit = valueRanges.find((r) => (r.range || '').replace(/'/g, '').toLowerCase().startsWith(`${name.toLowerCase()}!`));
      return asGrid(hit?.values);
    };
    const payload = buildNutritionPayload({
      meals: grid('Meals'),
      dailySummary: grid('Daily Summary'),
      targets: grid('Targets'),
    }, today);
    if (ticket === sheetReadSeq) cache = { key, at: Date.now(), payload };
    return payload;
  })().finally(() => {
    if (inflight?.promise === promise) inflight = null;
  });
  inflight = { key, fresh: Boolean(opts?.fresh), promise };
  return promise;
}
