document.addEventListener('DOMContentLoaded', () => {
  const grid = document.getElementById('agents-grid');
  if (!grid) return;

  const demo = window.HKP.getDemoData();
  const allServices = demo.services || [];
  const agents = (demo.agents || []).filter((agent) => agent.approvalStatus === 'APPROVED' && agent.status === 'active');

  const urlParams = new URLSearchParams(window.location.search);
  let initialService = urlParams.get('service') || '';

  const serviceSelect = document.querySelector('.filter-panel select:nth-of-type(1)') || document.querySelector('.filter-panel select');
  if (serviceSelect) {
    serviceSelect.innerHTML = `<option value="Any Service">Any Service</option>` + allServices.map(s => `<option value="${s.name}" ${initialService.toLowerCase() === s.name.toLowerCase() ? 'selected' : ''}>${s.name}</option>`).join('');

    serviceSelect.addEventListener('change', (e) => {
      initialService = e.target.value === 'Any Service' ? '' : e.target.value;
      renderAgentsList();
    });
  }

  function renderAgentsList() {
    let filteredAgents = agents;
    if (initialService && initialService !== 'Any Service') {
      filteredAgents = agents.filter(a => (a.services || []).some(s => s.toLowerCase().includes(initialService.toLowerCase())));
    }

    if (!filteredAgents.length) {
      grid.innerHTML = '<div class="empty-state">No approved agents are currently available for this service.</div>';
      return;
    }

    grid.innerHTML = filteredAgents.map((agent) => `
      <article class="agent-card">
        <div class="card-image"><img src="${agent.profileImage}" alt="${agent.name}" /></div>
        <div class="card-body">
          <div class="meta-row">
            <strong>${agent.name}</strong>
            <span class="badge success">${agent.rating || 4.5} ★</span>
          </div>
          <p>${agent.experience} experience</p>
          <p>Services: ${(agent.services || []).join(', ')}</p>
          <p>Area: ${agent.serviceArea}</p>
          <p>Reviews: ${agent.totalReviews || 0}</p>
          <div class="meta-row">
            <span>Verified Specialist</span>
            <span>${agent.availability?.hours || 'Flexible'}</span>
          </div>
          <div class="card-actions">
            <button type="button" class="btn btn-outline" onclick="window.HKP.showToast('Specialist profile verified.', 'info')">View Profile</button>
            <button type="button" data-book-agent="${agent.uid}" class="btn btn-primary">Book Now</button>
          </div>
        </div>
      </article>
    `).join('');

    grid.querySelectorAll('[data-book-agent]').forEach(button => {
      button.addEventListener('click', (e) => {
        const agentUid = e.currentTarget.getAttribute('data-book-agent');
        const svcToBook = initialService && initialService !== 'Any Service' ? initialService : 'Garden Works';
        if (window.HKP && window.HKP.openBookingModal) {
          window.HKP.openBookingModal(svcToBook, agentUid);
        }
      });
    });
  }

  renderAgentsList();
});

