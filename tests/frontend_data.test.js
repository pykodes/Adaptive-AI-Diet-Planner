const test = require('node:test');
const assert = require('node:assert/strict');

global.window = global;
require('../frontend/js/data.js');

const data = global.NutriData;
const mealSlots = ['Breakfast', 'Mid-morning', 'Lunch', 'Evening', 'Dinner'];
const veganAnimalTerms = /\b(?:curd|paneer|cottage cheese|raita|chaas|buttermilk|neer mor|kadhi|cheese|cream|butter|ghee|egg|whey|honey|chicken|fish|rohu|salmon|meat|pork|mutton|lamb|beef|shrimp|prawn)\b/i;
const plantMilkOrYogurt = /\b(?:coconut[- ]soy|almond\/soy|soy|coconut|almond|oat|plant[- ]based)[ -]+(?:milk|yogurt)\b/gi;

test('regional vegan meal choices exclude animal ingredients', () => {
  for (const cuisine of Object.keys(data.REGIONAL_CUISINES)) {
    for (const slot of mealSlots) {
      const meals = data.filterMeals(slot, 'vegan', [], cuisine);
      assert.ok(meals.length, `${cuisine} ${slot} should have vegan choices`);
      for (const meal of meals) {
        assert.doesNotMatch(
          meal.name.replace(plantMilkOrYogurt, ''),
          veganAnimalTerms,
          `${cuisine} ${slot}: ${meal.name}`
        );
        assert.equal(
          meal.calories,
          (meal.protein * 4) + (meal.carbs * 4) + (meal.fat * 9),
          `${cuisine} ${slot}: calories should agree with macros for ${meal.name}`
        );
      }
    }
  }
});

test('Neer Mor has a plant-based alternative with recalculated nutrition', () => {
  const cooler = data.filterMeals('Mid-morning', 'vegan', [], 'south_indian')
    .find((meal) => meal.name.includes('Mint-Curry Leaf Lemon Cooler'));

  assert.ok(cooler);
  assert.match(cooler.name, /6 Almonds/);
  assert.doesNotMatch(cooler.name, /buttermilk|chaas|neer mor/i);
  assert.deepEqual(
    [cooler.calories, cooler.protein, cooler.carbs, cooler.fat],
    [68, 2, 6, 4]
  );
});

test('plant yogurt remains eligible with a dairy exclusion', () => {
  const meals = data.filterMeals('Breakfast', 'vegan', ['dairy'], 'south_indian');

  assert.ok(meals.some((meal) => /Soy Yogurt/.test(meal.name)));
});

test('each regional cuisine offers its added regional dishes', () => {
  const regionalDishes = {
    north_indian: 'Makki di Roti, Sarson Saag & Masoor Dal',
    south_indian: 'Kerala Matta Rice, Cherupayar Curry & Cabbage Thoran',
    east_indian: 'Pakhala Bhata, Dalma & Saag Bhaja',
    west_indian: 'Gujarati Undhiyu with Bajra Rotla',
    central_indian: 'Kodo Millet Khichdi with Urad Dal & Greens',
    northeast_indian: 'Manipuri Eromba with Red Rice & Greens'
  };

  for (const [cuisine, dish] of Object.entries(regionalDishes)) {
    const meals = mealSlots.flatMap((slot) => data.filterMeals(slot, 'vegan', [], cuisine));
    assert.ok(meals.some((meal) => meal.name === dish), `${cuisine} should include ${dish}`);
  }
});

test('generated regional plans keep meal calories consistent with their macros', () => {
  const targetCalories = 2200;
  for (const cuisine of Object.keys(data.REGIONAL_CUISINES)) {
    const state = data.INDIAN_STATES.find((item) => item.cuisine === cuisine).value;
    const prediction = data.predictDietFromProfile({
      state,
      dietStyle: 'vegan',
      dietTypes: ['vegan'],
      healthConditions: ['none'],
      mealsPerDay: 5,
      targetCalories
    });

    for (const [day, meals] of Object.entries(prediction.weekPlan)) {
      const dailyCalories = meals.reduce((total, meal) => total + meal.calories, 0);
      assert.ok(
        Math.abs(dailyCalories - targetCalories) <= 2,
        `${cuisine} ${day} should total near ${targetCalories}, got ${dailyCalories}`
      );
      for (const meal of meals) {
        assert.equal(
          meal.calories,
          (meal.protein * 4) + (meal.carbs * 4) + (meal.fat * 9),
          `${cuisine} ${day}: ${meal.name} calories should agree with macros`
        );
        assert.ok(meal.portionMultiplier > 0);
      }
    }
  }
});

