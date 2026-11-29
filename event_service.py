"""
event_service.py — Central Canonical Event Management
=====================================================
Single source of truth for events, deadlines (Asia/Kolkata default),
team size limits, payment rules, and form linkage.
"""

from datetime import datetime, timezone
from typing import Optional
import re
import db_migrator
import security_utils


VALID_STATUSES = {
    'draft', 'upcoming', 'registration_open', 'registration_closed',
    'in_progress', 'completed', 'cancelled',
}
VALID_PARTICIPATION = {'individual', 'team', 'both'}
VALID_FEE_MODES = {'free', 'per_team', 'per_member'}


def _slugify(val: str) -> str:
    s = re.sub(r'[^a-z0-9\-]+', '-', (val or '').strip().lower()).strip('-')
    return s or 'event'


def _parse_ts(val: Optional[str]) -> Optional[str]:
    if not val:
        return None
    return str(val).strip()


def list_events(include_drafts: bool = False) -> dict:
    try:
        conn = db_migrator.get_conn()
        with conn.cursor() as cur:
            if include_drafts:
                cur.execute("SELECT * FROM public.events ORDER BY event_start ASC NULLS LAST, created_at DESC")
            else:
                cur.execute("SELECT * FROM public.events WHERE status <> 'draft' ORDER BY event_start ASC NULLS LAST, created_at DESC")
            rows = [security_utils.json_safe(dict(r)) for r in cur.fetchall()]
        conn.close()
        return {'ok': True, 'events': rows}
    except Exception as e:
        return {'ok': False, 'error': str(e)}


def get_event(event_id_or_slug: str) -> Optional[dict]:
    if not event_id_or_slug:
        return None
    key = str(event_id_or_slug).strip()
    try:
        conn = db_migrator.get_conn()
        with conn.cursor() as cur:
            cur.execute(
                "SELECT * FROM public.events WHERE id::text = %s OR slug = %s LIMIT 1",
                (key, key),
            )
            row = cur.fetchone()
        conn.close()
        return security_utils.json_safe(dict(row)) if row else None
    except Exception:
        return None


def get_default_event() -> Optional[dict]:
    try:
        conn = db_migrator.get_conn()
        with conn.cursor() as cur:
            cur.execute("""
                SELECT * FROM public.events
                WHERE status IN ('registration_open', 'in_progress', 'upcoming')
                ORDER BY (slug = 'ideathon-2026') DESC, created_at ASC
                LIMIT 1
            """)
            row = cur.fetchone()
        conn.close()
        return security_utils.json_safe(dict(row)) if row else None
    except Exception:
        return None


def is_registration_open(event: dict) -> tuple[bool, str]:
    if not event:
        return False, 'Event not found'
    if event.get('status') != 'registration_open':
        return False, f"Registrations are currently {event.get('status', 'closed').replace('_', ' ')}"
    now = datetime.now(tz=timezone.utc)
    reg_open = event.get('registration_open')
    reg_close = event.get('registration_close')
    try:
        if reg_open and datetime.fromisoformat(str(reg_open).replace('Z', '+00:00')) > now:
            return False, 'Registration window has not opened yet'
        if reg_close and datetime.fromisoformat(str(reg_close).replace('Z', '+00:00')) < now:
            return False, 'Registration deadline has passed'
    except Exception:
        pass
    return True, ''


def is_submission_open(event: dict) -> tuple[bool, str]:
    if not event:
        return False, 'Event not found'
    if event.get('status') in ('cancelled', 'completed', 'draft'):
        return False, f"Project submissions are closed ({event.get('status')})"
    now = datetime.now(tz=timezone.utc)
    sub_dl = event.get('submission_deadline')
    try:
        if sub_dl and datetime.fromisoformat(str(sub_dl).replace('Z', '+00:00')) < now:
            return False, 'Project submission deadline has passed'
    except Exception:
        pass
    return True, ''


