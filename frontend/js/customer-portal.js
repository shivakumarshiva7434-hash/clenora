// ============================================================
// CLEANORA — Customer Portal Sidebar (Supabase)
// Injects the common sidebar navigation for all
// customer sub-pages (bookings, profile, notifications, etc.)
// ============================================================
window.HKP = window.HKP || {};

window.HKP.initCustomerPortal = function () {
  const sidebar = document.getElementById('customer-sidebar');
  if (!sidebar) return;

  const path = window.location.pathname.split('/').pop() || 'bookings.html';

  const links = [
    {
      href: 'dashboard.html',
      label: 'Dashboard',
      icon: 'fa-house',
      match: p => p === 'dashboard.html'
    },
    {
      href: 'book-service.html',
      label: 'Book a Service',
      icon: 'fa-calendar-plus',
      match: p => p === 'book-service.html' || p === 'book-home-shifting.html' || p === 'book-post-event.html'
    },
    {
      href: 'bookings.html',
      label: 'My Bookings',
      icon: 'fa-calendar-check',
      match: p => p === 'bookings.html' || p === ''
    },
    {
      href: 'booking-history.html',
      label: 'Booking History',
      icon: 'fa-clock-rotate-left',
      match: p => p === 'booking-history.html'
    },
    { divider: true },
    {
      href: 'profile.html',
      label: 'My Profile',
      icon: 'fa-user',
      match: p => p === 'profile.html'
    },
    {
      href: 'addresses.html',
      label: 'My Addresses',
      icon: 'fa-location-dot',
      match: p => p === 'addresses.html'
    },
    {
      href: 'notifications.html',
      label: 'Notifications',
      icon: 'fa-bell',
      match: p => p === 'notifications.html'
    },
    { divider: true },
    {
      href: '../help.html',
      label: 'Help & Support',
      icon: 'fa-circle-question',
      match: p => p === 'help.html'
    }
  ];

  sidebar.innerHTML = `
    <nav class="sidebar-nav dark-sidebar-nav">
      <style>
        .dark-sidebar-nav { display:flex; flex-direction:column; gap:4px; }
        .dark-sidebar-nav a {
          display:flex; align-items:center; gap:12px;
          padding:10px 14px; border-radius:10px;
          color:#94a3b8; font-size:0.92rem; font-weight:500;
          text-decoration:none; transition:all 0.2s;
        }
        .dark-sidebar-nav a i { width:18px; text-align:center; font-size:0.95rem; }
        .dark-sidebar-nav a:hover { color:#fff; background:rgba(255,255,255,0.08); }
        .dark-sidebar-nav a.active {
          background:linear-gradient(135deg,#0D9F91,#087F74);
          color:#fff; font-weight:600;
          box-shadow:0 4px 12px rgba(13,159,145,0.3);
        }
        .dark-sidebar-nav .sidebar-divider {
          height:1px; background:rgba(255,255,255,0.08); margin:6px 4px;
        }
      </style>
      ${links.map(link => {
        if (link.divider) return `<div class="sidebar-divider"></div>`;
        const active = link.match(path) ? 'active' : '';
        return `<a href="${link.href}" class="${active}">
          <i class="fa-solid ${link.icon}"></i>
          <span>${link.label}</span>
        </a>`;
      }).join('')}
    </nav>
    <div class="sidebar-footer" style="padding-top:14px;border-top:1px solid rgba(255,255,255,0.08);margin-top:16px;">
      <button type="button" class="customer-sidebar-logout" data-logout
        style="display:flex;align-items:center;gap:12px;width:100%;padding:10px 14px;
        border-radius:10px;background:transparent;border:none;color:#94a3b8;
        font-size:0.92rem;font-weight:500;cursor:pointer;transition:all 0.2s;"
        onmouseover="this.style.color='#f87171';this.style.background='rgba(239,68,68,0.1)'"
        onmouseout="this.style.color='#94a3b8';this.style.background='transparent'">
        <i class="fa-solid fa-right-from-bracket" style="width:18px;text-align:center;"></i>
        <span>Logout</span>
      </button>
    </div>
  `;

  sidebar.querySelector('[data-logout]')?.addEventListener('click', window.HKP.logout);
};

document.addEventListener('DOMContentLoaded', () => {
  window.HKP.initCustomerPortal();
});
