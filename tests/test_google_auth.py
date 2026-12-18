"""Google sign-in verification and database integration tests."""

import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from backend import app as server
from services.google_auth import GoogleAuthError, verify_google_credential


class GoogleAuthServiceTests(unittest.TestCase):
    def test_verifies_token_audience_and_google_issuer(self):
        claims = {
            "iss": "https://accounts.google.com",
            "sub": "google-user-1",
            "email_verified": True,
        }
        with patch(
            "services.google_auth.id_token.verify_oauth2_token",
            return_value=claims,
        ) as verify:
            result = verify_google_credential("signed-token", "client-id")

        self.assertEqual(result, claims)
        self.assertEqual(verify.call_args.args[0], "signed-token")
        self.assertEqual(verify.call_args.args[2], "client-id")

    def test_rejects_unverified_google_email(self):
        with patch(
            "services.google_auth.id_token.verify_oauth2_token",
            return_value={"iss": "accounts.google.com", "sub": "google-user-1"},
        ):
            with self.assertRaises(GoogleAuthError):
                verify_google_credential("signed-token", "client-id")

    def test_rejects_invalid_google_token(self):
        with patch(
            "services.google_auth.id_token.verify_oauth2_token",
            side_effect=ValueError("invalid token"),
        ):
            with self.assertRaises(GoogleAuthError):
                verify_google_credential("invalid-token", "client-id")


class GoogleAuthApiTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.original_db_path = server.DB_PATH
        self.original_google_client_id = server.GOOGLE_CLIENT_ID
        server.DB_PATH = Path(self.temp_dir.name) / "test.sqlite"
        server.GOOGLE_CLIENT_ID = "test-client-id"
        server.init_db()
        self.client = server.app.test_client()

    def tearDown(self):
        server.DB_PATH = self.original_db_path
        server.GOOGLE_CLIENT_ID = self.original_google_client_id
        self.temp_dir.cleanup()

    def verified_google_claims(self):
        return {
            "sub": "google-user-123",
            "email": "google@example.com",
            "email_verified": True,
            "name": "Google Patient",
            "picture": "https://lh3.googleusercontent.com/photo-id",
        }

    def test_google_signin_creates_database_account_and_session(self):
        with patch(
            "backend.app.verify_google_credential",
            return_value=self.verified_google_claims(),
        ):
            response = self.client.post(
                "/api/auth/google",
                json={"credential": "verified-token"},
            )

        self.assertEqual(response.status_code, 200)
        user = response.get_json()["user"]
        self.assertEqual(user["email"], "google@example.com")
        self.assertEqual(user["name"], "Google Patient")
        self.assertEqual(user["avatarUrl"], "https://lh3.googleusercontent.com/photo-id")
        self.assertEqual(user["sex"], "other")
        self.assertIn("HttpOnly", response.headers["Set-Cookie"])
        self.assertEqual(self.client.get("/api/auth/session").status_code, 200)

        with server.get_conn() as conn:
            self.assertEqual(
                conn.execute("SELECT COUNT(*) FROM patients").fetchone()[0],
                1,
            )
            patient = conn.execute(
                "SELECT password_hash, google_subject FROM patients WHERE id = ?",
                (user["id"],),
            ).fetchone()
        self.assertNotEqual(patient["password_hash"], "verified-token")
        self.assertEqual(patient["google_subject"], "google-user-123")

    def test_google_signin_reuses_same_account_and_links_verified_email(self):
        created = self.client.post(
            "/api/auth/signup",
            json={
                "profile": {
                    "name": "Google Patient",
                    "email": "google@example.com",
                    "phone": "555-0100",
                    "age": 31,
                },
                "password": "correct horse battery",
            },
        )
        self.assertEqual(created.status_code, 201)
        patient_id = created.get_json()["user"]["id"]
        self.client.post("/api/auth/logout")

        with patch(
            "backend.app.verify_google_credential",
            return_value=self.verified_google_claims(),
        ):
            first = self.client.post(
                "/api/auth/google",
                json={"credential": "verified-token"},
            )
            second = self.client.post(
                "/api/auth/google",
                json={"credential": "verified-token"},
            )

        self.assertEqual(first.status_code, 200)
        self.assertEqual(second.status_code, 200)
        self.assertEqual(first.get_json()["user"]["id"], patient_id)
        self.assertEqual(second.get_json()["user"]["id"], patient_id)
        with server.get_conn() as conn:
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM patients").fetchone()[0], 1)

    def test_google_config_is_public_client_id_only_and_missing_token_is_rejected(self):
        config = self.client.get("/api/auth/config")
        self.assertEqual(config.get_json(), {"googleClientId": "test-client-id"})
        self.assertEqual(
            self.client.post("/api/auth/google", json={}).status_code,
            400,
        )

    def test_google_signin_reports_unconfigured_server(self):
        server.GOOGLE_CLIENT_ID = ""
        response = self.client.post(
            "/api/auth/google",
            json={"credential": "verified-token"},
        )
        self.assertEqual(response.status_code, 503)


if __name__ == "__main__":
    unittest.main()
