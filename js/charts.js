import { formatCurrency } from './salaryEngine.js';

const BAR_COLORS = {
  base: 'var(--chart-1)',
  experience: 'var(--chart-2)',
  role: 'var(--chart-3)',
  companyMode: 'var(--chart-4)',
  skills: 'var(--chart-5)',
};

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderBreakdownChart(container, breakdown, currency) {
  if (!container) return;
  const maxAbs = Math.max(...breakdown.map((item) => Math.abs(item.usd)), 1);

  container.innerHTML = breakdown
    .map((item, idx) => {
      const widthPct = Math.max(4, Math.min(100, Math.round((Math.abs(item.usd) / maxAbs) * 100)));
      const isNegative = item.usd < 0;
      const formattedVal = formatCurrency(item.usd, currency, {
        compact: currency === 'INR',
        showSign: item.id !== 'base',
      });
      const fillColor = isNegative ? 'var(--danger)' : BAR_COLORS[item.id] || 'var(--accent)';
      const pctText = `${item.sharePct > 0 && item.id !== 'base' ? '+' : ''}${item.sharePct.toFixed(1)}%`;

      return `
        <div class="breakdown-row" data-breakdown-idx="${idx}" tabindex="0" title="${escapeHtml(item.label)}: ${escapeHtml(formattedVal)} (${escapeHtml(pctText)})">
          <div class="breakdown-meta">
            <span class="breakdown-label">${escapeHtml(item.label)}</span>
            <span class="breakdown-value mono">${escapeHtml(formattedVal)} <span class="breakdown-pct">(${escapeHtml(pctText)})</span></span>
          </div>
          <div class="breakdown-track" role="img" aria-label="${escapeHtml(item.shortLabel)} contributes ${escapeHtml(formattedVal)}">
            <div class="breakdown-bar" style="width: ${widthPct}%; background: ${fillColor};"></div>
          </div>
        </div>
      `;
    })
    .join('');

  const rows = container.querySelectorAll('.breakdown-row');
  rows.forEach((row) => {
    const activate = () => {
      rows.forEach((r) => r.classList.remove('is-active'));
      row.classList.add('is-active');
    };
    row.addEventListener('click', activate);
    row.addEventListener('mouseenter', activate);
    row.addEventListener('focus', activate);
  });
}

