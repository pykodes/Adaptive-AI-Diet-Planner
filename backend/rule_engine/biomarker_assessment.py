from __future__ import annotations

import math
import re
from typing import Any

from services.blood_reports import LAB_ALIASES, parse_numeric_value

RULESET_VERSION = "0.1.0"
PRIORITY_BIOMARKERS = (
    "hba1c",
    "hemoglobin",
    "ferritin",
    "vitamin_b12",
    "albumin",
    "mcv",
    "mch",
    "rdw",
)

_DISPLAY_NAMES = {
    "HbA1c": "hba1c",
    "Hemoglobin": "hemoglobin",
    "Ferritin": "ferritin",
    "Vitamin B12": "vitamin_b12",
    "Albumin": "albumin",
    "Mean corpuscular volume": "mcv",
    "Mean corpuscular hemoglobin": "mch",
    "Red cell distribution width": "rdw",
    "Creatinine": "creatinine",
    "Estimated glomerular filtration rate": "egfr",
    "Blood urea nitrogen": "bun",
    "Urea": "urea",
    "Potassium": "potassium",
    "Sodium": "sodium",
    "Triglycerides": "triglycerides",
}
_LABEL_ALIASES = {}
for _display_name, _aliases in LAB_ALIASES.items():
    _biomarker = _DISPLAY_NAMES.get(_display_name)
    if _biomarker:
        for _alias in (_display_name, *_aliases):
            _LABEL_ALIASES[re.sub(r"[^a-z0-9]", "", _alias.lower())] = _biomarker

_RANGE_RE = re.compile(
    r"^\s*(-?[\d,]+(?:\.\d+)?)\s*(?:-|–|—|to)\s*(-?[\d,]+(?:\.\d+)?)"
    r"(?:\s*[A-Za-z/%].*)?\s*$",
    re.IGNORECASE,
)
_BOUND_RE = re.compile(r"^\s*(<=|>=|<|>)\s*(-?[\d,]+(?:\.\d+)?)\s*$")
_CENSORED_RESULT_RE = re.compile(r"^\s*[<>≤≥]")


def _number(text: str) -> float:
    return float(text.replace(",", ""))


def _reference_bounds(
    reference_range: str,
) -> tuple[float | None, float | None, bool, bool] | None:
    interval = _RANGE_RE.fullmatch(reference_range)
    if interval:
        lower = _number(interval.group(1))
        upper = _number(interval.group(2))
        if lower <= upper:
            return lower, upper, False, False
        return None

    bound = _BOUND_RE.fullmatch(reference_range)
    if not bound:
        return None
    operator, raw_value = bound.groups()
    value = _number(raw_value)
    if operator in (">", ">="):
        return value, None, operator == ">", False
    return None, value, False, operator == "<"


def _classify_observation(component: dict[str, Any], report_id: int | None) -> dict[str, Any] | None:
    name = str(component.get("componentName") or component.get("component_name") or "").strip()
    biomarker = _LABEL_ALIASES.get(re.sub(r"[^a-z0-9]", "", name.lower()))
    if not biomarker:
        return None

    raw_value = str(component.get("resultValue") or component.get("result_value") or "").strip()
    numeric_value = component.get("numericValue", component.get("numeric_value"))
    if numeric_value is None:
        numeric_value = parse_numeric_value(raw_value)
    try:
        numeric_value = float(numeric_value) if numeric_value is not None else None
    except (TypeError, ValueError):
        numeric_value = None
    if numeric_value is not None and not math.isfinite(numeric_value):
        numeric_value = None

    unit = str(component.get("unit") or "").strip()
    reference_range = str(
        component.get("referenceRange") or component.get("reference_range") or ""
    ).strip()
    flag = str(component.get("flag") or "").strip().upper()
    if flag not in ("", "HIGH", "LOW", "ABNORMAL"):
        flag = ""

    if flag:
        status = flag.lower()
        status_source = "laboratory_flag"
        reason = "The uploaded report marks this result."
    elif not raw_value or numeric_value is None:
        status = "unknown"
        status_source = None
        reason = "A numeric result was not available."
    elif _CENSORED_RESULT_RE.match(raw_value):
        status = "unknown"
        status_source = None
        reason = "The result is censored and cannot be safely compared."
    else:
        bounds = _reference_bounds(reference_range)
        if bounds is None:
            status = "unknown"
            status_source = None
            reason = "No usable laboratory reference interval was supplied."
        else:
            lower, upper, lower_strict, upper_strict = bounds
            below_lower = lower is not None and (
                numeric_value < lower or (lower_strict and numeric_value == lower)
            )
            above_upper = upper is not None and (
                numeric_value > upper or (upper_strict and numeric_value == upper)
            )
            if below_lower:
                status = "low"
            elif above_upper:
                status = "high"
            else:
                status = "within_lab_range"
            status_source = "laboratory_reference_interval"
            reason = "Compared only with the interval supplied by the reporting laboratory."

    return {
        "biomarker": biomarker,
        "display_name": name,
        "result": raw_value,
        "numeric_value": numeric_value,
        "unit": unit,
        "reference_range": reference_range,
        "laboratory_flag": flag or None,
        "status": status,
        "status_source": status_source,
        "reason": reason,
        "report_id": report_id,
    }


