import {
  COMPANY_SIZES,
  DEFAULT_INPUT,
  EDUCATION_LEVELS,
  JOB_ROLES,
  LOCATIONS,
  SKILLS,
  WORK_MODES,
  calculateGrowthProjection,
  calculateSalary,
  compareScenarios,
  formatCurrency,
  resolveCurrency,
} from './salaryEngine.js';
import {
  renderBreakdownChart,
  renderComparisonChart,
  renderGrowthChart,
} from './charts.js';
import {
  addHistoryEntry,
  buildHistoryCsv,
  clearHistory,
  deleteHistoryEntry,
  loadHistory,
  loadTheme,
  saveTheme,
  triggerCsvDownload,
} from './storage.js';
import {
  buildPlainTextReport,
  buildSalaryReportPdfBytes,
  buildStandaloneHtmlReport,
  downloadBlob,
  formatSalaryHeadline,
  formatSalaryRange,
} from './reportExport.js';
import { SalaryScene3D } from './scene3d.js';

let salaryScene3d = null;

const state = {
  activeView: 'predictor',
  currencyMode: 'AUTO', // 'AUTO' | 'INR' | 'USD'
  theme: loadTheme(),
  scene3dMode: 'breakdown', // 'breakdown' | 'growth'
  scene3dCamera: 'isometric', // 'isometric' | 'front' | 'top'
  activePreset: null,
  input: { ...DEFAULT_INPUT, skills: [...DEFAULT_INPUT.skills] },
  compareA: { ...DEFAULT_INPUT, skills: [...DEFAULT_INPUT.skills] },
  compareB: {
    experience: 3,
    education: '2',
    role: '1',
    location: '5', // Remote (Global)
    companySize: 'mnc',
    workMode: 'remote',
    skills: ['python', 'webdev'],
  },
  history: loadHistory(),
  historyQuery: '',
};

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showToast(message) {
  const toastEl = document.getElementById('appToast');
  if (!toastEl) return;
  toastEl.textContent = message;
  toastEl.classList.remove('hidden');
  window.clearTimeout(showToast._timer);
  showToast._timer = window.setTimeout(() => {
    toastEl.classList.add('hidden');
  }, 3400);
}

function showFeedback(message) {
  const el = document.getElementById('saveFeedback');
  if (el) {
    el.textContent = message;
    window.clearTimeout(showFeedback._timer);
    showFeedback._timer = window.setTimeout(() => {
      el.textContent = '';
    }, 3400);
  }
  showToast(message);
}

async function copyTextToClipboard(text) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below for restricted iframe contexts
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

function populateSelect(selectEl, items, selectedId) {
  if (!selectEl) return;
  selectEl.innerHTML = items
    .map(
      (item) =>
        `<option value="${item.id}"${item.id === String(selectedId) ? ' selected' : ''}>${escapeHtml(item.label)}</option>`
    )
    .join('');
}

function applyTheme(theme) {
  state.theme = theme;
  const isDark = theme === 'dark';
  document.documentElement.classList.toggle('dark', isDark);
  saveTheme(theme);

  const btn = document.getElementById('themeToggleBtn');
  const label = document.getElementById('themeToggleLabel');
  if (btn && label) {
    btn.setAttribute('aria-pressed', String(isDark));
    btn.setAttribute('aria-label', isDark ? 'Switch to light mode' : 'Switch to dark mode');
    label.textContent = isDark ? 'Light Mode' : 'Dark Mode';
  }
  salaryScene3d?.setTheme(theme);
}

function updateSliderFill(sliderEl) {
  if (!sliderEl) return;
  const min = Number(sliderEl.min) || 0;
  const max = Number(sliderEl.max) || 40;
  const val = Number(sliderEl.value) || 0;
  const pct = ((val - min) / (max - min)) * 100;
  sliderEl.style.setProperty('--slider-pct', `${pct}%`);
}

function renderOptionButtons(container, items, selectedId, onSelect) {
  if (!container) return;
  container.innerHTML = items
    .map(
      (item) => `
      <button
        type="button"
        class="option-btn${item.id === selectedId ? ' is-selected' : ''}"
        data-option-id="${item.id}"
        aria-pressed="${item.id === selectedId}"
      >${escapeHtml(item.label)}</button>
    `
    )
    .join('');

  container.querySelectorAll('.option-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      onSelect(btn.getAttribute('data-option-id'));
    });
  });
}

function renderSkillToggles(container, selectedSkills, onToggle) {
  if (!container) return;
  container.innerHTML = SKILLS.map((skill) => {
    const active = selectedSkills.includes(skill.id);
    return `
      <button
        type="button"
        class="skill-toggle${active ? ' is-selected' : ''}"
        data-skill-id="${skill.id}"
        aria-pressed="${active}"
      >
        <span class="skill-label-text">${escapeHtml(skill.label)}</span>
        <span class="skill-check" aria-hidden="true">${active ? '✓' : '+'}</span>
      </button>
    `;
  }).join('');

  container.querySelectorAll('.skill-toggle').forEach((btn) => {
    btn.addEventListener('click', () => {
      onToggle(btn.getAttribute('data-skill-id'));
    });
  });
}

