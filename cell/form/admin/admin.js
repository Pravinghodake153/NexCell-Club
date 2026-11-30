// ══════════════════════════════════════════════════════════════
// NEXCELL FORM STUDIO — COMPLETE DYNAMIC FORM BUILDER LOGIC
// Zero emojis — pure SVG icons, robust state & autosave
// ══════════════════════════════════════════════════════════════

function getStudioCsrf() {
  const m = document.cookie.match(/(?:^|;\s*)nx_csrf=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : '';
}

// Global State
let allForms = [];
let activeForm = null;
let allSubmissions = [];
let currentAdminView = 'forms'; // 'forms' | 'builder' | 'submissions'
let builderMode = 'canvas'; // 'canvas' | 'preview'
let builderViewport = 'desktop'; // 'desktop' | 'tablet' | 'mobile'

// History Stack for Undo/Redo
let undoStack = [];
let redoStack = [];
const MAX_HISTORY = 30;

// Selection State
let selectedTarget = null; // { type: 'field' | 'section', sectionId, fieldId, parentGroupId }

// Autosave Debouncer
let autosaveTimer = null;
let isSaving = false;

// ── 1. AUTHENTICATION (Server-Side RBAC) ──
async function checkAuth() {
  const overlay = document.getElementById('loginOverlay');
  const msg = document.getElementById('formAdminAuthMsg');
  try {
    const res = await fetch('/api/auth/me', { credentials: 'include' });
    const data = res.ok ? await res.json() : {};
    const role = (data.user?.role || '').toLowerCase();
    if (res.ok && data.ok && ['reviewer', 'checkin', 'admin', 'superadmin'].includes(role)) {
      if (overlay) overlay.style.display = 'none';
      initStudio();
      return;
    }
    if (overlay) overlay.style.display = 'flex';
    if (res.ok && data.ok && msg) {
      msg.textContent = `Signed in as ${data.user.email} (role: ${role || 'member'}). Staff or Admin role is required.`;
    }
  } catch (_) {
    if (overlay) overlay.style.display = 'flex';
  }
}

async function handleLogout() {
  try {
    await fetch('/api/auth/logout', { method: 'POST', headers: { 'X-CSRF-Token': getStudioCsrf() }, credentials: 'include' });
  } catch (_) {}
  window.location.href = '/?auth=signin&return_to=' + encodeURIComponent('/cell/form/admin/');
}

// ── 2. VIEW SWITCHING (REAL-TIME INSTANT TOGGLE) ──
function switchAdminView(view) {
  // If leaving scanner view, stop camera stream
  if (currentAdminView === 'scanner' && view !== 'scanner') {
    stopCameraScanner();
  }

  currentAdminView = view;
  
  // 1. Update tab navigation buttons immediately
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  const btn = document.getElementById(`tabBtn_${view}`);
  if (btn) btn.classList.add('active');

  // 2. Toggle active views immediately
  document.querySelectorAll('.view-panel').forEach(p => p.style.display = 'none');
  const panel = document.getElementById(`view_${view}`);
  if (panel) panel.style.display = 'block';

  // 3. Real-time view state loaders
  if (view === 'forms') {
    renderFormsList();
    loadFormsList();
  } else if (view === 'builder') {
    if (activeForm) {
      renderBuilderWorkspace();
    } else if (allForms && allForms.length > 0) {
      openFormInBuilder(allForms[0].id);
    } else {
      fetch('/api/forms/get')
        .then(r => r.json())
        .then(f => {
          if (f && f.id) {
            activeForm = f;
            renderBuilderWorkspace();
          } else {
            startNewForm();
          }
        })
        .catch(() => {
          startNewForm();
        });
    }
  } else if (view === 'submissions') {
    renderSubmissionsTable();
    loadSubmissions();
  } else if (view === 'scanner') {
    startCameraScanner();
  }
}

// ── Server Health & Connection Check ──
async function checkFormServerConnection(isManual = false) {
  const dot = document.getElementById('formServerStatusDot');
  const text = document.getElementById('formServerStatusText');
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

// ── 3. INITIALIZATION ──
document.addEventListener('DOMContentLoaded', () => {
  checkAuth();
  checkFormServerConnection(false);
  setInterval(() => checkFormServerConnection(false), 30000);
  
  // Bind tab listeners directly for guaranteed real-time responsiveness
  document.getElementById('tabBtn_forms')?.addEventListener('click', (e) => { e.preventDefault(); switchAdminView('forms'); });
  document.getElementById('tabBtn_builder')?.addEventListener('click', (e) => { e.preventDefault(); switchAdminView('builder'); });
  document.getElementById('tabBtn_submissions')?.addEventListener('click', (e) => { e.preventDefault(); switchAdminView('submissions'); });
  document.getElementById('tabBtn_scanner')?.addEventListener('click', (e) => { e.preventDefault(); switchAdminView('scanner'); });
});

async function initStudio() {
  await loadFormsList();
  // Pre-load default form so Visual Form Builder opens instantly
  if (!activeForm && allForms.length > 0) {
    try {
      const defaultItem = allForms.find(f => f.isDefault) || allForms[0];
      const res = await fetch(`/api/forms/get?id=${encodeURIComponent(defaultItem.id)}`);
      if (res.ok) activeForm = await res.json();
    } catch (_) {}
  }
  // Pre-load submissions in background
  await loadSubmissions();

  // Check URL routing for direct scanner view
  const path = window.location.pathname;
  const search = window.location.search;
  if (path.includes('/scan') || search.includes('view=scanner')) {
    switchAdminView('scanner');
  }
}

// ── 4. FORMS MANAGER (API & RENDERING) ──
async function loadFormsList() {
  try {
    const res = await fetch('/api/forms');
    if (res.ok) {
      const data = await res.json();
      allForms = Array.isArray(data) ? data : (data.forms || []);
      renderFormsList();
      populateFormFilterDropdown();
    } else {
      renderFormsList();
    }
  } catch (err) {
    console.error('Error loading forms:', err);
    renderFormsList();
  }
}

function renderFormsList() {
  const container = document.getElementById('formsGridContainer');
  if (!container) return;

  const search = (document.getElementById('formsSearchInput')?.value || '').toLowerCase().trim();
  const filter = document.getElementById('formsStatusFilter')?.value || 'all';

  let filtered = allForms.filter(f => {
    const titleMatch = (f.title || '').toLowerCase().includes(search) || (f.slug || '').toLowerCase().includes(search);
    const statusMatch = (filter === 'all') || (f.status === filter);
    return titleMatch && statusMatch;
  });

  if (filtered.length === 0) {
    container.innerHTML = `
      <div style="grid-column: 1 / -1; text-align: center; padding: 4rem 1.5rem; background: #ffffff; border: 2.5px solid #111; border-radius: 12px; box-shadow: 4px 4px 0 #111;">
        <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#6b7280" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><line x1="9" y1="9" x2="15" y2="15"></line><line x1="15" y1="9" x2="9" y2="15"></line></svg>
        <h3 style="font-family: var(--font-display); font-size: 1.25rem; font-weight: 800; margin-top: 0.75rem;">No forms found</h3>
        <p style="color: var(--text-muted); font-size: 0.9rem; margin-top: 0.25rem;">Try adjusting your search filter or create a new form.</p>
        <button type="button" class="action-btn-sm coral" onclick="startNewForm()" style="margin-top: 1.25rem;">+ Create New Form</button>
      </div>
    `;
    return;
  }

  container.innerHTML = filtered.map(f => {
    const isLive = (f.status === 'published');
    const statusClass = f.status || 'draft';
    const subCount = f.submissionCount || 0;
    const cleanSlug = (f.slug || f.id || '').replace(/^\/+/, '');
    const publicUrl = `/form/${encodeURIComponent(cleanSlug)}`;
    const previewUrl = `/preview/form/${encodeURIComponent(cleanSlug)}`;

    return `
      <div class="form-card-item">
        <div class="form-card-top">
          <div class="form-card-badges">
            <span class="form-status-tag ${statusClass}">
              <span class="save-dot ${isLive ? '' : 'error'}"></span>
              <span>${statusClass}</span>
            </span>
            ${f.isDefault ? '<span class="meta-chip" style="background:#e0f2fe; color:#0369a1; border-color:#0284c7;">PRIMARY / DEFAULT</span>' : ''}
          </div>

          <h3 class="form-card-title">${escapeHtml(f.title || 'Untitled Form')}</h3>
          <p class="form-card-desc">${escapeHtml(f.description || 'No description provided.')}</p>

          <div class="form-card-meta">
            <span class="meta-chip">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle></svg>
              <span>${subCount} Submissions</span>
            </span>
            <span class="meta-chip">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><line x1="3" y1="9" x2="21" y2="9"></line></svg>
              <span>Public: /form/${escapeHtml(cleanSlug)}</span>
            </span>
            <span class="meta-chip" style="background: #eef2ff; color: #4338ca; border-color: #6366f1;">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
              <span>Preview: /preview/form/${escapeHtml(cleanSlug)}</span>
            </span>
          </div>
        </div>

        <div class="form-card-actions">
          <button type="button" class="action-btn-sm coral" onclick="openFormInBuilder('${f.id}')" title="Open visual builder">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path></svg>
            <span>Edit Builder</span>
          </button>

          <a href="${publicUrl}" target="_blank" class="action-btn-sm" title="Open public live form (/form/${escapeHtml(cleanSlug)})">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>
            <span>View Public</span>
          </a>

          <a href="${previewUrl}" target="_blank" class="action-btn-sm" style="background: #eef2ff; color: #1e1b4b; border-color: #111111;" title="Open 24/7 Always-Live Preview (/preview/form/${escapeHtml(cleanSlug)})">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
            <span>Preview (24/7)</span>
          </a>

          <button type="button" class="action-btn-sm" onclick="showFormLinksModal('${escapeHtml(f.title || 'Form')}', '${cleanSlug}')" title="Share and copy links">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="18" cy="5" r="3"></circle><circle cx="6" cy="12" r="3"></circle><circle cx="18" cy="19" r="3"></circle><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line></svg>
            <span>Links</span>
          </button>

          <button type="button" class="action-btn-sm" onclick="duplicateFormById('${f.id}')" title="Make a copy">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
            <span>Duplicate</span>
          </button>

          <button type="button" class="action-btn-sm ${isLive ? 'yellow' : 'green'}" onclick="togglePublishStatusById('${f.id}', ${!isLive})" title="${isLive ? 'Unpublish Form' : 'Publish Form'}">
            <span>${isLive ? 'Unpublish' : 'Publish'}</span>
          </button>

          <button type="button" class="action-btn-sm" onclick="openSubmissionsForForm('${f.id}')" title="View form submissions">
            <span>Submissions (${subCount})</span>
          </button>

          ${!f.isDefault ? `
            <button type="button" class="action-btn-sm" onclick="deleteFormById('${f.id}')" title="Delete form" style="color: #dc2626;">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
            </button>
          ` : ''}
        </div>
      </div>
    `;
  }).join('');
}

// ── 5. FORM CREATION & DEFAULT TEMPLATES ──
function createRichDefaultFormTemplate(newId, title, slug) {
  const ts = Date.now();
  return {
    id: newId,
    slug: slug || `cohort-${ts.toString().slice(-5)}`,
    title: title || 'NexCell Ideathon & Hackathon 2026',
    description: 'Mirai School of Technology, Bengaluru – Flagship Innovation Cohort Registration',
    status: 'draft',
    isDefault: false,
    version: 1,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    settings: {
      isLive: true,
      multiPage: false,
      allowSubmissions: true,
      submissionLimit: 500,
      oneSubmissionPerEmail: true,
      closedMessage: 'Form is out of date. Check NexCell updates and events section.',
      submitButtonText: 'Submit Team Registration',
      logoUrl: '/form/images/Mirai-logo.jpeg',
      eventDate: '2026-03-15',
      eventTime: '09:30 AM',
      eventVenue: 'Mirai Innovation Campus, Bangalore',
      theme: {
        primaryColor: '#ff4359',
        fontFamily: 'Space Grotesk, Inter, sans-serif'
      }
    },
    sections: [
      {
        id: `sec_${ts}_rules`,
        title: 'Important Guidelines & Rules',
        description: 'Please review the official competition rules before starting your application.',
        order: 1,
        fields: [
          {
            id: 'rules_notice',
            type: 'info',
            label: 'Ideathon Competition Rules',
            content: '• Team size: Minimum 3, Maximum 5 members (including Captain/Leader).\n• No mandatory gender requirement — anyone can participate.\n• Idea submission must include a 3-minute video link (YouTube / Google Drive / public URL).\n• Leader must upload college ID / bonafide certificate for verification.',
            variant: 'warning',
            width: '100%'
          }
        ]
      },
      {
        id: `sec_${ts}_leader`,
        title: 'Team Captain & College Details',
        description: 'Primary point of contact for project evaluation and live communications.',
        order: 2,
        fields: [
          {
            id: 'team_name',
            type: 'text',
            label: 'Team Name',
            placeholder: 'Enter your team or startup name',
            required: true,
            width: '100%',
            validation: { minLength: 2, maxLength: 80 }
          },
          {
            id: 'leader_name',
            type: 'text',
            label: 'Leader Full Name',
            placeholder: 'Team Captain full name',
            required: true,
            width: '50%'
          },
          {
            id: 'leader_email',
            type: 'email',
            label: 'Leader Email Address',
            placeholder: 'captain@example.com',
            required: true,
            width: '50%'
          },
          {
            id: 'leader_phone',
            type: 'phone',
            label: 'Leader Phone Number',
            placeholder: '+91 98765 43210',
            required: true,
            width: '50%'
          },
          {
            id: 'leader_gender',
            type: 'dropdown',
            label: 'Leader Gender',
            placeholder: 'Select Gender',
            options: ['Male', 'Female', 'Other'],
            required: true,
            width: '50%'
          },
          {
            id: 'leader_stream',
            type: 'dropdown',
            label: 'Stream / Department',
            placeholder: 'Select Stream',
            options: ['CSE', 'ECE', 'AI & ML', 'EEE', 'MECH', 'CIVIL', 'Information Science', 'Biotechnology', 'Other'],
            required: true,
            width: '50%'
          },
          {
            id: 'leader_year',
            type: 'dropdown',
            label: 'College Year',
            placeholder: 'Select Year',
            options: ['1st Year', '2nd Year', '3rd Year', '4th Year'],
            required: true,
            width: '50%'
          },
          {
            id: 'leader_college',
            type: 'text',
            label: 'College / Institute Name',
            placeholder: 'e.g. Mirai School of Technology',
            required: true,
            width: '50%'
          },
          {
            id: 'leader_university',
            type: 'text',
            label: 'Affiliated University',
            placeholder: 'e.g. VTU, Autonomous, Deemed',
            required: true,
            width: '50%'
          },
          {
            id: 'leader_linkedin',
            type: 'url',
            label: 'Leader LinkedIn URL',
            placeholder: 'https://linkedin.com/in/...',
            required: true,
            width: '50%'
          },
          {
            id: 'leader_github',
            type: 'url',
            label: 'Leader GitHub / Portfolio URL',
            placeholder: 'https://github.com/...',
            required: false,
            width: '50%'
          },
          {
            id: 'leader_id_card',
            type: 'file',
            label: 'Upload College ID / Bonafide (Image or PDF)',
            description: 'Upload a clear photo or PDF scan of your student ID card (Max 5 MB)',
            allowedExtensions: ['jpg', 'jpeg', 'png', 'pdf'],
            maxFileSizeMb: 5,
            required: true,
            width: '100%'
          }
        ]
      },
      {
        id: `sec_${ts}_members`,
        title: 'Additional Team Members',
        description: 'Add 2 to 4 teammates to complete your squad (Total team size: 3-5 members including Captain).',
        order: 3,
        fields: [
          {
            id: 'team_members',
            type: 'repeatable_group',
            label: 'Team Member',
            description: 'Provide contact and academic details for each additional teammate.',
            minEntries: 2,
            maxEntries: 4,
            defaultEntries: 2,
            addLabel: '+ Add Team Member',
            removeLabel: 'Remove Member',
            required: true,
            width: '100%',
            fields: [
              { id: 'mem_name', type: 'text', label: 'Full Name', placeholder: 'Teammate Full Name', required: true, width: '50%' },
              { id: 'mem_email', type: 'email', label: 'Email Address', placeholder: 'member@example.com', required: true, width: '50%' },
              { id: 'mem_phone', type: 'phone', label: 'Phone Number', placeholder: '+91 98765 43210', required: true, width: '50%' },
              { id: 'mem_gender', type: 'dropdown', label: 'Gender', placeholder: 'Select Gender', options: ['Male', 'Female', 'Other'], required: true, width: '50%' },
              { id: 'mem_stream', type: 'dropdown', label: 'Stream / Department', placeholder: 'Select Stream', options: ['CSE', 'ECE', 'AI & ML', 'EEE', 'MECH', 'CIVIL', 'Information Science', 'Biotechnology', 'Other'], required: true, width: '50%' },
              { id: 'mem_year', type: 'dropdown', label: 'College Year', placeholder: 'Select Year', options: ['1st Year', '2nd Year', '3rd Year', '4th Year'], required: true, width: '50%' }
            ]
          }
        ]
      },
      {
        id: `sec_${ts}_idea`,
        title: 'Project & Startup Idea Details',
        description: 'Explain the innovative solution your team wants to build.',
        order: 4,
        fields: [
          { id: 'idea_title', type: 'text', label: 'Idea / Startup Title', placeholder: 'e.g. AI-Powered Smart Farming Drone', required: true, width: '100%' },
          { id: 'idea_pitch', type: 'textarea', label: 'Short Pitch Summary', placeholder: 'Describe what you are building in 2-3 concise sentences...', required: true, width: '100%', validation: { maxLength: 1000 } },
          { id: 'idea_video_link', type: 'url', label: '3-Minute Video Pitch Link (YouTube / Google Drive)', placeholder: 'https://youtube.com/watch?v=...', required: true, width: '100%' },
          { id: 'q_problem_statement', type: 'textarea', label: 'Detailed Problem Statement & Market Opportunity', placeholder: 'Explain the exact pain point your team is solving...', required: true, width: '100%' },
          { id: 'q_startup_stage', type: 'dropdown', label: 'Current Project / Startup Stage', placeholder: 'Select stage', options: ['Idea on Paper', 'Working Wireframe / Figma', 'Functional MVP / Code Prototype', 'Pilot Testing with Early Users'], required: true, width: '50%' },
          {
            id: 'q_prototype_link',
            type: 'url',
            label: 'Prototype / GitHub / Figma URL',
            placeholder: 'https://github.com/... or https://figma.com/...',
            required: false,
            width: '50%',
            conditional: {
              action: 'show',
              conjunction: 'AND',
              rules: [{ field: 'q_startup_stage', operator: 'not_equals', value: 'Idea on Paper' }]
            }
          },
          { id: 'q_tech_stack', type: 'text', label: 'Primary Technologies / Hardware Used', placeholder: 'e.g. Python, Flutter, Arduino, OpenCV, React', required: false, width: '100%' }
        ]
      },
      {
        id: `sec_${ts}_declaration`,
        title: 'Terms, Declaration & Fee',
        description: 'Final verification before team registration pass generation.',
        order: 5,
        fields: [
          { id: 'fee_payment', type: 'payment', label: 'Registration Fee Status', description: 'Official Team Registration Fee: ₹340 per team for NexCell Ideathon 2026.', amount: 340, currency: 'INR', isRequired: true, upiId: 'nexcell@icici', instructions: 'Scan the UPI QR code or pay to UPI ID nexcell@icici. Enter your 12-digit UTR reference number and upload the payment confirmation screenshot.', width: '100%' },
          { id: 'terms_accepted', type: 'terms', label: 'Agreement to Rules and Code of Conduct', termsText: 'I hereby confirm that all team details and project submissions are original work. We agree to abide by the NexCell Ideathon Code of Conduct and attend all scheduled mentoring sessions.', required: true, width: '100%' }
        ]
      }
    ]
  };
}

function startNewForm() {
  const newId = `form_${Date.now()}`;
  activeForm = createRichDefaultFormTemplate(newId, 'New Innovation Challenge Registration');

  undoStack = [];
  redoStack = [];
  selectedTarget = null;
  
  // Directly activate builder view
  currentAdminView = 'builder';
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  document.getElementById('tabBtn_builder')?.classList.add('active');
  document.querySelectorAll('.view-panel').forEach(p => p.style.display = 'none');
  const builderPanel = document.getElementById('view_builder');
  if (builderPanel) builderPanel.style.display = 'block';

  renderBuilderWorkspace();
  saveFormToServer(false);
}

async function openFormInBuilder(formId) {
  try {
    const res = await fetch(`/api/forms/get?id=${encodeURIComponent(formId)}`);
    if (res.ok) {
      activeForm = await res.json();
      undoStack = [];
      redoStack = [];
      selectedTarget = null;
      
      // Directly activate builder view
      currentAdminView = 'builder';
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      document.getElementById('tabBtn_builder')?.classList.add('active');
      document.querySelectorAll('.view-panel').forEach(p => p.style.display = 'none');
      const builderPanel = document.getElementById('view_builder');
      if (builderPanel) builderPanel.style.display = 'block';

      renderBuilderWorkspace();
    }
  } catch (err) {
    console.error('Error opening form in builder:', err);
  }
}

async function duplicateFormById(formId) {
  try {
    const res = await fetch('/api/forms/duplicate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': getStudioCsrf() },
      credentials: 'include',
      body: JSON.stringify({ id: formId })
    });
    if (res.ok) {
      showToast('Form duplicated successfully!');
      await loadFormsList();
    }
  } catch (err) {
    console.error('Error duplicating form:', err);
  }
}

