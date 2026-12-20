"""Flask application for NutriAdapt's frontend and SQLite-backed APIs."""

from __future__ import annotations

import datetime
import io
import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import sys
import threading
import webbrowser
from contextlib import contextmanager
from datetime import timedelta, timezone
from hashlib import sha256
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

from dotenv import load_dotenv
from flask import Flask, Response, jsonify, request, send_from_directory
from werkzeug.exceptions import RequestEntityTooLarge
from werkzeug.utils import secure_filename
from waitress import serve

from services.blood_reports import (
    MAX_REPORT_BYTES,
    MAX_REPORT_TEXT_CHARS,
    OcrUnavailable,
    ReportUploadError,
    extract_report_text,
    parse_lab_components,
    parse_numeric_value,
)
from backend.rule_engine import UserProfile, generate_nutrition_plan
from backend.rule_engine.biomarker_assessment import RULESET_VERSION
from backend.rule_engine.unified_engine import generate_diet_assessment
from backend.rule_engine.region_manager import STATE_REGIONS
from services.google_auth import (
    GoogleAuthError,
    GoogleAuthUnavailable,
    verify_google_credential,
)

load_dotenv()

PROJECT_ROOT = Path(__file__).resolve().parents[1]
FRONTEND_DIR = PROJECT_ROOT / "frontend"
DATABASE_DIR = PROJECT_ROOT / "database"
DB_PATH = DATABASE_DIR / "nutriadapt.sqlite"
SCHEMA_PATH = DATABASE_DIR / "schema.sql"

HOST = os.getenv("HOST", "127.0.0.1")
SESSION_COOKIE = "nutriadapt_session"
SESSION_LIFETIME = timedelta(days=7)
MAX_PROFILE_IMAGE_BYTES = 5 * 1024 * 1024
EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID", "").strip()


def parse_port_arg() -> int | None:
    for idx, arg in enumerate(sys.argv):
        if arg.startswith("--port="):
            raw = arg.split("=", 1)[1]
            return int(raw) if raw.isdigit() else None
        if arg == "--port" and idx + 1 < len(sys.argv):
            raw = sys.argv[idx + 1]
            return int(raw) if raw.isdigit() else None
    return None


DEFAULT_PORT = int(os.getenv("PORT") or parse_port_arg() or 3000)
SHOULD_OPEN = ("--no-open" not in sys.argv) and (not os.getenv("CI"))


@contextmanager
def get_conn():
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode = WAL;")
    conn.execute("PRAGMA synchronous = NORMAL;")
    conn.execute("PRAGMA foreign_keys = ON;")
    try:
        with conn:
            yield conn
    finally:
        conn.close()


def init_db() -> None:
    DATABASE_DIR.mkdir(parents=True, exist_ok=True)
    with get_conn() as conn:
        conn.executescript(SCHEMA_PATH.read_text(encoding="utf-8"))
        cols = {row["name"] for row in conn.execute("PRAGMA table_info(patients)").fetchall()}
        had_state_column = "state" in cols
        additions = [
            ("state", "TEXT NOT NULL DEFAULT 'uttar pradesh'"),
            ("regional_cuisine", "TEXT NOT NULL DEFAULT 'north_indian'"),
            ("preferred_cuisines", "TEXT NOT NULL DEFAULT '[\"north_indian\"]'"),
            ("whey_protein", "INTEGER NOT NULL DEFAULT 0"),
            ("pace", "TEXT NOT NULL DEFAULT 'easy'"),
            ("bmi", "REAL NOT NULL DEFAULT 22.7"),
            ("diet_types", "TEXT NOT NULL DEFAULT '[]'"),
            ("health_conditions", "TEXT NOT NULL DEFAULT '[\"none\"]'"),
            ("avatar_image", "BLOB"),
            ("google_subject", "TEXT"),
            ("google_picture_url", "TEXT NOT NULL DEFAULT ''"),
        ]
        for col, definition in additions:
            if col not in cols:
                conn.execute(f"ALTER TABLE patients ADD COLUMN {col} {definition};")
        if not had_state_column:
            legacy_state_by_cuisine = {
                "north_indian": "punjab",
                "south_indian": "tamil nadu",
                "east_indian": "bihar",
                "west_indian": "maharashtra",
                "central_indian": "madhya pradesh",
                "northeast_indian": "assam",
            }
            for patient in conn.execute(
                "SELECT id, regional_cuisine, preferred_cuisines FROM patients"
            ).fetchall():
                try:
                    preferred = json.loads(patient["preferred_cuisines"] or "[]")
                except json.JSONDecodeError:
                    preferred = []
                cuisine = preferred[0] if isinstance(preferred, list) and preferred else patient["regional_cuisine"]
                state = legacy_state_by_cuisine.get(str(cuisine), "uttar pradesh")
                conn.execute("UPDATE patients SET state = ? WHERE id = ?", (state, patient["id"]))
        conn.execute(
            "CREATE UNIQUE INDEX IF NOT EXISTS idx_patients_google_subject "
            "ON patients(google_subject) WHERE google_subject IS NOT NULL;"
        )


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt.encode("utf-8"),
        n=16384,
        r=8,
        p=1,
        dklen=64,
    ).hex()
    return f"{salt}:{derived}"


def verify_password(password: str, stored_hash: str) -> bool:
    if not stored_hash or ":" not in stored_hash:
        return False
    salt, key_hex = stored_hash.split(":", 1)
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt.encode("utf-8"),
        n=16384,
        r=8,
        p=1,
        dklen=64,
    )
    try:
        key_bytes = bytes.fromhex(key_hex)
    except ValueError:
        return False
    return len(derived) == len(key_bytes) and hmac.compare_digest(derived, key_bytes)


def today_key() -> str:
    return datetime.date.today().isoformat()


