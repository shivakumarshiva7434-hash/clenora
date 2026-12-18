// ============================================================
// CLEANORA — Dynamic Welcome Name & Top Nav Sync E2E Tests
// Verifies Customer, Agent & Admin name resolution, account
// switching (logout -> login), and refresh persistence.
// ============================================================
const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const cfg = fs.readFileSync(path.resolve(__dirname, '../frontend/js/supabase-client.js'), 'utf8');
const SUPABASE_URL = cfg.match(/url:\s*['"]([^'"]+)['"]/)[1];
const SUPABASE_ANON_KEY = cfg.match(/anonKey:\s*['"]([^'"]+)['"]/)[1];

function assert(cond, msg) {
  if (!cond) throw new Error('Assertion failed: ' + msg);
}

// Load window.HKP.resolveDisplayName from common.js cleanly
function loadResolveDisplayName() {
  const code = fs.readFileSync(path.resolve(__dirname, '../frontend/js/common.js'), 'utf8');
  const match = code.match(/window\.HKP\.resolveDisplayName\s*=\s*function\s*\([\s\S]*?\n\};/);
  assert(match, 'Could not find window.HKP.resolveDisplayName in common.js');
  const sandbox = { window: { HKP: {} } };
  vm.runInNewContext(match[0], sandbox);
  return sandbox.window.HKP.resolveDisplayName;
}

