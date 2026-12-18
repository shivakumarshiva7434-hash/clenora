-- ============================================================
-- CLEANORA — Supabase PostgreSQL Schema
-- Run this in your Supabase SQL Editor (Database > SQL Editor)
-- ============================================================

-- Enable UUID extension (already enabled by default in Supabase)
-- CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ──────────────────────────────────────────────────────────────
-- TABLE: profiles
-- Stores base profile data for all users (customer, agent, admin)
-- The id references Supabase Auth's auth.users table.
-- ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  phone TEXT DEFAULT '',
  role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'agent', 'admin')),
  profile_image TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- ──────────────────────────────────────────────────────────────
-- TABLE: agent_profiles
-- Extended profile data for users with role = 'agent'
-- Must reference a row in profiles.
-- ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS agent_profiles (
  id UUID PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  services TEXT[] DEFAULT '{}',
  service_categories TEXT[] DEFAULT '{}',
  service_area TEXT DEFAULT '',
  specialization TEXT DEFAULT '',
  experience TEXT DEFAULT '',
  description TEXT DEFAULT '',
  availability JSONB DEFAULT '{"workingDays": ["Mon","Tue","Wed","Thu","Fri"], "hours": "09:00 AM - 06:00 PM", "slots": ["09:00","11:00","14:00","16:00"]}',
  status TEXT NOT NULL DEFAULT 'inactive' CHECK (status IN ('active', 'inactive')),
  approval_status TEXT NOT NULL DEFAULT 'pending' CHECK (approval_status IN ('pending', 'approved', 'rejected')),
  is_verified BOOLEAN DEFAULT FALSE,
  rating NUMERIC(3,2),
  total_reviews INTEGER DEFAULT 0,
  approved_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- ──────────────────────────────────────────────────────────────
-- TABLE: bookings
-- Main bookings table. Handles all service types.
-- ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_number TEXT UNIQUE NOT NULL,
  customer_id UUID NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT,
  agent_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  
  -- Service information
  service_name TEXT NOT NULL DEFAULT '',
  service_category TEXT DEFAULT '',
  sub_service TEXT DEFAULT '',
  service_option TEXT DEFAULT '',
  service_id TEXT DEFAULT '',
  service_price NUMERIC(10,2) DEFAULT 0,
  total_price NUMERIC(10,2) DEFAULT 0,
  total_duration TEXT DEFAULT '',
  services JSONB DEFAULT '[]',
  
  -- Customer contact info (denormalized for easy display)
  customer_name TEXT NOT NULL DEFAULT '',
  customer_email TEXT NOT NULL DEFAULT '',
  customer_phone TEXT DEFAULT '',
  
  -- Address & scheduling
  address TEXT DEFAULT '',
  city TEXT DEFAULT '',
  booking_date DATE,
  booking_time TEXT DEFAULT '',
  additional_instructions TEXT DEFAULT '',
  
  -- Event / housekeeping specific
  event_type TEXT DEFAULT '',
  
  -- Home shifting specific
  is_home_shifting BOOLEAN DEFAULT FALSE,
  moving_from TEXT DEFAULT '',
  moving_to TEXT DEFAULT '',
  move_date DATE,
  
  -- Status
  booking_status TEXT NOT NULL DEFAULT 'Pending',
  payment_status TEXT NOT NULL DEFAULT 'Pending',
  
  -- Agent assignment (stored denormalized for quick display)
  agent_name TEXT DEFAULT '',
  agent_email TEXT DEFAULT '',
  agent_phone TEXT DEFAULT '',
  agent_photo TEXT DEFAULT '',
  agent_specialization TEXT DEFAULT '',
  agent_rating NUMERIC(3,2),
  agent_experience TEXT DEFAULT '',
  agent_verified BOOLEAN DEFAULT FALSE,
  
  -- Eligible agents list (for multi-agent notification flow)
  eligible_agent_ids TEXT[] DEFAULT '{}',
  rejected_by_agent_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  
  -- Review / rating
  rating NUMERIC(2,1),
  review TEXT DEFAULT '',
  
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- ──────────────────────────────────────────────────────────────
-- TABLE: booking_services
-- Mapping table for multiple services in a single booking
-- ──────────────────────────────────────────────────────────────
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

-- ──────────────────────────────────────────────────────────────
-- TABLE: notifications
-- Notifications for customers, agents, and admins.
-- ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  booking_id UUID REFERENCES bookings(id) ON DELETE CASCADE,
  booking_doc_id TEXT DEFAULT '',  -- kept for backward compat
  title TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL DEFAULT '',
  type TEXT DEFAULT 'booking',
  recipient_role TEXT DEFAULT 'customer',
  is_read BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- ──────────────────────────────────────────────────────────────
-- TABLE: reviews
-- Customer reviews submitted after completed bookings.
-- ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID REFERENCES bookings(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  agent_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  rating NUMERIC(2,1) NOT NULL CHECK (rating >= 1 AND rating <= 5),
  comment TEXT DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT now()
);

-- ──────────────────────────────────────────────────────────────
-- TABLE: complaints
-- Customer complaints / support tickets.
-- ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS complaints (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  booking_id UUID REFERENCES bookings(id) ON DELETE SET NULL,
  title TEXT NOT NULL DEFAULT '',
  description TEXT DEFAULT '',
  status TEXT DEFAULT 'open' CHECK (status IN ('open','in_progress','resolved','closed')),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- ──────────────────────────────────────────────────────────────
-- INDEXES for performance
-- ──────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_bookings_customer_id ON bookings(customer_id);
CREATE INDEX IF NOT EXISTS idx_booking_services_booking_id ON booking_services(booking_id);
CREATE INDEX IF NOT EXISTS idx_bookings_agent_id ON bookings(agent_id);
CREATE INDEX IF NOT EXISTS idx_bookings_booking_status ON bookings(booking_status);
CREATE INDEX IF NOT EXISTS idx_bookings_created_at ON bookings(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_recipient_id ON notifications(recipient_id);
CREATE INDEX IF NOT EXISTS idx_notifications_is_read ON notifications(is_read);
CREATE INDEX IF NOT EXISTS idx_reviews_customer_id ON reviews(customer_id);
CREATE INDEX IF NOT EXISTS idx_reviews_agent_id ON reviews(agent_id);

-- ──────────────────────────────────────────────────────────────
-- FUNCTION: Auto-update updated_at timestamp
-- ──────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE TRIGGER update_profiles_updated_at
  BEFORE UPDATE ON profiles
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE OR REPLACE TRIGGER update_agent_profiles_updated_at
  BEFORE UPDATE ON agent_profiles
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE OR REPLACE TRIGGER update_bookings_updated_at
  BEFORE UPDATE ON bookings
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ──────────────────────────────────────────────────────────────
-- FUNCTION: Auto-create profile on Supabase Auth signup
-- This trigger fires when a new user is created in auth.users.
-- It reads the user_metadata to populate full_name, phone, and role.
-- ──────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
  user_role TEXT;
  user_full_name TEXT;
  user_phone TEXT;
BEGIN
  user_role := COALESCE(NEW.raw_user_meta_data->>'role', 'customer');
  user_full_name := COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1));
  user_phone := COALESCE(NEW.raw_user_meta_data->>'phone', '');
  
  -- Validate role to prevent privilege escalation
  IF user_role NOT IN ('customer', 'agent') THEN
    user_role := 'customer';
  END IF;
  
  INSERT INTO profiles (id, full_name, email, phone, role)
  VALUES (NEW.id, user_full_name, COALESCE(NEW.email, ''), user_phone, user_role);
  
  -- If registering as agent, create empty agent_profiles row
  IF user_role = 'agent' THEN
    INSERT INTO agent_profiles (id) VALUES (NEW.id);
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION handle_new_user();
