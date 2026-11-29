"""
team_service.py — Event-Scoped Team & Cryptographic Invitation Management
=========================================================================
- One member can belong to different teams across different events.
- At most ONE active team per member per event (enforced in DB + transactions).
- Invitations use SHA-256 hashed tokens, expiry, max uses, and status tracking.
"""

import hashlib
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional

import db_migrator
import event_service
import notification_service
import security_utils


def _hash_token(raw: str) -> str:
    return hashlib.sha256(raw.encode('utf-8')).hexdigest()


def _hydrate_team(cur, team_row: dict, viewer_member_id: Optional[str] = None) -> dict:
    team = dict(team_row)
    cur.execute(
        """
        SELECT m.id, m.full_name, m.email, m.college, m.department,
               m.academic_year, m.avatar_url, tm.role, tm.joined_at
        FROM public.team_members tm
        JOIN public.members m ON m.id = tm.member_id
        WHERE tm.team_id = %s AND tm.status = 'active'
        ORDER BY (tm.role = 'captain') DESC, tm.joined_at ASC
        """,
        (team['id'],),
    )
    members = [security_utils.json_safe(dict(r)) for r in cur.fetchall()]
    team['members'] = members
    team['member_count'] = len(members)
    team['is_captain'] = bool(viewer_member_id and str(team['captain_id']) == str(viewer_member_id))

    cur.execute(
        """
        SELECT id, invite_code, invited_email, expires_at, max_uses, current_uses, status, created_at
        FROM public.team_invitations
        WHERE team_id = %s
        ORDER BY created_at DESC LIMIT 20
        """,
        (team['id'],),
    )
    team['invitations'] = [security_utils.json_safe(dict(r)) for r in cur.fetchall()]
    team['pending_invite_count'] = sum(1 for inv in team['invitations'] if inv['status'] == 'pending')
    return security_utils.json_safe(team)


def list_member_teams(member_id: str) -> dict:
    try:
        conn = db_migrator.get_conn()
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT t.*, e.title AS event_title, e.slug AS event_slug, e.status AS event_status,
                       e.min_team_size, e.max_team_size, tm.role AS user_role
                FROM public.team_members tm
                JOIN public.teams t ON t.id = tm.team_id
                LEFT JOIN public.events e ON e.id = t.event_uuid
                WHERE tm.member_id = %s AND tm.status = 'active'
                ORDER BY t.created_at DESC
                """,
                (member_id,),
            )
            rows = cur.fetchall()
            teams = [_hydrate_team(cur, r, member_id) for r in rows]
        conn.close()
        return {'ok': True, 'teams': teams}
    except Exception as e:
        return {'ok': False, 'error': str(e)}


def get_team_for_event(member_id: str, event_uuid: str) -> Optional[dict]:
    try:
        conn = db_migrator.get_conn()
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT t.*, e.title AS event_title, e.slug AS event_slug, e.status AS event_status,
                       e.min_team_size, e.max_team_size, tm.role AS user_role
                FROM public.team_members tm
                JOIN public.teams t ON t.id = tm.team_id
                LEFT JOIN public.events e ON e.id = t.event_uuid
                WHERE tm.member_id = %s AND tm.event_uuid = %s AND tm.status = 'active'
                LIMIT 1
                """,
                (member_id, event_uuid),
            )
            row = cur.fetchone()
            team = _hydrate_team(cur, row, member_id) if row else None
        conn.close()
        return team
    except Exception:
        return None


