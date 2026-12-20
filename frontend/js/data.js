(function (global) {
  'use strict';

  const GOAL_PRESETS = {
    balance: {
      id: 'balance',
      label: 'Metabolic Balance',
      calories: 2150,
      proteinPct: 30,
      carbsPct: 40,
      fatPct: 30,
      fiberG: 34,
      glycemicIndex: 'Low (42)',
      note: 'Steady blood glucose & sustained afternoon focus'
    },
    cut: {
      id: 'cut',
      label: 'Lean Fat Cut',
      calories: 1780,
      proteinPct: 38,
      carbsPct: 32,
      fatPct: 30,
      fiberG: 32,
      glycemicIndex: 'Very Low (36)',
      note: 'High satiety protein-sparing caloric deficit'
    },
    hypertrophy: {
      id: 'hypertrophy',
      label: 'Muscle Gain',
      calories: 2680,
      proteinPct: 32,
      carbsPct: 46,
      fatPct: 22,
      fiberG: 38,
      glycemicIndex: 'Moderate (51)',
      note: 'Glycogen replenishment + peri-workout amino surplus'
    },
    longevity: {
      id: 'longevity',
      label: 'Longevity & Healthy Ageing',
      calories: 2050,
      proteinPct: 24,
      carbsPct: 42,
      fatPct: 34,
      fiberG: 40,
      glycemicIndex: 'Low (39)',
      note: 'Indian whole-food variety, legumes, produce, and unsaturated oils'
    },
    keto: {
      id: 'keto',
      label: 'Lower-Carb Plan',
      calories: 1950,
      proteinPct: 28,
      carbsPct: 10,
      fatPct: 62,
      fiberG: 26,
      glycemicIndex: 'Minimal (18)',
      note: 'Ketogenic lipid fuel with leafy micronutrient density'
    }
  };

  const MEAL_CATALOG = [
    {
      id: 'b1',
      slot: 'Breakfast',
      name: 'Whipped Greek Yogurt, Berry & Pistachio Bowl',
      image: 'assets/breakfast-berry-bowl.jpg',
      calories: 430,
      protein: 32,
      carbs: 42,
      fat: 14,
      fiber: 9,
      prepMins: 6,
      tags: ['balanced', 'high-protein', 'mediterranean', 'vegetarian', 'gluten-free'],
      allergens: ['dairy', 'nuts'],
      ingredients: [
        { name: '0% Greek Yogurt (220g)', aisle: 'Dairy & Alternatives' },
        { name: 'Blackberries & Raspberries (120g)', aisle: 'Produce' },
        { name: 'Crushed Roasted Pistachios (18g)', aisle: 'Pantry & Grains' },
        { name: 'Chia & Golden Flax Seeds (1 tbsp)', aisle: 'Pantry & Grains' },
        { name: 'Raw Wildflower Honey (1 tsp)', aisle: 'Pantry & Grains' }
      ],
      steps: [
        'Spoon chilled Greek yogurt into a wide ceramic bowl and whip lightly for an airy texture.',
        'Arrange fresh blackberries and raspberries in high-contrast clusters.',
        'Top with crushed pistachios, chia-flax blend, and a light wildflower honey drizzle.'
      ]
    },
    {
      id: 'b2',
      slot: 'Breakfast',
      name: 'Matcha Chia & Blood Orange Protein Parfait',
      image: 'assets/snack-matcha-citrus.jpg',
      calories: 395,
      protein: 28,
      carbs: 38,
      fat: 15,
      fiber: 11,
      prepMins: 8,
      tags: ['balanced', 'vegetarian', 'vegan', 'gluten-free', 'mediterranean'],
      allergens: ['nuts'],
      ingredients: [
        { name: 'Unsweetened Soy/Almond Milk (240ml)', aisle: 'Dairy & Alternatives' },
        { name: 'Plant Vanilla Protein Scoop (30g)', aisle: 'Pantry & Grains' },
        { name: 'Ceremonial Matcha & Spinach', aisle: 'Produce' },
        { name: 'Blood Orange Slices (1 medium)', aisle: 'Produce' },
        { name: 'Cacao Nibs & Toasted Coconut (15g)', aisle: 'Pantry & Grains' }
      ],
      steps: [
        'Blend spinach, matcha, plant milk, and protein powder until velvety smooth.',
        'Pour into a chilled bowl and top with blood orange segments, cacao nibs, and coconut flakes.'
      ]
    },
    {
      id: 'b3',
      slot: 'Breakfast',
      name: 'Smoked Salmon, Avocado & Poached Egg Slate',
      image: 'assets/hero-salmon-bowl.jpg',
      calories: 470,
      protein: 34,
      carbs: 14,
      fat: 31,
      fiber: 8,
      prepMins: 10,
      tags: ['keto', 'high-protein', 'gluten-free', 'mediterranean'],
      allergens: ['fish'],
      ingredients: [
        { name: 'Wild Smoked Salmon (110g)', aisle: 'Proteins' },
        { name: 'Hass Avocado (1/2)', aisle: 'Produce' },
        { name: 'Pasture-Raised Eggs (2)', aisle: 'Proteins' },
        { name: 'Shaved Radish & Sesame Seeds', aisle: 'Produce' }
      ],
      steps: [
        'Poach two pasture-raised eggs for 3 minutes until whites set.',
        'Plate fanned avocado slices beside wild smoked salmon, radish, and toasted sesame.'
      ]
    },
    {
      id: 'l1',
      slot: 'Lunch',
      name: 'Seared Wild Salmon, Quinoa & Pomegranate Bowl',
      image: 'assets/hero-salmon-bowl.jpg',
      calories: 620,
      protein: 44,
      carbs: 48,
      fat: 27,
      fiber: 11,
      prepMins: 18,
      tags: ['balanced', 'high-protein', 'mediterranean', 'gluten-free'],
      allergens: ['fish'],
      ingredients: [
        { name: 'Wild Salmon Fillet (170g)', aisle: 'Proteins' },
        { name: 'Cooked Golden Quinoa (140g)', aisle: 'Pantry & Grains' },
        { name: 'Shelled Edamame (70g)', aisle: 'Produce' },
        { name: 'Hass Avocado (1/2)', aisle: 'Produce' },
        { name: 'Pomegranate Arils & Radish', aisle: 'Produce' }
      ],
      steps: [
        'Sear seasoned salmon skin-side down for 4 minutes, then flip 2 minutes.',
        'Build bowl base with warm quinoa and steamed edamame.',
        'Finish with sliced avocado, crisp radish coins, pomegranate arils, and sesame.'
      ]
    },
    {
      id: 'l2',
      slot: 'Lunch',
      name: 'Herb-Crusted Chicken & Rainbow Root Harvest',
      image: 'assets/dinner-harvest-plate.jpg',
      calories: 560,
      protein: 49,
      carbs: 44,
      fat: 19,
      fiber: 10,
      prepMins: 22,
      tags: ['balanced', 'high-protein', 'gluten-free'],
      allergens: [],
      ingredients: [
        { name: 'Chicken Breast Fillet (180g)', aisle: 'Proteins' },
        { name: 'Purple Sweet Potato Cubes (140g)', aisle: 'Produce' },
        { name: 'Broccolini & Turmeric Cauliflower (160g)', aisle: 'Produce' },
        { name: 'Lemon-Tahini Dressing (1.5 tbsp)', aisle: 'Pantry & Grains' }
      ],
      steps: [
        'Roast cubed purple sweet potato and turmeric cauliflower at 210°C for 18 minutes.',
        'Grill herb-rubbed chicken breast and char broccolini in the final 4 minutes.',
        'Slice chicken over roasted vegetables and drizzle with lemon-tahini.'
      ]
    },
    {
      id: 'l3',
      slot: 'Lunch',
      name: 'Sesame Edamame, Avocado & Crispy Tofu Power Bowl',
      image: 'assets/hero-salmon-bowl.jpg',
      calories: 540,
      protein: 32,
      carbs: 52,
      fat: 22,
      fiber: 13,
      prepMins: 16,
      tags: ['balanced', 'vegetarian', 'vegan', 'mediterranean'],
      allergens: [],
      ingredients: [
        { name: 'Extra-Firm Organic Tofu (180g)', aisle: 'Proteins' },
        { name: 'Golden Quinoa & Edamame (160g)', aisle: 'Pantry & Grains' },
        { name: 'Avocado, Radish & Pomegranate', aisle: 'Produce' }
      ],
      steps: [
        'Pan-crisp tamari-glazed tofu cubes until golden.',
        'Layer over quinoa, edamame, avocado, and pomegranate.'
      ]
    },
    {
      id: 's1',
      slot: 'Snack',
      name: 'Emerald Matcha, Blood Orange & Almond Bowl',
      image: 'assets/snack-matcha-citrus.jpg',
      calories: 290,
      protein: 16,
      carbs: 28,
      fat: 13,
      fiber: 7,
      prepMins: 5,
      tags: ['balanced', 'vegetarian', 'vegan', 'mediterranean', 'gluten-free'],
      allergens: ['nuts'],
      ingredients: [
        { name: 'Baby Spinach & Matcha Base', aisle: 'Produce' },
        { name: 'Blood Orange & Cacao Nibs', aisle: 'Produce' },
        { name: 'Roasted Almonds (15g)', aisle: 'Pantry & Grains' }
      ],
      steps: [
        'Whisk or blend matcha-spinach base until thick.',
        'Garnish with fresh blood orange slices, roasted almonds, and cacao nibs.'
      ]
    },
    {
      id: 's2',
      slot: 'Snack',
      name: 'Antioxidant Berry & Chia Recovery Cup',
      image: 'assets/breakfast-berry-bowl.jpg',
      calories: 260,
      protein: 20,
      carbs: 24,
      fat: 9,
      fiber: 8,
      prepMins: 4,
      tags: ['balanced', 'high-protein', 'vegetarian', 'gluten-free'],
      allergens: ['dairy'],
      ingredients: [
        { name: 'Skyr or Greek Yogurt (150g)', aisle: 'Dairy & Alternatives' },
        { name: 'Fresh Raspberries & Blackberries (90g)', aisle: 'Produce' },
        { name: 'Chia Seeds (1 tbsp)', aisle: 'Pantry & Grains' }
      ],
      steps: [
        'Portion cold Skyr into a cup and fold in chia seeds.',
        'Top with fresh berries right before serving.'
      ]
    },
    {
      id: 'd1',
      slot: 'Dinner',
      name: 'Charred Chicken, Purple Sweet Potato & Tahini Plate',
      image: 'assets/dinner-harvest-plate.jpg',
      calories: 640,
      protein: 52,
      carbs: 48,
      fat: 24,
      fiber: 11,
      prepMins: 25,
      tags: ['balanced', 'high-protein', 'gluten-free'],
      allergens: [],
      ingredients: [
        { name: 'Herb Chicken Breast (200g)', aisle: 'Proteins' },
        { name: 'Purple Sweet Potato (160g)', aisle: 'Produce' },
        { name: 'Charred Broccolini (120g)', aisle: 'Produce' },
        { name: 'Turmeric Cauliflower (110g)', aisle: 'Produce' },
        { name: 'Lemon-Tahini Sauce (2 tbsp)', aisle: 'Pantry & Grains' }
      ],
      steps: [
        'Roast purple sweet potato and cauliflower florets with olive oil and turmeric.',
        'Sear chicken breast and char broccolini stems in a cast-iron skillet.',
        'Plate warm and finish with creamy lemon-tahini swirl.'
      ]
    },
    {
      id: 'd2',
      slot: 'Dinner',
      name: 'Miso-Glazed Wild Salmon & Avocado Greens',
      image: 'assets/hero-salmon-bowl.jpg',
      calories: 610,
      protein: 45,
      carbs: 22,
      fat: 38,
      fiber: 10,
      prepMins: 18,
      tags: ['keto', 'high-protein', 'mediterranean', 'gluten-free'],
      allergens: ['fish'],
      ingredients: [
        { name: 'Wild Salmon Fillet (190g)', aisle: 'Proteins' },
        { name: 'Avocado & Edamame Greens', aisle: 'Produce' },
        { name: 'Toasted Sesame Oil (1 tbsp)', aisle: 'Pantry & Grains' }
      ],
      steps: [
        'Brush salmon lightly with white miso and bake at 200°C for 11 minutes.',
        'Serve over crisp greens, avocado, edamame, and sesame seeds.'
      ]
    },
    {
      id: 'd3',
      slot: 'Dinner',
      name: 'Roasted Turmeric Cauliflower & Chickpea Tahini Plate',
      image: 'assets/dinner-harvest-plate.jpg',
      calories: 575,
      protein: 27,
      carbs: 62,
      fat: 23,
      fiber: 15,
      prepMins: 24,
      tags: ['balanced', 'vegetarian', 'vegan', 'mediterranean', 'gluten-free'],
      allergens: [],
      ingredients: [
        { name: 'Roasted Chickpeas (150g)', aisle: 'Pantry & Grains' },
        { name: 'Turmeric Cauliflower & Broccolini (220g)', aisle: 'Produce' },
        { name: 'Purple Sweet Potato (150g)', aisle: 'Produce' },
        { name: 'Tahini Lemon Drizzle (2 tbsp)', aisle: 'Pantry & Grains' }
      ],
      steps: [
        'Toss chickpeas, sweet potato, and cauliflower with smoked paprika and turmeric.',
        'Roast until caramelized and finish with broccolini and lemon-tahini sauce.'
      ]
    }
  ];

  const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const GROCERY_AISLES = [
    'Fresh Produce',
    'Rice, Atta & Millets',
    'Dal & Pulses',
    'Dairy & Eggs',
    'Protein Foods',
    'Meat & Fish',
    'Masala, Oils & Pantry'
  ];

  const INDIAN_STATES = [
    { value: 'andhra pradesh', label: 'Andhra Pradesh', cuisine: 'south_indian' },
    { value: 'arunachal pradesh', label: 'Arunachal Pradesh', cuisine: 'northeast_indian' },
    { value: 'assam', label: 'Assam', cuisine: 'northeast_indian' },
    { value: 'bihar', label: 'Bihar', cuisine: 'east_indian' },
    { value: 'chhattisgarh', label: 'Chhattisgarh', cuisine: 'central_indian' },
    { value: 'goa', label: 'Goa', cuisine: 'west_indian' },
    { value: 'gujarat', label: 'Gujarat', cuisine: 'west_indian' },
    { value: 'haryana', label: 'Haryana', cuisine: 'north_indian' },
    { value: 'himachal pradesh', label: 'Himachal Pradesh', cuisine: 'north_indian' },
    { value: 'jharkhand', label: 'Jharkhand', cuisine: 'east_indian' },
    { value: 'karnataka', label: 'Karnataka', cuisine: 'south_indian' },
    { value: 'kerala', label: 'Kerala', cuisine: 'south_indian' },
    { value: 'madhya pradesh', label: 'Madhya Pradesh', cuisine: 'central_indian' },
    { value: 'maharashtra', label: 'Maharashtra', cuisine: 'west_indian' },
    { value: 'manipur', label: 'Manipur', cuisine: 'northeast_indian' },
    { value: 'meghalaya', label: 'Meghalaya', cuisine: 'northeast_indian' },
    { value: 'mizoram', label: 'Mizoram', cuisine: 'northeast_indian' },
    { value: 'nagaland', label: 'Nagaland', cuisine: 'northeast_indian' },
    { value: 'odisha', label: 'Odisha', cuisine: 'east_indian' },
    { value: 'punjab', label: 'Punjab', cuisine: 'north_indian' },
    { value: 'rajasthan', label: 'Rajasthan', cuisine: 'north_indian' },
    { value: 'sikkim', label: 'Sikkim', cuisine: 'northeast_indian' },
    { value: 'tamil nadu', label: 'Tamil Nadu', cuisine: 'south_indian' },
    { value: 'telangana', label: 'Telangana', cuisine: 'south_indian' },
    { value: 'tripura', label: 'Tripura', cuisine: 'northeast_indian' },
    { value: 'uttar pradesh', label: 'Uttar Pradesh', cuisine: 'north_indian' },
    { value: 'uttarakhand', label: 'Uttarakhand', cuisine: 'north_indian' },
    { value: 'west bengal', label: 'West Bengal', cuisine: 'east_indian' },
    { value: 'andaman and nicobar islands', label: 'Andaman and Nicobar Islands', cuisine: 'east_indian' },
    { value: 'chandigarh', label: 'Chandigarh', cuisine: 'north_indian' },
    { value: 'dadra and nagar haveli and daman and diu', label: 'Dadra and Nagar Haveli and Daman and Diu', cuisine: 'west_indian' },
    { value: 'delhi', label: 'Delhi', cuisine: 'north_indian' },
    { value: 'jammu and kashmir', label: 'Jammu and Kashmir', cuisine: 'north_indian' },
    { value: 'ladakh', label: 'Ladakh', cuisine: 'north_indian' },
    { value: 'lakshadweep', label: 'Lakshadweep', cuisine: 'south_indian' },
    { value: 'puducherry', label: 'Puducherry', cuisine: 'south_indian' }
  ];

  const STATE_GROCERY_STAPLES = {
    'andhra pradesh': ['Sona masoori rice', 'Toor dal', 'Tamarind and curry leaves'],
    assam: ['Joha rice', 'Black gram', 'Mustard oil and mustard seeds'],
    bihar: ['Sattu (roasted gram flour)', 'Chana dal', 'Mustard oil'],
    chhattisgarh: ['Chawal (local rice)', 'Chana dal', 'Seasonal leafy greens'],
    gujarat: ['Besan (gram flour)', 'Bajra flour', 'Groundnut oil'],
    karnataka: ['Ragi flour', 'Toor dal', 'Curry leaves and tamarind'],
    kerala: ['Kerala matta rice', 'Coconut and coconut oil', 'Curry leaves'],
    'madhya pradesh': ['Poha (flattened rice)', 'Wheat flour', 'Moong dal'],
    maharashtra: ['Poha (flattened rice)', 'Jowar flour', 'Matki (moth beans)'],
    odisha: ['Rice', 'Moong dal', 'Mustard oil and panch phutana'],
    punjab: ['Whole-wheat atta', 'Chana and rajma', 'Mustard oil'],
    rajasthan: ['Bajra flour', 'Besan (gram flour)', 'Moth beans'],
    'tamil nadu': ['Idli rice', 'Urad dal', 'Tamarind and curry leaves'],
    telangana: ['Rice', 'Toor dal', 'Tamarind and red chilli'],
    'uttar pradesh': ['Whole-wheat atta', 'Rice', 'Masoor or moong dal'],
    'west bengal': ['Gobindobhog or parboiled rice', 'Masoor dal', 'Mustard oil and mustard seeds']
  };
  const REGIONAL_GROCERY_STAPLES = {
    north_indian: ['Whole-wheat atta', 'Moong or chana dal', 'Mustard oil and seasonal greens'],
    south_indian: ['Regional rice', 'Toor or urad dal', 'Curry leaves, tamarind and coconut'],
    east_indian: ['Regional rice', 'Masoor or chana dal', 'Mustard oil and seasonal greens'],
    west_indian: ['Jowar or bajra flour', 'Besan and regional pulses', 'Groundnut oil and peanuts'],
    central_indian: ['Poha or regional millet', 'Moong or chana dal', 'Seasonal local vegetables'],
    northeast_indian: ['Local rice variety', 'Black gram or lentils', 'Ginger, mustard and local greens']
  };

  function getIndianState(state) {
    const normalized = String(state || '').trim().toLowerCase();
    return INDIAN_STATES.find((item) => item.value === normalized) || INDIAN_STATES.find((item) => item.value === 'uttar pradesh');
  }

  function getRegionalCuisineForState(state) {
    return getIndianState(state).cuisine;
  }

  function containsDairyIngredient(name) {
    const withoutPlantAlternatives = String(name).replace(
      /\b(?:coconut[- ]soy|almond\/soy|soy|coconut|almond|oat|plant[- ]based)[ -]+(?:milk|yogurt)\b/gi,
      ''
    );
    return /\b(?:curd|paneer|cottage cheese|milk|yogurt|raita|chaas|buttermilk|neer mor|kadhi|cheese|cream|butter|ghee)\b/i
      .test(withoutPlantAlternatives);
  }

  function containsNonVeganIngredient(name) {
    return containsDairyIngredient(name)
      || /\b(?:egg|whey|honey|chicken|fish|rohu|salmon|meat|pork|mutton|lamb|beef|shrimp|prawn)\b/i.test(name);
  }

  function caloriesFromMacros(meal) {
    return (meal.protein * 4) + (meal.carbs * 4) + (meal.fat * 9);
  }

  function scaleMealsToTarget(meals, targetCalories) {
    const sourceCalories = meals.reduce((total, meal) => total + caloriesFromMacros(meal), 0);
    if (!meals.length || sourceCalories <= 0 || targetCalories <= 0) {
      throw new Error('Meal portions could not be scaled to the daily calorie target.');
    }

    const portionMultiplier = targetCalories / sourceCalories;
    meals.forEach((meal) => {
      meal.protein = Math.round(meal.protein * portionMultiplier);
      meal.carbs = Math.round(meal.carbs * portionMultiplier);
      meal.fat = Math.round(meal.fat * portionMultiplier);
      meal.fiber = Math.round(meal.fiber * portionMultiplier);
      const currentMultiplier = Number(meal.portionMultiplier);
      meal.portionMultiplier = Number((
        (Number.isFinite(currentMultiplier) && currentMultiplier > 0 ? currentMultiplier : 1)
        * portionMultiplier
      ).toFixed(2));
    });

    const roundedCalories = meals.reduce((total, meal) => total + caloriesFromMacros(meal), 0);
    const carbAdjustment = Math.round((targetCalories - roundedCalories) / 4);
    if (carbAdjustment) {
      const mealWithMostCarbs = meals.reduce((largest, meal) =>
        meal.carbs > largest.carbs ? meal : largest
      );
      mealWithMostCarbs.carbs = Math.max(0, mealWithMostCarbs.carbs + carbAdjustment);
    }

    meals.forEach((meal) => {
      meal.calories = caloriesFromMacros(meal);
    });
  }

  function chooseMealsForNutritionTargets(candidatePools, targets, usedMealsBySlot) {
    let bestCombination = null;
    let bestScore = Infinity;
    const combination = [];
    const metricTargets = [
      ['protein', targets.proteinG],
      ['carbs', targets.carbsG],
      ['fat', targets.fatG],
      ['fiber', targets.fiberG]
    ];

    function evaluateCombination() {
      const repeatCount = combination.reduce((count, candidate) =>
        count + (usedMealsBySlot[candidate.slot].has(candidate.adapted.name) ? 1 : 0), 0);
      const sourceCalories = combination.reduce((total, candidate) =>
        total + caloriesFromMacros({
          protein: candidate.adapted.p,
          carbs: candidate.adapted.c,
          fat: candidate.adapted.f
        }), 0);
      if (sourceCalories <= 0) return;

      const multiplier = targets.calories / sourceCalories;
      const totals = Object.fromEntries(metricTargets.map(([key]) => [key, 0]));
      let roundedCalories = 0;

      combination.forEach((candidate) => {
        const adapted = candidate.adapted;
        const mealTotals = {
          protein: Math.round(adapted.p * multiplier),
          carbs: Math.round(adapted.c * multiplier),
          fat: Math.round(adapted.f * multiplier),
          fiber: Math.round(7 * multiplier)
        };
        Object.keys(mealTotals).forEach((key) => {
          totals[key] += mealTotals[key];
        });
        roundedCalories += (mealTotals.protein * 4)
          + (mealTotals.carbs * 4)
          + (mealTotals.fat * 9);
      });

      const carbAdjustment = Math.round((targets.calories - roundedCalories) / 4);
      totals.carbs += carbAdjustment;
      const nutrientScore = metricTargets.reduce((sum, [key, target]) => {
        const relativeError = (totals[key] - target) / Math.max(target, 1);
        return sum + (relativeError * relativeError);
      }, 0);
      const score = nutrientScore + (repeatCount * 0.01);

      if (score < bestScore) {
        bestScore = score;
        bestCombination = combination.slice();
      }
    }

    function visitPool(poolIndex) {
      if (poolIndex === candidatePools.length) {
        evaluateCombination();
        return;
      }
      candidatePools[poolIndex].forEach((candidate) => {
        combination.push(candidate);
        visitPool(poolIndex + 1);
        combination.pop();
      });
    }

    if (!candidatePools.length || candidatePools.some((pool) => !pool.length)) {
      throw new Error('No meal combination is available for the selected preferences.');
    }
    visitPool(0);
    if (!bestCombination) {
      throw new Error('Meals could not be matched to the nutrition targets.');
    }
    return bestCombination;
  }

  function getMealPlanTotals(meals) {
    return meals.reduce((totals, meal) => {
      totals.calories += Number(meal.calories) || 0;
      totals.protein += Number(meal.protein) || 0;
      totals.carbs += Number(meal.carbs) || 0;
      totals.fat += Number(meal.fat) || 0;
      totals.fiber += Number(meal.fiber) || 0;
      return totals;
    }, { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 });
  }

  function alignPlanCaloriesToTarget(weekPlan, targetCalories) {
    const target = Number(targetCalories);
    if (!Number.isFinite(target) || target <= 0) {
      throw new Error('A positive daily calorie target is required to align a meal plan.');
    }

    let changed = false;
    Object.values(weekPlan || {}).forEach((meals) => {
      if (!Array.isArray(meals) || !meals.length) return;
      const customMeals = meals.filter((meal) => meal.mealId === 'custom');
      const plannedMeals = meals.filter((meal) => meal.mealId !== 'custom');
      const customCalories = customMeals.reduce((total, meal) => total + Number(meal.calories || 0), 0);
      const plannedTarget = target - customCalories;
      if (!plannedMeals.length || plannedTarget <= 0) return;

      const dayCalories = meals.reduce((total, meal) => total + Number(meal.calories || 0), 0);
      if (Math.abs(dayCalories - target) <= 2) return;

      scaleMealsToTarget(plannedMeals, plannedTarget);
      changed = true;
    });
    return changed;
  }

  const DEFAULT_WEEKLY_SERIES = [
    { day: 'Mon', target: 2150, actual: 2090, protein: 158, carbs: 210, fat: 68, stability: 88 },
    { day: 'Tue', target: 2280, actual: 2240, protein: 165, carbs: 235, fat: 70, stability: 91 },
    { day: 'Wed', target: 2050, actual: 2010, protein: 154, carbs: 192, fat: 69, stability: 93 },
    { day: 'Thu', target: 2320, actual: 2295, protein: 170, carbs: 242, fat: 71, stability: 90 },
    { day: 'Fri', target: 2150, actual: 2190, protein: 156, carbs: 224, fat: 73, stability: 86 },
    { day: 'Sat', target: 2240, actual: 2180, protein: 162, carbs: 218, fat: 72, stability: 92 },
    { day: 'Sun', target: 2100, actual: 2065, protein: 160, carbs: 198, fat: 69, stability: 95 }
  ];

  const MICRONUTRIENTS = [
    { name: 'Omega-3 (EPA/DHA)', value: 94, unit: '2.1g / 2.2g', color: '#10b981' },
    { name: 'Dietary Fiber', value: 89, unit: '31g / 35g', color: '#38bdf8' },
    { name: 'Magnesium', value: 84, unit: '352mg / 420mg', color: '#f59e0b' },
    { name: 'Vitamin D', value: 78, unit: '15.6mcg / 20mcg', color: '#a78bfa' },
    { name: 'Iron', value: 92, unit: '16.5mg / 18mg', color: '#f43f5e' },
    { name: 'Potassium', value: 81, unit: '3,800mg / 4,700mg', color: '#34d399' }
  ];

  function calculateBMR_TDEE(params) {
    const weight = Number(params.weightKg) || 72;
    const height = Number(params.heightCm) || 174;
    const age = Number(params.age) || 29;
    const sex = params.sex || 'female';
    const activity = Number(params.activityFactor) || 1.55;
    const goal = params.goal || 'balance';

    const base = 10 * weight + 6.25 * height - 5 * age + (sex === 'male' ? 5 : -161);
    const tdee = Math.round(base * activity);

    let delta = 0;
    if (goal === 'cut') delta = -380;
    if (goal === 'hypertrophy') delta = 300;
    const targetCalories = Math.max(1350, tdee + delta);

    const preset = GOAL_PRESETS[goal] || GOAL_PRESETS.balance;
    const proteinG = Math.round((targetCalories * (preset.proteinPct / 100)) / 4);
    const carbsG = Math.round((targetCalories * (preset.carbsPct / 100)) / 4);
    const fatG = Math.round((targetCalories * (preset.fatPct / 100)) / 9);

    return {
      bmr: Math.round(base),
      tdee,
      targetCalories,
      proteinG,
      carbsG,
      fatG,
      fiberG: preset.fiberG
    };
  }

  function filterMeals(slot, dietStyle, excludedAllergens, cuisineKey) {
    const dietTypes = Array.isArray(dietStyle) ? dietStyle : [dietStyle];
    const dietType = dietTypes.find((type) => DIET_TYPES[type]) || 'vegetarian';
    const selectedCuisine = REGIONAL_CUISINES[cuisineKey] ? cuisineKey : 'north_indian';
    const sourceSlots = slot === 'Snack' ? ['Mid-morning', 'Evening'] : [slot];
    const excluded = new Set(excludedAllergens || []);
    const candidates = [];

    sourceSlots.forEach((sourceSlot) => {
      const pool = (REGIONAL_TEMPLATES[selectedCuisine] || REGIONAL_TEMPLATES.north_indian)[sourceSlot] || [];
      pool.forEach((base, index) => {
        const adapted = adaptMealNameAndMacros(base, {
          dietType,
          healthConditions: [],
          excludedAllergens: Array.from(excluded)
        });
        if (hasExcludedAllergen(adapted.name, excluded)) return;
        if (dietType === 'vegan' && containsNonVeganIngredient(adapted.name)) return;
        candidates.push({
          id: `${selectedCuisine}-${sourceSlot.toLowerCase()}-${index}`,
          slot: sourceSlot,
          name: adapted.name,
          image: adapted.img,
          calories: adapted.cal,
          protein: adapted.p,
          carbs: adapted.c,
          fat: adapted.f,
          fiber: 7,
          prepMins: sourceSlot === 'Mid-morning' || sourceSlot === 'Evening' ? 5 : 20,
          ingredients: getIndianMealIngredients(adapted.name)
        });
      });
    });
    return candidates;
  }

  function hasExcludedAllergen(name, excluded) {
    const rules = {
      nuts: /\b(almond|walnut|pistachio|cashew)\w*/i,
      fish: /\b(fish|rohu|molee)\b/i
    };
    if (excluded.has('dairy') && containsDairyIngredient(name)) return true;
    return Array.from(excluded).some((allergen) => rules[allergen] && rules[allergen].test(name));
  }

  function buildAdaptivePlan(prefs) {
    if (prefs.state || prefs.regionalCuisine || prefs.preferredCuisines) {
      return predictDietFromProfile(prefs).weekPlan;
    }
    const slots = Number(prefs.mealsPerDay) === 3
      ? ['Breakfast', 'Lunch', 'Dinner']
      : ['Breakfast', 'Lunch', 'Snack', 'Dinner'];

    const targetCal = Number(prefs.targetCalories) || 2150;
    const weekPlan = {};

    DAYS.forEach((day, dayIdx) => {
      const dayMeals = slots.map((slot, slotIdx) => {
        const dietTypes = Array.isArray(prefs.dietTypes) && prefs.dietTypes.length
          ? prefs.dietTypes
          : prefs.dietStyle;
        const pool = filterMeals(
          slot,
          dietTypes,
          prefs.excludedAllergens,
          prefs.regionalCuisine || getRegionalCuisineForState(prefs.state)
        );
        const picked = pool[(dayIdx + slotIdx) % pool.length];
        return {
          uid: `${day}-${slot}-${picked.id}`,
          mealId: picked.id,
          slot: picked.slot,
          name: picked.name,
          image: picked.image,
          calories: picked.calories,
          protein: picked.protein,
          carbs: picked.carbs,
          fat: picked.fat,
          fiber: picked.fiber,
          prepMins: picked.prepMins,
          eaten: dayIdx === 0 && slotIdx < 2 // Mark first 2 meals eaten on Mon for realistic live progress
        };
      });

      // Gentle adaptive scaling factor so day sum tracks targetCal realistically
      scaleMealsToTarget(dayMeals, targetCal);

      weekPlan[day] = dayMeals;
    });

    return weekPlan;
  }

  const INDIAN_MEAL_INGREDIENT_RULES = [
    { pattern: /\b(po?ha|flattened rice|chire|muri|jhal muri)\b/i, name: 'Poha / flattened rice', aisle: 'Rice, Atta & Millets' },
    { pattern: /\b(idli|dosa|uttapam|pesarattu|appam|adai|idiappam)\b/i, name: 'Idli / dosa batter or rice and urad dal', aisle: 'Rice, Atta & Millets' },
    { pattern: /\b(roti|rotis|paratha|thepla|bhakri|litti|khakhra|naan|thalipeeth|rotla|paniya)\b/i, name: 'Atta or regional millet flour', aisle: 'Rice, Atta & Millets' },
    { pattern: /\b(besan|dhokla|handvo|chilla|chillas|pitla|zunka)\b/i, name: 'Besan (gram flour)', aisle: 'Dal & Pulses' },
    { pattern: /\b(rice|bhat|pongal|khichdi|pulao|bisi bele)\b/i, name: 'Regional rice or millet', aisle: 'Rice, Atta & Millets' },
    { pattern: /\b(dal|moong|masoor|toor|urad|chana|chole|rajma|sambar|rasam|sundal|usal|matki|sattu|sprouts|chickpea|misal|ghugni|dalma|soybean|black gram)\b/i, name: 'Regional dal, beans or pulses', aisle: 'Dal & Pulses' },
    { pattern: /\b(cur?d|raita|chaas|buttermilk|paneer|yogurt|kadhi)\b/i, name: 'Curd, paneer or regional dairy', aisle: 'Dairy & Eggs' },
    { pattern: /\b(egg|omelette)\b/i, name: 'Eggs', aisle: 'Dairy & Eggs' },
    { pattern: /\b(chicken|fish|rohu)\b/i, name: 'Chicken or regional fish', aisle: 'Meat & Fish' },
    { pattern: /\b(tofu|soya|soy)\b/i, name: 'Tofu or soya chunks', aisle: 'Protein Foods' },
    { pattern: /\b(coconut|curry-leaf|curry leaf|tamarind|mustard|chutney|masala|sambar|kokum|sesame|black sesame|bamboo shoot)\b/i, name: 'Coconut, tamarind, curry leaves and masala', aisle: 'Masala, Oils & Pantry' },
    { pattern: /\b(guava|apple|papaya|pomegranate|banana|citrus|fruit|berries)\b/i, name: 'Seasonal fruit', aisle: 'Fresh Produce' },
    { pattern: /\b(vegetable|sabzi|greens|gobi|bhindi|lauki|baingan|tomato|cucumber|salad|poriyal|thoran)\b/i, name: 'Seasonal vegetables, tomato and coriander', aisle: 'Fresh Produce' },
    { pattern: /\b(peanut|almond|walnut|pistachio|seed|makhana|fox nuts)\b/i, name: 'Peanuts, nuts or seeds', aisle: 'Masala, Oils & Pantry' }
  ];

  function getIndianMealIngredients(name) {
    const hasPlantYogurt = /\b(soy|coconut-soy) yogurt\b/i.test(name);
    const matched = INDIAN_MEAL_INGREDIENT_RULES
      .filter((rule) => rule.pattern.test(name))
      .filter((rule) => !(hasPlantYogurt && rule.aisle === 'Dairy & Eggs'))
      .map((rule) => ({ name: rule.name, aisle: rule.aisle }));
    if (hasPlantYogurt) {
      matched.push({ name: 'Plant-based yogurt', aisle: 'Protein Foods' });
    }
    if (!matched.some((item) => item.aisle === 'Fresh Produce')) {
      matched.push({ name: 'Seasonal vegetables and fresh coriander', aisle: 'Fresh Produce' });
    }
    if (!matched.some((item) => item.aisle === 'Masala, Oils & Pantry')) {
      matched.push({ name: 'Turmeric, cumin, coriander and cooking oil', aisle: 'Masala, Oils & Pantry' });
    }
    return Array.from(new Map(matched.map((item) => [`${item.aisle}::${item.name}`, item])).values());
  }

  function normalizeGroceryAisle(aisle) {
    const legacy = {
      Produce: 'Fresh Produce',
      Proteins: 'Protein Foods',
      'Dairy & Alternatives': 'Dairy & Eggs',
      'Pantry & Grains': 'Masala, Oils & Pantry'
    };
    return legacy[aisle] || (GROCERY_AISLES.includes(aisle) ? aisle : 'Masala, Oils & Pantry');
  }

  function groceryAisleForStaple(name) {
    if (/\b(rice|atta|flour|poha|millet|bajra|jowar|ragi)\b/i.test(name)) return 'Rice, Atta & Millets';
    if (/\b(dal|bean|chana|rajma|sattu|matki|moong|masoor|urad|gram)\b/i.test(name)) return 'Dal & Pulses';
    if (/\b(leafy|greens|vegetable|coconut)\b/i.test(name)) return 'Fresh Produce';
    return 'Masala, Oils & Pantry';
  }

  function generateGroceriesFromPlan(weekPlan, profile) {
    const map = new Map();
    const addIngredient = (ing) => {
      const aisle = normalizeGroceryAisle(ing.aisle);
      const key = `${aisle}::${ing.name}`;
      if (!map.has(key)) {
        map.set(key, {
          id: 'g-' + Math.random().toString(36).slice(2, 9),
          name: ing.name,
          aisle,
          count: 1,
          checked: false
        });
      } else {
        map.get(key).count += 1;
      }
    };

    Object.values(weekPlan || {}).forEach((dayMeals) => {
      dayMeals.forEach((entry) => {
        const ingredients = entry.ingredients && entry.ingredients.length
          ? entry.ingredients
          : getIndianMealIngredients(entry.name);
        ingredients.forEach(addIngredient);
      });
    });

    const selectedState = getIndianState(profile && profile.state);
    const regionalStaples = STATE_GROCERY_STAPLES[selectedState.value]
      || REGIONAL_GROCERY_STAPLES[selectedState.cuisine];
    regionalStaples.forEach((name) => {
      addIngredient({ name, aisle: groceryAisleForStaple(name) });
    });
    return Array.from(map.values());
  }

  /* --------------------------------------------------------------------------
     DIALFIT / BUILD MY PLATE — REGIONAL & CONDITION-AWARE PREDICTION ENGINE
     -------------------------------------------------------------------------- */
  const REGIONAL_CUISINES = {
    north_indian: { label: 'North Indian', desc: 'Roti, dal, paneer, sabzi' },
    south_indian: { label: 'South Indian', desc: 'Idli, dosa, sambar, rice' },
    east_indian: { label: 'East Indian', desc: 'Rice, dal, mustard and seasonal produce' },
    west_indian: { label: 'West Indian', desc: 'Thepla, dhokla, poha and millet bhakri' },
    central_indian: { label: 'Central Indian', desc: 'Poha, dal bafla, millet and local greens' },
    northeast_indian: { label: 'Northeast Indian', desc: 'Rice, leafy greens, lentils and regional herbs' }
  };

  const DIET_TYPES = {
    vegetarian: { label: 'Vegetarian', desc: 'Plant-forward + dairy' },
    eggetarian: { label: 'Eggetarian', desc: 'Vegetarian + eggs' },
    non_veg: { label: 'Non-Veg', desc: 'Includes poultry, fish, meat' },
    vegan: { label: 'Vegan', desc: 'No animal products' }
  };

  const HEALTH_CONDITIONS = {
    none: { label: 'None', desc: 'No specific conditions' },
    diabetes: { label: 'Diabetes', desc: 'Low GI foods, sugar swaps' },
    pcod: { label: 'PCOD / PCOS', desc: 'Anti-inflammatory focus' },
    thyroid: { label: 'Thyroid', desc: 'Iodine & selenium foods' },
    hypertension: { label: 'Hypertension', desc: 'Low sodium, no pickle' },
    cholesterol: { label: 'High Cholesterol', desc: 'Reduced saturated fat' },
    lactose: { label: 'Lactose Intolerant', desc: 'Dairy swapped to plant-based' },
    gluten: { label: 'Gluten Intolerant', desc: 'Wheat swapped to millets/rice' }
  };

  const PACES = {
    easy: { label: 'Easy', delta: 250, rate: '~0.25 kg/week', tag: 'RECOMMENDED', desc: '250 kcal deficit/surplus · Most sustainable' },
    hard: { label: 'Hard', delta: 400, rate: '~0.35 kg/week', tag: 'BALANCED', desc: '400 kcal deficit/surplus · Needs discipline' },
    extreme: { label: 'Extreme', delta: 600, rate: '~0.5 kg/week', tag: 'SPRINT', desc: '600 kcal deficit/surplus · Short phases only' }
  };

  const REGIONAL_TEMPLATES = {
    north_indian: {
      Breakfast: [
        { name: '2 Besan Chillas with Mint Chutney & Curd', cal: 280, p: 14, c: 32, f: 9, img: 'assets/breakfast-berry-bowl.jpg' },
        { name: 'Bajra Methi Roti with Sattu Chutney', cal: 305, p: 14, c: 42, f: 9, img: 'assets/dinner-harvest-plate.jpg' },
        { name: '1 Bowl Vegetable Poha with Peanuts & Lemon', cal: 295, p: 9, c: 46, f: 8, img: 'assets/snack-matcha-citrus.jpg' },
        { name: '2 Moong Dal Chillas stuffed with Paneer', cal: 330, p: 20, c: 34, f: 11, img: 'assets/dinner-harvest-plate.jpg' },
        { name: 'Oats & Chia Masala Porridge with Almonds', cal: 310, p: 13, c: 42, f: 10, img: 'assets/breakfast-berry-bowl.jpg' },
        { name: '2 Stuffed Methi Parathas (Low Oil) + Curd', cal: 340, p: 12, c: 46, f: 11, img: 'assets/dinner-harvest-plate.jpg' },
        { name: 'Daliya Vegetable Khichdi + Roasted Flax', cal: 290, p: 11, c: 44, f: 7, img: 'assets/breakfast-berry-bowl.jpg' },
        { name: 'Paneer Bhurji & 1 Multigrain Toast', cal: 350, p: 22, c: 24, f: 17, img: 'assets/dinner-harvest-plate.jpg' }
      ],
      'Mid-morning': [
        { name: '1 Fresh Guava + 6 Soaked Almonds', cal: 115, p: 4, c: 16, f: 5, img: 'assets/snack-matcha-citrus.jpg' },
        { name: 'Sattu Nimbu Pani with Roasted Chana', cal: 163, p: 9, c: 25, f: 3, img: 'assets/snack-matcha-citrus.jpg' },
        { name: '1 Medium Apple + Pumpkin Seeds (1 tbsp)', cal: 130, p: 4, c: 21, f: 4, img: 'assets/breakfast-berry-bowl.jpg' },
        { name: 'Pomegranate Bowl + Chia Infusion', cal: 120, p: 3, c: 22, f: 3, img: 'assets/snack-matcha-citrus.jpg' },
        { name: 'Buttermilk (Chaas) + 10 Roasted Walnuts', cal: 140, p: 5, c: 7, f: 10, img: 'assets/breakfast-berry-bowl.jpg' },
        { name: 'Citrus Papaya Cubes + Sunflower Seeds', cal: 110, p: 3, c: 18, f: 4, img: 'assets/snack-matcha-citrus.jpg' },
        { name: 'Coconut Water + 100g Berries', cal: 105, p: 2, c: 22, f: 1, img: 'assets/breakfast-berry-bowl.jpg' },
        { name: 'Sprouted Moong Chaat with Lemon & Cucumber', cal: 135, p: 9, c: 20, f: 2, img: 'assets/snack-matcha-citrus.jpg' }
      ],
      Lunch: [
        { name: '2 Rotis, 1 Katori Masoor Dal, Lauki Sabzi & Salad', cal: 490, p: 20, c: 72, f: 11, img: 'assets/dinner-harvest-plate.jpg' },
        { name: 'Makki di Roti, Sarson Saag & Masoor Dal', cal: 503, p: 22, c: 70, f: 15, img: 'assets/dinner-harvest-plate.jpg' },
        { name: '2 Rotis, 1 Katori Rajma, Bhindi Masala & Salad', cal: 540, p: 21, c: 78, f: 13, img: 'assets/dinner-harvest-plate.jpg' },
        { name: 'Brown Rice, Kadhi Pakora (Baked) & Jeera Aloo', cal: 510, p: 17, c: 74, f: 14, img: 'assets/hero-salmon-bowl.jpg' },
        { name: '2 Rotis, Chole Masala, Kachumber Salad & Curd', cal: 550, p: 22, c: 76, f: 14, img: 'assets/dinner-harvest-plate.jpg' },
        { name: 'Foxtail Millet Khichdi with Moong Dal & Roasted Gobi', cal: 480, p: 20, c: 68, f: 12, img: 'assets/hero-salmon-bowl.jpg' },
        { name: '2 Rotis, Dal Tadka, Baingan Bharta & Cucumber Raita', cal: 500, p: 19, c: 70, f: 13, img: 'assets/dinner-harvest-plate.jpg' },
        { name: '2 Rotis, Soy/Paneer Tikka Masala & Green Salad', cal: 560, p: 30, c: 60, f: 18, img: 'assets/dinner-harvest-plate.jpg' }
      ],
      Evening: [
        { name: 'Masala Chai (No Sugar) + 30g Roasted Chana', cal: 160, p: 8, c: 22, f: 4, img: 'assets/snack-matcha-citrus.jpg' },
        { name: 'Roasted Makhana with Jeera & Lime', cal: 148, p: 5, c: 23, f: 4, img: 'assets/breakfast-berry-bowl.jpg' },
        { name: 'Green Tea + 1 Bowl Sprouts & Pomegranate Salad', cal: 175, p: 11, c: 24, f: 3, img: 'assets/snack-matcha-citrus.jpg' },
        { name: 'Roasted Makhana (Fox Nuts) with Turmeric & Tea', cal: 150, p: 5, c: 23, f: 4, img: 'assets/breakfast-berry-bowl.jpg' },
        { name: 'Black Coffee / Chai + 1 Boiled Egg or 40g Paneer', cal: 145, p: 11, c: 4, f: 9, img: 'assets/snack-matcha-citrus.jpg' },
        { name: 'Peanut & Cucumber Sundal + Herbal Tea', cal: 180, p: 9, c: 16, f: 9, img: 'assets/snack-matcha-citrus.jpg' },
        { name: 'Steamed Sweet Corn Chaat + Mint Tea', cal: 165, p: 5, c: 30, f: 3, img: 'assets/breakfast-berry-bowl.jpg' },
        { name: 'Hung Curd Dip with Carrot & Celery Sticks', cal: 140, p: 10, c: 11, f: 6, img: 'assets/breakfast-berry-bowl.jpg' }
      ],
      Dinner: [
        { name: '1 Katori Moong Dal, Mixed Veg Sabzi & 100g Curd', cal: 390, p: 19, c: 48, f: 11, img: 'assets/dinner-harvest-plate.jpg' },
        { name: 'Kashmiri Rajma with Brown Rice & Saag', cal: 450, p: 22, c: 68, f: 10, img: 'assets/hero-salmon-bowl.jpg' },
        { name: '2 Rotis, 1 Katori Palak Paneer & Stir-Fry Greens', cal: 495, p: 24, c: 52, f: 19, img: 'assets/dinner-harvest-plate.jpg' },
        { name: 'Grilled Tandoori Paneer / Chicken + Mint Salad', cal: 460, p: 34, c: 24, f: 22, img: 'assets/dinner-harvest-plate.jpg' },
        { name: '1 Roti, Soya Keema Matar & Tomato-Onion Salad', cal: 430, p: 28, c: 46, f: 12, img: 'assets/hero-salmon-bowl.jpg' },
        { name: 'Clear Vegetable Soup + 150g Stir-Fried Tofu/Chicken', cal: 410, p: 30, c: 28, f: 16, img: 'assets/dinner-harvest-plate.jpg' },
        { name: '2 Bajra/Wheat Rotis, Bhindi Do Pyaza & Dal Fry', cal: 450, p: 18, c: 62, f: 13, img: 'assets/dinner-harvest-plate.jpg' },
        { name: 'Light Vegetable Daliya & Roasted Paneer Cubes', cal: 420, p: 22, c: 48, f: 14, img: 'assets/hero-salmon-bowl.jpg' }
      ]
    },
    south_indian: {
      Breakfast: [
        { name: '3 Steamed Idlis with Vegetable Sambar & Coconut Chutney', cal: 310, p: 12, c: 52, f: 6, img: 'assets/breakfast-berry-bowl.jpg' },
        { name: 'Ragi Adai with Tomato Chutney', cal: 337, p: 16, c: 48, f: 9, img: 'assets/dinner-harvest-plate.jpg' },
        { name: '2 Pesarattu (Green Moong Dosa) with Ginger Chutney', cal: 330, p: 16, c: 46, f: 8, img: 'assets/snack-matcha-citrus.jpg' },
        { name: '1 Bowl Vegetable Ragi/Oats Upma + Curd', cal: 295, p: 11, c: 44, f: 8, img: 'assets/breakfast-berry-bowl.jpg' },
        { name: '2 Ragi Dosas with Sambar & Peanut Chutney', cal: 340, p: 13, c: 48, f: 10, img: 'assets/dinner-harvest-plate.jpg' },
        { name: 'Pongal (Foxtail Millet) with Pepper & Moong Dal', cal: 350, p: 14, c: 50, f: 10, img: 'assets/breakfast-berry-bowl.jpg' },
        { name: '2 Appams with Vegetable/Egg Stew', cal: 325, p: 12, c: 46, f: 9, img: 'assets/snack-matcha-citrus.jpg' },
        { name: '3 Uttapams (Onion-Tomato) with Drumstick Sambar', cal: 335, p: 13, c: 52, f: 8, img: 'assets/dinner-harvest-plate.jpg' }
      ],
      'Mid-morning': [
        { name: 'Tender Coconut Water + 1 Guava', cal: 110, p: 3, c: 24, f: 1, img: 'assets/snack-matcha-citrus.jpg' },
        {
          name: 'Spiced Buttermilk (Neer Mor) + 6 Almonds',
          cal: 115,
          p: 5,
          c: 6,
          f: 8,
          img: 'assets/breakfast-berry-bowl.jpg',
          veganAlternative: {
            name: 'Mint-Curry Leaf Lemon Cooler + 6 Almonds',
            cal: 68,
            p: 2,
            c: 6,
            f: 4
          }
        },
        { name: 'Sundal with Curry Leaves, Coconut & Lime', cal: 155, p: 10, c: 22, f: 3, img: 'assets/snack-matcha-citrus.jpg' },
        { name: 'Pomegranate & Curry-Leaf Chia Cooler', cal: 125, p: 3, c: 22, f: 3, img: 'assets/snack-matcha-citrus.jpg' },
        { name: '1 Banana + 5 Walnuts', cal: 145, p: 3, c: 24, f: 5, img: 'assets/breakfast-berry-bowl.jpg' },
        { name: 'Papaya Bowl with Lime & Roasted Seeds', cal: 110, p: 3, c: 19, f: 3, img: 'assets/snack-matcha-citrus.jpg' },
        { name: 'Steamed Black Chana Sundal (1/2 cup)', cal: 135, p: 8, c: 20, f: 2, img: 'assets/dinner-harvest-plate.jpg' },
        { name: '1 Apple + Roasted Flaxseed Spoon', cal: 120, p: 3, c: 21, f: 3, img: 'assets/breakfast-berry-bowl.jpg' }
      ],
      Lunch: [
        { name: 'Hand-Pounded Rice, Drumstick Sambar, Cabbage Poriyal & Curd', cal: 510, p: 18, c: 78, f: 12, img: 'assets/hero-salmon-bowl.jpg' },
        { name: 'Kerala Matta Rice, Cherupayar Curry & Cabbage Thoran', cal: 481, p: 19, c: 72, f: 13, img: 'assets/hero-salmon-bowl.jpg' },
        { name: 'Curd Rice with Pomegranate + Beans Thoran', cal: 480, p: 16, c: 70, f: 14, img: 'assets/breakfast-berry-bowl.jpg' },
        { name: 'Millet Bisi Bele Bath + Cucumber Kosambari', cal: 520, p: 19, c: 74, f: 14, img: 'assets/dinner-harvest-plate.jpg' },
        { name: 'Brown Rice, Tomato Rasam, Pepper Paneer/Chicken & Salad', cal: 540, p: 28, c: 64, f: 16, img: 'assets/hero-salmon-bowl.jpg' },
        { name: '2 Ragi Mudde / Rice + Avial & Mor Kuzhambu', cal: 495, p: 17, c: 72, f: 14, img: 'assets/dinner-harvest-plate.jpg' },
        { name: 'Lemon Millet Rice + Chana Dal Sundal & Greens', cal: 505, p: 18, c: 74, f: 14, img: 'assets/hero-salmon-bowl.jpg' },
        { name: 'Red Rice, Fish/Tofu Molee & Snake Gourd Kootu', cal: 530, p: 29, c: 62, f: 17, img: 'assets/hero-salmon-bowl.jpg' }
      ],
      Evening: [
        { name: 'Filter Coffee (No Sugar) + Boiled Peanut Sundal', cal: 165, p: 8, c: 14, f: 9, img: 'assets/snack-matcha-citrus.jpg' },
        { name: 'Savory Kozhukattai with Coconut Chutney', cal: 159, p: 5, c: 28, f: 3, img: 'assets/breakfast-berry-bowl.jpg' },
        { name: 'Roasted Chana + Ginger Tulsi Tea', cal: 150, p: 8, c: 21, f: 3, img: 'assets/snack-matcha-citrus.jpg' },
        { name: '2 Steamed Kozhukattai (Savory) + Tea', cal: 160, p: 5, c: 28, f: 3, img: 'assets/breakfast-berry-bowl.jpg' },
        { name: 'Green Moong Sundal + Black Coffee', cal: 155, p: 10, c: 22, f: 2, img: 'assets/snack-matcha-citrus.jpg' },
        { name: '1 Ragi Malt Cup + 6 Roasted Almonds', cal: 170, p: 6, c: 24, f: 6, img: 'assets/breakfast-berry-bowl.jpg' },
        { name: 'Baked Banana Chips (25g) + Spiced Chaas', cal: 155, p: 4, c: 22, f: 6, img: 'assets/snack-matcha-citrus.jpg' },
        { name: 'Sprouted Horse Gram Salad + Herbal Tea', cal: 145, p: 10, c: 20, f: 2, img: 'assets/snack-matcha-citrus.jpg' }
      ],
      Dinner: [
        { name: '2 Adai Dosas (Lentil Crepes) + Avial', cal: 440, p: 22, c: 58, f: 12, img: 'assets/dinner-harvest-plate.jpg' },
        { name: 'Ragi Mudde with Bassaru & Palya', cal: 444, p: 20, c: 64, f: 12, img: 'assets/dinner-harvest-plate.jpg' },
        { name: '2 Oats Idlis + Tomato-Onion Chutney & Sambar', cal: 390, p: 16, c: 58, f: 9, img: 'assets/breakfast-berry-bowl.jpg' },
        { name: 'Pepper Grilled Chicken/Paneer + Vegetable Rasam', cal: 450, p: 32, c: 30, f: 18, img: 'assets/dinner-harvest-plate.jpg' },
        { name: '2 Wheat Parottas (No Maida) + Korma & Salad', cal: 460, p: 17, c: 62, f: 15, img: 'assets/dinner-harvest-plate.jpg' },
        { name: 'Broken Wheat Upma + 100g Curd & Beans Poriyal', cal: 410, p: 16, c: 58, f: 11, img: 'assets/hero-salmon-bowl.jpg' },
        { name: '2 Ragi Idiappams + Coconut Milk Veg/Egg Stew', cal: 430, p: 18, c: 56, f: 14, img: 'assets/dinner-harvest-plate.jpg' },
        { name: 'Light Sambar Bowl + 120g Grilled Fish/Tofu', cal: 420, p: 30, c: 34, f: 16, img: 'assets/hero-salmon-bowl.jpg' }
      ]
    },
    east_indian: {
      Breakfast: [
        { name: 'Chire (Flattened Rice) Pulao with Peanuts & Veg', cal: 320, p: 10, c: 50, f: 9, img: 'assets/breakfast-berry-bowl.jpg' },
        { name: 'Chirer Pulao with Peas & Roasted Peanuts', cal: 330, p: 10, c: 50, f: 10, img: 'assets/breakfast-berry-bowl.jpg' },
        { name: '2 Dal-Stuffed Chillas + Tomato Chutney', cal: 300, p: 15, c: 38, f: 8, img: 'assets/dinner-harvest-plate.jpg' },
        { name: 'Sattu Paratha (1) + Low-Fat Curd', cal: 340, p: 16, c: 44, f: 10, img: 'assets/dinner-harvest-plate.jpg' },
        { name: 'Oats & Muri (Puffed Rice) Savoury Bowl + Boiled Egg/Tofu', cal: 310, p: 16, c: 40, f: 9, img: 'assets/breakfast-berry-bowl.jpg' }
      ],
      'Mid-morning': [
        { name: '1 Guava + 6 Almonds', cal: 115, p: 4, c: 16, f: 5, img: 'assets/snack-matcha-citrus.jpg' },
        { name: 'Sattu Lemon Cooler with Cucumber', cal: 126, p: 9, c: 18, f: 2, img: 'assets/snack-matcha-citrus.jpg' },
        { name: 'Sattu Lemon Cooler (Unsweetened)', cal: 130, p: 9, c: 18, f: 2, img: 'assets/snack-matcha-citrus.jpg' }
      ],
      Lunch: [
        { name: 'Steamed Rice, Mustard Rohu/Paneer Curry & Shukto', cal: 530, p: 30, c: 64, f: 16, img: 'assets/hero-salmon-bowl.jpg' },
        { name: 'Pakhala Bhata, Dalma & Saag Bhaja', cal: 442, p: 18, c: 70, f: 10, img: 'assets/hero-salmon-bowl.jpg' },
        { name: 'Rice, Masoor Dal, Begun Bhaja (Air-Fried) & Salad', cal: 495, p: 18, c: 76, f: 12, img: 'assets/dinner-harvest-plate.jpg' },
        { name: 'Brown Rice, Moong Dal, Potol Posto & Cucumber Salad', cal: 520, p: 19, c: 72, f: 15, img: 'assets/hero-salmon-bowl.jpg' }
      ],
      Evening: [
        { name: 'Jhal Muri (Light Mustard Oil) + Black Tea', cal: 160, p: 6, c: 26, f: 4, img: 'assets/snack-matcha-citrus.jpg' },
        { name: 'Muri Ghugni with Cucumber & Lime', cal: 193, p: 9, c: 28, f: 5, img: 'assets/snack-matcha-citrus.jpg' },
        { name: 'Roasted Chana & Sprouts + Darjeeling Tea', cal: 155, p: 9, c: 22, f: 3, img: 'assets/snack-matcha-citrus.jpg' }
      ],
      Dinner: [
        { name: '2 Rotis, Chhanar Dalna (Cottage Cheese Curry) & Salad', cal: 450, p: 22, c: 54, f: 15, img: 'assets/dinner-harvest-plate.jpg' },
        { name: 'Assamese Khar with Rice & Seasonal Greens', cal: 422, p: 15, c: 68, f: 10, img: 'assets/hero-salmon-bowl.jpg' },
        { name: 'Grilled Mustard Fish / Tofu + Stir-Fried Greens & 1 Roti', cal: 440, p: 32, c: 38, f: 16, img: 'assets/hero-salmon-bowl.jpg' }
      ]
    },
    west_indian: {
      Breakfast: [
        { name: '2 Methi Theplas with Low-Fat Curd', cal: 320, p: 12, c: 44, f: 10, img: 'assets/dinner-harvest-plate.jpg' },
        { name: 'Thalipeeth with Peanut Chutney', cal: 341, p: 14, c: 42, f: 13, img: 'assets/dinner-harvest-plate.jpg' },
        { name: '2 Steamed Khaman Dhokla Plates + Mint Chutney', cal: 290, p: 13, c: 42, f: 7, img: 'assets/snack-matcha-citrus.jpg' },
        { name: 'Kanda Batata Poha (Light) + Roasted Peanuts', cal: 310, p: 9, c: 48, f: 8, img: 'assets/breakfast-berry-bowl.jpg' },
        { name: 'Handvo (Lentil Vegetable Bake) Slice + Chutney', cal: 335, p: 15, c: 42, f: 11, img: 'assets/dinner-harvest-plate.jpg' }
      ],
      'Mid-morning': [
        { name: 'Chaas (Buttermilk) + 1 Apple', cal: 120, p: 4, c: 20, f: 2, img: 'assets/breakfast-berry-bowl.jpg' },
        { name: 'Kokum Cooler with Roasted Chana', cal: 150, p: 8, c: 25, f: 2, img: 'assets/snack-matcha-citrus.jpg' },
        { name: '1 Guava + 5 Walnuts', cal: 130, p: 4, c: 16, f: 6, img: 'assets/snack-matcha-citrus.jpg' }
      ],
      Lunch: [
        { name: '2 Jowar/Wheat Bhakris, Pitla/Dal, Bharli Vangi & Salad', cal: 515, p: 19, c: 74, f: 14, img: 'assets/dinner-harvest-plate.jpg' },
        { name: 'Sprouted Matki Misal with Pav & Kachumber', cal: 502, p: 22, c: 72, f: 14, img: 'assets/dinner-harvest-plate.jpg' },
        { name: 'Moong Dal Khichdi, Gujarati Kadhi & Kachumber', cal: 500, p: 18, c: 74, f: 13, img: 'assets/hero-salmon-bowl.jpg' },
        { name: '2 Rotis, Usal (Sprouted Matki Curry) & Cabbage Sabzi', cal: 525, p: 23, c: 74, f: 12, img: 'assets/dinner-harvest-plate.jpg' }
      ],
      Evening: [
        { name: 'Roasted Khakhra (2) + Masala Chai (No Sugar)', cal: 155, p: 5, c: 24, f: 4, img: 'assets/snack-matcha-citrus.jpg' },
        { name: 'Khandvi with Mint Chutney', cal: 203, p: 10, c: 20, f: 7, img: 'assets/snack-matcha-citrus.jpg' },
        { name: 'Roasted Chana Jor Garam + Green Tea', cal: 150, p: 8, c: 22, f: 3, img: 'assets/snack-matcha-citrus.jpg' }
      ],
      Dinner: [
        { name: '1 Bhakri, Zunka / Paneer Bhurji & Tomato Salad', cal: 430, p: 22, c: 48, f: 15, img: 'assets/dinner-harvest-plate.jpg' },
        { name: 'Gujarati Undhiyu with Bajra Rotla', cal: 472, p: 18, c: 65, f: 16, img: 'assets/dinner-harvest-plate.jpg' },
        { name: 'Vegetable Daliya Khichdi + Roasted Papad & Curd', cal: 410, p: 16, c: 58, f: 11, img: 'assets/hero-salmon-bowl.jpg' }
      ]
    },
    central_indian: {
      Breakfast: [
        { name: 'Indori Poha with Peanuts, Sev and Lemon', cal: 320, p: 9, c: 50, f: 9, img: 'assets/breakfast-berry-bowl.jpg' },
        { name: 'Dal Paniya with Tomato Chutney', cal: 350, p: 17, c: 48, f: 10, img: 'assets/dinner-harvest-plate.jpg' },
        { name: 'Moong Dal Chilla with Coriander Chutney', cal: 310, p: 17, c: 38, f: 8, img: 'assets/snack-matcha-citrus.jpg' },
        { name: 'Jowar Upma with Seasonal Vegetables', cal: 305, p: 11, c: 45, f: 8, img: 'assets/breakfast-berry-bowl.jpg' }
      ],
      'Mid-morning': [
        { name: 'Guava with Roasted Chana', cal: 135, p: 8, c: 20, f: 3, img: 'assets/snack-matcha-citrus.jpg' },
        { name: 'Chana Jor Garam with Nimbu Pani', cal: 160, p: 8, c: 23, f: 4, img: 'assets/snack-matcha-citrus.jpg' },
        { name: 'Chaas with Roasted Peanuts', cal: 145, p: 7, c: 12, f: 8, img: 'assets/breakfast-berry-bowl.jpg' }
      ],
      Lunch: [
        { name: 'Dal Bafla with Curd and Green Chutney', cal: 520, p: 21, c: 75, f: 14, img: 'assets/dinner-harvest-plate.jpg' },
        { name: 'Bafla with Panchmel Dal & Seasonal Saag', cal: 508, p: 23, c: 68, f: 16, img: 'assets/dinner-harvest-plate.jpg' },
        { name: 'Rice, Chana Dal and Seasonal Saag', cal: 500, p: 19, c: 74, f: 12, img: 'assets/hero-salmon-bowl.jpg' },
        { name: 'Bajra Roti, Kadhi and Baingan Bharta', cal: 515, p: 18, c: 72, f: 15, img: 'assets/dinner-harvest-plate.jpg' }
      ],
      Evening: [
        { name: 'Roasted Chana Jor Garam with Nimbu Pani', cal: 155, p: 8, c: 23, f: 4, img: 'assets/snack-matcha-citrus.jpg' },
        { name: 'Bhutte ka Kees with Ginger-Lime', cal: 181, p: 6, c: 28, f: 5, img: 'assets/breakfast-berry-bowl.jpg' },
        { name: 'Bhutte Ka Kees (Light) with Ginger Tea', cal: 170, p: 6, c: 28, f: 5, img: 'assets/breakfast-berry-bowl.jpg' }
      ],
      Dinner: [
        { name: 'Moong Dal Khichdi with Kadhi and Kachumber', cal: 430, p: 18, c: 62, f: 12, img: 'assets/hero-salmon-bowl.jpg' },
        { name: 'Kodo Millet Khichdi with Urad Dal & Greens', cal: 452, p: 20, c: 66, f: 12, img: 'assets/hero-salmon-bowl.jpg' },
        { name: 'Jowar Roti, Masoor Dal and Seasonal Sabzi', cal: 445, p: 20, c: 63, f: 12, img: 'assets/dinner-harvest-plate.jpg' },
        { name: 'Paneer Bhurji or Egg Bhurji with Bajra Roti', cal: 460, p: 27, c: 48, f: 16, img: 'assets/dinner-harvest-plate.jpg' }
      ]
    },
    northeast_indian: {
      Breakfast: [
        { name: 'Red Rice Porridge with Boiled Egg or Tofu', cal: 315, p: 17, c: 42, f: 8, img: 'assets/breakfast-berry-bowl.jpg' },
        { name: 'Assamese Jolpan: Chira, Banana & Black Sesame', cal: 342, p: 9, c: 54, f: 10, img: 'assets/breakfast-berry-bowl.jpg' },
        { name: 'Rice Flour Pitha with Sesame and Jaggery (Light)', cal: 320, p: 8, c: 52, f: 9, img: 'assets/snack-matcha-citrus.jpg' },
        { name: 'Vegetable Rice Upma with Ginger and Local Herbs', cal: 305, p: 10, c: 48, f: 7, img: 'assets/breakfast-berry-bowl.jpg' }
      ],
      'Mid-morning': [
        { name: 'Seasonal Citrus Fruit with Roasted Black Chana', cal: 140, p: 8, c: 22, f: 3, img: 'assets/snack-matcha-citrus.jpg' },
        { name: 'Steamed Sweet Potato with Black Sesame & Lime', cal: 184, p: 4, c: 33, f: 4, img: 'assets/breakfast-berry-bowl.jpg' },
        { name: 'Banana with Roasted Sesame Seeds', cal: 145, p: 4, c: 25, f: 5, img: 'assets/breakfast-berry-bowl.jpg' }
      ],
      Lunch: [
        { name: 'Steamed Rice, Masor Tenga or Tofu and Leafy Greens', cal: 520, p: 29, c: 66, f: 14, img: 'assets/hero-salmon-bowl.jpg' },
        { name: 'Manipuri Eromba with Red Rice & Greens', cal: 409, p: 14, c: 68, f: 9, img: 'assets/hero-salmon-bowl.jpg' },
        { name: 'Rice, Black Gram Dal and Bamboo Shoot Vegetables', cal: 500, p: 20, c: 72, f: 12, img: 'assets/dinner-harvest-plate.jpg' },
        { name: 'Red Rice, Smoked Fish or Soybean and Saag', cal: 530, p: 30, c: 64, f: 15, img: 'assets/hero-salmon-bowl.jpg' }
      ],
      Evening: [
        { name: 'Black Tea with Roasted Chana and Local Citrus', cal: 150, p: 8, c: 22, f: 3, img: 'assets/snack-matcha-citrus.jpg' },
        { name: 'Bamboo Shoot & Black Gram Chaat', cal: 172, p: 10, c: 24, f: 4, img: 'assets/snack-matcha-citrus.jpg' },
        { name: 'Steamed Sweet Potato with Ginger and Lime', cal: 160, p: 3, c: 35, f: 2, img: 'assets/breakfast-berry-bowl.jpg' }
      ],
      Dinner: [
        { name: 'Rice, Masoor Dal and Stir-Fried Seasonal Greens', cal: 430, p: 19, c: 64, f: 10, img: 'assets/dinner-harvest-plate.jpg' },
        { name: 'Naga Soybean & Bamboo Shoot Curry with Red Rice', cal: 469, p: 23, c: 65, f: 13, img: 'assets/hero-salmon-bowl.jpg' },
        { name: 'Rice, Fish or Tofu Curry and Ginger Vegetables', cal: 450, p: 30, c: 50, f: 14, img: 'assets/hero-salmon-bowl.jpg' },
        { name: 'Millet Porridge with Lentils and Local Herbs', cal: 420, p: 18, c: 62, f: 10, img: 'assets/breakfast-berry-bowl.jpg' }
      ]
    },
    diaspora: {
      Breakfast: [
        { name: 'Whipped Greek Yogurt, Berries, Chia & Pistachio Bowl', cal: 360, p: 26, c: 34, f: 12, img: 'assets/breakfast-berry-bowl.jpg' },
        { name: '2 Besan Chillas + Avocado Slices', cal: 340, p: 15, c: 32, f: 16, img: 'assets/snack-matcha-citrus.jpg' }
      ],
      'Mid-morning': [
        { name: 'Matcha Chia Cooler + Blood Orange', cal: 130, p: 4, c: 20, f: 4, img: 'assets/snack-matcha-citrus.jpg' }
      ],
      Lunch: [
        { name: 'Quinoa Rajma / Wild Salmon Harvest Bowl', cal: 560, p: 34, c: 56, f: 20, img: 'assets/hero-salmon-bowl.jpg' },
        { name: 'Herb Chicken / Paneer Tikka & Sweet Potato Plate', cal: 550, p: 38, c: 50, f: 18, img: 'assets/dinner-harvest-plate.jpg' }
      ],
      Evening: [
        { name: 'Masala Chai + Roasted Almonds & Edamame', cal: 170, p: 10, c: 12, f: 9, img: 'assets/snack-matcha-citrus.jpg' }
      ],
      Dinner: [
        { name: 'Turmeric Cauliflower, Broccolini & Dal/Chicken Bowl', cal: 480, p: 32, c: 44, f: 18, img: 'assets/dinner-harvest-plate.jpg' }
      ]
    },
    western: {
      Breakfast: [
        { name: 'Whipped Greek Yogurt, Berry & Pistachio Bowl', cal: 410, p: 30, c: 40, f: 14, img: 'assets/breakfast-berry-bowl.jpg' },
        { name: 'Matcha Spinach & Blood Orange Protein Bowl', cal: 380, p: 26, c: 36, f: 14, img: 'assets/snack-matcha-citrus.jpg' }
      ],
      'Mid-morning': [
        { name: 'Fresh Raspberries & 12 Roasted Almonds', cal: 140, p: 5, c: 12, f: 8, img: 'assets/breakfast-berry-bowl.jpg' }
      ],
      Lunch: [
        { name: 'Seared Wild Salmon, Quinoa & Pomegranate Bowl', cal: 600, p: 42, c: 46, f: 26, img: 'assets/hero-salmon-bowl.jpg' },
        { name: 'Sesame Edamame, Avocado & Crispy Tofu Power Bowl', cal: 540, p: 32, c: 50, f: 22, img: 'assets/hero-salmon-bowl.jpg' }
      ],
      Evening: [
        { name: 'Emerald Matcha Smoothie Cup & Cacao Nibs', cal: 175, p: 12, c: 18, f: 6, img: 'assets/snack-matcha-citrus.jpg' }
      ],
      Dinner: [
        { name: 'Herb-Crusted Chicken / Chickpea & Purple Sweet Potato Plate', cal: 560, p: 42, c: 48, f: 20, img: 'assets/dinner-harvest-plate.jpg' }
      ]
    }
  };

  function adaptMealNameAndMacros(baseMeal, opts) {
    let name = baseMeal.name;
    let { cal, p, c, f } = baseMeal;
    const conds = new Set(opts.healthConditions || []);
    const excludedAllergens = new Set(opts.excludedAllergens || []);

    // Diet type adaptation
    if (opts.dietType === 'vegan') {
      if (baseMeal.veganAlternative) {
        ({
          name,
          cal,
          p,
          c,
          f
        } = baseMeal.veganAlternative);
      } else {
        name = name
          .replace(/\bFish\s*\/\s*Tofu\b|\bFish or Tofu\b/gi, 'Spiced Tofu')
          .replace(/\bCurd\b/gi, 'Soy Yogurt')
          .replace(/\bRaita\b/gi, 'Mint-Cucumber Dip')
          .replace(/\bPaneer\b/gi, 'Firm Tofu')
          .replace(/\bGreek Yogurt\b/gi, 'Coconut-Soy Yogurt')
          .replace(/\bChicken\b|\bFish\b|\bRohu\b|\bWild Salmon\b/gi, 'Spiced Tofu')
          .replace(/\bBoiled Eggs?\b|\bEggs?\b/gi, 'Roasted Chickpeas')
          .replace(/\bChaas\s*\(\s*Buttermilk\s*\)/gi, 'Mint-Curry Leaf Lemon Cooler')
          .replace(/\bButtermilk\s*\(\s*Neer Mor\s*\)/gi, 'Mint-Curry Leaf Lemon Cooler')
          .replace(/\bChaas\b|\bButtermilk\b|\bNeer Mor\b/gi, 'Mint-Curry Leaf Lemon Cooler')
          .replace(/\bChhanar Dalna\s*\(Cottage Cheese Curry\)/gi, 'Bengali Tofu Dalna')
          .replace(/\bCottage Cheese\b/gi, 'Firm Tofu')
          .replace(/\bKadhi\b/gi, 'Lentil-Coconut Curry')
          .replace(/\bTea\b/gi, 'Soy-Milk Tea')
          .replace(/\bChai\b/gi, 'Soy-Milk Chai')
          .replace(/\bFilter Coffee\b/gi, 'Black Filter Coffee');
      }
    } else if (opts.dietType === 'vegetarian') {
      name = name
        .replace(/\bFish\s*\/\s*Tofu\b|\bFish or Tofu\b/gi, 'Grilled Paneer')
        .replace(/\bChicken\b/gi, 'Tandoori Paneer')
        .replace(/\bFish\b|\bRohu\b|\bWild Salmon\b/gi, 'Grilled Paneer')
        .replace(/\bBoiled Egg\b|\bEgg Stew\b|\bEgg Bhurji\b|\bOmelette\b/gi, 'Paneer')
        .replace(/\bEgg\b/gi, 'Paneer')
        .replace(/\bMolee\b/gi, 'Coconut Curry');
    } else if (opts.dietType === 'eggetarian') {
      name = name
        .replace(/\bFish\s*\/\s*Tofu\b|\bFish or Tofu\b/gi, 'Egg Curry')
        .replace(/\bChicken\b|\bFish\b|\bRohu\b|\bWild Salmon\b/gi, 'Egg Curry / Omelette');
      name = name.replace(/\bMolee\b/gi, 'Coconut Curry');
    } else if (opts.dietType === 'non_veg' && baseMeal.name.includes('Paneer')) {
      // Keep mix, boost protein slightly on dinner
      p += 4;
    }

    // Health condition swaps
    if (conds.has('lactose') || excludedAllergens.has('dairy')) {
      name = name
        .replace(/\bPaneer\b/gi, 'Tofu')
        .replace(/\bChhanar Dalna\s*\(Cottage Cheese Curry\)/gi, 'Bengali Tofu Dalna')
        .replace(/\bCottage Cheese\b/gi, 'Tofu')
        .replace(/\bCurd\b|\bRaita\b|\bGreek Yogurt\b/gi, 'Almond/Soy Yogurt')
        .replace(/\bChaas\s*\(\s*Buttermilk\s*\)/gi, 'Mint-Curry Leaf Lemon Cooler')
        .replace(/\bButtermilk\s*\(\s*Neer Mor\s*\)/gi, 'Mint-Curry Leaf Lemon Cooler')
        .replace(/\bChaas\b|\bButtermilk\b|\bNeer Mor\b/gi, 'Mint-Curry Leaf Lemon Cooler');
    }
    if (excludedAllergens.has('nuts')) {
      name = name.replace(/\bAlmonds?\b|\bWalnuts?\b|\bPistachios?\b|\bCashews?\b/gi, 'Pumpkin Seeds');
    }
    if (excludedAllergens.has('fish')) {
      name = name.replace(/\bFish\b|\bRohu\b|\bMolee\b/gi, 'Tofu');
    }
    if (conds.has('gluten')) {
      name = name
        .replace(/\bRotis\b|\bRoti\b/gi, 'Jowar/Millet Bhakri')
        .replace(/\bParathas\b|\bParatha\b/gi, 'Millet Chilla')
        .replace(/\bDaliya\b|\bBroken Wheat\b/gi, 'Quinoa/Foxtail Millet')
        .replace(/\bToast\b/gi, 'Gluten-Free Seed Toast');
    }
    if (conds.has('diabetes')) {
      name = name
        .replace(/\bSteamed Rice\b|\bRice\b/gi, 'Brown Rice / Millets')
        .replace(/\bBanana\b/gi, 'Guava (Low GI)');
      c = Math.max(8, Math.round(c * 0.88));
    }
    if (conds.has('hypertension')) {
      name += ' · Low Sodium';
    }
    if (conds.has('cholesterol')) {
      f = Math.max(2, Math.round(f * 0.85));
    }

    cal = (p * 4) + (c * 4) + (f * 9);
    return { name, cal, p, c, f, img: baseMeal.img };
  }

  function predictDietFromProfile(params) {
    const weightKg = Number(params.weightKg) || 70;
    const heightCm = Number(params.heightCm) || 170;
    const age = Number(params.age) || 30;
    const sex = params.sex || 'male';
    const activityFactor = Number(params.activityFactor) || 1.375;
    const stateCuisine = getRegionalCuisineForState(params.state);
    const requestedCuisines = Array.isArray(params.regionalCuisines)
      ? params.regionalCuisines
      : (Array.isArray(params.preferredCuisines) && params.preferredCuisines.length
          ? params.preferredCuisines
          : [params.regionalCuisine || stateCuisine]);
    const cuisineKeys = Array.from(new Set(requestedCuisines.filter((key) => REGIONAL_CUISINES[key])));
    if (!cuisineKeys.length) cuisineKeys.push('north_indian');
    const cuisineKey = cuisineKeys[0];
    const requestedDietTypes = Array.isArray(params.dietTypes) ? params.dietTypes : [params.dietStyle];
    let dietTypes = Array.from(new Set(requestedDietTypes.filter((dietType) => DIET_TYPES[dietType])));
    if (!dietTypes.length) dietTypes.push(DIET_TYPES[params.dietStyle] ? params.dietStyle : 'vegetarian');
    if (dietTypes.includes('vegan')) dietTypes = ['vegan'];
    const dietType = dietTypes[0];
    const paceKey = PACES[params.pace] ? params.pace : 'easy';
    const whey = Boolean(params.wheyProtein);
    const conds = Array.isArray(params.healthConditions) && params.healthConditions.length
      ? params.healthConditions
      : ['none'];
    const excludedAllergens = Array.isArray(params.excludedAllergens) ? params.excludedAllergens : [];

    // 1. BMI & Auto-assigned Goal (matching screenshots: <18.5 gain, 18.5-24.9 maintain, 25+ lose)
    const heightM = Math.max(1.1, heightCm / 100);
    const bmi = Math.round((weightKg / (heightM * heightM)) * 10) / 10;
    let bmiCategory = 'Normal';
    let autoGoal = 'balance';
    let goalLabel = 'Maintain Weight';
    let sign = 0;

    if (bmi < 18.5) {
      bmiCategory = 'Underweight';
      autoGoal = 'hypertrophy';
      goalLabel = 'Weight & Muscle Gain';
      sign = 1;
    } else if (bmi >= 25) {
      bmiCategory = bmi >= 30 ? 'Obese' : 'Overweight';
      autoGoal = 'cut';
      goalLabel = 'Fat Loss';
      sign = -1;
    }

    // 2. Mifflin-St Jeor (1990) BMR & TDEE
    const bmr = Math.round(10 * weightKg + 6.25 * heightCm - 5 * age + (sex === 'male' ? 5 : -161));
    const tdee = Math.round(bmr * activityFactor);

    // 3. Pace delta (Easy ±250, Hard ±400, Extreme ±600), floored safely at 1200 kcal
    const paceObj = PACES[paceKey];
    const calorieDelta = sign * paceObj.delta;
    const requestedTargetCalories = Number(params.targetCalories);
    const targetCalories = Math.max(
      1200,
      requestedTargetCalories > 0 ? requestedTargetCalories : tdee + calorieDelta
    );

    // 4. Macro targets (with higher protein if whey or fat loss/gain)
    const proteinPct = autoGoal === 'cut' ? 0.30 : (autoGoal === 'hypertrophy' ? 0.28 : 0.25);
    const fatPct = conds.includes('cholesterol') ? 0.22 : 0.27;
    const proteinG = Math.round((targetCalories * proteinPct) / 4);
    const fatG = Math.round((targetCalories * fatPct) / 9);
    const carbsG = Math.round((targetCalories - (proteinG * 4) - (fatG * 9)) / 4);
    const fiberG = conds.includes('diabetes') || conds.includes('pcod') ? 38 : 32;

    // 5. Condition-aware swap notes
    const appliedSwaps = [];
    if (conds.includes('diabetes')) appliedSwaps.push('Diabetes: Low-GI grains (millets/brown rice) & zero added sugar');
    if (conds.includes('pcod')) appliedSwaps.push('PCOD/PCOS: Anti-inflammatory spices, seeds & balanced insulin load');
    if (conds.includes('thyroid')) appliedSwaps.push('Thyroid: Iodine & selenium-rich nuts, seeds & whole grains');
    if (conds.includes('hypertension')) appliedSwaps.push('Hypertension: Low sodium preparation, pickles & papads omitted');
    if (conds.includes('cholesterol')) appliedSwaps.push('High Cholesterol: Reduced saturated fats & heart-healthy MUFA oils');
    if (conds.includes('lactose')) appliedSwaps.push('Lactose Intolerant: Paneer/curd swapped to tofu & plant yogurt');
    if (conds.includes('gluten')) appliedSwaps.push('Gluten Intolerant: Wheat roti swapped to jowar/bajra bhakri & rice');
    if (whey) appliedSwaps.push('Whey Protein: 1 scoop (24g protein) timed post-workout / evening');

    // 6. Build 7-day no-repeat regional meal plan
    const mealsPerDay = Number(params.mealsPerDay) || 5;
    const slots = mealsPerDay === 3
      ? ['Breakfast', 'Lunch', 'Dinner']
      : (mealsPerDay === 4
          ? ['Breakfast', 'Lunch', 'Evening', 'Dinner']
          : ['Breakfast', 'Mid-morning', 'Lunch', 'Evening', 'Dinner']);
    const weekPlan = {};
    const dailyTotals = {};
    const usedMealsBySlot = Object.fromEntries(slots.map((slot) => [slot, new Set()]));

    DAYS.forEach((day, dayIdx) => {
      const dayCuisineKey = cuisineKeys[dayIdx % cuisineKeys.length];
      const bank = REGIONAL_TEMPLATES[dayCuisineKey] || REGIONAL_TEMPLATES.north_indian;
      const candidatePools = slots.map((slot, slotIdx) => {
        const pool = bank[slot] || REGIONAL_TEMPLATES.north_indian[slot];
        const selectedDietType = dietTypes[(dayIdx + slotIdx) % dietTypes.length];
        const safeMeals = pool
          .map((base) => ({
            base,
            adapted: adaptMealNameAndMacros(base, {
              dietType: selectedDietType,
              healthConditions: conds,
              excludedAllergens
            })
          }))
          .filter((meal) =>
            !hasExcludedAllergen(meal.adapted.name, new Set(excludedAllergens))
            && (selectedDietType !== 'vegan' || !containsNonVeganIngredient(meal.adapted.name))
          );
        if (!safeMeals.length) {
          throw new Error(`No ${slot.toLowerCase()} meals match the selected dietary and allergen preferences.`);
        }
        return safeMeals.map((candidate) => {
          const adapted = Object.assign({}, candidate.adapted);
          if (whey && slot === 'Evening') {
            adapted.name = `${adapted.name} + 1 Scoop ${selectedDietType === 'vegan' ? 'Plant Protein' : 'Whey'} Isolate`;
            adapted.p += 24;
            adapted.c += 2;
            adapted.f += 1;
            adapted.cal = caloriesFromMacros(adapted);
          }
          return { adapted, slot };
        });
      });

      const selectedMeals = chooseMealsForNutritionTargets(candidatePools, {
        calories: targetCalories,
        proteinG,
        carbsG,
        fatG,
        fiberG
      }, usedMealsBySlot);
      const rawMeals = selectedMeals.map(({ adapted }, slotIdx) => {
        const slot = slots[slotIdx];
        return {
          uid: `${day}-${slot}-${dayCuisineKey}-${dayIdx}-${slotIdx}`,
          mealId: `${dayCuisineKey}-${slot.toLowerCase()}`,
          slot,
          name: adapted.name,
          image: adapted.img,
          calories: adapted.cal,
          protein: adapted.p,
          carbs: adapted.c,
          fat: adapted.f,
          ingredients: getIndianMealIngredients(adapted.name),
          fiber: 7,
          prepMins: slot === 'Mid-morning' || slot === 'Evening' ? 5 : 20,
          eaten: dayIdx === 0 && slotIdx < 2
        };
      });

      scaleMealsToTarget(rawMeals, targetCalories);

      weekPlan[day] = rawMeals;
      dailyTotals[day] = getMealPlanTotals(rawMeals);
      selectedMeals.forEach((candidate) => {
        usedMealsBySlot[candidate.slot].add(candidate.adapted.name);
      });
    });

    return {
      bmi,
      bmiCategory,
      autoGoal,
      goalLabel,
      bmr,
      tdee,
      calorieDelta,
      targetCalories,
      proteinG,
      carbsG,
      fatG,
      fiberG,
      cuisineLabel: cuisineKeys.map((key) => REGIONAL_CUISINES[key].label).join(' + '),
      stateLabel: getIndianState(params.state).label,
      cuisines: cuisineKeys,
      dietLabel: dietTypes.map((type) => DIET_TYPES[type].label).join(' + '),
      paceLabel: paceObj.label,
      appliedSwaps,
      weekPlan,
      dailyTotals
    };
  }

  global.NutriData = {
    GOAL_PRESETS,
    MEAL_CATALOG,
    DAYS,
    INDIAN_STATES,
    GROCERY_AISLES,
    DEFAULT_WEEKLY_SERIES,
    MICRONUTRIENTS,
    REGIONAL_CUISINES,
    getIndianState,
    getRegionalCuisineForState,
    normalizeGroceryAisle,
    DIET_TYPES,
    HEALTH_CONDITIONS,
    PACES,
    calculateBMR_TDEE,
    filterMeals,
    buildAdaptivePlan,
    alignPlanCaloriesToTarget,
    generateGroceriesFromPlan,
    predictDietFromProfile
  };
})(window);
