// ══════════════════════════════════════════════════════════════
// NextXL Ideathon Registration Logic
// Google Form-style dynamic fields & verified QR Ticket Pass
// ══════════════════════════════════════════════════════════════

let currentTeamId = '';
let membersCount = 0; // Additional members beyond leader
let minTotalMembers = 3;
let maxTotalMembers = 5;

let activeFormConfig = {
  event: {
    siteTitle: 'NextXL IDEATHON 2025',
    siteSubtitle: 'Mirai School of Technology, Bengaluru',
    eventName: 'NextXL Ideathon 2025',
    eventPlace: 'Mirai Innovation Campus, Bangalore'
  },
  rules: [
    'Team size: Minimum 3, Maximum 5 members (including Leader).',
    'No mandatory gender requirement — anyone can participate.',
    'Idea submission must include a 3-minute video link (YouTube / Drive / public URL).',
    'Leader must upload college ID / bonafide (image).'
  ],
  teamLimits: { minMembers: 3, maxMembers: 5 },
  options: {
    streams: ['CSE', 'ECE', 'AI & ML', 'EEE', 'MECH', 'CIVIL', 'Information Science', 'Other'],
    years: ['1st Year', '2nd Year', '3rd Year', '4th Year'],
    genders: ['Male', 'Female', 'Other']
  },
  customQuestions: []
};

// Generate Unique Team ID (Format: 25 + 4 digits matching ideathon-msottt)
function generateTeamId() {
  const randomNum = Math.floor(1000 + Math.random() * 9000);
  return '25' + randomNum;
}

// ── INITIALIZE ON LOAD ──
document.addEventListener('DOMContentLoaded', async () => {
  currentTeamId = generateTeamId();
  const displayEl = document.getElementById('teamIdDisplay');
  if (displayEl) displayEl.textContent = currentTeamId;

  // 1. Fetch live form configuration & custom questions from admin API
  await fetchLiveFormConfig();

  // 2. Add default members to reach minimum total
  const defaultExtraMembers = Math.max(1, minTotalMembers - 1);
  for (let i = 0; i < defaultExtraMembers; i++) {
    addMemberCard();
  }

  // 3. Attach listeners
  const addBtn = document.getElementById('addMemberBtn');
  if (addBtn) {
    addBtn.addEventListener('click', (e) => {
      e.preventDefault();
      if (getTotalMembers() < maxTotalMembers) {
        addMemberCard();
      } else {
        showError(`Maximum ${maxTotalMembers} total members allowed (Leader + ${maxTotalMembers - 1} members).`);
      }
    });
  }

  const submitBtn = document.getElementById('submitBtn');
  if (submitBtn) {
    submitBtn.addEventListener('click', (e) => {
      e.preventDefault();
      handleSubmitRegistration();
    });
  }
});

// ── FETCH LIVE FORM CONFIG ──
async function fetchLiveFormConfig() {
  try {
    const res = await fetch('/api/form-config');
    if (res.ok) {
      const cfg = await res.json();
      if (cfg && cfg.event) {
        activeFormConfig = cfg;
        applyFormConfig(cfg);
      }
    }
  } catch (err) {
    console.warn('Using default form config (admin API offline):', err);
  }
}

