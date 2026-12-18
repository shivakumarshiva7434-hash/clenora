// ============================================================
// CLEANORA — Agent Profile & Service Categories Editor (Supabase)
// Saves & loads "My Service Categories" + profile details
// ============================================================
document.addEventListener('DOMContentLoaded', () => {
  const ALLOWED_CATEGORIES = [
    'Cleaning Works',
    'Laundry Services',
    'Gardening Services',
    'Housekeeping Services',
    'Home Shifting Services'
  ];

  const form = document.getElementById('agent-profile-form');
  const message = document.getElementById('agent-profile-message');
  const svcMessage = document.getElementById('agent-services-message');
  const catGrid = document.getElementById('service-categories-grid');
  const savedPreview = document.getElementById('saved-categories-preview');
  const countBadge = document.getElementById('cat-count-badge');
  const saveServicesBtn = document.getElementById('btn-save-services');
  const editServicesBtn = document.getElementById('btn-edit-services');

  let agentUserId = null;
  let isEditingCategories = true;
  let savedCategories = [];

  const esc = (str) => String(str ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const setField = (name, value) => {
    const field = document.getElementById(`agent-profile-${name}`);
    if (field) field.value = value || '';
  };

  function showSvcBanner(text, type = 'success') {
    if (!svcMessage) return;
    svcMessage.style.display = 'block';
    if (type === 'success') {
      svcMessage.style.background = '#F0FDF4';
      svcMessage.style.color = '#15803D';
      svcMessage.style.border = '1px solid #BBF7D0';
      svcMessage.innerHTML = `<i class="fa-solid fa-circle-check"></i> ${esc(text)}`;
    } else if (type === 'info') {
      svcMessage.style.background = '#F3FAF9';
      svcMessage.style.color = '#0D9F91';
      svcMessage.style.border = '1px solid #A5E4DF';
      svcMessage.innerHTML = `<i class="fa-solid fa-circle-info"></i> ${esc(text)}`;
    } else {
      svcMessage.style.background = '#FEF2F2';
      svcMessage.style.color = '#DC2626';
      svcMessage.style.border = '1px solid #FECACA';
      svcMessage.innerHTML = `<i class="fa-solid fa-circle-exclamation"></i> ${esc(text)}`;
    }
  }

  function getSelectedCategories() {
    const checked = [];
    catGrid?.querySelectorAll('input[name="serviceCategory"]:checked').forEach(cb => {
      const normalized = window.HKP?.normalizeCategoryName ? window.HKP.normalizeCategoryName(cb.value) : cb.value.trim();
      if (ALLOWED_CATEGORIES.includes(normalized) && !checked.includes(normalized)) {
        checked.push(normalized);
      }
    });
    return checked;
  }

  function syncCategoryCheckboxes(selectedList) {
    const cleanSet = new Set(
      (Array.isArray(selectedList) ? selectedList : [])
        .map(v => (window.HKP?.normalizeCategoryName ? window.HKP.normalizeCategoryName(v) : String(v || '').trim()))
        .filter(v => ALLOWED_CATEGORIES.includes(v))
    );

    catGrid?.querySelectorAll('.cat-option').forEach(label => {
      const cb = label.querySelector('input[type="checkbox"]');
      if (!cb) return;
      const checked = cleanSet.has(cb.value);
      cb.checked = checked;
      cb.disabled = !isEditingCategories;
      label.classList.toggle('selected', checked);
      label.classList.toggle('locked', !isEditingCategories);
    });

    const selectedNow = getSelectedCategories();
    if (countBadge) countBadge.textContent = `${selectedNow.length} Selected`;

    if (editServicesBtn && saveServicesBtn) {
      editServicesBtn.style.display = isEditingCategories ? 'none' : 'inline-flex';
      saveServicesBtn.style.display = isEditingCategories ? 'inline-flex' : 'none';
    }
  }

  function renderSavedPreview(cats) {
    if (!savedPreview) return;
    if (!cats.length) {
      savedPreview.innerHTML = '<span style="color:#B45309;font-size:0.86rem;"><i class="fa-solid fa-triangle-exclamation"></i> No service categories saved yet. Choose at least one category below and click Save Services.</span>';
      return;
    }
    savedPreview.innerHTML = '<strong style="font-size:0.82rem;color:#142D4A;margin-right:4px;">Saved Categories:</strong>'
      + cats.map(c => `<span class="cat-pill"><i class="fa-solid fa-check"></i> ${esc(c)}</span>`).join('');
  }

  catGrid?.addEventListener('change', (e) => {
    const cb = e.target;
    if (!cb || cb.name !== 'serviceCategory') return;
    const label = cb.closest('.cat-option');
    if (label) label.classList.toggle('selected', cb.checked);
    const current = getSelectedCategories();
    if (countBadge) countBadge.textContent = `${current.length} Selected`;
  });

  editServicesBtn?.addEventListener('click', () => {
    isEditingCategories = true;
    syncCategoryCheckboxes(savedCategories.length ? savedCategories : getSelectedCategories());
    showSvcBanner('Select or unselect categories below, then click Save Services.', 'info');
  });

  async function saveAgentCategoriesAndServices(categories, extraServices = null) {
    const uniqueCats = [...new Set(
      (categories || [])
        .map(c => (window.HKP?.normalizeCategoryName ? window.HKP.normalizeCategoryName(c) : String(c || '').trim()))
        .filter(c => ALLOWED_CATEGORIES.includes(c))
    )];

    const extraInput = (document.getElementById('agent-profile-services')?.value || '')
      .split(',').map(s => s.trim()).filter(Boolean);
    const combinedExtra = Array.isArray(extraServices) ? extraServices : extraInput;

    // Deduplicate combined services list (keep categories + any extra granular service names)
    const mergedServices = [...new Set([...uniqueCats, ...combinedExtra])];

    const payload = {
      service_categories: uniqueCats,
      services: mergedServices,
      specialization: document.getElementById('agent-profile-specialization')?.value.trim() || uniqueCats.join(', '),
      updated_at: new Date().toISOString()
    };

    const { data: updatedRows, error: updErr } = await window.db
      .from('agent_profiles')
      .update(payload)
      .eq('id', agentUserId)
      .select('id, service_categories, services');

    if (updErr) throw updErr;

    if (!updatedRows || updatedRows.length === 0) {
      const { error: insErr } = await window.db
        .from('agent_profiles')
        .insert([{ id: agentUserId, ...payload }])
        .select('id');
      if (insErr) throw insErr;
    }

    savedCategories = uniqueCats;
    isEditingCategories = false;
    syncCategoryCheckboxes(savedCategories);
    renderSavedPreview(savedCategories);
    return uniqueCats;
  }

  saveServicesBtn?.addEventListener('click', async () => {
    if (!agentUserId || !window.db) {
      showSvcBanner('Session is not ready yet. Please wait a moment and try again.', 'error');
      return;
    }
    const chosen = getSelectedCategories();
    if (!chosen.length) {
      showSvcBanner('Please select at least one Service Category before saving.', 'error');
      return;
    }

    saveServicesBtn.disabled = true;
    saveServicesBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving...';

    try {
      await saveAgentCategoriesAndServices(chosen);
      showSvcBanner(`Saved ${chosen.length} service categor${chosen.length === 1 ? 'y' : 'ies'} to your profile!`, 'success');
      window.HKP?.showToast?.('Service categories saved successfully!', 'success');
    } catch (err) {
      console.error('Could not save service categories:', err);
      showSvcBanner('Could not save services: ' + (err.message || 'Please try again.'), 'error');
      window.HKP?.showToast?.('Failed to save service categories.', 'error');
    } finally {
      saveServicesBtn.disabled = false;
      saveServicesBtn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Save Services';
    }
  });

  async function initAgentProfile(user) {
    agentUserId = user?.uid || user?.id;
    if (!agentUserId || !window.db) return;

    try {
      const [{ data: profile }, { data: agentProfile }] = await Promise.all([
        window.db.from('profiles').select('*').eq('id', agentUserId).maybeSingle(),
        window.db.from('agent_profiles').select('*').eq('id', agentUserId).maybeSingle()
      ]);

      setField('name', profile?.full_name || user.name || '');
      setField('phone', profile?.phone || user.phone || '');
      setField('experience', agentProfile?.experience || '');
      setField('specialization', agentProfile?.specialization || '');
      setField('image', profile?.profile_image || '');
      setField('description', agentProfile?.description || '');

      const rawCats = Array.isArray(agentProfile?.service_categories) ? agentProfile.service_categories : [];
      const rawServices = Array.isArray(agentProfile?.services) ? agentProfile.services : [];

      // Derive saved categories from service_categories + any matching category names in services
      const inferredCats = [...new Set([
        ...rawCats,
        ...rawServices.filter(s => ALLOWED_CATEGORIES.includes(window.HKP?.normalizeCategoryName ? window.HKP.normalizeCategoryName(s) : s))
      ].map(s => (window.HKP?.normalizeCategoryName ? window.HKP.normalizeCategoryName(s) : String(s || '').trim()))
       .filter(c => ALLOWED_CATEGORIES.includes(c)))];

      const extraGranular = rawServices.filter(s => {
        const norm = window.HKP?.normalizeCategoryName ? window.HKP.normalizeCategoryName(s) : s;
        return !ALLOWED_CATEGORIES.includes(norm);
      });
      setField('services', extraGranular.join(', '));

      savedCategories = inferredCats;
      isEditingCategories = savedCategories.length === 0;
      syncCategoryCheckboxes(savedCategories);
      renderSavedPreview(savedCategories);
    } catch (error) {
      console.error('Could not load professional profile:', error);
      if (message) message.textContent = error.message || 'Unable to load your profile.';
      showSvcBanner('Could not load saved service categories: ' + (error.message || ''), 'error');
    }
  }

  window.addEventListener('hkp:auth-ready', (e) => {
    initAgentProfile(e.detail?.user);
  });

  form?.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!agentUserId || !window.db) {
      if (message) message.textContent = 'Your profile is not ready to save.';
      return;
    }

    const saveButton = document.getElementById('save-agent-profile');
    if (saveButton) { saveButton.disabled = true; saveButton.textContent = 'Saving...'; }
    if (message) message.textContent = '';

    const name = document.getElementById('agent-profile-name')?.value.trim() || '';
    const phone = document.getElementById('agent-profile-phone')?.value.trim() || '';
    const selectedCats = getSelectedCategories();
    const extraServices = (document.getElementById('agent-profile-services')?.value || '')
      .split(',').map(s => s.trim()).filter(Boolean);
    const mergedServices = [...new Set([...selectedCats, ...extraServices])];

    try {
      const { error: profileError } = await window.db.from('profiles').update({
        full_name: name,
        phone,
        profile_image: document.getElementById('agent-profile-image')?.value.trim() || '',
        updated_at: new Date().toISOString()
      }).eq('id', agentUserId);
      if (profileError) throw profileError;

      const agentPayload = {
        experience: document.getElementById('agent-profile-experience')?.value.trim() || '',
        specialization: document.getElementById('agent-profile-specialization')?.value.trim() || selectedCats.join(', '),
        service_categories: selectedCats,
        services: mergedServices,
        description: document.getElementById('agent-profile-description')?.value.trim() || '',
        updated_at: new Date().toISOString()
      };

      const { data: updatedAp, error: agentError } = await window.db
        .from('agent_profiles')
        .update(agentPayload)
        .eq('id', agentUserId)
        .select('id');
      if (agentError) throw agentError;

      if (!updatedAp || updatedAp.length === 0) {
        const { error: insErr } = await window.db.from('agent_profiles').insert([{ id: agentUserId, ...agentPayload }]);
        if (insErr) throw insErr;
      }

      savedCategories = selectedCats;
      renderSavedPreview(savedCategories);

      if (message) {
        message.style.color = '#15803D';
        message.textContent = 'Profile saved successfully.';
      }
      window.HKP?.showToast?.('Profile saved.', 'success');

      const cached = window.HKP?.getUser?.();
      if (cached) {
        cached.name = name;
        cached.full_name = name;
        cached.phone = phone;
        window.HKP?.setUser?.(cached);
      }
    } catch (error) {
      console.error('Could not save professional profile:', error);
      if (message) {
        message.style.color = '#DC2626';
        message.textContent = 'Unable to save your profile: ' + (error.message || 'Please try again.');
      }
      window.HKP?.showToast?.('Unable to save your profile.', 'error');
    } finally {
      if (saveButton) { saveButton.disabled = false; saveButton.textContent = 'Save Profile'; }
    }
  });
});
