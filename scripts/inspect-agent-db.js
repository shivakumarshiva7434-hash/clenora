const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const cfg = fs.readFileSync('frontend/js/supabase-client.js', 'utf8');
const db = createClient(cfg.match(/url:\s*['"]([^'"]+)['"]/)[1], cfg.match(/anonKey:\s*['"]([^'"]+)['"]/)[1]);

(async () => {
  const email = 'diag.' + Date.now() + '@cleanora.example.com';
  const { data: su } = await db.auth.signUp({ email, password: 'Password123!', options: { data: { full_name: 'Diag Agent', role: 'agent' } } });
  const uid = su.user.id;
  console.log('Signed up UID:', uid, 'session exists:', !!su.session);
  const { data: apSel, error: apSelErr } = await db.from('agent_profiles').select('*').eq('id', uid);
  console.log('Initial agent_profiles row:', apSel, 'err:', apSelErr);
  const { data: apIns, error: apInsErr } = await db.from('agent_profiles').insert([{ id: uid, availability: { workingDays: ['Mon'] } }]).select();
  console.log('Insert agent_profiles:', apIns, 'err:', apInsErr);
  const { data: rpcRes, error: rpcErr } = await db.rpc('save_agent_availability', { p_working_days: ['Monday'], p_start_time: '09:00', p_end_time: '18:00', p_hours: '09:00 AM - 06:00 PM', p_slots: ['09:00 AM'] });
  console.log('RPC save_agent_availability:', rpcRes, 'err:', rpcErr);
})();
