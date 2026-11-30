// NexCell Studio Admin Management JS

let siteData = null;

function getAdminCsrf() {
  const m = document.cookie.match(/(?:^|;\s*)nx_csrf=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : '';
}

// ── Server-Side RBAC Auth Gate (replaces client passcode) ──
async function checkAuthStatus() {
  const overlay = document.getElementById('authOverlay');
  const desc = document.getElementById('adminAuthDesc');
  try {
    const res = await fetch('/api/auth/me', { credentials: 'include' });
    const data = res.ok ? await res.json() : {};
    const role = (data.user?.role || '').toLowerCase();
    if (res.ok && data.ok && ['reviewer', 'checkin', 'admin', 'superadmin'].includes(role)) {
      if (overlay) overlay.style.display = 'none';
      return;
    }
    if (overlay) overlay.style.display = 'flex';
    if (res.ok && data.ok && desc) {
      desc.textContent = `Signed in as ${data.user.email} (role: ${role || 'member'}). Staff or Admin role is required.`;
    }
  } catch (_) {
    if (overlay) overlay.style.display = 'flex';
  }
}

async function lockStudio() {
  try {
    await fetch('/api/auth/logout', { method: 'POST', headers: { 'X-CSRF-Token': getAdminCsrf() }, credentials: 'include' });
  } catch (_) {}
  window.location.href = '/?auth=signin&return_to=' + encodeURIComponent('/cell/admin/');
}

// ── Tab Navigation ──
function switchTab(tabId, btnElement) {
  document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
  document.querySelectorAll('.tab-panel').forEach(panel => panel.classList.remove('active'));

  if (btnElement) btnElement.classList.add('active');
  const targetPanel = document.getElementById('tab-' + tabId);
  if (targetPanel) targetPanel.classList.add('active');
}

// ── Load Initial Data ──
async function loadStudioData() {
  try {
    const res = await fetch('/api/site-content?v=' + Date.now(), { cache: 'no-store' });
    if (res.ok) {
      siteData = await res.json();
      localStorage.setItem('nexcell_site_data', JSON.stringify(siteData));
      populateAllTabs();
      return;
    }
  } catch (err) {
    console.warn('Fetch from /api/site-content error:', err);
  }

  // Fallback to browser cache only if network error
  const local = localStorage.getItem('nexcell_site_data');
  if (local) {
    try {
      siteData = JSON.parse(local);
      populateAllTabs();
      showToast('Loaded cached studio data (offline mode)', 'info');
      return;
    } catch (e) {
      console.warn('Could not parse local data:', e);
    }
  }

  showToast('Could not fetch data from Supabase', 'error');
}

function populateAllTabs() {
  if (!siteData) return;
  renderAnnouncements();
  renderHeroTab();
  renderEvents();
  renderMedia();
  renderTeam();
  renderReviews();
  renderThemeTab();
}

// ── 1. Announcements & Ticker ──
function renderAnnouncements() {
  const container = document.getElementById('announcementListContainer');
  if (!container) return;
  container.innerHTML = '';

  const list = siteData.announcements || [];
  list.forEach((item, index) => {
    const row = document.createElement('div');
    row.className = 'form-group';
    row.style.display = 'flex';
    row.style.gap = '0.5rem';
    row.innerHTML = `
      <input type="text" class="form-input announcement-field" value="${escapeHtml(item)}" placeholder="Announcement message">
      <button type="button" class="btn-flat btn-white btn-sm" onclick="removeAnnouncementField(${index})" title="Delete">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
      </button>
    `;
    container.appendChild(row);
  });

  const tickerInput = document.getElementById('tickerWordsInput');
  if (tickerInput && siteData.ticker_words) {
    tickerInput.value = siteData.ticker_words.join(', ');
  }
}

function addAnnouncementField() {
  if (!siteData.announcements) siteData.announcements = [];
  siteData.announcements.push('NEW ANNOUNCEMENT DROP');
  renderAnnouncements();
}

function removeAnnouncementField(index) {
  siteData.announcements.splice(index, 1);
  renderAnnouncements();
}

// ── 2. Hero & Pitch ──
function renderHeroTab() {
  const h = siteData.hero || {};
  setVal('heroManifestoBadge', h.manifesto_badge || 'OUR MANIFESTO');
  setVal('heroHighlight', h.title_highlight || 'FOUNDERS.');
  setVal('heroTitle1', h.title_line1 || 'BORN');
  setVal('heroTitle2', h.title_line2 || 'FROM');
  setVal('heroTitle3', h.title_line3 || 'INNOVATION.');
  setVal('heroTitle4', h.title_line4 || 'REFINED BY');
  setVal('heroDesc', h.description || '');
  setVal('heroImageUrl', h.image || 'images/hero_ideathon.jpg');
  setVal('heroStickerTop', h.sticker_top || 'EST. 2025 · STUDENT LAB');
  setVal('heroStickerBottom', h.sticker_bottom || 'ZERO FLUFF. REAL VENTURES.');
  updateHeroPreview(h.image || 'images/hero_ideathon.jpg');
}

function updateHeroPreview(url) {
  const preview = document.getElementById('heroImagePreview');
  if (preview && url) {
    preview.src = url;
  }
}

// ── 3. Events Manager ──
function renderEvents() {
  const upcomingCont = document.getElementById('upcomingEventsList');
  if (upcomingCont) {
    upcomingCont.innerHTML = '';
    const upEvents = siteData.upcoming_events || [];
    if (upEvents.length === 0) {
      upcomingCont.innerHTML = '<p style="color: var(--text-muted); padding: 0.5rem 0;">No upcoming events added yet.</p>';
    } else {
      upEvents.forEach(evt => {
        const row = document.createElement('div');
        row.className = 'item-card-row';
        row.innerHTML = `
          <div class="item-details">
            <div class="item-text-info">
              <div class="item-title">${escapeHtml(evt.title)}</div>
              <div class="item-meta">${escapeHtml(evt.tag || 'Upcoming')} · ${escapeHtml(evt.date || 'TBD')} · ${escapeHtml(evt.location || 'Campus')}</div>
            </div>
          </div>
          <div class="item-actions">
            <button type="button" class="btn-flat btn-white btn-sm" onclick="editEvent('upcoming', '${evt.id}')">Edit</button>
            <button type="button" class="btn-flat btn-danger btn-sm" onclick="deleteEvent('upcoming', '${evt.id}')">Delete</button>
          </div>
        `;
        upcomingCont.appendChild(row);
      });
    }
  }

  const pastCont = document.getElementById('pastEventsList');
  if (pastCont) {
    pastCont.innerHTML = '';
    const pastEvents = siteData.past_events || [];
    if (pastEvents.length === 0) {
      pastCont.innerHTML = '<p style="color: var(--text-muted); padding: 0.5rem 0;">No past events added yet.</p>';
    } else {
      pastEvents.forEach(evt => {
        const row = document.createElement('div');
        row.className = 'item-card-row';
        const posterUrl = evt.poster || 'images/hero_ideathon.jpg';
        row.innerHTML = `
          <div class="item-details">
            <img src="${escapeHtml(posterUrl)}" alt="Poster" class="item-thumb" onerror="this.src='https://i.ibb.co/LXTydtj1/Nex.png'">
            <div class="item-text-info">
              <div class="item-title">${escapeHtml(evt.title)}</div>
              <div class="item-meta">${escapeHtml(evt.series_tag || 'Completed')} · ${escapeHtml(evt.date || '')}</div>
            </div>
          </div>
          <div class="item-actions">
            <button type="button" class="btn-flat btn-white btn-sm" onclick="editEvent('past', '${evt.id}')">Edit</button>
            <button type="button" class="btn-flat btn-danger btn-sm" onclick="deleteEvent('past', '${evt.id}')">Delete</button>
          </div>
        `;
        pastCont.appendChild(row);
      });
    }
  }
}

function openEventModal(type, eventId = null) {
  document.getElementById('eventFormType').value = type;
  document.getElementById('eventFormId').value = eventId || '';
  const titleEl = document.getElementById('eventModalTitle');

  if (eventId) {
    titleEl.textContent = 'Edit Event';
    const list = type === 'upcoming' ? siteData.upcoming_events : siteData.past_events;
    const evt = list.find(e => e.id === eventId);
    if (evt) {
      setVal('evtTitle', evt.title || '');
      setVal('evtTag', evt.tag || evt.series_tag || '');
      setVal('evtDate', evt.date || '');
      setVal('evtTime', evt.time || '');
      setVal('evtLocation', evt.location || '');
      setVal('evtDesc', evt.description || '');
      const poster = evt.poster || '';
      setVal('evtPoster', poster);
      updateModalPreview(poster, 'evtPosterPreview');
    }
  } else {
    titleEl.textContent = type === 'upcoming' ? 'Add Upcoming Event' : 'Add Past Event';
    setVal('evtTitle', '');
    setVal('evtTag', type === 'upcoming' ? 'Coming Soon' : 'Speaker Series');
    setVal('evtDate', '');
    setVal('evtTime', '');
    setVal('evtLocation', '');
    setVal('evtDesc', '');
    setVal('evtPoster', '');
    updateModalPreview('', 'evtPosterPreview');
  }

  document.getElementById('eventModal').classList.add('open');
}

function editEvent(type, eventId) {
  openEventModal(type, eventId);
}

function deleteEvent(type, eventId) {
  if (!confirm('Are you sure you want to delete this event?')) return;
  if (type === 'upcoming') {
    siteData.upcoming_events = siteData.upcoming_events.filter(e => e.id !== eventId);
  } else {
    siteData.past_events = siteData.past_events.filter(e => e.id !== eventId);
  }
  renderEvents();
  showToast('Event removed', 'info');
}

function saveEventModal() {
  const type = document.getElementById('eventFormType').value;
  const id = document.getElementById('eventFormId').value || ('evt-' + Date.now());
  const title = document.getElementById('evtTitle').value.trim();
  const tag = document.getElementById('evtTag').value.trim();
  const date = document.getElementById('evtDate').value.trim();
  const time = document.getElementById('evtTime').value.trim();
  const location = document.getElementById('evtLocation').value.trim();
  const desc = document.getElementById('evtDesc').value.trim();
  const poster = document.getElementById('evtPoster').value.trim();

  const eventObj = {
    id,
    title,
    date,
    time,
    location,
    description: desc,
    poster: poster || 'images/hero_ideathon.jpg'
  };

  if (type === 'upcoming') {
    eventObj.tag = tag;
    eventObj.subtitle = tag;
    eventObj.perks = ["Live Pitch Arena", "Exclusive Networking", "Founders Keynote"];
    eventObj.instagram_url = "https://www.instagram.com/nexcell_mirai";
    const existingIdx = siteData.upcoming_events.findIndex(e => e.id === id);
    if (existingIdx >= 0) {
      siteData.upcoming_events[existingIdx] = eventObj;
    } else {
      siteData.upcoming_events.unshift(eventObj);
    }
  } else {
    eventObj.series_tag = tag;
    eventObj.highlights = ["100+ Attendees", "Interactive AMA", "Pitch Playbooks"];
    const existingIdx = siteData.past_events.findIndex(e => e.id === id);
    if (existingIdx >= 0) {
      siteData.past_events[existingIdx] = eventObj;
    } else {
      siteData.past_events.unshift(eventObj);
    }
  }

  closeModal('eventModal');
  renderEvents();
  showToast('Event saved successfully', 'success');
}

// ── 4. Media & Gallery ──
function renderMedia() {
  const winnersCont = document.getElementById('winnersListContainer');
  if (winnersCont) {
    winnersCont.innerHTML = '';
    const winners = siteData.winners || [];
    winners.forEach((w, i) => {
      const card = document.createElement('div');
      card.className = 'form-group';
      card.style.background = 'var(--bg-secondary)';
      card.style.border = '2px solid #111';
      card.style.borderRadius = '12px';
      card.style.padding = '1rem';
      card.innerHTML = `
        <label class="form-label"><strong>${escapeHtml(w.place)}</strong></label>
        <div style="display: flex; gap: 0.85rem; align-items: center; margin-bottom: 0.5rem;">
          <img src="${escapeHtml(w.image)}" id="winnerImgPrev_${i}" style="width: 54px; height: 54px; border-radius: 8px; border: 1.5px solid #111; object-fit: cover;">
          <div style="flex: 1;">
            <input type="text" class="form-input winner-team-name" data-index="${i}" value="${escapeHtml(w.team_name)}" placeholder="Team Name">
          </div>
        </div>
        <input type="text" class="form-input winner-img-url" data-index="${i}" value="${escapeHtml(w.image)}" placeholder="Image URL / path" oninput="document.getElementById('winnerImgPrev_${i}').src=this.value">
        <input type="file" accept="image/*" class="form-input" style="margin-top: 0.35rem;" onchange="handleWinnerImgUpload(event, ${i})">
      `;
      winnersCont.appendChild(card);
    });
  }

  const galleryGrid = document.getElementById('galleryGrid');
  if (galleryGrid) {
    galleryGrid.innerHTML = '';
    const photos = siteData.gallery || [];
    photos.forEach((photo, index) => {
      const card = document.createElement('div');
      card.className = 'photo-manager-card';
      card.innerHTML = `
        <img src="${escapeHtml(photo)}" alt="Lookback photo ${index + 1}" onerror="this.src='https://i.ibb.co/LXTydtj1/Nex.png'">
        <button type="button" class="photo-delete-btn" onclick="deleteGalleryPhoto(${index})" title="Delete photo">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
        </button>
      `;
      galleryGrid.appendChild(card);
    });
  }
}

function handleWinnerImgUpload(e, index) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function(evt) {
    siteData.winners[index].image = evt.target.result;
    renderMedia();
  };
  reader.readAsDataURL(file);
}

