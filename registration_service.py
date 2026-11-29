"""
registration_service.py — Canonical Event Registration & Payment Verification
===========================================================================
- Uses existing portal member/team records instead of creating duplicate teams.
- Computes fee amount on the backend from event configuration.
- Enforces duplicate registration protection & event registration capacity.
"""

import json
import os
import re
import secrets
from typing import Optional

import db_migrator
import event_service
import file_service
import nexcoin_service
import notification_service
import security_utils
import supabase_client
import ticket_service

BASE_DIR = os.path.dirname(os.path.abspath(__file__))


def _load_form_schema(form_id: str) -> Optional[dict]:
    if not form_id:
        return None
    if supabase_client.is_db_configured():
        f = supabase_client.get_form(form_id=form_id)
        if f:
            return f
    p = os.path.join(BASE_DIR, 'data', 'forms', f'{os.path.basename(form_id)}.json')
    if os.path.isfile(p):
        try:
            with open(p, 'r', encoding='utf-8') as fh:
                return json.load(fh)
        except Exception:
            return None
    return None


def _is_field_visible(field: dict, answers: dict) -> bool:
    cond = field.get('conditional') or {}
    rules = cond.get('rules') or []
    if not rules:
        return True
    results = []
    for r in rules:
        fid = r.get('fieldId') or r.get('field')
        op = r.get('operator') or 'equals'
        expected = r.get('value')
        actual = answers.get(fid)
        if op == 'equals':
            results.append(str(actual or '') == str(expected or ''))
        elif op == 'not_equals':
            results.append(str(actual or '') != str(expected or ''))
        elif op == 'contains':
            results.append(str(expected or '') in str(actual or ''))
        elif op == 'not_empty':
            results.append(bool(actual))
        else:
            results.append(True)
    matched = all(results) if (cond.get('conjunction', 'AND').upper() == 'AND') else any(results)
    return matched if cond.get('action', 'show') == 'show' else not matched


def _validate_answers_against_form(form_schema: Optional[dict], answers: dict) -> Optional[str]:
    if not form_schema:
        return None
    sections = form_schema.get('sections') or form_schema.get('pages') or []
    for sec in sections:
        for fld in (sec.get('fields') or []):
            ftype = (fld.get('type') or 'text').lower()
            if ftype in ('heading', 'paragraph', 'divider', 'section_break', 'payment', 'upi'):
                continue
            if not _is_field_visible(fld, answers):
                continue
            fid = fld.get('id') or fld.get('name')
            label = fld.get('label') or fid or 'Field'
            val = answers.get(fid) if fid in answers else answers.get(fld.get('name'))
            empty = val is None or (isinstance(val, str) and not val.strip()) or (isinstance(val, list) and len(val) == 0)
            if fld.get('required') and empty:
                return f"Missing required field: {label}"
            if empty:
                continue
            sval = str(val).strip()
            if ftype == 'email' and not re.match(r'^[^@\s]+@[^@\s]+\.[^@\s]+$', sval):
                return f"Invalid email format in {label}"
            if ftype == 'url' and not security_utils.is_safe_http_url(sval):
                return f"Invalid URL in {label}"
            if ftype == 'number':
                try:
                    num = float(sval)
                except ValueError:
                    return f"{label} must be a valid number"
                if fld.get('min') is not None and num < float(fld['min']):
                    return f"{label} must be at least {fld['min']}"
                if fld.get('max') is not None and num > float(fld['max']):
                    return f"{label} must be at most {fld['max']}"
            if fld.get('minLength') and len(sval) < int(fld['minLength']):
                return f"{label} must be at least {fld['minLength']} characters"
            if fld.get('maxLength') and len(sval) > int(fld['maxLength']):
                return f"{label} must be at most {fld['maxLength']} characters"
            opts = [o.get('value', o.get('label')) if isinstance(o, dict) else o for o in (fld.get('options') or [])]
            if opts and ftype in ('select', 'radio'):
                if str(val) not in [str(o) for o in opts]:
                    return f"Invalid option selected for {label}"
            if opts and ftype == 'checkbox' and isinstance(val, list):
                allowed = {str(o) for o in opts}
                if any(str(v) not in allowed for v in val):
                    return f"Invalid checkbox option in {label}"
    return None


