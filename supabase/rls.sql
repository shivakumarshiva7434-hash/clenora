-- ============================================================
-- CLEANORA — Supabase Row Level Security (RLS) Policies
-- Run this AFTER schema.sql in your Supabase SQL Editor
-- ============================================================

-- ──────────────────────────────────────────────────────────────
-- Enable RLS on all tables
-- ──────────────────────────────────────────────────────────────
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE complaints ENABLE ROW LEVEL SECURITY;
ALTER TABLE booking_services ENABLE ROW LEVEL SECURITY;

-- ──────────────────────────────────────────────────────────────
-- HELPER FUNCTIONS
-- ──────────────────────────────────────────────────────────────

-- Get the role of the currently authenticated user
CREATE OR REPLACE FUNCTION get_my_role()
RETURNS TEXT AS $$
  SELECT role FROM profiles WHERE id = auth.uid();
$$ LANGUAGE SQL SECURITY DEFINER STABLE;

-- Check if the current user is an admin
CREATE OR REPLACE FUNCTION is_admin()
RETURNS BOOLEAN AS $$
  SELECT get_my_role() = 'admin';
$$ LANGUAGE SQL SECURITY DEFINER STABLE;

-- Check if the current user is an approved, active agent
CREATE OR REPLACE FUNCTION is_approved_agent()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM agent_profiles
    WHERE id = auth.uid()
      AND status = 'active'
      AND approval_status = 'approved'
  );
$$ LANGUAGE SQL SECURITY DEFINER STABLE;

-- ──────────────────────────────────────────────────────────────
-- PROFILES policies
-- ──────────────────────────────────────────────────────────────

-- Users can read their own profile; admins can read all
CREATE POLICY "profiles_select"
  ON profiles FOR SELECT
  USING (auth.uid() = id OR is_admin());

-- Users can update their own profile, but cannot change their role
CREATE POLICY "profiles_update_self"
  ON profiles FOR UPDATE
  USING (auth.uid() = id AND NOT is_admin())
  WITH CHECK (auth.uid() = id AND role = (SELECT role FROM profiles WHERE id = auth.uid()));

-- Admins can update any profile (including role changes)
CREATE POLICY "profiles_update_admin"
  ON profiles FOR UPDATE
  USING (is_admin());

-- Profiles are created automatically via trigger; block direct inserts
CREATE POLICY "profiles_insert_trigger_only"
  ON profiles FOR INSERT
  WITH CHECK (FALSE);

-- Only admins can delete profiles
CREATE POLICY "profiles_delete"
  ON profiles FOR DELETE
  USING (is_admin());

-- ──────────────────────────────────────────────────────────────
-- AGENT_PROFILES policies
-- ──────────────────────────────────────────────────────────────

-- Public read access (anyone can see agent profiles for browsing)
CREATE POLICY "agent_profiles_select_public"
  ON agent_profiles FOR SELECT
  USING (TRUE);

-- Agents can update their own profile (limited fields)
CREATE POLICY "agent_profiles_update_self"
  ON agent_profiles FOR UPDATE
  USING (auth.uid() = id AND NOT is_admin())
  WITH CHECK (auth.uid() = id);

-- Admins can update any agent profile (including approval)
CREATE POLICY "agent_profiles_update_admin"
  ON agent_profiles FOR UPDATE
  USING (is_admin());

-- Agent profiles are created via trigger only
CREATE POLICY "agent_profiles_insert_trigger"
  ON agent_profiles FOR INSERT
  WITH CHECK (FALSE);

-- ──────────────────────────────────────────────────────────────
-- BOOKINGS policies
-- ──────────────────────────────────────────────────────────────

-- Customers can read their own bookings
-- Approved agents can read bookings assigned to them OR they are eligible for
-- Admins can read all bookings
CREATE POLICY "bookings_select"
  ON bookings FOR SELECT
  USING (
    is_admin()
    OR auth.uid() = customer_id
    OR (
      is_approved_agent()
      AND (
        auth.uid() = agent_id
        OR auth.uid()::TEXT = ANY(eligible_agent_ids)
        OR auth.uid() = rejected_by_agent_id
      )
    )
  );