function deleteGalleryPhoto(index) {
  if (!confirm('Remove this photo from lookback gallery?')) return;
  siteData.gallery.splice(index, 1);
  renderMedia();
  showToast('Photo removed', 'info');
}

function promptAddGalleryUrl() {
  const url = prompt('Enter image URL or path (e.g. images/lookback/...):');
  if (url && url.trim()) {
    if (!siteData.gallery) siteData.gallery = [];
    siteData.gallery.unshift(url.trim());
    renderMedia();
    showToast('Photo added to gallery', 'success');
  }
}

function handleGalleryUpload(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function(evt) {
    if (!siteData.gallery) siteData.gallery = [];
    siteData.gallery.unshift(evt.target.result);
    renderMedia();
    showToast('Photo uploaded and added to gallery', 'success');
  };
  reader.readAsDataURL(file);
}

// ── 5. Team Roster ──
function renderTeam() {
  const container = document.getElementById('teamListContainer');
  if (!container) return;
  container.innerHTML = '';
  const team = siteData.team || [];

  team.forEach(m => {
    const row = document.createElement('div');
    row.className = 'item-card-row';
    const hasIn = Boolean(m.linkedin);
    const hasIg = Boolean(m.instagram);
    const hasGh = Boolean(m.github);
    const socialBadges = [
      hasIn ? '<span class="status-pill status-approved" style="font-size:0.68rem;padding:0.15rem 0.45rem;">LinkedIn</span>' : '',
      hasIg ? '<span class="status-pill status-checkedin" style="font-size:0.68rem;padding:0.15rem 0.45rem;">Instagram</span>' : '',
      hasGh ? '<span class="status-pill status-review" style="font-size:0.68rem;padding:0.15rem 0.45rem;">GitHub</span>' : ''
    ].filter(Boolean).join(' ');

    row.innerHTML = `
      <div class="item-details" style="gap: 1rem; align-items: center;">
        <img src="${escapeHtml(m.image || 'https://i.ibb.co/LXTydtj1/Nex.png')}" alt="${escapeHtml(m.name)}" class="item-thumb" style="width: 52px; height: 52px; border-radius: 6px; object-fit: cover;" onerror="this.src='https://i.ibb.co/LXTydtj1/Nex.png'">
        <div class="item-text-info">
          <div class="item-title" style="font-weight: 800; font-size: 1rem;">${escapeHtml(m.name)}</div>
          <div class="item-meta" style="margin-bottom: 0.25rem;">${escapeHtml(m.role || 'Member')} · Badge: <strong>${escapeHtml(m.badge || 'Member')}</strong></div>
          <div style="display: flex; gap: 0.35rem; align-items: center;">${socialBadges}</div>
        </div>
      </div>
      <div class="item-actions">
        <button type="button" class="btn-flat btn-white btn-sm" onclick="editTeamMember('${m.id}')">Edit</button>
        <button type="button" class="btn-flat btn-danger btn-sm" onclick="deleteTeamMember('${m.id}')">Delete</button>
      </div>
    `;
    container.appendChild(row);
  });
}

