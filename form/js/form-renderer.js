// ══════════════════════════════════════════════════════════════
// NEXCELL DYNAMIC FORM RENDERER ENGINE
// Neo-Brutalist, Zero-Emoji, Multi-Step & Single-Page Support
// Visual Conditional Logic, Live File Uploads & Repeatable Groups
// ══════════════════════════════════════════════════════════════

(function() {
  'use strict';

  // State Management
  let currentForm = null;
  let currentTeamId = '';
  let currentStep = 0;
  let visibleSections = [];
  const formData = {};
  const uploadedFiles = {};
  const repeatableData = {};

  // Clean SVG Icons (Strictly ZERO EMOJIS)
  const SVGS = {
    arrowLeft: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="m15 18-6-6 6-6"/></svg>',
    arrowRight: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="m9 18 6-6-6-6"/></svg>',
    check: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>',
    trash: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>',
    plus: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>',
    upload: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#111111" stroke-width="2.2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>',
    file: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>',
    info: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>',
    warning: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
    spinner: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" class="df-spin"><circle cx="12" cy="12" r="10" stroke-opacity="0.25"/><path d="M12 2a10 10 0 0 1 10 10"/></svg>'
  };

  function getCsrf() {
    const m = document.cookie.match(/(?:^|;\s*)nx_csrf=([^;]+)/);
    return m ? decodeURIComponent(m[1]) : '';
  }

  // Generate Unique Team ID (Exactly 9 digits: '26' + 7 random digits)
  function generateTeamId() {
    return '25' + Math.floor(1000000 + Math.random() * 9000000);
  }

  // ── INITIALIZATION ──
  document.addEventListener('DOMContentLoaded', async () => {
    currentTeamId = generateTeamId();
    const teamDisplayEl = document.getElementById('teamIdDisplay');
    if (teamDisplayEl) teamDisplayEl.textContent = currentTeamId;

    await loadAndInitializeForm();
  });

  async function loadAndInitializeForm() {
    const urlParams = new URLSearchParams(window.location.search);
    let formSlug = urlParams.get('slug');
    let formId = urlParams.get('id');

    if (!formSlug && !formId) {
      const pathname = window.location.pathname;
      const lower = pathname.toLowerCase();
      if (lower.startsWith('/preview/form/')) {
        const sub = pathname.substring('/preview/form/'.length).replace(/\/+$/, '');
        if (sub && sub !== 'index.html') formSlug = sub;
      } else if (lower.startsWith('/form/')) {
        const sub = pathname.substring('/form/'.length).replace(/\/+$/, '');
        if (sub && sub !== 'index.html' && sub !== 'css' && sub !== 'js' && sub !== 'images') formSlug = sub;
      } else {
        const pathPart = pathname.replace(/^\/+/, '').split('/')[0];
        if (pathPart && pathPart.toLowerCase() !== 'form' && pathPart.toLowerCase() !== 'preview' && pathPart !== 'index.html') {
          formSlug = pathPart;
        }
      }
    }

    let endpoint = '/api/forms/get';
    if (formId) {
      endpoint += `?id=${encodeURIComponent(formId)}`;
    } else if (formSlug) {
      endpoint += `?slug=${encodeURIComponent(formSlug)}`;
    }

    try {
      const res = await fetch(endpoint);
      if (res.ok) {
        currentForm = await res.json();
      } else {
        console.warn('Failed to fetch from /api/forms/get, trying fallback form');
      }
    } catch (err) {
      console.warn('Could not load form schema from server:', err);
    }

    // Check Live vs Out of Date Status
    const isAlwaysLive = (window.IS_ALWAYS_LIVE === true) || 
                         window.location.pathname.toLowerCase().includes('/preview/form') || 
                         urlParams.get('preview') === 'true';

    const outOfDateCard = document.getElementById('formOutOfDateCard');
    const mainBox = document.querySelector('.register-box');
    const teamFloating = document.querySelector('.team-id-floating');

    const isPublished = currentForm && (currentForm.status === 'published') && (currentForm.settings?.isLive !== false);

    if (!isAlwaysLive && !isPublished) {
      if (mainBox) mainBox.style.display = 'none';
      if (outOfDateCard) outOfDateCard.style.display = 'block';
      if (teamFloating) teamFloating.style.display = 'none';
      return;
    }

    if (outOfDateCard) outOfDateCard.style.display = 'none';
    if (mainBox) mainBox.style.display = 'block';
    if (teamFloating) teamFloating.style.display = 'block';

    if (!currentForm) {
      renderErrorState('No active form schema could be found. Please check back soon or publish a form in Form Studio.');
      return;
    }

    // Apply Page Header Titles and Branding
    applyHeaderBranding();

    // Initialize Participant OAuth (Google & GitHub only via Supabase)
    if (window.NexCellAuth) {
      await window.NexCellAuth.init();
      const authedUser = window.NexCellAuth.getUser();
      if (authedUser) {
        if (authedUser.email && !formData['leader_email']) formData['leader_email'] = authedUser.email;
        if (authedUser.name && !formData['leader_name']) formData['leader_name'] = authedUser.name;
      }
      const mountEl = document.querySelector('.register-box');
      const allowForm = window.NexCellAuth.renderAuthGate(mountEl, { isPreview: isAlwaysLive });
      if (!allowForm) {
        return;
      }
    }

    // Pre-fill from canonical portal profile & event team if signed in
    try {
      const meRes = await fetch('/api/auth/me', { credentials: 'include' });
      if (meRes.ok) {
        const me = await meRes.json();
        if (me.ok && me.user) {
          const u = me.user;
          if (u.email && !formData['leader_email']) formData['leader_email'] = u.email;
          if (u.full_name && !formData['leader_name']) formData['leader_name'] = u.full_name;
          if (u.phone && !formData['leader_phone']) formData['leader_phone'] = u.phone;
          if (u.college && !formData['leader_college']) formData['leader_college'] = u.college;
          if (u.university && !formData['leader_university']) formData['leader_university'] = u.university;
          if (u.department && !formData['leader_stream']) formData['leader_stream'] = u.department;
          if (u.academic_year && !formData['leader_year']) formData['leader_year'] = u.academic_year;
          if (u.linkedin_url && !formData['leader_linkedin']) formData['leader_linkedin'] = u.linkedin_url;
          if (u.github_url && !formData['leader_github']) formData['leader_github'] = u.github_url;
        }
      }
      const evSlug = currentForm.slug || 'ideathon-2026';
      const tRes = await fetch('/api/portal/team?event=' + encodeURIComponent(evSlug), { credentials: 'include' });
      if (tRes.ok) {
        const td = await tRes.json();
        if (td.team) {
          if (td.team.team_name && !formData['team_name']) formData['team_name'] = td.team.team_name;
          window.__nxCanonicalTeam = td.team;
        }
      }
    } catch (_) {}

    // Render the Dynamic Form Architecture
    renderDynamicForm();
  }

  function applyHeaderBranding() {
    if (!currentForm) return;

    const titleEl = document.getElementById('siteTitle');
    const subEl = document.getElementById('siteSubtitle');
    const logoEl = document.querySelector('.logo-img');

    if (titleEl && currentForm.title) {
      titleEl.textContent = currentForm.title;
      document.title = `${currentForm.title} – NexCell`;
    }
    if (subEl && currentForm.description) {
      subEl.textContent = currentForm.description;
    }
    if (logoEl && currentForm.settings?.logoUrl) {
      logoEl.src = currentForm.settings.logoUrl;
    }
  }

  function renderErrorState(message) {
    const mainBox = document.querySelector('.register-box');
    if (mainBox) {
      mainBox.innerHTML = `
        <div class="df-info-card warning" style="text-align: center; padding: 2.5rem 1.5rem;">
          <div style="margin-bottom: 1rem;">${SVGS.warning}</div>
          <h2 style="font-family: var(--font-display); font-size: 1.4rem; font-weight: 900; margin-bottom: 0.5rem;">Form Notice</h2>
          <p style="color: var(--text-muted); font-size: 0.95rem;">${escapeHtml(message)}</p>
        </div>
      `;
    }
  }

  // ── CORE DYNAMIC RENDERER ──
  function renderDynamicForm() {
    const mainBox = document.querySelector('.register-box');
    if (!mainBox) return;

    // Preserve dynamicFormApp node safely inside register-box without wiping any OAuth bar
    let appEl = document.getElementById('dynamicFormApp');
    if (!appEl) {
      mainBox.innerHTML = '<div id="dynamicFormApp"></div>';
      appEl = document.getElementById('dynamicFormApp');
    } else {
      appEl.innerHTML = '';
    }
    mainBox.classList.add('dynamic-mode');

    const isMultiPage = currentForm.settings?.multiPage === true || 
                        (currentForm.sections && currentForm.sections.length > 1 && currentForm.settings?.layout === 'stepper');

    // Build Form Structure
    const formEl = document.createElement('form');
    formEl.id = 'nexcellActiveForm';
    formEl.noValidate = true;

    // If Multi-Page Stepper, add Stepper Header
    if (isMultiPage) {
      const stepperHeader = document.createElement('div');
      stepperHeader.className = 'df-stepper-header';
      stepperHeader.id = 'dfStepperHeader';
      stepperHeader.innerHTML = `
        <div class="df-stepper-nav" id="dfStepperNav"></div>
        <div class="df-progress-track">
          <div class="df-progress-fill" id="dfProgressFill"></div>
        </div>
      `;
      formEl.appendChild(stepperHeader);
    }

    // Sections Container
    const sectionsWrap = document.createElement('div');
    sectionsWrap.id = 'dfSectionsWrap';

    (currentForm.sections || []).forEach((sec, idx) => {
      const secPanel = document.createElement('div');
      secPanel.className = 'df-section-panel';
      secPanel.id = `sec_${sec.id}`;
      secPanel.dataset.sectionId = sec.id;
      secPanel.dataset.sectionIndex = idx;

      // Section Title & Description
      let secHtml = '';
      if (sec.title) {
        secHtml += `<h2 class="df-section-title"><span>${escapeHtml(sec.title)}</span></h2>`;
      }
      if (sec.description) {
        secHtml += `<p class="df-section-desc">${escapeHtml(sec.description)}</p>`;
      }

      secHtml += `<div class="df-fields-grid" id="fields_grid_${sec.id}"></div>`;
      secPanel.innerHTML = secHtml;

      const gridEl = secPanel.querySelector(`#fields_grid_${sec.id}`);
      (sec.fields || []).forEach(f => {
        const fieldEl = renderFieldElement(f);
        if (fieldEl) gridEl.appendChild(fieldEl);
      });

      sectionsWrap.appendChild(secPanel);
    });

    if (!currentForm.sections || currentForm.sections.length === 0) {
      sectionsWrap.innerHTML = `
        <div class="df-section-panel" style="text-align: center; padding: 3.5rem 1.5rem;">
          <h3 style="font-family: var(--font-display); font-size: 1.3rem; font-weight: 800; color: #111;">Form is Empty</h3>
          <p style="color: var(--text-muted); font-size: 0.92rem; margin-top: 0.35rem;">No questions have been configured for this form yet. Add questions in the Visual Form Builder.</p>
        </div>
      `;
    }

    formEl.appendChild(sectionsWrap);

    // Global Error Box
    const errorBox = document.createElement('div');
    errorBox.id = 'dfGlobalError';
    errorBox.className = 'df-info-card warning';
    errorBox.style.display = 'none';
    errorBox.style.marginTop = '1.5rem';
    formEl.appendChild(errorBox);

    // Navigation / Submit Bar
    const navBar = document.createElement('div');
    navBar.className = 'df-stepper-actions';
    navBar.id = 'dfNavBar';

    const submitBtnText = currentForm.settings?.submitButtonText || 'Submit Team Registration';

    if (isMultiPage) {
      navBar.innerHTML = `
        <button type="button" class="df-btn-nav df-btn-prev" id="dfBtnPrev" style="visibility: hidden;">
          ${SVGS.arrowLeft}
          <span>Previous Step</span>
        </button>
        <button type="button" class="df-btn-nav df-btn-next" id="dfBtnNext">
          <span>Continue Next</span>
          ${SVGS.arrowRight}
        </button>
        <button type="button" class="df-btn-nav df-btn-submit" id="dfBtnSubmit" style="display: none;">
          <span>${escapeHtml(submitBtnText)}</span>
          ${SVGS.check}
        </button>
      `;
    } else {
      navBar.innerHTML = `
        <div style="flex: 1;"></div>
        <button type="button" class="df-btn-nav df-btn-submit" id="dfBtnSubmit">
          <span>${escapeHtml(submitBtnText)}</span>
          ${SVGS.check}
        </button>
      `;
    }

    const hasSections = (currentForm.sections && currentForm.sections.length > 0);
    if (hasSections) {
      formEl.appendChild(navBar);
    }
    appEl.appendChild(formEl);

    // Bind Navigation & Form Events
    if (hasSections) {
      setupEventListeners(isMultiPage);
      refreshVisibleSections();
      if (isMultiPage) {
        goToStep(0);
      }
    }
  }

  // ── FIELD ELEMENTS RENDERER ──
  function renderFieldElement(field) {
    const wrap = document.createElement('div');
    wrap.className = `df-field-item width-${field.width ? field.width.replace('%', '') : '100'}`;
    wrap.id = `df_wrap_${field.id}`;
    wrap.dataset.fieldId = field.id;
    wrap.dataset.fieldType = field.type;

    if (field.conditional) {
      wrap.dataset.hasConditional = 'true';
    }

    // Elements with non-standard labels
    if (field.type === 'heading') {
      wrap.innerHTML = `<h3 style="font-family: var(--font-display); font-size: 1.25rem; font-weight: 800; color: #111; margin: 0.5rem 0 0.25rem;">${escapeHtml(field.label)}</h3>`;
      return wrap;
    }
    if (field.type === 'subheading') {
      wrap.innerHTML = `<h4 style="font-family: var(--font-display); font-size: 1.05rem; font-weight: 700; color: #333; margin: 0.35rem 0 0.2rem;">${escapeHtml(field.label)}</h4>`;
      return wrap;
    }
    if (field.type === 'divider') {
      wrap.innerHTML = `<div class="df-divider"></div>`;
      return wrap;
    }
    if (field.type === 'hidden') {
      wrap.style.display = 'none';
      wrap.innerHTML = `<input type="hidden" id="f_${field.id}" name="${field.id}" value="${escapeHtml(field.defaultValue || '')}">`;
      return wrap;
    }
    if (field.type === 'info' || field.type === 'rich_text') {
      const variant = field.variant || 'info';
      const icon = variant === 'warning' ? SVGS.warning : SVGS.info;
      wrap.innerHTML = `
        <div class="df-info-card ${variant}">
          <div class="df-info-card-title">${icon} <span>${escapeHtml(field.label || 'Notice')}</span></div>
          <div class="df-info-card-text">${escapeHtml(field.content || field.description || '')}</div>
        </div>
      `;
      return wrap;
    }
    if (field.type === 'terms') {
      wrap.innerHTML = `
        <div class="df-terms-card">
          <label class="df-terms-label" for="f_${field.id}">
            <input type="checkbox" id="f_${field.id}" name="${field.id}" ${field.required ? 'required' : ''}>
            <div class="df-terms-text">
              <strong>${escapeHtml(field.label)}</strong> ${field.required ? '<span class="req-star">*</span>' : ''}
              <div style="font-size: 0.85rem; color: #444; margin-top: 0.25rem;">${escapeHtml(field.termsText || field.description || '')}</div>
            </div>
          </label>
          <div class="df-field-error" id="err_${field.id}"></div>
        </div>
      `;
      return wrap;
    }
    if (field.type === 'payment') {
      renderPaymentField(field, wrap);
      return wrap;
    }
    if (field.type === 'repeatable_group') {
      renderRepeatableContainer(field, wrap);
      return wrap;
    }
    if (field.type === 'file') {
      renderFileUploadField(field, wrap);
      return wrap;
    }

    // Standard Form Controls (Text, Email, Phone, Dropdown, Radio, Checkbox, Yes/No, Date, Time)
    let labelHtml = `
      <label class="df-field-label" for="f_${field.id}">
        <span>${escapeHtml(field.label)}</span>
        ${field.required ? '<span class="req-star">*</span>' : ''}
      </label>
    `;
    if (field.description) {
      labelHtml += `<div class="df-field-desc">${escapeHtml(field.description)}</div>`;
    }

    let inputHtml = '';
    const reqAttr = field.required ? 'required' : '';
    const placeholder = field.placeholder ? escapeHtml(field.placeholder) : '';

    switch (field.type) {
      case 'textarea':
        inputHtml = `<textarea class="df-textarea" id="f_${field.id}" name="${field.id}" placeholder="${placeholder}" rows="3" ${reqAttr}></textarea>`;
        break;

      case 'dropdown':
      case 'select':
        inputHtml = `<select class="df-select" id="f_${field.id}" name="${field.id}" ${reqAttr}>`;
        inputHtml += `<option value="">${placeholder || 'Select an option'}</option>`;
        (field.options || []).forEach(opt => {
          const val = typeof opt === 'object' ? opt.value : opt;
          const lab = typeof opt === 'object' ? opt.label : opt;
          inputHtml += `<option value="${escapeHtml(val)}">${escapeHtml(lab)}</option>`;
        });
        inputHtml += `</select>`;
        break;

      case 'radio':
        inputHtml = `<div class="df-choice-list" id="group_${field.id}">`;
        (field.options || []).forEach((opt, oIdx) => {
          const val = typeof opt === 'object' ? opt.value : opt;
          const lab = typeof opt === 'object' ? opt.label : opt;
          inputHtml += `
            <label class="df-choice-label">
              <input type="radio" name="${field.id}" value="${escapeHtml(val)}" ${reqAttr} id="f_${field.id}_${oIdx}">
              <span>${escapeHtml(lab)}</span>
            </label>
          `;
        });
        inputHtml += `</div>`;
        break;

      case 'checkbox':
        if (field.options && field.options.length > 0) {
          inputHtml = `<div class="df-choice-list" id="group_${field.id}">`;
          (field.options || []).forEach((opt, oIdx) => {
            const val = typeof opt === 'object' ? opt.value : opt;
            const lab = typeof opt === 'object' ? opt.label : opt;
            inputHtml += `
              <label class="df-choice-label">
                <input type="checkbox" name="${field.id}" value="${escapeHtml(val)}" id="f_${field.id}_${oIdx}">
                <span>${escapeHtml(lab)}</span>
              </label>
            `;
          });
          inputHtml += `</div>`;
        } else {
          inputHtml = `
            <label class="df-choice-label">
              <input type="checkbox" name="${field.id}" id="f_${field.id}" value="yes" ${reqAttr}>
              <span>${placeholder || escapeHtml(field.label)}</span>
            </label>
          `;
        }
        break;

      case 'yes_no':
        inputHtml = `
          <div class="df-yes-no-group" id="f_${field.id}_group">
            <button type="button" class="df-yes-no-btn" data-field="${field.id}" data-val="yes">YES</button>
            <button type="button" class="df-yes-no-btn" data-field="${field.id}" data-val="no">NO</button>
            <input type="hidden" id="f_${field.id}" name="${field.id}" value="">
          </div>
        `;
        break;

      case 'email':
        inputHtml = `<input type="email" class="df-input" id="f_${field.id}" name="${field.id}" placeholder="${placeholder}" ${reqAttr}>`;
        break;

      case 'phone':
        inputHtml = `<input type="tel" class="df-input" id="f_${field.id}" name="${field.id}" placeholder="${placeholder || '+91 98765 43210'}" ${reqAttr}>`;
        break;

      case 'number':
        inputHtml = `<input type="number" class="df-input" id="f_${field.id}" name="${field.id}" placeholder="${placeholder}" ${field.validation?.min !== undefined ? `min="${field.validation.min}"` : ''} ${field.validation?.max !== undefined ? `max="${field.validation.max}"` : ''} ${reqAttr}>`;
        break;

      case 'url':
        inputHtml = `<input type="url" class="df-input" id="f_${field.id}" name="${field.id}" placeholder="${placeholder || 'https://...'}" ${reqAttr}>`;
        break;

      case 'date':
        inputHtml = `<input type="date" class="df-input" id="f_${field.id}" name="${field.id}" ${reqAttr}>`;
        break;

      case 'time':
        inputHtml = `<input type="time" class="df-input" id="f_${field.id}" name="${field.id}" ${reqAttr}>`;
        break;

      case 'datetime':
        inputHtml = `<input type="datetime-local" class="df-input" id="f_${field.id}" name="${field.id}" ${reqAttr}>`;
        break;

      case 'text':
      default:
        inputHtml = `<input type="text" class="df-input" id="f_${field.id}" name="${field.id}" placeholder="${placeholder}" ${reqAttr}>`;
        break;
    }

    wrap.innerHTML = `
      ${labelHtml}
      ${inputHtml}
      <div class="df-field-error" id="err_${field.id}"></div>
    `;

    return wrap;
  }

  // ── FILE UPLOAD FIELD RENDERER & LOGIC ──
  function renderFileUploadField(field, wrap) {
    const allowed = (field.allowedExtensions || ['jpg', 'jpeg', 'png', 'pdf', 'doc', 'docx']).join(', .');
    const maxSizeMb = field.maxFileSizeMb || 10;

    wrap.innerHTML = `
      <label class="df-field-label">
        <span>${escapeHtml(field.label)}</span>
        ${field.required ? '<span class="req-star">*</span>' : ''}
      </label>
      ${field.description ? `<div class="df-field-desc">${escapeHtml(field.description)}</div>` : ''}

      <div class="df-file-upload-box" id="dropzone_${field.id}">
        <input type="file" id="f_${field.id}" style="display: none;" accept=".${allowed.replace(/, \./g, ',.')}">
        <div class="df-file-icon-wrap">${SVGS.upload}</div>
        <div style="font-family: var(--font-display); font-weight: 800; font-size: 0.95rem; color: #111;">
          Click to upload or drag & drop
        </div>
        <div style="font-size: 0.8rem; color: var(--text-muted); margin-top: 0.35rem;">
          Allowed: ${escapeHtml(allowed.toUpperCase())} · Max size: ${maxSizeMb} MB
        </div>
      </div>

      <div id="file_badge_${field.id}" style="display: none;"></div>
      <div class="df-field-error" id="err_${field.id}"></div>
    `;

    const dropzone = wrap.querySelector(`#dropzone_${field.id}`);
    const fileInput = wrap.querySelector(`#f_${field.id}`);
    const badgeContainer = wrap.querySelector(`#file_badge_${field.id}`);

    dropzone.addEventListener('click', () => fileInput.click());

    dropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropzone.classList.add('drag-over');
    });
    dropzone.addEventListener('dragleave', () => dropzone.classList.remove('drag-over'));
    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('drag-over');
      if (e.dataTransfer.files && e.dataTransfer.files[0]) {
        handleFileUpload(field, e.dataTransfer.files[0], dropzone, badgeContainer);
      }
    });

    fileInput.addEventListener('change', () => {
      if (fileInput.files && fileInput.files[0]) {
        handleFileUpload(field, fileInput.files[0], dropzone, badgeContainer);
      }
    });
  }

  async function handleFileUpload(field, file, dropzone, badgeContainer) {
    const errBox = document.getElementById(`err_${field.id}`);
    if (errBox) { errBox.textContent = ''; errBox.classList.remove('show'); }

    // Validate size
    const maxSize = (field.maxFileSizeMb || 10) * 1024 * 1024;
    if (file.size > maxSize) {
      if (errBox) {
        errBox.textContent = `File exceeds maximum allowed size of ${field.maxFileSizeMb || 10} MB.`;
        errBox.classList.add('show');
      }
      return;
    }

    // Show upload spinner feedback
    dropzone.style.display = 'none';
    badgeContainer.style.display = 'block';
    badgeContainer.innerHTML = `
      <div class="df-file-uploaded-badge" style="background: #fff8e6;">
        <div class="df-file-uploaded-info">
          ${SVGS.spinner}
          <span>Uploading ${escapeHtml(file.name)}...</span>
        </div>
      </div>
    `;

    const reader = new FileReader();
    reader.onerror = () => {
      dropzone.style.display = 'block';
      badgeContainer.style.display = 'none';
      if (errBox) {
        errBox.textContent = 'Failed to read file. Please try again.';
        errBox.classList.add('show');
      }
    };
    reader.onload = async () => {
      try {
        const res = await fetch('/api/upload', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': getCsrf() },
          credentials: 'include',
          body: JSON.stringify({
            filename: file.name,
            content: reader.result,
            fieldId: field.id,
            purpose: field.id.includes('id') ? 'student_id' : 'project_doc'
          })
        });
        const data = await res.json();

        if (res.ok && (data.ok || data.success)) {
          uploadedFiles[field.id] = {
            file_id: data.file_id || null,
            file_url: data.file_url,
            filename: data.original_name || file.name,
            size: file.size
          };
          formData[field.id] = data.file_url;

          badgeContainer.innerHTML = `
            <div class="df-file-uploaded-badge">
              <div class="df-file-uploaded-info">
                ${SVGS.file}
                <span>${escapeHtml(file.name)} (${(file.size / 1024).toFixed(1)} KB)</span>
                <a href="${data.file_url}" target="_blank" style="margin-left: 0.5rem; color: #0b7348; text-decoration: underline; font-size: 0.8rem; font-weight: 800;">View</a>
              </div>
              <button type="button" class="df-file-remove-btn" id="rm_file_${field.id}">
                ${SVGS.trash}
                <span>Remove</span>
              </button>
            </div>
          `;

          badgeContainer.querySelector(`#rm_file_${field.id}`).addEventListener('click', (e) => {
            e.stopPropagation();
            delete uploadedFiles[field.id];
            delete formData[field.id];
            badgeContainer.style.display = 'none';
            badgeContainer.innerHTML = '';
            dropzone.style.display = 'block';
          });
        } else {
          throw new Error(data.error || 'Server error during file upload');
        }
      } catch (err) {
        console.error('File upload failed:', err);
        badgeContainer.style.display = 'none';
        dropzone.style.display = 'block';
        if (errBox) {
          errBox.textContent = `Upload failed: ${err.message}. Please try again.`;
          errBox.classList.add('show');
        }
      }
    };
    reader.readAsDataURL(file);
  }

  // ── PAYMENT ELEMENT RENDERER (DYNAMIC FEE, UPI QR & DRAG-AND-DROP SCREENSHOT) ──
  function renderPaymentField(field, wrap) {
    const amount = (field.amount !== undefined && field.amount !== null && field.amount !== '') ? Number(field.amount) : 0;
    const isPaid = (amount > 0);
    const upiId = field.upiId || 'nexcell@icici';
    const payeeName = field.payeeName || 'NexCell Innovation Cell';
    const hasCustomQr = !!(field.qrCodeUrl && field.qrCodeUrl.trim());

    let descText = (field.description || '').trim();
    let instrText = (field.instructions || '').trim();

    if (isPaid) {
      if (!descText || descText.toLowerCase().includes('free')) {
        descText = `Official Team Registration Fee: ₹${amount} per team for NexCell Ideathon 2026.`;
      }
      if (!instrText || instrText.toLowerCase().includes('zero entry fee') || instrText.toLowerCase().includes('free')) {
        instrText = hasCustomQr
          ? `Scan the UPI QR code or pay ₹${amount} to UPI ID <strong>${escapeHtml(upiId)}</strong>. Enter your 12-digit UTR reference number and upload the payment confirmation screenshot.`
          : `Transfer ₹${amount} directly to UPI ID <strong>${escapeHtml(upiId)}</strong> via GPay, PhonePe, Paytm, or BHIM. Enter your 12-digit UTR reference number and upload the payment confirmation screenshot.`;
      }
    } else {
      if (!descText) descText = 'NexCell Ideathon 2026 registration is completely free of charge for approved student innovators.';
      if (!instrText) instrText = 'Zero entry fee sponsored by Mirai Innovation Cell.';
    }

    const fallbackQrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent('upi://pay?pa=' + upiId + '&pn=' + encodeURIComponent(payeeName) + '&am=' + amount + '&cu=INR')}`;
    const qrDisplayUrl = hasCustomQr ? field.qrCodeUrl : '';

    wrap.innerHTML = `
      <div class="df-payment-card" id="df_pay_card_${field.id}">
        <div class="df-payment-header">
          <div>
            <div class="df-field-label">
              <span>${escapeHtml(field.label || 'Registration Fee Status')}</span>
              ${isPaid ? '<span class="req-star">*</span>' : ''}
            </div>
            <div class="df-field-desc">${descText}</div>
          </div>
          <div class="df-payment-amount ${isPaid ? 'paid' : 'free'}">
            ${isPaid ? '₹' + amount : 'FREE'}
          </div>
        </div>

        ${isPaid ? `
          ${hasCustomQr ? `
            <!-- OPTION A: UI WITH CUSTOM QR CODE -->
            <div class="df-upi-payment-box">
              <div class="df-upi-qr-col">
                <div class="df-qr-frame">
                  <img src="${escapeHtml(qrDisplayUrl)}" alt="UPI QR Code" class="df-upi-qr-img" onerror="this.src='${fallbackQrUrl}'">
                  <div class="df-qr-subtext">Scan to Pay ₹${amount}</div>
                </div>
              </div>
              <div class="df-upi-details-col">
                <div class="df-upi-badge">ACCEPTED VIA ANY UPI APP</div>
                <div class="df-upi-id-row">
                  <div>
                    <span class="df-upi-label">UPI ID / VPA:</span>
                    <strong class="df-upi-value" id="val_upi_${field.id}">${escapeHtml(upiId)}</strong>
                  </div>
                  <button type="button" class="df-copy-upi-btn" id="btn_copy_upi_${field.id}">
                    COPY UPI
                  </button>
                </div>
                <div class="df-upi-payee-row">
                  <span>Payee:</span> <strong>${escapeHtml(payeeName)}</strong>
                </div>
                <div class="df-upi-amount-row">
                  <span>Amount:</span> <strong style="color: #0b7348; font-size: 1.15rem;">₹${amount}</strong>
                </div>
                <div class="df-upi-instr-text">${instrText}</div>
              </div>
            </div>
          ` : `
            <!-- OPTION B: UI WITHOUT QR CODE (DIFFERENT CARD AS REQUESTED) -->
            <div class="df-upi-payment-box no-qr">
              <div class="df-upi-details-col full-width">
                <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 0.75rem;">
                  <div class="df-upi-badge" style="background: #e0f2fe; color: #0369a1; border-color: #0284c7; margin-bottom: 0;">
                    DIRECT UPI TRANSFER (NO QR)
                  </div>
                  <div style="font-family: var(--font-display); font-weight: 800; font-size: 0.85rem; color: #0b7348; background: #dcfce7; border: 1.5px solid #166534; padding: 0.2rem 0.6rem; border-radius: 6px;">
                    Amount to Pay: ₹${amount}
                  </div>
                </div>

                <div class="df-upi-id-row" style="background: #ffffff; padding: 0.75rem 1rem;">
                  <div>
                    <span class="df-upi-label">UPI ID / VPA:</span>
                    <strong class="df-upi-value" id="val_upi_${field.id}" style="font-size: 1.15rem;">${escapeHtml(upiId)}</strong>
                  </div>
                  <button type="button" class="df-copy-upi-btn" id="btn_copy_upi_${field.id}" style="padding: 0.5rem 1rem; font-size: 0.82rem;">
                    COPY UPI
                  </button>
                </div>

                <div style="display: flex; gap: 1.5rem; flex-wrap: wrap; margin-top: 0.5rem; font-size: 0.88rem; color: #333;">
                  <div><span>Payee:</span> <strong>${escapeHtml(payeeName)}</strong></div>
                  <div><span>Supported Apps:</span> <strong>GPay, PhonePe, Paytm, BHIM, Cred</strong></div>
                </div>

                <div class="df-upi-instr-text" style="margin-top: 0.65rem; padding-top: 0.65rem; border-top: 1.5px dashed #cbd5e1;">
                  ${instrText}
                </div>
              </div>
            </div>
          `}

          <!-- 1. UTR / Reference ID -->
          <div style="margin-top: 1.25rem;">
            <label class="df-field-label" for="f_${field.id}">
              <span>1. Payment Reference / 12-Digit UTR Number</span>
              <span class="req-star">*</span>
            </label>
            <div class="df-field-desc">Enter the 12-digit transaction ID or reference number from your payment confirmation.</div>
            <input type="text" class="df-input" id="f_${field.id}" name="${field.id}" placeholder="e.g. UPI Ref 30291049281" required>
            <div class="df-field-error" id="err_${field.id}"></div>
          </div>

          <!-- 2. Drag & Drop Payment Screenshot Upload -->
          <div style="margin-top: 1.25rem;">
            <label class="df-field-label">
              <span>2. Upload Payment Confirmation Screenshot / Receipt</span>
              <span class="req-star">*</span>
            </label>
            <div class="df-field-desc">Drag and drop your transaction screenshot or receipt (JPG, PNG, PDF up to 5 MB).</div>
            
            <div class="df-file-upload-box df-payment-dropzone" id="dropzone_pay_${field.id}">
              <input type="file" id="file_pay_${field.id}" style="display: none;" accept=".jpg,.jpeg,.png,.pdf,.webp">
              <div class="df-file-icon-wrap">${SVGS.upload}</div>
              <div style="font-family: var(--font-display); font-weight: 800; font-size: 0.95rem; color: #111;">
                Click to upload or drag & drop payment screenshot
              </div>
              <div style="font-size: 0.8rem; color: var(--text-muted); margin-top: 0.35rem;">
                Supports JPG, PNG, PDF · Max 5 MB
              </div>
            </div>

            <div id="badge_pay_${field.id}" style="display: none;"></div>
            <div class="df-field-error" id="err_pay_screenshot_${field.id}"></div>
          </div>
        ` : `
          <p style="font-size: 0.9rem; color: #333; line-height: 1.6; margin-top: 0.5rem;">${instrText}</p>
        `}
      </div>
    `;

    if (isPaid) {
      // Wire Copy UPI ID button
      const copyBtn = wrap.querySelector(`#btn_copy_upi_${field.id}`);
      if (copyBtn) {
        copyBtn.addEventListener('click', (e) => {
          e.preventDefault();
          navigator.clipboard.writeText(upiId).then(() => {
            copyBtn.textContent = 'COPIED!';
            setTimeout(() => { copyBtn.textContent = 'COPY UPI'; }, 2000);
          });
        });
      }

      // Wire Screenshot Upload Dropzone
      const payDropzone = wrap.querySelector(`#dropzone_pay_${field.id}`);
      const payFileInput = wrap.querySelector(`#file_pay_${field.id}`);
      const payBadge = wrap.querySelector(`#badge_pay_${field.id}`);

      if (payDropzone && payFileInput && payBadge) {
        payDropzone.addEventListener('click', () => payFileInput.click());

        payDropzone.addEventListener('dragover', (e) => {
          e.preventDefault();
          payDropzone.classList.add('drag-over');
        });
        payDropzone.addEventListener('dragleave', () => payDropzone.classList.remove('drag-over'));
        payDropzone.addEventListener('drop', (e) => {
          e.preventDefault();
          payDropzone.classList.remove('drag-over');
          if (e.dataTransfer.files && e.dataTransfer.files[0]) {
            handlePaymentScreenshotUpload(field, e.dataTransfer.files[0], payDropzone, payBadge);
          }
        });

        payFileInput.addEventListener('change', () => {
          if (payFileInput.files && payFileInput.files[0]) {
            handlePaymentScreenshotUpload(field, payFileInput.files[0], payDropzone, payBadge);
          }
        });
      }
    }
  }

  async function handlePaymentScreenshotUpload(field, file, dropzone, badgeContainer) {
    const errBox = document.getElementById(`err_pay_screenshot_${field.id}`);
    if (errBox) { errBox.textContent = ''; errBox.classList.remove('show'); }

    // Validate size (5 MB)
    const maxSize = 5 * 1024 * 1024;
    if (file.size > maxSize) {
      if (errBox) {
        errBox.textContent = 'Payment screenshot exceeds maximum allowed size of 5 MB.';
        errBox.classList.add('show');
      }
      return;
    }

    // Show upload spinner
    dropzone.style.display = 'none';
    badgeContainer.style.display = 'block';
    badgeContainer.innerHTML = `
      <div class="df-file-uploaded-badge" style="background: #fff8e6;">
        <div class="df-file-uploaded-info">
          ${SVGS.spinner}
          <span>Uploading payment screenshot (${escapeHtml(file.name)})...</span>
        </div>
      </div>
    `;

    const reader = new FileReader();
    reader.onerror = () => {
      dropzone.style.display = 'block';
      badgeContainer.style.display = 'none';
      if (errBox) {
        errBox.textContent = 'Failed to read file. Please try again.';
        errBox.classList.add('show');
      }
    };
    reader.onload = async () => {
      try {
        const res = await fetch('/api/upload', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': getCsrf() },
          credentials: 'include',
          body: JSON.stringify({
            filename: file.name,
            content: reader.result,
            fieldId: `payment_screenshot_${field.id}`,
            purpose: 'payment_receipt'
          })
        });
        const data = await res.json();
        if (res.ok && (data.ok || data.success)) {
          uploadedFiles['payment_screenshot'] = {
            file_id: data.file_id || null,
            file_url: data.file_url,
            filename: data.original_name || file.name,
            size: file.size
          };
          formData['payment_screenshot'] = data.file_url;

          badgeContainer.innerHTML = `
            <div class="df-file-uploaded-badge">
              <div class="df-file-uploaded-info">
                ${SVGS.file}
                <span>${escapeHtml(file.name)} (${(file.size / 1024).toFixed(1)} KB)</span>
                <a href="${data.file_url}" target="_blank" style="margin-left: 0.5rem; color: #0b7348; text-decoration: underline; font-size: 0.8rem; font-weight: 800;">View Screenshot</a>
              </div>
              <button type="button" class="df-file-remove-btn" id="rm_pay_file_${field.id}">
                ${SVGS.trash}
                <span>Remove</span>
              </button>
            </div>
          `;

          badgeContainer.querySelector(`#rm_pay_file_${field.id}`).addEventListener('click', (e) => {
            e.stopPropagation();
            delete uploadedFiles['payment_screenshot'];
            delete formData['payment_screenshot'];
            badgeContainer.style.display = 'none';
            badgeContainer.innerHTML = '';
            dropzone.style.display = 'block';
          });
        } else {
          throw new Error(data.error || 'Upload failed');
        }
      } catch (err) {
        console.error('Payment screenshot upload error:', err);
        dropzone.style.display = 'block';
        badgeContainer.style.display = 'none';
        if (errBox) {
          errBox.textContent = 'Error uploading screenshot. Please check file format and try again.';
          errBox.classList.add('show');
        }
      }
    };
    reader.readAsDataURL(file);
  }

  // ── REPEATABLE GROUP COMPONENT ──
  function renderRepeatableContainer(field, wrap) {
    const minEntries = field.minEntries !== undefined ? field.minEntries : 0;
    const maxEntries = field.maxEntries || 10;
    const defaultEntries = field.defaultEntries || minEntries || 1;

    if (!repeatableData[field.id]) {
      repeatableData[field.id] = [];
      for (let i = 0; i < defaultEntries; i++) {
        repeatableData[field.id].push({});
      }
    }

    wrap.innerHTML = `
      <div class="df-repeatable-card" id="rep_card_${field.id}">
        <div class="df-repeatable-header">
          <div>
            <div style="font-family: var(--font-display); font-weight: 800; font-size: 1.1rem; color: #111;">
              ${escapeHtml(field.label)}
              ${field.required ? '<span class="req-star">*</span>' : ''}
            </div>
            ${field.description ? `<div class="df-field-desc">${escapeHtml(field.description)}</div>` : ''}
          </div>
          <span style="font-size: 0.82rem; font-weight: 800; background: #ffffff; border: 1.5px solid #111; padding: 0.25rem 0.65rem; border-radius: 9999px; box-shadow: 1px 1px 0 #111;">
            Min ${minEntries} · Max ${maxEntries}
          </span>
        </div>

        <div class="df-repeatable-entries-list" id="rep_list_${field.id}"></div>

        <div style="margin-top: 1rem;">
          <button type="button" class="df-add-entry-btn" id="btn_add_${field.id}">
            ${SVGS.plus}
            <span>${escapeHtml(field.addLabel || '+ Add Member')}</span>
          </button>
        </div>
        <div class="df-field-error" id="err_${field.id}"></div>
      </div>
    `;

    renderRepeatableEntriesList(field, wrap);

    const addBtn = wrap.querySelector(`#btn_add_${field.id}`);
    addBtn.addEventListener('click', () => {
      if (repeatableData[field.id].length < maxEntries) {
        repeatableData[field.id].push({});
        renderRepeatableEntriesList(field, wrap);
      } else {
        const errEl = wrap.querySelector(`#err_${field.id}`);
        if (errEl) {
          errEl.textContent = `Maximum of ${maxEntries} entries allowed.`;
          errEl.classList.add('show');
        }
      }
    });
  }

  function renderRepeatableEntriesList(field, wrap) {
    const listEl = wrap.querySelector(`#rep_list_${field.id}`);
    if (!listEl) return;
    listEl.innerHTML = '';

    const entries = repeatableData[field.id];
    const minEntries = field.minEntries !== undefined ? field.minEntries : 0;

    entries.forEach((entryValues, entryIndex) => {
      const entryCard = document.createElement('div');
      entryCard.className = 'df-repeatable-entry';
      entryCard.id = `rep_${field.id}_entry_${entryIndex}`;

      const canRemove = entries.length > minEntries;

      entryCard.innerHTML = `
        <div class="df-repeatable-entry-header">
          <div class="df-entry-number-badge">
            <span style="background: #111; color: #fff; width: 20px; height: 20px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; font-size: 0.72rem;">${entryIndex + 1}</span>
            <span>${escapeHtml(field.label)} #${entryIndex + 1}</span>
          </div>
          ${canRemove ? `
            <button type="button" class="df-entry-remove-btn" data-field="${field.id}" data-index="${entryIndex}">
              ${SVGS.trash}
              <span>${escapeHtml(field.removeLabel || 'Remove')}</span>
            </button>
          ` : ''}
        </div>
        <div class="df-fields-grid" id="rep_subgrid_${field.id}_${entryIndex}"></div>
      `;

      const subGrid = entryCard.querySelector(`#rep_subgrid_${field.id}_${entryIndex}`);

      (field.fields || []).forEach(subf => {
        const subWrap = document.createElement('div');
        subWrap.className = `df-field-item width-${subf.width ? subf.width.replace('%', '') : '50'}`;

        const subInputId = `rep_${field.id}_${entryIndex}_${subf.id}`;
        const subVal = entryValues[subf.id] || '';
        const reqStar = subf.required ? '<span class="req-star">*</span>' : '';

        let subHtml = `
          <label class="df-field-label" for="${subInputId}">
            <span>${escapeHtml(subf.label)}</span>
            ${reqStar}
          </label>
        `;

        if (subf.type === 'dropdown' || subf.type === 'select') {
          subHtml += `<select class="df-select df-subfield-input" id="${subInputId}" data-parent="${field.id}" data-index="${entryIndex}" data-subfield="${subf.id}" ${subf.required ? 'required' : ''}>`;
          subHtml += `<option value="">${escapeHtml(subf.placeholder || 'Select')}</option>`;
          (subf.options || []).forEach(opt => {
            const v = typeof opt === 'object' ? opt.value : opt;
            const l = typeof opt === 'object' ? opt.label : opt;
            const sel = (subVal === v) ? 'selected' : '';
            subHtml += `<option value="${escapeHtml(v)}" ${sel}>${escapeHtml(l)}</option>`;
          });
          subHtml += `</select>`;
        } else if (subf.type === 'email') {
          subHtml += `<input type="email" class="df-input df-subfield-input" id="${subInputId}" data-parent="${field.id}" data-index="${entryIndex}" data-subfield="${subf.id}" placeholder="${escapeHtml(subf.placeholder || '')}" value="${escapeHtml(subVal)}" ${subf.required ? 'required' : ''}>`;
        } else if (subf.type === 'phone') {
          subHtml += `<input type="tel" class="df-input df-subfield-input" id="${subInputId}" data-parent="${field.id}" data-index="${entryIndex}" data-subfield="${subf.id}" placeholder="${escapeHtml(subf.placeholder || '')}" value="${escapeHtml(subVal)}" ${subf.required ? 'required' : ''}>`;
        } else {
          subHtml += `<input type="text" class="df-input df-subfield-input" id="${subInputId}" data-parent="${field.id}" data-index="${entryIndex}" data-subfield="${subf.id}" placeholder="${escapeHtml(subf.placeholder || '')}" value="${escapeHtml(subVal)}" ${subf.required ? 'required' : ''}>`;
        }

        subHtml += `<div class="df-field-error" id="err_${subInputId}"></div>`;
        subWrap.innerHTML = subHtml;
        subGrid.appendChild(subWrap);
      });

      listEl.appendChild(entryCard);
    });

    // Bind subfield value change listeners
    listEl.querySelectorAll('.df-subfield-input').forEach(input => {
      const handleSubChange = (e) => {
        const pField = e.target.dataset.parent;
        const idx = parseInt(e.target.dataset.index, 10);
        const sField = e.target.dataset.subfield;
        if (repeatableData[pField] && repeatableData[pField][idx]) {
          repeatableData[pField][idx][sField] = e.target.value;
        }
      };
      input.addEventListener('input', handleSubChange);
      input.addEventListener('change', handleSubChange);
    });

    // Bind remove buttons
    listEl.querySelectorAll('.df-entry-remove-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const pField = e.currentTarget.dataset.field;
        const idx = parseInt(e.currentTarget.dataset.index, 10);
        if (repeatableData[pField] && repeatableData[pField].length > minEntries) {
          repeatableData[pField].splice(idx, 1);
          renderRepeatableEntriesList(field, wrap);
        }
      });
    });
  }

  // ── EVENT LISTENERS & CONDITIONAL ENGINE ──
  function setupEventListeners(isMultiPage) {
    const formEl = document.getElementById('nexcellActiveForm');
    if (!formEl) return;

    // Real-time input handling for field values & conditionals
    formEl.addEventListener('input', (e) => {
      const target = e.target;
      if (target.name && !target.classList.contains('df-subfield-input')) {
        formData[target.name] = target.value;
        evaluateAllConditionals();
      }
    });

    formEl.addEventListener('change', (e) => {
      const target = e.target;
      if (target.name && !target.classList.contains('df-subfield-input')) {
        if (target.type === 'checkbox') {
          if (target.closest('.df-choice-list')) {
            const checkedVals = Array.from(formEl.querySelectorAll(`input[name="${target.name}"]:checked`)).map(c => c.value);
            formData[target.name] = checkedVals;
          } else {
            formData[target.name] = target.checked;
          }
        } else {
          formData[target.name] = target.value;
        }
        evaluateAllConditionals();
      }
    });

    // Yes/No Pill Buttons
    formEl.addEventListener('click', (e) => {
      const yesNoBtn = e.target.closest('.df-yes-no-btn');
      if (yesNoBtn) {
        const fieldId = yesNoBtn.dataset.field;
        const val = yesNoBtn.dataset.val;
        const group = document.getElementById(`f_${fieldId}_group`);
        const hiddenInput = document.getElementById(`f_${fieldId}`);

        if (group && hiddenInput) {
          group.querySelectorAll('.df-yes-no-btn').forEach(b => b.classList.remove('active-yes', 'active-no'));
          if (val === 'yes') yesNoBtn.classList.add('active-yes');
          if (val === 'no') yesNoBtn.classList.add('active-no');
          hiddenInput.value = val;
          formData[fieldId] = val;
          evaluateAllConditionals();
        }
      }
    });

    // Multi-page navigation buttons
    if (isMultiPage) {
      const btnPrev = document.getElementById('dfBtnPrev');
      const btnNext = document.getElementById('dfBtnNext');

      if (btnPrev) {
        btnPrev.addEventListener('click', () => {
          if (currentStep > 0) {
            goToStep(currentStep - 1);
          }
        });
      }

      if (btnNext) {
        btnNext.addEventListener('click', () => {
          if (validateCurrentStep()) {
            if (currentStep < visibleSections.length - 1) {
              goToStep(currentStep + 1);
            }
          }
        });
      }
    }

    // Submit Button
    const btnSubmit = document.getElementById('dfBtnSubmit');
    if (btnSubmit) {
      btnSubmit.addEventListener('click', async (e) => {
        e.preventDefault();
        if (validateAllVisibleFields()) {
          await submitForm();
        }
      });
    }
  }

  // ── CONDITIONAL LOGIC EVALUATION ──
  function evaluateAllConditionals() {
    if (!currentForm) return;

    (currentForm.sections || []).forEach(sec => {
      const secEl = document.getElementById(`sec_${sec.id}`);
      if (!secEl) return;

      // Section-level conditionals
      if (sec.visibility && sec.visibility.conditions && sec.visibility.conditions.length > 0) {
        const isSecVisible = evaluateRuleGroup(sec.visibility.action || 'show', sec.visibility.conjunction || 'AND', sec.visibility.conditions);
        if (isSecVisible) {
          secEl.classList.remove('df-hidden');
        } else {
          secEl.classList.add('df-hidden');
        }
      }

      // Field-level conditionals
      (sec.fields || []).forEach(f => {
        const wrapEl = document.getElementById(`df_wrap_${f.id}`);
        if (!wrapEl || !f.conditional) return;

        const isFieldVisible = evaluateRuleGroup(f.conditional.action || 'show', f.conditional.conjunction || 'AND', f.conditional.rules || []);
        if (isFieldVisible) {
          wrapEl.classList.remove('df-hidden');
        } else {
          wrapEl.classList.add('df-hidden');
        }
      });
    });

    refreshVisibleSections();
  }

  function evaluateRuleGroup(action, conjunction, rules) {
    if (!rules || rules.length === 0) return true;

    const isAnd = conjunction.toUpperCase() === 'AND';
    let result = isAnd ? true : false;

    for (let i = 0; i < rules.length; i++) {
      const r = rules[i];
      const match = testRule(r);

      if (isAnd) {
        if (!match) { result = false; break; }
      } else {
        if (match) { result = true; break; }
      }
    }

    return (action === 'hide') ? !result : result;
  }

  function testRule(rule) {
    const fieldVal = formData[rule.field];
    const targetVal = rule.value;

    switch (rule.operator) {
      case 'equals':
        return String(fieldVal || '').toLowerCase() === String(targetVal || '').toLowerCase();
      case 'not_equals':
        return String(fieldVal || '').toLowerCase() !== String(targetVal || '').toLowerCase();
      case 'contains':
        return String(fieldVal || '').toLowerCase().includes(String(targetVal || '').toLowerCase());
      case 'is_empty':
        return fieldVal === undefined || fieldVal === null || String(fieldVal).trim() === '';
      case 'is_not_empty':
        return fieldVal !== undefined && fieldVal !== null && String(fieldVal).trim() !== '';
      case 'greater_than':
        return parseFloat(fieldVal) > parseFloat(targetVal);
      case 'less_than':
        return parseFloat(fieldVal) < parseFloat(targetVal);
      default:
        return false;
    }
  }

  // ── STEPPER NAVIGATION ──
  function refreshVisibleSections() {
    const isMultiPage = currentForm.settings?.multiPage === true || 
                        (currentForm.sections && currentForm.sections.length > 1 && currentForm.settings?.layout === 'stepper');

    if (!isMultiPage) return;

    visibleSections = [];
    (currentForm.sections || []).forEach(sec => {
      const secEl = document.getElementById(`sec_${sec.id}`);
      if (secEl && !secEl.classList.contains('df-hidden')) {
        visibleSections.push(sec);
      }
    });

    renderStepperNav();
  }

  function renderStepperNav() {
    const navEl = document.getElementById('dfStepperNav');
    if (!navEl) return;
    navEl.innerHTML = '';

    visibleSections.forEach((sec, idx) => {
      const pill = document.createElement('div');
      pill.className = `df-step-pill ${idx === currentStep ? 'active' : ''} ${idx < currentStep ? 'completed' : ''}`;
      pill.id = `step_pill_${idx}`;
      pill.innerHTML = `
        <span class="df-step-badge">${idx < currentStep ? SVGS.check : (idx + 1)}</span>
        <span>${escapeHtml(sec.title || `Step ${idx + 1}`)}</span>
      `;
      pill.addEventListener('click', () => {
        if (idx < currentStep) {
          goToStep(idx);
        } else if (idx > currentStep) {
          if (validateCurrentStep()) {
            goToStep(idx);
          }
        }
      });
      navEl.appendChild(pill);
    });

    updateProgressBar();
  }

  function goToStep(stepIndex) {
    if (stepIndex < 0 || stepIndex >= visibleSections.length) return;
    currentStep = stepIndex;

    visibleSections.forEach((sec, idx) => {
      const secEl = document.getElementById(`sec_${sec.id}`);
      if (secEl) {
        secEl.style.display = (idx === currentStep) ? 'block' : 'none';
      }
    });

    // Update Step Pills
    const navEl = document.getElementById('dfStepperNav');
    if (navEl) {
      navEl.querySelectorAll('.df-step-pill').forEach((p, idx) => {
        p.classList.remove('active', 'completed');
        if (idx === currentStep) p.classList.add('active');
        if (idx < currentStep) p.classList.add('completed');
        const badge = p.querySelector('.df-step-badge');
        if (badge) {
          badge.innerHTML = idx < currentStep ? SVGS.check : (idx + 1);
        }
      });
    }

    updateProgressBar();

    // Update Nav Buttons
    const btnPrev = document.getElementById('dfBtnPrev');
    const btnNext = document.getElementById('dfBtnNext');
    const btnSubmit = document.getElementById('dfBtnSubmit');

    if (btnPrev) {
      btnPrev.style.visibility = (currentStep === 0) ? 'hidden' : 'visible';
    }

    const isLastStep = (currentStep === visibleSections.length - 1);
    if (btnNext) {
      btnNext.style.display = isLastStep ? 'none' : 'inline-flex';
    }
    if (btnSubmit) {
      btnSubmit.style.display = isLastStep ? 'inline-flex' : 'none';
    }

    // Scroll to top of form
    const appEl = document.getElementById('dynamicFormApp');
    if (appEl) {
      appEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function updateProgressBar() {
    const fillEl = document.getElementById('dfProgressFill');
    if (!fillEl || visibleSections.length === 0) return;
    const pct = ((currentStep + 1) / visibleSections.length) * 100;
    fillEl.style.width = `${pct}%`;
  }

  // ── VALIDATION ENGINE ──
  function validateCurrentStep() {
    if (visibleSections.length === 0) return true;
    const activeSec = visibleSections[currentStep];
    if (!activeSec) return true;

    return validateSectionFields(activeSec);
  }

  function validateAllVisibleFields() {
    let isValid = true;
    let firstFailedEl = null;

    (currentForm.sections || []).forEach(sec => {
      const secEl = document.getElementById(`sec_${sec.id}`);
      if (secEl && !secEl.classList.contains('df-hidden')) {
        const secValid = validateSectionFields(sec);
        if (!secValid && isValid) {
          isValid = false;
          firstFailedEl = secEl.querySelector('.is-invalid') || secEl;
        }
      }
    });

    if (!isValid && firstFailedEl) {
      firstFailedEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    return isValid;
  }

  function validateSectionFields(sec) {
    let isSecValid = true;
    const globalErr = document.getElementById('dfGlobalError');
    if (globalErr) globalErr.style.display = 'none';

    (sec.fields || []).forEach(field => {
      const wrap = document.getElementById(`df_wrap_${field.id}`);
      if (!wrap || wrap.classList.contains('df-hidden')) return;

      const errEl = document.getElementById(`err_${field.id}`);
      if (errEl) { errEl.textContent = ''; errEl.classList.remove('show'); }

      // Validate Repeatable Groups
      if (field.type === 'repeatable_group') {
        const entries = repeatableData[field.id] || [];
        const minEntries = field.minEntries !== undefined ? field.minEntries : 0;
        if (field.required && entries.length < minEntries) {
          isSecValid = false;
          if (errEl) {
            errEl.textContent = `Please add at least ${minEntries} team members.`;
            errEl.classList.add('show');
          }
          return;
        }

        // Validate each entry's required subfields
        entries.forEach((entry, eIdx) => {
          (field.fields || []).forEach(subf => {
            const subInput = document.getElementById(`rep_${field.id}_${eIdx}_${subf.id}`);
            const subErr = document.getElementById(`err_rep_${field.id}_${eIdx}_${subf.id}`);
            if (subErr) { subErr.textContent = ''; subErr.classList.remove('show'); }

            const val = (entry[subf.id] || '').trim();
            if (subf.required && !val) {
              isSecValid = false;
              if (subInput) subInput.classList.add('is-invalid');
              if (subErr) {
                subErr.textContent = `Please enter ${subf.label}.`;
                subErr.classList.add('show');
              }
            } else if (subInput) {
              subInput.classList.remove('is-invalid');
            }
          });
        });
        return;
      }

      // Validate File Upload
      if (field.type === 'file') {
        if (field.required && !uploadedFiles[field.id]) {
          isSecValid = false;
          if (errEl) {
            errEl.textContent = `Please upload ${field.label}.`;
            errEl.classList.add('show');
          }
        }
        return;
      }

      // Validate Payment
      if (field.type === 'payment') {
        const amount = Number(field.amount) || 0;
        if (amount > 0) {
          // 1. Validate UTR reference input
          const utrInput = document.getElementById(`f_${field.id}`);
          const utrVal = utrInput ? utrInput.value.trim() : '';
          if (!utrVal || utrVal.length < 5) {
            isSecValid = false;
            if (utrInput) utrInput.classList.add('is-invalid');
            if (errEl) {
              errEl.textContent = 'Please enter your 12-digit UPI / UTR transaction reference number.';
              errEl.classList.add('show');
            }
          } else {
            if (utrInput) utrInput.classList.remove('is-invalid');
            if (errEl) { errEl.textContent = ''; errEl.classList.remove('show'); }
          }

          // 2. Validate Screenshot Upload
          const hasScreenshot = uploadedFiles['payment_screenshot'] && uploadedFiles['payment_screenshot'].file_url;
          const scErr = document.getElementById(`err_pay_screenshot_${field.id}`);
          if (!hasScreenshot) {
            isSecValid = false;
            if (scErr) {
              scErr.textContent = 'Please upload your payment confirmation screenshot or receipt.';
              scErr.classList.add('show');
            }
          } else {
            if (scErr) { scErr.textContent = ''; scErr.classList.remove('show'); }
          }
        }
        return;
      }

      // Validate Terms
      if (field.type === 'terms') {
        const cb = document.getElementById(`f_${field.id}`);
        if (field.required && (!cb || !cb.checked)) {
          isSecValid = false;
          if (errEl) {
            errEl.textContent = `You must agree to the terms and rules to proceed.`;
            errEl.classList.add('show');
          }
        }
        return;
      }

      // Validate Radio groups
      if (field.type === 'radio') {
        const checked = document.querySelector(`input[name="${field.id}"]:checked`);
        if (field.required && !checked) {
          isSecValid = false;
          if (errEl) {
            errEl.textContent = `Please select an option for ${field.label}.`;
            errEl.classList.add('show');
          }
        }
        return;
      }

      // Standard Controls (Text, Email, Phone, Number, URL, Textarea, Select)
      const inputEl = document.getElementById(`f_${field.id}`);
      if (!inputEl) return;

      const val = inputEl.value.trim();

      if (field.required && !val) {
        isSecValid = false;
        inputEl.classList.add('is-invalid');
        if (errEl) {
          errEl.textContent = `Please enter ${field.label}.`;
          errEl.classList.add('show');
        }
        return;
      }

      // Specific Format Validations
      if (val) {
        if (field.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) {
          isSecValid = false;
          inputEl.classList.add('is-invalid');
          if (errEl) {
            errEl.textContent = `Please enter a valid email address.`;
            errEl.classList.add('show');
          }
          return;
        }

        if (field.type === 'url' && !/^https?:\/\//i.test(val)) {
          isSecValid = false;
          inputEl.classList.add('is-invalid');
          if (errEl) {
            errEl.textContent = `Please enter a valid web URL starting with https://`;
            errEl.classList.add('show');
          }
          return;
        }

        if (field.type === 'phone' && val.length < 8) {
          isSecValid = false;
          inputEl.classList.add('is-invalid');
          if (errEl) {
            errEl.textContent = `Please enter a valid phone number.`;
            errEl.classList.add('show');
          }
          return;
        }

        inputEl.classList.remove('is-invalid');
      }
    });

    return isSecValid;
  }

  // ── SUBMISSION PROCESSING ──
  async function submitForm() {
    const btnSubmit = document.getElementById('dfBtnSubmit');
    const globalErr = document.getElementById('dfGlobalError');

    if (btnSubmit) {
      btnSubmit.disabled = true;
      btnSubmit.innerHTML = `${SVGS.spinner} <span>Submitting Application...</span>`;
    }

    const isPreview = (window.IS_ALWAYS_LIVE === true) || 
                      window.location.pathname.toLowerCase().includes('/preview/form') || 
                      new URLSearchParams(window.location.search).get('preview') === 'true';

    // Normalize leader, members, idea structure for full backward compatibility with ticket pass
    const teamName = formData['team_name'] || formData['teamName'] || 'Innovators Club';
    const leaderName = formData['leader_name'] || formData['leaderName'] || formData['full_name'] || 'Team Captain';
    const leaderEmail = formData['leader_email'] || formData['leaderEmail'] || '';
    const leaderPhone = formData['leader_phone'] || formData['leaderPhone'] || '';
    const leaderStream = formData['leader_stream'] || '';
    const leaderYear = formData['leader_year'] || '';
    const leaderGender = formData['leader_gender'] || '';
    const leaderCollege = formData['leader_college'] || '';
    const leaderUniversity = formData['leader_university'] || '';
    const ideaTitle = formData['idea_title'] || formData['ideaTitle'] || 'Innovative Project';
    const ideaPitch = formData['idea_pitch'] || formData['ideaDesc'] || '';
    const ideaVideo = formData['idea_video_link'] || formData['ideaVideoLink'] || '';

    // Members from repeatable group or defaults
    const membersList = [];
    for (const key in repeatableData) {
      if (Array.isArray(repeatableData[key])) {
        repeatableData[key].forEach(m => {
          membersList.push({
            name: m.mem_name || m.name || 'Teammate',
            email: m.mem_email || m.email || '',
            phone: m.mem_phone || m.phone || '',
            stream: m.mem_stream || m.stream || '',
            year: m.mem_year || m.year || '',
            gender: m.mem_gender || m.gender || ''
          });
        });
      }
    }

    const paymentField = (currentForm.sections || []).flatMap(s => s.fields || []).find(f => f.type === 'payment');
    const paymentAmount = paymentField ? (Number(paymentField.amount) || 0) : 0;
    const utrVal = paymentField ? (formData[paymentField.id] || '') : '';
    const screenshotUrl = uploadedFiles['payment_screenshot'] ? uploadedFiles['payment_screenshot'].file_url : '';

    const submissionPayload = {
      id: currentTeamId,
      submission_id: currentTeamId,
      isPreview: isPreview,
      form_id: currentForm.id,
      form_title: currentForm.title,
      slug: currentForm.slug,
      team_id: currentTeamId,
      teamId: currentTeamId,
      submitted_at: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      status: 'pending',
      attendance: false,
      team_name: teamName,
      teamName: teamName,
      payment: {
        amount: paymentAmount,
        currency: 'INR',
        utr_number: utrVal,
        screenshot_url: screenshotUrl,
        status: paymentAmount > 0 ? 'pending_verification' : 'free'
      },
      payment_screenshot: screenshotUrl,
      payment_utr: utrVal,
      leader: {
        name: leaderName,
        email: leaderEmail,
        phone: leaderPhone,
        stream: leaderStream,
        year: leaderYear,
        gender: leaderGender,
        college: leaderCollege,
        university: leaderUniversity
      },
      members: membersList,
      idea: {
        title: ideaTitle,
        description: ideaPitch,
        video_link: ideaVideo
      },
      answers: { ...formData },
      repeatable: { ...repeatableData },
      files: { ...uploadedFiles }
    };

    try {
      const authHeaders = { 'Content-Type': 'application/json' };
      const accessToken = window.NexCellAuth ? window.NexCellAuth.getAccessToken() : '';
      if (accessToken) {
        authHeaders['Authorization'] = `Bearer ${accessToken}`;
      }

      if (isPreview) {
        submissionPayload.canonical_status = 'preview';
        submissionPayload.canonical_ticket = null;
        showSuccessPassModal(submissionPayload);
        return;
      }

      // Submit directly through canonical /api/portal/registrations/submit (single source of truth)
      const res = await fetch('/api/portal/registrations/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': getCsrf() },
        credentials: 'include',
        body: JSON.stringify({
          event_id: currentForm.slug || 'ideathon-2026',
          form_id: currentForm.id,
          team_id: window.__nxCanonicalTeam?.id || null,
          participation_mode: window.__nxCanonicalTeam ? 'team' : 'individual',
          utr_number: utrVal,
          receipt_file_id: uploadedFiles['payment_screenshot']?.file_id || null,
          answers: { ...formData }
        })
      });

      const resData = await res.json().catch(() => ({}));
      if (!res.ok || resData.ok === false || resData.success === false) {
        throw new Error(resData.error || `Server returned error (${res.status}). Registration could not be saved.`);
      }

      const canonicalTicket = resData.ticket || null;
      const canonicalReg = resData.registration || {};
      const confirmedId = String(canonicalReg.team_id || canonicalReg.id || submissionPayload.team_id);
      submissionPayload.id = confirmedId;
      submissionPayload.submission_id = confirmedId;
      submissionPayload.team_id = confirmedId;
      submissionPayload.teamId = confirmedId;
      submissionPayload.canonical_status = canonicalReg.status || (paymentAmount > 0 ? 'pending_verification' : 'confirmed');
      submissionPayload.canonical_ticket = canonicalTicket;

      // Display official pass modal
      showSuccessPassModal(submissionPayload);

    } catch (err) {
      console.error('Submission failed:', err);
      if (globalErr) {
        globalErr.textContent = `Submission error: ${err.message}. Please check your connection and retry.`;
        globalErr.style.display = 'block';
        globalErr.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    } finally {
      if (btnSubmit) {
        btnSubmit.disabled = false;
        btnSubmit.innerHTML = `<span>${escapeHtml(currentForm.settings?.submitButtonText || 'Submit Team Registration')}</span> ${SVGS.check}`;
      }
    }
  }

  // ── PASS MODAL & RECEIPT PRESENTATION ──
  function showSuccessPassModal(payload) {
    const modal = document.getElementById('successModal');
    if (!modal) {
      alert(`Registration Successful! Your Team ID is: ${payload.team_id}`);
      return;
    }

    const tIdEl = document.getElementById('receiptTeamId');
    const tNameEl = document.getElementById('receiptTeamName');
    const leaderEl = document.getElementById('receiptLeader');
    const totalEl = document.getElementById('receiptTotal');
    const ideaEl = document.getElementById('receiptIdea');

    if (tIdEl) tIdEl.textContent = payload.team_id;
    if (tNameEl) tNameEl.textContent = payload.team_name;
    if (leaderEl) leaderEl.textContent = payload.leader.name;
    if (totalEl) totalEl.textContent = `${1 + (payload.members ? payload.members.length : 0)} Members`;
    if (ideaEl) ideaEl.textContent = payload.idea.title;

    const eventDetailsEl = document.getElementById('receiptEventDetails');
    if (eventDetailsEl && currentForm.settings) {
      eventDetailsEl.textContent = `${currentForm.settings.eventVenue || 'Mirai Innovation Campus, Bangalore'} · ${currentForm.settings.eventDate || 'March 2026'}`;
    }

    // Set Direct Link to the full QR Ticket page & Project Submission Portal
    const ticketPageUrl = `${window.location.origin}/ticket?team=${payload.team_id}`;
    const btnOpenTicket = document.getElementById('btnOpenOfficialTicket');
    if (btnOpenTicket) {
      btnOpenTicket.href = ticketPageUrl;
    }
    const btnOpenSub = document.getElementById('btnOpenProjectSubmission');
    if (btnOpenSub) {
      btnOpenSub.href = '/dashboard/submissions';
    }

    // QR Code generation - 100% offline client-side library
    const qrContainer = document.getElementById('receiptQrContainer');
    const qrImg = document.getElementById('receiptQrImage');
    if (qrContainer && typeof QRCode !== 'undefined') {
      qrContainer.innerHTML = '';
      try {
        new QRCode(qrContainer, {
          text: ticketPageUrl,
          width: 130,
          height: 130,
          colorDark: '#111111',
          colorLight: '#ffffff',
          correctLevel: QRCode.CorrectLevel.M
        });
      } catch (qrErr) {
        console.warn('Local QRCode generator warning:', qrErr);
        if (qrImg) {
          qrImg.style.display = 'block';
          qrImg.src = `https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${encodeURIComponent(ticketPageUrl)}`;
        }
      }
    } else if (qrImg) {
      qrImg.style.display = 'block';
      qrImg.src = `https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${encodeURIComponent(ticketPageUrl)}`;
    }

    const qrText = document.getElementById('receiptQrCodeText');
    if (qrText) qrText.textContent = payload.team_id;

    modal.classList.add('open');
  }

  // Helper escape
  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // Export functions to window for onclick handlers
  window.closeSuccessModal = function() {
    const modal = document.getElementById('successModal');
    if (modal) modal.classList.remove('open');
    currentTeamId = generateTeamId();
    const teamDisplayEl = document.getElementById('teamIdDisplay');
    if (teamDisplayEl) teamDisplayEl.textContent = currentTeamId;
    window.location.reload();
  };

  window.downloadReceiptFile = function() {
    const teamId = document.getElementById('receiptTeamId')?.textContent || currentTeamId;
    const teamName = document.getElementById('receiptTeamName')?.textContent || '';
    const leader = document.getElementById('receiptLeader')?.textContent || '';
    const idea = document.getElementById('receiptIdea')?.textContent || '';

    const content = `================================================
NEXCELL REGISTRATION PASS & ENTRY CONFIRMATION
Mirai School of Technology, Bengaluru
================================================
TEAM ID:       ${teamId}
TEAM NAME:     ${teamName}
TEAM LEADER:   ${leader}
PROJECT TITLE: ${idea}
TIMESTAMP:     ${new Date().toLocaleString()}
STATUS:        PENDING REVIEW
TICKET URL:    ${window.location.origin}/ticket?team=${teamId}
================================================
Preserve this official Team ID for round presentations and campus access.
`;

    const blob = new Blob([content], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `NexCell-Pass-${teamId}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  window.printReceiptPass = function() {
    window.print();
  };

})();
