from __future__ import annotations

import math
from typing import Any

from .biomarker_assessment import RULESET_VERSION, assess_biomarkers

_PACE_DELTAS = {"easy": 250, "hard": 400, "extreme": 600}


def _round_half_up(value: float) -> int:
    return math.floor(value + 0.5)


def calculate_physical_targets(profile: dict[str, Any]) -> dict[str, Any]:
    try:
        age_value = float(profile["age"])
        sex = str(profile["sex"]).strip().lower()
        height_cm = float(profile["heightCm"])
        weight_kg = float(profile["weightKg"])
        raw_activity_factor = profile.get("activityFactor", 1.55)
        activity_factor = float(
            1.55 if raw_activity_factor is None else raw_activity_factor
        )
    except (KeyError, TypeError, ValueError) as error:
        raise ValueError("Age, sex, height, weight, and activity are required.") from error

    if not math.isfinite(age_value) or not age_value.is_integer():
        raise ValueError("Age must be a whole number.")
    age = int(age_value)
    if age < 18:
        raise ValueError("This planner currently supports adults only.")
    if sex not in ("male", "female"):
        raise ValueError(
            "A standard calorie target is unavailable for this sex category; "
            "qualified review is required."
        )
    if height_cm <= 0 or weight_kg <= 0 or not math.isfinite(height_cm + weight_kg):
        raise ValueError("Height and weight must be positive finite values.")
    if not math.isfinite(activity_factor) or not 1 <= activity_factor <= 2.5:
        raise ValueError("Activity factor must be between 1 and 2.5.")

    height_m = max(1.1, height_cm / 100)
    bmi = _round_half_up((weight_kg / (height_m * height_m)) * 10) / 10
    if bmi < 18.5:
        auto_goal = "hypertrophy"
        goal_label = "Weight & Muscle Gain"
        goal_sign = 1
    elif bmi >= 25:
        auto_goal = "cut"
        goal_label = "Fat Loss"
        goal_sign = -1
    else:
        auto_goal = "balance"
        goal_label = "Maintain Weight"
        goal_sign = 0

    bmr = 10 * weight_kg + 6.25 * height_cm - 5 * age
    bmr += 5 if sex == "male" else -161
    tdee = _round_half_up(bmr * activity_factor)
    pace = str(profile.get("pace") or "easy").lower()
    if pace not in _PACE_DELTAS:
        raise ValueError("Pace must be easy, hard, or extreme.")
    pace_delta = _PACE_DELTAS[pace]
    target_calories = max(1200, tdee + goal_sign * pace_delta)

    conditions = {
        str(value).strip().lower()
        for value in profile.get("healthConditions") or []
        if str(value).strip()
    }
    protein_pct = 0.30 if auto_goal == "cut" else 0.28 if auto_goal == "hypertrophy" else 0.25
    fat_pct = 0.22 if "cholesterol" in conditions else 0.27
    protein_g = _round_half_up((target_calories * protein_pct) / 4)
    fat_g = _round_half_up((target_calories * fat_pct) / 9)
    carbs_g = _round_half_up(
        (target_calories - (protein_g * 4) - (fat_g * 9)) / 4
    )

    return {
        "bmi": bmi,
        "bmr": _round_half_up(bmr),
        "tdee": tdee,
        "auto_goal": auto_goal,
        "goal_label": goal_label,
        "pace": pace,
        "daily_calories": target_calories,
        "protein_g": protein_g,
        "fat_g": fat_g,
        "carbs_g": carbs_g,
        "fiber_g": 38 if conditions.intersection({"diabetes", "pcod"}) else 32,
    }


def generate_diet_assessment(
    profile: dict[str, Any],
    latest_report: dict[str, Any],
    previous_report: dict[str, Any] | None = None,
) -> dict[str, Any]:
    assessment = assess_biomarkers(latest_report, previous_report)
    safety_findings = list(assessment["safety"]["findings"])
    sex = str(profile.get("sex") or "").strip().lower()
    unsupported_bmr_equation = sex not in ("male", "female")
    nutrition = None if unsupported_bmr_equation else calculate_physical_targets(profile)
    if unsupported_bmr_equation:
        safety_findings.append({
            "rule_id": "SAFE-BMR-EQUATION-001",
            "status": "specialized_assessment_required",
            "reason": (
                "The planner has no validated BMR equation for this sex category; "
                "it will not substitute another equation."
            ),
            "evidence_source": "planner_scope",
        })
    if int(profile["age"]) > 65:
        safety_findings.append({
            "rule_id": "SAFE-OLDER-ADULT-001",
            "status": "specialized_assessment_required",
            "reason": "The standard adult pathway is not used above age 65.",
            "evidence_source": "planner_scope",
        })

    allowed = not safety_findings
    assessment["safety"] = {
        "diet_generation_allowed": allowed,
        "clinical_review_required": bool(safety_findings)
        or assessment["safety"]["clinical_review_required"],
        "findings": safety_findings,
    }
    if not allowed:
        assessment["status"] = "clinical_review_required"
        assessment["assessment"]["summary"] = (
            "Routine diet generation is restricted pending qualified clinical review."
        )
    assessment["nutrition"] = nutrition
    assessment["patient_context"] = {
        "age": int(profile["age"]),
        "sex": sex,
        "height_cm": float(profile["heightCm"]),
        "weight_kg": float(profile["weightKg"]),
        "activity_factor": float(profile.get("activityFactor") or 1.55),
        "diet_types": profile.get("dietTypes") or [profile.get("dietStyle", "vegetarian")],
        "state": profile.get("state"),
        "allergies": profile.get("excludedAllergens") or [],
        "not_collected": ["symptoms", "medications", "pregnancy_status"],
    }
    assessment["ruleset_version"] = RULESET_VERSION
    return assessment