function syncPredictorControls() {
  const slider = document.getElementById('experienceSlider');
  const numInput = document.getElementById('experience');
  const readout = document.getElementById('experienceReadout');
  const skillsCount = document.getElementById('skillsCountReadout');

  if (slider) {
    slider.value = String(state.input.experience);
    updateSliderFill(slider);
  }
  if (numInput) numInput.value = String(state.input.experience);
  if (readout) {
    const yrs = state.input.experience;
    readout.textContent = `${yrs} ${yrs === 1 ? 'yr' : 'yrs'}`;
  }

  const eduSelect = document.getElementById('education');
  const roleSelect = document.getElementById('role');
  const locSelect = document.getElementById('location');
  if (eduSelect) eduSelect.value = state.input.education;
  if (roleSelect) roleSelect.value = state.input.role;
  if (locSelect) locSelect.value = state.input.location;

  renderOptionButtons(
    document.getElementById('companySizeGroup'),
    COMPANY_SIZES,
    state.input.companySize,
    (id) => {
      state.input.companySize = id;
      syncPredictorControls();
      renderPredictorResults();
    }
  );

  renderOptionButtons(
    document.getElementById('workModeGroup'),
    WORK_MODES,
    state.input.workMode,
    (id) => {
      state.input.workMode = id;
      syncPredictorControls();
      renderPredictorResults();
    }
  );

  renderSkillToggles(
    document.getElementById('skillsGroup'),
    state.input.skills,
    (skillId) => {
      const exists = state.input.skills.includes(skillId);
      state.input.skills = exists
        ? state.input.skills.filter((s) => s !== skillId)
        : [...state.input.skills, skillId];
      syncPredictorControls();
      renderPredictorResults();
    }
  );

  if (skillsCount) {
    skillsCount.textContent = `${state.input.skills.length} selected`;
  }
}

function renderPredictorResults() {
  const prediction = calculateSalary(state.input);
  const currency = resolveCurrency(state.input.location, state.currencyMode);
  const growthPoints = calculateGrowthProjection(state.input, 10, 2);

  const summaryEl = document.getElementById('resultProfileSummary');
  const currencyNoteEl = document.getElementById('activeCurrencyNote');
  const salaryEl = document.getElementById('predictedSalary');
  const unitEl = document.getElementById('predictedSalaryUnit');
  const rangeEl = document.getElementById('salaryRange');
  const exactAnnualEl = document.getElementById('exactAnnualSalary');
  const monthlyEl = document.getElementById('monthlySalary');

  if (summaryEl) {
    summaryEl.textContent = `${prediction.labels.role} · ${prediction.labels.locationShort} · ${prediction.labels.companySize} · ${prediction.labels.workMode}`;
  }
  if (currencyNoteEl) {
    const modeLabel = state.currencyMode === 'AUTO' ? 'Auto' : 'Manual';
    currencyNoteEl.textContent = `${modeLabel} · ${currency === 'INR' ? 'INR (₹)' : 'USD ($)'}`;
  }
  if (salaryEl && unitEl) {
    if (currency === 'INR') {
      salaryEl.textContent = formatCurrency(prediction.annualUsd, 'INR', { compact: true });
      unitEl.textContent = 'per annum';
    } else {
      salaryEl.textContent = formatCurrency(prediction.annualUsd, 'USD');
      unitEl.textContent = '/ year';
    }
  }
  if (rangeEl) {
    rangeEl.textContent = formatSalaryRange(prediction, currency);
  }
  if (exactAnnualEl) {
    exactAnnualEl.textContent = formatCurrency(prediction.annualUsd, currency);
  }
  if (monthlyEl) {
    monthlyEl.textContent = `${formatCurrency(prediction.monthlyUsd, currency)} / mo`;
  }

  renderBreakdownChart(document.getElementById('breakdownChart'), prediction.breakdown, currency);
  renderGrowthChart(document.getElementById('growthChart'), growthPoints, currency);

  if (salaryScene3d) {
    const format3dAmount = (usd, showSign) =>
      formatCurrency(usd, currency, {
        compact: currency === 'INR',
        showSign: Boolean(showSign),
      });
    salaryScene3d.setData(prediction.breakdown, growthPoints, format3dAmount);
  }

  // Bidirectional sync: clicking a breakdown row highlights the corresponding 3D pillar
  document.querySelectorAll('#breakdownChart .breakdown-row').forEach((row, idx) => {
    row.addEventListener('click', () => {
      if (state.scene3dMode === 'breakdown') {
        salaryScene3d?.setSelectedIndex(idx, true);
      }
    });
  });
}