async function togglePublishStatusById(formId, makeLive) {
  try {
    const res = await fetch('/api/forms/publish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': getStudioCsrf() },
      credentials: 'include',
      body: JSON.stringify({ id: formId, isLive: makeLive, status: makeLive ? 'published' : 'closed' })
    });
    if (res.ok) {
      showToast(makeLive ? 'Form published live!' : 'Form unpublished (closed).');
      await loadFormsList();
      if (activeForm && activeForm.id === formId) {
        activeForm.status = makeLive ? 'published' : 'closed';
        if (activeForm.settings) activeForm.settings.isLive = makeLive;
        updateBuilderPublishButton();
      }
    }
  } catch (err) {
    console.error('Error toggling publish status:', err);
  }
}

async function deleteFormById(formId) {
  if (!confirm('Are you sure you want to permanently delete this form? Existing submissions will remain archived.')) return;
  try {
    const res = await fetch('/api/forms/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': getStudioCsrf() },
      credentials: 'include',
      body: JSON.stringify({ id: formId })
    });
    if (res.ok) {
      showToast('Form deleted.');
      if (activeForm && activeForm.id === formId) {
        activeForm = null;
      }
      await loadFormsList();
    }
  } catch (err) {
    console.error('Error deleting form:', err);
  }
}

function openSubmissionsForForm(formId) {
  switchAdminView('submissions');
  const sel = document.getElementById('submissionFormFilter');
  if (sel) {
    sel.value = formId;
    renderSubmissionsTable();
  }
}

function exitBuilderToFormsList() {
  switchAdminView('forms');
}

// ── 6. BUILDER WORKSPACE (TOOLBAR, UNDO/REDO, VIEWPORT) ──
function renderBuilderWorkspace() {
  if (!activeForm) return;

  const titleInput = document.getElementById('builderFormTitle');
  if (titleInput) titleInput.value = activeForm.title || 'Untitled Form';

  const tabLabel = document.getElementById('tabBuilderLabel');
  if (tabLabel) tabLabel.textContent = `Builder: ${activeForm.title || 'Untitled Form'}`;

  updateBuilderPublishButton();
  updateUndoRedoButtons();
  setSaveIndicator('saved');

  if (builderMode === 'preview') {
    renderInteractivePreview();
  } else {
    renderCanvas();
    renderPropertiesPanel();
  }
}

function handleFormTitleChange(newTitle) {
  pushHistorySnapshot();
  activeForm.title = newTitle;
  scheduleAutosave();
}

function setSaveIndicator(state) {
  const dot = document.getElementById('saveIndicatorDot');
  const text = document.getElementById('saveIndicatorText');
  if (!dot || !text) return;

  if (state === 'saving') {
    dot.className = 'save-dot saving';
    text.textContent = 'Saving...';
  } else if (state === 'error') {
    dot.className = 'save-dot error';
    text.textContent = 'Save Error';
  } else {
    dot.className = 'save-dot';
    text.textContent = 'Saved';
  }
}

function scheduleAutosave() {
  setSaveIndicator('saving');
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(() => {
    saveFormToServer(true);
  }, 1200);
}

async function saveFormToServer(silent = false) {
  if (!activeForm) return;
  isSaving = true;
  try {
    activeForm.updatedAt = new Date().toISOString();
    const res = await fetch('/api/forms/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': getStudioCsrf() },
      credentials: 'include',
      body: JSON.stringify(activeForm)
    });
    if (res.ok) {
      setSaveIndicator('saved');
      if (!silent) showToast('Form saved successfully!');
    } else {
      setSaveIndicator('error');
    }
  } catch (err) {
    console.error('Failed to save form:', err);
    setSaveIndicator('error');
  } finally {
    isSaving = false;
  }
}

// ── 7. HISTORY MANAGEMENT (UNDO / REDO) ──
function pushHistorySnapshot() {
  if (!activeForm) return;
  undoStack.push(JSON.stringify(activeForm));
  if (undoStack.length > MAX_HISTORY) undoStack.shift();
  redoStack = [];
  updateUndoRedoButtons();
}

function handleUndo() {
  if (undoStack.length === 0) return;
  redoStack.push(JSON.stringify(activeForm));
  const prevState = undoStack.pop();
  activeForm = JSON.parse(prevState);
  updateUndoRedoButtons();
  renderBuilderWorkspace();
  scheduleAutosave();
}

function handleRedo() {
  if (redoStack.length === 0) return;
  undoStack.push(JSON.stringify(activeForm));
  const nextState = redoStack.pop();
  activeForm = JSON.parse(nextState);
  updateUndoRedoButtons();
  renderBuilderWorkspace();
  scheduleAutosave();
}

function updateUndoRedoButtons() {
  const undoBtn = document.getElementById('undoBtn');
  const redoBtn = document.getElementById('redoBtn');
  if (undoBtn) undoBtn.disabled = (undoStack.length === 0);
  if (redoBtn) redoBtn.disabled = (redoStack.length === 0);
}

// ── 8. VIEWPORT SWITCHER ──
function setBuilderViewport(viewport) {
  builderViewport = viewport;
  const frame = document.getElementById('viewportSimulatorFrame');
  if (frame) {
    frame.className = `viewport-simulator-frame ${viewport === 'desktop' ? '' : viewport}`;
  }

  document.querySelectorAll('.viewport-btn').forEach(b => b.classList.remove('active'));
  const activeBtn = document.getElementById(`vp${viewport.charAt(0).toUpperCase() + viewport.slice(1)}`);
  if (activeBtn) activeBtn.classList.add('active');
}

// ── 9. MODE TOGGLE (CANVAS VS INTERACTIVE PREVIEW) ──
function toggleBuilderPreviewMode() {
  const canvasWrap = document.getElementById('builderCanvasWrap');
  const previewWrap = document.getElementById('builderInteractivePreviewWrap');
  const label = document.getElementById('modeToggleLabel');
  const toolbox = document.getElementById('builderToolbox');
  const props = document.getElementById('builderPropertiesPanel');

  if (builderMode === 'canvas') {
    builderMode = 'preview';
    if (label) label.textContent = 'Back to Canvas Mode';
    if (canvasWrap) canvasWrap.style.display = 'none';
    if (previewWrap) previewWrap.style.display = 'block';
    if (toolbox) toolbox.style.opacity = '0.5';
    if (props) props.style.opacity = '0.5';
    renderInteractivePreview();
  } else {
    builderMode = 'canvas';
    if (label) label.textContent = 'Live Interactive Preview';
    if (canvasWrap) canvasWrap.style.display = 'block';
    if (previewWrap) previewWrap.style.display = 'none';
    if (toolbox) toolbox.style.opacity = '1';
    if (props) props.style.opacity = '1';
    renderCanvas();
    renderPropertiesPanel();
  }
}

function updateBuilderPublishButton() {
  const btn = document.getElementById('builderPublishBtn');
  const label = document.getElementById('builderPublishBtnLabel');
  if (!btn || !label || !activeForm) return;

  const isLive = (activeForm.status === 'published');
  if (isLive) {
    btn.className = 'action-btn-sm yellow';
    label.textContent = 'Unpublish (Close)';
  } else {
    btn.className = 'action-btn-sm green';
    label.textContent = 'Publish Live';
  }
}

async function togglePublishFromBuilder() {
  if (!activeForm) return;
  const isLive = (activeForm.status === 'published');
  await togglePublishStatusById(activeForm.id, !isLive);
}

// ── 10. MAIN CANVAS RENDERING ──
function renderCanvas() {
  const container = document.getElementById('canvasSectionsContainer');
  if (!container || !activeForm) return;

  if (!activeForm.sections) activeForm.sections = [];

  container.innerHTML = activeForm.sections.map((sec, secIndex) => {
    const isSecSelected = selectedTarget && selectedTarget.type === 'section' && selectedTarget.sectionId === sec.id;

    return `
      <div class="canvas-section-card ${isSecSelected ? 'selected' : ''}" id="canvasSec_${sec.id}" onclick="selectSection('${sec.id}', event)">
        <div class="canvas-section-header">
          <div class="canvas-section-title-wrap">
            <span class="section-order-badge">SEC ${secIndex + 1}</span>
            <input type="text" class="canvas-section-title-input" value="${escapeHtml(sec.title || 'Untitled Section')}" 
              placeholder="Section Title" oninput="updateSectionTitle('${sec.id}', this.value)" onclick="event.stopPropagation()">
          </div>

          <div class="canvas-section-actions">
            <button type="button" class="field-action-icon-btn" onclick="moveSection('${sec.id}', -1, event)" title="Move section up" ${secIndex === 0 ? 'disabled' : ''}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="18 15 12 9 6 15"></polyline></svg>
            </button>
            <button type="button" class="field-action-icon-btn" onclick="moveSection('${sec.id}', 1, event)" title="Move section down" ${secIndex === activeForm.sections.length - 1 ? 'disabled' : ''}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"></polyline></svg>
            </button>
            <button type="button" class="field-action-icon-btn" onclick="duplicateSection('${sec.id}', event)" title="Duplicate section">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
            </button>
            <button type="button" class="field-action-icon-btn" onclick="deleteSection('${sec.id}', event)" title="Delete section" style="color: #dc2626;">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
            </button>
          </div>
        </div>

        <div class="canvas-section-body">
          <p style="font-size: 0.82rem; color: var(--text-muted); margin-bottom: 0.85rem;">
            ${escapeHtml(sec.description || 'No section description.')}
          </p>

          <div class="canvas-fields-container" id="fieldsContainer_${sec.id}" ondragover="handleCanvasDragOver(event)" ondrop="handleCanvasDrop(event, '${sec.id}')">
            ${renderSectionFields(sec)}
          </div>
        </div>
      </div>
    `;
  }).join('');
}

function renderSectionFields(sec) {
  if (!sec.fields || sec.fields.length === 0) {
    return `
      <div class="canvas-drop-hint" onclick="selectSection('${sec.id}', event)">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
        <span>Click an element in the toolbox or drag it here to add questions.</span>
      </div>
    `;
  }

  return sec.fields.map((f, fieldIdx) => {
    if (f.type === 'repeatable_group') {
      return renderRepeatableGroupCard(sec, f, fieldIdx);
    }

    const isSelected = selectedTarget && selectedTarget.type === 'field' && selectedTarget.fieldId === f.id;
    const widthClass = f.width === '50%' ? 'w-50' : (f.width === '33%' ? 'w-33' : 'w-100');
    const hasLogic = f.conditional && f.conditional.rules && f.conditional.rules.length > 0;

    return `
      <div class="canvas-field-card ${widthClass} ${isSelected ? 'selected' : ''}" 
        id="canvasField_${f.id}" 
        draggable="true" 
        ondragstart="handleFieldDragStart(event, '${sec.id}', '${f.id}')"
        onclick="selectField('${sec.id}', '${f.id}', null, event)">
        
        <div class="field-top-meta">
          <div style="display: flex; align-items: center; gap: 0.4rem;">
            <span class="field-type-pill">
              ${getFieldTypeIcon(f.type)}
              <span>${f.type}</span>
            </span>
            <span class="meta-chip" style="font-size: 0.65rem; padding: 0.1rem 0.35rem;">${f.width || '100%'}</span>
            ${hasLogic ? '<span class="meta-chip" style="background:#fef3c7; color:#b45309; font-size: 0.65rem;">IF-LOGIC</span>' : ''}
          </div>

          <div class="field-card-actions" onclick="event.stopPropagation()">
            <button type="button" class="field-action-icon-btn" onclick="moveField('${sec.id}', '${f.id}', -1)" title="Move field up" ${fieldIdx === 0 ? 'disabled' : ''}>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="18 15 12 9 6 15"></polyline></svg>
            </button>
            <button type="button" class="field-action-icon-btn" onclick="moveField('${sec.id}', '${f.id}', 1)" title="Move field down" ${fieldIdx === sec.fields.length - 1 ? 'disabled' : ''}>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"></polyline></svg>
            </button>
            <button type="button" class="field-action-icon-btn" onclick="duplicateField('${sec.id}', '${f.id}')" title="Duplicate field">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
            </button>
            <button type="button" class="field-action-icon-btn" onclick="deleteField('${sec.id}', '${f.id}')" title="Delete field" style="color: #dc2626;">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
            </button>
          </div>
        </div>

        <div class="field-card-label">
          <span>${escapeHtml(f.label || 'Field Label')}</span>
          ${f.required ? '<span class="required-asterisk">*</span>' : ''}
        </div>

        ${renderFieldPreviewInput(f)}
      </div>
    `;
  }).join('');
}

function renderRepeatableGroupCard(sec, group, fieldIdx) {
  const isSelected = selectedTarget && selectedTarget.type === 'field' && selectedTarget.fieldId === group.id;
  const subfields = group.fields || [];

  return `
    <div class="canvas-repeatable-card ${isSelected ? 'selected' : ''}" 
      id="canvasField_${group.id}" 
      onclick="selectField('${sec.id}', '${group.id}', null, event)">
      
      <div class="repeatable-head">
        <div style="display: flex; align-items: center; gap: 0.6rem;">
          <span class="repeatable-badge">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>
            <span>REPEATABLE GROUP (${group.minEntries || 2} to ${group.maxEntries || 4} entries)</span>
          </span>
          <span style="font-family: var(--font-display); font-weight: 800; font-size: 0.95rem;">
            ${escapeHtml(group.label || 'Team Member')}
          </span>
        </div>

        <div class="field-card-actions" onclick="event.stopPropagation()">
          <button type="button" class="field-action-icon-btn" onclick="moveField('${sec.id}', '${group.id}', -1)">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="18 15 12 9 6 15"></polyline></svg>
          </button>
          <button type="button" class="field-action-icon-btn" onclick="moveField('${sec.id}', '${group.id}', 1)">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <button type="button" class="field-action-icon-btn" onclick="deleteField('${sec.id}', '${group.id}')" style="color: #dc2626;">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
          </button>
        </div>
      </div>

      <p style="font-size: 0.8rem; color: #92400e; margin-bottom: 0.75rem;">
        ${escapeHtml(group.description || 'Each participant entry will contain the following fields:')}
      </p>

      <!-- Repeatable Subfields -->
      <div class="repeatable-subfields-container">
        ${subfields.map((sub, sIdx) => {
          const isSubSelected = selectedTarget && selectedTarget.fieldId === sub.id;
          return `
            <div class="canvas-field-card ${sub.width === '50%' ? 'w-50' : 'w-100'} ${isSubSelected ? 'selected' : ''}" 
              style="background: #ffffff; padding: 0.6rem 0.75rem;"
              onclick="selectField('${sec.id}', '${sub.id}', '${group.id}', event)">
              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.25rem;">
                <span class="field-type-pill" style="font-size: 0.62rem;">${sub.type}</span>
                <button type="button" class="field-action-icon-btn" onclick="deleteSubfield('${sec.id}', '${group.id}', '${sub.id}', event)" style="color: #dc2626;">
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                </button>
              </div>
              <div class="field-card-label" style="font-size: 0.85rem; margin-bottom: 0.25rem;">
                <span>${escapeHtml(sub.label)}</span>
                ${sub.required ? '<span class="required-asterisk">*</span>' : ''}
              </div>
              <div class="field-card-preview-input" style="padding: 0.4rem; font-size: 0.78rem;">${escapeHtml(sub.placeholder || sub.label)}</div>
            </div>
          `;
        }).join('')}

        <div style="width: 100%; text-align: center; margin-top: 0.35rem;">
          <button type="button" class="action-btn-sm" onclick="addSubfieldToRepeatableGroup('${sec.id}', '${group.id}', event)" style="font-size: 0.78rem; padding: 0.4rem 0.8rem;">
            + Add Field to ${escapeHtml(group.label)}
          </button>
        </div>
      </div>
    </div>
  `;
}

