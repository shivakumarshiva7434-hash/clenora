// ============================================================
// CLEANORA — Supabase E2E Multi-Service Booking Test
// ============================================================

const { createClient } = require('@supabase/supabase-js');

const SUPABASE_URL = 'https://tfwlcpojlaqoguagyefg.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_IZJ8RXNIwaRJGng9vEXx1g_gdmMizRh';

const client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

async function runE2ETest() {
  console.log('--- Supabase Live E2E Multi-Service Booking Test ---');

  const testEmail = `test.customer.${Date.now()}@cleanora.example.com`;
  const testPassword = 'Password123!';

  console.log('1. Signing up test user:', testEmail);
  const { data: signUpData, error: signUpError } = await client.auth.signUp({
    email: testEmail,
    password: testPassword,
    options: {
      data: {
        full_name: 'Test Customer',
        phone: '9876543210',
        role: 'customer'
      }
    }
  });

  if (signUpError) {
    console.error('Sign up error:', signUpError.message);
    process.exit(1);
  }

  const user = signUpData.user;
  console.log('✓ Signed up user with UID:', user.id);

  // Match auth.js behavior: upsert profile
  const { error: profileError } = await client.from('profiles').upsert([{
    id: user.id,
    full_name: 'Test Customer',
    email: testEmail,
    phone: '9876543210',
    role: 'customer'
  }]);
  if (profileError) {
    console.warn('Profile upsert notice:', profileError.message);
  } else {
    console.log('✓ Profile row confirmed.');
  }

  // 2. Prepare multi-service booking payload (3 services)
  const selectedServices = [
    { id: 'c-1', name: 'Bedroom Cleaning', category: 'Cleaning Works', price: 1500, duration: '2.5 hours' },
    { id: 'c-2', name: 'Room Cleaning', category: 'Cleaning Works', price: 1200, duration: '2 hours' },
    { id: 'c-5', name: 'Window Cleaning', category: 'Cleaning Works', price: 1800, duration: '2 hours' }
  ];

  const totalPrice = selectedServices.reduce((sum, s) => sum + s.price, 0); // 4500
  const bookingNumber = `CLN-${new Date().getFullYear()}-${Math.floor(Math.random() * 900000 + 100000)}`;

  const bookingPayload = {
    booking_number: bookingNumber,
    customer_id: user.id,
    customer_name: 'Test Customer',
    customer_email: testEmail,
    customer_phone: '9876543210',
    service_name: selectedServices.map(s => s.name).join(', '),
    service_category: 'Cleaning Works',
    sub_service: '3 Services',
    service_price: totalPrice,
    address: '123 Test Street, Apartment 4B',
    booking_date: new Date().toISOString().split('T')[0],
    booking_time: '11:00 AM',
    additional_instructions: 'Handle bedroom and window with care.',
    booking_status: 'Pending',
    payment_status: 'Pending',
    eligible_agent_ids: []
  };

  console.log('\n2. Inserting multi-service booking into Supabase...');
  console.log('   Services:', bookingPayload.service_name);
  console.log('   Total Price:', bookingPayload.service_price);

  const { data: insertedBooking, error: insertError } = await client
    .from('bookings')
    .insert([bookingPayload])
    .select()
    .single();

  if (insertError) {
    console.error('❌ Insert failed:', insertError);
    process.exit(1);
  }

  console.log('✓ Booking inserted successfully! ID:', insertedBooking.id);
  console.log('   Booking Number:', insertedBooking.booking_number);

  // 3. Retrieve booking from Supabase
  console.log('\n3. Retrieving booking from Supabase...');
  const { data: retrieved, error: fetchError } = await client
    .from('bookings')
    .select('*')
    .eq('id', insertedBooking.id)
    .single();

  if (fetchError) {
    console.error('❌ Fetch failed:', fetchError);
    process.exit(1);
  }

  console.log('✓ Retrieved booking details:');
  console.log('   Service Names:', retrieved.service_name);
  console.log('   Total Amount:', retrieved.service_price);
  console.log('   Date & Time:', retrieved.booking_date, retrieved.booking_time);
  console.log('   Address:', retrieved.address);
  console.log('   Status:', retrieved.booking_status);

  if (retrieved.service_price === 4500 && retrieved.service_name.includes('Bedroom Cleaning')) {
    console.log('\n✅ ALL E2E VERIFICATIONS PASSED SUCCESSFULLY!');
  } else {
    console.error('❌ Data mismatch!');
    process.exit(1);
  }

  // 4. Test 2 Services Together
  console.log('\n4. Testing 2 Services Booking (Bedroom Cleaning + Room Cleaning)...');
  const services2 = [
    { id: 'c-1', name: 'Bedroom Cleaning', category: 'Cleaning Works', price: 1500, duration: '2.5 hours' },
    { id: 'c-2', name: 'Room Cleaning', category: 'Cleaning Works', price: 1200, duration: '2 hours' }
  ];
  const total2 = services2.reduce((s, x) => s + x.price, 0); // 2700
  const bookingNum2 = `CLN-${new Date().getFullYear()}-${Math.floor(Math.random() * 900000 + 100000)}`;

  const { data: b2, error: err2 } = await client.from('bookings').insert([{
    booking_number: bookingNum2,
    customer_id: user.id,
    customer_name: 'Test Customer',
    customer_email: testEmail,
    customer_phone: '9876543210',
    service_name: services2.map(s => s.name).join(', '),
    service_category: 'Cleaning Works',
    sub_service: '2 Services',
    service_price: total2,
    address: '123 Test Street, Apartment 4B',
    booking_date: new Date().toISOString().split('T')[0],
    booking_time: '02:00 PM',
    booking_status: 'Pending',
    payment_status: 'Pending',
    eligible_agent_ids: []
  }]).select().single();

  if (err2) {
    console.error('❌ 2-service booking failed:', err2);
    process.exit(1);
  }
  console.log('✓ 2-Service Booking Success! Number:', b2.booking_number, 'Total:', b2.service_price);
  await client.from('bookings').update({ booking_status: 'Cancelled' }).eq('id', b2.id);

  // 5. Test 5 Services Together
  console.log('\n5. Testing 5 Services Booking...');
  const services5 = [
    { id: 'c-1', name: 'Bedroom Cleaning', category: 'Cleaning Works', price: 1500, duration: '2.5 hours' },
    { id: 'c-2', name: 'Room Cleaning', category: 'Cleaning Works', price: 1200, duration: '2 hours' },
    { id: 'c-3', name: 'Bathroom Cleaning', category: 'Cleaning Works', price: 1700, duration: '2 hours' },
    { id: 'c-4', name: 'Kitchen Cleaning', category: 'Cleaning Works', price: 2000, duration: '3 hours' },
    { id: 'c-5', name: 'Window Cleaning', category: 'Cleaning Works', price: 1800, duration: '2 hours' }
  ];
  const total5 = services5.reduce((s, x) => s + x.price, 0); // 8200
  const bookingNum5 = `CLN-${new Date().getFullYear()}-${Math.floor(Math.random() * 900000 + 100000)}`;

  const { data: b5, error: err5 } = await client.from('bookings').insert([{
    booking_number: bookingNum5,
    customer_id: user.id,
    customer_name: 'Test Customer',
    customer_email: testEmail,
    customer_phone: '9876543210',
    service_name: services5.map(s => s.name).join(', '),
    service_category: 'Cleaning Works',
    sub_service: '5 Services',
    service_price: total5,
    address: '123 Test Street, Apartment 4B',
    booking_date: new Date().toISOString().split('T')[0],
    booking_time: '04:00 PM',
    booking_status: 'Pending',
    payment_status: 'Pending',
    eligible_agent_ids: []
  }]).select().single();

  if (err5) {
    console.error('❌ 5-service booking failed:', err5);
    process.exit(1);
  }
  console.log('✓ 5-Service Booking Success! Number:', b5.booking_number, 'Total:', b5.service_price);
  await client.from('bookings').update({ booking_status: 'Cancelled' }).eq('id', b5.id);

  // 6. Test Single-Service Booking (Backwards Compatibility)
  console.log('\n6. Testing Single-Service Booking (Backwards Compatibility)...');
  const singleSvc = { id: 'c-2', name: 'Room Cleaning', category: 'Cleaning Works', price: 1200, duration: '2 hours' };
  const bookingNumSingle = `CLN-${new Date().getFullYear()}-${Math.floor(Math.random() * 900000 + 100000)}`;

  const { data: bSingle, error: errSingle } = await client.from('bookings').insert([{
    booking_number: bookingNumSingle,
    customer_id: user.id,
    customer_name: 'Test Customer',
    customer_email: testEmail,
    customer_phone: '9876543210',
    service_name: 'Cleaning Works',
    sub_service: singleSvc.name,
    service_category: 'Cleaning Works',
    service_price: singleSvc.price,
    address: '123 Test Street, Apartment 4B',
    booking_date: new Date().toISOString().split('T')[0],
    booking_time: '09:00 AM',
    booking_status: 'Pending',
    payment_status: 'Pending',
    eligible_agent_ids: []
  }]).select().single();

  if (errSingle) {
    console.error('❌ Single-service booking failed:', errSingle);
    process.exit(1);
  }
  console.log('✓ Single-Service Booking Success! Number:', bSingle.booking_number, 'Amount:', bSingle.service_price);
  await client.from('bookings').update({ booking_status: 'Cancelled' }).eq('id', bSingle.id);
}

runE2ETest().catch(e => {
  console.error('Unexpected error:', e);
  process.exit(1);
});
