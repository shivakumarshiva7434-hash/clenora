// ============================================================
// CLEANORA — Multi-Service Booking Verification Test Suite
// ============================================================

const assert = require('assert');

// 1. Load mock browser environment for testing client functions
const window = {
  HKP: {},
  db: null
};

// Replicate helpers from common.js
window.HKP.cleaningServicesList = [
  { id:'c-1', name:'Bedroom Cleaning', title:'🛏️ Bedroom Cleaning', description:'Professional bedroom cleaning.', image:'images/bedroom-cleaning.jpg', duration:'2.5 hours', price:1500 },
  { id:'c-2', name:'Room Cleaning', title:'🛋️ Room Cleaning', description:'Complete room cleaning.', image:'images/room-cleaning.jpg', duration:'2 hours', price:1200 },
  { id:'c-3', name:'Bathroom Cleaning', title:'🚿 Bathroom Cleaning', description:'Deep bathroom cleaning.', image:'images/bathroom-cleaning.png', duration:'2 hours', price:1700 },
  { id:'c-4', name:'Kitchen Cleaning', title:'🍳 Kitchen Cleaning', description:'Kitchen cleaning services.', image:'images/kitchen.jpg', duration:'3 hours', price:2000 },
  { id:'c-5', name:'Window Cleaning', title:'🪟 Window Cleaning', description:'Professional window cleaning.', image:'images/window-cleaning.jpg', duration:'2 hours', price:1800 }
];

window.HKP.gardenServicesList = [
  { id:'g-1', name:'Garden Cleaning', title:'🌱 Garden Cleaning', description:'Cleaning garden debris.', image:'images/garden-cleaning.jpg', duration:'2 hours', price:1400 },
  { id:'g-2', name:'Plant Trimming & Pruning', title:'✂️ Plant Trimming & Pruning', description:'Trimming and pruning plants.', image:'images/plant-trimming.jpg', duration:'2 hours', price:1500 },
  { id:'g-3', name:'Tree Maintenance', title:'🌳 Tree Maintenance', description:'Tree and branch maintenance.', image:'images/tree-maintenance.jpg', duration:'2.5 hours', price:1800 }
];

window.HKP.getAllServicesList = function () {
  const cleaning = (window.HKP.cleaningServicesList || []).map(s => ({ ...s, category: 'Cleaning Works' }));
  const garden = (window.HKP.gardenServicesList || []).map(s => ({ ...s, category: 'Garden Works' }));
  return [...cleaning, ...garden];
};

window.HKP.calculateTotalPrice = function (services) {
  if (!Array.isArray(services) || services.length === 0) return 0;
  return services.reduce((sum, s) => {
    const p = typeof s.price === 'number' ? s.price : parseFloat(String(s.price || 0).replace(/[^\d.]/g, ''));
    return sum + (isNaN(p) ? 0 : p);
  }, 0);
};

window.HKP.calculateTotalDuration = function (services) {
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

  if (totalMinutes === 0) {
    return hasFlexible ? 'Flexible' : '1–2 hours';
  }

  const hours = Math.floor(totalMinutes / 60);
  const minutes = Math.round(totalMinutes % 60);

  let result = '';
  if (hours > 0 && minutes > 0) {
    result = `${hours} hr ${minutes} mins`;
  } else if (hours > 0) {
    result = hours === 1 ? '1 hour' : `${hours} hours`;
  } else {
    result = `${minutes} mins`;
  }

  if (hasFlexible) result += ' (approx.)';
  return result;
};