def _record_status(cur, entity_type: str, entity_id: str, field: str, old_val: str, new_val: str, actor_id: Optional[str], reason: str = ''):
    cur.execute(
        """
        INSERT INTO public.status_history (entity_type, entity_id, field_name, old_value, new_value, reason, changed_by)
        VALUES (%s, %s, %s, %s, %s, %s, %s)
        """,
        (entity_type, str(entity_id), field, old_val or '', new_val, reason[:300], actor_id),
    )


def submit_registration(member_id: str, data: dict) -> dict:
    event_key = str(data.get('event_uuid') or data.get('event_id') or '').strip()
    event = event_service.get_event(event_key) if event_key else event_service.get_default_event()
    if not event:
        return {'ok': False, 'error': 'Event not found'}

    open_ok, open_err = event_service.is_registration_open(event)
    if not open_ok:
        return {'ok': False, 'error': open_err}

    event_uuid = str(event['id'])
    mode = str(data.get('participation_mode') or event.get('participation_type') or 'team').strip().lower()
    if mode == 'both':
        mode = 'team' if data.get('team_id') else 'individual'
    if mode == 'individual' and event.get('participation_type') == 'team' and not event.get('allow_individual'):
        return {'ok': False, 'error': 'This event requires team participation'}
    if mode == 'team' and event.get('participation_type') == 'individual':
        return {'ok': False, 'error': 'This event only allows individual participation'}

    answers = data.get('answers') if isinstance(data.get('answers'), dict) else {}
    # Backend is authoritative for form_id when event configures one
    form_id = str(event.get('form_id') or data.get('form_id') or '').strip()
    if answers:
        form_schema = _load_form_schema(form_id)
        schema_err = _validate_answers_against_form(form_schema, answers)
        if schema_err:
            return {'ok': False, 'error': schema_err}
    utr_number = str(data.get('utr_number') or '').strip()[:80]
    receipt_file_id = data.get('receipt_file_id') or None

    try:
        conn = db_migrator.get_conn()
        with conn:
            with conn.cursor() as cur:
                cur.execute("SELECT id, email, full_name, email_verified FROM public.members WHERE id = %s", (member_id,))
                member = cur.fetchone()
                if not member or not member['email_verified']:
                    return {'ok': False, 'error': 'Please verify your email address before registering'}

                # Lock event row atomically to prevent concurrent registrations from exceeding capacity
                cur.execute("SELECT id, max_registrations FROM public.events WHERE id = %s FOR UPDATE", (event_uuid,))
                ev_lock = cur.fetchone()
                if not ev_lock:
                    return {'ok': False, 'error': 'Event not found'}
                cur.execute(
                    "SELECT COUNT(*) AS cnt FROM public.event_registrations WHERE event_uuid = %s AND status NOT IN ('cancelled','rejected')",
                    (event_uuid,),
                )
                if cur.fetchone()['cnt'] >= int(ev_lock.get('max_registrations') or 500):
                    return {'ok': False, 'error': 'Event registration capacity has been reached'}

                team_id = None
                roster_snapshot = []
                recipient_ids = [member_id]

                if mode == 'team':
                    req_team_id = data.get('team_id')
                    if req_team_id:
                        cur.execute(
                            """
                            SELECT t.* FROM public.teams t
                            JOIN public.team_members tm ON tm.team_id = t.id
                            WHERE t.id = %s AND t.event_uuid = %s AND tm.member_id = %s AND tm.status = 'active'
                            FOR UPDATE OF t
                            """,
                            (req_team_id, event_uuid, member_id),
                        )
                    else:
                        cur.execute(
                            """
                            SELECT t.* FROM public.teams t
                            JOIN public.team_members tm ON tm.team_id = t.id
                            WHERE t.event_uuid = %s AND tm.member_id = %s AND tm.status = 'active'
                            FOR UPDATE OF t
                            """,
                            (event_uuid, member_id),
                        )
                    team = cur.fetchone()
                    if not team:
                        return {'ok': False, 'error': 'Create or join a team for this event before registering'}
                    team_id = str(team['id'])

                    cur.execute(
                        """
                        SELECT m.id, m.full_name, m.email, m.college, m.department, m.academic_year, tm.role
                        FROM public.team_members tm
                        JOIN public.members m ON m.id = tm.member_id
                        WHERE tm.team_id = %s AND tm.status = 'active'
                        """,
                        (team_id,),
                    )
                    roster = [security_utils.json_safe(dict(r)) for r in cur.fetchall()]
                    min_sz = int(event.get('min_team_size') or 1)
                    max_sz = int(event.get('max_team_size') or 5)
                    if len(roster) < min_sz or len(roster) > max_sz:
                        return {'ok': False, 'error': f'Team size must be between {min_sz} and {max_sz} members (currently {len(roster)})'}
                    roster_snapshot = roster
                    recipient_ids = [str(r['id']) for r in roster]

                    cur.execute(
                        "SELECT id FROM public.event_registrations WHERE event_uuid = %s AND team_id = %s AND status NOT IN ('cancelled','rejected')",
                        (event_uuid, team_id),
                    )
                    if cur.fetchone():
                        return {'ok': False, 'error': 'This team is already registered for this event'}
                else:
                    roster_snapshot = [{'id': member_id, 'full_name': member['full_name'], 'email': member['email'], 'role': 'individual'}]
                    cur.execute(
                        "SELECT id FROM public.event_registrations WHERE event_uuid = %s AND member_id = %s AND participation_mode = 'individual' AND status NOT IN ('cancelled','rejected')",
                        (event_uuid, member_id),
                    )
                    if cur.fetchone():
                        return {'ok': False, 'error': 'You are already registered for this event'}

                if receipt_file_id:
                    ok_rec, err_rec = file_service.verify_file_ownership(
                        cur, str(receipt_file_id), member_id, team_id=team_id, allowed_purposes={'payment_receipt', 'general'}
                    )
                    if not ok_rec:
                        return {'ok': False, 'error': err_rec}

                # Compute payment requirement strictly on server
                pay_required = bool(event.get('payment_required')) and int(event.get('fee_amount') or 0) > 0 and event.get('fee_mode') != 'free'
                fee_mode = event.get('fee_mode') or 'free'
                unit_fee = int(event.get('fee_amount') or 0)
                total_fee = 0 if not pay_required else (unit_fee * len(roster_snapshot) if fee_mode == 'per_member' else unit_fee)

                if not pay_required or total_fee == 0:
                    reg_status = 'confirmed'
                    pay_status = 'not_required'
                    confirmed_at_sql = 'NOW()'
                elif utr_number or receipt_file_id:
                    reg_status = 'pending_verification'
                    pay_status = 'pending'
                    confirmed_at_sql = 'NULL'
                else:
                    reg_status = 'pending_payment'
                    pay_status = 'pending'
                    confirmed_at_sql = 'NULL'

                reg_code = f"NX-REG-{secrets.token_hex(4).upper()}"
                cur.execute(
                    f"""
                    INSERT INTO public.event_registrations
                        (registration_code, event_uuid, team_id, member_id, participation_mode,
                         roster_snapshot, form_id, answers, status, payment_status, confirmed_at)
                    VALUES (%s, %s, %s, %s, %s, %s::jsonb, %s, %s::jsonb, %s, %s, {confirmed_at_sql})
                    RETURNING *
                    """,
                    (
                        reg_code, event_uuid, team_id, member_id, mode,
                        json.dumps(roster_snapshot), form_id, json.dumps(answers), reg_status, pay_status,
                    ),
                )
                reg = cur.fetchone()
                reg_id = str(reg['id'])

                cur.execute(
                    """
                    INSERT INTO public.payments
                        (registration_id, event_uuid, member_id, amount, currency, fee_mode, provider, status, utr_number, receipt_file_id)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    """,
                    (
                        reg_id, event_uuid, member_id, total_fee, event.get('currency') or 'INR',
                        fee_mode, 'free' if total_fee == 0 else 'manual', pay_status, utr_number, receipt_file_id,
                    ),
                )

                _record_status(cur, 'registration', reg_id, 'status', '', reg_status, member_id, 'Initial registration submitted')

                ticket = None
                if reg_status == 'confirmed':
                    ticket = ticket_service.issue_ticket_for_registration_tx(cur, reg_id)
                    nexcoin_service.award_by_rule(
                        cur, 'event_registration', recipient_ids,
                        reference_id=reg_id, description=f"Confirmed registration for {event['title']}",
                        idempotency_prefix=f"evreg:{reg_id}", event_uuid=event_uuid,
                    )
                    for rid in recipient_ids:
                        notification_service.notify_member(
                            cur, rid, f"Registration Confirmed: {event['title']}",
                            f"Registration {reg_code} is confirmed. Your Project Workspace and Ticket are now open.",
                            notif_type='registration', link_url='/dashboard/submissions', event_uuid=event_uuid,
                        )
                else:
                    for rid in recipient_ids:
                        notification_service.notify_member(
                            cur, rid, f"Registration Submitted: {event['title']}",
                            f"Registration {reg_code} is {reg_status.replace('_', ' ')}. Ticket unlocks after confirmation.",
                            notif_type='registration', link_url='/dashboard/events', event_uuid=event_uuid,
                        )

        conn.close()
        return {
            'ok': True,
            'registration': security_utils.json_safe(dict(reg)),
            'ticket': ticket,
            'amount_due': total_fee,
        }
    except Exception as e:
        return {'ok': False, 'error': str(e)}


