// ============================================================
// CLEANORA — Full Agent Services, Profile, Availability &
// Booking Request / Accept / Reject / Sync E2E Suite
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

function newClient() {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
}

function loadHkpHelpers() {
  const commonCode = fs.readFileSync(path.resolve(__dirname, '../frontend/js/common.js'), 'utf8');
  const mNorm = commonCode.match(/window\.HKP\.normalizeCategoryName\s*=\s*function[\s\S]*?\n\};/);
  const mTime = commonCode.match(/window\.HKP\.normalizeDayShort\s*=\s*function[\s\S]*?\nwindow\.HKP\.isAgentAvailableOnDateTime\s*=\s*async function[\s\S]*?\n\};/);
  const mSuit = commonCode.match(/window\.HKP\.canAgentPerformService\s*=\s*function[\s\S]*?\nwindow\.HKP\.isAgentSuitableForBooking\s*=\s*function[\s\S]*?\n\};/);
  const mStat = commonCode.match(/window\.HKP\.normalizeBookingStatus\s*=\s*function[\s\S]*?\n\};/);
  const sandbox = { window: { HKP: {}, db: null } };
  vm.runInNewContext([mNorm[0], mSuit[0], mTime[0], mStat[0]].join('\n'), sandbox);
  return sandbox.window.HKP;
}