async function run() {
  const resolveDisplayName = loadResolveDisplayName();

  console.log('1. Checking HTML & JS templates have no hardcoded static welcome names...');
  const custHtml = fs.readFileSync(path.resolve(__dirname, '../frontend/customer/dashboard.html'), 'utf8');
  const agentHtml = fs.readFileSync(path.resolve(__dirname, '../frontend/agent/dashboard.html'), 'utf8');
  const adminHtml = fs.readFileSync(path.resolve(__dirname, '../frontend/admin/dashboard.html'), 'utf8');

  assert(custHtml.includes('id="cdash-welcome-name"') && custHtml.includes('Welcome Back,'), 'Customer dashboard must contain dynamic #cdash-welcome-name banner');
  assert(custHtml.includes('id="cdash-user-name"'), 'Customer dashboard must contain #cdash-user-name in top nav');
  assert(!agentHtml.includes('Agent Partner'), 'Agent dashboard must not contain static "Agent Partner" placeholder');
  assert(agentHtml.includes('id="agent-welcome-name"') && agentHtml.includes('id="agent-nav-name"'), 'Agent dashboard must bind both #agent-welcome-name and #agent-nav-name');
  assert(!adminHtml.includes('>Welcome Back, Admin!<'), 'Admin dashboard must not hardcode static "Welcome Back, Admin!"');
  assert(adminHtml.includes('id="admin-welcome-name"') && adminHtml.includes('id="admin-header-name"'), 'Admin dashboard must bind both #admin-welcome-name and #admin-header-name');
  console.log('  ✓ All 3 dashboards use dynamic profile bindings matching nav + welcome banner');

  console.log('2. Testing resolveDisplayName fallback & matching behavior...');
  assert(resolveDisplayName({ full_name: 'Dharani' }) === 'Dharani', 'Single agent name matches');
  assert(resolveDisplayName({ full_name: 'Dharani Kumar' }) === 'Dharani Kumar', 'Full agent name preserved so welcome & top nav match identically');
  assert(resolveDisplayName({ full_name: '  ' }, { user_metadata: { full_name: 'Shiva' }, email: 'shiva@example.com' }) === 'Shiva', 'Blank profile falls back to auth metadata');
  assert(resolveDisplayName({}, { email: 'prakash@cleanora.in' }) === 'prakash', 'Missing name falls back gracefully to email prefix');
  assert(resolveDisplayName({}, {}) === 'User', 'Empty object falls back cleanly without throwing');
  console.log('  ✓ Name resolution and graceful missing-name fallbacks passed');

  console.log('3. Testing live Supabase multi-account flow: Agent Dharani -> Logout -> Customer Shiva...');
  const ts = Date.now();
  const password = 'Cleanora@2026';
  const dharaniEmail = `e2e.dharani.${ts}@cleanora-test.local`;
  const shivaEmail = `e2e.shiva.${ts}@cleanora-test.local`;

  const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false }
  });

  // Register Agent Dharani
  const { data: agReg, error: agErr } = await sb.auth.signUp({
    email: dharaniEmail,
    password,
    options: { data: { full_name: 'Dharani', phone: '9876500001', role: 'agent' } }
  });
  assert(!agErr && agReg.user, 'Agent Dharani signup failed: ' + agErr?.message);
  if (agReg.session) {
    await sb.from('profiles').upsert({
      id: agReg.user.id,
      full_name: 'Dharani',
      email: dharaniEmail,
      phone: '9876500001',
      role: 'agent'
    }, { onConflict: 'id' });
  }
  await sb.auth.signOut();

  // Register Customer Shiva
  const { data: cuReg, error: cuErr } = await sb.auth.signUp({
    email: shivaEmail,
    password,
    options: { data: { full_name: 'Shiva', phone: '9876500002', role: 'customer' } }
  });
  assert(!cuErr && cuReg.user, 'Customer Shiva signup failed: ' + cuErr?.message);
  if (cuReg.session) {
    await sb.from('profiles').upsert({
      id: cuReg.user.id,
      full_name: 'Shiva',
      email: shivaEmail,
      phone: '9876500002',
      role: 'customer'
    }, { onConflict: 'id' });
  }
  await sb.auth.signOut();

  // Login #1 as Agent Dharani & verify profile fetch
  const { data: dharaniLogin, error: dlErr } = await sb.auth.signInWithPassword({ email: dharaniEmail, password });
  assert(!dlErr && dharaniLogin.session, 'Dharani login failed: ' + dlErr?.message);
  const { data: dharaniProf } = await sb.from('profiles').select('*').eq('id', dharaniLogin.user.id).maybeSingle();
  const dharaniName = resolveDisplayName(dharaniProf, dharaniLogin.user);
  assert(dharaniName === 'Dharani', `Expected "Dharani", got "${dharaniName}"`);
  console.log(`  ✓ Logged in as Agent -> "Welcome Back, ${dharaniName}! 👋" & Nav: "${dharaniName}"`);

  // Simulated refresh (re-fetch session + profile from DB)
  const { data: refreshedProf1 } = await sb.from('profiles').select('*').eq('id', dharaniLogin.user.id).maybeSingle();
  assert(resolveDisplayName(refreshedProf1, dharaniLogin.user) === 'Dharani', 'Refresh check failed for Dharani');
  console.log('  ✓ Page refresh preserves "Dharani" from Supabase');

  // Logout Dharani
  await sb.auth.signOut();

  // Login #2 as Customer Shiva & verify no stale Dharani name remains
  const { data: shivaLogin, error: slErr } = await sb.auth.signInWithPassword({ email: shivaEmail, password });
  assert(!slErr && shivaLogin.session, 'Shiva login failed: ' + slErr?.message);
  const { data: shivaProf } = await sb.from('profiles').select('*').eq('id', shivaLogin.user.id).maybeSingle();
  const shivaName = resolveDisplayName(shivaProf, shivaLogin.user);
  assert(shivaName === 'Shiva', `Expected "Shiva", got "${shivaName}"`);
  console.log(`  ✓ Logged out & logged in as Customer -> "Welcome Back, ${shivaName}! 👋" & Nav: "${shivaName}"`);

  // Check Admin welcome binding on live Vite dev server
  try {
    const [custPage, agentPage, adminPage] = await Promise.all([
      fetch('http://localhost:3001/customer/dashboard.html'),
      fetch('http://localhost:3001/agent/dashboard.html'),
      fetch('http://localhost:3001/admin/dashboard.html')
    ]);
    assert(custPage.ok && agentPage.ok && adminPage.ok, 'Local Vite dashboard routes must return HTTP 200');
    const adminBody = await adminPage.text();
    assert(adminBody.includes('id="admin-welcome-name"') && adminBody.includes('id="admin-header-name"'), 'Served Admin dashboard missing dynamic welcome/header IDs');
    console.log('  ✓ Local Vite server serves updated Customer, Agent & Admin dashboards (HTTP 200)');
  } catch (e) {
    throw new Error('Vite server route check failed: ' + e.message);
  }

  console.log('\n🎉 ALL DYNAMIC WELCOME & TOP NAV VERIFICATION CHECKS PASSED!');
}

run().catch((err) => {
  console.error('❌ TEST FAILED:', err);
  process.exit(1);
});
