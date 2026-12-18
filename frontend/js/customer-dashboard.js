// ============================================================
// CLEANORA — Customer Dashboard (Supabase)
// Full Supabase integration: auth guard, live stats,
// real-time recent bookings, booking tracker widget
// ============================================================

(function () {
  'use strict';

  const esc = v => String(v ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ── Element helpers ─────────────────────────────────────
  const el = id => document.getElementById(id);

  // ── Today's date ──────────────────────────────────────
  function setTodayDate() {
    const d = el('cd-today-date');
    if (d) d.textContent = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  // ── Mobile sidebar toggle ─────────────────────────────
  function initSidebar() {
    const hamburger = el('cd-hamburger');
    const sidebar = el('cd-sidebar');
    const overlay = el('cd-overlay');
    if (!hamburger || !sidebar) return;

    function openSidebar() {
      sidebar.classList.add('open');
      overlay.classList.add('show');
      hamburger.setAttribute('aria-expanded', 'true');
    }
    function closeSidebar() {
      sidebar.classList.remove('open');
      overlay.classList.remove('show');
      hamburger.setAttribute('aria-expanded', 'false');
    }

    hamburger.addEventListener('click', () =>
      sidebar.classList.contains('open') ? closeSidebar() : openSidebar());
    overlay.addEventListener('click', closeSidebar);

    // Close on nav link click (mobile)
    sidebar.querySelectorAll('a').forEach(a => a.addEventListener('click', closeSidebar));
  }

  // ── Logout ────────────────────────────────────────────
  function initLogout() {
    el('cd-logout-btn')?.addEventListener('click', () => window.HKP?.logout?.());
  }

  // ── Update UI with user data ──────────────────────────
  function updateUserUI(user) {
    if (!user) return;
    const name = user.full_name || user.name || 'there';
    const firstName = name.split(' ')[0];

    const welcomeName = el('cd-welcome-name');
    if (welcomeName) welcomeName.textContent = firstName;

    const topbarName = el('cd-topbar-name');
    if (topbarName) topbarName.textContent = firstName;

    // Avatar initials or image
    const avatarWrap = el('cd-avatar-wrap');
    const initials = el('cd-avatar-initials');
    if (avatarWrap && user.profile_image) {
      avatarWrap.innerHTML = `<img src="${esc(user.profile_image)}" alt="${esc(firstName)}" />`;
    } else if (initials) {
      initials.textContent = (name[0] || 'U').toUpperCase();
    }
  }

  // ── Status class helper ───────────────────────────────
  function statusBadgeClass(status) {
    const s = String(status || '').toLowerCase().replace(/\s+/g, '-');
    const map = {
      'pending': 'sb-pending',
      'pending-confirmation': 'sb-pending',
      'confirmed': 'sb-confirmed', 'booking-confirmed': 'sb-confirmed',
      'agent-assigned': 'sb-assigned', 'provider-assigned': 'sb-assigned', 'assigned': 'sb-assigned',
      'in-progress': 'sb-in-progress', 'work-started': 'sb-in-progress',
      'completed': 'sb-completed', 'work-completed': 'sb-completed',
      'cancelled': 'sb-cancelled', 'canceled': 'sb-cancelled',
      'rejected': 'sb-rejected'
    };
    return map[s] || 'sb-pending';
  }

  // ── Render stat cards ─────────────────────────────────
  function renderStats(bookings) {
    const total = bookings.length;
    const pending  = bookings.filter(b => window.HKP.isBookingPending(b));
    const upcoming = bookings.filter(b => window.HKP.isBookingUpcoming(b));
    const completed = bookings.filter(b => window.HKP.isBookingCompleted(b));

    if (el('stat-total'))    el('stat-total').textContent    = total;
    if (el('stat-upcoming')) el('stat-upcoming').textContent = upcoming.length;
    if (el('stat-completed'))el('stat-completed').textContent = completed.length;
    if (el('stat-pending'))  el('stat-pending').textContent  = pending.length;

    // Sub-labels
    if (el('stat-total-sub')) {
      el('stat-total-sub').textContent = total === 0 ? 'No bookings yet' :
        `${total} booking${total !== 1 ? 's' : ''} placed`;
      el('stat-total-sub').className = 'cd-stat-sub positive';
    }
    if (el('stat-upcoming-sub')) {
      if (upcoming.length > 0) {
        const next = upcoming.find(b => b.booking_date) || upcoming[0];
        const dt = next?.booking_date
          ? new Date(next.booking_date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })
          : 'Soon';
        el('stat-upcoming-sub').textContent = `Next: ${dt}`;
        el('stat-upcoming-sub').className = 'cd-stat-sub info-color';
      } else {
        el('stat-upcoming-sub').textContent = 'No upcoming bookings';
        el('stat-upcoming-sub').className = 'cd-stat-sub';
      }
    }
    if (el('stat-completed-sub')) {
      el('stat-completed-sub').textContent = completed.length > 0 ? '★ All completed!' : 'None yet';
      el('stat-completed-sub').className = completed.length > 0 ? 'cd-stat-sub positive' : 'cd-stat-sub';
    }
  }

  // ── Render recent bookings ────────────────────────────
  function renderRecentBookings(bookings) {
    const container = el('cd-recent-bookings');
    if (!container) return;

    if (!bookings.length) {
      container.innerHTML = `
        <div class="cd-empty">
          <i class="fa-regular fa-calendar-xmark"></i>
          <p>You haven't booked any services yet.</p>
          <a href="book-service.html" class="cd-empty-btn">
            <i class="fa-solid fa-plus"></i> Book Your First Service
          </a>
        </div>`;
      return;
    }

    const recent = bookings.slice(0, 5);
    container.innerHTML = recent.map(b => {
      const title  = window.HKP.getBookingServiceTitle(b) || 'Service';
      const status = window.HKP.normalizeBookingStatus(b);
      const badgeCls = statusBadgeClass(status);
      const dateStr = b.booking_date
        ? new Date(b.booking_date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
        : '—';
      const timeStr = b.booking_time || '—';
      const location = b.address || b.city || 'Service location';
      const price = Number(b.total_price || b.service_price || b.price || 0);
      const bookId = b.id || '';
      const catIcon = getCatIcon(b.service_category || b.service_name || '');

      let servicesCount = 0;
      let servicesList = b.services;
      if (typeof servicesList === 'string' && servicesList.startsWith('[')) {
        try { servicesList = JSON.parse(servicesList); } catch(e) {}
      }
      if (Array.isArray(servicesList)) {
        servicesCount = servicesList.length;
      }

      return `<div class="cd-booking-item" role="button" tabindex="0"
               onclick="window.location.href='booking-details.html?id=${encodeURIComponent(bookId)}'"
               onkeydown="if(event.key==='Enter')window.location.href='booking-details.html?id=${encodeURIComponent(bookId)}'">
        <div class="cd-bi-icon">${catIcon}</div>
        <div class="cd-bi-info">
          <div class="cd-bi-name">
            ${esc(title)}
            ${servicesCount > 1 ? `<span class="badge" style="background:#e6f6f5;color:#087F74;font-size:0.72rem;margin-left:6px;display:inline-block;">${servicesCount} Services</span>` : ''}
          </div>
          <div class="cd-bi-meta">
            <span><i class="fa-regular fa-calendar"></i> ${esc(dateStr)}</span>
            <span><i class="fa-solid fa-clock" style="color:#0D9F91;"></i> ${esc(timeStr)}</span>
            <span><i class="fa-solid fa-location-dot"></i> ${esc(String(location).substring(0,25))}${location.length > 25 ? '…' : ''}</span>
            <span><i class="fa-solid fa-user-check" style="color:#607D9B;"></i> ${esc(b.agent_name || 'Assignment Pending')}</span>
          </div>
        </div>
        <div class="cd-bi-right">
          <span class="sb ${badgeCls}">${esc(status)}</span>
          <span class="cd-bi-price">₹${price.toLocaleString('en-IN')}</span>
          <i class="fa-solid fa-chevron-right cd-bi-arr"></i>
        </div>
      </div>`;
    }).join('');
  }

  // ── Category icon helper ──────────────────────────────
  function getCatIcon(cat) {
    const c = String(cat).toLowerCase();
    if (c.includes('clean'))   return '<i class="fa-solid fa-broom"></i>';
    if (c.includes('garden'))  return '<i class="fa-solid fa-leaf"></i>';
    if (c.includes('laundry')) return '<i class="fa-solid fa-shirt"></i>';
    if (c.includes('shift') || c.includes('moving')) return '<i class="fa-solid fa-truck-moving"></i>';
    if (c.includes('event') || c.includes('house')) return '<i class="fa-solid fa-star"></i>';
    return '<i class="fa-solid fa-broom"></i>';
  }

  // ── Render booking tracker widget ─────────────────────
  function renderTracker(bookings) {
    const container = el('cd-tracker-content');
    if (!container) return;

    // find the most active booking
    const active = bookings.find(b =>
      !window.HKP.isBookingCompleted(b) && !window.HKP.isBookingCancelled(b)
    );

    if (!active) {
      container.innerHTML = `
        <p style="font-size:0.85rem;color:#607D9B;margin-bottom:12px;">
          No active service in progress.
        </p>
        <a href="book-service.html" class="cd-empty-btn" style="font-size:0.82rem;padding:7px 16px;">
          <i class="fa-solid fa-plus"></i> Book Now
        </a>`;
      return;
    }

    const status = window.HKP.normalizeBookingStatus(active);
    const title  = window.HKP.getBookingServiceTitle(active);
    const badgeCls = statusBadgeClass(status);
    const bookingNumber = active.booking_number || active.id?.substring(0,8).toUpperCase() || '—';
    const activeDate = active.booking_date ? new Date(active.booking_date).toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric' }) : '—';
    const activeTime = active.booking_time || '—';
    const activeDuration = window.HKP.getBookingDuration ? window.HKP.getBookingDuration(active) : (active.total_duration || active.service_option || '1–2 hours');
    const activeAddr = active.address || '—';
    const activeAgent = active.agent_name || (active.agent_id ? 'Assigned' : 'Assignment Pending');

    const STEPS = [
      'Booking Placed',
      'Confirmed by Agent',
      'Service In Progress',
      'Service Completed'
    ];
    const STATUS_IDX = {
      'Pending': 0, 'Pending Confirmation': 0,
      'Confirmed': 1, 'Booking Confirmed': 1,
      'In Progress': 2, 'Work Started': 2, 'Provider On The Way': 2, 'Provider Arrived': 2,
      'Completed': 3, 'Work Completed': 3
    };
    const currentIdx = STATUS_IDX[status] ?? 0;

    const cancelled = window.HKP.isBookingCancelled(active);
    const rejected  = String(status).toLowerCase() === 'rejected';

    let stepsHtml = '';
    if (cancelled || rejected) {
      stepsHtml = `<p style="color:#be123c;font-size:0.85rem;font-weight:600;padding:10px 0;">
        ✕ Booking ${cancelled ? 'Cancelled' : 'Rejected'}
      </p>`;
    } else {
      stepsHtml = STEPS.map((label, i) => {
        const done   = i < currentIdx;
        const activeStep = i === currentIdx;
        const cls = done ? 'done' : activeStep ? 'active' : '';
        return `<li class="cd-tracker-step ${cls}">
          <span class="cd-tracker-dot"></span>
          <span class="cd-tracker-label">${label}</span>
        </li>`;
      }).join('');
      stepsHtml = `<ul class="cd-tracker-steps">${stepsHtml}</ul>`;
    }

    container.innerHTML = `
      <div style="margin-bottom:12px;">
        <div style="font-size:0.75rem; color:#607D9B; font-weight:700; text-transform:uppercase;">ID: #${esc(bookingNumber)}</div>
        <div style="font-size:0.92rem;font-weight:700;color:#142D4A;margin:2px 0 6px;">${esc(title)}</div>
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
          <span class="sb ${badgeCls}">${esc(status)}</span>
          <span style="font-size:0.82rem; color:#0D9F91; font-weight:600;"><i class="fa-regular fa-clock"></i> ${esc(activeDuration)}</span>
        </div>
        <div style="font-size:0.8rem; color:#607D9B; line-height:1.4; background:#f8fafc; padding:8px 10px; border-radius:8px; border:1px solid #e2e8f0; margin-bottom:8px;">
          <div><strong>Date &amp; Slot:</strong> ${esc(activeDate)} • ${esc(activeTime)}</div>
          <div><strong>Address:</strong> ${esc(activeAddr.substring(0,35))}${activeAddr.length > 35 ? '…' : ''}</div>
          <div><strong>Assigned Professional:</strong> ${esc(activeAgent)}</div>
        </div>
      </div>
      ${stepsHtml}
      <a href="booking-details.html?id=${encodeURIComponent(active.id || '')}"
         style="display:inline-flex;align-items:center;gap:6px;margin-top:14px;font-size:0.82rem;font-weight:600;color:#0D9F91;text-decoration:none;">
        View Full Details <i class="fa-solid fa-arrow-right"></i>
      </a>`;
  }

  // ── Load unread notification count ───────────────────
  async function loadNotifCount(userId) {
    if (!window.db || !userId) return;
    try {
      const { count } = await window.db
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('recipient_id', userId)
        .eq('is_read', false);
      if (count && count > 0) {
        const dot = el('notif-dot');
        if (dot) dot.classList.add('has-notif');
      }
    } catch (e) { /* silent */ }
  }

  // ── Main init ─────────────────────────────────────────
  document.addEventListener('DOMContentLoaded', async () => {
    setTodayDate();
    initSidebar();
    initLogout();

    // Auth guard — redirect if not logged in
    if (!window.db) {
      const cached = window.HKP?.getUser();
      if (!cached) {
        window.location.replace('../auth.html?mode=login');
        return;
      }
      updateUserUI(cached);
      renderStats([]);
      renderRecentBookings([]);
      renderTracker([]);
      return;
    }

    const { data: { session } } = await window.db.auth.getSession();
    if (!session?.user) {
      const cached = window.HKP?.getUser();
      if (!cached) {
        window.location.replace('../auth.html?mode=login');
        return;
      }
      updateUserUI(cached);
      renderStats([]);
      renderRecentBookings([]);
      renderTracker([]);
      return;
    }

    const authUser = session.user;

    // Role redirect
    const { data: profile } = await window.db
      .from('profiles').select('*').eq('id', authUser.id).single()
      .catch(() => ({ data: null }));

    if (profile?.role === 'admin') { window.location.replace('../admin/dashboard.html'); return; }
    if (profile?.role === 'agent') { window.location.replace('../agent/dashboard.html'); return; }

    const hkpUser = profile
      ? { uid: authUser.id, id: authUser.id, email: profile.email || authUser.email,
          name: profile.full_name, full_name: profile.full_name,
          phone: profile.phone, role: profile.role, profile_image: profile.profile_image }
      : { uid: authUser.id, id: authUser.id, email: authUser.email,
          name: authUser.email?.split('@')[0], full_name: authUser.email?.split('@')[0], role: 'customer' };

    window.HKP?.setUser(hkpUser);
    updateUserUI(hkpUser);
    await loadNotifCount(authUser.id);

    // Fetch and render bookings
    async function fetchAndRender() {
      const recentContainer = el('cd-recent-bookings');
      const trackerContainer = el('cd-tracker-content');

      if (recentContainer) recentContainer.innerHTML = '<div class="cd-loading"><i class="fa-solid fa-spinner"></i>Loading bookings…</div>';
      if (trackerContainer) trackerContainer.innerHTML = '<div class="cd-loading"><i class="fa-solid fa-spinner"></i>Loading…</div>';

      try {
        const { data: bookings, error } = await window.db
          .from('bookings')
          .select('*')
          .eq('customer_id', authUser.id)
          .order('created_at', { ascending: false });

        if (error) throw error;
        const list = bookings || [];
        await window.HKP.hydrateBookingServices(list);
        renderStats(list);
        renderRecentBookings(list);
        renderTracker(list);
      } catch (err) {
        console.error('[Dashboard] Error loading bookings:', err);
        if (recentContainer) {
          recentContainer.innerHTML = `<div class="cd-empty">
            <i class="fa-solid fa-triangle-exclamation"></i>
            <p>Could not load bookings. Please try again.</p>
            <button onclick="location.reload()" class="cd-empty-btn" style="border:none;cursor:pointer;">
              <i class="fa-solid fa-rotate-right"></i> Retry
            </button>
          </div>`;
        }
        if (trackerContainer) trackerContainer.innerHTML = '<p style="font-size:0.85rem;color:#607D9B;">Could not load booking status.</p>';
        renderStats([]);
      }
    }

    await fetchAndRender();

    // Supabase Realtime — update dashboard on booking changes
    const channel = window.db
      .channel(`dashboard-${authUser.id}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'bookings',
        filter: `customer_id=eq.${authUser.id}`
      }, () => fetchAndRender())
      .subscribe();

    window.addEventListener('beforeunload', () => {
      try { window.db.removeChannel(channel); } catch (e) {}
    });

    // Auth notice from login redirect
    const notice = sessionStorage.getItem('hkp_auth_notice');
    if (notice) {
      sessionStorage.removeItem('hkp_auth_notice');
      const type = sessionStorage.getItem('hkp_auth_notice_type') || 'success';
      sessionStorage.removeItem('hkp_auth_notice_type');
      window.HKP?.showToast?.(notice, type);
    }
  });
})();
