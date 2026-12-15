(function (global) {
  'use strict';

  const D = global.NutriData;
  const C = global.NutriCharts;

  const STORAGE_KEY = 'nutriadapt_app_state_v1';
  const ACCOUNTS_KEY = 'nutriadapt_accounts_v1';
  const API_ENABLED = typeof global.location !== 'undefined' && global.location.protocol.startsWith('http');

  async function apiRequest(endpoint, options) {
    if (!API_ENABLED) return null;
    const requestOptions = Object.assign({}, options || {});
    const headers = Object.assign({}, requestOptions.headers || {});
    const isFormData = typeof global.FormData !== 'undefined' && requestOptions.body instanceof global.FormData;
    const contentTypeKey = Object.keys(headers).find((key) => key.toLowerCase() === 'content-type');
    if (isFormData && contentTypeKey) {
      delete headers[contentTypeKey];
    } else if (!isFormData && !contentTypeKey) {
      headers['Content-Type'] = 'application/json';
    }
    requestOptions.headers = headers;
    const res = await fetch(endpoint, requestOptions);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function applyServerBundle(bundle) {
    if (!bundle || !bundle.user) return;
    state.user = Object.assign(createDefaultUser(), bundle.user);
    if (bundle.settings) state.settings = Object.assign({}, state.settings, bundle.settings);
    if (bundle.weekPlan) state.weekPlan = bundle.weekPlan;
    if (Array.isArray(bundle.groceries)) state.groceries = bundle.groceries;
    if (typeof bundle.waterGlasses === 'number') state.waterGlasses = bundle.waterGlasses;
    state.isAuthenticated = true;
    applyThemeAndPrefs();
    saveState();
  }

  function syncPlanToDb() {
    if (!API_ENABLED || !state.user || !state.user.id) return;
    apiRequest(`/api/patients/${state.user.id}/plan`, {
      method: 'PUT',
      body: JSON.stringify({ weekPlan: state.weekPlan, groceries: state.groceries })
    }).catch((err) => showToast(`Could not save your plan: ${err.message}`));
  }

  function syncSettingsToDb() {
    if (!API_ENABLED || !state.user || !state.user.id) return;
    apiRequest(`/api/patients/${state.user.id}/settings`, {
      method: 'PUT',
      body: JSON.stringify(state.settings)
    }).catch((err) => showToast(`Could not save your settings: ${err.message}`));
  }

  function syncWaterToDb() {
    if (!API_ENABLED || !state.user || !state.user.id) return;
    apiRequest(`/api/patients/${state.user.id}/water`, {
      method: 'PUT',
      body: JSON.stringify({ waterGlasses: state.waterGlasses })
    }).catch((err) => showToast(`Could not save your water log: ${err.message}`));
  }

  function syncGroceriesToDb() {
    if (!API_ENABLED || !state.user || !state.user.id) return;
    apiRequest(`/api/patients/${state.user.id}/groceries`, {
      method: 'PUT',
      body: JSON.stringify({ groceries: state.groceries })
    }).catch((err) => showToast(`Could not save your grocery list: ${err.message}`));
  }

  const DAY_FULL = {
    Mon: 'Monday',
    Tue: 'Tuesday',
    Wed: 'Wednesday',
    Thu: 'Thursday',
    Fri: 'Friday',
    Sat: 'Saturday',
    Sun: 'Sunday'
  };

  const VIEW_META = {
    dashboard: { title: 'Dashboard', subtitle: 'Adaptive Daily Summary & Live Telemetry' },
    planner: { title: 'AI Meal Planner', subtitle: '7-Day Adaptive Schedule & Smart Swaps' },
    'blood-reports': { title: 'Blood Reports', subtitle: 'Extract, review, and store patient lab results' },
    analytics: { title: 'Dietary Charts', subtitle: 'Macronutrient, Timing & Micronutrient Analytics' },
    grocery: { title: 'Smart Grocery List', subtitle: 'Auto-compiled by supermarket aisle' },
    profile: { title: 'Profile & Diet Prediction', subtitle: '5-Step Personalized Plate Builder & SQLite Patient Record' },
    settings: { title: 'Settings', subtitle: 'Theme, Units, AI Calibration & Data' }
  };

  let state = loadState();
  let toastTimer = null;
  let pendingBloodReport = null;

  /* ------------------------------------------------------------------------
     STATE INITIALIZATION & PERSISTENCE
     ------------------------------------------------------------------------ */
  function createDefaultUser(overrides) {
    const base = {
      id: null,
      name: 'Maya Lin',
      email: 'maya.lin@nutriadapt.ai',
      phone: '+1 (415) 890-3412',
      dateOfBirth: '1997-04-18',
      bloodGroup: 'O+',
      medicalConditions: 'None',
      emergencyContact: 'David Lin (+1 415 555 0198)',
      address: '742 Valencia St, San Francisco, CA',
      avatarColor: '#059669',
      age: 29,
      sex: 'female',
      heightCm: 168,
      weightKg: 64,
      targetWeightKg: 61,
      activityFactor: 1.55,
      goal: 'balance',
      dietStyle: 'vegetarian',
      regionalCuisine: 'north_indian',
      wheyProtein: false,
      pace: 'easy',
      bmi: 22.7,
      mealsPerDay: 5,
      targetCalories: 2150,
      excludedAllergens: [],
      healthConditions: ['none']
    };
    const merged = Object.assign({}, base, overrides || {});
    const calc = D.calculateBMR_TDEE(merged);
    if (!overrides || !overrides.targetCalories) {
      merged.targetCalories = calc.targetCalories;
    }
    return merged;
  }

  function createDefaultState(userOverrides) {
    const user = createDefaultUser(userOverrides);
    const weekPlan = D.buildAdaptivePlan(user);
    return {
      isAuthenticated: false,
      activeView: 'dashboard',
      selectedDay: 'Mon',
      landingPreset: 'balance',
      groceryRemainingOnly: false,
      waterGlasses: 5,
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
      groceries: D.generateGroceriesFromPlan(weekPlan),
      weeklySeries: JSON.parse(JSON.stringify(D.DEFAULT_WEEKLY_SERIES))
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      const initial = createDefaultState();
      if (parsed && typeof parsed === 'object') {
        if (VIEW_META[parsed.activeView]) initial.activeView = parsed.activeView;
        if (typeof parsed.landingPreset === 'string') initial.landingPreset = parsed.landingPreset;
        if (typeof parsed.groceryRemainingOnly === 'boolean') initial.groceryRemainingOnly = parsed.groceryRemainingOnly;
        if (parsed.settings && typeof parsed.settings === 'object') {
          initial.settings = Object.assign(initial.settings, parsed.settings);
        }
      }
      localStorage.removeItem(ACCOUNTS_KEY);
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        activeView: initial.activeView,
        landingPreset: initial.landingPreset,
        groceryRemainingOnly: initial.groceryRemainingOnly,
        settings: initial.settings
      }));
      return initial;
    } catch {
      try {
        localStorage.removeItem(ACCOUNTS_KEY);
      } catch {
        // Storage may be disabled by the browser.
      }
      return createDefaultState();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        activeView: state.activeView,
        landingPreset: state.landingPreset,
        groceryRemainingOnly: state.groceryRemainingOnly,
        settings: state.settings
      }));
    } catch {
      // Ignore storage quota errors
    }
  }

  /* ------------------------------------------------------------------------
     UTILITIES
     ------------------------------------------------------------------------ */
  function $(id) {
    return document.getElementById(id);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getInitials(name) {
    const parts = String(name || 'U').trim().split(/\s+/);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function showToast(msg) {
    const toast = $('app-toast');
    if (!toast) return;
    toast.textContent = msg;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.hidden = true;
    }, 3200);
  }

  function applyThemeAndPrefs() {
    const root = document.documentElement;
    root.setAttribute('data-theme', state.settings.theme || 'light');
    root.setAttribute('data-accent', state.settings.accent || 'emerald');
    root.setAttribute('data-compact', state.settings.compact ? 'true' : 'false');
  }

  /* ------------------------------------------------------------------------
     DIALOG POLYFILLS & ACCESSIBLE TABS (Modern Web Guidance)
     ------------------------------------------------------------------------ */
  function setupDialogFallbacks() {
    // 1. Light dismiss fallback when <dialog closedby="any"> is unsupported
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const isOutside = (e, dialog) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      document.querySelectorAll('dialog[closedby="any"]').forEach((dialog) => {
        let pressedOutside = false;
        dialog.addEventListener('pointerdown', (e) => {
          pressedOutside = isOutside(e, dialog);
        });
        dialog.addEventListener('pointerup', (e) => {
          if (pressedOutside && isOutside(e, dialog)) {
            dialog.close();
          }
        });
      });
    }

    // 2. Invoker commands fallback (command="show-modal" / "close")
    if (!('commandForElement' in HTMLButtonElement.prototype)) {
      document.addEventListener('click', (e) => {
        const btn = e.target.closest('button[command][commandfor]');
        if (!btn) return;
        const target = $(btn.getAttribute('commandfor'));
        if (!target || typeof target.showModal !== 'function') return;
        const cmd = btn.getAttribute('command');
        if (cmd === 'show-modal') target.showModal();
        if (cmd === 'close') target.close();
      });
    }

    // 3. Reset returnValue on close
    document.querySelectorAll('dialog').forEach((dlg) => {
      dlg.addEventListener('close', () => {
        dlg.returnValue = '';
      });
    });
  }

  function setAuthTab(mode) {
    const isLogin = mode === 'login';
    const tabLogin = $('tab-login');
    const tabSignup = $('tab-signup');
    const panelLogin = $('panel-login');
    const panelSignup = $('panel-signup');

    tabLogin.setAttribute('aria-selected', String(isLogin));
    tabSignup.setAttribute('aria-selected', String(!isLogin));

    if (isLogin) {
      panelLogin.hidden = false;
      panelSignup.hidden = 'until-found';
      $('auth-dialog-title').textContent = 'Log In to NutriAdapt';
    } else {
      panelSignup.hidden = false;
      panelLogin.hidden = 'until-found';
      $('auth-dialog-title').textContent = 'Create Your NutriAdapt Plan';
    }
  }

  function setupAuthTabs() {
    const tabLogin = $('tab-login');
    const tabSignup = $('tab-signup');
    const panelLogin = $('panel-login');
    const panelSignup = $('panel-signup');

    tabLogin.addEventListener('click', () => setAuthTab('login'));
    tabSignup.addEventListener('click', () => setAuthTab('signup'));

    [tabLogin, tabSignup].forEach((tab) => {
      tab.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          const next = tab === tabLogin ? 'signup' : 'login';
          setAuthTab(next);
          (next === 'login' ? tabLogin : tabSignup).focus();
        }
      });
    });

    panelLogin.addEventListener('beforematch', () => setAuthTab('login'));
    panelSignup.addEventListener('beforematch', () => setAuthTab('signup'));

    // Password reveal buttons
    document.querySelectorAll('.toggle-pw-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const input = $(btn.dataset.target);
        if (!input) return;
        const showing = input.type === 'text';
        input.type = showing ? 'password' : 'text';
        btn.setAttribute('aria-pressed', String(!showing));
        btn.textContent = showing ? 'Show' : 'Hide';
        btn.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
      });
    });
  }

  /* ------------------------------------------------------------------------
     LANDING PAGE RENDERING & INTERACTIONS
     ------------------------------------------------------------------------ */
  function renderLandingCharts() {
    const preset = D.GOAL_PRESETS[state.landingPreset] || D.GOAL_PRESETS.balance;
    const pG = Math.round((preset.calories * (preset.proteinPct / 100)) / 4);
    const cG = Math.round((preset.calories * (preset.carbsPct / 100)) / 4);
    const fG = Math.round((preset.calories * (preset.fatPct / 100)) / 9);

    $('landing-preset-note').textContent = preset.note;
    $('landing-preset-gl').textContent = preset.glycemicIndex + ' GL';

    C.renderMacroDonut($('landing-donut-chart'), {
      protein: pG,
      carbs: cG,
      fat: fG,
      centerValue: preset.calories.toLocaleString(),
      centerLabel: 'kcal / day',
      dark: true,
      size: 196
    });

    $('landing-macro-legend').innerHTML = `
      <div class="macro-legend__item">
        <div style="display:flex;align-items:center;gap:0.6rem;">
          <span class="macro-dot" style="background:#10b981;"></span>
          <span>Protein (${preset.proteinPct}%)</span>
        </div>
        <strong class="mono">${pG}g</strong>
      </div>
      <div class="macro-legend__item">
        <div style="display:flex;align-items:center;gap:0.6rem;">
          <span class="macro-dot" style="background:#f59e0b;"></span>
          <span>Complex Carbs (${preset.carbsPct}%)</span>
        </div>
        <strong class="mono">${cG}g</strong>
      </div>
      <div class="macro-legend__item">
        <div style="display:flex;align-items:center;gap:0.6rem;">
          <span class="macro-dot" style="background:#f43f5e;"></span>
          <span>Healthy Fats (${preset.fatPct}%)</span>
        </div>
        <strong class="mono">${fG}g</strong>
      </div>
      <div class="macro-legend__item">
        <div style="display:flex;align-items:center;gap:0.6rem;">
          <span class="macro-dot" style="background:#38bdf8;"></span>
          <span>Fiber Target</span>
        </div>
        <strong class="mono">${preset.fiberG}g</strong>
      </div>
    `;

    C.renderAdaptiveCurveChart($('landing-curve-chart'), D.DEFAULT_WEEKLY_SERIES, { dark: true });
  }

  function updateLandingCalculator() {
    const calc = D.calculateBMR_TDEE({
      weightKg: $('calc-weight').value,
      heightCm: $('calc-height').value,
      age: $('calc-age').value,
      activityFactor: $('calc-activity').value,
      goal: $('calc-goal').value,
      sex: 'female'
    });

    $('calc-bmr-tdee').textContent = `BMR ${calc.bmr.toLocaleString()} · TDEE ${calc.tdee.toLocaleString()}`;
    $('calc-target-cal').textContent = `${calc.targetCalories.toLocaleString()} kcal`;
    $('calc-p').textContent = `${calc.proteinG}g`;
    $('calc-c').textContent = `${calc.carbsG}g`;
    $('calc-f').textContent = `${calc.fatG}g`;
    return calc;
  }

  function setupLandingEvents() {
    document.querySelectorAll('.preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.landingPreset = btn.dataset.preset;
        document.querySelectorAll('.preset-btn').forEach((b) => {
          b.setAttribute('aria-pressed', String(b === btn));
        });
        renderLandingCharts();
      });
    });

    ['calc-weight', 'calc-height', 'calc-age', 'calc-activity', 'calc-goal'].forEach((id) => {
      const el = $(id);
      if (el) el.addEventListener('input', updateLandingCalculator);
    });

    const openAuth = (mode) => {
      setAuthTab(mode);
      $('auth-dialog').showModal();
    };

    $('landing-predictor-btn').addEventListener('click', openDietPredictor);
    $('hero-predictor-btn').addEventListener('click', openDietPredictor);
    $('open-login-btn').addEventListener('click', () => openAuth('login'));
    $('footer-login-btn').addEventListener('click', () => openAuth('login'));
    $('open-signup-btn').addEventListener('click', () => openAuth('signup'));
    $('hero-signup-btn').addEventListener('click', () => openAuth('signup'));
    $('footer-signup-btn').addEventListener('click', () => openAuth('signup'));

    $('calc-apply-signup-btn').addEventListener('click', () => {
      $('signup-goal').value = $('calc-goal').value;
      openAuth('signup');
    });

    $('hero-demo-btn').addEventListener('click', enterDemoAccount);
    $('modal-demo-btn').addEventListener('click', () => {
      $('auth-dialog').close();
      enterDemoAccount();
    });

    $('landing-return-app-btn').addEventListener('click', () => {
      showAppWorkspace();
    });

    $('landing-theme-btn').addEventListener('click', toggleTheme);
  }

  /* ------------------------------------------------------------------------
     AUTHENTICATION FLOW
     ------------------------------------------------------------------------ */
  async function enterDemoAccount() {
    if (!API_ENABLED) {
      showToast('Start the application server before signing in.');
      return;
    }
    try {
      const bundle = await apiRequest('/api/auth/demo', { method: 'POST', body: '{}' });
      applyServerBundle(bundle);
      showAppWorkspace();
      showToast('Loaded Demo Patient from SQLite (Maya Lin)');
    } catch (err) {
      showToast(err.message);
    }
  }

  function setupAuthForms() {
    $('login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const emailEl = $('login-email');
      const pwEl = $('login-password');
      $('login-email-err').textContent = '';
      $('login-pw-err').textContent = '';

      if (!emailEl.validity.valid) {
        $('login-email-err').textContent = 'Please enter a valid email address.';
        emailEl.focus();
        return;
      }
      if (!pwEl.validity.valid) {
        $('login-pw-err').textContent = 'Enter your password.';
        pwEl.focus();
        return;
      }

      if (!API_ENABLED) {
        $('login-pw-err').textContent = 'Start the application server before signing in.';
        return;
      }

      try {
        const bundle = await apiRequest('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email: emailEl.value.trim(), password: pwEl.value })
        });
        applyServerBundle(bundle);
        $('auth-dialog').close();
        showAppWorkspace();
        showToast(`Welcome back, ${state.user.name}!`);
      } catch (err) {
        $('login-pw-err').textContent = err.message;
        pwEl.focus();
      }
    });

    $('signup-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const nameEl = $('signup-name');
      const emailEl = $('signup-email');
      const phoneEl = $('signup-phone');
      const ageEl = $('signup-age');
      const sexEl = $('signup-sex');
      const pwEl = $('signup-password');
      const errEl = $('signup-err');
      errEl.textContent = '';

      if (!nameEl.value.trim()) {
        errEl.textContent = 'Please enter your full name.';
        nameEl.focus();
        return;
      }
      if (!emailEl.validity.valid) {
        errEl.textContent = 'Please enter a valid email address.';
        emailEl.focus();
        return;
      }
      if (!phoneEl.value.trim()) {
        errEl.textContent = 'Please enter a phone number.';
        phoneEl.focus();
        return;
      }
      if (!pwEl.validity.valid) {
        errEl.textContent = 'Password must be between 8 and 128 characters.';
        pwEl.focus();
        return;
      }

      const fromPredictor = !$('prediction-result-card').hidden;
      const goal = fromPredictor ? state.user.goal : $('signup-goal').value;
      const dietStyle = fromPredictor ? state.user.dietStyle : $('signup-diet').value;
      const calcWeight = fromPredictor ? state.user.weightKg : (Number($('calc-weight').value) || 72);
      const calcHeight = fromPredictor ? state.user.heightCm : (Number($('calc-height').value) || 174);
      const calcAge = Number(ageEl.value) || Number($('calc-age').value) || 29;
      const calcActivity = fromPredictor ? state.user.activityFactor : (Number($('calc-activity').value) || 1.55);

      const userOverrides = {
        name: nameEl.value.trim(),
        email: emailEl.value.trim(),
        phone: phoneEl.value.trim(),
        age: calcAge,
        sex: sexEl.value || 'female',
        heightCm: calcHeight,
        weightKg: calcWeight,
        targetWeightKg: fromPredictor ? state.user.targetWeightKg : (goal === 'cut' ? Math.max(45, calcWeight - 4) : calcWeight),
        activityFactor: calcActivity,
        goal,
        dietStyle,
        regionalCuisine: state.user.regionalCuisine || 'north_indian',
        wheyProtein: Boolean(state.user.wheyProtein),
        pace: state.user.pace || 'easy',
        bmi: state.user.bmi || 22.7,
        healthConditions: state.user.healthConditions || ['none'],
        mealsPerDay: fromPredictor ? 5 : 4,
        targetCalories: fromPredictor ? state.user.targetCalories : undefined
      };

      if (!API_ENABLED) {
        errEl.textContent = 'Start the application server before creating an account.';
        return;
      }

      try {
        const tempState = createDefaultState(userOverrides);
        const bundle = await apiRequest('/api/auth/signup', {
          method: 'POST',
          body: JSON.stringify({
            profile: tempState.user,
            password: pwEl.value,
            settings: state.settings,
            weekPlan: fromPredictor ? state.weekPlan : tempState.weekPlan,
            groceries: fromPredictor ? state.groceries : tempState.groceries
          })
        });
        applyServerBundle(bundle);
        $('auth-dialog').close();
        showAppWorkspace();
        showToast(`Patient #${state.user.id} saved to SQLite (${state.user.targetCalories} kcal)!`);
      } catch (err) {
        errEl.textContent = err.message;
      }
    });
  }

  /* ------------------------------------------------------------------------
     VIEW ROUTING (LANDING <-> APP WORKSPACE)
     ------------------------------------------------------------------------ */
  function showLandingPage() {
    $('landing-view').hidden = false;
    $('app-view').hidden = true;
    $('landing-return-app-btn').hidden = !state.isAuthenticated;
    $('open-login-btn').hidden = state.isAuthenticated;
    $('open-signup-btn').hidden = state.isAuthenticated;
    renderLandingCharts();
    updateLandingCalculator();
  }

  function showAppWorkspace() {
    $('landing-view').hidden = true;
    $('app-view').hidden = false;
    switchAppView(state.activeView || 'dashboard');
    syncHeaderAndProfileUI();
  }

  function switchAppView(viewName) {
    state.activeView = viewName;
    saveState();

    document.querySelectorAll('.app-view').forEach((sec) => {
      sec.hidden = sec.id !== `view-${viewName}`;
    });

    document.querySelectorAll('.sidebar .nav-item[data-view]').forEach((btn) => {
      if (btn.dataset.view === viewName) {
        btn.setAttribute('aria-current', 'page');
      } else {
        btn.removeAttribute('aria-current');
      }
    });

    const meta = VIEW_META[viewName] || VIEW_META.dashboard;
    $('topbar-title').textContent = meta.title;
    $('topbar-subtitle').textContent = meta.subtitle;

    // Close mobile sidebar if open
    $('app-sidebar').classList.remove('is-open');

    if (viewName === 'dashboard') renderDashboard();
    if (viewName === 'planner') renderPlanner();
    if (viewName === 'blood-reports') loadBloodReports();
    if (viewName === 'analytics') renderAnalytics();
    if (viewName === 'grocery') renderGroceryList();
    if (viewName === 'profile') renderProfile();
    if (viewName === 'settings') renderSettings();
  }

  function setBloodReportStatus(message, isError) {
    const status = $('blood-report-status');
    status.textContent = message;
    status.style.color = isError ? 'var(--danger, #dc2626)' : 'var(--ink-muted)';
  }

  function renderBloodReportComponents(components) {
    const rows = components.map((component) => `
      <tr>
        <td><input data-report-field="componentName" aria-label="Component name" value="${escapeHtml(component.componentName || '')}" maxlength="120"></td>
        <td><input data-report-field="resultValue" aria-label="Result value" value="${escapeHtml(component.resultValue || '')}" maxlength="80"></td>
        <td><input data-report-field="unit" aria-label="Unit" value="${escapeHtml(component.unit || '')}" maxlength="40"></td>
        <td><input data-report-field="referenceRange" aria-label="Reference range" value="${escapeHtml(component.referenceRange || '')}" maxlength="80"></td>
        <td>
          <select data-report-field="flag" aria-label="Result flag">
            <option value="" ${!component.flag ? 'selected' : ''}>—</option>
            <option value="HIGH" ${component.flag === 'HIGH' ? 'selected' : ''}>High</option>
            <option value="LOW" ${component.flag === 'LOW' ? 'selected' : ''}>Low</option>
            <option value="ABNORMAL" ${component.flag === 'ABNORMAL' ? 'selected' : ''}>Abnormal</option>
          </select>
        </td>
        <td><button type="button" class="btn btn--ghost btn--sm blood-report-remove-row" aria-label="Remove result">Remove</button></td>
      </tr>
    `).join('');
    $('blood-report-components').innerHTML = `
      <table style="width:100%;min-width:760px;border-collapse:collapse;">
        <thead><tr>
          <th scope="col">Component</th><th scope="col">Result</th><th scope="col">Unit</th>
          <th scope="col">Reference range</th><th scope="col">Flag</th><th scope="col">Action</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
    `;
  }

  function renderBloodReportHistory(reports) {
    $('blood-report-history-count').textContent = `${reports.length} ${reports.length === 1 ? 'report' : 'reports'}`;
    if (!reports.length) {
      $('blood-report-history').innerHTML = '<p style="color:var(--ink-muted);">No reports saved yet.</p>';
      return;
    }

    $('blood-report-history').innerHTML = reports.map((report) => {
      const reportLabel = report.reportDate || report.uploadedAt || 'Date not recorded';
      const componentRows = (report.components || []).map((component) => `
        <tr>
          <td>${escapeHtml(component.componentName)}</td>
          <td>${escapeHtml(component.resultValue)} ${escapeHtml(component.unit)}</td>
          <td>${escapeHtml(component.referenceRange)}</td>
          <td>${escapeHtml(component.flag)}</td>
        </tr>
      `).join('');
      return `
        <details style="padding:0.8rem 0;border-top:1px solid var(--border-subtle);">
          <summary style="cursor:pointer;font-weight:700;">
            ${escapeHtml(report.sourceFilename)} · ${escapeHtml(reportLabel)} · ${(report.components || []).length} results
          </summary>
          <div style="overflow-x:auto;margin-top:0.75rem;">
            <table style="width:100%;min-width:520px;border-collapse:collapse;">
              <thead><tr><th scope="col">Component</th><th scope="col">Result</th><th scope="col">Reference range</th><th scope="col">Flag</th></tr></thead>
              <tbody>${componentRows}</tbody>
            </table>
          </div>
        </details>
      `;
    }).join('');
  }

  async function loadBloodReports() {
    if (!state.user || !state.user.id) return;
    const history = $('blood-report-history');
    try {
      const result = await apiRequest(`/api/patients/${state.user.id}/blood-reports`);
      renderBloodReportHistory(result.reports || []);
    } catch (err) {
      history.textContent = `Could not load blood reports: ${err.message}`;
    }
  }

  async function previewBloodReport(e) {
    e.preventDefault();
    const file = $('blood-report-file').files[0];
    if (!file) {
      setBloodReportStatus('Choose a report file first.', true);
      return;
    }

    pendingBloodReport = null;
    $('blood-report-preview').hidden = true;
    const button = $('blood-report-preview-btn');
    button.disabled = true;
    setBloodReportStatus('Extracting text locally. Larger reports may take a moment.', false);
    try {
      const formData = new FormData();
      formData.append('file', file);
      pendingBloodReport = await apiRequest(
        `/api/patients/${state.user.id}/blood-reports/preview`,
        { method: 'POST', body: formData }
      );
      $('blood-report-preview-filename').textContent = pendingBloodReport.sourceFilename;
      $('blood-report-ocr-text').textContent = pendingBloodReport.ocrText;
      $('blood-report-date').value = '';
      renderBloodReportComponents(
        pendingBloodReport.components.length ? pendingBloodReport.components : [{}]
      );
      $('blood-report-preview').hidden = false;
      setBloodReportStatus(
        `Extracted ${pendingBloodReport.components.length} likely result(s). Review them before saving.`,
        false
      );
    } catch (err) {
      setBloodReportStatus(err.message, true);
    } finally {
      button.disabled = false;
    }
  }

  function getBloodReportDraftComponents() {
    return Array.from(
      $('blood-report-components').querySelectorAll('tbody tr')
    ).map((row) => {
      const getValue = (field) => row.querySelector(`[data-report-field="${field}"]`).value.trim();
      return {
        componentName: getValue('componentName'),
        resultValue: getValue('resultValue'),
        unit: getValue('unit'),
        referenceRange: getValue('referenceRange'),
        flag: getValue('flag'),
      };
    });
  }

  async function saveBloodReport() {
    if (!pendingBloodReport) return;
    const components = getBloodReportDraftComponents()
      .filter((component) => component.componentName || component.resultValue);

    if (!components.length || components.some((component) => !component.componentName || !component.resultValue)) {
      setBloodReportStatus('Each result needs both a component name and a value.', true);
      return;
    }

    const button = $('blood-report-save-btn');
    button.disabled = true;
    try {
      await apiRequest(`/api/patients/${state.user.id}/blood-reports`, {
        method: 'POST',
        body: JSON.stringify({
          sourceFilename: pendingBloodReport.sourceFilename,
          reportDate: $('blood-report-date').value,
          ocrText: pendingBloodReport.ocrText,
          components
        })
      });
      pendingBloodReport = null;
      $('blood-report-upload-form').reset();
      $('blood-report-preview').hidden = true;
      setBloodReportStatus('Reviewed blood report saved to your patient record.', false);
      await loadBloodReports();
    } catch (err) {
      setBloodReportStatus(`Could not save this report: ${err.message}`, true);
    } finally {
      button.disabled = false;
    }
  }

  function syncHeaderAndProfileUI() {
    const initials = getInitials(state.user.name);
    $('topbar-avatar-initials').textContent = initials;
    $('topbar-avatar-initials').style.background = state.user.avatarColor || '#059669';
    $('topbar-user-name').textContent = state.user.name;
  }

  /* ------------------------------------------------------------------------
     MEAL ACTIONS (EAT, SWAP, RECIPE MODAL, CUSTOM LOG)
     ------------------------------------------------------------------------ */
  function getTodayMeals() {
    return state.weekPlan[state.selectedDay] || state.weekPlan.Mon || [];
  }

  function computeDayTotals(meals) {
    return meals.reduce(
      (acc, m) => {
        acc.calories += m.calories;
        acc.protein += m.protein;
        acc.carbs += m.carbs;
        acc.fat += m.fat;
        acc.fiber += m.fiber || 8;
        if (m.eaten) {
          acc.eatenCalories += m.calories;
          acc.eatenProtein += m.protein;
          acc.eatenCarbs += m.carbs;
          acc.eatenFat += m.fat;
        }
        return acc;
      },
      { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, eatenCalories: 0, eatenProtein: 0, eatenCarbs: 0, eatenFat: 0 }
    );
  }

  function renderMealCardHtml(meal, dayKey) {
    return `
      <article class="meal-card ${meal.eaten ? 'meal-card--done' : ''}">
        <img src="${escapeHtml(meal.image)}" alt="${escapeHtml(meal.name)}" class="meal-card__thumb" loading="lazy">
        <div>
          <div class="meal-card__slot">${escapeHtml(meal.slot)} · ${meal.prepMins || 10} min</div>
          <h3 class="meal-card__name">${escapeHtml(meal.name)}</h3>
          <div class="showcase-card__meta">
            <span class="pill pill--emerald mono">${meal.calories} kcal</span>
            <span class="pill mono">P ${meal.protein}g</span>
            <span class="pill mono">C ${meal.carbs}g</span>
            <span class="pill mono">F ${meal.fat}g</span>
          </div>
        </div>
        <div class="meal-card__actions">
          <button type="button" class="btn ${meal.eaten ? 'btn--secondary' : 'btn--primary'} btn--sm meal-eat-btn" data-day="${dayKey}" data-uid="${escapeHtml(meal.uid)}">
            ${meal.eaten ? 'Logged ✓' : 'Mark Eaten'}
          </button>
          <button type="button" class="btn btn--secondary btn--sm meal-swap-btn" data-day="${dayKey}" data-uid="${escapeHtml(meal.uid)}">
            AI Swap
          </button>
          <button type="button" class="btn btn--ghost btn--sm meal-recipe-btn" data-meal-id="${escapeHtml(meal.mealId)}" data-uid="${escapeHtml(meal.uid)}" data-day="${dayKey}">
            Recipe
          </button>
        </div>
      </article>
    `;
  }

  async function handleMealListClick(e) {
    const eatBtn = e.target.closest('.meal-eat-btn');
    if (eatBtn) {
      const { day, uid } = eatBtn.dataset;
      const list = state.weekPlan[day] || [];
      const meal = list.find((m) => m.uid === uid);
      if (meal) {
        const wasEaten = meal.eaten;
        meal.eaten = !meal.eaten;
        saveState();
        if (API_ENABLED && state.user && state.user.id) {
          try {
            await apiRequest(`/api/patients/${state.user.id}/meals`, {
              method: 'PATCH',
              body: JSON.stringify({ uid: meal.uid, eaten: meal.eaten })
            });
          } catch (err) {
            meal.eaten = wasEaten;
            saveState();
            if (state.activeView === 'dashboard') renderDashboard();
            if (state.activeView === 'planner') renderPlanner();
            showToast(`Could not save your meal log: ${err.message}`);
            return;
          }
        }
        if (state.activeView === 'dashboard') renderDashboard();
        if (state.activeView === 'planner') renderPlanner();
        showToast(meal.eaten ? `Logged ${meal.name}` : `Unmarked ${meal.name}`);
      }
      return;
    }

    const swapBtn = e.target.closest('.meal-swap-btn');
    if (swapBtn) {
      const { day, uid } = swapBtn.dataset;
      const list = state.weekPlan[day] || [];
      const idx = list.findIndex((m) => m.uid === uid);
      if (idx === -1) return;
      const current = list[idx];
      const pool = D.filterMeals(current.slot, state.user.dietStyle, state.user.excludedAllergens);
      const curIdx = pool.findIndex((p) => p.id === current.mealId);
      const next = pool[(curIdx + 1) % pool.length];
      if (!next) return;

      list[idx] = {
        uid: `${day}-${next.slot}-${next.id}-${Date.now().toString().slice(-4)}`,
        mealId: next.id,
        slot: next.slot,
        name: next.name,
        image: next.image,
        calories: next.calories,
        protein: next.protein,
        carbs: next.carbs,
        fat: next.fat,
        fiber: next.fiber,
        prepMins: next.prepMins,
        eaten: current.eaten
      };
      state.groceries = D.generateGroceriesFromPlan(state.weekPlan);
      saveState();
      syncPlanToDb();
      if (state.activeView === 'dashboard') renderDashboard();
      if (state.activeView === 'planner') renderPlanner();
      showToast(`AI Swapped to "${next.name}"`);
      return;
    }

    const recipeBtn = e.target.closest('.meal-recipe-btn');
    if (recipeBtn) {
      openRecipeModal(recipeBtn.dataset.mealId, recipeBtn.dataset.day, recipeBtn.dataset.uid);
    }
  }

  function openRecipeModal(mealId, dayKey, uid) {
    const catalogItem = D.MEAL_CATALOG.find((m) => m.id === mealId);
    const planItem = (state.weekPlan[dayKey] || []).find((m) => m.uid === uid);
    const meal = catalogItem || planItem;
    if (!meal) return;

    $('recipe-dialog-title').textContent = meal.name;
    const ingredientsHtml = (catalogItem && catalogItem.ingredients ? catalogItem.ingredients : [{ name: 'Custom logged meal entry', aisle: 'Custom' }])
      .map((ing) => `<li style="padding:0.35rem 0;border-bottom:1px solid var(--border-subtle);">${escapeHtml(ing.name)} <span style="color:var(--ink-muted);font-size:0.8rem;">(${escapeHtml(ing.aisle)})</span></li>`)
      .join('');
    const stepsHtml = (catalogItem && catalogItem.steps ? catalogItem.steps : ['Enjoy your custom logged meal!'])
      .map((s) => `<li style="margin-bottom:0.5rem;">${escapeHtml(s)}</li>`)
      .join('');

    $('recipe-dialog-body').innerHTML = `
      <img src="${escapeHtml(meal.image)}" alt="${escapeHtml(meal.name)}" style="width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:var(--radius-lg);margin-bottom:1.1rem;">
      <div style="display:flex;flex-wrap:wrap;gap:0.5rem;margin-bottom:1.25rem;">
        <span class="pill pill--emerald mono">${(planItem || meal).calories} kcal</span>
        <span class="pill mono">Protein ${(planItem || meal).protein}g</span>
        <span class="pill mono">Carbs ${(planItem || meal).carbs}g</span>
        <span class="pill mono">Fats ${(planItem || meal).fat}g</span>
        <span class="pill">Prep ${meal.prepMins || 10} min</span>
      </div>
      <div class="form-grid-2">
        <div>
          <h2 style="margin:0 0 0.6rem;font-size:1rem;">Ingredients</h2>
          <ul style="list-style:none;padding:0;margin:0;font-size:0.9rem;">${ingredientsHtml}</ul>
        </div>
        <div>
          <h2 style="margin:0 0 0.6rem;font-size:1rem;">Preparation</h2>
          <ol style="padding-inline-start:1.25rem;margin:0;font-size:0.9rem;">${stepsHtml}</ol>
        </div>
      </div>
    `;

    $('recipe-dialog').showModal();
  }

  /* ------------------------------------------------------------------------
     VIEW 1: DASHBOARD
     ------------------------------------------------------------------------ */
  function renderDashboard() {
    const meals = getTodayMeals();
    const totals = computeDayTotals(meals);
    const preset = D.GOAL_PRESETS[state.user.goal] || D.GOAL_PRESETS.balance;
    const targetCal = state.user.targetCalories || preset.calories;

    $('dash-goal-badge').textContent = `${preset.label} · ${state.selectedDay}`;

    C.renderCalorieRing($('dash-calorie-ring'), totals.eatenCalories, targetCal);

    const pTarget = Math.round((targetCal * (preset.proteinPct / 100)) / 4);
    const cTarget = Math.round((targetCal * (preset.carbsPct / 100)) / 4);
    const fTarget = Math.round((targetCal * (preset.fatPct / 100)) / 9);

    const macroItems = [
      { label: 'Protein', val: totals.eatenProtein, target: pTarget, color: '#10b981' },
      { label: 'Carbs', val: totals.eatenCarbs, target: cTarget, color: '#f59e0b' },
      { label: 'Fats', val: totals.eatenFat, target: fTarget, color: '#f43f5e' }
    ];

    $('dash-macro-bars').innerHTML = macroItems.map((m) => {
      const pct = Math.min(100, Math.round((m.val / Math.max(1, m.target)) * 100));
      return `
        <div>
          <div class="macro-bar__row">
            <span>${m.label}</span>
            <span class="mono">${m.val}g / ${m.target}g</span>
          </div>
          <div class="progress-track">
            <div class="progress-fill" style="width:${pct}%;background:${m.color};"></div>
          </div>
        </div>
      `;
    }).join('');

    const remainingMeals = meals.filter((m) => !m.eaten).length;
    $('dash-ai-insight').textContent = remainingMeals === 0
      ? `All ${meals.length} meals logged for ${DAY_FULL[state.selectedDay]}! You reached ${Math.round((totals.eatenCalories / targetCal) * 100)}% of your ${targetCal} kcal target.`
      : `${remainingMeals} planned meal${remainingMeals > 1 ? 's' : ''} remaining for ${DAY_FULL[state.selectedDay]}. Completing them brings protein to ${totals.protein}g (${Math.round((totals.protein / pTarget) * 100)}% of goal).`;

    renderHydration();

    $('dash-today-meals').innerHTML = meals.map((m) => renderMealCardHtml(m, state.selectedDay)).join('');

    // Update first day of weeklySeries with live today consumed/target
    const series = state.weeklySeries.map((pt) =>
      pt.day === state.selectedDay ? Object.assign({}, pt, { actual: totals.eatenCalories || totals.calories, target: targetCal }) : pt
    );
    C.renderAdaptiveCurveChart($('dash-curve-chart'), series, { dark: state.settings.theme === 'dark' });
  }

  function renderHydration() {
    const goal = Number(state.settings.waterGoal) || 8;
    const count = Math.min(goal, Math.max(0, state.waterGlasses || 0));
    const liters = (count * 0.25).toFixed(2);
    const goalLiters = (goal * 0.25).toFixed(2);
    $('water-status-text').textContent = `${count} of ${goal} glasses (${liters} L / ${goalLiters} L)`;

    const grid = $('water-cups-grid');
    grid.innerHTML = Array.from({ length: goal }, (_, i) => `
      <button type="button" class="water-cup ${i < count ? 'is-filled' : ''}" data-cup-idx="${i + 1}" aria-label="Set water to ${i + 1} glasses" title="${i + 1} glasses"></button>
    `).join('');
  }

  /* ------------------------------------------------------------------------
     VIEW 2: AI MEAL PLANNER
     ------------------------------------------------------------------------ */
  function renderPlanner() {
    $('planner-goal-select').value = state.user.goal || 'balance';
    $('planner-diet-select').value = state.user.dietStyle || 'balanced';
    $('planner-meals-count').value = String(state.user.mealsPerDay || 4);
    $('planner-cal-slider').value = String(state.user.targetCalories || 2150);
    $('planner-cal-val').textContent = String(state.user.targetCalories || 2150);

    const excluded = new Set(state.user.excludedAllergens || []);
    document.querySelectorAll('.allergen-check').forEach((cb) => {
      cb.checked = excluded.has(cb.value);
    });

    $('planner-day-strip').innerHTML = D.DAYS.map((day) => {
      const sum = (state.weekPlan[day] || []).reduce((s, m) => s + m.calories, 0);
      return `
        <button type="button" class="day-pill" data-day="${day}" aria-pressed="${day === state.selectedDay}">
          <div>${day}</div>
          <div class="mono" style="font-size:0.75rem;opacity:0.8;">${sum} kcal</div>
        </button>
      `;
    }).join('');

    const dayMeals = state.weekPlan[state.selectedDay] || [];
    const totals = computeDayTotals(dayMeals);
    $('planner-day-heading').textContent = `${DAY_FULL[state.selectedDay]} Meal Plan`;
    $('planner-day-totals').textContent = `${totals.calories} kcal · ${totals.protein}g P · ${totals.carbs}g C · ${totals.fat}g F`;
    $('planner-day-meals').innerHTML = dayMeals.map((m) => renderMealCardHtml(m, state.selectedDay)).join('');
  }

  /* ------------------------------------------------------------------------
     VIEW 3: DIETARY CHARTS & ANALYTICS
     ------------------------------------------------------------------------ */
  function renderAnalytics() {
    const dayMeals = getTodayMeals();
    const totals = computeDayTotals(dayMeals);

    C.renderMacroDonut($('analytics-donut-chart'), {
      protein: totals.protein,
      carbs: totals.carbs,
      fat: totals.fat,
      centerValue: totals.calories.toLocaleString(),
      centerLabel: 'planned kcal',
      dark: true,
      size: 190
    });

    const totalMacroCals = Math.max(1, totals.protein * 4 + totals.carbs * 4 + totals.fat * 9);
    const pPct = Math.round(((totals.protein * 4) / totalMacroCals) * 100);
    const cPct = Math.round(((totals.carbs * 4) / totalMacroCals) * 100);
    const fPct = Math.max(0, 100 - pPct - cPct);

    $('analytics-donut-legend').innerHTML = `
      <div class="macro-legend__item">
        <span><span class="macro-dot" style="display:inline-block;background:#10b981;margin-inline-end:0.45rem;"></span>Protein (${pPct}%)</span>
        <strong class="mono">${totals.protein}g</strong>
      </div>
      <div class="macro-legend__item">
        <span><span class="macro-dot" style="display:inline-block;background:#f59e0b;margin-inline-end:0.45rem;"></span>Carbs (${cPct}%)</span>
        <strong class="mono">${totals.carbs}g</strong>
      </div>
      <div class="macro-legend__item">
        <span><span class="macro-dot" style="display:inline-block;background:#f43f5e;margin-inline-end:0.45rem;"></span>Fats (${fPct}%)</span>
        <strong class="mono">${totals.fat}g</strong>
      </div>
    `;

    // Build dynamic 7-day bar series from current weekPlan
    const dynamicSeries = D.DAYS.map((day) => {
      const mList = state.weekPlan[day] || [];
      const t = computeDayTotals(mList);
      return {
        day,
        target: state.user.targetCalories,
        actual: t.calories,
        protein: t.protein,
        carbs: t.carbs,
        fat: t.fat
      };
    });

    C.renderWeeklyBarsChart($('analytics-bars-chart'), dynamicSeries);
    C.renderMealTimingChart($('analytics-timing-chart'), dayMeals);

    $('analytics-micro-bars').innerHTML = D.MICRONUTRIENTS.map((m) => `
      <div>
        <div class="macro-bar__row">
          <span>${m.name}</span>
          <span class="mono">${m.unit} (${m.value}%)</span>
        </div>
        <div class="progress-track">
          <div class="progress-fill" style="width:${m.value}%;background:${m.color};"></div>
        </div>
      </div>
    `).join('');
  }

  /* ------------------------------------------------------------------------
     VIEW 4: GROCERY LIST
     ------------------------------------------------------------------------ */
  function renderGroceryList() {
    const items = state.groceries || [];
    const remainingCount = items.filter((i) => !i.checked).length;
    $('grocery-count-summary').textContent = `${remainingCount} of ${items.length} items remaining`;
    $('grocery-filter-btn').textContent = state.groceryRemainingOnly ? 'Show All Items' : 'Show Remaining Only';

    const visible = state.groceryRemainingOnly ? items.filter((i) => !i.checked) : items;
    const aisles = ['Produce', 'Proteins', 'Dairy & Alternatives', 'Pantry & Grains'];

    const container = $('grocery-groups-container');
    if (visible.length === 0) {
      container.innerHTML = `<p style="margin:0;color:var(--ink-muted);text-align:center;padding:2rem;">No grocery items to display. Click "Sync from Plan" or add an item above.</p>`;
      return;
    }

    container.innerHTML = aisles
      .map((aisle) => {
        const group = visible.filter((i) => i.aisle === aisle);
        if (!group.length) return '';
        return `
          <div class="grocery-group">
            <h3 style="margin:0 0 0.5rem;font-size:0.85rem;text-transform:uppercase;letter-spacing:0.08em;color:var(--accent-ink);">${escapeHtml(aisle)}</h3>
            ${group.map((item) => `
              <div class="grocery-item ${item.checked ? 'is-checked' : ''}">
                <label>
                  <input type="checkbox" class="grocery-toggle" data-id="${escapeHtml(item.id)}" ${item.checked ? 'checked' : ''}>
                  <span>${escapeHtml(item.name)}</span>
                </label>
                <span class="pill mono">×${item.count || 1}</span>
              </div>
            `).join('')}
          </div>
        `;
      })
      .join('');
  }

  /* ------------------------------------------------------------------------
     VIEW 5: PROFILE PAGE
     ------------------------------------------------------------------------ */
  function renderProfile() {
    const u = state.user;
    const isImperial = state.settings.units === 'imperial';

    $('profile-avatar-circle').textContent = getInitials(u.name);
    $('profile-avatar-circle').style.background = u.avatarColor || '#059669';
    $('profile-patient-id').textContent = u.id ? `Patient #PT-${String(u.id).padStart(4, '0')} · SQLite` : 'Guest Predictor Mode';
    $('profile-display-name').textContent = u.name;
    $('profile-display-email').textContent = u.email;
    $('profile-display-phone').textContent = u.phone || 'No phone added';
    $('profile-guest-save-box').hidden = Boolean(state.isAuthenticated && u.id);

    document.querySelectorAll('.unit-len').forEach((el) => (el.textContent = isImperial ? 'in' : 'cm'));
    document.querySelectorAll('.unit-wt').forEach((el) => (el.textContent = isImperial ? 'lb' : 'kg'));
    $('unit-metric-btn').setAttribute('aria-pressed', String(!isImperial));
    $('unit-imperial-btn').setAttribute('aria-pressed', String(isImperial));

    $('prof-name').value = u.name || '';
    $('prof-email').value = u.email || '';
    $('prof-phone').value = u.phone || '';
    $('prof-dob').value = u.dateOfBirth || '';
    $('prof-age').value = u.age || 29;
    $('prof-sex').value = u.sex || 'female';
    $('prof-blood').value = u.bloodGroup || '';
    $('prof-height').value = isImperial ? Math.round(u.heightCm / 2.54) : u.heightCm;
    $('prof-weight').value = isImperial ? Math.round(u.weightKg * 2.20462) : u.weightKg;
    $('prof-target-weight').value = isImperial ? Math.round((u.targetWeightKg || u.weightKg) * 2.20462) : (u.targetWeightKg || u.weightKg);
    $('prof-activity').value = String(u.activityFactor || 1.55);
    $('prof-medical').value = u.medicalConditions || '';
    $('prof-emergency').value = u.emergencyContact || '';
    $('prof-address').value = u.address || '';

    // Sync Step 01-05 choice cards
    setGroupPressed('#gender-choice-grid', 'gender', u.sex || 'female');
    setGroupPressed('#activity-choice-grid', 'activity', String(u.activityFactor || 1.55));
    setGroupPressed('#cuisine-choice-grid', 'cuisine', u.regionalCuisine || 'north_indian');
    setGroupPressed('#diettype-choice-grid', 'diettype', u.dietStyle || 'vegetarian');
    setGroupPressed('#whey-choice-grid', 'whey', String(Boolean(u.wheyProtein)));
    setGroupPressed('#pace-choice-grid', 'pace', u.pace || 'easy');

    const conds = new Set(Array.isArray(u.healthConditions) && u.healthConditions.length ? u.healthConditions : ['none']);
    document.querySelectorAll('#condition-choice-grid .choice-card').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(conds.has(btn.dataset.condition)));
    });

    updateProfilePreview();
  }

  function setGroupPressed(containerSel, dataAttr, value) {
    document.querySelectorAll(`${containerSel} .choice-card`).forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset[dataAttr] === String(value)));
    });
  }

  function getSelectedChoice(containerSel, dataAttr, fallback) {
    const active = document.querySelector(`${containerSel} .choice-card[aria-pressed="true"]`);
    return active ? active.dataset[dataAttr] : fallback;
  }

  function getSelectedConditions() {
    const picked = Array.from(document.querySelectorAll('#condition-choice-grid .choice-card[aria-pressed="true"]'))
      .map((b) => b.dataset.condition);
    return picked.length ? picked : ['none'];
  }

  function openDietPredictor() {
    state.activeView = 'profile';
    $('landing-view').hidden = true;
    $('app-view').hidden = false;
    switchAppView('profile');
    syncHeaderAndProfileUI();
  }

  function updateProfilePreview() {
    const isImperial = state.settings.units === 'imperial';
    const rawH = Number($('prof-height').value) || 170;
    const rawW = Number($('prof-weight').value) || 70;
    const heightCm = isImperial ? rawH * 2.54 : rawH;
    const weightKg = isImperial ? rawW / 2.20462 : rawW;

    const prediction = D.predictDietFromProfile({
      age: $('prof-age').value,
      sex: $('prof-sex').value,
      heightCm,
      weightKg,
      activityFactor: $('prof-activity').value,
      regionalCuisine: getSelectedChoice('#cuisine-choice-grid', 'cuisine', state.user.regionalCuisine || 'north_indian'),
      dietStyle: getSelectedChoice('#diettype-choice-grid', 'diettype', state.user.dietStyle || 'vegetarian'),
      healthConditions: getSelectedConditions(),
      wheyProtein: getSelectedChoice('#whey-choice-grid', 'whey', 'false') === 'true',
      pace: getSelectedChoice('#pace-choice-grid', 'pace', state.user.pace || 'easy')
    });

    $('prof-calc-preview').textContent = `${prediction.targetCalories.toLocaleString()} kcal · BMI ${prediction.bmi} (${prediction.bmiCategory}) · ${prediction.goalLabel}`;
    $('profile-bmi-pill').textContent = `BMI ${prediction.bmi} · ${prediction.bmiCategory}`;
    $('profile-goal-pill').textContent = `Goal: ${prediction.goalLabel}`;
    $('profile-cal-pill').textContent = `${prediction.targetCalories.toLocaleString()} kcal / day`;
    $('pace-auto-goal-note').textContent = `BMI ${prediction.bmi} (${prediction.bmiCategory}) auto-assigned goal: ${prediction.goalLabel}. Pick your pace below.`;

    return { prediction, heightCm: Math.round(heightCm), weightKg: Math.round(weightKg * 10) / 10 };
  }

  function renderPredictionResult(prediction) {
    const card = $('prediction-result-card');
    card.hidden = false;
    $('pred-summary-title').textContent = `${prediction.cuisineLabel} · ${prediction.dietLabel} 7-Day Plan`;
    $('pred-summary-sub').textContent = `Auto-Goal: ${prediction.goalLabel} (${prediction.paceLabel} pace) · Mifflin-St Jeor BMR ${prediction.bmr} · TDEE ${prediction.tdee} kcal`;

    $('pred-kpi-grid').innerHTML = `
      <div style="background:rgba(255,255,255,0.06);padding:0.75rem;border-radius:0.75rem;">
        <div style="font-size:0.72rem;color:#9fb0ba;">Daily Target</div>
        <div class="mono" style="font-size:1.25rem;font-weight:700;color:#34d399;">${prediction.targetCalories} kcal</div>
      </div>
      <div style="background:rgba(255,255,255,0.06);padding:0.75rem;border-radius:0.75rem;">
        <div style="font-size:0.72rem;color:#9fb0ba;">BMI Status</div>
        <div class="mono" style="font-size:1.25rem;font-weight:700;">${prediction.bmi} · ${prediction.bmiCategory}</div>
      </div>
      <div style="background:rgba(255,255,255,0.06);padding:0.75rem;border-radius:0.75rem;">
        <div style="font-size:0.72rem;color:#9fb0ba;">Protein</div>
        <div class="mono" style="font-size:1.25rem;font-weight:700;color:#6ee7b7;">${prediction.proteinG}g</div>
      </div>
      <div style="background:rgba(255,255,255,0.06);padding:0.75rem;border-radius:0.75rem;">
        <div style="font-size:0.72rem;color:#9fb0ba;">Carbs / Fats</div>
        <div class="mono" style="font-size:1.05rem;font-weight:700;color:#fbbf24;">${prediction.carbsG}g / ${prediction.fatG}g</div>
      </div>
    `;

    $('pred-swaps-list').innerHTML = prediction.appliedSwaps.length
      ? prediction.appliedSwaps.map((s) => `<span class="pill pill--emerald">${escapeHtml(s)}</span>`).join('')
      : '<span class="pill">Balanced whole-food template · 7 days, no repeats</span>';

    const monMeals = prediction.weekPlan.Mon || [];
    $('pred-mon-preview').innerHTML = `
      <div style="font-size:0.8rem;font-weight:700;color:#6ee7b7;text-transform:uppercase;letter-spacing:0.08em;">Day 1 (Monday) Preview</div>
      ${monMeals.map((m) => `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:0.75rem;padding:0.55rem 0.75rem;border-radius:0.6rem;background:rgba(255,255,255,0.05);font-size:0.86rem;">
          <div><strong style="color:#fbbf24;">${escapeHtml(m.slot)}:</strong> ${escapeHtml(m.name)}</div>
          <span class="mono" style="color:#6ee7b7;white-space:nowrap;">${m.calories} kcal · ${m.protein}g P</span>
        </div>
      `).join('')}
    `;
  }

  /* ------------------------------------------------------------------------
     VIEW 6: SETTINGS PAGE
     ------------------------------------------------------------------------ */
  function renderSettings() {
    $('set-dark-mode').checked = state.settings.theme === 'dark';
    $('set-accent').value = state.settings.accent || 'emerald';
    $('set-compact-mode').checked = Boolean(state.settings.compact);
    $('set-ai-workout').checked = state.settings.aiWorkout !== false;
    $('set-hydration-alerts').checked = state.settings.hydrationAlerts !== false;
    $('set-units').value = state.settings.units || 'metric';
    $('set-water-goal').value = state.settings.waterGoal || 8;
  }

  function toggleTheme() {
    state.settings.theme = state.settings.theme === 'dark' ? 'light' : 'dark';
    applyThemeAndPrefs();
    saveState();
    syncSettingsToDb();
    if (state.activeView === 'dashboard' && state.isAuthenticated) renderDashboard();
    if (state.activeView === 'settings' && state.isAuthenticated) renderSettings();
    showToast(`Switched to ${state.settings.theme === 'dark' ? 'Obsidian Dark' : 'Editorial Light'} theme`);
  }

  /* ------------------------------------------------------------------------
     GLOBAL APP EVENT WIRING
     ------------------------------------------------------------------------ */
  function setupAppEvents() {
    // Sidebar navigation
    document.querySelectorAll('.sidebar .nav-item[data-view]').forEach((btn) => {
      btn.addEventListener('click', () => switchAppView(btn.dataset.view));
    });

    $('blood-report-upload-form').addEventListener('submit', previewBloodReport);
    $('blood-report-add-component').addEventListener('click', () => {
      const components = getBloodReportDraftComponents();
      components.push({});
      renderBloodReportComponents(components);
    });
    $('blood-report-components').addEventListener('click', (e) => {
      const removeButton = e.target.closest('.blood-report-remove-row');
      if (!removeButton) return;
      const rows = getBloodReportDraftComponents();
      const rowIndex = Array.from($('blood-report-components').querySelectorAll('tbody tr'))
        .indexOf(removeButton.closest('tr'));
      rows.splice(rowIndex, 1);
      renderBloodReportComponents(rows.length ? rows : [{}]);
    });
    $('blood-report-save-btn').addEventListener('click', saveBloodReport);

    $('open-sidebar-btn').addEventListener('click', () => $('app-sidebar').classList.add('is-open'));
    $('close-sidebar-btn').addEventListener('click', () => $('app-sidebar').classList.remove('is-open'));
    $('view-landing-btn').addEventListener('click', showLandingPage);
    $('sidebar-brand-home').addEventListener('click', (e) => {
      e.preventDefault();
      switchAppView('dashboard');
    });

    // Topbar shortcuts
    $('topbar-theme-btn').addEventListener('click', toggleTheme);
    $('topbar-predictor-btn').addEventListener('click', () => switchAppView('profile'));
    $('topbar-settings-btn').addEventListener('click', () => switchAppView('settings'));
    $('topbar-profile-btn').addEventListener('click', () => switchAppView('profile'));
    $('dash-go-planner-btn').addEventListener('click', () => switchAppView('planner'));
    $('dash-go-analytics-btn').addEventListener('click', () => switchAppView('analytics'));

    // Meal lists delegation (Dashboard + Planner)
    $('dash-today-meals').addEventListener('click', handleMealListClick);
    $('planner-day-meals').addEventListener('click', handleMealListClick);

    // Hydration controls
    $('water-plus-btn').addEventListener('click', () => {
      const goal = Number(state.settings.waterGoal) || 8;
      state.waterGlasses = Math.min(goal, (state.waterGlasses || 0) + 1);
      saveState();
      syncWaterToDb();
      renderHydration();
    });

    $('water-minus-btn').addEventListener('click', () => {
      state.waterGlasses = Math.max(0, (state.waterGlasses || 0) - 1);
      saveState();
      syncWaterToDb();
      renderHydration();
    });

    $('water-cups-grid').addEventListener('click', (e) => {
      const cup = e.target.closest('.water-cup');
      if (!cup) return;
      state.waterGlasses = Number(cup.dataset.cupIdx);
      saveState();
      syncWaterToDb();
      renderHydration();
    });

    // Quick Log Custom Meal Form
    $('custom-meal-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = $('custom-meal-name').value.trim();
      const slot = $('custom-meal-slot').value;
      const calories = Number($('custom-meal-cal').value) || 0;
      const protein = Number($('custom-meal-p').value) || 0;
      const carbs = Number($('custom-meal-c').value) || 0;
      const fat = Number($('custom-meal-f').value) || 0;
      if (!name) return;

      const dayMeals = state.weekPlan[state.selectedDay] || [];
      dayMeals.push({
        uid: `custom-${Date.now()}`,
        mealId: 'custom',
        slot,
        name,
        image: 'assets/snack-matcha-citrus.jpg',
        calories,
        protein,
        carbs,
        fat,
        fiber: 4,
        prepMins: 5,
        eaten: true
      });
      state.weekPlan[state.selectedDay] = dayMeals;
      saveState();
      syncPlanToDb();
      $('log-meal-dialog').close();
      e.target.reset();
      if (state.activeView === 'dashboard') renderDashboard();
      if (state.activeView === 'planner') renderPlanner();
      showToast(`Logged "${name}" (${calories} kcal)`);
    });

    // Planner Controls
    $('planner-cal-slider').addEventListener('input', (e) => {
      $('planner-cal-val').textContent = e.target.value;
    });

    $('planner-day-strip').addEventListener('click', (e) => {
      const pill = e.target.closest('.day-pill');
      if (!pill) return;
      state.selectedDay = pill.dataset.day;
      saveState();
      renderPlanner();
    });

    $('regenerate-plan-btn').addEventListener('click', () => {
      state.user.goal = $('planner-goal-select').value;
      state.user.dietStyle = $('planner-diet-select').value;
      state.user.mealsPerDay = Number($('planner-meals-count').value);
      state.user.targetCalories = Number($('planner-cal-slider').value);
      state.user.excludedAllergens = Array.from(document.querySelectorAll('.allergen-check:checked')).map((c) => c.value);

      state.weekPlan = D.buildAdaptivePlan(state.user);
      state.groceries = D.generateGroceriesFromPlan(state.weekPlan);
      saveState();
      if (API_ENABLED && state.user && state.user.id) {
        apiRequest(`/api/patients/${state.user.id}/profile`, {
          method: 'PUT',
          body: JSON.stringify(state.user)
        }).catch((err) => showToast(`Could not save your profile: ${err.message}`));
      }
      syncPlanToDb();
      renderPlanner();
      showToast('7-Day Adaptive Meal Plan regenerated & saved!');
    });

    // Grocery List Events
    $('grocery-groups-container').addEventListener('change', (e) => {
      const cb = e.target.closest('.grocery-toggle');
      if (!cb) return;
      const item = (state.groceries || []).find((g) => g.id === cb.dataset.id);
      if (item) {
        item.checked = cb.checked;
        saveState();
        syncGroceriesToDb();
        renderGroceryList();
      }
    });

    $('grocery-filter-btn').addEventListener('click', () => {
      state.groceryRemainingOnly = !state.groceryRemainingOnly;
      saveState();
      renderGroceryList();
    });

    $('grocery-sync-btn').addEventListener('click', () => {
      state.groceries = D.generateGroceriesFromPlan(state.weekPlan);
      saveState();
      syncGroceriesToDb();
      renderGroceryList();
      showToast('Grocery list synced with your 7-day plan');
    });

    $('grocery-copy-btn').addEventListener('click', async () => {
      const text = (state.groceries || [])
        .filter((i) => !i.checked)
        .map((i) => `[ ] ${i.name} (${i.aisle})`)
        .join('\n');
      try {
        await navigator.clipboard.writeText(text || 'All items checked!');
        showToast('Remaining grocery list copied to clipboard');
      } catch {
        showToast('List ready — copy manually if clipboard is blocked');
      }
    });

    $('grocery-add-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const input = $('grocery-new-input');
      const val = input.value.trim();
      if (!val) return;
      state.groceries.unshift({
        id: 'g-' + Date.now(),
        name: val,
        aisle: $('grocery-new-aisle').value,
        count: 1,
        checked: false
      });
      input.value = '';
      saveState();
      syncGroceriesToDb();
      renderGroceryList();
      showToast(`Added "${val}" to grocery list`);
    });

    // Profile Events
    document.querySelectorAll('[data-avatar-color]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const previousColor = state.user.avatarColor;
        state.user.avatarColor = btn.dataset.avatarColor;
        saveState();
        if (API_ENABLED && state.user && state.user.id) {
          try {
            await apiRequest(`/api/patients/${state.user.id}/profile`, {
              method: 'PUT',
              body: JSON.stringify({ avatarColor: state.user.avatarColor })
            });
          } catch (err) {
            state.user.avatarColor = previousColor;
            syncHeaderAndProfileUI();
            renderProfile();
            showToast(`Could not save your profile: ${err.message}`);
            return;
          }
        }
        syncHeaderAndProfileUI();
        renderProfile();
      });
    });

    ['prof-age', 'prof-height', 'prof-weight'].forEach((id) => {
      $(id).addEventListener('input', updateProfilePreview);
    });

    // Unit toggle inside Profile Step 01
    $('unit-metric-btn').addEventListener('click', () => {
      if (state.settings.units === 'metric') return;
      state.settings.units = 'metric';
      $('prof-weight').value = Math.round((Number($('prof-weight').value) / 2.20462) * 10) / 10;
      $('prof-target-weight').value = Math.round((Number($('prof-target-weight').value) / 2.20462) * 10) / 10;
      $('prof-height').value = Math.round(Number($('prof-height').value) * 2.54);
      saveState();
      syncSettingsToDb();
      renderProfile();
    });

    $('unit-imperial-btn').addEventListener('click', () => {
      if (state.settings.units === 'imperial') return;
      state.settings.units = 'imperial';
      $('prof-weight').value = Math.round(Number($('prof-weight').value) * 2.20462);
      $('prof-target-weight').value = Math.round(Number($('prof-target-weight').value) * 2.20462);
      $('prof-height').value = Math.round(Number($('prof-height').value) / 2.54);
      saveState();
      syncSettingsToDb();
      renderProfile();
    });

    // Choice card selectors
    $('gender-choice-grid').addEventListener('click', (e) => {
      const btn = e.target.closest('.choice-card');
      if (!btn) return;
      $('prof-sex').value = btn.dataset.gender;
      setGroupPressed('#gender-choice-grid', 'gender', btn.dataset.gender);
      updateProfilePreview();
    });

    $('activity-choice-grid').addEventListener('click', (e) => {
      const btn = e.target.closest('.choice-card');
      if (!btn) return;
      $('prof-activity').value = btn.dataset.activity;
      setGroupPressed('#activity-choice-grid', 'activity', btn.dataset.activity);
      updateProfilePreview();
    });

    $('cuisine-choice-grid').addEventListener('click', (e) => {
      const btn = e.target.closest('.choice-card');
      if (!btn) return;
      setGroupPressed('#cuisine-choice-grid', 'cuisine', btn.dataset.cuisine);
      updateProfilePreview();
    });

    $('diettype-choice-grid').addEventListener('click', (e) => {
      const btn = e.target.closest('.choice-card');
      if (!btn) return;
      setGroupPressed('#diettype-choice-grid', 'diettype', btn.dataset.diettype);
      updateProfilePreview();
    });

    $('condition-choice-grid').addEventListener('click', (e) => {
      const btn = e.target.closest('.choice-card');
      if (!btn) return;
      const cond = btn.dataset.condition;
      if (cond === 'none') {
        setGroupPressed('#condition-choice-grid', 'condition', 'none');
      } else {
        const noneBtn = document.querySelector('#condition-choice-grid [data-condition="none"]');
        if (noneBtn) noneBtn.setAttribute('aria-pressed', 'false');
        const next = btn.getAttribute('aria-pressed') !== 'true';
        btn.setAttribute('aria-pressed', String(next));
        if (getSelectedConditions().length === 0 && noneBtn) {
          noneBtn.setAttribute('aria-pressed', 'true');
        }
      }
      updateProfilePreview();
    });

    $('whey-choice-grid').addEventListener('click', (e) => {
      const btn = e.target.closest('.choice-card');
      if (!btn) return;
      setGroupPressed('#whey-choice-grid', 'whey', btn.dataset.whey);
      updateProfilePreview();
    });

    $('pace-choice-grid').addEventListener('click', (e) => {
      const btn = e.target.closest('.choice-card');
      if (!btn) return;
      setGroupPressed('#pace-choice-grid', 'pace', btn.dataset.pace);
      updateProfilePreview();
    });

    $('pred-open-planner-btn').addEventListener('click', () => switchAppView('planner'));

    $('profile-save-account-btn').addEventListener('click', () => {
      $('signup-name').value = $('prof-name').value;
      $('signup-email').value = $('prof-email').value;
      $('signup-phone').value = $('prof-phone').value;
      $('signup-age').value = $('prof-age').value;
      $('signup-sex').value = $('prof-sex').value;
      setAuthTab('signup');
      $('auth-dialog').showModal();
    });

    $('profile-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const previousUser = Object.assign({}, state.user);
      const previousWeekPlan = state.weekPlan;
      const previousGroceries = state.groceries;
      const { prediction, heightCm, weightKg } = updateProfilePreview();
      const isImperial = state.settings.units === 'imperial';
      const rawTargetW = Number($('prof-target-weight').value) || weightKg;

      state.user.name = $('prof-name').value.trim() || state.user.name;
      state.user.email = $('prof-email').value.trim() || state.user.email;
      state.user.phone = $('prof-phone').value.trim();
      state.user.dateOfBirth = $('prof-dob').value;
      state.user.bloodGroup = $('prof-blood').value;
      state.user.medicalConditions = $('prof-medical').value.trim();
      state.user.emergencyContact = $('prof-emergency').value.trim();
      state.user.address = $('prof-address').value.trim();
      state.user.age = Number($('prof-age').value) || state.user.age;
      state.user.sex = $('prof-sex').value;
      state.user.heightCm = heightCm;
      state.user.weightKg = weightKg;
      state.user.targetWeightKg = isImperial ? Math.round((rawTargetW / 2.20462) * 10) / 10 : rawTargetW;
      state.user.activityFactor = Number($('prof-activity').value) || 1.55;
      state.user.regionalCuisine = getSelectedChoice('#cuisine-choice-grid', 'cuisine', 'north_indian');
      state.user.dietStyle = getSelectedChoice('#diettype-choice-grid', 'diettype', 'vegetarian');
      state.user.healthConditions = getSelectedConditions();
      state.user.wheyProtein = getSelectedChoice('#whey-choice-grid', 'whey', 'false') === 'true';
      state.user.pace = getSelectedChoice('#pace-choice-grid', 'pace', 'easy');
      state.user.bmi = prediction.bmi;
      state.user.goal = prediction.autoGoal;
      state.user.mealsPerDay = 5;
      state.user.targetCalories = prediction.targetCalories;

      state.weekPlan = prediction.weekPlan;
      state.groceries = D.generateGroceriesFromPlan(state.weekPlan);

      if (API_ENABLED && state.user && state.user.id) {
        try {
          const res = await apiRequest(`/api/patients/${state.user.id}/profile`, {
            method: 'PUT',
            body: JSON.stringify(state.user)
          });
          if (res && res.user) state.user = Object.assign(state.user, res.user);
          syncPlanToDb();
        } catch (err) {
          state.user = previousUser;
          state.weekPlan = previousWeekPlan;
          state.groceries = previousGroceries;
          syncHeaderAndProfileUI();
          renderProfile();
          showToast(`Could not save your profile: ${err.message}`);
          return;
        }
      }

      saveState();
      syncHeaderAndProfileUI();
      renderProfile();
      renderPredictionResult(prediction);
      $('prediction-result-card').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      showToast(`7-Day ${prediction.cuisineLabel} diet predicted (${prediction.targetCalories} kcal)!`);
    });

    // Settings Events
    $('set-dark-mode').addEventListener('change', (e) => {
      state.settings.theme = e.target.checked ? 'dark' : 'light';
      applyThemeAndPrefs();
      saveState();
      syncSettingsToDb();
    });

    $('set-accent').addEventListener('change', (e) => {
      state.settings.accent = e.target.value;
      applyThemeAndPrefs();
      saveState();
      syncSettingsToDb();
      showToast('Accent palette updated');
    });

    $('set-compact-mode').addEventListener('change', (e) => {
      state.settings.compact = e.target.checked;
      applyThemeAndPrefs();
      saveState();
      syncSettingsToDb();
    });

    $('set-ai-workout').addEventListener('change', (e) => {
      state.settings.aiWorkout = e.target.checked;
      saveState();
      syncSettingsToDb();
      showToast(e.target.checked ? 'Workout calibration enabled' : 'Workout calibration paused');
    });

    $('set-hydration-alerts').addEventListener('change', (e) => {
      state.settings.hydrationAlerts = e.target.checked;
      saveState();
      syncSettingsToDb();
    });

    $('set-units').addEventListener('change', (e) => {
      state.settings.units = e.target.value;
      saveState();
      syncSettingsToDb();
      showToast(`Units switched to ${e.target.value}`);
    });

    $('set-water-goal').addEventListener('change', (e) => {
      state.settings.waterGoal = Math.min(16, Math.max(4, Number(e.target.value) || 8));
      saveState();
      syncSettingsToDb();
      showToast(`Water goal set to ${state.settings.waterGoal} glasses`);
    });

    $('export-data-btn').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify({ user: state.user, weekPlan: state.weekPlan }, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'nutriadapt-plan.json';
      a.click();
      URL.revokeObjectURL(url);
      showToast('Exported nutriadapt-plan.json');
    });

    $('reset-demo-btn').addEventListener('click', () => {
      state = createDefaultState();
      state.isAuthenticated = true;
      saveState();
      applyThemeAndPrefs();
      syncHeaderAndProfileUI();
      switchAppView('dashboard');
      showToast('Workspace reset to default demo plan');
    });

    const signOut = async () => {
      if (API_ENABLED) {
        try {
          await apiRequest('/api/auth/logout', { method: 'POST', body: '{}' });
        } catch (err) {
          showToast(err.message);
          return;
        }
      }
      pendingBloodReport = null;
      $('blood-report-upload-form').reset();
      $('blood-report-preview').hidden = true;
      state = createDefaultState();
      state.isAuthenticated = false;
      saveState();
      showLandingPage();
      showToast('Signed out');
    };
    $('sidebar-logout-btn').addEventListener('click', signOut);
    $('settings-logout-btn').addEventListener('click', signOut);
  }

  /* ------------------------------------------------------------------------
     BOOT
     ------------------------------------------------------------------------ */
  async function init() {
    applyThemeAndPrefs();
    setupDialogFallbacks();
    setupAuthTabs();
    setupLandingEvents();
    setupAuthForms();
    setupAppEvents();

    if (API_ENABLED) {
      try {
        const bundle = await apiRequest('/api/auth/session');
        applyServerBundle(bundle);
        showAppWorkspace();
        return;
      } catch (err) {
        if (err.status !== 401) showToast(err.message);
      }
    }
    state = createDefaultState();
    showLandingPage();
  }

  document.addEventListener('DOMContentLoaded', init);
})(window);
