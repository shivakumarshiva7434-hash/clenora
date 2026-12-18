-- ============================================================
-- CLEANORA — Multiple Service Booking Migration
-- Run this in your Supabase SQL Editor (Database > SQL Editor > New Query)
-- ============================================================

-- ── 1. Update bookings table for multiple services ──────────
ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS total_price NUMERIC(10,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_duration TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS services JSONB DEFAULT '[]';

-- Backfill total_price from service_price for existing bookings if not set
UPDATE bookings
SET total_price = service_price
WHERE (total_price IS NULL OR total_price = 0) AND service_price > 0;

-- ── 2. Create services catalog table (if not exists) ────────
CREATE TABLE IF NOT EXISTS services (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  description TEXT DEFAULT '',
  duration TEXT DEFAULT '',
  price NUMERIC(10,2) NOT NULL DEFAULT 0,
  image TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Seed services catalog if empty
INSERT INTO services (id, name, category, description, duration, price, image, status)
VALUES
  ('c-1', 'Bedroom Cleaning', 'Cleaning Works', 'Professional bedroom cleaning.', '2.5 hours', 1500, 'images/bedroom-cleaning.jpg', 'active'),
  ('c-2', 'Room Cleaning', 'Cleaning Works', 'Complete room cleaning.', '2 hours', 1200, 'images/room-cleaning.jpg', 'active'),
  ('c-3', 'Bathroom Cleaning', 'Cleaning Works', 'Deep bathroom cleaning.', '2 hours', 1700, 'images/bathroom-cleaning.png', 'active'),
  ('c-4', 'Kitchen Cleaning', 'Cleaning Works', 'Kitchen cleaning services.', '3 hours', 2000, 'https://images.unsplash.com/photo-1556911220-bff31c812dba?auto=format&fit=crop&w=900&q=80', 'active'),
  ('c-5', 'Window Cleaning', 'Cleaning Works', 'Professional window cleaning.', '2 hours', 1800, 'images/window-cleaning.jpg', 'active'),
  ('g-1', 'Garden Cleaning', 'Garden Works', 'Cleaning garden debris.', '2 hours', 1400, 'images/garden-cleaning.jpg', 'active'),
  ('g-2', 'Plant Trimming & Pruning', 'Garden Works', 'Trimming and pruning plants.', '2 hours', 1500, 'images/plant-trimming.jpg', 'active'),
  ('g-3', 'Tree Maintenance', 'Garden Works', 'Tree and branch maintenance.', '2.5 hours', 1800, 'images/tree-maintenance.jpg', 'active'),
  ('g-4', 'Lawn Mowing', 'Garden Works', 'Professional lawn cutting.', '1.5 hours', 1200, 'images/lawn-mowing.jpg', 'active'),
  ('g-5', 'Planting & Repotting', 'Garden Works', 'Planting and repotting plants.', '2 hours', 1600, 'images/planting-repotting.jpg', 'active'),
  ('l-1', 'Clothes Washing', 'Laundry Works', 'Regular washing service.', '24 hours', 399, 'images/laundry.jpg', 'active'),
  ('l-2', 'Deep Wash', 'Laundry Works', 'Deep cleaning for clothes.', '24 hours', 499, 'https://images.unsplash.com/photo-1545173168-9f1947eebb7f?auto=format&fit=crop&w=800&q=80', 'active'),
  ('l-3', 'Drying Service', 'Laundry Works', 'Proper drying of clothes.', '12 hours', 199, 'https://images.unsplash.com/photo-1517677208171-0bc6725a3e60?auto=format&fit=crop&w=800&q=80', 'active'),
  ('l-4', 'Ironing & Pressing', 'Laundry Works', 'Professional ironing.', '12 hours', 299, 'https://images.unsplash.com/photo-1489274495757-95c7c837b101?auto=format&fit=crop&w=800&q=80', 'active'),
  ('l-5', 'Dry Cleaning', 'Laundry Works', 'Specialized dry cleaning.', '48 hours', 699, 'https://images.unsplash.com/photo-1582735689369-4fe89db7114c?auto=format&fit=crop&w=800&q=80', 'active'),
  ('peh-1', 'Party Cleanup', 'Housekeeping Works', 'Cleanup after parties.', '2–4 hours', 2500, 'https://images.unsplash.com/photo-1530103862676-de8c9debad1d?auto=format&fit=crop&w=800&q=80', 'active'),
  ('peh-2', 'Wedding & Reception Cleanup', 'Housekeeping Works', 'Post-function cleaning.', '4–8 hours', 4500, 'https://images.unsplash.com/photo-1519741497674-611481863552?auto=format&fit=crop&w=800&q=80', 'active'),
  ('peh-3', 'Office Event Cleanup', 'Housekeeping Works', 'Corporate event cleanup.', '2–4 hours', 2800, 'https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=800&q=80', 'active')
ON CONFLICT (id) DO NOTHING;

-- ── 3. Create booking_services mapping table ────────────────
CREATE TABLE IF NOT EXISTS booking_services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  service_id TEXT DEFAULT '',
  service_name TEXT NOT NULL,
  service_category TEXT DEFAULT '',
  sub_service TEXT DEFAULT '',
  service_option TEXT DEFAULT '',
  service_price NUMERIC(10,2) NOT NULL DEFAULT 0,
  duration TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_booking_services_booking_id ON booking_services(booking_id);

-- ── 4. Row Level Security (RLS) ─────────────────────────────
ALTER TABLE services ENABLE ROW LEVEL SECURITY;
ALTER TABLE booking_services ENABLE ROW LEVEL SECURITY;

-- Services catalog: anyone can read
DROP POLICY IF EXISTS "services_select_public" ON services;
CREATE POLICY "services_select_public"
  ON services FOR SELECT
  USING (TRUE);

-- Services catalog: admins can insert/update/delete
DROP POLICY IF EXISTS "services_admin_all" ON services;
CREATE POLICY "services_admin_all"
  ON services FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'
    )
  );

-- Booking services: viewable by customer who owns booking, assigned agent, eligible agents, or admin
DROP POLICY IF EXISTS "booking_services_select" ON booking_services;
CREATE POLICY "booking_services_select"
  ON booking_services FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'
    )
    OR EXISTS (
      SELECT 1 FROM bookings b
      WHERE b.id = booking_services.booking_id
        AND (
          b.customer_id = auth.uid()
          OR b.agent_id = auth.uid()
          OR auth.uid()::TEXT = ANY(b.eligible_agent_ids)
        )
    )
  );

-- Booking services: insertable by customer creating the booking
DROP POLICY IF EXISTS "booking_services_insert" ON booking_services;
CREATE POLICY "booking_services_insert"
  ON booking_services FOR INSERT
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM bookings b
      WHERE b.id = booking_services.booking_id
        AND b.customer_id = auth.uid()
    )
  );

-- Booking services: admins can manage
DROP POLICY IF EXISTS "booking_services_admin_all" ON booking_services;
CREATE POLICY "booking_services_admin_all"
  ON booking_services FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'
    )
  );

-- Done!