function applyFormConfig(cfg) {
  // 0. Live Status & Out of Date Handler
  const isPreview = (window.IS_ALWAYS_LIVE === true) || 
                    window.location.pathname.includes('/preview/form') || 
                    new URLSearchParams(window.location.search).get('preview') === 'true';
  const isLive = (cfg.isLive !== false);

  const registerBox = document.querySelector('.register-box');
  const outOfDateCard = document.getElementById('formOutOfDateCard');
  const teamIdDisplay = document.querySelector('.team-id-floating');

  if (!isPreview && !isLive) {
    if (registerBox) registerBox.style.display = 'none';
    if (outOfDateCard) outOfDateCard.style.display = 'block';
    if (teamIdDisplay) teamIdDisplay.style.display = 'none';
    return;
  } else {
    if (registerBox) registerBox.style.display = 'block';
    if (outOfDateCard) outOfDateCard.style.display = 'none';
    if (teamIdDisplay) teamIdDisplay.style.display = 'block';
  }

  // 1. Titles & Subtitles
  if (cfg.event) {
    const titleEl = document.getElementById('siteTitle');
    const subEl = document.getElementById('siteSubtitle');
    if (titleEl && cfg.event.siteTitle) titleEl.textContent = cfg.event.siteTitle;
    if (subEl && cfg.event.siteSubtitle) subEl.textContent = cfg.event.siteSubtitle;

    if (cfg.event.logoUrl) {
      const logoEl = document.querySelector('.logo-img');
      if (logoEl) {
        let src = cfg.event.logoUrl;
        if (src.startsWith('images/')) {
          src = '/form/' + src;
        }
        logoEl.src = src;
      }
    }
  }

  // 2. Rules List
  if (cfg.rules && Array.isArray(cfg.rules) && cfg.rules.length > 0) {
    const rulesUl = document.getElementById('rulesUl');
    if (rulesUl) {
      rulesUl.innerHTML = '';
      cfg.rules.forEach(r => {
        const li = document.createElement('li');
        li.textContent = r;
        rulesUl.appendChild(li);
      });
    }
  }

  // 3. Team Limits
  if (cfg.teamLimits) {
    minTotalMembers = parseInt(cfg.teamLimits.minMembers) || 3;
    maxTotalMembers = parseInt(cfg.teamLimits.maxMembers) || 5;
  }

  // 4. Update Leader Dropdowns
  if (cfg.options) {
    if (cfg.options.streams) updateDropdownOptions('leaderStream', cfg.options.streams, 'Select Stream / Department *');
    if (cfg.options.years) updateDropdownOptions('leaderYear', cfg.options.years, 'Select Year *');
    if (cfg.options.genders) updateDropdownOptions('leaderGender', cfg.options.genders, 'Gender *');
  }

  // 5. Render Google Form-style Custom Questions
  renderCustomQuestions(cfg.customQuestions || []);
}