function renderFieldPreviewInput(f) {
  if (f.type === 'textarea') {
    return `<div class="field-card-preview-input" style="min-height: 48px;">${escapeHtml(f.placeholder || 'Type long text...')}</div>`;
  } else if (f.type === 'dropdown' || f.type === 'select') {
    return `
      <div class="field-card-preview-input" style="display: flex; justify-content: space-between; align-items: center;">
        <span>${escapeHtml(f.placeholder || 'Select an option...')}</span>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"></polyline></svg>
      </div>
    `;
  } else if (f.type === 'radio') {
    const opts = f.options || ['Option 1', 'Option 2'];
    return `
      <div style="display: flex; gap: 0.75rem; flex-wrap: wrap; margin-top: 0.25rem;">
        ${opts.slice(0, 3).map(o => `
          <label style="display: flex; align-items: center; gap: 0.35rem; font-size: 0.82rem; color: #555;">
            <input type="radio" disabled> <span>${escapeHtml(o)}</span>
          </label>
        `).join('')}
      </div>
    `;
  } else if (f.type === 'checkbox') {
    const opts = f.options || ['Choice A', 'Choice B'];
    return `
      <div style="display: flex; gap: 0.75rem; flex-wrap: wrap; margin-top: 0.25rem;">
        ${opts.slice(0, 3).map(o => `
          <label style="display: flex; align-items: center; gap: 0.35rem; font-size: 0.82rem; color: #555;">
            <input type="checkbox" disabled> <span>${escapeHtml(o)}</span>
          </label>
        `).join('')}
      </div>
    `;
  } else if (f.type === 'file') {
    return `
      <div class="field-card-preview-input" style="border-style: dashed; text-align: center; color: #4b5563; display: flex; align-items: center; justify-content: center; gap: 0.4rem;">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="17 8 12 3 7 8"></polyline><line x1="12" y1="3" x2="12" y2="15"></line></svg>
        <span>Upload File (${(f.allowedExtensions || ['pdf', 'jpg', 'png']).join(', ')}) Max ${f.maxFileSizeMb || 5}MB</span>
      </div>
    `;
  } else if (f.type === 'payment') {
    const amount = Number(f.amount) || 0;
    const isPaid = amount > 0;
    const upiId = f.upiId || 'nexcell@icici';
    const payeeName = f.payeeName || 'NexCell Innovation Cell';
    const hasCustomQr = !!(f.qrCodeUrl && f.qrCodeUrl.trim());
    const qrSrc = hasCustomQr ? f.qrCodeUrl : '';

    if (!isPaid) {
      return `
        <div class="df-payment-preview-box free">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.5rem;">
            <span class="df-upi-badge" style="background: #dcfce7; color: #166534; border-color: #166534;">FREE REGISTRATION</span>
            <span class="df-payment-amount-pill" style="background: #dcfce7; color: #166534;">₹0 FREE</span>
          </div>
          <p style="font-size: 0.82rem; color: #166534; margin: 0; line-height: 1.4;">
            ${escapeHtml(f.description || 'Registration is completely free of charge for approved student innovators.')}
          </p>
        </div>
      `;
    }

    return `
      <div class="df-payment-preview-box">
        <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 0.75rem;">
          <div>
            <div style="font-weight: 800; font-size: 0.88rem; color: #111;">${escapeHtml(f.label || 'Registration Fee Status')}</div>
            <div style="font-size: 0.78rem; color: #666; margin-top: 0.15rem;">${escapeHtml(f.description || `Official Team Registration Fee: ₹${amount} per team.`)}</div>
          </div>
          <div class="df-payment-amount-pill">₹${amount}</div>
        </div>

        ${hasCustomQr ? `
          <!-- UI WITH CUSTOM QR CODE -->
          <div class="df-upi-preview-row">
            <div class="df-qr-preview-frame">
              <img src="${escapeHtml(qrSrc)}" alt="Custom QR" class="df-qr-preview-img" onerror="this.src='https://api.qrserver.com/v1/create-qr-code/?size=120x120&data=upi%3A%2F%2Fpay%3Fpa%3D${encodeURIComponent(upiId)}'">
              <span class="df-qr-preview-sub">SCAN TO PAY ₹${amount}</span>
            </div>
            <div class="df-upi-preview-details">
              <span class="df-upi-badge">ACCEPTED VIA ANY UPI APP</span>
              <div class="df-upi-id-preview-box">
                <div>
                  <span class="df-upi-mini-lbl">UPI ID / VPA:</span>
                  <span class="df-upi-mini-val">${escapeHtml(upiId)}</span>
                </div>
                <span class="df-copy-pill">COPY UPI</span>
              </div>
              <div class="df-payee-mini-row">Payee: <strong>${escapeHtml(payeeName)}</strong> · Amount: <strong style="color: #0b7348;">₹${amount}</strong></div>
              <div class="df-instr-mini">${escapeHtml(f.instructions || `Scan QR code or pay ₹${amount} to UPI ID ${upiId}.`)}</div>
            </div>
          </div>
        ` : `
          <!-- UI WITHOUT QR CODE (DIFFERENT CARD AS REQUESTED) -->
          <div class="df-upi-preview-card-noqr">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.5rem;">
              <span class="df-upi-badge" style="background: #e0f2fe; color: #0369a1; border-color: #0284c7;">DIRECT UPI PAYMENT</span>
              <span style="font-size: 0.72rem; font-weight: 800; color: #555;">NO QR · DIRECT VPA</span>
            </div>
            <div class="df-upi-id-preview-box" style="margin-bottom: 0.5rem;">
              <div>
                <span class="df-upi-mini-lbl">UPI ID / VPA:</span>
                <span class="df-upi-mini-val">${escapeHtml(upiId)}</span>
              </div>
              <span class="df-copy-pill">COPY UPI</span>
            </div>
            <div class="df-payee-mini-row">Payee: <strong>${escapeHtml(payeeName)}</strong> · Amount: <strong style="color: #0b7348;">₹${amount}</strong></div>
            <div class="df-instr-mini">${escapeHtml(f.instructions || `Transfer ₹${amount} directly to UPI ID ${upiId} via GPay, PhonePe, Paytm, or BHIM.`)}</div>
          </div>
        `}

        <!-- UTR Preview Input -->
        <div style="margin-top: 0.75rem;">
          <div style="font-size: 0.78rem; font-weight: 800; color: #333; margin-bottom: 0.25rem;">1. Payment Reference / 12-Digit UTR Number *</div>
          <input type="text" class="field-card-preview-input" value="e.g. UPI Ref 30291049281" disabled style="background: #ffffff; color: #9ca3af; font-size: 0.8rem; margin: 0;">
        </div>

        <!-- Screenshot Upload Preview Dropzone -->
        <div style="margin-top: 0.65rem;">
          <div style="font-size: 0.78rem; font-weight: 800; color: #333; margin-bottom: 0.25rem;">2. Upload Payment Confirmation Screenshot / Receipt *</div>
          <div class="field-card-preview-input" style="border-style: dashed; text-align: center; color: #4b5563; padding: 0.85rem; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 0.25rem; background: #faf8f2;">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#111111" stroke-width="2.2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="17 8 12 3 7 8"></polyline><line x1="12" y1="3" x2="12" y2="15"></line></svg>
            <span style="font-weight: 800; font-size: 0.82rem; color: #111;">Click to upload or drag & drop payment screenshot</span>
            <span style="font-size: 0.72rem; color: #666;">Supports JPG, PNG, PDF · Max 5 MB</span>
          </div>
        </div>
      </div>
    `;
  } else if (f.type === 'info') {
    return `
      <div style="background: #fffbeb; border: 1.5px solid #d97706; border-radius: 6px; padding: 0.65rem; font-size: 0.82rem; color: #92400e; white-space: pre-line;">
        ${escapeHtml(f.content || 'Important rules or announcements for participants.')}
      </div>
    `;
  } else if (f.type === 'heading') {
    return `<h4 style="font-family: var(--font-display); font-size: 1.1rem; font-weight: 800; color: #111;">${escapeHtml(f.label || 'Heading')}</h4>`;
  } else if (f.type === 'divider') {
    return `<hr style="border: 0; border-top: 2px dashed #cbd5e1; margin: 0.5rem 0;">`;
  } else if (f.type === 'terms') {
    return `
      <label style="display: flex; align-items: flex-start; gap: 0.45rem; font-size: 0.8rem; color: #444;">
        <input type="checkbox" disabled style="margin-top: 2px;">
        <span>${escapeHtml(f.termsText || 'I agree to the terms and guidelines.')}</span>
      </label>
    `;
  }

  return `<div class="field-card-preview-input">${escapeHtml(f.placeholder || 'Enter value...')}</div>`;
}

function getFieldTypeIcon(type) {
  const icons = {
    text: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M4 7V4h16v3"></path><path d="M12 4v16"></path></svg>',
    textarea: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>',
    email: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path></svg>',
    phone: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path></svg>',
    number: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="4" y1="9" x2="20" y2="9"></line><line x1="4" y1="15" x2="20" y2="15"></line></svg>',
    url: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path></svg>',
    dropdown: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"></polyline></svg>',
    radio: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"></circle></svg>',
    checkbox: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 11 12 14 22 4"></polyline></svg>',
    file: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path></svg>',
    payment: '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="1" y="4" width="22" height="16" rx="2" ry="2"></rect></svg>'
  };
  return icons[type] || '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"></circle></svg>';
}

// ── 11. CANVAS FIELD & SECTION ACTIONS ──
function selectSection(secId, event) {
  if (event) event.stopPropagation();
  selectedTarget = { type: 'section', sectionId: secId };
  renderCanvas();
  renderPropertiesPanel();
}

function selectField(secId, fieldId, parentGroupId = null, event) {
  if (event) event.stopPropagation();
  selectedTarget = { type: 'field', sectionId: secId, fieldId: fieldId, parentGroupId: parentGroupId };
  renderCanvas();
  renderPropertiesPanel();
}

function addNewSection() {
  pushHistorySnapshot();
  const secId = `sec_${Date.now()}`;
  const newOrder = (activeForm.sections ? activeForm.sections.length : 0) + 1;
  const newSec = {
    id: secId,
    title: `Section ${newOrder}`,
    description: 'Describe the contents and purpose of this section.',
    order: newOrder,
    fields: []
  };

  if (!activeForm.sections) activeForm.sections = [];
  activeForm.sections.push(newSec);
  selectedTarget = { type: 'section', sectionId: secId };
  renderCanvas();
  renderPropertiesPanel();
  scheduleAutosave();
}

function updateSectionTitle(secId, newTitle) {
  const sec = activeForm.sections.find(s => s.id === secId);
  if (sec) {
    sec.title = newTitle;
    scheduleAutosave();
  }
}

function moveSection(secId, delta, event) {
  if (event) event.stopPropagation();
  pushHistorySnapshot();
  const idx = activeForm.sections.findIndex(s => s.id === secId);
  if (idx === -1) return;
  const newIdx = idx + delta;
  if (newIdx < 0 || newIdx >= activeForm.sections.length) return;

  const temp = activeForm.sections[idx];
  activeForm.sections[idx] = activeForm.sections[newIdx];
  activeForm.sections[newIdx] = temp;

  activeForm.sections.forEach((s, i) => s.order = i + 1);
  renderCanvas();
  scheduleAutosave();
}

function duplicateSection(secId, event) {
  if (event) event.stopPropagation();
  pushHistorySnapshot();
  const idx = activeForm.sections.findIndex(s => s.id === secId);
  if (idx === -1) return;

  const clone = JSON.parse(JSON.stringify(activeForm.sections[idx]));
  clone.id = `sec_${Date.now()}`;
  clone.title = `${clone.title} (Copy)`;
  if (clone.fields) {
    clone.fields.forEach(f => {
      f.id = `${f.id}_copy_${Date.now().toString().slice(-4)}`;
    });
  }

  activeForm.sections.splice(idx + 1, 0, clone);
  activeForm.sections.forEach((s, i) => s.order = i + 1);
  renderCanvas();
  scheduleAutosave();
}

function deleteSection(secId, event) {
  if (event) event.stopPropagation();
  if (activeForm.sections.length <= 1) {
    alert('The form must contain at least one section.');
    return;
  }
  if (!confirm('Are you sure you want to delete this entire section and its fields?')) return;
  pushHistorySnapshot();
  activeForm.sections = activeForm.sections.filter(s => s.id !== secId);
  activeForm.sections.forEach((s, i) => s.order = i + 1);
  selectedTarget = null;
  renderCanvas();
  renderPropertiesPanel();
  scheduleAutosave();
}

function addFieldToActiveSection(type) {
  pushHistorySnapshot();
  let targetSec = null;
  if (selectedTarget && selectedTarget.sectionId) {
    targetSec = activeForm.sections.find(s => s.id === selectedTarget.sectionId);
  }
  if (!targetSec && activeForm.sections && activeForm.sections.length > 0) {
    targetSec = activeForm.sections[0];
  }
  if (!targetSec) {
    addNewSection();
    targetSec = activeForm.sections[0];
  }

  const fieldId = `field_${type}_${Date.now().toString().slice(-6)}`;
  const defaultField = createDefaultField(type, fieldId);

  if (!targetSec.fields) targetSec.fields = [];
  targetSec.fields.push(defaultField);

  selectedTarget = { type: 'field', sectionId: targetSec.id, fieldId: fieldId };
  renderCanvas();
  renderPropertiesPanel();
  scheduleAutosave();
}

function createDefaultField(type, id) {
  const base = {
    id: id,
    type: type,
    label: getFormattedDefaultLabel(type),
    placeholder: '',
    required: false,
    width: '100%'
  };

  if (type === 'text') {
    base.placeholder = 'Enter text...';
    base.validation = { maxLength: 500 };
  } else if (type === 'textarea') {
    base.placeholder = 'Enter detailed description...';
    base.validation = { maxLength: 5000 };
  } else if (type === 'email') {
    base.placeholder = 'name@example.com';
    base.required = true;
  } else if (type === 'phone') {
    base.placeholder = '+91 98765 43210';
  } else if (type === 'dropdown' || type === 'radio' || type === 'checkbox') {
    base.options = ['Option 1', 'Option 2', 'Option 3'];
    base.placeholder = 'Select option';
  } else if (type === 'repeatable_group') {
    base.label = 'Team Member';
    base.description = 'Configure details collected for each repeated entry.';
    base.minEntries = 2;
    base.maxEntries = 4;
    base.defaultEntries = 2;
    base.addLabel = '+ Add Team Member';
    base.removeLabel = 'Remove Member';
    base.fields = [
      { id: `mem_name_${Date.now()}`, type: 'text', label: 'Full Name', placeholder: 'Member Name', required: true, width: '50%' },
      { id: `mem_email_${Date.now()}`, type: 'email', label: 'Email', placeholder: 'member@example.com', required: true, width: '50%' },
      { id: `mem_phone_${Date.now()}`, type: 'phone', label: 'Phone', placeholder: '+91 98765 43210', required: true, width: '50%' },
      { id: `mem_stream_${Date.now()}`, type: 'dropdown', label: 'Stream', options: ['CSE', 'ECE', 'AI & ML', 'MECH'], required: true, width: '50%' }
    ];
  } else if (type === 'file') {
    base.label = 'Upload Document or ID Card';
    base.description = 'Max file size: 5 MB';
    base.allowedExtensions = ['pdf', 'jpg', 'jpeg', 'png'];
    base.maxFileSizeMb = 5;
  } else if (type === 'payment') {
    base.label = 'Registration Fee';
    base.amount = 0;
    base.currency = 'INR';
    base.upiId = 'nexcell@icici';
    base.payeeName = 'NexCell Innovation Cell';
    base.qrCodeUrl = '';
    base.instructions = 'Transfer registration fee via UPI. Enter your 12-digit UTR number and upload confirmation screenshot below.';
  } else if (type === 'info') {
    base.label = 'Important Guidelines';
    base.content = 'Please ensure all submitted details are accurate before submitting.';
  } else if (type === 'terms') {
    base.label = 'Terms and Conditions Agreement';
    base.termsText = 'I confirm that all provided project information is authentic and accurate.';
    base.required = true;
  }

  return base;
}

function getFormattedDefaultLabel(type) {
  const map = {
    text: 'Short Text Question',
    textarea: 'Detailed Explanation',
    email: 'Email Address',
    phone: 'Phone Number',
    number: 'Number Value',
    url: 'Website / Portfolio Link',
    date: 'Date',
    time: 'Time',
    dropdown: 'Select Option',
    radio: 'Choice Options',
    checkbox: 'Select All That Apply',
    yesno: 'Do you agree?',
    repeatable_group: 'Team Member',
    file: 'Upload Document / ID',
    payment: 'Registration Fee',
    heading: 'Section Heading',
    info: 'Important Instructions',
    terms: 'Agreement & Declaration',
    divider: 'Divider'
  };
  return map[type] || 'New Field';
}

function addSubfieldToRepeatableGroup(secId, groupId, event) {
  if (event) event.stopPropagation();
  pushHistorySnapshot();
  const sec = activeForm.sections.find(s => s.id === secId);
  if (!sec) return;
  const group = sec.fields.find(f => f.id === groupId);
  if (!group) return;

  if (!group.fields) group.fields = [];
  const subId = `mem_custom_${Date.now().toString().slice(-5)}`;
  group.fields.push({
    id: subId,
    type: 'text',
    label: 'Additional Member Detail',
    placeholder: 'Enter detail...',
    required: false,
    width: '50%'
  });

  selectedTarget = { type: 'field', sectionId: secId, fieldId: subId, parentGroupId: groupId };
  renderCanvas();
  renderPropertiesPanel();
  scheduleAutosave();
}

function deleteSubfield(secId, groupId, subId, event) {
  if (event) event.stopPropagation();
  pushHistorySnapshot();
  const sec = activeForm.sections.find(s => s.id === secId);
  if (!sec) return;
  const group = sec.fields.find(f => f.id === groupId);
  if (!group || !group.fields) return;

  group.fields = group.fields.filter(f => f.id !== subId);
  if (selectedTarget && selectedTarget.fieldId === subId) {
    selectedTarget = { type: 'field', sectionId: secId, fieldId: groupId };
  }
  renderCanvas();
  renderPropertiesPanel();
  scheduleAutosave();
}

function moveField(secId, fieldId, delta) {
  pushHistorySnapshot();
  const sec = activeForm.sections.find(s => s.id === secId);
  if (!sec || !sec.fields) return;

  const idx = sec.fields.findIndex(f => f.id === fieldId);
  if (idx === -1) return;
  const newIdx = idx + delta;
  if (newIdx < 0 || newIdx >= sec.fields.length) return;

  const temp = sec.fields[idx];
  sec.fields[idx] = sec.fields[newIdx];
  sec.fields[newIdx] = temp;

  renderCanvas();
  scheduleAutosave();
}

function duplicateField(secId, fieldId) {
  pushHistorySnapshot();
  const sec = activeForm.sections.find(s => s.id === secId);
  if (!sec || !sec.fields) return;

  const idx = sec.fields.findIndex(f => f.id === fieldId);
  if (idx === -1) return;

  const clone = JSON.parse(JSON.stringify(sec.fields[idx]));
  clone.id = `${clone.id}_copy_${Date.now().toString().slice(-4)}`;
  clone.label = `${clone.label} (Copy)`;

  sec.fields.splice(idx + 1, 0, clone);
  selectedTarget = { type: 'field', sectionId: secId, fieldId: clone.id };
  renderCanvas();
  renderPropertiesPanel();
  scheduleAutosave();
}

function deleteField(secId, fieldId) {
  pushHistorySnapshot();
  const sec = activeForm.sections.find(s => s.id === secId);
  if (!sec || !sec.fields) return;

  sec.fields = sec.fields.filter(f => f.id !== fieldId);
  if (selectedTarget && selectedTarget.fieldId === fieldId) {
    selectedTarget = null;
  }
  renderCanvas();
  renderPropertiesPanel();
  scheduleAutosave();
}

// ── 12. DRAG AND DROP HANDLERS ──
let draggedToolboxType = null;
let draggedFieldInfo = null;

function handleToolboxDragStart(e, type) {
  draggedToolboxType = type;
  draggedFieldInfo = null;
  e.dataTransfer.setData('text/plain', type);
}

function handleFieldDragStart(e, secId, fieldId) {
  draggedToolboxType = null;
  draggedFieldInfo = { secId, fieldId };
  e.dataTransfer.setData('text/plain', fieldId);
}

function handleCanvasDragOver(e) {
  e.preventDefault();
}

