def filter_foods(food_database, user):
    available_foods = []
    excluded_allergens = {str(item).strip().lower() for item in user.allergies}
    selected_diets = set(user.diet_types or [user.diet])
    if "non_vegetarian" in selected_diets:
        allowed_diets = {"vegetarian", "vegan", "eggetarian", "non_vegetarian"}
    elif "eggetarian" in selected_diets:
        allowed_diets = {"vegetarian", "vegan", "eggetarian"}
    elif "vegetarian" in selected_diets:
        allowed_diets = {"vegetarian", "vegan"}
    elif "vegan" in selected_diets:
        allowed_diets = {"vegan"}
    else:
        allowed_diets = set()

    for food in food_database:
        if food.diet_type not in allowed_diets:
            continue

        if excluded_allergens & {str(item).strip().lower() for item in food.allergens}:
            continue

        available_foods.append(food)

    return available_foods


def filter_by_meal(foods, meal_type):
    return [food for food in foods if meal_type in food.meal_types]
