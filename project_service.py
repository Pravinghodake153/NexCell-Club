"""
project_service.py — Shared Canonical Project Workspace, Autosave, Versions & Evaluation
======================================================================================
- One canonical project workspace per (team_id, event_uuid).
- Optimistic concurrency control (draft_version) prevents silent overwrites.
- Immutable project_versions snapshots preserved on every submission/resubmission.
- Separate Verification & Selection workflows + private evaluator notes vs public feedback.
"""

import json
from typing import Optional

import db_migrator
import event_service
import file_service
import nexcoin_service
import notification_service
import security_utils

VERIFICATION_STATES = {'pending', 'under_review', 'changes_requested', 'verified', 'rejected'}
SELECTION_STATES = {'not_evaluated', 'under_evaluation', 'selected', 'not_selected', 'waitlisted', 'in_review'}


def _get_authorized_team_and_reg(cur, member_id: str, event_uuid: str, allow_draft_before_confirmation: bool = False) -> tuple[Optional[dict], Optional[dict]]:
    cur.execute(
        """
        SELECT t.* FROM public.teams t
        JOIN public.team_members tm ON tm.team_id = t.id
        WHERE t.event_uuid = %s AND tm.member_id = %s AND tm.status = 'active'
        LIMIT 1
        """,
        (event_uuid, member_id),
    )
    team = cur.fetchone()
    if not team:
        return None, None
    if allow_draft_before_confirmation:
        cur.execute(
            """
            SELECT * FROM public.event_registrations
            WHERE event_uuid = %s AND team_id = %s AND status NOT IN ('cancelled','rejected')
            ORDER BY (status = 'confirmed') DESC, created_at DESC LIMIT 1
            """,
            (event_uuid, team['id']),
        )
    else:
        cur.execute(
            """
            SELECT * FROM public.event_registrations
            WHERE event_uuid = %s AND team_id = %s
              AND status = 'confirmed'
              AND payment_status IN ('not_required', 'successful')
            ORDER BY created_at DESC LIMIT 1
            """,
            (event_uuid, team['id']),
        )
    reg = cur.fetchone()
    return dict(team), (dict(reg) if reg else None)


def get_workspace(member_id: str, event_key: Optional[str] = None) -> dict:
    event = event_service.get_event(event_key) if event_key else event_service.get_default_event()
    if not event:
        return {'ok': True, 'submission_open': False, 'reason': 'No active event found', 'project': None}

    event_uuid = str(event['id'])
    allow_draft_early = bool(event.get('allow_draft_before_confirmation', False))
    try:
        conn = db_migrator.get_conn()
        with conn.cursor() as cur:
            team, reg = _get_authorized_team_and_reg(cur, member_id, event_uuid, allow_draft_before_confirmation=allow_draft_early)
            if not team or not reg:
                conn.close()
                return {
                    'ok': True,
                    'submission_open': False,
                    'reason': 'A confirmed event registration (and verified payment, if applicable) is required to open the Project Workspace.',
                    'event': event,
                    'team': security_utils.json_safe(team) if team else None,
                    'registration': None,
                    'project': None,
                }

            cur.execute(
                """
                SELECT p.*, m.full_name AS last_edited_by_name
                FROM public.project_submissions p
                LEFT JOIN public.members m ON m.id = p.last_edited_by
                WHERE p.team_id = %s AND p.event_uuid = %s
                LIMIT 1
                """,
                (team['id'], event_uuid),
            )
            proj = cur.fetchone()
            versions = []
            history = []
            public_reviews = []
            if proj:
                cur.execute(
                    """
                    SELECT pv.id, pv.version_number, pv.submitted_by, m.full_name AS submitted_by_name, pv.file_ids, pv.created_at
                    FROM public.project_versions pv
                    LEFT JOIN public.members m ON m.id = pv.submitted_by
                    WHERE pv.project_id = %s
                    ORDER BY pv.version_number DESC
                    """,
                    (proj['id'],),
                )
                versions = [security_utils.json_safe(dict(v)) for v in cur.fetchall()]

                cur.execute(
                    """
                    SELECT sh.field_name, sh.old_value, sh.new_value, sh.reason, sh.created_at
                    FROM public.status_history sh
                    WHERE sh.entity_type IN ('project_verification', 'project_selection') AND sh.entity_id = %s
                    ORDER BY sh.created_at DESC
                    """,
                    (str(proj['id']),),
                )
                history = [security_utils.json_safe(dict(h)) for h in cur.fetchall()]

                # NEVER return private_notes to participants!
                cur.execute(
                    """
                    SELECT pr.score, pr.recommendation, pr.public_feedback, pr.created_at
                    FROM public.project_reviews pr
                    WHERE pr.project_id = %s AND pr.public_feedback <> ''
                    ORDER BY pr.created_at DESC
                    """,
                    (proj['id'],),
                )
                public_reviews = [security_utils.json_safe(dict(r)) for r in cur.fetchall()]

        conn.close()
        sub_open, sub_reason = event_service.is_submission_open(event)
        return {
            'ok': True,
            'submission_open': sub_open,
            'reason': sub_reason,
            'event': event,
            'team': security_utils.json_safe(team),
            'registration': security_utils.json_safe(reg),
            'project': security_utils.json_safe(dict(proj)) if proj else None,
            'versions': versions,
            'history': history,
            'public_reviews': public_reviews,
        }
    except Exception as e:
        return {'ok': False, 'error': str(e)}