function renderCustomQuestions(questions) {
  const container = document.getElementById('customQuestionsContainer');
  const section = document.getElementById('customQuestionsSection');
  if (!container || !section) return;

  container.innerHTML = '';

  if (!questions || questions.length === 0) {
    section.style.display = 'none';
    return;
  }

  section.style.display = 'block';

  questions.forEach((q, idx) => {
    const group = document.createElement('div');
    group.className = 'input-group';
    group.style.marginBottom = '1.25rem';

    const reqStar = q.required ? ' *' : '';
    const labelHtml = `<label for="${q.id}" style="font-weight: 700; margin-bottom: 0.35rem; display: block;">${escapeHtml(q.label)}${reqStar}</label>`;

    let fieldHtml = '';

    if (q.type === 'textarea') {
      fieldHtml = `
        <textarea id="${q.id}" class="custom-q-field" data-label="${escapeHtml(q.label)}" data-type="textarea" data-required="${q.required ? 'true' : 'false'}" placeholder="${escapeHtml(q.placeholder || '')}" style="min-height: 100px; width: 100%; border: 2px solid #111; border-radius: 8px; padding: 0.85rem;" ${q.required ? 'required' : ''}></textarea>
      `;
    } else if (q.type === 'select') {
      const opts = (q.options || []).map(o => `<option value="${escapeHtml(o)}">${escapeHtml(o)}</option>`).join('');
      fieldHtml = `
        <select id="${q.id}" class="custom-q-field" data-label="${escapeHtml(q.label)}" data-type="select" data-required="${q.required ? 'true' : 'false'}" style="width: 100%; border: 2px solid #111; border-radius: 8px; padding: 0.85rem;" ${q.required ? 'required' : ''}>
          <option value="">${escapeHtml(q.placeholder || 'Select an option *')}</option>
          ${opts}
        </select>
      `;
    } else if (q.type === 'radio') {
      let rHtml = `<div style="display: flex; flex-direction: column; gap: 0.45rem; margin-top: 0.25rem;">`;
      (q.options || []).forEach((opt, optIdx) => {
        rHtml += `
          <label style="display: inline-flex; align-items: center; gap: 0.5rem; font-size: 0.92rem; font-weight: 500; cursor: pointer;">
            <input type="radio" name="${q.id}" value="${escapeHtml(opt)}" class="custom-q-radio" data-qid="${q.id}" data-label="${escapeHtml(q.label)}" data-required="${q.required ? 'true' : 'false'}" style="width: 17px; height: 17px;">
            <span>${escapeHtml(opt)}</span>
          </label>
        `;
      });
      rHtml += `</div>`;
      fieldHtml = rHtml;
    } else if (q.type === 'checkbox') {
      let cHtml = `<div style="display: flex; flex-direction: column; gap: 0.45rem; margin-top: 0.25rem;">`;
      (q.options || []).forEach((opt, optIdx) => {
        cHtml += `
          <label style="display: inline-flex; align-items: center; gap: 0.5rem; font-size: 0.92rem; font-weight: 500; cursor: pointer;">
            <input type="checkbox" name="${q.id}" value="${escapeHtml(opt)}" class="custom-q-checkbox" data-qid="${q.id}" data-label="${escapeHtml(q.label)}" data-required="${q.required ? 'true' : 'false'}" style="width: 17px; height: 17px;">
            <span>${escapeHtml(opt)}</span>
          </label>
        `;
      });
      cHtml += `</div>`;
      fieldHtml = cHtml;
    } else {
      // Default: text, url, number
      const inputType = (q.type === 'url' || q.type === 'number') ? q.type : 'text';
      fieldHtml = `
        <input type="${inputType}" id="${q.id}" class="custom-q-field" data-label="${escapeHtml(q.label)}" data-type="${inputType}" data-required="${q.required ? 'true' : 'false'}" placeholder="${escapeHtml(q.placeholder || '')}" style="width: 100%; border: 2px solid #111; border-radius: 8px; padding: 0.85rem;" ${q.required ? 'required' : ''}>
      `;
    }

    group.innerHTML = labelHtml + fieldHtml;
    container.appendChild(group);
  });
}

function updateDropdownOptions(selectId, optionsList, defaultPlaceholder) {
  const sel = document.getElementById(selectId);
  if (!sel) return;
  const currentVal = sel.value;

  sel.innerHTML = `<option value="">${defaultPlaceholder}</option>`;
  optionsList.forEach(opt => {
    const o = document.createElement('option');
    o.value = opt;
    o.textContent = opt;
    if (opt === currentVal) o.selected = true;
    sel.appendChild(o);
  });
}

function getTotalMembers() {
  return 1 + membersCount; // Leader + dynamic members
}

function updateMemberButtons() {
  const addBtn = document.getElementById('addMemberBtn');
  if (addBtn) {
    if (getTotalMembers() >= maxTotalMembers) {
      addBtn.disabled = true;
      addBtn.style.opacity = '0.5';
      addBtn.style.cursor = 'not-allowed';
    } else {
      addBtn.disabled = false;
      addBtn.style.opacity = '1';
      addBtn.style.cursor = 'pointer';
    }
  }

  const removeButtons = document.querySelectorAll('.btn-remove-member');
  removeButtons.forEach(btn => {
    if (getTotalMembers() <= minTotalMembers) {
      btn.style.display = 'none';
    } else {
      btn.style.display = 'inline-flex';
    }
  });
}

