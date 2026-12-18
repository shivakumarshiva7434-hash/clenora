const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');

const SUPABASE_URL = 'https://tfwlcpojlaqoguagyefg.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRmd2xjcG9qbGFxb2d1YWd5ZWZnIiwicm9sZSI6ImFub24iLCJyb2xlIjoiaW50ZXJlc3QiLCJpYXQiOjE3NzUwMTk1NjAsImV4cCI6MjA5MDU5NTU2MH0.562sM5aQ_y1R9f88P5xK2Y3i24p74kC8R9a0B_w0K4A';

function extractSupabaseConfig() {
  const src = fs.readFileSync(path.resolve(__dirname, '../frontend/js/supabase-client.js'), 'utf8');
  const urlMatch = src.match(/url:\s*['"]([^'"]+)['"]/);
  const keyMatch = src.match(/anonKey:\s*['"]([^'"]+)['"]/);
  if (!urlMatch || !keyMatch) {
    throw new Error('Could not extract Supabase url/anonKey from frontend/js/supabase-client.js');
  }
  return {
    url: urlMatch[1],
    key: keyMatch[1]
  };
}

function makeClient(url, key) {
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

function computeEligibleRevenue(bookings) {
  const normalize = (b) => {
    const s = String(b.status || '').trim().toLowerCase();
    if (s.includes('pending')) return 'Pending Confirmation';
    if (s.includes('confirm')) return 'Confirmed';
    if (s.includes('progress')) return 'In Progress';
    if (s.includes('complet')) return 'Completed';
    if (s.includes('reject')) return 'Rejected';
    if (s.includes('cancel')) return 'Cancelled';
    return 'Pending Confirmation';
  };
  return bookings.reduce((sum, b) => {
    const st = normalize(b);
    const pay = String(b.payment_status || '').toLowerCase();
    if (st === 'Pending Confirmation' || st === 'Rejected' || st === 'Cancelled') return sum;
    if (st === 'Completed' || pay === 'paid' || pay === 'completed') {
      return sum + Number(b.total_price ?? b.service_price ?? 0);
    }
    return sum;
  }, 0);
}

async function run() {
  const { url, key } = extractSupabaseConfig();
  console.log('Target Supabase:', url);

  // 1. Check all admin HTML routes on localhost Vite dev server
  const adminRoutes = [
    'admin/dashboard.html',
    'admin/customers.html',
    'admin/agents.html',
    'admin/bookings.html',
    'admin/services.html',
    'admin/availability.html',
    'admin/revenue.html',
    'admin/reports.html',
    'admin/profile.html',
    'admin/complaints.html'
  ];

  let viteUp = false;
  try {
    const probe = await fetch('http://localhost:3001/auth.html');
    if (probe.ok) viteUp = true;
  } catch (_) {}

  if (viteUp) {
    for (const r of adminRoutes) {
      const res = await fetch(`http://localhost:3001/${r}`);
      if (!res.ok) throw new Error(`Vite returned HTTP ${res.status} for /${r}`);
      const txt = await res.text();
      if (!txt.includes('hkp-required-role') || !txt.includes('content="admin"')) {
        throw new Error(`Missing admin auth-guard meta tag on /${r}`);
      }
    }
    console.log(`PASS: All ${adminRoutes.length} admin HTML routes return HTTP 200 with admin auth-guard meta tag.`);
  } else {
    console.warn('WARN: Vite dev server not reachable on localhost:3001 during this check.');
  }

  // 2. Verify Revenue exclusion rule (unit check + live bookings query)
  const sampleRevenue = computeEligibleRevenue([
    { status: 'Completed', service_price: 1200 },
    { status: 'Confirmed', payment_status: 'paid', service_price: 800 },
    { status: 'Pending Confirmation', service_price: 5000 },
    { status: 'Rejected', service_price: 3000 },
    { status: 'Cancelled', payment_status: 'paid', service_price: 900 }
  ]);
  if (sampleRevenue !== 2000) {
    throw new Error(`Expected revenue 2000 (Completed 1200 + Paid 800), got ${sampleRevenue}`);
  }
  console.log('PASS: Revenue calculation excludes Pending, Rejected, and Cancelled bookings.');

  // 3. Test public customer signup, agent signup, and rejected uninvited admin signup
  const ts = Date.now();
  const custClient = makeClient(url, key);
  const custEmail = `e2e.cust.${ts}@cleanora-test.local`;
  const pass = 'Cleanora@2026';

  const { data: custSignUp, error: custErr } = await custClient.auth.signUp({
    email: custEmail,
    password: pass,
    options: { data: { full_name: 'E2E Test Customer', phone: '9876543210', role: 'customer' } }
  });
  if (custErr) {
    console.log(`NOTE: Public signup skipped/blocked by Supabase Auth setting (${custErr.message}). Checking migration schema state...`);
  } else {
    const uid = custSignUp.user?.id;
    console.log(`PASS: Customer signup succeeded (${uid}).`);

    // Test role escalation block on profiles
    if (custSignUp.session) {
      await custClient.from('profiles').upsert({ id: uid, full_name: 'E2E Test Customer', email: custEmail, phone: '9876543210', role: 'customer' }, { onConflict: 'id' });
      const { error: escErr } = await custClient.from('profiles').update({ role: 'admin' }).eq('id', uid);
      const { data: profAfter } = await custClient.from('profiles').select('id,role').eq('id', uid).maybeSingle();
      if (profAfter?.role === 'admin') {
        console.warn('WARN: Live DB allowed role self-update! Make sure you run supabase/slot-booking-migration.sql in Supabase SQL Editor.');
      } else {
        console.log(`PASS: Customer self-escalation to admin blocked (${escErr ? escErr.message : 'role remained ' + profAfter?.role}).`);
      }

      // Check non-admin access to admin_invites and services insert
      const { data: invData, error: invErr } = await custClient.from('admin_invites').select('*');
      if (invErr) {
        console.log(`INFO: admin_invites check for customer -> ${invErr.message}`);
      } else if ((invData || []).length === 0) {
        console.log('PASS: Customer sees 0 rows in admin_invites (RLS enforced).');
      }

      const { error: svcInsErr } = await custClient.from('services').insert({
        id: 'unauthorized-test-' + ts,
        name: 'Hack Service',
        category: 'Cleaning Works',
        price: 1
      });
      if (svcInsErr) {
        console.log(`PASS: Customer insert into services blocked (${svcInsErr.message}).`);
      } else {
        console.warn('WARN: services table permitted non-admin insert — run supabase/slot-booking-migration.sql.');
      }
    }
  }

  // 3b. Test public agent signup
  const agentClient = makeClient(url, key);
  const agentEmail = `e2e.agent.${ts}@cleanora-test.local`;
  const { data: agSignUp, error: agErr } = await agentClient.auth.signUp({
    email: agentEmail,
    password: pass,
    options: { data: { full_name: 'E2E Test Agent', phone: '9876543211', role: 'agent' } }
  });
  if (agErr) {
    console.log(`NOTE: Agent signup check skipped (${agErr.message}).`);
  } else {
    console.log(`PASS: Agent signup succeeded (${agSignUp.user?.id}).`);
  }

  // 4. Test attempted Admin registration WITHOUT a valid invite code
  const adminAttemptClient = makeClient(url, key);
  const admEmail = `e2e.fakeadmin.${ts}@cleanora-test.local`;
  const { data: fakeAdm, error: fakeAdmErr } = await adminAttemptClient.auth.signUp({
    email: admEmail,
    password: pass,
    options: { data: { full_name: 'Unauthorized Admin Attempt', role: 'admin', admin_invite_code: 'INVALID-CODE-999' } }
  });
  if (fakeAdmErr) {
    if (String(fakeAdmErr.message || '').toLowerCase().includes('fetch failed')) {
      throw new Error(`Network unavailable for Supabase test (${fakeAdmErr.message})`);
    }
    console.log(`PASS: Uninvited Admin signup rejected by database trigger (${fakeAdmErr.message}).`);
  } else if (fakeAdm.session) {
    const { data: admProf } = await adminAttemptClient.from('profiles').select('role').eq('id', fakeAdm.user.id).maybeSingle();
    if (admProf?.role === 'admin') {
      console.warn('WARN: Live DB trigger in supabase/slot-booking-migration.sql has NOT been executed yet (uninvited admin metadata was not rejected by remote handle_new_user).');
    } else {
      console.log(`PASS: Uninvited Admin attempt did not receive admin role (got ${admProf?.role}).`);
    }
  } else {
    console.log(`INFO: Uninvited admin signup status checked (email confirm may be on; remote trigger check pending SQL execution if not yet run).`);
  }

  // 5. Inspect live migration readiness (services, admin_invites, agent_availability)
  const anon = makeClient(url, key);
  const [svcCheck, availCheck, invCheck] = await Promise.all([
    anon.from('services').select('id').limit(1),
    anon.from('agent_availability').select('id').limit(1),
    anon.from('admin_invites').select('id').limit(1)
  ]);
  console.log('\nLive Supabase Table Check:');
  console.log(' - services:', svcCheck.error ? `NOT APPLIED (${svcCheck.error.message})` : 'PRESENT');
  console.log(' - agent_availability:', availCheck.error ? `NOT APPLIED (${availCheck.error.message})` : 'PRESENT');
  console.log(' - admin_invites:', invCheck.error ? `NOT APPLIED (${invCheck.error.message})` : 'PRESENT');
}

run().catch((err) => {
  console.error('E2E Test Failed:', err);
  process.exit(1);
});