def normalize_report(report: dict[str, Any] | None) -> dict[str, Any]:
    if not report:
        return {"report_id": None, "report_date": None, "observations": [], "unmapped": []}

    report_id = report.get("id", report.get("report_id"))
    observations_by_biomarker: dict[str, list[dict[str, Any]]] = {}
    unmapped = []
    for component in report.get("components") or []:
        if not isinstance(component, dict):
            continue
        observation = _classify_observation(component, report_id)
        if observation is None:
            name = str(component.get("componentName") or component.get("component_name") or "").strip()
            if name:
                unmapped.append(name)
            continue
        observations_by_biomarker.setdefault(observation["biomarker"], []).append(observation)

    normalized = []
    for biomarker, duplicates in observations_by_biomarker.items():
        signatures = {
            (
                item["result"],
                item["unit"].lower(),
                item["reference_range"].lower(),
                item["laboratory_flag"],
            )
            for item in duplicates
        }
        if len(signatures) == 1:
            normalized.append(duplicates[0])
        else:
            normalized.append({
                "biomarker": biomarker,
                "display_name": duplicates[0]["display_name"],
                "result": None,
                "numeric_value": None,
                "unit": None,
                "reference_range": None,
                "laboratory_flag": None,
                "status": "conflicting",
                "status_source": None,
                "reason": "Conflicting results for this biomarker were found in one report.",
                "report_id": report_id,
            })

    by_biomarker = {item["biomarker"]: item for item in normalized}
    for biomarker in PRIORITY_BIOMARKERS:
        if biomarker not in by_biomarker:
            normalized.append({
                "biomarker": biomarker,
                "display_name": biomarker.replace("_", " ").title(),
                "result": None,
                "numeric_value": None,
                "unit": None,
                "reference_range": None,
                "laboratory_flag": None,
                "status": "unknown",
                "status_source": None,
                "reason": "This biomarker was not reported; missing is not interpreted as normal.",
                "report_id": report_id,
            })

    return {
        "report_id": report_id,
        "report_date": report.get("report_date"),
        "observations": normalized,
        "unmapped": sorted(set(unmapped)),
    }


def _trend_findings(latest: dict[str, Any], previous: dict[str, Any]) -> list[dict[str, Any]]:
    previous_values = {
        item["biomarker"]: item
        for item in previous["observations"]
        if item["numeric_value"] is not None and item["status"] not in ("unknown", "conflicting")
    }
    trends = []
    for current in latest["observations"]:
        earlier = previous_values.get(current["biomarker"])
        if (
            earlier is None
            or current["numeric_value"] is None
            or current["status"] in ("unknown", "conflicting")
        ):
            continue
        if current["unit"].lower() != earlier["unit"].lower():
            trends.append({
                "biomarker": current["biomarker"],
                "status": "not_comparable",
                "reason": "Units differ between reports; no conversion was attempted.",
            })
            continue
        change = current["numeric_value"] - earlier["numeric_value"]
        trends.append({
            "biomarker": current["biomarker"],
            "status": "increased" if change > 0 else "decreased" if change < 0 else "unchanged",
            "previous_value": earlier["numeric_value"],
            "current_value": current["numeric_value"],
            "unit": current["unit"],
            "absolute_change": round(change, 4),
            "percentage_change": (
                round((change / abs(earlier["numeric_value"])) * 100, 2)
                if earlier["numeric_value"] != 0
                else None
            ),
            "clinical_significance": "Not assessed; method variation and time interval require review.",
        })
    return trends