def upsert_event(actor: dict, data: dict, event_id: Optional[str] = None, ip: str = '') -> dict:
    title = str(data.get('title', '')).strip()[:160]
    if not title:
        return {'ok': False, 'error': 'Event title is required'}

    slug = _slugify(data.get('slug') or title)[:80]
    status = str(data.get('status', 'draft')).strip().lower()
    if status not in VALID_STATUSES:
        return {'ok': False, 'error': f'Invalid event status: {status}'}

    ptype = str(data.get('participation_type', 'team')).strip().lower()
    if ptype not in VALID_PARTICIPATION:
        return {'ok': False, 'error': f'Invalid participation_type: {ptype}'}

    fee_mode = str(data.get('fee_mode', 'free')).strip().lower()
    if fee_mode not in VALID_FEE_MODES:
        fee_mode = 'free'

    min_sz = max(1, int(data.get('min_team_size', 1) or 1))
    max_sz = max(min_sz, int(data.get('max_team_size', 5) or 5))
    fee_amount = max(0, int(data.get('fee_amount', 0) or 0))
    payment_required = bool(data.get('payment_required', fee_amount > 0 and fee_mode != 'free'))
    max_regs = max(1, int(data.get('max_registrations', 500) or 500))

    try:
        conn = db_migrator.get_conn()
        with conn:
            with conn.cursor() as cur:
                if event_id:
                    cur.execute(
                        """
                        UPDATE public.events
                        SET slug=%s, title=%s, description=%s, poster_url=%s, category=%s,
                            location=%s, timezone=%s,
                            event_start=%s, event_end=%s,
                            registration_open=%s, registration_close=%s, submission_deadline=%s,
                            verification_start=%s, verification_end=%s,
                            evaluation_start=%s, evaluation_end=%s,
                            status=%s, participation_type=%s, eligibility_rules=%s,
                            min_team_size=%s, max_team_size=%s, allow_individual=%s,
                            allow_multiple_entries=FALSE, allow_draft_before_confirmation=%s,
                            requires_project_submission=%s,
                            requires_prototype=%s, requires_ticket=%s,
                            payment_required=%s, fee_amount=%s, fee_mode=%s, currency=%s,
                            upi_id=%s, payee_name=%s, payment_qr_url=%s,
                            form_id=%s, max_registrations=%s, updated_at=NOW()
                        WHERE id=%s
                        RETURNING *
                        """,
                        (
                            slug, title, str(data.get('description', ''))[:4000],
                            str(data.get('poster_url', ''))[:400], str(data.get('category', 'Ideathon'))[:60],
                            str(data.get('location', 'Mirai Innovation Campus, Bengaluru'))[:200],
                            str(data.get('timezone', 'Asia/Kolkata'))[:60],
                            _parse_ts(data.get('event_start')), _parse_ts(data.get('event_end')),
                            _parse_ts(data.get('registration_open')), _parse_ts(data.get('registration_close')),
                            _parse_ts(data.get('submission_deadline')),
                            _parse_ts(data.get('verification_start')), _parse_ts(data.get('verification_end')),
                            _parse_ts(data.get('evaluation_start')), _parse_ts(data.get('evaluation_end')),
                            status, ptype, str(data.get('eligibility_rules', ''))[:1000],
                            min_sz, max_sz, bool(data.get('allow_individual', ptype in ('individual', 'both'))),
                            bool(data.get('allow_draft_before_confirmation', False)),
                            bool(data.get('requires_project_submission', True)),
                            bool(data.get('requires_prototype', False)),
                            bool(data.get('requires_ticket', True)),
                            payment_required, fee_amount, fee_mode, str(data.get('currency', 'INR'))[:10],
                            str(data.get('upi_id', ''))[:100], str(data.get('payee_name', ''))[:120],
                            str(data.get('payment_qr_url', ''))[:400],
                            data.get('form_id') or None, max_regs, event_id,
                        ),
                    )
                    row = cur.fetchone()
                    if not row:
                        return {'ok': False, 'error': 'Event not found'}
                    action = 'event.update'
                else:
                    cur.execute(
                        """
                        INSERT INTO public.events (
                            slug, title, description, poster_url, category, location, timezone,
                            event_start, event_end, registration_open, registration_close, submission_deadline,
                            verification_start, verification_end, evaluation_start, evaluation_end,
                            status, participation_type, eligibility_rules,
                            min_team_size, max_team_size, allow_individual, allow_multiple_entries,
                            allow_draft_before_confirmation,
                            requires_project_submission, requires_prototype, requires_ticket,
                            payment_required, fee_amount, fee_mode, currency, upi_id, payee_name, payment_qr_url,
                            form_id, max_registrations, created_by
                        ) VALUES (
                            %s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,
                            %s,%s,%s,%s,%s,%s,FALSE,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s
                        )
                        RETURNING *
                        """,
                        (
                            slug, title, str(data.get('description', ''))[:4000],
                            str(data.get('poster_url', ''))[:400], str(data.get('category', 'Ideathon'))[:60],
                            str(data.get('location', 'Mirai Innovation Campus, Bengaluru'))[:200],
                            str(data.get('timezone', 'Asia/Kolkata'))[:60],
                            _parse_ts(data.get('event_start')), _parse_ts(data.get('event_end')),
                            _parse_ts(data.get('registration_open')), _parse_ts(data.get('registration_close')),
                            _parse_ts(data.get('submission_deadline')),
                            _parse_ts(data.get('verification_start')), _parse_ts(data.get('verification_end')),
                            _parse_ts(data.get('evaluation_start')), _parse_ts(data.get('evaluation_end')),
                            status, ptype, str(data.get('eligibility_rules', ''))[:1000],
                            min_sz, max_sz, bool(data.get('allow_individual', ptype in ('individual', 'both'))),
                            bool(data.get('allow_draft_before_confirmation', False)),
                            bool(data.get('requires_project_submission', True)),
                            bool(data.get('requires_prototype', False)),
                            bool(data.get('requires_ticket', True)),
                            payment_required, fee_amount, fee_mode, str(data.get('currency', 'INR'))[:10],
                            str(data.get('upi_id', ''))[:100], str(data.get('payee_name', ''))[:120],
                            str(data.get('payment_qr_url', ''))[:400],
                            data.get('form_id') or None, max_regs, str(actor['id']),
                        ),
                    )
                    row = cur.fetchone()
                    action = 'event.create'

                security_utils.record_audit_log(
                    cur, str(actor['id']), actor.get('role', ''), action, 'event', str(row['id']),
                    {'slug': slug, 'status': status}, ip,
                )
        conn.close()
        return {'ok': True, 'event': security_utils.json_safe(dict(row))}
    except Exception as e:
        return {'ok': False, 'error': str(e)}