def _extract_fields(data: dict) -> dict:
    return {
        'title': str(data.get('title', '')).strip()[:160],
        'domain': str(data.get('domain', 'Tech / Innovation')).strip()[:80],
        'short_summary': str(data.get('short_summary', '')).strip()[:500],
        'problem_statement': str(data.get('problem_statement', '')).strip()[:2500],
        'solution_description': str(data.get('solution_description', '')).strip()[:3500],
        'target_audience': str(data.get('target_audience', '')).strip()[:600],
        'innovation': str(data.get('innovation', '')).strip()[:1200],
        'market_opportunity': str(data.get('market_opportunity', '')).strip()[:1200],
        'expected_impact': str(data.get('expected_impact', '')).strip()[:1200],
        'tech_stack': str(data.get('tech_stack', '')).strip()[:400],
        'repo_url': str(data.get('repo_url', '')).strip()[:250],
        'demo_url': str(data.get('demo_url', '')).strip()[:250],
        'prototype_url': str(data.get('prototype_url', '')).strip()[:250],
        'pitch_video_url': str(data.get('pitch_video_url', '')).strip()[:250],
        'figma_url': str(data.get('figma_url', '')).strip()[:250],
        'pitch_deck_url': str(data.get('pitch_deck_url', '')).strip()[:250],
    }


