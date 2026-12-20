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


def generate_nutrition_plan(user, report_history=None):
    validate_user(user)
    assessment = None
    if report_history:
        from .unified_engine import generate_diet_assessment

        activity_factors = {
            "sedentary": 1.2,
            "light": 1.375,
            "moderate": 1.55,
            "very_active": 1.725,
            "extra_active": 1.9,
        }
        profile = {
            "age": user.age,
            "sex": user.sex,
            "heightCm": user.height,
            "weightKg": user.weight,
            "activityFactor": (
                user.activity_factor
                if user.activity_factor is not None
                else activity_factors.get(user.activity, 1.55)
            ),
            "pace": user.pace,
            "healthConditions": user.health_conditions,
            "dietTypes": user.diet_types or [user.diet],
            "state": user.state,
            "excludedAllergens": user.allergies,
        }
        assessment = generate_diet_assessment(
            profile,
            report_history[0],
            report_history[1] if len(report_history) > 1 else None,
        )
        if not assessment["safety"]["diet_generation_allowed"]:
            return {
                "status": "clinical_review_required",
                "nutrition": assessment["nutrition"],
                "assessment": assessment,
                "meal_plan": None,
            }
        nutrition = assessment["nutrition"]
        targets = NutritionTargets(
            bmi=nutrition["bmi"],
            bmr=nutrition["bmr"],
            tdee=nutrition["tdee"],
            daily_calories=nutrition["daily_calories"],
            carbs_g=nutrition["carbs_g"],
            protein_g=nutrition["protein_g"],
            fat_g=nutrition["fat_g"],
        )
    else:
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
    result = {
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
    if assessment is not None:
        result["assessment"] = assessment
    return result
