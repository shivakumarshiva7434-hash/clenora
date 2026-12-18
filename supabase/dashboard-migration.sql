-- ============================================================
-- CLEANORA — Dashboard Enhancement Migration
-- Run this in your Supabase SQL Editor
-- (Database > SQL Editor > New Query)
-- ============================================================

-- ── Add saved_addresses column to profiles ──────────────────
-- Stores an array of saved address strings for quick booking
ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS saved_addresses TEXT[] DEFAULT '{}';

-- ── Add PRIMARY constraint to avoid duplicates ───────────────
-- (Already handled by existing schema, this is a comment only)

-- ── Optional: Sample notification for testing ───────────────
-- You can run this after logging in to test the notification flow:
-- INSERT INTO notifications (recipient_id, title, message, type, recipient_role, is_read)
-- VALUES (
--   auth.uid(),  -- Replace with actual user UUID
--   'Welcome to Cleanora!',
--   'Your account is set up and ready. Book your first service today!',
--   'welcome',
--   'customer',
--   false
-- );

-- ── Verify tables exist ──────────────────────────────────────
-- SELECT column_name, data_type FROM information_schema.columns
-- WHERE table_name = 'profiles' ORDER BY ordinal_position;

-- ── Check RLS policies are active ───────────────────────────
-- SELECT tablename, policyname, permissive, roles, cmd
-- FROM pg_policies WHERE tablename IN ('profiles', 'bookings', 'notifications');

COMMENT ON COLUMN profiles.saved_addresses IS 'Array of saved address strings for this customer';

-- ============================================================
-- DONE. No other changes needed — all other tables already
-- exist from schema.sql and rls.sql
-- ============================================================
