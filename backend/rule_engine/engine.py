from .validators import validate_user
from .calculations import (
    calculate_bmi,
    calculate_bmr,
    calculate_tdee,
    calculate_daily_calories,
)
from .macro_calculator import calculate_macros
from .schemas import NutritionTargets
from .food_repository import load_foods
from .meal_planner import generate_meal_plan


def generate_nutrition_plan(user):
    validate_user(user)
    bmi = calculate_bmi(user.weight, user.height)
    bmr = calculate_bmr(user.weight, user.height, user.age, user.sex)
    tdee = calculate_tdee(bmr, user.activity)
    calories = calculate_daily_calories(tdee, user.goal)
    macros = calculate_macros(calories, user.goal)

    targets = NutritionTargets(
        bmi=bmi,
        bmr=round(bmr),
        tdee=round(tdee),
        daily_calories=round(calories),
        carbs_g=macros["carbs_g"],
        protein_g=macros["protein_g"],
        fat_g=macros["fat_g"],
    )

    meals = generate_meal_plan(user, targets, load_foods())
    return {
        "status": "success",
        "nutrition": {
            "bmi": targets.bmi,
            "bmr": targets.bmr,
            "tdee": targets.tdee,
            "daily_calories": targets.daily_calories,
            "macros": {
                "carbs_g": targets.carbs_g,
                "protein_g": targets.protein_g,
                "fat_g": targets.fat_g,
            },
        },
        "meal_plan": meals,
    }
