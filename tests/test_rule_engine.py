import tempfile
import unittest
from pathlib import Path

from backend.rule_engine import (
    UserProfile,
    generate_nutrition_plan,
    get_region,
)
from backend.rule_engine.food_filter import filter_foods
from backend.rule_engine.food_repository import load_foods
from backend import app as server


class TestRuleEngine(unittest.TestCase):
    def setUp(self):
        self.user = UserProfile(
            age=24,
            sex="male",
            height=175,
            weight=75,
            activity="moderate",
            goal="weight_loss",
            diet="vegetarian",
            state="bihar",
            allergies=["milk"],
        )

    def test_nutrition_plan(self):
        result = generate_nutrition_plan(self.user)
        self.assertEqual(result["status"], "success")
        self.assertGreater(result["nutrition"]["bmi"], 0)
        self.assertGreater(result["nutrition"]["daily_calories"], 0)

    def test_allergy_filtering(self):
        result = generate_nutrition_plan(self.user)
        for meal in result["meal_plan"].values():
            for food in meal["foods"]:
                self.assertNotEqual(food["food_name"], "Paneer")
                self.assertNotEqual(food["food_name"], "Milk")

    def test_invalid_age(self):
        self.user.age = 15
        with self.assertRaises(ValueError):
            generate_nutrition_plan(self.user)

    def test_vegan_excludes_dairy(self):
        self.user.diet = "vegan"
        result = generate_nutrition_plan(self.user)
        for meal in result["meal_plan"].values():
            for food in meal["foods"]:
                self.assertNotIn(food["food_name"], ("Paneer", "Milk"))

    def test_multiple_diet_types_allow_foods_from_each_selected_type(self):
        self.user.diet_types = ["vegetarian", "non_vegetarian"]

        foods = filter_foods(load_foods(), self.user)

        self.assertEqual(
            {food.diet_type for food in foods},
            {"vegan", "vegetarian", "eggetarian", "non_vegetarian"},
        )

    def test_eggetarian_diet_includes_eggs_but_excludes_meat(self):
        self.user.diet = "eggetarian"
        self.user.diet_types = ["eggetarian"]

        foods = filter_foods(load_foods(), self.user)
        allowed_names = {food.name for food in foods}

        self.assertIn("Boiled Egg", allowed_names)
        self.assertNotIn("Chicken Curry", allowed_names)
        self.assertNotIn("Macher Jhol", allowed_names)

    def test_regional_mapping_and_multi_food_meals(self):
        self.assertEqual(get_region("Bihar"), "east")
        self.assertEqual(get_region("Tamil Nadu"), "south")

        result = generate_nutrition_plan(self.user)
        for meal in result["meal_plan"].values():
            self.assertLessEqual(len(meal["foods"]), 4)
            if meal["foods"]:
                self.assertGreaterEqual(len(meal["foods"]), 2)


