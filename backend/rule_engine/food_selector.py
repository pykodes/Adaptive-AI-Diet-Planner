from .config import (
    MAX_FOODS_PER_MEAL,
    MIN_FOODS_PER_MEAL,
    REGIONAL_MATCH_WEIGHT,
    STATE_MATCH_WEIGHT,
    CUISINE_MATCH_WEIGHT,
)
from .region_manager import get_user_region


def score_food(food, user):
    score = 0.0
    state = str(getattr(user, "state", "")).strip().lower()
    region = get_user_region(user)

    if region in [str(item).lower() for item in getattr(food, "regions", [])]:
        score += REGIONAL_MATCH_WEIGHT
    if state in [str(item).lower() for item in getattr(food, "states", [])]:
        score += STATE_MATCH_WEIGHT

    preferred = {str(item).lower() for item in getattr(user, "preferred_cuisines", [])}
    if preferred and str(food.cuisine).lower() in preferred:
        score += CUISINE_MATCH_WEIGHT

    score += min(len(getattr(food, "tags", [])), 3) * 0.25
    return score


def select_foods(available_foods, user, meal_type):
    meal_candidates = [food for food in available_foods if meal_type in food.meal_types]
    excluded = {str(item).strip().lower() for item in getattr(user, "excluded_foods", [])}
    meal_candidates = [
        food for food in meal_candidates
        if str(food.name).strip().lower() not in excluded
    ]
    if not meal_candidates:
        return []

    ranked = sorted(meal_candidates, key=lambda food: (-score_food(food, user), food.name.lower()))
    selected = []
    used_categories = set()

    for food in ranked:
        if len(selected) >= MAX_FOODS_PER_MEAL:
            break
        category = str(food.category).lower()
        if len(selected) < 2 or category not in used_categories:
            selected.append(food)
            used_categories.add(category)

    for food in ranked:
        if len(selected) >= MAX_FOODS_PER_MEAL:
            break
        if food not in selected:
            selected.append(food)

    return selected[:MAX_FOODS_PER_MEAL] if len(selected) >= MIN_FOODS_PER_MEAL else selected
