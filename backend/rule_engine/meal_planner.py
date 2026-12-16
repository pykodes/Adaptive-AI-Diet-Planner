from .config import MEAL_DISTRIBUTION
from .food_filter import filter_foods, filter_by_meal
from .food_selector import select_foods
from .portion_calculator import optimize_portions


def generate_meal_plan(user, nutrition_targets, food_database):
    available_foods = filter_foods(food_database, user)
    meal_plan = {}

    for meal, percentage in MEAL_DISTRIBUTION.items():
        meal_calories = nutrition_targets.daily_calories * percentage
        meal_foods = filter_by_meal(available_foods, meal)
        selected_foods = select_foods(meal_foods, user, meal)
        meal_target_macros = {
            "protein": nutrition_targets.protein_g * percentage,
            "carbs": nutrition_targets.carbs_g * percentage,
            "fat": nutrition_targets.fat_g * percentage,
        }

        if not selected_foods:
            meal_plan[meal] = {
                "target_calories": round(meal_calories),
                "foods": [],
                "totals": {"calories": 0, "protein": 0, "carbs": 0, "fat": 0},
            }
            continue

        optimized_foods, totals = optimize_portions(
            selected_foods,
            meal_calories,
            meal_target_macros,
        )
        meal_plan[meal] = {
            "target_calories": round(meal_calories),
            "foods": optimized_foods,
            "totals": totals,
        }

    return meal_plan