function handleCanvasDrop(e, targetSecId) {
  e.preventDefault();
  if (draggedToolboxType) {
    selectedTarget = { type: 'section', sectionId: targetSecId };
    addFieldToActiveSection(draggedToolboxType);
    draggedToolboxType = null;
  } else if (draggedFieldInfo) {
    if (draggedFieldInfo.secId !== targetSecId) {
      pushHistorySnapshot();
      const sourceSec = activeForm.sections.find(s => s.id === draggedFieldInfo.secId);
      const targetSec = activeForm.sections.find(s => s.id === targetSecId);
      if (sourceSec && targetSec) {
        const fieldIdx = sourceSec.fields.findIndex(f => f.id === draggedFieldInfo.fieldId);
        if (fieldIdx !== -1) {
          const [movedField] = sourceSec.fields.splice(fieldIdx, 1);
          if (!targetSec.fields) targetSec.fields = [];
          targetSec.fields.push(movedField);
          selectedTarget = { type: 'field', sectionId: targetSecId, fieldId: movedField.id };
          renderCanvas();
          renderPropertiesPanel();
          scheduleAutosave();
        }
      }
    }
    draggedFieldInfo = null;
  }
}

// ── 13. PROPERTIES PANEL INSPECTOR ──
function renderPropertiesPanel() {
  const panel = document.getElementById('propertiesContentBody');
  const titleEl = document.getElementById('propInspectorTitle');
  const subEl = document.getElementById('propInspectorSub');
  const actionsEl = document.getElementById('propHeaderActions');

  if (!panel) return;

  if (!selectedTarget) {
    titleEl.textContent = 'Select an Element';
    subEl.textContent = 'Inspector';
    actionsEl.innerHTML = '';
    panel.innerHTML = `
      <div style="text-align: center; padding: 3rem 1rem; color: var(--text-muted);">
        <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" stroke-width="2" style="margin-bottom: 0.75rem;"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>
        <p style="font-size: 0.9rem; font-weight: 600;">Click any field or section card on the canvas to configure its properties.</p>
      </div>
    `;
    return;
  }

  // A. SECTION SELECTED
  if (selectedTarget.type === 'section') {
    const sec = activeForm.sections.find(s => s.id === selectedTarget.sectionId);
    if (!sec) return;

    titleEl.textContent = 'Section Settings';
    subEl.textContent = `Order: ${sec.order || 1}`;
    actionsEl.innerHTML = `
      <button type="button" class="action-btn-sm" onclick="deleteSection('${sec.id}')" style="color: #dc2626; padding: 0.35rem 0.65rem;">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
        <span>Delete Section</span>
      </button>
    `;

    panel.innerHTML = `
      <div class="prop-group">
        <label class="prop-label">Section Title</label>
        <input type="text" class="prop-input" value="${escapeHtml(sec.title || '')}" oninput="updateActiveSectionProp('title', this.value)">
      </div>

      <div class="prop-group">
        <label class="prop-label">Section Description</label>
        <textarea class="prop-textarea" oninput="updateActiveSectionProp('description', this.value)">${escapeHtml(sec.description || '')}</textarea>
      </div>

      <div style="background: #faf8f2; border: 1.5px solid var(--border-color); border-radius: 8px; padding: 0.85rem; margin-top: 1rem;">
        <span style="font-size: 0.8rem; font-weight: 700; color: #444;">Section Contains ${sec.fields ? sec.fields.length : 0} fields</span>
      </div>
    `;
    return;
  }

  // B. FIELD SELECTED
  const sec = activeForm.sections.find(s => s.id === selectedTarget.sectionId);
  if (!sec) return;

  let field = null;
  if (selectedTarget.parentGroupId) {
    const group = sec.fields.find(f => f.id === selectedTarget.parentGroupId);
    if (group && group.fields) {
      field = group.fields.find(f => f.id === selectedTarget.fieldId);
    }
  } else {
    field = sec.fields.find(f => f.id === selectedTarget.fieldId);
  }

  if (!field) return;

  titleEl.textContent = field.label || 'Field Settings';
  subEl.textContent = `Type: ${field.type.toUpperCase()}`;

  actionsEl.innerHTML = `
    <button type="button" class="action-btn-sm" onclick="deleteField('${sec.id}', '${field.id}')" style="color: #dc2626; padding: 0.35rem 0.65rem;">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
      <span>Delete</span>
    </button>
  `;

  let specificHtml = '';

  // Options Manager for Selection Elements
  if (field.type === 'dropdown' || field.type === 'select' || field.type === 'radio' || field.type === 'checkbox') {
    const opts = field.options || [];
    specificHtml += `
      <div class="prop-group">
        <label class="prop-label">Options Choices</label>
        <div class="options-list-wrap" id="optionsEditorList">
          ${opts.map((opt, oIdx) => `
            <div class="option-row-item">
              <input type="text" class="prop-input" value="${escapeHtml(opt)}" oninput="updateFieldOptionText(${oIdx}, this.value)">
              <button type="button" class="field-action-icon-btn" onclick="removeFieldOption(${oIdx})" style="color: #dc2626;">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
              </button>
            </div>
          `).join('')}
        </div>
        <button type="button" class="action-btn-sm" onclick="addFieldOption()" style="width: 100%; justify-content: center; margin-top: 0.35rem;">
          + Add Option
        </button>
      </div>
    `;
  }

  // Repeatable Group Specifics
  if (field.type === 'repeatable_group') {
    specificHtml += `
      <div class="prop-group" style="display: grid; grid-template-columns: 1fr 1fr; gap: 0.6rem;">
        <div>
          <label class="prop-label">Min Entries</label>
          <input type="number" class="prop-input" min="1" max="20" value="${field.minEntries || 2}" oninput="updateActiveFieldProp('minEntries', parseInt(this.value)||1)">
        </div>
        <div>
          <label class="prop-label">Max Entries</label>
          <input type="number" class="prop-input" min="1" max="20" value="${field.maxEntries || 4}" oninput="updateActiveFieldProp('maxEntries', parseInt(this.value)||4)">
        </div>
      </div>
      <div class="prop-group">
        <label class="prop-label">Add Button Label</label>
        <input type="text" class="prop-input" value="${escapeHtml(field.addLabel || '+ Add Member')}" oninput="updateActiveFieldProp('addLabel', this.value)">
      </div>
    `;
  }

  // File Upload Specifics
  if (field.type === 'file') {
    const exts = field.allowedExtensions || ['pdf', 'jpg', 'jpeg', 'png'];
    specificHtml += `
      <div class="prop-group">
        <label class="prop-label">Max File Size (MB)</label>
        <input type="number" class="prop-input" min="1" max="50" value="${field.maxFileSizeMb || 5}" oninput="updateActiveFieldProp('maxFileSizeMb', parseInt(this.value)||5)">
      </div>
      <div class="prop-group">
        <label class="prop-label">Allowed Formats</label>
        <div style="display: flex; gap: 0.6rem; flex-wrap: wrap;">
          ${['pdf', 'jpg', 'jpeg', 'png', 'doc', 'docx'].map(ext => `
            <label style="display: flex; align-items: center; gap: 0.3rem; font-size: 0.8rem; background: #faf8f2; border: 1.5px solid #111; padding: 0.25rem 0.5rem; border-radius: 4px;">
              <input type="checkbox" ${exts.includes(ext) ? 'checked' : ''} onchange="toggleAllowedExtension('${ext}', this.checked)">
              <span>.${ext}</span>
            </label>
          `).join('')}
        </div>
      </div>
    `;
  }

  // Payment Block Specifics
  if (field.type === 'payment') {
    const hasQr = !!(field.qrCodeUrl && field.qrCodeUrl.trim());

    specificHtml += `
      <div class="prop-group" style="display: grid; grid-template-columns: 1fr 1fr; gap: 0.6rem;">
        <div>
          <label class="prop-label">Amount</label>
          <input type="number" class="prop-input" min="0" value="${field.amount || 0}" oninput="updateActiveFieldProp('amount', parseFloat(this.value)||0)">
        </div>
        <div>
          <label class="prop-label">Currency</label>
          <select class="prop-select" onchange="updateActiveFieldProp('currency', this.value)">
            <option value="INR" ${field.currency === 'INR' ? 'selected' : ''}>INR (₹)</option>
            <option value="USD" ${field.currency === 'USD' ? 'selected' : ''}>USD ($)</option>
            <option value="EUR" ${field.currency === 'EUR' ? 'selected' : ''}>EUR (€)</option>
          </select>
        </div>
      </div>

      <div class="prop-group" style="display: grid; grid-template-columns: 1fr 1fr; gap: 0.6rem;">
        <div>
          <label class="prop-label">UPI ID / VPA</label>
          <input type="text" class="prop-input" placeholder="e.g. nexcell@icici" value="${escapeHtml(field.upiId || 'nexcell@icici')}" oninput="updateActiveFieldProp('upiId', this.value)">
        </div>
        <div>
          <label class="prop-label">Payee Name</label>
          <input type="text" class="prop-input" placeholder="e.g. NexCell Cell" value="${escapeHtml(field.payeeName || 'NexCell Innovation Cell')}" oninput="updateActiveFieldProp('payeeName', this.value)">
        </div>
      </div>

      <!-- Upload Custom QR Code (Optional) -->
      <div class="prop-group">
        <label class="prop-label">Custom UPI QR Code (Optional)</label>
        ${hasQr ? `
          <div style="display: flex; align-items: center; gap: 0.75rem; background: #faf8f2; border: 2px solid var(--border-color); padding: 0.65rem; border-radius: 8px;">
            <img src="${escapeHtml(field.qrCodeUrl)}" alt="Custom QR" style="width: 65px; height: 65px; object-fit: contain; border: 1.5px solid #111; border-radius: 6px; background: #fff;">
            <div style="flex: 1; min-width: 0;">
              <div style="font-size: 0.8rem; font-weight: 800; color: #166534;">Custom QR Active</div>
              <div style="font-size: 0.7rem; color: #666; word-break: break-all; margin-top: 0.15rem;">${escapeHtml(field.qrCodeUrl)}</div>
              <button type="button" class="action-btn-sm" onclick="removeFieldQrCode()" style="margin-top: 0.35rem; color: #dc2626; padding: 0.25rem 0.55rem; font-size: 0.72rem;">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                <span>Remove QR Code</span>
              </button>
            </div>
          </div>
        ` : `
          <div class="prop-qr-dropzone" onclick="document.getElementById('propQrFileInput').click()">
            <input type="file" id="propQrFileInput" accept="image/*" style="display: none;" onchange="handleAdminQrUpload(this.files[0])">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#111111" stroke-width="2.2" style="margin-bottom: 0.25rem;"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="17 8 12 3 7 8"></polyline><line x1="12" y1="3" x2="12" y2="15"></line></svg>
            <div style="font-size: 0.82rem; font-weight: 800; color: #111;">Click to Upload Custom QR Code</div>
            <div style="font-size: 0.72rem; color: #666; margin-top: 0.2rem;">Optional. If not uploaded, form displays a clean direct UPI card.</div>
          </div>
        `}
      </div>

      <div class="prop-group">
        <label class="prop-label">Payment Instructions / Note</label>
        <textarea class="prop-textarea" oninput="updateActiveFieldProp('instructions', this.value)">${escapeHtml(field.instructions || '')}</textarea>
      </div>
    `;
  }

  // Content Blocks
  if (field.type === 'info') {
    specificHtml += `
      <div class="prop-group">
        <label class="prop-label">Notice Message</label>
        <textarea class="prop-textarea" oninput="updateActiveFieldProp('content', this.value)">${escapeHtml(field.content || '')}</textarea>
      </div>
    `;
  } else if (field.type === 'terms') {
    specificHtml += `
      <div class="prop-group">
        <label class="prop-label">Terms Text</label>
        <textarea class="prop-textarea" oninput="updateActiveFieldProp('termsText', this.value)">${escapeHtml(field.termsText || '')}</textarea>
      </div>
    `;
  }

  // Conditional Logic Builder UI
  const previousFields = getAllFieldsBefore(field.id);
  const logicHtml = `
    <div class="prop-group" style="margin-top: 1.5rem; padding-top: 1rem; border-top: 1.5px dashed #cbd5e1;">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.5rem;">
        <label class="prop-label" style="margin-bottom: 0;">Conditional Visibility Logic</label>
        <button type="button" class="action-btn-sm" onclick="addConditionalRule()" style="font-size: 0.72rem; padding: 0.25rem 0.5rem;">
          + Add Rule
        </button>
      </div>
      <p style="font-size: 0.75rem; color: var(--text-muted); margin-bottom: 0.6rem;">
        Show or hide this field based on answers to earlier questions.
      </p>

      ${renderConditionalRulesUI(field, previousFields)}
    </div>
  `;

  panel.innerHTML = `
    <!-- General Properties -->
    <div class="prop-group">
      <label class="prop-label">Field Question / Label</label>
      <input type="text" class="prop-input" value="${escapeHtml(field.label || '')}" oninput="updateActiveFieldProp('label', this.value)">
    </div>

    <div class="prop-group">
      <label class="prop-label">Field ID (Unique Key)</label>
      <input type="text" class="prop-input" value="${escapeHtml(field.id || '')}" oninput="updateActiveFieldProp('id', this.value)" style="font-family: monospace; font-size: 0.82rem;">
    </div>

    ${field.type !== 'heading' && field.type !== 'divider' && field.type !== 'info' ? `
      <div class="prop-group">
        <label class="prop-label">Placeholder Hint</label>
        <input type="text" class="prop-input" value="${escapeHtml(field.placeholder || '')}" oninput="updateActiveFieldProp('placeholder', this.value)">
      </div>

      <div class="prop-group">
        <label class="prop-label">Helper Description</label>
        <input type="text" class="prop-input" value="${escapeHtml(field.description || '')}" oninput="updateActiveFieldProp('description', this.value)">
      </div>

      <div class="prop-group" style="display: flex; align-items: center; justify-content: space-between; background: #faf8f2; border: 1.5px solid var(--border-color); padding: 0.6rem 0.75rem; border-radius: 6px;">
        <span style="font-family: var(--font-display); font-size: 0.85rem; font-weight: 800;">Required Field</span>
        <label class="neo-toggle-switch" style="transform: scale(0.85); transform-origin: right center;">
          <input type="checkbox" ${field.required ? 'checked' : ''} onchange="updateActiveFieldProp('required', this.checked)">
          <span class="neo-toggle-slider"></span>
        </label>
      </div>

      <div class="prop-group">
        <label class="prop-label">Field Width on Desktop</label>
        <div class="width-pills-wrap">
          <button type="button" class="width-pill-btn ${(!field.width || field.width === '100%') ? 'active' : ''}" onclick="updateActiveFieldProp('width', '100%')">100% Full</button>
          <button type="button" class="width-pill-btn ${field.width === '50%' ? 'active' : ''}" onclick="updateActiveFieldProp('width', '50%')">50% Half</button>
          <button type="button" class="width-pill-btn ${field.width === '33%' ? 'active' : ''}" onclick="updateActiveFieldProp('width', '33%')">33% 1/3</button>
        </div>
      </div>
    ` : ''}

    ${specificHtml}
    ${logicHtml}
  `;
}

function updateActiveSectionProp(prop, val) {
  if (!selectedTarget || selectedTarget.type !== 'section') return;
  const sec = activeForm.sections.find(s => s.id === selectedTarget.sectionId);
  if (sec) {
    sec[prop] = val;
    renderCanvas();
    scheduleAutosave();
  }
}

function updateActiveFieldProp(prop, val) {
  if (!selectedTarget || selectedTarget.type !== 'field') return;
  const sec = activeForm.sections.find(s => s.id === selectedTarget.sectionId);
  if (!sec) return;

  let field = null;
  if (selectedTarget.parentGroupId) {
    const group = sec.fields.find(f => f.id === selectedTarget.parentGroupId);
    if (group && group.fields) field = group.fields.find(f => f.id === selectedTarget.fieldId);
  } else {
    field = sec.fields.find(f => f.id === selectedTarget.fieldId);
  }

  if (field) {
    field[prop] = val;
    renderCanvas();
    scheduleAutosave();
  }
}

// Options Editor helpers
function addFieldOption() {
  const field = getActiveSelectedField();
  if (!field) return;
  if (!field.options) field.options = [];
  field.options.push(`Option ${field.options.length + 1}`);
  renderCanvas();
  renderPropertiesPanel();
  scheduleAutosave();
}

function updateFieldOptionText(idx, val) {
  const field = getActiveSelectedField();
  if (!field || !field.options) return;
  field.options[idx] = val;
  renderCanvas();
  scheduleAutosave();
}

function removeFieldOption(idx) {
  const field = getActiveSelectedField();
  if (!field || !field.options) return;
  field.options.splice(idx, 1);
  renderCanvas();
  renderPropertiesPanel();
  scheduleAutosave();
}

function toggleAllowedExtension(ext, isAllowed) {
  const field = getActiveSelectedField();
  if (!field) return;
  if (!field.allowedExtensions) field.allowedExtensions = [];
  if (isAllowed) {
    if (!field.allowedExtensions.includes(ext)) field.allowedExtensions.push(ext);
  } else {
    field.allowedExtensions = field.allowedExtensions.filter(e => e !== ext);
  }
  renderCanvas();
  scheduleAutosave();
}

function getActiveSelectedField() {
  if (!selectedTarget || selectedTarget.type !== 'field') return null;
  const sec = activeForm.sections.find(s => s.id === selectedTarget.sectionId);
  if (!sec) return null;
  if (selectedTarget.parentGroupId) {
    const group = sec.fields.find(f => f.id === selectedTarget.parentGroupId);
    return group && group.fields ? group.fields.find(f => f.id === selectedTarget.fieldId) : null;
  }
  return sec.fields.find(f => f.id === selectedTarget.fieldId);
}

// ── 14. CONDITIONAL LOGIC ENGINE IN BUILDER ──
function getAllFieldsBefore(fieldId) {
  const fields = [];
  if (!activeForm || !activeForm.sections) return fields;
  for (const sec of activeForm.sections) {
    for (const f of (sec.fields || [])) {
      if (f.id === fieldId) return fields;
      if (f.type !== 'heading' && f.type !== 'divider' && f.type !== 'info') {
        fields.push(f);
      }
    }
  }
  return fields;
}

function renderConditionalRulesUI(field, previousFields) {
  if (!field.conditional) {
    field.conditional = { action: 'show', conjunction: 'AND', rules: [] };
  }

  const rules = field.conditional.rules || [];

  if (previousFields.length === 0) {
    return `<div style="font-size: 0.75rem; color: #9ca3af; font-style: italic;">Move this field after another question to link conditional logic.</div>`;
  }

  if (rules.length === 0) {
    return `<div style="font-size: 0.75rem; color: #6b7280;">No visibility conditions set (always visible).</div>`;
  }

  return `
    <div class="logic-rules-container">
      ${rules.map((r, rIdx) => `
        <div class="logic-rule-row">
          <div style="display: flex; justify-content: space-between; align-items: center;">
            <span style="font-size: 0.72rem; font-weight: 800; color: #444;">RULE #${rIdx + 1}</span>
            <button type="button" class="field-action-icon-btn" onclick="removeConditionalRule(${rIdx})" style="color: #dc2626;">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
            </button>
          </div>

          <select class="prop-select" style="font-size: 0.78rem;" onchange="updateConditionalRuleField(${rIdx}, 'field', this.value)">
            ${previousFields.map(pf => `
              <option value="${pf.id}" ${r.field === pf.id ? 'selected' : ''}>${escapeHtml(pf.label || pf.id)}</option>
            `).join('')}
          </select>

          <select class="prop-select" style="font-size: 0.78rem;" onchange="updateConditionalRuleField(${rIdx}, 'operator', this.value)">
            <option value="equals" ${r.operator === 'equals' ? 'selected' : ''}>Equals</option>
            <option value="not_equals" ${r.operator === 'not_equals' ? 'selected' : ''}>Does Not Equal</option>
            <option value="contains" ${r.operator === 'contains' ? 'selected' : ''}>Contains</option>
            <option value="is_empty" ${r.operator === 'is_empty' ? 'selected' : ''}>Is Empty</option>
            <option value="is_not_empty" ${r.operator === 'is_not_empty' ? 'selected' : ''}>Is Not Empty</option>
          </select>

          ${r.operator !== 'is_empty' && r.operator !== 'is_not_empty' ? `
            <input type="text" class="prop-input" style="font-size: 0.78rem;" placeholder="Expected value" value="${escapeHtml(r.value || '')}" oninput="updateConditionalRuleField(${rIdx}, 'value', this.value)">
          ` : ''}
        </div>
      `).join('')}
    </div>
  `;
}