function updateStage3dInspector(activeDesc, mode, descriptors) {
  const labelEl = document.getElementById('stage3dInspectLabel');
  const metaEl = document.getElementById('stage3dInspectMeta');
  const valueEl = document.getElementById('stage3dInspectValue');
  const navEl = document.getElementById('stage3dQuickNav');

  if (labelEl) labelEl.textContent = activeDesc.label;
  if (metaEl) {
    const prefix = mode === 'growth' ? 'Career Milestone' : 'Compensation Factor';
    metaEl.textContent = `${prefix} · ${activeDesc.metaDetail}`;
  }
  if (valueEl) valueEl.textContent = activeDesc.formattedValue;

  if (navEl && Array.isArray(descriptors)) {
    navEl.innerHTML = descriptors
      .map(
        (d) => `
          <button
            type="button"
            class="stage3d-nav-btn${d.index === activeDesc.index ? ' is-active' : ''}"
            data-3d-select="${d.index}"
            aria-pressed="${d.index === activeDesc.index}"
          >${escapeHtml(d.shortLabel)}</button>
        `
      )
      .join('');

    navEl.querySelectorAll('[data-3d-select]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-3d-select'));
        salaryScene3d?.setSelectedIndex(idx, true);
      });
    });
  }
}

function syncCompareInputs() {
  const fields = [
    ['A', state.compareA],
    ['B', state.compareB],
  ];
  fields.forEach(([suffix, scenario]) => {
    const expEl = document.getElementById(`compareExp${suffix}`);
    const eduEl = document.getElementById(`compareEdu${suffix}`);
    const roleEl = document.getElementById(`compareRole${suffix}`);
    const locEl = document.getElementById(`compareLoc${suffix}`);
    const sizeEl = document.getElementById(`compareSize${suffix}`);
    const modeEl = document.getElementById(`compareMode${suffix}`);

    if (expEl) expEl.value = String(scenario.experience);
    if (eduEl) eduEl.value = scenario.education;
    if (roleEl) roleEl.value = scenario.role;
    if (locEl) locEl.value = scenario.location;
    if (sizeEl) sizeEl.value = scenario.companySize;
    if (modeEl) modeEl.value = scenario.workMode;

    renderSkillToggles(
      document.getElementById(`compareSkills${suffix}`),
      scenario.skills,
      (skillId) => {
        const exists = scenario.skills.includes(skillId);
        scenario.skills = exists
          ? scenario.skills.filter((s) => s !== skillId)
          : [...scenario.skills, skillId];
        state.activePreset = null;
        syncPresetHighlight();
        syncCompareInputs();
        renderCompareView();
      }
    );
  });
}

function syncPresetHighlight() {
  document.querySelectorAll('[data-compare-preset]').forEach((btn) => {
    const active = btn.getAttribute('data-compare-preset') === state.activePreset;
    btn.classList.toggle('is-active-preset', active);
    btn.setAttribute('aria-pressed', String(active));
  });
}

function renderCompareView() {
  const comparison = compareScenarios(state.compareA, state.compareB);
  const currency =
    state.currencyMode === 'AUTO'
      ? comparison.scenarioA.defaultCurrency === 'INR' && comparison.scenarioB.defaultCurrency === 'INR'
        ? 'INR'
        : 'USD'
      : state.currencyMode;

  const currencyNoteEl = document.getElementById('compareCurrencyNote');
  if (currencyNoteEl) {
    const modeLabel = state.currencyMode === 'AUTO' ? 'Auto' : 'Manual';
    currencyNoteEl.textContent = `${modeLabel} · ${currency === 'INR' ? 'INR (₹)' : 'USD ($)'}`;
  }

  const salA = document.getElementById('compareSalaryA');
  const salB = document.getElementById('compareSalaryB');
  const winnerEl = document.getElementById('compareWinnerText');
  const diffEl = document.getElementById('compareDiffAmount');
  const pctEl = document.getElementById('compareDiffPct');

  if (salA) salA.textContent = formatCurrency(comparison.scenarioA.annualUsd, currency, { compact: currency === 'INR' });
  if (salB) salB.textContent = formatCurrency(comparison.scenarioB.annualUsd, currency, { compact: currency === 'INR' });

  if (winnerEl) {
    if (comparison.winner === 'B') {
      winnerEl.textContent = `Scenario B (${comparison.scenarioB.labels.role} · ${comparison.scenarioB.labels.locationShort})`;
    } else if (comparison.winner === 'A') {
      winnerEl.textContent = `Scenario A (${comparison.scenarioA.labels.role} · ${comparison.scenarioA.labels.locationShort})`;
    } else {
      winnerEl.textContent = 'Equal compensation';
    }
  }

  if (diffEl) {
    diffEl.textContent = `${formatCurrency(Math.abs(comparison.diffUsd), currency, { compact: currency === 'INR' })} / yr`;
  }

  if (pctEl) {
    const absPct = Math.abs(comparison.percentDiff).toFixed(1);
    if (comparison.winner === 'B') {
      pctEl.textContent = `+${absPct}% in Scenario B`;
    } else if (comparison.winner === 'A') {
      pctEl.textContent = `+${absPct}% in Scenario A`;
    } else {
      pctEl.textContent = '0.0% difference';
    }
  }

  renderComparisonChart(
    document.getElementById('comparisonChart'),
    comparison.milestones,
    currency,
    `${comparison.scenarioA.labels.role} (${comparison.scenarioA.labels.locationShort})`,
    `${comparison.scenarioB.labels.role} (${comparison.scenarioB.labels.locationShort})`
  );
}

