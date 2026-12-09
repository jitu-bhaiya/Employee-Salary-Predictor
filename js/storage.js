const HISTORY_KEY = 'salary_predictor_history_v1';
const THEME_KEY = 'salary_predictor_theme_v1';
const MAX_HISTORY_ITEMS = 30;

export function loadHistory() {
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveHistory(items) {
  try {
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(items.slice(0, MAX_HISTORY_ITEMS)));
  } catch {
    // Ignore storage quota errors in private browsing
  }
}

export function addHistoryEntry(prediction, currencyUsed) {
  const entry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    currencyUsed,
    annualUsd: prediction.annualUsd,
    lowerUsd: prediction.lowerUsd,
    upperUsd: prediction.upperUsd,
    input: prediction.input,
    labels: prediction.labels,
  };
  const next = [entry, ...loadHistory()].slice(0, MAX_HISTORY_ITEMS);
  saveHistory(next);
  return { entry, history: next };
}

export function deleteHistoryEntry(id) {
  const next = loadHistory().filter((item) => item.id !== id);
  saveHistory(next);
  return next;
}

export function clearHistory() {
  saveHistory([]);
  return [];
}

export function loadTheme() {
  try {
    const stored = window.localStorage.getItem(THEME_KEY);
    if (stored === 'dark' || stored === 'light') return stored;
  } catch {
    // Ignore storage read errors
  }
  return 'light';
}

export function saveTheme(theme) {
  try {
    window.localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Ignore storage write errors
  }
}

function escapeCsvCell(value) {
  const str = String(value ?? '');
  if (/[",\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildHistoryCsv(entries, formatFn) {
  const headers = [
    'Date',
    'Role',
    'Location',
    'Experience (Years)',
    'Education',
    'Company Size',
    'Work Mode',
    'Skills',
    'Estimated Annual Salary',
    'Expected Range',
  ];
  const rows = entries.map((item) => [
    new Date(item.timestamp).toLocaleString(),
    item.labels.role,
    item.labels.location,
    item.input.experience,
    item.labels.education,
    item.labels.companySize,
    item.labels.workMode,
    item.labels.skills.join('; ') || 'None',
    formatFn(item.annualUsd, item.currencyUsed),
    `${formatFn(item.lowerUsd, item.currencyUsed)} - ${formatFn(item.upperUsd, item.currencyUsed)}`,
  ]);

  return [headers, ...rows]
    .map((row) => row.map(escapeCsvCell).join(','))
    .join('\n');
}

export function triggerCsvDownload(csvText, filename) {
  const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
