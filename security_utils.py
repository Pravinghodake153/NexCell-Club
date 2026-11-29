"""
security_utils.py — Centralized RBAC, CSRF, Audit Logging, and Signed File URLs
==============================================================================
"""

import hashlib
import hmac
import json
import os
import secrets
import time
from datetime import datetime
from typing import Any, Iterable, Optional
from urllib.parse import urlparse

import auth_service

STAFF_ROLES = {'reviewer', 'checkin', 'admin', 'superadmin'}
ADMIN_ROLES = {'admin', 'superadmin'}
REVIEWER_ROLES = {'reviewer', 'admin', 'superadmin'}
CHECKIN_ROLES = {'checkin', 'admin', 'superadmin'}

_EPHEMERAL_SECRET = secrets.token_hex(32)


def _signing_secret() -> bytes:
    secret = (
        os.environ.get('FILE_SIGNING_SECRET')
        or os.environ.get('SUPABASE_SERVICE_ROLE_KEY')
        or os.environ.get('DATABASE_URL')
        or _EPHEMERAL_SECRET
    )
    return hashlib.sha256(secret.encode('utf-8')).digest()


def json_safe(val: Any) -> Any:
    """Recursively convert datetime and UUID values to JSON-safe primitives."""
    if isinstance(val, datetime):
        return val.isoformat()
    if isinstance(val, dict):
        return {k: json_safe(v) for k, v in val.items()}
    if isinstance(val, list):
        return [json_safe(v) for v in val]
    if type(val).__name__ == 'UUID':
        return str(val)
    return val


def is_safe_return_to(url: str) -> bool:
    """Allow only local relative paths (e.g. /dashboard, /invite?code=...) to prevent open redirects."""
    if not url or not isinstance(url, str):
        return False
    u = url.strip()
    if not u.startswith('/') or u.startswith('//'):
        return False
    parsed = urlparse(u)
    return not parsed.scheme and not parsed.netloc


def is_safe_http_url(url: str) -> bool:
    """Allow empty string or http(s) URLs only (blocks javascript: and data: XSS URLs)."""
    if not url:
        return True
    u = url.strip()
    parsed = urlparse(u)
    return parsed.scheme in ('http', 'https') and bool(parsed.netloc)


def require_auth(handler) -> Optional[dict]:
    """Authenticate request via HTTP-only session cookie. Sends 401 on failure."""
    session = auth_service.get_session_from_request(handler)
    if not session:
        handler._send_json({'ok': False, 'error': 'Authentication required'}, status=401)
        return None
    if session.get('account_state') in ('suspended', 'disabled'):
        handler._send_json({'ok': False, 'error': 'Account is not active'}, status=403)
        return None
    return session


def require_role(handler, allowed_roles: Iterable[str]) -> Optional[dict]:
    """Enforce server-side role check. Sends 401/403 on failure."""
    session = require_auth(handler)
    if not session:
        return None
    role = (session.get('role') or 'member').lower()
    if role not in set(allowed_roles):
        handler._send_json({'ok': False, 'error': 'Insufficient permissions for this action'}, status=403)
        return None
    return session


def require_csrf(handler, session: dict) -> bool:
    """Enforce double-submit CSRF validation on authenticated mutations."""
    if not auth_service.validate_csrf(handler, session):
        handler._send_json({'ok': False, 'error': 'Invalid or missing CSRF token'}, status=403)
        return False
    return True


def sign_file_token(file_id: str, ttl_seconds: int = 600) -> str:
    """Create an HMAC-SHA256 expiring token for private file access."""
    exp = int(time.time()) + max(30, int(ttl_seconds))
    msg = f"{file_id}:{exp}".encode('utf-8')
    sig = hmac.new(_signing_secret(), msg, hashlib.sha256).hexdigest()
    return f"{file_id}.{exp}.{sig}"


def verify_file_token(token: str) -> Optional[str]:
    """Verify an expiring signed file token and return file_id if valid."""
    try:
        parts = str(token).split('.')
        if len(parts) != 3:
            return None
        file_id, exp_str, sig = parts
        exp = int(exp_str)
        if time.time() > exp:
            return None
        expected = hmac.new(_signing_secret(), f"{file_id}:{exp}".encode('utf-8'), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(sig, expected):
            return None
        return file_id
    except Exception:
        return None


def record_audit_log(
    cur,
    actor_id: Optional[str],
    actor_role: str,
    action: str,
    target_type: str = '',
    target_id: str = '',
    details: Optional[dict] = None,
    ip_address: str = '',
) -> None:
    """Insert an immutable audit log record inside the caller's DB transaction."""
    cur.execute(
        """
        INSERT INTO public.audit_logs
            (actor_id, actor_role, action, target_type, target_id, details, ip_address)
        VALUES (%s, %s, %s, %s, %s, %s::jsonb, %s)
        """,
        (
            actor_id,
            (actor_role or '')[:40],
            action[:120],
            target_type[:60],
            str(target_id)[:120],
            json.dumps(json_safe(details or {})),
            ip_address[:64],
        ),
    )
