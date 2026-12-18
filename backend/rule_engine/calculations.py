from .config import ACTIVITY_FACTORS, GOAL_ADJUSTMENTS


def calculate_bmi(weight, height):
    height_m = height / 100
    return round(weight / (height_m ** 2), 2)


def calculate_bmr(weight, height, age, sex):
    if sex == "male":
        return 10 * weight + 6.25 * height - 5 * age + 5
    if sex == "female":
        return 10 * weight + 6.25 * height - 5 * age - 161
    raise ValueError("Invalid BMR equation category")


def calculate_tdee(bmr, activity):
    factor = ACTIVITY_FACTORS[activity]
    return bmr * factor


def calculate_daily_calories(tdee, goal):
    return tdee + GOAL_ADJUSTMENTS[goal]