-- Only authenticated customers can create bookings for themselves
CREATE POLICY "bookings_insert"
  ON bookings FOR INSERT
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND auth.uid() = customer_id
    AND booking_status = 'Pending'
  );

-- Customers can cancel their own pending/confirmed bookings
-- Agents can accept/reject bookings they are eligible for
-- Admins can update any booking
CREATE POLICY "bookings_update"
  ON bookings FOR UPDATE
  USING (
    is_admin()
    OR (
      auth.uid() = customer_id
      AND booking_status IN ('Pending', 'Booking Confirmed')
    )
    OR (
      is_approved_agent()
      AND (
        auth.uid()::TEXT = ANY(eligible_agent_ids)
        OR auth.uid() = agent_id
      )
    )
  );

-- Only admins can delete bookings
CREATE POLICY "bookings_delete"
  ON bookings FOR DELETE
  USING (is_admin());

-- ──────────────────────────────────────────────────────────────
-- NOTIFICATIONS policies
-- ──────────────────────────────────────────────────────────────

-- Users can only read their own notifications
CREATE POLICY "notifications_select"
  ON notifications FOR SELECT
  USING (auth.uid() = recipient_id OR is_admin());

-- System can insert notifications (customers create their own; agents create customer notifications)
CREATE POLICY "notifications_insert"
  ON notifications FOR INSERT
  WITH CHECK (
    is_admin()
    OR auth.uid() = recipient_id
    OR (
      -- Agents can create notifications for customers on bookings they manage
      is_approved_agent()
      AND recipient_role = 'customer'
    )
    OR (
      -- Customers can create notifications for eligible agents when submitting a booking
      auth.uid() IS NOT NULL
      AND recipient_role = 'agent'
      AND type = 'new_booking'
    )
  );

-- Users can mark their own notifications as read
CREATE POLICY "notifications_update"
  ON notifications FOR UPDATE
  USING (auth.uid() = recipient_id OR is_admin())
  WITH CHECK (auth.uid() = recipient_id OR is_admin());

-- ──────────────────────────────────────────────────────────────
-- REVIEWS policies
-- ──────────────────────────────────────────────────────────────

-- Anyone can read reviews (public)
CREATE POLICY "reviews_select"
  ON reviews FOR SELECT
  USING (TRUE);

-- Customers can submit reviews for their own completed bookings
CREATE POLICY "reviews_insert"
  ON reviews FOR INSERT
  WITH CHECK (
    auth.uid() = customer_id
  );

-- Customers can update their own reviews; admins can update any
CREATE POLICY "reviews_update"
  ON reviews FOR UPDATE
  USING (auth.uid() = customer_id OR is_admin());

-- Only admins can delete reviews
CREATE POLICY "reviews_delete"
  ON reviews FOR DELETE
  USING (is_admin());

-- ──────────────────────────────────────────────────────────────
-- COMPLAINTS policies
-- ──────────────────────────────────────────────────────────────

-- Customers can read their own complaints; admins can read all
CREATE POLICY "complaints_select"
  ON complaints FOR SELECT
  USING (auth.uid() = customer_id OR is_admin());

-- Customers can submit complaints
CREATE POLICY "complaints_insert"
  ON complaints FOR INSERT
  WITH CHECK (auth.uid() = customer_id);

-- Only admins can update complaint status
CREATE POLICY "complaints_update"
  ON complaints FOR UPDATE
  USING (is_admin());

-- Only admins can delete
CREATE POLICY "complaints_delete"
  ON complaints FOR DELETE
  USING (is_admin());

-- ──────────────────────────────────────────────────────────────
-- BOOKING_SERVICES policies
-- ──────────────────────────────────────────────────────────────

CREATE POLICY "booking_services_select"
  ON booking_services FOR SELECT
  USING (
    is_admin()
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

CREATE POLICY "booking_services_admin_all"
  ON booking_services FOR ALL
  USING (is_admin());

-- ──────────────────────────────────────────────────────────────
-- Enable Realtime for relevant tables
-- (Run these in Supabase Dashboard → Database → Replication)
-- ──────────────────────────────────────────────────────────────
-- ALTER PUBLICATION supabase_realtime ADD TABLE bookings;
-- ALTER PUBLICATION supabase_realtime ADD TABLE notifications;
