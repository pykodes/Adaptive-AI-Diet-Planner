"""Flask application for NutriAdapt's frontend and SQLite-backed APIs."""

from __future__ import annotations

import datetime
import hashlib
import hmac
import json
import os
import secrets
import sqlite3
import sys
import threading
import webbrowser
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from flask import Flask, jsonify, request, send_from_directory
from waitress import serve

load_dotenv()

PROJECT_ROOT = Path(__file__).resolve().parents[1]
FRONTEND_DIR = PROJECT_ROOT / "frontend"
DATABASE_DIR = PROJECT_ROOT / "database"
DB_PATH = DATABASE_DIR / "nutriadapt.sqlite"
SCHEMA_PATH = DATABASE_DIR / "schema.sql"

HOST = os.getenv("HOST", "127.0.0.1")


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


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode = WAL;")
    conn.execute("PRAGMA synchronous = NORMAL;")
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def init_db() -> None:
    DATABASE_DIR.mkdir(parents=True, exist_ok=True)
    with get_conn() as conn:
        conn.executescript(SCHEMA_PATH.read_text(encoding="utf-8"))
        cols = {row["name"] for row in conn.execute("PRAGMA table_info(patients)").fetchall()}
        additions = [
            ("regional_cuisine", "TEXT NOT NULL DEFAULT 'north_indian'"),
            ("whey_protein", "INTEGER NOT NULL DEFAULT 0"),
            ("pace", "TEXT NOT NULL DEFAULT 'easy'"),
            ("bmi", "REAL NOT NULL DEFAULT 22.7"),
            ("health_conditions", "TEXT NOT NULL DEFAULT '[\"none\"]'"),
        ]
        for col, definition in additions:
            if col not in cols:
                conn.execute(f"ALTER TABLE patients ADD COLUMN {col} {definition};")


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

    return {
        "id": row["id"],
        "name": row["full_name"],
        "email": row["email"],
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
        "regionalCuisine": row["regional_cuisine"] or "north_indian",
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


init_db()
app = Flask(__name__, static_folder=str(FRONTEND_DIR), static_url_path="")


@app.get("/api/health")
def api_health():
    return jsonify({"ok": True, "database": DB_PATH.name, "runtime": "python-flask"})


@app.get("/api/patients")
def api_search_patients():
    q = f"%{(request.args.get('q') or '').strip()}%"
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT id, full_name, email, phone, age, gender, goal, target_calories "
            "FROM patients WHERE full_name LIKE ? OR email LIKE ? OR phone LIKE ? ORDER BY id DESC LIMIT 25",
            (q, q, q),
        ).fetchall()
    return jsonify({"patients": [dict(r) for r in rows]})


@app.post("/api/auth/signup")
def api_signup():
    body = request.get_json(silent=True) or {}
    profile = body.get("profile") or {}
    password = body.get("password") or ""
    if not profile.get("name") or not profile.get("email") or not password:
        return jsonify({"error": "Name, email, and password are required."}), 400

    email = str(profile["email"]).strip().lower()
    with get_conn() as conn:
        if conn.execute("SELECT id FROM patients WHERE email = ?", (email,)).fetchone():
            return jsonify({"error": "An account with this email already exists."}), 409

        target_cals = int(profile.get("targetCalories") or calculate_default_calories(profile))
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
                str(profile.get("name", "New Patient")).strip(),
                email,
                str(profile.get("phone", "")).strip(),
                hash_password(password),
                int(profile.get("age") or 29),
                str(profile.get("sex") or "female"),
                str(profile.get("dateOfBirth") or ""),
                float(profile.get("heightCm") or 170),
                float(profile.get("weightKg") or 70),
                float(profile.get("targetWeightKg") or profile.get("weightKg") or 68),
                str(profile.get("bloodGroup") or ""),
                float(profile.get("activityFactor") or 1.55),
                str(profile.get("goal") or "balance"),
                str(profile.get("dietStyle") or "vegetarian"),
                str(profile.get("regionalCuisine") or "north_indian"),
                1 if profile.get("wheyProtein") else 0,
                str(profile.get("pace") or "easy"),
                float(profile.get("bmi") or 22.7),
                int(profile.get("mealsPerDay") or 5),
                target_cals,
                json.dumps(profile.get("excludedAllergens") or []),
                json.dumps(profile.get("healthConditions") or ["none"]),
                str(profile.get("medicalConditions") or ""),
                str(profile.get("emergencyContact") or ""),
                str(profile.get("address") or ""),
                str(profile.get("avatarColor") or "#059669"),
            ),
        )
        patient_id = int(cur.lastrowid)
        s = body.get("settings") or {}
        conn.execute(
            """
            INSERT INTO patient_preferences (
              patient_id, theme, accent, compact, units, ai_workout, hydration_alerts, water_goal
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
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
        conn.execute(
            "INSERT INTO daily_logs (patient_id, log_date, water_glasses) VALUES (?, ?, 5)",
            (patient_id, today_key()),
        )
        if body.get("weekPlan"):
            replace_meal_plan(conn, patient_id, body["weekPlan"])
        if body.get("groceries"):
            replace_groceries(conn, patient_id, body["groceries"])
        conn.commit()
        return jsonify(get_full_bundle(conn, patient_id)), 201


@app.post("/api/auth/login")
def api_login():
    body = request.get_json(silent=True) or {}
    email = str(body.get("email") or "").strip().lower()
    password = str(body.get("password") or "")
    if not email or not password:
        return jsonify({"error": "Email and password are required."}), 400

    with get_conn() as conn:
        row = conn.execute("SELECT * FROM patients WHERE email = ?", (email,)).fetchone()
        if row is None:
            return jsonify({"error": "No patient profile found for that email. Please sign up first."}), 404
        if not verify_password(password, row["password_hash"]):
            return jsonify({"error": "Incorrect password."}), 401
        return jsonify(get_full_bundle(conn, row["id"]))


@app.post("/api/auth/demo")
def api_demo():
    demo_email = "maya.lin@nutriadapt.ai"
    with get_conn() as conn:
        row = conn.execute("SELECT id FROM patients WHERE email = ?", (demo_email,)).fetchone()
        if row is not None:
            return jsonify(get_full_bundle(conn, row["id"]))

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
        return jsonify(get_full_bundle(conn, pid))


@app.get("/api/patients/<int:patient_id>/state")
def api_patient_state(patient_id: int):
    with get_conn() as conn:
        bundle = get_full_bundle(conn, patient_id)
        if bundle is None:
            return jsonify({"error": "Patient not found"}), 404
        return jsonify(bundle)


@app.put("/api/patients/<int:patient_id>/profile")
def api_update_profile(patient_id: int):
    p = request.get_json(silent=True) or {}
    with get_conn() as conn:
        cur = conn.execute("SELECT * FROM patients WHERE id = ?", (patient_id,)).fetchone()
        if cur is None:
            return jsonify({"error": "Patient not found"}), 404

        conn.execute(
            """
            UPDATE patients SET
              full_name = ?, email = ?, phone = ?, age = ?, gender = ?, date_of_birth = ?,
              height_cm = ?, weight_kg = ?, target_weight_kg = ?, blood_group = ?,
              activity_level = ?, goal = ?, diet_style = ?, regional_cuisine = ?,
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
                str(p.get("regionalCuisine") or cur["regional_cuisine"]),
                1 if p["wheyProtein"] else 0 if "wheyProtein" in p else cur["whey_protein"],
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
