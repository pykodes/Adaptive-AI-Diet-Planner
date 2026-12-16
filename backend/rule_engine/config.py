ACTIVITY_FACTORS = {
    "sedentary": 1.2,
    "light": 1.375,
    "moderate": 1.55,
    "very_active": 1.725,
    "extra_active": 1.9,
}

GOAL_ADJUSTMENTS = {
    "weight_loss": -300,
    "maintenance": 0,
    "weight_gain": 200,
}

MACRO_SPLITS = {
    "weight_loss": {
        "carbs": 0.45,
        "protein": 0.25,
        "fat": 0.30,
    },
    "maintenance": {
        "carbs": 0.50,
        "protein": 0.20,
        "fat": 0.30,
    },
    "weight_gain": {
        "carbs": 0.50,
        "protein": 0.25,
        "fat": 0.25,
    },
}

MEAL_DISTRIBUTION = {
    "breakfast": 0.25,
    "lunch": 0.35,
    "snack": 0.15,
    "dinner": 0.25,
}

MIN_FOODS_PER_MEAL = 2
MAX_FOODS_PER_MEAL = 4
MIN_PORTION_GRAMS = 30
MAX_PORTION_GRAMS = 250

REGIONAL_MATCH_WEIGHT = 5
STATE_MATCH_WEIGHT = 10
CUISINE_MATCH_WEIGHT = 3
OPTIMIZATION_STEPS = [50, 25, 10, 5]

NUTRIENT_WEIGHTS = {
    "calories": 2.0,
    "protein": 1.5,
    "carbs": 0.5,
    "fat": 0.5,
}

SUPPORTED_DIETS = [
    "vegetarian",
    "eggetarian",
    "vegan",
    "non_vegetarian",
]

SUPPORTED_GOALS = [
    "weight_loss",
    "maintenance",
    "weight_gain",
]

MIN_ADULT_AGE = 18
MAX_STANDARD_AGE = 65