function openTeamModal(memberId = null) {
  document.getElementById('teamFormId').value = memberId || '';
  const titleEl = document.getElementById('teamModalTitle');

  if (memberId) {
    titleEl.textContent = 'Edit Team Member';
    const m = siteData.team.find(item => item.id === memberId);
    if (m) {
      setVal('teamName', m.name || '');
      setVal('teamRole', m.role || '');
      setVal('teamBadge', m.badge || 'Member');
      setVal('teamLinkedin', m.linkedin || '');
      setVal('teamInstagram', m.instagram || '');
      setVal('teamGithub', m.github || '');
      setVal('teamBio', m.bio || '');
      setVal('teamTags', Array.isArray(m.tags) ? m.tags.join(', ') : (m.tags || ''));
      setVal('teamImage', m.image || '');
      updateModalPreview(m.image || '', 'teamImagePreview');
    }
  } else {
    titleEl.textContent = 'Add Team Member';
    setVal('teamName', '');
    setVal('teamRole', 'Member');
    setVal('teamBadge', 'Member');
    setVal('teamLinkedin', '');
    setVal('teamInstagram', 'https://www.instagram.com/nexcell_mirai?igsh=MTM4enN2YnlpZTUzOA==');
    setVal('teamGithub', '');
    setVal('teamBio', ',,,,,,to innovation, technical architecture, and student ecosystem cohorts.');
    setVal('teamTags', 'Engineering, Innovation, Builder');
    setVal('teamImage', '');
    updateModalPreview('', 'teamImagePreview');
  }

  document.getElementById('teamModal').classList.add('open');
}

