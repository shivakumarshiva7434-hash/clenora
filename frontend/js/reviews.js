document.addEventListener('DOMContentLoaded', () => {
  const list = document.getElementById('reviews-list');
  const form = document.getElementById('review-form');

  function renderReviews() {
    if (!list) return;
    const demo = window.HKP.getDemoData();
    const reviews = demo.reviews || [];

    if (!reviews.length) {
      list.innerHTML = '<div class="empty-state">No reviews yet.</div>';
      return;
    }

    list.innerHTML = reviews.map((review) => `
      <div class="panel">
        <strong>${review.customerName}</strong>
        <div>Rating: ${'★'.repeat(review.rating)}${'☆'.repeat(5 - review.rating)}</div>
        <p>${review.comment}</p>
      </div>
    `).join('');
  }

  renderReviews();

  if (form) {
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      const formData = new FormData(form);
      const review = {
        reviewId: 'r-' + Date.now(),
        bookingId: 'HKP-2026-000001',
        customerId: 'c1',
        customerName: 'Riya Sharma',
        agentId: 'a1',
        rating: Number(formData.get('rating') || 5),
        comment: (formData.get('comment') || '').toString() || 'Great service.',
        createdAt: new Date().toISOString()
      };
      const demo = window.HKP.getDemoData();
      demo.reviews = [review, ...(demo.reviews || [])];
      window.HKP.saveDemoData(demo);
      form.reset();
      renderReviews();
      window.HKP.showToast('Review saved successfully.', 'success');
    });
  }
});
