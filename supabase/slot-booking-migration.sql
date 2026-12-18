-- ============================================================
-- CLEANORA — Slot Booking, Confirmation, Management & History Migration
-- Safe & Idempotent: Run this in your Supabase SQL Editor
-- (Supabase Dashboard > Database > SQL Editor > New Query)
-- ============================================================

-- ── 1. Update bookings table for slot booking, multiple services & confirmation ──
ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS total_price NUMERIC(10,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_duration TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS services JSONB DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS slot_id TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS confirmed_at TIMESTAMPTZ DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS rejected_at TIMESTAMPTZ DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS rescheduled_from JSONB DEFAULT NULL;

-- Database-level constraint: prevent two confirmed/active bookings for the same agent, date, and time slot
CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_agent_confirmed_slot
  ON bookings (agent_id, booking_date, booking_time)
  WHERE agent_id IS NOT NULL
    AND booking_date IS NOT NULL
    AND booking_time <> ''
    AND booking_status IN ('Confirmed', 'Booking Confirmed', 'In Progress', 'Work Started');

-- Backfill total_price from service_price for existing bookings if not set
UPDATE bookings
SET total_price = service_price
WHERE (total_price IS NULL OR total_price = 0) AND service_price > 0;

-- ── 2. Table: booking_history (Audit Trail) ───────────────────
CREATE TABLE IF NOT EXISTS booking_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  previous_status TEXT DEFAULT '',
  new_status TEXT NOT NULL,
  changed_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  changed_by_role TEXT DEFAULT 'system',
  changed_by_name TEXT DEFAULT '',
  reason TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_booking_history_booking_id ON booking_history(booking_id);
CREATE INDEX IF NOT EXISTS idx_booking_history_created_at ON booking_history(created_at DESC);

-- ── 2b. Authoritative Services Catalog Table (for server-side trusted pricing) ──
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

ALTER TABLE services ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "services_select_public" ON services;
CREATE POLICY "services_select_public" ON services FOR SELECT USING (TRUE);

INSERT INTO services (id, name, category, description, duration, price, status)
VALUES
  ('c-1', 'Bedroom Cleaning', 'Cleaning Works', 'Professional bedroom cleaning.', '2.5 hours', 1500, 'active'),
  ('c-2', 'Room Cleaning', 'Cleaning Works', 'Complete room cleaning.', '2 hours', 1200, 'active'),
  ('c-3', 'Bathroom Cleaning', 'Cleaning Works', 'Deep bathroom cleaning.', '2 hours', 1700, 'active'),
  ('c-4', 'Kitchen Cleaning', 'Cleaning Works', 'Kitchen cleaning services.', '3 hours', 2000, 'active'),
  ('c-5', 'Window Cleaning', 'Cleaning Works', 'Professional window cleaning.', '2 hours', 1800, 'active'),
  ('g-1', 'Garden Cleaning', 'Gardening Services', 'Cleaning garden debris.', '2 hours', 1400, 'active'),
  ('g-2', 'Plant Trimming & Pruning', 'Gardening Services', 'Trimming and pruning plants.', '2 hours', 1500, 'active'),
  ('g-3', 'Tree Maintenance', 'Gardening Services', 'Tree and branch maintenance.', '2.5 hours', 1800, 'active'),
  ('g-4', 'Lawn Mowing', 'Gardening Services', 'Professional lawn cutting.', '1.5 hours', 1200, 'active'),
  ('g-5', 'Planting & Repotting', 'Gardening Services', 'Planting and repotting plants.', '2 hours', 1600, 'active'),
  ('l-1', 'Clothes Washing', 'Laundry Services', 'Regular washing service.', '24 hours', 399, 'active'),
  ('l-2', 'Deep Wash', 'Laundry Services', 'Deep cleaning for clothes.', '24 hours', 499, 'active'),
  ('l-3', 'Drying Service', 'Laundry Services', 'Proper drying of clothes.', '12 hours', 199, 'active'),
  ('l-4', 'Ironing & Pressing', 'Laundry Services', 'Professional ironing.', '12 hours', 299, 'active'),
  ('l-5', 'Dry Cleaning', 'Laundry Services', 'Specialized dry cleaning.', '48 hours', 699, 'active'),
  ('l-11', 'Washing & Ironing', 'Laundry Services', 'Complete clothes wash, dry, and crisp steam ironing.', '1 hour', 500, 'active'),
  ('peh-1', 'Party Cleanup', 'Housekeeping Services', 'Cleanup after parties.', '2–4 hours', 2500, 'active'),
  ('peh-2', 'Wedding & Reception Cleanup', 'Housekeeping Services', 'Post-function cleaning.', '4–8 hours', 4500, 'active'),
  ('peh-3', 'Office Event Cleanup', 'Housekeeping Services', 'Corporate event cleanup.', '2–4 hours', 2800, 'active'),
  ('hs-1', 'Packing Household Items', 'Home Shifting Services', 'Careful packing of belongings.', '2 hours', 1500, 'active'),
  ('hs-2', 'Furniture Shifting', 'Home Shifting Services', 'Safe furniture handling.', '3 hours', 2200, 'active'),
  ('hs-6', 'Transportation from Old Home to New Home', 'Home Shifting Services', 'Safe transportation.', '4 hours', 3500, 'active')
ON CONFLICT (id) DO NOTHING;

-- ── 2c. Agent Availability Table & RLS (linked by agent_id) ────
CREATE TABLE IF NOT EXISTS agent_availability (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id UUID UNIQUE NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  working_days TEXT[] NOT NULL DEFAULT ARRAY['Monday','Tuesday','Wednesday','Thursday','Friday'],
  start_time TEXT NOT NULL DEFAULT '09:00',
  end_time TEXT NOT NULL DEFAULT '18:00',
  working_hours TEXT NOT NULL DEFAULT '09:00 AM - 06:00 PM',
  time_slots TEXT[] NOT NULL DEFAULT ARRAY['09:00 AM','11:00 AM','02:00 PM','04:00 PM'],
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_agent_availability_agent_id ON agent_availability(agent_id);

ALTER TABLE agent_availability ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "agent_availability_select_public" ON agent_availability;
CREATE POLICY "agent_availability_select_public"
  ON agent_availability FOR SELECT
  USING (TRUE);

DROP POLICY IF EXISTS "agent_availability_insert_self" ON agent_availability;
CREATE POLICY "agent_availability_insert_self"
  ON agent_availability FOR INSERT
  WITH CHECK (
    auth.uid() = agent_id
    OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
  );

DROP POLICY IF EXISTS "agent_availability_update_self" ON agent_availability;
CREATE POLICY "agent_availability_update_self"
  ON agent_availability FOR UPDATE
  USING (
    auth.uid() = agent_id
    OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
  )
  WITH CHECK (
    auth.uid() = agent_id
    OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
  );

-- Allow authenticated agents to insert/update their own agent_profiles row cleanly
DROP POLICY IF EXISTS "agent_profiles_insert_trigger" ON agent_profiles;
DROP POLICY IF EXISTS "agent_profiles_insert_self" ON agent_profiles;
CREATE POLICY "agent_profiles_insert_self"
  ON agent_profiles FOR INSERT
  WITH CHECK (
    auth.uid() = id
    AND EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'agent')
  );

DROP POLICY IF EXISTS "agent_profiles_update_self" ON agent_profiles;
CREATE POLICY "agent_profiles_update_self"
  ON agent_profiles FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- Backfill missing agent_profiles rows for any already-registered agent accounts
INSERT INTO agent_profiles (id)
SELECT id FROM profiles WHERE role = 'agent'
ON CONFLICT (id) DO NOTHING;

-- ── 2d. Secure Admin Role Creation, Account Status & Anti-Escalation ──
ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS account_status TEXT NOT NULL DEFAULT 'active' CHECK (account_status IN ('active', 'inactive'));

-- Invitation table: ONLY hashed codes stored in DB; ONLY Admins can view/create invites
CREATE TABLE IF NOT EXISTS admin_invites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invite_code_hash TEXT UNIQUE NOT NULL,
  code_label TEXT NOT NULL DEFAULT 'Admin Invite',
  email TEXT DEFAULT '',
  created_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  used_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  used_at TIMESTAMPTZ DEFAULT NULL,
  expires_at TIMESTAMPTZ DEFAULT (now() + INTERVAL '7 days'),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Upgrade existing admin_invites if previously created with plaintext column
ALTER TABLE admin_invites ADD COLUMN IF NOT EXISTS invite_code_hash TEXT;
ALTER TABLE admin_invites ADD COLUMN IF NOT EXISTS code_label TEXT NOT NULL DEFAULT 'Admin Invite';
ALTER TABLE admin_invites DROP COLUMN IF EXISTS invite_code;
CREATE UNIQUE INDEX IF NOT EXISTS idx_admin_invites_code_hash ON admin_invites(invite_code_hash);

-- Initial single-use Admin Invitation stored strictly as SHA-256 hash
INSERT INTO admin_invites (invite_code_hash, code_label, email, is_active, expires_at)
VALUES (
  '3d171b28c175ef67117ec487e5d503eca171d543a4c14a7f43b7611a807eae70',
  'Bootstrap Admin Invite',
  '',
  TRUE,
  now() + INTERVAL '7 days'
)
ON CONFLICT (invite_code_hash) DO NOTHING;

ALTER TABLE admin_invites ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION is_cleanora_admin()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin');
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

DROP POLICY IF EXISTS "admin_invites_admin_only" ON admin_invites;
CREATE POLICY "admin_invites_admin_only"
  ON admin_invites FOR ALL
  USING (is_cleanora_admin())
  WITH CHECK (is_cleanora_admin());

-- Define handle_new_user() with explicit search_path to enforce single-use hashed invitation-only admin signup
CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
  user_role TEXT;
  user_full_name TEXT;
  user_phone TEXT;
  v_invite_code TEXT;
  v_invite_hash TEXT;
  v_invite_row RECORD;
BEGIN
  user_role := LOWER(TRIM(COALESCE(NEW.raw_user_meta_data->>'role', 'customer')));
  user_full_name := COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1));
  user_phone := COALESCE(NEW.raw_user_meta_data->>'phone', '');

  IF user_role = 'admin' THEN
    v_invite_code := TRIM(COALESCE(NEW.raw_user_meta_data->>'admin_invite_code', ''));
    IF v_invite_code = '' THEN
      RAISE EXCEPTION 'Unauthorized: Admin registration requires a valid administrator invitation code.';
    END IF;

    v_invite_hash := encode(sha256(convert_to(v_invite_code, 'UTF8')), 'hex');

    SELECT * INTO v_invite_row
    FROM public.admin_invites
    WHERE invite_code_hash = v_invite_hash
      AND is_active = TRUE
      AND used_by IS NULL
      AND (expires_at IS NULL OR expires_at > now())
      AND (COALESCE(TRIM(email), '') = '' OR LOWER(TRIM(email)) = LOWER(COALESCE(NEW.email, '')))
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Unauthorized: Admin registration requires a valid, unused administrator invitation code.';
    END IF;

    INSERT INTO public.profiles (id, full_name, email, phone, role, account_status)
    VALUES (NEW.id, user_full_name, COALESCE(NEW.email, ''), user_phone, 'admin', 'active')
    ON CONFLICT (id) DO NOTHING;

    -- Single-use: consume and expire immediately after successful registration
    UPDATE public.admin_invites
    SET used_by = NEW.id,
        used_at = now(),
        expires_at = now(),
        is_active = FALSE
    WHERE id = v_invite_row.id;

    RETURN NEW;
  END IF;

  IF user_role NOT IN ('customer', 'agent') THEN
    user_role := 'customer';
  END IF;

  INSERT INTO public.profiles (id, full_name, email, phone, role, account_status)
  VALUES (NEW.id, user_full_name, COALESCE(NEW.email, ''), user_phone, user_role, 'active')
  ON CONFLICT (id) DO NOTHING;

  IF user_role = 'agent' THEN
    INSERT INTO public.agent_profiles (id)
    VALUES (NEW.id)
    ON CONFLICT (id) DO NOTHING;
  END IF;

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    IF user_role = 'admin' OR SQLERRM LIKE 'Unauthorized:%' THEN
      RAISE;
    END IF;
    RAISE WARNING 'handle_new_user: %', SQLERRM;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION handle_new_user();

