// ============================================================
// CLEANORA — Admin Dashboard Overview (Supabase + Realtime)
// ============================================================
document.addEventListener('DOMContentLoaded', () => {
  const dateElem = document.getElementById('admin-today-date');
  if (dateElem) dateElem.textContent = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

  const mobileBtn = document.getElementById('admin-mobile-menu-btn');
  const sidebar = document.getElementById('admin-sidebar');
  if (mobileBtn && sidebar) mobileBtn.addEventListener('click', () => sidebar.classList.toggle('open'));

  document.querySelectorAll('[data-logout]').forEach(btn => {
    btn.addEventListener('click', e => { e.preventDefault(); window.HKP?.logout?.(); });
  });

  window.addEventListener('hkp:auth-ready', async (e) => {
    const adminUser = e.detail.user;
    const displayName = window.HKP?.resolveDisplayName
      ? window.HKP.resolveDisplayName(adminUser, e.detail?.session?.user)
      : String(adminUser?.full_name || adminUser?.name || 'Admin').trim();
    const nameBadge = document.getElementById('admin-header-name');
    const welcomeBadge = document.getElementById('admin-welcome-name');
    if (nameBadge) nameBadge.textContent = displayName;
    if (welcomeBadge) welcomeBadge.textContent = displayName;

    await loadAdminData(adminUser.id);

    const adminChannel = window.db
      .channel('admin-dash-rt')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings' }, () => {
        loadAdminData(adminUser.id);
      })
      .subscribe();
    window.HKP?.registerRealtimeChannel?.(adminChannel);
  });
});

async function loadAdminData(userId) {
  let bookings = [], customers = [], agents = [];

  if (window.db && userId) {
    try {
      const [bRes, uRes, aRes] = await Promise.all([
        window.db.from('bookings').select('*').order('created_at', { ascending: false }),
        window.db.from('profiles').select('*').eq('role', 'customer'),
        window.db.from('profiles').select('id, full_name, email, phone').eq('role', 'agent')
      ]);
      if (bRes.data) bookings = bRes.data;
      if (uRes.data) customers = uRes.data;
      if (aRes.data) agents = aRes.data;
      if (window.HKP?.hydrateBookingServices) await window.HKP.hydrateBookingServices(bookings);
    } catch (e) { console.warn('Supabase admin stats error:', e); }
  }

  renderAdminStats(bookings, customers, agents);
  renderStatusChart(bookings);
  renderAdminRecentBookings(bookings);
}

function renderAdminStats(bookings, customers, agents) {
  const norm = b => window.HKP?.normalizeBookingStatus ? window.HKP.normalizeBookingStatus(b) : (b.booking_status || '');
  const totalCust = customers.length || 0;
  const totalAg = agents.length || 0;
  const totalBk = bookings.length;

  const pendingBk = bookings.filter(b => norm(b) === 'Pending Confirmation').length;
  const confirmedBk = bookings.filter(b => norm(b) === 'Confirmed').length;
  const completedBk = bookings.filter(b => norm(b) === 'Completed').length;
  const rejectedBk = bookings.filter(b => norm(b) === 'Rejected').length;

  // Revenue only from Completed or Paid bookings (never Pending, Rejected, or Cancelled)
  const totalRev = bookings
    .filter(b => {
      const st = norm(b);
      const pay = String(b.payment_status || '').toLowerCase();
      return st === 'Completed' || (pay === 'paid' && st !== 'Cancelled' && st !== 'Rejected');
    })
    .reduce((sum, b) => sum + parseFloat(window.HKP?.getBookingAmount ? window.HKP.getBookingAmount(b) : (b.service_price || 0)), 0);

  const el = id => document.getElementById(id);
  if (el('admin-stat-customers')) el('admin-stat-customers').textContent = totalCust;
  if (el('admin-stat-agents')) el('admin-stat-agents').textContent = totalAg;
  if (el('admin-stat-bookings')) el('admin-stat-bookings').textContent = totalBk;
  if (el('admin-stat-pending')) el('admin-stat-pending').textContent = pendingBk;
  if (el('admin-stat-confirmed')) el('admin-stat-confirmed').textContent = confirmedBk;
  if (el('admin-stat-completed')) el('admin-stat-completed').textContent = completedBk;
  if (el('admin-stat-rejected')) el('admin-stat-rejected').textContent = rejectedBk;
  if (el('admin-stat-revenue')) el('admin-stat-revenue').textContent = '₹' + totalRev.toLocaleString('en-IN');
}

