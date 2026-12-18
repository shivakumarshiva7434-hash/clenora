// ============================================================
// CLEANORA — Admin Agents Management (Supabase)
// ============================================================
document.addEventListener('DOMContentLoaded', () => {
  const tbody = document.getElementById('admin-agents-tbody');
  const message = document.getElementById('admin-agents-message');
  const searchInput = document.getElementById('agent-search-input');
  if (!tbody) return;

  const escapeHtml = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  window.addEventListener('hkp:auth-ready', async () => {
    try {
      const [{ data: agentUsers, error: profilesError }, { data: agentProfiles }, { data: availRows }, { data: allBookings }] = await Promise.all([
        window.db.from('profiles').select('id, full_name, email, phone, role').eq('role', 'agent').order('created_at', { ascending: false }),
        window.db.from('agent_profiles').select('*'),
        window.db.from('agent_availability').select('*').then(r => r, () => ({ data: [] })),
        window.db.from('bookings').select('id, agent_id, booking_status')
      ]);

      if (profilesError) throw profilesError;

      const agentProfileMap = new Map((agentProfiles || []).map(ap => [ap.id, ap]));
      const availMap = new Map((availRows || []).map(a => [a.agent_id, a]));
      const bookingsList = allBookings || [];

      const agents = (agentUsers || []).map(u => {
        const ap = agentProfileMap.get(u.id) || {};
        const aa = availMap.get(u.id);
        const agBookings = bookingsList.filter(b => b.agent_id === u.id);
        const completed = agBookings.filter(b => window.HKP.normalizeBookingStatus(b) === 'Completed').length;
        const apAvail = typeof ap.availability === 'string'
          ? (() => { try { return JSON.parse(ap.availability); } catch (e) { return {}; } })()
          : (ap.availability || {});
        const mergedAvail = aa ? {
          workingDays: aa.working_days,
          hours: aa.working_hours || `${aa.start_time || '09:00'} - ${aa.end_time || '18:00'}`,
          slots: aa.time_slots || []
        } : apAvail;
        const combinedServices = [...new Set([
          ...(Array.isArray(ap.service_categories) ? ap.service_categories : []),
          ...(Array.isArray(ap.services) ? ap.services : [])
        ])];
        return {
          id: u.id,
          name: u.full_name || 'Name not provided',
          email: u.email || '',
          phone: u.phone || '',
          services: combinedServices,
          service_area: ap.service_area || 'Not listed',
          availability: mergedAvail,
          rating: ap.rating || '—',
          experience: ap.experience || '',
          assignedCount: agBookings.length,
          completedCount: completed,
          status: ap.status || 'inactive',
          approval_status: ap.approval_status || 'pending',
          is_verified: ap.is_verified || false
        };
      });

      const render = () => {
        const q = (searchInput?.value || '').trim().toLowerCase();
        const filtered = agents.filter(a => !q
          || a.name.toLowerCase().includes(q)
          || a.email.toLowerCase().includes(q)
          || a.services.join(',').toLowerCase().includes(q));

        if (!filtered.length) {
          tbody.innerHTML = '<tr><td colspan="5" class="empty-state" style="text-align:center;padding:24px;">No professional accounts found.</td></tr>';
          return;
        }

        tbody.innerHTML = filtered.map(agent => {
          const approved = agent.approval_status === 'approved' && agent.status === 'active';
          const state = approved ? 'Approved & Active' : (agent.approval_status === 'pending' ? 'Pending Approval' : 'Inactive');
          const services = agent.services.join(', ') || 'No services listed yet';
          const days = Array.isArray(agent.availability?.workingDays) && agent.availability.workingDays.length
            ? agent.availability.workingDays.map(d => d.slice(0, 3)).join(', ')
            : 'Not configured';
          const hours = agent.availability?.hours || '—';
          const slotCount = Array.isArray(agent.availability?.slots) ? agent.availability.slots.length : 0;
          return `<tr>
            <td>
              <strong>${escapeHtml(agent.name)}</strong>
              ${agent.email ? `<br><small style="color:#607D9B;">${escapeHtml(agent.email)}</small>` : ''}
              ${agent.phone ? `<br><small style="color:#0D9F91;"><i class="fa-solid fa-phone"></i> ${escapeHtml(agent.phone)}</small>` : ''}
            </td>
            <td>
              <div style="font-size:0.86rem;"><strong>Services:</strong> ${escapeHtml(services)}</div>
              <small style="color:#607D9B;"><i class="fa-regular fa-calendar"></i> ${escapeHtml(days)} • ${escapeHtml(hours)}${slotCount ? ` (${slotCount} slots)` : ''}</small>
            </td>
            <td>
              <div>Assigned: <strong>${agent.assignedCount}</strong></div>
              <div>Completed: <strong style="color:#16A34A;">${agent.completedCount}</strong></div>
              <small style="color:#D97706;">★ ${escapeHtml(String(agent.rating))}${agent.experience ? ' • ' + escapeHtml(agent.experience) : ''}</small>
            </td>
            <td><span class="badge ${approved ? 'success' : 'warning'}">${escapeHtml(state)}</span></td>
            <td>
              <button type="button"
                class="btn ${approved ? 'btn-outline' : 'btn-primary'} btn-sm"
                style="${approved ? 'border-color:#DC2626;color:#DC2626;' : 'background:#0D9F91;border-color:#0D9F91;'}"
                data-agent-action="${approved ? 'deactivate' : 'approve'}"
                data-agent-id="${escapeHtml(agent.id)}">
                ${approved ? 'Deactivate' : 'Approve & Activate'}
              </button>
            </td>
          </tr>`;
        }).join('');

        tbody.querySelectorAll('[data-agent-action]').forEach(button => {
          button.addEventListener('click', async () => {
            const agentId = button.dataset.agentId;
            const actionIsApprove = button.dataset.agentAction === 'approve';
            const agent = agents.find(a => a.id === agentId);
            if (!agent) return;

            button.disabled = true;
            button.textContent = actionIsApprove ? 'Approving...' : 'Deactivating...';
            if (message) message.textContent = '';

            try {
              const agentProfileUpdate = actionIsApprove
                ? { status: 'active', approval_status: 'approved', is_verified: true, approved_at: new Date().toISOString(), updated_at: new Date().toISOString() }
                : { status: 'inactive', updated_at: new Date().toISOString() };

              const { data: updated, error } = await window.db
                .from('agent_profiles')
                .update(agentProfileUpdate)
                .eq('id', agentId)
                .select('id');

              if (error) throw error;
              if (!updated || updated.length === 0) {
                await window.db.from('agent_profiles').insert([{ id: agentId, ...agentProfileUpdate }]);
              }

              agent.status = actionIsApprove ? 'active' : 'inactive';
              agent.approval_status = actionIsApprove ? 'approved' : agent.approval_status;
              agent.is_verified = actionIsApprove ? true : agent.is_verified;

              if (message) {
                message.style.color = '#16A34A';
                message.textContent = actionIsApprove ? 'Professional approved and activated.' : 'Professional deactivated.';
              }
              render();
            } catch (error) {
              console.error('Could not update professional:', error);
              if (message) {
                message.style.color = '#DC2626';
                message.textContent = 'Could not update this professional: ' + (error.message || '');
              }
              button.disabled = false;
              button.textContent = actionIsApprove ? 'Approve & Activate' : 'Deactivate';
            }
          });
        });
      };

      searchInput?.addEventListener('input', render);
      render();
    } catch (error) {
      console.error('Could not load agent management data:', error);
      tbody.innerHTML = '<tr><td colspan="5" role="alert">Could not load agent records. Please try again later.</td></tr>';
    }
  });
});