-- Trigger preventing customers/agents from changing their own role or account_status
CREATE OR REPLACE FUNCTION prevent_role_and_status_escalation()
RETURNS TRIGGER AS $$
DECLARE
  v_caller_is_admin BOOLEAN;
BEGIN
  IF current_setting('role', true) IN ('postgres', 'service_role', 'supabase_admin') THEN
    RETURN NEW;
  END IF;

  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin') INTO v_caller_is_admin;
  IF NOT COALESCE(v_caller_is_admin, FALSE) THEN
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'Unauthorized: Only administrators can change account roles.';
    END IF;
    IF NEW.account_status IS DISTINCT FROM OLD.account_status THEN
      RAISE EXCEPTION 'Unauthorized: Only administrators can change account activation status.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_prevent_role_escalation ON profiles;
CREATE TRIGGER trg_prevent_role_escalation
  BEFORE UPDATE ON profiles
  FOR EACH ROW EXECUTE FUNCTION prevent_role_and_status_escalation();

-- Admin policies for profiles, services, and complaints (using SECURITY DEFINER helper to avoid RLS recursion)
DROP POLICY IF EXISTS "profiles_select" ON profiles;
CREATE POLICY "profiles_select"
  ON profiles FOR SELECT
  USING (auth.uid() = id OR is_cleanora_admin());

