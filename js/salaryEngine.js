export const USD_TO_INR = 84;

export const EDUCATION_LEVELS = [
  { id: '1', label: 'High School Diploma', baseUsd: 46000 },
  { id: '2', label: "Bachelor's Degree", baseUsd: 68000 },
  { id: '3', label: "Master's Degree", baseUsd: 86000 },
  { id: '4', label: 'PhD or Higher', baseUsd: 104000 },
];

export const JOB_ROLES = [
  { id: '1', label: 'Software Engineer', multiplier: 1.24 },
  { id: '2', label: 'Data Analyst', multiplier: 1.02 },
  { id: '3', label: 'Product Manager', multiplier: 1.38 },
  { id: '4', label: 'UX Designer', multiplier: 1.12 },
  { id: '5', label: 'Marketing Specialist', multiplier: 0.92 },
  { id: '6', label: 'AI / ML Engineer', multiplier: 1.44 },
  { id: '7', label: 'Cloud / DevOps Engineer', multiplier: 1.30 },
];

export const LOCATIONS = [
  { id: '1', label: 'India', shortLabel: 'India', multiplier: 0.24, defaultCurrency: 'INR' },
  { id: '2', label: 'United States (America)', shortLabel: 'United States', multiplier: 1.26, defaultCurrency: 'USD' },
  { id: '3', label: 'Australia', shortLabel: 'Australia', multiplier: 0.98, defaultCurrency: 'USD' },
  { id: '4', label: 'Chicago, US', shortLabel: 'Chicago', multiplier: 1.14, defaultCurrency: 'USD' },
  { id: '5', label: 'Remote (Global)', shortLabel: 'Remote', multiplier: 0.88, defaultCurrency: 'USD' },
];

export const COMPANY_SIZES = [
  { id: 'startup', label: 'Startup', multiplier: 0.94 },
  { id: 'midsize', label: 'Mid-size', multiplier: 1.04 },
  { id: 'mnc', label: 'MNC', multiplier: 1.18 },
];

export const WORK_MODES = [
  { id: 'onsite', label: 'Onsite', multiplier: 1.03 },
  { id: 'hybrid', label: 'Hybrid', multiplier: 1.0 },
  { id: 'remote', label: 'Remote', multiplier: 0.96 },
];

export const SKILLS = [
  { id: 'python', label: 'Python', bonusRate: 0.045 },
  { id: 'aiml', label: 'AI / ML', bonusRate: 0.075 },
  { id: 'webdev', label: 'Web Dev (React/Node)', bonusRate: 0.045 },
  { id: 'cloud', label: 'Cloud (AWS/GCP)', bonusRate: 0.06 },
  { id: 'sql', label: 'SQL & Data', bonusRate: 0.035 },
  { id: 'sysdesign', label: 'System Design', bonusRate: 0.065 },
  { id: 'ux', label: 'UI/UX Prototyping', bonusRate: 0.035 },
  { id: 'analytics', label: 'Product Analytics', bonusRate: 0.04 },
];

export const MAX_SKILL_BONUS_RATE = 0.28;

export const DEFAULT_INPUT = {
  experience: 3,
  education: '2',
  role: '1',
  location: '1',
  companySize: 'mnc',
  workMode: 'hybrid',
  skills: ['python', 'webdev'],
};

function findById(list, id, fallback) {
  return list.find((item) => item.id === String(id)) || fallback;
}

export function resolveCurrency(locationId, currencyMode = 'AUTO') {
  if (currencyMode === 'INR' || currencyMode === 'USD') {
    return currencyMode;
  }
  const location = findById(LOCATIONS, locationId, LOCATIONS[0]);
  return location.defaultCurrency;
}

