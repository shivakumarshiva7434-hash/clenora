const fs = require('fs');

const file = 'frontend/js/common.js';
let content = fs.readFileSync(file, 'utf8');

const sIdx = content.indexOf('window.HKP.openBookingModal = function (targetServiceOptions, agentUid = null) {');
const eIdx = content.indexOf('window.HKP.navMenu = function () {');

if (sIdx !== -1 && eIdx !== -1) {
    const before = content.substring(0, sIdx);
    const after = content.substring(eIdx);

    const newModal = `window.HKP.openBookingModal = function (targetServiceOptions, agentUid = null) {
  const authenticatedUser = window.firebase && firebase.auth ? firebase.auth().currentUser : null;
  const isSubdir = window.location.pathname.includes('/customer/') || window.location.pathname.includes('/agent/') || window.location.pathname.includes('/admin/');
  
  if (!authenticatedUser) {
    sessionStorage.setItem('hkp_pending_booking', JSON.stringify(targetServiceOptions));
    sessionStorage.setItem('hkp_after_auth', isSubdir ? 'book-service.html' : 'customer/book-service.html');
    
    let existingModal = document.getElementById('hkp-booking-modal');
    if (existingModal) existingModal.remove();
    
    const loginUrl = isSubdir ? '../auth.html?mode=login' : 'auth.html?mode=login';
    const registerUrl = isSubdir ? '../auth.html?mode=register' : 'auth.html?mode=register';

    const modalHtml = \`
      <div id="hkp-booking-modal" class="hkp-modal-overlay">
        <div class="hkp-modal-content" style="max-width:400px; text-align:center;">
          <button class="hkp-modal-close" id="close-booking-modal" aria-label="Close modal">&times;</button>
          <div style="margin: 20px 0;">
            <div style="font-size:3rem; margin-bottom:10px;">👤</div>
            <h2 style="font-size: 1.4rem; color:var(--text); margin-bottom:10px;">Create an Account</h2>
            <p style="color:var(--muted); line-height:1.5;">Please create a customer account or login to continue booking this service.</p>
          </div>
          <div style="display:flex; flex-direction:column; gap:10px; margin-top:20px;">
            <a href="\${registerUrl}" class="btn btn-primary" style="width:100%;">Create Customer Account</a>
            <a href="\${loginUrl}" class="btn btn-outline" style="width:100%;">Login</a>
          </div>
        </div>
      </div>
    \`;
    
    document.body.insertAdjacentHTML('beforeend', modalHtml);
    
    const modal = document.getElementById('hkp-booking-modal');
    const closeBtn = document.getElementById('close-booking-modal');
    closeBtn.addEventListener('click', () => modal.remove());
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.remove();
    });
    
    return;
  }
  
  sessionStorage.setItem('hkp_pending_booking', JSON.stringify(targetServiceOptions));
  window.location.href = isSubdir ? 'book-service.html' : 'customer/book-service.html';
};

`;
    fs.writeFileSync(file, before + newModal + after, 'utf8');
} else {
    console.error('Points not found');
}
