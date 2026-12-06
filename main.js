/**
 * main.js — Entry point for NutriAdapt (Adaptive AI Diet Planner).
 * Serves the static application in ./frontend over HTTP, exposes SQLite-backed
 * patient profile & meal plan APIs via ./database/db.js, and launches the browser.
 */

'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { exec } = require('node:child_process');
const db = require('./database/db');

const FRONTEND_DIR = path.join(__dirname, 'frontend');
const HOST = process.env.HOST || '127.0.0.1';
const DEFAULT_PORT = Number(process.env.PORT) || parsePortArg() || 3000;
const SHOULD_OPEN = !process.argv.includes('--no-open') && !process.env.CI;

// Load shared NutriData catalog & calculators without duplicating logic
const dataSandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(FRONTEND_DIR, 'js', 'data.js'), 'utf8'), dataSandbox);
const NutriData = dataSandbox.window.NutriData;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
};

function parsePortArg() {
  const idx = process.argv.findIndex((a) => a === '--port' || a.startsWith('--port='));
  if (idx === -1) return null;
  const arg = process.argv[idx];
  const raw = arg.includes('=') ? arg.split('=')[1] : process.argv[idx + 1];
  const num = Number(raw);
  return Number.isInteger(num) && num > 0 && num < 65536 ? num : null;
}

function openBrowser(url) {
  if (process.platform === 'win32') {
    exec(`start "" "${url}"`);
  } else if (process.platform === 'darwin') {
    exec(`open "${url}"`);
  } else {
    exec(`xdg-open "${url}"`);
  }
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(payload));
}