export function calculateSalary(rawInput = {}) {
  const experience = Math.min(40, Math.max(0, Number(rawInput.experience) || 0));
  const education = findById(EDUCATION_LEVELS, rawInput.education ?? DEFAULT_INPUT.education, EDUCATION_LEVELS[1]);
  const role = findById(JOB_ROLES, rawInput.role ?? DEFAULT_INPUT.role, JOB_ROLES[0]);
  const location = findById(LOCATIONS, rawInput.location ?? DEFAULT_INPUT.location, LOCATIONS[0]);
  const companySize = findById(COMPANY_SIZES, rawInput.companySize ?? DEFAULT_INPUT.companySize, COMPANY_SIZES[1]);
  const workMode = findById(WORK_MODES, rawInput.workMode ?? DEFAULT_INPUT.workMode, WORK_MODES[1]);

  const rawSkills = Array.isArray(rawInput.skills) ? rawInput.skills : [];
  const selectedSkills = SKILLS.filter((skill) => rawSkills.includes(skill.id));

  // Diminishing-returns experience growth: ~6% per year early, tapering slightly after 12 yrs
  const effectiveExpMultiplier =
    1 +
    Math.min(experience, 12) * 0.06 +
    Math.max(0, experience - 12) * 0.032;

  const rawSkillBonusRate = selectedSkills.reduce((sum, s) => sum + s.bonusRate, 0);
  const skillBonusRate = Math.min(MAX_SKILL_BONUS_RATE, rawSkillBonusRate);

  const marketAdjustedBaseUsd = education.baseUsd * location.multiplier;
  const afterExpUsd = marketAdjustedBaseUsd * effectiveExpMultiplier;
  const afterRoleUsd = afterExpUsd * role.multiplier;
  const afterCompanyModeUsd = afterRoleUsd * companySize.multiplier * workMode.multiplier;
  const annualUsd = Math.round(afterCompanyModeUsd * (1 + skillBonusRate));

  const lowerUsd = Math.round(annualUsd * 0.92);
  const upperUsd = Math.round(annualUsd * 1.08);
  const monthlyUsd = Math.round(annualUsd / 12);

  // Additive waterfall breakdown that sums cleanly to annualUsd
  const baseComponentUsd = Math.round(marketAdjustedBaseUsd);
  const expComponentUsd = Math.round(afterExpUsd - marketAdjustedBaseUsd);
  const roleComponentUsd = Math.round(afterRoleUsd - afterExpUsd);
  const companyModeComponentUsd = Math.round(afterCompanyModeUsd - afterRoleUsd);
  const skillsComponentUsd = annualUsd - (baseComponentUsd + expComponentUsd + roleComponentUsd + companyModeComponentUsd);

  const breakdown = [
    {
      id: 'base',
      label: `Base (${education.label} · ${location.shortLabel})`,
      shortLabel: 'Education & Market Base',
      usd: baseComponentUsd,
    },
    {
      id: 'experience',
      label: `Experience (${experience} yr${experience === 1 ? '' : 's'})`,
      shortLabel: 'Experience Growth',
      usd: expComponentUsd,
    },
    {
      id: 'role',
      label: `Role Impact (${role.label})`,
      shortLabel: 'Role Factor',
      usd: roleComponentUsd,
    },
    {
      id: 'companyMode',
      label: `${companySize.label} · ${workMode.label}`,
      shortLabel: 'Company & Work Mode',
      usd: companyModeComponentUsd,
    },
    {
      id: 'skills',
      label: selectedSkills.length > 0
        ? `Tech Skills (${selectedSkills.length} selected)`
        : 'Tech Skills (None selected)',
      shortLabel: 'Skills Premium',
      usd: skillsComponentUsd,
    },
  ].map((item) => ({
    ...item,
    sharePct: annualUsd > 0 ? Math.round((item.usd / annualUsd) * 1000) / 10 : 0,
  }));

  return {
    input: {
      experience,
      education: education.id,
      role: role.id,
      location: location.id,
      companySize: companySize.id,
      workMode: workMode.id,
      skills: selectedSkills.map((s) => s.id),
    },
    labels: {
      education: education.label,
      role: role.label,
      location: location.label,
      locationShort: location.shortLabel,
      companySize: companySize.label,
      workMode: workMode.label,
      skills: selectedSkills.map((s) => s.label),
    },
    annualUsd,
    lowerUsd,
    upperUsd,
    monthlyUsd,
    annualInr: Math.round(annualUsd * USD_TO_INR),
    lowerInr: Math.round(lowerUsd * USD_TO_INR),
    upperInr: Math.round(upperUsd * USD_TO_INR),
    monthlyInr: Math.round(monthlyUsd * USD_TO_INR),
    defaultCurrency: location.defaultCurrency,
    breakdown,
  };
}

