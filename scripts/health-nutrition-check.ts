/**
 * Unit checks for the Meal Log nutrition parser and daily aggregation.
 *
 *   npx --yes tsx --tsconfig tsconfig.json scripts/health-nutrition-check.ts
 */
import assert from 'node:assert/strict';
import { easternToday } from '../src/lib/dates';
import {
  buildNutritionPayload,
  buildNutritionTrend,
  complianceLabel,
  isNutritionPayload,
  lastNDayKeys,
  lastSevenDayKeys,
  loggedDaysInWindow,
  normalizeSheetDate,
  mealTimeSortKey,
  parseMeals,
  parseTargets,
  remainingCaloriesLabel,
  remainingProteinLabel,
  targetCompliance,
  trailingSevenDayAverage,
  type DayTotals,
  type MealLogTables,
} from '../src/lib/mealLogSheet';

const results: string[] = [];
function pass(name: string) {
  results.push(`PASS ${name}`);
}

const LIVE_TABLES: MealLogTables = {
  meals: [
    ['Date', 'Time', 'Meal', 'Description', 'Calories', 'Protein (g)', 'Carbs (g)', 'Fat (g)', 'Fiber (g)', 'Sodium (mg)', 'Source', 'Notes'],
    ['2026-12-21', '9:52', 'Breakfast', 'Crunchy Peanut Butter Clif Bar (68g) + Wellsley Farms Chocolate Protein Shake (325mL)', '420', '41', '45', '11', '8', '410', 'Label + product lookup', 'Shake: 160 kcal / 30P / 5C / 3F / 3g fiber / 180mg Na; Clif Bar: 260 kcal / 11P / 40C / 8F / 5g fiber / 230mg Na'],
    ['2026-12-21', '10:01', 'Lunch', 'Subway 6-inch Italian B.M.T. on Italian Herbs & Cheese, regular provolone, default veggies, banana peppers, red wine vinegar', '520', '28', '49', '24', '4', '1875', 'Subway Oct 2026 nutrition estimate', 'Bread 250/10P/42C/5F + BMT meats ~200/14P/3C/15F + regular provolone 50/4P/0C/4F + veggies & banana peppers ~20/0P/4C/0F + red wine vinegar 0'],
  ],
  dailySummary: [
    ['Date', 'Calories', 'Calorie Target', 'Calories Left', 'Protein (g)', 'Protein Target', 'Protein Left', 'Carbs (g)', 'Fat (g)', 'Meals Logged'],
    ['2026-12-21', '940', '2600', '1660', '69', '180', '111', '94', '35', '2'],
  ],
  targets: [
    ['Metric', 'Daily Target', 'Notes'],
    ['Calories', '2600', '2,550 to 2,650 kcal target from Health'],
    ['Protein (g)', '180', 'Daily protein goal'],
    ['Carbs (g)', '', 'Optional'],
    ['Fat (g)', '', 'Optional'],
  ],
};

const shuffledMeals = [
  ['Notes', 'Meal', 'Sodium (mg)', 'Date', 'Protein (g)', 'Calories', 'Time', 'Description', 'Fiber (g)', 'Fat (g)', 'Carbs (g)', 'Source'],
  ['note', 'Dinner', '200', '2026-12-20', '30', '500', '18:10', 'Steak bowl', '3', '20', '40', 'manual'],
];
const shuffled = parseMeals(shuffledMeals);
assert.equal(shuffled.length, 1);
assert.equal(shuffled[0].date, '2026-12-20');
assert.equal(shuffled[0].meal, 'Dinner');
assert.equal(shuffled[0].calories, 500);
assert.equal(shuffled[0].protein, 30);
assert.equal(shuffled[0].sodium, 200);
assert.equal(shuffled[0].fiber, 3);
pass('header-matched parsing ignores column order');

const live = buildNutritionPayload(LIVE_TABLES, '2026-12-21');
assert.equal(isNutritionPayload(live), true);
assert.equal(live.todayTotals.calories, 940);
assert.equal(live.todayTotals.protein, 69);
assert.equal(live.todayTotals.carbs, 94);
assert.equal(live.todayTotals.fat, 35);
assert.equal(live.todayTotals.fiber, 12);
assert.equal(live.todayTotals.sodium, 2285);
assert.equal(live.todayTotals.mealsLogged, 2);
assert.equal(live.todayTotals.meals[0].meal, 'Breakfast');
assert.equal(live.todayTotals.meals[1].meal, 'Lunch');
assert.ok(mealTimeSortKey('9:52') < mealTimeSortKey('10:01'));
assert.equal(live.todayTotals.calorieTarget, 2600);
assert.equal(live.todayTotals.proteinTarget, 180);
assert.equal(live.todayTotals.caloriesLeft, 1660);
assert.equal(live.todayTotals.proteinLeft, 111);
assert.equal(live.targets.calories, 2600);
assert.equal(live.targets.protein, 180);
assert.equal(live.targets.carbs, null);
assert.equal(parseTargets(LIVE_TABLES.targets).fat, null);
pass('live sample data totals today from Meals and Targets');

