document.addEventListener('DOMContentLoaded', async () => {
  const grid = document.getElementById('services-grid');
  if (!grid) return;

  try { await window.HKP?.syncCatalogFromSupabase?.(); } catch (_) {}

  const demo = window.HKP.getDemoData();
  const services = demo.services || [];

  const categorySelect = document.querySelector('.filter-panel select');
  if (categorySelect) {
    categorySelect.innerHTML = `<option value="All">All Categories</option>` + services.map(s => `<option value="${s.name}">${s.name}</option>`).join('');
    categorySelect.addEventListener('change', (e) => {
      const selectedCat = e.target.value;
      const filtered = selectedCat === 'All' ? services : services.filter(s => s.name === selectedCat);
      renderServiceCards(filtered);
    });
  }

  function renderServiceCards(list) {
    if (!list.length) {
      grid.innerHTML = '<div class="empty-state">No services available at the moment.</div>';
      return;
    }

    grid.innerHTML = list.map((service) => {
      const isGarden = service.name === 'Garden Works';
      const isCleaning = service.name === 'Cleaning Works';
      const isLaundry = service.name === 'Laundry Works' || service.name === 'Laundry';
      const isHousekeeping = service.name === 'Housekeeping Works';
      const isHomeShifting = service.name === 'Home Shifting & Moving';
      return `
        <article class="service-card">
          <div class="card-image"><img src="${service.image}" alt="${service.name}" /></div>
          <div class="card-body">
            <div class="meta-row">
              <span class="badge info">${service.status || 'active'}</span>
              <span>${service.duration}</span>
            </div>
            <h3>${service.name}</h3>
            <p>${service.description}</p>
            ${service.subServices && service.subServices.length ? `
              <div class="hkp-subservices-box" style="margin-bottom: 12px;">
                <strong>Included Services (${service.subServices.length}):</strong>
                <small style="color: var(--muted); display: block;">${service.subServices.slice(0, 4).join(' • ')}...</small>
              </div>
            ` : ''}
            <div class="meta-row">
              <span>Verified Professional Service</span>
            </div>
            <div class="card-actions">
              ${isCleaning ? `
                <a href="cleaning-services.html" class="btn btn-primary" style="width: 100%; text-align: center;">View Cleaning Services <span>→</span></a>
              ` : isLaundry ? `
                <a href="laundry-services.html" class="btn btn-primary" style="width: 100%; text-align: center;">View Laundry Services <span>→</span></a>
              ` : isGarden ? `
                <a href="garden-services.html" class="btn btn-primary" style="width: 100%; text-align: center;">View Garden Services <span>→</span></a>
              ` : isHousekeeping ? `
                <a href="housekeeping-services.html" class="btn btn-primary" style="width: 100%; text-align: center;">View Housekeeping Services <span>→</span></a>
              ` : isHomeShifting ? `
                <a href="home-shifting-services.html" class="btn btn-primary" style="width: 100%; text-align: center;">Book Service <span>→</span></a>
              ` : `
                <a href="service-details.html?service=${encodeURIComponent(service.serviceId)}" class="btn btn-outline">View Details</a>
                <button type="button" data-book-service="${service.name}" class="btn btn-primary">Book Now</button>
              `}
            </div>
          </div>
        </article>
      `;
    }).join('');

    grid.querySelectorAll('[data-book-service]').forEach(button => {
      button.addEventListener('click', (e) => {
        const svcName = e.currentTarget.getAttribute('data-book-service');
        if (window.HKP && window.HKP.openBookingModal) {
          window.HKP.openBookingModal(svcName);
        } else {
          window.location.href = `service-details.html?service=${encodeURIComponent(svcName)}`;
        }
      });
    });
  }

  renderServiceCards(services);

  // Show Selected Services Summary bar on Services hub whenever MultiCart has items
  const multiBar = document.getElementById('services-multi-bar');
  const summaryEl = document.getElementById('services-selection-summary');
  const bookAllBtn = document.getElementById('services-book-all-btn');
  function syncServicesMultiBar() {
    if (!multiBar || !window.HKP?.MultiCart) return;
    const summary = window.HKP.MultiCart.getSummary();
    if (summary.count > 0) {
      multiBar.style.display = 'flex';
      window.HKP.MultiCart.renderActionBar(summaryEl, bookAllBtn, {
        categoryLabel: 'All Categories',
        onCartChange: syncServicesMultiBar
      });
    } else {
      multiBar.style.display = 'none';
    }
  }
  bookAllBtn?.addEventListener('click', () => window.HKP.MultiCart?.proceedToCheckout());
  syncServicesMultiBar();
});