def get_team_by_id(team_id: str, viewer_member_id: Optional[str] = None, is_staff: bool = False) -> Optional[dict]:
    try:
        conn = db_migrator.get_conn()
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT t.*, e.title AS event_title, e.slug AS event_slug, e.status AS event_status,
                       e.min_team_size, e.max_team_size
                FROM public.teams t
                LEFT JOIN public.events e ON e.id = t.event_uuid
                WHERE t.id = %s
                """,
                (team_id,),
            )
            row = cur.fetchone()
            if not row:
                conn.close()
                return None
            if not is_staff and viewer_member_id:
                cur.execute(
                    "SELECT 1 FROM public.team_members WHERE team_id = %s AND member_id = %s AND status = 'active'",
                    (team_id, viewer_member_id),
                )
                if not cur.fetchone():
                    conn.close()
                    return None
            team = _hydrate_team(cur, row, viewer_member_id)
        conn.close()
        return team
    except Exception:
        return None


def create_team(member_id: str, data: dict) -> dict:
    event_key = str(data.get('event_uuid') or data.get('event_id') or '').strip()
    event = event_service.get_event(event_key) if event_key else event_service.get_default_event()
    if not event:
        return {'ok': False, 'error': 'Select a valid event to create a team'}
    if event.get('participation_type') == 'individual':
        return {'ok': False, 'error': 'This event only supports individual participation'}

    open_ok, open_err = event_service.is_registration_open(event)
    if not open_ok and event.get('status') not in ('upcoming', 'in_progress'):
        return {'ok': False, 'error': open_err}

    team_name = str(data.get('team_name', '')).strip()[:60]
    if len(team_name) < 2:
        return {'ok': False, 'error': 'Team name must be at least 2 characters'}
    description = str(data.get('description', '')).strip()[:300]
    domain = str(data.get('project_domain') or data.get('domain') or 'Tech / Innovation').strip()[:60]
    logo_url = str(data.get('logo_url', '')).strip()[:300]
    if not security_utils.is_safe_http_url(logo_url):
        return {'ok': False, 'error': 'Invalid logo URL'}

    event_uuid = str(event['id'])
    max_size = int(event.get('max_team_size') or 4)
    team_code = f"NX-{secrets.token_hex(3).upper()}"
    legacy_invite_code = f"INV-{secrets.token_hex(4).upper()}"

    try:
        conn = db_migrator.get_conn()
        with conn:
            with conn.cursor() as cur:
                cur.execute("SELECT email_verified FROM public.members WHERE id = %s", (member_id,))
                m = cur.fetchone()
                if not m or not m['email_verified']:
                    return {'ok': False, 'error': 'Please verify your email address before creating a team'}

                cur.execute(
                    """
                    SELECT t.team_name FROM public.team_members tm
                    JOIN public.teams t ON t.id = tm.team_id
                    WHERE tm.member_id = %s AND tm.event_uuid = %s AND tm.status = 'active'
                    """,
                    (member_id, event_uuid),
                )
                existing = cur.fetchone()
                if existing:
                    return {'ok': False, 'error': f'You are already in team "{existing["team_name"]}" for this event'}

                cur.execute(
                    """
                    INSERT INTO public.teams
                        (team_name, team_code, invite_code, captain_id, event_id, event_uuid,
                         description, project_domain, max_size, logo_url)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    RETURNING id
                    """,
                    (team_name, team_code, legacy_invite_code, member_id, event['slug'], event_uuid, description, domain, max_size, logo_url),
                )
                team_id = str(cur.fetchone()['id'])

                cur.execute(
                    """
                    INSERT INTO public.team_members (team_id, member_id, event_uuid, role, status)
                    VALUES (%s, %s, %s, 'captain', 'active')
                    """,
                    (team_id, member_id, event_uuid),
                )

                # Create initial cryptographic invitation
                raw_token = secrets.token_urlsafe(24)
                cur.execute(
                    """
                    INSERT INTO public.team_invitations
                        (token_hash, invite_code, event_uuid, team_id, created_by, expires_at, max_uses, status)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, 'pending')
                    """,
                    (_hash_token(raw_token), legacy_invite_code, event_uuid, team_id, member_id,
                     datetime.now(tz=timezone.utc) + timedelta(days=7), max(1, max_size - 1)),
                )

                notification_service.notify_member(
                    cur, member_id,
                    f"Team '{team_name}' Created",
                    f"Event: {event['title']}. Invite code: {legacy_invite_code}. Complete event registration next.",
                    notif_type='team', link_url='/dashboard/team', event_uuid=event_uuid,
                )
        conn.close()
        return {
            'ok': True,
            'team_id': team_id,
            'team_code': team_code,
            'invite_code': legacy_invite_code,
            'invite_token': raw_token,
            'invite_url': f"/invite?token={raw_token}",
        }
    except Exception as e:
        return {'ok': False, 'error': str(e)}


def create_invitation(member_id: str, team_id: str, data: dict) -> dict:
    try:
        max_uses = max(1, min(20, int(data.get('max_uses', 4) or 4)))
        hours = max(1, min(336, int(data.get('expires_in_hours', 72) or 72)))
        invited_email = str(data.get('invited_email', '')).strip().lower()[:254]
        raw_token = secrets.token_urlsafe(24)
        invite_code = f"INV-{secrets.token_hex(4).upper()}"
        expires_at = datetime.now(tz=timezone.utc) + timedelta(hours=hours)

        conn = db_migrator.get_conn()
        with conn:
            with conn.cursor() as cur:
                cur.execute("SELECT * FROM public.teams WHERE id = %s FOR UPDATE", (team_id,))
                team = cur.fetchone()
                if not team:
                    return {'ok': False, 'error': 'Team not found'}
                if str(team['captain_id']) != str(member_id):
                    return {'ok': False, 'error': 'Only the team captain can create invitations'}
                if team['is_locked']:
                    return {'ok': False, 'error': 'Team is locked; invitations cannot be created'}

                cur.execute(
                    """
                    INSERT INTO public.team_invitations
                        (token_hash, invite_code, event_uuid, team_id, created_by, invited_email, expires_at, max_uses, status)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 'pending')
                    RETURNING id, invite_code, invited_email, expires_at, max_uses, current_uses, status
                    """,
                    (_hash_token(raw_token), invite_code, team['event_uuid'], team_id, member_id, invited_email, expires_at, max_uses),
                )
                inv = security_utils.json_safe(dict(cur.fetchone()))
        conn.close()
        return {'ok': True, 'invitation': inv, 'invite_token': raw_token, 'invite_url': f"/invite?token={raw_token}"}
    except Exception as e:
        return {'ok': False, 'error': str(e)}


def _resolve_invitation(cur, code_or_token: str, lock: bool = False) -> Optional[dict]:
    val = (code_or_token or '').strip()
    if not val:
        return None
    sql = """
        SELECT ti.*, t.team_name, t.description AS team_description, t.max_size, t.is_locked,
               t.captain_id, m.full_name AS captain_name, e.title AS event_title, e.slug AS event_slug
        FROM public.team_invitations ti
        JOIN public.teams t ON t.id = ti.team_id
        JOIN public.members m ON m.id = t.captain_id
        JOIN public.events e ON e.id = ti.event_uuid
        WHERE ti.invite_code = %s OR ti.token_hash = %s
        LIMIT 1
    """
    if lock:
        sql += " FOR UPDATE OF ti"
    cur.execute(sql, (val.upper(), _hash_token(val)))
    row = cur.fetchone()
    return dict(row) if row else None


def preview_invitation(code_or_token: str) -> dict:
    try:
        conn = db_migrator.get_conn()
        with conn.cursor() as cur:
            inv = _resolve_invitation(cur, code_or_token, lock=False)
            if not inv:
                conn.close()
                return {'ok': False, 'error': 'Invitation not found or invalid'}
            cur.execute("SELECT COUNT(*) AS cnt FROM public.team_members WHERE team_id = %s AND status = 'active'", (inv['team_id'],))
            member_count = cur.fetchone()['cnt']
        conn.close()

        status = inv['status']
        if status == 'pending' and inv['expires_at'] < datetime.now(tz=timezone.utc):
            status = 'expired'
        return {
            'ok': True,
            'invitation': {
                'id': str(inv['id']),
                'invite_code': inv['invite_code'],
                'team_id': str(inv['team_id']),
                'team_name': inv['team_name'],
                'team_description': inv['team_description'],
                'event_uuid': str(inv['event_uuid']),
                'event_title': inv['event_title'],
                'captain_name': inv['captain_name'],
                'member_count': member_count,
                'max_size': inv['max_size'],
                'expires_at': inv['expires_at'].isoformat() if inv.get('expires_at') else None,
                'status': status,
                'is_locked': inv['is_locked'],
            },
        }
    except Exception as e:
        return {'ok': False, 'error': str(e)}


def accept_invitation(member_id: str, code_or_token: str) -> dict:
    try:
        conn = db_migrator.get_conn()
        with conn:
            with conn.cursor() as cur:
                cur.execute("SELECT email, full_name, email_verified FROM public.members WHERE id = %s", (member_id,))
                member = cur.fetchone()
                if not member or not member['email_verified']:
                    return {'ok': False, 'error': 'Verify your email before joining a team'}

                inv = _resolve_invitation(cur, code_or_token, lock=True)
                if not inv:
                    return {'ok': False, 'error': 'Invalid invitation code or token'}
                if inv['status'] in ('revoked', 'rejected', 'accepted'):
                    return {'ok': False, 'error': f"This invitation is {inv['status']}"}
                if inv['expires_at'] < datetime.now(tz=timezone.utc):
                    cur.execute("UPDATE public.team_invitations SET status = 'expired' WHERE id = %s", (inv['id'],))
                    return {'ok': False, 'error': 'This invitation has expired'}
                if inv['current_uses'] >= inv['max_uses']:
                    return {'ok': False, 'error': 'This invitation has reached its maximum uses'}
                if inv['invited_email'] and inv['invited_email'].lower() != member['email'].lower():
                    return {'ok': False, 'error': 'This invitation was issued for a different email address'}

                # Lock team for capacity check
                cur.execute("SELECT id, team_name, max_size, is_locked, event_uuid FROM public.teams WHERE id = %s FOR UPDATE", (inv['team_id'],))
                team = cur.fetchone()
                if not team or team['is_locked']:
                    return {'ok': False, 'error': 'This team is locked and no longer accepting members'}

                # Prevent joining two teams in the SAME event
                cur.execute(
                    """
                    SELECT t.id, t.team_name FROM public.team_members tm
                    JOIN public.teams t ON t.id = tm.team_id
                    WHERE tm.member_id = %s AND tm.event_uuid = %s AND tm.status = 'active'
                    """,
                    (member_id, team['event_uuid']),
                )
                already = cur.fetchone()
                if already:
                    if str(already['id']) == str(team['id']):
                        return {'ok': False, 'error': 'You are already a member of this team'}
                    return {'ok': False, 'error': f'You already belong to team "{already["team_name"]}" for this event'}

                cur.execute("SELECT COUNT(*) AS cnt FROM public.team_members WHERE team_id = %s AND status = 'active'", (team['id'],))
                if cur.fetchone()['cnt'] >= team['max_size']:
                    return {'ok': False, 'error': f'Team "{team["team_name"]}" is already full'}

                cur.execute(
                    """
                    INSERT INTO public.team_members (team_id, member_id, event_uuid, role, status, joined_at)
                    VALUES (%s, %s, %s, 'member', 'active', NOW())
                    """,
                    (team['id'], member_id, team['event_uuid']),
                )

                new_uses = inv['current_uses'] + 1
                new_status = 'accepted' if (new_uses >= inv['max_uses'] or inv['invited_email']) else 'pending'
                cur.execute(
                    """
                    UPDATE public.team_invitations
                    SET current_uses = %s, status = %s, accepted_by = %s, accepted_at = NOW()
                    WHERE id = %s
                    """,
                    (new_uses, new_status, member_id, inv['id']),
                )

                notification_service.notify_team(
                    cur, str(team['id']),
                    f"{member['full_name'] or member['email']} joined {team['team_name']}",
                    f"A new teammate joined your roster for {inv['event_title']}.",
                    notif_type='team', link_url='/dashboard/team', event_uuid=str(team['event_uuid']),
                )
        conn.close()
        return {'ok': True, 'team_id': str(team['id']), 'team_name': team['team_name'], 'event_uuid': str(team['event_uuid'])}
    except Exception as e:
        return {'ok': False, 'error': str(e)}


def decline_invitation(member_id: str, code_or_token: str) -> dict:
    try:
        conn = db_migrator.get_conn()
        with conn:
            with conn.cursor() as cur:
                inv = _resolve_invitation(cur, code_or_token, lock=True)
                if not inv:
                    return {'ok': False, 'error': 'Invitation not found'}
                if inv['invited_email']:
                    cur.execute("SELECT email FROM public.members WHERE id = %s", (member_id,))
                    m = cur.fetchone()
                    if not m or m['email'].lower() != inv['invited_email'].lower():
                        return {'ok': False, 'error': 'Not authorized to decline this invitation'}
                cur.execute("UPDATE public.team_invitations SET status = 'rejected' WHERE id = %s", (inv['id'],))
        conn.close()
        return {'ok': True}
    except Exception as e:
        return {'ok': False, 'error': str(e)}


def revoke_invitation(actor: dict, invite_id: str, ip: str = '') -> dict:
    is_admin = (actor.get('role') or '').lower() in security_utils.ADMIN_ROLES
    try:
        conn = db_migrator.get_conn()
        with conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT ti.*, t.captain_id FROM public.team_invitations ti
                    JOIN public.teams t ON t.id = ti.team_id
                    WHERE ti.id = %s FOR UPDATE OF ti
                    """,
                    (invite_id,),
                )
                inv = cur.fetchone()
                if not inv:
                    return {'ok': False, 'error': 'Invitation not found'}
                if not is_admin and str(inv['captain_id']) != str(actor['id']):
                    return {'ok': False, 'error': 'Only the team captain or admin can revoke invitations'}
                cur.execute("UPDATE public.team_invitations SET status = 'revoked', revoked_at = NOW() WHERE id = %s", (invite_id,))
                if is_admin:
                    security_utils.record_audit_log(
                        cur, str(actor['id']), actor.get('role', ''), 'team.revoke_invite', 'invitation', invite_id, {}, ip,
                    )
        conn.close()
        return {'ok': True}
    except Exception as e:
        return {'ok': False, 'error': str(e)}


