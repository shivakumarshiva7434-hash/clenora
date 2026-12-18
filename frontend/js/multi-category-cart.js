// ============================================================
// CLEANORA — Multi-Category Persistent Booking Cart
// Preserves selected services across all 5 categories, displays
// the Selected Services Summary, and provides "+ ADD ANOTHER CATEGORY"
// ============================================================
(function () {
  window.HKP = window.HKP || {};

  const STORAGE_KEY = 'hkp_multi_category_cart';
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function readCart() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function writeCart(items) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items || []));
    } catch (e) {}
  }

  function normalizeItem(item) {
    const catalog = window.HKP.getAllServicesList ? window.HKP.getAllServicesList() : [];
    const found = catalog.find(c => c.id === item.id || String(c.name).toLowerCase() === String(item.name || '').toLowerCase());
    const category = window.HKP.normalizeCategoryName
      ? window.HKP.normalizeCategoryName(item.category || found?.category || 'Cleaning Works')
      : (item.category || found?.category || 'Cleaning Works');

    return {
      id: item.id || found?.id || ('svc-' + Math.random().toString(36).slice(2, 7)),
      name: found?.name || item.name || item.service_name || 'Service',
      title: found?.title || item.title || item.name || 'Service',
      category,
      price: Number((found && found.price > 0) ? found.price : (item.price || 0)),
      duration: found?.duration || item.duration || '1–2 hours',
      image: found?.image || item.image || 'images/room-cleaning.jpg',
      description: found?.description || item.description || '',
      hasEventType: !!(found?.hasEventType || item.hasEventType),
      serviceOption: item.serviceOption || item.service_option || '',
      itemsSummary: item.itemsSummary || '',
      frequency: item.frequency || ''
    };
  }

  const MultiCart = {
    getCart() {
      return readCart();
    },

    hasService(serviceId) {
      return readCart().some(s => s.id === serviceId);
    },

    addService(item) {
      const cart = readCart();
      const norm = normalizeItem(item);
      if (cart.some(s => s.id === norm.id)) {
        return { added: false, duplicate: true, cart };
      }
      cart.push(norm);
      writeCart(cart);
      return { added: true, duplicate: false, cart };
    },

    removeService(serviceId) {
      const next = readCart().filter(s => s.id !== serviceId);
      writeCart(next);
      return next;
    },

    toggleService(item) {
      if (this.hasService(item.id)) {
        const next = this.removeService(item.id);
        return { added: false, cart: next };
      }
      return this.addService(item);
    },

    clearCart() {
      writeCart([]);
    },

    getSummary() {
      const cart = readCart();
      const totalPrice = window.HKP.calculateTotalPrice ? window.HKP.calculateTotalPrice(cart) : cart.reduce((s, i) => s + Number(i.price || 0), 0);
      const totalDuration = window.HKP.calculateTotalDuration ? window.HKP.calculateTotalDuration(cart) : '—';
      const grouped = new Map();
      cart.forEach(item => {
        const cat = window.HKP.normalizeCategoryName ? window.HKP.normalizeCategoryName(item.category) : (item.category || 'Services');
        if (!grouped.has(cat)) grouped.set(cat, []);
        grouped.get(cat).push(item);
      });
      return {
        cart,
        count: cart.length,
        totalPrice,
        totalDuration,
        grouped
      };
    },

    proceedToCheckout() {
      const summary = this.getSummary();
      if (!summary.count) return;
      const categories = [...summary.grouped.keys()];
      const payload = {
        mainService: categories.length > 1 ? `Multiple Categories (${categories.length})` : (categories[0] || 'Home Services'),
        categories,
        services: summary.cart
      };
      if (window.HKP && window.HKP.openBookingModal) {
        window.HKP.openBookingModal(payload);
      } else {
        sessionStorage.setItem('hkp_pending_booking', JSON.stringify(payload));
        window.location.href = 'customer/book-service.html';
      }
    },

    // Opens the "+ ADD ANOTHER CATEGORY" interactive modal (supports switching pages OR adding inline!)
    openCategoryPickerModal(onChanged) {
      document.getElementById('hkp-add-cat-modal')?.remove();

      const categories = window.HKP.CATEGORY_META || [];
      const allServices = window.HKP.getAllServicesList ? window.HKP.getAllServicesList() : [];
      const isSubdir = window.HKP.isCustomerSubpath ? window.HKP.isCustomerSubpath() : false;
      const pagePrefix = isSubdir ? '../' : '';

      const modal = document.createElement('div');
      modal.id = 'hkp-add-cat-modal';
      modal.style.cssText = 'position:fixed;inset:0;background:rgba(20,45,74,0.65);backdrop-filter:blur(4px);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px;';

      let activeCatKey = null;

      const renderModalBody = () => {
        const summary = this.getSummary();
        if (!activeCatKey) {
          modal.innerHTML = `
            <div style="background:#fff;width:100%;max-width:640px;max-height:90vh;overflow-y:auto;border-radius:18px;box-shadow:0 20px 50px rgba(20,45,74,0.25);border:1px solid #E1ECEF;">
              <div style="padding:20px 24px;background:#F3FAF9;border-bottom:1px solid #E1ECEF;display:flex;justify-content:space-between;align-items:center;">
                <div>
                  <h3 style="margin:0;color:#142D4A;font-family:'Poppins',sans-serif;font-size:1.2rem;">+ Add Another Category</h3>
                  <p style="margin:4px 0 0;color:#607D9B;font-size:0.86rem;">Choose a service category — your ${summary.count} currently selected service${summary.count === 1 ? '' : 's'} will be preserved.</p>
                </div>
                <button type="button" id="hkp-cat-close" style="background:none;border:none;font-size:1.5rem;color:#607D9B;cursor:pointer;">&times;</button>
              </div>
              <div style="padding:20px 24px;display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px;">
                ${categories.map(cat => {
                  const selInCat = summary.grouped.get(cat.key)?.length || 0;
                  return `
                    <div style="border:1.5px solid ${selInCat > 0 ? '#0D9F91' : '#E1ECEF'};background:${selInCat > 0 ? '#F3FAF9' : '#fff'};border-radius:12px;padding:16px;display:flex;flex-direction:column;gap:8px;">
                      <div style="display:flex;justify-content:space-between;align-items:center;">
                        <strong style="color:#142D4A;font-size:1rem;"><i class="fa-solid ${esc(cat.icon)}" style="color:#0D9F91;margin-right:6px;"></i>${esc(cat.key)}</strong>
                        ${selInCat > 0 ? `<span style="background:#0D9F91;color:#fff;font-size:0.72rem;font-weight:700;padding:2px 8px;border-radius:99px;">${selInCat} Added</span>` : ''}
                      </div>
                      <p style="margin:0;color:#607D9B;font-size:0.82rem;line-height:1.4;">${esc(cat.desc)}</p>
                      <div style="display:flex;gap:8px;margin-top:auto;padding-top:6px;">
                        <button type="button" class="btn btn-primary btn-sm" data-browse-cat="${esc(cat.key)}" style="flex:1;background:#0D9F91;border-color:#0D9F91;font-size:0.82rem;padding:7px 10px;">Select Services</button>
                        <a href="${pagePrefix}${cat.page}" class="btn btn-outline btn-sm" style="font-size:0.8rem;padding:7px 10px;border-color:#E1ECEF;">Open Page →</a>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
              <div style="padding:14px 24px;border-top:1px solid #E1ECEF;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;background:#fff;">
                <span style="font-size:0.9rem;color:#142D4A;font-weight:700;">Total: ${summary.count} Service${summary.count === 1 ? '' : 's'} (₹${summary.totalPrice.toLocaleString('en-IN')})</span>
                <button type="button" id="hkp-cat-done" class="btn btn-outline btn-sm">Done</button>
              </div>
            </div>
          `;

          modal.querySelectorAll('[data-browse-cat]').forEach(btn => {
            btn.addEventListener('click', () => {
              activeCatKey = btn.dataset.browseCat;
              renderModalBody();
            });
          });
        } else {
          const catMeta = categories.find(c => c.key === activeCatKey);
          const catServices = allServices.filter(s => s.category === activeCatKey);
          modal.innerHTML = `
            <div style="background:#fff;width:100%;max-width:680px;max-height:90vh;overflow-y:auto;border-radius:18px;box-shadow:0 20px 50px rgba(20,45,74,0.25);border:1px solid #E1ECEF;">
              <div style="padding:18px 24px;background:#F3FAF9;border-bottom:1px solid #E1ECEF;display:flex;justify-content:space-between;align-items:center;gap:10px;">
                <div style="display:flex;align-items:center;gap:10px;">
                  <button type="button" id="hkp-cat-back" class="btn btn-outline btn-sm" style="padding:5px 10px;">← Categories</button>
                  <div>
                    <h3 style="margin:0;color:#142D4A;font-family:'Poppins',sans-serif;font-size:1.15rem;">${esc(activeCatKey)}</h3>
                    <small style="color:#607D9B;">Add or remove services — previous selections stay saved.</small>
                  </div>
                </div>
                <button type="button" id="hkp-cat-close" style="background:none;border:none;font-size:1.5rem;color:#607D9B;cursor:pointer;">&times;</button>
              </div>
              <div style="padding:18px 24px;display:flex;flex-direction:column;gap:10px;">
                ${catServices.map(svc => {
                  const added = this.hasService(svc.id);
                  return `
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;padding:12px 14px;border:1.5px solid ${added ? '#0D9F91' : '#E1ECEF'};background:${added ? '#F3FAF9' : '#fff'};border-radius:12px;flex-wrap:wrap;">
                      <div style="flex:1;min-width:180px;">
                        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                          <strong style="color:#142D4A;font-size:0.96rem;">${esc(svc.name)}</strong>
                          ${added ? '<span style="background:#0D9F91;color:#fff;font-size:0.72rem;font-weight:700;padding:2px 8px;border-radius:99px;">✓ Added</span>' : ''}
                        </div>
                        <div style="font-size:0.82rem;color:#607D9B;margin-top:2px;">
                          <i class="fa-regular fa-clock"></i> ${esc(svc.duration)} • <strong style="color:#0D9F91;">₹${Number(svc.price).toLocaleString('en-IN')}</strong>
                        </div>
                      </div>
                      <button type="button" data-toggle-svc="${esc(svc.id)}" class="btn btn-sm ${added ? 'btn-outline' : 'btn-primary'}" style="${added ? 'border-color:#DC2626;color:#DC2626;' : 'background:#0D9F91;border-color:#0D9F91;'}padding:7px 14px;font-weight:600;">
                        ${added ? 'Remove' : '+ Add Service'}
                      </button>
                    </div>
                  `;
                }).join('')}
              </div>
              <div style="padding:14px 24px;border-top:1px solid #E1ECEF;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;background:#fff;">
                <a href="${pagePrefix}${catMeta?.page || 'services.html'}" style="font-size:0.84rem;color:#0D9F91;font-weight:600;">Open Full ${esc(activeCatKey)} Page →</a>
                <button type="button" id="hkp-cat-done" class="btn btn-primary btn-sm" style="background:#0D9F91;border-color:#0D9F91;">Done (${summary.count} Selected)</button>
              </div>
            </div>
          `;

          modal.querySelector('#hkp-cat-back')?.addEventListener('click', () => {
            activeCatKey = null;
            renderModalBody();
          });

          modal.querySelectorAll('[data-toggle-svc]').forEach(btn => {
            btn.addEventListener('click', () => {
              const svcObj = catServices.find(s => s.id === btn.dataset.toggleSvc);
              if (!svcObj) return;
              const res = this.toggleService(svcObj);
              window.HKP?.showToast?.(res.added ? `Added ${svcObj.name}` : `Removed ${svcObj.name}`, res.added ? 'success' : 'info');
              renderModalBody();
              if (typeof onChanged === 'function') onChanged();
            });
          });
        }

        modal.querySelector('#hkp-cat-close')?.addEventListener('click', () => modal.remove());
        modal.querySelector('#hkp-cat-done')?.addEventListener('click', () => modal.remove());
      };

      modal.addEventListener('click', (e) => { if (e.target === modal) modal.remove(); });
      document.body.appendChild(modal);
      renderModalBody();
    },

    // Renders the Selected Services Summary bar with "+ ADD ANOTHER CATEGORY" & "BOOK ALL SERVICES – ₹..."
    renderActionBar(selectionTextEl, bookBtnEl, options = {}) {
      const { categoryLabel = 'Services', onCartChange = null } = options;
      const summary = this.getSummary();

      if (!selectionTextEl || !bookBtnEl) return;

      if (summary.count > 0) {
        let groupedHtml = '';
        summary.grouped.forEach((items, catName) => {
          groupedHtml += `
            <div style="margin-bottom:8px;">
              <div style="font-size:0.78rem;font-weight:800;color:#607D9B;text-transform:uppercase;letter-spacing:0.04em;margin-bottom:4px;">${esc(catName)}</div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                ${items.map(item => `
                  <span style="display:inline-flex;align-items:center;gap:6px;background:#e6f6f5;color:#087F74;padding:4px 10px;border-radius:20px;font-size:0.82rem;font-weight:600;">
                    <span>${esc(item.name)} – ₹${Number(item.price).toLocaleString('en-IN')}</span>
                    <button type="button" data-mc-remove="${esc(item.id)}" style="border:none;background:transparent;color:#DC2626;cursor:pointer;font-weight:800;font-size:1rem;line-height:1;padding:0 2px;" title="Remove ${esc(item.name)}">&times;</button>
                  </span>
                `).join('')}
              </div>
            </div>
          `;
        });

        const priceFormatted = `₹${summary.totalPrice.toLocaleString('en-IN')}`;
        selectionTextEl.innerHTML = `
          <div style="display:flex;flex-direction:column;gap:6px;width:100%;">
            <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
              <strong style="font-size:0.95rem;color:#142D4A;letter-spacing:0.03em;">SELECTED SERVICES (${summary.count})</strong>
              <button type="button" id="mc-add-another-cat-btn" class="btn btn-outline btn-sm" style="border-color:#0D9F91;color:#0D9F91;font-weight:700;padding:5px 12px;border-radius:8px;font-size:0.82rem;cursor:pointer;background:#fff;">
                + ADD ANOTHER CATEGORY
              </button>
            </div>
            <div style="max-width:620px;">
              ${groupedHtml}
            </div>
            <div style="display:flex;gap:16px;flex-wrap:wrap;font-size:0.88rem;padding-top:4px;border-top:1px dashed #E1ECEF;">
              <span style="color:#142D4A;font-weight:700;">TOTAL SELECTED SERVICES: ${summary.count}</span>
              <span style="color:#607D9B;font-weight:600;"><i class="fa-regular fa-clock"></i> Estimated Duration: ${esc(summary.totalDuration)}</span>
              <span style="color:#0D9F91;font-weight:800;">TOTAL AMOUNT: ${priceFormatted}</span>
            </div>
          </div>
        `;

        selectionTextEl.querySelectorAll('[data-mc-remove]').forEach(btn => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.removeService(btn.getAttribute('data-mc-remove'));
            if (typeof onCartChange === 'function') onCartChange();
          });
        });

        selectionTextEl.querySelector('#mc-add-another-cat-btn')?.addEventListener('click', (e) => {
          e.stopPropagation();
          this.openCategoryPickerModal(() => {
            if (typeof onCartChange === 'function') onCartChange();
          });
        });

        bookBtnEl.textContent = `BOOK ALL SERVICES – ${priceFormatted} →`;
        bookBtnEl.disabled = false;
        bookBtnEl.style.opacity = '1';
        bookBtnEl.style.cursor = 'pointer';
      } else {
        selectionTextEl.innerHTML = `
          <div style="display:flex;flex-direction:column;gap:4px;">
            <strong style="font-size:1.05rem;color:var(--text);display:block;">No Service Selected</strong>
            <span style="font-size:0.86rem;color:var(--muted);">Select services in ${esc(categoryLabel)} or click "+ Add Another Category" to combine categories.</span>
            <div style="margin-top:6px;">
              <button type="button" id="mc-add-another-cat-btn" class="btn btn-outline btn-sm" style="border-color:#0D9F91;color:#0D9F91;font-weight:700;padding:5px 12px;border-radius:8px;font-size:0.82rem;cursor:pointer;background:#fff;">
                + ADD ANOTHER CATEGORY
              </button>
            </div>
          </div>
        `;
        selectionTextEl.querySelector('#mc-add-another-cat-btn')?.addEventListener('click', (e) => {
          e.stopPropagation();
          this.openCategoryPickerModal(() => {
            if (typeof onCartChange === 'function') onCartChange();
          });
        });

        bookBtnEl.textContent = 'BOOK ALL SERVICES →';
        bookBtnEl.disabled = true;
        bookBtnEl.style.opacity = '0.6';
        bookBtnEl.style.cursor = 'not-allowed';
      }
    }
  };

  window.HKP.MultiCart = MultiCart;
})();