function renderHistoryView() {
  const badge = document.getElementById('historyCountBadge');
  if (badge) badge.textContent = String(state.history.length);

  const exportBtn = document.getElementById('exportHistoryCsvBtn');
  const clearBtn = document.getElementById('clearHistoryBtn');
  const hasEntries = state.history.length > 0;
  if (exportBtn) exportBtn.disabled = !hasEntries;
  if (clearBtn) clearBtn.disabled = !hasEntries;

  const emptyEl = document.getElementById('historyEmptyState');
  const tableWrap = document.getElementById('historyTableWrap');
  const tbody = document.getElementById('historyTableBody');
  if (!emptyEl || !tableWrap || !tbody) return;

  const query = state.historyQuery.trim().toLowerCase();
  const filtered = state.history.filter((entry) => {
    if (!query) return true;
    const haystack = [
      entry.labels.role,
      entry.labels.location,
      entry.labels.education,
      entry.labels.companySize,
      entry.labels.workMode,
      ...entry.labels.skills,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(query);
  });

  if (!hasEntries) {
    emptyEl.classList.remove('hidden');
    tableWrap.classList.add('hidden');
    return;
  }

  emptyEl.classList.add('hidden');
  tableWrap.classList.remove('hidden');

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="7" style="text-align: center; padding: 1.75rem; color: var(--text-subtle);">
          No saved predictions match "${escapeHtml(state.historyQuery)}".
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = filtered
    .map((entry) => {
      const currency =
        state.currencyMode === 'AUTO' ? entry.currencyUsed || 'USD' : state.currencyMode;
      const dateStr = new Date(entry.timestamp).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
      const mainSalary = formatCurrency(entry.annualUsd, currency, {
        compact: currency === 'INR',
      });
      const exactSalary = formatCurrency(entry.annualUsd, currency);
      const skillsText =
        entry.labels.skills.length > 0
          ? entry.labels.skills.slice(0, 3).join(', ') +
            (entry.labels.skills.length > 3 ? ` +${entry.labels.skills.length - 3}` : '')
          : 'None';

      return `
        <tr>
          <td class="mono cell-sub" data-label="Date">${escapeHtml(dateStr)}</td>
          <td data-label="Role & Education">
            <div class="cell-primary">${escapeHtml(entry.labels.role)}</div>
            <div class="cell-sub">${escapeHtml(entry.labels.education)}</div>
          </td>
          <td data-label="Location & Mode">
            <div class="cell-primary">${escapeHtml(entry.labels.locationShort)}</div>
            <div class="cell-sub">${escapeHtml(entry.labels.companySize)} · ${escapeHtml(entry.labels.workMode)}</div>
          </td>
          <td class="num-col mono" data-label="Experience">${entry.input.experience}y</td>
          <td class="cell-sub" data-label="Skills">${escapeHtml(skillsText)}</td>
          <td class="num-col" data-label="Estimated Salary">
            <div class="cell-primary mono">${escapeHtml(mainSalary)}</div>
            <div class="cell-sub mono">${escapeHtml(exactSalary)}</div>
          </td>
          <td class="actions-col" data-label="Actions">
            <div class="row-actions">
              <button type="button" class="link-action" data-load-history="${entry.id}" aria-label="Load ${escapeHtml(entry.labels.role)} prediction">Load</button>
              <button type="button" class="link-action link-action-danger" data-delete-history="${entry.id}" aria-label="Delete ${escapeHtml(entry.labels.role)} prediction">Delete</button>
            </div>
          </td>
        </tr>
      `;
    })
    .join('');

  tbody.querySelectorAll('[data-load-history]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-load-history');
      const found = state.history.find((item) => item.id === id);
      if (!found) return;
      state.input = { ...found.input, skills: [...found.input.skills] };
      syncPredictorControls();
      renderPredictorResults();
      switchView('predictor');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      showToast(`Loaded ${found.labels.role} (${found.labels.locationShort}) into Predictor.`);
    });
  });

  tbody.querySelectorAll('[data-delete-history]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-delete-history');
      state.history = deleteHistoryEntry(id);
      renderHistoryView();
      showToast('Deleted prediction from History.');
    });
  });
}

