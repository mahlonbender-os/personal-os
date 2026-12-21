/**
 * Unit checks for the Meal Log nutrition parser and daily aggregation.
 *
 *   npx --yes tsx --tsconfig tsconfig.json scripts/health-nutrition-check.ts
 */
import assert from 'node:assert/strict';
import { easternToday } from '../src/lib/dates';
import {
  buildNutritionPayload,
  isNutritionPayload,
  lastSevenDayKeys,
  normalizeSheetDate,
  mealTimeSortKey,
  parseMeals,
  parseTargets,
  remainingCaloriesLabel,
  remainingProteinLabel,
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

results.forEach((line) => console.log(line));
