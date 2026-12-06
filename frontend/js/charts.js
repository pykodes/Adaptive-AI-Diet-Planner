(function (global) {
  'use strict';

  function renderMacroDonut(container, opts) {
    if (!container) return;
    const proteinCal = (opts.protein || 0) * 4;
    const carbsCal = (opts.carbs || 0) * 4;
    const fatCal = (opts.fat || 0) * 9;
    const total = Math.max(1, proteinCal + carbsCal + fatCal);

    const size = opts.size || 190;
    const r = 72;
    const c = 2 * Math.PI * r;

    const pLen = (proteinCal / total) * c;
    const cLen = (carbsCal / total) * c;
    const fLen = (fatCal / total) * c;

    const trackStroke = opts.dark ? 'rgba(255,255,255,0.1)' : 'rgba(17,24,28,0.08)';
    const textPrimary = opts.dark ? '#ffffff' : 'var(--ink-primary)';
    const textMuted = opts.dark ? '#9fb0ba' : 'var(--ink-muted)';

    container.innerHTML = `
      <svg width="${size}" height="${size}" viewBox="0 0 180 180" role="img" aria-label="Macronutrient calorie distribution donut chart">
        <g transform="rotate(-90 90 90)">
          <circle cx="90" cy="90" r="${r}" fill="none" stroke="${trackStroke}" stroke-width="18" />
          <circle cx="90" cy="90" r="${r}" fill="none" stroke="#10b981" stroke-width="18"
            stroke-dasharray="${pLen.toFixed(1)} ${c.toFixed(1)}" stroke-dashoffset="0" stroke-linecap="butt" />
          <circle cx="90" cy="90" r="${r}" fill="none" stroke="#f59e0b" stroke-width="18"
            stroke-dasharray="${cLen.toFixed(1)} ${c.toFixed(1)}" stroke-dashoffset="${(-pLen).toFixed(1)}" stroke-linecap="butt" />
          <circle cx="90" cy="90" r="${r}" fill="none" stroke="#f43f5e" stroke-width="18"
            stroke-dasharray="${fLen.toFixed(1)} ${c.toFixed(1)}" stroke-dashoffset="${(-(pLen + cLen)).toFixed(1)}" stroke-linecap="butt" />
        </g>
        <text x="90" y="84" text-anchor="middle" font-family="var(--font-mono)" font-size="24" font-weight="700" fill="${textPrimary}">
          ${opts.centerValue}
        </text>
        <text x="90" y="106" text-anchor="middle" font-family="var(--font-sans)" font-size="11" font-weight="600" fill="${textMuted}">
          ${opts.centerLabel}
        </text>
      </svg>
    `;
  }

  function renderCalorieRing(container, consumed, target) {
    if (!container) return;
    const safeTarget = Math.max(1, target || 2150);
    const pct = Math.min(1.15, consumed / safeTarget);
    const r = 64;
    const c = 2 * Math.PI * r;
    const dash = Math.min(c, pct * c);
    const remaining = Math.max(0, safeTarget - consumed);
    const over = consumed > safeTarget;

    container.innerHTML = `
      <svg width="164" height="164" viewBox="0 0 164 164" role="img" aria-label="Daily calorie progress ring: ${consumed} of ${safeTarget} kcal">
        <g transform="rotate(-90 82 82)">
          <circle cx="82" cy="82" r="${r}" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="14" />
          <circle cx="82" cy="82" r="${r}" fill="none" stroke="${over ? '#f59e0b' : '#34d399'}" stroke-width="14"
            stroke-linecap="round" stroke-dasharray="${dash.toFixed(1)} ${c.toFixed(1)}" />
        </g>
        <text x="82" y="74" text-anchor="middle" font-family="var(--font-mono)" font-size="23" font-weight="700" fill="#ffffff">
          ${over ? '+' + (consumed - safeTarget) : remaining}
        </text>
        <text x="82" y="95" text-anchor="middle" font-family="var(--font-sans)" font-size="11" font-weight="600" fill="#9fb0ba">
          ${over ? 'kcal over' : 'kcal left'}
        </text>
        <text x="82" y="114" text-anchor="middle" font-family="var(--font-mono)" font-size="10.5" fill="#6ee7b7">
          ${consumed} / ${safeTarget}
        </text>
      </svg>
    `;
  }

  function renderAdaptiveCurveChart(container, series, opts) {
    if (!container || !series || !series.length) return;
    const w = 540;
    const h = 230;
    const padL = 42;
    const padR = 18;
    const padT = 22;
    const padB = 34;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    const allVals = series.flatMap((d) => [d.target, d.actual]);
    const minV = Math.floor((Math.min(...allVals) - 200) / 100) * 100;
    const maxV = Math.ceil((Math.max(...allVals) + 200) / 100) * 100;
    const span = Math.max(100, maxV - minV);

    const xAt = (i) => padL + (i / Math.max(1, series.length - 1)) * plotW;
    const yAt = (v) => padT + plotH - ((v - minV) / span) * plotH;

    const targetPoints = series.map((d, i) => [xAt(i), yAt(d.target)]);
    const actualPoints = series.map((d, i) => [xAt(i), yAt(d.actual)]);

    function toSmoothPath(pts) {
      if (pts.length < 2) return '';
      let d = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
      for (let i = 0; i < pts.length - 1; i++) {
        const [x0, y0] = pts[i];
        const [x1, y1] = pts[i + 1];
        const cx = (x0 + x1) / 2;
        d += ` C ${cx.toFixed(1)} ${y0.toFixed(1)}, ${cx.toFixed(1)} ${y1.toFixed(1)}, ${x1.toFixed(1)} ${y1.toFixed(1)}`;
      }
      return d;
    }

    const actualPath = toSmoothPath(actualPoints);
    const areaPath = `${actualPath} L ${actualPoints[actualPoints.length - 1][0].toFixed(1)} ${(padT + plotH).toFixed(1)} L ${actualPoints[0][0].toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;
    const targetPath = toSmoothPath(targetPoints);

    const gridColor = opts && opts.dark ? 'rgba(255,255,255,0.09)' : 'rgba(17,24,28,0.08)';
    const labelColor = opts && opts.dark ? '#9fb0ba' : 'var(--ink-muted)';

    const gridLines = [0, 0.5, 1].map((t) => {
      const val = Math.round(minV + t * span);
      const y = yAt(val).toFixed(1);
      return `
        <line x1="${padL}" y1="${y}" x2="${w - padR}" y2="${y}" stroke="${gridColor}" stroke-dasharray="3 4" />
        <text x="${padL - 8}" y="${Number(y) + 4}" text-anchor="end" font-family="var(--font-mono)" font-size="10" fill="${labelColor}">${val}</text>
      `;
    }).join('');

    const dayLabels = series.map((d, i) => `
      <text x="${xAt(i).toFixed(1)}" y="${h - 10}" text-anchor="middle" font-family="var(--font-sans)" font-size="11" font-weight="600" fill="${labelColor}">${d.day}</text>
      <circle cx="${actualPoints[i][0].toFixed(1)}" cy="${actualPoints[i][1].toFixed(1)}" r="4.5" fill="#10b981" stroke="#0d1317" stroke-width="2">
        <title>${d.day}: Actual ${d.actual} kcal | AI Target ${d.target} kcal | Stability ${d.stability}%</title>
      </circle>
    `).join('');

    container.innerHTML = `
      <svg viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="7-day adaptive calorie target versus actual intake line chart">
        <defs>
          <linearGradient id="adaptAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#10b981" stop-opacity="0.38" />
            <stop offset="100%" stop-color="#10b981" stop-opacity="0.02" />
          </linearGradient>
        </defs>
        ${gridLines}
        <path d="${areaPath}" fill="url(#adaptAreaGrad)" />
        <path d="${targetPath}" fill="none" stroke="#f59e0b" stroke-width="2" stroke-dasharray="6 4" />
        <path d="${actualPath}" fill="none" stroke="#10b981" stroke-width="3" stroke-linecap="round" />
        ${dayLabels}
      </svg>
    `;
  }

  function renderWeeklyBarsChart(container, series) {
    if (!container || !series || !series.length) return;
    const w = 520;
    const h = 210;
    const padL = 38;
    const padB = 28;
    const padT = 16;
    const plotH = h - padT - padB;
    const colW = (w - padL - 16) / series.length;
    const maxCal = Math.max(...series.map((d) => Math.max(d.target, d.actual)), 2500);

    const bars = series.map((d, i) => {
      const x = padL + i * colW + colW * 0.22;
      const bw = colW * 0.56;
      const pH = ((d.protein * 4) / maxCal) * plotH;
      const cH = ((d.carbs * 4) / maxCal) * plotH;
      const fH = ((d.fat * 9) / maxCal) * plotH;

      const yF = padT + plotH - fH;
      const yC = yF - cH;
      const yP = yC - pH;

      return `
        <g>
          <rect x="${x.toFixed(1)}" y="${yP.toFixed(1)}" width="${bw.toFixed(1)}" height="${pH.toFixed(1)}" rx="3" fill="#10b981">
            <title>${d.day} Protein: ${d.protein}g</title>
          </rect>
          <rect x="${x.toFixed(1)}" y="${yC.toFixed(1)}" width="${bw.toFixed(1)}" height="${cH.toFixed(1)}" fill="#f59e0b">
            <title>${d.day} Carbs: ${d.carbs}g</title>
          </rect>
          <rect x="${x.toFixed(1)}" y="${yF.toFixed(1)}" width="${bw.toFixed(1)}" height="${fH.toFixed(1)}" rx="3" fill="#f43f5e">
            <title>${d.day} Fat: ${d.fat}g</title>
          </rect>
          <text x="${(x + bw / 2).toFixed(1)}" y="${h - 8}" text-anchor="middle" font-family="var(--font-sans)" font-size="11" font-weight="600" fill="var(--ink-muted)">${d.day}</text>
        </g>
      `;
    }).join('');

    container.innerHTML = `
      <svg viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="Weekly stacked macronutrient bar chart">
        <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + plotH}" stroke="var(--border-subtle)" />
        <line x1="${padL}" y1="${padT + plotH}" x2="${w - 10}" y2="${padT + plotH}" stroke="var(--border-subtle)" />
        <text x="${padL - 6}" y="${padT + 10}" text-anchor="end" font-family="var(--font-mono)" font-size="10" fill="var(--ink-muted)">${maxCal}</text>
        <text x="${padL - 6}" y="${padT + plotH}" text-anchor="end" font-family="var(--font-mono)" font-size="10" fill="var(--ink-muted)">0</text>
        ${bars}
      </svg>
    `;
  }

  function renderMealTimingChart(container, meals) {
    if (!container || !meals) return;
    const total = Math.max(1, meals.reduce((s, m) => s + m.calories, 0));
    const colors = {
      Breakfast: '#f59e0b',
      Lunch: '#10b981',
      Snack: '#38bdf8',
      Dinner: '#f43f5e'
    };

    container.innerHTML = meals.map((m) => {
      const pct = Math.round((m.calories / total) * 100);
      const col = colors[m.slot] || '#10b981';
      return `
        <div style="margin-bottom: 0.75rem;">
          <div style="display:flex;justify-content:space-between;font-size:0.82rem;font-weight:600;margin-bottom:0.25rem;">
            <span>${m.slot}</span>
            <span class="mono">${m.calories} kcal (${pct}%)</span>
          </div>
          <div class="progress-track">
            <div class="progress-fill" style="width:${pct}%;background:${col};"></div>
          </div>
        </div>
      `;
    }).join('');
  }

  global.NutriCharts = {
    renderMacroDonut,
    renderCalorieRing,
    renderAdaptiveCurveChart,
    renderWeeklyBarsChart,
    renderMealTimingChart
  };
})(window);
