// Pure 3D spatial layout and scaling math for the interactive Three.js Salary Stage.
// Decoupled from WebGL so it can be unit-tested deterministically with node:test.

const BREAKDOWN_SHORT_LABELS = {
  base: 'Base',
  experience: 'Exp',
  role: 'Role',
  companyMode: 'Co/Mode',
  skills: 'Skills',
};

const BREAKDOWN_PALETTE = {
  base: { light: 0x2563eb, dark: 0x2563eb, accent: 0x60a5fa },
  experience: { light: 0x0891b2, dark: 0x0891b2, accent: 0x22d3ee },
  role: { light: 0x059669, dark: 0x059669, accent: 0x34d399 },
  companyMode: { light: 0xd97706, dark: 0xd97706, accent: 0xfbbf24 },
  skills: { light: 0x7c3aed, dark: 0x7c3aed, accent: 0xa78bfa },
  negative: { light: 0xe11d48, dark: 0xe11d48, accent: 0xfb7185 },
};

const GROWTH_PALETTE = [
  { light: 0x2563eb, dark: 0x2563eb, accent: 0x60a5fa },
  { light: 0x1d70d6, dark: 0x0284c7, accent: 0x38bdf8 },
  { light: 0x0891b2, dark: 0x0891b2, accent: 0x22d3ee },
  { light: 0x0d9488, dark: 0x0d9488, accent: 0x2dd4bf },
  { light: 0x059669, dark: 0x059669, accent: 0x34d399 },
  { light: 0x15803d, dark: 0x16a34a, accent: 0x4ade80 },
];

export const MIN_PILLAR_HEIGHT = 0.34;
export const MAX_PILLAR_HEIGHT = 3.1;

/**
 * Computes evenly spaced X positions centered at 0 for a given item count.
 */
export function computeCenteredPositions(count, spacing = 1.24) {
  if (count <= 0) return [];
  const totalWidth = (count - 1) * spacing;
  const startX = -totalWidth / 2;
  return Array.from({ length: count }, (_, idx) => Number((startX + idx * spacing).toFixed(4)));
}

/**
 * Maps salary breakdown items into 3D sculptural pillar descriptors.
 */
export function normalizeBreakdownPillars(breakdown, options = {}) {
  const { theme = 'light', formatAmount = (usd) => `$${Math.round(usd)}` } = options;
  const items = Array.isArray(breakdown) ? breakdown : [];
  const maxAbs = Math.max(...items.map((item) => Math.abs(item.usd || 0)), 1);
  const xs = computeCenteredPositions(items.length, 1.32);

  return items.map((item, index) => {
    const usd = Number(item.usd) || 0;
    const absUsd = Math.abs(usd);
    const ratio = Math.min(1, absUsd / maxAbs);
    // Subtle slight arc in Z gives depth and sculptural presence in 3/4 view
    const normIdx = items.length > 1 ? (index / (items.length - 1)) * 2 - 1 : 0;
    const z = Number((Math.pow(normIdx, 2) * 0.34 - 0.16).toFixed(4));
    const isNegative = usd < 0;
    const height = Number(
      (MIN_PILLAR_HEIGHT + ratio * (MAX_PILLAR_HEIGHT - MIN_PILLAR_HEIGHT)).toFixed(4)
    );
    const paletteEntry = isNegative
      ? BREAKDOWN_PALETTE.negative
      : BREAKDOWN_PALETTE[item.id] || BREAKDOWN_PALETTE.base;

    const sharePct = Number(item.sharePct) || 0;
    const signPrefix = item.id !== 'base' && sharePct > 0 ? '+' : '';

    return {
      index,
      id: item.id,
      label: item.label,
      shortLabel: BREAKDOWN_SHORT_LABELS[item.id] || item.label.slice(0, 7),
      usd,
      sharePct,
      height,
      x: xs[index],
      z,
      isNegative,
      colorHex: theme === 'dark' ? paletteEntry.dark : paletteEntry.light,
      accentHex: paletteEntry.accent,
      formattedValue: formatAmount(usd, item.id !== 'base'),
      metaDetail: `${signPrefix}${sharePct.toFixed(1)}% of total`,
    };
  });
}

/**
 * Maps 10-year career growth milestones into rising 3D tower descriptors.
 */
export function normalizeGrowthTowers(growthPoints, options = {}) {
  const { theme = 'light', formatAmount = (usd) => `$${Math.round(usd)}` } = options;
  const points = Array.isArray(growthPoints) ? growthPoints : [];
  const maxVal = Math.max(...points.map((pt) => Number(pt.annualUsd) || 0), 1);
  const minVal = Math.min(...points.map((pt) => Number(pt.annualUsd) || 0), maxVal);
  const spread = Math.max(maxVal - minVal, maxVal * 0.25, 1);
  const xs = computeCenteredPositions(points.length, 1.14);

  return points.map((pt, index) => {
    const annualUsd = Number(pt.annualUsd) || 0;
    // Scale between 0.85 and MAX_PILLAR_HEIGHT so progression is dramatic yet honest
    const rel = Math.max(0, Math.min(1, (annualUsd - minVal * 0.65) / (maxVal - minVal * 0.65 || spread)));
    const height = Number((0.75 + rel * (MAX_PILLAR_HEIGHT - 0.75)).toFixed(4));
    const normIdx = points.length > 1 ? (index / (points.length - 1)) * 2 - 1 : 0;
    const z = Number((-Math.sin(normIdx * Math.PI * 0.5) * 0.28).toFixed(4));
    const paletteEntry = GROWTH_PALETTE[index % GROWTH_PALETTE.length];

    return {
      index,
      id: `growth-${index}`,
      label: `${pt.label} (${pt.experience} yrs exp)`,
      shortLabel: pt.label,
      usd: annualUsd,
      experience: pt.experience,
      height,
      x: xs[index],
      z,
      isNegative: false,
      colorHex: theme === 'dark' ? paletteEntry.dark : paletteEntry.light,
      accentHex: paletteEntry.accent,
      formattedValue: formatAmount(annualUsd, false),
      metaDetail: `${pt.experience} yrs experience`,
    };
  });
}

/**
 * Camera preset coordinates framed cleanly around the architectural pedestal.
 */
export function getCameraPreset(preset = 'isometric', aspect = 1.9) {
  const narrowFactor = aspect > 0 && aspect < 1.55 ? Math.min(1.42, 1.55 / aspect) : 1;
  const scalePos = ([x, y, z]) => [
    Number((x * narrowFactor).toFixed(3)),
    Number((y * (1 + (narrowFactor - 1) * 0.65)).toFixed(3)),
    Number((z * narrowFactor).toFixed(3)),
  ];

  switch (preset) {
    case 'front':
      return {
        position: scalePos([0, 2.35, 8.9]),
        target: [0, 1.32, 0],
      };
    case 'top':
      return {
        position: scalePos([0.05, 7.8, 4.1]),
        target: [0, 0.9, 0],
      };
    case 'isometric':
    default:
      return {
        position: scalePos([5.5, 4.35, 7.45]),
        target: [0, 1.32, 0],
      };
  }
}