function editTeamMember(id) {
  openTeamModal(id);
}

function deleteTeamMember(id) {
  if (!confirm('Remove this member from team roster?')) return;
  siteData.team = siteData.team.filter(m => m.id !== id);
  renderTeam();
  saveAllContent();
  showToast('Member removed and saved to Supabase', 'info');
}

function saveTeamModal() {
  const id = document.getElementById('teamFormId').value || ('team-' + Date.now());
  const name = document.getElementById('teamName').value.trim();
  const role = document.getElementById('teamRole').value.trim();
  const badge = document.getElementById('teamBadge').value.trim() || 'Member';
  const linkedin = document.getElementById('teamLinkedin').value.trim();
  const instagram = document.getElementById('teamInstagram').value.trim();
  const github = document.getElementById('teamGithub').value.trim();
  const bio = document.getElementById('teamBio').value.trim();
  const rawTags = document.getElementById('teamTags').value.trim();
  const tags = rawTags ? rawTags.split(',').map(t => t.trim()).filter(Boolean) : ['Builder'];
  const image = document.getElementById('teamImage').value.trim() || 'https://i.ibb.co/LXTydtj1/Nex.png';

  const memberObj = { id, name, role, badge, linkedin, instagram, github, bio, tags, image };

  const idx = siteData.team.findIndex(m => m.id === id);
  if (idx >= 0) {
    siteData.team[idx] = memberObj;
  } else {
    siteData.team.push(memberObj);
  }

  closeModal('teamModal');
  renderTeam();
  saveAllContent();
  showToast('Team member saved and published to Supabase!', 'success');
}

