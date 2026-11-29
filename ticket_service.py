"""
ticket_service.py — Unified Event QR Ticketing & Per-Member Check-In
====================================================================
- Tickets are issued ONLY for confirmed event registrations.
- QR payload is an opaque cryptographically random token (no PII in QR).
- Scanner validates token on backend and checks in individual roster members.
"""

import hashlib
import secrets
from typing import Optional

import db_migrator
import nexcoin_service
import notification_service
import security_utils


def _hash_qr(token: str) -> str:
    return hashlib.sha256(token.encode('utf-8')).hexdigest()


def issue_ticket_for_registration_tx(cur, registration_id: str) -> Optional[dict]:
    """Idempotently issue a canonical ticket inside a transaction when registration is confirmed."""
    cur.execute(
        """
        SELECT r.*, e.requires_ticket, e.title AS event_title
        FROM public.event_registrations r
        JOIN public.events e ON e.id = r.event_uuid
        WHERE r.id = %s
        """,
        (registration_id,),
    )
    reg = cur.fetchone()
    if not reg or not reg['requires_ticket']:
        return None
    if reg['status'] != 'confirmed' or reg['payment_status'] not in ('not_required', 'successful'):
        return None

    cur.execute("SELECT * FROM public.tickets WHERE registration_id = %s AND status = 'active' LIMIT 1", (registration_id,))
    existing = cur.fetchone()
    if existing:
        return security_utils.json_safe(dict(existing))

    ticket_number = f"NX-TKT-{secrets.token_hex(3).upper()}-{secrets.token_hex(2).upper()}"
    qr_token = secrets.token_urlsafe(32)
    token_hash = _hash_qr(qr_token)
    t_type = 'team' if reg['team_id'] else 'individual'

    cur.execute(
        """
        INSERT INTO public.tickets
            (ticket_number, member_id, team_id, registration_id, event_uuid, event_id, ticket_type, qr_token, token_hash, status)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, 'active')
        RETURNING *
        """,
        (ticket_number, reg['member_id'], reg['team_id'], registration_id, reg['event_uuid'], str(reg['event_uuid']), t_type, qr_token, token_hash),
    )
    tkt = cur.fetchone()

    if reg['team_id']:
        notification_service.notify_team(
            cur, str(reg['team_id']),
            f"Event Ticket Ready ({ticket_number})",
            f"Your official QR pass for {reg['event_title']} is now available.",
            notif_type='ticket', link_url='/dashboard/tickets', event_uuid=str(reg['event_uuid']),
        )
    elif reg['member_id']:
        notification_service.notify_member(
            cur, str(reg['member_id']),
            f"Event Ticket Ready ({ticket_number})",
            f"Your official QR pass for {reg['event_title']} is now available.",
            notif_type='ticket', link_url='/dashboard/tickets', event_uuid=str(reg['event_uuid']),
        )
    return security_utils.json_safe(dict(tkt))


def _hydrate_ticket(cur, row: dict) -> dict:
    t = dict(row)
    roster = []
    # Use confirmed registration roster_snapshot as the historical admission source of truth
    snap = t.get('roster_snapshot')
    if isinstance(snap, list) and snap:
        for item in snap:
            if not isinstance(item, dict):
                continue
            roster.append({
                'id': str(item.get('id') or ''),
                'full_name': item.get('full_name') or item.get('name') or 'Participant',
                'email': item.get('email') or '',
                'college': item.get('college') or '',
                'role': item.get('role') or ('captain' if t.get('team_id') else 'individual'),
            })
    elif t.get('member_id'):
        cur.execute("SELECT id, full_name, email, college FROM public.members WHERE id = %s", (t['member_id'],))
        m = cur.fetchone()
        if m:
            roster = [{**security_utils.json_safe(dict(m)), 'role': 'individual'}]

    cur.execute(
        "SELECT member_id, participant_name, participant_email, checked_in_at FROM public.ticket_checkins WHERE ticket_id = %s",
        (t['id'],),
    )
    checkins = {str(c['member_id']): security_utils.json_safe(dict(c)) for c in cur.fetchall() if c.get('member_id')}
    for r in roster:
        c = checkins.get(str(r['id']))
        r['checked_in'] = bool(c)
        r['checked_in_at'] = c['checked_in_at'] if c else None

    t['roster'] = roster
    t['checked_in_count'] = sum(1 for r in roster if r['checked_in'])
    t['total_count'] = len(roster)
    t['attendance_state'] = (
        'full' if t['total_count'] > 0 and t['checked_in_count'] >= t['total_count']
        else ('partial' if t['checked_in_count'] > 0 else 'pending')
    )
    return security_utils.json_safe(t)


