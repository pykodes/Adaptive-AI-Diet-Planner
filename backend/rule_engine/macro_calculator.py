from .config import MACRO_SPLITS


def calculate_macros(calories, goal):
    split = MACRO_SPLITS[goal]
    return {
        "carbs_g": round((calories * split["carbs"]) / 4, 2),
        "protein_g": round((calories * split["protein"]) / 4, 2),
        "fat_g": round((calories * split["fat"]) / 9, 2),
    }
