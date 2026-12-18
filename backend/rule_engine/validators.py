from .config import (
    ACTIVITY_FACTORS,
    SUPPORTED_GOALS,
    SUPPORTED_DIETS,
)
from .region_manager import get_region


def validate_user(user):
    if user.age < 18:
        raise ValueError("This engine currently supports adults only.")

    if user.height <= 0 or user.weight <= 0:
        raise ValueError("Height and weight must be positive.")

    if user.sex not in ["male", "female"]:
        raise ValueError("Unsupported BMR equation category.")

    if user.activity not in ACTIVITY_FACTORS:
        raise ValueError("Invalid activity level.")

    if user.goal not in SUPPORTED_GOALS:
        raise ValueError("Invalid fitness goal.")

    if user.diet not in SUPPORTED_DIETS:
        raise ValueError("Invalid dietary preference.")
    if any(diet not in SUPPORTED_DIETS for diet in user.diet_types):
        raise ValueError("Invalid dietary preference.")

    try:
        if getattr(user, "region", "auto") == "auto":
            get_region(user.state)
    except (AttributeError, ValueError):
        raise ValueError("Unsupported Indian state or UT.")

    if user.age > 65:
        raise ValueError("Older-adult assessment pathway required.")

    if user.pregnancy_or_breastfeeding:
        raise ValueError("Specialized nutrition assessment required.")

    if user.medical_conditions:
        raise ValueError("Medical conditions require clinician-guided settings.")

    if user.eating_disorder_history:
        raise ValueError("Automated weight-loss planning is not available.")

    return True
