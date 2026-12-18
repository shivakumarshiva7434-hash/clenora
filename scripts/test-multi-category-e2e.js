// ============================================================
// CLEANORA — Multiple Category Booking System E2E Tests
// Tests persistent cross-category cart, removal & recalculation,
// duplicate prevention, trusted pricing, and single Supabase record.
// ============================================================
const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const vm = require('vm');

const cfg = fs.readFileSync('frontend/js/supabase-client.js', 'utf8');
const SUPABASE_URL = cfg.match(/url:\s*['"]([^'"]+)['"]/)[1];
const SUPABASE_ANON_KEY = cfg.match(/anonKey:\s*['"]([^'"]+)['"]/)[1];

function assert(cond, msg) {
  if (!cond) {
    console.error('❌ ASSERTION FAILED:', msg);
    throw new Error(msg);
  }
  console.log('  ✓', msg);
}

// Create lightweight browser environment to execute common.js + multi-category-cart.js directly
function loadFrontendModules() {
  const storeLocal = {};
  const storeSession = {};
  const noop = () => {};
  const sandbox = {
    console,
    setTimeout,
    clearTimeout,
    Date,
    Math,
    JSON,
    Array,
    Object,
    Set,
    Map,
    String,
    Number,
    RegExp,
    Error,
    Promise,
    localStorage: {
      getItem: k => (k in storeLocal ? storeLocal[k] : null),
      setItem: (k, v) => { storeLocal[k] = String(v); },
      removeItem: k => { delete storeLocal[k]; }
    },
    addEventListener: noop,
    removeEventListener: noop,
    sessionStorage: {
      getItem: k => (k in storeSession ? storeSession[k] : null),
      setItem: (k, v) => { storeSession[k] = String(v); },
      removeItem: k => { delete storeSession[k]; }
    },
    location: { pathname: '/cleaning-services.html', hostname: 'localhost', origin: 'http://localhost:3001', href: '' },
    document: {
      addEventListener: noop,
      querySelector: () => null,
      querySelectorAll: () => [],
      getElementById: () => null,
      head: { appendChild: noop },
      body: { insertAdjacentHTML: noop, appendChild: noop }
    }
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync('frontend/js/common.js', 'utf8'), sandbox);
  vm.runInContext(fs.readFileSync('frontend/js/multi-category-cart.js', 'utf8'), sandbox);
  return sandbox.window.HKP;
}