def list_my_tickets(member_id: str) -> dict:
    try:
        conn = db_migrator.get_conn()
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT DISTINCT t.*, e.title AS event_title, e.location AS event_location, e.event_start,
                       tm.team_name, tm.team_code, r.status AS registration_status, r.payment_status,
                       r.registration_code, r.roster_snapshot
                FROM public.tickets t
                JOIN public.event_registrations r ON r.id = t.registration_id
                JOIN public.events e ON e.id = t.event_uuid
                LEFT JOIN public.teams tm ON tm.id = t.team_id
                WHERE (t.member_id = %s OR r.roster_snapshot @> jsonb_build_array(jsonb_build_object('id', %s)))
                ORDER BY t.created_at DESC
                """,
                (member_id, str(member_id)),
            )
            rows = cur.fetchall()
            tickets = [_hydrate_ticket(cur, r) for r in rows]
        conn.close()
        return {'ok': True, 'tickets': tickets}
    except Exception as e:
        return {'ok': False, 'error': str(e)}


def get_ticket_for_view(member_id: str, ticket_key: str, is_staff: bool = False) -> dict:
    key = (ticket_key or '').strip()
    if not key:
        return {'ok': False, 'error': 'Ticket identifier required'}
    try:
        conn = db_migrator.get_conn()
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT t.*, e.title AS event_title, e.location AS event_location, e.event_start,
                       tm.team_name, tm.team_code, cap.full_name AS captain_name,
                       r.status AS registration_status, r.payment_status, r.registration_code, r.roster_snapshot
                FROM public.tickets t
                JOIN public.event_registrations r ON r.id = t.registration_id
                JOIN public.events e ON e.id = t.event_uuid
                LEFT JOIN public.teams tm ON tm.id = t.team_id
                LEFT JOIN public.members cap ON cap.id = tm.captain_id
                WHERE t.id::text = %s OR t.ticket_number = %s OR t.qr_token = %s OR t.token_hash = %s
                LIMIT 1
                """,
                (key, key, key, _hash_qr(key)),
            )
            row = cur.fetchone()
            if not row:
                conn.close()
                return {'ok': False, 'error': 'Ticket not found'}

            if not is_staff:
                roster_ids = {str(m.get('id')) for m in (row.get('roster_snapshot') or []) if isinstance(m, dict) and m.get('id')}
                allowed = str(row.get('member_id') or '') == str(member_id) or str(member_id) in roster_ids
                if not allowed:
                    conn.close()
                    return {'ok': False, 'error': 'Not authorized to view this ticket'}

            ticket = _hydrate_ticket(cur, row)
        conn.close()
        return {'ok': True, 'ticket': ticket}
    except Exception as e:
        return {'ok': False, 'error': str(e)}