def issue_session(patient_id: int) -> str:
    token = secrets.token_urlsafe(32)
    token_hash = sha256(token.encode("utf-8")).hexdigest()
    expires_at = (datetime.datetime.now(timezone.utc) + SESSION_LIFETIME).isoformat()
    with get_conn() as conn:
        conn.execute(
            "INSERT INTO auth_sessions (token_hash, patient_id, expires_at) VALUES (?, ?, ?)",
            (token_hash, patient_id, expires_at),
        )
        conn.commit()
    return token


def get_session_patient_id() -> int | None:
    token = request.cookies.get(SESSION_COOKIE)
    if not token:
        return None
    token_hash = sha256(token.encode("utf-8")).hexdigest()
    now = datetime.datetime.now(timezone.utc).isoformat()
    with get_conn() as conn:
        row = conn.execute(
            "SELECT patient_id FROM auth_sessions WHERE token_hash = ? AND expires_at > ?",
            (token_hash, now),
        ).fetchone()
        if row is None:
            conn.execute("DELETE FROM auth_sessions WHERE token_hash = ?", (token_hash,))
            conn.commit()
            return None
        return int(row["patient_id"])


def authenticated_response(payload: dict[str, Any], patient_id: int, status: int = 200):
    token = issue_session(patient_id)
    response = jsonify(payload)
    response.status_code = status
    response.set_cookie(
        SESSION_COOKIE,
        token,
        max_age=int(SESSION_LIFETIME.total_seconds()),
        httponly=True,
        secure=request.is_secure,
        samesite="Lax",
        path="/",
    )
    return response


def map_patient_row(row: sqlite3.Row | None) -> dict[str, Any] | None:
    if row is None:
        return None
    try:
        allergies = json.loads(row["allergies"] or "[]")
    except json.JSONDecodeError:
        allergies = []
    try:
        health_conditions = json.loads(row["health_conditions"] or '["none"]')
    except json.JSONDecodeError:
        health_conditions = ["none"]
    try:
        preferred_cuisines = json.loads(row["preferred_cuisines"] or "[]")
    except (KeyError, json.JSONDecodeError):
        preferred_cuisines = []
    try:
        diet_types = json.loads(row["diet_types"] or "[]")
    except (KeyError, json.JSONDecodeError):
        diet_types = []
    regional_cuisine = row["regional_cuisine"] or "north_indian"
    if not isinstance(preferred_cuisines, list) or not preferred_cuisines:
        preferred_cuisines = [regional_cuisine]
    if not isinstance(diet_types, list) or not diet_types:
        diet_types = [row["diet_style"] or "vegetarian"]

    return {
        "id": row["id"],
        "name": row["full_name"],
        "email": row["email"],
        "avatarUrl": row["google_picture_url"] or "",
        "phone": row["phone"],
        "age": row["age"],
        "sex": row["gender"],
        "dateOfBirth": row["date_of_birth"],
        "heightCm": row["height_cm"],
        "weightKg": row["weight_kg"],
        "targetWeightKg": row["target_weight_kg"],
        "bloodGroup": row["blood_group"],
        "activityFactor": row["activity_level"],
        "goal": row["goal"],
        "dietStyle": row["diet_style"],
        "dietTypes": diet_types,
        "state": row["state"],
        "regionalCuisine": regional_cuisine,
        "preferredCuisines": preferred_cuisines,
        "wheyProtein": bool(row["whey_protein"]),
        "pace": row["pace"] or "easy",
        "bmi": row["bmi"] or 22.7,
        "mealsPerDay": row["meals_per_day"],
        "targetCalories": row["target_calories"],
        "excludedAllergens": allergies,
        "healthConditions": health_conditions,
        "medicalConditions": row["medical_conditions"],
        "emergencyContact": row["emergency_contact"],
        "address": row["address"],
        "avatarColor": row["avatar_color"],
        "hasAvatar": bool(row["avatar_image"]),
        "createdAt": row["created_at"],
        "updatedAt": row["updated_at"],
    }


def map_prefs_row(row: sqlite3.Row | None) -> dict[str, Any]:
    if row is None:
        return {
            "theme": "light",
            "accent": "emerald",
            "compact": False,
            "units": "metric",
            "aiWorkout": True,
            "hydrationAlerts": True,
            "waterGoal": 8,
        }
    return {
        "theme": row["theme"],
        "accent": row["accent"],
        "compact": bool(row["compact"]),
        "units": row["units"],
        "aiWorkout": bool(row["ai_workout"]),
        "hydrationAlerts": bool(row["hydration_alerts"]),
        "waterGoal": row["water_goal"],
    }


def get_full_bundle(conn: sqlite3.Connection, patient_id: int) -> dict[str, Any] | None:
    row = conn.execute("SELECT * FROM patients WHERE id = ?", (patient_id,)).fetchone()
    if row is None:
        return None
    user = map_patient_row(row)
    prefs_row = conn.execute("SELECT * FROM patient_preferences WHERE patient_id = ?", (patient_id,)).fetchone()
    settings = map_prefs_row(prefs_row)

    week_plan: dict[str, list[dict[str, Any]]] = {
        d: [] for d in ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")
    }
    for mr in conn.execute("SELECT * FROM meal_plans WHERE patient_id = ? ORDER BY id ASC", (patient_id,)).fetchall():
        week_plan.setdefault(mr["day_of_week"], []).append({
            "uid": mr["uid"],
            "mealId": mr["meal_id"],
            "slot": mr["slot"],
            "name": mr["name"],
            "image": mr["image"],
            "calories": mr["calories"],
            "protein": mr["protein"],
            "carbs": mr["carbs"],
            "fat": mr["fat"],
            "fiber": mr["fiber"],
            "prepMins": mr["prep_mins"],
            "eaten": bool(mr["eaten"]),
        })

    water_row = conn.execute(
        "SELECT water_glasses FROM daily_logs WHERE patient_id = ? AND log_date = ?",
        (patient_id, today_key()),
    ).fetchone()
    water_glasses = water_row["water_glasses"] if water_row else 5

    groceries = [
        {
            "id": g["item_uid"],
            "name": g["name"],
            "aisle": g["aisle"],
            "count": g["qty_count"],
            "checked": bool(g["checked"]),
        }
        for g in conn.execute("SELECT * FROM grocery_items WHERE patient_id = ? ORDER BY id ASC", (patient_id,)).fetchall()
    ]

    return {
        "user": user,
        "settings": settings,
        "weekPlan": week_plan,
        "waterGlasses": water_glasses,
        "groceries": groceries,
    }