function sendError(res, statusCode, message) {
  res.writeHead(statusCode, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(message);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 2 * 1024 * 1024) {
        reject(new Error('Payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function buildDefaultSeed() {
  const user = {
    name: 'Maya Lin',
    email: 'maya.lin@nutriadapt.ai',
    avatarColor: '#059669',
    age: 29,
    sex: 'female',
    heightCm: 168,
    weightKg: 64,
    targetWeightKg: 61,
    activityFactor: 1.55,
    goal: 'balance',
    dietStyle: 'balanced',
    mealsPerDay: 4,
    targetCalories: 2150,
    excludedAllergens: []
  };
  const calc = NutriData.calculateBMR_TDEE(user);
  user.targetCalories = calc.targetCalories;
  const weekPlan = NutriData.buildAdaptivePlan(user);
  const groceries = NutriData.generateGroceriesFromPlan(weekPlan);
  return {
    user,
    settings: {
      theme: 'light',
      accent: 'emerald',
      compact: false,
      units: 'metric',
      aiWorkout: true,
      hydrationAlerts: true,
      waterGoal: 8
    },
    weekPlan,
    groceries
  };
}

async function handleApi(req, res, pathname) {
  try {
    // Health & DB info
    if (req.method === 'GET' && pathname === '/api/health') {
      return sendJson(res, 200, { ok: true, database: path.basename(db.DB_PATH) });
    }

    // Search patients by name, email, or phone
    if (req.method === 'GET' && pathname === '/api/patients') {
      const urlObj = new URL(req.url, 'http://localhost');
      const q = urlObj.searchParams.get('q') || '';
      return sendJson(res, 200, { patients: db.searchPatients(q) });
    }

    // Auth: Sign Up (creates patient row + preferences + plan + groceries in SQLite)
    if (req.method === 'POST' && pathname === '/api/auth/signup') {
      const body = await readJsonBody(req);
      const profile = body.profile || {};
      if (!profile.name || !profile.email || !body.password) {
        return sendJson(res, 400, { error: 'Name, email, and password are required.' });
      }
      const calc = NutriData.calculateBMR_TDEE(profile);
      profile.targetCalories = profile.targetCalories || calc.targetCalories;
      const weekPlan = body.weekPlan || NutriData.buildAdaptivePlan(profile);
      const groceries = body.groceries || NutriData.generateGroceriesFromPlan(weekPlan);

      const bundle = db.createPatient({
        profile,
        password: body.password,
        settings: body.settings,
        weekPlan,
        groceries
      });
      return sendJson(res, 201, bundle);
    }

    // Auth: Log In
    if (req.method === 'POST' && pathname === '/api/auth/login') {
      const body = await readJsonBody(req);
      if (!body.email || !body.password) {
        return sendJson(res, 400, { error: 'Email and password are required.' });
      }
      const bundle = db.authenticatePatient(body.email, body.password);
      if (bundle === null) {
        return sendJson(res, 404, { error: 'No patient profile found for that email. Please sign up first.' });
      }
      if (bundle === false) {
        return sendJson(res, 401, { error: 'Incorrect password.' });
      }
      return sendJson(res, 200, bundle);
    }

    // Auth: Demo patient (persisted in SQLite)
    if (req.method === 'POST' && pathname === '/api/auth/demo') {
      const bundle = db.getOrSeedDemoPatient(buildDefaultSeed);
      return sendJson(res, 200, bundle);
    }

    // Patient-scoped routes: /api/patients/:id/...
    const match = pathname.match(/^\/api\/patients\/(\d+)(?:\/(.*))?$/);
    if (!match) {
      return sendJson(res, 404, { error: 'API route not found' });
    }

    const patientId = Number(match[1]);
    const subRoute = match[2] || '';

    if (req.method === 'GET' && subRoute === 'state') {
      const bundle = db.getFullPatientBundle(patientId);
      if (!bundle) return sendJson(res, 404, { error: 'Patient not found' });
      return sendJson(res, 200, bundle);
    }

    if (req.method === 'PUT' && subRoute === 'profile') {
      const body = await readJsonBody(req);
      const updated = db.updatePatientProfile(patientId, body);
      if (!updated) return sendJson(res, 404, { error: 'Patient not found' });
      return sendJson(res, 200, { user: updated });
    }

    if (req.method === 'PUT' && subRoute === 'settings') {
      const body = await readJsonBody(req);
      const settings = db.updatePatientSettings(patientId, body);
      return sendJson(res, 200, { settings });
    }

    if (req.method === 'PUT' && subRoute === 'plan') {
      const body = await readJsonBody(req);
      if (body.weekPlan) db.replaceMealPlan(patientId, body.weekPlan);
      if (body.groceries) db.replaceGroceries(patientId, body.groceries);
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === 'PATCH' && subRoute === 'meals') {
      const body = await readJsonBody(req);
      if (body.uid) {
        db.toggleMealEaten(patientId, body.uid, body.eaten);
      }
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === 'PUT' && subRoute === 'water') {
      const body = await readJsonBody(req);
      db.updateWaterGlasses(patientId, body.waterGlasses);
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === 'PUT' && subRoute === 'groceries') {
      const body = await readJsonBody(req);
      db.replaceGroceries(patientId, body.groceries || []);
      return sendJson(res, 200, { ok: true });
    }

    return sendJson(res, 404, { error: 'API route not found' });
  } catch (err) {
    if (err && err.code === 'EMAIL_EXISTS') {
      return sendJson(res, 409, { error: err.message });
    }
    return sendJson(res, 500, { error: err.message || 'Internal server error' });
  }
}

function resolveRequestPath(urlPath) {
  let cleanPath = '/';
  try {
    cleanPath = decodeURIComponent((urlPath || '/').split('?')[0]);
  } catch {
    return null;
  }

  const relativePath = cleanPath === '/' ? 'index.html' : cleanPath.replace(/^\/+/, '');
  const resolved = path.resolve(FRONTEND_DIR, relativePath);

  if (resolved !== FRONTEND_DIR && !resolved.startsWith(FRONTEND_DIR + path.sep)) {
    return null;
  }
  return resolved;
}

function handleRequest(req, res) {
  const pathname = (req.url || '/').split('?')[0];
  if (pathname.startsWith('/api/')) {
    return handleApi(req, res, pathname);
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return sendError(res, 405, 'Method Not Allowed');
  }

  let filePath = resolveRequestPath(req.url);
  if (!filePath) {
    return sendError(res, 403, 'Forbidden');
  }

  fs.stat(filePath, (err, stats) => {
    if (err) {
      if (!path.extname(filePath)) {
        filePath = path.join(FRONTEND_DIR, 'index.html');
        return streamFile(filePath, req.method, res);
      }
      return sendError(res, 404, 'Not Found');
    }

    if (stats.isDirectory()) {
      filePath = path.join(filePath, 'index.html');
    }
    return streamFile(filePath, req.method, res);
  });
}

function streamFile(filePath, method, res) {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';

  fs.readFile(filePath, (err, data) => {
    if (err) {
      return sendError(res, 404, 'Not Found');
    }
    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': 'no-cache'
    });
    if (method === 'HEAD') {
      return res.end();
    }
    return res.end(data);
  });
}

function startServer(port, attemptsLeft = 10) {
  const server = http.createServer(handleRequest);

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE' && attemptsLeft > 0) {
      startServer(port + 1, attemptsLeft - 1);
      return;
    }
    console.error('Failed to start NutriAdapt server:', err.message);
    process.exit(1);
  });

  server.listen(port, HOST, () => {
    const url = `http://${HOST}:${port}`;
    console.log(`NutriAdapt running at ${url}`);
    console.log(`Serving frontend from: ${FRONTEND_DIR}`);
    console.log(`SQLite database ready: ${db.DB_PATH}`);
    console.log('Press Ctrl+C to stop.');

    if (SHOULD_OPEN) {
      openBrowser(url);
    }
  });

  const shutdown = () => {
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startServer(DEFAULT_PORT);