// ── DYNAMIC MEMBERS ──
function addMemberCard() {
  if (getTotalMembers() >= maxTotalMembers) return;
  membersCount++;
  const memberIndex = membersCount + 1;

  const container = document.getElementById('membersContainer');
  if (!container) return;

  const streams = (activeFormConfig.options && activeFormConfig.options.streams) || ['CSE', 'ECE', 'AI & ML', 'EEE', 'MECH', 'CIVIL', 'Other'];
  let streamOptions = '<option value="">Select Stream / Department *</option>';
  streams.forEach(s => { streamOptions += `<option value="${s}">${s}</option>`; });

  const years = (activeFormConfig.options && activeFormConfig.options.years) || ['1st Year', '2nd Year', '3rd Year', '4th Year'];
  let yearOptions = '<option value="">Select Year *</option>';
  years.forEach(y => { yearOptions += `<option value="${y}">${y}</option>`; });

  const genders = (activeFormConfig.options && activeFormConfig.options.genders) || ['Male', 'Female', 'Other'];
  let genderOptions = '<option value="">Gender *</option>';
  genders.forEach(g => { genderOptions += `<option value="${g}">${g}</option>`; });

  const card = document.createElement('div');
  card.className = 'member-card';
  card.id = `memberCard_${membersCount}`;
  card.innerHTML = `
    <div class="member-card-header">
      <span class="member-card-badge">Team Member #${memberIndex}</span>
      <button type="button" class="btn-remove-member" onclick="removeMemberCard(${membersCount})">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
        <span>Remove</span>
      </button>
    </div>
    <div class="member-grid">
      <input type="text" class="mem-name" placeholder="Member Full Name *" required>
      <input type="email" class="mem-email" placeholder="Member Email *" required>
      <input type="text" class="mem-phone" placeholder="Member Phone *" required>
      <select class="mem-stream" required>
        ${streamOptions}
      </select>
      <select class="mem-year" required>
        ${yearOptions}
      </select>
      <select class="mem-gender" required>
        ${genderOptions}
      </select>
    </div>
  `;
  container.appendChild(card);
  updateMemberButtons();
}

function removeMemberCard(id) {
  if (getTotalMembers() <= minTotalMembers) {
    showError(`Minimum ${minTotalMembers} total members required (including Leader).`);
    return;
  }
  const card = document.getElementById(`memberCard_${id}`);
  if (card) {
    card.remove();
    membersCount--;
    const cards = document.querySelectorAll('#membersContainer .member-card');
    cards.forEach((c, idx) => {
      const badge = c.querySelector('.member-card-badge');
      if (badge) badge.textContent = `Team Member #${idx + 2}`;
    });
    updateMemberButtons();
  }
}