def replace_meal_plan(conn: sqlite3.Connection, patient_id: int, week_plan: dict[str, Any]) -> None:
    conn.execute("DELETE FROM meal_plans WHERE patient_id = ?", (patient_id,))
    for day, meals in (week_plan or {}).items():
        for m in meals or []:
            conn.execute(
                """
                INSERT INTO meal_plans (
                  patient_id, day_of_week, uid, meal_id, slot, name, image,
                  calories, protein, carbs, fat, fiber, prep_mins, eaten
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    patient_id,
                    day,
                    str(m.get("uid", "")),
                    str(m.get("mealId", "custom")),
                    str(m.get("slot", "Snack")),
                    str(m.get("name", "Meal")),
                    str(m.get("image", "assets/snack-matcha-citrus.jpg")),
                    round(float(m.get("calories", 0))),
                    round(float(m.get("protein", 0))),
                    round(float(m.get("carbs", 0))),
                    round(float(m.get("fat", 0))),
                    round(float(m.get("fiber", 8))),
                    round(float(m.get("prepMins", 10))),
                    1 if m.get("eaten") else 0,
                ),
            )


def replace_groceries(conn: sqlite3.Connection, patient_id: int, groceries: list[dict[str, Any]]) -> None:
    conn.execute("DELETE FROM grocery_items WHERE patient_id = ?", (patient_id,))
    for g in groceries or []:
        conn.execute(
            """
            INSERT INTO grocery_items (patient_id, item_uid, name, aisle, qty_count, checked)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                patient_id,
                str(g.get("id", "")),
                str(g.get("name", "")),
                str(g.get("aisle", "Produce")),
                round(float(g.get("count", 1))),
                1 if g.get("checked") else 0,
            ),
        )


def calculate_default_calories(profile: dict[str, Any]) -> int:
    weight = float(profile.get("weightKg") or 70)
    height = float(profile.get("heightCm") or 170)
    age = float(profile.get("age") or 29)
    sex = profile.get("sex") or "female"
    activity = float(profile.get("activityFactor") or 1.55)
    goal = profile.get("goal") or "balance"
    bmr = 10 * weight + 6.25 * height - 5 * age + (5 if sex == "male" else -161)
    tdee = round(bmr * activity)
    delta = -380 if goal == "cut" else (300 if goal == "hypertrophy" else 0)
    return max(1200, tdee + delta)


def map_rule_engine_profile(row: sqlite3.Row) -> UserProfile:
    activity_factor = float(row["activity_level"] or 1.55)
    if activity_factor <= 1.2:
        activity = "sedentary"
    elif activity_factor <= 1.375:
        activity = "light"
    elif activity_factor <= 1.55:
        activity = "moderate"
    elif activity_factor <= 1.725:
        activity = "very_active"
    else:
        activity = "extra_active"

    goal_map = {
        "cut": "weight_loss",
        "longevity": "maintenance",
        "balance": "maintenance",
        "keto": "maintenance",
        "hypertrophy": "weight_gain",
    }

    diet_map = {
        "vegan": "vegan",
        "vegetarian": "vegetarian",
        "eggetarian": "eggetarian",
        "non_veg": "non_vegetarian",
    }
    try:
        selected_diet_types = json.loads(row["diet_types"] or "[]")
    except (KeyError, json.JSONDecodeError):
        selected_diet_types = []
    if not isinstance(selected_diet_types, list):
        selected_diet_types = []
    mapped_diet_types = list(dict.fromkeys(
        diet_map[diet_type]
        for diet_type in selected_diet_types
        if isinstance(diet_type, str) and diet_type in diet_map
    ))
    if not mapped_diet_types:
        mapped_diet_types = [diet_map.get(str(row["diet_style"] or "vegetarian"), "vegetarian")]

    try:
        allergies = json.loads(row["allergies"] or "[]")
    except json.JSONDecodeError:
        allergies = []

    try:
        health_conditions = json.loads(row["health_conditions"] or '["none"]')
    except json.JSONDecodeError:
        health_conditions = ["none"]
    medical_conditions = [
        str(condition).strip()
        for condition in health_conditions
        if str(condition).strip().lower() not in ("", "none")
    ]
    additional_medical_condition = str(row["medical_conditions"] or "").strip()
    if additional_medical_condition.lower() not in ("", "none", "no", "n/a"):
        medical_conditions.append(additional_medical_condition)

    regional_cuisine = str(row["regional_cuisine"] or "north_indian")
    try:
        preferred_cuisines = json.loads(row["preferred_cuisines"] or "[]")
    except (KeyError, json.JSONDecodeError):
        preferred_cuisines = []
    if not isinstance(preferred_cuisines, list) or not preferred_cuisines:
        preferred_cuisines = [regional_cuisine]
    regional_cuisine = str(preferred_cuisines[0])
    try:
        state = str(row["state"] or "uttar pradesh").strip().lower()
    except (IndexError, KeyError):
        state = "uttar pradesh"

    return UserProfile(
        age=int(row["age"]),
        sex=str(row["gender"]).strip().lower(),
        height=float(row["height_cm"]),
        weight=float(row["weight_kg"]),
        activity=activity,
        goal=goal_map.get(str(row["goal"] or "balance"), "maintenance"),
        diet=mapped_diet_types[0],
        diet_types=mapped_diet_types,
        state=state,
        region="auto",
        preferred_cuisines=preferred_cuisines,
        allergies=[str(allergy).strip().lower() for allergy in allergies],
        medical_conditions=sorted(set(medical_conditions)),
        pace=str(row["pace"] or "easy"),
        health_conditions=health_conditions,
        activity_factor=activity_factor,
    )


