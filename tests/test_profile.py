import io
import tempfile
import unittest
from pathlib import Path

from PIL import Image

from backend import app as server


class ProfilePhotoTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.original_db_path = server.DB_PATH
        server.DB_PATH = Path(self.temp_dir.name) / "profile.sqlite"
        server.init_db()
        self.client = server.app.test_client()
        signup = self.client.post(
            "/api/auth/signup",
            json={
                "profile": {
                    "name": "Photo Patient",
                    "email": "photo@example.com",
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

    def test_profile_photo_upload_and_retrieval(self):
        image_buffer = io.BytesIO()
        Image.new("RGB", (16, 16), color=(12, 150, 90)).save(image_buffer, format="PNG")
        image_buffer.seek(0)

        uploaded = self.client.post(
            f"/api/patients/{self.patient_id}/avatar",
            data={"file": (image_buffer, "profile.png")},
            content_type="multipart/form-data",
        )
        self.assertEqual(uploaded.status_code, 200)

        photo = self.client.get(f"/api/patients/{self.patient_id}/avatar")
        self.assertEqual(photo.status_code, 200)
        self.assertEqual(photo.mimetype, "image/jpeg")
        self.assertTrue(photo.data.startswith(b"\xff\xd8"))

        session = self.client.get("/api/auth/session")
        self.assertTrue(session.get_json()["user"]["hasAvatar"])

    def test_invalid_profile_photo_is_rejected(self):
        response = self.client.post(
            f"/api/patients/{self.patient_id}/avatar",
            data={"file": (io.BytesIO(b"not an image"), "profile.png")},
            content_type="multipart/form-data",
        )
        self.assertEqual(response.status_code, 400)

    def test_multiple_diet_types_and_health_conditions_are_saved(self):
        response = self.client.put(
            f"/api/patients/{self.patient_id}/profile",
            json={
                "dietStyle": "vegan",
                "dietTypes": ["vegan", "non_veg"],
                "healthConditions": ["diabetes", "gluten"],
            },
        )

        self.assertEqual(response.status_code, 200)
        user = response.get_json()["user"]
        self.assertEqual(user["dietTypes"], ["vegan", "non_veg"])
        self.assertEqual(user["healthConditions"], ["diabetes", "gluten"])


if __name__ == "__main__":
    unittest.main()
