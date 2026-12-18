const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { execFileSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const jsFiles = [
  'frontend/js/auth.js',
  'frontend/js/auth-guard.js',
  'frontend/js/common.js',
  'frontend/js/services.js',
  'frontend/js/admin-dashboard.js',
  'frontend/js/admin-agents.js',
  'frontend/js/agent-dashboard.js',
  'frontend/js/agent-profile.js',
  'frontend/js/agent-availability.js',
  'frontend/js/agent-bookings.js'
];

const htmlFiles = [
  'frontend/index.html',
  'frontend/services.html',
  'frontend/auth.html',
  'frontend/cleaning-services.html',
  'frontend/laundry-services.html',
  'frontend/garden-services.html',
  'frontend/post-event-housekeeping-services.html',
  'frontend/housekeeping-services.html',
  'frontend/home-shifting-services.html',
  'frontend/customer/book-service.html',
  'frontend/customer/dashboard.html',
  'frontend/agent/dashboard.html',
  'frontend/agent/profile.html',
  'frontend/agent/availability.html',
  'frontend/agent/services.html',
  'frontend/admin/dashboard.html',
  'frontend/admin/customers.html',
  'frontend/admin/agents.html',
  'frontend/admin/bookings.html',
  'frontend/admin/services.html',
  'frontend/admin/availability.html',
  'frontend/admin/revenue.html',
  'frontend/admin/reports.html',
  'frontend/admin/profile.html',
  'frontend/admin/complaints.html'
];

let failed = 0;

for (const rel of jsFiles) {
  const full = path.join(root, rel);
  try {
    execFileSync(process.execPath, ['--check', full], { stdio: 'pipe' });
    console.log(`PASS JS: ${rel}`);
  } catch (err) {
    failed++;
    console.error(`FAIL JS: ${rel}\n${err.stderr?.toString() || err.message}`);
  }
}

for (const rel of htmlFiles) {
  const full = path.join(root, rel);
  const html = fs.readFileSync(full, 'utf8');
  const scriptRe = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  let idx = 0;
  let htmlOk = true;
  while ((match = scriptRe.exec(html)) !== null) {
    idx++;
    const code = match[1].trim();
    if (!code) continue;
    try {
      new vm.Script(code, { filename: `${rel}#script${idx}` });
    } catch (err) {
      failed++;
      htmlOk = false;
      console.error(`FAIL HTML inline script: ${rel} (#${idx}) -> ${err.message}`);
    }
  }
  if (htmlOk) console.log(`PASS HTML (${idx} inline scripts): ${rel}`);
}

if (failed > 0) {
  console.error(`\nTotal syntax failures: ${failed}`);
  process.exit(1);
}
console.log('\nAll JS and HTML inline scripts passed syntax verification!');