function renderStatusChart(bookings) {
  const chart = document.getElementById('admin-status-chart');
  const legend = document.getElementById('admin-status-chart-legend');
  if (!chart || !legend) return;

  const norm = b => window.HKP?.normalizeBookingStatus ? window.HKP.normalizeBookingStatus(b) : (b.booking_status || '');
  const buckets = [
    { label: 'Pending', count: bookings.filter(b => norm(b) === 'Pending Confirmation').length, color: '#EA580C' },
    { label: 'Confirmed', count: bookings.filter(b => norm(b) === 'Confirmed').length, color: '#16A34A' },
    { label: 'In Progress', count: bookings.filter(b => norm(b) === 'In Progress').length, color: '#0D9F91' },
    { label: 'Completed', count: bookings.filter(b => norm(b) === 'Completed').length, color: '#2563EB' },
    { label: 'Rejected', count: bookings.filter(b => norm(b) === 'Rejected').length, color: '#DC2626' },
    { label: 'Cancelled', count: bookings.filter(b => norm(b) === 'Cancelled').length, color: '#64748B' }
  ];
  const max = Math.max(1, ...buckets.map(b => b.count));

  chart.innerHTML = buckets.map(b => {
    const pct = Math.max(8, Math.round((b.count / max) * 100));
    return `<div class="bar" title="${b.label}: ${b.count}" style="height:${pct}%;background:${b.color};display:flex;align-items:flex-start;justify-content:center;padding-top:6px;color:#fff;font-weight:800;font-size:0.85rem;">${b.count}</div>`;
  }).join('');

  legend.innerHTML = buckets.map(b => `
    <span style="display:inline-flex;align-items:center;gap:6px;">
      <span style="width:10px;height:10px;border-radius:3px;background:${b.color};display:inline-block;"></span>
      ${b.label} (${b.count})
    </span>
  `).join('');
}

function renderAdminRecentBookings(bookings) {
  const tbody = document.getElementById('admin-recent-bookings-tbody');
  if (!tbody) return;

  if (!bookings.length) {
    tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;padding:20px;color:#607D9B;">No platform bookings recorded yet.</td></tr>';
    return;
  }

  tbody.innerHTML = bookings.slice(0, 10).map(b => {
    const bId = b.booking_number || b.id?.substring(0, 8).toUpperCase() || 'N/A';
    const cust = b.customer_name || 'Customer';
    const svc = window.HKP?.getBookingServiceTitle ? window.HKP.getBookingServiceTitle(b) : (b.service_name || 'Service');
    const ag = b.agent_name || (b.agent_id ? 'Assigned' : 'Unassigned');
    const dt = `${b.booking_date || '—'}${b.booking_time ? ' • ' + b.booking_time : ''}`;
    const price = window.HKP?.getBookingAmount ? window.HKP.getBookingAmount(b) : (b.service_price || b.price || '0');
    const normStatus = window.HKP?.normalizeBookingStatus ? window.HKP.normalizeBookingStatus(b) : (b.booking_status || 'Pending Confirmation');
    const badgeHtml = window.HKP?.renderBookingStatusBadge ? window.HKP.renderBookingStatusBadge(normStatus) : `<span class="status-badge">${escapeHtml(normStatus)}</span>`;
    return `<tr>
      <td><strong>#${escapeHtml(bId)}</strong></td>
      <td>${escapeHtml(cust)}</td>
      <td>${escapeHtml(svc)}</td>
      <td>${escapeHtml(ag)}</td>
      <td>${escapeHtml(dt)}</td>
      <td>₹${Number(price).toLocaleString('en-IN')}</td>
      <td>${badgeHtml}</td>
      <td><a href="bookings.html" class="btn btn-outline btn-xs">Manage</a></td>
    </tr>`;
  }).join('');
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}
