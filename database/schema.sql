-- NutriAdapt Adaptive AI Diet Planner — SQLite Relational Schema
-- Optimized with B-tree indexes for fast patient & meal plan retrieval

PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS patients (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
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
  regional_cuisine TEXT NOT NULL DEFAULT 'north_indian',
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
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_patients_email ON patients(email);
CREATE INDEX IF NOT EXISTS idx_patients_phone ON patients(phone);
CREATE INDEX IF NOT EXISTS idx_patients_name ON patients(full_name);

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