def transfer_captain(actor: dict, team_id: str, new_captain_id: str, ip: str = '') -> dict:
    is_admin = (actor.get('role') or '').lower() in security_utils.ADMIN_ROLES
    try:
        conn = db_migrator.get_conn()
        with conn:
            with conn.cursor() as cur:
                cur.execute("SELECT * FROM public.teams WHERE id = %s FOR UPDATE", (team_id,))
                team = cur.fetchone()
                if not team:
                    return {'ok': False, 'error': 'Team not found'}
                if not is_admin and str(team['captain_id']) != str(actor['id']):
                    return {'ok': False, 'error': 'Only the current captain or an admin can transfer captainship'}
                if team['is_locked'] and not is_admin:
                    return {'ok': False, 'error': 'Team is locked; contact an administrator to transfer captainship'}

                cur.execute(
                    "SELECT 1 FROM public.team_members WHERE team_id = %s AND member_id = %s AND status = 'active'",
                    (team_id, new_captain_id),
                )
                if not cur.fetchone():
                    return {'ok': False, 'error': 'Target member is not an active member of this team'}

                cur.execute("UPDATE public.teams SET captain_id = %s, updated_at = NOW() WHERE id = %s", (new_captain_id, team_id))
                cur.execute(
                    "UPDATE public.team_members SET role = 'member', action_by = %s WHERE team_id = %s AND member_id = %s AND status = 'active'",
                    (str(actor['id']), team_id, team['captain_id']),
                )
                cur.execute(
                    "UPDATE public.team_members SET role = 'captain', action_by = %s WHERE team_id = %s AND member_id = %s AND status = 'active'",
                    (str(actor['id']), team_id, new_captain_id),
                )
                notification_service.notify_team(
                    cur, team_id, f"Captain Transferred ({team['team_name']})",
                    "Team captainship has been transferred to a new teammate.",
                    notif_type='team', link_url='/dashboard/team', event_uuid=str(team['event_uuid']) if team.get('event_uuid') else None,
                )
                if is_admin:
                    security_utils.record_audit_log(
                        cur, str(actor['id']), actor.get('role', ''), 'team.transfer_captain', 'team', team_id,
                        {'new_captain_id': new_captain_id}, ip,
                    )
        conn.close()
        return {'ok': True}
    except Exception as e:
        return {'ok': False, 'error': str(e)}


