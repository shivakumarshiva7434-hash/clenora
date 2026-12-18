// ============================================================
// CLEANORA — Agent Dashboard (Supabase + Realtime Confirmation)
// ============================================================
let _agentRefreshFn = null;
let _currentAgentProfile = null;
let _currentAgentUser = null;

document.addEventListener('DOMContentLoaded', async () => {
  const dateElem = document.getElementById('agent-today-date');
  if (dateElem) dateElem.textContent = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

  const mobileBtn = document.getElementById('agent-mobile-menu-btn');
  const sidebar = document.getElementById('agent-sidebar');
  if (mobileBtn && sidebar) mobileBtn.addEventListener('click', () => sidebar.classList.toggle('open'));

  document.querySelectorAll('[data-logout]').forEach(btn => {
    btn.addEventListener('click', e => { e.preventDefault(); window.HKP?.logout?.(); });
  });

  // Category filter tabs (All / New Booking Requests / Accepted / Rejected)
  document.getElementById('agent-category-tabs')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-agent-cat]');
    if (!btn) return;
    const cat = btn.dataset.agentCat;
    document.querySelectorAll('[data-agent-cat]').forEach(b => {
      const isSelected = b === btn;
      b.classList.toggle('btn-primary', isSelected);
      b.classList.toggle('btn-outline', !isSelected);
      b.style.background = isSelected ? '#0D9F91' : '';
      b.style.borderColor = isSelected ? '#0D9F91' : '';
      b.style.color = isSelected ? '#fff' : '';
    });
    const secPending = document.getElementById('agent-section-pending');
    const secAccepted = document.getElementById('agent-section-accepted');
    const secRejected = document.getElementById('agent-section-rejected');
    if (secPending) secPending.style.display = (cat === 'all' || cat === 'pending') ? 'block' : 'none';
    if (secAccepted) secAccepted.style.display = (cat === 'all' || cat === 'accepted') ? 'block' : 'none';
    if (secRejected) secRejected.style.display = (cat === 'all' || cat === 'rejected') ? 'block' : 'none';
  });

  if (!window.db) { updateAgentUI(window.HKP?.getUser()); return; }

  const { data: { session } } = await window.db.auth.getSession();
  if (!session?.user) { window.location.href = '../auth.html?mode=login'; return; }

  const authUser = session.user;
  const [{ data: profile }, { data: agentProfile }, { data: availRow }] = await Promise.all([
    window.db.from('profiles').select('*').eq('id', authUser.id).maybeSingle().then(r => r, () => ({ data: null })),
    window.db.from('agent_profiles').select('*').eq('id', authUser.id).maybeSingle().then(r => r, () => ({ data: null })),
    window.db.from('agent_availability').select('*').eq('agent_id', authUser.id).maybeSingle().then(r => r, () => ({ data: null }))
  ]);

  if (profile?.account_status === 'inactive') {
    await window.db.auth.signOut().catch(() => {});
    localStorage.removeItem('hkp_user');
    window.location.href = '../auth.html?mode=login';
    return;
  }

  const resolvedName = window.HKP?.resolveDisplayName
    ? window.HKP.resolveDisplayName(profile, authUser)
    : String(profile?.full_name || authUser.user_metadata?.full_name || authUser.email?.split('@')[0] || 'Agent').trim();

  const user = {
    uid: authUser.id, id: authUser.id,
    email: profile?.email || authUser.email,
    name: resolvedName,
    full_name: resolvedName,
    phone: profile?.phone || '',
    profileImage: profile?.profile_image || '',
    role: profile?.role || 'agent',
    rating: agentProfile?.rating
  };

  if (user.role === 'admin') { window.location.href = '../admin/dashboard.html'; return; }
  if (user.role === 'customer') { window.location.href = '../customer/dashboard.html'; return; }

  _currentAgentUser = user;
  _currentAgentProfile = agentProfile || {};
  window.HKP?.setUser(user);
  updateAgentUI(user);

  // Surface setup warnings only when actual Supabase records for services or availability are missing
  const setupAlert = document.getElementById('agent-setup-alert');
  if (setupAlert) {
    const warnings = [];
    const hasSavedCategories = Array.isArray(agentProfile?.service_categories) && agentProfile.service_categories.length > 0;
    const hasSavedServices = Array.isArray(agentProfile?.services) && agentProfile.services.length > 0;
    const servicesSaved = hasSavedCategories || hasSavedServices;

    const apAvail = agentProfile?.availability
      ? (typeof agentProfile.availability === 'string'
          ? (() => { try { return JSON.parse(agentProfile.availability); } catch (e) { return {}; } })()
          : agentProfile.availability)
      : null;

    const hasNormalizedAvail = Boolean(
      availRow && Array.isArray(availRow.working_days) && availRow.working_days.length > 0
      && Array.isArray(availRow.time_slots) && availRow.time_slots.length > 0
    );
    const hasProfileAvail = Boolean(
      apAvail && Array.isArray(apAvail.workingDays) && apAvail.workingDays.length > 0
      && Array.isArray(apAvail.slots) && apAvail.slots.length > 0
    );
    const availabilitySaved = hasNormalizedAvail || hasProfileAvail;

    if (!servicesSaved) {
      warnings.push('No service categories are saved in your profile yet. Go to <a href="profile.html" style="color:#0D9F91;font-weight:700;">My Service Categories in Profile</a> and click Save Services.');
    }
    if (!availabilitySaved) {
      warnings.push('Your working schedule is not configured yet. Go to <a href="availability.html" style="color:#0D9F91;font-weight:700;">Availability</a> to set working days, hours, and time slots.');
    }

    if (warnings.length > 0) {
      setupAlert.style.display = 'block';
      setupAlert.style.background = '#FFFBEB';
      setupAlert.style.border = '1px solid #FDE68A';
      setupAlert.style.color = '#92400E';
      setupAlert.innerHTML = `<i class="fa-solid fa-triangle-exclamation" style="color:#D97706;"></i> <strong>Agent Account Notice:</strong><br>${warnings.join('<br>')}`;
    } else {
      setupAlert.style.display = 'none';
      setupAlert.innerHTML = '';
    }
  }

  // Bell notifications dropdown
  async function loadAgentNotifications() {
    try {
      const { data: notifs } = await window.db.from('notifications')
        .select('*').eq('recipient_id', user.uid).order('created_at', { ascending: false }).limit(12);
      const list = notifs || [];
      const unread = list.filter(n => !n.is_read).length;
      const badge = document.getElementById('agent-bell-badge');
      const listEl = document.getElementById('agent-notif-list');
      if (badge) {
        badge.textContent = unread;
        badge.hidden = unread === 0;
      }
      if (listEl) {
        listEl.innerHTML = list.length ? list.map(n => `
          <div style="padding:12px 16px;border-bottom:1px solid #F3FAF9;font-size:0.82rem;${n.is_read ? '' : 'background:#F0FDF9;border-left:3px solid #0D9F91;'}">
            <div style="font-weight:700;color:#142D4A;">${escapeHtml(n.title)}</div>
            <div style="color:#607D9B;margin-top:2px;">${escapeHtml(n.message)}</div>
          </div>`).join('') : '<div style="padding:16px;text-align:center;color:#607D9B;font-size:0.82rem;">No notifications yet</div>';
      }
    } catch (e) {}
  }

  document.getElementById('agent-bell-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    const dd = document.getElementById('agent-notif-dropdown');
    if (dd) dd.style.display = dd.style.display === 'block' ? 'none' : 'block';
  });
  document.addEventListener('click', () => {
    const dd = document.getElementById('agent-notif-dropdown');
    if (dd) dd.style.display = 'none';
  });
  document.getElementById('agent-mark-read')?.addEventListener('click', async () => {
    try {
      await window.db.from('notifications').update({ is_read: true }).eq('recipient_id', user.uid).eq('is_read', false);
      loadAgentNotifications();
    } catch (e) {}
  });

  await loadAgentNotifications();

  _agentRefreshFn = async () => {
    await loadAgentBookings(user, agentProfile);
    await loadAgentNotifications();
  };
  await _agentRefreshFn();

  // Supabase Realtime subscriptions filtered by agent_id and notifications recipient_id
  const agentChannel = window.db
    .channel(`agent-dash-${user.uid}`)
    .on('postgres_changes', {
      event: '*', schema: 'public', table: 'bookings',
      filter: `agent_id=eq.${user.uid}`
    }, (payload) => {
      if (payload?.eventType === 'INSERT') {
        window.HKP?.showToast?.('New booking request received!', 'info');
      }
      _agentRefreshFn();
    })
    .on('postgres_changes', {
      event: 'INSERT', schema: 'public', table: 'notifications',
      filter: `recipient_id=eq.${user.uid}`
    }, () => {
      window.HKP?.showToast?.('You have a new booking notification!', 'info');
      _agentRefreshFn();
    })
    .subscribe();

  window.HKP?.registerRealtimeChannel?.(agentChannel);
});