DROP POLICY IF EXISTS "profiles_update_admin" ON profiles;
CREATE POLICY "profiles_update_admin"
  ON profiles FOR UPDATE
  USING (is_cleanora_admin());

DROP POLICY IF EXISTS "services_admin_all" ON services;
CREATE POLICY "services_admin_all"
  ON services FOR ALL
  USING (is_cleanora_admin())
  WITH CHECK (is_cleanora_admin());

DROP POLICY IF EXISTS "complaints_select_admin" ON complaints;
CREATE POLICY "complaints_select_admin"
  ON complaints FOR SELECT
  USING (auth.uid() = customer_id OR is_cleanora_admin());

DROP POLICY IF EXISTS "complaints_update_admin" ON complaints;
CREATE POLICY "complaints_update_admin"
  ON complaints FOR UPDATE
  USING (is_cleanora_admin());

CREATE OR REPLACE FUNCTION save_agent_availability(
  p_working_days TEXT[],
  p_start_time TEXT,
  p_end_time TEXT,
  p_hours TEXT,
  p_slots TEXT[]
)
RETURNS JSONB AS $$
DECLARE
  v_uid UUID;
  v_role TEXT;
  v_avail JSONB;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'message', 'Authentication required');
  END IF;

  SELECT role INTO v_role FROM profiles WHERE id = v_uid;
  IF v_role IS DISTINCT FROM 'agent' AND v_role IS DISTINCT FROM 'admin' THEN
    RETURN jsonb_build_object('success', false, 'message', 'Only agent accounts can save availability');
  END IF;

  v_avail := jsonb_build_object(
    'agent_id', v_uid,
    'workingDays', COALESCE(to_jsonb(p_working_days), '[]'::jsonb),
    'startTime', COALESCE(p_start_time, '09:00'),
    'endTime', COALESCE(p_end_time, '18:00'),
    'hours', COALESCE(p_hours, '09:00 AM - 06:00 PM'),
    'slots', COALESCE(to_jsonb(p_slots), '[]'::jsonb),
    'updatedAt', now()
  );

  INSERT INTO agent_profiles (id, availability, updated_at)
  VALUES (v_uid, v_avail, now())
  ON CONFLICT (id) DO UPDATE
  SET availability = v_avail, updated_at = now();

  INSERT INTO agent_availability (agent_id, working_days, start_time, end_time, working_hours, time_slots, updated_at)
  VALUES (v_uid, COALESCE(p_working_days, '{}'), COALESCE(p_start_time, '09:00'), COALESCE(p_end_time, '18:00'), COALESCE(p_hours, ''), COALESCE(p_slots, '{}'), now())
  ON CONFLICT (agent_id) DO UPDATE
  SET working_days = EXCLUDED.working_days,
      start_time = EXCLUDED.start_time,
      end_time = EXCLUDED.end_time,
      working_hours = EXCLUDED.working_hours,
      time_slots = EXCLUDED.time_slots,
      updated_at = now();

  RETURN jsonb_build_object('success', true, 'availability', v_avail);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ── 3. Stored Procedure: Transactional Safe Slot Acceptance ───
