const fs = require('fs');
const file = 'frontend/customer/profile.html';
let content = fs.readFileSync(file, 'utf8');

const regex = /<form>.*?<\/form>/s;
const newForm = `
<form id="customer-profile-form">
  <div class="form-row">
    <div class="form-group">
      <label>Full name</label>
      <input type="text" id="p-name" name="name" placeholder="Your name" required />
    </div>
    <div class="form-group">
      <label>Phone</label>
      <input type="tel" id="p-phone" name="phone" placeholder="Phone number" />
    </div>
  </div>
  <div class="form-group">
    <label>Email (Read only)</label>
    <input type="email" id="p-email" name="email" disabled style="background:#f0faf8;" />
  </div>
  <div class="form-group">
    <label>Address</label>
    <input type="text" id="p-address" name="address" placeholder="Full street address, apartment" />
  </div>
  <div style="display:flex; justify-content:space-between; align-items:center; margin-top:20px;">
    <button class="btn btn-outline" type="button" id="btn-change-password">Change Password</button>
    <button class="btn btn-primary" type="submit" id="btn-save-profile">Save changes</button>
  </div>
</form>
<script>
  document.addEventListener('DOMContentLoaded', () => {
    firebase.auth().onAuthStateChanged((user) => {
      if (!user) {
        window.location.href = '../auth.html';
        return;
      }
      
      const pName = document.getElementById('p-name');
      const pEmail = document.getElementById('p-email');
      const pPhone = document.getElementById('p-phone');
      const pAddress = document.getElementById('p-address');
      
      pEmail.value = user.email;
      
      firebase.firestore().collection('users').doc(user.uid).get().then(doc => {
        if (doc.exists) {
          const data = doc.data();
          pName.value = data.name || data.fullName || user.displayName || '';
          pPhone.value = data.phone || '';
          pAddress.value = data.address || '';
        }
      });
      
      document.getElementById('customer-profile-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = document.getElementById('btn-save-profile');
        btn.disabled = true;
        btn.innerText = 'Saving...';
        
        try {
          await firebase.firestore().collection('users').doc(user.uid).update({
            name: pName.value,
            fullName: pName.value,
            phone: pPhone.value,
            address: pAddress.value,
            updatedAt: firebase.firestore.FieldValue.serverTimestamp()
          });
          alert('Profile updated successfully!');
        } catch(err) {
          console.error(err);
          alert('Failed to update profile.');
        } finally {
          btn.disabled = false;
          btn.innerText = 'Save changes';
        }
      });
      
      document.getElementById('btn-change-password').addEventListener('click', async () => {
        const newPassword = prompt('Enter a new password (min 6 characters):');
        if (!newPassword) return;
        if (newPassword.length < 6) return alert('Password too short.');
        
        try {
          await user.updatePassword(newPassword);
          alert('Password successfully changed!');
        } catch(err) {
          console.error(err);
          if (err.code === 'auth/requires-recent-login') {
            alert('Security constraint: Please logout and login again to change your password.');
          } else {
            alert('Failed to change password: ' + err.message);
          }
        }
      });
    });
  });
</script>
`;

content = content.replace(regex, newForm);
fs.writeFileSync(file, content, 'utf8');
console.log('Profile Rewritten');