def remove_member(actor: dict, team_id: str, target_member_id: str, ip: str = '', reason: str = 'Removed by captain/admin') -> dict:
    is_admin = (actor.get('role') or '').lower() in security_utils.ADMIN_ROLES
    try:
        conn = db_migrator.get_conn()
        with conn:
            with conn.cursor() as cur:
                cur.execute("SELECT * FROM public.teams WHERE id = %s FOR UPDATE", (team_id,))
                team = cur.fetchone()
                if not team:
                    return {'ok': False, 'error': 'Team not found'}
                if not is_admin and str(team['captain_id']) != str(actor['id']):
                    return {'ok': False, 'error': 'Only the captain or admin can remove members'}
                if team['is_locked'] and not is_admin:
                    return {'ok': False, 'error': 'Team is locked; administrator authorization required'}
                if str(team['captain_id']) == str(target_member_id):
                    return {'ok': False, 'error': 'Cannot remove the captain. Transfer captainship first.'}

                cur.execute(
                    """
                    UPDATE public.team_members
                    SET status = 'removed', removed_at = NOW(), reason = %s, action_by = %s
                    WHERE team_id = %s AND member_id = %s AND status = 'active'
                    RETURNING id
                    """,
                    ((reason or 'Removed by captain/admin')[:300], str(actor['id']), team_id, target_member_id),
                )
                if not cur.fetchone():
                    return {'ok': False, 'error': 'Member not active in team'}
                notification_service.notify_member(
                    cur, target_member_id, f"Removed from {team['team_name']}",
                    "You were removed from the team roster.", notif_type='team', link_url='/dashboard/team',
                )
                if is_admin:
                    security_utils.record_audit_log(
                        cur, str(actor['id']), actor.get('role', ''), 'team.remove_member', 'team', team_id,
                        {'removed_member_id': target_member_id, 'reason': (reason or '')[:200]}, ip,
                    )
        conn.close()
        return {'ok': True}
    except Exception as e:
        return {'ok': False, 'error': str(e)}


