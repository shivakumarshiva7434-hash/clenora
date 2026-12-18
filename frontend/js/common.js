// ============================================================
// CLEANORA — Common Utilities (Supabase)
// Replaces Firebase-based common.js
// ============================================================

window.HKP = window.HKP || {};

// ── Toast notification ────────────────────────────────────
window.HKP.showToast = function (message, type = 'info') {
  let toastContainer = document.getElementById('toast-container');
  if (!toastContainer) {
    toastContainer = document.createElement('div');
    toastContainer.id = 'toast-container';
    toastContainer.className = 'toast-container';
    document.body.appendChild(toastContainer);
  }
  const toast = document.createElement('div');
  toast.className = 'toast ' + type;
  toast.textContent = message;
  toastContainer.appendChild(toast);
  setTimeout(() => toast.remove(), 2600);
};

window.HKP.formatCurrency = function () { return ''; };

// ── User session management ───────────────────────────────
window.HKP.setUser = function (user) {
  localStorage.setItem('hkp_user', JSON.stringify(user));
};
window.HKP.getUser = function () {
  return JSON.parse(localStorage.getItem('hkp_user') || 'null');
};

// ── Realtime Channel Registry (unsubscribe on logout/unload) ──
window.HKP._realtimeChannels = window.HKP._realtimeChannels || [];
window.HKP.registerRealtimeChannel = function (channel) {
  if (!channel) return channel;
  window.HKP._realtimeChannels.push(channel);
  return channel;
};
window.HKP.cleanupRealtimeChannels = function () {
  if (!window.db || !Array.isArray(window.HKP._realtimeChannels)) return;
  while (window.HKP._realtimeChannels.length > 0) {
    const ch = window.HKP._realtimeChannels.pop();
    try { window.db.removeChannel(ch); } catch (e) {}
  }
};
if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', () => window.HKP.cleanupRealtimeChannels());
}

// ── Logout ────────────────────────────────────────────────
window.HKP.logout = async function () {
  window.HKP.cleanupRealtimeChannels();
  localStorage.removeItem('hkp_user');
  if (window.db) {
    try { await window.db.auth.signOut(); } catch (e) { console.warn('Supabase sign-out error:', e); }
  }
  const loginUrl = window.HKP.isCustomerSubpath()
    ? '../auth.html?mode=login'
    : 'auth.html?mode=login';
  window.location.href = loginUrl;
};

// ── Path helpers ──────────────────────────────────────────
window.HKP.isCustomerSubpath = function () {
  return window.location.pathname.includes('/customer/')
    || window.location.pathname.includes('/agent/')
    || window.location.pathname.includes('/admin/');
};

// ── Supabase auth helpers ─────────────────────────────────
window.HKP.getAuthUserWhenReady = async function () {
  if (!window.db) return null;
  const { data } = await window.db.auth.getSession();
  return data?.session?.user || null;
};

window.HKP.getCurrentSupabaseUser = async function () {
  if (!window.db) return null;
  const { data } = await window.db.auth.getUser();
  return data?.user || null;
};

// ── Schema-safe booking write helpers ─────────────────────
// Core columns present in the base `bookings` table (supabase/schema.sql)
window.HKP.BOOKINGS_BASE_COLUMNS = new Set([
  'id', 'booking_number', 'customer_id', 'agent_id',
  'service_name', 'service_category', 'sub_service', 'service_option', 'service_id', 'service_price',
  'customer_name', 'customer_email', 'customer_phone',
  'address', 'city', 'booking_date', 'booking_time', 'additional_instructions',
  'event_type', 'is_home_shifting', 'moving_from', 'moving_to', 'move_date',
  'booking_status', 'payment_status',
  'agent_name', 'agent_email', 'agent_phone', 'agent_photo', 'agent_specialization',
  'agent_rating', 'agent_experience', 'agent_verified',
  'eligible_agent_ids', 'rejected_by_agent_id',
  'rating', 'review', 'created_at', 'updated_at'
]);

window.HKP._missingBookingColumns = new Set();

window.HKP.filterBookingPayload = function (payload, strictBaseOnly = false) {
  const clean = {};
  Object.entries(payload || {}).forEach(([k, v]) => {
    if (v === undefined) return;
    if (strictBaseOnly && !window.HKP.BOOKINGS_BASE_COLUMNS.has(k)) return;
    if (window.HKP._missingBookingColumns.has(k)) return;
    clean[k] = v;
  });
  return clean;
};

window.HKP.insertBookingSafe = async function (bookingPayload) {
  if (!window.db) throw new Error('Supabase not configured');
  let payload = window.HKP.filterBookingPayload(bookingPayload, false);

  for (let attempt = 0; attempt < 12; attempt++) {
    const { data, error } = await window.db.from('bookings').insert([payload]).select().single();
    if (!error) return data;

    const msg = error.message || '';
    const match = msg.match(/Could not find the '([^']+)' column of 'bookings'/i) || msg.match(/column "?([a-zA-Z0-9_]+)"? of relation "bookings" does not exist/i);
    if (match && match[1] && Object.prototype.hasOwnProperty.call(payload, match[1])) {
      window.HKP._missingBookingColumns.add(match[1]);
      delete payload[match[1]];
      continue;
    }
    throw error;
  }
  throw new Error('Unable to insert booking after schema alignment.');
};

window.HKP.updateBookingSafe = async function (bookingId, updatePayload, extraFilterFn = null) {
  if (!window.db) throw new Error('Supabase not configured');
  let payload = window.HKP.filterBookingPayload(updatePayload, false);

  for (let attempt = 0; attempt < 12; attempt++) {
    let query = window.db.from('bookings').update(payload).eq('id', bookingId);
    if (typeof extraFilterFn === 'function') query = extraFilterFn(query);
    const { data, error } = await query;
    if (!error) return { data, error: null };

    const msg = error.message || '';
    const match = msg.match(/Could not find the '([^']+)' column of 'bookings'/i) || msg.match(/column "?([a-zA-Z0-9_]+)"? of relation "bookings" does not exist/i);
    if (match && match[1] && Object.prototype.hasOwnProperty.call(payload, match[1])) {
      window.HKP._missingBookingColumns.add(match[1]);
      delete payload[match[1]];
      continue;
    }
    return { data: null, error };
  }
  return { data: null, error: new Error('Unable to update booking after schema alignment.') };
};

window.HKP.hydrateBookingServices = async function (bookingsOrBooking) {
  if (!window.db || !bookingsOrBooking) return bookingsOrBooking;
  const isArr = Array.isArray(bookingsOrBooking);
  const list = isArr ? bookingsOrBooking : [bookingsOrBooking];
  if (!list.length) return bookingsOrBooking;

  const needHydration = list.filter(b => b && b.id && !(Array.isArray(b.services) && b.services.length > 0));
  if (!needHydration.length) return bookingsOrBooking;

  try {
    const ids = needHydration.map(b => b.id);
    const { data: rows, error } = await window.db
      .from('booking_services')
      .select('*')
      .in('booking_id', ids);

    if (!error && Array.isArray(rows) && rows.length > 0) {
      const grouped = new Map();
      rows.forEach(r => {
        if (!grouped.has(r.booking_id)) grouped.set(r.booking_id, []);
        grouped.get(r.booking_id).push({
          id: r.service_id,
          name: r.service_name,
          title: r.service_name,
          category: r.service_category,
          sub_service: r.sub_service,
          service_option: r.service_option,
          price: Number(r.service_price || 0),
          duration: r.duration || ''
        });
      });
      list.forEach(b => {
        if (b && b.id && grouped.has(b.id) && !(Array.isArray(b.services) && b.services.length > 0)) {
          b.services = grouped.get(b.id);
        }
      });
    }
  } catch (e) {
    console.warn('[Cleanora] Could not hydrate booking_services:', e.message);
  }
  return bookingsOrBooking;
};

// ── Booking save (Supabase) ───────────────────────────────
window.HKP.saveBooking = async function (bookingData) {
  return window.HKP.insertBookingSafe(bookingData);
};

// ── Generate booking number ───────────────────────────────
window.HKP.generateBookingNumber = function () {
  const now = new Date();
  const year = now.getFullYear();
  const rand = Math.floor(Math.random() * 900000) + 100000;
  return `CLN-${year}-${rand}`;
};

// ── Create customer notification ──────────────────────────
window.HKP.createCustomerNotification = async function (userId, title, message, bookingId, type = 'booking') {
  if (!userId || !window.db) throw new Error('Cannot create a notification without a recipient and Supabase.');
  const { error } = await window.db.from('notifications').insert([{
    recipient_id: userId,
    booking_id: bookingId || null,
    title,
    message,
    type,
    recipient_role: 'customer',
    is_read: false
  }]);
  if (error) throw error;
};

// ── Unified Service Catalog & Multi-Category Helpers ────────
window.HKP.CATEGORY_META = [
  { key: 'Cleaning Works',        aliases: ['cleaning works', 'cleaning'],              page: 'cleaning-services.html',              icon: 'fa-broom',        desc: 'Bedroom, room, bathroom, kitchen & window cleaning' },
  { key: 'Laundry Services',      aliases: ['laundry services', 'laundry works', 'laundry'], page: 'laundry-services.html',        icon: 'fa-shirt',        desc: 'Clothes washing, washing & ironing, dry cleaning' },
  { key: 'Gardening Services',    aliases: ['gardening services', 'garden works', 'garden'], page: 'garden-services.html',         icon: 'fa-leaf',         desc: 'Garden cleaning, pruning, lawn mowing & plant care' },
  { key: 'Housekeeping Services', aliases: ['housekeeping services', 'housekeeping works', 'housekeeping', 'post-event housekeeping'], page: 'post-event-housekeeping-services.html', icon: 'fa-sparkles', desc: 'Party, wedding, office & full home space reset' },
  { key: 'Home Shifting Services',aliases: ['home shifting services', 'home shifting & moving', 'home shifting', 'moving'], page: 'home-shifting-services.html', icon: 'fa-truck-moving', desc: 'Packing, furniture shifting, loading & transport' }
];

window.HKP.normalizeCategoryName = function (raw) {
  const k = String(raw || '').trim().toLowerCase();
  const found = (window.HKP.CATEGORY_META || []).find(c => c.key.toLowerCase() === k || c.aliases.includes(k));
  return found ? found.key : (raw || 'Cleaning Works');
};