// ── 6. Reviews ──
function renderReviews() {
  const container = document.getElementById('reviewsListContainer');
  if (!container) return;
  container.innerHTML = '';
  const reviews = siteData.reviews || [];

  reviews.forEach(r => {
    const row = document.createElement('div');
    row.className = 'item-card-row';
    row.innerHTML = `
      <div class="item-details">
        <div class="item-text-info">
          <div class="item-title">${escapeHtml(r.author)} (${r.rating || 5} Stars)</div>
          <div class="item-meta">${escapeHtml(r.role || 'Student')} · "${escapeHtml(r.text.substring(0, 75))}..."</div>
        </div>
      </div>
      <div class="item-actions">
        <button type="button" class="btn-flat btn-white btn-sm" onclick="editReview('${r.id}')">Edit</button>
        <button type="button" class="btn-flat btn-danger btn-sm" onclick="deleteReview('${r.id}')">Delete</button>
      </div>
    `;
    container.appendChild(row);
  });
}

function openReviewModal(reviewId = null) {
  document.getElementById('reviewFormId').value = reviewId || '';
  const titleEl = document.getElementById('reviewModalTitle');

  if (reviewId) {
    titleEl.textContent = 'Edit Review';
    const r = siteData.reviews.find(item => item.id === reviewId);
    if (r) {
      setVal('revAuthor', r.author || '');
      setVal('revRole', r.role || '');
      setVal('revRating', r.rating || 5);
      setVal('revText', r.text || '');
    }
  } else {
    titleEl.textContent = 'Add Testimonial';
    setVal('revAuthor', '');
    setVal('revRole', '');
    setVal('revRating', 5);
    setVal('revText', '');
  }

  document.getElementById('reviewModal').classList.add('open');
}

function editReview(id) {
  openReviewModal(id);
}

function deleteReview(id) {
  if (!confirm('Delete this review?')) return;
  siteData.reviews = siteData.reviews.filter(r => r.id !== id);
  renderReviews();
  showToast('Review removed', 'info');
}

function saveReviewModal() {
  const id = document.getElementById('reviewFormId').value || ('rev-' + Date.now());
  const author = document.getElementById('revAuthor').value.trim();
  const role = document.getElementById('revRole').value.trim();
  const rating = parseInt(document.getElementById('revRating').value) || 5;
  const text = document.getElementById('revText').value.trim();

  const revObj = { id, author, role, rating, text };
  const idx = siteData.reviews.findIndex(r => r.id === id);
  if (idx >= 0) {
    siteData.reviews[idx] = revObj;
  } else {
    siteData.reviews.unshift(revObj);
  }

  closeModal('reviewModal');
  renderReviews();
  showToast('Review saved successfully', 'success');
}