CREATE OR REPLACE FUNCTION accept_booking_slot(
  p_booking_id UUID,
  p_agent_id UUID,
  p_agent_name TEXT,
  p_agent_phone TEXT,
  p_agent_photo TEXT,
  p_agent_specialization TEXT
)
RETURNS JSONB AS $$
DECLARE
  v_booking RECORD;
  v_conflict_count INT;
  v_caller_id UUID;
  v_is_admin BOOLEAN;
BEGIN
  v_caller_id := auth.uid();
  SELECT EXISTS (SELECT 1 FROM profiles WHERE id = v_caller_id AND role = 'admin') INTO v_is_admin;

  -- Lock row for update to prevent race conditions
  SELECT * INTO v_booking FROM bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'message', 'Booking not found');
  END IF;

  IF NOT v_is_admin THEN
    IF v_caller_id IS NULL OR v_caller_id <> p_agent_id THEN
      RETURN jsonb_build_object('success', false, 'message', 'Unauthorized: Agent identity mismatch');
    END IF;
    -- Ensure agent is assigned (or booking is unassigned and agent is eligible)
    IF (v_booking.agent_id IS NOT NULL AND v_booking.agent_id <> v_caller_id)
       OR (v_booking.agent_id IS NULL AND NOT (v_caller_id::TEXT = ANY(COALESCE(v_booking.eligible_agent_ids, '{}')))) THEN
      RETURN jsonb_build_object('success', false, 'message', 'Unauthorized: This booking is not assigned to you');
    END IF;
  END IF;

  IF v_booking.booking_status NOT IN ('Pending', 'Pending Confirmation') THEN
    RETURN jsonb_build_object('success', false, 'message', 'Booking is no longer pending confirmation (' || v_booking.booking_status || ')');
  END IF;

  -- Check if agent already has a confirmed overlapping booking on same date and time slot
  SELECT COUNT(*) INTO v_conflict_count
  FROM bookings
  WHERE agent_id = p_agent_id
    AND booking_date = v_booking.booking_date
    AND booking_time = v_booking.booking_time
    AND booking_status IN ('Confirmed', 'Booking Confirmed', 'In Progress', 'Work Started')
    AND id <> p_booking_id;

  IF v_conflict_count > 0 THEN
    RETURN jsonb_build_object('success', false, 'message', 'Slot conflict: You already have a confirmed booking at this date and time.');
  END IF;

  -- Confirm booking and reserve slot
  UPDATE bookings SET
    agent_id = p_agent_id,
    agent_name = p_agent_name,
    agent_phone = p_agent_phone,
    agent_photo = p_agent_photo,
    agent_specialization = p_agent_specialization,
    agent_verified = true,
    booking_status = 'Confirmed',
    rejection_reason = '',
    rejected_at = NULL,
    confirmed_at = now(),
    updated_at = now()
  WHERE id = p_booking_id;

  -- Log to history
  INSERT INTO booking_history (
    booking_id,
    previous_status,
    new_status,
    changed_by,
    changed_by_role,
    changed_by_name,
    reason,
    notes
  ) VALUES (
    p_booking_id,
    v_booking.booking_status,
    'Confirmed',
    p_agent_id,
    'agent',
    p_agent_name,
    '',
    'Booking accepted and slot reserved on ' || COALESCE(v_booking.booking_date::TEXT, '') || ' at ' || COALESCE(v_booking.booking_time, '')
  );

  RETURN jsonb_build_object('success', true, 'message', 'Booking confirmed and slot reserved successfully');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ── 4. Stored Procedure: Transactional Safe Slot Rejection ───