def save_draft_or_submit(member_id: str, data: dict, submit: bool = False) -> dict:
    event_key = str(data.get('event_uuid') or data.get('event_id') or '').strip()
    event = event_service.get_event(event_key) if event_key else event_service.get_default_event()
    if not event:
        return {'ok': False, 'error': 'Event not found'}

    sub_open, sub_reason = event_service.is_submission_open(event)
    if not sub_open:
        return {'ok': False, 'error': sub_reason}

    fields = _extract_fields(data)
    if submit:
        if not fields['title']:
            return {'ok': False, 'error': 'Project title is required before submitting'}
        if event.get('requires_project_submission'):
            if not fields['problem_statement'] or not fields['solution_description']:
                return {'ok': False, 'error': 'Problem statement and solution description are required for submission'}
        if event.get('requires_prototype'):
            if not any(fields[k] for k in ('prototype_url', 'demo_url', 'repo_url', 'figma_url')):
                return {'ok': False, 'error': 'This event requires a prototype, demo, repository, or Figma URL'}
    if not fields['title']:
        fields['title'] = 'Untitled Draft'

    for url_key in ('repo_url', 'demo_url', 'prototype_url', 'pitch_video_url', 'figma_url', 'pitch_deck_url'):
        if not security_utils.is_safe_http_url(fields[url_key]):
            return {'ok': False, 'error': f'Invalid URL in {url_key} (must start with http:// or https://)'}

    expected_version = data.get('expected_version')
    file_ids = data.get('file_ids') if isinstance(data.get('file_ids'), list) else []
    event_uuid = str(event['id'])
    allow_draft_early = bool(event.get('allow_draft_before_confirmation', False)) and not submit

    try:
        conn = db_migrator.get_conn()
        with conn:
            with conn.cursor() as cur:
                team, reg = _get_authorized_team_and_reg(cur, member_id, event_uuid, allow_draft_before_confirmation=allow_draft_early)
                if not team or not reg:
                    return {'ok': False, 'error': 'A confirmed event registration (with verified payment) is required before submitting a project'}
                for fid in file_ids:
                    ok_f, err_f = file_service.verify_file_ownership(cur, str(fid), member_id, team_id=str(team['id']))
                    if not ok_f:
                        return {'ok': False, 'error': err_f}

                cur.execute(
                    """
                    SELECT p.*, m.full_name AS last_edited_by_name
                    FROM public.project_submissions p
                    LEFT JOIN public.members m ON m.id = p.last_edited_by
                    WHERE p.team_id = %s AND p.event_uuid = %s
                    FOR UPDATE OF p
                    """,
                    (team['id'], event_uuid),
                )
                proj = cur.fetchone()

                if proj:
                    if proj['is_locked']:
                        return {'ok': False, 'error': 'Project submission is locked by administrators'}
                    if proj['submission_status'] == 'submitted' and proj['verification_status'] == 'verified' and submit:
                        return {'ok': False, 'error': 'Verified submissions cannot be overwritten unless unlocked'}
                    if expected_version is not None and int(expected_version) != int(proj['draft_version'] or 1):
                        return {
                            'ok': False,
                            'conflict': True,
                            'current_version': int(proj['draft_version'] or 1),
                            'last_edited_by_name': proj.get('last_edited_by_name') or 'a teammate',
                            'error': f"Another teammate ({proj.get('last_edited_by_name') or 'teammate'}) saved newer changes. Refresh before saving.",
                        }

                    new_draft_ver = int(proj['draft_version'] or 1) + 1
                    new_sub_status = 'submitted' if submit else proj['submission_status']
                    new_ver_status = 'pending' if (submit and proj['verification_status'] in ('changes_requested', 'pending')) else proj['verification_status']
                    new_sel_status = 'under_evaluation' if (submit and proj.get('selection_status') in ('not_evaluated', 'in_review', None, '')) else proj['selection_status']

                    cur.execute(
                        """
                        UPDATE public.project_submissions
                        SET title=%s, domain=%s, short_summary=%s, problem_statement=%s, solution_description=%s,
                            target_audience=%s, innovation=%s, market_opportunity=%s, expected_impact=%s,
                            tech_stack=%s, repo_url=%s, demo_url=%s, prototype_url=%s, pitch_video_url=%s,
                            figma_url=%s, pitch_deck_url=%s,
                            submission_status=%s, verification_status=%s, selection_status=%s, draft_version=%s,
                            last_edited_by=%s, last_edited_at=NOW(),
                            submitted_by=CASE WHEN %s THEN %s ELSE submitted_by END,
                            submitted_at=CASE WHEN %s THEN NOW() ELSE submitted_at END,
                            updated_at=NOW()
                        WHERE id=%s
                        RETURNING *
                        """,
                        (
                            fields['title'], fields['domain'], fields['short_summary'], fields['problem_statement'],
                            fields['solution_description'], fields['target_audience'], fields['innovation'],
                            fields['market_opportunity'], fields['expected_impact'], fields['tech_stack'],
                            fields['repo_url'], fields['demo_url'], fields['prototype_url'], fields['pitch_video_url'],
                            fields['figma_url'], fields['pitch_deck_url'],
                            new_sub_status, new_ver_status, new_sel_status, new_draft_ver,
                            member_id, submit, member_id, submit, proj['id'],
                        ),
                    )
                    proj = cur.fetchone()
                else:
                    cur.execute(
                        """
                        INSERT INTO public.project_submissions (
                            team_id, event_uuid, event_id, registration_id,
                            title, domain, short_summary, problem_statement, solution_description,
                            target_audience, innovation, market_opportunity, expected_impact,
                            tech_stack, repo_url, demo_url, prototype_url, pitch_video_url,
                            figma_url, pitch_deck_url,
                            submission_status, verification_status, selection_status,
                            draft_version, last_edited_by, last_edited_at, submitted_by
                        ) VALUES (
                            %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
                            %s, 'pending', %s, 1, %s, NOW(), %s
                        )
                        RETURNING *
                        """,
                        (
                            team['id'], event_uuid, event['slug'], reg['id'],
                            fields['title'], fields['domain'], fields['short_summary'], fields['problem_statement'],
                            fields['solution_description'], fields['target_audience'], fields['innovation'],
                            fields['market_opportunity'], fields['expected_impact'], fields['tech_stack'],
                            fields['repo_url'], fields['demo_url'], fields['prototype_url'], fields['pitch_video_url'],
                            fields['figma_url'], fields['pitch_deck_url'],
                            'submitted' if submit else 'draft',
                            'under_evaluation' if submit else 'not_evaluated',
                            member_id, member_id if submit else None,
                        ),
                    )
                    proj = cur.fetchone()

                project_id = str(proj['id'])
                awarded_coins = 0
                version_number = None

                if submit:
                    cur.execute("SELECT COALESCE(MAX(version_number), 0) + 1 AS next_v FROM public.project_versions WHERE project_id = %s", (project_id,))
                    version_number = int(cur.fetchone()['next_v'])
                    cur.execute(
                        """
                        INSERT INTO public.project_versions (project_id, version_number, submitted_by, snapshot, file_ids)
                        VALUES (%s, %s, %s, %s::jsonb, %s::jsonb)
                        """,
                        (project_id, version_number, member_id, json.dumps(fields), json.dumps(file_ids)),
                    )
                    cur.execute("UPDATE public.project_submissions SET version = %s WHERE id = %s", (version_number, project_id))

                    cur.execute(
                        "INSERT INTO public.status_history (entity_type, entity_id, field_name, old_value, new_value, reason, changed_by) VALUES ('project_verification', %s, 'verification_status', '', 'pending', %s, %s)",
                        (project_id, f'Submitted version v{version_number}', member_id),
                    )

                    cur.execute("SELECT member_id FROM public.team_members WHERE team_id = %s AND status = 'active'", (team['id'],))
                    member_ids = [str(r['member_id']) for r in cur.fetchall()]
                    awarded_coins = nexcoin_service.award_by_rule(
                        cur, 'project_submission', member_ids,
                        reference_id=project_id, description=f"Submitted project '{fields['title']}'",
                        idempotency_prefix=f"proj_sub:{project_id}", event_uuid=event_uuid,
                    )
                    notification_service.notify_team(
                        cur, str(team['id']),
                        f"Project Submitted (v{version_number}): {fields['title']}",
                        f"Submission is now Pending Verification for {event['title']}.",
                        notif_type='project', link_url='/dashboard/submissions', event_uuid=event_uuid,
                    )

        conn.close()
        return {
            'ok': True,
            'project': security_utils.json_safe(dict(proj)),
            'draft_version': int(proj['draft_version']),
            'version_number': version_number,
            'awarded_coins': awarded_coins,
        }
    except Exception as e:
        return {'ok': False, 'error': str(e)}


