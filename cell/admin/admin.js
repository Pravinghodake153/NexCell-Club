// NexCell Studio Admin Management JS

let siteData = null;

// ── Passcode & Auth Gate ──
function getSavedPasscode() {
  return localStorage.getItem('nexcell_admin_pin') || 'nexcell2026';
}

function checkAuthStatus() {
  const isAuth = sessionStorage.getItem('nexcell_admin_auth') === 'true';
  const overlay = document.getElementById('authOverlay');
  if (isAuth && overlay) {
    overlay.style.display = 'none';
  } else if (overlay) {
    overlay.style.display = 'flex';
  }
}

function handleAdminLogin() {
  const input = document.getElementById('passcodeInput');
  const error = document.getElementById('authError');
  const entered = input.value.trim();

  if (entered === getSavedPasscode()) {
    sessionStorage.setItem('nexcell_admin_auth', 'true');
    const overlay = document.getElementById('authOverlay');
    if (overlay) overlay.style.display = 'none';
    if (error) error.classList.remove('show');
    showToast('Admin Studio Unlocked', 'success');
  } else {
    if (error) error.classList.add('show');
    input.value = '';
    input.focus();
  }
}

function lockStudio() {
  sessionStorage.removeItem('nexcell_admin_auth');
  const overlay = document.getElementById('authOverlay');
  if (overlay) overlay.style.display = 'flex';
  const input = document.getElementById('passcodeInput');
  if (input) {
    input.value = '';
    input.focus();
  }
  showToast('Studio Locked', 'info');
}

function changeAdminPasscode() {
  const newPass = document.getElementById('newPasscodeInput').value.trim();
  const confirmPass = document.getElementById('confirmPasscodeInput').value.trim();

  if (!newPass) {
    showToast('Passcode cannot be empty', 'error');
    return;
  }
  if (newPass !== confirmPass) {
    showToast('Passcodes do not match', 'error');
    return;
  }

  localStorage.setItem('nexcell_admin_pin', newPass);
  document.getElementById('newPasscodeInput').value = '';
  document.getElementById('confirmPasscodeInput').value = '';
  showToast('Admin Passcode Updated Successfully', 'success');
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
  const local = localStorage.getItem('nexcell_site_data');
  if (local) {
    try {
      siteData = JSON.parse(local);
      populateAllTabs();
      return;
    } catch (e) {
      console.warn('Could not parse local data:', e);
    }
  }

  try {
    const res = await fetch('/data/site-content.json?v=' + Date.now());
    if (res.ok) {
      siteData = await res.json();
      populateAllTabs();
    } else {
      showToast('Could not load site-content.json', 'error');
    }
  } catch (err) {
    console.error('Fetch error:', err);
    showToast('Error loading site data', 'error');
  }
}

function populateAllTabs() {
  if (!siteData) return;
  renderAnnouncements();
  renderHeroTab();
  renderEvents();
  renderMedia();
  renderTeam();
  renderReviews();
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
    row.innerHTML = `
      <div class="item-details">
        <img src="${escapeHtml(m.image || 'https://i.ibb.co/LXTydtj1/Nex.png')}" alt="${escapeHtml(m.name)}" class="item-thumb" onerror="this.src='https://i.ibb.co/LXTydtj1/Nex.png'">
        <div class="item-text-info">
          <div class="item-title">${escapeHtml(m.name)}</div>
          <div class="item-meta">${escapeHtml(m.role || 'Member')} · Badge: ${escapeHtml(m.badge || 'Member')}</div>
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
      setVal('teamGithub', m.github || '');
      setVal('teamImage', m.image || '');
      updateModalPreview(m.image || '', 'teamImagePreview');
    }
  } else {
    titleEl.textContent = 'Add Team Member';
    setVal('teamName', '');
    setVal('teamRole', 'Member');
    setVal('teamBadge', 'Member');
    setVal('teamLinkedin', '');
    setVal('teamGithub', '');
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
  showToast('Member removed', 'info');
}

function saveTeamModal() {
  const id = document.getElementById('teamFormId').value || ('team-' + Date.now());
  const name = document.getElementById('teamName').value.trim();
  const role = document.getElementById('teamRole').value.trim();
  const badge = document.getElementById('teamBadge').value.trim() || 'Member';
  const linkedin = document.getElementById('teamLinkedin').value.trim();
  const github = document.getElementById('teamGithub').value.trim();
  const image = document.getElementById('teamImage').value.trim() || 'https://i.ibb.co/LXTydtj1/Nex.png';

  const memberObj = { id, name, role, badge, linkedin, github, image };

  const idx = siteData.team.findIndex(m => m.id === id);
  if (idx >= 0) {
    siteData.team[idx] = memberObj;
  } else {
    siteData.team.unshift(memberObj);
  }

  closeModal('teamModal');
  renderTeam();
  showToast('Team member saved', 'success');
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

  // 1. Save to browser localStorage immediately
  localStorage.setItem('nexcell_site_data', JSON.stringify(siteData));

  // 2. Try to save to server disk via POST /api/save
  const saveBtn = document.getElementById('saveAllBtn');
  if (saveBtn) saveBtn.textContent = 'Publishing...';

  try {
    const res = await fetch('/api/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(siteData)
    });

    if (res.ok) {
      showToast('Changes Published & Saved to Disk!', 'success');
    } else {
      showToast('Saved to browser storage (Backend server offline)', 'info');
    }
  } catch (err) {
    showToast('Saved to browser storage (Local mode)', 'info');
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

// ── Generic Image Upload Helper ──
function handleImageUpload(event, targetInputId, callback) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function(e) {
    const dataUrl = e.target.result;
    setVal(targetInputId, dataUrl);
    if (typeof callback === 'function') {
      callback(dataUrl);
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

// ── Initialize on Page Load ──
document.addEventListener('DOMContentLoaded', () => {
  checkAuthStatus();
  loadStudioData();
});
