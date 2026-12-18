// ============================================================
// CLEANORA — Authentication (Supabase)
// Handles Login, Registration, and auth UI toggle
// ============================================================

// ── Magic Link / OTP Callback Handler ──────────────────────────────────────
// When a user clicks the magic link in their email, Supabase redirects back
// to this page with #access_token=... in the URL hash. We detect this and
// auto-login without any extra user action.
(function handleMagicLinkCallback() {
  const hash = window.location.hash;
  if (!hash.includes('access_token') && !hash.includes('type=magiclink') && !hash.includes('type=recovery') && !hash.includes('type=signup')) return;

  // Wait for Supabase client to be ready then grab the session
  function tryGetSession(attempts) {
    if (attempts <= 0) return;
    if (!window.db) { setTimeout(() => tryGetSession(attempts - 1), 200); return; }

    window.db.auth.getSession().then(({ data }) => {
      const session = data?.session;
      if (!session) { setTimeout(() => tryGetSession(attempts - 1), 300); return; }

      const user = session.user;
      // Clean the token hash from URL so it doesn't linger
      history.replaceState(null, '', window.location.pathname + window.location.search);

      // Fetch profile for role-based redirect
      window.db.from('profiles').select('role, full_name, phone').eq('id', user.id).single()
        .then(({ data: profile }) => {
          const role = profile?.role || 'customer';
          const hkpUser = {
            uid: user.id, id: user.id,
            email: user.email,
            name: profile?.full_name || user.email.split('@')[0],
            phone: profile?.phone || '',
            role, status: 'active', profileImage: ''
          };
          window.HKP?.setUser?.(hkpUser);
          sessionStorage.setItem('hkp_auth_notice', '✅ Logged in via magic link! Welcome back.');
          const dest = role === 'agent' ? 'agent/dashboard.html' : role === 'admin' ? 'admin/dashboard.html' : 'customer/dashboard.html';
          window.location.href = dest;
        });
    });
  }
  tryGetSession(15);
})();

