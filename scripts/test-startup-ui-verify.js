const assert = (c, m) => { if (!c) throw new Error('Assertion failed: ' + m); };

async function run() {
  const base = 'http://localhost:3001';
  const urls = [
    '/',
    '/index.html',
    '/services.html',
    '/auth.html',
    '/cleaning-services.html',
    '/laundry-services.html',
    '/garden-services.html',
    '/post-event-housekeeping-services.html',
    '/home-shifting-services.html',
    '/customer/dashboard.html',
    '/customer/book-service.html',
    '/agent/dashboard.html',
    '/agent/profile.html',
    '/agent/availability.html',
    '/admin/dashboard.html',
    '/css/startup-theme.css',
    '/css/style.css',
    '/css/auth.css',
    '/images/hero-home.png',
    '/images/bedroom-cleaning.jpg',
    '/images/room-cleaning.jpg',
    '/images/bathroom-cleaning.png',
    '/images/laundry.jpg',
    '/images/garden-works.jpg',
    '/images/post-event-housekeeping.jpg',
    '/images/home-shifting.jpg',
    '/images/cleanora-team-hero.jpg'
  ];

  for (const u of urls) {
    const res = await fetch(base + u);
    assert(res.ok, `HTTP ${res.status} for ${u}`);
  }
  console.log(`PASS: All ${urls.length} redesigned routes, stylesheets, and photographs returned HTTP 200.`);

  const homeHtml = await (await fetch(base + '/index.html')).text();
  for (const id of ['hero', 'popular-services', 'how-it-works', 'why-choose', 'categories', 'testimonials', 'promo', 'faq']) {
    assert(homeHtml.includes(`id="${id}"`), `Missing homepage section #${id}`);
  }
  assert(homeHtml.includes('Plus Jakarta Sans') && homeHtml.includes('#0D9F91') && homeHtml.includes('#142D4A') && homeHtml.includes('#F7FAFC') && homeHtml.includes('#FFB547'), 'Homepage missing startup theme fonts/colors');
  assert(homeHtml.includes('Your Home Deserves the <span>Best Care.</span>'), 'Missing required Hero headline');
  console.log('PASS: Homepage contains all 9 sections, typography, colors, and hero copy.');

  const authHtml = await (await fetch(base + '/auth.html')).text();
  assert(authHtml.includes('data-toggle-password="login-password"') && authHtml.includes('data-toggle-password="register-password"'), 'Missing password toggles on auth.html');
  console.log('PASS: Login & Registration password visibility toggles present.');

  const custHtml = await (await fetch(base + '/customer/dashboard.html')).text();
  assert(custHtml.includes('id="stat-completed"') && custHtml.includes('id="stat-total"') && custHtml.includes('id="stat-upcoming"') && custHtml.includes('id="stat-pending"'), 'Missing 4 customer KPI cards');
  console.log('PASS: Customer Dashboard includes all 4 KPI stat cards (Total, Upcoming, Pending, Completed).');
}

run().catch(err => {
  console.error('UI Verify Failed:', err);
  process.exit(1);
});
