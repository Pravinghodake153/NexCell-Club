// ══════════════════════════════════════════════════════════════
// NEXCELL ECOSYSTEM ADMIN CONSOLE (Server-Side RBAC + CSRF)
// Zero client passcodes — all mutations verified on backend.
// ══════════════════════════════════════════════════════════════

(function () {
  'use strict';

  function getCsrf() {
    const m = document.cookie.match(/(?:^|;\s*)nx_csrf=([^;]+)/);
    return m ? decodeURIComponent(m[1]) : '';
  }

  function esc(str) {
    if (str === null || str === undefined) return '';
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  async function adminFetch(url, opts = {}) {
    const method = (opts.method || 'GET').toUpperCase();
    const headers = { ...(opts.headers || {}) };
    if (method !== 'GET' && method !== 'HEAD') {
      headers['Content-Type'] = 'application/json';
      headers['X-CSRF-Token'] = getCsrf();
    }
    const res = await fetch(url, { ...opts, headers, credentials: 'include' });
    const data = await res.json().catch(() => ({}));
    return { res, data };
  }

  window.loadEcosystemConsole = async function () {
    const root = document.getElementById('ecosystemConsoleRoot');
    if (!root) return;
    root.innerHTML = '<p style="color:#64748b;">Loading ecosystem data...</p>';

    const [ov, ev, mem, reg, prj, rls, sp, rdm, logs] = await Promise.all([
      adminFetch('/api/admin/overview'),
      adminFetch('/api/admin/events'),
      adminFetch('/api/admin/members'),
      adminFetch('/api/admin/registrations'),
      adminFetch('/api/admin/projects'),
      adminFetch('/api/admin/nexcoins/rules'),
      adminFetch('/api/admin/social-proofs'),
      adminFetch('/api/admin/redemptions'),
      adminFetch('/api/admin/audit-logs'),
    ]);

    const s = ov.data?.stats || {};
    const events = ev.data?.events || [];
    const members = mem.data?.members || [];
    const regs = reg.data?.registrations || [];
    const projects = prj.data?.projects || [];
    const rules = rls.data?.rules || [];
    const proofs = sp.data?.proofs || [];
    const redemptions = rdm.data?.redemptions || [];
    const auditLogs = logs.data?.logs || [];

    root.innerHTML = `
      <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(140px,1fr)); gap:10px; margin-bottom:20px;">
        <div class="admin-card" style="padding:14px;"><strong>${s.members || 0}</strong><br><small>Members</small></div>
        <div class="admin-card" style="padding:14px;"><strong>${s.events || 0}</strong><br><small>Events</small></div>
        <div class="admin-card" style="padding:14px;"><strong>${s.confirmed_registrations || 0}</strong><br><small>Confirmed Regs</small></div>
        <div class="admin-card" style="padding:14px;"><strong>${s.pending_payments || 0}</strong><br><small>Pending Payments</small></div>
        <div class="admin-card" style="padding:14px;"><strong>${s.submitted_projects || 0}</strong><br><small>Submitted Projects</small></div>
        <div class="admin-card" style="padding:14px;"><strong>${s.pending_social_proofs || 0}</strong><br><small>Pending Proofs</small></div>
      </div>

      <div class="admin-card" style="margin-bottom:16px;">
        <h3 class="admin-card-title">Canonical Events (${events.length})</h3>
        <div style="margin:10px 0; display:flex; gap:8px; flex-wrap:wrap;">
          <input id="ecoEvtTitle" class="form-input" placeholder="New Event Title" style="max-width:220px;">
          <input id="ecoEvtSlug" class="form-input" placeholder="slug-2026" style="max-width:160px;">
          <select id="ecoEvtStatus" class="form-input" style="max-width:170px;">
            <option value="registration_open">registration_open</option>
            <option value="upcoming">upcoming</option>
            <option value="draft">draft</option>
            <option value="registration_closed">registration_closed</option>
            <option value="in_progress">in_progress</option>
            <option value="completed">completed</option>
          </select>
          <input id="ecoEvtFee" type="number" class="form-input" placeholder="Fee INR (0=free)" style="max-width:140px;">
          <label style="display:flex;align-items:center;gap:4px;font-size:12px;"><input type="checkbox" id="ecoEvtReqProto"> Req. Prototype</label>
          <label style="display:flex;align-items:center;gap:4px;font-size:12px;"><input type="checkbox" id="ecoEvtEarlyDraft"> Early Draft</label>
          <button type="button" class="btn-flat btn-coral btn-sm" onclick="window.ecoCreateEvent()">Create Event</button>
        </div>
        ${events.map(e => `<div style="padding:8px 0; border-bottom:1px solid #e2e8f0; display:flex; justify-content:space-between; gap:8px; flex-wrap:wrap;">
          <div><strong>${esc(e.title)}</strong> (<code>${esc(e.slug)}</code>) · Status: <strong>${esc(e.status)}</strong> · Team: ${e.min_team_size}-${e.max_team_size} · Fee: ₹${e.fee_amount}</div>
        </div>`).join('')}
      </div>

      <div class="admin-card" style="margin-bottom:16px;">
        <h3 class="admin-card-title">Registrations &amp; Payment Verification (${regs.length})</h3>
        ${regs.slice(0, 30).map(r => `<div style="padding:8px 0; border-bottom:1px solid #e2e8f0; display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
          <div>
            <strong>${esc(r.registration_code)}</strong> · ${esc(r.team_name || r.registrant_name || 'Individual')} · ${esc(r.event_title)}<br>
            <small>Reg: <strong>${esc(r.status)}</strong> · Pay: <strong>${esc(r.payment_record_status || r.payment_status)}</strong> · UTR: ${esc(r.utr_number || '—')}</small>
            ${r.receipt_signed_url ? `<a href="${esc(r.receipt_signed_url)}" target="_blank" style="margin-left:8px; font-size:12px;">View Private Receipt</a>` : ''}
          </div>
          <div style="display:flex; gap:6px;">
            ${r.payment_id && r.payment_record_status === 'pending' ? `
              <button type="button" class="btn-flat btn-coral btn-sm" onclick="window.ecoVerifyPayment('${r.payment_id}', 'successful')">Approve Payment</button>
              <button type="button" class="btn-flat btn-white btn-sm" onclick="window.ecoVerifyPayment('${r.payment_id}', 'failed')">Reject Payment</button>
            ` : ''}
          </div>
        </div>`).join('')}
      </div>

      <div class="admin-card" style="margin-bottom:16px;">
        <h3 class="admin-card-title">Project Verification &amp; Evaluation (${projects.length})</h3>
        ${projects.slice(0, 30).map(p => `<div style="padding:10px 0; border-bottom:1px solid #e2e8f0;">
          <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:8px;">
            <div><strong>${esc(p.title)}</strong> — Team: ${esc(p.team_name)} (${esc(p.event_title || p.event_id)})<br>
              <small>Verification: <strong>${esc(p.verification_status)}</strong> · Selection: <strong>${esc(p.selection_status)}</strong> · Version: v${p.version || 1}</small>
            </div>
            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              <button type="button" class="btn-flat btn-coral btn-sm" onclick="window.ecoReviewProject('${p.id}', 'verified', null)">Verify</button>
              <button type="button" class="btn-flat btn-white btn-sm" onclick="window.ecoReviewProject('${p.id}', 'changes_requested', null)">Request Changes</button>
              <button type="button" class="btn-flat btn-white btn-sm" onclick="window.ecoReviewProject('${p.id}', null, 'selected')">Select</button>
              <button type="button" class="btn-flat btn-white btn-sm" onclick="window.ecoReviewProject('${p.id}', null, 'waitlisted')">Waitlist</button>
              <button type="button" class="btn-flat btn-white btn-sm" onclick="window.ecoReviewProject('${p.id}', null, 'not_selected')">Not Selected</button>
            </div>
          </div>
        </div>`).join('')}
      </div>

      <div class="admin-card" style="margin-bottom:16px;">
        <h3 class="admin-card-title">Members &amp; Roles (${members.length})</h3>
        <input id="ecoMemberSearch" class="form-input" placeholder="Filter members by name, email, or college..." style="max-width:320px; margin-bottom:10px;" oninput="window.ecoFilterList('ecoMembersList', this.value)">
        <div id="ecoMembersList">
        ${members.slice(0, 50).map(m => `<div data-filter="${esc((m.full_name || '') + ' ' + m.email + ' ' + (m.college || '')).toLowerCase()}" style="padding:6px 0; border-bottom:1px solid #e2e8f0; display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
          <div><strong>${esc(m.full_name || m.email)}</strong> (${esc(m.email)}) · Role: <strong>${esc(m.role)}</strong> · State: ${esc(m.account_state)}</div>
          <select class="form-input" style="max-width:140px; padding:4px;" onchange="window.ecoChangeRole('${m.id}', this.value)">
            ${['member','captain','reviewer','checkin','admin','superadmin'].map(r => `<option value="${r}" ${m.role===r?'selected':''}>${r}</option>`).join('')}
          </select>
        </div>`).join('')}
        </div>
      </div>

      <div class="admin-card" style="margin-bottom:16px;">
        <h3 class="admin-card-title">Nexcoin Rules (${rules.length}) &amp; Reward Creation</h3>
        <div style="margin:8px 0 12px; display:flex; gap:8px; flex-wrap:wrap;">
          <input id="ecoRewardTitle" class="form-input" placeholder="New Reward Title" style="max-width:200px;">
          <input id="ecoRewardCost" type="number" class="form-input" placeholder="Cost (NX)" style="max-width:110px;">
          <input id="ecoRewardStock" type="number" class="form-input" placeholder="Stock" style="max-width:90px;">
          <button type="button" class="btn-flat btn-coral btn-sm" onclick="window.ecoCreateReward()">Create Reward</button>
        </div>
        ${rules.map(r => `<div style="padding:6px 0; border-bottom:1px solid #e2e8f0; display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
          <div><strong>${esc(r.title)}</strong> (<code>${esc(r.rule_key)}</code>) · ${esc(r.distribution_mode)}</div>
          <div style="display:flex; gap:6px; align-items:center;">
            <input type="number" id="ruleAmt_${esc(r.rule_key)}" value="${r.amount}" class="form-input" style="width:90px; padding:4px;">
            <button type="button" class="btn-flat btn-white btn-sm" onclick="window.ecoSaveRule('${esc(r.rule_key)}', '${esc(r.title)}', '${esc(r.distribution_mode)}')">Save</button>
          </div>
        </div>`).join('')}
      </div>

      <div class="admin-card" style="margin-bottom:16px;">
        <h3 class="admin-card-title">Social Proof Submissions (${proofs.length}) &amp; Redemptions (${redemptions.length})</h3>
        ${proofs.slice(0, 15).map(p => `<div style="padding:6px 0; border-bottom:1px solid #e2e8f0; display:flex; justify-content:space-between; gap:8px; flex-wrap:wrap;">
          <div><strong>${esc(p.full_name || p.email)}</strong> · ${esc(p.platform)} · <a href="${esc(p.post_url)}" target="_blank">Post</a> · Status: <strong>${esc(p.status)}</strong></div>
          ${p.status === 'pending_review' ? `<div>
            <button type="button" class="btn-flat btn-coral btn-sm" onclick="window.ecoReviewProof('${p.id}', 'approved')">Approve</button>
            <button type="button" class="btn-flat btn-white btn-sm" onclick="window.ecoReviewProof('${p.id}', 'rejected')">Reject</button>
          </div>` : ''}
        </div>`).join('')}
        <hr style="margin:12px 0;">
        ${redemptions.slice(0, 15).map(r => `<div style="padding:6px 0; border-bottom:1px solid #e2e8f0; display:flex; justify-content:space-between; gap:8px; flex-wrap:wrap;">
          <div><code>${esc(r.redemption_code)}</code> · ${esc(r.reward_title)} · ${esc(r.email)} · Status: <strong>${esc(r.status)}</strong></div>
          <div style="display:flex; gap:6px;">
            <button type="button" class="btn-flat btn-white btn-sm" onclick="window.ecoUpdateRedemption('${r.id}', 'ready_for_collection')">Ready</button>
            <button type="button" class="btn-flat btn-coral btn-sm" onclick="window.ecoUpdateRedemption('${r.id}', 'fulfilled')">Fulfilled</button>
            <button type="button" class="btn-flat btn-white btn-sm" onclick="window.ecoUpdateRedemption('${r.id}', 'refunded')">Refund</button>
          </div>
        </div>`).join('')}
      </div>

      <div class="admin-card">
        <h3 class="admin-card-title">Recent Audit Logs (${auditLogs.length})</h3>
        <input id="ecoAuditSearch" class="form-input" placeholder="Search audit logs..." style="max-width:280px; margin-bottom:8px;" oninput="window.ecoFilterList('ecoAuditList', this.value)">
        <div id="ecoAuditList">
        ${auditLogs.slice(0, 50).map(l => `<div data-filter="${esc((l.action || '') + ' ' + (l.actor_email || '') + ' ' + (l.target_type || '') + ' ' + (l.target_id || '')).toLowerCase()}" style="padding:4px 0; font-size:12px; border-bottom:1px solid #f1f5f9;"><code>${esc(l.action)}</code> by ${esc(l.actor_email || 'system')} (${esc(l.actor_role)}) on ${esc(l.target_type)}:${esc(l.target_id)}</div>`).join('')}
        </div>
      </div>
    `;
  };

  window.ecoFilterList = function (containerId, query) {
    const q = (query || '').trim().toLowerCase();
    const box = document.getElementById(containerId);
    if (!box) return;
    Array.from(box.children).forEach(el => {
      const hay = el.getAttribute('data-filter') || '';
      el.style.display = (!q || hay.includes(q)) ? '' : 'none';
    });
  };

  window.ecoCreateReward = async function () {
    const title = document.getElementById('ecoRewardTitle').value.trim();
    const cost = parseInt(document.getElementById('ecoRewardCost').value || '0', 10);
    const stock = parseInt(document.getElementById('ecoRewardStock').value || '10', 10);
    const { res, data } = await adminFetch('/api/admin/rewards/save', {
      method: 'POST',
      body: JSON.stringify({ title, cost, stock, is_active: true })
    });
    if (res.ok && data.ok) window.loadEcosystemConsole();
    else alert(data.error || 'Reward creation failed');
  };

  window.ecoCreateEvent = async function () {
    const title = document.getElementById('ecoEvtTitle').value.trim();
    const slug = document.getElementById('ecoEvtSlug').value.trim();
    const status = document.getElementById('ecoEvtStatus').value;
    const fee = parseInt(document.getElementById('ecoEvtFee').value || '0', 10);
    const requires_prototype = Boolean(document.getElementById('ecoEvtReqProto')?.checked);
    const allow_draft_before_confirmation = Boolean(document.getElementById('ecoEvtEarlyDraft')?.checked);
    const { res, data } = await adminFetch('/api/admin/events/save', {
      method: 'POST',
      body: JSON.stringify({ title, slug, status, fee_amount: fee, payment_required: fee > 0, fee_mode: fee > 0 ? 'per_team' : 'free', requires_prototype, allow_draft_before_confirmation })
    });
    if (res.ok && data.ok) window.loadEcosystemConsole();
    else alert(data.error || 'Failed');
  };

  window.ecoVerifyPayment = async function (paymentId, decision) {
    const notes = prompt('Notes (optional):') || '';
    const { res, data } = await adminFetch('/api/admin/payments/verify', { method: 'POST', body: JSON.stringify({ payment_id: paymentId, decision, notes }) });
    if (res.ok && data.ok) window.loadEcosystemConsole();
    else alert(data.error || 'Failed');
  };

  window.ecoReviewProject = async function (projectId, ver, sel) {
    const scoreRaw = sel ? prompt('Evaluation Score (0-100, optional):') : '';
    const score = scoreRaw && !isNaN(parseFloat(scoreRaw)) ? parseFloat(scoreRaw) : null;
    const public_feedback = prompt('Participant-visible feedback (optional):') || '';
    const private_notes = prompt('Private evaluator notes (never shown to participants):') || '';
    const { res, data } = await adminFetch('/api/admin/projects/review', {
      method: 'POST',
      body: JSON.stringify({ project_id: projectId, verification_status: ver, selection_status: sel, score, public_feedback, private_notes })
    });
    if (res.ok && data.ok) window.loadEcosystemConsole();
    else alert(data.error || 'Failed');
  };

  window.ecoChangeRole = async function (memberId, role) {
    const { res, data } = await adminFetch('/api/admin/members/update', { method: 'POST', body: JSON.stringify({ member_id: memberId, role }) });
    if (!res.ok || !data.ok) alert(data.error || 'Role update failed');
    window.loadEcosystemConsole();
  };

  window.ecoSaveRule = async function (ruleKey, title, mode) {
    const amount = parseInt(document.getElementById('ruleAmt_' + ruleKey).value || '0', 10);
    const { res, data } = await adminFetch('/api/admin/nexcoins/rules/save', {
      method: 'POST',
      body: JSON.stringify({ rule_key: ruleKey, title, distribution_mode: mode, amount, is_active: true })
    });
    if (res.ok && data.ok) window.loadEcosystemConsole();
    else alert(data.error || 'Failed');
  };

  window.ecoReviewProof = async function (proofId, decision) {
    const { res, data } = await adminFetch('/api/admin/social-proofs/review', { method: 'POST', body: JSON.stringify({ proof_id: proofId, decision }) });
    if (res.ok && data.ok) window.loadEcosystemConsole();
    else alert(data.error || 'Failed');
  };

  window.ecoUpdateRedemption = async function (redemptionId, status) {
    const pickup_notes = prompt('Pickup / fulfillment notes (optional):') || '';
    const { res, data } = await adminFetch('/api/admin/redemptions/status', { method: 'POST', body: JSON.stringify({ redemption_id: redemptionId, status, pickup_notes }) });
    if (res.ok && data.ok) window.loadEcosystemConsole();
    else alert(data.error || 'Failed');
  };
})();