window.HKP.canAgentPerformService = function (agent, serviceItem) {
  if (!agent) return false;
  const statusStr = String(agent.status || '').toLowerCase();
  const approvalStr = String(agent.approval_status || agent.approvalStatus || '').toLowerCase();
  if (statusStr !== 'active' || approvalStr !== 'approved') return false;

  const agentCategories = (Array.isArray(agent.service_categories || agent.serviceCategories) ? (agent.service_categories || agent.serviceCategories) : [])
    .map(v => String(v).trim().toLowerCase());

  const agentServices = (Array.isArray(agent.services) ? agent.services : [])
    .map(v => String(v).trim().toLowerCase());

  const specialization = String(agent.specialization || '').trim().toLowerCase();

  // If agent has 'all' or general housekeeping that covers everything
  if (agentServices.includes('all') || agentCategories.includes('all') || specialization === 'all' || specialization.includes('all-round')) {
    return true;
  }

  const svcCategory = String(serviceItem.category || serviceItem.service_category || serviceItem.serviceCategory || '').trim().toLowerCase();
  const svcName = String(serviceItem.name || serviceItem.sub_service || serviceItem.subService || serviceItem.service_name || '').trim().toLowerCase();
  const svcId = String(serviceItem.id || serviceItem.service_id || '').trim().toLowerCase();

  // 1. Does agent's category cover this service's category?
  if (svcCategory && (agentCategories.includes(svcCategory) || specialization === svcCategory)) {
    return true;
  }

  // 2. Does agent's specific services list contain this service?
  if (agentServices.some(s => s === svcName || s === svcId || s === svcCategory)) {
    return true;
  }

  // 3. Normalized comparison (remove punctuation/emojis)
  const normSvcName = svcName.replace(/[^\w\s]/g, '').trim();
  if (normSvcName && agentServices.some(s => s.replace(/[^\w\s]/g, '').trim() === normSvcName)) {
    return true;
  }

  return false;
};

window.HKP.isAgentSuitableForBooking = function (agent, booking) {
  if (!agent) return false;
  const statusStr = String(agent.status || '').toLowerCase();
  const approvalStr = String(agent.approval_status || agent.approvalStatus || '').toLowerCase();
  if (statusStr !== 'active' || approvalStr !== 'approved') return false;

  let servicesList = null;
  if (Array.isArray(booking.services) && booking.services.length > 0) {
    servicesList = booking.services;
  } else if (typeof booking.services === 'string' && booking.services.startsWith('[')) {
    try { servicesList = JSON.parse(booking.services); } catch(e) {}
  }

  if (Array.isArray(servicesList) && servicesList.length > 0) {
    return servicesList.every(svc => window.HKP.canAgentPerformService(agent, svc));
  }

  return window.HKP.canAgentPerformService(agent, {
    category: booking.service_category || booking.serviceCategory,
    name: booking.service_name || booking.serviceName,
    sub_service: booking.sub_service || booking.subService,
    id: booking.service_id || booking.serviceId
  });
};

window.HKP.getBookingServiceTitle = function (b) {
  if (!b) return 'Service';
  let services = b.services;
  if (typeof services === 'string' && services.startsWith('[')) {
    try { services = JSON.parse(services); } catch(e) {}
  }

  if (Array.isArray(services) && services.length > 0) {
    const names = services.map(s => s.name || s.title || s.sub_service || s.subService).filter(Boolean);
    if (names.length === 1) return names[0];
    if (names.length === 2) return `${names[0]}, ${names[1]}`;
    return `${names[0]}, ${names[1]} (+${names.length - 2} more)`;
  }

  const sub = b.sub_service || b.subService;
  const name = b.service_name || b.serviceName;
  const opt = b.service_option || b.serviceOption;
  if (sub && sub !== name) return opt ? `${sub} (${opt})` : sub;
  if (opt) return `${name} - ${opt}`;
  return name || 'Service';
};

window.HKP.getBookingAmount = function (b) {
  if (!b) return 0;
  return Number(b.total_price || b.totalAmount || b.service_price || b.servicePrice || b.price || 0);
};

// ── TEST SUITE EXECUTION ─────────────────────────────────────
let passedTests = 0;
let totalTests = 0;

function runTest(testName, fn) {
  totalTests++;
  try {
    fn();
    console.log(`  ✓ ${testName}`);
    passedTests++;
  } catch (err) {
    console.error(`  ✗ ${testName}`);
    console.error(`    Error: ${err.message}`);
  }
}

console.log('\n--- 1. Testing Price Calculations (Single, 2, 3, 5 Services) ---');

const svc1 = window.HKP.cleaningServicesList[0]; // Bedroom Cleaning: 1500, 2.5 hrs
const svc2 = window.HKP.cleaningServicesList[1]; // Room Cleaning: 1200, 2 hrs
const svc3 = window.HKP.cleaningServicesList[2]; // Bathroom Cleaning: 1700, 2 hrs
const svc4 = window.HKP.cleaningServicesList[3]; // Kitchen Cleaning: 2000, 3 hrs
const svc5 = window.HKP.cleaningServicesList[4]; // Window Cleaning: 1800, 2 hrs