// ── VALIDATION & SUBMISSION ──
async function handleSubmitRegistration() {
  clearError();

  const teamName = getVal('teamName');
  const leaderName = getVal('leaderName');
  const leaderEmail = getVal('leaderEmail');
  const leaderPhone = getVal('leaderPhone');
  const leaderStream = getVal('leaderStream');
  const leaderYear = getVal('leaderYear');
  const leaderGender = getVal('leaderGender');
  const leaderLinkedIn = getVal('leaderLinkedIn');
  const leaderGithub = getVal('leaderGithub');
  const leaderCollege = getVal('leaderCollege');
  const leaderUniversity = getVal('leaderUniversity');

  const ideaTitle = getVal('ideaTitle');
  const ideaDesc = getVal('ideaDesc');
  const ideaVideoLink = getVal('ideaVideoLink');

  if (!teamName) return showError('Please enter your Team Name.');
  if (!leaderName) return showError('Please enter Leader Full Name.');
  if (!leaderEmail || !leaderEmail.includes('@')) return showError('Please enter a valid Leader Email.');
  if (!leaderPhone) return showError('Please enter Leader Phone Number.');
  if (!leaderStream) return showError('Please select Leader Stream / Department.');
  if (!leaderYear) return showError('Please select Leader College Year.');
  if (!leaderGender) return showError('Please select Leader Gender.');
  if (!leaderLinkedIn) return showError('Please enter Leader LinkedIn profile URL.');
  if (!leaderCollege) return showError('Please enter College Name.');
  if (!leaderUniversity) return showError('Please enter University Name.');

  // Validate Members
  const memberCards = document.querySelectorAll('#membersContainer .member-card');
  const membersData = [];

  for (let i = 0; i < memberCards.length; i++) {
    const card = memberCards[i];
    const mName = card.querySelector('.mem-name').value.trim();
    const mEmail = card.querySelector('.mem-email').value.trim();
    const mPhone = card.querySelector('.mem-phone').value.trim();
    const mStream = card.querySelector('.mem-stream').value;
    const mYear = card.querySelector('.mem-year').value;
    const mGender = card.querySelector('.mem-gender').value;

    if (!mName || !mEmail || !mPhone || !mStream || !mYear || !mGender) {
      return showError(`Please fill all required fields for Team Member #${i + 2}.`);
    }

    membersData.push({
      member_no: i + 2,
      name: mName,
      email: mEmail,
      phone: mPhone,
      stream: mStream,
      year: mYear,
      gender: mGender
    });
  }

  const total = 1 + membersData.length;
  if (total < minTotalMembers || total > maxTotalMembers) {
    return showError(`Team size must be between ${minTotalMembers} and ${maxTotalMembers} members total.`);
  }

  if (!ideaTitle) return showError('Please enter your Idea Title.');
  if (!ideaDesc) return showError('Please enter a short Idea Description.');
  if (!ideaVideoLink || !ideaVideoLink.startsWith('http')) {
    return showError('Please enter a valid public video link (YouTube, Drive, etc.).');
  }

  // Collect Google Form Creator Custom Responses
  const customResponses = {};
  const customFields = document.querySelectorAll('.custom-q-field');

  for (let i = 0; i < customFields.length; i++) {
    const f = customFields[i];
    const qLabel = f.getAttribute('data-label') || f.id;
    const isReq = f.getAttribute('data-required') === 'true';
    const val = f.value.trim();

    if (isReq && !val) {
      return showError(`Please answer "${qLabel}".`);
    }
    if (val) {
      customResponses[qLabel] = val;
    }
  }

  // Radios
  const radioGroups = {};
  document.querySelectorAll('.custom-q-radio').forEach(r => {
    const qId = r.getAttribute('data-qid');
    const qLabel = r.getAttribute('data-label');
    const isReq = r.getAttribute('data-required') === 'true';
    if (!radioGroups[qId]) radioGroups[qId] = { label: qLabel, required: isReq, value: null };
    if (r.checked) radioGroups[qId].value = r.value;
  });

  for (const qId in radioGroups) {
    const rg = radioGroups[qId];
    if (rg.required && !rg.value) {
      return showError(`Please select an option for "${rg.label}".`);
    }
    if (rg.value) {
      customResponses[rg.label] = rg.value;
    }
  }

  // Checkboxes
  const checkGroups = {};
  document.querySelectorAll('.custom-q-checkbox').forEach(c => {
    const qId = c.getAttribute('data-qid');
    const qLabel = c.getAttribute('data-label');
    const isReq = c.getAttribute('data-required') === 'true';
    if (!checkGroups[qId]) checkGroups[qId] = { label: qLabel, required: isReq, values: [] };
    if (c.checked) checkGroups[qId].values.push(c.value);
  });

  for (const qId in checkGroups) {
    const cg = checkGroups[qId];
    if (cg.required && cg.values.length === 0) {
      return showError(`Please select at least one option for "${cg.label}".`);
    }
    if (cg.values.length > 0) {
      customResponses[cg.label] = cg.values;
    }
  }

  const isCurrentPreview = (window.IS_ALWAYS_LIVE === true) || 
                           window.location.pathname.includes('/preview/form') || 
                           new URLSearchParams(window.location.search).get('preview') === 'true';

  const registrationPayload = {
    isPreview: isCurrentPreview,
    team_id: currentTeamId,
    teamId: currentTeamId,
    submitted_at: new Date().toISOString(),
    createdAt: new Date().toISOString(),
    status: 'pending',
    attendance: false,
    team_name: teamName,
    teamName: teamName,
    leader: {
      name: leaderName,
      email: leaderEmail,
      phone: leaderPhone,
      stream: leaderStream,
      year: leaderYear,
      gender: leaderGender,
      linkedin: leaderLinkedIn,
      github: leaderGithub,
      college: leaderCollege,
      collegeName: leaderCollege,
      university: leaderUniversity,
      universityName: leaderUniversity
    },
    members: membersData,
    idea: {
      title: ideaTitle,
      description: ideaDesc,
      video_link: ideaVideoLink
    },
    custom_responses: customResponses
  };

  const submitBtn = document.getElementById('submitBtn');
  if (submitBtn) {
    submitBtn.textContent = 'Submitting Registration...';
    submitBtn.disabled = true;
  }

  try {
    const existing = JSON.parse(localStorage.getItem('nexcell_registrations') || '[]');
    existing.unshift(registrationPayload);
    localStorage.setItem('nexcell_registrations', JSON.stringify(existing));

    await fetch('/api/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(registrationPayload)
    });
  } catch (err) {
    console.warn('Backend API offline, saved locally:', err);
  }

  // Show Success Modal
  showSuccessReceipt(registrationPayload);

  if (submitBtn) {
    submitBtn.textContent = 'Submit Registration';
    submitBtn.disabled = false;
  }
}