window.HKP.getAllServicesList = function () {
  const cleaning = (window.HKP.cleaningServicesList || []).map(s => ({ ...s, category: 'Cleaning Works' }));
  const garden = (window.HKP.gardenServicesList || []).map(s => ({ ...s, category: 'Gardening Services' }));
  const laundry = (window.HKP.laundryServicesList || []).map(s => ({ ...s, category: 'Laundry Services' }));
  const housekeeping = (window.HKP.postEventHousekeepingServicesList || []).map(s => ({ ...s, category: 'Housekeeping Services' }));
  const shifting = (window.HKP.homeShiftingServicesList || []).map(s => ({ ...s, category: 'Home Shifting Services' }));
  return [...cleaning, ...laundry, ...garden, ...housekeeping, ...shifting];
};

// Resolve authoritative prices & durations from Supabase services table (when present) + catalog
window.HKP.resolveTrustedServices = async function (selectedServices) {
  const catalog = window.HKP.getAllServicesList();
  let dbCatalogMap = new Map();
  if (window.db) {
    try {
      const { data, error } = await window.db.from('services').select('id, name, category, price, duration, status');
      if (!error && Array.isArray(data)) {
        data.forEach(row => {
          if (row.id) dbCatalogMap.set(String(row.id).toLowerCase(), row);
          if (row.name) dbCatalogMap.set(String(row.name).trim().toLowerCase(), row);
        });
      }
    } catch (e) {}
  }

  const resolved = (Array.isArray(selectedServices) ? selectedServices : []).map(item => {
    const idKey = String(item.id || item.service_id || '').toLowerCase();
    const nameKey = String(item.name || item.service_name || item.title || '').trim().toLowerCase();
    const dbMatch = dbCatalogMap.get(idKey) || dbCatalogMap.get(nameKey);
    const catMatch = catalog.find(c => c.id.toLowerCase() === idKey || c.name.toLowerCase() === nameKey);
    const source = dbMatch || catMatch;

    const trustedPrice = source && Number(source.price) > 0 ? Number(source.price) : Number(item.price || 0);
    const trustedDuration = (source && source.duration) || item.duration || '1–2 hours';
    const category = window.HKP.normalizeCategoryName(
      (source && source.category) || item.category || item.service_category || 'Cleaning Works'
    );
    const name = (source && source.name) || item.name || item.service_name || item.title || 'Service';

    return {
      id: (source && source.id) || item.id || ('svc-' + Math.random().toString(36).slice(2, 7)),
      category,
      service_name: name,
      name,
      title: (catMatch && catMatch.title) || item.title || name,
      price: trustedPrice,
      duration: trustedDuration,
      image: (catMatch && catMatch.image) || item.image || 'images/room-cleaning.jpg',
      description: (catMatch && catMatch.description) || item.description || '',
      service_option: item.service_option || item.serviceOption || '',
      hasEventType: !!(catMatch?.hasEventType || item.hasEventType)
    };
  });

  const totalPrice = window.HKP.calculateTotalPrice(resolved);
  const totalDuration = window.HKP.calculateTotalDuration(resolved);
  const categories = [...new Set(resolved.map(s => s.category).filter(Boolean))];
  return { services: resolved, totalPrice, totalDuration, categories };
};

window.HKP.resolveDisplayName = function (profileOrUser, authUser) {
  const clean = (v) => (v && String(v).trim()) || '';
  return clean(profileOrUser?.full_name)
    || clean(profileOrUser?.name)
    || clean(authUser?.user_metadata?.full_name)
    || clean(authUser?.user_metadata?.name)
    || (clean(profileOrUser?.email).includes('@') ? clean(profileOrUser.email).split('@')[0] : '')
    || (clean(authUser?.email).includes('@') ? clean(authUser.email).split('@')[0] : '')
    || 'User';
};