function addConditionalRule() {
  const field = getActiveSelectedField();
  if (!field) return;
  const previousFields = getAllFieldsBefore(field.id);
  if (previousFields.length === 0) {
    alert('You need at least one field before this one to create conditional rules.');
    return;
  }

  if (!field.conditional) field.conditional = { action: 'show', conjunction: 'AND', rules: [] };
  if (!field.conditional.rules) field.conditional.rules = [];

  field.conditional.rules.push({
    field: previousFields[0].id,
    operator: 'equals',
    value: ''
  });

  renderCanvas();
  renderPropertiesPanel();
  scheduleAutosave();
}

function updateConditionalRuleField(idx, prop, val) {
  const field = getActiveSelectedField();
  if (!field || !field.conditional || !field.conditional.rules) return;
  field.conditional.rules[idx][prop] = val;
  renderCanvas();
  scheduleAutosave();
}

function removeConditionalRule(idx) {
  const field = getActiveSelectedField();
  if (!field || !field.conditional || !field.conditional.rules) return;
  field.conditional.rules.splice(idx, 1);
  renderCanvas();
  renderPropertiesPanel();
  scheduleAutosave();
}

// ── 15. INTERACTIVE LIVE PREVIEW MODE INSIDE BUILDER ──
let previewCurrentPage = 0;
let previewValues = {};
let previewRepeatableEntries = {};

function renderInteractivePreview() {
  const container = document.getElementById('builderInteractivePreviewWrap');
  if (!container || !activeForm) return;

  const isMultiPage = activeForm.settings && activeForm.settings.multiPage;
  const sections = activeForm.sections || [];

  if (sections.length === 0) {
    container.innerHTML = `<div style="text-align: center; padding: 2rem;">No sections configured yet.</div>`;
    return;
  }

  const activeSec = isMultiPage ? sections[previewCurrentPage] : null;

  container.innerHTML = `
    <div class="builder-interactive-preview">
      
      <!-- Stepper Progress if Multi-Page -->
      ${isMultiPage ? `
        <div class="preview-stepper-wrap">
          <div class="preview-step-indicator">
            STEP ${previewCurrentPage + 1} OF ${sections.length}: ${escapeHtml(activeSec.title || '')}
          </div>
        </div>
        <div class="preview-step-progress-bar">
          <div class="preview-step-progress-fill" style="width: ${((previewCurrentPage + 1) / sections.length) * 100}%;"></div>
        </div>
      ` : ''}

      <!-- Form Title Header -->
      <div style="margin-bottom: 2rem; border-bottom: 2px solid var(--border-color); padding-bottom: 1.25rem;">
        <h2 style="font-family: var(--font-display); font-size: 1.5rem; font-weight: 900;">${escapeHtml(activeForm.title || '')}</h2>
        <p style="color: var(--text-muted); font-size: 0.92rem; margin-top: 0.35rem;">${escapeHtml(activeForm.description || '')}</p>
      </div>

      <!-- Sections & Inputs -->
      <form id="previewSimulationForm" onsubmit="event.preventDefault(); simulatePreviewSubmit();">
        ${isMultiPage ? renderPreviewSection(activeSec) : sections.map(s => renderPreviewSection(s)).join('')}

        <!-- Navigation Buttons -->
        <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 2.5rem; border-top: 2px solid var(--border-color); padding-top: 1.5rem;">
          ${isMultiPage && previewCurrentPage > 0 ? `
            <button type="button" class="action-btn-sm" onclick="navPreviewPage(-1)">Back</button>
          ` : '<div></div>'}

          ${isMultiPage && previewCurrentPage < sections.length - 1 ? `
            <button type="button" class="action-btn-sm coral" onclick="navPreviewPage(1)">Next Step &rarr;</button>
          ` : `
            <button type="submit" class="action-btn-sm coral" style="font-size: 1rem; padding: 0.75rem 1.75rem;">
              ${escapeHtml(activeForm.settings?.submitButtonText || 'Submit Registration')}
            </button>
          `}
        </div>
      </form>

    </div>
  `;

  evaluatePreviewConditions();
}

function navPreviewPage(delta) {
  previewCurrentPage = Math.max(0, Math.min(activeForm.sections.length - 1, previewCurrentPage + delta));
  renderInteractivePreview();
}

function renderPreviewSection(sec) {
  if (!sec) return '';
  return `
    <div style="margin-bottom: 2.5rem;" id="psec_${sec.id}">
      <div style="margin-bottom: 1.25rem;">
        <h3 style="font-family: var(--font-display); font-size: 1.2rem; font-weight: 800;">${escapeHtml(sec.title || '')}</h3>
        ${sec.description ? `<p style="font-size: 0.85rem; color: var(--text-muted);">${escapeHtml(sec.description)}</p>` : ''}
      </div>

      <div style="display: flex; flex-wrap: wrap; gap: 1rem;">
        ${(sec.fields || []).map(f => renderPreviewField(sec, f)).join('')}
      </div>
    </div>
  `;
}

function renderPreviewField(sec, f) {
  if (f.type === 'repeatable_group') {
    return renderPreviewRepeatableGroup(sec, f);
  }

  const widthStyle = f.width === '50%' ? 'width: calc(50% - 0.5rem);' : (f.width === '33%' ? 'width: calc(33.333% - 0.7rem);' : 'width: 100%;');

  return `
    <div class="preview-field-wrap" id="pfield_${f.id}" style="${widthStyle}">
      ${f.type !== 'heading' && f.type !== 'divider' && f.type !== 'info' ? `
        <label style="display: block; font-family: var(--font-display); font-weight: 800; font-size: 0.88rem; margin-bottom: 0.35rem;">
          <span>${escapeHtml(f.label || '')}</span>
          ${f.required ? '<span class="required-asterisk">*</span>' : ''}
        </label>
      ` : ''}

      ${renderPreviewInteractiveControl(f)}

      ${f.description ? `<small style="display: block; color: var(--text-muted); font-size: 0.75rem; margin-top: 0.25rem;">${escapeHtml(f.description)}</small>` : ''}
    </div>
  `;
}

function renderPreviewRepeatableGroup(sec, group) {
  const currentCount = previewRepeatableEntries[group.id] || group.defaultEntries || 2;
  const subfields = group.fields || [];

  return `
    <div style="width: 100%; background: #faf8f2; border: 2px solid var(--border-color); border-radius: 10px; padding: 1.25rem; margin-bottom: 1rem;">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 1rem;">
        <h4 style="font-family: var(--font-display); font-size: 1.05rem; font-weight: 800;">${escapeHtml(group.label || 'Team Members')}</h4>
        <span class="meta-chip">${currentCount} Entries</span>
      </div>

      ${Array.from({ length: currentCount }).map((_, idx) => `
        <div style="background: #ffffff; border: 1.5px solid var(--border-color); border-radius: 8px; padding: 1rem; margin-bottom: 0.85rem;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.65rem;">
            <span style="font-family: var(--font-display); font-weight: 800; font-size: 0.85rem;">#${idx + 1} ${escapeHtml(group.label)}</span>
            ${currentCount > (group.minEntries || 1) ? `
              <button type="button" class="action-btn-sm" onclick="removePreviewRepeatableEntry('${group.id}')" style="font-size: 0.72rem; padding: 0.2rem 0.5rem; color: #dc2626;">
                Remove
              </button>
            ` : ''}
          </div>
          <div style="display: flex; flex-wrap: wrap; gap: 0.75rem;">
            ${subfields.map(sub => `
              <div style="${sub.width === '50%' ? 'width: calc(50% - 0.4rem);' : 'width: 100%;'}">
                <label style="display: block; font-family: var(--font-display); font-weight: 700; font-size: 0.78rem; margin-bottom: 0.25rem;">
                  <span>${escapeHtml(sub.label)}</span>
                  ${sub.required ? '<span class="required-asterisk">*</span>' : ''}
                </label>
                <input type="text" class="prop-input" placeholder="${escapeHtml(sub.placeholder || '')}">
              </div>
            `).join('')}
          </div>
        </div>
      `).join('')}

      ${currentCount < (group.maxEntries || 5) ? `
        <button type="button" class="action-btn-sm" onclick="addPreviewRepeatableEntry('${group.id}', ${group.maxEntries || 5})" style="width: 100%; justify-content: center;">
          ${escapeHtml(group.addLabel || '+ Add Member')}
        </button>
      ` : ''}
    </div>
  `;
}

function addPreviewRepeatableEntry(groupId, max) {
  const cur = previewRepeatableEntries[groupId] || 2;
  if (cur < max) {
    previewRepeatableEntries[groupId] = cur + 1;
    renderInteractivePreview();
  }
}

function removePreviewRepeatableEntry(groupId) {
  const cur = previewRepeatableEntries[groupId] || 2;
  if (cur > 1) {
    previewRepeatableEntries[groupId] = cur - 1;
    renderInteractivePreview();
  }
}

function renderPreviewInteractiveControl(f) {
  if (f.type === 'textarea') {
    return `<textarea class="prop-textarea" placeholder="${escapeHtml(f.placeholder || '')}" oninput="handlePreviewInputChange('${f.id}', this.value)"></textarea>`;
  } else if (f.type === 'dropdown' || f.type === 'select') {
    return `
      <select class="prop-select" onchange="handlePreviewInputChange('${f.id}', this.value)">
        <option value="">${escapeHtml(f.placeholder || 'Select an option')}</option>
        ${(f.options || []).map(opt => `<option value="${escapeHtml(opt)}">${escapeHtml(opt)}</option>`).join('')}
      </select>
    `;
  } else if (f.type === 'radio') {
    return `
      <div style="display: flex; gap: 1rem; flex-wrap: wrap;">
        ${(f.options || []).map(opt => `
          <label style="display: flex; align-items: center; gap: 0.4rem; font-size: 0.88rem; cursor: pointer;">
            <input type="radio" name="p_${f.id}" value="${escapeHtml(opt)}" onchange="handlePreviewInputChange('${f.id}', this.value)">
            <span>${escapeHtml(opt)}</span>
          </label>
        `).join('')}
      </div>
    `;
  } else if (f.type === 'checkbox') {
    return `
      <div style="display: flex; gap: 1rem; flex-wrap: wrap;">
        ${(f.options || []).map(opt => `
          <label style="display: flex; align-items: center; gap: 0.4rem; font-size: 0.88rem; cursor: pointer;">
            <input type="checkbox" value="${escapeHtml(opt)}" onchange="handlePreviewCheckboxChange('${f.id}', this)">
            <span>${escapeHtml(opt)}</span>
          </label>
        `).join('')}
      </div>
    `;
  } else if (f.type === 'file') {
    return `
      <input type="file" class="prop-input" accept="${(f.allowedExtensions || []).map(e => `.${e}`).join(',')}" style="padding: 0.4rem;">
    `;
  } else if (f.type === 'heading') {
    return `<h3 style="font-family: var(--font-display); font-size: 1.2rem; font-weight: 800;">${escapeHtml(f.label || '')}</h3>`;
  } else if (f.type === 'divider') {
    return `<hr style="border: 0; border-top: 2px dashed #cbd5e1; width: 100%;">`;
  } else if (f.type === 'info') {
    return `
      <div style="background: #fffbeb; border: 1.5px solid #d97706; border-radius: 8px; padding: 0.85rem; font-size: 0.88rem; color: #92400e; width: 100%; white-space: pre-line;">
        ${escapeHtml(f.content || '')}
      </div>
    `;
  } else if (f.type === 'terms') {
    return `
      <label style="display: flex; align-items: flex-start; gap: 0.5rem; font-size: 0.85rem; color: #333; cursor: pointer;">
        <input type="checkbox" required style="margin-top: 3px;">
        <span>${escapeHtml(f.termsText || 'I accept all rules.')}</span>
      </label>
    `;
  }

  return `<input type="${f.type === 'number' ? 'number' : (f.type === 'email' ? 'email' : (f.type === 'url' ? 'url' : 'text'))}" class="prop-input" placeholder="${escapeHtml(f.placeholder || '')}" oninput="handlePreviewInputChange('${f.id}', this.value)">`;
}

function handlePreviewInputChange(fieldId, val) {
  previewValues[fieldId] = val;
  evaluatePreviewConditions();
}

function handlePreviewCheckboxChange(fieldId, input) {
  if (!previewValues[fieldId]) previewValues[fieldId] = [];
  if (input.checked) {
    previewValues[fieldId].push(input.value);
  } else {
    previewValues[fieldId] = previewValues[fieldId].filter(v => v !== input.value);
  }
  evaluatePreviewConditions();
}

function evaluatePreviewConditions() {
  if (!activeForm || !activeForm.sections) return;

  for (const sec of activeForm.sections) {
    for (const f of (sec.fields || [])) {
      if (f.conditional && f.conditional.rules && f.conditional.rules.length > 0) {
        const el = document.getElementById(`pfield_${f.id}`);
        if (!el) continue;

        let visible = true;
        for (const r of f.conditional.rules) {
          const targetVal = previewValues[r.field] || '';
          let match = false;
          if (r.operator === 'equals') match = (String(targetVal).toLowerCase() === String(r.value).toLowerCase());
          else if (r.operator === 'not_equals') match = (String(targetVal).toLowerCase() !== String(r.value).toLowerCase());
          else if (r.operator === 'contains') match = String(targetVal).toLowerCase().includes(String(r.value).toLowerCase());
          else if (r.operator === 'is_empty') match = (!targetVal || targetVal.length === 0);
          else if (r.operator === 'is_not_empty') match = (targetVal && targetVal.length > 0);

          if (!match) {
            visible = false;
            break;
          }
        }

        el.style.display = visible ? 'block' : 'none';
      }
    }
  }
}

function simulatePreviewSubmit() {
  alert('Preview Mode: Form validation passed! This was a simulation; no real submission was recorded.');
}

// ── 16. FORM SETTINGS MODAL ──
function openFormSettingsModal() {
  if (!activeForm) return;
  const modal = document.getElementById('formSettingsModal');
  if (!modal) return;

  document.getElementById('setting_formTitle').value = activeForm.title || '';
  document.getElementById('setting_formSlug').value = activeForm.slug || '';
  document.getElementById('setting_formDesc').value = activeForm.description || '';

  const cfg = activeForm.settings || {};
  document.getElementById('setting_themeColor').value = cfg.theme?.primaryColor || '#ff4359';
  document.getElementById('setting_eventDate').value = cfg.eventDate || '';
  document.getElementById('setting_eventTime').value = cfg.eventTime || '';
  document.getElementById('setting_eventVenue').value = cfg.eventVenue || '';
  document.getElementById('setting_multiPage').checked = !!cfg.multiPage;
  document.getElementById('setting_isLive').checked = (cfg.isLive !== false);
  document.getElementById('setting_closedMessage').value = cfg.closedMessage || 'Form is out of date. Check NexCell updates and events section.';
  document.getElementById('setting_submitButtonText').value = cfg.submitButtonText || 'Submit Registration';

  modal.style.display = 'flex';
}

function closeFormSettingsModal() {
  const modal = document.getElementById('formSettingsModal');
  if (modal) modal.style.display = 'none';
}

function saveFormSettingsFromModal() {
  if (!activeForm) return;
  pushHistorySnapshot();

  activeForm.title = document.getElementById('setting_formTitle').value.trim();
  activeForm.slug = document.getElementById('setting_formSlug').value.trim() || activeForm.id;
  activeForm.description = document.getElementById('setting_formDesc').value.trim();

  if (!activeForm.settings) activeForm.settings = {};
  activeForm.settings.eventDate = document.getElementById('setting_eventDate').value;
  activeForm.settings.eventTime = document.getElementById('setting_eventTime').value;
  activeForm.settings.eventVenue = document.getElementById('setting_eventVenue').value;
  activeForm.settings.multiPage = document.getElementById('setting_multiPage').checked;
  activeForm.settings.isLive = document.getElementById('setting_isLive').checked;
  activeForm.settings.closedMessage = document.getElementById('setting_closedMessage').value;
  activeForm.settings.submitButtonText = document.getElementById('setting_submitButtonText').value;

  if (!activeForm.settings.theme) activeForm.settings.theme = {};
  activeForm.settings.theme.primaryColor = document.getElementById('setting_themeColor').value;

  closeFormSettingsModal();
  renderBuilderWorkspace();
  scheduleAutosave();
  showToast('Settings updated.');
}

// ── 17. SUBMISSIONS & TEAMS DASHBOARD ──
async function loadSubmissions() {
  try {
    const res = await fetch('/api/submissions');
    if (res.ok) {
      const data = await res.json();
      allSubmissions = Array.isArray(data) ? data : (data.submissions || []);
      renderSubmissionsTable();
    }
  } catch (err) {
    console.error('Error loading submissions:', err);
  }
}

function populateFormFilterDropdown() {
  const sel = document.getElementById('submissionFormFilter');
  if (!sel) return;

  const currentVal = sel.value;
  sel.innerHTML = `
    <option value="all">Filter by Form (All Forms)</option>
    ${allForms.map(f => `<option value="${f.id}">${escapeHtml(f.title || f.id)}</option>`).join('')}
  `;
  sel.value = currentVal || 'all';
}