// ── SAVE & PUBLISH ALL DATA ──
async function saveAllContent() {
  if (!siteData) return;

  // Gather top announcements
  const annInputs = document.querySelectorAll('.announcement-field');
  const annArr = [];
  annInputs.forEach(inp => {
    if (inp.value.trim()) annArr.push(inp.value.trim());
  });
  if (annArr.length > 0) siteData.announcements = annArr;

  // Gather ticker words
  const tickerInp = document.getElementById('tickerWordsInput');
  if (tickerInp && tickerInp.value.trim()) {
    siteData.ticker_words = tickerInp.value.split(',').map(w => w.trim()).filter(Boolean);
  }

  // Gather hero fields
  if (!siteData.hero) siteData.hero = {};
  siteData.hero.manifesto_badge = getVal('heroManifestoBadge');
  siteData.hero.title_highlight = getVal('heroHighlight');
  siteData.hero.title_line1 = getVal('heroTitle1');
  siteData.hero.title_line2 = getVal('heroTitle2');
  siteData.hero.title_line3 = getVal('heroTitle3');
  siteData.hero.title_line4 = getVal('heroTitle4');
  siteData.hero.description = getVal('heroDesc');
  siteData.hero.image = getVal('heroImageUrl');
  siteData.hero.sticker_top = getVal('heroStickerTop');
  siteData.hero.sticker_bottom = getVal('heroStickerBottom');

  // Gather winner team names
  const winnerNameInputs = document.querySelectorAll('.winner-team-name');
  winnerNameInputs.forEach(inp => {
    const idx = parseInt(inp.getAttribute('data-index'));
    if (siteData.winners[idx]) {
      siteData.winners[idx].team_name = inp.value.trim();
    }
  });

  const winnerImgInputs = document.querySelectorAll('.winner-img-url');
  winnerImgInputs.forEach(inp => {
    const idx = parseInt(inp.getAttribute('data-index'));
    if (siteData.winners[idx] && inp.value.trim()) {
      siteData.winners[idx].image = inp.value.trim();
    }
  });

  // Gather theme fields if theme tab inputs exist
  const themeAccent = getVal('themeAccentPrimary');
  if (themeAccent) {
    if (!siteData.theme) siteData.theme = {};
    siteData.theme.accent_primary = themeAccent || '#800020';
    siteData.theme.accent_bright = getVal('themeAccentBright') || '#9f1239';
    siteData.theme.bubble_card_bg = getVal('themeBubbleBg') || '#180408';
    siteData.theme.bg_primary = getVal('themeBgPrimary') || '#0b1f4b';
    siteData.theme.bg_secondary = getVal('themeBgSecondary') || '#061431';
    siteData.theme.text_accent = getVal('themeTextAccent') || '#ffffff';
  }

  // 1. Save to browser localStorage immediately
  localStorage.setItem('nexcell_site_data', JSON.stringify(siteData));

  // 2. Try to save to server disk via POST /api/save
  const saveBtn = document.getElementById('saveAllBtn');
  if (saveBtn) saveBtn.textContent = 'Publishing...';

  try {
    const res = await fetch('/api/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': getAdminCsrf() },
      credentials: 'include',
      body: JSON.stringify(siteData)
    });

    if (res.ok) {
      showToast('Changes Published & Saved to Supabase!', 'success');
      checkServerConnection(false);
    } else if (res.status === 401 || res.status === 403) {
      showToast('Session expired or admin permissions required. Please sign in again.', 'error');
    } else {
      const errData = await res.json().catch(() => ({}));
      showToast(`Error saving: ${errData.error || 'Server error (' + res.status + ')'}`, 'error');
    }
  } catch (err) {
    showToast('Network error: Changes stored in browser cache only', 'info');
    checkServerConnection(false);
  }

  if (saveBtn) {
    saveBtn.innerHTML = `
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>
      <span>Save & Publish</span>
    `;
  }
}