function openReportModal() {
  const modal = document.getElementById('reportModal');
  const contentEl = document.getElementById('reportPreviewContent');
  if (!modal || !contentEl) return;

  const prediction = calculateSalary(state.input);
  const currency = resolveCurrency(state.input.location, state.currencyMode);
  const growthPoints = calculateGrowthProjection(state.input, 10, 2);
  const generatedAt = new Date().toLocaleString();
  const skillsText =
    prediction.labels.skills.length > 0 ? prediction.labels.skills.join(', ') : 'None selected';

  const breakdownRows = prediction.breakdown
    .map((item) => {
      const val = formatCurrency(item.usd, currency, {
        compact: currency === 'INR',
        showSign: item.id !== 'base',
      });
      const pct = `${item.sharePct > 0 && item.id !== 'base' ? '+' : ''}${item.sharePct.toFixed(1)}%`;
      return `
        <tr>
          <td>${escapeHtml(item.label)}</td>
          <td class="num-col mono">${escapeHtml(val)}</td>
          <td class="num-col mono">${escapeHtml(pct)}</td>
        </tr>
      `;
    })
    .join('');

  const growthRows = growthPoints
    .map((pt) => {
      const compact = formatCurrency(pt.annualUsd, currency, { compact: currency === 'INR' });
      const exact = formatCurrency(pt.annualUsd, currency);
      return `
        <tr>
          <td>${escapeHtml(pt.label)} (${pt.experience} yrs exp)</td>
          <td class="num-col mono">${escapeHtml(compact)}</td>
          <td class="num-col mono">${escapeHtml(exact)} / yr</td>
        </tr>
      `;
    })
    .join('');

  contentEl.innerHTML = `
    <div class="report-sheet">
      <div class="report-sheet-head">
        <div class="report-sheet-brand">
          <img src="AICTE logo.jpeg" alt="AICTE Logo" class="report-sheet-logo" referrerpolicy="no-referrer">
          <div>
            <h3 class="report-sheet-title">Employee Salary Predictor — Compensation Report</h3>
            <p class="report-sheet-meta">Internship Project · Edunet Foundation in collaboration with AICTE and IBM</p>
            <p class="report-sheet-meta">Name: JITENDRA · University: RTU KOTA · ID: STU67d28d8d705881741852045</p>
          </div>
        </div>
        <div class="report-sheet-date mono">${escapeHtml(generatedAt)}</div>
      </div>

      <div class="report-sheet-hero">
        <div class="report-sheet-kicker">${escapeHtml(prediction.labels.role)} · ${escapeHtml(prediction.labels.location)} · ${escapeHtml(prediction.labels.companySize)} · ${escapeHtml(prediction.labels.workMode)}</div>
        <div class="report-sheet-salary mono">${escapeHtml(formatSalaryHeadline(prediction, currency))}</div>
        <div class="report-sheet-sub mono">
          Market Range: ${escapeHtml(formatSalaryRange(prediction, currency))} · Monthly Gross: ${escapeHtml(formatCurrency(prediction.monthlyUsd, currency))} / mo
        </div>
      </div>

      <div class="report-sheet-section">
        <h4>Candidate Profile</h4>
        <div class="report-profile-grid">
          <div class="report-kv"><span class="report-k">Experience</span><span class="report-v mono">${prediction.input.experience} years</span></div>
          <div class="report-kv"><span class="report-k">Education</span><span class="report-v">${escapeHtml(prediction.labels.education)}</span></div>
          <div class="report-kv"><span class="report-k">Job Role</span><span class="report-v">${escapeHtml(prediction.labels.role)}</span></div>
          <div class="report-kv"><span class="report-k">Location</span><span class="report-v">${escapeHtml(prediction.labels.location)}</span></div>
          <div class="report-kv"><span class="report-k">Company Size</span><span class="report-v">${escapeHtml(prediction.labels.companySize)}</span></div>
          <div class="report-kv"><span class="report-k">Work Mode</span><span class="report-v">${escapeHtml(prediction.labels.workMode)}</span></div>
          <div class="report-kv report-kv-full"><span class="report-k">Tech Skills</span><span class="report-v">${escapeHtml(skillsText)}</span></div>
        </div>
      </div>

      <div class="report-sheet-section">
        <h4>Salary Factor Breakdown</h4>
        <div class="report-table-wrap">
          <table class="report-table">
            <thead>
              <tr><th>Factor</th><th class="num-col">Contribution</th><th class="num-col">Share</th></tr>
            </thead>
            <tbody>${breakdownRows}</tbody>
          </table>
        </div>
      </div>

      <div class="report-sheet-section">
        <h4>10-Year Career Growth Projection</h4>
        <div class="report-table-wrap">
          <table class="report-table">
            <thead>
              <tr><th>Milestone</th><th class="num-col">Projected</th><th class="num-col">Exact Annual</th></tr>
            </thead>
            <tbody>${growthRows}</tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  if (typeof modal.showModal === 'function') {
    if (!modal.open) modal.showModal();
  } else {
    modal.setAttribute('open', '');
  }
}

function closeReportModal() {
  const modal = document.getElementById('reportModal');
  if (!modal) return;
  if (typeof modal.close === 'function' && modal.open) {
    modal.close();
  } else {
    modal.removeAttribute('open');
  }
}

function switchView(viewName) {
  state.activeView = viewName;
  document.querySelectorAll('[data-view-tab]').forEach((tab) => {
    const isActive = tab.getAttribute('data-view-tab') === viewName;
    tab.classList.toggle('is-active', isActive);
    if (isActive) {
      tab.setAttribute('aria-current', 'page');
    } else {
      tab.removeAttribute('aria-current');
    }
  });

  ['predictor', 'compare', 'history'].forEach((name) => {
    const panel = document.getElementById(`view-${name}`);
    if (panel) {
      panel.classList.toggle('hidden', name !== viewName);
    }
  });

  if (viewName === 'compare') {
    syncCompareInputs();
    syncPresetHighlight();
    renderCompareView();
  } else if (viewName === 'history') {
    renderHistoryView();
  } else if (viewName === 'predictor') {
    window.requestAnimationFrame(() => {
      salaryScene3d?._onResize?.();
    });
  }
}

function wireEvents() {
  // Navigation tabs
  document.querySelectorAll('[data-view-tab]').forEach((tab) => {
    tab.addEventListener('click', () => {
      switchView(tab.getAttribute('data-view-tab'));
    });
  });

  document.getElementById('brandHomeLink')?.addEventListener('click', (e) => {
    e.preventDefault();
    switchView('predictor');
  });

  // Currency mode toggle
  document.querySelectorAll('[data-currency-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.currencyMode = btn.getAttribute('data-currency-mode');
      document.querySelectorAll('[data-currency-mode]').forEach((b) => {
        const active = b.getAttribute('data-currency-mode') === state.currencyMode;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      renderPredictorResults();
      renderCompareView();
      renderHistoryView();
    });
  });

  // Theme toggle
  document.getElementById('themeToggleBtn')?.addEventListener('click', () => {
    const nextTheme = state.theme === 'dark' ? 'light' : 'dark';
    applyTheme(nextTheme);
    showToast(nextTheme === 'dark' ? 'Dark Mode enabled.' : 'Light Mode enabled.');
  });

  // 3D Stage Mode switcher (Breakdown vs Career Growth)
  document.querySelectorAll('[data-3d-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextMode = btn.getAttribute('data-3d-mode');
      state.scene3dMode = nextMode;
      document.querySelectorAll('[data-3d-mode]').forEach((b) => {
        const active = b.getAttribute('data-3d-mode') === nextMode;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      salaryScene3d?.setMode(nextMode);
    });
  });

  // 3D Stage Camera presets
  document.querySelectorAll('[data-3d-camera]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = btn.getAttribute('data-3d-camera');
      state.scene3dCamera = preset;
      document.querySelectorAll('[data-3d-camera]').forEach((b) => {
        const active = b.getAttribute('data-3d-camera') === preset;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      salaryScene3d?.setCameraPreset(preset);
    });
  });

  // Report Preview & Export Modal triggers
  document.getElementById('printReportBtn')?.addEventListener('click', openReportModal);
  document.getElementById('printFromResultBtn')?.addEventListener('click', openReportModal);
  document.getElementById('closeReportModalBtn')?.addEventListener('click', closeReportModal);

  // Close modal when clicking backdrop
  document.getElementById('reportModal')?.addEventListener('click', (e) => {
    const modal = document.getElementById('reportModal');
    if (e.target === modal) {
      closeReportModal();
    }
  });

  // Modal export actions
  document.getElementById('downloadPdfReportBtn')?.addEventListener('click', () => {
    const prediction = calculateSalary(state.input);
    const currency = resolveCurrency(state.input.location, state.currencyMode);
    const growthPoints = calculateGrowthProjection(state.input, 10, 2);
    const pdfBytes = buildSalaryReportPdfBytes(prediction, growthPoints, currency);
    const slug = prediction.labels.role.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    downloadBlob(new Blob([pdfBytes], { type: 'application/pdf' }), `salary-report-${slug}.pdf`);
    showToast('Downloaded PDF report.');
  });

  document.getElementById('downloadHtmlReportBtn')?.addEventListener('click', () => {
    const prediction = calculateSalary(state.input);
    const currency = resolveCurrency(state.input.location, state.currencyMode);
    const growthPoints = calculateGrowthProjection(state.input, 10, 2);
    const html = buildStandaloneHtmlReport(prediction, growthPoints, currency);
    const slug = prediction.labels.role.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    downloadBlob(new Blob([html], { type: 'text/html;charset=utf-8' }), `salary-report-${slug}.html`);
    showToast('Downloaded HTML report.');
  });

  document.getElementById('copyReportTextBtn')?.addEventListener('click', async () => {
    const prediction = calculateSalary(state.input);
    const currency = resolveCurrency(state.input.location, state.currencyMode);
    const growthPoints = calculateGrowthProjection(state.input, 10, 2);
    const plain = buildPlainTextReport(prediction, growthPoints, currency);
    const ok = await copyTextToClipboard(plain);
    showToast(ok ? 'Report summary copied to clipboard.' : 'Could not access clipboard — use Download PDF.');
  });

  document.getElementById('nativePrintBtn')?.addEventListener('click', () => {
    try {
      window.print();
      showToast('Sent to browser print dialog (or use Download PDF if preview blocks print).');
    } catch {
      showToast('Preview blocked browser print — click Download PDF instead.');
    }
  });

  // Experience slider + numeric input two-way sync
  const slider = document.getElementById('experienceSlider');
  const numInput = document.getElementById('experience');
  slider?.addEventListener('input', () => {
    state.input.experience = parseFloat(slider.value) || 0;
    syncPredictorControls();
    renderPredictorResults();
  });
  numInput?.addEventListener('input', () => {
    const raw = parseFloat(numInput.value);
    if (Number.isNaN(raw)) return;
    state.input.experience = Math.min(40, Math.max(0, raw));
    if (slider) {
      slider.value = String(state.input.experience);
      updateSliderFill(slider);
    }
    const readout = document.getElementById('experienceReadout');
    if (readout) {
      readout.textContent = `${state.input.experience} ${state.input.experience === 1 ? 'yr' : 'yrs'}`;
    }
    renderPredictorResults();
  });
  numInput?.addEventListener('blur', () => {
    numInput.value = String(state.input.experience);
  });

  // Selects
  document.getElementById('education')?.addEventListener('change', (e) => {
    state.input.education = e.target.value;
    renderPredictorResults();
  });
  document.getElementById('role')?.addEventListener('change', (e) => {
    state.input.role = e.target.value;
    renderPredictorResults();
  });
  document.getElementById('location')?.addEventListener('change', (e) => {
    state.input.location = e.target.value;
    renderPredictorResults();
  });

  // Form submit -> predict & save to history
  document.getElementById('salaryForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const prediction = calculateSalary(state.input);
    const currency = resolveCurrency(state.input.location, state.currencyMode);
    const { history } = addHistoryEntry(prediction, currency);
    state.history = history;
    renderPredictorResults();
    renderHistoryView();

    const resultsPanel = document.getElementById('resultsPanel');
    if (resultsPanel) {
      resultsPanel.classList.remove('is-highlighted');
      void resultsPanel.offsetWidth;
      resultsPanel.classList.add('is-highlighted');
    }

    showFeedback(
      `Saved ${prediction.labels.role} (${formatCurrency(prediction.annualUsd, currency, { compact: currency === 'INR' })}) to History.`
    );
  });

  // Reset form
  document.getElementById('resetBtn')?.addEventListener('click', () => {
    state.input = { ...DEFAULT_INPUT, skills: [...DEFAULT_INPUT.skills] };
    syncPredictorControls();
    renderPredictorResults();
    showFeedback('Inputs reset to default profile.');
  });

  // Send current profile to Compare mode
  document.getElementById('sendToCompareBtn')?.addEventListener('click', () => {
    state.compareA = { ...state.input, skills: [...state.input.skills] };
    state.activePreset = null;
    switchView('compare');
    showToast('Loaded your current profile into Scenario A.');
  });

  // Download single current CSV
  document.getElementById('exportCurrentCsvBtn')?.addEventListener('click', () => {
    const prediction = calculateSalary(state.input);
    const currency = resolveCurrency(state.input.location, state.currencyMode);
    const entry = {
      timestamp: new Date().toISOString(),
      currencyUsed: currency,
      annualUsd: prediction.annualUsd,
      lowerUsd: prediction.lowerUsd,
      upperUsd: prediction.upperUsd,
      input: prediction.input,
      labels: prediction.labels,
    };
    const csv = buildHistoryCsv([entry], formatCurrency);
    triggerCsvDownload(csv, 'salary-estimate-report.csv');
    showToast('Downloaded CSV report.');
  });

  // Compare inputs listeners
  ['A', 'B'].forEach((suffix) => {
    const target = () => (suffix === 'A' ? state.compareA : state.compareB);
    const markCustom = () => {
      state.activePreset = null;
      syncPresetHighlight();
    };
    document.getElementById(`compareExp${suffix}`)?.addEventListener('input', (e) => {
      const val = parseFloat(e.target.value);
      if (Number.isNaN(val)) return;
      target().experience = Math.min(40, Math.max(0, val));
      markCustom();
      renderCompareView();
    });
    document.getElementById(`compareExp${suffix}`)?.addEventListener('blur', (e) => {
      e.target.value = String(target().experience);
    });
    document.getElementById(`compareEdu${suffix}`)?.addEventListener('change', (e) => {
      target().education = e.target.value;
      markCustom();
      renderCompareView();
    });
    document.getElementById(`compareRole${suffix}`)?.addEventListener('change', (e) => {
      target().role = e.target.value;
      markCustom();
      renderCompareView();
    });
    document.getElementById(`compareLoc${suffix}`)?.addEventListener('change', (e) => {
      target().location = e.target.value;
      markCustom();
      renderCompareView();
    });
    document.getElementById(`compareSize${suffix}`)?.addEventListener('change', (e) => {
      target().companySize = e.target.value;
      markCustom();
      renderCompareView();
    });
    document.getElementById(`compareMode${suffix}`)?.addEventListener('change', (e) => {
      target().workMode = e.target.value;
      markCustom();
      renderCompareView();
    });
  });

  // Compare presets
  document.querySelectorAll('[data-compare-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = btn.getAttribute('data-compare-preset');
      state.activePreset = preset;
      if (preset === 'india-vs-remote') {
        state.compareA = { experience: 4, education: '2', role: '1', location: '1', companySize: 'mnc', workMode: 'hybrid', skills: ['python', 'webdev'] };
        state.compareB = { experience: 4, education: '2', role: '1', location: '5', companySize: 'mnc', workMode: 'remote', skills: ['python', 'webdev'] };
      } else if (preset === 'swe-vs-pm') {
        state.compareA = { experience: 5, education: '2', role: '1', location: '1', companySize: 'mnc', workMode: 'hybrid', skills: ['python', 'sysdesign'] };
        state.compareB = { experience: 5, education: '3', role: '3', location: '1', companySize: 'mnc', workMode: 'hybrid', skills: ['analytics'] };
      } else if (preset === 'startup-vs-mnc') {
        state.compareA = { experience: 3, education: '2', role: '6', location: '1', companySize: 'startup', workMode: 'hybrid', skills: ['python', 'aiml'] };
        state.compareB = { experience: 3, education: '2', role: '6', location: '1', companySize: 'mnc', workMode: 'hybrid', skills: ['python', 'aiml'] };
      }
      syncPresetHighlight();
      syncCompareInputs();
      renderCompareView();
      showToast(`Applied "${btn.textContent.trim()}" comparison preset.`);
    });
  });

  // Swap A <-> B
  document.getElementById('swapCompareBtn')?.addEventListener('click', () => {
    const prevA = { ...state.compareA, skills: [...state.compareA.skills] };
    state.compareA = { ...state.compareB, skills: [...state.compareB.skills] };
    state.compareB = prevA;
    state.activePreset = null;
    syncPresetHighlight();
    syncCompareInputs();
    renderCompareView();
    showToast('Swapped Scenario A and Scenario B.');
  });

  // History actions
  document.getElementById('historySearchInput')?.addEventListener('input', (e) => {
    state.historyQuery = e.target.value;
    renderHistoryView();
  });

  document.getElementById('exportHistoryCsvBtn')?.addEventListener('click', () => {
    if (state.history.length === 0) return;
    const csv = buildHistoryCsv(state.history, formatCurrency);
    triggerCsvDownload(csv, 'salary-prediction-history.csv');
    showToast(`Exported ${state.history.length} saved prediction(s) to CSV.`);
  });

  document.getElementById('clearHistoryBtn')?.addEventListener('click', () => {
    if (state.history.length === 0) return;
    state.history = clearHistory();
    renderHistoryView();
    showToast('Cleared all saved predictions.');
  });

  document.getElementById('runFirstPredictionBtn')?.addEventListener('click', () => {
    switchView('predictor');
  });
}

function init() {
  applyTheme(state.theme);

  // Populate primary selects
  populateSelect(document.getElementById('education'), EDUCATION_LEVELS, state.input.education);
  populateSelect(document.getElementById('role'), JOB_ROLES, state.input.role);
  populateSelect(document.getElementById('location'), LOCATIONS, state.input.location);

  // Populate compare selects
  ['A', 'B'].forEach((suffix) => {
    const scenario = suffix === 'A' ? state.compareA : state.compareB;
    populateSelect(document.getElementById(`compareEdu${suffix}`), EDUCATION_LEVELS, scenario.education);
    populateSelect(document.getElementById(`compareRole${suffix}`), JOB_ROLES, scenario.role);
    populateSelect(document.getElementById(`compareLoc${suffix}`), LOCATIONS, scenario.location);
    populateSelect(document.getElementById(`compareSize${suffix}`), COMPANY_SIZES, scenario.companySize);
    populateSelect(document.getElementById(`compareMode${suffix}`), WORK_MODES, scenario.workMode);
  });

  const stageHost = document.getElementById('salary3dCanvasHost');
  if (stageHost) {
    salaryScene3d = new SalaryScene3D(stageHost, {
      theme: state.theme,
      mode: state.scene3dMode,
      onInspect: updateStage3dInspector,
    });
  }

  wireEvents();
  syncPredictorControls();
  renderPredictorResults();
  syncCompareInputs();
  renderCompareView();
  renderHistoryView();
}

document.addEventListener('DOMContentLoaded', init);