init_db()
app = Flask(__name__, static_folder=str(FRONTEND_DIR), static_url_path="")
app.config["MAX_CONTENT_LENGTH"] = MAX_REPORT_BYTES + 1024 * 1024


@app.errorhandler(RequestEntityTooLarge)
def request_too_large(_error):
    return jsonify({"error": "The upload is too large. Reports must be 15 MB or smaller."}), 413


@app.before_request
def enforce_patient_session():
    if not request.path.startswith("/api/patients"):
        return None
    patient_id = get_session_patient_id()
    if patient_id is None:
        return jsonify({"error": "Please log in to access patient data."}), 401
    requested_patient = re.match(r"^/api/patients/(\d+)(?:/|$)", request.path)
    if requested_patient and int(requested_patient.group(1)) != patient_id:
        return jsonify({"error": "You are not authorized to access this patient record."}), 403
    request.environ["nutriadapt.patient_id"] = patient_id
    return None


@app.get("/api/health")
def api_health():
    return jsonify({"ok": True, "database": DB_PATH.name, "runtime": "python-flask"})


@app.get("/api/auth/config")
def api_auth_config():
    return jsonify({"googleClientId": GOOGLE_CLIENT_ID})


@app.get("/api/patients")
def api_search_patients():
    q = f"%{(request.args.get('q') or '').strip()}%"
    patient_id = int(request.environ["nutriadapt.patient_id"])
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT id, full_name, email, phone, age, gender, goal, target_calories "
            "FROM patients WHERE id = ? AND (full_name LIKE ? OR email LIKE ? OR phone LIKE ?) LIMIT 25",
            (patient_id, q, q, q),
        ).fetchall()
    return jsonify({"patients": [dict(r) for r in rows]})


@app.post("/api/auth/signup")
def api_signup():
    body = request.get_json(silent=True) or {}
    profile = body.get("profile")
    if not isinstance(profile, dict):
        profile = {}
    password = str(body.get("password") or "")
    name = str(profile.get("name") or "").strip()
    email = str(profile.get("email") or "").strip().lower()
    phone = str(profile.get("phone") or "").strip()
    try:
        raw_age = float(profile.get("age"))
        age = int(raw_age) if raw_age.is_integer() else 0
    except (TypeError, ValueError):
        age = 0
    if not name or not email or not phone or not password:
        return jsonify({"error": "Name, email, phone, age, and password are required."}), 400
    if len(name) > 120 or len(email) > 254 or not EMAIL_PATTERN.fullmatch(email):
        return jsonify({"error": "Enter a valid name and email address."}), 400
    if len(phone) > 40 or age < 15 or age > 100:
        return jsonify({"error": "Enter a phone number and age between 15 and 100."}), 400
    if len(password) < 8 or len(password) > 128:
        return jsonify({"error": "Password must be between 8 and 128 characters."}), 400

    with get_conn() as conn:
        if conn.execute("SELECT id FROM patients WHERE email = ?", (email,)).fetchone():
            return jsonify({"error": "An account with this email already exists."}), 409

        cur = conn.execute(
            """
            INSERT INTO patients (full_name, email, phone, password_hash, age)
            VALUES (?, ?, ?, ?, ?)
            """,
            (
                name,
                email,
                phone,
                hash_password(password),
                age,
            ),
        )
        patient_id = int(cur.lastrowid)
        conn.execute(
            "INSERT INTO patient_preferences (patient_id) VALUES (?)",
            (patient_id,),
        )
        conn.execute(
            "INSERT INTO daily_logs (patient_id, log_date, water_glasses) VALUES (?, ?, 5)",
            (patient_id, today_key()),
        )
        conn.commit()
        bundle = get_full_bundle(conn, patient_id)
    return authenticated_response(bundle, patient_id, 201)


@app.post("/api/auth/login")
def api_login():
    body = request.get_json(silent=True) or {}
    email = str(body.get("email") or "").strip().lower()
    password = str(body.get("password") or "")
    if not email or not password:
        return jsonify({"error": "Email and password are required."}), 400

    with get_conn() as conn:
        row = conn.execute("SELECT * FROM patients WHERE email = ?", (email,)).fetchone()
        if row is None or not verify_password(password, row["password_hash"]):
            return jsonify({"error": "Invalid email or password."}), 401
        patient_id = int(row["id"])
        bundle = get_full_bundle(conn, patient_id)
    return authenticated_response(bundle, patient_id)


