// ============================================================
// CLEANORA — Booking Details (Supabase)
// ============================================================
document.addEventListener('DOMContentLoaded', () => {
  const root = document.getElementById('booking-details-root');
  if (!root) return;

  const escapeHtml = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const params = new URLSearchParams(window.location.search);
  const bookingId = params.get('id');

  if (!bookingId) {
    root.innerHTML = '<div class="panel">Missing booking ID. <a href="bookings.html">Back to bookings</a></div>';
    return;
  }
  if (!window.db) {
    root.innerHTML = '<div class="panel">Supabase not configured. Cannot load booking details.</div>';
    return;
  }

  (async () => {
    const { data: { session } } = await window.db.auth.getSession();
    if (!session?.user) { window.location.href = '../auth.html'; return; }
    const userId = session.user.id;

    const renderBooking = async (booking) => {
      if (!booking) { root.innerHTML = '<div class="panel">Booking not found.</div>'; return; }
      if (booking.customer_id !== userId) { root.innerHTML = '<div class="panel">You do not have access to this booking.</div>'; return; }

      const status = window.HKP.normalizeBookingStatus(booking);
      const customerStatus = window.HKP.getCustomerBookingStatus(booking);
      const title = window.HKP.getBookingServiceTitle(booking);
      const amount = window.HKP.getBookingAmount(booking);
      const agent = await window.HKP.getAssignedAgentDetails(booking);
      const timelineHtml = window.HKP.renderBookingTimelineHtml(status);
      const isConfirmed = status === 'Confirmed' || status === 'In Progress' || status === 'Completed';
      const isRejected = status === 'Rejected';
      const canCancel = status === 'Pending Confirmation' || status === 'Confirmed';
      const rejectionReason = window.HKP.extractRejectionReason ? window.HKP.extractRejectionReason(booking) : (booking.rejection_reason || '');

      const agentSection = agent.name ? `
        <section class="provider-card" aria-label="Your service professional">
          ${agent.photo ? `<img src="${escapeHtml(agent.photo)}" alt="${escapeHtml(agent.name)}" />` : '<span class="customer-avatar" aria-hidden="true"><i class="fa-solid fa-user"></i></span>'}
          <div style="flex:1;min-width:0;">
            <strong>Your Service Professional</strong>
            <div>${escapeHtml(agent.name)}</div>
            ${agent.specialization ? `<div style="color:var(--muted);">${escapeHtml(agent.specialization)}</div>` : ''}
            ${agent.rating !== null ? `<div style="color:var(--muted);">★ ${escapeHtml(String(agent.rating))}${agent.totalReviews ? ` (${agent.totalReviews} reviews)` : ''}</div>` : ''}
            ${agent.experience ? `<div style="color:var(--muted);">${escapeHtml(agent.experience)} experience</div>` : ''}
            ${agent.verified ? '<div>✓ Verified Professional</div>' : ''}
            ${isConfirmed && agent.phone ? `<div style="margin-top:6px;font-size:0.9rem;"><strong>Phone:</strong> <a href="tel:${escapeHtml(agent.phone)}" style="color:var(--primary-dark);">${escapeHtml(agent.phone)}</a></div>` : ''}
            ${!isConfirmed ? '<small style="color:var(--muted);display:block;margin-top:4px;">Direct contact details will be unlocked once booking is confirmed by the professional.</small>' : ''}
          </div>
          ${isConfirmed && agent.phone ? `<a href="tel:${escapeHtml(agent.phone)}" class="btn btn-primary btn-sm"><i class="fa-solid fa-phone"></i> Contact Agent</a>` : ''}
        </section>` : `
        <section class="provider-card" aria-label="Professional assignment pending">
          <div><strong>Professional Assignment Pending</strong><p>Your booking request has been received. A suitable professional will be assigned to your service.</p><small>Agent details will appear here once a professional is assigned.</small></div>
        </section>`;

      // Rejection Banner
      let rejectionSection = '';
      if (isRejected) {
        rejectionSection = `
          <div class="panel" style="background:#FEF2F2;border:1.5px solid #FECACA;border-radius:12px;margin-bottom:20px;padding:20px;color:#991B1B;">
            <div style="display:flex;align-items:center;gap:10px;font-size:1.1rem;font-weight:700;margin-bottom:8px;">
              <i class="fa-solid fa-circle-exclamation" style="color:#DC2626;font-size:1.3rem;"></i> Booking Request Not Accepted
            </div>
            <p style="margin:0 0 14px;font-size:0.95rem;line-height:1.5;">
              ${rejectionReason ? `<strong>Reason from professional:</strong> "${escapeHtml(rejectionReason)}"` : 'The professional was unable to accept this booking request at the requested slot.'}
            </p>
            <div style="display:flex;gap:10px;flex-wrap:wrap;">
              <button type="button" class="btn btn-primary" id="btn-select-new-slot" style="background:#0D9F91;border:none;">
                <i class="fa-solid fa-calendar-days"></i> Select Another Available Slot
              </button>
              <a href="../services.html" class="btn btn-outline" style="border-color:#DC2626;color:#DC2626;background:#fff;">
                <i class="fa-solid fa-plus"></i> Book Another Service
              </a>
            </div>
          </div>
        `;
      }

      let completedSection = '';
      if (window.HKP.isBookingCompleted(booking) || status === 'Work Completed') {
        const rating = Number(booking.rating) || 0;
        completedSection = `<div class="panel" style="margin-top:20px;">
          <h3>Service Completed</h3>
          <p><strong>Service:</strong> ${escapeHtml(title)}</p>
          <p><strong>Professional:</strong> ${escapeHtml(agent.name || '—')}</p>
          <p><strong>Date:</strong> ${escapeHtml(window.HKP.formatBookingDateLabel(booking))}</p>
          <p><strong>Amount:</strong> ₹${Number(amount).toLocaleString()}</p>
          <p><strong>Booking ID:</strong> ${escapeHtml(booking.booking_number || booking.id)}</p>
          ${rating > 0 ? `<p>Your rating: ${'★'.repeat(Math.min(rating,5))}${booking.review ? `<br><em>${escapeHtml(booking.review)}</em>` : ''}</p>` : `
            <div id="rating-form">
              <h4>Rate the Service</h4>
              <div class="rating-stars" id="rating-stars">${[1,2,3,4,5].map(n => `<button type="button" data-star="${n}" aria-label="${n} stars">★</button>`).join('')}</div>
              <textarea id="review-text" rows="3" placeholder="Optional review" style="width:100%;margin-top:12px;padding:10px;border-radius:8px;border:1px solid var(--border);"></textarea>
              <button type="button" class="btn btn-primary" id="submit-rating" style="margin-top:12px;">Submit Rating</button>
            </div>`}
          <a href="../services.html" class="btn btn-outline" style="margin-top:16px;">Book Again</a>
        </div>`;
      }

      // Parse multiple services if present
      let servicesList = booking.services;
      if (typeof servicesList === 'string' && servicesList.startsWith('[')) {
        try { servicesList = JSON.parse(servicesList); } catch(e) {}
      }

      let multiServicesSection = '';
      if (Array.isArray(servicesList) && servicesList.length > 0) {
        multiServicesSection = `
          <div class="panel" style="margin-top:20px;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
              <h3 style="margin:0;"><i class="fa-solid fa-layer-group" style="color:var(--primary);margin-right:8px;"></i>Booked Services (${servicesList.length})</h3>
              <span class="badge info">${servicesList.length} Services in Single Booking</span>
            </div>
            <div>
              ${servicesList.map(s => `
                <div style="display:flex; justify-content:space-between; align-items:center; padding:12px 0; border-bottom:1px solid var(--border);">
                  <div>
                    <strong style="color:var(--text);font-size:1rem;">${escapeHtml(s.name || s.title)}</strong>
                    <div style="font-size:0.82rem;color:var(--muted);">${escapeHtml(s.category || 'Service')}${s.duration ? ` • ⏱ ${escapeHtml(s.duration)}` : ''}</div>
                  </div>
                  <div style="font-weight:700;color:var(--primary-dark);font-size:1.05rem;">
                    ₹${Number(s.price || 0).toLocaleString('en-IN')}
                  </div>
                </div>
              `).join('')}
            </div>
            <div style="display:flex; justify-content:space-between; align-items:center; padding-top:14px; font-size:1rem; border-top:2px solid var(--border); margin-top:8px;">
              <div>
                ${window.HKP.getBookingDuration(booking) ? `<span style="color:var(--muted); font-size:0.9rem;">Total Duration: <strong>${escapeHtml(window.HKP.getBookingDuration(booking))}</strong></span>` : ''}
              </div>
              <div style="font-size:1.15rem; font-weight:800; color:var(--primary-dark);">
                Total: ₹${Number(amount).toLocaleString('en-IN')}
              </div>
            </div>
          </div>
        `;
      }

      const statusBadgeHtml = window.HKP.renderBookingStatusBadge ? window.HKP.renderBookingStatusBadge(status) : `<span class="badge info">${escapeHtml(customerStatus)}</span>`;

      root.innerHTML = `
        ${rejectionSection}
        <div class="panel">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:10px; margin-bottom:12px;">
            <div>
              <h2 style="margin:0 0 6px;">${escapeHtml(title)}</h2>
              <p style="margin:0; color:var(--muted); font-size:0.9rem;"><strong>Booking ID:</strong> ${escapeHtml(booking.booking_number || booking.id)}</p>
            </div>
            <div>
              ${statusBadgeHtml}
            </div>
          </div>
          ${booking.service_category ? `<p><strong>Category:</strong> ${escapeHtml(booking.service_category)}</p>` : ''}
          <p><strong>Date &amp; Time Slot:</strong> ${escapeHtml(window.HKP.formatBookingDateLabel(booking))} • ${escapeHtml(window.HKP.formatBookingTimeLabel(booking))}</p>
          <p><strong>Address:</strong> ${escapeHtml(booking.address || '—')}</p>
          ${booking.additional_instructions ? `<p><strong>Notes:</strong> ${escapeHtml(booking.additional_instructions)}</p>` : ''}
          <p><strong>Amount:</strong> ₹${Number(amount).toLocaleString()}</p>
          <p><strong>Payment:</strong> ${escapeHtml(booking.payment_status || 'Pending')}</p>
          ${agentSection}

          <div style="margin-top:20px; display:flex; gap:10px; flex-wrap:wrap; border-top:1px solid var(--border); padding-top:16px;">
            ${canCancel ? `
              <button type="button" class="btn btn-outline" id="btn-cancel-booking-details" style="border-color:#FCA5A5; color:#DC2626;">
                <i class="fa-solid fa-ban"></i> Cancel Booking
              </button>
            ` : ''}
            <a href="bookings.html" class="btn btn-outline">
              <i class="fa-solid fa-arrow-left"></i> Back to My Bookings
            </a>
            <a href="../services.html" class="btn btn-outline">
              <i class="fa-solid fa-plus"></i> Book Another Service
            </a>
          </div>
        </div>
        ${multiServicesSection}
        <div class="panel" id="track" style="margin-top:20px;">
          <h3>Booking Status Tracking</h3>
          ${timelineHtml}
        </div>
        ${completedSection}

        <!-- Reschedule / Select Another Slot Modal -->
        <div id="re-slot-modal" style="display:none; position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(20,45,74,0.6); z-index:9999; align-items:center; justify-content:center; padding:16px;">
          <div style="background:#fff; border-radius:16px; width:100%; max-width:460px; padding:24px; box-shadow:0 20px 40px rgba(0,0,0,0.2);">
            <h3 style="margin:0 0 8px; color:var(--text); font-size:1.25rem;">Select Another Slot</h3>
            <p style="color:var(--muted); font-size:0.9rem; margin:0 0 16px;">Pick a new preferred date and available time slot to re-submit this booking request.</p>
            <div style="margin-bottom:14px;">
              <label style="display:block; font-weight:600; font-size:0.88rem; margin-bottom:6px;">Preferred Date</label>
              <input type="date" id="reslot-date" style="width:100%; padding:10px; border:1px solid var(--border); border-radius:8px; font-family:inherit;" />
            </div>
            <div style="margin-bottom:18px;">
              <label style="display:block; font-weight:600; font-size:0.88rem; margin-bottom:6px;">Available Time Slot</label>
              <select id="reslot-time" style="width:100%; padding:10px; border:1px solid var(--border); border-radius:8px; font-family:inherit;">
                <option value="09:00 AM">09:00 AM</option>
                <option value="11:00 AM">11:00 AM</option>
                <option value="02:00 PM">02:00 PM</option>
                <option value="04:00 PM">04:00 PM</option>
                <option value="06:00 PM">06:00 PM</option>
              </select>
              <small id="reslot-hint" style="color:var(--primary-dark); font-size:0.8rem; display:block; margin-top:4px;"></small>
            </div>
            <div style="display:flex; justify-content:flex-end; gap:10px;">
              <button type="button" class="btn btn-outline" id="reslot-cancel">Cancel</button>
              <button type="button" class="btn btn-primary" id="reslot-confirm" style="background:#0D9F91;">Confirm New Slot →</button>
            </div>
          </div>
        </div>
      `;

      // Cancel button handler
      const cancelBtn = root.querySelector('#btn-cancel-booking-details');
      if (cancelBtn) {
        cancelBtn.addEventListener('click', async () => {
          if (!confirm('Are you sure you want to cancel this booking? This slot will be released.')) return;
          cancelBtn.disabled = true;
          cancelBtn.textContent = 'Cancelling...';
          try {
            const { error } = await window.HKP.updateBookingSafe(bookingId, {
              booking_status: 'Cancelled',
              cancelled_at: new Date().toISOString(),
              updated_at: new Date().toISOString()
            }, q => q.eq('customer_id', userId));
            if (error) throw error;

            await window.HKP.logBookingHistory(bookingId, status, 'Cancelled', 'customer', booking.customer_name || 'Customer', 'Customer cancelled booking', 'Slot released');
            window.HKP?.showToast?.('Booking has been cancelled.', 'success');
            fetchAndRender();
          } catch (cErr) {
            alert('Failed to cancel: ' + cErr.message);
            cancelBtn.disabled = false;
            cancelBtn.innerHTML = '<i class="fa-solid fa-ban"></i> Cancel Booking';
          }
        });
      }

      // Re-slot / Select Another Slot Modal handler
      const reSlotBtn = root.querySelector('#btn-select-new-slot');
      const reSlotModal = root.querySelector('#re-slot-modal');
      const reslotDateInput = root.querySelector('#reslot-date');
      const reslotTimeSelect = root.querySelector('#reslot-time');
      const reslotHint = root.querySelector('#reslot-hint');
      const reslotCancel = root.querySelector('#reslot-cancel');
      const reslotConfirm = root.querySelector('#reslot-confirm');

      if (reSlotBtn && reSlotModal) {
        const todayStr = new Date().toISOString().split('T')[0];
        reslotDateInput.min = todayStr;
        reslotDateInput.value = todayStr;

        async function updateReslotAvailability(dateVal) {
          if (!dateVal || !window.HKP?.getAvailableTimeSlots) return;
          reslotHint.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Checking slots...';
          const slots = await window.HKP.getAvailableTimeSlots(dateVal);
          reslotTimeSelect.innerHTML = '';
          let firstFree = null;
          slots.forEach(s => {
            const opt = document.createElement('option');
            opt.value = s.time;
            if (s.available) {
              opt.textContent = `${s.time} (Available)`;
              if (!firstFree) firstFree = s.time;
            } else {
              opt.textContent = `${s.time} (Booked / Unavailable)`;
              opt.disabled = true;
            }
            reslotTimeSelect.appendChild(opt);
          });
          if (firstFree) reslotTimeSelect.value = firstFree;
          reslotHint.textContent = 'Slots loaded for ' + dateVal;
        }

        reSlotBtn.addEventListener('click', () => {
          reSlotModal.style.display = 'flex';
          updateReslotAvailability(reslotDateInput.value);
        });

        reslotDateInput.addEventListener('change', (e) => updateReslotAvailability(e.target.value));
        reslotCancel.addEventListener('click', () => { reSlotModal.style.display = 'none'; });

        reslotConfirm.addEventListener('click', async () => {
          const newDate = reslotDateInput.value;
          const newTime = reslotTimeSelect.value;
          if (!newDate || !newTime) return;

          reslotConfirm.disabled = true;
          reslotConfirm.textContent = 'Rescheduling...';

          try {
            const prevSchedule = `${booking.booking_date || ''} ${booking.booking_time || ''}`;
            const { error } = await window.HKP.updateBookingSafe(bookingId, {
              booking_date: newDate,
              booking_time: newTime,
              booking_status: 'Pending',
              rejection_reason: '',
              additional_instructions: `[RESCHEDULED_FROM: ${prevSchedule}] ` + (booking.additional_instructions || ''),
              updated_at: new Date().toISOString()
            }, q => q.eq('customer_id', userId));

            if (error) throw error;

            await window.HKP.logBookingHistory(
              bookingId,
              'Rejected',
              'Pending Confirmation',
              'customer',
              booking.customer_name || 'Customer',
              'Customer selected new slot',
              `Rescheduled to ${newDate} at ${newTime}`
            );

            // Notify assigned agent or eligible agents
            if (booking.agent_id) {
              try {
                await window.db.from('notifications').insert([{
                  recipient_id: booking.agent_id,
                  booking_id: bookingId,
                  title: 'Booking Rescheduled by Customer',
                  message: `Customer selected a new slot (${newDate} at ${newTime}) for booking ${booking.booking_number || bookingId}. Please review and confirm.`,
                  type: 'booking_rescheduled',
                  recipient_role: 'agent',
                  is_read: false
                }]);
              } catch(nErr) {}
            }

            window.HKP?.showToast?.('Booking re-submitted with new slot! Awaiting agent confirmation.', 'success');
            reSlotModal.style.display = 'none';
            fetchAndRender();
          } catch (rErr) {
            alert('Failed to reschedule: ' + rErr.message);
            reslotConfirm.disabled = false;
            reslotConfirm.textContent = 'Confirm New Slot →';
          }
        });
      }

      let selectedRating = 0;
      const stars = root.querySelectorAll('[data-star]');
      stars.forEach(star => {
        star.addEventListener('click', () => {
          selectedRating = Number(star.dataset.star);
          stars.forEach((s, i) => s.classList.toggle('selected', i < selectedRating));
        });
      });
      const submitRating = root.querySelector('#submit-rating');
      if (submitRating) {
        submitRating.addEventListener('click', async () => {
          if (!selectedRating) { window.HKP.showToast('Please select a star rating.', 'error'); return; }
          submitRating.disabled = true;
          try {
            const { error } = await window.db.from('bookings').update({ rating: selectedRating, review: root.querySelector('#review-text')?.value || '', updated_at: new Date().toISOString() }).eq('id', bookingId).eq('customer_id', userId);
            if (error) throw error;
            window.HKP.showToast('Thank you for your feedback!', 'success');
            fetchAndRender();
          } catch (err) {
            console.error(err); window.HKP.showToast('Could not save rating.', 'error');
            submitRating.disabled = false;
          }
        });
      }
    };

    async function fetchAndRender() {
      try {
        const { data, error } = await window.db.from('bookings').select('*').eq('id', bookingId).single();
        if (error) throw error;
        await window.HKP.hydrateBookingServices(data);
        await renderBooking(data);
      } catch (err) {
        console.error(err);
        root.innerHTML = '<div class="panel" role="alert">Could not load this booking. Please check your connection and try again.</div>';
      }
    }

    await fetchAndRender();

    // Real-time updates
    const channel = window.db.channel(`booking-detail-${bookingId}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'bookings', filter: `id=eq.${bookingId}` }, () => fetchAndRender())
      .subscribe();
    window.addEventListener('beforeunload', () => window.db.removeChannel(channel));
  })();
});