function updateAgentUI(user) {
  if (!user) return;
  const displayName = window.HKP?.resolveDisplayName
    ? window.HKP.resolveDisplayName(user)
    : String(user.full_name || user.name || 'Agent').trim();
  const welcomeElem = document.getElementById('agent-welcome-name');
  const navNameElem = document.getElementById('agent-nav-name');
  const navAvatarElem = document.getElementById('agent-nav-avatar');
  if (welcomeElem) welcomeElem.textContent = displayName;
  if (navNameElem) navNameElem.textContent = displayName;
  if (navAvatarElem && user.profileImage) navAvatarElem.src = user.profileImage;
  if (user.rating) {
    const rElem = document.getElementById('agent-avg-rating');
    if (rElem) rElem.textContent = parseFloat(user.rating).toFixed(1);
  }
}

function formatReadableDate(dateStr) {
  if (!dateStr) return 'TBD';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return String(dateStr);
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
}

async function loadAgentBookings(user) {
  if (!window.db || !user) return;
  let bookings = [];
  try {
    // Fetch bookings assigned directly to this agent OR unassigned bookings this agent is eligible for
    const [{ data: assigned }, { data: eligible }] = await Promise.all([
      window.db.from('bookings').select('*').eq('agent_id', user.uid).order('created_at', { ascending: false }),
      window.db.from('bookings').select('*').is('agent_id', null).contains('eligible_agent_ids', [user.uid]).order('created_at', { ascending: false })
    ]);
    const merged = new Map();
    (assigned || []).forEach(b => merged.set(b.id, b));
    (eligible || []).forEach(b => { if (!merged.has(b.id)) merged.set(b.id, b); });
    bookings = [...merged.values()];
    if (window.HKP?.hydrateBookingServices) await window.HKP.hydrateBookingServices(bookings);
  } catch (err) { console.warn('Agent bookings load error:', err); }

  const agentUid = user.uid;

  // Category 1: New Booking Requests (Pending)
  const pendingRequests = bookings.filter(b =>
    window.HKP.normalizeBookingStatus(b) === 'Pending Confirmation'
    && (b.agent_id === agentUid || (!b.agent_id && (b.eligible_agent_ids || []).includes(agentUid)))
  );

  // Category 2: Accepted Bookings (Confirmed / In Progress / Completed for stats)
  const assignedJobs = bookings.filter(b => b.agent_id === agentUid && window.HKP.normalizeBookingStatus(b) !== 'Pending Confirmation');
  const acceptedBookings = assignedJobs.filter(b => {
    const st = window.HKP.normalizeBookingStatus(b);
    return st === 'Confirmed' || st === 'In Progress';
  });

  // Category 3: Rejected Bookings
  const rejectedBookings = bookings.filter(b =>
    window.HKP.normalizeBookingStatus(b) === 'Rejected'
    && (b.agent_id === agentUid || b.rejected_by_agent_id === agentUid)
  );

  // Update category count badges
  const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = String(val); };
  setTxt('agent-count-pending', pendingRequests.length);
  setTxt('agent-tab-count-pending', pendingRequests.length);
  setTxt('agent-count-accepted', acceptedBookings.length);
  setTxt('agent-tab-count-accepted', acceptedBookings.length);
  setTxt('agent-count-rejected', rejectedBookings.length);
  setTxt('agent-tab-count-rejected', rejectedBookings.length);

  renderAgentStats(assignedJobs);
  renderPendingRequests(pendingRequests);
  renderActiveJobs(acceptedBookings);
  renderRejectedBookings(rejectedBookings);
}