@app.post("/api/auth/google")
def api_google_login():
    body = request.get_json(silent=True) or {}
    credential = str(body.get("credential") or "")
    if not credential:
        return jsonify({"error": "A Google sign-in credential is required."}), 400

    try:
        claims = verify_google_credential(credential, GOOGLE_CLIENT_ID)
    except GoogleAuthUnavailable as exc:
        return jsonify({"error": str(exc)}), 503
    except GoogleAuthError as exc:
        return jsonify({"error": str(exc)}), 401

    subject = str(claims["sub"])
    email = str(claims.get("email") or "").strip().lower()
    name = str(claims.get("name") or "").strip()
    picture = str(claims.get("picture") or "").strip()
    picture_url = urlparse(picture)
    if (
        not EMAIL_PATTERN.fullmatch(email)
        or len(email) > 254
        or len(subject) > 255
        or not name
        or len(name) > 120
    ):
        return jsonify({"error": "Google returned an incomplete account profile."}), 401
    if (
        picture_url.scheme != "https"
        or not picture_url.hostname
        or not picture_url.hostname.endswith(".googleusercontent.com")
        or len(picture) > 2048
    ):
        picture = ""

    with get_conn() as conn:
        row = conn.execute(
            "SELECT id, google_subject FROM patients WHERE google_subject = ?",
            (subject,),
        ).fetchone()
        if row is None:
            row = conn.execute(
                "SELECT id, google_subject FROM patients WHERE email = ?",
                (email,),
            ).fetchone()
            if row is not None and row["google_subject"] not in (None, subject):
                return jsonify({"error": "This email is linked to another Google account."}), 409

        if row is None:
            cur = conn.execute(
                """
                INSERT INTO patients (
                  full_name, email, google_subject, google_picture_url, password_hash,
                  age, gender, date_of_birth, height_cm, weight_kg, target_weight_kg,
                  activity_level, goal, diet_style, diet_types, regional_cuisine,
                  preferred_cuisines, health_conditions, avatar_color
                ) VALUES (?, ?, ?, ?, ?, 29, 'other', '', 170, 70, 68, 1.55,
                          'balance', 'vegetarian', '["vegetarian"]', 'north_indian',
                          '["north_indian"]', '["none"]', '#059669')
                """,
                (name, email, subject, picture, hash_password(secrets.token_urlsafe(32))),
            )
            patient_id = int(cur.lastrowid)
            conn.execute(
                "INSERT INTO patient_preferences (patient_id) VALUES (?)",
                (patient_id,),
            )
            conn.execute(
                "INSERT INTO daily_logs (patient_id, log_date, water_glasses) VALUES (?, ?, 5)",
                (patient_id, today_key()),
            )
        else:
            patient_id = int(row["id"])
            conn.execute(
                """
                UPDATE patients
                SET google_subject = ?, google_picture_url = ?, updated_at = datetime('now')
                WHERE id = ?
                """,
                (subject, picture, patient_id),
            )
        conn.commit()
        bundle = get_full_bundle(conn, patient_id)
    return authenticated_response(bundle, patient_id)


@app.get("/api/auth/session")
def api_session():
    patient_id = get_session_patient_id()
    if patient_id is None:
        return jsonify({"error": "Not authenticated."}), 401
    with get_conn() as conn:
        bundle = get_full_bundle(conn, patient_id)
    if bundle is None:
        return jsonify({"error": "Patient not found."}), 401
    return jsonify(bundle)


@app.post("/api/auth/logout")
def api_logout():
    token = request.cookies.get(SESSION_COOKIE)
    if token:
        token_hash = sha256(token.encode("utf-8")).hexdigest()
        with get_conn() as conn:
            conn.execute("DELETE FROM auth_sessions WHERE token_hash = ?", (token_hash,))
            conn.commit()
    response = jsonify({"ok": True})
    response.delete_cookie(SESSION_COOKIE, path="/", httponly=True, samesite="Lax")
    return response