// Sync Admin-managed Supabase `services` catalog into in-memory lists for customer pages
window.HKP.syncCatalogFromSupabase = async function () {
  if (!window.db) return false;
  try {
    const { data, error } = await window.db.from('services').select('*').order('created_at', { ascending: true });
    if (error || !Array.isArray(data) || !data.length) return false;

    const buckets = {
      'Cleaning Works': window.HKP.cleaningServicesList || [],
      'Gardening Services': window.HKP.gardenServicesList || [],
      'Laundry Services': window.HKP.laundryServicesList || [],
      'Housekeeping Services': window.HKP.postEventHousekeepingServicesList || [],
      'Home Shifting Services': window.HKP.homeShiftingServicesList || []
    };

    data.forEach(row => {
      const cat = window.HKP.normalizeCategoryName(row.category);
      const list = buckets[cat];
      if (!list) return;
      const idx = list.findIndex(s => s.id === row.id || s.name.toLowerCase() === String(row.name || '').toLowerCase());
      if (row.status === 'inactive') {
        if (idx !== -1) list.splice(idx, 1);
        return;
      }
      const mapped = {
        id: row.id,
        name: row.name,
        title: (idx !== -1 && list[idx].title) ? list[idx].title : row.name,
        description: row.description || (idx !== -1 ? list[idx].description : ''),
        image: row.image || (idx !== -1 ? list[idx].image : 'images/room-cleaning.jpg'),
        duration: row.duration || (idx !== -1 ? list[idx].duration : '2 hours'),
        price: Number(row.price || (idx !== -1 ? list[idx].price : 0)),
        hasEventType: cat === 'Housekeeping Services'
      };
      if (idx !== -1) list[idx] = { ...list[idx], ...mapped };
      else list.push(mapped);
    });
    return true;
  } catch (e) {
    return false;
  }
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

window.HKP.calculateTotalPrice = function (services) {
  if (!Array.isArray(services) || services.length === 0) return 0;
  return services.reduce((sum, s) => {
    const p = typeof s.price === 'number' ? s.price : parseFloat(String(s.price || 0).replace(/[^\d.]/g, ''));
    return sum + (isNaN(p) ? 0 : p);
  }, 0);
};

// ── Check if an agent is capable of performing a single service ──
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

  const svcCategoryRaw = String(serviceItem.category || serviceItem.service_category || serviceItem.serviceCategory || '').trim().toLowerCase();
  const svcCategory = window.HKP.normalizeCategoryName ? window.HKP.normalizeCategoryName(svcCategoryRaw).toLowerCase() : svcCategoryRaw;
  const svcName = String(serviceItem.name || serviceItem.sub_service || serviceItem.subService || serviceItem.service_name || '').trim().toLowerCase();
  const svcId = String(serviceItem.id || serviceItem.service_id || '').trim().toLowerCase();

  const normalizedAgentCats = agentCategories.map(c => window.HKP.normalizeCategoryName ? window.HKP.normalizeCategoryName(c).toLowerCase() : c);

  // 1. Does agent's category cover this service's category?
  if (svcCategory && (agentCategories.includes(svcCategoryRaw) || normalizedAgentCats.includes(svcCategory) || specialization === svcCategory || specialization === svcCategoryRaw)) {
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

// ── Check if an agent is suitable for booking (ALL services must match) ──
window.HKP.isAgentSuitableForBooking = function (agent, booking) {
  if (!agent) return false;
  const statusStr = String(agent.status || '').toLowerCase();
  const approvalStr = String(agent.approval_status || agent.approvalStatus || '').toLowerCase();
  if (statusStr !== 'active' || approvalStr !== 'approved') return false;

  // Handle multiple services if present
  let servicesList = null;
  if (Array.isArray(booking.services) && booking.services.length > 0) {
    servicesList = booking.services;
  } else if (typeof booking.services === 'string' && booking.services.startsWith('[')) {
    try { servicesList = JSON.parse(booking.services); } catch(e) {}
  }

  if (Array.isArray(servicesList) && servicesList.length > 0) {
    // Agent must be capable of performing ALL selected services
    return servicesList.every(svc => window.HKP.canAgentPerformService(agent, svc));
  }

  // Fallback for single service booking
  return window.HKP.canAgentPerformService(agent, {
    category: booking.service_category || booking.serviceCategory,
    name: booking.service_name || booking.serviceName,
    sub_service: booking.sub_service || booking.subService,
    id: booking.service_id || booking.serviceId
  });
};

// ── Time & Day Normalization Helpers ───────────────────────
window.HKP.normalizeDayShort = function (dayStr) {
  return String(dayStr || '').trim().toLowerCase().slice(0, 3);
};

window.HKP.timeToMinutes = function (val) {
  if (!val) return NaN;
  const s = String(val).trim().toUpperCase();
  const m12 = s.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/);
  if (m12) {
    let h = parseInt(m12[1], 10);
    const min = parseInt(m12[2], 10);
    if (m12[3] === 'PM' && h < 12) h += 12;
    if (m12[3] === 'AM' && h === 12) h = 0;
    return h * 60 + min;
  }
  const m24 = s.match(/^(\d{1,2}):(\d{2})/);
  if (m24) return parseInt(m24[1], 10) * 60 + parseInt(m24[2], 10);
  return NaN;
};

window.HKP.normalizeTimeSlotLabel = function (val) {
  if (!val) return '';
  const mins = window.HKP.timeToMinutes(val);
  if (isNaN(mins)) return String(val).trim();
  const h24 = Math.floor(mins / 60) % 24;
  const min = mins % 60;
  const ap = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${String(h12).padStart(2, '0')}:${String(min).padStart(2, '0')} ${ap}`;
};

// ── Check agent availability on a specific date and time slot ──
window.HKP.isAgentAvailableOnDateTime = async function (agent, dateStr, timeStr, checkDbConflict = true) {
  if (!agent) return false;

  // Merge agent_availability shape if attached
  const avail = typeof agent.availability === 'string'
    ? (() => { try { return JSON.parse(agent.availability); } catch (e) { return {}; } })()
    : (agent.availability || {});

  // 1. Check Working Days (supports "Monday"-"Sunday" AND "Mon"-"Sun"; parse YYYY-MM-DD in local calendar)
  if (dateStr && Array.isArray(avail.workingDays) && avail.workingDays.length > 0) {
    const isoParts = String(dateStr).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    const d = isoParts ? new Date(Number(isoParts[1]), Number(isoParts[2]) - 1, Number(isoParts[3])) : new Date(dateStr);
    if (!isNaN(d.getTime())) {
      const dayShorts = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
      const targetShort = dayShorts[d.getDay()];
      const workingShorts = avail.workingDays.map(x => window.HKP.normalizeDayShort(x));
      if (!workingShorts.includes(targetShort)) {
        return false;
      }
    }
  }

  // 2. Check Working Hours & Saved Time Slots when timeStr is specified
  if (timeStr) {
    const targetMins = window.HKP.timeToMinutes(timeStr);
    // Check working hours window (startTime - endTime or "hours" string)
    let startStr = avail.startTime || '';
    let endStr = avail.endTime || '';
    if ((!startStr || !endStr) && avail.hours && avail.hours.includes('-')) {
      const parts = avail.hours.split('-');
      startStr = startStr || parts[0];
      endStr = endStr || parts[1];
    }
    const startMins = window.HKP.timeToMinutes(startStr);
    const endMins = window.HKP.timeToMinutes(endStr);
    if (!isNaN(targetMins) && !isNaN(startMins) && !isNaN(endMins)) {
      if (targetMins < startMins || targetMins > endMins) {
        return false;
      }
    }

    // Check saved time slots list
    if (Array.isArray(avail.slots) && avail.slots.length > 0) {
      const normalizedSlots = avail.slots.map(s => window.HKP.normalizeTimeSlotLabel(s));
      const targetLabel = window.HKP.normalizeTimeSlotLabel(timeStr);
      if (!normalizedSlots.includes(targetLabel)) {
        return false;
      }
    }
  }

  // 3. Check if agent already has a CONFIRMED or IN PROGRESS booking at this exact date & time
  if (checkDbConflict && window.db && agent.id && dateStr) {
    try {
      let query = window.db.from('bookings')
        .select('id, booking_time, booking_status')
        .eq('agent_id', agent.id)
        .eq('booking_date', dateStr)
        .not('booking_status', 'in', '("Cancelled","Rejected")');
      const { data: conflicts } = await query;
      const targetNorm = timeStr ? window.HKP.normalizeTimeSlotLabel(timeStr) : null;
      if ((conflicts || []).some(c => {
        const st = window.HKP.normalizeBookingStatus(c);
        if (!['Confirmed', 'In Progress'].includes(st)) return false;
        if (!targetNorm) return true;
        return window.HKP.normalizeTimeSlotLabel(c.booking_time) === targetNorm;
      })) {
        return false;
      }
    } catch (err) {}
  }

  return true;
};

// ── Create booking with notifications & single agent assignment ──
window.HKP.createBookingWithNotifications = async function (bookingData, servicesListOverride = null) {
  if (!window.db) throw new Error('Supabase not configured');
  const { data: { user } } = await window.db.auth.getUser();
  if (!user || user.id !== bookingData.customer_id) {
    throw new Error('You must be signed in as the customer to submit this booking.');
  }

  // Extract selected services list (kept separate from bookings table columns if schema doesn't have `services` JSONB)
  let rawServices = servicesListOverride;
  if (!Array.isArray(rawServices)) {
    if (Array.isArray(bookingData.services)) rawServices = bookingData.services;
    else if (typeof bookingData.services === 'string' && bookingData.services.startsWith('[')) {
      try { rawServices = JSON.parse(bookingData.services); } catch (e) { rawServices = []; }
    } else {
      rawServices = [];
    }
  }
  const servicesList = Array.isArray(rawServices) ? rawServices : [];

  // Recalculate trusted totals & services from authoritative catalog / DB before saving
  let trusted = { services: servicesList, totalPrice: Number(bookingData.total_price || bookingData.service_price || 0), totalDuration: bookingData.total_duration || bookingData.service_option || '', categories: [] };
  if (servicesList.length > 0 && window.HKP.resolveTrustedServices) {
    trusted = await window.HKP.resolveTrustedServices(servicesList);
  }
  const finalServicesList = trusted.services.length > 0 ? trusted.services : servicesList;
  const finalTotalPrice = finalServicesList.length > 0 ? trusted.totalPrice : Number(bookingData.service_price || 0);
  const finalTotalDuration = finalServicesList.length > 0 ? trusted.totalDuration : (bookingData.total_duration || bookingData.service_option || '1–2 hours');
  const finalCategoriesStr = trusted.categories.length > 0 ? trusted.categories.join(', ') : (bookingData.service_category || 'Home Services');
  const finalServicesSummary = finalServicesList.length > 0
    ? finalServicesList.map(s => s.name || s.service_name).join(', ')
    : (bookingData.service_name || 'Service');

  // 1. Find active and approved agents (strict match for all services first, fallback to primary category if multi-category)
  let eligibleAgents = [];
  try {
    const { data: agentsRaw } = await window.db
      .from('agent_profiles')
      .select('id, services, service_categories, specialization, status, approval_status, availability, experience, rating, profiles(full_name, email, phone, profile_image)')
      .eq('status', 'active')
      .eq('approval_status', 'approved');

    let agents = agentsRaw || [];
    try {
      const { data: aaRows, error: aaErr } = await window.db.from('agent_availability').select('*');
      if (!aaErr && Array.isArray(aaRows) && aaRows.length > 0) {
        const aaMap = new Map(aaRows.map(r => [r.agent_id, r]));
        agents = agents.map(a => {
          const row = aaMap.get(a.id);
          if (!row) return a;
          return {
            ...a,
            availability: {
              ...(typeof a.availability === 'object' && a.availability ? a.availability : {}),
              workingDays: row.working_days,
              startTime: row.start_time,
              endTime: row.end_time,
              hours: row.working_hours,
              slots: row.time_slots
            }
          };
        });
      }
    } catch (e) {}

    const suitabilityPayload = { ...bookingData, services: finalServicesList, service_category: finalCategoriesStr };
    for (const agent of agents) {
      if (window.HKP.isAgentSuitableForBooking(agent, suitabilityPayload)) {
        const isAvail = await window.HKP.isAgentAvailableOnDateTime(agent, bookingData.booking_date, bookingData.booking_time);
        if (isAvail) {
          eligibleAgents.push(agent);
        }
      }
    }

    // Multi-category / general fallback: if no specialist strictly matched all services,
    // pick active & approved available agents covering at least one service (or any available approved agent if none have services populated)
    if (eligibleAgents.length === 0 && (agents || []).length > 0) {
      let bestScore = -1;
      let bestMatches = [];
      for (const agent of agents) {
        const score = finalServicesList.filter(s => window.HKP.canAgentPerformService(agent, s)).length;
        const isAvail = await window.HKP.isAgentAvailableOnDateTime(agent, bookingData.booking_date, bookingData.booking_time);
        if (isAvail) {
          if (score > bestScore) { bestScore = score; bestMatches = [agent]; }
          else if (score === bestScore) { bestMatches.push(agent); }
        }
      }
      eligibleAgents = bestMatches;
    }
  } catch (agentErr) {
    console.warn('[Cleanora] Error checking agents:', agentErr);
  }

  const eligibleAgentIds = eligibleAgents.map(a => a.id);

  // 2. Assign ONE suitable agent if available (honor explicit customer choice if eligible & free)
  let assignedAgent = null;
  if (bookingData.agent_id && eligibleAgents.length > 0) {
    assignedAgent = eligibleAgents.find(a => a.id === bookingData.agent_id) || null;
  }
  if (!assignedAgent && eligibleAgents.length > 0) {
    assignedAgent = eligibleAgents[0];
  }
  if (bookingData.agent_id && !assignedAgent && eligibleAgents.length === 0) {
    // Verify chosen agent doesn't already have a confirmed/in-progress booking on that slot
    const slotBusy = await window.db.from('bookings')
      .select('id, booking_time, booking_status')
      .eq('agent_id', bookingData.agent_id)
      .eq('booking_date', bookingData.booking_date)
      .in('booking_status', ['Confirmed', 'In Progress']);
    const targetNorm = window.HKP.normalizeTimeSlotLabel(bookingData.booking_time);
    if ((slotBusy.data || []).some(c => window.HKP.normalizeTimeSlotLabel(c.booking_time) === targetNorm)) {
      throw new Error('This agent and time slot is already booked. Please choose another slot or agent.');
    }
  }

  const agentProf = assignedAgent ? (assignedAgent.profiles || {}) : {};
  const agentName = assignedAgent ? (agentProf.full_name || 'Assigned Professional') : (bookingData.agent_name || '');
  const agentPhone = assignedAgent ? (agentProf.phone || '') : (bookingData.agent_phone || '');
  const agentEmail = assignedAgent ? (agentProf.email || '') : (bookingData.agent_email || '');
  const agentPhoto = assignedAgent ? (agentProf.profile_image || '') : (bookingData.agent_photo || '');
  const agentSpec = assignedAgent ? (assignedAgent.specialization || (assignedAgent.services || []).join(', ')) : (bookingData.agent_specialization || '');
  const agentExp = assignedAgent ? (assignedAgent.experience || '') : '';
  const agentRate = assignedAgent ? (assignedAgent.rating || null) : null;

  // 3. Build ONE booking payload (includes `services` JSONB, `total_price`, `total_duration` when present in schema; `insertBookingSafe` handles fallback cleanly)
  const bookingPayloadToSave = window.HKP.filterBookingPayload({
    ...bookingData,
    service_name: finalServicesSummary,
    service_category: finalCategoriesStr,
    sub_service: finalServicesList.length > 1 ? `${finalServicesList.length} Services (${trusted.categories.length || 1} Categor${(trusted.categories.length || 1) > 1 ? 'ies' : 'y'})` : (bookingData.sub_service || finalServicesSummary),
    service_option: bookingData.service_option || finalTotalDuration,
    service_price: finalTotalPrice,
    total_price: finalTotalPrice,
    total_duration: finalTotalDuration,
    services: finalServicesList,
    eligible_agent_ids: eligibleAgentIds,
    agent_id: assignedAgent ? assignedAgent.id : (bookingData.agent_id || null),
    agent_name: agentName,
    agent_email: agentEmail,
    agent_phone: agentPhone,
    agent_photo: agentPhoto,
    agent_specialization: agentSpec,
    agent_experience: agentExp,
    agent_rating: agentRate,
    agent_verified: assignedAgent ? true : false,
    // Stored as 'Pending' in DB to satisfy RLS constraint, normalized to 'Pending Confirmation' across UI
    booking_status: 'Pending'
  }, false);

  // 4. Insert ONE booking record safely
  const booking = await window.HKP.insertBookingSafe(bookingPayloadToSave);

  // 5. Insert rows into booking_services mapping table if services exist
  if (finalServicesList.length > 0) {
    try {
      const mappingRows = finalServicesList.map(s => ({
        booking_id: booking.id,
        service_id: s.id || s.service_id || '',
        service_name: s.name || s.service_name || s.title || '',
        service_category: s.category || s.service_category || finalCategoriesStr,
        sub_service: s.sub_service || s.name || '',
        service_option: s.service_option || s.serviceOption || '',
        service_price: Number(s.price || 0),
        duration: s.duration || ''
      }));
      const { error: bsError } = await window.db.from('booking_services').insert(mappingRows);
      if (bsError) console.warn('[Cleanora] booking_services insert warning:', bsError.message);
    } catch (bsErr) {
      console.warn('[Cleanora] Could not insert into booking_services mapping table:', bsErr);
    }
  }

  // 6. Log initial booking history
  await window.HKP.logBookingHistory(
    booking.id,
    '',
    'Pending Confirmation',
    'customer',
    bookingData.customer_name || user.email || 'Customer',
    '',
    'Customer placed new booking request for slot: ' + (bookingData.booking_date || '') + ' ' + (bookingData.booking_time || '')
  );

  // 7. Customer notification
  const svcTitle = window.HKP.getBookingServiceTitle(booking);
  await window.HKP.createCustomerNotification(
    user.id,
    'Booking Request Sent',
    `Your booking request for ${svcTitle} on ${bookingData.booking_date} (${bookingData.booking_time}) has been sent to the agent. Waiting for agent confirmation.`,
    booking.id,
    'booking_request_received'
  );

  // 8. Agent notifications
  const notifyList = assignedAgent ? [assignedAgent.id] : eligibleAgentIds;
  for (const aId of notifyList) {
    try {
      await window.db.from('notifications').insert([{
        recipient_id: aId,
        booking_id: booking.id,
        title: 'New Booking Request - Confirmation Required',
        message: `New booking request from ${bookingData.customer_name || 'Customer'} for ${svcTitle} on ${bookingData.booking_date} at ${bookingData.booking_time}. Please Accept or Reject.`,
        type: 'new_booking',
        recipient_role: 'agent',
        is_read: false
      }]);
    } catch (e) { console.warn('Could not notify agent:', aId, e); }
  }

  return {
    bookingId: booking.id,
    bookingNumber: booking.booking_number,
    eligibleAgentIds,
    assignedAgent: assignedAgent ? { id: assignedAgent.id, name: agentName, phone: agentPhone } : null
  };
};

// ── Time Slots & Availability Management ───────────────────
window.HKP.AVAILABLE_TIME_SLOTS = ['09:00 AM', '11:00 AM', '01:00 PM', '03:00 PM', '05:00 PM'];

// Check slot availability on a specific date against agent working days, hours, configured slots, and occupied bookings
window.HKP.getAvailableTimeSlots = async function (dateStr, agentId = null, servicesList = null) {
  const defaultSlots = window.HKP.AVAILABLE_TIME_SLOTS.map(slot => ({
    time: slot,
    available: true,
    bookedCount: 0,
    reason: ''
  }));

  if (!window.db || !dateStr) return defaultSlots;

  try {
    // 1. Fetch active & approved agents (optionally filtered to specific agentId)
    let agentQuery = window.db.from('agent_profiles')
      .select('id, services, service_categories, specialization, status, approval_status, availability');
    if (agentId) {
      agentQuery = agentQuery.eq('id', agentId);
    } else {
      agentQuery = agentQuery.eq('status', 'active').eq('approval_status', 'approved');
    }
    const { data: agentsRaw } = await agentQuery;
    let agents = agentsRaw || [];

    // Merge normalized agent_availability rows if that table exists
    try {
      let aaQ = window.db.from('agent_availability').select('*');
      if (agentId) aaQ = aaQ.eq('agent_id', agentId);
      const { data: aaRows, error: aaErr } = await aaQ;
      if (!aaErr && Array.isArray(aaRows) && aaRows.length > 0) {
        const aaMap = new Map(aaRows.map(r => [r.agent_id, r]));
        agents = agents.map(a => {
          const row = aaMap.get(a.id);
          if (!row) return a;
          return {
            ...a,
            availability: {
              ...(typeof a.availability === 'object' && a.availability ? a.availability : {}),
              workingDays: row.working_days,
              startTime: row.start_time,
              endTime: row.end_time,
              hours: row.working_hours,
              slots: row.time_slots
            }
          };
        });
      }
    } catch (e) {}

    // Filter agents by service suitability when servicesList is passed
    if (!agentId && Array.isArray(servicesList) && servicesList.length > 0 && agents.length > 0) {
      const strict = agents.filter(a => window.HKP.isAgentSuitableForBooking(a, { services: servicesList }));
      if (strict.length > 0) {
        agents = strict;
      } else {
        const partial = agents.filter(a => servicesList.some(s => window.HKP.canAgentPerformService(a, s)));
        if (partial.length > 0) agents = partial;
      }
    }

    // 2. Fetch existing bookings on dateStr to exclude occupied confirmed/in-progress slots
    let bkQuery = window.db.from('bookings')
      .select('id, booking_time, agent_id, booking_status')
      .eq('booking_date', dateStr)
      .not('booking_status', 'in', '("Cancelled","Rejected")');
    if (agentId) bkQuery = bkQuery.eq('agent_id', agentId);
    const { data: dayBookings } = await bkQuery;

    // Group occupied slot labels per agent
    const agentBusyMap = new Map();
    const globalBookedTimes = new Set();
    (dayBookings || []).forEach(b => {
      const st = window.HKP.normalizeBookingStatus(b);
      if (!['Confirmed', 'In Progress'].includes(st)) return;
      const tNorm = window.HKP.normalizeTimeSlotLabel(b.booking_time);
      if (!tNorm) return;
      globalBookedTimes.add(tNorm);
      if (b.agent_id) {
        if (!agentBusyMap.has(b.agent_id)) agentBusyMap.set(b.agent_id, new Set());
        agentBusyMap.get(b.agent_id).add(tNorm);
      }
    });

    // If no active/approved agents found in DB yet, fallback cleanly to standard slots minus globally booked times
    if (agents.length === 0) {
      return defaultSlots.map(s => {
        const isBooked = globalBookedTimes.has(s.time);
        return { ...s, available: !isBooked, bookedCount: isBooked ? 1 : 0, reason: isBooked ? 'Slot already reserved' : '' };
      });
    }

    // 3. Collect candidate time slots across eligible agents
    const candidateSlotSet = new Set();
    agents.forEach(a => {
      const av = typeof a.availability === 'string'
        ? (() => { try { return JSON.parse(a.availability); } catch (e) { return {}; } })()
        : (a.availability || {});
      if (Array.isArray(av.slots) && av.slots.length > 0) {
        av.slots.forEach(sl => {
          const norm = window.HKP.normalizeTimeSlotLabel(sl);
          if (norm) candidateSlotSet.add(norm);
        });
      } else {
        window.HKP.AVAILABLE_TIME_SLOTS.forEach(sl => candidateSlotSet.add(sl));
      }
    });

    const sortedCandidates = [...candidateSlotSet].sort((a, b) => window.HKP.timeToMinutes(a) - window.HKP.timeToMinutes(b));

    const results = [];
    for (const slotLabel of sortedCandidates) {
      let availableAgentCount = 0;
      for (const ag of agents) {
        const busySet = agentBusyMap.get(ag.id);
        if (busySet && busySet.has(slotLabel)) continue;
        const ok = await window.HKP.isAgentAvailableOnDateTime(ag, dateStr, slotLabel, false);
        if (ok) availableAgentCount++;
      }
      results.push({
        time: slotLabel,
        available: availableAgentCount > 0,
        availableAgentsCount: availableAgentCount,
        bookedCount: availableAgentCount > 0 ? 0 : 1,
        reason: availableAgentCount > 0 ? '' : 'No available agent at this time slot'
      });
    }

    return results;
  } catch (err) {
    console.warn('[Cleanora] Error checking slot availability:', err);
    return defaultSlots;
  }
};

// Verify if a specific agent already has a confirmed/pending slot
window.HKP.isSlotBookedForAgent = async function (agentId, dateStr, timeStr, excludeBookingId = null) {
  if (!window.db || !agentId || !dateStr || !timeStr) return false;
  try {
    let query = window.db.from('bookings')
      .select('id, booking_status')
      .eq('agent_id', agentId)
      .eq('booking_date', dateStr)
      .eq('booking_time', timeStr)
      .not('booking_status', 'in', '("Cancelled","Rejected")');

    if (excludeBookingId) {
      query = query.neq('id', excludeBookingId);
    }

    const { data, error } = await query;
    if (error || !data) return false;

    // Only Confirmed or In Progress bookings block the agent from confirming a second booking at the same slot
    return data.some(b => {
      const s = window.HKP.normalizeBookingStatus(b);
      return ['Confirmed', 'In Progress'].includes(s);
    });
  } catch (e) {
    console.warn('[Cleanora] Error checking agent slot conflict:', e);
    return false;
  }
};

// ── Booking History Audit Trail Helper ─────────────────────
window.HKP.logBookingHistory = async function (bookingId, previousStatus, newStatus, changedByRole, changedByName, reason = '', notes = '') {
  if (!window.db || !bookingId) return;
  try {
    const { data: { user } } = await window.db.auth.getUser();
    await window.db.from('booking_history').insert([{
      booking_id: bookingId,
      previous_status: previousStatus || '',
      new_status: newStatus,
      changed_by: user?.id || null,
      changed_by_role: changedByRole || 'system',
      changed_by_name: changedByName || (user?.email ? user.email.split('@')[0] : 'User'),
      reason: reason || '',
      notes: notes || ''
    }]);
  } catch (err) {
    // If table does not exist or network fails, log gracefully
    console.warn('[Cleanora] Notice: booking_history table log skipped (schema may need migration):', err.message);
  }
};

// ── Rejection Reason & Metadata Helpers ─────────────────────
window.HKP.extractRejectionReason = function (booking) {
  if (!booking) return '';
  if (booking.rejection_reason && String(booking.rejection_reason).trim()) {
    return String(booking.rejection_reason).trim();
  }
  const instr = booking.additional_instructions || '';
  const match = instr.match(/\[REJECTION_REASON:\s*(.*?)\]/i);
  return match ? match[1].trim() : '';
};

window.HKP.extractRescheduleNotes = function (booking) {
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
};

// ── Status helpers ────────────────────────────────────────
window.HKP.BOOKING_TIMELINE_STATUSES = [
  'Booking Request Submitted', 'Confirmed by Agent', 'Service In Progress', 'Service Completed'
];

window.HKP.normalizeBookingStatus = function (booking) {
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
};

window.HKP.renderBookingStatusBadge = function (statusRaw) {
  const status = window.HKP.normalizeBookingStatus({ booking_status: statusRaw });
  switch (status) {
    case 'Pending Confirmation':
      return `<span class="badge" style="background:#FFF7ED;color:#EA580C;border:1px solid #FDBA74;font-weight:700;display:inline-flex;align-items:center;gap:5px;padding:4px 10px;border-radius:20px;font-size:0.8rem;"><i class="fa-solid fa-hourglass-half"></i> Pending</span>`;
    case 'Confirmed':
      return `<span class="badge" style="background:#F0FDF4;color:#16A34A;border:1px solid #BBF7D0;font-weight:700;display:inline-flex;align-items:center;gap:5px;padding:4px 10px;border-radius:20px;font-size:0.8rem;"><i class="fa-solid fa-check"></i> Confirmed</span>`;
    case 'In Progress':
      return `<span class="badge" style="background:#E6F6F5;color:#0D9F91;border:1px solid #A5E4DF;font-weight:700;display:inline-flex;align-items:center;gap:5px;padding:4px 10px;border-radius:20px;font-size:0.8rem;"><i class="fa-solid fa-spinner fa-spin"></i> In Progress</span>`;
    case 'Completed':
      return `<span class="badge" style="background:#EFF6FF;color:#2563EB;border:1px solid #BFDBFE;font-weight:700;display:inline-flex;align-items:center;gap:5px;padding:4px 10px;border-radius:20px;font-size:0.8rem;"><i class="fa-solid fa-check-double"></i> Completed</span>`;
    case 'Cancelled':
      return `<span class="badge" style="background:#F1F5F9;color:#64748B;border:1px solid #CBD5E1;font-weight:700;display:inline-flex;align-items:center;gap:5px;padding:4px 10px;border-radius:20px;font-size:0.8rem;"><i class="fa-solid fa-ban"></i> Cancelled</span>`;
    case 'Rejected':
      return `<span class="badge" style="background:#FEF2F2;color:#DC2626;border:1px solid #FECACA;font-weight:700;display:inline-flex;align-items:center;gap:5px;padding:4px 10px;border-radius:20px;font-size:0.8rem;"><i class="fa-solid fa-xmark"></i> Rejected</span>`;
    default:
      return `<span class="badge" style="background:#F3FAF9;color:#142D4A;font-weight:700;padding:4px 10px;border-radius:20px;font-size:0.8rem;">${status}</span>`;
  }
};

window.HKP.getBookingTimelineIndex = function (statusLabel) {
  const status = window.HKP.normalizeBookingStatus({ booking_status: statusLabel });
  if (status === 'Confirmed') return 1;
  if (status === 'In Progress') return 2;
  if (status === 'Completed') return 3;
  return 0; // 'Pending Confirmation'
};

window.HKP.isBookingCancelled = function (b) { return window.HKP.normalizeBookingStatus(b) === 'Cancelled'; };
window.HKP.isBookingCompleted = function (b) { return window.HKP.normalizeBookingStatus(b) === 'Completed'; };
window.HKP.isBookingActive = function (b) {
  const s = window.HKP.normalizeBookingStatus(b);
  return s === 'Confirmed' || s === 'In Progress';
};
window.HKP.isBookingPending = function (b) { return window.HKP.normalizeBookingStatus(b) === 'Pending Confirmation'; };
window.HKP.getCustomerBookingStatus = function (b) {
  const s = window.HKP.normalizeBookingStatus(b);
  if (s === 'Pending Confirmation') return 'Pending Confirmation';
  return s;
};
window.HKP.isBookingUpcoming = function (b) {
  if (window.HKP.isBookingCancelled(b) || window.HKP.isBookingCompleted(b) || window.HKP.normalizeBookingStatus(b) === 'Rejected') return false;
  const raw = b.booking_date || b.bookingDate || b.serviceDate || b.date;
  if (!raw) return window.HKP.isBookingPending(b);
  const day = new Date(raw); const today = new Date();
  today.setHours(0,0,0,0); day.setHours(0,0,0,0);
  return day >= today;
};

window.HKP.getBookingServicesArray = function (b) {
  if (!b) return [];
  let services = b.services;
  if (typeof services === 'string' && services.startsWith('[')) {
    try { services = JSON.parse(services); } catch (e) {}
  }
  if (Array.isArray(services) && services.length > 0) {
    return services.map(s => ({
      id: s.id || s.service_id || '',
      name: s.name || s.service_name || s.title || 'Service',
      category: window.HKP.normalizeCategoryName(s.category || s.service_category || b.service_category || ''),
      price: Number(s.price || s.service_price || 0),
      duration: s.duration || ''
    }));
  }
  // Fallback from comma-separated service_name if services JSONB/mapping rows not present
  const names = String(b.service_name || '').split(',').map(x => x.trim()).filter(Boolean);
  if (names.length > 1) {
    const catalog = window.HKP.getAllServicesList ? window.HKP.getAllServicesList() : [];
    return names.map(nm => {
      const m = catalog.find(c => c.name.toLowerCase() === nm.toLowerCase());
      return {
        id: m?.id || '',
        name: nm,
        category: m?.category || window.HKP.normalizeCategoryName(b.service_category || ''),
        price: Number(m?.price || 0),
        duration: m?.duration || ''
      };
    });
  }
  if (names.length === 1) {
    return [{
      id: b.service_id || '',
      name: names[0],
      category: window.HKP.normalizeCategoryName(b.service_category || ''),
      price: Number(b.total_price || b.service_price || 0),
      duration: b.total_duration || b.service_option || ''
    }];
  }
  return [];
};

window.HKP.getBookingCategories = function (b) {
  const list = window.HKP.getBookingServicesArray(b);
  const cats = [...new Set(list.map(s => s.category).filter(Boolean))];
  if (cats.length > 0) return cats;
  return String(b?.service_category || '').split(',').map(x => x.trim()).filter(Boolean);
};

window.HKP.getBookingServiceTitle = function (b) {
  if (!b) return 'Service';

  const services = window.HKP.getBookingServicesArray(b);
  if (services.length > 0) {
    const names = services.map(s => s.name).filter(Boolean);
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
window.HKP.getBookingDuration = function (b) {
  if (!b) return '1–2 hours';
  if (b.total_duration && String(b.total_duration).trim()) return String(b.total_duration).trim();
  if (b.service_option && String(b.service_option).trim()) return String(b.service_option).trim();
  let services = b.services;
  if (typeof services === 'string' && services.startsWith('[')) {
    try { services = JSON.parse(services); } catch (e) {}
  }
  if (Array.isArray(services) && services.length > 0) {
    return window.HKP.calculateTotalDuration(services);
  }
  return '1–2 hours';
};
window.HKP.formatBookingDateLabel = function (b) {
  const raw = b.booking_date || b.bookingDate || b.serviceDate || b.move_date || b.date || '';
  if (!raw) return '—';
  const d = new Date(raw);
  if (isNaN(d.getTime())) return raw;
  return d.toLocaleDateString('en-IN', { year: 'numeric', month: 'long', day: 'numeric' });
};
window.HKP.formatBookingTimeLabel = function (b) {
  return b.booking_time || b.bookingTime || b.serviceTime || b.preferredTime || b.time || '—';
};

window.HKP.getProviderDisplayName = function (b) {
  if (!b) return '';
  const hasRef = b.agent_id || b.providerId || b.agentId;
  if (!hasRef) return '';
  return b.agent_name || b.agentName || b.providerName || '';
};

window.HKP.getAssignedAgentDetails = async function (booking) {
  const agentId = booking && (booking.agent_id || booking.agentId || booking.providerId);
  let profile = {};
  if (agentId && window.db) {
    try {
      const { data } = await Promise.all([
        window.db.from('profiles').select('full_name,phone,profile_image,role').eq('id', agentId).single(),
        window.db.from('agent_profiles').select('services,specialization,rating,total_reviews,experience,approval_status').eq('id', agentId).single()
      ]).then(([p, a]) => ({ data: { ...(p.data || {}), ...(a.data || {}) } }));
      if (data) profile = data;
    } catch (e) { console.warn('Could not load agent profile:', e); }
  }
  return {
    id: agentId || '',
    name: profile.full_name || booking?.agent_name || booking?.agentName || '',
    photo: profile.profile_image || booking?.agent_photo || '',
    phone: profile.phone || booking?.agent_phone || '',
    specialization: profile.specialization || (Array.isArray(profile.services) ? profile.services.join(', ') : '') || '',
    rating: profile.rating ?? null,
    totalReviews: profile.total_reviews ?? null,
    experience: profile.experience || '',
    verified: String(profile.approval_status || '').toLowerCase() === 'approved'
  };
};

window.HKP.renderBookingTimelineHtml = function (statusLabel) {
  const idx = window.HKP.getBookingTimelineIndex(statusLabel);
  const status = window.HKP.normalizeBookingStatus({ booking_status: statusLabel });
  const cancelled = status === 'Cancelled', rejected = status === 'Rejected';
  const steps = window.HKP.BOOKING_TIMELINE_STATUSES.map((label, i) => {
    const done = !cancelled && !rejected && i < idx;
    const active = !cancelled && !rejected && i === idx;
    const cls = done ? 'done' : active ? 'active' : '';
    return `<li class="booking-timeline-step ${cls}"><span class="booking-timeline-dot"></span><span class="booking-timeline-label">${label}</span></li>`;
  }).join('');
  return `<ol class="booking-timeline">${steps}</ol>
    ${cancelled ? '<p class="booking-cancelled-note">This booking has been cancelled.</p>' : ''}
    ${rejected ? '<p class="booking-cancelled-note">This request was not accepted by the professional.</p>' : ''}`;
};

// ── Auth Modal (popup for book-now-login-later) ────────────
window.HKP.showAuthModal = function (onSuccessCallback) {
  const existing = document.getElementById('hkp-auth-popup-modal');
  if (existing) existing.remove();

  if (!document.getElementById('hkp-modal-keyframes')) {
    const style = document.createElement('style');
    style.id = 'hkp-modal-keyframes';
    style.textContent = `@keyframes hkpPopIn { from { opacity:0; transform:scale(0.92) translateY(10px); } to { opacity:1; transform:scale(1) translateY(0); } }`;
    document.head.appendChild(style);
  }

  document.body.insertAdjacentHTML('beforeend', `
    <div id="hkp-auth-popup-modal" class="hkp-modal-overlay" style="position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(20,45,74,0.65);backdrop-filter:blur(6px);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px;">
      <div style="background:#fff;width:100%;max-width:440px;border-radius:18px;box-shadow:0 20px 50px rgba(20,45,74,0.25);overflow:hidden;border:1px solid #E1ECEF;position:relative;animation:hkpPopIn 0.25s ease-out;">
        <button type="button" id="close-auth-popup" style="position:absolute;top:16px;right:16px;background:none;border:none;font-size:1.5rem;color:#607D9B;cursor:pointer;width:32px;height:32px;border-radius:50%;display:flex;align-items:center;justify-content:center;">&times;</button>
        <div style="background:#F3FAF9;padding:24px 28px 16px;border-bottom:1px solid #E1ECEF;text-align:center;">
          <div style="display:inline-flex;align-items:center;justify-content:center;width:48px;height:48px;background:#0D9F91;color:#fff;border-radius:12px;font-weight:800;font-size:1.5rem;margin-bottom:12px;">C</div>
          <h3 style="margin:0;color:#142D4A;font-family:'Poppins',sans-serif;font-size:1.3rem;">Complete Your Booking</h3>
          <p style="margin:6px 0 0;color:#607D9B;font-size:0.9rem;">Please login or register to confirm your service request.</p>
          <div style="display:flex;background:#E1ECEF;padding:3px;border-radius:10px;margin-top:16px;">
            <button type="button" id="auth-tab-login" style="flex:1;padding:8px 0;border:none;background:#fff;color:#142D4A;font-weight:700;font-size:0.9rem;border-radius:8px;cursor:pointer;box-shadow:0 2px 5px rgba(0,0,0,0.05);">Login</button>
            <button type="button" id="auth-tab-register" style="flex:1;padding:8px 0;border:none;background:transparent;color:#607D9B;font-weight:600;font-size:0.9rem;border-radius:8px;cursor:pointer;">Register</button>
          </div>
        </div>
        <div style="padding:24px 28px;">
          <form id="popup-login-form">
            <div style="margin-bottom:14px;"><label style="display:block;font-size:0.85rem;font-weight:600;color:#142D4A;margin-bottom:6px;">Email Address</label><input type="email" id="popup-login-email" required placeholder="name@example.com" style="width:100%;padding:10px 14px;border:1px solid #E1ECEF;border-radius:8px;font-size:0.95rem;font-family:inherit;outline:none;box-sizing:border-box;" /></div>
            <div style="margin-bottom:18px;"><label style="display:block;font-size:0.85rem;font-weight:600;color:#142D4A;margin-bottom:6px;">Password</label><input type="password" id="popup-login-password" required placeholder="Enter password" style="width:100%;padding:10px 14px;border:1px solid #E1ECEF;border-radius:8px;font-size:0.95rem;font-family:inherit;outline:none;box-sizing:border-box;" /></div>
            <div id="popup-login-error" style="color:#DC2626;font-size:0.85rem;margin-bottom:12px;display:none;"></div>
            <button type="submit" id="popup-login-submit" style="width:100%;padding:12px;background:#0D9F91;color:#fff;border:none;border-radius:8px;font-weight:700;font-size:1rem;cursor:pointer;">Login &amp; Continue Booking →</button>
          </form>
          <form id="popup-register-form" style="display:none;">
            <div style="margin-bottom:12px;"><label style="display:block;font-size:0.85rem;font-weight:600;color:#142D4A;margin-bottom:6px;">Full Name</label><input type="text" id="popup-reg-name" required placeholder="e.g. John Doe" style="width:100%;padding:10px 14px;border:1px solid #E1ECEF;border-radius:8px;font-size:0.95rem;font-family:inherit;outline:none;box-sizing:border-box;" /></div>
            <div style="margin-bottom:12px;"><label style="display:block;font-size:0.85rem;font-weight:600;color:#142D4A;margin-bottom:6px;">Email Address</label><input type="email" id="popup-reg-email" required placeholder="name@example.com" style="width:100%;padding:10px 14px;border:1px solid #E1ECEF;border-radius:8px;font-size:0.95rem;font-family:inherit;outline:none;box-sizing:border-box;" /></div>
            <div style="margin-bottom:12px;"><label style="display:block;font-size:0.85rem;font-weight:600;color:#142D4A;margin-bottom:6px;">Phone Number</label><input type="tel" id="popup-reg-phone" required placeholder="e.g. 9876543210" style="width:100%;padding:10px 14px;border:1px solid #E1ECEF;border-radius:8px;font-size:0.95rem;font-family:inherit;outline:none;box-sizing:border-box;" /></div>
            <div style="margin-bottom:18px;"><label style="display:block;font-size:0.85rem;font-weight:600;color:#142D4A;margin-bottom:6px;">Password</label><input type="password" id="popup-reg-password" required minlength="6" placeholder="At least 6 characters" style="width:100%;padding:10px 14px;border:1px solid #E1ECEF;border-radius:8px;font-size:0.95rem;font-family:inherit;outline:none;box-sizing:border-box;" /></div>
            <div id="popup-reg-error" style="color:#DC2626;font-size:0.85rem;margin-bottom:12px;display:none;"></div>
            <button type="submit" id="popup-reg-submit" style="width:100%;padding:12px;background:#0D9F91;color:#fff;border:none;border-radius:8px;font-weight:700;font-size:1rem;cursor:pointer;">Create Account &amp; Continue →</button>
          </form>
        </div>
      </div>
    </div>`);

  const modal = document.getElementById('hkp-auth-popup-modal');
  const closeBtn = document.getElementById('close-auth-popup');
  const tabLogin = document.getElementById('auth-tab-login');
  const tabRegister = document.getElementById('auth-tab-register');
  const loginForm = document.getElementById('popup-login-form');
  const regForm = document.getElementById('popup-register-form');
  const closeModal = () => modal.remove();

  closeBtn.onclick = closeModal;
  modal.onclick = (e) => { if (e.target === modal) closeModal(); };
  tabLogin.onclick = () => { loginForm.style.display='block'; regForm.style.display='none'; tabLogin.style.background='#fff'; tabLogin.style.color='#142D4A'; tabRegister.style.background='transparent'; tabRegister.style.color='#607D9B'; };
  tabRegister.onclick = () => { regForm.style.display='block'; loginForm.style.display='none'; tabRegister.style.background='#fff'; tabRegister.style.color='#142D4A'; tabLogin.style.background='transparent'; tabLogin.style.color='#607D9B'; };

  loginForm.onsubmit = async (e) => {
    e.preventDefault();
    const email = document.getElementById('popup-login-email').value.trim();
    const password = document.getElementById('popup-login-password').value;
    const errBox = document.getElementById('popup-login-error');
    const submitBtn = document.getElementById('popup-login-submit');
    errBox.style.display = 'none'; submitBtn.disabled = true; submitBtn.innerText = 'Logging in...';
    try {
      const { data, error } = await window.db.auth.signInWithPassword({ email, password });
      if (error) throw error;
      const { data: profile } = await window.db.from('profiles').select('full_name,phone,role,profile_image').eq('id', data.user.id).single();
      const hkpUser = { uid: data.user.id, id: data.user.id, email: data.user.email, name: profile?.full_name || email.split('@')[0], phone: profile?.phone || '', role: profile?.role || 'customer', status: 'active' };
      window.HKP.setUser(hkpUser);
      window.HKP.updateHeaderNavigation(hkpUser);
      closeModal();
      if (typeof onSuccessCallback === 'function') onSuccessCallback(hkpUser);
    } catch (err) {
      errBox.innerText = err.message || 'Login failed.'; errBox.style.display = 'block';
      submitBtn.disabled = false; submitBtn.innerText = 'Login & Continue Booking →';
    }
  };

  regForm.onsubmit = async (e) => {
    e.preventDefault();
    const name = document.getElementById('popup-reg-name').value.trim();
    const email = document.getElementById('popup-reg-email').value.trim();
    const phone = document.getElementById('popup-reg-phone').value.trim();
    const password = document.getElementById('popup-reg-password').value;
    const errBox = document.getElementById('popup-reg-error');
    const submitBtn = document.getElementById('popup-reg-submit');
    errBox.style.display = 'none'; submitBtn.disabled = true; submitBtn.innerText = 'Creating Account...';
    try {
      const { data, error } = await window.db.auth.signUp({
        email, password,
        options: { data: { full_name: name, phone, role: 'customer' } }
      });
      if (error) throw error;
      if (!data.user) throw new Error('Registration failed — no user returned.');

      // If email confirmation is required (no session yet), show friendly message
      if (!data.session) {
        closeModal();
        window.HKP.showToast('Account created! Please check your email to confirm, then log in.', 'success');
        return;
      }

      // Ensure profile row exists (trigger may have already created it)
      try {
        const { data: existingProfile } = await window.db
          .from('profiles').select('id').eq('id', data.user.id).single();
        if (!existingProfile) {
          // Trigger didn't fire — manually create the profile
          await window.db.from('profiles').insert([{
            id: data.user.id,
            full_name: name,
            email: email,
            phone: phone,
            role: 'customer'
          }]);
        }
      } catch (profileErr) {
        // Try inserting profile; ignore duplicate errors
        try {
          await window.db.from('profiles').insert([{
            id: data.user.id,
            full_name: name,
            email: email,
            phone: phone,
            role: 'customer'
          }]);
        } catch (insertErr) {
          console.warn('[Cleanora] Profile insert skipped (may already exist):', insertErr.message);
        }
      }

      const hkpUser = { uid: data.user.id, id: data.user.id, email, name, phone, role: 'customer', status: 'active' };
      window.HKP.setUser(hkpUser);
      window.HKP.updateHeaderNavigation(hkpUser);
      closeModal();
      if (typeof onSuccessCallback === 'function') onSuccessCallback(hkpUser);
    } catch (err) {
      // Show friendly error messages
      let msg = err.message || 'Registration failed. Please try again.';
      if (msg.toLowerCase().includes('already registered') || msg.toLowerCase().includes('already exists')) {
        msg = 'An account with this email already exists. Please log in instead.';
        // Switch to login tab
        document.getElementById('auth-tab-login')?.click();
        return;
      }
      if (msg.toLowerCase().includes('database error')) {
        msg = 'Unable to create account right now. Please try again in a moment.';
      }
      if (msg.toLowerCase().includes('weak password') || msg.toLowerCase().includes('password')) {
        msg = 'Password must be at least 6 characters.';
      }
      errBox.innerText = msg; errBox.style.display = 'block';
      submitBtn.disabled = false; submitBtn.innerText = 'Create Account & Continue →';
    }
  };
};

// ── Header navigation ─────────────────────────────────────
window.HKP.updateHeaderNavigation = function (authUser) {
  const isSubdir = window.HKP.isCustomerSubpath();
  const loginUrl = isSubdir ? '../auth.html?mode=login' : 'auth.html?mode=login';
  document.querySelectorAll('.site-header, header').forEach((header) => {
    const navActions = header.querySelector('.nav-actions');
    if (!navActions) return;
    const storedUser = window.HKP.getUser();
    const currentUser = authUser || storedUser;
    if (currentUser && (currentUser.uid || currentUser.id || currentUser.email)) {
      const userName = currentUser.name || currentUser.full_name || (currentUser.email ? currentUser.email.split('@')[0] : 'User');
      navActions.innerHTML = `<div class="user-header-nav" style="display:flex;align-items:center;gap:14px;"><span class="user-name-display" style="font-weight:600;color:#142D4A;font-size:0.95rem;display:flex;align-items:center;gap:6px;"><i class="fa-solid fa-circle-user" style="color:#0D9F91;font-size:1.1rem;"></i> ${userName}</span><button type="button" class="btn btn-outline nav-logout-btn" style="padding:6px 14px;font-size:0.88rem;cursor:pointer;" onclick="window.HKP.logout()">Logout</button></div>`;
    } else {
      navActions.innerHTML = `<a href="${loginUrl}" class="btn btn-primary rd-book-btn" style="background:#0D9F91;border:none;padding:8px 18px;border-radius:8px;color:#fff;text-decoration:none;font-weight:600;font-size:0.9rem;">Login/Register</a><button class="mobile-toggle" aria-label="Open navigation" aria-expanded="false">☰</button>`;
    }
  });
};

// ── Navigation helpers ────────────────────────────────────
window.HKP.openBookingModal = function (targetServiceOptions, agentUid = null) {
  let payload = targetServiceOptions;
  if (agentUid) payload = typeof targetServiceOptions === 'object' && targetServiceOptions !== null ? { ...targetServiceOptions, agentUid } : { mainService: targetServiceOptions, agentUid };
  sessionStorage.setItem('hkp_pending_booking', typeof payload === 'object' ? JSON.stringify(payload) : String(payload));
  const isSubdir = window.HKP.isCustomerSubpath();
  window.location.href = isSubdir ? 'book-service.html' : 'customer/book-service.html';
};
window.HKP.openPostEventBookingModal = function (serviceId = 'peh-1') {
  sessionStorage.setItem('hkp_pending_post_event', serviceId);
  const isSubdir = window.HKP.isCustomerSubpath();
  window.location.href = isSubdir ? 'book-post-event.html' : 'customer/book-post-event.html';
};
window.HKP.openHomeShiftingBooking = function () {
  const isSubdir = window.HKP.isCustomerSubpath();
  window.location.href = isSubdir ? 'book-home-shifting.html' : 'customer/book-home-shifting.html';
};

// ── Mobile nav ────────────────────────────────────────────
window.HKP.navMenu = function () {
  document.querySelectorAll('.mobile-toggle').forEach((toggle) => {
    const header = toggle.closest('.site-header') || document;
    const nav = header.querySelector('.nav-links');
    if (!nav) return;
    toggle.addEventListener('click', () => { const isOpen = nav.classList.toggle('open'); toggle.setAttribute('aria-expanded', String(isOpen)); });
    nav.querySelectorAll('a').forEach((link) => link.addEventListener('click', () => { nav.classList.remove('open'); toggle.setAttribute('aria-expanded', 'false'); }));
  });
};
window.HKP.loadIcons = function () {
  if (window.lucide) { window.lucide.createIcons(); return; }
  const script = document.createElement('script');
  script.src = 'https://unpkg.com/lucide@latest';
  script.onload = () => window.lucide?.createIcons();
  document.head.appendChild(script);
};
window.HKP.initFloatingHelpWidget = function () {
  if (document.getElementById('hkp-floating-help-btn')) return;
  const isSubdir = window.HKP.isCustomerSubpath();
  const helpPageUrl = isSubdir ? '../help.html' : 'help.html';
  const bookingsUrl = isSubdir ? '../customer/bookings.html' : 'customer/bookings.html';
  const contactUrl = isSubdir ? '../contact.html' : 'contact.html';
  const cssPath = isSubdir ? '../css/help.css' : 'css/help.css';
  if (!document.querySelector('link[href*="help.css"]')) {
    const link = document.createElement('link'); link.rel='stylesheet'; link.href=cssPath; document.head.appendChild(link);
  }
  document.body.insertAdjacentHTML('beforeend', `<button id="hkp-floating-help-btn" aria-label="Open Cleanora Help &amp; Support"><span class="help-badge-dot"></span><span class="help-btn-text">❓ Help</span></button><div id="hkp-floating-help-panel" role="dialog" aria-label="Quick Help"><div class="floating-panel-header"><h4><span>💬</span> Cleanora Quick Help</h4><button class="floating-panel-close" id="close-floating-panel-btn" aria-label="Close">&times;</button></div><div class="floating-panel-body"><input type="text" class="floating-search-input" id="floating-help-search" placeholder="🔍 Search help articles..." /><div class="floating-menu-list"><div class="floating-menu-item" data-action="bookings"><span class="icon">📅</span><span>My Bookings</span></div><div class="floating-menu-item" data-action="faq"><span class="icon">❓</span><span>Browse FAQs</span></div><div class="floating-menu-item" data-action="contact"><span class="icon">📞</span><span>Contact Support</span></div></div></div></div>`);
  const btn = document.getElementById('hkp-floating-help-btn');
  const panel = document.getElementById('hkp-floating-help-panel');
  const closeBtn = document.getElementById('close-floating-panel-btn');
  const searchInput = document.getElementById('floating-help-search');
  btn.addEventListener('click', () => panel.classList.toggle('open'));
  closeBtn?.addEventListener('click', () => panel.classList.remove('open'));
  document.addEventListener('click', (e) => { if (!panel.contains(e.target) && !btn.contains(e.target)) panel.classList.remove('open'); });
  searchInput?.addEventListener('keydown', (e) => { if (e.key === 'Enter' && searchInput.value.trim()) window.location.href = `${helpPageUrl}?q=${encodeURIComponent(searchInput.value.trim())}`; });
  panel.querySelectorAll('.floating-menu-item').forEach((item) => {
    item.addEventListener('click', () => {
      panel.classList.remove('open');
      if (item.dataset.action === 'bookings') window.location.href = bookingsUrl;
      else if (item.dataset.action === 'faq') window.location.href = `${helpPageUrl}#faq`;
      else if (item.dataset.action === 'contact') window.location.href = contactUrl;
    });
  });
};

