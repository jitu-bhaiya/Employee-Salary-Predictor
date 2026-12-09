import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateGrowthProjection, calculateSalary } from './salaryEngine.js';
import {
  buildPlainTextReport,
  buildSalaryReportPdfBytes,
  buildStandaloneHtmlReport,
} from './reportExport.js';

const sampleInput = {
  experience: 5,
  education: '2',
  role: '1',
  location: '1',
  companySize: 'mnc',
  workMode: 'hybrid',
  skills: ['python', 'aiml'],
};

test('buildSalaryReportPdfBytes produces valid PDF 1.4 binary output', () => {
  const prediction = calculateSalary(sampleInput);
  const growth = calculateGrowthProjection(sampleInput, 10, 2);
  const bytes = buildSalaryReportPdfBytes(prediction, growth, 'INR');

  assert.ok(bytes instanceof Uint8Array);
  assert.ok(bytes.length > 800);
  const text = new TextDecoder().decode(bytes);
  assert.ok(text.startsWith('%PDF-1.4\n'));
  assert.ok(text.includes('Employee Salary Predictor - Compensation Report'));
  assert.ok(text.includes('JITENDRA'));
  assert.ok(text.includes('%%EOF'));
});

test('buildPlainTextReport and buildStandaloneHtmlReport include all key sections', () => {
  const prediction = calculateSalary(sampleInput);
  const growth = calculateGrowthProjection(sampleInput, 10, 2);

  const plain = buildPlainTextReport(prediction, growth, 'INR');
  assert.ok(plain.includes('CANDIDATE PROFILE'));
  assert.ok(plain.includes('SALARY FACTOR BREAKDOWN'));
  assert.ok(plain.includes('10-YEAR CAREER GROWTH PROJECTION'));
  assert.ok(plain.includes('Software Engineer'));

  const html = buildStandaloneHtmlReport(prediction, growth, 'USD');
  assert.ok(html.includes('<!DOCTYPE html>'));
  assert.ok(html.includes('STU67d28d8d705881741852045'));
  assert.ok(html.includes('Software Engineer'));
});