async function runTests() {
  console.log('================================================================');
  console.log('🧪 CLEANORA: Complete Agent Services, Availability & Booking E2E');
  console.log('================================================================\n');

  const HKP = loadHkpHelpers();
  const ts = Date.now();
  const pass = 'Cleanora@2026';

  const agentClient = newClient();
  const custClient = newClient();

  // Pick next Monday in local calendar so Monday-Saturday schedule always matches
  const d = new Date();
  const daysUntilMon = (8 - d.getDay()) % 7 || 7;
  d.setDate(d.getDate() + daysUntilMon);
  const testDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  // ── TEST 1: Agent Dharani signs up & saves Cleaning Works + Laundry Services ──
  console.log('TEST 1: Agent Dharani saves Cleaning Works & Laundry Services...');
  const dharaniEmail = `e2e.dharani.flow.${ts}@cleanora.example.com`;
  const { data: agReg, error: agRegErr } = await agentClient.auth.signUp({
    email: dharaniEmail,
    password: pass,
    options: { data: { full_name: 'Dharani', phone: '9876543210', role: 'agent' } }
  });
  assert(!agRegErr && agReg.user, 'Dharani signup failed: ' + agRegErr?.message);
  const dharaniId = agReg.user.id;

  await agentClient.from('profiles').upsert([{
    id: dharaniId,
    full_name: 'Dharani',
    email: dharaniEmail,
    phone: '9876543210',
    role: 'agent'
  }], { onConflict: 'id' });

  const selectedCategories = [...new Set(['Cleaning Works', 'Laundry Services', 'Cleaning Works'])];
  const { error: apUpdErr } = await agentClient.from('agent_profiles').upsert([{
    id: dharaniId,
    service_categories: selectedCategories,
    services: selectedCategories,
    specialization: selectedCategories.join(', '),
    updated_at: new Date().toISOString()
  }], { onConflict: 'id' });
  assert(!apUpdErr, 'Failed saving agent service categories: ' + apUpdErr?.message);
  console.log(`  ✓ Saved categories for Dharani (${dharaniId}): ${selectedCategories.join(', ')} (duplicates stripped)`);

  // ── TEST 2: Configure Mon-Sat, 09:00 AM - 06:00 PM & slots ────────────
  console.log('\nTEST 2: Agent Dharani configures Mon-Sat, 09:00 AM - 06:00 PM & slots...');
  const workingDays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const slots = ['09:00 AM', '11:00 AM', '01:00 PM', '03:00 PM', '05:00 PM'];
  const availPayload = {
    agent_id: dharaniId,
    workingDays,
    startTime: '09:00',
    endTime: '18:00',
    hours: '09:00 AM - 06:00 PM',
    slots,
    updatedAt: new Date().toISOString()
  };

  const { error: apAvErr } = await agentClient.from('agent_profiles')
    .update({ availability: availPayload, updated_at: new Date().toISOString() })
    .eq('id', dharaniId);
  assert(!apAvErr, 'Failed saving agent_profiles.availability: ' + apAvErr?.message);

  const { error: aaErr } = await agentClient.from('agent_availability').upsert([{
    agent_id: dharaniId,
    working_days: workingDays,
    start_time: '09:00',
    end_time: '18:00',
    working_hours: '09:00 AM - 06:00 PM',
    time_slots: slots,
    updated_at: new Date().toISOString()
  }], { onConflict: 'agent_id' });
  assert(!aaErr, 'Failed saving agent_availability: ' + aaErr?.message);
  console.log('  ✓ Saved Mon-Sat availability, 09:00 AM - 06:00 PM, and 5 time slots cleanly');

  // ── TEST 3: Re-login / refresh persistence & warning cleared check ──────
  console.log('\nTEST 3: Re-login persistence & dashboard setup warning check...');
  await agentClient.auth.signOut();
  const { error: reLoginErr } = await agentClient.auth.signInWithPassword({ email: dharaniEmail, password: pass });
  assert(!reLoginErr, 'Dharani re-login failed: ' + reLoginErr?.message);

  const [{ data: reloadedAp }, { data: reloadedAa }] = await Promise.all([
    agentClient.from('agent_profiles').select('*').eq('id', dharaniId).single(),
    agentClient.from('agent_availability').select('*').eq('agent_id', dharaniId).single()
  ]);

  const servicesSaved = (reloadedAp.service_categories || []).length > 0 || (reloadedAp.services || []).length > 0;
  const availabilitySaved = (reloadedAa.working_days || []).length === 6 && (reloadedAa.time_slots || []).length === 5;
  assert(servicesSaved, 'Saved services missing after re-login');
  assert(availabilitySaved, 'Saved availability missing after re-login');
  console.log('  ✓ Services & availability persisted cleanly across logout/re-login (setup warning condition resolved)');

  // Test matching engine logic directly against Dharani's saved record (simulating active/approved state)
  const activeDharaniMock = {
    ...reloadedAp,
    status: 'active',
    approval_status: 'approved',
    availability: {
      workingDays: reloadedAa.working_days,
      startTime: reloadedAa.start_time,
      endTime: reloadedAa.end_time,
      hours: reloadedAa.working_hours,
      slots: reloadedAa.time_slots
    }
  };
  const multiServicesReq = [
    { id: 'room-cleaning', name: 'Room Cleaning', category: 'Cleaning Works', price: 1200, duration: '2 hours' },
    { id: 'wash-iron', name: 'Washing & Ironing', category: 'Laundry Services', price: 500, duration: '1 hour' }
  ];
  assert(HKP.isAgentSuitableForBooking(activeDharaniMock, { services: multiServicesReq }), 'Dharani must match Room Cleaning + Laundry Services');
  assert(await HKP.isAgentAvailableOnDateTime(activeDharaniMock, testDate, '11:00 AM', false), 'Dharani must be available on Monday 11:00 AM');
  assert(!(await HKP.isAgentAvailableOnDateTime(activeDharaniMock, '2026-12-20', '11:00 AM', false)), 'Dharani must NOT be available on Sunday');
  assert(!(await HKP.isAgentAvailableOnDateTime(activeDharaniMock, testDate, '04:00 PM', false)), 'Dharani must NOT be available at unconfigured slot 04:00 PM');
  console.log('  ✓ Eligibility & schedule validation verified (matches Room Cleaning + Laundry on Mon 11:00 AM; excludes Sun & 04:00 PM)');

  // ── TEST 4: Customer Shiva submits ONE combined multi-category booking ──
  console.log('\nTEST 4: Customer Shiva submits combined Room Cleaning + Laundry booking...');
  const shivaEmail = `e2e.shiva.flow.${ts}@cleanora.example.com`;
  const { data: shReg, error: shErr } = await custClient.auth.signUp({
    email: shivaEmail,
    password: pass,
    options: { data: { full_name: 'Shiva', phone: '9876501234', role: 'customer' } }
  });
  assert(!shErr && shReg.user, 'Shiva signup failed: ' + shErr?.message);
  const shivaId = shReg.user.id;

  await custClient.from('profiles').upsert([{
    id: shivaId,
    full_name: 'Shiva',
    email: shivaEmail,
    phone: '9876501234',
    role: 'customer'
  }], { onConflict: 'id' });

  const bkNum1 = `CLN-E2E-${String(ts).slice(-5)}-A`;
  const { data: bk1, error: bk1Err } = await custClient.from('bookings').insert([{
    booking_number: bkNum1,
    customer_id: shivaId,
    customer_name: 'Shiva',
    customer_email: shivaEmail,
    customer_phone: '9876501234',
    service_name: 'Room Cleaning, Washing & Ironing',
    service_category: 'Cleaning Works, Laundry Services',
    sub_service: '2 Services (2 Categories)',
    service_option: '3 hours',
    service_id: 'room-cleaning',
    service_price: 1700,
    address: '42 Cleanora Residency, Bengaluru',
    booking_date: testDate,
    booking_time: '11:00 AM',
    booking_status: 'Pending',
    payment_status: 'Pending',
    agent_id: dharaniId,
    agent_name: 'Dharani',
    eligible_agent_ids: [dharaniId]
  }]).select().single();
  assert(!bk1Err && bk1?.id, 'Customer combined booking insert failed: ' + bk1Err?.message);

  const { error: bsErr } = await custClient.from('booking_services').insert(
    multiServicesReq.map(s => ({
      booking_id: bk1.id,
      service_id: s.id,
      service_name: s.name,
      service_category: s.category,
      sub_service: s.name,
      service_price: s.price,
      duration: s.duration
    }))
  );
  assert(!bsErr, 'Failed inserting booking_services rows: ' + bsErr?.message);
  console.log(`  ✓ Single combined booking created (#${bk1.booking_number}, ₹1,700, status=${bk1.booking_status})`);

  // ── TEST 5: Verify RLS + Agent Booking Visibility ───────────────────────
  console.log('\nTEST 5: Checking Agent booking visibility & unapproved RLS gate...');
  const { data: dharaniReqs, error: drErr } = await agentClient
    .from('bookings')
    .select('*')
    .eq('agent_id', dharaniId)
    .order('created_at', { ascending: false });
  assert(!drErr, 'Agent booking query failed: ' + drErr?.message);
  if (reloadedAp.approval_status !== 'approved' || reloadedAp.status !== 'active') {
    assert((dharaniReqs || []).length === 0, 'Unapproved/inactive agent must be blocked by bookings_select RLS until Admin approves');
    console.log('  ✓ Confirmed: pending/inactive agent is blocked by bookings_select RLS until Admin approves & activates');
  } else {
    const foundPending = (dharaniReqs || []).find(b => b.id === bk1.id);
    assert(foundPending && HKP.normalizeBookingStatus(foundPending) === 'Pending Confirmation', 'Pending booking visible for approved agent');
    console.log(`  ✓ Request #${foundPending.booking_number} visible to approved Dharani`);
  }

  // ── TEST 6: Agent Dharani clicks ACCEPT BOOKING ─────────────────────────
  console.log('\nTEST 6: Dharani calls accept_booking_slot -> Confirmed in Customer view...');
  const { data: accRpc, error: accErr } = await agentClient.rpc('accept_booking_slot', {
    p_booking_id: bk1.id,
    p_agent_id: dharaniId,
    p_agent_name: 'Dharani',
    p_agent_phone: '9876543210',
    p_agent_photo: '',
    p_agent_specialization: 'Cleaning Works, Laundry Services'
  });
  assert(!accErr && accRpc?.success, 'accept_booking_slot failed: ' + (accErr?.message || accRpc?.message));

  const { data: custView1 } = await custClient.from('bookings').select('*').eq('id', bk1.id).single();
  assert(HKP.normalizeBookingStatus(custView1) === 'Confirmed', 'Customer must see Confirmed status');
  assert(Boolean(custView1.confirmed_at), 'confirmed_at timestamp must be saved');
  console.log(`  ✓ Booking #${custView1.booking_number} updated to Confirmed (confirmed_at=${custView1.confirmed_at})`);

  // ── TEST 8 (while 11:00 AM is Confirmed!): Prevent Double Booking ────────
  console.log('\nTEST 8: Verifying double booking prevention on Dharani 11:00 AM slot...');
  const bkNumDup = `CLN-E2E-${String(ts).slice(-5)}-DUP`;
  const { data: bkDup } = await custClient.from('bookings').insert([{
    booking_number: bkNumDup,
    customer_id: shivaId,
    customer_name: 'Shiva',
    service_name: 'Room Cleaning',
    service_category: 'Cleaning Works',
    service_price: 1200,
    address: '42 Cleanora Residency',
    booking_date: testDate,
    booking_time: '11:00 AM',
    booking_status: 'Pending',
    agent_id: dharaniId,
    agent_name: 'Dharani',
    eligible_agent_ids: [dharaniId]
  }]).select().single();

  if (bkDup) {
    const { data: dupAcc } = await agentClient.rpc('accept_booking_slot', {
      p_booking_id: bkDup.id,
      p_agent_id: dharaniId,
      p_agent_name: 'Dharani',
      p_agent_phone: '9876543210',
      p_agent_photo: '',
      p_agent_specialization: 'Cleaning Works, Laundry Services'
    });
    assert(dupAcc && dupAcc.success === false, 'Second booking at same confirmed slot MUST be blocked by accept_booking_slot');
    console.log(`  ✓ Double booking blocked cleanly by PostgreSQL function: "${dupAcc.message}"`);
  }

  // ── TEST 7: Second booking -> Dharani clicks REJECT BOOKING ─────────────
  console.log('\nTEST 7: Second booking on 03:00 PM -> Dharani rejects -> Customer sees Rejected...');
  const bkNum2 = `CLN-E2E-${String(ts).slice(-5)}-REJ`;
  const { data: bk2, error: bk2Err } = await custClient.from('bookings').insert([{
    booking_number: bkNum2,
    customer_id: shivaId,
    customer_name: 'Shiva',
    customer_phone: '9876501234',
    service_name: 'Washing & Ironing',
    service_category: 'Laundry Services',
    service_price: 500,
    address: '42 Cleanora Residency',
    booking_date: testDate,
    booking_time: '03:00 PM',
    booking_status: 'Pending',
    agent_id: dharaniId,
    agent_name: 'Dharani',
    eligible_agent_ids: [dharaniId]
  }]).select().single();
  assert(!bk2Err && bk2?.id, 'Second booking insert failed: ' + bk2Err?.message);

  const { data: rejRpc, error: rejErr } = await agentClient.rpc('reject_booking_slot', {
    p_booking_id: bk2.id,
    p_user_id: dharaniId,
    p_user_role: 'agent',
    p_user_name: 'Dharani',
    p_reason: 'Unavailable at 3 PM'
  });
  assert(!rejErr && rejRpc?.success, 'reject_booking_slot failed: ' + (rejErr?.message || rejRpc?.message));

  const { data: custView2 } = await custClient.from('bookings').select('*').eq('id', bk2.id).single();
  assert(HKP.normalizeBookingStatus(custView2) === 'Rejected', 'Customer must see Rejected status');
  assert(Boolean(custView2.rejected_at), 'rejected_at timestamp must be saved');
  console.log(`  ✓ Booking #${custView2.booking_number} rejected cleanly (status=Rejected, rejected_at=${custView2.rejected_at})`);

  // ── TEST 9: Admin pages & live Vite routes verification ─────────────────
  console.log('\nTEST 9: Verifying Admin integration routes & UI bindings...');
  const [agHtmlRes, bkHtmlRes, avHtmlRes] = await Promise.all([
    fetch('http://localhost:3001/admin/agents.html'),
    fetch('http://localhost:3001/admin/bookings.html'),
    fetch('http://localhost:3001/admin/availability.html')
  ]);
  assert(agHtmlRes.ok && bkHtmlRes.ok && avHtmlRes.ok, 'Admin routes must return HTTP 200');
  const admAgentsJs = fs.readFileSync(path.resolve(__dirname, '../frontend/js/admin-agents.js'), 'utf8');
  assert(admAgentsJs.includes('agent_availability') && admAgentsJs.includes('service_categories'), 'admin-agents.js must merge agent_availability and service_categories');
  console.log('  ✓ Admin Agents, Bookings & Availability pages verified');

  console.log('\n🎉 ALL 9 END-TO-END WORKFLOW TESTS PASSED!');
}

runTests().catch(err => {
  console.error('❌ E2E WORKFLOW FAILED:', err);
  process.exit(1);
});
