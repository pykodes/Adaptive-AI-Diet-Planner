"""Authentication workflow tests for the Flask API."""

import tempfile
import unittest
from pathlib import Path

from backend import app as server


class AuthenticationTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.original_db_path = server.DB_PATH
        server.DB_PATH = Path(self.temp_dir.name) / "test.sqlite"
        server.init_db()
        self.client = server.app.test_client()

    def tearDown(self):
        server.DB_PATH = self.original_db_path
        self.temp_dir.cleanup()

    def create_account(self, email="patient@example.com", phone="555-0100"):
        return self.client.post(
            "/api/auth/signup",
            json={
                "profile": {
                    "name": "Test Patient",
                    "email": email,
                    "phone": phone,
                    "age": 31,
                    "weightKg": 70,
                    "heightCm": 172,
                },
                "password": "correct horse battery",
                "weekPlan": {
                    "Mon": [{
                        "uid": "meal-1",
                        "mealId": "oats",
                        "slot": "Breakfast",
                        "name": "Oats",
                        "calories": 350,
                    }]
                },
                "groceries": [{"id": "item-1", "name": "Oats", "aisle": "Pantry"}],
            },
        )

    def test_signup_saves_basic_account_fields_and_issues_session(self):
        response = self.create_account()

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.get_json()["user"]["email"], "patient@example.com")
        self.assertIn("HttpOnly", response.headers["Set-Cookie"])
        self.assertIn("SameSite=Lax", response.headers["Set-Cookie"])

        patient_id = response.get_json()["user"]["id"]
        with server.get_conn() as conn:
            patient = conn.execute(
                "SELECT full_name, email, phone, age, password_hash, height_cm, weight_kg "
                "FROM patients WHERE id = ?",
                (patient_id,),
            ).fetchone()
            self.assertNotEqual(patient["password_hash"], "correct horse battery")
            self.assertEqual(patient["full_name"], "Test Patient")
            self.assertEqual(patient["email"], "patient@example.com")
            self.assertEqual(patient["phone"], "555-0100")
            self.assertEqual(patient["age"], 31)
            self.assertEqual(patient["height_cm"], 168)
            self.assertEqual(patient["weight_kg"], 64)
            self.assertEqual(
                conn.execute(
                    "SELECT COUNT(*) FROM patient_preferences WHERE patient_id = ?",
                    (patient_id,),
                ).fetchone()[0],
                1,
            )
            self.assertEqual(
                conn.execute(
                    "SELECT COUNT(*) FROM meal_plans WHERE patient_id = ?",
                    (patient_id,),
                ).fetchone()[0],
                0,
            )
            self.assertEqual(
                conn.execute(
                    "SELECT COUNT(*) FROM grocery_items WHERE patient_id = ?",
                    (patient_id,),
                ).fetchone()[0],
                0,
            )
            self.assertEqual(
                conn.execute(
                    "SELECT COUNT(*) FROM auth_sessions WHERE patient_id = ?",
                    (patient_id,),
                ).fetchone()[0],
                1,
            )

        self.assertEqual(self.client.get("/api/auth/session").status_code, 200)

    def test_email_is_unique_case_insensitively_but_phone_can_repeat(self):
        first = self.create_account()
        self.assertEqual(first.status_code, 201)
        self.client.post("/api/auth/logout")

        repeated_phone = self.create_account(
            email="another@example.com",
            phone="555-0100",
        )
        self.assertEqual(repeated_phone.status_code, 201)
        self.client.post("/api/auth/logout")

        duplicate_email = self.create_account(
            email="PATIENT@example.com",
            phone="555-0199",
        )
        self.assertEqual(duplicate_email.status_code, 409)

    def test_signup_requires_a_valid_age_and_phone_number(self):
        missing_phone = self.client.post(
            "/api/auth/signup",
            json={
                "profile": {
                    "name": "Test Patient",
                    "email": "missing-phone@example.com",
                    "age": 31,
                },
                "password": "correct horse battery",
            },
        )
        fractional_age = self.client.post(
            "/api/auth/signup",
            json={
                "profile": {
                    "name": "Test Patient",
                    "email": "fractional-age@example.com",
                    "phone": "555-0100",
                    "age": 31.5,
                },
                "password": "correct horse battery",
            },
        )

        self.assertEqual(missing_phone.status_code, 400)
        self.assertEqual(fractional_age.status_code, 400)

    def test_login_protects_patient_records_and_logout_revokes_session(self):
        created = self.create_account()
        self.assertEqual(created.status_code, 201)
        patient_id = created.get_json()["user"]["id"]

        client = server.app.test_client()
        wrong_password = client.post(
            "/api/auth/login",
            json={"email": "patient@example.com", "password": "incorrect password"},
        )
        self.assertEqual(wrong_password.status_code, 401)

        login = client.post(
            "/api/auth/login",
            json={"email": "patient@example.com", "password": "correct horse battery"},
        )
        self.assertEqual(login.status_code, 200)
        self.assertEqual(client.get(f"/api/patients/{patient_id}/state").status_code, 200)
        self.assertEqual(client.get(f"/api/patients/{patient_id + 1}/state").status_code, 403)

        self.assertEqual(client.post("/api/auth/logout").status_code, 200)
        self.assertEqual(client.get("/api/auth/session").status_code, 401)
        self.assertEqual(client.get(f"/api/patients/{patient_id}/state").status_code, 401)

    def test_existing_demo_account_gets_a_new_authenticated_session(self):
        first = self.client.post("/api/auth/demo")
        self.assertEqual(first.status_code, 200)
        self.client.post("/api/auth/logout")

        second = self.client.post("/api/auth/demo")
        self.assertEqual(second.status_code, 200)
        self.assertEqual(self.client.get("/api/auth/session").status_code, 200)


if __name__ == "__main__":
    unittest.main()