test('meal selection optimizes macro targets and reports estimated daily totals', () => {
  const prediction = data.predictDietFromProfile({
    age: 31,
    sex: 'female',
    heightCm: 165,
    weightKg: 65,
    activityFactor: 1.55,
    state: 'kerala',
    dietStyle: 'vegetarian',
    dietTypes: ['vegetarian'],
    healthConditions: ['diabetes'],
    pace: 'easy',
    mealsPerDay: 5
  });
  const monday = prediction.dailyTotals.Mon;

  assert.ok(Math.abs(monday.protein - prediction.proteinG) <= 5);
  assert.ok(Math.abs(monday.carbs - prediction.carbsG) <= 5);
  assert.ok(Math.abs(monday.fat - prediction.fatG) <= 5);
  assert.equal(
    monday.fiber,
    prediction.weekPlan.Mon.reduce((total, meal) => total + meal.fiber, 0)
  );
  assert.ok(Math.abs(monday.fiber - prediction.fiberG) > 2);

  for (const [day, meals] of Object.entries(prediction.weekPlan)) {
    const total = prediction.dailyTotals[day];
    assert.equal(total.protein, meals.reduce((sum, meal) => sum + meal.protein, 0));
    assert.ok(Math.abs(total.calories - prediction.targetCalories) <= 2);
  }
});

test('vegan takes precedence when saved diet preferences mix dietary types', () => {
  const prediction = data.predictDietFromProfile({
    state: 'manipur',
    dietStyle: 'vegetarian',
    dietTypes: ['vegetarian', 'vegan'],
    healthConditions: ['none'],
    mealsPerDay: 5,
    targetCalories: 2200
  });

  assert.equal(prediction.dietLabel, 'Vegan');
  for (const meals of Object.values(prediction.weekPlan)) {
    for (const meal of meals) {
      assert.doesNotMatch(
        meal.name.replace(plantMilkOrYogurt, ''),
        veganAnimalTerms,
        meal.name
      );
    }
  }
});

test('saved meal plans are aligned to the current target without changing custom logs', () => {
  const prediction = data.predictDietFromProfile({
    state: 'tamil nadu',
    dietStyle: 'vegan',
    dietTypes: ['vegan'],
    healthConditions: ['none'],
    mealsPerDay: 3,
    targetCalories: 1900
  });
  const weekPlan = prediction.weekPlan;
  const originalMealNames = weekPlan.Mon.map((meal) => meal.name);
  [
    { calories: 450, protein: 17, carbs: 67, fat: 9 },
    { calories: 785, protein: 41, carbs: 81, fat: 23 },
    { calories: 655, protein: 46, carbs: 38, fat: 26 }
  ].forEach((nutrition, index) => Object.assign(weekPlan.Mon[index], nutrition));
  const customMeal = {
    uid: 'custom-test',
    mealId: 'custom',
    slot: 'Snack',
    name: 'Logged snack',
    calories: 200,
    protein: 5,
    carbs: 20,
    fat: 10,
    eaten: true
  };
  weekPlan.Mon.push(customMeal);

  assert.equal(data.alignPlanCaloriesToTarget(weekPlan, 2200), true);

  for (const [day, meals] of Object.entries(weekPlan)) {
    const dailyCalories = meals.reduce((total, meal) => total + meal.calories, 0);
    assert.ok(Math.abs(dailyCalories - 2200) <= 2, `${day} should total near 2200 kcal`);
  }
  assert.equal(customMeal.calories, 200);
  assert.deepEqual(weekPlan.Mon.slice(0, 3).map((meal) => meal.name), originalMealNames);
  assert.equal(data.alignPlanCaloriesToTarget(weekPlan, 2200), false);
});