@app.post("/api/auth/demo")
def api_demo():
    demo_email = "maya.lin@nutriadapt.ai"
    with get_conn() as conn:
        row = conn.execute("SELECT id FROM patients WHERE email = ?", (demo_email,)).fetchone()
        if row is not None:
            patient_id = int(row["id"])
            bundle = get_full_bundle(conn, patient_id)
            return authenticated_response(bundle, patient_id)

        cur = conn.execute(
            """
            INSERT INTO patients (
              full_name, email, phone, password_hash, age, gender, date_of_birth,
              height_cm, weight_kg, target_weight_kg, blood_group, activity_level,
              goal, diet_style, regional_cuisine, whey_protein, pace, bmi,
              meals_per_day, target_calories, allergies, health_conditions,
              medical_conditions, emergency_contact, address, avatar_color
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                "Maya Lin",
                demo_email,
                "+1 (415) 890-3412",
                hash_password("demo-user-2026"),
                29,
                "female",
                "1997-04-18",
                168,
                64,
                61,
                "O+",
                1.55,
                "balance",
                "vegetarian",
                "north_indian",
                0,
                "easy",
                22.7,
                5,
                2150,
                "[]",
                '["none"]',
                "None",
                "David Lin (+1 415 555 0198)",
                "742 Valencia St, San Francisco, CA",
                "#059669",
            ),
        )
        pid = int(cur.lastrowid)
        conn.execute("INSERT INTO patient_preferences (patient_id) VALUES (?)", (pid,))
        conn.execute(
            "INSERT INTO daily_logs (patient_id, log_date, water_glasses) VALUES (?, ?, 5)",
            (pid, today_key()),
        )
        conn.commit()
        bundle = get_full_bundle(conn, pid)
    return authenticated_response(bundle, pid)


@app.get("/api/patients/<int:patient_id>/state")
def api_patient_state(patient_id: int):
    with get_conn() as conn:
        bundle = get_full_bundle(conn, patient_id)
        if bundle is None:
            return jsonify({"error": "Patient not found"}), 404
        return jsonify(bundle)


def load_recent_blood_reports(
    conn: sqlite3.Connection,
    patient_id: int,
) -> list[dict[str, Any]]:
    report_rows = conn.execute(
        """
        SELECT id, report_date
        FROM blood_reports
        WHERE patient_id = ?
        ORDER BY uploaded_at DESC, id DESC
        LIMIT 2
        """,
        (patient_id,),
    ).fetchall()
    reports = []
    for report_row in report_rows:
        components = conn.execute(
            """
            SELECT component_name, result_value, numeric_value, unit, reference_range, flag
            FROM blood_report_components
            WHERE report_id = ?
            ORDER BY id ASC
            """,
            (report_row["id"],),
        ).fetchall()
        reports.append({
            "id": report_row["id"],
            "report_date": report_row["report_date"],
            "components": [
                {
                    "componentName": component["component_name"],
                    "resultValue": component["result_value"],
                    "numericValue": component["numeric_value"],
                    "unit": component["unit"],
                    "referenceRange": component["reference_range"],
                    "flag": component["flag"],
                }
                for component in components
            ],
        })
    return reports


@app.post("/api/patients/<int:patient_id>/diet-assessment")
def api_diet_assessment(patient_id: int):
    with get_conn() as conn:
        row = conn.execute(
            "SELECT * FROM patients WHERE id = ?",
            (patient_id,),
        ).fetchone()
        if row is None:
            return jsonify({"error": "Patient not found"}), 404
        report_history = load_recent_blood_reports(conn, patient_id)
        if not report_history:
            return jsonify({
                "error": "Save a blood report before assessing diet safety."
            }), 409
        profile = map_patient_row(row)
        try:
            assessment = generate_diet_assessment(
                profile,
                report_history[0],
                report_history[1] if len(report_history) > 1 else None,
            )
        except ValueError as error:
            return jsonify({"error": str(error)}), 422

        nutrition = assessment["nutrition"]
        if assessment["safety"]["diet_generation_allowed"] and nutrition is not None:
            conn.execute(
                """
                UPDATE patients
                SET bmi = ?, goal = ?, target_calories = ?, updated_at = datetime('now')
                WHERE id = ?
                """,
                (
                    nutrition["bmi"],
                    nutrition["auto_goal"],
                    nutrition["daily_calories"],
                    patient_id,
                ),
            )
        cursor = conn.execute(
            """
            INSERT INTO diet_assessments (
              patient_id, report_id, ruleset_version, assessment_json
            ) VALUES (?, ?, ?, ?)
            """,
            (
                patient_id,
                report_history[0]["id"],
                RULESET_VERSION,
                json.dumps(assessment, separators=(",", ":"), ensure_ascii=False),
            ),
        )
        assessment["audit_id"] = int(cursor.lastrowid)
        conn.commit()
    return jsonify(assessment)


@app.post("/api/patients/<int:patient_id>/rule-plan")
def api_generate_rule_plan(patient_id: int):
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM patients WHERE id = ?", (patient_id,)).fetchone()
        if row is None:
            return jsonify({"error": "Patient not found"}), 404
        report_history = load_recent_blood_reports(conn, patient_id)
        if not report_history:
            return jsonify({
                "error": "Save a blood report before generating a diet plan."
            }), 409

    try:
        plan = generate_nutrition_plan(map_rule_engine_profile(row), report_history)
    except ValueError as error:
        return jsonify({"error": str(error)}), 422
    return jsonify(plan), 409 if plan["status"] == "clinical_review_required" else 200


@app.get("/api/patients/<int:patient_id>/avatar")
def api_get_profile_avatar(patient_id: int):
    with get_conn() as conn:
        row = conn.execute(
            "SELECT avatar_image FROM patients WHERE id = ?",
            (patient_id,),
        ).fetchone()
    if row is None:
        return jsonify({"error": "Patient not found"}), 404
    if not row["avatar_image"]:
        return jsonify({"error": "No profile photo has been uploaded."}), 404
    return Response(
        bytes(row["avatar_image"]),
        mimetype="image/jpeg",
        headers={
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )


@app.post("/api/patients/<int:patient_id>/avatar")
def api_upload_profile_avatar(patient_id: int):
    upload = request.files.get("file")
    if upload is None or not upload.filename:
        return jsonify({"error": "Choose a profile photo to upload."}), 400

    content = upload.stream.read(MAX_PROFILE_IMAGE_BYTES + 1)
    if len(content) > MAX_PROFILE_IMAGE_BYTES:
        return jsonify({"error": "Profile photos must be 5 MB or smaller."}), 413
    if not content:
        return jsonify({"error": "The selected photo is empty."}), 400

    from PIL import Image, ImageOps, UnidentifiedImageError

    try:
        with Image.open(io.BytesIO(content)) as source:
            if source.format not in ("JPEG", "PNG", "WEBP"):
                return jsonify({"error": "Use a JPEG, PNG, or WebP profile photo."}), 400
            if source.width > 4096 or source.height > 4096:
                return jsonify({"error": "Profile photo dimensions must not exceed 4096 pixels."}), 400
            source.load()
            image = ImageOps.exif_transpose(source).convert("RGB")
            image.thumbnail((512, 512))
            output = io.BytesIO()
            image.save(output, format="JPEG", quality=88, optimize=True)
            image_bytes = output.getvalue()
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError, ValueError):
        return jsonify({"error": "The uploaded file is not a valid supported image."}), 400

    with get_conn() as conn:
        cursor = conn.execute(
            "UPDATE patients SET avatar_image = ?, updated_at = datetime('now') WHERE id = ?",
            (image_bytes, patient_id),
        )
        if cursor.rowcount == 0:
            return jsonify({"error": "Patient not found"}), 404
        conn.commit()
    return jsonify({"ok": True})


@app.put("/api/patients/<int:patient_id>/profile")
def api_update_profile(patient_id: int):
    p = request.get_json(silent=True) or {}
    with get_conn() as conn:
        cur = conn.execute("SELECT * FROM patients WHERE id = ?", (patient_id,)).fetchone()
        if cur is None:
            return jsonify({"error": "Patient not found"}), 404
        state = str(p.get("state") if "state" in p else cur["state"]).strip().lower()
        if state not in STATE_REGIONS:
            return jsonify({"error": "Choose a supported Indian state or Union Territory."}), 400

        conn.execute(
            """
            UPDATE patients SET
              full_name = ?, email = ?, phone = ?, age = ?, gender = ?, date_of_birth = ?,
              height_cm = ?, weight_kg = ?, target_weight_kg = ?, blood_group = ?,
              activity_level = ?, goal = ?, diet_style = ?, diet_types = ?, state = ?, regional_cuisine = ?,
              preferred_cuisines = ?,
              whey_protein = ?, pace = ?, bmi = ?, meals_per_day = ?,
              target_calories = ?, allergies = ?, health_conditions = ?, medical_conditions = ?,
              emergency_contact = ?, address = ?, avatar_color = ?,
              updated_at = datetime('now')
            WHERE id = ?
            """,
            (
                str(p.get("name") or cur["full_name"]).strip(),
                str(p.get("email") or cur["email"]).strip().lower(),
                str(p["phone"] if "phone" in p else cur["phone"]).strip(),
                int(p.get("age") or cur["age"]),
                str(p.get("sex") or cur["gender"]),
                str(p["dateOfBirth"] if "dateOfBirth" in p else cur["date_of_birth"]),
                float(p.get("heightCm") or cur["height_cm"]),
                float(p.get("weightKg") or cur["weight_kg"]),
                float(p.get("targetWeightKg") or cur["target_weight_kg"]),
                str(p["bloodGroup"] if "bloodGroup" in p else cur["blood_group"]),
                float(p.get("activityFactor") or cur["activity_level"]),
                str(p.get("goal") or cur["goal"]),
                str(p.get("dietStyle") or cur["diet_style"]),
                json.dumps(
                    p.get("dietTypes") or [p.get("dietStyle") or cur["diet_style"]]
                ) if "dietTypes" in p else cur["diet_types"],
                state,
                str(p.get("regionalCuisine") or cur["regional_cuisine"]),
                json.dumps(
                    p.get("preferredCuisines")
                    or [p.get("regionalCuisine") or cur["regional_cuisine"]]
                ),
                1 if p.get("wheyProtein") else (0 if "wheyProtein" in p else cur["whey_protein"]),
                str(p.get("pace") or cur["pace"]),
                float(p.get("bmi") or cur["bmi"]),
                int(p.get("mealsPerDay") or cur["meals_per_day"]),
                int(p.get("targetCalories") or cur["target_calories"]),
                json.dumps(p["excludedAllergens"]) if "excludedAllergens" in p else cur["allergies"],
                json.dumps(p["healthConditions"]) if "healthConditions" in p else cur["health_conditions"],
                str(p["medicalConditions"] if "medicalConditions" in p else cur["medical_conditions"]),
                str(p["emergencyContact"] if "emergencyContact" in p else cur["emergency_contact"]),
                str(p["address"] if "address" in p else cur["address"]),
                str(p.get("avatarColor") or cur["avatar_color"]),
                patient_id,
            ),
        )
        conn.commit()
        updated = conn.execute("SELECT * FROM patients WHERE id = ?", (patient_id,)).fetchone()
        return jsonify({"user": map_patient_row(updated)})


@app.put("/api/patients/<int:patient_id>/settings")
def api_update_settings(patient_id: int):
    s = request.get_json(silent=True) or {}
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO patient_preferences (
              patient_id, theme, accent, compact, units, ai_workout, hydration_alerts, water_goal
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(patient_id) DO UPDATE SET
              theme = excluded.theme,
              accent = excluded.accent,
              compact = excluded.compact,
              units = excluded.units,
              ai_workout = excluded.ai_workout,
              hydration_alerts = excluded.hydration_alerts,
              water_goal = excluded.water_goal
            """,
            (
                patient_id,
                s.get("theme", "light"),
                s.get("accent", "emerald"),
                1 if s.get("compact") else 0,
                s.get("units", "metric"),
                0 if s.get("aiWorkout") is False else 1,
                0 if s.get("hydrationAlerts") is False else 1,
                int(s.get("waterGoal") or 8),
            ),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM patient_preferences WHERE patient_id = ?", (patient_id,)).fetchone()
        return jsonify({"settings": map_prefs_row(row)})


@app.put("/api/patients/<int:patient_id>/plan")
def api_update_plan(patient_id: int):
    body = request.get_json(silent=True) or {}
    with get_conn() as conn:
        if "weekPlan" in body:
            replace_meal_plan(conn, patient_id, body["weekPlan"])
        if "groceries" in body:
            replace_groceries(conn, patient_id, body["groceries"])
        conn.commit()
    return jsonify({"ok": True})


@app.patch("/api/patients/<int:patient_id>/meals")
def api_toggle_meal(patient_id: int):
    body = request.get_json(silent=True) or {}
    uid = body.get("uid")
    if uid:
        with get_conn() as conn:
            conn.execute(
                "UPDATE meal_plans SET eaten = ? WHERE patient_id = ? AND uid = ?",
                (1 if body.get("eaten") else 0, patient_id, str(uid)),
            )
            conn.commit()
    return jsonify({"ok": True})


@app.put("/api/patients/<int:patient_id>/water")
def api_update_water(patient_id: int):
    body = request.get_json(silent=True) or {}
    glasses = max(0, round(float(body.get("waterGlasses") or 0)))
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO daily_logs (patient_id, log_date, water_glasses)
            VALUES (?, ?, ?)
            ON CONFLICT(patient_id, log_date) DO UPDATE SET water_glasses = excluded.water_glasses
            """,
            (patient_id, today_key(), glasses),
        )
        conn.commit()
    return jsonify({"ok": True})


@app.put("/api/patients/<int:patient_id>/groceries")
def api_update_groceries(patient_id: int):
    body = request.get_json(silent=True) or {}
    with get_conn() as conn:
        replace_groceries(conn, patient_id, body.get("groceries") or [])
        conn.commit()
    return jsonify({"ok": True})


@app.post("/api/patients/<int:patient_id>/blood-reports/preview")
def api_preview_blood_report(patient_id: int):
    upload = request.files.get("file")
    if upload is None or not upload.filename:
        return jsonify({"error": "Choose a report file to upload."}), 400

    filename = secure_filename(upload.filename)
    if not filename:
        return jsonify({"error": "The report filename is invalid."}), 400
    content = upload.stream.read(MAX_REPORT_BYTES + 1)
    if len(content) > MAX_REPORT_BYTES:
        return jsonify({"error": "The report must be 15 MB or smaller."}), 413

    try:
        text = extract_report_text(filename, content)
    except ReportUploadError as error:
        return jsonify({"error": str(error)}), 400
    except OcrUnavailable as error:
        return jsonify({"error": str(error)}), 503
    if not text:
        return jsonify({
            "error": "No readable text was found. Try a clearer scan or enter the results manually."
        }), 422

    return jsonify({
        "sourceFilename": filename,
        "ocrText": text,
        "components": parse_lab_components(text),
    })


@app.get("/api/patients/<int:patient_id>/blood-reports")
def api_list_blood_reports(patient_id: int):
    with get_conn() as conn:
        report_rows = conn.execute(
            """
            SELECT id, source_filename, report_date, ocr_text, uploaded_at
            FROM blood_reports
            WHERE patient_id = ?
            ORDER BY uploaded_at DESC, id DESC
            """,
            (patient_id,),
        ).fetchall()
        reports = []
        for report_row in report_rows:
            components = conn.execute(
                """
                SELECT component_name, result_value, numeric_value, unit, reference_range, flag
                FROM blood_report_components
                WHERE report_id = ?
                ORDER BY id ASC
                """,
                (report_row["id"],),
            ).fetchall()
            reports.append({
                "id": report_row["id"],
                "sourceFilename": report_row["source_filename"],
                "reportDate": report_row["report_date"],
                "ocrText": report_row["ocr_text"],
                "uploadedAt": report_row["uploaded_at"],
                "components": [
                    {
                        "componentName": component["component_name"],
                        "resultValue": component["result_value"],
                        "numericValue": component["numeric_value"],
                        "unit": component["unit"],
                        "referenceRange": component["reference_range"],
                        "flag": component["flag"],
                    }
                    for component in components
                ],
            })
    return jsonify({"reports": reports})


@app.delete("/api/patients/<int:patient_id>/blood-reports/<int:report_id>")
def api_delete_blood_report(patient_id: int, report_id: int):
    with get_conn() as conn:
        cursor = conn.execute(
            "DELETE FROM blood_reports WHERE id = ? AND patient_id = ?",
            (report_id, patient_id),
        )
        if cursor.rowcount == 0:
            return jsonify({"error": "Blood report not found."}), 404
        conn.commit()
    return jsonify({"ok": True})


@app.post("/api/patients/<int:patient_id>/blood-reports")
def api_save_blood_report(patient_id: int):
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        return jsonify({"error": "A report payload is required."}), 400

    source_filename = secure_filename(str(body.get("sourceFilename") or ""))[:255]
    ocr_text = str(body.get("ocrText") or "")
    components = body.get("components")
    report_date = str(body.get("reportDate") or "").strip() or None
    if not source_filename or len(ocr_text) > MAX_REPORT_TEXT_CHARS:
        return jsonify({"error": "The report filename or extracted text is invalid."}), 400
    if report_date:
        try:
            datetime.date.fromisoformat(report_date)
        except ValueError:
            return jsonify({"error": "Enter a valid report date."}), 400
    if not isinstance(components, list) or not components or len(components) > 200:
        return jsonify({"error": "Add at least one result and no more than 200 components."}), 400

    normalized_components = []
    for component in components:
        if not isinstance(component, dict):
            return jsonify({"error": "Each component must be a result object."}), 400
        name = str(component.get("componentName") or "").strip()
        value = str(component.get("resultValue") or "").strip()
        unit = str(component.get("unit") or "").strip()
        reference_range = str(component.get("referenceRange") or "").strip()
        flag = str(component.get("flag") or "").strip().upper()
        if not name or not value or len(name) > 120 or len(value) > 80:
            return jsonify({"error": "Each result needs a name and value within the supported lengths."}), 400
        if len(unit) > 40 or len(reference_range) > 80 or flag not in ("", "HIGH", "LOW", "ABNORMAL"):
            return jsonify({"error": "A component unit, reference range, or flag is invalid."}), 400
        normalized_components.append(
            (name, value, parse_numeric_value(value), unit, reference_range, flag)
        )

    with get_conn() as conn:
        cursor = conn.execute(
            """
            INSERT INTO blood_reports (patient_id, source_filename, report_date, ocr_text)
            VALUES (?, ?, ?, ?)
            """,
            (patient_id, source_filename, report_date, ocr_text),
        )
        report_id = int(cursor.lastrowid)
        conn.executemany(
            """
            INSERT INTO blood_report_components (
              report_id, component_name, result_value, numeric_value, unit, reference_range, flag
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            [
                (report_id, name, value, numeric_value, unit, reference_range, flag)
                for name, value, numeric_value, unit, reference_range, flag in normalized_components
            ],
        )
        conn.commit()

    return jsonify({"ok": True, "reportId": report_id}), 201


@app.route("/", defaults={"path": ""})
@app.route("/<path:path>")
def serve_frontend(path: str):
    target = FRONTEND_DIR / path
    if path and target.is_file():
        return send_from_directory(str(FRONTEND_DIR), path)
    if path and "." in Path(path).name:
        return ("Not Found", 404)
    return send_from_directory(str(FRONTEND_DIR), "index.html")


def main() -> None:
    url = f"http://{HOST}:{DEFAULT_PORT}"
    print(f"NutriAdapt Python server running at {url}")
    print(f"Serving frontend from: {FRONTEND_DIR}")
    print(f"SQLite database ready: {DB_PATH}")
    if SHOULD_OPEN:
        threading.Timer(0.8, lambda: webbrowser.open(url)).start()
    serve(app, host=HOST, port=DEFAULT_PORT)


if __name__ == "__main__":
    main()
