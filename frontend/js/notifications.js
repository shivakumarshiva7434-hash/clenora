// ============================================================
// CLEANORA — Customer Notifications (Supabase)
// ============================================================
document.addEventListener('DOMContentLoaded', () => {
  const list = document.getElementById('notification-list');
  if (!list) return;

  const escapeHtml = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  if (!window.db) {
    list.innerHTML = '<div class="panel" role="alert">Supabase not configured. Cannot load notifications.</div>';
    return;
  }

  (async () => {
    const { data: { session } } = await window.db.auth.getSession();
    if (!session?.user) { window.location.href = '../auth.html?mode=login'; return; }
    const userId = session.user.id;

    const renderNotifications = async () => {
      const { data: notifications, error } = await window.db
        .from('notifications')
        .select('*')
        .eq('recipient_id', userId)
        .order('created_at', { ascending: false });

      if (error) {
        list.innerHTML = '<div class="panel" role="alert">Could not load notifications. Please try again later.</div>';
        return;
      }
      if (!notifications || !notifications.length) {
        list.innerHTML = '<div class="empty-state panel">No notifications yet. Updates about your bookings will appear here.</div>';
        return;
      }

      list.innerHTML = notifications.map(n => {
        const when = n.created_at ? new Date(n.created_at).toLocaleString('en-IN') : '';
        const isRead = n.is_read;
        const bookingRef = n.booking_id || n.booking_doc_id;
        const detailUrl = bookingRef ? `booking-details.html?id=${encodeURIComponent(bookingRef)}` : '';
        return `<article class="panel customer-notification-card" style="margin-bottom:12px;${isRead ? '' : 'border-left:4px solid var(--primary);background:#f3faf9;'}">
          <strong>${escapeHtml(n.title || 'Notification')}</strong>
          <p style="margin:8px 0;">${escapeHtml(n.message || '')}</p>
          ${when ? `<small style="color:var(--muted);">${escapeHtml(when)}</small>` : ''}
          ${detailUrl ? `<p><a href="${detailUrl}" class="btn btn-outline btn-sm" data-notification-id="${escapeHtml(String(n.id))}">View Booking</a></p>` : ''}
        </article>`;
      }).join('');

      list.querySelectorAll('[data-notification-id]').forEach(link => {
        link.addEventListener('click', async e => {
          e.preventDefault();
          const nId = link.dataset.notificationId;
          const notif = notifications.find(n => String(n.id) === nId);
          if (notif && !notif.is_read) {
            try {
              await window.db.from('notifications').update({ is_read: true }).eq('id', nId).eq('recipient_id', userId);
            } catch (err) { console.error('Could not mark notification as read:', err); }
          }
          window.location.href = link.href;
        });
      });
    };

    await renderNotifications();

    // Real-time subscription
    const channel = window.db.channel(`notifications-${userId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${userId}` }, renderNotifications)
      .subscribe();
    window.addEventListener('beforeunload', () => window.db.removeChannel(channel));
  })();
});
