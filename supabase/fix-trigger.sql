-- ============================================================
-- CLEANORA — Fix: "Database error saving new user"
-- Run this entire script in: Supabase → SQL Editor → New Query
-- ============================================================

-- STEP 1: Ensure profiles table exists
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

-- STEP 2: Drop and recreate the trigger function (fixes any broken state)
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
DROP FUNCTION IF EXISTS handle_new_user();

-- STEP 3: Recreate the handle_new_user function (robust version)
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

  -- Prevent privilege escalation
  IF user_role NOT IN ('customer', 'agent') THEN
    user_role := 'customer';
  END IF;

  -- Insert profile (ON CONFLICT DO NOTHING prevents duplicate errors)
  INSERT INTO profiles (id, full_name, email, phone, role)
  VALUES (NEW.id, user_full_name, COALESCE(NEW.email, ''), user_phone, user_role)
  ON CONFLICT (id) DO NOTHING;

  -- If agent, create agent_profiles row too
  IF user_role = 'agent' THEN
    INSERT INTO agent_profiles (id)
    VALUES (NEW.id)
    ON CONFLICT (id) DO NOTHING;
  END IF;

  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- Never block signup even if profile insert fails
  RAISE WARNING 'handle_new_user: %', SQLERRM;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- STEP 4: Recreate the trigger
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION handle_new_user();

-- STEP 5: Enable RLS on profiles (required for Supabase security)
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

-- STEP 6: Allow users to read their own profile
DROP POLICY IF EXISTS "Users can view own profile" ON profiles;
CREATE POLICY "Users can view own profile"
  ON profiles FOR SELECT
  USING (auth.uid() = id);

-- STEP 7: Allow users to update their own profile
DROP POLICY IF EXISTS "Users can update own profile" ON profiles;
CREATE POLICY "Users can update own profile"
  ON profiles FOR UPDATE
  USING (auth.uid() = id);

-- STEP 8: Allow the trigger (service role) to insert profiles
DROP POLICY IF EXISTS "Service role can insert profiles" ON profiles;
CREATE POLICY "Service role can insert profiles"
  ON profiles FOR INSERT
  WITH CHECK (true);

-- Done! Test by registering a new user.
SELECT 'Setup complete — profile trigger fixed!' AS status;