// ── Service lists (retained from original) ────────────────
window.HKP.cleaningServicesList = [
  { id:'c-1', name:'Bedroom Cleaning', title:'🛏️ Bedroom Cleaning', description:'Professional bedroom cleaning.', image:'images/bedroom-cleaning.jpg', duration:'2.5 hours', price:1500 },
  { id:'c-2', name:'Room Cleaning', title:'🛋️ Room Cleaning', description:'Complete room cleaning.', image:'images/room-cleaning.jpg', duration:'2 hours', price:1200 },
  { id:'c-3', name:'Bathroom Cleaning', title:'🚿 Bathroom Cleaning', description:'Deep bathroom cleaning.', image:'images/bathroom-cleaning.png', duration:'2 hours', price:1700 },
  { id:'c-4', name:'Kitchen Cleaning', title:'🍳 Kitchen Cleaning', description:'Kitchen cleaning services.', image:'https://images.unsplash.com/photo-1556911220-bff31c812dba?auto=format&fit=crop&w=900&q=80', duration:'3 hours', price:2000 },
  { id:'c-5', name:'Window Cleaning', title:'🪟 Window Cleaning', description:'Professional window cleaning.', image:'images/window-cleaning.jpg', duration:'2 hours', price:1800 }
];
window.HKP.gardenServicesList = [
  { id:'g-1', name:'Garden Cleaning', title:'🌱 Garden Cleaning', description:'Cleaning garden debris.', image:'images/garden-cleaning.jpg', duration:'2 hours', price:1400 },
  { id:'g-2', name:'Plant Trimming & Pruning', title:'✂️ Plant Trimming & Pruning', description:'Trimming and pruning plants.', image:'images/plant-trimming.jpg', duration:'2 hours', price:1500 },
  { id:'g-3', name:'Tree Maintenance', title:'🌳 Tree Maintenance', description:'Tree and branch maintenance.', image:'images/tree-maintenance.jpg', duration:'2.5 hours', price:1800 },
  { id:'g-4', name:'Lawn Mowing', title:'🌿 Lawn Mowing', description:'Professional lawn cutting.', image:'images/lawn-mowing.jpg', duration:'1.5 hours', price:1200 },
  { id:'g-5', name:'Planting & Repotting', title:'🌸 Planting & Repotting', description:'Planting and repotting plants.', image:'images/planting-repotting.jpg', duration:'2 hours', price:1600 },
  { id:'g-6', name:'Indoor/Outdoor Plant Care', title:'🪴 Indoor/Outdoor Plant Care', description:'Plant care services.', image:'images/plant-care.jpg', duration:'2 hours', price:1500 },
  { id:'g-7', name:'Garden Watering', title:'💧 Garden Watering', description:'Watering garden areas.', image:'images/garden-watering.jpg', duration:'1 hour', price:800 },
  { id:'g-8', name:'Dry-Leaf & Waste Removal', title:'🍂 Dry-Leaf & Waste Removal', description:'Removing garden waste.', image:'images/dry-leaf-removal.jpg', duration:'1.5 hours', price:1100 },
  { id:'g-9', name:'Weed Removal', title:'🌾 Weed Removal', description:'Removing unwanted weeds.', image:'https://images.unsplash.com/photo-1585320806297-9794b3e4eeae?auto=format&fit=crop&w=800&q=80', duration:'2 hours', price:1300 },
  { id:'g-10', name:'Garden Maintenance Packages', title:'🌳 Garden Maintenance Packages', description:'Regular garden maintenance.', image:'https://images.unsplash.com/photo-1558904541-efa843a96f01?auto=format&fit=crop&w=800&q=80', duration:'Ongoing', price:3200, isPackage:true, packageFrequencies:['Weekly','Every 15 Days','Monthly'] }
];
window.HKP.laundryServicesList = [
  { id:'l-1', name:'Clothes Washing', title:'👕 Clothes Washing', description:'Regular washing service.', image:'images/laundry.jpg', duration:'24 hours', price:399 },
  { id:'l-2', name:'Deep Wash', title:'🧼 Deep Wash', description:'Deep cleaning for clothes.', image:'https://images.unsplash.com/photo-1545173168-9f1947eebb7f?auto=format&fit=crop&w=800&q=80', duration:'24 hours', price:499 },
  { id:'l-3', name:'Drying Service', title:'🌬️ Drying Service', description:'Proper drying of clothes.', image:'https://images.unsplash.com/photo-1517677208171-0bc6725a3e60?auto=format&fit=crop&w=800&q=80', duration:'12 hours', price:199 },
  { id:'l-4', name:'Ironing & Pressing', title:'🧺 Ironing & Pressing', description:'Professional ironing.', image:'https://images.unsplash.com/photo-1489274495757-95c7c837b101?auto=format&fit=crop&w=800&q=80', duration:'12 hours', price:299 },
  { id:'l-5', name:'Dry Cleaning', title:'👔 Dry Cleaning', description:'Specialized dry cleaning.', image:'https://images.unsplash.com/photo-1582735689369-4fe89db7114c?auto=format&fit=crop&w=800&q=80', duration:'48 hours', price:699 },
  { id:'l-6', name:'Bedsheet & Blanket Cleaning', title:'🛏️ Bedsheet & Blanket Cleaning', description:'Cleaning bedsheets and blankets.', image:'https://images.unsplash.com/photo-1522771739844-6a9f6d5f14af?auto=format&fit=crop&w=800&q=80', duration:'24 - 48 hours', price:499 },
  { id:'l-7', name:'Curtain Cleaning', title:'🪟 Curtain Cleaning', description:'Curtain cleaning service.', image:'https://images.unsplash.com/photo-1513694203232-719a280e022f?auto=format&fit=crop&w=800&q=80', duration:'48 hours', price:599 },
  { id:'l-8', name:'Shoe & Sneaker Cleaning', title:'👟 Shoe & Sneaker Cleaning', description:'Shoe cleaning service.', image:'https://images.unsplash.com/photo-1595950653106-6c9ebd614d3a?auto=format&fit=crop&w=800&q=80', duration:'24 hours', price:349 },
  { id:'l-9', name:'Jacket & Coat Cleaning', title:'🧥 Jacket & Coat Cleaning', description:'Jacket cleaning service.', image:'https://images.unsplash.com/photo-1544441893-675973e31985?auto=format&fit=crop&w=800&q=80', duration:'48 hours', price:549 },
  { id:'l-10', name:'Wash & Fold', title:'📦 Wash & Fold', description:'Wash, dry, and fold service.', image:'https://images.unsplash.com/photo-1610557892470-55d9e80c0bce?auto=format&fit=crop&w=800&q=80', duration:'24 hours', price:449 },
  { id:'l-11', name:'Washing & Ironing', title:'👔 Washing & Ironing', description:'Complete clothes wash, dry, and crisp steam ironing.', image:'https://images.unsplash.com/photo-1489274495757-95c7c837b101?auto=format&fit=crop&w=800&q=80', duration:'1 hour', price:500 }
];
window.HKP.housekeepingServicesList = [
  { id:'h-1', name:'Post-Event Housekeeping', title:'🎉 Post-Event Housekeeping', description:'Professional cleanup after events.', image:'https://images.unsplash.com/photo-1530103862676-de8c9debad1d?auto=format&fit=crop&w=800&q=80', duration:'Flexible', price:3000, hasEventType:true }
];
window.HKP.postEventHousekeepingServicesList = [
  { id:'peh-1', name:'Party Cleanup', title:'Party Cleanup', description:'Cleanup after parties.', image:'https://images.unsplash.com/photo-1530103862676-de8c9debad1d?auto=format&fit=crop&w=800&q=80', price:2500, duration:'2–4 hours', hasEventType:true },
  { id:'peh-2', name:'Wedding & Reception Cleanup', title:'Wedding & Reception Cleanup', description:'Post-function cleaning.', image:'https://images.unsplash.com/photo-1519741497674-611481863552?auto=format&fit=crop&w=800&q=80', price:4500, duration:'4–8 hours', hasEventType:true },
  { id:'peh-3', name:'Office Event Cleanup', title:'Office Event Cleanup', description:'Corporate event cleanup.', image:'https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=800&q=80', price:2800, duration:'2–4 hours', hasEventType:true },
  { id:'peh-4', name:'Festival Cleanup', title:'Festival Cleanup', description:'Festival cleanup service.', image:'https://images.unsplash.com/photo-1467810563316-b5476525c0f9?auto=format&fit=crop&w=800&q=80', price:2200, duration:'2–5 hours', hasEventType:true },
  { id:'peh-5', name:'Food & Beverage Area Cleanup', title:'Food & Beverage Area Cleanup', description:'Food area cleanup.', image:'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=800&q=80', price:1800, duration:'1–3 hours', hasEventType:true },
  { id:'peh-6', name:'Furniture Rearrangement', title:'Furniture Rearrangement', description:'Restore furniture arrangement.', image:'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&w=800&q=80', price:1500, duration:'1–2 hours', hasEventType:true },
  { id:'peh-7', name:'Waste Collection & Disposal', title:'Waste Collection & Disposal', description:'Collect and organize waste.', image:'https://images.unsplash.com/photo-1558618666-fcd25c85cd64?auto=format&fit=crop&w=800&q=80', price:1200, duration:'1–2 hours', hasEventType:true },
  { id:'peh-8', name:'Final Home/Space Reset', title:'Final Home/Space Reset', description:'Reset space after event.', image:'https://images.unsplash.com/photo-1586023492125-27b2c045efd7?auto=format&fit=crop&w=800&q=80', price:3000, duration:'3–6 hours', hasEventType:true }
];
window.HKP.homeShiftingServicesList = [
  { id:'hs-1', name:'Packing Household Items', icon:'📦', description:'Careful packing of belongings.', price:1500, duration:'2 hours', image:'https://images.unsplash.com/photo-1600518464441-9154a4dea21b?auto=format&fit=crop&w=800&q=80' },
  { id:'hs-2', name:'Furniture Shifting', icon:'🛋️', description:'Safe furniture handling.', price:2200, duration:'3 hours', image:'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=800&q=80' },
  { id:'hs-3', name:'TV, Appliances & Electronics Shifting', icon:'📺', description:'Electronics transport.', price:1400, duration:'1.5 hours', image:'https://images.unsplash.com/photo-1556911220-bff31c812dba?auto=format&fit=crop&w=800&q=80' },
  { id:'hs-4', name:'Luggage & Box Transportation', icon:'🧳', description:'Secure transportation.', price:1200, duration:'2 hours', image:'https://images.unsplash.com/photo-1600518464441-9154a4dea21b?auto=format&fit=crop&w=800&q=80' },
  { id:'hs-5', name:'Loading Items', icon:'🪑', description:'Professional loading.', price:1000, duration:'1.5 hours', image:'https://images.unsplash.com/photo-1600518464441-9154a4dea21b?auto=format&fit=crop&w=800&q=80' },
  { id:'hs-6', name:'Transportation from Old Home to New Home', icon:'🚚', description:'Safe transportation.', price:3500, duration:'4 hours', image:'https://images.unsplash.com/photo-1600518464441-9154a4dea21b?auto=format&fit=crop&w=800&q=80' },
  { id:'hs-7', name:'Unloading at the New Home', icon:'🏠', description:'Careful unloading.', price:1000, duration:'1.5 hours', image:'https://images.unsplash.com/photo-1600518464441-9154a4dea21b?auto=format&fit=crop&w=800&q=80' },
  { id:'hs-8', name:'Unpacking Assistance', icon:'📦', description:'Help with unpacking.', price:1200, duration:'2 hours', image:'https://images.unsplash.com/photo-1600518464441-9154a4dea21b?auto=format&fit=crop&w=800&q=80' },
  { id:'hs-9', name:'Furniture Dismantling & Reassembly', icon:'🪛', description:'Furniture dismantling.', price:1600, duration:'2.5 hours', image:'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&w=800&q=80' },
  { id:'hs-10', name:'Old/Unused Item Removal', icon:'🗑️', description:'Item removal.', price:800, duration:'1 hour', image:'https://images.unsplash.com/photo-1558618666-fcd25c85cd64?auto=format&fit=crop&w=800&q=80' }
];
window.HKP.getDemoData = function () {
  return {
    users: [], services: [
      { serviceId:'svc-c1', name:'Cleaning Works', description:'Professional cleaning.', price:1500, duration:'2 - 3 hours', image:'images/room-cleaning.jpg', status:'active' },
      { serviceId:'svc-l1', name:'Laundry Works', description:'Laundry services.', price:950, duration:'24 - 48 hours', image:'images/laundry.jpg', status:'active' },
      { serviceId:'svc-7', name:'Garden Works', description:'Garden services.', price:1600, duration:'2.5 hours', image:'images/garden-works.jpg', status:'active' },
      { serviceId:'svc-h1', name:'Housekeeping Works', description:'Housekeeping services.', price:3000, duration:'Flexible', image:'images/post-event-housekeeping.jpg', status:'active' },
      { serviceId:'svc-hs1', name:'Home Shifting & Moving', description:'Home shifting services.', price:5000, duration:'Flexible', image:'images/home-shifting.jpg', status:'active' }
    ],
    agents: [
      { uid:'a1', name:'Aisha Khan', email:'aisha@housekeeppro.com', phone:'9999911111', profileImage:'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=900&q=80', experience:'4 years', description:'Experienced home specialist.', startingPrice:1200, rating:4.8, totalReviews:28, approvalStatus:'APPROVED', status:'active' }
    ],
    bookings: [], reviews: [
      { reviewId:'r1', customerName:'Neha Gupta', rating:5, comment:'Excellent service!', createdAt:new Date().toISOString() }
    ], complaints: [], notifications: []
  };
};
window.HKP.saveDemoData = function () {};

