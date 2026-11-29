"""
admin_service.py — Unified Backend Administration, Review & Audit Queries
=======================================================================
All functions assume server-side RBAC has already been verified by security_utils.
"""

from typing import Optional
import db_migrator
import security_utils

ALLOWED_ROLES = {'member', 'captain', 'reviewer', 'checkin', 'admin', 'superadmin'}
ALLOWED_STATES = {'unverified', 'active', 'suspended', 'disabled'}


def get_overview_stats() -> dict:
    try:
        conn = db_migrator.get_conn()
        with conn.cursor() as cur:
            cur.execute("SELECT COUNT(*) AS cnt FROM public.members")
            members = cur.fetchone()['cnt']
            cur.execute("SELECT COUNT(*) AS cnt FROM public.events")
            events = cur.fetchone()['cnt']
            cur.execute("SELECT COUNT(*) AS cnt FROM public.teams")
            teams = cur.fetchone()['cnt']
            cur.execute("SELECT COUNT(*) AS cnt FROM public.event_registrations WHERE status = 'confirmed'")
            confirmed_regs = cur.fetchone()['cnt']
            cur.execute("SELECT COUNT(*) AS cnt FROM public.project_submissions WHERE submission_status = 'submitted'")
            submitted_projects = cur.fetchone()['cnt']
            cur.execute("SELECT COUNT(*) AS cnt FROM public.payments WHERE status = 'pending'")
            pending_payments = cur.fetchone()['cnt']
            cur.execute("SELECT COUNT(*) AS cnt FROM public.social_proof_submissions WHERE status = 'pending_review'")
            pending_proofs = cur.fetchone()['cnt']
            cur.execute("SELECT COUNT(*) AS cnt FROM public.reward_redemptions WHERE status IN ('pending','approved','ready_for_collection')")
            open_redemptions = cur.fetchone()['cnt']
        conn.close()
        return {
            'ok': True,
            'stats': {
                'members': members, 'events': events, 'teams': teams,
                'confirmed_registrations': confirmed_regs, 'submitted_projects': submitted_projects,
                'pending_payments': pending_payments, 'pending_social_proofs': pending_proofs,
                'open_redemptions': open_redemptions,
            },
        }
    except Exception as e:
        return {'ok': False, 'error': str(e)}


def list_members(search: str = '') -> dict:
    q = f"%{(search or '').strip().lower()}%"
    try:
        conn = db_migrator.get_conn()
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, email, full_name, phone, college, university, department, academic_year,
                       auth_provider, account_state, email_verified, role, nexcoin_balance, pending_nexcoin_balance, created_at
                FROM public.members
                WHERE LOWER(email) LIKE %s OR LOWER(full_name) LIKE %s OR LOWER(college) LIKE %s
                ORDER BY created_at DESC LIMIT 200
                """,
                (q, q, q),
            )
            rows = [security_utils.json_safe(dict(r)) for r in cur.fetchall()]
        conn.close()
        return {'ok': True, 'members': rows}
    except Exception as e:
        return {'ok': False, 'error': str(e)}


def update_member_access(actor: dict, target_member_id: str, data: dict, ip: str = '') -> dict:
    role = data.get('role')
    state = data.get('account_state')
    if role and role not in ALLOWED_ROLES:
        return {'ok': False, 'error': 'Invalid role'}
    if state and state not in ALLOWED_STATES:
        return {'ok': False, 'error': 'Invalid account_state'}
    if role == 'superadmin' and actor.get('role') != 'superadmin':
        return {'ok': False, 'error': 'Only superadmin can assign superadmin role'}
    try:
        conn = db_migrator.get_conn()
        with conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE public.members
                    SET role = COALESCE(%s, role),
                        account_state = COALESCE(%s, account_state),
                        updated_at = NOW()
                    WHERE id = %s
                    RETURNING id, email, role, account_state
                    """,
                    (role, state, target_member_id),
                )
                row = cur.fetchone()
                if not row:
                    return {'ok': False, 'error': 'Member not found'}
                if state in ('suspended', 'disabled'):
                    cur.execute("DELETE FROM public.member_sessions WHERE member_id = %s", (target_member_id,))
                security_utils.record_audit_log(
                    cur, str(actor['id']), actor.get('role', ''), 'member.access_update', 'member', target_member_id,
                    {'role': role, 'account_state': state}, ip,
                )
        conn.close()
        return {'ok': True, 'member': security_utils.json_safe(dict(row))}
    except Exception as e:
        return {'ok': False, 'error': str(e)}


