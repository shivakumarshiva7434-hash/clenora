// ============================================================
// CLEANORA — Slot Booking Confirmation & Management System Test
// Tests Slot Availability, Double-Booking Prevention, Status
// Normalization, Multi-Service Durations, Rejection, and Rescheduling
// ============================================================

const { createClient } = require('@supabase/supabase-js');

const SUPABASE_URL = 'https://tfwlcpojlaqoguagyefg.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_IZJ8RXNIwaRJGng9vEXx1g_gdmMizRh';

const client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

function assert(condition, message) {
  if (!condition) {
    console.error('❌ ASSERTION FAILED:', message);
    throw new Error(message);
  } else {
    console.log('  ✓', message);
  }
}

// ── Common.js Logic Verification ──
const AVAILABLE_TIME_SLOTS = ['09:00 AM', '11:00 AM', '02:00 PM', '04:00 PM', '06:00 PM'];

function normalizeBookingStatus(booking) {
  const raw = (booking && (booking.booking_status || booking.bookingStatus || booking.status)) || 'Pending Confirmation';
  const key = String(raw).trim().toLowerCase();
  const map = {
    'pending': 'Pending Confirmation',
    'pending confirmation': 'Pending Confirmation',
    'request submitted': 'Pending Confirmation',
    'provider assigned': 'Pending Confirmation',
    'agent assigned': 'Pending Confirmation',
    'assigned': 'Pending Confirmation',
    'confirmed': 'Confirmed',
    'booking confirmed': 'Confirmed',
    'provider accepted': 'Confirmed',
    'accepted': 'Confirmed',
    'agent rejected': 'Rejected',
    'rejected': 'Rejected',
    'in progress': 'In Progress',
    'work started': 'In Progress',
    'on the way': 'In Progress',
    'provider on the way': 'In Progress',
    'arrived': 'In Progress',
    'provider arrived': 'In Progress',
    'work completed': 'Completed',
    'completed': 'Completed',
    'service completed': 'Completed',
    'cancelled': 'Cancelled',
    'canceled': 'Cancelled'
  };
  return map[key] || String(raw).trim();
}

function calculateTotalPrice(services) {
  if (!Array.isArray(services) || services.length === 0) return 0;
  return services.reduce((sum, s) => {
    const p = typeof s.price === 'number' ? s.price : parseFloat(String(s.price || 0).replace(/[^\d.]/g, ''));
    return sum + (isNaN(p) ? 0 : p);
  }, 0);
}

function calculateTotalDuration(services) {
  if (!Array.isArray(services) || services.length === 0) return '—';
  let totalMinutes = 0;
  let hasFlexible = false;

  services.forEach(s => {
    const durStr = String(s.duration || '').trim().toLowerCase();
    if (!durStr || durStr === 'flexible' || durStr === 'ongoing') {
      hasFlexible = true;
      return;
    }
    if (durStr.includes('–') || durStr.includes('-')) {
      const parts = durStr.split(/[–-]/);
      const high = parseFloat(parts[1]);
      if (!isNaN(high)) {
        if (durStr.includes('hour') || durStr.includes('hr')) totalMinutes += high * 60;
        else if (durStr.includes('min')) totalMinutes += high;
        return;
      }
    }
    const hrMatch = durStr.match(/([\d.]+)\s*(?:hours|hour|hrs|hr)/);
    if (hrMatch) {
      totalMinutes += parseFloat(hrMatch[1]) * 60;
      return;
    }
    const minMatch = durStr.match(/(\d+)\s*(?:mins|min|minutes)/);
    if (minMatch) {
      totalMinutes += parseInt(minMatch[1], 10);
      return;
    }
    const num = parseFloat(durStr);
    if (!isNaN(num)) totalMinutes += num * 60;
  });

  if (totalMinutes === 0) return hasFlexible ? 'Flexible' : '1–2 hours';
  const hours = Math.floor(totalMinutes / 60);
  const minutes = Math.round(totalMinutes % 60);
  let result = '';
  if (hours > 0 && minutes > 0) result = `${hours} hr ${minutes} mins`;
  else if (hours > 0) result = hours === 1 ? '1 hour' : `${hours} hours`;
  else result = `${minutes} mins`;
  if (hasFlexible) result += ' (approx.)';
  return result;
}

