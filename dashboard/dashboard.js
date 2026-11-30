// ══════════════════════════════════════════════════════════════
// NEXCELL MEMBER PORTAL — MODULAR EVENT-CENTRIC WORKSPACE JS
// Zero emojis — pure SVG icons, CSRF-protected API calls
// ══════════════════════════════════════════════════════════════

(function () {
  'use strict';

  function getCsrf() {
    const m = document.cookie.match(/(?:^|;\s*)nx_csrf=([^;]+)/);
    return m ? decodeURIComponent(m[1]) : '';
  }

  function esc(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtIST(iso) {
    if (!iso) return 'TBD';
    try {
      return new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }) + ' IST';
    } catch (_) {
      return String(iso);
    }
  }

  async function apiFetch(url, opts = {}) {
    const method = (opts.method || 'GET').toUpperCase();
    const headers = { ...(opts.headers || {}) };
    if (method !== 'GET' && method !== 'HEAD') {
      headers['Content-Type'] = headers['Content-Type'] || 'application/json';
      headers['X-CSRF-Token'] = getCsrf();
    }
    const localTok = localStorage.getItem('nx_session_token');
    const sbTok = localStorage.getItem('nx_supabase_token');

    if (!headers['Authorization']) {
      if (sbTok) {
        headers['Authorization'] = `Bearer ${sbTok}`;
      } else if (localTok) {
        headers['Authorization'] = `Bearer ${localTok}`;
      }
    }
    if (sbTok && !headers['X-Supabase-Token']) {
      headers['X-Supabase-Token'] = sbTok;
    }
    // Ensure cookie is in document.cookie if present in localStorage
    if (localTok && !document.cookie.includes('nx_session=')) {
      document.cookie = `nx_session=${encodeURIComponent(localTok)}; path=/; max-age=604800; SameSite=Lax`;
    }
    const res = await fetch(url, { ...opts, headers, credentials: 'include' });
    const data = await res.json().catch(() => ({}));
    return { res, data };
  }

  // State
  let currentMember = null;
  let allEvents = [];
  let myTeams = [];
  let myRegistrations = [];
  let selectedEventKey = '';
  let currentDraftVersion = null;
  let autosaveTimer = null;
  let hasUnsavedDraft = false;

  const titleMap = {
    overview: 'Member Dashboard',
    profile: 'My Profile',
    events: 'Events & Registrations',
    team: 'My Teams',
    submissions: 'Project Workspace',
    tickets: 'My Tickets',
    nexcoin: 'Nexcoin Wallet & Rewards',
    notifications: 'Notifications',
    settings: 'Account Settings'
  };

  function navigateTab(tabKey, pushUrl = true) {
    if (!titleMap[tabKey]) tabKey = 'overview';
    document.querySelectorAll('.dash-tab-pane').forEach(el => el.classList.remove('active'));
    document.querySelectorAll('.sidebar-link, .mobile-nav-item').forEach(el => el.classList.remove('active'));

    document.getElementById('tab-' + tabKey)?.classList.add('active');
    document.querySelectorAll(`[data-tab="${tabKey}"]`).forEach(el => el.classList.add('active'));
    const head = document.getElementById('pageTitleHeading');
    if (head) head.textContent = titleMap[tabKey] || 'Dashboard';

    if (pushUrl) {
      const url = tabKey === 'overview' ? '/dashboard' : '/dashboard/' + tabKey;
      if (window.location.pathname !== url) history.pushState({ tab: tabKey }, '', url);
    }

    if (tabKey === 'profile') loadProfileData();
    if (tabKey === 'events') loadEventsTab();
    if (tabKey === 'team') loadTeamTab();
    if (tabKey === 'submissions') loadProjectWorkspace();
    if (tabKey === 'tickets') loadTicketsTab();
    if (tabKey === 'nexcoin') loadNexcoinTab();
    if (tabKey === 'notifications') loadNotificationsTab();
    setSidebar(false);
  }
  window.navigateTab = navigateTab;

  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tab]');
    if (btn) {
      e.preventDefault();
      navigateTab(btn.dataset.tab);
    }
  });

  window.addEventListener('popstate', () => {
    const path = window.location.pathname.replace(/^\/dashboard\/?/, '') || 'overview';
    navigateTab(path, false);
  });

  const sidebar = document.getElementById('dashSidebar');
  const main = document.getElementById('dashMain');
  const overlay = document.getElementById('sidebarOverlay');
  const toggle = document.getElementById('sidebarToggle');
  let sidebarOpen = window.innerWidth >= 769;

  function setSidebar(open) {
    sidebarOpen = open;
    if (!sidebar || !main || !overlay) return;
    if (window.innerWidth < 769) {
      sidebar.classList.toggle('open', open);
      overlay.style.display = open ? 'block' : 'none';
    } else {
      sidebar.classList.toggle('closed', !open);
      main.classList.toggle('expanded', !open);
    }
  }
  toggle?.addEventListener('click', () => setSidebar(!sidebarOpen));
  overlay?.addEventListener('click', () => setSidebar(false));

  const avatarBtn = document.getElementById('topbarAvatarBtn');
  const profileMenu = document.getElementById('topbarProfileDropdown');
  avatarBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    profileMenu?.classList.toggle('open');
  });
  document.addEventListener('click', () => profileMenu?.classList.remove('open'));

  // ── AUTH & BOOT ──────────────────────────────────────────────
  function parseJwt(tok) {
    if (!tok || typeof tok !== 'string') return null;
    try {
      const parts = tok.split('.');
      if (parts.length < 2) return null;
      const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const jsonPayload = decodeURIComponent(
        atob(base64)
          .split('')
          .map(c => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
          .join('')
      );
      return JSON.parse(jsonPayload);
    } catch (_) {
      return null;
    }
  }

  function renderMemberUI(member) {
    if (!member) return;
    currentMember = member;
    const name = currentMember.full_name || currentMember.email || 'Member';
    const initials = name.split(' ').filter(Boolean).map(w => w[0]).join('').toUpperCase().slice(0, 2) || 'NX';
    const avatarUrl = currentMember.avatar_url || currentMember.picture || '';

    const nameEl = document.getElementById('welcomeName');
    if (nameEl) nameEl.textContent = 'Welcome, ' + name.split(' ')[0] + '!';
    const subEl = document.getElementById('welcomeSub');
    if (subEl) subEl.innerHTML = `${esc((currentMember.role || 'member').toUpperCase())} &nbsp;·&nbsp; <span>${esc(currentMember.college || 'MSOT Bengaluru')}</span>`;

    const welcomeAvEl = document.getElementById('welcomeAvatar');
    const topbarAvBtn = document.getElementById('topbarAvatarBtn');

    if (avatarUrl) {
      if (welcomeAvEl) {
        welcomeAvEl.innerHTML = `<img src="${esc(avatarUrl)}" alt="${esc(name)}" style="width:100%;height:100%;object-fit:cover;border-radius:inherit;" onerror="this.outerHTML='${esc(initials)}'">`;
      }
      if (topbarAvBtn) {
        topbarAvBtn.innerHTML = `<img src="${esc(avatarUrl)}" alt="${esc(name)}" style="width:100%;height:100%;object-fit:cover;border-radius:inherit;" onerror="this.outerHTML='<span id=\\'topbarInitials\\'>${esc(initials)}</span>'">`;
      }
    } else {
      if (welcomeAvEl) welcomeAvEl.textContent = initials;
      const tInit = document.getElementById('topbarInitials');
      if (tInit) tInit.textContent = initials;
    }

    const mName = document.getElementById('menuFullName');
    if (mName) mName.textContent = name;
    const mEmail = document.getElementById('menuEmail');
    if (mEmail) mEmail.textContent = currentMember.email || '';
    const stCoins = document.getElementById('statCoins');
    if (stCoins) stCoins.textContent = String(currentMember.nexcoin_balance || 0);

    const staffLink = document.getElementById('adminPortalNavLink');
    if (staffLink && ['reviewer', 'checkin', 'admin', 'superadmin'].includes((currentMember.role || '').toLowerCase())) {
      staffLink.style.display = 'flex';
    }

    renderVerifyBanner();
  }

  async function loadUserSession() {
    try {
      // 1. Immediately extract OAuth token from hash or query if arriving back from OAuth
      const rawHash = (window.location.hash || '').replace(/^#/, '');
      const hashParams = new URLSearchParams(rawHash);
      const urlParams = new URLSearchParams(window.location.search);
      const tokenFromUrl = hashParams.get('access_token') || urlParams.get('access_token');
      const providerFromUrl = hashParams.get('provider') || urlParams.get('provider') || 'google';

      if (tokenFromUrl) {
        localStorage.setItem('nx_supabase_token', tokenFromUrl);
      }

      // 2. Check for PKCE OAuth code
      const oauthCode = urlParams.get('code');

      // 3. Optimistic render from existing or fresh token
      const activeSbToken = tokenFromUrl || localStorage.getItem('nx_supabase_token');
      if (activeSbToken) {
        const payload = parseJwt(activeSbToken);
        if (payload) {
          const meta = payload.user_metadata || {};
          const optUser = {
            id: payload.sub || payload.id || '',
            email: payload.email || '',
            full_name: meta.full_name || meta.name || (payload.email ? payload.email.split('@')[0] : 'Member'),
            avatar_url: meta.avatar_url || meta.picture || '',
            role: payload.role || 'member',
            college: 'MSOT Bengaluru',
            email_verified: true,
            nexcoin_balance: 0
          };
          renderMemberUI(optUser);
        }
      }

      // 4. Clean the URL so tokens are not exposed in browser address bar
      if (rawHash.includes('access_token=') || window.location.search.includes('code=')) {
        window.history.replaceState({}, '', window.location.pathname);
      }

      // 5. If we have supabase client and an OAuth PKCE code, exchange it
      if (oauthCode && window.supabase) {
        try {
          const cfgR = await fetch('/api/auth/config').catch(() => null);
          const cfg = (cfgR && cfgR.ok) ? await cfgR.json().catch(() => null) : null;
          const url = cfg?.url || 'https://cjjpmhygaqqxsnwbwnhu.supabase.co';
          const anonKey = cfg?.anonKey || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNqanBtaHlnYXFxeHNud2J3bmh1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU4ODgwNjcsImV4cCI6MjExMTQ2NDA2N30.-ZaIPLvYVZG77CuforH7Pk5HErrAtoyweiJ_mpLGNts';
          const sb = window.supabase.createClient(url, anonKey, { auth: { persistSession: true, autoRefreshToken: true } });
          const { data: cData } = await sb.auth.exchangeCodeForSession(oauthCode);
          if (cData?.session?.access_token) {
            localStorage.setItem('nx_supabase_token', cData.session.access_token);
          }
        } catch (e) {
          console.warn('[Dashboard Auth] PKCE exchange error:', e);
        }
      }

      // 6. Sync session to backend via oauth-callback if we have a supabase token
      const currentSbTok = localStorage.getItem('nx_supabase_token');
      if (currentSbTok) {
        try {
          const cbRes = await fetch('/api/auth/oauth-callback', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({
              provider: providerFromUrl,
              access_token: currentSbTok
            })
          });
          if (cbRes.ok) {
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

      // 7. Verify session and load authenticated user profile
      let { res, data } = await apiFetch('/api/auth/me');

      if (res.ok && data.ok && data.user) {
        renderMemberUI(data.user);
        await refreshSharedState();
      } else if (currentMember) {
        // We already have valid decoded user from JWT, still try to refresh shared state
        await refreshSharedState().catch(() => null);
      } else {
        // No session found at all, redirect to signin
        window.location.replace('/?auth=signin&return_to=' + encodeURIComponent(window.location.pathname + window.location.search));
      }
    } catch (err) {
      console.warn('[Dashboard] Session boot error:', err);
      if (!currentMember) {
        window.location.replace('/?auth=signin&return_to=' + encodeURIComponent(window.location.pathname));
      }
    }
  }

  function renderVerifyBanner() {
    const banner = document.getElementById('emailVerifyBanner');
    if (!banner || !currentMember) return;
    if (currentMember.email_verified) {
      banner.style.display = 'none';
      return;
    }
    banner.style.display = 'flex';
    const previewTok = sessionStorage.getItem('nx_verify_token_preview') || '';
    const tokInput = document.getElementById('verifyTokenInput');
    if (tokInput && previewTok && !tokInput.value) tokInput.value = previewTok;
  }

  document.getElementById('btnVerifyEmail')?.addEventListener('click', async () => {
    const tok = document.getElementById('verifyTokenInput')?.value?.trim() || '';
    const msg = document.getElementById('verifyEmailMsg');
    const { res, data } = await apiFetch('/api/auth/verify-email', { method: 'POST', body: JSON.stringify({ token: tok }) });
    if (res.ok && data.ok) {
      sessionStorage.removeItem('nx_verify_token_preview');
      if (msg) msg.textContent = 'Email verified!';
      setTimeout(() => window.location.reload(), 600);
    } else if (msg) {
      msg.style.color = '#e05252';
      msg.textContent = data.error || 'Verification failed';
    }
  });

  document.getElementById('btnResendVerify')?.addEventListener('click', async () => {
    const msg = document.getElementById('verifyEmailMsg');
    const { data } = await apiFetch('/api/auth/resend-verification', { method: 'POST', body: '{}' });
    if (data.verify_token_preview) {
      document.getElementById('verifyTokenInput').value = data.verify_token_preview;
    }
    if (msg) msg.textContent = data.message || data.error || 'Done';
  });

  async function refreshSharedState() {
    const [evRes, tRes, rRes, nRes] = await Promise.all([
      apiFetch('/api/events'),
      apiFetch('/api/portal/teams'),
      apiFetch('/api/portal/registrations'),
      apiFetch('/api/portal/notifications')
    ]);

    allEvents = evRes.data?.events || [];
    myTeams = tRes.data?.teams || [];
    myRegistrations = rRes.data?.registrations || [];
    if (!selectedEventKey && allEvents.length) selectedEventKey = allEvents[0].id;

    // Overview stats (real counts only, never dummy numbers)
    document.getElementById('statTeamName').textContent = String(myTeams.length);
    document.getElementById('statTeamRole').textContent = myTeams.length ? `${myTeams.map(t => t.team_name).join(', ')}` : 'No active teams';
    const evStat = document.getElementById('statEventsCount');
    if (evStat) evStat.textContent = String(myRegistrations.length);
    const evSub = document.getElementById('statEventsSub');
    if (evSub) evSub.textContent = myRegistrations.length ? `${myRegistrations.filter(r => r.status === 'confirmed').length} confirmed` : 'No registrations yet';

    const subStat = document.getElementById('statSubStatus');
    if (subStat) {
      if (myRegistrations.length > 0) subStat.textContent = 'OPEN';
      else subStat.textContent = 'LOCKED';
    }

    const overviewTeamEl = document.getElementById('overviewTeamContent');
    if (overviewTeamEl) {
      if (myTeams.length === 0) {
        overviewTeamEl.innerHTML = `
          <p style="color:var(--muted); font-size:13px; margin-bottom:14px;">You have not joined or created an event team yet.</p>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button type="button" class="btn-primary" data-tab="events" style="font-size:12px; padding:8px 14px;">Browse Events</button>
            <button type="button" class="btn-outline" data-tab="team" style="font-size:12px; padding:8px 14px;">Create / Join Team</button>
          </div>
        `;
      } else {
        overviewTeamEl.innerHTML = myTeams.slice(0, 3).map(t => `
          <div style="background:var(--navy); padding:12px; border-radius:10px; border:1px solid var(--border); margin-bottom:10px;">
            <div style="font-weight:700; color:#fff;">${esc(t.team_name)} <span style="font-size:11px; color:var(--lime);">(${esc(t.event_title || t.event_id)})</span></div>
            <div style="font-size:12px; color:var(--muted); margin-top:3px;">Members: ${t.member_count}/${t.max_size} · Code: <strong>${esc(t.team_code)}</strong></div>
          </div>
        `).join('') + `<button type="button" class="btn-outline" data-tab="team" style="font-size:11px; padding:6px 12px;">Manage Teams &rarr;</button>`;
      }
    }

    const notifs = nRes.data?.notifications || [];
    const unread = nRes.data?.unread_count || 0;
    const dot = document.getElementById('topbarNotifDot');
    if (dot) dot.style.display = unread > 0 ? 'block' : 'none';
    const ovNotifs = document.getElementById('overviewNotifsList');
    if (ovNotifs) {
      ovNotifs.innerHTML = notifs.length
        ? notifs.slice(0, 3).map(n => `
            <div style="padding:8px 0; border-bottom:1px solid rgba(255,255,255,0.05);">
              <div style="font-size:12.5px; font-weight:600; color:#fff;">${esc(n.title)}</div>
              <div style="font-size:11.5px; color:var(--muted); margin-top:2px;">${esc(n.message)}</div>
            </div>
          `).join('') + `<button type="button" class="btn-outline" data-tab="notifications" style="font-size:11px; padding:6px 12px; margin-top:10px;">View All (${unread} unread) &rarr;</button>`
        : `<p style="color:var(--muted); font-size:13px;">No notifications yet.</p>`;
    }
  }

  // ── PROFILE TAB ──────────────────────────────────────────────
  async function loadProfileData() {
    const { res, data } = await apiFetch('/api/portal/profile');
    if (!res.ok || !data.profile) return;
    const p = data.profile;
    document.getElementById('profName').value = p.full_name || '';
    document.getElementById('profEmail').value = p.email || '';
    document.getElementById('profPhone').value = p.phone || '';
    document.getElementById('profCollege').value = p.college || '';
    document.getElementById('profUniv').value = p.university || '';
    document.getElementById('profDept').value = p.department || '';
    document.getElementById('profYear').value = p.academic_year || '';
    document.getElementById('profGithub').value = p.github_url || '';
    document.getElementById('profLinkedin').value = p.linkedin_url || '';
    document.getElementById('profileCompletionBadge').textContent = (p.profile_pct || 0) + '% COMPLETE';
  }

  document.getElementById('profileForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('saveProfileBtn');
    const msg = document.getElementById('profileStatusMsg');
    btn.disabled = true;
    msg.textContent = 'Saving...';
    const { res, data } = await apiFetch('/api/portal/profile', {
      method: 'POST',
      body: JSON.stringify({
        full_name: document.getElementById('profName').value,
        phone: document.getElementById('profPhone').value,
        college: document.getElementById('profCollege').value,
        university: document.getElementById('profUniv').value,
        department: document.getElementById('profDept').value,
        academic_year: document.getElementById('profYear').value,
        github_url: document.getElementById('profGithub').value,
        linkedin_url: document.getElementById('profLinkedin').value,
      })
    });
    btn.disabled = false;
    if (res.ok && data.ok) {
      msg.style.color = '#800020';
      msg.textContent = 'Profile saved!';
      loadProfileData();
      refreshSharedState();
    } else {
      msg.style.color = '#e05252';
      msg.textContent = data.error || 'Failed to save';
    }
    setTimeout(() => { msg.textContent = ''; }, 3500);
  });

  // ── EVENTS TAB ───────────────────────────────────────────────
  async function loadEventsTab() {
    await refreshSharedState();
    const cont = document.getElementById('eventsListContainer');
    if (!cont) return;
    if (!allEvents.length) {
      cont.innerHTML = '<p style="color:var(--muted);">No published events at this time.</p>';
      return;
    }

    cont.innerHTML = allEvents.map(ev => {
      const myTeam = myTeams.find(t => t.event_uuid === ev.id);
      const myReg = myRegistrations.find(r => r.event_uuid === ev.id && !['cancelled', 'rejected'].includes(r.status));
      const feeText = ev.payment_required && ev.fee_amount > 0 ? `₹${ev.fee_amount} (${ev.fee_mode.replace('_', ' ')})` : 'Free';
      const regBadge = myReg
        ? `<span class="status-badge ${myReg.status === 'confirmed' ? 'active' : 'pending'}">${esc(myReg.status.replace('_', ' ').toUpperCase())}</span>`
        : `<span class="status-badge">${esc(ev.status.replace('_', ' ').toUpperCase())}</span>`;

      let actionHtml = '';
      if (myReg) {
        actionHtml += `<button type="button" class="btn-primary" onclick="window.openEventWorkspace('${ev.id}')" style="font-size:12px; padding:8px 14px;">Open Project Workspace &rarr;</button>`;
        if (myReg.status === 'confirmed') {
          actionHtml += `<button type="button" class="btn-outline" data-tab="tickets" style="font-size:12px; padding:8px 14px;">View Ticket</button>`;
        }
      } else {
        if (ev.participation_type !== 'individual') {
          if (!myTeam) {
            actionHtml += `<button type="button" class="btn-primary" onclick="window.goCreateTeamForEvent('${ev.id}')" style="font-size:12px; padding:8px 14px;">Create / Join Team</button>`;
          } else {
            actionHtml += `<button type="button" class="btn-primary" onclick="window.registerForEvent('${ev.id}', 'team')" style="font-size:12px; padding:8px 14px;">Register Team (${esc(myTeam.team_name)})</button>`;
          }
        }
        if (ev.allow_individual || ev.participation_type === 'individual' || ev.participation_type === 'both') {
          actionHtml += `<button type="button" class="btn-outline" onclick="window.registerForEvent('${ev.id}', 'individual')" style="font-size:12px; padding:8px 14px;">Register Individually</button>`;
        }
        if (ev.form_id || true) {
          actionHtml += `<button type="button" class="btn-primary" onclick="window.openEventRegistrationModal('${ev.id}')" style="font-size:12px; padding:8px 14px;">Fill Registration Form &rarr;</button>`;
        }
      }

      return `
        <div class="dash-card" style="margin-bottom:16px;">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:12px;">
            <div style="max-width:720px;">
              <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                <h3 style="font-family:'Space Grotesk',sans-serif; color:#fff; font-size:18px;">${esc(ev.title)}</h3>
                ${regBadge}
              </div>
              <p style="color:var(--cream2); font-size:13px; margin-top:6px;">${esc(ev.description)}</p>
              <div style="color:var(--muted); font-size:12px; margin-top:10px; line-height:1.6;">
                <strong>Venue:</strong> ${esc(ev.location)} &nbsp;·&nbsp;
                <strong>Team Size:</strong> ${ev.min_team_size}–${ev.max_team_size} &nbsp;·&nbsp;
                <strong>Fee:</strong> ${esc(feeText)}<br>
                <strong>Registration Deadline:</strong> ${esc(fmtIST(ev.registration_close))} &nbsp;·&nbsp;
                <strong>Submission Deadline:</strong> ${esc(fmtIST(ev.submission_deadline))}
              </div>
            </div>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">${actionHtml}</div>
          </div>
        </div>
      `;
    }).join('');
  }

  window.openEventRegistrationModal = async function (eventId) {
    let ev = allEvents.find(e => e.id === eventId || e.slug === eventId);
    if (!ev && allEvents.length) ev = allEvents[0];
    if (!ev) {
      alert('No events currently available for registration.');
      return;
    }
    selectedEventKey = ev.id;
    const modal = document.getElementById('eventRegModalOverlay');
    const titleEl = document.getElementById('regModalTitle');
    const subEl = document.getElementById('regModalSub');
    const bodyEl = document.getElementById('regModalBody');
    if (!modal || !bodyEl) return;

    modal.style.display = 'flex';
    titleEl.textContent = `Register for ${ev.title}`;
    subEl.textContent = `${ev.location} · Team Size: ${ev.min_team_size}-${ev.max_team_size} · Fee: ${ev.payment_required ? '₹' + ev.fee_amount : 'Free'}`;

    const myTeam = myTeams.find(t => t.event_uuid === ev.id);
    const formSlug = ev.form_id || ev.slug || 'ideathon-2026';

    bodyEl.innerHTML = `
      <div style="background:var(--navy); border:1px solid var(--border); border-radius:10px; padding:14px; margin-bottom:16px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
          <div>
            <div style="font-size:12px; color:var(--muted); text-transform:uppercase;">Registration Mode</div>
            <strong style="color:var(--lime);">${myTeam ? `Team Entry: ${esc(myTeam.team_name)} (${esc(myTeam.team_code)})` : 'Individual / Direct Entry'}</strong>
          </div>
          <div>
            ${!myTeam && ev.participation_type !== 'individual' ? `<button type="button" class="btn-outline" onclick="window.closeEventRegistrationModal(); window.goCreateTeamForEvent('${ev.id}')" style="font-size:11px; padding:5px 10px;">Form Team First</button>` : ''}
          </div>
        </div>
      </div>
      <form id="nativeRegForm" class="form-grid">
        <div class="form-group">
          <label>Full Name *</label>
          <input type="text" class="form-control" id="regFullName" value="${esc(currentMember?.full_name || '')}" required>
        </div>
        <div class="form-group">
          <label>Email Address *</label>
          <input type="email" class="form-control" id="regEmail" value="${esc(currentMember?.email || '')}" readonly style="opacity:0.7;">
        </div>
        <div class="form-group">
          <label>Phone Number *</label>
          <input type="tel" class="form-control" id="regPhone" value="${esc(currentMember?.phone || '')}" placeholder="+91 98765 43210" required>
        </div>
        <div class="form-group">
          <label>College / Institute *</label>
          <input type="text" class="form-control" id="regCollege" value="${esc(currentMember?.college || 'MSOT Bengaluru')}" required>
        </div>
        <div class="form-group">
          <label>Department / Branch</label>
          <input type="text" class="form-control" id="regDept" value="${esc(currentMember?.department || '')}" placeholder="e.g. Computer Science & AI">
        </div>
        <div class="form-group">
          <label>Academic Year</label>
          <input type="text" class="form-control" id="regYear" value="${esc(currentMember?.academic_year || '1st Year')}" placeholder="e.g. 1st Year">
        </div>
        ${ev.payment_required && ev.fee_amount > 0 ? `
          <div class="form-group full" style="background:rgba(224,168,50,0.1); border:1px solid rgba(224,168,50,0.3); border-radius:8px; padding:12px;">
            <div style="font-size:13px; font-weight:700; color:#e0a832; margin-bottom:6px;">Event Entry Fee: ₹${ev.fee_amount} (${ev.fee_mode})</div>
            <div style="font-size:12px; color:var(--cream2); margin-bottom:8px;">Send via UPI to official campus handle and enter the 12-digit UTR reference:</div>
            <div class="form-group">
              <label>UPI Transaction Reference (UTR) *</label>
              <input type="text" class="form-control" id="regUtr" placeholder="e.g. 432109876543" required>
            </div>
          </div>
        ` : ''}
        <div class="form-group full" style="margin-top:10px; display:flex; justify-content:flex-end; gap:10px;">
          <button type="button" class="btn-outline" onclick="window.closeEventRegistrationModal()">Cancel</button>
          <button type="submit" class="btn-primary" id="btnSubmitNativeReg">Submit Official Registration</button>
        </div>
        <div id="nativeRegMsg" class="form-group full" style="font-size:12px; text-align:right;"></div>
      </form>
    `;

    const form = document.getElementById('nativeRegForm');
    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const submitBtn = document.getElementById('btnSubmitNativeReg');
      const msg = document.getElementById('nativeRegMsg');
      submitBtn.disabled = true;
      msg.style.color = 'var(--muted)';
      msg.textContent = 'Submitting registration...';

      const utrEl = document.getElementById('regUtr');
      const utrVal = utrEl ? utrEl.value.trim() : '';

      const payload = {
        event_uuid: ev.id,
        participation_mode: myTeam ? 'team' : 'individual',
        team_id: myTeam ? myTeam.id : null,
        utr_number: utrVal,
        answers: {
          full_name: document.getElementById('regFullName').value.trim(),
          phone: document.getElementById('regPhone').value.trim(),
          college: document.getElementById('regCollege').value.trim(),
          department: document.getElementById('regDept').value.trim(),
          academic_year: document.getElementById('regYear').value.trim()
        }
      };

      const { res, data } = await apiFetch('/api/portal/registrations/submit', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      submitBtn.disabled = false;

      if (res.ok && data.ok) {
        msg.style.color = '#800020';
        msg.textContent = `Registration Confirmed! Reference: ${data.registration.registration_code}`;
        setTimeout(() => {
          window.closeEventRegistrationModal();
          refreshSharedState();
          navigateTab('submissions');
        }, 1200);
      } else {
        msg.style.color = '#e05252';
        msg.textContent = data.error || 'Registration could not be completed';
      }
    });
  };

  window.closeEventRegistrationModal = function () {
    const modal = document.getElementById('eventRegModalOverlay');
    if (modal) modal.style.display = 'none';
  };

  window.goCreateTeamForEvent = function (eventId) {
    selectedEventKey = eventId;
    navigateTab('team');
  };

  window.openEventWorkspace = function (eventId) {
    selectedEventKey = eventId;
    navigateTab('submissions');
  };

  window.registerForEvent = async function (eventId, mode) {
    const ev = allEvents.find(e => e.id === eventId);
    let utr = '';
    if (ev && ev.payment_required && ev.fee_amount > 0) {
      utr = prompt(`Event fee is ₹${ev.fee_amount} (${ev.fee_mode}). Enter your UPI UTR reference number if paid (or leave blank for Pending Payment):`) || '';
    }
    const { res, data } = await apiFetch('/api/portal/registrations/submit', {
      method: 'POST',
      body: JSON.stringify({ event_uuid: eventId, participation_mode: mode, utr_number: utr.trim() })
    });
    if (res.ok && data.ok) {
      alert(`Registration submitted! Status: ${data.registration.status.replace('_', ' ').toUpperCase()}`);
      loadEventsTab();
    } else {
      alert(data.error || 'Registration failed');
    }
  };

  // ── TEAMS TAB (Event-Scoped) ─────────────────────────────────
  async function loadTeamTab() {
    await refreshSharedState();
    const container = document.getElementById('teamViewContainer');
    if (!container) return;

    const teamEvents = allEvents.filter(e => e.participation_type !== 'individual');
    const eventOptions = teamEvents.map(e => `<option value="${e.id}" ${e.id === selectedEventKey ? 'selected' : ''}>${esc(e.title)} (${e.min_team_size}-${e.max_team_size} members)</option>`).join('');

    let html = `
      <div class="section-grid">
        <div class="dash-card">
          <div class="dash-card-title"><div class="title-left">Create Event Team</div></div>
          <form id="createTeamForm">
            <div class="form-group">
              <label>Select Event *</label>
              <select class="form-control" id="createTeamEvent" required>${eventOptions || '<option value="">No team events open</option>'}</select>
            </div>
            <div class="form-group"><label>Team Name *</label><input type="text" class="form-control" id="createTeamName" required></div>
            <div class="form-group"><label>Project Domain</label><input type="text" class="form-control" id="createTeamDomain" placeholder="e.g. AI / FinTech / CleanTech"></div>
            <div class="form-group"><label>Description</label><textarea class="form-control" id="createTeamDesc"></textarea></div>
            <button type="submit" class="btn-primary" id="createTeamBtn">Create Team</button>
            <div id="createTeamMsg" style="font-size:12px; margin-top:8px;"></div>
          </form>
        </div>

        <div class="dash-card">
          <div class="dash-card-title"><div class="title-left">Join Team via Invite Code</div></div>
          <form id="joinTeamForm">
            <div class="form-group">
              <label>Invitation Code or Token *</label>
              <input type="text" class="form-control" id="joinInviteCode" placeholder="INV-XXXXXXXX" required>
            </div>
            <button type="button" class="btn-outline" id="previewInviteBtn" style="margin-bottom:10px;">Preview Invitation</button>
            <div id="invitePreviewBox" style="display:none; background:var(--navy); padding:12px; border-radius:8px; border:1px solid var(--border); margin-bottom:12px; font-size:12.5px;"></div>
            <button type="submit" class="btn-primary" id="joinTeamBtn">Accept &amp; Join Team</button>
            <div id="joinTeamMsg" style="font-size:12px; margin-top:8px;"></div>
          </form>
        </div>
      </div>
    `;

    if (myTeams.length) {
      html += myTeams.map(team => `
        <div class="dash-card">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:12px;">
            <div>
              <span class="status-badge active">${esc(team.event_title || team.event_id)}</span>
              ${team.is_locked ? '<span class="status-badge changes_requested" style="margin-left:6px;">LOCKED</span>' : ''}
              <h2 style="font-family:'Space Grotesk',sans-serif; color:#fff; font-size:22px; margin-top:6px;">${esc(team.team_name)}</h2>
              <p style="color:var(--muted); font-size:12.5px;">Code: <strong style="color:var(--lime);">${esc(team.team_code)}</strong> · Capacity: ${team.member_count}/${team.max_size} · Pending Invites: ${team.pending_invite_count || 0}</p>
            </div>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              ${team.is_captain ? `<button type="button" class="btn-outline" onclick="window.generateInviteLink('${team.id}')" style="font-size:12px;">Generate Invite Link</button>` : ''}
              <button type="button" class="btn-primary" onclick="window.openEventWorkspace('${team.event_uuid}')" style="font-size:12px;">Project Workspace</button>
              <button type="button" class="btn-danger" onclick="window.leaveSpecificTeam('${team.id}', '${esc(team.team_name)}')" style="font-size:12px;">Leave Team</button>
            </div>
          </div>
          <div id="inviteLinkOut_${team.id}" style="margin-top:10px; font-size:12px; color:var(--lime);"></div>

          <table class="dash-table" style="margin-top:14px;">
            <thead><tr><th>Member</th><th>Email</th><th>Role</th><th>Actions</th></tr></thead>
            <tbody>
              ${(team.members || []).map(m => `
                <tr>
                  <td style="color:#fff; font-weight:600;">${esc(m.full_name || 'Member')}</td>
                  <td style="color:var(--muted);">${esc(m.email)}</td>
                  <td><span class="status-badge ${m.role === 'captain' ? 'active' : ''}">${esc(m.role.toUpperCase())}</span></td>
                  <td>
                    ${team.is_captain && m.role !== 'captain' ? `
                      <button type="button" class="btn-outline" onclick="window.transferTeamCaptain('${team.id}', '${m.id}', '${esc(m.full_name)}')" style="font-size:11px; padding:4px 8px;">Make Captain</button>
                      <button type="button" class="btn-danger" onclick="window.removeTeamMember('${team.id}', '${m.id}', '${esc(m.full_name)}')" style="font-size:11px; padding:4px 8px;">Remove</button>
                    ` : '—'}
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `).join('');
    }

    container.innerHTML = html;

    document.getElementById('createTeamForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('createTeamBtn');
      const msg = document.getElementById('createTeamMsg');
      btn.disabled = true;
      const { res, data } = await apiFetch('/api/portal/team/create', {
        method: 'POST',
        body: JSON.stringify({
          event_uuid: document.getElementById('createTeamEvent').value,
          team_name: document.getElementById('createTeamName').value,
          project_domain: document.getElementById('createTeamDomain').value,
          description: document.getElementById('createTeamDesc').value,
        })
      });
      btn.disabled = false;
      if (res.ok && data.ok) {
        msg.style.color = '#800020';
        msg.textContent = `Team created! Share invite link: ${window.location.origin}${data.invite_url}`;
        setTimeout(loadTeamTab, 900);
      } else {
        msg.style.color = '#e05252';
        msg.textContent = data.error || 'Failed to create team';
      }
    });

    document.getElementById('previewInviteBtn')?.addEventListener('click', async () => {
      const code = document.getElementById('joinInviteCode').value.trim();
      const box = document.getElementById('invitePreviewBox');
      if (!code || !box) return;
      const { res, data } = await apiFetch('/api/portal/invitations/preview?code=' + encodeURIComponent(code));
      box.style.display = 'block';
      if (res.ok && data.ok) {
        const inv = data.invitation;
        box.innerHTML = `<strong>${esc(inv.team_name)}</strong> · ${esc(inv.event_title)}<br>Captain: ${esc(inv.captain_name)} · Members: ${inv.member_count}/${inv.max_size} · Status: ${esc(inv.status)}`;
      } else {
        box.innerHTML = `<span style="color:#e05252;">${esc(data.error || 'Invalid code')}</span>`;
      }
    });

    document.getElementById('joinTeamForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('joinTeamBtn');
      const msg = document.getElementById('joinTeamMsg');
      btn.disabled = true;
      const { res, data } = await apiFetch('/api/portal/team/join', {
        method: 'POST',
        body: JSON.stringify({ invite_code: document.getElementById('joinInviteCode').value.trim() })
      });
      btn.disabled = false;
      if (res.ok && data.ok) {
        msg.style.color = '#800020';
        msg.textContent = `Joined "${data.team_name}"!`;
        setTimeout(loadTeamTab, 700);
      } else {
        msg.style.color = '#e05252';
        msg.textContent = data.error || 'Could not join team';
      }
    });
  }

  window.generateInviteLink = async function (teamId) {
    const { res, data } = await apiFetch('/api/portal/team/invite', { method: 'POST', body: JSON.stringify({ team_id: teamId, max_uses: 5, expires_in_hours: 72 }) });
    const out = document.getElementById('inviteLinkOut_' + teamId);
    if (res.ok && data.ok && out) {
      const fullUrl = window.location.origin + data.invite_url;
      navigator.clipboard?.writeText(fullUrl).catch(() => {});
      out.innerHTML = `Shareable Invite Link (copied): <code>${esc(fullUrl)}</code> (Code: <strong>${esc(data.invitation.invite_code)}</strong>)`;
    } else if (out) {
      out.textContent = data.error || 'Could not create invitation';
    }
  };

  window.transferTeamCaptain = async function (teamId, newCapId, name) {
    if (!confirm(`Warning: Transfer captainship of this team to ${name}? You will become a regular member.`)) return;
    const { res, data } = await apiFetch('/api/portal/team/transfer-captain', { method: 'POST', body: JSON.stringify({ team_id: teamId, new_captain_id: newCapId }) });
    if (res.ok && data.ok) loadTeamTab();
    else alert(data.error || 'Transfer failed');
  };

  window.removeTeamMember = async function (teamId, memberId, name) {
    if (!confirm(`Remove ${name} from the team?`)) return;
    const { res, data } = await apiFetch('/api/portal/team/remove-member', { method: 'POST', body: JSON.stringify({ team_id: teamId, member_id: memberId }) });
    if (res.ok && data.ok) loadTeamTab();
    else alert(data.error || 'Removal failed');
  };

  window.leaveSpecificTeam = async function (teamId, teamName) {
    if (!confirm(`Are you sure you want to leave "${teamName}"? Existing project submissions will not be deleted.`)) return;
    const { res, data } = await apiFetch('/api/portal/team/leave', { method: 'POST', body: JSON.stringify({ team_id: teamId }) });
    if (res.ok && data.ok) loadTeamTab();
    else alert(data.error || 'Could not leave team');
  };

  // ── PROJECT WORKSPACE TAB (Autosave + Optimistic Concurrency + Versions) ──
  async function loadProjectWorkspace() {
    await refreshSharedState();
    const sel = document.getElementById('subEventSelect');
    if (sel) {
      sel.innerHTML = allEvents.map(e => `<option value="${e.id}" ${e.id === selectedEventKey ? 'selected' : ''}>${esc(e.title)}</option>`).join('');
      sel.onchange = () => { selectedEventKey = sel.value; loadProjectWorkspace(); };
    }

    const { res, data } = await apiFetch('/api/portal/project?event=' + encodeURIComponent(selectedEventKey || ''));
    const gate = document.getElementById('submissionGateCard');
    const formEl = document.getElementById('submissionForm');
    const banner = document.getElementById('submissionTeamBanner');
    const badge = document.getElementById('subStatusBadge');
    const historyWrap = document.getElementById('projectHistoryWrap');

    if (!res.ok || !data.submission_open) {
      if (formEl) formEl.style.display = 'none';
      if (banner) banner.style.display = 'none';
      if (historyWrap) historyWrap.style.display = 'none';
      if (gate) {
        gate.style.display = 'block';
        document.getElementById('subGateDesc').textContent = data.reason || 'Complete event registration to unlock this Project Workspace.';
      }
      if (badge) { badge.className = 'status-badge pending'; badge.textContent = 'REGISTRATION REQUIRED'; }
      return;
    }

    if (gate) gate.style.display = 'none';
    if (formEl) formEl.style.display = 'block';
    if (banner && data.team) {
      banner.style.display = 'flex';
      document.getElementById('subTeamNameLabel').textContent = data.team.team_name;
      document.getElementById('subTeamCodeLabel').textContent = `(${data.team.team_code})`;
    }

    const p = data.project;
    currentDraftVersion = p ? Number(p.draft_version || 1) : null;
    hasUnsavedDraft = false;
    setAutosaveLabel(p ? `Saved (v${p.version || 0} · Draft #${currentDraftVersion}${p.last_edited_by_name ? ' by ' + p.last_edited_by_name : ''})` : 'New Draft');

    document.getElementById('subTitle').value = p?.title || '';
    document.getElementById('subDomain').value = p?.domain || 'AI & Machine Learning';
    document.getElementById('subSummary').value = p?.short_summary || '';
    document.getElementById('subTech').value = p?.tech_stack || '';
    document.getElementById('subProblem').value = p?.problem_statement || '';
    document.getElementById('subSolution').value = p?.solution_description || '';
    document.getElementById('subRepo').value = p?.repo_url || '';
    document.getElementById('subDemo').value = p?.demo_url || '';
    document.getElementById('subPitch').value = p?.pitch_deck_url || '';

    if (badge) {
      const ver = (p?.verification_status || 'not_submitted').toUpperCase();
      const selSt = (p?.selection_status || 'not_evaluated').toUpperCase();
      badge.className = 'status-badge ' + (p?.verification_status === 'verified' ? 'active' : 'pending');
      badge.textContent = `VERIFICATION: ${ver} · SELECTION: ${selSt}`;
    }

    if (historyWrap) {
      const versions = data.versions || [];
      const reviews = data.public_reviews || [];
      const hist = data.history || [];
      historyWrap.style.display = (versions.length || reviews.length || hist.length) ? 'block' : 'none';
      document.getElementById('projectVersionsList').innerHTML = versions.length
        ? versions.map(v => `<div style="padding:8px 0; border-bottom:1px solid rgba(255,255,255,0.06); font-size:12.5px;">Version <strong>v${v.version_number}</strong> · Submitted by ${esc(v.submitted_by_name || 'Teammate')} · ${esc(fmtIST(v.created_at))}</div>`).join('')
        : '<p style="color:var(--muted); font-size:12px;">No submitted versions yet (draft only).</p>';
      document.getElementById('projectFeedbackList').innerHTML = reviews.length
        ? reviews.map(r => `<div style="padding:8px 0; border-bottom:1px solid rgba(255,255,255,0.06); font-size:12.5px;"><strong>Feedback:</strong> ${esc(r.public_feedback)} <span style="color:var(--muted);">(${esc(fmtIST(r.created_at))})</span></div>`).join('')
        : '<p style="color:var(--muted); font-size:12px;">No reviewer feedback yet.</p>';
    }
  }

  function setAutosaveLabel(text, color = 'var(--muted)') {
    const el = document.getElementById('autosaveIndicator');
    if (el) { el.textContent = text; el.style.color = color; }
  }

  function collectProjectPayload() {
    return {
      event_uuid: selectedEventKey,
      expected_version: currentDraftVersion,
      title: document.getElementById('subTitle').value,
      domain: document.getElementById('subDomain').value,
      short_summary: document.getElementById('subSummary').value,
      tech_stack: document.getElementById('subTech').value,
      problem_statement: document.getElementById('subProblem').value,
      solution_description: document.getElementById('subSolution').value,
      repo_url: document.getElementById('subRepo').value,
      demo_url: document.getElementById('subDemo').value,
      pitch_deck_url: document.getElementById('subPitch').value,
    };
  }

  document.getElementById('submissionForm')?.addEventListener('input', () => {
    hasUnsavedDraft = true;
    setAutosaveLabel('Unsaved Changes...', '#e0a832');
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(async () => {
      if (!hasUnsavedDraft) return;
      setAutosaveLabel('Saving...', '#8899bb');
      const { res, data } = await apiFetch('/api/portal/project/draft', { method: 'POST', body: JSON.stringify(collectProjectPayload()) });
      if (res.status === 409 && data.conflict) {
        setAutosaveLabel(`Conflict: ${data.last_edited_by_name} saved newer changes — reload workspace`, '#e05252');
      } else if (res.ok && data.ok) {
        currentDraftVersion = data.draft_version;
        hasUnsavedDraft = false;
        setAutosaveLabel(`Saved (Draft #${currentDraftVersion})`, '#800020');
      } else {
        setAutosaveLabel('Save Failed', '#e05252');
      }
    }, 1500);
  });

  document.getElementById('submissionForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearTimeout(autosaveTimer);
    const btn = document.getElementById('saveSubBtn');
    const msg = document.getElementById('subStatusMsg');
    btn.disabled = true;
    msg.textContent = 'Submitting version...';
    const { res, data } = await apiFetch('/api/portal/project/submit', { method: 'POST', body: JSON.stringify(collectProjectPayload()) });
    btn.disabled = false;
    if (res.ok && data.ok) {
      msg.style.color = '#800020';
      msg.textContent = `Submitted v${data.version_number}!` + (data.awarded_coins ? ` (+${data.awarded_coins} NX)` : '');
      loadProjectWorkspace();
    } else {
      msg.style.color = '#e05252';
      msg.textContent = data.error || 'Submission failed';
    }
  });

  // ── TICKETS TAB ──────────────────────────────────────────────
  async function loadTicketsTab() {
    const wrap = document.getElementById('ticketPassWrap');
    if (!wrap) return;
    const { res, data } = await apiFetch('/api/portal/tickets');
    const tickets = data.tickets || [];
    if (!res.ok || !tickets.length) {
      wrap.innerHTML = `
        <h3 style="font-family:'Space Grotesk',sans-serif; color:#fff;">No Confirmed Tickets Yet</h3>
        <p style="color:var(--muted); font-size:13px; margin-top:8px;">Tickets are issued only after your event registration and payment are confirmed.</p>
        <button type="button" class="btn-primary" data-tab="events" style="margin-top:16px;">Browse Events</button>
      `;
      return;
    }

    wrap.innerHTML = tickets.map((t, idx) => `
      <div style="padding-bottom:24px; margin-bottom:24px; ${idx < tickets.length - 1 ? 'border-bottom:1px solid var(--border);' : ''}">
        <div class="ticket-header-brand">
          <img src="/images/nexcell-horizontal-dark.svg" alt="NexCell" height="28">
          <span class="status-badge ${t.status === 'active' ? 'active' : 'rejected'}">${esc(t.status.toUpperCase())}</span>
        </div>
        <h3 style="font-family:'Space Grotesk',sans-serif; color:#fff; font-size:18px;">${esc(t.event_title)}</h3>
        <p style="color:var(--muted); font-size:12px; margin-top:3px;">${esc(t.team_name || 'Individual Pass')} · ${esc(t.registration_code)}</p>
        <div class="ticket-qr-frame"><div id="qrcodeCanvas-${idx}"></div></div>
        <div style="font-family:'Space Grotesk',monospace; font-size:13px; font-weight:700; color:var(--lime);">${esc(t.ticket_number)}</div>
        <div class="ticket-meta-grid">
          <div class="ticket-meta-item"><div class="lbl">Venue</div><div class="val">${esc(t.event_location)}</div></div>
          <div class="ticket-meta-item"><div class="lbl">Attendance (${esc((t.attendance_state || 'pending').toUpperCase())})</div><div class="val">${t.checked_in_count} / ${t.total_count} Checked In</div></div>
        </div>
        <div style="margin-top:16px; display:flex; gap:10px; justify-content:center; flex-wrap:wrap;">
          <a href="/ticket?key=${encodeURIComponent(t.ticket_number)}" target="_blank" class="btn-primary">Open Full Ticket Page</a>
          <a href="/ticket?key=${encodeURIComponent(t.ticket_number)}&print=1" target="_blank" class="btn-outline">Save / Print PDF</a>
        </div>
      </div>
    `).join('');
    tickets.forEach((t, idx) => {
      const qrBox = document.getElementById(`qrcodeCanvas-${idx}`);
      if (qrBox && window.QRCode && t.qr_token) {
        new QRCode(qrBox, { text: t.qr_token, width: 160, height: 160, colorDark: '#061431', colorLight: '#ffffff', correctLevel: QRCode.CorrectLevel.H });
      }
    });
  }

  // ── NEXCOIN TAB ──────────────────────────────────────────────
  async function loadNexcoinTab() {
    const { res, data } = await apiFetch('/api/portal/nexcoins');
    if (!res.ok || !data.ok) return;
    document.getElementById('coinBalanceDisplay').textContent = `${data.available_balance || 0} NX`;
    const pendEl = document.getElementById('coinPendingDisplay');
    if (pendEl) pendEl.textContent = `${data.pending_balance || 0} NX Pending · ${data.lifetime_earned || 0} NX Lifetime · ${data.total_redeemed || 0} NX Redeemed`;

    const catGrid = document.getElementById('rewardsCatalogGrid');
    if (catGrid) {
      catGrid.innerHTML = (data.rewards || []).map(r => `
        <div class="reward-card">
          <div>
            <div class="reward-title">${esc(r.title)}</div>
            <div class="reward-desc">${esc(r.description)} (Stock: ${r.stock})</div>
          </div>
          <div class="reward-bottom">
            <span class="reward-cost">${r.cost} NX</span>
            <button type="button" class="btn-primary" onclick="window.redeemReward('${r.id}')" style="font-size:11px; padding:6px 12px;" ${r.stock <= 0 ? 'disabled' : ''}>${r.stock <= 0 ? 'Out of Stock' : 'Redeem'}</button>
          </div>
        </div>
      `).join('');
    }

    const tbody = document.getElementById('coinLedgerTbody');
    if (tbody) {
      tbody.innerHTML = (data.transactions || []).length
        ? data.transactions.map(tx => `
            <tr>
              <td style="color:var(--muted);">${esc(tx.created_at_display)}</td>
              <td><span class="status-badge ${tx.amount > 0 ? 'active' : ''}">${esc(tx.type.replace('_', ' ').toUpperCase())}</span></td>
              <td>${esc(tx.description)}</td>
              <td style="font-weight:700; color:${tx.amount > 0 ? 'var(--lime)' : '#e05252'};">${tx.amount > 0 ? '+' : ''}${tx.amount} NX</td>
              <td style="font-family:'Space Grotesk',monospace;">${tx.balance_after} NX</td>
            </tr>
          `).join('')
        : '<tr><td colspan="5" style="color:var(--muted)">No transactions recorded yet</td></tr>';
    }

    const rdmTbody = document.getElementById('redemptionsTbody');
    if (rdmTbody) {
      rdmTbody.innerHTML = (data.redemptions || []).length
        ? data.redemptions.map(r => `<tr><td><code>${esc(r.redemption_code)}</code></td><td>${esc(r.reward_title)}</td><td><span class="status-badge pending">${esc(r.status.replace('_', ' ').toUpperCase())}</span></td><td>${esc(r.pickup_notes || '—')}</td></tr>`).join('')
        : '<tr><td colspan="4" style="color:var(--muted)">No reward redemptions yet</td></tr>';
    }
  }

  document.getElementById('socialProofForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = document.getElementById('socialProofMsg');
    const { res, data } = await apiFetch('/api/portal/nexcoins/social-proof', {
      method: 'POST',
      body: JSON.stringify({
        platform: document.getElementById('spPlatform').value,
        post_url: document.getElementById('spUrl').value,
        campaign: document.getElementById('spCampaign').value,
        description: document.getElementById('spDesc').value,
      })
    });
    if (res.ok && data.ok) {
      msg.style.color = '#800020';
      msg.textContent = 'Submitted for admin review!';
      e.target.reset();
      loadNexcoinTab();
    } else {
      msg.style.color = '#e05252';
      msg.textContent = data.error || 'Submission failed';
    }
  });

  window.redeemReward = async function (rewardId) {
    if (!confirm('Confirm redemption of this reward with your Nexcoins?')) return;
    const { res, data } = await apiFetch('/api/portal/nexcoins/redeem', { method: 'POST', body: JSON.stringify({ reward_id: rewardId }) });
    if (res.ok && data.ok) {
      alert(`Redeemed "${data.reward_title}" (${data.redemption.redemption_code})!`);
      loadNexcoinTab();
      refreshSharedState();
    } else {
      alert(data.error || 'Redemption failed');
    }
  };

  // ── NOTIFICATIONS TAB ────────────────────────────────────────
  async function loadNotificationsTab() {
    const { res, data } = await apiFetch('/api/portal/notifications');
    const list = document.getElementById('fullNotifsList');
    if (!list) return;
    const items = data.notifications || [];
    list.innerHTML = items.length
      ? items.map(n => `
          <div style="padding:14px; border-bottom:1px solid var(--border); display:flex; justify-content:space-between; align-items:center; gap:12px;">
            <div>
              <div style="font-weight:700; color:#fff; font-size:14px;">${esc(n.title)}</div>
              <div style="font-size:13px; color:var(--cream2); margin-top:3px;">${esc(n.message)}</div>
              <div style="font-size:11px; color:var(--muted); margin-top:4px;">${esc(n.created_at_display)} · ${esc(n.type)}</div>
            </div>
            <div style="display:flex; gap:8px;">
              ${n.link_url ? `<a href="${esc(n.link_url)}" class="btn-outline" style="font-size:11px; padding:5px 10px;">Open</a>` : ''}
              ${!n.is_read ? `<button type="button" class="btn-outline" onclick="window.markNotifRead('${n.id}')" style="font-size:11px; padding:5px 10px;">Mark Read</button>` : ''}
            </div>
          </div>
        `).join('')
      : '<p style="color:var(--muted);">No notifications at this time.</p>';
  }

  window.markNotifRead = async function (id) {
    await apiFetch('/api/portal/notifications/read', { method: 'POST', body: JSON.stringify({ notification_id: id }) });
    loadNotificationsTab();
    refreshSharedState();
  };

  document.getElementById('markAllReadBtn')?.addEventListener('click', async () => {
    await apiFetch('/api/portal/notifications/read-all', { method: 'POST', body: '{}' });
    loadNotificationsTab();
    refreshSharedState();
  });

  // ── LOGOUT ───────────────────────────────────────────────────
  async function handleLogout() {
    try { await apiFetch('/api/auth/logout', { method: 'POST', body: '{}' }); } catch (_) {}
    if (window.supabase) {
      try {
        const cfgR = await fetch('/api/auth/config');
        const cfg = cfgR.ok ? await cfgR.json() : {};
        if (cfg.url && cfg.anonKey) {
          const sb = window.supabase.createClient(cfg.url, cfg.anonKey);
          await sb.auth.signOut({ scope: 'global' });
        }
      } catch (_) {}
    }
    try {
      const toRemove = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && (k.startsWith('sb-') || k.includes('supabase') || k.includes('token') || k.includes('nx_') || k.includes('auth'))) {
          toRemove.push(k);
        }
      }
      toRemove.forEach(k => localStorage.removeItem(k));
      sessionStorage.clear();
      document.cookie = 'nx_session=; Max-Age=0; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT;';
      document.cookie = 'nx_csrf=; Max-Age=0; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT;';
    } catch (_) {}
    window.location.href = '/?logged_out=' + Date.now();
  }
  document.getElementById('sidebarLogoutBtn')?.addEventListener('click', handleLogout);
  document.getElementById('menuLogoutBtn')?.addEventListener('click', handleLogout);
  document.getElementById('settingsLogoutBtn')?.addEventListener('click', handleLogout);

  // ── BOOT ─────────────────────────────────────────────────────
  loadUserSession();
  const initTab = window.location.pathname.replace(/^\/dashboard\/?/, '') || 'overview';
  navigateTab(initTab, false);
})();