function renderAgentStats(jobs) {
  const todayStr = new Date().toISOString().split('T')[0];
  const todayJobs = jobs.filter(b => (b.booking_date || '').startsWith(todayStr) || window.HKP.normalizeBookingStatus(b) === 'In Progress');
  const upcomingJobs = jobs.filter(b => ['Confirmed', 'In Progress'].includes(window.HKP.normalizeBookingStatus(b)));
  const completedJobs = jobs.filter(b => window.HKP.isBookingCompleted(b));
  const totalEarnings = completedJobs.reduce((sum, b) => sum + parseFloat(window.HKP.getBookingAmount(b) || 0) * 0.85, 0);

  const el = id => document.getElementById(id);
  if (el('agent-stat-today')) el('agent-stat-today').textContent = todayJobs.length;
  if (el('agent-stat-upcoming')) el('agent-stat-upcoming').textContent = upcomingJobs.length;
  if (el('agent-stat-completed')) el('agent-stat-completed').textContent = completedJobs.length;
  if (el('agent-stat-earnings')) el('agent-stat-earnings').textContent = '₹' + totalEarnings.toLocaleString('en-IN');
}

function renderPendingRequests(requests) {
  const container = document.getElementById('agent-requests-container');
  if (!container) return;
  if (!requests.length) {
    container.innerHTML = '<div class="empty-state-card"><i class="fa-solid fa-clipboard-check" style="font-size:2rem;color:#94a3b8;margin-bottom:8px;"></i><p style="color:#64748b;font-weight:500;">No new booking requests awaiting confirmation.</p></div>';
    return;
  }

  container.innerHTML = requests.map(b => {
    const bookingRef = b.booking_number || b.id?.substring(0, 8).toUpperCase();
    const svcList = window.HKP.getBookingServicesArray ? window.HKP.getBookingServicesArray(b) : [];
    const catsList = window.HKP.getBookingCategories ? window.HKP.getBookingCategories(b) : [];
    const servicesText = window.HKP.getBookingServiceTitle(b) || 'Service Job';
    const price = Number(window.HKP.getBookingAmount(b) || 0);
    const statusBadge = window.HKP.renderBookingStatusBadge ? window.HKP.renderBookingStatusBadge('Pending') : '<span class="badge">Pending</span>';

    const categoriesBadgesHtml = catsList.length
      ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin:6px 0 8px;">${catsList.map(c => `<span style="background:#e6f6f5;color:#087F74;border:1px solid #a5e4df;font-size:0.74rem;font-weight:700;padding:2px 9px;border-radius:12px;">${escapeHtml(c)}</span>`).join('')}</div>`
      : '';

    const servicesBreakdownHtml = svcList.length > 0
      ? `<div style="margin:8px 0;padding:10px 12px;background:#fff;border:1px solid #E1ECEF;border-radius:8px;">
          <div style="font-size:0.74rem;font-weight:800;color:#607D9B;text-transform:uppercase;margin-bottom:6px;">Selected Services (${svcList.length})</div>
          ${svcList.map(s => `
            <div style="display:flex;justify-content:space-between;align-items:center;font-size:0.86rem;padding:3px 0;border-bottom:1px dashed #F3FAF9;">
              <span><strong>${escapeHtml(s.name)}</strong> <small style="color:#607D9B;">(${escapeHtml(s.category || 'Service')})</small></span>
              <span style="font-weight:700;color:#0D9F91;">${s.price > 0 ? '₹' + Number(s.price).toLocaleString('en-IN') : ''}</span>
            </div>
          `).join('')}
        </div>`
      : '';

    return `
      <div class="agent-request-card" id="req-card-${b.id}" style="flex-direction:column;align-items:stretch;border:1px solid #E1ECEF;border-left:4px solid #EA580C;border-radius:14px;padding:18px;margin:12px 0;background:#fff;box-shadow:0 4px 14px rgba(20,45,74,0.05);">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;margin-bottom:6px;">
          <div>
            <div style="font-size:0.75rem;font-weight:800;color:#EA580C;letter-spacing:0.04em;text-transform:uppercase;">NEW BOOKING REQUEST • #${escapeHtml(bookingRef)}</div>
            <h4 style="margin:3px 0 0;color:#142D4A;font-size:1.08rem;">${escapeHtml(servicesText)}</h4>
            ${categoriesBadgesHtml}
          </div>
          <div style="display:flex;align-items:center;gap:10px;">
            ${statusBadge}
            <span class="price-tag" style="background:#e6f6f5;color:#087F74;padding:4px 12px;border-radius:20px;font-weight:800;">Total: ₹${price.toLocaleString('en-IN')}</span>
          </div>
        </div>
        ${servicesBreakdownHtml}
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:8px 16px;font-size:0.88rem;color:#142D4A;background:#F3FAF9;padding:12px 14px;border-radius:10px;border:1px solid #E1ECEF;">
          <div><i class="fa-regular fa-user" style="color:#0D9F91;width:18px;"></i> <strong>Customer:</strong> ${escapeHtml(b.customer_name || 'Customer')}</div>
          <div><i class="fa-solid fa-phone" style="color:#0D9F91;width:18px;"></i> <strong>Phone:</strong> ${escapeHtml(b.customer_phone || 'Not provided')}</div>
          <div><i class="fa-regular fa-calendar" style="color:#0D9F91;width:18px;"></i> <strong>Date:</strong> ${escapeHtml(formatReadableDate(b.booking_date))}</div>
          <div><i class="fa-regular fa-clock" style="color:#0D9F91;width:18px;"></i> <strong>Time:</strong> ${escapeHtml(b.booking_time || '—')}</div>
          <div style="grid-column:1 / -1;"><i class="fa-solid fa-location-dot" style="color:#0D9F91;width:18px;"></i> <strong>Address:</strong> ${escapeHtml(b.address || b.city || 'Service location')}</div>
        </div>
        <div style="margin-top:10px;">
          <input type="text" id="reject-reason-${b.id}" placeholder="Optional reason if rejecting (e.g. Time slot unavailable)..." style="width:100%;padding:8px 12px;border:1px solid #E1ECEF;border-radius:8px;font-size:0.84rem;color:#142D4A;box-sizing:border-box;" />
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:flex-end;margin-top:12px;">
          <a href="booking-details.html?id=${encodeURIComponent(b.id)}" class="btn btn-outline btn-sm" style="padding:8px 14px;font-size:0.85rem;">View Details</a>
          <button type="button" class="btn btn-outline btn-sm" id="btn-reject-${b.id}" onclick="rejectAgentJob('${b.id}')" style="border-color:#DC2626;color:#DC2626;padding:8px 16px;font-weight:700;">
            <i class="fa-solid fa-xmark"></i> REJECT BOOKING
          </button>
          <button type="button" class="btn btn-primary btn-sm" id="btn-accept-${b.id}" onclick="acceptAgentJob('${b.id}')" style="background:#0D9F91;border-color:#0D9F91;color:#fff;padding:8px 18px;font-weight:700;">
            <i class="fa-solid fa-check"></i> ACCEPT BOOKING
          </button>
        </div>
      </div>`;
  }).join('');
}