CREATE OR REPLACE FUNCTION reject_booking_slot(
  p_booking_id UUID,
  p_user_id UUID,
  p_user_role TEXT,
  p_user_name TEXT,
  p_reason TEXT DEFAULT 'Slot unavailable'
)
RETURNS JSONB AS $$
DECLARE
  v_booking RECORD;
  v_caller_id UUID;
  v_is_admin BOOLEAN;
BEGIN
  v_caller_id := auth.uid();
  SELECT EXISTS (SELECT 1 FROM profiles WHERE id = v_caller_id AND role = 'admin') INTO v_is_admin;

  SELECT * INTO v_booking FROM bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'message', 'Booking not found');
  END IF;

  IF NOT v_is_admin THEN
    IF v_caller_id IS NULL THEN
      RETURN jsonb_build_object('success', false, 'message', 'Unauthorized');
    END IF;
    IF (v_booking.agent_id IS NOT NULL AND v_booking.agent_id <> v_caller_id)
       OR (v_booking.agent_id IS NULL AND NOT (v_caller_id::TEXT = ANY(COALESCE(v_booking.eligible_agent_ids, '{}')))) THEN
      RETURN jsonb_build_object('success', false, 'message', 'Unauthorized: This booking is not assigned to you');
    END IF;
  END IF;

  IF v_booking.booking_status NOT IN ('Pending', 'Pending Confirmation') THEN
    RETURN jsonb_build_object('success', false, 'message', 'Booking is no longer pending confirmation (' || v_booking.booking_status || ')');
  END IF;

  -- Update booking to Rejected, record reason/timestamp and release slot
  UPDATE bookings SET
    booking_status = 'Rejected',
    rejection_reason = p_reason,
    rejected_at = now(),
    rejected_by_agent_id = CASE WHEN p_user_role = 'agent' THEN v_caller_id ELSE rejected_by_agent_id END,
    additional_instructions = '[REJECTION_REASON: ' || p_reason || '] ' || COALESCE(v_booking.additional_instructions, ''),
    updated_at = now()
  WHERE id = p_booking_id;

  -- Log to history
  INSERT INTO booking_history (
    booking_id,
    previous_status,
    new_status,
    changed_by,
    changed_by_role,
    changed_by_name,
    reason,
    notes
  ) VALUES (
    p_booking_id,
    v_booking.booking_status,
    'Rejected',
    p_user_id,
    p_user_role,
    p_user_name,
    p_reason,
    'Booking rejected. Slot released on ' || COALESCE(v_booking.booking_date::TEXT, '') || ' at ' || COALESCE(v_booking.booking_time, '')
  );

  RETURN jsonb_build_object('success', true, 'message', 'Booking rejected and slot released');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ── 5. Stored Procedure: Admin Safe Slot Rescheduling ─────────