async function runTests() {
  console.log('================================================================');
  console.log('🧪 CLEANORA: Multiple Category Booking System Verification');
  console.log('================================================================\n');

  const HKP = loadFrontendModules();
  const MultiCart = HKP.MultiCart;
  MultiCart.clearCart();

  // ── Step 1-6: Select across 3 Categories (Cleaning + Laundry + Gardening) ──
  console.log('1. Testing Cross-Category Selection Persistence...');
  const roomCleaning = HKP.cleaningServicesList.find(s => s.name === 'Room Cleaning');
  const washIron = HKP.laundryServicesList.find(s => s.name === 'Washing & Ironing');
  const gardenClean = HKP.gardenServicesList.find(s => s.name === 'Garden Cleaning');
  assert(roomCleaning && washIron && gardenClean, 'All 3 catalog services exist');

  MultiCart.addService({ ...roomCleaning, category: 'Cleaning Works' });
  assert(MultiCart.getSummary().count === 1, 'Added Room Cleaning (Cleaning Works)');

  MultiCart.addService({ ...washIron, category: 'Laundry Services' });
  assert(MultiCart.getSummary().count === 2, 'Switched to Laundry Services -> Room Cleaning preserved, Washing & Ironing added');

  MultiCart.addService({ ...gardenClean, category: 'Gardening Services' });
  const sum3 = MultiCart.getSummary();
  assert(sum3.count === 3, 'Switched to Gardening Services -> all 3 services preserved');
  assert(sum3.grouped.size === 3, 'Summary groups into 3 categories: Cleaning Works, Laundry Services, Gardening Services');
  assert(sum3.totalPrice === (1200 + 500 + 1400), `Total Price calculated accurately: ₹${sum3.totalPrice}`);
  assert(sum3.totalDuration === '5 hours', `Total Duration calculated accurately: ${sum3.totalDuration}`);

  // ── Duplicate prevention ──
  console.log('\n2. Testing Duplicate Prevention & Tampered Price Protection...');
  const dupRes = MultiCart.addService({ ...roomCleaning, category: 'Cleaning Works', price: 1 });
  assert(dupRes.duplicate === true && MultiCart.getSummary().count === 3, 'Duplicate service addition blocked cleanly');

  // Verify resolveTrustedServices overrides untrusted frontend prices
  const tampered = await HKP.resolveTrustedServices([
    { id: roomCleaning.id, name: 'Room Cleaning', category: 'Cleaning Works', price: 1 },
    { id: washIron.id, name: 'Washing & Ironing', category: 'Laundry Services', price: 2 }
  ]);
  assert(tampered.totalPrice === 1700, `Trusted catalog pricing rejects tampered prices (₹${tampered.totalPrice} === ₹1,700)`);

  // ── Step 7-8: Remove 1 service & verify recalculation ──
  console.log('\n3. Testing Service Removal & Total/Duration Recalculation...');
  MultiCart.removeService(washIron.id);
  const sum2 = MultiCart.getSummary();
  assert(sum2.count === 2, 'Removed Washing & Ironing -> 2 services remain');
  assert(sum2.totalPrice === (1200 + 1400), `Recalculated Total Price after removal: ₹${sum2.totalPrice}`);
  assert(sum2.totalDuration === '4 hours', `Recalculated Duration after removal: ${sum2.totalDuration}`);

  // Re-add Washing & Ironing so all 3 categories are present for live Supabase booking
  MultiCart.addService({ ...washIron, category: 'Laundry Services' });
  const finalCart = MultiCart.getSummary();
  assert(finalCart.count === 3 && finalCart.grouped.size === 3, 'All 3 categories ready for single booking checkout');

  // ── Step 9-14: Live Supabase Single Booking Record Check ──
  console.log('\n4. Testing Live Supabase Single Booking Record Creation & Retrieval...');
  const db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const ts = Date.now();
  const email = `multicat.${ts}@cleanora.example.com`;
  const { data: signUp, error: suErr } = await db.auth.signUp({
    email,
    password: 'Password123!',
    options: { data: { full_name: 'Multi Category Customer', phone: '9888877777', role: 'customer' } }
  });
  if (suErr) throw suErr;
  const uid = signUp.user.id;
  await db.from('profiles').upsert([{ id: uid, full_name: 'Multi Category Customer', email, phone: '9888877777', role: 'customer' }]);

  const trustedFinal = await HKP.resolveTrustedServices(finalCart.cart);
  const bkNumber = `CLN-MC-${String(ts).slice(-6)}`;

  const payload = {
    booking_number: bkNumber,
    customer_id: uid,
    customer_name: 'Multi Category Customer',
    customer_email: email,
    customer_phone: '9888877777',
    service_id: trustedFinal.services[0].id,
    service_name: trustedFinal.services.map(s => s.name).join(', '),
    service_category: trustedFinal.categories.join(', '),
    sub_service: `${trustedFinal.services.length} Services (${trustedFinal.categories.length} Categories)`,
    service_option: trustedFinal.totalDuration,
    service_price: trustedFinal.totalPrice,
    address: '42 Cleanora Cross Road, Bengaluru',
    booking_date: '2026-12-26',
    booking_time: '09:00 AM',
    booking_status: 'Pending',
    payment_status: 'Pending'
  };

  // Try inserting with optional JSONB services/total_price/total_duration first; fallback seamlessly if columns not migrated yet
  let savedBooking = null;
  let tryPayload = { ...payload, total_price: trustedFinal.totalPrice, total_duration: trustedFinal.totalDuration, services: trustedFinal.services };
  for (let i = 0; i < 6; i++) {
    const { data, error } = await db.from('bookings').insert([tryPayload]).select().single();
    if (!error) { savedBooking = data; break; }
    const m = (error.message || '').match(/Could not find the '([^']+)' column of 'bookings'/i);
    if (m && m[1] && m[1] in tryPayload) { delete tryPayload[m[1]]; continue; }
    throw error;
  }

  assert(savedBooking && savedBooking.id, `Single booking record created in Supabase (ID: ${savedBooking.id})`);

  // Persist individual rows into booking_services
  const mappingRows = trustedFinal.services.map(s => ({
    booking_id: savedBooking.id,
    service_id: s.id,
    service_name: s.name,
    service_category: s.category,
    service_price: s.price,
    duration: s.duration
  }));
  const { data: mapped, error: mapErr } = await db.from('booking_services').insert(mappingRows).select();
  if (mapErr) throw mapErr;
  assert(mapped.length === 3, 'All 3 services from 3 categories stored under the SAME single booking_id in booking_services');

  // Verify retrieval parses all 3 categories & services cleanly
  const { data: rowsForBooking } = await db.from('bookings').select('*').eq('booking_number', bkNumber);
  assert(rowsForBooking.length === 1, 'Verified ONLY ONE booking record created in bookings table for all 3 categories');

  const extractedServices = HKP.getBookingServicesArray({ ...rowsForBooking[0], services: mapped.map(m => ({ id: m.service_id, name: m.service_name, category: m.service_category, price: m.service_price, duration: m.duration })) });
  const extractedCats = HKP.getBookingCategories({ ...rowsForBooking[0], services: extractedServices });
  assert(extractedServices.length === 3, 'Dashboard helper retrieves all 3 selected services');
  assert(extractedCats.length === 3, 'Dashboard helper retrieves all 3 categories');
  assert(HKP.normalizeBookingStatus(rowsForBooking[0]) === 'Pending Confirmation', 'Initial booking status is Pending Confirmation');

  // Cleanup test data
  try { await db.from('booking_services').delete().eq('booking_id', savedBooking.id); } catch (e) {}
  try { await db.from('bookings').delete().eq('id', savedBooking.id); } catch (e) {}
  try { await db.from('profiles').delete().eq('id', uid); } catch (e) {}

  console.log('\n================================================================');
  console.log('🎉 ALL MULTIPLE CATEGORY BOOKING TESTS PASSED (100%)!');
  console.log('================================================================');
}

runTests().catch(err => {
  console.error('\n❌ TEST SUITE FAILED:', err);
  process.exit(1);
});