function renderSubmissionsTable() {
  const tbody = document.getElementById('submissionsTbody');
  if (!tbody) return;

  const formFilter = document.getElementById('submissionFormFilter')?.value || 'all';
  const statusFilter = document.getElementById('submissionStatusFilter')?.value || 'all';
  const attendanceFilter = document.getElementById('submissionAttendanceFilter')?.value || 'all';
  const search = (document.getElementById('submissionsSearchInput')?.value || '').toLowerCase().trim();

  let filtered = allSubmissions.filter(s => {
    const fid = s.form_id || s.formId || 'form_ideathon_default';
    const formMatch = (formFilter === 'all') || (fid === formFilter);
    const statusMatch = (statusFilter === 'all') || (s.status === statusFilter);
    const attendanceMatch = (attendanceFilter === 'all') || 
      (attendanceFilter === 'present' && !!s.attendance) || 
      (attendanceFilter === 'absent' && !s.attendance);

    const leaderName = (s.leader?.name || s.name || s.full_name || '').toLowerCase();
    const teamName = (s.team_name || s.teamName || s.idea?.title || '').toLowerCase();
    const email = (s.leader?.email || s.email || '').toLowerCase();
    const college = (s.leader?.college || s.college || '').toLowerCase();
    const teamId = String(s.team_id || s.teamId || s.id || '').toLowerCase();

    const searchMatch = !search || leaderName.includes(search) || teamName.includes(search) || email.includes(search) || college.includes(search) || teamId.includes(search);

    return formMatch && statusMatch && attendanceMatch && searchMatch;
  });

  // Update Stats
  if (document.getElementById('statTotalSubs')) document.getElementById('statTotalSubs').textContent = filtered.length;
  if (document.getElementById('statAcceptedSubs')) document.getElementById('statAcceptedSubs').textContent = filtered.filter(s => s.status === 'accepted').length;
  if (document.getElementById('statPendingSubs')) document.getElementById('statPendingSubs').textContent = filtered.filter(s => s.status === 'pending').length;
  if (document.getElementById('statRejectedSubs')) document.getElementById('statRejectedSubs').textContent = filtered.filter(s => s.status === 'rejected').length;
  if (document.getElementById('statPresentSubs')) document.getElementById('statPresentSubs').textContent = allSubmissions.filter(s => !!s.attendance).length;
  if (document.getElementById('statAbsentSubs')) document.getElementById('statAbsentSubs').textContent = allSubmissions.filter(s => !s.attendance).length;

  let totalAttendees = 0;
  filtered.forEach(s => {
    const mems = s.members ? s.members.length : 0;
    totalAttendees += (1 + mems);
  });
  document.getElementById('statAttendeesCount').textContent = totalAttendees;

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" style="text-align: center; padding: 2rem;">No matching submissions found.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered.map(s => {
    const subId = s.team_id || s.teamId || s.id || s.submission_id || '—';
    const teamTitle = s.team_name || s.teamName || s.idea?.title || 'Participant';
    const leaderName = s.leader?.name || s.name || s.full_name || '—';
    const leaderEmail = s.leader?.email || s.email || '—';
    const leaderPhone = s.leader?.phone || s.phone || '—';
    const college = s.leader?.college || s.college || '—';
    const memCount = s.members ? (1 + s.members.length) : 1;
    const isAttended = !!s.attendance;
    const status = s.status || 'pending';

    return `
      <tr>
        <td style="font-family: monospace; font-weight: 800; font-size: 0.95rem; color: #111;">${escapeHtml(subId)}</td>
        <td>
          <strong>${escapeHtml(teamTitle)}</strong>
          ${s.idea?.title && s.idea?.title !== teamTitle ? `<br><small style="color: var(--text-muted);">${escapeHtml(s.idea.title)}</small>` : ''}
          ${s.form_title ? `<br><span class="meta-chip" style="font-size: 0.7rem; margin-top: 0.2rem; background: #f0fdf4; color: #166534; border-color: #86efac;">${escapeHtml(s.form_title)}</span>` : ''}
        </td>
        <td>
          <strong>${escapeHtml(leaderName)}</strong><br>
          <small style="color: var(--text-muted);">${escapeHtml(leaderEmail)}</small><br>
          <small style="color: var(--text-muted);">${escapeHtml(leaderPhone)}</small>
        </td>
        <td>${escapeHtml(college)}</td>
        <td><span class="meta-chip">${memCount}</span></td>
        <td>
          <select class="field-select" style="font-size: 0.78rem; padding: 0.25rem 0.5rem;" onchange="updateSubmissionStatus('${subId}', this.value)">
            <option value="pending" ${status === 'pending' ? 'selected' : ''}>Pending</option>
            <option value="accepted" ${status === 'accepted' ? 'selected' : ''}>Accepted</option>
            <option value="rejected" ${status === 'rejected' ? 'selected' : ''}>Rejected</option>
          </select>
        </td>
        <td>
          <label style="display: flex; align-items: center; gap: 0.35rem; cursor: pointer; font-size: 0.8rem;">
            <input type="checkbox" ${isAttended ? 'checked' : ''} onchange="toggleSubmissionAttendance('${subId}', this.checked)">
            <span>${isAttended ? 'Present' : 'Absent'}</span>
          </label>
        </td>
        <td>
          <div style="display: flex; gap: 0.35rem;">
            <button type="button" class="action-btn-sm" onclick="viewSubmissionDetails('${subId}')" title="View all answers & uploaded files">
              Details
            </button>
            <button type="button" class="field-action-icon-btn" onclick="deleteSubmission('${subId}')" title="Delete submission (Password Protected)" style="color: #dc2626;">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

async function updateSubmissionStatus(subId, newStatus) {
  try {
    const res = await fetch('/api/submissions/update-status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': getStudioCsrf() },
      credentials: 'include',
      body: JSON.stringify({ submission_id: subId, status: newStatus })
    });
    if (res.ok) {
      showToast(`Status updated to ${newStatus}`);
      await loadSubmissions();
    }
  } catch (err) {
    console.error('Failed to update status:', err);
  }
}

async function toggleSubmissionAttendance(subId, attended) {
  try {
    const res = await fetch('/api/submissions/update-status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': getStudioCsrf() },
      credentials: 'include',
      body: JSON.stringify({ submission_id: subId, attendance: attended })
    });
    if (res.ok) {
      showToast(attended ? 'Marked Present' : 'Marked Absent');
      await loadSubmissions();
    }
  } catch (err) {
    console.error('Failed to update attendance:', err);
  }
}

// ── PROTECTED SUBMISSION DELETION (SECURITY CHECK) ──
let pendingDeleteSubId = null;

function deleteSubmission(subId) {
  pendingDeleteSubId = subId;
  const modal = document.getElementById('deleteConfirmModal');
  const targetDisplay = document.getElementById('deleteTargetIdDisplay');
  const passInput = document.getElementById('deleteAdminPasswordInput');
  const errBox = document.getElementById('deleteModalError');

  if (targetDisplay) targetDisplay.textContent = subId;
  if (passInput) {
    passInput.value = '';
    passInput.onkeydown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        submitProtectedDeletion();
      }
    };
  }
  if (errBox) {
    errBox.textContent = '';
    errBox.style.display = 'none';
  }
  if (modal) {
    modal.style.display = 'flex';
    setTimeout(() => { passInput?.focus(); }, 120);
  }
}

function closeDeleteConfirmModal() {
  const modal = document.getElementById('deleteConfirmModal');
  if (modal) modal.style.display = 'none';
  pendingDeleteSubId = null;
}

async function submitProtectedDeletion() {
  if (!pendingDeleteSubId) return;
  const passInput = document.getElementById('deleteAdminPasswordInput');
  const errBox = document.getElementById('deleteModalError');
  const btn = document.getElementById('btnConfirmDeleteSubmission');
  const password = (passInput?.value || '').trim();

  if (!password) {
    if (errBox) {
      errBox.textContent = 'Please enter the admin security passphrase.';
      errBox.style.display = 'block';
    }
    return;
  }

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<span>Verifying...</span>';
  }

  try {
    const res = await fetch('/api/submissions/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': getStudioCsrf() },
      credentials: 'include',
      body: JSON.stringify({
        submission_id: pendingDeleteSubId,
        password: password
      })
    });
    const data = await res.json();
    if (res.ok && (data.ok || data.success)) {
      showToast(`Submission ${pendingDeleteSubId} permanently deleted.`);
      closeDeleteConfirmModal();
      await loadSubmissions();
      loadFormsList();
    } else {
      if (errBox) {
        errBox.textContent = data.error || 'Incorrect admin security passphrase. Deletion denied.';
        errBox.style.display = 'block';
      }
    }
  } catch (err) {
    console.error('Failed to delete submission:', err);
    if (errBox) {
      errBox.textContent = 'Network or server error while deleting. Please try again.';
      errBox.style.display = 'block';
    }
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<span>Authorize & Delete</span>';
    }
  }
}

// ── DYNAMIC SUBMISSION DETAILS MODAL WITH DOCUMENT & FILE VAULT ──
function viewSubmissionDetails(subId) {
  const sub = allSubmissions.find(s => (
    String(s.team_id) === String(subId) ||
    String(s.teamId) === String(subId) ||
    String(s.id) === String(subId) ||
    String(s.submission_id) === String(subId)
  ));
  if (!sub) return;

  const modal = document.getElementById('submissionDetailModal');
  const title = document.getElementById('submissionModalTitle');
  const body = document.getElementById('submissionModalBody');

  const cleanTeamId = sub.team_id || sub.teamId || sub.id || sub.submission_id || subId;
  const teamName = sub.team_name || sub.teamName || sub.idea?.title || 'Participant Team';
  const formTitle = sub.form_title || 'Registration Form';
  const leader = sub.leader || {};
  const status = sub.status || 'pending';

  title.textContent = `Submission Details: ${teamName}`;

  // 1. Gather all uploaded documents & files across the entire submission
  const filesList = [];

  // A. Leader ID Card
  const leaderIdCard = leader.id_card_url || sub.leader_id_card || sub.id_card_url;
  if (leaderIdCard) {
    filesList.push({
      title: 'Leader College ID / Bonafide Certificate',
      url: leaderIdCard,
      category: 'Leader ID Proof'
    });
  }

  // B. Team Members ID Cards
  if (Array.isArray(sub.members)) {
    sub.members.forEach((m, idx) => {
      const mCard = m.id_card_url || m.idCard;
      if (mCard) {
        filesList.push({
          title: `Member #${idx + 2} (${m.name || 'Student'}) ID Card`,
          url: mCard,
          category: 'Member ID Proof'
        });
      }
    });
  }

  // C. Payment Screenshot / Receipt
  const payScreenshot = sub.payment?.screenshot_url || sub.payment_screenshot;
  if (payScreenshot) {
    filesList.push({
      title: 'Payment Confirmation Screenshot / Receipt',
      url: payScreenshot,
      category: 'Payment Verification'
    });
  }

  // D. Explicit uploaded_files array
  if (Array.isArray(sub.uploaded_files)) {
    sub.uploaded_files.forEach((f, idx) => {
      const fUrl = typeof f === 'string' ? f : (f.url || f.file_url || f.path);
      const fTitle = typeof f === 'object' ? (f.label || f.name || f.filename || `Uploaded Document #${idx + 1}`) : `Uploaded Document #${idx + 1}`;
      if (fUrl && !filesList.some(item => item.url === fUrl)) {
        filesList.push({
          title: fTitle,
          url: fUrl,
          category: 'Form Upload'
        });
      }
    });
  }

  // E. Scan answers / custom_responses for uploaded file URLs
  const allAnswers = { ...(sub.custom_responses || {}), ...(sub.answers || {}) };
  for (const [key, val] of Object.entries(allAnswers)) {
    if (typeof val === 'string') {
      const lower = val.toLowerCase();
      if (val.startsWith('/uploads/') || lower.endsWith('.pdf') || lower.endsWith('.png') || lower.endsWith('.jpg') || lower.endsWith('.jpeg') || lower.endsWith('.webp')) {
        if (!filesList.some(item => item.url === val)) {
          filesList.push({
            title: key,
            url: val,
            category: 'Attachment'
          });
        }
      }
    } else if (Array.isArray(val)) {
      val.forEach((item, i) => {
        if (typeof item === 'string' && (item.startsWith('/uploads/') || item.match(/\.(pdf|png|jpg|jpeg|webp)$/i))) {
          if (!filesList.some(f => f.url === item)) {
            filesList.push({
              title: `${key} (File #${i + 1})`,
              url: item,
              category: 'Attachment'
            });
          }
        }
      });
    }
  }

  // Render Document & File Vault HTML
  let filesVaultHtml = '';
  if (filesList.length > 0) {
    filesVaultHtml = `
      <div style="margin-top: 1.5rem; background: #ffffff; border: 2.5px solid #111; border-radius: 10px; padding: 1.25rem; box-shadow: 3px 3px 0 #111;">
        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 0.85rem; border-bottom: 1.5px dashed #cbd5e1; padding-bottom: 0.65rem;">
          <div style="display: flex; align-items: center; gap: 0.5rem;">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="12" y1="18" x2="12" y2="12"></line><line x1="9" y1="15" x2="15" y2="15"></line></svg>
            <h4 style="font-family: var(--font-display); font-weight: 800; font-size: 1.05rem; margin: 0;">Document & File Vault</h4>
          </div>
          <span class="meta-chip" style="background: #f1f5f9; font-weight: 800;">${filesList.length} Uploaded ${filesList.length === 1 ? 'File' : 'Files'}</span>
        </div>

        <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 1rem;">
          ${filesList.map((f, i) => {
            const isImg = /\.(png|jpe?g|webp|gif|svg)$/i.test(f.url) || f.url.startsWith('data:image/');
            const isPdf = /\.pdf$/i.test(f.url);
            const ext = isPdf ? 'PDF' : (isImg ? 'IMAGE' : 'FILE');

            return `
              <div style="background: #faf8f2; border: 2px solid #111; border-radius: 8px; padding: 0.85rem; box-shadow: 2px 2px 0 #111; display: flex; flex-direction: column; justify-content: space-between;">
                <div>
                  <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.4rem;">
                    <span class="meta-chip" style="font-size: 0.68rem; background: ${isPdf ? '#fee2e2' : (isImg ? '#e0f2fe' : '#f3f4f6')}; color: ${isPdf ? '#991b1b' : (isImg ? '#0369a1' : '#374151')}; border-color: ${isPdf ? '#f87171' : (isImg ? '#38bdf8' : '#9ca3af')}; font-weight: 800;">
                      ${ext} · ${escapeHtml(f.category)}
                    </span>
                  </div>
                  <div style="font-weight: 800; font-size: 0.85rem; margin-bottom: 0.6rem; color: #111;">
                    ${escapeHtml(f.title)}
                  </div>

                  ${isImg ? `
                    <div style="text-align: center; margin-bottom: 0.75rem;">
                      <a href="${f.url}" target="_blank" title="Click to view full image in new tab">
                        <img src="${f.url}" alt="${escapeHtml(f.title)}" style="max-width: 100%; max-height: 140px; border: 1.5px solid #111; border-radius: 6px; box-shadow: 2px 2px 0 #111; object-fit: contain; background: #ffffff; cursor: pointer; transition: transform 0.15s;" onmouseover="this.style.transform='scale(1.02)'" onmouseout="this.style.transform='scale(1)'" onerror="this.parentElement.innerHTML='<span style=\\'font-size:0.8rem;color:#888;\\'>[Image Preview Unavailable]</span>'">
                      </a>
                    </div>
                  ` : `
                    <div style="text-align: center; padding: 1.25rem 0.5rem; margin-bottom: 0.75rem; background: #ffffff; border: 1.5px solid #111; border-radius: 6px;">
                      <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="${isPdf ? '#dc2626' : '#4b5563'}" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>
                      <div style="font-size: 0.75rem; font-weight: 700; color: #555; margin-top: 0.25rem;">${isPdf ? 'Portable Document (PDF)' : 'Attached Document'}</div>
                    </div>
                  `}
                </div>

                <a href="${f.url}" target="_blank" download class="action-btn-sm" style="display: flex; align-items: center; justify-content: center; gap: 0.4rem; text-decoration: none; width: 100%; box-sizing: border-box; background: #ffffff; color: #111; font-weight: 700;">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
                  <span>Open / Download ${ext}</span>
                </a>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  } else {
    filesVaultHtml = `
      <div style="margin-top: 1.5rem; background: #faf8f2; border: 2px dashed #cbd5e1; border-radius: 8px; padding: 1.25rem; text-align: center; color: var(--text-muted); font-size: 0.88rem;">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-bottom: 0.35rem;"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
        <div>No uploaded documents or bonafide certificates attached to this submission.</div>
      </div>
    `;
  }

  // 2. Additional Team Members HTML
  let membersHtml = '';
  if (sub.members && sub.members.length > 0) {
    membersHtml = `
      <div style="margin-top: 1.5rem;">
        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 0.65rem;">
          <h4 style="font-family: var(--font-display); font-weight: 800; font-size: 1rem; margin: 0;">
            Team Members Roster (${sub.members.length})
          </h4>
          <span class="meta-chip">Total Team Size: ${1 + sub.members.length}</span>
        </div>
        <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 0.75rem;">
          ${sub.members.map((m, idx) => `
            <div style="background: #faf8f2; border: 1.5px solid var(--border-color); border-radius: 8px; padding: 0.75rem 0.9rem; font-size: 0.85rem; box-shadow: 2px 2px 0 var(--border-color);">
              <div style="font-weight: 800; font-size: 0.92rem; color: #111;">Member #${idx + 2}: ${escapeHtml(m.name || 'Member')}</div>
              <div style="color: var(--text-muted); margin-top: 0.15rem;">${escapeHtml(m.stream || '')} · Year: ${escapeHtml(m.year || '')} ${m.gender ? `· ${escapeHtml(m.gender)}` : ''}</div>
              <div style="margin-top: 0.35rem; font-size: 0.8rem; word-break: break-all;">
                <div>Email: ${escapeHtml(m.email || '—')}</div>
                <div>Phone: ${escapeHtml(m.phone || '—')}</div>
              </div>
              ${(m.id_card_url || m.idCard) ? `
                <div style="margin-top: 0.5rem;">
                  <a href="${m.id_card_url || m.idCard}" target="_blank" class="action-btn-sm" style="font-size: 0.75rem; padding: 0.25rem 0.55rem; display: inline-flex; align-items: center; gap: 0.3rem;">
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>
                    <span>Member ID Card</span>
                  </a>
                </div>
              ` : ''}
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  // 3. Dynamic Form Question Responses
  let customAnswersHtml = '';
  const pureAnswers = {};
  for (const [q, a] of Object.entries(allAnswers)) {
    if (typeof a === 'string' && a.startsWith('/uploads/')) continue;
    pureAnswers[q] = a;
  }
  if (Object.keys(pureAnswers).length > 0) {
    customAnswersHtml = `
      <div style="margin-top: 1.5rem;">
        <h4 style="font-family: var(--font-display); font-weight: 800; font-size: 1rem; margin-bottom: 0.65rem;">
          Form Question Responses
        </h4>
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 0.65rem;">
          ${Object.entries(pureAnswers).map(([q, a]) => `
            <div style="background: #ffffff; border: 1.5px solid #111; border-radius: 8px; padding: 0.75rem; box-shadow: 2px 2px 0 #111;">
              <div style="font-weight: 800; font-size: 0.8rem; color: #4b5563; text-transform: uppercase; letter-spacing: 0.03em;">${escapeHtml(q)}</div>
              <div style="font-size: 0.92rem; font-weight: 600; margin-top: 0.25rem; color: #111; line-height: 1.4;">${escapeHtml(Array.isArray(a) ? a.join(', ') : String(a))}</div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  // 4. Payment Verification Block
  let paymentHtml = '';
  if (sub.payment || sub.payment_screenshot || sub.payment_utr) {
    const pay = sub.payment || {};
    const amt = pay.amount !== undefined ? pay.amount : 0;
    const utr = pay.utr_number || sub.payment_utr || '—';
    const screenshot = pay.screenshot_url || sub.payment_screenshot;
    const pStatus = pay.status || (amt > 0 ? 'pending_verification' : 'free');

    paymentHtml = `
      <div style="margin-top: 1.5rem; background: #ffffff; border: 2.5px solid #111; border-radius: 10px; padding: 1.25rem; box-shadow: 3px 3px 0 #111;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.75rem; border-bottom: 1.5px dashed #cbd5e1; padding-bottom: 0.6rem;">
          <div style="display: flex; align-items: center; gap: 0.5rem;">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="2" y="5" width="20" height="14" rx="2"></rect><line x1="2" y1="10" x2="22" y2="10"></line></svg>
            <h4 style="font-family: var(--font-display); font-weight: 800; font-size: 1.05rem; margin: 0;">Payment Verification</h4>
          </div>
          <span class="meta-chip" style="background: ${amt > 0 ? '#fef3c7' : '#dcfce7'}; font-weight: 800; font-size: 0.82rem;">
            ${amt > 0 ? `INR ${amt} · ${pStatus.toUpperCase()}` : 'FREE (INR 0)'}
          </span>
        </div>

        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 0.75rem; font-size: 0.88rem; margin-bottom: 0.85rem;">
          <div>
            <label style="color: var(--text-muted); font-size: 0.75rem; font-weight: 700; display: block;">Payment Amount:</label>
            <div style="font-weight: 800; font-size: 1.1rem; color: #111;">INR ${amt}</div>
          </div>
          <div>
            <label style="color: var(--text-muted); font-size: 0.75rem; font-weight: 700; display: block;">12-Digit UTR / Transaction Reference:</label>
            <div style="font-family: monospace; font-weight: 800; font-size: 1.05rem; color: #0b7348;">${escapeHtml(utr)}</div>
          </div>
          <div>
            <label style="color: var(--text-muted); font-size: 0.75rem; font-weight: 700; display: block;">Verification Status:</label>
            <div style="font-weight: 700; text-transform: uppercase;">${escapeHtml(pStatus)}</div>
          </div>
        </div>

        ${screenshot ? `
          <div style="background: #faf8f2; border: 1.5px solid #111; border-radius: 8px; padding: 0.85rem;">
            <label style="font-size: 0.78rem; color: #444; font-weight: 800; display: block; margin-bottom: 0.5rem;">Payment Confirmation Screenshot / Receipt:</label>
            <div style="display: flex; align-items: center; gap: 1rem; flex-wrap: wrap;">
              <a href="${screenshot}" target="_blank" title="Click to view full screenshot">
                <img src="${screenshot}" alt="Receipt" style="max-width: 140px; max-height: 140px; border: 2px solid #111; border-radius: 6px; box-shadow: 2px 2px 0 #111; object-fit: contain; background: #ffffff;" onerror="this.parentElement.innerHTML='<span style=\\'font-size:0.8rem;color:#888;\\'>[Receipt image preview unavailable]</span>'">
              </a>
              <div>
                <a href="${screenshot}" target="_blank" download class="action-btn-sm" style="display: inline-flex; align-items: center; gap: 0.4rem; text-decoration: none;">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>
                  <span>Open Full Receipt in New Tab</span>
                </a>
              </div>
            </div>
          </div>
        ` : ''}
      </div>
    `;
  }

  // 5. Construct Complete Modal Body
  body.innerHTML = `
    <!-- Top Action & Ticket Link Header Strip -->
    <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.75rem; background: #ffffff; border: 2.5px solid #111; border-radius: 10px; padding: 1rem 1.25rem; box-shadow: 3px 3px 0 #111; margin-bottom: 1.25rem;">
      <div>
        <div style="display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap;">
          <span class="meta-chip" style="background: #fee2e2; color: #991b1b; border-color: #f87171; font-weight: 800; font-family: monospace; font-size: 0.95rem;">
            TEAM ID: ${escapeHtml(cleanTeamId)}
          </span>
          <span class="meta-chip" style="background: #e0f2fe; color: #0369a1; border-color: #38bdf8;">
            ${escapeHtml(formTitle)}
          </span>
          <span class="meta-chip" style="text-transform: uppercase; font-weight: 800;">
            ${escapeHtml(status)}
          </span>
        </div>
        <div style="font-family: var(--font-display); font-weight: 800; font-size: 1.25rem; margin-top: 0.35rem; color: #111;">
          ${escapeHtml(teamName)}
        </div>
      </div>

      <div>
        <a href="/ticket?team=${encodeURIComponent(cleanTeamId)}" target="_blank" class="action-btn-sm" style="background: var(--retro-yellow); color: #111; text-decoration: none; display: inline-flex; align-items: center; gap: 0.45rem; font-weight: 800; padding: 0.55rem 0.95rem; border: 2px solid #111; box-shadow: 2px 2px 0 #111;">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>
          <span>Open Live Ticket Pass (/ticket?team=${escapeHtml(cleanTeamId)})</span>
        </a>
      </div>
    </div>

    <!-- Team Leader Profile Card -->
    <div style="background: #faf8f2; border: 2px solid #111; border-radius: 10px; padding: 1.25rem; box-shadow: 2px 2px 0 #111;">
      <h4 style="font-family: var(--font-display); font-weight: 800; font-size: 1rem; margin-bottom: 0.85rem; border-bottom: 1.5px dashed #cbd5e1; padding-bottom: 0.5rem;">
        Team Leader & Institution Profile
      </h4>

      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 1rem; font-size: 0.88rem;">
        <div>
          <label style="color: var(--text-muted); font-size: 0.75rem; font-weight: 700;">Leader Full Name</label>
          <div style="font-weight: 800; font-size: 1rem; color: #111;">${escapeHtml(leader.name || sub.name || '—')}</div>
        </div>
        <div>
          <label style="color: var(--text-muted); font-size: 0.75rem; font-weight: 700;">Email & Mobile</label>
          <div style="font-weight: 600;">${escapeHtml(leader.email || sub.email || '—')}<br>${escapeHtml(leader.phone || sub.phone || '—')}</div>
        </div>
        <div>
          <label style="color: var(--text-muted); font-size: 0.75rem; font-weight: 700;">College / Institute</label>
          <div style="font-weight: 600;">${escapeHtml(leader.college || sub.college || '—')}<br><small style="color: var(--text-muted);">${escapeHtml(leader.university || sub.university || '')}</small></div>
        </div>
        <div>
          <label style="color: var(--text-muted); font-size: 0.75rem; font-weight: 700;">Stream & Year</label>
          <div style="font-weight: 600;">${escapeHtml(leader.stream || sub.stream || '—')} (${escapeHtml(leader.year || sub.year || '')}) ${leader.gender ? `· ${escapeHtml(leader.gender)}` : ''}</div>
        </div>
        ${leader.linkedin || leader.github ? `
          <div>
            <label style="color: var(--text-muted); font-size: 0.75rem; font-weight: 700;">Social Profiles</label>
            <div style="display: flex; gap: 0.5rem; flex-wrap: wrap; margin-top: 0.2rem;">
              ${leader.linkedin ? `<a href="${leader.linkedin}" target="_blank" style="color: var(--sky-blue); font-weight: 700; font-size: 0.8rem;">LinkedIn</a>` : ''}
              ${leader.github ? `<a href="${leader.github}" target="_blank" style="color: #111; font-weight: 700; font-size: 0.8rem;">GitHub</a>` : ''}
            </div>
          </div>
        ` : ''}
      </div>
    </div>

    <!-- Project / Startup Idea Card -->
    ${sub.idea ? `
      <div style="margin-top: 1.5rem; background: #faf8f2; border: 2px solid #111; border-radius: 10px; padding: 1.25rem; box-shadow: 2px 2px 0 #111;">
        <h4 style="font-family: var(--font-display); font-weight: 800; font-size: 1rem; margin-bottom: 0.5rem; border-bottom: 1.5px dashed #cbd5e1; padding-bottom: 0.5rem;">
          Project / Startup Idea: ${escapeHtml(sub.idea.title || 'Untitled Pitch')}
        </h4>
        <div style="font-size: 0.88rem; color: #333; line-height: 1.55; white-space: pre-wrap;">${escapeHtml(sub.idea.description || sub.idea.summary || 'No pitch summary provided.')}</div>

        ${sub.idea.problem_statement ? `
          <div style="margin-top: 0.75rem; font-size: 0.85rem;">
            <strong>Problem Statement:</strong> ${escapeHtml(sub.idea.problem_statement)}
          </div>
        ` : ''}

        ${sub.idea.startup_stage ? `
          <div style="margin-top: 0.35rem; font-size: 0.85rem;">
            <strong>Startup Stage:</strong> <span class="meta-chip">${escapeHtml(sub.idea.startup_stage)}</span>
          </div>
        ` : ''}

        ${sub.idea.video_link ? `
          <div style="margin-top: 0.75rem;">
            <a href="${sub.idea.video_link}" target="_blank" class="action-btn-sm" style="display: inline-flex; align-items: center; gap: 0.4rem; font-size: 0.8rem; background: #e0f2fe; color: #0369a1; text-decoration: none;">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>
              <span>Watch Video Pitch (${escapeHtml(sub.idea.video_link)})</span>
            </a>
          </div>
        ` : ''}
      </div>
    ` : ''}

    <!-- Document & File Vault -->
    ${filesVaultHtml}

    <!-- Payment Verification -->
    ${paymentHtml}

    <!-- Team Members Roster -->
    ${membersHtml}

    <!-- Dynamic Form Question Responses -->
    ${customAnswersHtml}
  `;

  modal.style.display = 'flex';
}

function closeSubmissionModal() {
  const modal = document.getElementById('submissionDetailModal');
  if (modal) modal.style.display = 'none';
}

function exportSubmissionsCSV() {
  if (!allSubmissions || allSubmissions.length === 0) {
    alert('No submissions available to export.');
    return;
  }

  const rows = [
    ['Submission ID', 'Team Name', 'Leader Name', 'Leader Email', 'Leader Phone', 'College', 'Stream', 'Year', 'Idea Title', 'Members Count', 'Status', 'Attendance', 'Submitted At']
  ];

  allSubmissions.forEach(s => {
    rows.push([
      s.id || s.submission_id || s.team_id || '',
      s.team_name || s.teamName || '',
      s.leader?.name || s.name || '',
      s.leader?.email || s.email || '',
      s.leader?.phone || s.phone || '',
      s.leader?.college || s.college || '',
      s.leader?.stream || s.stream || '',
      s.leader?.year || s.year || '',
      s.idea?.title || '',
      s.members ? (1 + s.members.length) : 1,
      s.status || 'pending',
      s.attendance ? 'Yes' : 'No',
      s.createdAt || s.submitted_at || ''
    ]);
  });

  const csvContent = 'data:text/csv;charset=utf-8,' + rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
  const encodedUri = encodeURI(csvContent);
  const link = document.createElement('a');
  link.setAttribute('href', encodedUri);
  link.setAttribute('download', `nexcell_submissions_${Date.now()}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

function exportSubmissionsJSON() {
  if (!allSubmissions || allSubmissions.length === 0) {
    alert('No submissions available to export.');
    return;
  }
  const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(allSubmissions, null, 2));
  const link = document.createElement('a');
  link.setAttribute('href', dataStr);
  link.setAttribute('download', `nexcell_submissions_${Date.now()}.json`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

// ── 18. TOAST UTILITY ──
function showToast(msg) {
  const toast = document.getElementById('toastMsg');
  if (!toast) return;
  toast.textContent = msg;
  toast.style.display = 'flex';
  setTimeout(() => {
    toast.style.display = 'none';
  }, 3000);
}

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// ── 19. EXPLICIT GLOBAL WINDOW EXPORTS ──
window.switchAdminView = switchAdminView;
window.openFormInBuilder = openFormInBuilder;
window.startNewForm = startNewForm;
window.duplicateFormById = duplicateFormById;
window.deleteFormById = deleteFormById;
window.togglePublishStatusById = togglePublishStatusById;
window.openSubmissionsForForm = openSubmissionsForForm;
window.renderFormsList = renderFormsList;
window.renderSubmissionsTable = renderSubmissionsTable;
window.loadSubmissions = loadSubmissions;
window.loadFormsList = loadFormsList;
window.handleUndo = handleUndo;
window.handleRedo = handleRedo;
window.setBuilderViewport = setBuilderViewport;
window.toggleBuilderPreviewMode = toggleBuilderPreviewMode;
window.openFormSettingsModal = openFormSettingsModal;
window.closeFormSettingsModal = closeFormSettingsModal;
window.saveFormSettingsFromModal = saveFormSettingsFromModal;
window.saveFormSettings = saveFormSettingsFromModal;
window.exitBuilderToFormsList = exitBuilderToFormsList;
window.handleLogin = handleLogin;
window.handleLogout = handleLogout;
window.exportSubmissionsCSV = exportSubmissionsCSV;
window.exportSubmissionsJSON = exportSubmissionsJSON;
window.updateSubmissionStatus = updateSubmissionStatus;
window.toggleSubmissionAttendance = toggleSubmissionAttendance;
window.viewSubmissionDetails = viewSubmissionDetails;
window.closeSubmissionModal = closeSubmissionModal;
window.deleteSubmission = deleteSubmission;
window.closeDeleteConfirmModal = closeDeleteConfirmModal;
window.submitProtectedDeletion = submitProtectedDeletion;
window.addFieldToActiveSection = addFieldToActiveSection;
window.handleToolboxDragStart = handleToolboxDragStart;
window.togglePublishFromBuilder = togglePublishFromBuilder;
window.saveFormToServer = saveFormToServer;
window.addNewSection = addNewSection;
window.moveSection = moveSection;
window.duplicateSection = duplicateSection;
window.deleteSection = deleteSection;
window.selectSection = selectSection;
window.selectField = selectField;
window.moveField = moveField;
window.duplicateField = duplicateField;
window.deleteField = deleteField;
window.handleFormTitleChange = handleFormTitleChange;
window.updateSectionTitle = updateSectionTitle;
window.handleAdminQrUpload = handleAdminQrUpload;
window.removeFieldQrCode = removeFieldQrCode;
window.showFormLinksModal = showFormLinksModal;
window.closeFormLinksModal = closeFormLinksModal;
window.copyModalLink = copyModalLink;

// ── 20. ADMIN QR UPLOAD & REMOVAL HANDLERS ──
async function handleAdminQrUpload(file) {
  if (!file) return;
  const field = getActiveSelectedField();
  if (!field) return;

  if (file.size > 5 * 1024 * 1024) {
    showToast('QR code file exceeds maximum size of 5 MB.');
    return;
  }

  showToast('Uploading custom QR code...');
  const reader = new FileReader();
  reader.onerror = () => {
    showToast('Error reading image file.');
  };
  reader.onload = async () => {
    try {
      const res = await fetch('/api/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': getStudioCsrf() },
        credentials: 'include',
        body: JSON.stringify({
          filename: file.name,
          content: reader.result,
          fieldId: `custom_qr_${field.id}`
        })
      });
      const data = await res.json();
      if (res.ok && (data.ok || data.success)) {
        pushHistorySnapshot();
        field.qrCodeUrl = data.file_url;
        renderCanvas();
        renderPropertiesPanel();
        scheduleAutosave();
        showToast('Custom QR code uploaded successfully!');
      } else {
        throw new Error(data.error || 'Upload failed');
      }
    } catch (err) {
      console.error('Failed to upload custom QR:', err);
      showToast('Error uploading QR code. Please try again.');
    }
  };
  reader.readAsDataURL(file);
}

function removeFieldQrCode() {
  const field = getActiveSelectedField();
  if (!field) return;
  pushHistorySnapshot();
  field.qrCodeUrl = '';
  renderCanvas();
  renderPropertiesPanel();
  scheduleAutosave();
  showToast('Custom QR code removed.');
}

// ── 21. FORM SHARE & PREVIEW LINKS MODAL ──
function showFormLinksModal(title, slug) {
  const modal = document.getElementById('formLinksModal');
  const titleEl = document.getElementById('formLinksModalTitle');
  const publicInput = document.getElementById('linkModalPublicInput');
  const previewInput = document.getElementById('linkModalPreviewInput');
  const publicOpen = document.getElementById('linkModalPublicOpen');
  const previewOpen = document.getElementById('linkModalPreviewOpen');

  if (!modal) return;

  const origin = window.location.origin;
  const cleanSlug = (slug || '').replace(/^\/+/, '');
  const publicUrl = `${origin}/form/${encodeURIComponent(cleanSlug)}`;
  const previewUrl = `${origin}/preview/form/${encodeURIComponent(cleanSlug)}`;

  if (titleEl) titleEl.textContent = `Access Links: ${title || 'Form'}`;
  if (publicInput) publicInput.value = publicUrl;
  if (previewInput) previewInput.value = previewUrl;
  if (publicOpen) publicOpen.href = publicUrl;
  if (previewOpen) previewOpen.href = previewUrl;

  modal.style.display = 'flex';
}

function closeFormLinksModal() {
  const modal = document.getElementById('formLinksModal');
  if (modal) modal.style.display = 'none';
}

function copyModalLink(inputId, btnId) {
  const input = document.getElementById(inputId);
  const btn = document.getElementById(btnId);
  if (!input) return;

  navigator.clipboard.writeText(input.value).then(() => {
    if (btn) {
      const origHtml = btn.innerHTML;
      btn.innerHTML = '<span>COPIED!</span>';
      setTimeout(() => { btn.innerHTML = origHtml; }, 2000);
    }
    showToast('Link copied to clipboard!');
  });
}

// ══════════════════════════════════════════════════════════════
// 22. LIVE QR CHECK-IN SCANNER & FORMAL ADMISSION ENGINE
// Native BarcodeDetector, Canvas Fireworks & Auto Attendance
// ══════════════════════════════════════════════════════════════

let scannerMediaStream = null;
let isScannerScanning = false;
let isScannerUserPaused = false;
let scannerFacingMode = 'environment';
let scanRafId = null;
let lastScannedTeamId = null;
let lastScanTimestamp = 0;
let recentCheckinRecords = [];
let checkinAutoResumeTimer = null;
let checkinCountdownInterval = null;

// A. Start Camera Scanner
async function startCameraScanner() {
  const video = document.getElementById('scannerVideo');
  const statusPill = document.getElementById('scannerStatusText');
  const pauseBtnText = document.getElementById('scannerPauseBtnText');

  if (!video) return;
  if (isScannerScanning && scannerMediaStream) {
    isScannerUserPaused = false;
    if (pauseBtnText) pauseBtnText.textContent = 'Pause Camera';
    scanRafId = requestAnimationFrame(scanVideoFrame);
    return;
  }

  if (statusPill) statusPill.textContent = 'Requesting camera access...';

  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Camera streaming is not supported on this browser or connection.');
    }

    const constraints = {
      video: {
        facingMode: { ideal: scannerFacingMode },
        width: { ideal: 1280 },
        height: { ideal: 720 }
      },
      audio: false
    };

    scannerMediaStream = await navigator.mediaDevices.getUserMedia(constraints);
    video.srcObject = scannerMediaStream;
    await video.play();

    isScannerScanning = true;
    isScannerUserPaused = false;
    if (pauseBtnText) pauseBtnText.textContent = 'Pause Camera';
    if (statusPill) statusPill.textContent = 'Camera Active · Align QR Pass';

    // Start video scan frame loop
    scanRafId = requestAnimationFrame(scanVideoFrame);
  } catch (err) {
    console.warn('Camera start issue:', err);
    isScannerScanning = false;
    if (statusPill) statusPill.textContent = 'Camera Unavailable · Use Manual ID Entry';
    showToast('Camera access unavailable. You can enter 9-digit Team IDs manually below.');
  }
}

// B. Stop Camera Scanner
function stopCameraScanner() {
  if (scanRafId) {
    cancelAnimationFrame(scanRafId);
    scanRafId = null;
  }
  if (scannerMediaStream) {
    scannerMediaStream.getTracks().forEach(track => {
      try { track.stop(); } catch (_) {}
    });
    scannerMediaStream = null;
  }
  const video = document.getElementById('scannerVideo');
  if (video) video.srcObject = null;
  isScannerScanning = false;
}

// C. Flip Camera Facing (Back / Front)
function switchCameraFacing() {
  scannerFacingMode = (scannerFacingMode === 'environment') ? 'user' : 'environment';
  showToast(`Switching camera to ${scannerFacingMode === 'environment' ? 'Rear / Environment' : 'Front / User'}...`);
  stopCameraScanner();
  startCameraScanner();
}

// D. Toggle Pause
function toggleScannerPause() {
  isScannerUserPaused = !isScannerUserPaused;
  const pauseBtnText = document.getElementById('scannerPauseBtnText');
  const statusPill = document.getElementById('scannerStatusText');
  
  if (isScannerUserPaused) {
    if (pauseBtnText) pauseBtnText.textContent = 'Resume Camera';
    if (statusPill) statusPill.textContent = 'Scanner Paused';
  } else {
    if (pauseBtnText) pauseBtnText.textContent = 'Pause Camera';
    if (statusPill) statusPill.textContent = 'Camera Active · Align QR Pass';
    scanRafId = requestAnimationFrame(scanVideoFrame);
  }
}

// E. Toggle Full-Screen
function toggleScannerFullScreen() {
  const card = document.getElementById('scannerViewfinderCard');
  if (!card) return;
  card.classList.toggle('fullscreen-mode');
  const isFull = card.classList.contains('fullscreen-mode');
  const btn = document.getElementById('btnToggleFullScreen');
  if (btn) {
    btn.innerHTML = isFull 
      ? '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3"></path></svg><span>Exit Full</span>'
      : '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"></path></svg><span>Full-Screen</span>';
  }
}

// F. Core Frame Scan Loop
async function scanVideoFrame() {
  if (!isScannerScanning) return;
  if (isScannerUserPaused) {
    scanRafId = requestAnimationFrame(scanVideoFrame);
    return;
  }

  const video = document.getElementById('scannerVideo');
  if (!video || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
    scanRafId = requestAnimationFrame(scanVideoFrame);
    return;
  }

  try {
    // 1. Native High-Speed BarcodeDetector API (Supported natively in Chromium & Safari)
    if ('BarcodeDetector' in window) {
      if (!window._cachedBarcodeDetector) {
        window._cachedBarcodeDetector = new BarcodeDetector({ formats: ['qr_code'] });
      }
      const barcodes = await window._cachedBarcodeDetector.detect(video);
      if (barcodes && barcodes.length > 0 && barcodes[0].rawValue) {
        handleDetectedQrRaw(barcodes[0].rawValue);
        return;
      }
    } 
    // 2. Client-Side Fallback via jsQR
    else if (window.jsQR && video.videoWidth > 0 && video.videoHeight > 0) {
      if (!window._scannerOffscreenCanvas) {
        window._scannerOffscreenCanvas = document.createElement('canvas');
      }
      const canvas = window._scannerOffscreenCanvas;
      if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
      }
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = window.jsQR(imgData.data, imgData.width, imgData.height, { inversionAttempts: 'dontInvert' });
      if (code && code.data) {
        handleDetectedQrRaw(code.data);
        return;
      }
    }
  } catch (err) {
    // Continue scanning next frame
  }

  scanRafId = requestAnimationFrame(scanVideoFrame);
}

// G. Extract Team ID from scanned text / URL / JSON
function extractTeamIdFromQr(qrText) {
  if (!qrText) return null;
  const str = String(qrText).trim();

  // 1. URL search parameters: ?team=..., ?id=..., ?teamId=...
  try {
    const url = new URL(str, window.location.origin);
    const paramId = url.searchParams.get('team') || url.searchParams.get('teamId') || url.searchParams.get('id') || url.searchParams.get('submission_id');
    if (paramId) return paramId.trim();
  } catch (_) {}

  // 2. JSON Payload: {"team_id": "251542235"}
  try {
    const parsed = JSON.parse(str);
    if (parsed && typeof parsed === 'object') {
      const jId = parsed.team_id || parsed.teamId || parsed.id || parsed.submission_id;
      if (jId) return String(jId).trim();
    }
  } catch (_) {}

  // 3. Regex for 9-digit ID starting with 25
  const match25 = str.match(/\b(25\d{7})\b/);
  if (match25) return match25[1];

  // 4. Any 6 to 12 digit number
  const matchNum = str.match(/\b\d{6,12}\b/);
  if (matchNum) return matchNum[0];

  return str;
}

// H. Handle Detected QR Code
async function handleDetectedQrRaw(rawText) {
  const teamId = extractTeamIdFromQr(rawText);
  if (!teamId) {
    scanRafId = requestAnimationFrame(scanVideoFrame);
    return;
  }

  // Debounce check: avoid re-triggering for the same ID within 4 seconds
  const now = Date.now();
  if (teamId === lastScannedTeamId && (now - lastScanTimestamp < 4000)) {
    scanRafId = requestAnimationFrame(scanVideoFrame);
    return;
  }

  lastScannedTeamId = teamId;
  lastScanTimestamp = now;

  // Pause video scanning while check-in modal is active
  isScannerUserPaused = true;
  playSuccessChime();

  await performOfficialCheckin(teamId);
}

// I. Manual Fallback Input Submission
function handleManualCheckinSubmit() {
  const input = document.getElementById('manualTeamIdInput');
  const teamId = (input?.value || '').trim();
  if (!teamId) {
    showToast('Please enter a valid Team ID.');
    input?.focus();
    return;
  }

  playSuccessChime();
  isScannerUserPaused = true;
  performOfficialCheckin(teamId);
  if (input) input.value = '';
}

// J. Perform Official Checkin via Canonical Backend QR Validation + Per-Member Roster
async function performOfficialCheckin(qrToken) {
  const statusPill = document.getElementById('scannerStatusText');
  if (statusPill) statusPill.textContent = 'Validating QR token on server...';

  try {
    const res = await fetch('/api/checkin/validate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': getStudioCsrf() },
      credentials: 'include',
      body: JSON.stringify({ qr_token: qrToken })
    });
    const data = await res.json();

    if (res.ok && data.ok && data.ticket) {
      const tkt = data.ticket;
      showCanonicalCheckinModal(tkt, data.state === 'already_checked_in');
    } else {
      showToast(data.error || `Invalid ticket (${data.state || 'error'})`);
      setTimeout(() => { resumeScanner(); }, 2000);
    }
  } catch (err) {
    console.error('Checkin validation error:', err);
    showToast('Server communication error during QR validation.');
    setTimeout(() => { resumeScanner(); }, 2000);
  }
}

function showCanonicalCheckinModal(ticket, allDone) {
  const modal = document.getElementById('checkinSuccessModal');
  const detailsBox = document.getElementById('checkinTeamDetailsContainer');
  if (!modal || !detailsBox) return;

  const roster = ticket.roster || [];
  detailsBox.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1.5px dashed #cbd5e1; padding-bottom:0.75rem; margin-bottom:0.75rem;">
      <div>
        <div style="font-size:0.75rem; color:var(--text-muted); font-weight:700;">${escapeHtml(ticket.event_title)}</div>
        <div style="font-family:monospace; font-size:1.15rem; font-weight:900; color:var(--coral-red);">${escapeHtml(ticket.ticket_number)}</div>
        <div style="font-weight:800;">${escapeHtml(ticket.team_name || 'Individual Pass')}</div>
      </div>
      <span class="meta-chip" style="background:${allDone ? '#fef3c7' : '#dcfce7'}; color:#111; font-weight:800;">
        ${ticket.checked_in_count} / ${ticket.total_count} CHECKED IN
      </span>
    </div>
    <div style="display:flex; flex-direction:column; gap:8px;">
      ${roster.map(m => `
        <div style="display:flex; justify-content:space-between; align-items:center; padding:8px 10px; border:1.5px solid #cbd5e1; border-radius:8px;">
          <div>
            <strong>${escapeHtml(m.full_name || m.email)}</strong>
            <div style="font-size:0.75rem; color:#64748b;">${escapeHtml((m.role || 'member').toUpperCase())}</div>
          </div>
          ${m.checked_in
            ? `<span style="color:#166534; font-weight:800; font-size:0.8rem;">PRESENT</span>`
            : `<button type="button" class="action-btn-sm coral" onclick="window.markRosterMemberPresent('${ticket.id}', '${m.id}', this)">Mark Present</button>`
          }
        </div>
      `).join('')}
    </div>
  `;
  modal.classList.add('open');
}

window.markRosterMemberPresent = async function (ticketId, memberId, btnEl) {
  if (btnEl) btnEl.disabled = true;
  const res = await fetch('/api/checkin/mark', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': getStudioCsrf() },
    credentials: 'include',
    body: JSON.stringify({ ticket_id: ticketId, member_id: memberId })
  });
  const d = await res.json();
  if (res.ok && d.ok) {
    playSuccessChime();
    triggerFireworks();
    if (btnEl) btnEl.outerHTML = '<span style="color:#166534; font-weight:800; font-size:0.8rem;">PRESENT</span>';
  } else {
    if (btnEl) btnEl.disabled = false;
    showToast(d.error || 'Could not mark check-in');
  }
};

// K. Show Formal Check-In Modal
function showCheckinFormalModal(team, alreadyPresent) {
  const modal = document.getElementById('checkinSuccessModal');
  const detailsBox = document.getElementById('checkinTeamDetailsContainer');
  const viewTicketBtn = document.getElementById('btnCheckinViewTicket');
  const countdownEl = document.getElementById('checkinCountdownText');

  if (!modal || !detailsBox) return;

  const tId = team.team_id || team.teamId || team.id || '—';
  const tName = team.team_name || team.teamName || team.idea?.title || 'Participant Team';
  const l = team.leader || {};
  const memCount = 1 + (team.members ? team.members.length : 0);
  const college = l.college || team.college || 'Registered College / University';
  const ideaTitle = team.idea?.title || 'Official Ideathon Project';

  if (viewTicketBtn) {
    viewTicketBtn.href = `/ticket?team=${encodeURIComponent(tId)}`;
  }

  detailsBox.innerHTML = `
    <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1.5px dashed #cbd5e1; padding-bottom: 0.75rem; margin-bottom: 0.75rem; flex-wrap: wrap; gap: 0.5rem;">
      <div>
        <div style="font-size: 0.75rem; color: var(--text-muted); font-weight: 700; text-transform: uppercase;">Team Identification</div>
        <div style="font-family: monospace; font-size: 1.35rem; font-weight: 900; color: var(--coral-red);">${escapeHtml(tId)}</div>
      </div>
      <div style="text-align: right;">
        <span class="meta-chip" style="background: #dcfce7; color: #166534; border-color: #16a34a; font-weight: 800;">
          STATUS: PRESENT
        </span>
      </div>
    </div>

    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 0.75rem; font-size: 0.88rem;">
      <div>
        <label style="font-size: 0.75rem; color: var(--text-muted); font-weight: 700; display: block;">Team Name</label>
        <div style="font-weight: 800; font-size: 1.05rem; color: #111;">${escapeHtml(tName)}</div>
      </div>
      <div>
        <label style="font-size: 0.75rem; color: var(--text-muted); font-weight: 700; display: block;">Team Leader (Captain)</label>
        <div style="font-weight: 700;">${escapeHtml(l.name || team.name || '—')}</div>
        <div style="font-size: 0.78rem; color: #666;">${escapeHtml(l.phone || team.phone || '')}</div>
      </div>
      <div>
        <label style="font-size: 0.75rem; color: var(--text-muted); font-weight: 700; display: block;">Institution / College</label>
        <div style="font-weight: 600;">${escapeHtml(college)}</div>
      </div>
      <div>
        <label style="font-size: 0.75rem; color: var(--text-muted); font-weight: 700; display: block;">Verified Attendee Count</label>
        <div style="font-weight: 800; color: #0b7348;">${memCount} ${memCount === 1 ? 'Participant' : 'Participants'}</div>
      </div>
    </div>

    <div style="margin-top: 0.75rem; padding-top: 0.65rem; border-top: 1.5px dashed #cbd5e1; font-size: 0.82rem; color: #4b5563; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.4rem;">
      <div><strong>Project:</strong> ${escapeHtml(ideaTitle)}</div>
      <div style="font-family: monospace; font-size: 0.78rem;">Entry Timestamp: ${new Date().toLocaleTimeString()}</div>
    </div>

    ${alreadyPresent ? `
      <div style="margin-top: 0.75rem; background: #fef3c7; border: 1.5px solid #f59e0b; padding: 0.45rem 0.65rem; border-radius: 6px; font-size: 0.78rem; color: #92400e; font-weight: 700;">
        Official Note: This team was already verified and marked present earlier. Re-scan recorded.
      </div>
    ` : ''}
  `;

  modal.style.display = 'flex';

  // 6-Second Auto-Resume Countdown
  let secondsLeft = 6;
  if (countdownEl) countdownEl.textContent = `Auto-resuming in ${secondsLeft}s...`;
  
  if (checkinCountdownInterval) clearInterval(checkinCountdownInterval);
  if (checkinAutoResumeTimer) clearTimeout(checkinAutoResumeTimer);

  checkinCountdownInterval = setInterval(() => {
    secondsLeft--;
    if (countdownEl) {
      countdownEl.textContent = (secondsLeft > 0) ? `Auto-resuming in ${secondsLeft}s...` : 'Resuming camera...';
    }
  }, 1000);

  checkinAutoResumeTimer = setTimeout(() => {
    resumeScanner();
  }, 6000);
}

// L. Resume Scanner
function resumeScanner() {
  const modal = document.getElementById('checkinSuccessModal');
  if (modal) modal.style.display = 'none';

  if (checkinCountdownInterval) {
    clearInterval(checkinCountdownInterval);
    checkinCountdownInterval = null;
  }
  if (checkinAutoResumeTimer) {
    clearTimeout(checkinAutoResumeTimer);
    checkinAutoResumeTimer = null;
  }

  stopFireworks();

  const statusPill = document.getElementById('scannerStatusText');
  if (statusPill) statusPill.textContent = 'Camera Active · Align QR Pass';

  isScannerUserPaused = false;
  scanRafId = requestAnimationFrame(scanVideoFrame);
}

// M. Render Recent Check-Ins List
function renderRecentCheckinsList() {
  const container = document.getElementById('recentCheckinsList');
  const countChip = document.getElementById('recentCheckinsCountChip');
  if (!container) return;

  if (countChip) countChip.textContent = `${recentCheckinRecords.length} Scanned`;

  if (recentCheckinRecords.length === 0) {
    container.innerHTML = `
      <div style="text-align: center; padding: 2.5rem 1rem; color: var(--text-muted); font-size: 0.85rem;">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" stroke-width="2" style="margin-bottom: 0.5rem;"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
        <div>No check-ins recorded in this session yet.</div>
        <div style="font-size: 0.78rem; margin-top: 0.25rem;">Scanned participant details will appear here automatically.</div>
      </div>
    `;
    return;
  }

  container.innerHTML = recentCheckinRecords.slice(0, 20).map(r => `
    <div class="checkin-feed-item">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.25rem;">
        <span style="font-family: monospace; font-weight: 800; font-size: 0.95rem; color: var(--coral-red);">${escapeHtml(r.team_id)}</span>
        <span class="meta-chip" style="font-size: 0.68rem; background: #dcfce7; color: #166534; border-color: #16a34a; font-weight: 800;">
          ${r.already_present ? 'RE-VERIFIED' : 'PRESENT'}
        </span>
      </div>
      <div style="font-weight: 800; font-size: 0.92rem; color: #111;">${escapeHtml(r.team_name)}</div>
      <div style="font-size: 0.8rem; color: var(--text-muted); margin-top: 0.15rem;">
        ${escapeHtml(r.leader_name)} · ${escapeHtml(r.college)}
      </div>
      <div style="font-size: 0.72rem; color: #888; margin-top: 0.35rem; text-align: right; font-family: monospace;">
        Checked in at ${escapeHtml(r.timestamp)}
      </div>
    </div>
  `).join('');
}

// N. Synthesize Success Chime (Web Audio API)
function playSuccessChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(523.25, now); // C5
    osc.frequency.exponentialRampToValueAtTime(783.99, now + 0.14); // G5

    gain.gain.setValueAtTime(0.3, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.45);
  } catch (_) {}
}

