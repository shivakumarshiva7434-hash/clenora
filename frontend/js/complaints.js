document.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('complaint-form');
  const list = document.getElementById('complaints-list');

  function renderComplaints() {
    if (!list) return;
    const demo = window.HKP.getDemoData();
    const complaints = demo.complaints || [];

    if (!complaints.length) {
      list.innerHTML = '<div class="empty-state">No complaints submitted yet.</div>';
      return;
    }

    list.innerHTML = complaints.map((complaint) => `
      <div class="panel">
        <strong>${complaint.subject}</strong>
        <p>${complaint.description}</p>
        <span class="badge info">${complaint.status}</span>
      </div>
    `).join('');
  }

  renderComplaints();

  if (form) {
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      const formData = new FormData(form);
      const complaint = {
        complaintId: 'cmp-' + Date.now(),
        customerId: 'c1',
        bookingId: (formData.get('bookingId') || '').toString() || 'HKP-2026-000001',
        subject: (formData.get('subject') || '').toString() || 'Service Issue',
        description: (formData.get('description') || '').toString() || '',
        status: 'OPEN',
        createdAt: new Date().toISOString()
      };

      const demo = window.HKP.getDemoData();
      demo.complaints = [complaint, ...(demo.complaints || [])];
      window.HKP.saveDemoData(demo);
      form.reset();
      renderComplaints();
      window.HKP.showToast('Complaint submitted successfully.', 'success');
    });
  }
});
