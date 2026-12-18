// ============================================================
// CLEANORA — Auth Guard (Supabase)
// Enforces login + role-based access for protected pages
// Include BEFORE page-specific scripts on protected pages
// ============================================================

(function () {
  'use strict';

  // Which role is allowed on this page?
  // Set via: <meta name="hkp-required-role" content="customer"> (or "agent" or "admin")
  const metaRole = document.querySelector('meta[name="hkp-required-role"]');
  const REQUIRED_ROLE = metaRole ? metaRole.getAttribute('content') : 'customer';

  // Determine redirect paths based on current page depth
  const isSubdir = window.location.pathname.includes('/customer/')
    || window.location.pathname.includes('/agent/')
    || window.location.pathname.includes('/admin/');
  const AUTH_URL = isSubdir ? '../auth.html' : 'auth.html';

  function dashboardForRole(role) {
    if (role === 'admin') return isSubdir ? '../admin/dashboard.html' : 'admin/dashboard.html';
    if (role === 'agent') return isSubdir ? '../agent/dashboard.html' : 'agent/dashboard.html';
    return isSubdir ? '../customer/dashboard.html' : 'customer/dashboard.html';
  }

  async function enforceAuth() {
    if (!window.db) {
      // Supabase not loaded yet — wait briefly
      setTimeout(enforceAuth, 200);
      return;
    }

    try {
      const { data: { session } } = await window.db.auth.getSession();

      if (!session?.user) {
        // Not logged in — save return URL and redirect to auth
        sessionStorage.setItem('hkp_after_auth', window.location.pathname + window.location.search);
        window.location.replace(AUTH_URL);
        return;
      }

      const userId = session.user.id;

      // Get role & status from profiles table (select('*') safely supports pre/post migration columns)
      const { data: profile, error: profError } = await window.db
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .single();

      if (profError || !profile) {
        window.location.replace(AUTH_URL);
        return;
      }

      if (profile.account_status === 'inactive') {
        await window.db.auth.signOut().catch(() => {});
        sessionStorage.setItem('hkp_auth_notice', 'Your account has been deactivated by Cleanora Administration.');
        sessionStorage.setItem('hkp_auth_notice_type', 'error');
        window.location.replace(AUTH_URL);
        return;
      }

      const userRole = profile.role || 'customer';

      const resolvedName = (window.HKP?.resolveDisplayName
        ? window.HKP.resolveDisplayName(profile, session.user)
        : (String(profile?.full_name || session.user.user_metadata?.full_name || session.user.email?.split('@')[0] || 'User').trim()));

      // If user's role doesn't match required role, redirect to their correct dashboard
      if (userRole !== REQUIRED_ROLE) {
        console.warn(`[AuthGuard] Role mismatch: required=${REQUIRED_ROLE}, actual=${userRole}. Redirecting.`);
        window.location.replace(dashboardForRole(userRole));
        return;
      }

      // Role OK — store user data in HKP cache
      const hkpUser = {
        uid: userId,
        id: userId,
        email: profile?.email || session.user.email,
        name: resolvedName,
        full_name: resolvedName,
        phone: profile?.phone || '',
        role: userRole,
        profile_image: profile?.profile_image || ''
      };
      window.HKP?.setUser(hkpUser);

      // Dispatch custom event for page scripts to use
      window.dispatchEvent(new CustomEvent('hkp:auth-ready', { detail: { user: hkpUser, session } }));

    } catch (err) {
      console.error('[AuthGuard] Error:', err);
      window.location.replace(AUTH_URL);
    }
  }

  // Run when Supabase client is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', enforceAuth);
  } else {
    // DOMContentLoaded already fired — run immediately (supabase-client.js uses sync init)
    enforceAuth();
  }
})();
