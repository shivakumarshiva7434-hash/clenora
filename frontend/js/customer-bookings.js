// ============================================================
// CLEANORA — Customer Bookings List (Supabase)
// ============================================================
document.addEventListener('DOMContentLoaded', () => {
  const tbody = document.getElementById('customer-bookings-tbody');
  const filterBar = document.getElementById('booking-filter-bar');
  if (!tbody) return;

  const params = new URLSearchParams(window.location.search);
  let activeFilter = params.get('filter') || 'all';

  const filters = [
    { id:'all', label:'All' },
    { id:'pending', label:'Pending Confirmation' },
    { id:'confirmed', label:'Confirmed' },
    { id:'inprogress', label:'In Progress' },
    { id:'completed', label:'Completed' },
    { id:'cancelled', label:'Cancelled' },
    { id:'rejected', label:'Rejected' }
  ];
  if (filterBar) {
    filterBar.innerHTML = filters.map(f => `<a href="bookings.html${f.id==='all'?'':`?filter=${f.id}`}" class="btn btn-sm ${f.id===activeFilter?'btn-primary active':'btn-outline'}">${f.label}</a>`).join('');
  }

  const applyFilter = (bookings) => {
    if (activeFilter === 'all') return bookings;
    return bookings.filter(b => {
      const s = window.HKP.normalizeBookingStatus(b);
      if (activeFilter === 'pending') return s === 'Pending Confirmation';
      if (activeFilter === 'confirmed') return s === 'Confirmed';
      if (activeFilter === 'inprogress') return s === 'In Progress';
      if (activeFilter === 'completed') return s === 'Completed';
      if (activeFilter === 'cancelled') return s === 'Cancelled';
      if (activeFilter === 'rejected') return s === 'Rejected';
      return true;
    });
  };

  if (!window.db) {
    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:30px;">Supabase not configured. Cannot load bookings.</td></tr>';
    return;
  }

  (async () => {
    const { data: { session } } = await window.db.auth.getSession();
    if (!session?.user) { window.location.href = '../auth.html'; return; }

    const userId = session.user.id;

    // Subscribe to real-time updates
    const channel = window.db
      .channel('customer-bookings-channel')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings', filter: `customer_id=eq.${userId}` }, () => fetchAndRender())
      .subscribe();

    async function fetchAndRender() {
      const { data: bookings, error } = await window.db
        .from('bookings').select('*').eq('customer_id', userId).order('created_at', { ascending: false });
      if (error) { tbody.innerHTML = '<tr><td colspan="7">Could not load bookings.</td></tr>'; return; }

      await window.HKP.hydrateBookingServices(bookings || []);
      const filtered = applyFilter(bookings || []);
      if (!filtered.length) {
        tbody.innerHTML = `<tr><td colspan="7" class="empty-state" style="text-align:center;padding:30px;">No bookings in this view. <a href="../services.html" class="btn btn-primary btn-sm" style="margin-left:10px;">Book a Service</a></td></tr>`;
        return;
      }

      tbody.innerHTML = filtered.map(b => {
        const bookingStatus = window.HKP.normalizeBookingStatus(b);
        const provider = window.HKP.getProviderDisplayName(b) || '—';
        const title = window.HKP.getBookingServiceTitle(b);
        const amount = window.HKP.getBookingAmount(b);
        const canCancel = bookingStatus === 'Pending Confirmation' || bookingStatus === 'Confirmed';
        const badgeHtml = window.HKP.renderBookingStatusBadge ? window.HKP.renderBookingStatusBadge(bookingStatus) : `<span class="badge info">${escapeHtml(bookingStatus)}</span>`;

        let servicesCount = 0;
        let servicesList = b.services;
        if (typeof servicesList === 'string' && servicesList.startsWith('[')) {
          try { servicesList = JSON.parse(servicesList); } catch(e) {}
        }
        if (Array.isArray(servicesList)) {
          servicesCount = servicesList.length;
        }

        return `<tr>
          <td><strong>${b.booking_number || b.id?.substring(0,8).toUpperCase() || '—'}</strong></td>
          <td>
            <strong>${escapeHtml(title)}</strong>
            ${servicesCount > 1 ? `<span class="badge" style="background:#e6f6f5;color:#087F74;font-size:0.75rem;margin-left:6px;display:inline-block;">${servicesCount} Services</span>` : ''}
          </td>
          <td>${window.HKP.formatBookingDateLabel(b)}<br><small>${window.HKP.formatBookingTimeLabel(b)}</small></td>
          <td>${escapeHtml(provider)}</td>
          <td><strong>₹${Number(amount).toLocaleString()}</strong></td>
          <td>${badgeHtml}</td>
          <td style="white-space:nowrap;">
            <a href="booking-details.html?id=${encodeURIComponent(b.id)}" class="btn btn-outline btn-sm">Details</a>
            ${canCancel ? `<button type="button" class="btn btn-outline btn-sm" data-cancel="${b.id}" style="border-color:var(--danger);color:var(--danger);">Cancel</button>` : ''}
          </td>
        </tr>`;
      }).join('');

      tbody.querySelectorAll('[data-cancel]').forEach(btn => {
        btn.addEventListener('click', async () => {
          if (!confirm('Cancel this booking? This slot will be released.')) return;
          try {
            const { error } = await window.HKP.updateBookingSafe(btn.dataset.cancel, {
              booking_status: 'Cancelled',
              cancelled_at: new Date().toISOString(),
              updated_at: new Date().toISOString()
            }, q => q.eq('customer_id', userId));
            if (error) throw error;
            await window.HKP.logBookingHistory(btn.dataset.cancel, '', 'Cancelled', 'customer', 'Customer', 'Cancelled by customer', 'Slot released');
            window.HKP?.showToast?.('Booking cancelled.', 'success');
            fetchAndRender();
          } catch (err) {
            console.error(err); alert('Failed to cancel booking.');
          }
        });
      });
    }

    await fetchAndRender();
    window.addEventListener('beforeunload', () => window.db.removeChannel(channel));
  })();
});

function escapeHtml(str) {
  if (!str) return '';
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#039;');
}