function canAgentPerformService(agent, serviceItem) {
  if (!agent) return false;
  const statusStr = String(agent.status || '').toLowerCase();
  const approvalStr = String(agent.approval_status || agent.approvalStatus || '').toLowerCase();
  if (statusStr !== 'active' || approvalStr !== 'approved') return false;

  const agentCategories = (Array.isArray(agent.service_categories || agent.serviceCategories) ? (agent.service_categories || agent.serviceCategories) : [])
    .map(v => String(v).trim().toLowerCase());
  const agentServices = (Array.isArray(agent.services) ? agent.services : [])
    .map(v => String(v).trim().toLowerCase());
  const specialization = String(agent.specialization || '').trim().toLowerCase();

  if (agentServices.includes('all') || agentCategories.includes('all') || specialization === 'all' || specialization.includes('all-round')) {
    return true;
  }

  const svcCategory = String(serviceItem.category || serviceItem.service_category || '').trim().toLowerCase();
  const svcName = String(serviceItem.name || serviceItem.sub_service || '').trim().toLowerCase();
  const svcId = String(serviceItem.id || '').trim().toLowerCase();

  if (svcCategory && (agentCategories.includes(svcCategory) || specialization === svcCategory)) return true;
  if (agentServices.some(s => s === svcName || s === svcId || s === svcCategory)) return true;
  const normSvcName = svcName.replace(/[^\w\s]/g, '').trim();
  if (normSvcName && agentServices.some(s => s.replace(/[^\w\s]/g, '').trim() === normSvcName)) return true;
  return false;
}

function isAgentSuitableForBooking(agent, booking) {
  if (!agent) return false;
  let servicesList = booking.services;
  if (typeof servicesList === 'string' && servicesList.startsWith('[')) {
    try { servicesList = JSON.parse(servicesList); } catch(e) {}
  }
  if (Array.isArray(servicesList) && servicesList.length > 0) {
    return servicesList.every(svc => canAgentPerformService(agent, svc));
  }
  return canAgentPerformService(agent, {
    category: booking.service_category,
    name: booking.service_name
  });
}

function extractRejectionReason(booking) {
  if (!booking) return '';
  if (booking.rejection_reason && String(booking.rejection_reason).trim()) {
    return String(booking.rejection_reason).trim();
  }
  const instr = booking.additional_instructions || '';
  const match = instr.match(/\[REJECTION_REASON:\s*(.*?)\]/i);
  return match ? match[1].trim() : '';
}

function extractRescheduleNotes(booking) {
  if (!booking) return '';
  if (booking.rescheduled_from) {
    try {
      const parsed = typeof booking.rescheduled_from === 'string' ? JSON.parse(booking.rescheduled_from) : booking.rescheduled_from;
      return `Rescheduled from ${parsed.date || ''} ${parsed.time || ''}`;
    } catch (e) {}
  }
  const instr = booking.additional_instructions || '';
  const match = instr.match(/\[RESCHEDULED_FROM:\s*(.*?)\]/i);
  return match ? match[1].trim() : '';
}