function renderActiveJobs(jobs) {
  const container = document.getElementById('agent-active-jobs-container');
  if (!container) return;
  if (!jobs.length) {
    container.innerHTML = '<div class="empty-state-card"><i class="fa-solid fa-toolbox" style="font-size:2rem;color:#94a3b8;margin-bottom:8px;"></i><p style="color:#64748b;font-weight:500;">No accepted bookings right now.</p></div>';
    return;
  }
  container.innerHTML = jobs.map(b => {
    const currentStatus = window.HKP.normalizeBookingStatus(b);
    const badgeHtml = window.HKP.renderBookingStatusBadge ? window.HKP.renderBookingStatusBadge(currentStatus) : `<span>${escapeHtml(currentStatus)}</span>`;
    const price = Number(window.HKP.getBookingAmount(b) || 0);
    return `<div class="agent-active-job-card" id="job-card-${b.id}" style="border:1px solid #E1ECEF;border-left:4px solid #16A34A;border-radius:14px;padding:16px;margin:12px 0;background:#fff;">
      <div class="job-header" style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;">
        <div>
          <div style="font-size:0.75rem;color:#607D9B;font-weight:700;">Booking #${escapeHtml(b.booking_number || b.id?.substring(0,8).toUpperCase())}</div>
          <h4 style="margin:2px 0 4px;color:#142D4A;">${escapeHtml(window.HKP.getBookingServiceTitle(b) || 'Confirmed Service')}</h4>
          <span class="job-customer" style="font-size:0.86rem;color:#607D9B;">Customer: <strong>${escapeHtml(b.customer_name || 'Client')}</strong> (${escapeHtml(b.customer_phone || 'N/A')})</span>
        </div>
        <div style="text-align:right;">
          ${badgeHtml}
          <div style="font-weight:800;color:#087F74;margin-top:4px;">₹${price.toLocaleString('en-IN')}</div>
        </div>
      </div>
      <div style="font-size:0.85rem;color:#142D4A;margin:10px 0;">
        <div><i class="fa-regular fa-calendar" style="color:#0D9F91;"></i> ${escapeHtml(formatReadableDate(b.booking_date))} • <i class="fa-regular fa-clock" style="color:#0D9F91;"></i> ${escapeHtml(b.booking_time || '—')}</div>
        <div style="margin-top:4px;"><i class="fa-solid fa-location-dot" style="color:#0D9F91;"></i> ${escapeHtml(b.address || 'Service Location')}</div>
      </div>
      <div class="job-status-actions" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;border-top:1px solid #F3FAF9;padding-top:10px;">
        <a href="booking-details.html?id=${encodeURIComponent(b.id)}" class="btn btn-xs btn-outline">Details</a>
        <div class="btn-group-status" style="display:flex;gap:8px;flex-wrap:wrap;">
          ${currentStatus === 'Confirmed' ? `<button class="btn btn-xs btn-outline" onclick="updateJobStatus('${b.id}','In Progress')">Start Service (In Progress)</button>` : ''}
          <button class="btn btn-xs btn-success" onclick="updateJobStatus('${b.id}','Completed')" style="background:#0D9F91;color:#fff;border:none;"><i class="fa-solid fa-check"></i> Mark Completed</button>
        </div>
      </div>
    </div>`;
  }).join('');
}