class TestRuleEngineApi(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.original_db_path = server.DB_PATH
        server.DB_PATH = Path(self.temp_dir.name) / "test.sqlite"
        server.init_db()
        self.client = server.app.test_client()
        signup = self.client.post(
            "/api/auth/signup",
            json={
                "profile": {
                    "name": "Rule Engine Patient",
                    "email": "rules@example.com",
                    "phone": "555-0100",
                    "age": 24,
                },
                "password": "correct horse battery",
            },
        )
        self.assertEqual(signup.status_code, 201)
        self.patient_id = signup.get_json()["user"]["id"]
        profile_update = self.client.put(
            f"/api/patients/{self.patient_id}/profile",
            json={
                "sex": "male",
                "heightCm": 175,
                "weightKg": 75,
                "activityFactor": 1.55,
                "goal": "balance",
                "dietStyle": "vegetarian",
                "excludedAllergens": ["milk"],
                "healthConditions": ["none"],
            },
        )
        self.assertEqual(profile_update.status_code, 200)

    def tearDown(self):
        server.DB_PATH = self.original_db_path
        self.temp_dir.cleanup()

    def save_test_blood_report(self, components=None):
        components = components or [
            {
                "componentName": "Hemoglobin",
                "resultValue": "13.5",
                "unit": "g/dL",
            }
        ]
        response = self.client.post(
            f"/api/patients/{self.patient_id}/blood-reports",
            json={
                "sourceFilename": "blood-report.txt",
                "ocrText": "Hemoglobin 13.5 g/dL",
                "components": components,
            },
        )
        self.assertEqual(response.status_code, 201)

    def test_authenticated_rule_plan_endpoint(self):
        self.save_test_blood_report()
        response = self.client.post(
            f"/api/patients/{self.patient_id}/rule-plan",
            json={},
        )
        self.assertEqual(response.status_code, 200)
        body = response.get_json()
        self.assertEqual(body["status"], "success")
        self.assertGreater(body["nutrition"]["daily_calories"], 0)
        self.assertIn("assessment", body)
        self.assertTrue(body["assessment"]["safety"]["diet_generation_allowed"])

    def test_rule_plan_is_blocked_by_a_report_flagged_egfr_result(self):
        self.save_test_blood_report([{
            "componentName": "eGFR",
            "resultValue": "52",
            "unit": "mL/min/1.73m2",
            "flag": "LOW",
        }])

        response = self.client.post(
            f"/api/patients/{self.patient_id}/rule-plan",
            json={},
        )

        self.assertEqual(response.status_code, 409)
        body = response.get_json()
        self.assertEqual(body["status"], "clinical_review_required")
        self.assertIsNone(body["meal_plan"])

    def test_diet_assessment_is_audited_and_uses_lab_reference_intervals(self):
        self.save_test_blood_report([{
            "componentName": "HbA1c",
            "resultValue": "6.1",
            "unit": "%",
            "referenceRange": "4.0-5.6%",
        }])

        response = self.client.post(
            f"/api/patients/{self.patient_id}/diet-assessment",
            json={},
        )

        self.assertEqual(response.status_code, 200)
        body = response.get_json()
        self.assertTrue(body["safety"]["diet_generation_allowed"])
        self.assertEqual(body["status"], "provisional")
        self.assertGreater(body["audit_id"], 0)
        self.assertEqual(body["nutrition"]["daily_calories"], 2680)
        with server.get_conn() as conn:
            row = conn.execute(
                "SELECT report_id, ruleset_version, assessment_json FROM diet_assessments"
            ).fetchone()
        self.assertEqual(row["report_id"], body["report_id"])
        self.assertEqual(row["ruleset_version"], body["ruleset_version"])
        self.assertIn('"hba1c"', row["assessment_json"])

    def test_rule_plan_requires_a_saved_blood_report(self):
        response = self.client.post(
            f"/api/patients/{self.patient_id}/rule-plan",
            json={},
        )
        self.assertEqual(response.status_code, 409)
        self.assertIn("blood report", response.get_json()["error"].lower())

    def test_preferred_cuisines_are_saved_and_returned(self):
        response = self.client.put(
            f"/api/patients/{self.patient_id}/profile",
            json={
                "regionalCuisine": "north_indian",
                "preferredCuisines": ["north_indian", "south_indian"],
            },
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.get_json()["user"]["preferredCuisines"],
            ["north_indian", "south_indian"],
        )

    def test_state_is_saved_and_used_by_rule_engine(self):
        response = self.client.put(
            f"/api/patients/{self.patient_id}/profile",
            json={
                "state": "kerala",
                "regionalCuisine": "south_indian",
                "preferredCuisines": ["south_indian"],
            },
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["user"]["state"], "kerala")

        with server.get_conn() as conn:
            row = conn.execute(
                "SELECT * FROM patients WHERE id = ?", (self.patient_id,)
            ).fetchone()
        self.assertEqual(server.map_rule_engine_profile(row).state, "kerala")

    def test_unsupported_state_is_rejected(self):
        response = self.client.put(
            f"/api/patients/{self.patient_id}/profile",
            json={"state": "somewhere"},
        )
        self.assertEqual(response.status_code, 400)

    def test_existing_database_migrates_state_from_regional_preference(self):
        original_db_path = server.DB_PATH
        original_schema_path = server.SCHEMA_PATH
        with tempfile.TemporaryDirectory() as temp_dir:
            temp_path = Path(temp_dir)
            legacy_schema = temp_path / "legacy-schema.sql"
            legacy_schema.write_text(
                original_schema_path.read_text(encoding="utf-8").replace(
                    "  state TEXT NOT NULL DEFAULT 'uttar pradesh',\n", ""
                ),
                encoding="utf-8",
            )
            server.DB_PATH = temp_path / "legacy.sqlite"
            server.SCHEMA_PATH = legacy_schema
            try:
                with server.get_conn() as conn:
                    conn.executescript(legacy_schema.read_text(encoding="utf-8"))
                    conn.execute(
                        """
                        INSERT INTO patients (
                          full_name, email, password_hash, regional_cuisine, preferred_cuisines
                        ) VALUES (?, ?, ?, ?, ?)
                        """,
                        (
                            "Legacy South Indian",
                            "legacy-region@example.com",
                            "not-used",
                            "north_indian",
                            '["south_indian"]',
                        ),
                    )
                    conn.commit()

                server.SCHEMA_PATH = original_schema_path
                server.init_db()
                with server.get_conn() as conn:
                    row = conn.execute(
                        "SELECT state FROM patients WHERE email = ?",
                        ("legacy-region@example.com",),
                    ).fetchone()
                self.assertEqual(row["state"], "tamil nadu")
            finally:
                server.DB_PATH = original_db_path
                server.SCHEMA_PATH = original_schema_path


if __name__ == "__main__":
    unittest.main()
