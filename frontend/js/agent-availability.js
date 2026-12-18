// ============================================================
// CLEANORA — Agent Availability Management (Supabase)
// Saves & loads Working Days, Working Hours & Time Slots
// Persists in agent_profiles.availability AND agent_availability
// ============================================================
document.addEventListener('DOMContentLoaded', async () => {
  const DAYS_ORDER = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const dayChipsContainer = document.getElementById('avail-days-container');
  const startTimeInput = document.getElementById('avail-start-time');
  const endTimeInput = document.getElementById('avail-end-time');
  const hoursPreview = document.getElementById('avail-hours-preview');
  const newSlotInput = document.getElementById('avail-new-slot');
  const addSlotBtn = document.getElementById('btn-add-slot');
  const slotsContainer = document.getElementById('avail-slots-list');
  const genSlotsBtn = document.getElementById('btn-generate-standard-slots');
  const saveBtn = document.getElementById('btn-save-availability');
  const statusBanner = document.getElementById('avail-status-banner');
  const formPanel = document.getElementById('avail-form-panel');

  if (!window.db) {
    showStatus('Supabase is not configured. Please check supabase-client.js.', 'error');
    return;
  }

  const { data: { session } } = await window.db.auth.getSession();
  if (!session?.user) {
    window.location.href = '../auth.html?mode=login';
    return;
  }

  const agentId = session.user.id;
  let selectedDays = new Set(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']);
  let timeSlots = ['09:00 AM', '11:00 AM', '01:00 PM', '03:00 PM', '05:00 PM'];
  let editingSlotIndex = null;

  function showStatus(msg, type = 'success') {
    if (!statusBanner) return;
    statusBanner.style.display = 'block';
    if (type === 'success') {
      statusBanner.style.background = '#F0FDF4';
      statusBanner.style.color = '#15803D';
      statusBanner.style.border = '1px solid #BBF7D0';
      statusBanner.innerHTML = `<i class="fa-solid fa-circle-check"></i> ${escapeHtml(msg)}`;
    } else if (type === 'info') {
      statusBanner.style.background = '#F3FAF9';
      statusBanner.style.color = '#0D9F91';
      statusBanner.style.border = '1px solid #A5E4DF';
      statusBanner.innerHTML = `<i class="fa-solid fa-circle-info"></i> ${escapeHtml(msg)}`;
    } else {
      statusBanner.style.background = '#FEF2F2';
      statusBanner.style.color = '#DC2626';
      statusBanner.style.border = '1px solid #FECACA';
      statusBanner.innerHTML = `<i class="fa-solid fa-circle-exclamation"></i> ${escapeHtml(msg)}`;
    }
  }

  function escapeHtml(str) {
    return String(str ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function to24h(label) {
    if (!label) return '09:00';
    const str = String(label).trim().toUpperCase();
    const m12 = str.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/);
    if (m12) {
      let h = parseInt(m12[1], 10);
      const min = m12[2];
      const ap = m12[3];
      if (ap === 'PM' && h < 12) h += 12;
      if (ap === 'AM' && h === 12) h = 0;
      return `${String(h).padStart(2, '0')}:${min}`;
    }
    const m24 = str.match(/^(\d{1,2}):(\d{2})/);
    if (m24) return `${String(parseInt(m24[1], 10)).padStart(2, '0')}:${m24[2]}`;
    return '09:00';
  }

  function to12h(timeStr) {
    return window.HKP?.normalizeTimeSlotLabel ? window.HKP.normalizeTimeSlotLabel(timeStr) : timeStr;
  }

  function normalizeDayFull(d) {
    const prefix = String(d || '').trim().toLowerCase().slice(0, 3);
    const match = DAYS_ORDER.find(full => full.slice(0, 3).toLowerCase() === prefix);
    return match || null;
  }

  function sortSlotsChronologically(arr) {
    const toMins = window.HKP?.timeToMinutes || ((t) => {
      const m = to24h(t).split(':');
      return parseInt(m[0], 10) * 60 + parseInt(m[1], 10);
    });
    return [...arr].sort((a, b) => toMins(a) - toMins(b));
  }

  function renderDays() {
    if (!dayChipsContainer) return;
    dayChipsContainer.innerHTML = DAYS_ORDER.map(day => {
      const active = selectedDays.has(day);
      return `
        <button type="button" class="avail-day-chip ${active ? 'active' : ''}" data-day="${day}" aria-pressed="${active}">
          ${active ? '<i class="fa-solid fa-check"></i> ' : ''}${day}
        </button>
      `;
    }).join('');

    dayChipsContainer.querySelectorAll('.avail-day-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        const day = btn.dataset.day;
        if (selectedDays.has(day)) {
          selectedDays.delete(day);
        } else {
          selectedDays.add(day);
        }
        renderDays();
      });
    });
  }

  function updateHoursPreview() {
    const start12 = to12h(startTimeInput?.value || '09:00');
    const end12 = to12h(endTimeInput?.value || '18:00');
    if (hoursPreview) hoursPreview.textContent = `${start12} - ${end12}`;
  }

  function renderSlots() {
    if (!slotsContainer) return;
    if (!timeSlots.length) {
      slotsContainer.innerHTML = '<div style="color:#607D9B;font-size:0.88rem;padding:10px 0;">No time slots added yet. Use the time picker above to add slots.</div>';
      return;
    }

    slotsContainer.innerHTML = timeSlots.map((slot, idx) => {
      if (editingSlotIndex === idx) {
        return `
          <span class="avail-slot-pill" style="padding:4px 8px;">
            <input type="time" id="avail-edit-slot-input-${idx}" value="${escapeHtml(to24h(slot))}" style="border:1px solid #E1ECEF;border-radius:6px;padding:3px 6px;font-family:inherit;font-size:0.85rem;" />
            <button type="button" class="avail-slot-edit" data-save-edit-slot="${idx}" title="Apply edit" aria-label="Save edited slot"><i class="fa-solid fa-check"></i></button>
            <button type="button" class="avail-slot-remove" data-cancel-edit-slot="${idx}" title="Cancel edit" aria-label="Cancel edit">&times;</button>
          </span>
        `;
      }
      return `
        <span class="avail-slot-pill">
          <i class="fa-regular fa-clock" style="color:#0D9F91;"></i>
          <strong>${escapeHtml(slot)}</strong>
          <button type="button" class="avail-slot-edit" data-edit-slot="${idx}" title="Edit ${escapeHtml(slot)}" aria-label="Edit ${escapeHtml(slot)}"><i class="fa-solid fa-pen"></i></button>
          <button type="button" class="avail-slot-remove" data-remove-slot="${idx}" title="Remove ${escapeHtml(slot)}" aria-label="Remove ${escapeHtml(slot)}">&times;</button>
        </span>
      `;
    }).join('');

    slotsContainer.querySelectorAll('[data-edit-slot]').forEach(btn => {
      btn.addEventListener('click', () => {
        editingSlotIndex = parseInt(btn.dataset.editSlot, 10);
        renderSlots();
      });
    });

    slotsContainer.querySelectorAll('[data-cancel-edit-slot]').forEach(btn => {
      btn.addEventListener('click', () => {
        editingSlotIndex = null;
        renderSlots();
      });
    });

    slotsContainer.querySelectorAll('[data-save-edit-slot]').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.saveEditSlot, 10);
        const inp = document.getElementById(`avail-edit-slot-input-${idx}`);
        if (!inp || !inp.value) return;
        const formatted = to12h(inp.value);
        const toMins = window.HKP?.timeToMinutes;
        if (toMins) {
          const sMin = toMins(startTimeInput.value);
          const eMin = toMins(endTimeInput.value);
          const nMin = toMins(formatted);
          if (nMin < sMin || nMin > eMin) {
            showStatus(`Time slot ${formatted} is outside your Working Hours (${to12h(startTimeInput.value)} - ${to12h(endTimeInput.value)}).`, 'error');
            return;
          }
        }
        if (timeSlots.some((s, i) => i !== idx && s === formatted)) {
          showStatus(`Time slot ${formatted} already exists.`, 'info');
          return;
        }
        timeSlots[idx] = formatted;
        editingSlotIndex = null;
        timeSlots = sortSlotsChronologically(timeSlots);
        renderSlots();
        showStatus(`Slot updated to ${formatted}. Click "Save Availability" to persist.`, 'info');
      });
    });

    slotsContainer.querySelectorAll('[data-remove-slot]').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.removeSlot, 10);
        if (!isNaN(idx) && idx >= 0 && idx < timeSlots.length) {
          if (editingSlotIndex === idx) editingSlotIndex = null;
          timeSlots.splice(idx, 1);
          renderSlots();
        }
      });
    });
  }

  // Presets for Working Days
  document.querySelectorAll('[data-day-preset]').forEach(btn => {
    btn.addEventListener('click', () => {
      const p = btn.dataset.dayPreset;
      if (p === 'weekdays') selectedDays = new Set(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']);
      else if (p === 'monsat') selectedDays = new Set(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']);
      else selectedDays = new Set(DAYS_ORDER);
      renderDays();
    });
  });

  startTimeInput?.addEventListener('change', updateHoursPreview);
  endTimeInput?.addEventListener('change', updateHoursPreview);

  addSlotBtn?.addEventListener('click', () => {
    const raw = newSlotInput?.value;
    if (!raw) {
      showStatus('Please choose a time before clicking Add Time Slot.', 'error');
      return;
    }

    const formatted = to12h(raw);
    const toMins = window.HKP?.timeToMinutes;
    if (toMins) {
      const sMin = toMins(startTimeInput.value);
      const eMin = toMins(endTimeInput.value);
      const nMin = toMins(formatted);
      if (nMin < sMin || nMin > eMin) {
        showStatus(`Time slot ${formatted} is outside your Working Hours (${to12h(startTimeInput.value)} - ${to12h(endTimeInput.value)}).`, 'error');
        return;
      }
    }

    if (timeSlots.includes(formatted)) {
      showStatus(`Time slot ${formatted} is already added.`, 'info');
      return;
    }

    timeSlots.push(formatted);
    timeSlots = sortSlotsChronologically(timeSlots);
    renderSlots();
    if (statusBanner) statusBanner.style.display = 'none';
  });

  genSlotsBtn?.addEventListener('click', () => {
    const standard = window.HKP?.AVAILABLE_TIME_SLOTS || ['09:00 AM', '11:00 AM', '01:00 PM', '03:00 PM', '05:00 PM'];
    const toMins = window.HKP?.timeToMinutes;
    if (toMins) {
      const sMin = toMins(startTimeInput.value);
      const eMin = toMins(endTimeInput.value);
      timeSlots = standard.filter(t => {
        const m = toMins(t);
        return m >= sMin && m <= eMin;
      });
    } else {
      timeSlots = [...standard];
    }
    renderSlots();
    showStatus('Standard slots generated inside your working hours. Click "Save Availability" to persist.', 'info');
  });

  // ── 1. Load saved availability from Supabase ─────────────
  async function loadSavedAvailability() {
    try {
      // Try normalized agent_availability table first (if migration applied)
      let loaded = null;
      try {
        const { data: aaRow, error: aaErr } = await window.db
          .from('agent_availability')
          .select('*')
          .eq('agent_id', agentId)
          .maybeSingle();
        if (!aaErr && aaRow) {
          loaded = {
            workingDays: aaRow.working_days,
            startTime: aaRow.start_time,
            endTime: aaRow.end_time,
            hours: aaRow.working_hours,
            slots: aaRow.time_slots
          };
        }
      } catch (e) {}

      // Primary fallback: existing agent_profiles.availability JSONB column
      const { data: apRow, error: apErr } = await window.db
        .from('agent_profiles')
        .select('id, status, approval_status, availability')
        .eq('id', agentId)
        .maybeSingle();

      if (!apErr && apRow && apRow.availability && !loaded) {
        loaded = typeof apRow.availability === 'string' ? JSON.parse(apRow.availability) : apRow.availability;
      }

      if (loaded) {
        if (Array.isArray(loaded.workingDays) && loaded.workingDays.length > 0) {
          const normalized = loaded.workingDays.map(normalizeDayFull).filter(Boolean);
          if (normalized.length > 0) selectedDays = new Set(normalized);
        } else if (Array.isArray(loaded.workingDays)) {
          selectedDays = new Set();
        }

        if (loaded.startTime && startTimeInput) startTimeInput.value = to24h(loaded.startTime);
        else if (loaded.hours && loaded.hours.includes('-') && startTimeInput) {
          const parts = loaded.hours.split('-');
          startTimeInput.value = to24h(parts[0]);
          if (parts[1] && endTimeInput) endTimeInput.value = to24h(parts[1]);
        }
        if (loaded.endTime && endTimeInput) endTimeInput.value = to24h(loaded.endTime);

        if (Array.isArray(loaded.slots)) {
          timeSlots = sortSlotsChronologically([...new Set(loaded.slots.map(to12h).filter(Boolean))]);
        }
      }
    } catch (err) {
      console.warn('[Availability] Load error:', err);
      showStatus('Could not fetch previously saved availability: ' + (err.message || ''), 'error');
    }

    renderDays();
    updateHoursPreview();
    renderSlots();
    if (formPanel) formPanel.style.opacity = '1';
  }

  // ── 2. Save Availability to Supabase ─────────────────────
  saveBtn?.addEventListener('click', async () => {
    const workingDaysArr = DAYS_ORDER.filter(d => selectedDays.has(d));
    const startVal = startTimeInput?.value || '09:00';
    const endVal = endTimeInput?.value || '18:00';

    if (workingDaysArr.length === 0) {
      showStatus('Please select at least one Working Day.', 'error');
      return;
    }

    const toMins = window.HKP?.timeToMinutes;
    if (toMins && toMins(endVal) <= toMins(startVal)) {
      showStatus('End Time must be later than Start Time.', 'error');
      return;
    }

    if (timeSlots.length === 0) {
      showStatus('Please add at least one Time Slot before saving.', 'error');
      return;
    }

    const hoursLabel = `${to12h(startVal)} - ${to12h(endVal)}`;
    const cleanSlots = sortSlotsChronologically([...new Set(timeSlots.map(to12h))]);
    const availabilityPayload = {
      agent_id: agentId,
      workingDays: workingDaysArr,
      startTime: startVal,
      endTime: endVal,
      hours: hoursLabel,
      slots: cleanSlots,
      updatedAt: new Date().toISOString()
    };

    saveBtn.disabled = true;
    saveBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving Availability...';

    try {
      let savedSuccessfully = false;

      // 1. Try secure RPC first if deployed
      try {
        const { data: rpcRes, error: rpcErr } = await window.db.rpc('save_agent_availability', {
          p_working_days: workingDaysArr,
          p_start_time: startVal,
          p_end_time: endVal,
          p_hours: hoursLabel,
          p_slots: cleanSlots
        });
        if (!rpcErr && rpcRes && rpcRes.success) {
          savedSuccessfully = true;
        }
      } catch (rpcEx) {}

      // 2. Direct update on agent_profiles (works on existing DB immediately!)
      if (!savedSuccessfully) {
        const { data: updatedRows, error: updErr } = await window.db
          .from('agent_profiles')
          .update({
            availability: availabilityPayload,
            updated_at: new Date().toISOString()
          })
          .eq('id', agentId)
          .select('id, availability');

        if (updErr) throw updErr;

        if (!updatedRows || updatedRows.length === 0) {
          // Row didn't exist yet in agent_profiles — attempt insert
          const { error: insErr } = await window.db
            .from('agent_profiles')
            .insert([{ id: agentId, availability: availabilityPayload }])
            .select('id');
          if (insErr) {
            throw new Error('Supabase RLS blocked creating your agent_profiles row (' + insErr.message + '). Please run supabase/slot-booking-migration.sql in Supabase SQL Editor to enable saving availability.');
          }
        }
        savedSuccessfully = true;
      }

      // 3. Best-effort sync to agent_availability table if present
      try {
        await window.db.from('agent_availability').upsert([{
          agent_id: agentId,
          working_days: workingDaysArr,
          start_time: startVal,
          end_time: endVal,
          working_hours: hoursLabel,
          time_slots: cleanSlots,
          updated_at: new Date().toISOString()
        }], { onConflict: 'agent_id' });
      } catch (e) {}

      showStatus('Availability Saved Successfully', 'success');
      window.HKP?.showToast?.('Availability Saved Successfully', 'success');
    } catch (err) {
      console.error('[Availability] Save failed:', err);
      const errMsg = err?.message || 'Unable to save availability. Please try again.';
      showStatus('Save Failed: ' + errMsg, 'error');
      window.HKP?.showToast?.('Failed to save availability: ' + errMsg, 'error');
    } finally {
      saveBtn.disabled = false;
      saveBtn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Save Availability';
    }
  });

  await loadSavedAvailability();
});