def validate_qr_for_checkin(qr_token: str, expected_event_uuid: Optional[str] = None) -> dict:
    tok = (qr_token or '').strip()
    if not tok:
        return {'ok': False, 'state': 'invalid', 'error': 'Empty QR token'}
    try:
        conn = db_migrator.get_conn()
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT t.*, e.title AS event_title, e.location AS event_location, e.event_start,
                       tm.team_name, tm.team_code,
                       r.status AS registration_status, r.payment_status, r.registration_code, r.roster_snapshot
                FROM public.tickets t
                JOIN public.event_registrations r ON r.id = t.registration_id
                JOIN public.events e ON e.id = t.event_uuid
                LEFT JOIN public.teams tm ON tm.id = t.team_id
                WHERE t.token_hash = %s OR t.qr_token = %s
                LIMIT 1
                """,
                (_hash_qr(tok), tok),
            )
            row = cur.fetchone()
            if not row:
                conn.close()
                return {'ok': False, 'state': 'invalid', 'error': 'Invalid or unknown ticket token'}

            if expected_event_uuid and str(row['event_uuid']) != str(expected_event_uuid):
                conn.close()
                return {'ok': False, 'state': 'wrong_event', 'error': f"Ticket belongs to '{row['event_title']}', not the selected event"}
            if row['status'] == 'revoked':
                conn.close()
                return {'ok': False, 'state': 'revoked', 'error': 'This ticket has been revoked'}
            if row['registration_status'] in ('cancelled', 'rejected'):
                conn.close()
                return {'ok': False, 'state': 'cancelled', 'error': f"Registration is {row['registration_status']}"}
            if row['payment_status'] == 'pending':
                conn.close()
                return {'ok': False, 'state': 'payment_pending', 'error': 'Payment verification is still pending'}
            if row['registration_status'] != 'confirmed':
                conn.close()
                return {'ok': False, 'state': 'not_confirmed', 'error': f"Registration is {row['registration_status']}, not confirmed"}

            ticket = _hydrate_ticket(cur, row)
        conn.close()
        state = 'already_checked_in' if ticket['total_count'] > 0 and ticket['checked_in_count'] >= ticket['total_count'] else 'valid'
        return {'ok': True, 'state': state, 'ticket': ticket}
    except Exception as e:
        return {'ok': False, 'state': 'error', 'error': str(e)}


def checkin_member(actor: dict, ticket_id: str, member_id: str, ip: str = '') -> dict:
    try:
        conn = db_migrator.get_conn()
        with conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT t.*, r.status AS registration_status, r.payment_status, r.roster_snapshot, e.title AS event_title
                    FROM public.tickets t
                    JOIN public.event_registrations r ON r.id = t.registration_id
                    JOIN public.events e ON e.id = t.event_uuid
                    WHERE t.id = %s FOR UPDATE OF t
                    """,
                    (ticket_id,),
                )
                tkt = cur.fetchone()
                if not tkt:
                    return {'ok': False, 'error': 'Ticket not found'}
                if tkt['status'] != 'active' or tkt['registration_status'] != 'confirmed':
                    return {'ok': False, 'error': 'Ticket is not active/confirmed for check-in'}

                # Verify member belongs to the confirmed registration roster snapshot
                snap = tkt.get('roster_snapshot') or []
                roster_ids = {str(item.get('id')) for item in snap if isinstance(item, dict) and item.get('id')}
                allowed = str(tkt.get('member_id') or '') == str(member_id) or str(member_id) in roster_ids
                if not allowed:
                    return {'ok': False, 'error': 'Member does not belong to this confirmed ticket roster'}

                cur.execute("SELECT id, full_name, email FROM public.members WHERE id = %s", (member_id,))
                m = cur.fetchone()
                if not m:
                    return {'ok': False, 'error': 'Member record not found'}

                cur.execute("SELECT id FROM public.ticket_checkins WHERE ticket_id = %s AND member_id = %s", (ticket_id, member_id))
                if cur.fetchone():
                    return {'ok': False, 'already_checked_in': True, 'error': f"{m['full_name']} is already checked in"}

                cur.execute(
                    """
                    INSERT INTO public.ticket_checkins (ticket_id, event_uuid, member_id, participant_name, participant_email, checked_in_by)
                    VALUES (%s, %s, %s, %s, %s, %s)
                    """,
                    (ticket_id, tkt['event_uuid'], member_id, m['full_name'], m['email'], str(actor['id'])),
                )
                cur.execute("SELECT COUNT(*) AS cnt FROM public.ticket_checkins WHERE ticket_id = %s", (ticket_id,))
                checked_cnt = cur.fetchone()['cnt']
                total_cnt = max(1, len(roster_ids) if roster_ids else 1)
                all_present = checked_cnt >= total_cnt
                cur.execute(
                    "UPDATE public.tickets SET is_checked_in = %s, checked_in_at = COALESCE(checked_in_at, NOW()), checked_in_by = %s WHERE id = %s",
                    (all_present, actor.get('email', str(actor['id'])), ticket_id),
                )

                nexcoin_service.award_by_rule(
                    cur, 'event_attendance', [member_id],
                    reference_id=f"{tkt['event_uuid']}:{member_id}",
                    description=f"Checked in at {tkt['event_title']}",
                    idempotency_prefix=f"attendance:{tkt['event_uuid']}",
                    event_uuid=str(tkt['event_uuid']),
                )
                notification_service.notify_member(
                    cur, member_id,
                    f"Checked In: {tkt['event_title']}",
                    "Your attendance has been verified at the venue.",
                    notif_type='ticket', link_url='/dashboard/tickets', event_uuid=str(tkt['event_uuid']),
                )
                security_utils.record_audit_log(
                    cur, str(actor['id']), actor.get('role', ''), 'ticket.checkin', 'ticket', ticket_id,
                    {'checked_in_member_id': member_id}, ip,
                )
        conn.close()
        return {'ok': True, 'checked_in_member': m['full_name']}
    except Exception as e:
        return {'ok': False, 'error': str(e)}


def revoke_or_regenerate(actor: dict, ticket_id: str, action: str = 'revoke', reason: str = '', ip: str = '') -> dict:
    if action not in ('revoke', 'regenerate'):
        return {'ok': False, 'error': 'Invalid action'}
    try:
        conn = db_migrator.get_conn()
        with conn:
            with conn.cursor() as cur:
                cur.execute("SELECT * FROM public.tickets WHERE id = %s FOR UPDATE", (ticket_id,))
                tkt = cur.fetchone()
                if not tkt:
                    return {'ok': False, 'error': 'Ticket not found'}
                if action == 'revoke':
                    cur.execute(
                        "UPDATE public.tickets SET status = 'revoked', revoked_at = NOW(), revoked_reason = %s WHERE id = %s",
                        (reason[:300], ticket_id),
                    )
                else:
                    new_qr = secrets.token_urlsafe(32)
                    cur.execute(
                        "UPDATE public.tickets SET qr_token = %s, token_hash = %s, status = 'active', revoked_at = NULL, revoked_reason = '' WHERE id = %s",
                        (new_qr, _hash_qr(new_qr), ticket_id),
                    )
                security_utils.record_audit_log(
                    cur, str(actor['id']), actor.get('role', ''), f'ticket.{action}', 'ticket', ticket_id,
                    {'reason': reason[:200]}, ip,
                )
        conn.close()
        return {'ok': True}
    except Exception as e:
        return {'ok': False, 'error': str(e)}