CREATE OR REPLACE FUNCTION reschedule_booking_slot(
  p_booking_id UUID,
  p_new_date DATE,
  p_new_time TEXT,
  p_admin_id UUID,
  p_reason TEXT DEFAULT ''
)
RETURNS JSONB AS $$
DECLARE
  v_booking RECORD;
  v_conflict_count INT;
  v_admin_name TEXT;
BEGIN
  SELECT * INTO v_booking FROM bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'message', 'Booking not found');
  END IF;

  SELECT full_name INTO v_admin_name FROM profiles WHERE id = p_admin_id;

  -- If an agent is assigned, check if agent has conflict on new date & time
  IF v_booking.agent_id IS NOT NULL THEN
    SELECT COUNT(*) INTO v_conflict_count
    FROM bookings
    WHERE agent_id = v_booking.agent_id
      AND booking_date = p_new_date
      AND booking_time = p_new_time
      AND booking_status IN ('Confirmed', 'Booking Confirmed', 'In Progress', 'Work Started')
      AND id <> p_booking_id;

    IF v_conflict_count > 0 THEN
      RETURN jsonb_build_object('success', false, 'message', 'Slot conflict: Assigned agent already has a confirmed booking at the new date and time.');
    END IF;
  END IF;

  -- Update booking date & time
  UPDATE bookings SET
    rescheduled_from = jsonb_build_object(
      'previous_date', v_booking.booking_date,
      'previous_time', v_booking.booking_time,
      'rescheduled_at', now(),
      'rescheduled_by', p_admin_id
    ),
    booking_date = p_new_date,
    booking_time = p_new_time,
    additional_instructions = '[RESCHEDULED_FROM: ' || COALESCE(v_booking.booking_date::TEXT, '') || ' ' || COALESCE(v_booking.booking_time, '') || '] ' || COALESCE(v_booking.additional_instructions, ''),
    updated_at = now()
  WHERE id = p_booking_id;

  -- Log to history
  INSERT INTO booking_history (
    booking_id,
    previous_status,
    new_status,
    changed_by,
    changed_by_role,
    changed_by_name,
    reason,
    notes
  ) VALUES (
    p_booking_id,
    v_booking.booking_status,
    v_booking.booking_status,
    p_admin_id,
    'admin',
    COALESCE(v_admin_name, 'Admin'),
    COALESCE(p_reason, ''),
    'Rescheduled from ' || COALESCE(v_booking.booking_date::TEXT, '') || ' ' || COALESCE(v_booking.booking_time, '') || ' to ' || p_new_date::TEXT || ' ' || p_new_time
  );

  RETURN jsonb_build_object('success', true, 'message', 'Booking rescheduled successfully');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ── 6. Stored Procedure: Safe Cancellation ────────────────────