def review_project(actor: dict, project_id: str, data: dict, ip: str = '') -> dict:
    ver_st = data.get('verification_status')
    sel_st = data.get('selection_status')
    if ver_st and ver_st not in VERIFICATION_STATES:
        return {'ok': False, 'error': f'Invalid verification_status: {ver_st}'}
    if sel_st and sel_st not in SELECTION_STATES:
        return {'ok': False, 'error': f'Invalid selection_status: {sel_st}'}

    pub_fb = str(data.get('public_feedback', '')).strip()[:2000]
    priv_notes = str(data.get('private_notes', '')).strip()[:2000]
    score = data.get('score')
    is_locked = data.get('is_locked')

    try:
        conn = db_migrator.get_conn()
        with conn:
            with conn.cursor() as cur:
                cur.execute("SELECT * FROM public.project_submissions WHERE id = %s FOR UPDATE", (project_id,))
                proj = cur.fetchone()
                if not proj:
                    return {'ok': False, 'error': 'Project submission not found'}

                new_ver = ver_st or proj['verification_status']
                new_sel = sel_st or proj['selection_status']
                lock_val = bool(is_locked) if is_locked is not None else proj['is_locked']

                cur.execute(
                    """
                    UPDATE public.project_submissions
                    SET verification_status = %s,
                        selection_status = %s,
                        admin_feedback = COALESCE(NULLIF(%s, ''), admin_feedback),
                        evaluation_score = COALESCE(%s, evaluation_score),
                        is_locked = %s,
                        updated_at = NOW()
                    WHERE id = %s
                    RETURNING *
                    """,
                    (new_ver, new_sel, pub_fb, score, lock_val, project_id),
                )
                updated = cur.fetchone()

                cur.execute(
                    """
                    INSERT INTO public.project_reviews (project_id, reviewer_id, score, recommendation, public_feedback, private_notes)
                    VALUES (%s, %s, %s, %s, %s, %s)
                    """,
                    (project_id, str(actor['id']), score, f"{new_ver}/{new_sel}", pub_fb, priv_notes),
                )

                if ver_st and ver_st != proj['verification_status']:
                    cur.execute(
                        "INSERT INTO public.status_history (entity_type, entity_id, field_name, old_value, new_value, reason, changed_by) VALUES ('project_verification', %s, 'verification_status', %s, %s, %s, %s)",
                        (project_id, proj['verification_status'], new_ver, pub_fb[:250], str(actor['id'])),
                    )
                    if new_ver == 'verified':
                        cur.execute("SELECT member_id FROM public.team_members WHERE team_id = %s AND status = 'active'", (proj['team_id'],))
                        mids = [str(r['member_id']) for r in cur.fetchall()]
                        nexcoin_service.award_by_rule(
                            cur, 'prototype_completion', mids,
                            reference_id=project_id, description=f"Project '{proj['title']}' verified",
                            idempotency_prefix=f"proj_verified:{project_id}",
                            event_uuid=str(proj['event_uuid']) if proj.get('event_uuid') else None,
                        )
                    notification_service.notify_team(
                        cur, str(proj['team_id']),
                        f"Verification Update: {new_ver.replace('_', ' ').title()}",
                        f"Project '{proj['title']}': {pub_fb or 'Status updated.'}",
                        notif_type='verification', link_url='/dashboard/submissions',
                        event_uuid=str(proj['event_uuid']) if proj.get('event_uuid') else None,
                    )

                if sel_st and sel_st != proj['selection_status']:
                    cur.execute(
                        "INSERT INTO public.status_history (entity_type, entity_id, field_name, old_value, new_value, reason, changed_by) VALUES ('project_selection', %s, 'selection_status', %s, %s, %s, %s)",
                        (project_id, proj['selection_status'], new_sel, pub_fb[:250], str(actor['id'])),
                    )
                    notification_service.notify_team(
                        cur, str(proj['team_id']),
                        f"Selection Result: {new_sel.replace('_', ' ').title()}",
                        f"Project '{proj['title']}' evaluation status is now {new_sel.replace('_', ' ').title()}.",
                        notif_type='evaluation', link_url='/dashboard/submissions',
                        event_uuid=str(proj['event_uuid']) if proj.get('event_uuid') else None,
                    )

                security_utils.record_audit_log(
                    cur, str(actor['id']), actor.get('role', ''), 'project.review', 'project', project_id,
                    {'verification_status': new_ver, 'selection_status': new_sel, 'score': score}, ip,
                )
        conn.close()
        return {'ok': True, 'project': security_utils.json_safe(dict(updated))}
    except Exception as e:
        return {'ok': False, 'error': str(e)}