const missingSummary: MealLogTables = {
  meals: [
    ...LIVE_TABLES.meals,
    ['2026-12-22', '8:00', 'Breakfast', 'Eggs', '300', '24', '2', '20', '0', '180', 'label', ''],
  ],
  dailySummary: LIVE_TABLES.dailySummary,
  targets: LIVE_TABLES.targets,
};
const fallback = buildNutritionPayload(missingSummary, '2026-12-22');
assert.equal(fallback.todayTotals.date, '2026-12-22');
assert.equal(fallback.todayTotals.calories, 300);
assert.equal(fallback.todayTotals.protein, 24);
assert.equal(fallback.todayTotals.fiber, 0);
assert.equal(fallback.todayTotals.sodium, 180);
assert.equal(fallback.todayTotals.mealsLogged, 1);
assert.equal(fallback.todayTotals.caloriesLeft, 2300);
assert.equal(fallback.todayTotals.proteinLeft, 156);
assert.equal(fallback.days.some((day) => day.date === '2026-12-21'), true);
pass('missing Daily Summary row still totals the new Meals day');

assert.equal(remainingCaloriesLabel(940, 2600), '1,660 left');
assert.equal(remainingCaloriesLabel(2800, 2600), '200 over');
assert.equal(remainingProteinLabel(69, 180), '111 g left');
assert.equal(remainingProteinLabel(180, 180), 'Goal hit');
assert.equal(remainingProteinLabel(192, 180), '+12 g over');
pass('over/under target remaining math');

const emptyToday = buildNutritionPayload(LIVE_TABLES, '2026-12-22');
assert.equal(emptyToday.todayTotals.date, '2026-12-22');
assert.equal(emptyToday.todayTotals.calories, 0);
assert.equal(emptyToday.todayTotals.protein, 0);
assert.equal(emptyToday.todayTotals.mealsLogged, 0);
assert.equal(emptyToday.todayTotals.meals.length, 0);
assert.equal(emptyToday.todayTotals.calorieTarget, 2600);
assert.equal(emptyToday.todayTotals.proteinTarget, 180);
assert.equal(emptyToday.todayTotals.caloriesLeft, 2600);
assert.equal(emptyToday.todayTotals.proteinLeft, 180);
assert.equal(remainingCaloriesLabel(0, 2600), '2,600 left');
assert.equal(remainingProteinLabel(0, 180), '180 g left');
pass('empty today still shows full remaining targets');

assert.equal(normalizeSheetDate('2026-12-21'), '2026-12-21');
assert.equal(normalizeSheetDate('12/21/2026'), '2026-12-21');
assert.equal(normalizeSheetDate('2026-12-21 23:30:00'), '2026-12-21');
const easternMorning = new Date('2026-12-21T14:00:00Z');
assert.equal(easternToday(easternMorning), '2026-12-21');
const easternLate = new Date('2026-12-22T04:30:00Z');
assert.equal(easternToday(easternLate), '2026-12-21');
const easternNext = new Date('2026-12-22T05:30:00Z');
assert.equal(easternToday(easternNext), '2026-12-22');
assert.deepEqual(lastSevenDayKeys('2026-12-21'), [
  '2026-12-15',
  '2026-12-16',
  '2026-12-17',
  '2026-12-18',
  '2026-12-19',
  '2026-12-20',
  '2026-12-21',
]);
pass('Eastern date handling keeps the New York calendar day');

function sampleDay(date: string, calories: number, protein: number): DayTotals {
  return {
    date,
    calories,
    protein,
    carbs: 0,
    fat: 0,
    fiber: 0,
    sodium: 0,
    mealsLogged: 1,
    calorieTarget: 2600,
    proteinTarget: 180,
    caloriesLeft: 2600 - calories,
    proteinLeft: 180 - protein,
    meals: [],
  };
}

assert.deepEqual(lastNDayKeys('2026-12-21', 7), lastSevenDayKeys('2026-12-21'));
assert.deepEqual(lastNDayKeys('2026-12-21', 14), [
  '2026-12-08',
  '2026-12-09',
  '2026-12-10',
  '2026-12-11',
  '2026-12-12',
  '2026-12-13',
  '2026-12-14',
  '2026-12-15',
  '2026-12-16',
  '2026-12-17',
  '2026-12-18',
  '2026-12-19',
  '2026-12-20',
  '2026-12-21',
]);
assert.equal(lastNDayKeys('2026-12-21', 30)[0], '2026-11-22');
assert.equal(lastNDayKeys('2026-12-21', 30).at(-1), '2026-12-21');
assert.equal(lastNDayKeys('2026-12-21', 30).length, 30);