def leave_team(member_id: str, team_id: str, reason: str = 'Left voluntarily') -> dict:
    try:
        conn = db_migrator.get_conn()
        with conn:
            with conn.cursor() as cur:
                cur.execute("SELECT * FROM public.teams WHERE id = %s FOR UPDATE", (team_id,))
                team = cur.fetchone()
                if not team:
                    return {'ok': False, 'error': 'Team not found'}
                if team['is_locked']:
                    return {'ok': False, 'error': 'Team is locked due to event deadlines. Request admin intervention.'}

                cur.execute("SELECT COUNT(*) AS cnt FROM public.team_members WHERE team_id = %s AND status = 'active'", (team_id,))
                cnt = cur.fetchone()['cnt']
                is_captain = str(team['captain_id']) == str(member_id)
                if is_captain and cnt > 1:
                    return {'ok': False, 'error': 'Captain must transfer captainship before leaving an active team'}

                if is_captain and cnt <= 1:
                    cur.execute("SELECT COUNT(*) AS cnt FROM public.event_registrations WHERE team_id = %s AND status NOT IN ('cancelled','rejected')", (team_id,))
                    if cur.fetchone()['cnt'] > 0:
                        return {'ok': False, 'error': 'Team has an active event registration. Cancel registration or request admin intervention.'}
                    cur.execute(
                        """
                        UPDATE public.team_members
                        SET status = 'left', left_at = NOW(), reason = %s, action_by = %s
                        WHERE team_id = %s AND member_id = %s AND status = 'active'
                        """,
                        ((reason or 'Captain disbanded empty team')[:300], member_id, team_id, member_id),
                    )
                    cur.execute(
                        "UPDATE public.teams SET is_locked = TRUE, locked_reason = 'Disbanded by captain', locked_at = NOW(), updated_at = NOW() WHERE id = %s",
                        (team_id,),
                    )
                else:
                    cur.execute(
                        """
                        UPDATE public.team_members
                        SET status = 'left', left_at = NOW(), reason = %s, action_by = %s
                        WHERE team_id = %s AND member_id = %s AND status = 'active'
                        """,
                        ((reason or 'Left voluntarily')[:300], member_id, team_id, member_id),
                    )
        conn.close()
        return {'ok': True, 'message': 'You have left the team'}
    except Exception as e:
        return {'ok': False, 'error': str(e)}


def lock_team(actor: dict, team_id: str, locked: bool, reason: str = '', ip: str = '') -> dict:
    try:
        conn = db_migrator.get_conn()
        with conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE public.teams
                    SET is_locked = %s, locked_reason = %s, locked_at = CASE WHEN %s THEN NOW() ELSE NULL END, updated_at = NOW()
                    WHERE id = %s RETURNING id
                    """,
                    (locked, reason[:300], locked, team_id),
                )
                if not cur.fetchone():
                    return {'ok': False, 'error': 'Team not found'}
                security_utils.record_audit_log(
                    cur, str(actor['id']), actor.get('role', ''), 'team.lock' if locked else 'team.unlock',
                    'team', team_id, {'reason': reason[:200]}, ip,
                )
        conn.close()
        return {'ok': True}
    except Exception as e:
        return {'ok': False, 'error': str(e)}
