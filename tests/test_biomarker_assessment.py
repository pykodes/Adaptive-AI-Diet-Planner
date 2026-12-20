import unittest

from backend.rule_engine.biomarker_assessment import assess_biomarkers, normalize_report
from backend.rule_engine.unified_engine import generate_diet_assessment


class BiomarkerAssessmentTests(unittest.TestCase):
    def test_lab_interval_is_used_and_missing_results_remain_unknown(self):
        assessment = assess_biomarkers({
            "id": 8,
            "report_date": "2025-01-03",
            "components": [{
                "componentName": "HbA1c",
                "resultValue": "6.1",
                "unit": "%",
                "referenceRange": "4.0-5.6%",
            }],
        })

        hba1c = next(
            item for item in assessment["assessment"]["observations"]
            if item["biomarker"] == "hba1c"
        )
        hemoglobin = next(
            item for item in assessment["assessment"]["observations"]
            if item["biomarker"] == "hemoglobin"
        )
        self.assertEqual(hba1c["status"], "high")
        self.assertEqual(hba1c["status_source"], "laboratory_reference_interval")
        self.assertEqual(hemoglobin["status"], "unknown")
        self.assertTrue(assessment["safety"]["diet_generation_allowed"])
        self.assertEqual(assessment["dietary_constraints"][0]["mode"], "review_only")

    def test_conflicting_duplicate_results_are_unknown(self):
        report = {
            "components": [
                {"componentName": "Creatinine", "resultValue": "0.8", "unit": "mg/dL"},
                {"componentName": "Creatinine", "resultValue": "1.4", "unit": "mg/dL"},
            ],
        }

        creatinine = next(
            item for item in normalize_report(report)["observations"]
            if item["biomarker"] == "creatinine"
        )
        self.assertEqual(creatinine["status"], "conflicting")
        self.assertIsNone(creatinine["numeric_value"])

    def test_strict_reference_bounds_classify_equal_values_as_outside(self):
        for reference_range, expected in (
            (">5", "low"),
            (">=5", "within_lab_range"),
            ("<5", "high"),
            ("<=5", "within_lab_range"),
        ):
            report = {
                "components": [{
                    "componentName": "HbA1c",
                    "resultValue": "5",
                    "unit": "%",
                    "referenceRange": reference_range,
                }],
            }
            observation = next(
                item for item in normalize_report(report)["observations"]
                if item["biomarker"] == "hba1c"
            )
            self.assertEqual(observation["status"], expected, reference_range)

    def test_egfr_lab_flag_blocks_generic_plan(self):
        assessment = assess_biomarkers({
            "components": [{
                "componentName": "eGFR",
                "resultValue": "52",
                "unit": "mL/min/1.73m2",
                "flag": "LOW",
            }],
        })

        self.assertFalse(assessment["safety"]["diet_generation_allowed"])
        self.assertEqual(
            assessment["safety"]["findings"][0]["biomarker"],
            "egfr",
        )

    def test_trend_is_not_compared_when_units_differ(self):
        assessment = assess_biomarkers(
            {
                "id": 2,
                "components": [{
                    "componentName": "Hemoglobin",
                    "resultValue": "13",
                    "unit": "g/dL",
                    "referenceRange": "12-16",
                }],
            },
            {
                "id": 1,
                "components": [{
                    "componentName": "Hemoglobin",
                    "resultValue": "130",
                    "unit": "g/L",
                    "referenceRange": "120-160",
                }],
            },
        )

        trend = next(
            item for item in assessment["assessment"]["trends"]
            if item["biomarker"] == "hemoglobin"
        )
        self.assertEqual(trend["status"], "not_comparable")
        self.assertNotIn("absolute_change", trend)

    def test_physical_profile_targets_match_the_unified_assessment(self):
        profile = {
            "age": 31,
            "sex": "female",
            "heightCm": 165,
            "weightKg": 65,
            "activityFactor": 1.55,
            "pace": "hard",
            "healthConditions": ["diabetes"],
            "dietTypes": ["vegetarian"],
            "state": "kerala",
        }
        assessment = generate_diet_assessment(profile, {
            "components": [{
                "componentName": "Hemoglobin",
                "resultValue": "13.2",
                "unit": "g/dL",
            }],
        })

        nutrition = assessment["nutrition"]
        self.assertEqual(nutrition["daily_calories"], nutrition["tdee"])
        self.assertEqual(nutrition["fiber_g"], 38)
        self.assertLessEqual(
            abs(
                nutrition["daily_calories"]
                - (4 * nutrition["protein_g"])
                - (4 * nutrition["carbs_g"])
                - (9 * nutrition["fat_g"])
            ),
            2,
        )
        self.assertTrue(assessment["safety"]["diet_generation_allowed"])
        self.assertEqual(assessment["patient_context"]["state"], "kerala")

    def test_older_adult_path_requires_specialized_review(self):
        assessment = generate_diet_assessment({
            "age": 70,
            "sex": "female",
            "heightCm": 165,
            "weightKg": 68,
            "activityFactor": 1.55,
        }, {"components": []})

        self.assertFalse(assessment["safety"]["diet_generation_allowed"])
        self.assertEqual(
            assessment["safety"]["findings"][0]["rule_id"],
            "SAFE-OLDER-ADULT-001",
        )

    def test_other_sex_category_does_not_fall_back_to_a_bmr_equation(self):
        assessment = generate_diet_assessment({
            "age": 31,
            "sex": "other",
            "heightCm": 165,
            "weightKg": 65,
            "activityFactor": 1.55,
        }, {"components": []})

        self.assertFalse(assessment["safety"]["diet_generation_allowed"])
        self.assertIsNone(assessment["nutrition"])
        self.assertEqual(
            assessment["safety"]["findings"][0]["rule_id"],
            "SAFE-BMR-EQUATION-001",
        )

    def test_invalid_pace_is_rejected(self):
        with self.assertRaisesRegex(ValueError, "Pace must"):
            generate_diet_assessment({
                "age": 31,
                "sex": "female",
                "heightCm": 165,
                "weightKg": 65,
                "pace": "unlimited",
            }, {"components": []})


if __name__ == "__main__":
    unittest.main()
