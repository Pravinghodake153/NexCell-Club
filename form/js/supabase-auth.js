// ══════════════════════════════════════════════════════════════
// NEXCELL PARTICIPANT AUTH (Supabase OAuth: Google & GitHub Only)
// Zero emojis — crisp official SVG icons & Neo-Brutalist cards
// ══════════════════════════════════════════════════════════════

(function () {
  'use strict';

  let authConfig = null;
  let sbClient = null;
  let currentSession = null;
  let currentUser = null;
  let initPromise = null;

  const OAUTH_SVGS = {
    google:
      '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">' +
      '<path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"/>' +
      '<path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"/>' +
      '<path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"/>' +
      '<path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"/>' +
      '</svg>',
    github:
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' +
      '<path d="M12 .5C5.65.5.5 5.65.5 12A11.5 11.5 0 0 0 8.36 22.1c.58.11.79-.25.79-.56v-2.16c-3.18.69-3.85-1.35-3.85-1.35-.52-1.31-1.27-1.66-1.27-1.66-1.04-.71.08-.69.08-.69 1.15.08 1.76 1.19 1.76 1.19 1.02 1.75 2.68 1.24 3.34.95.1-.74.4-1.24.72-1.52-2.54-.29-5.21-1.27-5.21-5.65 0-1.25.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.04 0 0 .96-.31 3.14 1.18a10.84 10.84 0 0 1 5.72 0c2.18-1.49 3.14-1.18 3.14-1.18.62 1.58.23 2.75.11 3.04.73.8 1.18 1.83 1.18 3.08 0 4.39-2.67 5.36-5.22 5.65.41.35.77 1.03.77 2.08v3.08c0 .31.21.68.8.56A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z"/>' +
      '</svg>',
    shield:
      '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true">' +
      '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>' +
      '<polyline points="9 12 11 14 15 10"/>' +
      '</svg>'
  };

  function escapeText(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function normalizeUser(rawUser) {
    if (!rawUser) return null;
    const appMeta = rawUser.app_metadata || {};
    const userMeta = rawUser.user_metadata || {};
    let provider = String(appMeta.provider || '').toLowerCase();
    if (!provider && Array.isArray(rawUser.identities) && rawUser.identities.length) {
      provider = String(rawUser.identities[0].provider || '').toLowerCase();
    }
    if (provider !== 'google' && provider !== 'github') return null;
    return {
      id: rawUser.id,
      email: rawUser.email || userMeta.email || '',
      name: userMeta.full_name || userMeta.name || userMeta.user_name || '',
      avatar_url: userMeta.avatar_url || userMeta.picture || '',
      provider
    };
  }

  let syncedPortalToken = '';

  async function syncPortalCookie(session) {
    const token = session?.access_token;
    if (!token || token === syncedPortalToken) return;
    syncedPortalToken = token;
    try {
      const provider = normalizeUser(session.user)?.provider || 'google';
      const cbRes = await fetch('/api/auth/oauth-callback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ provider, access_token: token })
      });
      if (cbRes && cbRes.ok) {
        const cbData = await cbRes.json().catch(() => null);
        if (cbData?.session_token) {
          document.cookie = `nx_session=${encodeURIComponent(cbData.session_token)}; path=/; max-age=604800; SameSite=Lax`;
          localStorage.setItem('nx_session_token', cbData.session_token);
        }
        if (cbData?.csrf_token) {
          document.cookie = `nx_csrf=${encodeURIComponent(cbData.csrf_token)}; path=/; max-age=604800; SameSite=Lax`;
          localStorage.setItem('nx_csrf_token', cbData.csrf_token);
        }
      }
    } catch (_) {}
  }

  async function init() {
    if (initPromise) return initPromise;
    initPromise = (async () => {
      try {
        const res = await fetch('/api/auth/config');
        authConfig = res.ok ? await res.json() : {};
      } catch (_) {
        authConfig = {};
      }

      const url = authConfig.url || 'https://cjjpmhygaqqxsnwbwnhu.supabase.co';
      const anonKey = authConfig.anonKey || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNqanBtaHlnYXFxeHNud2J3bmh1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU4ODgwNjcsImV4cCI6MjExMTQ2NDA2N30.-ZaIPLvYVZG77CuforH7Pk5HErrAtoyweiJ_mpLGNts';

      if (url && anonKey && window.supabase?.createClient) {
        sbClient = window.supabase.createClient(url, anonKey, {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true
          }
        });
        const { data } = await sbClient.auth.getSession();
        currentSession = data?.session || null;
        currentUser = normalizeUser(currentSession?.user);
        if (currentSession) {
          syncPortalCookie(currentSession);
        }

        sbClient.auth.onAuthStateChange((_event, session) => {
          currentSession = session || null;
          currentUser = normalizeUser(session?.user);
          if (session) {
            syncPortalCookie(session);
          }
        });
      }
      return { config: authConfig, user: currentUser };
    })();
    return initPromise;
  }

  const SPINNER_SVG = `<svg class="nx-btn-spinner" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="animation: nx-spin 0.75s linear infinite;"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>`;

  async function signIn(provider, statusEl, activeBtn) {
    if (provider !== 'google' && provider !== 'github') return;

    const allBtns = [document.getElementById('nxBtnGoogle'), document.getElementById('nxBtnGitHub')].filter(Boolean);
    allBtns.forEach(b => {
      b.disabled = true;
      b.style.pointerEvents = 'none';
      b.style.opacity = '0.7';
    });

    let origHtml = '';
    if (activeBtn) {
      origHtml = activeBtn.innerHTML;
      const capProvider = provider === 'github' ? 'GitHub' : 'Google';
      activeBtn.innerHTML = `${SPINNER_SVG}<span>Connecting to ${capProvider}...</span>`;
    }

    if (statusEl) {
      const capProvider = provider === 'github' ? 'GitHub' : 'Google';
      statusEl.innerHTML = `${SPINNER_SVG}<span>Connecting to ${capProvider}... please wait</span>`;
      statusEl.style.display = 'flex';
      statusEl.style.alignItems = 'center';
      statusEl.style.gap = '8px';
    }

    function resetLoading(errText = '') {
      allBtns.forEach(b => {
        b.disabled = false;
        b.style.pointerEvents = '';
        b.style.opacity = '';
      });
      if (activeBtn && origHtml) {
        activeBtn.innerHTML = origHtml;
      }
      if (statusEl) {
        if (errText) {
          statusEl.textContent = errText;
          statusEl.style.display = 'block';
          statusEl.style.color = '#ef4444';
        } else {
          statusEl.style.display = 'none';
        }
      }
    }

    await init();

    if (!sbClient || !authConfig?.configured) {
      resetLoading('Supabase authentication keys are not configured yet.');
      return;
    }

    try {
      const redirectTo = window.location.href.split('#')[0];
      const { error } = await sbClient.auth.signInWithOAuth({
        provider,
        options: { redirectTo }
      });
      if (error) {
        resetLoading(`Sign-in failed: ${error.message}`);
      }
    } catch (err) {
      resetLoading(`Sign-in error: ${err.message || 'Please check your connection and try again.'}`);
    }
  }

  async function signOut() {
    if (sbClient) {
      await sbClient.auth.signOut();
    }
    currentSession = null;
    currentUser = null;
    window.location.reload();
  }

  function renderAuthGate(containerEl, { isPreview = false } = {}) {
    if (!containerEl) return true;
    const configured = Boolean(authConfig?.configured);

    if (currentUser) {
      const bar = document.createElement('div');
      bar.className = 'nx-auth-bar';
      const provLabel = currentUser.provider === 'github' ? 'GitHub' : 'Google';
      const provIcon = currentUser.provider === 'github' ? OAUTH_SVGS.github : OAUTH_SVGS.google;
      bar.innerHTML = `
        <div class="nx-auth-user">
          <span class="nx-auth-prov-badge">${provIcon}</span>
          <div>
            <div class="nx-auth-name">${escapeText(currentUser.name || currentUser.email || 'Participant')}</div>
            <div class="nx-auth-meta">Verified via ${provLabel}${currentUser.email ? ' · ' + escapeText(currentUser.email) : ''}</div>
          </div>
        </div>
        <button type="button" class="nx-auth-signout" id="nxSignOutBtn">Sign Out</button>
      `;
      containerEl.prepend(bar);
      bar.querySelector('#nxSignOutBtn')?.addEventListener('click', signOut);
      return true;
    }

    if (isPreview) {
      return true;
    }

    // Show Google & GitHub OAuth Card
    const card = document.createElement('div');
    card.className = 'nx-auth-card';
    card.innerHTML = `
      <div class="nx-auth-head">
        <span class="nx-auth-shield">${OAUTH_SVGS.shield}</span>
        <div>
          <h3>Sign in to Register</h3>
          <p>Continue with your Google or GitHub account to fill this registration form and track your pass.</p>
        </div>
      </div>
      <div class="nx-auth-actions">
        <button type="button" class="nx-oauth-btn google" id="nxBtnGoogle">
          ${OAUTH_SVGS.google}
          <span>Continue with Google</span>
        </button>
        <button type="button" class="nx-oauth-btn github" id="nxBtnGitHub">
          ${OAUTH_SVGS.github}
          <span>Continue with GitHub</span>
        </button>
      </div>
      <p class="nx-auth-legal-text">
        By continuing, you accept our <a href="/privacy">Privacy Policy</a>, <a href="/terms">Terms of Use</a>, and <a href="/guidelines">Participation Guidelines</a>.
      </p>
      <div class="nx-auth-notice" id="nxAuthStatusMsg" style="display: ${configured ? 'none' : 'block'};">
        ${configured ? '' : 'Setup notice: Paste SUPABASE_URL and SUPABASE_ANON_KEY in .env (and enable Google + GitHub in Supabase Auth) to activate sign-in.'}
      </div>
    `;

    const gBtn = card.querySelector('#nxBtnGoogle');
    const ghBtn = card.querySelector('#nxBtnGitHub');
    const msgEl = card.querySelector('#nxAuthStatusMsg');

    gBtn?.addEventListener('click', () => {
      signIn('google', msgEl, gBtn);
    });
    ghBtn?.addEventListener('click', () => {
      signIn('github', msgEl, ghBtn);
    });

    if (configured) {
      containerEl.innerHTML = '';
      containerEl.appendChild(card);
      return false; // Gate form until authenticated via Google/GitHub
    }

    // Keys not pasted yet -> keep buttons visible cleanly above form without blocking preview/testing
    containerEl.prepend(card);
    return true;
  }

  window.NexCellAuth = {
    init,
    signIn,
    signOut,
    renderAuthGate,
    isConfigured: () => Boolean(authConfig?.configured),
    getAccessToken: () => currentSession?.access_token || '',
    getUser: () => currentUser
  };
})();
