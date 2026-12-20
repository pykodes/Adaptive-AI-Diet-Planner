"""Blood report parsing, upload, and persistence tests."""

import io
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from backend import app as server
from services.blood_reports import OcrUnavailable, _ocr_image, parse_lab_components


OCR_TEXT = """HEMATOLOGY
Hemoglobin 13.5 g/dL 12.0 - 16.0
Platelet count 250 x10^3/uL 150 - 400
Glucose (Fasting) 102 mg/dL 70 - 99 H
Ferritin     42 ng/mL 20 - 250
"""


class BloodReportTests(unittest.TestCase):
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
                    "name": "Report Patient",
                    "email": "report@example.com",
                    "phone": "555-0100",
                    "age": 31,
                },
                "password": "correct horse battery",
            },
        )
        self.assertEqual(signup.status_code, 201)
        self.patient_id = signup.get_json()["user"]["id"]

    def tearDown(self):
        server.DB_PATH = self.original_db_path
        self.temp_dir.cleanup()

    def test_parser_extracts_common_values_units_ranges_and_flags(self):
        components = parse_lab_components(OCR_TEXT)

        self.assertEqual(
            [(item["componentName"], item["resultValue"]) for item in components],
            [
                ("Hemoglobin", "13.5"),
                ("Platelet count", "250"),
                ("Fasting glucose", "102"),
                ("Ferritin", "42"),
            ],
        )
        self.assertEqual(components[0]["unit"], "g/dL")
        self.assertEqual(components[0]["referenceRange"], "12.0 - 16.0")
        self.assertEqual(components[2]["flag"], "HIGH")

    def test_parser_recognizes_egfr_alias(self):
        components = parse_lab_components(
            "eGFR 52 mL/min/1.73m2 60 - 120 L"
        )

        self.assertEqual(len(components), 1)
        self.assertEqual(components[0]["componentName"], "Estimated glomerular filtration rate")
        self.assertEqual(components[0]["flag"], "LOW")

    def test_ocr_import_dll_failure_is_reported_as_unavailable(self):
        with patch("builtins.__import__", side_effect=OSError("DLL load blocked")):
            with self.assertRaisesRegex(OcrUnavailable, "OCR dependencies could not be loaded"):
                _ocr_image(object())

    def test_preview_review_and_save_persist_report_for_authenticated_patient(self):
        with patch("backend.app.extract_report_text", return_value=OCR_TEXT):
            preview = self.client.post(
                f"/api/patients/{self.patient_id}/blood-reports/preview",
                data={"file": (io.BytesIO(b"test report"), "blood-report.txt")},
                content_type="multipart/form-data",
            )

        self.assertEqual(preview.status_code, 200)
        preview_data = preview.get_json()
        self.assertEqual(len(preview_data["components"]), 4)

        saved = self.client.post(
            f"/api/patients/{self.patient_id}/blood-reports",
            json={
                "sourceFilename": preview_data["sourceFilename"],
                "reportDate": "2026-12-10",
                "ocrText": preview_data["ocrText"],
                "components": preview_data["components"],
            },
        )
        self.assertEqual(saved.status_code, 201)

        with server.get_conn() as conn:
            report = conn.execute(
                "SELECT patient_id, source_filename, report_date, ocr_text "
                "FROM blood_reports WHERE id = ?",
                (saved.get_json()["reportId"],),
            ).fetchone()
            self.assertEqual(report["patient_id"], self.patient_id)
            self.assertEqual(report["source_filename"], "blood-report.txt")
            self.assertEqual(report["report_date"], "2026-12-10")
            self.assertEqual(report["ocr_text"], OCR_TEXT)
            self.assertEqual(
                conn.execute(
                    "SELECT COUNT(*) FROM blood_report_components WHERE report_id = ?",
                    (saved.get_json()["reportId"],),
                ).fetchone()[0],
                4,
            )

        history = self.client.get(f"/api/patients/{self.patient_id}/blood-reports")
        self.assertEqual(history.status_code, 200)
        self.assertEqual(len(history.get_json()["reports"]), 1)
        report_id = saved.get_json()["reportId"]

        deleted = self.client.delete(
            f"/api/patients/{self.patient_id}/blood-reports/{report_id}"
        )
        self.assertEqual(deleted.status_code, 200)
        self.assertTrue(deleted.get_json()["ok"])
        self.assertEqual(
            self.client.get(f"/api/patients/{self.patient_id}/blood-reports")
            .get_json()["reports"],
            [],
        )
        with server.get_conn() as conn:
            self.assertEqual(
                conn.execute(
                    "SELECT COUNT(*) FROM blood_report_components WHERE report_id = ?",
                    (report_id,),
                ).fetchone()[0],
                0,
            )

    def test_patient_cannot_delete_another_patients_blood_report(self):
        other_client = server.app.test_client()
        signup = other_client.post(
            "/api/auth/signup",
            json={
                "profile": {
                    "name": "Other Report Patient",
                    "email": "other-report@example.com",
                    "phone": "555-0101",
                    "age": 32,
                },
                "password": "correct horse battery",
            },
        )
        self.assertEqual(signup.status_code, 201)
        other_patient_id = signup.get_json()["user"]["id"]
        saved = other_client.post(
            f"/api/patients/{other_patient_id}/blood-reports",
            json={
                "sourceFilename": "other-report.txt",
                "ocrText": "Hemoglobin 13.5",
                "components": [{"componentName": "Hemoglobin", "resultValue": "13.5"}],
            },
        )
        self.assertEqual(saved.status_code, 201)

        response = self.client.delete(
            f"/api/patients/{self.patient_id}/blood-reports/{saved.get_json()['reportId']}"
        )
        self.assertEqual(response.status_code, 404)
        self.assertEqual(
            len(other_client.get(
                f"/api/patients/{other_patient_id}/blood-reports"
            ).get_json()["reports"]),
            1,
        )

    def test_report_endpoints_require_patient_session(self):
        client = server.app.test_client()
        response = client.get(f"/api/patients/{self.patient_id}/blood-reports")
        self.assertEqual(response.status_code, 401)
        response = client.delete(
            f"/api/patients/{self.patient_id}/blood-reports/1"
        )
        self.assertEqual(response.status_code, 401)


if __name__ == "__main__":
    unittest.main()
