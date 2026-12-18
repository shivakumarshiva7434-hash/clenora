const fs = require('fs');
const file = 'frontend/customer/bookings.html';
let content = fs.readFileSync(file, 'utf8');

const regex = /<script>\s*document\.addEventListener\('DOMContentLoaded'.*?<\/script>/s;

const newScript = `<script>
  document.addEventListener('DOMContentLoaded', () => {
    firebase.auth().onAuthStateChanged((user) => {
      if (!user) {
        window.location.href = '../auth.html';
        return;
      }
      
      const tbody = document.getElementById('customer-bookings-tbody');
      if (!tbody) return;

      firebase.firestore().collection('bookings').where('customerId', '==', user.uid).orderBy('createdAt', 'desc').get().then(snap => {
        const bookings = snap.docs.map(doc => ({ fbId: doc.id, ...doc.data() }));

        if (!bookings.length) {
          tbody.innerHTML = '<tr><td colspan="6" class="empty-state" style="text-align:center; padding:30px;">No bookings found. <a href="../services.html" class="btn btn-primary btn-sm" style="margin-left:10px;">Book a Service</a></td></tr>';
          return;
        }

        tbody.innerHTML = bookings.map(b => \`
          <tr>
            <td><strong>\${b.bookingId || b.fbId.substring(0,8).toUpperCase()}</strong></td>
            <td>
              <strong>\${b.serviceName}</strong>
              \${b.subService && b.subService !== b.serviceName ? \`<small style="display:block; color:var(--primary-dark); font-weight:600;">\${b.subService}</small>\` : ''}
              \${b.serviceOption ? \`<small style="display:block; color:var(--primary-dark); font-weight:600;">\${b.serviceOption}</small>\` : ''}
            </td>
            <td>\${b.bookingDate || b.date} <br><small>\${b.bookingTime || b.time || ''}</small></td>
            <td>\${b.address}</td>
            <td><span class="badge \${b.status.toUpperCase() === 'COMPLETED' ? 'success' : b.status.toUpperCase() === 'CANCELLED' ? 'danger' : 'info'}">\${b.status.toUpperCase()}</span></td>
            <td>
              \${b.status.toUpperCase() === 'PENDING' ? \`<button onclick="cancelBooking('\${b.fbId}')" class="btn btn-outline btn-sm" style="border-color:var(--danger); color:var(--danger); padding:4px 10px;">Cancel</button>\` : ''}
            </td>
          </tr>
        \`).join('');
      });
    });
  });

  window.cancelBooking = async (fbId) => {
    if (!confirm('Are you sure you want to cancel this booking?')) return;
    try {
      await firebase.firestore().collection('bookings').doc(fbId).update({
        status: 'cancelled',
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      });
      window.location.reload();
    } catch(e) {
      console.error(e);
      alert('Failed to cancel booking.');
    }
  };
</script>`;

// Need to update the table header to have 6 columns now
content = content.replace('<th>Status</th></tr>', '<th>Status</th><th>Action</th></tr>');
content = content.replace(regex, newScript);
fs.writeFileSync(file, content, 'utf8');
console.log('Done');