function renderRejectedBookings(jobs) {
  const container = document.getElementById('agent-rejected-container');
  if (!container) return;
  if (!jobs.length) {
    container.innerHTML = '<div class="empty-state-card"><i class="fa-regular fa-circle-xmark" style="font-size:1.8rem;color:#94a3b8;margin-bottom:8px;"></i><p style="color:#64748b;font-weight:500;">No rejected booking requests.</p></div>';
    return;
  }
  container.innerHTML = jobs.map(b => {
    const bookingRef = b.booking_number || b.id?.substring(0, 8).toUpperCase();
    const price = Number(window.HKP.getBookingAmount(b) || 0);
    const reason = window.HKP.extractRejectionReason ? window.HKP.extractRejectionReason(b) : (b.rejection_reason || '');
    const badgeHtml = window.HKP.renderBookingStatusBadge ? window.HKP.renderBookingStatusBadge('Rejected') : '<span class="badge">Rejected</span>';
    return `<div style="border:1px solid #E1ECEF;border-left:4px solid #DC2626;border-radius:14px;padding:16px;margin:12px 0;background:#fff;">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;">
        <div>
          <div style="font-size:0.75rem;color:#607D9B;font-weight:700;">Booking #${escapeHtml(bookingRef)}</div>
          <h4 style="margin:2px 0 4px;color:#142D4A;">${escapeHtml(window.HKP.getBookingServiceTitle(b) || 'Service')}</h4>
          <div style="font-size:0.85rem;color:#607D9B;">Customer: ${escapeHtml(b.customer_name || 'Customer')} • ${escapeHtml(formatReadableDate(b.booking_date))} (${escapeHtml(b.booking_time || '—')})</div>
          ${reason ? `<div style="font-size:0.82rem;color:#DC2626;margin-top:4px;"><strong>Reason:</strong> ${escapeHtml(reason)}</div>` : ''}
        </div>
        <div style="text-align:right;">
          ${badgeHtml}
          <div style="font-weight:700;color:#607D9B;margin-top:4px;">₹${price.toLocaleString('en-IN')}</div>
        </div>
      </div>
    </div>`;
  }).join('');
}

