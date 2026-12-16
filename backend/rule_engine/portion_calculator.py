from .config import (
    MIN_PORTION_GRAMS,
    MAX_PORTION_GRAMS,
    OPTIMIZATION_STEPS,
    NUTRIENT_WEIGHTS,
)


def calculate_portion(food, grams):
    factor = grams / 100
    return {
        "food_name": food.name,
        "portion_g": round(grams, 2),
        "calories": round(food.calories * factor, 2),
        "protein": round(food.protein * factor, 2),
        "carbs": round(food.carbs * factor, 2),
        "fat": round(food.fat * factor, 2),
    }


def calculate_meal_totals(foods):
    totals = {
        "calories": 0,
        "protein": 0,
        "carbs": 0,
        "fat": 0,
    }
    for item in foods:
        for nutrient in totals:
            totals[nutrient] += item[nutrient]
    return {key: round(value, 2) for key, value in totals.items()}


def optimize_portions(food_database, target_calories, target_macros=None):
    if not food_database:
        return [], {"calories": 0, "protein": 0, "carbs": 0, "fat": 0}

    target_macros = target_macros or {"protein": 0, "carbs": 0, "fat": 0}
    portions = {food.id: 100 for food in food_database}

    def totals():
        items = [calculate_portion(food, portions[food.id]) for food in food_database]
        return calculate_meal_totals(items)

    def score(values):
        calorie_error = abs(values["calories"] - target_calories) / max(target_calories, 1)
        macro_error = sum(
            abs(values[nutrient] - target_macros.get(nutrient, 0))
            / max(target_macros.get(nutrient, 1), 1)
            * NUTRIENT_WEIGHTS[nutrient]
            for nutrient in ("protein", "carbs", "fat")
        )
        return NUTRIENT_WEIGHTS["calories"] * calorie_error + macro_error

    for step in OPTIMIZATION_STEPS:
        for food in food_database:
            current_id = food.id
            best_score = score(totals())
            best_portion = portions[current_id]
            for candidate in (
                best_portion - step,
                best_portion + step,
            ):
                if MIN_PORTION_GRAMS <= candidate <= MAX_PORTION_GRAMS:
                    portions[current_id] = candidate
                    candidate_score = score(totals())
                    if candidate_score < best_score:
                        best_score = candidate_score
                        best_portion = candidate
            portions[current_id] = best_portion

    optimized = [
        calculate_portion(food, portions[food.id])
        for food in food_database
    ]
    return optimized, calculate_meal_totals(optimized)