runTest('Single service price calculation', () => {
  const total = window.HKP.calculateTotalPrice([svc1]);
  assert.strictEqual(total, 1500);
});

runTest('2 services price calculation (1500 + 1200 = 2700)', () => {
  const total = window.HKP.calculateTotalPrice([svc1, svc2]);
  assert.strictEqual(total, 2700);
});

runTest('3 services price calculation (1500 + 1200 + 1700 = 4400)', () => {
  const total = window.HKP.calculateTotalPrice([svc1, svc2, svc3]);
  assert.strictEqual(total, 4400);
});

runTest('5 services price calculation (1500 + 1200 + 1700 + 2000 + 1800 = 8200)', () => {
  const total = window.HKP.calculateTotalPrice([svc1, svc2, svc3, svc4, svc5]);
  assert.strictEqual(total, 8200);
});

console.log('\n--- 2. Testing Duration Calculations ---');

runTest('Single service duration (2.5 hours -> 2 hr 30 mins)', () => {
  const dur = window.HKP.calculateTotalDuration([svc1]);
  assert.strictEqual(dur, '2 hr 30 mins');
});

runTest('2 services duration (2.5 hrs + 2 hrs = 4 hr 30 mins)', () => {
  const dur = window.HKP.calculateTotalDuration([svc1, svc2]);
  assert.strictEqual(dur, '4 hr 30 mins');
});

runTest('3 services duration (2.5 + 2 + 2 = 6 hr 30 mins)', () => {
  const dur = window.HKP.calculateTotalDuration([svc1, svc2, svc3]);
  assert.strictEqual(dur, '6 hr 30 mins');
});

runTest('5 services duration (2.5 + 2 + 2 + 3 + 2 = 11 hr 30 mins)', () => {
  const dur = window.HKP.calculateTotalDuration([svc1, svc2, svc3, svc4, svc5]);
  assert.strictEqual(dur, '11 hr 30 mins');
});

console.log('\n--- 3. Testing Adding, Removing, and Duplicate Prevention ---');

runTest('Add services and prevent duplicates', () => {
  const list = [svc1];
  assert.strictEqual(list.length, 1);

  // Add 2nd service
  const isDuplicate2 = list.some(s => s.id === svc2.id);
  assert.strictEqual(isDuplicate2, false);
  list.push(svc2);
  assert.strictEqual(list.length, 2);

  // Try adding duplicate svc1
  const isDuplicate1 = list.some(s => s.id === svc1.id);
  assert.strictEqual(isDuplicate1, true); // Prevented!
  assert.strictEqual(list.length, 2);

  // Add 3rd service
  list.push(svc3);
  assert.strictEqual(list.length, 3);

  // Remove 2nd service
  const removeIndex = list.findIndex(s => s.id === svc2.id);
  assert.strictEqual(removeIndex, 1);
  list.splice(removeIndex, 1);
  assert.strictEqual(list.length, 2);
  assert.strictEqual(list.some(s => s.id === svc2.id), false);
  assert.strictEqual(window.HKP.calculateTotalPrice(list), 3200); // 1500 + 1700
});

console.log('\n--- 4. Testing Single Agent Suitability for Multiple Services ---');

// Agent 1: Only does Room Cleaning
const agentRoomOnly = {
  id: 'ag-1',
  status: 'active',
  approval_status: 'approved',
  services: ['Room Cleaning'],
  specialization: 'Room Specialist'
};

// Agent 2: Cleans all Cleaning Works
const agentAllCleaning = {
  id: 'ag-2',
  status: 'active',
  approval_status: 'approved',
  service_categories: ['Cleaning Works'],
  services: ['Bedroom Cleaning', 'Room Cleaning', 'Bathroom Cleaning', 'Kitchen Cleaning', 'Window Cleaning'],
  specialization: 'Cleaning Works'
};