window.acceptAgentJob = async function (bookingId) {
  if (!window.db) return;
  const acceptBtn = document.getElementById(`btn-accept-${bookingId}`);
  if (acceptBtn) { acceptBtn.disabled = true; acceptBtn.textContent = 'Accepting...'; }

  try {
    const { data: { session } } = await window.db.auth.getSession();
    const uid = session?.user?.id;
    if (!uid) throw new Error('Session expired. Please log in again.');

    const { data: fresh, error: fetchErr } = await window.db.from('bookings').select('*').eq('id', bookingId).single();
    if (fetchErr || !fresh) throw new Error('Booking not found.');

    // 1. Verify logged-in agent is assigned to this booking
    if (fresh.agent_id && fresh.agent_id !== uid) {
      throw new Error('Unauthorized: This booking is assigned to another agent.');
    }
    if (!fresh.agent_id && !(fresh.eligible_agent_ids || []).includes(uid)) {
      throw new Error('Unauthorized: You are not assigned to this booking.');
    }

    // 2. Verify booking status is pending
    if (window.HKP.normalizeBookingStatus(fresh) !== 'Pending Confirmation') {
      throw new Error('This booking is no longer pending confirmation.');
    }

    // 3. Check agent availability for the requested time slot
    const hasConflict = await window.HKP.isSlotBookedForAgent(uid, fresh.booking_date, fresh.booking_time, bookingId);
    if (hasConflict) {
      throw new Error(`Slot conflict: You already have a confirmed booking on ${fresh.booking_date} at ${fresh.booking_time}.`);
    }

    const { data: profile } = await window.db.from('profiles').select('full_name,phone,email,profile_image').eq('id', uid).single();
    const agentSpec = _currentAgentProfile?.specialization || (_currentAgentProfile?.services || []).join(', ');

    // 4. Use transactional PostgreSQL RPC first if deployed, fallback cleanly to schema-safe update
    let rpcHandled = false;
    try {
      const { data: rpcRes, error: rpcErr } = await window.db.rpc('accept_booking_slot', {
        p_booking_id: bookingId,
        p_agent_id: uid,
        p_agent_name: profile?.full_name || '',
        p_agent_phone: profile?.phone || '',
        p_agent_photo: profile?.profile_image || '',
        p_agent_specialization: agentSpec || ''
      });
      if (!rpcErr && rpcRes) {
        if (rpcRes.success === false) throw new Error(rpcRes.message || 'Could not confirm booking.');
        rpcHandled = true;
      }
    } catch (rpcEx) {
      if (rpcEx.message && (rpcEx.message.includes('Slot conflict') || rpcEx.message.includes('Unauthorized') || rpcEx.message.includes('no longer pending'))) {
        throw rpcEx;
      }
    }

    if (!rpcHandled) {
      const { error: updErr } = await window.HKP.updateBookingSafe(bookingId, {
        agent_id: uid,
        agent_name: profile?.full_name || '',
        agent_phone: profile?.phone || '',
        agent_email: profile?.email || '',
        agent_photo: profile?.profile_image || '',
        agent_specialization: agentSpec || '',
        agent_verified: true,
        booking_status: 'Confirmed',
        confirmed_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });
      if (updErr) throw updErr;

      await window.HKP.logBookingHistory(
        bookingId, 'Pending Confirmation', 'Confirmed', 'agent',
        profile?.full_name || 'Agent', '',
        `Slot confirmed for ${fresh.booking_date} at ${fresh.booking_time}`
      );
    }

    // 5. Notify the customer
    if (fresh.customer_id) {
      try {
        await window.db.from('notifications').insert([{
          recipient_id: fresh.customer_id,
          booking_id: bookingId,
          title: 'Booking Confirmed!',
          message: 'Your booking has been confirmed by the agent! You can now view your confirmed booking in My Bookings.',
          type: 'booking_confirmed',
          recipient_role: 'customer',
          is_read: false
        }]);
      } catch (nErr) { console.warn('Customer notify warning:', nErr.message); }
    }

    window.HKP?.showToast?.('Booking successfully accepted!', 'success');
    if (_agentRefreshFn) await _agentRefreshFn();
  } catch (e) {
    console.error('Accept booking error:', e);
    window.HKP?.showToast?.(e.message || 'Could not accept booking.', 'error');
    if (acceptBtn) {
      acceptBtn.disabled = false;
      acceptBtn.innerHTML = '<i class="fa-solid fa-check"></i> ACCEPT BOOKING';
    }
  }
};

