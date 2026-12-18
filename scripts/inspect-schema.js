const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');

const env = fs.readFileSync('frontend/js/supabase-client.js', 'utf8');
const urlMatch = env.match(/url:\s*['"]([^'"]+)['"]/);
const keyMatch = env.match(/anonKey:\s*['"]([^'"]+)['"]/);

const supabase = createClient(urlMatch[1], keyMatch[1]);

const candidateColumns = [
  'id', 'booking_number', 'customer_id', 'agent_id',
  'service_name', 'service_category', 'sub_service', 'service_option', 'service_id', 'service_price',
  'total_price', 'total_duration', 'services',
  'customer_name', 'customer_email', 'customer_phone',
  'address', 'city', 'booking_date', 'booking_time', 'additional_instructions',
  'event_type', 'is_home_shifting', 'moving_from', 'moving_to', 'move_date',
  'booking_status', 'payment_status',
  'agent_name', 'agent_email', 'agent_phone', 'agent_photo', 'agent_specialization',
  'agent_rating', 'agent_experience', 'agent_verified',
  'eligible_agent_ids', 'rejected_by_agent_id',
  'rejection_reason', 'slot_id', 'confirmed_at', 'completed_at', 'cancelled_at', 'rescheduled_from',
  'rating', 'review', 'created_at', 'updated_at'
];

async function check() {
  const present = [];
  const missing = [];

  for (const col of candidateColumns) {
    const { error } = await supabase.from('bookings').select(col).limit(1);
    if (error) {
      missing.push({ col, err: error.message });
    } else {
      present.push(col);
    }
  }

  console.log('PRESENT columns in live `bookings` table (' + present.length + '):');
  console.log(present.join(', '));
  console.log('\nMISSING columns in live `bookings` table (' + missing.length + '):');
  missing.forEach(m => console.log(`  - ${m.col}: ${m.err}`));

  for (const tbl of ['profiles', 'agent_profiles', 'bookings', 'booking_services', 'booking_history', 'services', 'notifications', 'reviews', 'complaints']) {
    const { error } = await supabase.from(tbl).select('id').limit(1);
    console.log(`Table ${tbl}: ${error ? 'MISSING / ERROR (' + error.message + ')' : 'EXISTS'}`);
  }
}

check();
