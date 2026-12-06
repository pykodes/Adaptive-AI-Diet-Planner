/**
 * database/db.js — SQLite storage engine for NutriAdapt patient profiles,
 * preferences, meal plans, hydration logs, and grocery lists.
 * Uses Node.js built-in node:sqlite (DatabaseSync) with WAL & indexed tables.
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const DB_PATH = path.join(__dirname, 'nutriadapt.sqlite');
const SCHEMA_PATH = path.join(__dirname, 'schema.sql');

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA synchronous = NORMAL;');
db.exec('PRAGMA foreign_keys = ON;');
db.exec(fs.readFileSync(SCHEMA_PATH, 'utf8'));

// Safely migrate existing nutriadapt.sqlite if new columns are missing
(function ensurePatientColumns() {
  const existingCols = new Set(db.prepare('PRAGMA table_info(patients)').all().map((c) => c.name));
  const additions = [
    ['regional_cuisine', "TEXT NOT NULL DEFAULT 'north_indian'"],
    ['whey_protein', 'INTEGER NOT NULL DEFAULT 0'],
    ['pace', "TEXT NOT NULL DEFAULT 'easy'"],
    ['bmi', 'REAL NOT NULL DEFAULT 22.7'],
    ['health_conditions', "TEXT NOT NULL DEFAULT '[\"none\"]'"]
  ];
  for (const [col, def] of additions) {
    if (!existingCols.has(col)) {
      db.exec(`ALTER TABLE patients ADD COLUMN ${col} ${def};`);
    }
  }
})();

/* --------------------------------------------------------------------------
   PASSWORD HASHING (scrypt + timingSafeEqual)
   -------------------------------------------------------------------------- */
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const derived = crypto.scryptSync(String(password), salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

/* --------------------------------------------------------------------------
   ROW MAPPERS
   -------------------------------------------------------------------------- */
function mapPatientRow(row) {
  if (!row) return null;
  let allergies = [];
  let healthConditions = ['none'];
  try {
    allergies = JSON.parse(row.allergies || '[]');
  } catch {
    allergies = [];
  }
  try {
    healthConditions = JSON.parse(row.health_conditions || '["none"]');
  } catch {
    healthConditions = ['none'];
  }
  return {
    id: row.id,
    name: row.full_name,
    email: row.email,
    phone: row.phone,
    age: row.age,
    sex: row.gender,
    dateOfBirth: row.date_of_birth,
    heightCm: row.height_cm,
    weightKg: row.weight_kg,
    targetWeightKg: row.target_weight_kg,
    bloodGroup: row.blood_group,
    activityFactor: row.activity_level,
    goal: row.goal,
    dietStyle: row.diet_style,
    regionalCuisine: row.regional_cuisine || 'north_indian',
    wheyProtein: Boolean(row.whey_protein),
    pace: row.pace || 'easy',
    bmi: row.bmi || 22.7,
    mealsPerDay: row.meals_per_day,
    targetCalories: row.target_calories,
    excludedAllergens: allergies,
    healthConditions,
    medicalConditions: row.medical_conditions,
    emergencyContact: row.emergency_contact,
    address: row.address,
    avatarColor: row.avatar_color,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function mapPrefsRow(row) {
  if (!row) {
    return {
      theme: 'light',
      accent: 'emerald',
      compact: false,
      units: 'metric',
      aiWorkout: true,
      hydrationAlerts: true,
      waterGoal: 8
    };
  }
  return {
    theme: row.theme,
    accent: row.accent,
    compact: Boolean(row.compact),
    units: row.units,
    aiWorkout: Boolean(row.ai_workout),
    hydrationAlerts: Boolean(row.hydration_alerts),
    waterGoal: row.water_goal
  };
}

/* --------------------------------------------------------------------------
   PREPARED STATEMENTS
   -------------------------------------------------------------------------- */
const stmts = {
  getPatientById: db.prepare('SELECT * FROM patients WHERE id = ?'),
  getPatientByEmail: db.prepare('SELECT * FROM patients WHERE email = ?'),
  getPatientByPhone: db.prepare('SELECT * FROM patients WHERE phone = ?'),
  searchPatients: db.prepare(
    'SELECT id, full_name, email, phone, age, gender, goal, target_calories FROM patients WHERE full_name LIKE ? OR email LIKE ? OR phone LIKE ? ORDER BY id DESC LIMIT 25'
  ),
  insertPatient: db.prepare(`
    INSERT INTO patients (
      full_name, email, phone, password_hash, age, gender, date_of_birth,
      height_cm, weight_kg, target_weight_kg, blood_group, activity_level,
      goal, diet_style, regional_cuisine, whey_protein, pace, bmi,
      meals_per_day, target_calories, allergies, health_conditions,
      medical_conditions, emergency_contact, address, avatar_color
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `),
  updatePatient: db.prepare(`
    UPDATE patients SET
      full_name = ?, email = ?, phone = ?, age = ?, gender = ?, date_of_birth = ?,
      height_cm = ?, weight_kg = ?, target_weight_kg = ?, blood_group = ?,
      activity_level = ?, goal = ?, diet_style = ?, regional_cuisine = ?,
      whey_protein = ?, pace = ?, bmi = ?, meals_per_day = ?,
      target_calories = ?, allergies = ?, health_conditions = ?, medical_conditions = ?,
      emergency_contact = ?, address = ?, avatar_color = ?,
      updated_at = datetime('now')
    WHERE id = ?
  `),
  getPrefs: db.prepare('SELECT * FROM patient_preferences WHERE patient_id = ?'),
  upsertPrefs: db.prepare(`
    INSERT INTO patient_preferences (patient_id, theme, accent, compact, units, ai_workout, hydration_alerts, water_goal)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(patient_id) DO UPDATE SET
      theme = excluded.theme,
      accent = excluded.accent,
      compact = excluded.compact,
      units = excluded.units,
      ai_workout = excluded.ai_workout,
      hydration_alerts = excluded.hydration_alerts,
      water_goal = excluded.water_goal
  `),
  getMealPlans: db.prepare('SELECT * FROM meal_plans WHERE patient_id = ? ORDER BY id ASC'),
  deleteMealPlans: db.prepare('DELETE FROM meal_plans WHERE patient_id = ?'),
  insertMealPlanRow: db.prepare(`
    INSERT INTO meal_plans (patient_id, day_of_week, uid, meal_id, slot, name, image, calories, protein, carbs, fat, fiber, prep_mins, eaten)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `),
  updateMealEaten: db.prepare('UPDATE meal_plans SET eaten = ? WHERE patient_id = ? AND uid = ?'),
  getWater: db.prepare('SELECT water_glasses FROM daily_logs WHERE patient_id = ? AND log_date = ?'),
  upsertWater: db.prepare(`
    INSERT INTO daily_logs (patient_id, log_date, water_glasses)
    VALUES (?, ?, ?)
    ON CONFLICT(patient_id, log_date) DO UPDATE SET water_glasses = excluded.water_glasses
  `),
  getGroceries: db.prepare('SELECT * FROM grocery_items WHERE patient_id = ? ORDER BY id ASC'),
  deleteGroceries: db.prepare('DELETE FROM grocery_items WHERE patient_id = ?'),
  insertGrocery: db.prepare(`
    INSERT INTO grocery_items (patient_id, item_uid, name, aisle, qty_count, checked)
    VALUES (?, ?, ?, ?, ?, ?)
  `)
};

/* --------------------------------------------------------------------------
   PUBLIC API FUNCTIONS
   -------------------------------------------------------------------------- */
function runInTransaction(fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function replaceMealPlan(patientId, weekPlan) {
  runInTransaction(() => {
    stmts.deleteMealPlans.run(patientId);
    for (const [day, meals] of Object.entries(weekPlan || {})) {
      for (const m of meals || []) {
        stmts.insertMealPlanRow.run(
          patientId,
          day,
          String(m.uid),
          String(m.mealId || 'custom'),
          String(m.slot || 'Snack'),
          String(m.name),
          String(m.image || 'assets/snack-matcha-citrus.jpg'),
          Math.round(Number(m.calories) || 0),
          Math.round(Number(m.protein) || 0),
          Math.round(Number(m.carbs) || 0),
          Math.round(Number(m.fat) || 0),
          Math.round(Number(m.fiber) || 8),
          Math.round(Number(m.prepMins) || 10),
          m.eaten ? 1 : 0
        );
      }
    }
  });
}

function replaceGroceries(patientId, groceries) {
  runInTransaction(() => {
    stmts.deleteGroceries.run(patientId);
    for (const g of groceries || []) {
      stmts.insertGrocery.run(
        patientId,
        String(g.id),
        String(g.name),
        String(g.aisle || 'Produce'),
        Math.round(Number(g.count) || 1),
        g.checked ? 1 : 0
      );
    }
  });
}

function getFullPatientBundle(patientId) {
  const row = stmts.getPatientById.get(patientId);
  if (!row) return null;

  const user = mapPatientRow(row);
  const settings = mapPrefsRow(stmts.getPrefs.get(patientId));

  const mealRows = stmts.getMealPlans.all(patientId);
  const weekPlan = { Mon: [], Tue: [], Wed: [], Thu: [], Fri: [], Sat: [], Sun: [] };
  for (const mr of mealRows) {
    if (!weekPlan[mr.day_of_week]) weekPlan[mr.day_of_week] = [];
    weekPlan[mr.day_of_week].push({
      uid: mr.uid,
      mealId: mr.meal_id,
      slot: mr.slot,
      name: mr.name,
      image: mr.image,
      calories: mr.calories,
      protein: mr.protein,
      carbs: mr.carbs,
      fat: mr.fat,
      fiber: mr.fiber,
      prepMins: mr.prep_mins,
      eaten: Boolean(mr.eaten)
    });
  }

  const waterRow = stmts.getWater.get(patientId, todayKey());
  const waterGlasses = waterRow ? waterRow.water_glasses : 5;

  const groceries = stmts.getGroceries.all(patientId).map((g) => ({
    id: g.item_uid,
    name: g.name,
    aisle: g.aisle,
    count: g.qty_count,
    checked: Boolean(g.checked)
  }));

  return { user, settings, weekPlan, waterGlasses, groceries };
}

function createPatient({ profile, password, settings, weekPlan, groceries }) {
  const existing = stmts.getPatientByEmail.get(String(profile.email).trim());
  if (existing) {
    const err = new Error('An account with this email already exists.');
    err.code = 'EMAIL_EXISTS';
    throw err;
  }

  const pwHash = hashPassword(password || 'nutriadapt123');
  const patientId = runInTransaction(() => {
    const res = stmts.insertPatient.run(
      String(profile.name || 'New Patient').trim(),
      String(profile.email).trim().toLowerCase(),
      String(profile.phone || '').trim(),
      pwHash,
      Number(profile.age) || 29,
      String(profile.sex || 'female'),
      String(profile.dateOfBirth || ''),
      Number(profile.heightCm) || 170,
      Number(profile.weightKg) || 70,
      Number(profile.targetWeightKg) || Number(profile.weightKg) || 68,
      String(profile.bloodGroup || ''),
      Number(profile.activityFactor) || 1.55,
      String(profile.goal || 'balance'),
      String(profile.dietStyle || 'vegetarian'),
      String(profile.regionalCuisine || 'north_indian'),
      profile.wheyProtein ? 1 : 0,
      String(profile.pace || 'easy'),
      Number(profile.bmi) || 22.7,
      Number(profile.mealsPerDay) || 5,
      Number(profile.targetCalories) || 2150,
      JSON.stringify(profile.excludedAllergens || []),
      JSON.stringify(profile.healthConditions || ['none']),
      String(profile.medicalConditions || ''),
      String(profile.emergencyContact || ''),
      String(profile.address || ''),
      String(profile.avatarColor || '#059669')
    );
    const id = Number(res.lastInsertRowid);
    const s = settings || {};
    stmts.upsertPrefs.run(
      id,
      s.theme || 'light',
      s.accent || 'emerald',
      s.compact ? 1 : 0,
      s.units || 'metric',
      s.aiWorkout === false ? 0 : 1,
      s.hydrationAlerts === false ? 0 : 1,
      Number(s.waterGoal) || 8
    );
    stmts.upsertWater.run(id, todayKey(), 5);
    return id;
  });

  if (weekPlan) replaceMealPlan(patientId, weekPlan);
  if (groceries) replaceGroceries(patientId, groceries);
  return getFullPatientBundle(patientId);
}

function authenticatePatient(email, password) {
  const row = stmts.getPatientByEmail.get(String(email || '').trim().toLowerCase());
  if (!row) return null;
  if (!verifyPassword(password, row.password_hash)) return false;
  return getFullPatientBundle(row.id);
}

function getOrSeedDemoPatient(defaultSeedFactory) {
  const demoEmail = 'maya.lin@nutriadapt.ai';
  const existing = stmts.getPatientByEmail.get(demoEmail);
  if (existing) {
    return getFullPatientBundle(existing.id);
  }
  const seed = defaultSeedFactory();
  return createPatient({
    profile: Object.assign({}, seed.user, {
      phone: '+1 (415) 890-3412',
      dateOfBirth: '1997-04-18',
      bloodGroup: 'O+',
      medicalConditions: 'None',
      emergencyContact: 'David Lin (+1 415 555 0198)',
      address: '742 Valencia St, San Francisco, CA'
    }),
    password: 'demo-user-2026',
    settings: seed.settings,
    weekPlan: seed.weekPlan,
    groceries: seed.groceries
  });
}

function updatePatientProfile(patientId, profile) {
  const current = stmts.getPatientById.get(patientId);
  if (!current) return null;

  stmts.updatePatient.run(
    String(profile.name ?? current.full_name).trim(),
    String(profile.email ?? current.email).trim().toLowerCase(),
    String(profile.phone ?? current.phone).trim(),
    Number(profile.age ?? current.age),
    String(profile.sex ?? current.gender),
    String(profile.dateOfBirth ?? current.date_of_birth),
    Number(profile.heightCm ?? current.height_cm),
    Number(profile.weightKg ?? current.weight_kg),
    Number(profile.targetWeightKg ?? current.target_weight_kg),
    String(profile.bloodGroup ?? current.blood_group),
    Number(profile.activityFactor ?? current.activity_level),
    String(profile.goal ?? current.goal),
    String(profile.dietStyle ?? current.diet_style),
    String(profile.regionalCuisine ?? current.regional_cuisine ?? 'north_indian'),
    profile.wheyProtein !== undefined ? (profile.wheyProtein ? 1 : 0) : current.whey_protein,
    String(profile.pace ?? current.pace ?? 'easy'),
    Number(profile.bmi ?? current.bmi ?? 22.7),
    Number(profile.mealsPerDay ?? current.meals_per_day),
    Number(profile.targetCalories ?? current.target_calories),
    JSON.stringify(profile.excludedAllergens ?? JSON.parse(current.allergies || '[]')),
    JSON.stringify(profile.healthConditions ?? JSON.parse(current.health_conditions || '["none"]')),
    String(profile.medicalConditions ?? current.medical_conditions),
    String(profile.emergencyContact ?? current.emergency_contact),
    String(profile.address ?? current.address),
    String(profile.avatarColor ?? current.avatar_color),
    patientId
  );

  return mapPatientRow(stmts.getPatientById.get(patientId));
}

function updatePatientSettings(patientId, s) {
  stmts.upsertPrefs.run(
    patientId,
    s.theme || 'light',
    s.accent || 'emerald',
    s.compact ? 1 : 0,
    s.units || 'metric',
    s.aiWorkout === false ? 0 : 1,
    s.hydrationAlerts === false ? 0 : 1,
    Number(s.waterGoal) || 8
  );
  return mapPrefsRow(stmts.getPrefs.get(patientId));
}

function updateWaterGlasses(patientId, glasses) {
  stmts.upsertWater.run(patientId, todayKey(), Math.max(0, Math.round(Number(glasses) || 0)));
}

function toggleMealEaten(patientId, uid, eaten) {
  stmts.updateMealEaten.run(eaten ? 1 : 0, patientId, String(uid));
}

function searchPatients(query) {
  const q = `%${String(query || '').trim()}%`;
  return stmts.searchPatients.all(q, q, q);
}

module.exports = {
  DB_PATH,
  getFullPatientBundle,
  createPatient,
  authenticatePatient,
  getOrSeedDemoPatient,
  updatePatientProfile,
  updatePatientSettings,
  replaceMealPlan,
  replaceGroceries,
  updateWaterGlasses,
  toggleMealEaten,
  searchPatients,
  getPatientByPhone: (phone) => mapPatientRow(stmts.getPatientByPhone.get(String(phone || '').trim()))
};