def list_my_registrations(member_id: str) -> dict:
    try:
        conn = db_migrator.get_conn()
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT DISTINCT r.*, e.title AS event_title, e.slug AS event_slug, e.location AS event_location,
                       e.event_start, e.submission_deadline, e.requires_project_submission,
                       t.team_name, t.team_code,
                       p.id AS payment_id, p.amount AS fee_amount, p.utr_number, p.status AS payment_record_status
                FROM public.event_registrations r
                JOIN public.events e ON e.id = r.event_uuid
                LEFT JOIN public.teams t ON t.id = r.team_id
                LEFT JOIN public.team_members tm ON tm.team_id = r.team_id AND tm.status = 'active'
                LEFT JOIN public.payments p ON p.registration_id = r.id
                WHERE r.member_id = %s OR tm.member_id = %s
                ORDER BY r.created_at DESC
                """,
                (member_id, member_id),
            )
            rows = [security_utils.json_safe(dict(r)) for r in cur.fetchall()]
        conn.close()
        return {'ok': True, 'registrations': rows}
    except Exception as e:
        return {'ok': False, 'error': str(e)}


def verify_payment(actor: dict, payment_id: str, decision: str, notes: str = '', ip: str = '') -> dict:
    dec = decision.strip().lower()
    if dec not in ('successful', 'failed', 'refunded'):
        return {'ok': False, 'error': 'Decision must be successful, failed, or refunded'}
    try:
        conn = db_migrator.get_conn()
        with conn:
            with conn.cursor() as cur:
                cur.execute("SELECT * FROM public.payments WHERE id = %s FOR UPDATE", (payment_id,))
                pay = cur.fetchone()
                if not pay:
                    return {'ok': False, 'error': 'Payment record not found'}
                cur.execute(
                    """
                    SELECT r.*, e.title AS event_title FROM public.event_registrations r
                    JOIN public.events e ON e.id = r.event_uuid
                    WHERE r.id = %s FOR UPDATE OF r
                    """,
                    (pay['registration_id'],),
                )
                reg = cur.fetchone()
                if not reg:
                    return {'ok': False, 'error': 'Registration not found'}

                cur.execute(
                    "UPDATE public.payments SET status = %s, verified_by = %s, verified_at = NOW(), notes = %s, updated_at = NOW() WHERE id = %s",
                    (dec, str(actor['id']), notes[:400], payment_id),
                )

                old_reg_st = reg['status']
                if dec == 'successful':
                    new_reg_st = 'confirmed'
                    cur.execute(
                        "UPDATE public.event_registrations SET status = 'confirmed', payment_status = 'successful', confirmed_at = COALESCE(confirmed_at, NOW()), updated_at = NOW() WHERE id = %s",
                        (reg['id'],),
                    )
                    ticket_service.issue_ticket_for_registration_tx(cur, str(reg['id']))
                    recipient_ids = [str(m.get('id')) for m in (reg.get('roster_snapshot') or []) if m.get('id')]
                    if not recipient_ids and reg.get('member_id'):
                        recipient_ids = [str(reg['member_id'])]
                    nexcoin_service.award_by_rule(
                        cur, 'event_registration', recipient_ids,
                        reference_id=str(reg['id']), description=f"Confirmed registration for {reg['event_title']}",
                        idempotency_prefix=f"evreg:{reg['id']}", event_uuid=str(reg['event_uuid']),
                    )
                    for rid in recipient_ids:
                        notification_service.notify_member(
                            cur, rid, f"Payment Verified: {reg['event_title']}",
                            f"Registration {reg['registration_code']} is confirmed! Your ticket is ready.",
                            notif_type='payment', link_url='/dashboard/tickets', event_uuid=str(reg['event_uuid']),
                        )
                else:
                    new_reg_st = 'pending_payment' if dec == 'failed' else 'cancelled'
                    cur.execute(
                        "UPDATE public.event_registrations SET status = %s, payment_status = %s, updated_at = NOW() WHERE id = %s",
                        (new_reg_st, dec, reg['id']),
                    )
                    if reg.get('member_id'):
                        notification_service.notify_member(
                            cur, str(reg['member_id']), f"Payment {dec.title()}: {reg['event_title']}",
                            f"Payment check for {reg['registration_code']} returned {dec}. {notes}".strip(),
                            notif_type='payment', link_url='/dashboard/events', event_uuid=str(reg['event_uuid']),
                        )

                _record_status(cur, 'registration', str(reg['id']), 'status', old_reg_st, new_reg_st, str(actor['id']), notes)
                security_utils.record_audit_log(
                    cur, str(actor['id']), actor.get('role', ''), f'payment.{dec}', 'payment', payment_id,
                    {'registration_id': str(reg['id']), 'notes': notes[:200]}, ip,
                )
        conn.close()
        return {'ok': True}
    except Exception as e:
        return {'ok': False, 'error': str(e)}


def update_registration_status(actor: dict, reg_id: str, new_status: str, reason: str = '', ip: str = '') -> dict:
    allowed = {'confirmed', 'waitlisted', 'cancelled', 'rejected', 'pending_verification'}
    st = new_status.strip().lower()
    if st not in allowed:
        return {'ok': False, 'error': f'Invalid registration status: {st}'}
    try:
        conn = db_migrator.get_conn()
        with conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT r.*, e.title AS event_title FROM public.event_registrations r JOIN public.events e ON e.id = r.event_uuid WHERE r.id = %s FOR UPDATE OF r",
                    (reg_id,),
                )
                reg = cur.fetchone()
                if not reg:
                    return {'ok': False, 'error': 'Registration not found'}
                old_st = reg['status']
                cur.execute(
                    """
                    UPDATE public.event_registrations
                    SET status = %s, confirmed_at = CASE WHEN %s = 'confirmed' THEN COALESCE(confirmed_at, NOW()) ELSE confirmed_at END, updated_at = NOW()
                    WHERE id = %s
                    """,
                    (st, st, reg_id),
                )
                if st == 'confirmed':
                    ticket_service.issue_ticket_for_registration_tx(cur, reg_id)
                elif st in ('cancelled', 'rejected'):
                    cur.execute("UPDATE public.tickets SET status = 'revoked', revoked_at = NOW(), revoked_reason = %s WHERE registration_id = %s", (reason[:200], reg_id))

                _record_status(cur, 'registration', reg_id, 'status', old_st, st, str(actor['id']), reason)
                security_utils.record_audit_log(
                    cur, str(actor['id']), actor.get('role', ''), 'registration.status_update', 'registration', reg_id,
                    {'old': old_st, 'new': st, 'reason': reason[:200]}, ip,
                )
        conn.close()
        return {'ok': True}
    except Exception as e:
        return {'ok': False, 'error': str(e)}