const multiDays: DayTotals[] = [
  sampleDay('2026-11-20', 2100, 160),
  sampleDay('2026-12-08', 2500, 170),
  sampleDay('2026-12-15', 2400, 175),
  sampleDay('2026-12-16', 2700, 190),
  sampleDay('2026-12-18', 2550, 180),
  sampleDay('2026-12-21', 940, 69),
];
assert.deepEqual(loggedDaysInWindow(multiDays, '2026-12-21', 7).map((day) => day.date), [
  '2026-12-15',
  '2026-12-16',
  '2026-12-18',
  '2026-12-21',
]);
assert.deepEqual(loggedDaysInWindow(multiDays, '2026-12-21', 14).map((day) => day.date), [
  '2026-12-08',
  '2026-12-15',
  '2026-12-16',
  '2026-12-18',
  '2026-12-21',
]);
assert.deepEqual(loggedDaysInWindow(multiDays, '2026-12-21', 30).map((day) => day.date), [
  '2026-12-08',
  '2026-12-15',
  '2026-12-16',
  '2026-12-18',
  '2026-12-21',
]);
assert.equal(loggedDaysInWindow(multiDays, '2026-12-21', 30).some((day) => day.date === '2026-11-20'), false);
pass('7D/14D/30D windows keep logged days anchored to the Eastern today');

const trail21 = trailingSevenDayAverage(multiDays, '2026-12-21');
assert.equal(trail21.days, 4);
assert.equal(trail21.calories, (2400 + 2700 + 2550 + 940) / 4);
assert.equal(trail21.protein, (175 + 190 + 180 + 69) / 4);
const trail16 = trailingSevenDayAverage(multiDays, '2026-12-16');
assert.equal(trail16.days, 2);
assert.equal(trail16.calories, (2400 + 2700) / 2);
const trail15 = trailingSevenDayAverage(multiDays, '2026-12-15');
assert.equal(trail15.days, 1);
assert.equal(trail15.calories, 2400);
const trend14 = buildNutritionTrend(multiDays, '2026-12-21', { calories: 2600, protein: 180 }, 14);
assert.equal(trend14.calorieRolling.length, 5);
assert.equal(trend14.calorieRolling[0].value, 2500);
assert.equal(trend14.calorieRolling[1].value, 2400);
assert.equal(trend14.calorieRolling[2].value, (2400 + 2700) / 2);
assert.equal(trend14.proteinRolling[4].value, (175 + 190 + 180 + 69) / 4);
assert.equal(trend14.windowAverage.days, 5);
assert.equal(trend14.rolling7.days, 4);
pass('trailing 7-day rolling averages use logged days in the prior calendar week');

const liveTrend = buildNutritionTrend(live.days, '2026-12-21', live.targets, 7);
assert.equal(liveTrend.loggedDays.length, 1);
assert.equal(liveTrend.caloriePoints[0].value, 940);
assert.equal(liveTrend.proteinPoints[0].value, 69);
assert.equal(liveTrend.rolling7.calories, 940);
assert.equal(liveTrend.rolling7.protein, 69);
assert.equal(liveTrend.caption, '1 day logged — rolling trend builds as more days are added');
assert.equal(complianceLabel(liveTrend.compliance.calorieHits, liveTrend.compliance.days), '1/1 days (100%)');
assert.equal(complianceLabel(liveTrend.compliance.proteinHits, liveTrend.compliance.days), '0/1 days (0%)');
const twoDayTrend = buildNutritionTrend(
  [sampleDay('2026-12-20', 2500, 170), sampleDay('2026-12-21', 940, 69)],
  '2026-12-21',
  { calories: 2600, protein: 180 },
  7,
);
assert.equal(twoDayTrend.caption, '2 days logged — rolling trend builds as more days are added');
assert.equal(twoDayTrend.calorieRolling.length, 2);
pass('1-day and 2-day windows still produce a usable trend model');

const hits = targetCompliance(multiDays.filter((day) => day.date >= '2026-12-15'), { calories: 2600, protein: 180 });
assert.equal(hits.days, 4);
assert.equal(hits.calorieHits, 3);
assert.equal(hits.proteinHits, 2);
assert.equal(complianceLabel(3, 4), '3/4 days (75%)');
assert.equal(targetCompliance([sampleDay('2026-12-21', 2600, 180)], { calories: 2600, protein: 180 }).calorieHits, 1);
assert.equal(targetCompliance([sampleDay('2026-12-21', 2600, 180)], { calories: 2600, protein: 180 }).proteinHits, 1);
assert.equal(targetCompliance([sampleDay('2026-12-21', 2601, 179)], { calories: 2600, protein: 180 }).calorieHits, 0);
assert.equal(targetCompliance([sampleDay('2026-12-21', 2601, 179)], { calories: 2600, protein: 180 }).proteinHits, 0);
pass('calorie hits are days at or under target and protein hits are days at or over target');

results.forEach((line) => console.log(line));
