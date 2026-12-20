-- NutriAdapt Adaptive AI Diet Planner — SQLite Relational Schema
-- Optimized with B-tree indexes for fast patient & meal plan retrieval

PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS patients (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  google_subject TEXT,
  google_picture_url TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  age INTEGER NOT NULL DEFAULT 29,
  gender TEXT NOT NULL DEFAULT 'female',
  date_of_birth TEXT NOT NULL DEFAULT '',
  height_cm REAL NOT NULL DEFAULT 168,
  weight_kg REAL NOT NULL DEFAULT 64,
  target_weight_kg REAL NOT NULL DEFAULT 61,
  blood_group TEXT NOT NULL DEFAULT '',
  activity_level REAL NOT NULL DEFAULT 1.55,
  goal TEXT NOT NULL DEFAULT 'balance',
  diet_style TEXT NOT NULL DEFAULT 'vegetarian',
  diet_types TEXT NOT NULL DEFAULT '[]',
  state TEXT NOT NULL DEFAULT 'uttar pradesh',
  regional_cuisine TEXT NOT NULL DEFAULT 'north_indian',
  preferred_cuisines TEXT NOT NULL DEFAULT '["north_indian"]',
  whey_protein INTEGER NOT NULL DEFAULT 0,
  pace TEXT NOT NULL DEFAULT 'easy',
  bmi REAL NOT NULL DEFAULT 22.7,
  meals_per_day INTEGER NOT NULL DEFAULT 5,
  target_calories INTEGER NOT NULL DEFAULT 2150,
  allergies TEXT NOT NULL DEFAULT '[]',
  health_conditions TEXT NOT NULL DEFAULT '["none"]',
  medical_conditions TEXT NOT NULL DEFAULT '',
  emergency_contact TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  avatar_color TEXT NOT NULL DEFAULT '#059669',
  avatar_image BLOB,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

DROP INDEX IF EXISTS idx_patients_email;
-- Phone numbers are searchable but intentionally not unique.
CREATE INDEX IF NOT EXISTS idx_patients_phone ON patients(phone);
CREATE INDEX IF NOT EXISTS idx_patients_name ON patients(full_name);

CREATE TABLE IF NOT EXISTS auth_sessions (
  token_hash TEXT PRIMARY KEY,
  patient_id INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL,
  FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_auth_sessions_patient ON auth_sessions(patient_id);

CREATE TABLE IF NOT EXISTS patient_preferences (
  patient_id INTEGER PRIMARY KEY,
  theme TEXT NOT NULL DEFAULT 'light',
  accent TEXT NOT NULL DEFAULT 'emerald',
  compact INTEGER NOT NULL DEFAULT 0,
  units TEXT NOT NULL DEFAULT 'metric',
  ai_workout INTEGER NOT NULL DEFAULT 1,
  hydration_alerts INTEGER NOT NULL DEFAULT 1,
  water_goal INTEGER NOT NULL DEFAULT 8,
  FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS meal_plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  patient_id INTEGER NOT NULL,
  day_of_week TEXT NOT NULL,
  uid TEXT NOT NULL,
  meal_id TEXT NOT NULL,
  slot TEXT NOT NULL,
  name TEXT NOT NULL,
  image TEXT NOT NULL,
  calories INTEGER NOT NULL,
  protein INTEGER NOT NULL,
  carbs INTEGER NOT NULL,
  fat INTEGER NOT NULL,
  fiber INTEGER NOT NULL DEFAULT 8,
  prep_mins INTEGER NOT NULL DEFAULT 10,
  eaten INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_meal_plans_patient_day ON meal_plans(patient_id, day_of_week);
CREATE INDEX IF NOT EXISTS idx_meal_plans_uid ON meal_plans(patient_id, uid);

CREATE TABLE IF NOT EXISTS daily_logs (
  patient_id INTEGER NOT NULL,
  log_date TEXT NOT NULL,
  water_glasses INTEGER NOT NULL DEFAULT 5,
  PRIMARY KEY (patient_id, log_date),
  FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS grocery_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  patient_id INTEGER NOT NULL,
  item_uid TEXT NOT NULL,
  name TEXT NOT NULL,
  aisle TEXT NOT NULL,
  qty_count INTEGER NOT NULL DEFAULT 1,
  checked INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_grocery_patient ON grocery_items(patient_id);

CREATE TABLE IF NOT EXISTS blood_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  patient_id INTEGER NOT NULL,
  source_filename TEXT NOT NULL,
  report_date TEXT,
  ocr_text TEXT NOT NULL,
  uploaded_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_blood_reports_patient_date
  ON blood_reports(patient_id, uploaded_at DESC);

CREATE TABLE IF NOT EXISTS blood_report_components (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  report_id INTEGER NOT NULL,
  component_name TEXT NOT NULL,
  result_value TEXT NOT NULL,
  numeric_value REAL,
  unit TEXT NOT NULL DEFAULT '',
  reference_range TEXT NOT NULL DEFAULT '',
  flag TEXT NOT NULL DEFAULT '',
  FOREIGN KEY (report_id) REFERENCES blood_reports(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_blood_report_components_report
  ON blood_report_components(report_id, id);

CREATE TABLE IF NOT EXISTS diet_assessments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  patient_id INTEGER NOT NULL,
  report_id INTEGER,
  ruleset_version TEXT NOT NULL,
  assessment_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
  FOREIGN KEY (report_id) REFERENCES blood_reports(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_diet_assessments_patient_date
  ON diet_assessments(patient_id, created_at DESC);