CREATE OR REPLACE FUNCTION cancel_booking_slot(
  p_booking_id UUID,
  p_user_id UUID,
  p_user_role TEXT,
  p_user_name TEXT,
  p_reason TEXT DEFAULT 'Cancelled by user'
)
RETURNS JSONB AS $$
DECLARE
  v_booking RECORD;
BEGIN
  SELECT * INTO v_booking FROM bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'message', 'Booking not found');
  END IF;

  UPDATE bookings SET
    booking_status = 'Cancelled',
    cancelled_at = now(),
    rejection_reason = p_reason,
    additional_instructions = '[CANCELLED_REASON: ' || p_reason || '] ' || COALESCE(v_booking.additional_instructions, ''),
    updated_at = now()
  WHERE id = p_booking_id;

  INSERT INTO booking_history (
    booking_id,
    previous_status,
    new_status,
    changed_by,
    changed_by_role,
    changed_by_name,
    reason,
    notes
  ) VALUES (
    p_booking_id,
    v_booking.booking_status,
    'Cancelled',
    p_user_id,
    p_user_role,
    p_user_name,
    p_reason,
    'Booking cancelled. Time slot released on ' || COALESCE(v_booking.booking_date::TEXT, '') || ' at ' || COALESCE(v_booking.booking_time, '')
  );

  RETURN jsonb_build_object('success', true, 'message', 'Booking cancelled and slot released successfully');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ── 7. Row Level Security (RLS) for booking_history ───────────
ALTER TABLE booking_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "booking_history_select_customer" ON booking_history;
CREATE POLICY "booking_history_select_customer"
  ON booking_history FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM bookings b
      WHERE b.id = booking_history.booking_id
        AND b.customer_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM profiles p
      WHERE p.id = auth.uid() AND p.role = 'admin'
    )
    OR EXISTS (
      SELECT 1 FROM bookings b
      WHERE b.id = booking_history.booking_id
        AND (
          b.agent_id = auth.uid()
          OR auth.uid()::TEXT = ANY(b.eligible_agent_ids)
        )
    )
  );

