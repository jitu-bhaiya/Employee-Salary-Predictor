import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateSalary,
  calculateGrowthProjection,
  compareScenarios,
  formatCurrency,
  resolveCurrency,
  LOCATIONS,
  MAX_SKILL_BONUS_RATE,
  SKILLS,
} from './salaryEngine.js';

test('location list has Australia spelled correctly and India defaults to INR', () => {
  const australia = LOCATIONS.find((l) => l.id === '3');
  assert.equal(australia.label, 'Australia');
  assert.equal(resolveCurrency('1', 'AUTO'), 'INR');
  assert.equal(resolveCurrency('2', 'AUTO'), 'USD');
  assert.equal(resolveCurrency('1', 'USD'), 'USD');
  assert.equal(resolveCurrency('2', 'INR'), 'INR');
});

test('salary calculation is deterministic and increases with experience, education, and skills', () => {
  const junior = calculateSalary({
    experience: 1,
    education: '2',
    role: '1',
    location: '1',
    companySize: 'startup',
    workMode: 'remote',
    skills: [],
  });
  const senior = calculateSalary({
    experience: 8,
    education: '3',
    role: '1',
    location: '1',
    companySize: 'mnc',
    workMode: 'onsite',
    skills: ['python', 'aiml', 'cloud'],
  });

  assert.ok(senior.annualUsd > junior.annualUsd);
  assert.ok(senior.annualInr > junior.annualInr);
  assert.equal(
    calculateSalary(senior.input).annualUsd,
    senior.annualUsd,
    'identical inputs produce identical output'
  );
});

test('breakdown components sum exactly to annualUsd', () => {
  const result = calculateSalary({
    experience: 5,
    education: '2',
    role: '6',
    location: '2',
    companySize: 'mnc',
    workMode: 'hybrid',
    skills: ['python', 'aiml', 'cloud', 'sysdesign'],
  });

  const sum = result.breakdown.reduce((acc, item) => acc + item.usd, 0);
  assert.equal(sum, result.annualUsd);
  assert.ok(result.lowerUsd < result.annualUsd);
  assert.ok(result.upperUsd > result.annualUsd);
});

test('skills bonus is capped at MAX_SKILL_BONUS_RATE', () => {
  const noSkills = calculateSalary({
    experience: 4,
    education: '2',
    role: '1',
    location: '2',
    companySize: 'midsize',
    workMode: 'hybrid',
    skills: [],
  });
  const allSkills = calculateSalary({
    experience: 4,
    education: '2',
    role: '1',
    location: '2',
    companySize: 'midsize',
    workMode: 'hybrid',
    skills: SKILLS.map((s) => s.id),
  });

  const ratio = allSkills.annualUsd / noSkills.annualUsd;
  assert.ok(ratio <= 1 + MAX_SKILL_BONUS_RATE + 0.002);
});

test('10-year career growth projection produces monotonically non-decreasing points', () => {
  const points = calculateGrowthProjection(
    { experience: 2, education: '2', role: '1', location: '1', companySize: 'mnc', workMode: 'hybrid', skills: ['python'] },
    10,
    2
  );

  assert.equal(points.length, 6);
  assert.equal(points[0].label, 'Now');
  assert.equal(points[5].label, '+10y');
  for (let i = 1; i < points.length; i += 1) {
    assert.ok(points[i].annualUsd > points[i - 1].annualUsd);
  }
});

test('compareScenarios computes accurate delta and winner', () => {
  const comparison = compareScenarios(
    { experience: 3, education: '2', role: '1', location: '1', companySize: 'midsize', workMode: 'hybrid', skills: ['webdev'] },
    { experience: 3, education: '2', role: '1', location: '5', companySize: 'midsize', workMode: 'remote', skills: ['webdev'] }
  );

  assert.equal(comparison.winner, 'B');
  assert.ok(comparison.diffUsd > 0);
  assert.ok(comparison.percentDiff > 0);
  assert.equal(comparison.milestones.length, 3);
});

test('formatCurrency formats USD and INR LPA cleanly', () => {
  assert.equal(formatCurrency(100000, 'USD'), '$100,000');
  assert.equal(formatCurrency(100000, 'USD', { compact: true }), '$100.0k');
  assert.equal(formatCurrency(20000, 'INR', { compact: true }), '₹16.80 LPA');
  assert.equal(formatCurrency(20000, 'INR'), '₹16,80,000');
});