document.addEventListener('DOMContentLoaded', () => {
  // ── Error classifier (handles 429 rate limit) ───────────
  const classifyAuthError = (error) => {
    const status = error?.status || error?.statusCode || 0;
    const msg    = (error?.message || '').toLowerCase();
    const code   = (error?.code   || '').toLowerCase();

    // 429 — rate limited / too many requests
    if (status === 429 || msg.includes('429') || msg.includes('rate limit') ||
        msg.includes('too many requests') || msg.includes('over_email_send_rate_limit') ||
        code.includes('rate') || code.includes('over_email')) {
      return {
        message: '⚠️ Too many sign-up requests. Supabase has temporarily blocked new registrations from this device. Please wait 60 seconds and try again — or disable email confirmations in your Supabase Dashboard.',
        type: 'warning',
        cooldown: 60
      };
    }
    if (msg.includes('invalid login credentials') || msg.includes('invalid_credentials') || msg.includes('invalid credentials')) {
      return { message: 'Incorrect email or password. Please try again.', type: 'error', cooldown: 0 };
    }
    if (msg.includes('email not confirmed') || msg.includes('email_not_confirmed')) {
      return { message: '📧 Your email address has not been confirmed yet.', type: 'info', cooldown: 0, emailNotConfirmed: true };
    }
    if (msg.includes('already registered') || msg.includes('already exists') || msg.includes('user already')) {
      return { message: 'An account with this email already exists. Please log in instead.', type: 'info', cooldown: 0, switchToLogin: true };
    }
    if (msg.includes('weak password') || msg.includes('password should')) {
      return { message: 'Password is too weak — please use at least 6 characters.', type: 'error', cooldown: 0 };
    }
    if (msg.includes('invalid email') || msg.includes('email_address_invalid') || msg.includes('is invalid')) {
      return {
        message: 'Supabase rejected this email. Please disable "Confirm email" in Supabase Dashboard → Authentication → Providers → Email.',
        type: 'error',
        cooldown: 0,
        emailInvalid: true
      };
    }
    if (msg.includes('network') || msg.includes('fetch')) {
      return { message: 'Network error. Please check your internet connection and try again.', type: 'error', cooldown: 0 };
    }
    return {
      message: error?.message && error.message.length < 200 ? error.message : 'Something went wrong. Please try again.',
      type: 'error', cooldown: 0
    };
  };

  // Start a visible countdown on a button after rate-limiting
  const startCooldown = (button, originalLabel, seconds) => {
    let remaining = seconds;
    button.disabled = true;
    const tick = () => {
      button.textContent = `Please wait ${remaining}s…`;
      if (remaining <= 0) { button.disabled = false; button.textContent = originalLabel; return; }
      remaining--;
      setTimeout(tick, 1000);
    };
    tick();
  };

  const showAuthError = (error, submitButton, submitLabel) => {
    const info = classifyAuthError(error);
    const toast = window.HKP?.showToast;
    toast ? toast(info.message, info.type) : alert(info.message);
    console.error('[Cleanora Auth] Error:', error);
    if (info.cooldown > 0 && submitButton) {
      startCooldown(submitButton, submitLabel || 'Submit', info.cooldown);
    } else if (submitButton) {
      submitButton.disabled = false;
      submitButton.textContent = submitLabel || 'Submit';
    }
    return info;
  };

  const pageForRole = (role) =>
    role === 'agent'
      ? 'agent/dashboard.html'
      : role === 'admin'
        ? 'admin/dashboard.html'
        : 'customer/dashboard.html';

  const bookingAuthNotice = () => {
    const hasPendingBooking =
      sessionStorage.getItem('hkp_pending_booking') ||
      sessionStorage.getItem('hkp_pending_post_event') ||
      sessionStorage.getItem('hkp_pending_home_shifting');
    return hasPendingBooking
      ? 'Login successful! You can now continue with your booking.'
      : 'Login successful. You are now signed in.';
  };

  const redirectAfterAuth = (role) => {
    const returnUrl = sessionStorage.getItem('hkp_after_auth');
    sessionStorage.removeItem('hkp_after_auth');
    if (returnUrl && returnUrl.trim() && !returnUrl.includes('dashboard.html')) {
      window.location.href = returnUrl;
      return;
    }
    window.location.href = pageForRole(role);
  };

  // ── Panel toggle logic (kept from original) ──────────────
  const signUpButton = document.getElementById('signUp');
  const signInButton = document.getElementById('signIn');
  const container = document.getElementById('container') || document.querySelector('.auth-container');

  const mobileTabSignIn = document.getElementById('mobileTabSignIn');
  const mobileTabSignUp = document.getElementById('mobileTabSignUp');
  const loginTab = document.getElementById('loginTab');
  const registerTab = document.getElementById('registerTab');
  const loginPanel = document.querySelector('.sign-in-container');
  const registerPanel = document.querySelector('.sign-up-container');

  const setAuthMode = (mode) => {
    const registering = mode === 'register';
    loginPanel?.classList.toggle('active', !registering);
    registerPanel?.classList.toggle('active', registering);
    if (loginPanel) loginPanel.hidden = registering;
    if (registerPanel) registerPanel.hidden = !registering;
    loginTab?.classList.toggle('active', !registering);
    registerTab?.classList.toggle('active', registering);
    loginTab?.setAttribute('aria-selected', String(!registering));
    registerTab?.setAttribute('aria-selected', String(registering));
    if (container) container.classList.toggle('right-panel-active', registering);
  };

  const urlParams = new URLSearchParams(window.location.search);
  const isRegisterPage = document.body.dataset.page === 'register' || urlParams.get('mode') === 'register';

  if (container && isRegisterPage) {
    setAuthMode('register');
    mobileTabSignUp?.classList.add('active');
    mobileTabSignIn?.classList.remove('active');
  }

  loginTab?.addEventListener('click', () => setAuthMode('login'));
  registerTab?.addEventListener('click', () => setAuthMode('register'));
  document.querySelectorAll('[data-auth-mode]').forEach((button) => {
    button.addEventListener('click', () => setAuthMode(button.dataset.authMode));
  });

  if (signUpButton && container) {
    signUpButton.addEventListener('click', () => {
      setAuthMode('register');
      mobileTabSignUp?.classList.add('active');
      mobileTabSignIn?.classList.remove('active');
    });
  }
  if (signInButton && container) {
    signInButton.addEventListener('click', () => {
      setAuthMode('login');
      mobileTabSignIn?.classList.add('active');
      mobileTabSignUp?.classList.remove('active');
    });
  }
  if (mobileTabSignIn && container) {
    mobileTabSignIn.addEventListener('click', () => {
      setAuthMode('login');
      mobileTabSignIn.classList.add('active');
      mobileTabSignUp?.classList.remove('active');
    });
  }
  if (mobileTabSignUp && container) {
    mobileTabSignUp.addEventListener('click', () => {
      setAuthMode('register');
      mobileTabSignUp.classList.add('active');
      mobileTabSignIn?.classList.remove('active');
    });
  }

  // ── LOGIN FORM ────────────────────────────────────────────
  const loginForm = document.getElementById('auth-form') || document.getElementById('login-form');
  if (loginForm) {
    const redirectNotice = sessionStorage.getItem('hkp_auth_notice');
    const redirectNoticeType = sessionStorage.getItem('hkp_auth_notice_type') || 'info';
    if (redirectNotice) {
      sessionStorage.removeItem('hkp_auth_notice');
      sessionStorage.removeItem('hkp_auth_notice_type');
      const box = document.createElement('div');
      box.className = 'auth-error-box';
      const isErr = redirectNoticeType === 'error';
      box.style.cssText = `background:${isErr ? '#fef2f2' : '#e6f6f5'};border:1px solid ${isErr ? '#fecaca' : '#a5e4df'};color:${isErr ? '#b91c1c' : '#087F74'};border-radius:10px;padding:10px 14px;font-size:13px;margin-bottom:12px;line-height:1.45;`;
      box.textContent = redirectNotice;
      loginForm.insertBefore(box, loginForm.firstChild);
    }
    let loginInProgress = false;
    loginForm.addEventListener('submit', async function (event) {
      event.preventDefault();
      if (loginInProgress) return;

      const email = loginForm.elements['email'].value.trim();
      const password = loginForm.elements['password'].value;
      const roleField = loginForm.elements['role'];
      let role = roleField ? roleField.value : 'customer';

      if (!email || !password) {
        window.HKP?.showToast
          ? window.HKP.showToast('Please enter email and password.', 'error')
          : alert('Please enter email and password.');
        return;
      }

      if (!window.db) {
        window.HKP?.showToast
          ? window.HKP.showToast('Authentication service is not configured. Please check the setup.', 'error')
          : alert('Authentication service is not configured.');
        return;
      }

      loginInProgress = true;
      const submitButton = loginForm.querySelector('[type="submit"]');
      const submitLabel = submitButton?.textContent;
      if (submitButton) { submitButton.disabled = true; submitButton.textContent = 'Signing in...'; }

      try {
        localStorage.removeItem('hkp_user');
        const { data, error } = await window.db.auth.signInWithPassword({ email, password });
        if (error) throw error;
        if (!data.user) throw new Error('Login failed — no user returned.');

        // Fetch trusted role & activation status from database (never trust login dropdown role)
        const { data: profile, error: profErr } = await window.db
          .from('profiles')
          .select('*')
          .eq('id', data.user.id)
          .single();

        if (profErr || !profile) {
          await window.db.auth.signOut().catch(() => {});
          throw new Error('Could not verify your account role from the database.');
        }

        if (profile.account_status === 'inactive') {
          await window.db.auth.signOut().catch(() => {});
          throw new Error('Your account has been deactivated by Cleanora Administration.');
        }

        const userRole = profile.role || 'customer';
        const resolvedName = (window.HKP?.resolveDisplayName
          ? window.HKP.resolveDisplayName(profile, data.user)
          : (String(profile?.full_name || data.user.user_metadata?.full_name || email.split('@')[0] || 'User').trim()));
        const hkpUser = {
          uid: data.user.id,
          id: data.user.id,
          email: data.user.email,
          name: resolvedName,
          full_name: resolvedName,
          phone: profile?.phone || '',
          profileImage: profile?.profile_image || '',
          role: userRole,
          status: profile.account_status || 'active'
        };

        window.HKP?.setUser(hkpUser);
        sessionStorage.setItem('hkp_auth_notice', bookingAuthNotice());
        redirectAfterAuth(userRole);
      } catch (error) {
        const info = classifyAuthError(error);

        // ── Special handling: Email not confirmed ────────────────────────
        if (info.emailNotConfirmed) {
          if (submitButton) { submitButton.disabled = false; submitButton.textContent = submitLabel; }
          loginInProgress = false;

          // Remove any existing magic-link panel
          document.getElementById('cleanora-magic-link-panel')?.remove();

          const panel = document.createElement('div');
          panel.id = 'cleanora-magic-link-panel';
          panel.style.cssText = 'background:#fffbeb;border:1px solid #fcd34d;border-radius:12px;padding:16px 18px;margin-top:14px;color:#92400e;font-size:0.9rem;line-height:1.6;';
          panel.innerHTML = `
            <strong>📧 Email not confirmed</strong><br>
            Your account exists but your email <strong>${email}</strong> hasn't been verified yet.<br><br>
            <strong>Option 1 — Send Magic Link</strong> (instant login, no password needed):<br>
            <button id="cleanora-send-magic-link" style="margin-top:8px;background:#10b981;color:#fff;border:none;border-radius:8px;padding:9px 18px;font-size:0.88rem;cursor:pointer;font-weight:600;">✉️ Send Magic Link to ${email}</button>
            <span id="cleanora-magic-status" style="display:none;margin-left:10px;font-size:0.85rem;"></span><br><br>
            <strong>Option 2 — Confirm via Supabase Dashboard</strong>:<br>
            <a href="https://supabase.com/dashboard/project/tfwlcpojlaqoguagyefg/auth/users" target="_blank" rel="noopener" style="color:#2563eb;text-decoration:underline;">Open Auth Users → find your email → click ⋮ → Confirm</a>
          `;
          loginForm.appendChild(panel);

          document.getElementById('cleanora-send-magic-link')?.addEventListener('click', async function () {
            const btn = this;
            const statusEl = document.getElementById('cleanora-magic-status');
            btn.disabled = true;
            btn.textContent = 'Sending…';
            if (statusEl) { statusEl.style.display = 'inline'; statusEl.textContent = ''; }
            try {
              const { error: otpErr } = await window.db.auth.signInWithOtp({
                email,
                options: { shouldCreateUser: false }
              });
              if (otpErr) throw otpErr;
              btn.textContent = '✅ Magic link sent!';
              btn.style.background = '#6b7280';
              if (statusEl) statusEl.textContent = 'Check your inbox and click the link to log in.';
            } catch (otpErr) {
              btn.disabled = false;
              btn.textContent = '✉️ Retry';
              if (statusEl) { statusEl.textContent = '❌ ' + (otpErr.message || 'Failed to send. Try again.'); }
            }
          });
          return;
        }

        // ── All other errors ─────────────────────────────────────────────
        showAuthError(error);
      } finally {
        loginInProgress = false;
        if (submitButton) { submitButton.disabled = false; submitButton.textContent = submitLabel; }
      }
    });
  }

  // ── REGISTRATION FORM ─────────────────────────────────────
  const registerForm = document.getElementById('register-form');
  if (registerForm) {
    const regRoleSelect = registerForm.elements['role'];
    const inviteGroup = document.getElementById('admin-invite-group');
    const inviteInput = document.getElementById('register-invite-code');
    if (regRoleSelect && inviteGroup) {
      regRoleSelect.addEventListener('change', () => {
        const isAdminRole = regRoleSelect.value === 'admin';
        inviteGroup.style.display = isAdminRole ? 'block' : 'none';
        if (inviteInput) inviteInput.required = isAdminRole;
      });
    }

    let registerInProgress = false;
    registerForm.addEventListener('submit', async function (event) {
      event.preventDefault();
      if (registerInProgress) return;

      const fullName = registerForm.elements['fullName']?.value.trim();
      const email = registerForm.elements['email']?.value.trim();
      const phone = registerForm.elements['phone']?.value.trim() || '';
      const password = registerForm.elements['password']?.value;
      const role = registerForm.elements['role']?.value || 'customer';
      const adminInviteCode = registerForm.elements['adminInviteCode']?.value.trim() || '';

      if (!fullName || !email || !password || !phone) {
        const msg = !phone ? 'Please enter your mobile number.' : 'Please complete all required fields.';
        window.HKP?.showToast ? window.HKP.showToast(msg, 'error') : alert(msg);
        return;
      }
      if (role === 'admin' && !adminInviteCode) {
        const msg = 'Admin registration is restricted. Please enter a valid Admin Invitation Code.';
        window.HKP?.showToast ? window.HKP.showToast(msg, 'error') : alert(msg);
        return;
      }
      if (password.length < 6) {
        window.HKP?.showToast
          ? window.HKP.showToast('Password must be at least 6 characters.', 'error')
          : alert('Password must be at least 6 characters.');
        return;
      }
      if (!window.db) {
        window.HKP?.showToast
          ? window.HKP.showToast('Authentication service is not configured.', 'error')
          : alert('Authentication service is not configured.');
        return;
      }

      registerInProgress = true;
      const submitButton = registerForm.querySelector('[type="submit"]');
      const submitLabel = submitButton?.textContent;
      if (submitButton) { submitButton.disabled = true; submitButton.textContent = 'Creating account...'; }

      try {
        // Sign up — DB trigger handle_new_user validates invite code for admin or creates customer/agent
        const { data, error } = await window.db.auth.signUp({
          email,
          password,
          options: {
            data: {
              full_name: fullName,
              phone,
              role: role,
              ...(role === 'admin' ? { admin_invite_code: adminInviteCode } : {})
            }
          }
        });

        if (error) throw error;
        if (!data.user) throw new Error('Registration failed — no user returned.');

        // Never trust client-submitted role: only fallback-insert customer/agent; read true role from DB
        const clientFallbackRole = role === 'agent' ? 'agent' : 'customer';

        // ── Upsert profile row & agent_profiles row (never elevates to admin from client JS) ──
        try {
          if (role !== 'admin') {
            await window.db.from('profiles').upsert([
              { id: data.user.id, full_name: fullName, email, phone, role: clientFallbackRole }
            ], { onConflict: 'id', ignoreDuplicates: true });
            if (clientFallbackRole === 'agent') {
              await window.db.from('agent_profiles').insert([{ id: data.user.id }]).catch(() => {});
            }
          }
        } catch (profileErr) {
          console.warn('[Cleanora] Profile upsert skipped:', profileErr.message);
        }

        // Verify authoritative DB role if session exists
        let verifiedRole = clientFallbackRole;
        if (data.session) {
          const { data: verifiedProfile } = await window.db
            .from('profiles')
            .select('role')
            .eq('id', data.user.id)
            .maybeSingle();
          if (verifiedProfile?.role) {
            verifiedRole = verifiedProfile.role;
          }
          if (role === 'admin' && verifiedRole !== 'admin') {
            await window.db.auth.signOut().catch(() => {});
            throw new Error('Unauthorized: Public Admin registration is not permitted without a valid database invitation.');
          }
        }

        const safeRole = verifiedRole;

        // ── If signup returned a session, auto-confirmed → redirect immediately ──
        if (data.session) {
          const hkpUser = {
            uid: data.user.id, id: data.user.id,
            name: fullName, email, phone,
            role: safeRole, status: 'active', profileImage: ''
          };
          window.HKP?.setUser(hkpUser);
          sessionStorage.setItem('hkp_auth_notice', '🎉 Account created! Welcome to Cleanora.');
          sessionStorage.setItem('hkp_auth_notice_type', 'success');
          redirectAfterAuth(safeRole);
          return;
        }

        // ── No session from signUp — try immediate sign-in (works when email confirm is OFF) ──
        if (submitButton) submitButton.textContent = 'Logging you in…';
        const { data: signInData, error: signInError } = await window.db.auth.signInWithPassword({ email, password });

        if (!signInError && signInData?.session) {
          // Fetch profile in case the DB trigger just ran
          const { data: profile } = await window.db
            .from('profiles')
            .select('role, full_name, phone, profile_image')
            .eq('id', signInData.user.id)
            .single();

          const finalRole = profile?.role || safeRole;
          const hkpUser = {
            uid: signInData.user.id, id: signInData.user.id,
            name: profile?.full_name || fullName,
            email: signInData.user.email,
            phone: profile?.phone || phone,
            profileImage: profile?.profile_image || '',
            role: finalRole, status: 'active'
          };
          window.HKP?.setUser(hkpUser);
          sessionStorage.setItem('hkp_auth_notice', '🎉 Account created! Welcome to Cleanora.');
          sessionStorage.setItem('hkp_auth_notice_type', 'success');
          redirectAfterAuth(finalRole);
          return;
        }

        // ── Email confirmation required — show helpful banner ────────────
        registerForm.querySelector('.auth-error-box')?.remove();
        const banner = document.createElement('div');
        banner.style.cssText = 'background:#f0fdf4;border:1px solid #86efac;border-radius:10px;padding:14px 16px;margin-top:14px;color:#15803d;font-size:0.9rem;line-height:1.6;';
        banner.innerHTML = `
          ✅ <strong>Account created!</strong><br>
          A confirmation email has been sent to <strong>${email}</strong>.<br>
          Click the link in the email to verify, then log in here.<br><br>
          <em style="font-size:0.82rem;color:#6b7280;">
            💡 To skip email verification entirely, go to
            <a href="https://supabase.com/dashboard/project/tfwlcpojlaqoguagyefg/auth/providers"
               target="_blank" rel="noopener" style="color:#2563eb;">
               Supabase → Auth → Providers → Email → turn OFF "Confirm email"
            </a>
          </em>
        `;
        registerForm.appendChild(banner);
        if (submitButton) { submitButton.disabled = false; submitButton.textContent = submitLabel; }
        registerInProgress = false;
        setTimeout(() => setAuthMode('login'), 7000);
        return;

      } catch (error) {
        const info = classifyAuthError(error);
        console.error('[Cleanora Auth] Signup error:', error);

        // Switch to login tab for duplicate account
        if (info.switchToLogin) {
          const loginEmail = document.querySelector('#auth-form [name="email"]');
          if (loginEmail) loginEmail.value = email;
          setAuthMode('login');
          window.HKP?.showToast?.(info.message, 'info');
          if (submitButton) { submitButton.disabled = false; submitButton.textContent = submitLabel; }
          registerInProgress = false;
          return;
        }

        // ── Supabase rejected email as invalid (email confirm misconfiguration) ──
        if (info.emailInvalid) {
          registerForm.querySelector('.auth-error-box')?.remove();
          const errBox = document.createElement('div');
          errBox.className = 'auth-error-box';
          errBox.style.cssText = 'color:#92400e;font-size:0.87rem;background:#fffbeb;border:1px solid #fcd34d;border-radius:10px;padding:14px 16px;margin-top:12px;line-height:1.8;';
          errBox.innerHTML = `
            ⚠️ <strong>Supabase blocked this signup.</strong><br>
            The error "Email address is invalid" usually means
            <strong>email confirmation is required</strong> but not properly set up.<br><br>
            <strong>Fix (30 seconds):</strong><br>
            1. Open
            <a href="https://supabase.com/dashboard/project/tfwlcpojlaqoguagyefg/auth/providers"
               target="_blank" rel="noopener" style="color:#2563eb;text-decoration:underline;">
               Supabase → Authentication → Providers → Email
            </a><br>
            2. Turn <strong>OFF</strong> "Confirm email"<br>
            3. Click <strong>Save</strong><br>
            4. Come back and sign up again.
          `;
          registerForm.appendChild(errBox);
          if (submitButton) { submitButton.disabled = false; submitButton.textContent = submitLabel; }
          registerInProgress = false;
          return;
        }

        // All other errors — show inline + toast
        window.HKP?.showToast?.(info.message, info.type);

        registerForm.querySelector('.auth-error-box')?.remove();
        const errBox = document.createElement('div');
        errBox.className = 'auth-error-box';
        errBox.style.cssText = 'color:#c2410c;font-size:0.86rem;background:#fff7ed;border:1px solid #fed7aa;border-radius:8px;padding:10px 14px;margin-top:10px;line-height:1.5;';
        errBox.textContent = info.message;
        registerForm.appendChild(errBox);

        // Apply cooldown on 429
        if (info.cooldown > 0 && submitButton) {
          startCooldown(submitButton, submitLabel, info.cooldown);
        } else if (submitButton) {
          submitButton.disabled = false;
          submitButton.textContent = submitLabel;
        }
        registerInProgress = false;
        return;
      }

      registerInProgress = false;
    });
  }

  // ── Password Visibility Toggle (Login & Registration) ───────────
  document.querySelectorAll('[data-toggle-password]').forEach((toggleBtn) => {
    toggleBtn.addEventListener('click', () => {
      const targetId = toggleBtn.getAttribute('data-toggle-password');
      const input = targetId ? document.getElementById(targetId) : null;
      if (!input) return;

      const isHidden = input.type === 'password';
      input.type = isHidden ? 'text' : 'password';
      toggleBtn.setAttribute('aria-pressed', isHidden ? 'true' : 'false');
      toggleBtn.setAttribute('aria-label', isHidden ? 'Hide password' : 'Show password');

      const icon = toggleBtn.querySelector('i');
      if (icon) {
        icon.classList.toggle('fa-eye', !isHidden);
        icon.classList.toggle('fa-eye-slash', isHidden);
      }
    });
  });
});