window.rejectAgentJob = async function (bookingId) {
  if (!window.db) return;
  const reasonEl = document.getElementById(`reject-reason-${bookingId}`);
  const reason = (reasonEl?.value || '').trim() || 'Slot unavailable';

  const rejectBtn = document.getElementById(`btn-reject-${bookingId}`);
  if (rejectBtn) { rejectBtn.disabled = true; rejectBtn.textContent = 'Rejecting...'; }

  try {
    const { data: { session } } = await window.db.auth.getSession();
    const uid = session?.user?.id;
    if (!uid) throw new Error('Session expired.');

    const { data: fresh, error: fetchErr } = await window.db.from('bookings').select('*').eq('id', bookingId).single();
    if (fetchErr || !fresh) throw new Error('Booking not found.');

    // 1. Verify logged-in agent is assigned to this booking
    if (fresh.agent_id && fresh.agent_id !== uid) {
      throw new Error('Unauthorized: This booking belongs to another agent.');
    }
    if (!fresh.agent_id && !(fresh.eligible_agent_ids || []).includes(uid)) {
      throw new Error('Unauthorized: You are not assigned to this booking.');
    }

    // 2. Verify booking status is pending
    if (window.HKP.normalizeBookingStatus(fresh) !== 'Pending Confirmation') {
      throw new Error('Only pending booking requests can be rejected.');
    }

    const { data: profile } = await window.db.from('profiles').select('full_name').eq('id', uid).single();

    // 3. Try transactional PostgreSQL RPC first if deployed, fallback safely to direct update
    let rpcHandled = false;
    try {
      const { data: rpcRes, error: rpcErr } = await window.db.rpc('reject_booking_slot', {
        p_booking_id: bookingId,
        p_user_id: uid,
        p_user_role: 'agent',
        p_user_name: profile?.full_name || 'Agent',
        p_reason: reason
      });
      if (!rpcErr && rpcRes) {
        if (rpcRes.success === false) throw new Error(rpcRes.message || 'Could not reject booking.');
        rpcHandled = true;
      }
    } catch (rpcEx) {
      if (rpcEx.message && (rpcEx.message.includes('Unauthorized') || rpcEx.message.includes('no longer pending'))) {
        throw rpcEx;
      }
    }

    if (!rpcHandled) {
      const { error: updErr } = await window.HKP.updateBookingSafe(bookingId, {
        booking_status: 'Rejected',
        rejection_reason: reason,
        rejected_at: new Date().toISOString(),
        rejected_by_agent_id: uid,
        additional_instructions: `[REJECTION_REASON: ${reason}] ` + (fresh.additional_instructions || ''),
        updated_at: new Date().toISOString()
      });
      if (updErr) throw updErr;

      await window.HKP.logBookingHistory(
        bookingId, 'Pending Confirmation', 'Rejected', 'agent',
        profile?.full_name || 'Agent', reason,
        `Rejected by agent. Slot released on ${fresh.booking_date} at ${fresh.booking_time}`
      );
    }

    // 4. Notify customer
    if (fresh.customer_id) {
      try {
        await window.db.from('notifications').insert([{
          recipient_id: fresh.customer_id,
          booking_id: bookingId,
          title: 'Booking Request Rejected',
          message: 'Your booking request was rejected by the agent. Please select another available agent or time slot.',
          type: 'booking_rejected',
          recipient_role: 'customer',
          is_read: false
        }]);
      } catch (nErr) { console.warn('Customer notify warning:', nErr.message); }
    }

    window.HKP?.showToast?.('Booking request rejected successfully.', 'info');
    if (_agentRefreshFn) await _agentRefreshFn();
  } catch (e) {
    console.error('Reject booking error:', e);
    window.HKP?.showToast?.(e.message || 'Could not reject booking.', 'error');
    if (rejectBtn) {
      rejectBtn.disabled = false;
      rejectBtn.innerHTML = '<i class="fa-solid fa-xmark"></i> REJECT BOOKING';
    }
  }
};

window.updateJobStatus = async function (bookingId, newStatus) {
  if (!window.db) return;
  try {
    const updatePayload = { booking_status: newStatus, updated_at: new Date().toISOString() };
    if (newStatus === 'Completed') updatePayload.completed_at = new Date().toISOString();
    const { error } = await window.HKP.updateBookingSafe(bookingId, updatePayload);
    if (error) throw error;
    window.HKP?.showToast?.(`Booking status updated to ${newStatus}`, 'success');
    if (_agentRefreshFn) await _agentRefreshFn();
  } catch (e) {
    console.error(e);
    window.HKP?.showToast?.('Could not update status.', 'error');
  }
};

function escapeHtml(str) {
  if (!str) return '';
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}