def assess_biomarkers(
    latest_report: dict[str, Any] | None,
    previous_report: dict[str, Any] | None = None,
) -> dict[str, Any]:
    latest = normalize_report(latest_report)
    previous = normalize_report(previous_report) if previous_report else None
    observations = {item["biomarker"]: item for item in latest["observations"]}
    findings = []

    for observation in latest["observations"]:
        if observation["status"] in ("low", "high", "abnormal"):
            findings.append({
                "rule_id": "LAB-INTERVAL-001",
                "category": "individual",
                "biomarker": observation["biomarker"],
                "status": f"{observation['status']}_on_report",
                "severity": "review",
                "interpretation": (
                    "The result is outside or flagged by the laboratory report; "
                    "this is not a diagnosis."
                ),
                "evidence": [observation["biomarker"]],
                "evidence_source": observation["status_source"],
                "clinical_confirmation_required": True,
            })

    combinations = (
        (
            "COMB-001",
            ("hemoglobin", "ferritin"),
            ("low", "low"),
            "Possible iron-status pattern for clinical assessment; this does not establish a cause.",
        ),
        (
            "COMB-002",
            ("hemoglobin", "mcv", "vitamin_b12"),
            ("low", "high", "low"),
            "Possible red-cell/B12 pattern for clinical assessment; this is not a diagnosis.",
        ),
        (
            "COMB-006",
            ("hba1c", "triglycerides"),
            ("high", "high"),
            "Multiple results are flagged by their laboratories; interpretation requires clinical context.",
        ),
    )
    for rule_id, biomarkers, required_statuses, interpretation in combinations:
        if all(
            observations.get(biomarker, {}).get("status") == required_status
            for biomarker, required_status in zip(biomarkers, required_statuses)
        ):
            findings.append({
                "rule_id": rule_id,
                "category": "combination",
                "status": "possible_pattern_for_review",
                "severity": "review",
                "interpretation": interpretation,
                "evidence": list(biomarkers),
                "evidence_source": "laboratory_flags_or_reference_intervals",
                "clinical_confirmation_required": True,
            })

    kidney_markers = {
        "creatinine": {"high", "abnormal"},
        "egfr": {"low", "abnormal"},
        "bun": {"high", "abnormal"},
        "urea": {"high", "abnormal"},
        "potassium": {"low", "high", "abnormal"},
        "sodium": {"low", "high", "abnormal"},
    }
    safety_findings = [
        {
            "rule_id": "SAFE-RENAL-ELECTROLYTE-001",
            "biomarker": biomarker,
            "status": "clinical_review_required",
            "reason": (
                "A kidney-function or electrolyte result is flagged. Generic protein and "
                "mineral targets are withheld pending qualified clinical review."
            ),
            "evidence_source": observation["status_source"],
        }
        for biomarker, observation in observations.items()
        if observation["status"] in kidney_markers.get(biomarker, set())
    ]

    dietary_constraints = []
    for observation in latest["observations"]:
        status = observation["status"]
        biomarker = observation["biomarker"]
        if status not in ("low", "high", "abnormal"):
            continue
        consideration = None
        if biomarker in ("hemoglobin", "ferritin") and status == "low":
            consideration = "Review iron status, intake and possible causes with a clinician."
        elif biomarker == "vitamin_b12" and status == "low":
            consideration = "Review B12 intake and possible absorption issues with a clinician."
        elif biomarker == "hba1c" and status == "high":
            consideration = "Review carbohydrate quality and added-sugar intake with a clinician or dietitian."
        elif biomarker == "albumin" and status == "low":
            consideration = "Assess clinical context; do not automatically increase protein."
        elif biomarker in ("creatinine", "egfr", "bun", "urea", "potassium", "sodium"):
            continue
        if consideration:
            dietary_constraints.append({
                "constraint_id": f"REVIEW-{biomarker.upper()}",
                "biomarker": biomarker,
                "mode": "review_only",
                "enforced": False,
                "consideration": consideration,
                "reason": "Food-composition data and an approved clinical rule are not available.",
            })

    for safety in safety_findings:
        dietary_constraints.append({
            "constraint_id": safety["rule_id"],
            "biomarker": safety["biomarker"],
            "mode": "hard_safety_gate",
            "enforced": True,
            "consideration": safety["reason"],
        })

    unknown_biomarkers = [
        item["biomarker"]
        for item in latest["observations"]
        if item["status"] in ("unknown", "conflicting")
    ]
    review_required = bool(findings)
    plan_allowed = not safety_findings
    if not plan_allowed:
        status = "clinical_review_required"
    elif review_required:
        status = "provisional"
    elif unknown_biomarkers:
        status = "incomplete"
    else:
        status = "ready"

    trend_findings = _trend_findings(latest, previous) if previous else []
    return {
        "ruleset_version": RULESET_VERSION,
        "status": status,
        "assessment": {
            "findings": findings,
            "observations": latest["observations"],
            "trends": trend_findings,
            "unknown_biomarkers": unknown_biomarkers,
            "unmapped_components": latest["unmapped"],
            "summary": (
                "Routine diet generation is restricted pending clinical review."
                if not plan_allowed
                else "Potential findings need professional review; no diagnosis is made."
                if review_required
                else "Unreported or ambiguous biomarkers remain unknown, not normal."
                if unknown_biomarkers
                else "No result was flagged against the supplied laboratory intervals."
            ),
        },
        "safety": {
            "diet_generation_allowed": plan_allowed,
            "clinical_review_required": bool(safety_findings),
            "findings": safety_findings,
        },
        "dietary_constraints": dietary_constraints,
        "report_id": latest["report_id"],
        "report_date": latest["report_date"],
    }
