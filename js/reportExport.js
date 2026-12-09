import { formatCurrency } from './salaryEngine.js';

function sanitizePdfText(text) {
  return String(text ?? '')
    .replace(/₹/g, 'Rs. ')
    .replace(/–/g, '-')
    .replace(/·/g, '|')
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function formatSalaryHeadline(prediction, currency) {
  if (currency === 'INR') {
    const lpa = formatCurrency(prediction.annualUsd, 'INR', { compact: true });
    const exact = formatCurrency(prediction.annualUsd, 'INR');
    return `${lpa} (${exact} / year)`;
  }
  return `${formatCurrency(prediction.annualUsd, 'USD')} / year`;
}

export function formatSalaryRange(prediction, currency) {
  if (currency === 'INR') {
    const low = formatCurrency(prediction.lowerUsd, 'INR', { compact: true }).replace(/\s+LPA$/, '');
    const high = formatCurrency(prediction.upperUsd, 'INR', { compact: true });
    return `${low} – ${high}`;
  }
  return `${formatCurrency(prediction.lowerUsd, 'USD')} – ${formatCurrency(prediction.upperUsd, 'USD')}`;
}

export function buildPlainTextReport(prediction, growthPoints, currency) {
  const generatedAt = new Date().toLocaleString();
  const skillsText =
    prediction.labels.skills.length > 0 ? prediction.labels.skills.join(', ') : 'None selected';

  const lines = [
    'EMPLOYEE SALARY PREDICTOR - COMPENSATION REPORT',
    'Internship Project | Edunet Foundation in collaboration with AICTE and IBM',
    'Student: JITENDRA | University: RTU KOTA | ID: STU67d28d8d705881741852045',
    `Generated: ${generatedAt}`,
    '------------------------------------------------------------------------',
    '',
    'CANDIDATE PROFILE',
    `Role:           ${prediction.labels.role}`,
    `Experience:     ${prediction.input.experience} years`,
    `Education:      ${prediction.labels.education}`,
    `Location:       ${prediction.labels.location}`,
    `Company Size:   ${prediction.labels.companySize}`,
    `Work Mode:      ${prediction.labels.workMode}`,
    `Tech Skills:    ${skillsText}`,
    '',
    'ESTIMATED COMPENSATION',
    `Annual Gross:   ${formatSalaryHeadline(prediction, currency)}`,
    `Market Range:   ${formatSalaryRange(prediction, currency)}`,
    `Monthly Gross:  ${formatCurrency(prediction.monthlyUsd, currency)} / month`,
    '',
    'SALARY FACTOR BREAKDOWN',
    ...prediction.breakdown.map((item) => {
      const val = formatCurrency(item.usd, currency, {
        compact: currency === 'INR',
        showSign: item.id !== 'base',
      });
      const pct = `${item.sharePct > 0 && item.id !== 'base' ? '+' : ''}${item.sharePct.toFixed(1)}%`;
      return `- ${item.label}: ${val} (${pct})`;
    }),
    '',
    '10-YEAR CAREER GROWTH PROJECTION',
    ...growthPoints.map((pt) => {
      const val = formatCurrency(pt.annualUsd, currency, { compact: currency === 'INR' });
      const exact = formatCurrency(pt.annualUsd, currency);
      return `- ${pt.label} (${pt.experience} yrs exp): ${val} (${exact}/yr)`;
    }),
    '',
    'Note: Simulated market estimate for educational and career planning purposes.',
  ];

  return lines.join('\n');
}

/**
 * Generates a valid, standalone binary PDF 1.4 document (Uint8Array)
 * with zero external dependencies so PDF download works reliably offline
 * and inside sandboxed iframe environments.
 */
export function buildSalaryReportPdfBytes(prediction, growthPoints, currency) {
  const generatedAt = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
  const skillsText =
    prediction.labels.skills.length > 0 ? prediction.labels.skills.join(', ') : 'None selected';

  const ops = [];
  let y = 785;

  const drawText = (text, x, yPos, size = 10, font = 'F1', rgb = [0.06, 0.09, 0.16]) => {
    ops.push(
      `BT /${font} ${size} Tf ${rgb[0]} ${rgb[1]} ${rgb[2]} rg 1 0 0 1 ${x} ${yPos} Tm (${sanitizePdfText(text)}) Tj ET`
    );
  };

  const drawRule = (yPos) => {
    ops.push(`0.85 0.88 0.92 RG 0.8 w 48 ${yPos} m 547 ${yPos} l S`);
  };

  // Top Header Band
  ops.push('0.15 0.39 0.92 rg 48 742 499 58 re f');
  drawText('Employee Salary Predictor - Compensation Report', 62, 777, 15, 'F2', [1, 1, 1]);
  drawText(
    'Edunet Foundation in collaboration with AICTE and IBM  |  Internship Project',
    62,
    759,
    9.5,
    'F1',
    [0.88, 0.93, 1]
  );

  y = 722;
  drawText(
    `Student: JITENDRA  |  University: RTU KOTA  |  ID: STU67d28d8d705881741852045`,
    48,
    y,
    9,
    'F1',
    [0.32, 0.38, 0.46]
  );
  drawText(`Date: ${generatedAt}`, 460, y, 9, 'F1', [0.32, 0.38, 0.46]);
  y -= 14;
  drawRule(y);

  // Summary Box
  y -= 26;
  drawText('ESTIMATED ANNUAL COMPENSATION', 48, y, 9.5, 'F2', [0.15, 0.39, 0.92]);
  y -= 24;
  drawText(formatSalaryHeadline(prediction, currency), 48, y, 18, 'F2', [0.08, 0.5, 0.24]);
  y -= 18;
  drawText(
    `Expected Range: ${formatSalaryRange(prediction, currency)}    |    Monthly Gross: ${formatCurrency(prediction.monthlyUsd, currency)} / mo`,
    48,
    y,
    10,
    'F1',
    [0.2, 0.25, 0.33]
  );

  y -= 16;
  drawRule(y);

  // Candidate Profile
  y -= 22;
  drawText('CANDIDATE PROFILE', 48, y, 10, 'F2', [0.06, 0.09, 0.16]);
  y -= 18;
  const profileRows = [
    [`Job Role: ${prediction.labels.role}`, `Experience: ${prediction.input.experience} years`],
    [`Education: ${prediction.labels.education}`, `Location: ${prediction.labels.location}`],
    [`Company Size: ${prediction.labels.companySize}`, `Work Mode: ${prediction.labels.workMode}`],
  ];
  profileRows.forEach(([left, right]) => {
    drawText(left, 48, y, 10, 'F1', [0.15, 0.2, 0.28]);
    drawText(right, 310, y, 10, 'F1', [0.15, 0.2, 0.28]);
    y -= 16;
  });
  drawText(`Tech Skills: ${skillsText}`, 48, y, 10, 'F1', [0.15, 0.2, 0.28]);

  y -= 16;
  drawRule(y);

  // Salary Factor Breakdown
  y -= 22;
  drawText('SALARY FACTOR BREAKDOWN', 48, y, 10, 'F2', [0.06, 0.09, 0.16]);
  y -= 18;
  prediction.breakdown.forEach((item) => {
    const val = formatCurrency(item.usd, currency, {
      compact: currency === 'INR',
      showSign: item.id !== 'base',
    });
    const pct = `${item.sharePct > 0 && item.id !== 'base' ? '+' : ''}${item.sharePct.toFixed(1)}%`;
    drawText(item.label, 48, y, 9.5, 'F1', [0.2, 0.25, 0.33]);
    drawText(`${val} (${pct})`, 390, y, 9.5, 'F2', [0.06, 0.09, 0.16]);
    y -= 16;
  });

  y -= 10;
  drawRule(y);

  // 10-Year Career Growth Projection
  y -= 22;
  drawText('10-YEAR CAREER GROWTH PROJECTION', 48, y, 10, 'F2', [0.06, 0.09, 0.16]);
  y -= 18;
  growthPoints.forEach((pt) => {
    const compact = formatCurrency(pt.annualUsd, currency, { compact: currency === 'INR' });
    const exact = formatCurrency(pt.annualUsd, currency);
    drawText(`${pt.label} (${pt.experience} yrs experience)`, 48, y, 9.5, 'F1', [0.2, 0.25, 0.33]);
    drawText(`${compact}  (${exact} / yr)`, 340, y, 9.5, 'F2', [0.15, 0.39, 0.92]);
    y -= 16;
  });

  // Footer
  drawRule(64);
  drawText(
    'Note: Simulated market averages for educational and career planning purposes. Actual offers may vary.',
    48,
    48,
    8.5,
    'F1',
    [0.4, 0.46, 0.54]
  );

  const stream = ops.join('\n');
  const encoder = new TextEncoder();
  const streamByteLen = encoder.encode(stream).length;

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
    `6 0 obj\n<< /Length ${streamByteLen} >>\nstream\n${stream}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(encoder.encode(pdf).length);
    pdf += obj;
  }

  const xrefOffset = encoder.encode(pdf).length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  return encoder.encode(pdf);
}

export function buildStandaloneHtmlReport(prediction, growthPoints, currency) {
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
      return `<tr><td>${escapeHtml(item.label)}</td><td class="num">${escapeHtml(val)}</td><td class="num">${escapeHtml(pct)}</td></tr>`;
    })
    .join('');

  const growthRows = growthPoints
    .map((pt) => {
      const val = formatCurrency(pt.annualUsd, currency, { compact: currency === 'INR' });
      const exact = formatCurrency(pt.annualUsd, currency);
      return `<tr><td>${escapeHtml(pt.label)} (${pt.experience} yrs)</td><td class="num">${escapeHtml(val)}</td><td class="num">${escapeHtml(exact)}</td></tr>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Salary Estimate Report - ${escapeHtml(prediction.labels.role)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #0f172a; max-width: 780px; margin: 32px auto; padding: 0 20px; line-height: 1.5; }
    .hdr { border-bottom: 2px solid #2563eb; padding-bottom: 14px; margin-bottom: 20px; }
    h1 { margin: 0 0 4px; font-size: 22px; color: #0f172a; }
    .meta { font-size: 13px; color: #475569; margin: 2px 0; }
    .hero { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 18px; margin-bottom: 20px; }
    .salary { font-size: 30px; font-weight: 700; color: #15803d; margin: 6px 0; font-family: ui-monospace, monospace; }
    h2 { font-size: 15px; margin: 22px 0 10px; text-transform: uppercase; letter-spacing: 0.04em; color: #334155; }
    table { width: 100%; border-collapse: collapse; font-size: 14px; }
    th, td { padding: 8px 10px; border-bottom: 1px solid #e2e8f0; text-align: left; }
    th { background: #f8fafc; color: #475569; font-weight: 600; }
    .num { text-align: right; font-family: ui-monospace, monospace; }
    .note { margin-top: 24px; font-size: 12px; color: #64748b; }
  </style>
</head>
<body>
  <div class="hdr">
    <h1>Employee Salary Predictor — Compensation Report</h1>
    <div class="meta">Internship Project · Edunet Foundation in collaboration with AICTE and IBM</div>
    <div class="meta">Name: JITENDRA · University: RTU KOTA · Student ID: STU67d28d8d705881741852045</div>
    <div class="meta">Generated: ${escapeHtml(generatedAt)}</div>
  </div>

  <div class="hero">
    <div class="meta">${escapeHtml(prediction.labels.role)} · ${escapeHtml(prediction.labels.location)} · ${escapeHtml(prediction.labels.companySize)} · ${escapeHtml(prediction.labels.workMode)}</div>
    <div class="salary">${escapeHtml(formatSalaryHeadline(prediction, currency))}</div>
    <div class="meta">Expected Market Range: <strong>${escapeHtml(formatSalaryRange(prediction, currency))}</strong> · Monthly Gross: <strong>${escapeHtml(formatCurrency(prediction.monthlyUsd, currency))} / mo</strong></div>
  </div>

  <h2>Candidate Profile</h2>
  <table>
    <tr><th>Experience</th><td>${prediction.input.experience} years</td><th>Education</th><td>${escapeHtml(prediction.labels.education)}</td></tr>
    <tr><th>Role</th><td>${escapeHtml(prediction.labels.role)}</td><th>Location</th><td>${escapeHtml(prediction.labels.location)}</td></tr>
    <tr><th>Company Size</th><td>${escapeHtml(prediction.labels.companySize)}</td><th>Work Mode</th><td>${escapeHtml(prediction.labels.workMode)}</td></tr>
    <tr><th>Tech Skills</th><td colspan="3">${escapeHtml(skillsText)}</td></tr>
  </table>

  <h2>Salary Factor Breakdown</h2>
  <table>
    <thead><tr><th>Factor</th><th class="num">Contribution</th><th class="num">Share</th></tr></thead>
    <tbody>${breakdownRows}</tbody>
  </table>

  <h2>10-Year Career Growth Projection</h2>
  <table>
    <thead><tr><th>Milestone</th><th class="num">Projected</th><th class="num">Exact Annual</th></tr></thead>
    <tbody>${growthRows}</tbody>
  </table>

  <p class="note">Note: Estimates are simulated from market benchmarks for educational and career planning purposes.</p>
</body>
</html>`;
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