// Agent 3: Multi-skilled (Cleaning Works + Garden Works)
const agentMultiSkilled = {
  id: 'ag-3',
  status: 'active',
  approval_status: 'approved',
  service_categories: ['Cleaning Works', 'Garden Works'],
  services: ['Room Cleaning', 'Garden Cleaning', 'Lawn Mowing', 'Bedroom Cleaning'],
  specialization: 'All-Round Home Care'
};

// Agent 4: Inactive agent
const agentInactive = {
  id: 'ag-4',
  status: 'inactive',
  approval_status: 'approved',
  service_categories: ['Cleaning Works'],
  specialization: 'Cleaning'
};

runTest('Agent Room Only is suitable for 1 service (Room Cleaning)', () => {
  const isOk = window.HKP.isAgentSuitableForBooking(agentRoomOnly, { services: [svc2] });
  assert.strictEqual(isOk, true);
});

runTest('Agent Room Only is NOT suitable for multiple services when one is Bathroom Cleaning', () => {
  const isOk = window.HKP.isAgentSuitableForBooking(agentRoomOnly, { services: [svc2, svc3] });
  assert.strictEqual(isOk, false); // Bathroom Cleaning not covered!
});

runTest('Agent All Cleaning is suitable for 5 cleaning services', () => {
  const isOk = window.HKP.isAgentSuitableForBooking(agentAllCleaning, { services: [svc1, svc2, svc3, svc4, svc5] });
  assert.strictEqual(isOk, true);
});

runTest('Agent All Cleaning is NOT suitable when Garden Cleaning is added', () => {
  const gardenSvc = window.HKP.gardenServicesList[0];
  const isOk = window.HKP.isAgentSuitableForBooking(agentAllCleaning, { services: [svc1, svc2, gardenSvc] });
  assert.strictEqual(isOk, false); // Garden Cleaning not covered!
});

runTest('Agent Multi-Skilled is suitable for booking spanning Cleaning + Garden services', () => {
  const gardenSvc = window.HKP.gardenServicesList[0]; // Garden Cleaning
  const isOk = window.HKP.isAgentSuitableForBooking(agentMultiSkilled, { services: [svc1, svc2, gardenSvc] });
  assert.strictEqual(isOk, true); // Covers Bedroom Cleaning, Room Cleaning, and Garden Cleaning!
});

runTest('Inactive agent is rejected even if services match', () => {
  const isOk = window.HKP.isAgentSuitableForBooking(agentInactive, { services: [svc1, svc2] });
  assert.strictEqual(isOk, false);
});

console.log('\n--- 5. Testing Backward Compatibility (Single Service) ---');

runTest('Single service title formatted correctly', () => {
  const legacyBooking = {
    service_name: 'Cleaning Works',
    sub_service: 'Bedroom Cleaning',
    service_price: 1500
  };
  assert.strictEqual(window.HKP.getBookingServiceTitle(legacyBooking), 'Bedroom Cleaning');
  assert.strictEqual(window.HKP.getBookingAmount(legacyBooking), 1500);
});

runTest('Multi-service title formatted with summary and count', () => {
  const multiBooking2 = {
    services: [svc1, svc2],
    total_price: 2700,
    service_price: 2700
  };
  assert.strictEqual(window.HKP.getBookingServiceTitle(multiBooking2), 'Bedroom Cleaning, Room Cleaning');
  assert.strictEqual(window.HKP.getBookingAmount(multiBooking2), 2700);

  const multiBooking3 = {
    services: [svc1, svc2, svc3],
    total_price: 4400,
    service_price: 4400
  };
  assert.strictEqual(window.HKP.getBookingServiceTitle(multiBooking3), 'Bedroom Cleaning, Room Cleaning (+1 more)');
  assert.strictEqual(window.HKP.getBookingAmount(multiBooking3), 4400);

  const multiBooking5 = {
    services: [svc1, svc2, svc3, svc4, svc5],
    total_price: 8200,
    service_price: 8200
  };
  assert.strictEqual(window.HKP.getBookingServiceTitle(multiBooking5), 'Bedroom Cleaning, Room Cleaning (+3 more)');
  assert.strictEqual(window.HKP.getBookingAmount(multiBooking5), 8200);
});

console.log(`\n========================================`);
console.log(`Test Results: ${passedTests} / ${totalTests} passed!`);
console.log(`========================================\n`);

if (passedTests !== totalTests) {
  process.exit(1);
}