// ── DOMContentLoaded init ─────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  window.HKP.navMenu();
  window.HKP.loadIcons();
  window.HKP.initFloatingHelpWidget();

  const user = window.HKP.getUser();
  window.HKP.updateHeaderNavigation(user);

  const authNotice = sessionStorage.getItem('hkp_auth_notice');
  if (authNotice) {
    sessionStorage.removeItem('hkp_auth_notice');
    const noticeType = sessionStorage.getItem('hkp_auth_notice_type') || 'success';
    sessionStorage.removeItem('hkp_auth_notice_type');
    window.HKP.showToast(authNotice, noticeType);
  }
  document.querySelectorAll('[data-user-name]').forEach((node) => { if (user) node.textContent = user.name || 'User'; });
  document.querySelectorAll('[data-logout]').forEach((button) => { button.addEventListener('click', window.HKP.logout); });

  if (!window.db) return;

  const isBookingPage = window.location.pathname.includes('book-service.html')
    || window.location.pathname.includes('book-home-shifting.html')
    || window.location.pathname.includes('book-post-event.html');
  const protectedPage = /\/(customer|agent|admin)\//.test(window.location.pathname) && !isBookingPage;

  window.db.auth.onAuthStateChange(async (event, session) => {
    if (!session?.user) {
      if (protectedPage) {
        const pathMatch = window.location.pathname.match(/\/(customer|agent|admin)\/([^/?#]+\.html)/);
        if (pathMatch) sessionStorage.setItem('hkp_after_auth', `${pathMatch[1]}/${pathMatch[2]}`);
        window.location.replace('../auth.html');
      }
      return;
    }
    const authUser = session.user;
    const cachedUser = window.HKP.getUser();
    if (cachedUser && cachedUser.uid === authUser.id) { window.HKP.updateHeaderNavigation(cachedUser); return; }

    try {
      const { data: profile } = await window.db.from('profiles').select('full_name,email,phone,role,profile_image').eq('id', authUser.id).single();
      if (profile) {
        const hkpUser = { uid: authUser.id, id: authUser.id, email: profile.email || authUser.email, name: profile.full_name, phone: profile.phone || '', role: profile.role || 'customer', profileImage: profile.profile_image || '', status: 'active' };
        window.HKP.setUser(hkpUser);
        window.HKP.updateHeaderNavigation(hkpUser);
      }
    } catch (e) { console.warn('Profile load error:', e); }
  });
});