export function calculateGrowthProjection(rawInput = {}, horizonYears = 10, stepYears = 2) {
  const baseExp = Math.min(40, Math.max(0, Number(rawInput.experience) || 0));
  const points = [];
  for (let offset = 0; offset <= horizonYears; offset += stepYears) {
    const exp = Math.min(40, baseExp + offset);
    const result = calculateSalary({ ...rawInput, experience: exp });
    points.push({
      yearOffset: offset,
      label: offset === 0 ? 'Now' : `+${offset}y`,
      experience: exp,
      annualUsd: result.annualUsd,
      annualInr: result.annualInr,
    });
  }
  return points;
}

export function compareScenarios(inputA, inputB) {
  const resultA = calculateSalary(inputA);
  const resultB = calculateSalary(inputB);
  const diffUsd = resultB.annualUsd - resultA.annualUsd;
  const diffInr = resultB.annualInr - resultA.annualInr;
  const percentDiff =
    resultA.annualUsd > 0
      ? Math.round((diffUsd / resultA.annualUsd) * 1000) / 10
      : 0;

  let winner = 'tie';
  if (diffUsd > 0) winner = 'B';
  else if (diffUsd < 0) winner = 'A';

  const growthA = calculateGrowthProjection(inputA, 10, 5);
  const growthB = calculateGrowthProjection(inputB, 10, 5);

  return {
    scenarioA: resultA,
    scenarioB: resultB,
    diffUsd,
    diffInr,
    percentDiff,
    winner,
    milestones: [
      {
        label: 'Current',
        usdA: growthA[0].annualUsd,
        usdB: growthB[0].annualUsd,
      },
      {
        label: '+5 Years',
        usdA: growthA[1].annualUsd,
        usdB: growthB[1].annualUsd,
      },
      {
        label: '+10 Years',
        usdA: growthA[2].annualUsd,
        usdB: growthB[2].annualUsd,
      },
    ],
  };
}

export function formatCurrency(usdAmount, currency = 'USD', options = {}) {
  const { compact = false, showSign = false } = options;
  const isNegative = usdAmount < 0;
  const absUsd = Math.abs(usdAmount);
  const sign = isNegative ? '-' : showSign && usdAmount > 0 ? '+' : '';

  if (currency === 'INR') {
    const absInr = Math.round(absUsd * USD_TO_INR);
    if (compact) {
      const lakhs = absInr / 100000;
      if (lakhs >= 100) {
        return `${sign}₹${(lakhs / 100).toFixed(2)} Cr`;
      }
      if (lakhs >= 1) {
        return `${sign}₹${lakhs.toFixed(2)} LPA`;
      }
      return `${sign}₹${Math.round(absInr / 1000)}k`;
    }
    return `${sign}₹${absInr.toLocaleString('en-IN')}`;
  }

  const roundedUsd = Math.round(absUsd);
  if (compact) {
    if (roundedUsd >= 1000000) {
      return `${sign}$${(roundedUsd / 1000000).toFixed(2)}M`;
    }
    if (roundedUsd >= 1000) {
      return `${sign}$${(roundedUsd / 1000).toFixed(1)}k`;
    }
  }
  return `${sign}$${roundedUsd.toLocaleString('en-US')}`;
}