// ── QR TICKET PASS PRESENTATION ──
function showSuccessReceipt(payload) {
  document.getElementById('receiptTeamId').textContent = payload.team_id;
  document.getElementById('receiptTeamName').textContent = payload.team_name;
  document.getElementById('receiptLeader').textContent = payload.leader.name;
  document.getElementById('receiptTotal').textContent = `${1 + payload.members.length} Members`;
  document.getElementById('receiptIdea').textContent = payload.idea.title;

  const eventDetailsEl = document.getElementById('receiptEventDetails');
  if (eventDetailsEl && activeFormConfig.event) {
    eventDetailsEl.textContent = `${activeFormConfig.event.eventName || 'NextXL Ideathon'} · ${activeFormConfig.event.eventPlace || 'Mirai Campus'}`;
  }

  // Set Direct Link to the full QR Ticket page
  const ticketPageUrl = `${window.location.origin}/ticket?team=${payload.team_id}`;
  const btnOpenTicket = document.getElementById('btnOpenOfficialTicket');
  if (btnOpenTicket) {
    btnOpenTicket.href = ticketPageUrl;
  }

  // QR Code points directly to the online Ticket URL
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${encodeURIComponent(ticketPageUrl)}`;

  const qrImg = document.getElementById('receiptQrImage');
  if (qrImg) qrImg.src = qrUrl;

  const qrText = document.getElementById('receiptQrCodeText');
  if (qrText) qrText.textContent = payload.team_id;

  const modal = document.getElementById('successModal');
  if (modal) modal.classList.add('open');
}

function closeSuccessModal() {
  const modal = document.getElementById('successModal');
  if (modal) modal.classList.remove('open');

  currentTeamId = generateTeamId();
  const displayEl = document.getElementById('teamIdDisplay');
  if (displayEl) displayEl.textContent = currentTeamId;
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function downloadReceiptFile() {
  const teamId = document.getElementById('receiptTeamId').textContent;
  const teamName = document.getElementById('receiptTeamName').textContent;
  const leader = document.getElementById('receiptLeader').textContent;
  const idea = document.getElementById('receiptIdea').textContent;

  const content = `================================================
NEXTXL IDEATHON 2025 - OFFICIAL ENTRY PASS
Mirai School of Technology, Bengaluru
================================================
TEAM ID:       ${teamId}
TEAM NAME:     ${teamName}
TEAM LEADER:   ${leader}
IDEA TITLE:    ${idea}
TIMESTAMP:     ${new Date().toLocaleString()}
STATUS:        PENDING REVIEW
TICKET URL:    ${window.location.origin}/ticket?team=${teamId}
================================================
Please preserve this Team ID for all event communications and round presentations.
`;

  const blob = new Blob([content], { type: 'text/plain' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `NextXL-Pass-${teamId}.txt`;
  a.click();
  URL.revokeObjectURL(url);
}

function printReceiptPass() {
  window.print();
}

function showError(msg) {
  const box = document.getElementById('errorBox');
  if (box) {
    box.textContent = msg;
    box.style.display = 'block';
    box.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
}

function clearError() {
  const box = document.getElementById('errorBox');
  if (box) {
    box.textContent = '';
    box.style.display = 'none';
  }
}

function getVal(id) {
  const el = document.getElementById(id);
  return el ? el.value.trim() : '';
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