def list_registrations(event_uuid: Optional[str] = None) -> dict:
    try:
        conn = db_migrator.get_conn()
        with conn.cursor() as cur:
            sql = """
                SELECT r.*, e.title AS event_title, t.team_name, t.team_code,
                       m.full_name AS registrant_name, m.email AS registrant_email,
                       p.id AS payment_id, p.amount AS payment_amount, p.utr_number, p.receipt_file_id, p.status AS payment_record_status
                FROM public.event_registrations r
                JOIN public.events e ON e.id = r.event_uuid
                LEFT JOIN public.teams t ON t.id = r.team_id
                LEFT JOIN public.members m ON m.id = r.member_id
                LEFT JOIN public.payments p ON p.registration_id = r.id
            """
            params = ()
            if event_uuid:
                sql += " WHERE r.event_uuid = %s"
                params = (event_uuid,)
            sql += " ORDER BY r.created_at DESC LIMIT 300"
            cur.execute(sql, params)
            rows = []
            for r in cur.fetchall():
                item = security_utils.json_safe(dict(r))
                if item.get('receipt_file_id'):
                    tok = security_utils.sign_file_token(str(item['receipt_file_id']), ttl_seconds=600)
                    item['receipt_signed_url'] = f"/api/files/download?token={tok}"
                rows.append(item)
        conn.close()
        return {'ok': True, 'registrations': rows}
    except Exception as e:
        return {'ok': False, 'error': str(e)}


def list_projects_for_review(event_uuid: Optional[str] = None) -> dict:
    try:
        conn = db_migrator.get_conn()
        with conn.cursor() as cur:
            sql = """
                SELECT p.*, t.team_name, t.team_code, e.title AS event_title
                FROM public.project_submissions p
                JOIN public.teams t ON t.id = p.team_id
                LEFT JOIN public.events e ON e.id = p.event_uuid
            """
            params = ()
            if event_uuid:
                sql += " WHERE p.event_uuid = %s"
                params = (event_uuid,)
            sql += " ORDER BY p.updated_at DESC LIMIT 300"
            cur.execute(sql, params)
            rows = []
            for r in cur.fetchall():
                item = security_utils.json_safe(dict(r))
                cur.execute(
                    """
                    SELECT pr.*, m.full_name AS reviewer_name
                    FROM public.project_reviews pr
                    JOIN public.members m ON m.id = pr.reviewer_id
                    WHERE pr.project_id = %s
                    ORDER BY pr.created_at DESC
                    """,
                    (r['id'],),
                )
                item['reviews'] = [security_utils.json_safe(dict(rv)) for rv in cur.fetchall()]
                rows.append(item)
        conn.close()
        return {'ok': True, 'projects': rows}
    except Exception as e:
        return {'ok': False, 'error': str(e)}


def list_social_proofs() -> dict:
    try:
        conn = db_migrator.get_conn()
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT sp.*, m.full_name, m.email
                FROM public.social_proof_submissions sp
                JOIN public.members m ON m.id = sp.member_id
                ORDER BY (sp.status = 'pending_review') DESC, sp.created_at DESC LIMIT 200
                """
            )
            rows = []
            for r in cur.fetchall():
                item = security_utils.json_safe(dict(r))
                if item.get('screenshot_file_id'):
                    tok = security_utils.sign_file_token(str(item['screenshot_file_id']), ttl_seconds=600)
                    item['screenshot_signed_url'] = f"/api/files/download?token={tok}"
                rows.append(item)
        conn.close()
        return {'ok': True, 'proofs': rows}
    except Exception as e:
        return {'ok': False, 'error': str(e)}


def list_redemptions() -> dict:
    try:
        conn = db_migrator.get_conn()
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT rr.*, rw.title AS reward_title, m.full_name, m.email
                FROM public.reward_redemptions rr
                JOIN public.rewards rw ON rw.id = rr.reward_id
                JOIN public.members m ON m.id = rr.member_id
                ORDER BY rr.created_at DESC LIMIT 200
                """
            )
            rows = [security_utils.json_safe(dict(r)) for r in cur.fetchall()]
        conn.close()
        return {'ok': True, 'redemptions': rows}
    except Exception as e:
        return {'ok': False, 'error': str(e)}


def list_audit_logs(limit: int = 120) -> dict:
    try:
        conn = db_migrator.get_conn()
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT al.*, m.email AS actor_email, m.full_name AS actor_name
                FROM public.audit_logs al
                LEFT JOIN public.members m ON m.id = al.actor_id
                ORDER BY al.created_at DESC LIMIT %s
                """,
                (limit,),
            )
            rows = [security_utils.json_safe(dict(r)) for r in cur.fetchall()]
        conn.close()
        return {'ok': True, 'logs': rows}
    except Exception as e:
        return {'ok': False, 'error': str(e)}