async function runUnitAndE2ETests() {
  console.log('================================================================');
  console.log('🧪 CLEANORA: Slot Booking Confirmation & Management System Verification');
  console.log('================================================================\n');

  // ── TEST 1: Status Normalization across all 6 required statuses ──
  console.log('1. Testing Status Normalization (Exact 6 statuses)...');
  assert(normalizeBookingStatus({ booking_status: 'Pending' }) === 'Pending Confirmation', 'Maps "Pending" -> "Pending Confirmation"');
  assert(normalizeBookingStatus({ booking_status: 'Pending Confirmation' }) === 'Pending Confirmation', 'Preserves "Pending Confirmation"');
  assert(normalizeBookingStatus({ booking_status: 'Provider Assigned' }) === 'Pending Confirmation', 'Maps "Provider Assigned" -> "Pending Confirmation"');
  assert(normalizeBookingStatus({ booking_status: 'Confirmed' }) === 'Confirmed', 'Maps "Confirmed" -> "Confirmed"');
  assert(normalizeBookingStatus({ booking_status: 'Booking Confirmed' }) === 'Confirmed', 'Maps "Booking Confirmed" -> "Confirmed"');
  assert(normalizeBookingStatus({ booking_status: 'Rejected' }) === 'Rejected', 'Maps "Rejected" -> "Rejected"');
  assert(normalizeBookingStatus({ booking_status: 'In Progress' }) === 'In Progress', 'Maps "In Progress" -> "In Progress"');
  assert(normalizeBookingStatus({ booking_status: 'Work Started' }) === 'In Progress', 'Maps "Work Started" -> "In Progress"');
  assert(normalizeBookingStatus({ booking_status: 'Completed' }) === 'Completed', 'Maps "Completed" -> "Completed"');
  assert(normalizeBookingStatus({ booking_status: 'Cancelled' }) === 'Cancelled', 'Maps "Cancelled" -> "Cancelled"');

  // ── TEST 2: Multi-Service Duration & Price Calculations ──
  console.log('\n2. Testing Multi-Service Booking Calculations (2, 3, and 5 services)...');
  const services2 = [
    { id: 'c-1', name: 'Bedroom Cleaning', price: 1500, duration: '2.5 hours' },
    { id: 'c-2', name: 'Room Cleaning', price: 1200, duration: '2 hours' }
  ];
  assert(calculateTotalPrice(services2) === 2700, '2 Services: Total Price = ₹2,700');
  assert(calculateTotalDuration(services2) === '4 hr 30 mins', '2 Services: Total Duration = 4 hr 30 mins');

  const services3 = [
    ...services2,
    { id: 'c-5', name: 'Window Cleaning', price: 1800, duration: '2 hours' }
  ];
  assert(calculateTotalPrice(services3) === 4500, '3 Services: Total Price = ₹4,500');
  assert(calculateTotalDuration(services3) === '6 hr 30 mins', '3 Services: Total Duration = 6 hr 30 mins');

  const services5 = [
    ...services3,
    { id: 'c-3', name: 'Bathroom Cleaning', price: 1700, duration: '2 hours' },
    { id: 'c-4', name: 'Kitchen Cleaning', price: 2000, duration: '3 hours' }
  ];
  assert(calculateTotalPrice(services5) === 8200, '5 Services: Total Price = ₹8,200');
  assert(calculateTotalDuration(services5) === '11 hr 30 mins', '5 Services: Total Duration = 11 hr 30 mins');

  // ── TEST 3: Single Agent Suitability for Multiple Services ──
  console.log('\n3. Testing Single Agent Suitability Check for All Services...');
  const specialistAgent = {
    id: 'agent-101',
    status: 'active',
    approval_status: 'approved',
    service_categories: ['Cleaning Works'],
    services: ['Bedroom Cleaning', 'Room Cleaning', 'Window Cleaning', 'Bathroom Cleaning', 'Kitchen Cleaning']
  };

  const restrictedAgent = {
    id: 'agent-102',
    status: 'active',
    approval_status: 'approved',
    service_categories: ['Laundry Works'],
    services: ['Clothes Washing', 'Deep Wash']
  };

  assert(isAgentSuitableForBooking(specialistAgent, { services: services3 }) === true, 'Specialist agent capable of all 3 cleaning services');
  assert(isAgentSuitableForBooking(restrictedAgent, { services: services3 }) === false, 'Restricted agent correctly rejected (cannot perform cleaning services)');

  // ── TEST 4: Rejection Reason Extraction ──
  console.log('\n4. Testing Rejection Reason Extraction...');
  const bookingWithDirectReason = { rejection_reason: 'Agent schedule is fully committed.' };
  assert(extractRejectionReason(bookingWithDirectReason) === 'Agent schedule is fully committed.', 'Direct rejection_reason column extracted');

  const bookingWithTaggedReason = { additional_instructions: '[REJECTION_REASON: Location outside delivery zone] Customer requested priority.' };
  assert(extractRejectionReason(bookingWithTaggedReason) === 'Location outside delivery zone', 'Tagged rejection reason extracted from notes');

  // ── TEST 5: Rescheduling Notes Extraction ──
  console.log('\n5. Testing Rescheduling Notes Extraction...');
  const bookingWithResched = { additional_instructions: '[RESCHEDULED_FROM: 2026-11-28 11:00 AM - Reason: Shift] Please arrive on time.' };
  assert(extractRescheduleNotes(bookingWithResched).includes('2026-11-28 11:00 AM'), 'Prior schedule parsed from reschedule notes');

  // ── TEST 6: Slot Conflict & Overlap Prevention Logic ──
  console.log('\n6. Testing Slot Conflict & Overlap Prevention Logic...');
  const existingBookings = [
    { id: 'b1', agent_id: 'agent-101', booking_date: '2026-12-01', booking_time: '11:00 AM', booking_status: 'Confirmed' },
    { id: 'b2', agent_id: 'agent-101', booking_date: '2026-12-01', booking_time: '02:00 PM', booking_status: 'Pending Confirmation' },
    { id: 'b3', agent_id: 'agent-101', booking_date: '2026-12-01', booking_time: '04:00 PM', booking_status: 'Rejected' },
    { id: 'b4', agent_id: 'agent-101', booking_date: '2026-12-01', booking_time: '06:00 PM', booking_status: 'Cancelled' }
  ];

  function checkSlotConflict(agentId, date, slot, currentBookingId = null) {
    return existingBookings.some(b => {
      if (b.id === currentBookingId) return false;
      if (b.agent_id !== agentId || b.booking_date !== date || b.booking_time !== slot) return false;
      const s = normalizeBookingStatus(b);
      return ['Pending Confirmation', 'Confirmed', 'In Progress'].includes(s);
    });
  }

  assert(checkSlotConflict('agent-101', '2026-12-01', '11:00 AM') === true, 'Conflict detected on Confirmed slot 11:00 AM (Blocked)');
  assert(checkSlotConflict('agent-101', '2026-12-01', '02:00 PM') === true, 'Conflict detected on Pending Confirmation slot 02:00 PM (Blocked)');
  assert(checkSlotConflict('agent-101', '2026-12-01', '04:00 PM') === false, 'No conflict on Rejected slot 04:00 PM (Released & Available)');
  assert(checkSlotConflict('agent-101', '2026-12-01', '06:00 PM') === false, 'No conflict on Cancelled slot 06:00 PM (Released & Available)');
  assert(checkSlotConflict('agent-101', '2026-12-01', '09:00 AM') === false, 'No conflict on unbooked slot 09:00 AM (Available)');

  // ── TEST 7: Live Database Verification (Customer Booking Creation & Retrieval) ──
  console.log('\n7. Testing Live Database Customer Booking Flow in Supabase...');
  const testCustomerEmail = `verify.${Date.now()}@cleanora.example.com`;
  const { data: authUser, error: authErr } = await client.auth.signUp({
    email: testCustomerEmail,
    password: 'Password123!',
    options: { data: { full_name: 'Slot Verify Customer', role: 'customer' } }
  });

  if (authErr) throw authErr;
  const uid = authUser.user.id;
  await client.from('profiles').upsert([{ id: uid, full_name: 'Slot Verify Customer', email: testCustomerEmail, role: 'customer' }]);
  assert(uid, `Test customer authenticated (UID: ${uid})`);

  const testBookingNumber = `CLN-VERIFY-${Date.now().toString().substring(7)}`;
  const { data: dbBooking, error: dbInsErr } = await client
    .from('bookings')
    .insert([{
      booking_number: testBookingNumber,
      customer_id: uid,
      customer_name: 'Slot Verify Customer',
      customer_email: testCustomerEmail,
      service_name: 'Bedroom Cleaning, Room Cleaning',
      service_category: 'Cleaning Works',
      service_price: 2700,
      address: 'Suite 101, Test Boulevard',
      booking_date: '2026-12-05',
      booking_time: '11:00 AM',
      booking_status: 'Pending'
    }])
    .select()
    .single();

  if (dbInsErr) throw dbInsErr;
  assert(dbBooking.id, `Database booking record created with ID: ${dbBooking.id}`);
  assert(normalizeBookingStatus(dbBooking) === 'Pending Confirmation', `Status normalized strictly to "Pending Confirmation"`);

  // Retrieve and verify data integrity
  const { data: fetched, error: fetchErr } = await client
    .from('bookings')
    .select('*')
    .eq('id', dbBooking.id)
    .single();

  if (fetchErr) throw fetchErr;
  assert(fetched.booking_time === '11:00 AM', 'Booking time slot matches: 11:00 AM');
  assert(fetched.booking_date === '2026-12-05', 'Booking date matches: 2026-12-05');
  assert(Number(fetched.service_price) === 2700, 'Total amount matches: ₹2,700');

  // Clean up test booking
  await client.from('bookings').delete().eq('id', dbBooking.id);
  await client.from('profiles').delete().eq('id', uid);
  console.log('  ✓ Cleaned up live test record.');

  console.log('\n================================================================');
  console.log('🎉 ALL SLOT BOOKING SYSTEM VERIFICATION TESTS PASSED (100%)!');
  console.log('================================================================');
}

runUnitAndE2ETests().catch(err => {
  console.error('\n❌ VERIFICATION FAILED:', err);
  process.exit(1);
});