// O. High-Performance HTML5 Canvas Particle Fireworks
class FireworkParticle {
  constructor(x, y, color) {
    this.x = x;
    this.y = y;
    this.color = color;
    const angle = Math.random() * Math.PI * 2;
    const speed = Math.random() * 6 + 2.5;
    this.vx = Math.cos(angle) * speed;
    this.vy = Math.sin(angle) * speed;
    this.alpha = 1;
    this.decay = Math.random() * 0.018 + 0.012;
    this.size = Math.random() * 3 + 2;
    this.gravity = 0.08;
  }
  update() {
    this.x += this.vx;
    this.y += this.vy;
    this.vy += this.gravity;
    this.vx *= 0.98;
    this.alpha -= this.decay;
  }
  draw(ctx) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, this.alpha);
    ctx.fillStyle = this.color;
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

let fireworksParticles = [];
let fireworksRafId = null;

function triggerFireworks() {
  const canvas = document.getElementById('fireworksCanvas');
  if (!canvas) return;

  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  canvas.style.display = 'block';
  const ctx = canvas.getContext('2d');

  fireworksParticles = [];
  const palette = ['#ff4359', '#ffc72c', '#00e599', '#0b5cff', '#a855f7', '#f97316', '#38bdf8', '#fbbf24'];

  // Spawn 6 explosion bursts across the viewport
  const bursts = 6;
  for (let b = 0; b < bursts; b++) {
    const bx = Math.random() * (canvas.width * 0.7) + (canvas.width * 0.15);
    const by = Math.random() * (canvas.height * 0.45) + (canvas.height * 0.15);
    const col = palette[Math.floor(Math.random() * palette.length)];
    const count = 40;
    for (let i = 0; i < count; i++) {
      fireworksParticles.push(new FireworkParticle(bx, by, col));
    }
  }

  const startTime = Date.now();
  function animate() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (let i = fireworksParticles.length - 1; i >= 0; i--) {
      const p = fireworksParticles[i];
      p.update();
      p.draw(ctx);
      if (p.alpha <= 0) {
        fireworksParticles.splice(i, 1);
      }
    }

    if (Date.now() - startTime < 4200 && fireworksParticles.length > 0) {
      fireworksRafId = requestAnimationFrame(animate);
    } else {
      stopFireworks();
    }
  }
  animate();
}

function stopFireworks() {
  if (fireworksRafId) {
    cancelAnimationFrame(fireworksRafId);
    fireworksRafId = null;
  }
  fireworksParticles = [];
  const canvas = document.getElementById('fireworksCanvas');
  if (canvas) {
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    canvas.style.display = 'none';
  }
}

// Export Scanner functions to window
window.switchCameraFacing = switchCameraFacing;
window.toggleScannerPause = toggleScannerPause;
window.toggleScannerFullScreen = toggleScannerFullScreen;
window.resumeScanner = resumeScanner;
window.handleManualCheckinSubmit = handleManualCheckinSubmit;
window.startCameraScanner = startCameraScanner;
window.stopCameraScanner = stopCameraScanner;
window.performOfficialCheckin = performOfficialCheckin;
window.triggerFireworks = triggerFireworks;

