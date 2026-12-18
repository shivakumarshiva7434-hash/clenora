// ============================================================
// CLEANORA — Agent Bookings & Booking Details (Supabase)
// Handles: agent/booking-requests.html, agent/bookings.html,
//          agent/booking-details.html
// ============================================================
document.addEventListener('DOMContentLoaded', () => {
  if (!window.db) {
    const target = document.getElementById('agent-dashboard') || document.getElementById('agent-requests-tbody') || document.getElementById('agent-booking-details');
    if (target) target.innerHTML = '<div class="panel" role="alert">Supabase not configured.</div>';
    return;
  }

  const escapeHtml = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const statusOf = b => window.HKP.normalizeBookingStatus(b);
  const formatDate = b => window.HKP.formatBookingDateLabel(b);
  const formatTime = b => window.HKP.formatBookingTimeLabel(b);

  const loadAgentProfile = async (userId) => {
    const [{ data: profile }, { data: agentProfile }] = await Promise.all([
      window.db.from('profiles').select('*').eq('id', userId).single(),
      window.db.from('agent_profiles').select('*').eq('id', userId).single()
    ]);
    if (!agentProfile || agentProfile.status !== 'active' || agentProfile.approval_status !== 'approved') {
      throw new Error('Your professional profile must be approved and active before managing bookings.');
    }
    return {
      uid: userId,
      id: userId,
      name: profile?.full_name || '',
      email: profile?.email || '',
      phone: profile?.phone || '',
      services: agentProfile.services || [],
      service_categories: agentProfile.service_categories || [],
      specialization: agentProfile.specialization || '',
      approval_status: agentProfile.approval_status,
      status: agentProfile.status,
      rating: agentProfile.rating,
      total_reviews: agentProfile.total_reviews,
      experience: agentProfile.experience,
      profile_image: profile?.profile_image || '',
      availability: agentProfile.availability || {}
    };
  };

  const requireAgent = async (userId) => {
    if (!userId) { window.location.href = '../auth.html?mode=login'; return null; }
    try {
      const profile = await loadAgentProfile(userId);
      document.querySelectorAll('[data-agent-name]').forEach(el => { el.textContent = profile.name || 'Agent'; });
      return profile;
    } catch (error) {
      console.error('Agent authorization failed:', error);
      const target = document.getElementById('agent-dashboard') || document.getElementById('agent-requests-tbody') || document.getElementById('agent-booking-details');
      if (target) target.innerHTML = `<div class="panel" role="alert">${escapeHtml(error.message || 'Unable to verify this professional account.')}</div>`;
      return null;
    }
  };

  const bookingRow = (booking) => {
    const status = statusOf(booking);
    const badge = window.HKP.renderBookingStatusBadge ? window.HKP.renderBookingStatusBadge(status) : `<span class="badge info">${escapeHtml(status)}</span>`;
    return `
    <tr>
      <td><strong>${escapeHtml(booking.booking_number || booking.id?.substring(0,8).toUpperCase())}</strong></td>
      <td>
        ${escapeHtml(booking.customer_name || '—')}
        ${booking.customer_phone ? `<br><small style="color:#607D9B;"><i class="fa-solid fa-phone"></i> ${escapeHtml(booking.customer_phone)}</small>` : ''}
      </td>
      <td>
        <strong>${escapeHtml(window.HKP.getBookingServiceTitle(booking))}</strong>
        ${booking.service_category ? `<br><small style="color:#607D9B;">${escapeHtml(booking.service_category)}</small>` : ''}
      </td>
      <td>
        ${escapeHtml(formatDate(booking))}<br>
        <small style="color:#0D9F91; font-weight:600;"><i class="fa-regular fa-clock"></i> ${escapeHtml(formatTime(booking))}</small>
        ${window.HKP.getBookingDuration(booking) ? `<br><small style="color:#607D9B;">⏱ ${escapeHtml(window.HKP.getBookingDuration(booking))}</small>` : ''}
      </td>
      <td>${badge}</td>
      <td>
        <a class="btn btn-outline btn-sm" href="booking-details.html?id=${encodeURIComponent(booking.id)}">
          ${status === 'Pending Confirmation' ? 'Review &amp; Confirm' : 'View Details'}
        </a>
      </td>
    </tr>`;
  };

  const renderDashboard = async (profile) => {
    const dashboard = document.getElementById('agent-dashboard');
    const recent = document.getElementById('agent-booking-list');
    const requestBody = document.getElementById('agent-requests-tbody');
    const bookingsBody = document.getElementById('agent-bookings-tbody');
    if (!dashboard && !recent && !requestBody && !bookingsBody) return;

    const fetchBookings = async () => {
      const [{ data: assigned }, { data: pendingRequests }] = await Promise.all([
        window.db.from('bookings').select('*').eq('agent_id', profile.uid).order('created_at', { ascending: false }),
        window.db.from('bookings').select('*').is('agent_id', null).contains('eligible_agent_ids', [profile.uid]).order('created_at', { ascending: false })
      ]);
      const merged = new Map();
      (assigned || []).forEach(b => merged.set(b.id, b));
      (pendingRequests || []).forEach(b => { if (!merged.has(b.id)) merged.set(b.id, b); });
      const list = [...merged.values()];
      await window.HKP.hydrateBookingServices(list);
      return list;
    };

    const render = async () => {
      const bookings = await fetchBookings();
      // Pending requests assigned to this agent or eligible
      const requests = bookings.filter(b => {
        const s = statusOf(b);
        return s === 'Pending Confirmation';
      });
      // Confirmed, in progress or completed bookings
      const assigned = bookings.filter(b => b.agent_id === profile.uid && statusOf(b) !== 'Pending Confirmation');
      const active = assigned.filter(b => statusOf(b) === 'Confirmed' || statusOf(b) === 'In Progress');
      const completed = assigned.filter(b => statusOf(b) === 'Completed');

      if (dashboard) {
        dashboard.innerHTML = `<div class="dashboard-grid">
          <div class="stat-card"><div class="stat-label">Pending Confirmation</div><div class="stat-value" style="color:#D97706;">${requests.length}</div></div>
          <div class="stat-card"><div class="stat-label">Confirmed / In Progress</div><div class="stat-value" style="color:#0D9F91;">${active.length}</div></div>
          <div class="stat-card"><div class="stat-label">Completed Services</div><div class="stat-value" style="color:#16A34A;">${completed.length}</div></div>
        </div>`;
      }
      if (recent) {
        recent.innerHTML = requests.length
          ? requests.slice(0,5).map(b => `
            <article class="agent-request-card" style="display:flex; justify-content:space-between; align-items:center; padding:14px; border-bottom:1px solid var(--border);">
              <div>
                <strong>${escapeHtml(window.HKP.getBookingServiceTitle(b))}</strong>
                <div>Customer: ${escapeHtml(b.customer_name||'Customer')}</div>
                <small style="color:#0D9F91;"><i class="fa-regular fa-calendar"></i> ${escapeHtml(formatDate(b))} • <i class="fa-regular fa-clock"></i> ${escapeHtml(formatTime(b))}</small>
              </div>
              <a class="btn btn-primary btn-sm" href="booking-details.html?id=${encodeURIComponent(b.id)}" style="background:#0D9F91; border:none;">
                Review Request →
              </a>
            </article>`).join('')
          : '<div class="empty-state" style="padding:24px; text-align:center;">No pending service requests awaiting your confirmation.</div>';
      }
      if (requestBody) requestBody.innerHTML = requests.length ? requests.map(bookingRow).join('') : '<tr><td colspan="6" class="empty-state" style="text-align:center; padding:24px;">No pending service requests right now.</td></tr>';
      if (bookingsBody) bookingsBody.innerHTML = assigned.length ? assigned.map(bookingRow).join('') : '<tr><td colspan="6" class="empty-state" style="text-align:center; padding:24px;">No confirmed bookings yet.</td></tr>';
    };

    window._agentBookingDetailRefresh = render;
    await render();

    // Supabase Realtime synchronization
    const channel = window.db.channel(`agent-bookings-rt-${profile.uid}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings', filter: `agent_id=eq.${profile.uid}` }, () => {
        render();
      })
      .subscribe();
    window.HKP?.registerRealtimeChannel?.(channel);
  };

  const renderBookingDetails = async (profile) => {
    const root = document.getElementById('agent-booking-details');
    if (!root) return;
    const bookingId = new URLSearchParams(window.location.search).get('id');
    if (!bookingId) { root.innerHTML = '<div class="panel" role="alert">Missing booking ID.</div>'; return; }

    const render = async () => {
      const { data: booking, error } = await window.db.from('bookings').select('*').eq('id', bookingId).single();
      if (error || !booking) { root.innerHTML = '<div class="panel">Booking request not found.</div>'; return; }
      await window.HKP.hydrateBookingServices(booking);

      const assigned = booking.agent_id === profile.uid;
      const eligible = !booking.agent_id && (booking.eligible_agent_ids||[]).includes(profile.uid);
      if (!eligible && !assigned) {
        root.innerHTML = '<div class="panel" role="alert">Unauthorized access. This request is not assigned or available to your account.</div>';
        return;
      }

      // Mark notifications as read
      try {
        await window.db.from('notifications').update({ is_read: true }).eq('recipient_id', profile.uid).eq('booking_id', bookingId);
      } catch(e) { console.warn('Could not mark notifications read:', e); }

      const service = window.HKP.getBookingServiceTitle(booking);
      const currentStatus = statusOf(booking);
      const canRespond = currentStatus === 'Pending Confirmation' && (assigned || eligible);
      const badgeHtml = window.HKP.renderBookingStatusBadge ? window.HKP.renderBookingStatusBadge(currentStatus) : `<span class="badge info">${escapeHtml(currentStatus)}</span>`;
      const rejectionReason = window.HKP.extractRejectionReason ? window.HKP.extractRejectionReason(booking) : (booking.rejection_reason || '');

      // Multi services parse
      let servicesList = booking.services;
      if (typeof servicesList === 'string' && servicesList.startsWith('[')) {
        try { servicesList = JSON.parse(servicesList); } catch(e) {}
      }

      let servicesBreakdownHtml = '';
      if (Array.isArray(servicesList) && servicesList.length > 0) {
        servicesBreakdownHtml = `
          <div style="background:#f8fafc; border:1px solid var(--border); border-radius:10px; padding:14px; margin:14px 0;">
            <div style="font-weight:700; font-size:0.85rem; color:#607D9B; text-transform:uppercase; margin-bottom:8px;">
              <i class="fa-solid fa-layer-group" style="color:#0D9F91;"></i> Requested Services (${servicesList.length})
            </div>
            ${servicesList.map(s => `
              <div style="display:flex; justify-content:space-between; align-items:center; padding:6px 0; border-bottom:1px solid #e2e8f0;">
                <div>
                  <strong>${escapeHtml(s.name || s.title)}</strong>
                  <small style="color:#607D9B; display:block;">${escapeHtml(s.category || '')} • ⏱ ${escapeHtml(s.duration || '')}</small>
                </div>
                <div style="font-weight:700; color:#0D9F91;">
                  ₹${Number(s.price || 0).toLocaleString('en-IN')}
                </div>
              </div>
            `).join('')}
          </div>
        `;
      }

      const showField = (label, value, { phone=false, email=false, highlight=false }={}) => {
        if (value === undefined || value === null || String(value).trim() === '') return '';
        const text = escapeHtml(value);
        const linked = phone ? `<a href="tel:${text}" style="color:#0D9F91; font-weight:700;">${text}</a>` : email ? `<a href="mailto:${text}">${text}</a>` : text;
        return `<p style="margin:8px 0; ${highlight ? 'font-size:1.05rem;' : ''}"><strong>${escapeHtml(label)}:</strong> ${linked}</p>`;
      };

      root.innerHTML = `<section class="panel">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:10px; margin-bottom:16px;">
          <div>
            <h2 style="margin:0 0 4px;">${canRespond ? 'Incoming Booking Confirmation Request' : 'Booking Management Details'}</h2>
            <p style="margin:0; color:var(--muted); font-size:0.9rem;"><strong>Booking ID:</strong> ${escapeHtml(booking.booking_number || booking.id)}</p>
          </div>
          <div>
            ${badgeHtml}
          </div>
        </div>

        ${currentStatus === 'Rejected' ? `
          <div style="background:#FEF2F2; border:1px solid #FECACA; border-radius:10px; padding:14px; margin-bottom:16px; color:#991B1B;">
            <strong><i class="fa-solid fa-xmark"></i> Booking Rejected:</strong> ${rejectionReason ? escapeHtml(rejectionReason) : 'No reason specified'}
          </div>
        ` : ''}

        ${showField('Customer Name', booking.customer_name)}
        ${showField('Customer Phone', booking.customer_phone, { phone: true, highlight: true })}
        ${showField('Customer Email', booking.customer_email, { email: true })}
        ${showField('Service Category', booking.service_category)}
        ${showField('Service Title', service)}
        ${servicesBreakdownHtml}
        ${showField('Booking Date', formatDate(booking))}
        ${showField('Requested Time Slot', formatTime(booking), { highlight: true })}
        ${showField('Estimated Duration', window.HKP.getBookingDuration(booking))}
        ${showField('Customer Address', booking.address, { highlight: true })}
        ${showField('Customer Instructions', booking.additional_instructions)}
        ${showField('Total Price', '₹' + Number(booking.total_price || booking.service_price || 0).toLocaleString('en-IN'))}

        ${canRespond ? `
          <div style="background:#e6f6f5; border:1px solid #a5e4df; border-radius:12px; padding:18px; margin:20px 0;">
            <div style="display:flex; align-items:center; gap:8px; font-weight:700; color:#087F74; font-size:1.05rem; margin-bottom:8px;">
              <i class="fa-solid fa-calendar-check"></i> Professional Slot Confirmation Required
            </div>
            <p style="margin:0 0 16px; color:#142D4A; font-size:0.92rem; line-height:1.5;">
              The customer selected <strong>${escapeHtml(formatDate(booking))}</strong> at <strong>${escapeHtml(formatTime(booking))}</strong>.
              Please confirm whether you accept this appointment and can perform all selected services at this time slot, or reject if unavailable.
            </p>
            <div class="agent-booking-actions" style="display:flex; gap:12px; flex-wrap:wrap;">
              <button type="button" class="btn btn-primary" id="accept-booking" style="background:#0D9F91; border:none; padding:12px 24px; font-size:1rem; font-weight:700;">
                <i class="fa-solid fa-check"></i> Accept Booking &amp; Reserve Slot
              </button>
              <button type="button" class="btn btn-outline" id="reject-booking" style="border-color:#DC2626; color:#DC2626; padding:12px 24px; font-size:1rem; font-weight:700;">
                <i class="fa-solid fa-xmark"></i> Reject Booking...
              </button>
            </div>
          </div>
        ` : ''}

        ${assigned && currentStatus === 'Confirmed' ? `
          <div style="margin-top:24px; background:#f0faf8; border:1px solid #a5e4df; padding:18px; border-radius:12px;">
            <label style="display:block; margin-bottom:10px; font-weight:700; color:#142D4A; font-size:1rem;">
              <i class="fa-solid fa-bolt" style="color:#0D9F91;"></i> Service Progress Workflow:
            </label>
            <div class="btn-group-status" style="display:flex; gap:10px; flex-wrap:wrap;">
              <button class="btn btn-primary" style="background:#4F46E5; border:none; padding:10px 20px;" onclick="agentUpdateStatus('${bookingId}','In Progress')">
                <i class="fa-solid fa-play"></i> Start Service (In Progress)
              </button>
              <button class="btn btn-outline" style="border-color:#DC2626; color:#DC2626; padding:10px 20px;" onclick="agentPromptCancel('${bookingId}')">
                <i class="fa-solid fa-ban"></i> Cancel Booking
              </button>
            </div>
          </div>
        ` : ''}

        ${assigned && currentStatus === 'In Progress' ? `
          <div style="margin-top:24px; background:#f0fdf4; border:1px solid #bbf7d0; padding:18px; border-radius:12px;">
            <label style="display:block; margin-bottom:10px; font-weight:700; color:#16a34a; font-size:1rem;">
              <i class="fa-solid fa-spinner fa-spin"></i> Service is currently In Progress:
            </label>
            <button class="btn btn-primary" style="background:#16a34a; border:none; padding:12px 24px; font-size:1rem; font-weight:700;" onclick="agentUpdateStatus('${bookingId}','Completed')">
              <i class="fa-solid fa-check-double"></i> Mark Service as Completed ✓
            </button>
          </div>
        ` : ''}

        <div id="agent-booking-message" role="status" aria-live="polite" style="margin-top:14px; font-weight:600; font-size:0.95rem;"></div>

        <!-- Rejection Reason Modal -->
        <div id="agent-reject-modal" style="display:none; position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(20,45,74,0.6); z-index:9999; align-items:center; justify-content:center; padding:16px;">
          <div style="background:#fff; border-radius:16px; width:100%; max-width:480px; padding:24px; box-shadow:0 20px 40px rgba(0,0,0,0.25);">
            <h3 style="margin:0 0 8px; color:#DC2626; font-size:1.3rem;">
              <i class="fa-solid fa-circle-exclamation"></i> Reject Booking Request
            </h3>
            <p style="color:#607D9B; font-size:0.9rem; margin:0 0 16px;">
              Please provide a reason for rejecting this booking request. The customer will be notified and given the option to select another available slot.
            </p>
            <div style="margin-bottom:14px;">
              <label style="display:block; font-weight:600; font-size:0.88rem; margin-bottom:6px;">Select Common Reason</label>
              <select id="agent-reject-preset" style="width:100%; padding:10px; border:1px solid var(--border); border-radius:8px; font-family:inherit;">
                <option value="Slot already booked / Schedule conflict">Slot already booked / Schedule conflict</option>
                <option value="Location outside standard service radius">Location outside standard service radius</option>
                <option value="Personal emergency / Not available on this date">Personal emergency / Not available on this date</option>
                <option value="Equipment / Supplies unavailable for this service">Equipment / Supplies unavailable for this service</option>
                <option value="Other">Other (Type below)</option>
              </select>
            </div>
            <div style="margin-bottom:18px;">
              <label style="display:block; font-weight:600; font-size:0.88rem; margin-bottom:6px;">Detailed Explanation *</label>
              <textarea id="agent-reject-custom-reason" rows="3" placeholder="Provide additional details for customer..." style="width:100%; padding:10px; border:1px solid var(--border); border-radius:8px; font-family:inherit; box-sizing:border-box;">Slot already booked / Schedule conflict</textarea>
            </div>
            <div style="display:flex; justify-content:flex-end; gap:10px;">
              <button type="button" class="btn btn-outline" id="agent-reject-cancel">Cancel</button>
              <button type="button" class="btn btn-primary" id="agent-reject-confirm" style="background:#DC2626; border-color:#DC2626;">Confirm Rejection</button>
            </div>
          </div>
        </div>
      </section>`;

      const acceptBtn = root.querySelector('#accept-booking');
      const rejectBtn = root.querySelector('#reject-booking');
      const msgDiv = root.querySelector('#agent-booking-message');

      // Modal elements
      const rejectModal = root.querySelector('#agent-reject-modal');
      const rejectPreset = root.querySelector('#agent-reject-preset');
      const rejectCustom = root.querySelector('#agent-reject-custom-reason');
      const rejectCancel = root.querySelector('#agent-reject-cancel');
      const rejectConfirm = root.querySelector('#agent-reject-confirm');

      if (rejectPreset && rejectCustom) {
        rejectPreset.addEventListener('change', (e) => {
          if (e.target.value !== 'Other') {
            rejectCustom.value = e.target.value;
          } else {
            rejectCustom.value = '';
            rejectCustom.focus();
          }
        });
      }

      if (rejectBtn && rejectModal) {
        rejectBtn.addEventListener('click', () => {
          rejectModal.style.display = 'flex';
        });
      }

      if (rejectCancel && rejectModal) {
        rejectCancel.addEventListener('click', () => {
          rejectModal.style.display = 'none';
        });
      }

      // ── ACCEPT BOOKING HANDLER ──
      if (acceptBtn) {
        acceptBtn.addEventListener('click', async () => {
          acceptBtn.disabled = true;
          acceptBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Checking slot availability...';
          msgDiv.style.color = '#0D9F91';
          msgDiv.textContent = 'Verifying slot availability...';

          try {
            // 1. Fetch latest booking row
            const { data: fresh, error: freshErr } = await window.db
              .from('bookings').select('*').eq('id', bookingId).single();
            if (freshErr || !fresh) throw new Error('This booking record could not be found.');

            const freshStatus = statusOf(fresh);
            if (freshStatus !== 'Pending Confirmation') {
              throw new Error(`This booking is no longer pending confirmation (Status: ${freshStatus}).`);
            }

            // 2. CHECK SLOT CONFLICT: Ensure agent does NOT already have another booking on this date & time slot
            const hasConflict = await window.HKP.isSlotBookedForAgent(profile.uid, fresh.booking_date, fresh.booking_time, bookingId);
            if (hasConflict) {
              throw new Error(`Slot Conflict: You already have an active/confirmed booking on ${fresh.booking_date} at ${fresh.booking_time}. You cannot accept overlapping bookings.`);
            }

            // 3. Update booking status to Confirmed & reserve slot
            const updatePayload = {
              agent_id: profile.uid,
              agent_name: profile.name,
              agent_phone: profile.phone,
              agent_photo: profile.profile_image,
              agent_specialization: profile.specialization || (profile.services || []).join(', '),
              agent_experience: profile.experience,
              agent_verified: true,
              booking_status: 'Confirmed',
              rejection_reason: '',
              confirmed_at: new Date().toISOString(),
              updated_at: new Date().toISOString()
            };

            const { error: updateErr } = await window.HKP.updateBookingSafe(bookingId, updatePayload);

            if (updateErr) throw updateErr;

            // 4. Log to booking_history
            await window.HKP.logBookingHistory(
              bookingId,
              'Pending Confirmation',
              'Confirmed',
              'agent',
              profile.name,
              '',
              `Slot reserved on ${fresh.booking_date} at ${fresh.booking_time} by professional`
            );

            // 5. Notify customer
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
            } catch(nErr) { console.warn('Notification error:', nErr); }

            window.HKP?.showToast?.('Booking successfully accepted!', 'success');
            render();
          } catch (err) {
            console.error('Accept error:', err);
            msgDiv.style.color = '#DC2626';
            msgDiv.textContent = err.message || 'Unable to confirm booking.';
            acceptBtn.disabled = false;
            acceptBtn.innerHTML = '<i class="fa-solid fa-check"></i> Accept Booking &amp; Reserve Slot';
          }
        });
      }

      // ── REJECT BOOKING HANDLER ──
      if (rejectConfirm && rejectModal) {
        rejectConfirm.addEventListener('click', async () => {
          const reason = (rejectCustom.value || '').trim();
          if (!reason) {
            alert('Please provide a reason for rejecting this booking request.');
            return;
          }

          rejectConfirm.disabled = true;
          rejectConfirm.textContent = 'Processing rejection...';

          try {
            const { data: fresh, error: freshErr } = await window.db
              .from('bookings').select('*').eq('id', bookingId).single();
            if (freshErr || !fresh) throw new Error('Booking record not found.');
            if (statusOf(fresh) !== 'Pending Confirmation') {
              throw new Error(`Only pending booking requests can be rejected (Current status: ${statusOf(fresh)}).`);
            }

            // Update booking to Rejected, save rejection reason, timestamp, and release slot
            const updatePayload = {
              booking_status: 'Rejected',
              rejection_reason: reason,
              rejected_at: new Date().toISOString(),
              rejected_by_agent_id: profile.uid,
              additional_instructions: `[REJECTION_REASON: ${reason}] ` + (fresh.additional_instructions || ''),
              updated_at: new Date().toISOString()
            };

            const { error: updateErr } = await window.HKP.updateBookingSafe(bookingId, updatePayload);

            if (updateErr) throw updateErr;

            // Log to history
            await window.HKP.logBookingHistory(
              bookingId,
              'Pending Confirmation',
              'Rejected',
              'agent',
              profile.name,
              reason,
              `Slot released on ${fresh.booking_date} at ${fresh.booking_time}. Reason: ${reason}`
            );

            // Notify customer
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
            } catch(nErr) { console.warn('Customer notify error:', nErr); }

            window.HKP?.showToast?.('Booking request rejected successfully.', 'info');
            rejectModal.style.display = 'none';
            render();
          } catch (rErr) {
            console.error('Reject error:', rErr);
            alert('Error rejecting booking: ' + rErr.message);
            rejectConfirm.disabled = false;
            rejectConfirm.textContent = 'Confirm Rejection';
          }
        });
      }
    };

    window._agentBookingDetailRefresh = render;
    await render();

    // Supabase Realtime synchronization
    const channel = window.db.channel(`agent-booking-detail-rt-${bookingId}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'bookings', filter: `id=eq.${bookingId}` }, () => {
        render();
      })
      .subscribe();
    window.HKP?.registerRealtimeChannel?.(channel);
  };

  // Agent status update helper (In Progress, Completed)
  window.agentUpdateStatus = async (bookingId, newStatus) => {
    if (!window.db || !bookingId) return;
    try {
      const { data: b } = await window.db.from('bookings').select('booking_status, customer_id, service_name, customer_name').eq('id', bookingId).single();
      const prevStatus = b?.booking_status || '';

      const updateData = {
        booking_status: newStatus,
        updated_at: new Date().toISOString()
      };
      if (newStatus === 'Completed') {
        updateData.completed_at = new Date().toISOString();
      }

      const { error } = await window.HKP.updateBookingSafe(bookingId, updateData);
      if (error) throw error;

      const user = window.HKP.getUser();
      await window.HKP.logBookingHistory(bookingId, prevStatus, newStatus, 'agent', user?.name || 'Agent', '', `Service marked as ${newStatus}`);

      // Customer notification
      if (b?.customer_id) {
        try {
          await window.db.from('notifications').insert([{
            recipient_id: b.customer_id,
            booking_id: bookingId,
            title: `Service Status: ${newStatus}`,
            message: `Your ${b.service_name || 'service'} has been updated to "${newStatus}" by the professional.`,
            type: newStatus === 'Completed' ? 'booking_completed' : 'booking_in_progress',
            recipient_role: 'customer',
            is_read: false
          }]);
        } catch(e) {}
      }

      window.HKP?.showToast?.(`Booking status updated to ${newStatus}`, 'success');
      if (typeof window._agentBookingDetailRefresh === 'function') await window._agentBookingDetailRefresh();
    } catch (err) {
      console.error(err);
      window.HKP?.showToast?.('Could not update status: ' + err.message, 'error');
    }
  };

  // Agent prompt cancel helper
  window.agentPromptCancel = async (bookingId) => {
    const reason = prompt('Please specify why you are cancelling this confirmed booking:');
    if (reason === null) return;
    try {
      const { data: b } = await window.db.from('bookings').select('customer_id, service_name').eq('id', bookingId).single();
      const { error } = await window.HKP.updateBookingSafe(bookingId, {
        booking_status: 'Cancelled',
        cancelled_at: new Date().toISOString(),
        rejection_reason: reason,
        additional_instructions: `[CANCELLED_BY_AGENT: ${reason}]`,
        updated_at: new Date().toISOString()
      });
      if (error) throw error;

      const user = window.HKP.getUser();
      await window.HKP.logBookingHistory(bookingId, 'Confirmed', 'Cancelled', 'agent', user?.name || 'Agent', reason, 'Cancelled by professional. Slot released.');

      if (b?.customer_id) {
        try {
          await window.db.from('notifications').insert([{
            recipient_id: b.customer_id,
            booking_id: bookingId,
            title: 'Booking Cancelled by Professional',
            message: `Your booking was cancelled by the professional. Reason: ${reason || 'Schedule emergency'}. Time slot released.`,
            type: 'booking_cancelled',
            recipient_role: 'customer',
            is_read: false
          }]);
        } catch(e) {}
      }

      window.HKP?.showToast?.('Booking cancelled and slot released.', 'info');
      if (typeof window._agentBookingDetailRefresh === 'function') await window._agentBookingDetailRefresh();
    } catch (e) {
      alert('Error cancelling booking: ' + e.message);
    }
  };

  // ── Init ──────────────────────────────────────────────────
  (async () => {
    const { data: { session } } = await window.db.auth.getSession();
    if (!session?.user) { window.location.href = '../auth.html?mode=login'; return; }
    const profile = await requireAgent(session.user.id);
    if (!profile) return;
    await renderDashboard(profile);
    await renderBookingDetails(profile);
  })();
});
