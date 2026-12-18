// ============================================================
// CLEANORA — Home Page (Supabase)
// Loads services, agents, and reviews for homepage display
// ============================================================
(function () {
  const escapeHtml = v => String(v || '').replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
  const stars = rating => '★'.repeat(Math.round(Number(rating) || 5)) + '☆'.repeat(5 - Math.round(Number(rating) || 5));
  const formatDate = value => {
    const date = value ? new Date(value) : new Date();
    return isNaN(date.getTime()) ? 'Recently' : date.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
  };

  function renderServices(services) {
    const grid = document.getElementById('services-grid');
    if (!grid) return;
    grid.innerHTML = services.map(service => {
      const isG = service.name === 'Garden Works';
      const isC = service.name === 'Cleaning Works';
      const isL = service.name === 'Laundry Works' || service.name === 'Laundry';
      const isH = service.name === 'Housekeeping Works';
      return `<article class="service-card">
        <div class="card-image"><img src="${escapeHtml(service.image || 'images/laundry.jpg')}" alt="${escapeHtml(service.name)}"></div>
        <div class="card-body">
          <div class="meta-row"><span class="badge info">${(isG||isC||isL||isH) ? 'Popular' : 'Active'}</span><span>${escapeHtml(service.duration || 'Flexible')}</span></div>
          <h3>${escapeHtml(service.name)}</h3>
          <p>${escapeHtml(service.description || 'Professional care for a cleaner home.')}</p>
          <div class="meta-row"><span>Verified Professional Service</span></div>
          <div class="card-actions">
            ${isC ? `<a href="cleaning-services.html" class="btn btn-primary" style="width:100%;text-align:center;">View Cleaning Services <span>→</span></a>`
              : isL ? `<a href="laundry-services.html" class="btn btn-primary" style="width:100%;text-align:center;">View Laundry Services <span>→</span></a>`
              : isG ? `<a href="garden-services.html" class="btn btn-primary" style="width:100%;text-align:center;">View Garden Services <span>→</span></a>`
              : isH ? `<a href="housekeeping-services.html" class="btn btn-primary" style="width:100%;text-align:center;">View Housekeeping Services <span>→</span></a>`
              : `<button type="button" data-book-service="${escapeHtml(service.name)}" class="btn btn-primary">Book Now <span>→</span></button>`}
          </div>
        </div>
      </article>`;
    }).join('');

    grid.querySelectorAll('[data-book-service]').forEach(button => {
      button.addEventListener('click', e => {
        const svcName = e.currentTarget.getAttribute('data-book-service');
        if (window.HKP?.openBookingModal) window.HKP.openBookingModal(svcName);
        else window.location.href = `service-details.html?service=${encodeURIComponent(svcName)}`;
      });
    });
  }

  function renderAgents(agents) {
    const grid = document.getElementById('home-agents-grid');
    if (!grid) return;
    const items = agents.filter(a => !a.approval_status || (a.approval_status === 'approved' && a.status === 'active')).slice(0, 3);
    grid.innerHTML = items.length
      ? items.map(agent => `<article class="agent-card">
          <div class="card-image"><img src="${escapeHtml(agent.profile_image || agent.profileImage || 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=800&q=80')}" alt="${escapeHtml(agent.full_name || agent.name)}"></div>
          <div class="card-body">
            <div class="meta-row"><strong>${escapeHtml(agent.full_name || agent.name)}</strong><span class="stars">${stars(agent.rating)}</span></div>
            <p class="agent-meta">${escapeHtml((agent.services || []).slice(0, 2).join(' · ') || 'Home Cleaning Specialist')}</p>
            <p class="agent-meta">⌖ ${escapeHtml(agent.service_area || agent.serviceArea || 'Your area')} &nbsp; · &nbsp; ${Number(agent.total_reviews || agent.totalReviews || agent.completed_jobs || 0)}+ jobs</p>
            <div class="meta-row"><span class="availability">● Available Today</span><span>${Number(agent.rating || 4.8).toFixed(1)} rating</span></div>
            <div class="card-actions"><a href="agents.html" class="btn btn-outline">View Profile</a><a href="agents.html?agent=${encodeURIComponent(agent.id || agent.uid || '')}" class="btn btn-primary">Book Now</a></div>
          </div>
        </article>`).join('')
      : '<div class="empty-state">No verified agents are available at the moment.</div>';
  }

  function renderReviews(reviews) {
    const grid = document.getElementById('home-reviews-grid');
    if (!grid) return;
    const sampleReviews = [
      { customer_name: 'Neha Gupta', rating: 5, comment: 'The booking was effortless and my kitchen looked brand new. I will definitely book again.', created_at: '2026-07-01' },
      { customer_name: 'Arjun Mehta', rating: 5, comment: 'The agent arrived on time, was professional, and paid attention to every detail.', created_at: '2026-06-15' }
    ];
    const items = reviews.length >= 3 ? reviews.slice(0, 3) : [...reviews, ...sampleReviews].slice(0, 3);
    grid.innerHTML = items.length
      ? items.map(review => {
          const name = review.customer_name || review.customerName || review.name || 'Cleanora customer';
          return `<article class="review-card">
            <div class="review-stars">${stars(review.rating)}</div>
            <blockquote>"${escapeHtml(review.comment || review.review)}"</blockquote>
            <div class="reviewer">
              <span class="reviewer-avatar">${escapeHtml(name.charAt(0).toUpperCase())}</span>
              <div><strong>${escapeHtml(name)}</strong><small>${formatDate(review.created_at || review.createdAt)}</small></div>
            </div>
          </article>`;
        }).join('')
      : '<div class="empty-state">Customer reviews will appear here soon.</div>';
  }

  async function loadHomeData() {
    const demo = window.HKP.getDemoData();
    let services = demo.services || [];
    let agents = demo.agents || [];
    let reviews = demo.reviews || [];

    if (window.db && window.SUPABASE_READY) {
      try {
        const [svcRes, agentsRes, reviewsRes] = await Promise.all([
          window.db.from('profiles').select('id, full_name, email, phone').eq('role', 'agent'),
          window.db.from('agent_profiles').select('id, services, service_area, status, approval_status, rating, total_reviews, profile_image').eq('status', 'active').eq('approval_status', 'approved').limit(6),
          window.db.from('reviews').select('*').order('created_at', { ascending: false }).limit(10)
        ]);

        // Merge agent profiles with base profiles
        if (agentsRes.data && agentsRes.data.length > 0) {
          const { data: agentBaseProfiles } = await window.db.from('profiles').select('id, full_name, profile_image').in('id', agentsRes.data.map(a => a.id));
          const profileMap = new Map((agentBaseProfiles || []).map(p => [p.id, p]));
          agents = agentsRes.data.map(ap => ({ ...ap, full_name: profileMap.get(ap.id)?.full_name || '', profile_image: profileMap.get(ap.id)?.profile_image || '' }));
        }
        if (reviewsRes.data && reviewsRes.data.length > 0) reviews = reviewsRes.data;

        // Try loading services from DB if they exist
        const { data: dbServices } = await window.db.from('bookings').select('service_name').limit(1);
        // Use demo services (static catalog) — DB services table is optional
      } catch (error) {
        console.info('[Cleanora] Using local demo data while live data is unavailable.', error);
      }
    }

    renderServices(services);
    renderAgents(agents);
    renderReviews(reviews);
  }

  document.addEventListener('DOMContentLoaded', () => {
    loadHomeData();
    const form = document.getElementById('home-booking-form');
    const dateInput = form && form.querySelector('[name="date"]');
    if (dateInput) dateInput.min = new Date().toISOString().split('T')[0];
    if (form) {
      form.addEventListener('submit', e => {
        e.preventDefault();
        const data = new FormData(form);
        const p = new URLSearchParams();
        ['service','location','date','time'].forEach(f => { if (data.get(f)) p.set(f, data.get(f)); });
        window.location.href = `agents.html${p.toString() ? `?${p}` : ''}`;
      });
    }
  });
}());