// ── Export / Import Backup ──
function exportDataBackup() {
  if (!siteData) return;
  const jsonStr = JSON.stringify(siteData, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `nexcell-site-content-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('Backup JSON file downloaded', 'success');
}

function importDataBackup(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function(evt) {
    try {
      const imported = JSON.parse(evt.target.result);
      siteData = imported;
      localStorage.setItem('nexcell_site_data', JSON.stringify(siteData));
      populateAllTabs();
      showToast('Data imported successfully!', 'success');
    } catch (err) {
      showToast('Invalid JSON file format', 'error');
    }
  };
  reader.readAsText(file);
}

async function confirmResetDefaults() {
  if (!confirm('Reset all website data back to factory defaults? All custom changes will be cleared.')) return;
  localStorage.removeItem('nexcell_site_data');
  await loadStudioData();
  showToast('Reset to defaults complete', 'info');
}

// ── Generic Image Upload Helper (Uploads directly to Supabase Storage) ──
async function handleImageUpload(event, targetInputId, callback) {
  const file = event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = async function(e) {
    const dataUrl = e.target.result;
    // Show immediate local preview
    if (typeof callback === 'function') {
      callback(dataUrl);
    }
    showToast('Uploading photo to Supabase Storage...', 'info');

    try {
      const res = await fetch('/api/admin/upload-image', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': getAdminCsrf()
        },
        credentials: 'include',
        body: JSON.stringify({
          filename: file.name || ('upload_' + Date.now() + '.jpg'),
          mimeType: file.type || 'image/jpeg',
          dataUrl: dataUrl
        })
      });

      const result = res.ok ? await res.json() : null;
      if (result && result.url) {
        setVal(targetInputId, result.url);
        if (typeof callback === 'function') {
          callback(result.url);
        }
        showToast('Photo uploaded to Supabase Storage successfully!', 'success');
      } else {
        // Fallback to dataUrl if upload endpoint refused
        setVal(targetInputId, dataUrl);
        showToast('Saved locally as Data URL', 'warning');
      }
    } catch (err) {
      console.warn('Direct upload error, falling back to dataUrl:', err);
      setVal(targetInputId, dataUrl);
    }
  };
  reader.readAsDataURL(file);
}

function updateModalPreview(url, previewImgId) {
  const preview = document.getElementById(previewImgId);
  const placeholder = document.getElementById(previewImgId.replace('Preview', 'Placeholder'));
  if (preview) {
    if (url) {
      preview.src = url;
      preview.style.display = 'block';
      if (placeholder) placeholder.style.display = 'none';
    } else {
      preview.style.display = 'none';
      if (placeholder) placeholder.style.display = 'block';
    }
  }
}

function closeModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) modal.classList.remove('open');
}

// ── Toast Utility ──
function showToast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.innerHTML = `
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>
    <span>${escapeHtml(message)}</span>
  `;

  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(10px)';
    setTimeout(() => toast.remove(), 300);
  }, 3200);
}

// ── Helpers ──
function getVal(id) {
  const el = document.getElementById(id);
  return el ? el.value.trim() : '';
}

function setVal(id, val) {
  const el = document.getElementById(id);
  if (el) el.value = val;
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ── 7. Brand Theme & Color Customizer ──
const THEME_PRESETS = {
  maroon: {
    accent_primary: '#800020',
    accent_bright: '#9f1239',
    bubble_card_bg: '#180408',
    bg_primary: '#0b1f4b',
    bg_secondary: '#061431',
    text_accent: '#ffffff'
  },
  crimson: {
    accent_primary: '#a31d1d',
    accent_bright: '#dc2626',
    bubble_card_bg: '#1c0707',
    bg_primary: '#0b1f4b',
    bg_secondary: '#061431',
    text_accent: '#ffffff'
  },
  violet: {
    accent_primary: '#6b21a8',
    accent_bright: '#a855f7',
    bubble_card_bg: '#130624',
    bg_primary: '#0e1738',
    bg_secondary: '#070b1f',
    text_accent: '#ffffff'
  },
  blue: {
    accent_primary: '#1d4ed8',
    accent_bright: '#3b82f6',
    bubble_card_bg: '#05102a',
    bg_primary: '#091838',
    bg_secondary: '#040d21',
    text_accent: '#ffffff'
  },
  emerald: {
    accent_primary: '#047857',
    accent_bright: '#10b981',
    bubble_card_bg: '#021a12',
    bg_primary: '#07241c',
    bg_secondary: '#03140f',
    text_accent: '#ffffff'
  },
  amber: {
    accent_primary: '#b45309',
    accent_bright: '#f59e0b',
    bubble_card_bg: '#200f02',
    bg_primary: '#1a1824',
    bg_secondary: '#0d0c14',
    text_accent: '#ffffff'
  },
  rose: {
    accent_primary: '#9f1239',
    accent_bright: '#f43f5e',
    bubble_card_bg: '#1f040d',
    bg_primary: '#120f2b',
    bg_secondary: '#09081a',
    text_accent: '#ffffff'
  }
};

function renderThemeTab() {
  const t = (siteData && siteData.theme) ? siteData.theme : THEME_PRESETS.maroon;
  setVal('themeAccentPrimary', t.accent_primary || '#800020');
  setVal('themeAccentPrimaryPicker', t.accent_primary || '#800020');

  setVal('themeAccentBright', t.accent_bright || '#9f1239');
  setVal('themeAccentBrightPicker', t.accent_bright || '#9f1239');

  setVal('themeBubbleBg', t.bubble_card_bg || '#180408');
  setVal('themeBubbleBgPicker', t.bubble_card_bg || '#180408');

  setVal('themeBgPrimary', t.bg_primary || '#0b1f4b');
  setVal('themeBgPrimaryPicker', t.bg_primary || '#0b1f4b');

  setVal('themeBgSecondary', t.bg_secondary || '#061431');
  setVal('themeBgSecondaryPicker', t.bg_secondary || '#061431');

  setVal('themeTextAccent', t.text_accent || '#ffffff');
  setVal('themeTextAccentPicker', t.text_accent || '#ffffff');

  updateThemePreview();
}

function syncColorInput(textInputId, val) {
  setVal(textInputId, val);
  updateThemePreview();
}

function syncColorPicker(pickerId, val) {
  if (/^#[0-9A-Fa-f]{6}$/.test(val.trim())) {
    const el = document.getElementById(pickerId);
    if (el) el.value = val.trim();
  }
  updateThemePreview();
}

function updateThemePreview() {
  const p = getVal('themeAccentPrimary') || '#800020';
  const b = getVal('themeAccentBright') || '#9f1239';
  const card = getVal('themeBubbleBg') || '#180408';
  const bg1 = getVal('themeBgPrimary') || '#0b1f4b';
  const bg2 = getVal('themeBgSecondary') || '#061431';
  const txt = getVal('themeTextAccent') || '#ffffff';

  const stage = document.getElementById('themePreviewStage');
  if (stage) stage.style.background = bg1;

  const navbar = document.getElementById('pvNavbar');
  if (navbar) navbar.style.background = bg2;

  const navBadge = document.getElementById('pvNavBadge');
  if (navBadge) {
    navBadge.style.background = p;
    navBadge.style.color = txt;
  }

  const navBtn = document.getElementById('pvNavBtn');
  if (navBtn) {
    navBtn.style.borderColor = b;
    navBtn.style.color = '#f3f1e2';
  }

  const bubble = document.getElementById('pvBubbleCard');
  if (bubble) {
    bubble.style.background = card;
    bubble.style.borderColor = p;
  }

  const bubbleTail = document.getElementById('pvBubbleTail');
  if (bubbleTail) {
    bubbleTail.style.borderTopColor = p;
  }

  const bubblePill = document.getElementById('pvBubblePill');
  if (bubblePill) {
    bubblePill.style.background = p;
    bubblePill.style.color = txt;
  }

  const coachStripe = document.getElementById('pvCoachStripe');
  if (coachStripe) {
    coachStripe.style.background = p;
  }

  const coachPill = document.getElementById('pvCoachPill');
  if (coachPill) {
    coachPill.style.background = p;
    coachPill.style.color = txt;
  }

  const coachWord = document.getElementById('pvCoachWord');
  if (coachWord) {
    coachWord.style.color = p;
  }
}

function applyThemePreset(presetKey) {
  const preset = THEME_PRESETS[presetKey];
  if (!preset) return;
  setVal('themeAccentPrimary', preset.accent_primary);
  setVal('themeAccentPrimaryPicker', preset.accent_primary);

  setVal('themeAccentBright', preset.accent_bright);
  setVal('themeAccentBrightPicker', preset.accent_bright);

  setVal('themeBubbleBg', preset.bubble_card_bg);
  setVal('themeBubbleBgPicker', preset.bubble_card_bg);

  setVal('themeBgPrimary', preset.bg_primary);
  setVal('themeBgPrimaryPicker', preset.bg_primary);

  setVal('themeBgSecondary', preset.bg_secondary);
  setVal('themeBgSecondaryPicker', preset.bg_secondary);

  setVal('themeTextAccent', preset.text_accent);
  setVal('themeTextAccentPicker', preset.text_accent);

  updateThemePreview();
  showToast(`Applied preset: ${presetKey.charAt(0).toUpperCase() + presetKey.slice(1)}`, 'info');
}

function resetThemeDefaults() {
  applyThemePreset('maroon');
  showToast('Reset to Royal Maroon defaults', 'info');
}

function saveThemeFromTab() {
  if (!siteData) siteData = {};
  if (!siteData.theme) siteData.theme = {};

  siteData.theme.accent_primary = getVal('themeAccentPrimary') || '#800020';
  siteData.theme.accent_bright = getVal('themeAccentBright') || '#9f1239';
  siteData.theme.bubble_card_bg = getVal('themeBubbleBg') || '#180408';
  siteData.theme.bg_primary = getVal('themeBgPrimary') || '#0b1f4b';
  siteData.theme.bg_secondary = getVal('themeBgSecondary') || '#061431';
  siteData.theme.text_accent = getVal('themeTextAccent') || '#ffffff';

  saveAllContent();
}

// ── Server Health & Connection Check ──
async function checkServerConnection(isManual = false) {
  const dot = document.getElementById('serverStatusDot');
  const text = document.getElementById('serverStatusText');
  if (text) text.textContent = 'Checking...';
  if (dot) {
    dot.style.background = '#f59e0b';
    dot.style.boxShadow = '0 0 8px rgba(245,158,11,0.6)';
  }

  try {
    const res = await fetch('/api/health', { method: 'GET', credentials: 'include' });
    if (res.ok) {
      if (dot) {
        dot.style.background = '#10b981';
        dot.style.boxShadow = '0 0 8px rgba(16,185,129,0.6)';
      }
      if (text) text.textContent = 'Server Online';
      if (isManual) {
        showToast('Server is 100% online & operational', 'success');
      }
    } else {
      if (dot) {
        dot.style.background = '#ef4444';
        dot.style.boxShadow = '0 0 8px rgba(239,68,68,0.6)';
      }
      if (text) text.textContent = 'Server Issue';
      if (isManual) {
        showToast(`Server returned status ${res.status}`, 'error');
      }
    }
  } catch (err) {
    if (dot) {
      dot.style.background = '#ef4444';
      dot.style.boxShadow = '0 0 8px rgba(239,68,68,0.6)';
    }
    if (text) text.textContent = 'Disconnected';
    if (isManual) {
      showToast('Network error: Cannot reach server', 'error');
    }
  }
}

// ── Initialize on Page Load ──
document.addEventListener('DOMContentLoaded', () => {
  checkAuthStatus();
  loadStudioData();
  checkServerConnection(false);
  setInterval(() => checkServerConnection(false), 30000);
});
