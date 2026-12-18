// ============================================================
// CLEANORA — Supabase Client Configuration
// ============================================================
//
// ⚠️  HOW TO SET YOUR SUPABASE CREDENTIALS:
//
//   1. Go to https://supabase.com and log in
//   2. Open your project → Project Settings → API
//   3. Copy the "Project URL"  (looks like: https://xxxxxxxxxxxx.supabase.co)
//   4. Copy the "anon / public" key  (a long JWT starting with eyJ...)
//      ❌ Do NOT copy the service_role key — it must never be in frontend code.
//   5. Paste both values below and save this file.
//
// ============================================================

window.SUPABASE_CONFIG = {
  // ✅ Supabase Project URL
  url: 'https://tfwlcpojlaqoguagyefg.supabase.co',

  // ✅ Supabase Publishable / Anon Key
  anonKey: 'sb_publishable_IZJ8RXNIwaRJGng9vEXx1g_gdmMizRh'
};

// ── Validate config before initializing ────────────────────
(function validateAndInit() {
  const { url, anonKey } = window.SUPABASE_CONFIG;

  const isPlaceholder = (v) =>
    !v ||
    v.includes('PASTE_YOUR') ||
    v === 'undefined' ||
    v === 'null';

  if (isPlaceholder(url) || isPlaceholder(anonKey)) {
    console.error(
      '[Cleanora] ❌ Supabase is NOT configured.\n' +
      'Open frontend/js/supabase-client.js and paste your Project URL and anon key.\n' +
      'Find them at: Supabase Dashboard → Project Settings → API'
    );
    window.db = null;
    window.SUPABASE_READY = false;

    // Show a visible on-page warning banner so the error is impossible to miss
    document.addEventListener('DOMContentLoaded', function () {
      const banner = document.createElement('div');
      banner.id = 'supabase-config-error-banner';
      banner.style.cssText = [
        'position:fixed', 'top:0', 'left:0', 'right:0', 'z-index:99999',
        'background:#7f1d1d', 'color:#fecaca',
        'font-family:monospace', 'font-size:13px',
        'padding:12px 20px', 'line-height:1.55',
        'box-shadow:0 2px 8px rgba(0,0,0,0.4)'
      ].join(';');
      banner.innerHTML =
        '<strong>⚠ Supabase Not Configured</strong><br>' +
        'Open <code>frontend/js/supabase-client.js</code> and paste your ' +
        '<strong>Project URL</strong> and <strong>anon key</strong> ' +
        '(found in Supabase Dashboard → Project Settings → API).<br>' +
        'Authentication will not work until this is done.';
      document.body.prepend(banner);
    });
    return;
  }

  // ── Validate anon key: accept legacy JWT (eyJ...) OR new publishable key (sb_publishable_...) ──
  const isValidKey = anonKey.startsWith('eyJ') || anonKey.startsWith('sb_publishable_') || anonKey.startsWith('sb_');
  if (!isValidKey) {
    console.error(
      '[Cleanora] ❌ The configured anonKey does not look like a valid Supabase key.\n' +
      'A valid key starts with "eyJ" (JWT) or "sb_publishable_" (new format).\n' +
      'Check Supabase Dashboard → Settings → API → anon / public key.'
    );
    window.db = null;
    window.SUPABASE_READY = false;
    document.addEventListener('DOMContentLoaded', function () {
      const banner = document.createElement('div');
      banner.id = 'supabase-config-error-banner';
      banner.style.cssText = [
        'position:fixed', 'top:0', 'left:0', 'right:0', 'z-index:99999',
        'background:#7f1d1d', 'color:#fecaca',
        'font-family:monospace', 'font-size:13px',
        'padding:12px 20px', 'line-height:1.55',
        'box-shadow:0 2px 8px rgba(0,0,0,0.4)'
      ].join(';');
      banner.innerHTML =
        '<strong>⚠ Invalid Supabase Key</strong><br>' +
        'The key in <code>supabase-client.js</code> is not recognized. ' +
        'Copy it from Supabase Dashboard → Project Settings → API → <strong>anon / public</strong> key.';
      document.body.prepend(banner);
    });
    return;
  }

  // ── Resilient fetch wrapper (handles transient network/Cloudflare errors & local dev proxy fallback) ──
  const isLocalDev = typeof window !== 'undefined' && (
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1'
  );
  let preferLocalProxy = false;

  async function resilientSupabaseFetch(input, init) {
    const rawUrl = typeof input === 'string' ? input : (input && input.url ? input.url : '');
    const canProxy = isLocalDev && rawUrl.startsWith(url);
    const toProxyUrl = (u) => `${window.location.origin}/supabase-proxy${u.slice(url.length)}`;

    const doFetch = (targetUrl, reqObj) => {
      if (typeof input === 'string' || !input) {
        return window.fetch(targetUrl, init);
      }
      return window.fetch(new Request(targetUrl, reqObj || input), init);
    };

    if (canProxy && preferLocalProxy) {
      return doFetch(toProxyUrl(rawUrl));
    }

    const fallbackClone = (canProxy && typeof input !== 'string' && input) ? input.clone() : null;

    try {
      const response = await doFetch(rawUrl);
      // Retry via local proxy if Cloudflare returns a transient 52x error on direct host
      if (canProxy && response.status >= 520 && response.status <= 529) {
        const proxyResp = await doFetch(toProxyUrl(rawUrl), fallbackClone);
        if (proxyResp.status < 520 || proxyResp.status > 529) {
          preferLocalProxy = true;
        }
        return proxyResp;
      }
      return response;
    } catch (directErr) {
      if (canProxy) {
        try {
          const proxyResp = await doFetch(toProxyUrl(rawUrl), fallbackClone);
          preferLocalProxy = true;
          return proxyResp;
        } catch (proxyErr) {
          throw directErr;
        }
      }
      throw directErr;
    }
  }

  // ── Initialize the Supabase client ─────────────────────────
  function createClient() {
    const factory =
      (window.supabase && window.supabase.createClient) ||
      (window.supabaseJs && window.supabaseJs.createClient);
    if (factory) {
      window.db = factory(url, anonKey, {
        global: { fetch: resilientSupabaseFetch }
      });
      window.SUPABASE_READY = true;
      console.log('[Cleanora] ✅ Supabase connected →', url);
    } else {
      console.error('[Cleanora] ❌ Supabase CDN script failed to load. Check your internet connection and script tag order.');
      window.db = null;
      window.SUPABASE_READY = false;
    }
  }

  // If CDN already loaded (script before this file), create immediately
  if ((window.supabase && window.supabase.createClient) || (window.supabaseJs && window.supabaseJs.createClient)) {
    createClient();
  } else {
    // CDN script is still loading — wait for DOMContentLoaded
    document.addEventListener('DOMContentLoaded', createClient);
  }
})();