export function renderGrowthChart(container, points, currency) {
  if (!container || !points.length) return;

  const width = 540;
  const height = 240;
  const pad = { top: 20, right: 20, bottom: 36, left: 74 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const values = points.map((p) => p.annualUsd);
  const minVal = Math.min(...values) * 0.85;
  const maxVal = Math.max(...values) * 1.08;
  const range = Math.max(maxVal - minVal, 1);

  const coords = points.map((p, idx) => {
    const x = pad.left + (points.length > 1 ? (idx / (points.length - 1)) * plotW : plotW / 2);
    const y = pad.top + plotH - ((p.annualUsd - minVal) / range) * plotH;
    return { ...p, x, y };
  });

  const linePath = coords
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(pad.top + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(pad.top + plotH).toFixed(1)} Z`;

  const gridTicks = [0, 0.33, 0.66, 1].map((t) => {
    const val = minVal + range * t;
    const y = pad.top + plotH - t * plotH;
    return {
      y,
      label: formatCurrency(val, currency, { compact: true }),
    };
  });

  const gridSvg = gridTicks
    .map(
      (tick) => `
      <line x1="${pad.left}" y1="${tick.y.toFixed(1)}" x2="${width - pad.right}" y2="${tick.y.toFixed(1)}" class="chart-grid-line" />
      <text x="${pad.left - 10}" y="${(tick.y + 4).toFixed(1)}" text-anchor="end" class="chart-axis-text">${escapeHtml(tick.label)}</text>
    `
    )
    .join('');

  const xLabelsSvg = coords
    .map(
      (pt) => `
      <text x="${pt.x.toFixed(1)}" y="${height - 10}" text-anchor="middle" class="chart-axis-text">${escapeHtml(pt.label)} (${pt.experience}y)</text>
    `
    )
    .join('');

  const lastIdx = coords.length - 1;
  const pointsSvg = coords
    .map((pt, idx) => {
      const formatted = formatCurrency(pt.annualUsd, currency, { compact: currency === 'INR' });
      const exact = formatCurrency(pt.annualUsd, currency);
      return `
        <g class="chart-point-group${idx === lastIdx ? ' is-active-point' : ''}" data-point-index="${idx}" tabindex="0" role="button" aria-label="${escapeHtml(pt.label)} at ${pt.experience} years experience: ${escapeHtml(exact)}">
          <circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="14" fill="transparent" />
          <circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="4.5" class="chart-point-dot" />
          <title>${escapeHtml(pt.label)} (${pt.experience} yrs exp): ${escapeHtml(formatted)} (${escapeHtml(exact)})</title>
        </g>
      `;
    })
    .join('');

  const lastPoint = coords[lastIdx];
  const initialCaption = `${lastPoint.label} (${lastPoint.experience} yrs exp): ${formatCurrency(lastPoint.annualUsd, currency, { compact: currency === 'INR' })} (${formatCurrency(lastPoint.annualUsd, currency)}/yr)`;

  container.innerHTML = `
    <div class="chart-readout mono" data-growth-readout>${escapeHtml(initialCaption)}</div>
    <svg viewBox="0 0 ${width} ${height}" class="growth-svg" role="img" aria-label="10-year projected salary growth line chart">
      <defs>
        <linearGradient id="growthAreaGradient" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="var(--accent)" stop-opacity="0.24" />
          <stop offset="100%" stop-color="var(--accent)" stop-opacity="0.01" />
        </linearGradient>
      </defs>
      ${gridSvg}
      <path d="${areaPath}" fill="url(#growthAreaGradient)" />
      <path d="${linePath}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />
      ${xLabelsSvg}
      ${pointsSvg}
    </svg>
  `;

  const readoutEl = container.querySelector('[data-growth-readout]');
  const pointEls = container.querySelectorAll('.chart-point-group');
  pointEls.forEach((group) => {
    const updateReadout = () => {
      const idx = Number(group.getAttribute('data-point-index'));
      const pt = coords[idx];
      if (!pt || !readoutEl) return;
      pointEls.forEach((p) => p.classList.remove('is-active-point'));
      group.classList.add('is-active-point');
      const compactVal = formatCurrency(pt.annualUsd, currency, { compact: currency === 'INR' });
      const exactVal = formatCurrency(pt.annualUsd, currency);
      readoutEl.textContent = `${pt.label} (${pt.experience} yrs exp): ${compactVal} (${exactVal}/yr)`;
    };
    group.addEventListener('mouseenter', updateReadout);
    group.addEventListener('focus', updateReadout);
    group.addEventListener('click', updateReadout);
  });
}

export function renderComparisonChart(container, milestones, currency, labelA, labelB) {
  if (!container || !milestones.length) return;
  const maxVal = Math.max(
    ...milestones.flatMap((m) => [m.usdA, m.usdB]),
    1
  );

  container.innerHTML = `
    <div class="compare-legend">
      <span class="legend-item"><span class="legend-swatch swatch-a" aria-hidden="true"></span>Scenario A: ${escapeHtml(labelA)}</span>
      <span class="legend-item"><span class="legend-swatch swatch-b" aria-hidden="true"></span>Scenario B: ${escapeHtml(labelB)}</span>
    </div>
    <div class="compare-bars-grid">
      ${milestones
        .map((m) => {
          const pctA = Math.max(6, Math.round((m.usdA / maxVal) * 100));
          const pctB = Math.max(6, Math.round((m.usdB / maxVal) * 100));
          const textA = formatCurrency(m.usdA, currency, { compact: currency === 'INR' });
          const textB = formatCurrency(m.usdB, currency, { compact: currency === 'INR' });
          return `
            <div class="compare-milestone">
              <div class="compare-milestone-label">${escapeHtml(m.label)}</div>
              <div class="compare-pair">
                <div class="compare-bar-row">
                  <span class="compare-tag">A</span>
                  <div class="compare-track"><div class="compare-bar bar-a" style="width: ${pctA}%"></div></div>
                  <span class="compare-val mono">${escapeHtml(textA)}</span>
                </div>
                <div class="compare-bar-row">
                  <span class="compare-tag">B</span>
                  <div class="compare-track"><div class="compare-bar bar-b" style="width: ${pctB}%"></div></div>
                  <span class="compare-val mono">${escapeHtml(textB)}</span>
                </div>
              </div>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}
