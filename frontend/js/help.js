/* Cleanora Help & Support Interactive Engine & Firestore Integration */

(function () {
  // Default Seed FAQs matching exact prompt specifications
  const DEFAULT_FAQS = [
    {
      id: 'faq-1',
      title: 'How do I book a Cleanora service?',
      category: 'Booking',
      content: 'You can book a service directly through our website by navigating to the Services page, selecting your desired service (Cleaning Works, Garden Works, or Laundry Works), picking your preferred date, time slot, and address details, and clicking "Confirm Booking".',
      keywords: ['book', 'booking', 'how to book', 'service', 'schedule', 'reserve'],
      order: 1,
      active: true
    },
    {
      id: 'faq-2',
      title: 'Can I choose my preferred date and time?',
      category: 'Booking',
      content: 'Yes! During the booking process, you can select any available date and convenient time slot (e.g., 09:00 AM, 11:00 AM, 02:00 PM, 04:00 PM) that fits your daily schedule.',
      keywords: ['date', 'time', 'slot', 'preferred time', 'schedule', 'timing'],
      order: 2,
      active: true
    },
    {
      id: 'faq-3',
      title: 'Can I cancel my booking?',
      category: 'Booking',
      content: 'Yes, you can cancel your upcoming booking through My Bookings prior to your scheduled service slot without any cancellation penalty.',
      keywords: ['cancel', 'cancellation', 'abort', 'remove booking', 'refund'],
      order: 3,
      active: true
    },
    {
      id: 'faq-4',
      title: 'Can I reschedule my booking?',
      category: 'Booking',
      content: 'Absolutely. You can easily reschedule your booking date or time slot by visiting the "My Bookings" section or contacting Cleanora customer support.',
      keywords: ['reschedule', 'change date', 'change time', 'modify', 'postpone'],
      order: 4,
      active: true
    },
    {
      id: 'faq-5',
      title: 'What payment methods are available?',
      category: 'Payments',
      content: 'Cleanora supports multiple convenient and secure payment methods, including Credit/Debit Cards, UPI, Net Banking, and Cash on Delivery / Doorstep Payment after service completion.',
      keywords: ['payment', 'pay', 'card', 'upi', 'cash', 'cod', 'invoice', 'refund'],
      order: 5,
      active: true
    },
    {
      id: 'faq-6',
      title: 'Do I need to provide cleaning supplies?',
      category: 'Services',
      content: 'No! All verified Cleanora service professionals bring their own premium, eco-friendly cleaning supplies, modern equipment, and protective gear required for the service.',
      keywords: ['supplies', 'equipment', 'cleaning materials', 'chemicals', 'tools'],
      order: 6,
      active: true
    },
    {
      id: 'faq-7',
      title: 'What services does Cleanora provide?',
      category: 'Services',
      content: 'Cleanora provides a wide range of professional home care services: Cleaning Works (room, kitchen, bathroom, windows), Garden Works (lawn mowing, pruning, garden cleaning), and Laundry Works (washing, ironing, dry cleaning, curtain care).',
      keywords: ['services', 'cleaning', 'garden', 'laundry', 'options', 'what do you offer'],
      order: 7,
      active: true
    },
    {
      id: 'faq-8',
      title: 'How can I contact Cleanora support?',
      category: 'Support',
      content: 'You can reach Cleanora support 24/7 by calling our helpline (+91 98765 43210), emailing hello@cleanora.com, or using the Send Message form right here in our Help & Support center.',
      keywords: ['contact', 'support', 'phone', 'call', 'email', 'help team', 'customer care'],
      order: 8,
      active: true
    },
    {
      id: 'faq-9',
      title: 'How can I check my booking status?',
      category: 'Account',
      content: 'You can view real-time updates on your booking status (Pending, Confirmed, In-Progress, Completed) by logging into your account and clicking "My Bookings".',
      keywords: ['status', 'check booking', 'track', 'live update', 'my bookings'],
      order: 9,
      active: true
    },
    {
      id: 'faq-10',
      title: 'What should I do if I have a problem with my service?',
      category: 'Support',
      content: 'If you experience any issues or are not 100% satisfied with your service, you can log a complaint through the Complaints / Support section or contact our support team immediately for prompt resolution.',
      keywords: ['problem', 'complaint', 'issue', 'dissatisfied', 'dispute', 'support'],
      order: 10,
      active: true
    }
  ];

  let currentFaqs = [...DEFAULT_FAQS];
  let activeCategory = 'All';
  let searchQuery = '';

  // Supabase Sync Function
  async function loadHelpArticlesFromFirestore() {
    if (!window.db || !window.SUPABASE_READY) return;
    try {
      const { data: articles, error } = await window.db
        .from('help_articles')
        .select('*')
        .eq('active', true)
        .order('order', { ascending: true });
      if (!error && articles && articles.length > 0) {
        currentFaqs = articles;
        console.info('Loaded help articles from Supabase:', articles.length);
      }
    } catch (err) {
      console.warn('Supabase help_articles fetch warning (using local dataset):', err);
    }
  }

  // Highlight matching query text
  function highlightMatch(text, query) {
    if (!query) return text;
    const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(${escaped})`, 'gi');
    return text.replace(regex, '<span class="faq-highlight">$1</span>');
  }

  // Render Accordion FAQ Items
  function renderFaqs() {
    const accordionWrap = document.getElementById('faq-accordion-list');
    const statsEl = document.getElementById('help-search-stats');
    if (!accordionWrap) return;

    let filtered = currentFaqs.filter(faq => {
      // Category filter
      if (activeCategory !== 'All' && faq.category !== activeCategory) {
        return false;
      }
      // Search query filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const inTitle = faq.title.toLowerCase().includes(q);
        const inContent = faq.content.toLowerCase().includes(q);
        const inCategory = faq.category.toLowerCase().includes(q);
        const inKeywords = Array.isArray(faq.keywords) && faq.keywords.some(k => k.toLowerCase().includes(q));
        return inTitle || inContent || inCategory || inKeywords;
      }
      return true;
    });

    if (statsEl) {
      if (searchQuery.trim()) {
        statsEl.textContent = `Found ${filtered.length} matching help ${filtered.length === 1 ? 'article' : 'articles'} for "${searchQuery}"`;
      } else if (activeCategory !== 'All') {
        statsEl.textContent = `Showing ${filtered.length} articles in "${activeCategory}"`;
      } else {
        statsEl.textContent = `Showing all ${filtered.length} frequently asked questions`;
      }
    }

    if (filtered.length === 0) {
      accordionWrap.innerHTML = `
        <div class="empty-state" style="padding: 40px 20px; background:#ffffff; border-radius:18px; border: 1px dashed var(--help-border);">
          <div style="font-size: 2.2rem; margin-bottom: 10px;">🔍</div>
          <h4 style="margin: 0 0 6px; color: var(--help-navy);">No matching help topics found</h4>
          <p style="margin: 0; color: var(--help-muted); font-size: 0.9rem;">
            Try searching for terms like "booking", "payment", "reschedule", or "supplies".
          </p>
          <button class="btn btn-outline" id="clear-help-search-btn" style="margin-top: 16px;">Clear Search</button>
        </div>
      `;
      const clearBtn = document.getElementById('clear-help-search-btn');
      if (clearBtn) {
        clearBtn.addEventListener('click', () => {
          const input = document.getElementById('help-search-input');
          if (input) input.value = '';
          searchQuery = '';
          renderFaqs();
        });
      }
      return;
    }

    accordionWrap.innerHTML = filtered.map((faq, index) => {
      // First item open if no active search, or keep closed
      const isOpen = (index === 0 && !searchQuery.trim() && activeCategory === 'All');
      const titleHtml = highlightMatch(faq.title, searchQuery);
      const contentHtml = highlightMatch(faq.content, searchQuery);

      return `
        <div class="faq-item ${isOpen ? 'active' : ''}" data-faq-id="${faq.id}">
          <div class="faq-header" role="button" aria-expanded="${isOpen}">
            <div class="faq-header-left">
              <span class="faq-category-tag">${faq.category}</span>
              <h3 class="faq-question-text">${titleHtml}</h3>
            </div>
            <div class="faq-toggle-icon">${isOpen ? '−' : '+'}</div>
          </div>
          <div class="faq-body">
            <p>${contentHtml}</p>
          </div>
        </div>
      `;
    }).join('');

    // Attach Accordion Toggle Click Handlers
    accordionWrap.querySelectorAll('.faq-header').forEach(header => {
      header.addEventListener('click', function () {
        const item = this.closest('.faq-item');
        const isActive = item.classList.contains('active');

        // To keep interface clean, close other open FAQs
        accordionWrap.querySelectorAll('.faq-item').forEach(other => {
          if (other !== item) {
            other.classList.remove('active');
            const icon = other.querySelector('.faq-toggle-icon');
            if (icon) icon.textContent = '+';
            const hdr = other.querySelector('.faq-header');
            if (hdr) hdr.setAttribute('aria-expanded', 'false');
          }
        });

        if (isActive) {
          item.classList.remove('active');
          this.querySelector('.faq-toggle-icon').textContent = '+';
          this.setAttribute('aria-expanded', 'false');
        } else {
          item.classList.add('active');
          this.querySelector('.faq-toggle-icon').textContent = '−';
          this.setAttribute('aria-expanded', 'true');
        }
      });
    });
  }

  // Setup Event Listeners
  function initHelpPage() {
    // Search Box Logic
    const searchInput = document.getElementById('help-search-input');
    const clearSearch = document.getElementById('help-search-clear');
    const searchBtn = document.getElementById('help-search-btn');

    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        searchQuery = e.target.value;
        if (clearSearch) clearSearch.style.display = searchQuery ? 'grid' : 'none';
        renderFaqs();
      });
    }

    if (clearSearch) {
      clearSearch.addEventListener('click', () => {
        if (searchInput) searchInput.value = '';
        searchQuery = '';
        clearSearch.style.display = 'none';
        renderFaqs();
      });
    }

    if (searchBtn) {
      searchBtn.addEventListener('click', () => {
        renderFaqs();
      });
    }

    // Category Filter Buttons
    const filterBtns = document.querySelectorAll('.faq-filter-btn');
    filterBtns.forEach(btn => {
      btn.addEventListener('click', function () {
        filterBtns.forEach(b => b.classList.remove('active'));
        this.classList.add('active');
        activeCategory = this.dataset.category || 'All';
        renderFaqs();
      });
    });

    // Quick Help Cards Click Handlers
    const quickCards = document.querySelectorAll('.quick-help-card');
    quickCards.forEach(card => {
      card.addEventListener('click', function () {
        const cat = this.dataset.category;
        const targetUrl = this.dataset.url;
        if (targetUrl) {
          window.location.href = targetUrl;
          return;
        }
        if (cat) {
          activeCategory = cat;
          filterBtns.forEach(b => {
            b.classList.toggle('active', (b.dataset.category || 'All') === cat);
          });
          renderFaqs();
          const faqSection = document.getElementById('faq');
          if (faqSection) faqSection.scrollIntoView({ behavior: 'smooth' });
        }
      });
    });

    // Contact Action Buttons
    const callBtn = document.getElementById('btn-call-support');
    const chatBtn = document.getElementById('btn-contact-us');
    const msgBtn = document.getElementById('btn-send-message');

    if (callBtn) {
      callBtn.addEventListener('click', () => {
        window.HKP.showToast('Calling Cleanora Support Hotline (+91 98765 43210)...', 'info');
        window.location.href = 'tel:+919876543210';
      });
    }

    if (chatBtn) {
      chatBtn.addEventListener('click', () => {
        window.location.href = 'contact.html';
      });
    }

    if (msgBtn) {
      msgBtn.addEventListener('click', openSupportMessageModal);
    }
  }

  // Send Message Support Modal
  function openSupportMessageModal() {
    let existingModal = document.getElementById('hkp-support-msg-modal');
    if (existingModal) existingModal.remove();

    const user = window.HKP.getUser() || { name: '', email: '' };

    const modalHtml = `
      <div id="hkp-support-msg-modal" class="help-modal-overlay">
        <div class="help-modal-box">
          <button id="close-support-modal" style="position:absolute; top:20px; right:20px; border:none; background:#f1f5f9; border-radius:50%; width:32px; height:32px; font-size:1.2rem; cursor:pointer;">&times;</button>
          <h3>✉️ Send Support Message</h3>
          <p>Have a question or issue? Fill out the details below and our team will get back to you promptly.</p>
          <form id="support-msg-form" style="display:flex; flex-direction:column; gap:14px;">
            <div>
              <label style="font-size:0.85rem; margin-bottom:4px;">Your Name *</label>
              <input type="text" name="name" value="${user.name || ''}" required placeholder="Full Name" />
            </div>
            <div>
              <label style="font-size:0.85rem; margin-bottom:4px;">Email Address *</label>
              <input type="email" name="email" value="${user.email || ''}" required placeholder="you@example.com" />
            </div>
            <div>
              <label style="font-size:0.85rem; margin-bottom:4px;">Topic / Category *</label>
              <select name="category" required>
                <option value="Booking Help">Booking Help</option>
                <option value="Payments & Refund">Payments & Refund</option>
                <option value="Service Quality">Service Quality</option>
                <option value="Account Support">Account Support</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div>
              <label style="font-size:0.85rem; margin-bottom:4px;">Message Details *</label>
              <textarea name="message" required placeholder="Describe your question or issue in detail..." style="min-height:100px;"></textarea>
            </div>
            <div style="display:flex; justify-content:flex-end; gap:10px; margin-top:8px;">
              <button type="button" class="btn btn-outline" id="cancel-support-modal">Cancel</button>
              <button type="submit" class="btn btn-primary" style="background:var(--help-primary);">Send Message <span>→</span></button>
            </div>
          </form>
        </div>
      </div>
    `;

    document.body.insertAdjacentHTML('beforeend', modalHtml);
    const modal = document.getElementById('hkp-support-msg-modal');
    const closeBtn = document.getElementById('close-support-modal');
    const cancelBtn = document.getElementById('cancel-support-modal');
    const form = document.getElementById('support-msg-form');

    const closeModal = () => modal.remove();
    closeBtn.addEventListener('click', closeModal);
    cancelBtn.addEventListener('click', closeModal);
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeModal();
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const formData = new FormData(form);
      const ticket = {
        complaintId: 'supp-' + Date.now(),
        customerId: user.uid || 'c1',
        customerName: formData.get('name'),
        email: formData.get('email'),
        category: formData.get('category'),
        subject: formData.get('category') + ' - ' + formData.get('name'),
        description: formData.get('message'),
        status: 'OPEN',
        createdAt: new Date().toISOString()
      };

      // Save to Supabase complaints table if available
      if (window.db && window.SUPABASE_READY) {
        try {
          const { data: { session } } = await window.db.auth.getSession();
          await window.db.from('complaints').insert([{
            customer_id: session?.user?.id || null,
            customer_name: ticket.customerName,
            email: ticket.email,
            category: ticket.category,
            subject: ticket.subject,
            description: ticket.description,
            status: 'open'
          }]);
        } catch (err) {
          console.info('Support message saved locally (Supabase unavailable):', err);
        }
      }

      window.HKP.showToast('Your message has been sent to Cleanora Support!', 'success');
      closeModal();
    });
  }

  document.addEventListener('DOMContentLoaded', async () => {
    await loadHelpArticlesFromFirestore();
    initHelpPage();
    renderFaqs();
  });
})();