DROP POLICY IF EXISTS "booking_history_insert" ON booking_history;
CREATE POLICY "booking_history_insert"
  ON booking_history FOR INSERT
  WITH CHECK (
    auth.uid() IS NOT NULL
  );

DROP POLICY IF EXISTS "booking_history_admin_all" ON booking_history;
CREATE POLICY "booking_history_admin_all"
  ON booking_history FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM profiles p
      WHERE p.id = auth.uid() AND p.role = 'admin'
    )
  );

-- ── 8. Robust Row Level Security (RLS) for bookings ───────────
DROP POLICY IF EXISTS "bookings_select" ON bookings;
CREATE POLICY "bookings_select"
  ON bookings FOR SELECT
  USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
    OR auth.uid() = customer_id
    OR (
      EXISTS (
        SELECT 1 FROM agent_profiles ap
        WHERE ap.id = auth.uid() AND ap.status = 'active' AND ap.approval_status = 'approved'
      )
      AND (
        auth.uid() = agent_id
        OR (agent_id IS NULL AND auth.uid()::TEXT = ANY(eligible_agent_ids))
        OR auth.uid() = rejected_by_agent_id
      )
    )
  );

DROP POLICY IF EXISTS "bookings_insert" ON bookings;
CREATE POLICY "bookings_insert"
  ON bookings FOR INSERT
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND auth.uid() = customer_id
    AND booking_status IN ('Pending', 'Pending Confirmation')
  );

DROP POLICY IF EXISTS "bookings_update" ON bookings;
DROP POLICY IF EXISTS "bookings_update_admin_agent" ON bookings;
CREATE POLICY "bookings_update"
  ON bookings FOR UPDATE
  USING (
    -- Admin can update any booking
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
    -- Customer can update their own pending/confirmed booking
    OR (
      customer_id = auth.uid()
      AND booking_status IN ('Pending', 'Pending Confirmation', 'Confirmed', 'Booking Confirmed')
    )
    -- Assigned agent (or eligible agent if unassigned) can accept/reject/update progress
    OR (
      EXISTS (
        SELECT 1 FROM agent_profiles ap
        WHERE ap.id = auth.uid() AND ap.status = 'active' AND ap.approval_status = 'approved'
      )
      AND (
        agent_id = auth.uid()
        OR (agent_id IS NULL AND auth.uid()::TEXT = ANY(eligible_agent_ids))
      )
    )
  )
  WITH CHECK (
    -- Admin can update to any status
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
    -- Customer can cancel or reschedule their booking
    OR (
      customer_id = auth.uid()
      AND booking_status IN ('Pending', 'Pending Confirmation', 'Confirmed', 'Booking Confirmed', 'Cancelled')
    )
    -- Agent can only update bookings assigned to them
    OR (
      EXISTS (
        SELECT 1 FROM agent_profiles ap
        WHERE ap.id = auth.uid() AND ap.status = 'active' AND ap.approval_status = 'approved'
      )
      AND agent_id = auth.uid()
      AND booking_status IN ('Confirmed', 'Rejected', 'In Progress', 'Completed', 'Cancelled')
    )
  );

-- ── 8b. Ensure booking_services RLS allows customer inserts & authorized reads ──
ALTER TABLE booking_services ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "booking_services_select" ON booking_services;
CREATE POLICY "booking_services_select"
  ON booking_services FOR SELECT
  USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
    OR EXISTS (
      SELECT 1 FROM bookings b
      WHERE b.id = booking_services.booking_id
        AND (
          b.customer_id = auth.uid()
          OR b.agent_id = auth.uid()
          OR (b.agent_id IS NULL AND auth.uid()::TEXT = ANY(b.eligible_agent_ids))
        )
    )
  );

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

-- ── 9. Safe Publication Setup for Realtime ────────────────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'bookings'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE bookings;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'booking_history'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE booking_history;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'notifications'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE notifications;
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Publication registration skipped or already present: %', SQLERRM;
END $$;
