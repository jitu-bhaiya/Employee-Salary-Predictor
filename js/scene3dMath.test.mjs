import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_PILLAR_HEIGHT,
  MIN_PILLAR_HEIGHT,
  computeCenteredPositions,
  getCameraPreset,
  normalizeBreakdownPillars,
  normalizeGrowthTowers,
} from './scene3dMath.js';
import { calculateGrowthProjection, calculateSalary } from './salaryEngine.js';

test('computeCenteredPositions centers pillars symmetrically around zero', () => {
  const pos5 = computeCenteredPositions(5, 1.2);
  assert.equal(pos5.length, 5);
  assert.equal(pos5[2], 0);
  assert.equal(pos5[0], -pos5[4]);
  assert.equal(pos5[1], -pos5[3]);
});

test('normalizeBreakdownPillars produces bounded heights and detects negative adjustments', () => {
  const prediction = calculateSalary({
    experience: 2,
    education: '2',
    role: '1',
    location: '1',
    companySize: 'startup',
    workMode: 'onsite',
    skills: ['python'],
  });
  const pillars = normalizeBreakdownPillars(prediction.breakdown, { theme: 'light' });
  assert.equal(pillars.length, 5);

  for (const pillar of pillars) {
    assert.ok(pillar.height >= MIN_PILLAR_HEIGHT, `height >= ${MIN_PILLAR_HEIGHT}`);
    assert.ok(pillar.height <= MAX_PILLAR_HEIGHT, `height <= ${MAX_PILLAR_HEIGHT}`);
    assert.ok(typeof pillar.shortLabel === 'string' && pillar.shortLabel.length > 0);
  }

  // Startup + Onsite creates a negative companyMode adjustment
  const orgPillar = pillars.find((p) => p.id === 'companyMode');
  assert.ok(orgPillar);
  assert.equal(orgPillar.isNegative, true);
});

test('normalizeGrowthTowers creates monotonically rising heights across 10-year projection', () => {
  const growth = calculateGrowthProjection(
    {
      experience: 3,
      education: '2',
      role: '1',
      location: '1',
      companySize: 'mnc',
      workMode: 'hybrid',
      skills: ['python', 'webdev'],
    },
    10,
    2
  );
  const towers = normalizeGrowthTowers(growth, { theme: 'dark' });
  assert.equal(towers.length, 6);
  for (let i = 1; i < towers.length; i += 1) {
    assert.ok(
      towers[i].height >= towers[i - 1].height,
      `tower ${i} (${towers[i].height}) should be >= tower ${i - 1} (${towers[i - 1].height})`
    );
  }
});

test('getCameraPreset returns valid 3D position and target vectors', () => {
  for (const name of ['isometric', 'front', 'top']) {
    const preset = getCameraPreset(name);
    assert.equal(preset.position.length, 3);
    assert.equal(preset.target.length, 3);
    assert.ok(preset.position[1] > 0);
  }
});
