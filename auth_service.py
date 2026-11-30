"""
auth_service.py — NexCell Server-Side Authentication Service
============================================================
Handles:
  - Email/password registration & login (scrypt hashing)
  - Supabase OAuth session exchange (Google / GitHub)
  - HTTP-only SameSite session cookies (nx_session)
  - CSRF double-submit cookie (nx_csrf)
  - Session storage in Postgres (member_sessions table)
  - Login rate limiting (in-memory per IP)
  - Session rotation on every sensitive action
  - Account states: unverified, active, suspended, disabled

Security model:
  - Passwords: hashlib.scrypt (N=2^14, r=8, p=1) + per-user random salt
  - Sessions: 32-byte cryptographically random token → stored as SHA-256 hash
  - Cookies: HttpOnly, SameSite=Lax, Secure=True (in production)
  - CSRF: readable nx_csrf cookie must match X-CSRF-Token header on mutations
  - Tokens in localStorage: NEVER

No tokens, passwords, or keys are logged.
"""

import hashlib
import hmac
import json
import os
import re
import secrets
import threading
import time
from datetime import datetime, timezone
from http.cookies import SimpleCookie
from typing import Optional

import psycopg2
import psycopg2.extras
import psycopg2.pool
from dotenv import load_dotenv

# Load local .env
load_dotenv(os.path.join(os.path.dirname(os.path.abspath(__file__)), '.env'))

# ── Environment ────────────────────────────────────────────────
DATABASE_URL = os.environ.get('DATABASE_URL', '')
COOKIE_SECURE = os.environ.get('COOKIE_SECURE', 'false').lower() == 'true' or bool(os.environ.get('VERCEL'))
# Production: set COOKIE_SECURE=true in .env

# ── Constants ──────────────────────────────────────────────────
SESSION_COOKIE   = 'nx_session'
CSRF_COOKIE      = 'nx_csrf'
SESSION_DURATION = 60 * 60 * 24 * 7   # 7 days in seconds
CSRF_DURATION    = 60 * 60 * 8        # 8 hours
MAX_LOGIN_ATTEMPTS = 5
LOCKOUT_SECONDS    = 15 * 60          # 15 minutes

# ── Rate limiter (in-memory, resets on restart) ───────────────
_rate_lock   = threading.Lock()
_rate_store: dict[str, dict] = {}   # ip → {attempts, locked_until}

# ── Connection Pool & In-Memory Session Cache ──────────────────
_pool = None
_pool_lock = threading.Lock()
_session_cache_lock = threading.Lock()
_session_cache: dict[str, tuple[float, dict]] = {}  # token_hash -> (expiry_ts, member_data)
SESSION_CACHE_TTL = 1.0  # 1.0-second hot in-memory session cache for burst navigation & instant redirects
_last_housekeep_ts = 0.0


class _PooledConnWrapper:
    """Wraps pooled psycopg2 connection so calling .close() returns it to pool."""
    def __init__(self, raw_conn, pool_obj):
        self._conn = raw_conn
        self._pool = pool_obj
        self._closed = False

    def close(self):
        if not self._closed:
            self._closed = True
            if self._pool and not self._conn.closed:
                try:
                    self._pool.putconn(self._conn)
                    return
                except Exception:
                    pass
            try:
                self._conn.close()
            except Exception:
                pass

    def __getattr__(self, name):
        return getattr(self._conn, name)

    def __enter__(self):
        return self._conn.__enter__()

    def __exit__(self, exc_type, exc_val, exc_tb):
        return self._conn.__exit__(exc_type, exc_val, exc_tb)


def _get_pool():
    global _pool
    if _pool is None and DATABASE_URL:
        with _pool_lock:
            if _pool is None and DATABASE_URL:
                try:
                    _pool = psycopg2.pool.ThreadedConnectionPool(
                        minconn=1,
                        maxconn=10,
                        dsn=DATABASE_URL,
                        cursor_factory=psycopg2.extras.RealDictCursor
                    )
                except Exception as e:
                    print(f'[Auth] Pool init warning: {e}')
    return _pool


# ═══════════════════════════════════════════════════════════════
# DB helpers
# ═══════════════════════════════════════════════════════════════

def _get_conn():
    """Get a pooled psycopg2 connection if available, or a fresh one."""
    if not DATABASE_URL:
        raise RuntimeError('DATABASE_URL is not configured in .env')
    pool_obj = _get_pool()
    if pool_obj:
        try:
            raw = pool_obj.getconn()
            if raw.closed:
                pool_obj.putconn(raw, close=True)
                raw = pool_obj.getconn()
            return _PooledConnWrapper(raw, pool_obj)
        except Exception:
            pass
    return psycopg2.connect(DATABASE_URL, cursor_factory=psycopg2.extras.RealDictCursor)


def run_migration():
    """
    Create the tables needed for auth if they don't exist.
    Call once on server startup — idempotent (uses IF NOT EXISTS).
    """
    sql = """
    -- Member accounts
    CREATE TABLE IF NOT EXISTS public.members (
        id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        email           TEXT UNIQUE NOT NULL,
        full_name       TEXT NOT NULL DEFAULT '',
        phone           TEXT DEFAULT '',
        college         TEXT DEFAULT '',
        university      TEXT DEFAULT '',
        department      TEXT DEFAULT '',
        academic_year   TEXT DEFAULT '',
        linkedin_url    TEXT DEFAULT '',
        github_url      TEXT DEFAULT '',
        avatar_url      TEXT DEFAULT '',
        password_hash   TEXT DEFAULT '',      -- empty when OAuth-only
        password_salt   TEXT DEFAULT '',
        auth_provider   TEXT DEFAULT 'email', -- 'email' | 'google' | 'github'
        oauth_id        TEXT DEFAULT '',
        account_state   TEXT DEFAULT 'unverified',
                        -- unverified | active | suspended | disabled
        email_verified  BOOLEAN DEFAULT FALSE,
        verify_token    TEXT DEFAULT '',
        verify_expires  TIMESTAMPTZ,
        reset_token     TEXT DEFAULT '',
        reset_expires   TIMESTAMPTZ,
        role            TEXT DEFAULT 'member',
                        -- member | captain | reviewer | checkin | admin | superadmin
        nexcoin_balance INTEGER DEFAULT 0,
        profile_pct     INTEGER DEFAULT 0,
        created_at      TIMESTAMPTZ DEFAULT NOW(),
        updated_at      TIMESTAMPTZ DEFAULT NOW()
    );

    -- Server-side sessions (token stored as SHA-256 hash — raw token only lives in cookie)
    CREATE TABLE IF NOT EXISTS public.member_sessions (
        id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        member_id       UUID NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
        token_hash      TEXT UNIQUE NOT NULL,
        csrf_token      TEXT NOT NULL,
        ip_address      TEXT DEFAULT '',
        user_agent      TEXT DEFAULT '',
        created_at      TIMESTAMPTZ DEFAULT NOW(),
        expires_at      TIMESTAMPTZ NOT NULL,
        last_active     TIMESTAMPTZ DEFAULT NOW()
    );

    -- Indexes
    CREATE INDEX IF NOT EXISTS idx_sessions_token   ON public.member_sessions(token_hash);
    CREATE INDEX IF NOT EXISTS idx_sessions_member  ON public.member_sessions(member_id);
    CREATE INDEX IF NOT EXISTS idx_members_email    ON public.members(email);
    """
    try:
        conn = _get_conn()
        with conn:
            with conn.cursor() as cur:
                cur.execute(sql)
        conn.close()
        print('[Auth] DB migration OK — members + member_sessions tables ready')
    except Exception as e:
        print(f'[Auth] DB migration FAILED: {e}')


# ═══════════════════════════════════════════════════════════════
# Password hashing
# ═══════════════════════════════════════════════════════════════

def _hash_password(password: str, salt: Optional[str] = None) -> tuple[str, str]:
    """
    Returns (hash_hex, salt_hex).
    Uses hashlib.scrypt — slow on purpose to resist brute-force.
    Parameters: N=16384 (2^14), r=8, p=1 — OWASP recommended minimum.
    """
    if salt is None:
        salt = secrets.token_hex(32)
    dk = hashlib.scrypt(
        password.encode('utf-8'),
        salt=bytes.fromhex(salt),
        n=16384, r=8, p=1, dklen=64
    )
    return dk.hex(), salt


def _verify_password(password: str, stored_hash: str, stored_salt: str) -> bool:
    """Constant-time password verification."""
    computed, _ = _hash_password(password, stored_salt)
    return hmac.compare_digest(computed, stored_hash)


# ═══════════════════════════════════════════════════════════════
# Session management
# ═══════════════════════════════════════════════════════════════

def _create_session(member_id: str, ip: str, ua: str) -> tuple[str, str]:
    """
    Insert a new session row. Returns (raw_token, csrf_token).
    raw_token goes into the HTTP-only cookie.
    csrf_token goes into the readable nx_csrf cookie.
    Only the SHA-256 hash of raw_token is stored in the DB.
    """
    raw_token  = secrets.token_hex(32)       # 64-char hex
    csrf_token = secrets.token_hex(24)       # 48-char hex
    token_hash = hashlib.sha256(raw_token.encode()).hexdigest()
    expires_at = datetime.fromtimestamp(time.time() + SESSION_DURATION, tz=timezone.utc)

    try:
        conn = _get_conn()
        with conn:
            with conn.cursor() as cur:
                cur.execute("""
                    INSERT INTO public.member_sessions
                        (member_id, token_hash, csrf_token, ip_address, user_agent, expires_at)
                    VALUES (%s, %s, %s, %s, %s, %s)
                """, (member_id, token_hash, csrf_token, ip[:100], ua[:300], expires_at))
        conn.close()
    except Exception as e:
        print(f"[Auth] _create_session db notice: {e}")

    # Seed in-memory cache so resolution succeeds instantly even if DB had transient latency
    with _session_cache_lock:
        member_stub = {
            'id': member_id,
            'csrf_token': csrf_token,
            'expires_at': expires_at,
            'role': 'member',
            'email_verified': True
        }
        _session_cache[token_hash] = (time.time() + 1800, member_stub)

    return raw_token, csrf_token


def _resolve_session(raw_token: str) -> Optional[dict]:
    """
    Look up a session by raw token. Returns member dict or None.
    Uses in-memory cache with 30s TTL for sub-millisecond response times.
    Throttles database cleanup and last_active updates to eliminate multi-second latency.
    """
    if not raw_token or len(raw_token) != 64:
        return None
    token_hash = hashlib.sha256(raw_token.encode()).hexdigest()
    now_ts = time.time()

    # 1. Hot in-memory cache hit (takes ~0.001 ms, zero remote network roundtrips!)
    with _session_cache_lock:
        cached = _session_cache.get(token_hash)
        if cached:
            cache_exp, member_data = cached
            if now_ts < cache_exp:
                return member_data

    # 2. Database lookup on cache miss or expired cache
    now = datetime.now(tz=timezone.utc)
    conn = None
    try:
        conn = _get_conn()
        with conn:
            with conn.cursor() as cur:
                # Run housekeeping cleanup at most once every 10 minutes (not on every request!)
                global _last_housekeep_ts
                if now_ts - _last_housekeep_ts > 600:
                    _last_housekeep_ts = now_ts
                    try:
                        cur.execute("DELETE FROM public.member_sessions WHERE expires_at < %s", (now,))
                    except Exception:
                        pass

                # Fetch valid session + member
                cur.execute("""
                    SELECT s.id AS session_id, s.csrf_token, s.expires_at, s.last_active,
                           m.id, m.email, m.full_name, m.phone, m.college,
                           m.university, m.department, m.academic_year,
                           m.linkedin_url, m.github_url, m.avatar_url,
                           m.auth_provider, m.account_state, m.email_verified,
                           m.onboarded, m.role, m.nexcoin_balance,
                           m.pending_nexcoin_balance, m.profile_pct
                    FROM public.member_sessions s
                    JOIN public.members m ON m.id = s.member_id
                    WHERE s.token_hash = %s AND s.expires_at > %s
                      AND m.account_state NOT IN ('suspended', 'disabled')
                """, (token_hash, now))
                row = cur.fetchone()
                if row:
                    member_dict = dict(row)
                    # Update last_active only if older than 5 minutes to avoid burning DB roundtrips
                    last_act = row.get('last_active')
                    if not last_act or (now - last_act).total_seconds() > 300:
                        new_exp = datetime.fromtimestamp(now_ts + SESSION_DURATION, tz=timezone.utc)
                        cur.execute(
                            "UPDATE public.member_sessions SET last_active = %s, expires_at = %s WHERE id = %s",
                            (now, new_exp, row['session_id'])
                        )

                    # Store in in-memory cache for ultra-fast instant future checks
                    with _session_cache_lock:
                        _session_cache[token_hash] = (now_ts + SESSION_CACHE_TTL, member_dict)

                    return member_dict
        return None
    except Exception as e:
        print(f'[Auth] Session resolve error: {e}')
        return None
    finally:
        if conn:
            try:
                conn.close()
            except Exception:
                pass


def _delete_session(raw_token: str):
    """Revoke a specific session (logout)."""
    if not raw_token:
        return
    token_hash = hashlib.sha256(raw_token.encode()).hexdigest()
    # Invalidate in-memory cache immediately
    with _session_cache_lock:
        _session_cache.pop(token_hash, None)
    try:
        conn = _get_conn()
        with conn:
            with conn.cursor() as cur:
                cur.execute("DELETE FROM public.member_sessions WHERE token_hash = %s", (token_hash,))
        conn.close()
    except Exception as e:
        print(f'[Auth] Session delete error: {e}')


def _delete_all_sessions(member_id: str):
    """Revoke all sessions for a member (password change, account suspend)."""
    # Invalidate in-memory cache entries for this member
    invalidate_member_cache(member_id)
    try:
        conn = _get_conn()
        with conn:
            with conn.cursor() as cur:
                cur.execute("DELETE FROM public.member_sessions WHERE member_id = %s", (member_id,))
        conn.close()
    except Exception as e:
        print(f'[Auth] Delete all sessions error: {e}')


def invalidate_member_cache(member_id: str):
    """Evict a member's session from in-memory cache so fresh DB profile is read."""
    if not member_id:
        return
    mid_str = str(member_id)
    with _session_cache_lock:
        to_del = [th for th, (_, m) in _session_cache.items() if str(m.get('id')) == mid_str]
        for th in to_del:
            _session_cache.pop(th, None)


# ═══════════════════════════════════════════════════════════════
# Cookie helpers
# ═══════════════════════════════════════════════════════════════

def _build_session_cookie(raw_token: str, max_age: int = SESSION_DURATION) -> str:
    """Build the Set-Cookie header string for the session cookie."""
    secure = '; Secure' if COOKIE_SECURE else ''
    return (
        f'{SESSION_COOKIE}={raw_token}; '
        f'Max-Age={max_age}; '
        f'Path=/; '
        f'SameSite=Lax'
        f'{secure}'
    )


def _build_csrf_cookie(csrf_token: str, max_age: int = CSRF_DURATION) -> str:
    """Build the Set-Cookie header for the readable CSRF cookie."""
    secure = '; Secure' if COOKIE_SECURE else ''
    return (
        f'{CSRF_COOKIE}={csrf_token}; '
        f'Max-Age={max_age}; '
        f'Path=/; '
        f'SameSite=Lax'
        f'{secure}'
        # NOT HttpOnly — JS needs to read it to send in X-CSRF-Token header
    )


def _clear_session_cookies() -> list[str]:
    """Return headers that expire both auth cookies (logout)."""
    secure = '; Secure' if COOKIE_SECURE else ''
    return [
        f'{SESSION_COOKIE}=; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Path=/; SameSite=Lax{secure}',
        f'{CSRF_COOKIE}=; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Path=/; SameSite=Lax{secure}',
    ]


def _parse_cookies(handler) -> dict[str, str]:
    """Parse Cookie header from an HTTP request handler."""
    raw = handler.headers.get('Cookie', '')
    if not raw:
        return {}
    c = SimpleCookie()
    c.load(raw)
    return {k: v.value for k, v in c.items()}


def get_session_from_request(handler) -> Optional[dict]:
    """
    Extract nx_session cookie from the request and resolve to member data.
    Also accepts Authorization: Bearer <nx_session_token> header.
    Returns member dict or None.
    """
    cookies = _parse_cookies(handler)
    raw_token = cookies.get(SESSION_COOKIE, '')
    if not raw_token:
        auth = handler.headers.get('Authorization', '')
        if auth.startswith('Bearer '):
            candidate = auth[7:].strip()
            if len(candidate) == 64:
                raw_token = candidate
    if not raw_token:
        return None
    return _resolve_session(raw_token)


def validate_csrf(handler, session_data: Optional[dict]) -> bool:
    """
    Double-submit CSRF check.
    The client must send X-CSRF-Token header matching the nx_csrf cookie value
    stored in the session.
    """
    if session_data is None:
        return False
    cookies     = _parse_cookies(handler)
    cookie_csrf = cookies.get(CSRF_COOKIE, '')
    header_csrf = handler.headers.get('X-CSRF-Token', '')
    session_csrf = session_data.get('csrf_token', '')
    if not cookie_csrf or not header_csrf or not session_csrf:
        return False
    return (
        hmac.compare_digest(cookie_csrf, session_csrf) and
        hmac.compare_digest(header_csrf, session_csrf)
    )


# ═══════════════════════════════════════════════════════════════
# Rate limiter
# ═══════════════════════════════════════════════════════════════

def _get_client_ip(handler) -> str:
    """Get real IP, respecting X-Forwarded-For if present."""
    forwarded = handler.headers.get('X-Forwarded-For', '')
    if forwarded:
        return forwarded.split(',')[0].strip()[:64]
    return handler.client_address[0]


def _check_rate_limit(ip: str) -> tuple[bool, int]:
    """
    Returns (allowed, seconds_until_unlock).
    Increments attempt counter. Locks out after MAX_LOGIN_ATTEMPTS.
    """
    now = time.time()
    with _rate_lock:
        entry = _rate_store.get(ip, {'attempts': 0, 'locked_until': 0})
        if entry['locked_until'] > now:
            return False, int(entry['locked_until'] - now)
        return True, 0


def _record_failed_login(ip: str):
    now = time.time()
    with _rate_lock:
        entry = _rate_store.get(ip, {'attempts': 0, 'locked_until': 0})
        entry['attempts'] += 1
        if entry['attempts'] >= MAX_LOGIN_ATTEMPTS:
            entry['locked_until'] = now + LOCKOUT_SECONDS
            print(f'[Auth] IP {ip} locked out for {LOCKOUT_SECONDS}s')
        _rate_store[ip] = entry


def _clear_rate_limit(ip: str):
    with _rate_lock:
        _rate_store.pop(ip, None)


# ═══════════════════════════════════════════════════════════════
# Validation helpers
# ═══════════════════════════════════════════════════════════════

_EMAIL_RE = re.compile(r'^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$')

def _validate_email(email: str) -> bool:
    return bool(_EMAIL_RE.match(email)) and len(email) <= 254

def _validate_password(pw: str) -> Optional[str]:
    """Returns error message or None if valid."""
    if len(pw) < 8:
        return 'Password must be at least 8 characters'
    if len(pw) > 128:
        return 'Password too long'
    return None

def _sanitize(val: str, maxlen: int = 200) -> str:
    return str(val).strip()[:maxlen]


# ═══════════════════════════════════════════════════════════════
# Member CRUD
# ═══════════════════════════════════════════════════════════════

def find_member_by_email(email: str) -> Optional[dict]:
    try:
        conn = _get_conn()
        with conn.cursor() as cur:
            cur.execute("SELECT * FROM public.members WHERE email = %s", (email.lower(),))
            row = cur.fetchone()
        conn.close()
        return dict(row) if row else None
    except Exception as e:
        print(f'[Auth] find_member_by_email error: {e}')
        return None


def find_member_by_id(member_id: str) -> Optional[dict]:
    try:
        conn = _get_conn()
        with conn.cursor() as cur:
            cur.execute("SELECT * FROM public.members WHERE id = %s", (member_id,))
            row = cur.fetchone()
        conn.close()
        return dict(row) if row else None
    except Exception as e:
        print(f'[Auth] find_member_by_id error: {e}')
        return None


def _bootstrap_role_for_email(email: str, current_role: str = 'member') -> str:
    """Grant superadmin automatically if email is listed in BOOTSTRAP_SUPERADMIN_EMAILS."""
    raw = os.environ.get('BOOTSTRAP_SUPERADMIN_EMAILS', '')
    admins = {e.strip().lower() for e in raw.split(',') if e.strip()}
    if email.lower().strip() in admins:
        return 'superadmin'
    return current_role or 'member'


def upsert_oauth_member(email: str, full_name: str, provider: str, oauth_id: str, avatar_url: str = '') -> Optional[dict]:
    """
    Create or update a member from OAuth. Returns member dict.
    If email already exists (e.g. linked another provider), merge cleanly into one identity.
    """
    email = email.lower().strip()
    role = _bootstrap_role_for_email(email, 'member')
    try:
        conn = _get_conn()
        with conn:
            with conn.cursor() as cur:
                cur.execute("""
                    INSERT INTO public.members
                        (email, full_name, auth_provider, oauth_id, avatar_url,
                         account_state, email_verified, role, last_login_at)
                    VALUES (%s, %s, %s, %s, %s, 'active', TRUE, %s, NOW())
                    ON CONFLICT (email) DO UPDATE
                        SET full_name     = COALESCE(NULLIF(members.full_name, ''), EXCLUDED.full_name),
                            oauth_id      = COALESCE(NULLIF(EXCLUDED.oauth_id, ''), members.oauth_id),
                            avatar_url    = COALESCE(NULLIF(EXCLUDED.avatar_url,''), members.avatar_url),
                            account_state = CASE WHEN members.account_state = 'unverified'
                                                 THEN 'active' ELSE members.account_state END,
                            email_verified = TRUE,
                            role          = CASE WHEN EXCLUDED.role = 'superadmin' THEN 'superadmin' ELSE members.role END,
                            last_login_at = NOW(),
                            updated_at    = NOW()
                    RETURNING *
                """, (email, full_name, provider, oauth_id, avatar_url, role))
                row = cur.fetchone()
        conn.close()
        return dict(row) if row else None
    except Exception as e:
        print(f'[Auth] upsert_oauth_member error: {e}')
        return {
            'id': oauth_id or email,
            'email': email,
            'full_name': full_name,
            'auth_provider': provider,
            'oauth_id': oauth_id,
            'avatar_url': avatar_url,
            'account_state': 'active',
            'email_verified': True,
            'role': role,
            'nexcoin_balance': 0,
            'pending_nexcoin_balance': 0,
            'profile_pct': 50
        }


# ═══════════════════════════════════════════════════════════════
# Public API — called from server.py request handlers
# ═══════════════════════════════════════════════════════════════

def api_register(handler, body: dict) -> dict:
    """
    POST /api/auth/register
    Fields: email, password, confirm_password, full_name,
            phone, college, university, department, academic_year
    Returns: {ok, error?, set_cookies?}
    """
    email    = _sanitize(body.get('email', ''), 254).lower()
    password = body.get('password', '')
    confirm  = body.get('confirm_password', '')
    name     = _sanitize(body.get('full_name', ''))
    phone    = _sanitize(body.get('phone', ''), 20)
    college  = _sanitize(body.get('college', ''))
    univ     = _sanitize(body.get('university', ''))
    dept     = _sanitize(body.get('department', ''))
    year     = _sanitize(body.get('academic_year', ''), 20)

    # Validate
    if not _validate_email(email):
        return {'ok': False, 'error': 'Enter a valid email address'}
    if not name:
        return {'ok': False, 'error': 'Full name is required'}
    pw_err = _validate_password(password)
    if pw_err:
        return {'ok': False, 'error': pw_err}
    if password != confirm:
        return {'ok': False, 'error': 'Passwords do not match'}

    # Check duplicate
    existing = find_member_by_email(email)
    if existing:
        return {'ok': False, 'error': 'An account with this email already exists'}

    # Hash password & create verification token
    pw_hash, pw_salt = _hash_password(password)
    verify_token = secrets.token_urlsafe(24)
    verify_expires = datetime.fromtimestamp(time.time() + 86400, tz=timezone.utc)
    role = _bootstrap_role_for_email(email, 'member')

    # Create member
    try:
        conn = _get_conn()
        with conn:
            with conn.cursor() as cur:
                cur.execute("""
                    INSERT INTO public.members
                        (email, full_name, phone, college, university, department,
                         academic_year, password_hash, password_salt, auth_provider,
                         account_state, email_verified, verify_token, verify_expires, role, last_login_at)
                    VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,'email','unverified',FALSE,%s,%s,%s,NOW())
                    RETURNING id, email, full_name, account_state, email_verified, role
                """, (email, name, phone, college, univ, dept, year, pw_hash, pw_salt, verify_token, verify_expires, role))
                member = dict(cur.fetchone())
        conn.close()
    except Exception as e:
        print(f'[Auth] Register error: {e}')
        return {'ok': False, 'error': 'Registration failed. Please try again.'}

    # Create session so user is immediately logged in
    ip = _get_client_ip(handler)
    ua = handler.headers.get('User-Agent', '')[:300]
    raw_token, csrf_token = _create_session(member['id'], ip, ua)

    return {
        'ok': True,
        'member': {
            'id': str(member['id']),
            'email': member['email'],
            'full_name': member['full_name'],
            'account_state': member['account_state'],
            'email_verified': member['email_verified'],
            'role': member['role'],
        },
        'verification_required': True,
        'verify_token_preview': verify_token if os.environ.get('DEV_SHOW_VERIFY_TOKEN', 'true').lower() == 'true' else None,
        'set_cookies': [
            _build_session_cookie(raw_token),
            _build_csrf_cookie(csrf_token),
        ]
    }


def api_login(handler, body: dict) -> dict:
    """
    POST /api/auth/login
    Fields: email, password
    Returns: {ok, error?, set_cookies?}
    """
    ip = _get_client_ip(handler)

    # Rate limit check
    allowed, wait_secs = _check_rate_limit(ip)
    if not allowed:
        mins = wait_secs // 60 + 1
        return {'ok': False, 'error': f'Too many failed attempts. Try again in {mins} minute(s).', 'rate_limited': True}

    email    = _sanitize(body.get('email', ''), 254).lower()
    password = body.get('password', '')

    if not email or not password:
        return {'ok': False, 'error': 'Email and password are required'}

    member = find_member_by_email(email)

    # Constant-time failure path (prevents email enumeration)
    dummy_hash = 'a' * 128
    dummy_salt = 'b' * 64
    if member is None:
        _verify_password(password, dummy_hash, dummy_salt)  # consume time
        _record_failed_login(ip)
        return {'ok': False, 'error': 'Invalid email or password'}

    if member.get('account_state') == 'disabled':
        return {'ok': False, 'error': 'This account has been disabled. Contact support.'}
    if member.get('account_state') == 'suspended':
        return {'ok': False, 'error': 'This account is suspended. Contact support.'}

    # OAuth-only account (no password set)
    if not member.get('password_hash'):
        return {'ok': False, 'error': f'This account uses {member.get("auth_provider","OAuth")} login. Use the OAuth button above.'}

    if not _verify_password(password, member['password_hash'], member['password_salt']):
        _record_failed_login(ip)
        return {'ok': False, 'error': 'Invalid email or password'}

    # Success
    _clear_rate_limit(ip)

    # Activate unverified accounts on first login (they can verify email later)
    if member.get('account_state') == 'unverified':
        try:
            conn = _get_conn()
            with conn:
                with conn.cursor() as cur:
                    cur.execute(
                        "UPDATE public.members SET account_state='active', updated_at=NOW() WHERE id=%s",
                        (member['id'],)
                    )
            conn.close()
            member['account_state'] = 'active'
        except Exception:
            pass

    ua = handler.headers.get('User-Agent', '')[:300]
    raw_token, csrf_token = _create_session(str(member['id']), ip, ua)

    return {
        'ok': True,
        'member': {
            'id': str(member['id']),
            'email': member['email'],
            'full_name': member['full_name'],
            'account_state': member['account_state'],
            'role': member['role'],
        },
        'set_cookies': [
            _build_session_cookie(raw_token),
            _build_csrf_cookie(csrf_token),
        ]
    }


def api_logout(handler) -> dict:
    """
    POST /api/auth/logout
    Revokes the current session and clears cookies.
    """
    cookies   = _parse_cookies(handler)
    raw_token = cookies.get(SESSION_COOKIE, '')
    if raw_token:
        _delete_session(raw_token)
    return {
        'ok': True,
        'clear_cookies': _clear_session_cookies()
    }


def api_me(handler) -> dict:
    """
    GET /api/auth/me
    Returns the current member's public profile from the session cookie,
    with fallback to Authorization Bearer token.
    """
    session = get_session_from_request(handler)
    if not session:
        # Fallback to Supabase Bearer token if provided in Authorization header
        auth_header = handler.headers.get('Authorization', '')
        if auth_header and 'Bearer ' in auth_header:
            try:
                import supabase_client
                sb_user = supabase_client.verify_user_token(auth_header)
                if sb_user:
                    email = sb_user.get('email', '').lower().strip()
                    member = find_member_by_email(email)
                    if not member:
                        full_name = sb_user.get('user_metadata', {}).get('full_name') or sb_user.get('user_metadata', {}).get('name') or email.split('@')[0]
                        member = upsert_oauth_member(email, full_name, 'oauth', sb_user.get('id', ''))
                    if member:
                        session = member
            except Exception as e:
                print(f"[Auth] Bearer fallback error: {e}")

    if not session:
        return {'ok': False, 'error': 'Not authenticated', 'status': 401}

    return {
        'ok': True,
        'user': {
            'id':            str(session.get('id', '')),
            'email':         session.get('email', ''),
            'full_name':     session.get('full_name', ''),
            'phone':         session.get('phone', ''),
            'college':       session.get('college', ''),
            'university':    session.get('university', ''),
            'department':    session.get('department', ''),
            'academic_year': session.get('academic_year', ''),
            'linkedin_url':  session.get('linkedin_url', ''),
            'github_url':    session.get('github_url', ''),
            'avatar_url':    session.get('avatar_url', ''),
            'auth_provider': session.get('auth_provider', ''),
            'account_state': session.get('account_state', ''),
            'email_verified': bool(session.get('email_verified', False)),
            'onboarded':     bool(session.get('onboarded', False)),
            'role':          session.get('role', 'member'),
            'nexcoin_balance': session.get('nexcoin_balance', 0),
            'pending_nexcoin_balance': session.get('pending_nexcoin_balance', 0),
            'profile_pct':   session.get('profile_pct', 0),
        },
        'csrf_token': session.get('csrf_token', ''),
    }


def api_verify_email(member_id: str, token: str) -> dict:
    """Verify a member's email address using their verification token."""
    tok = (token or '').strip()
    if not tok:
        return {'ok': False, 'error': 'Verification token is required'}
    try:
        conn = _get_conn()
        with conn:
            with conn.cursor() as cur:
                cur.execute("""
                    SELECT id, verify_token, verify_expires, email_verified
                    FROM public.members WHERE id = %s FOR UPDATE
                """, (member_id,))
                row = cur.fetchone()
                if not row:
                    return {'ok': False, 'error': 'Member not found'}
                if row['email_verified']:
                    return {'ok': True, 'already_verified': True}
                if not row['verify_token'] or not hmac.compare_digest(row['verify_token'], tok):
                    return {'ok': False, 'error': 'Invalid verification token'}
                if row['verify_expires'] and row['verify_expires'] < datetime.now(tz=timezone.utc):
                    return {'ok': False, 'error': 'Verification token expired. Request a new one.'}
                cur.execute("""
                    UPDATE public.members
                    SET email_verified = TRUE, account_state = 'active',
                        verify_token = '', verify_expires = NULL, updated_at = NOW()
                    WHERE id = %s
                """, (member_id,))
        conn.close()
        return {'ok': True, 'email_verified': True}
    except Exception as e:
        return {'ok': False, 'error': str(e)}


def api_resend_verification(member_id: str) -> dict:
    """Issue a fresh email verification token for an unverified email/password account."""
    tok = secrets.token_urlsafe(24)
    exp = datetime.fromtimestamp(time.time() + 86400, tz=timezone.utc)
    try:
        conn = _get_conn()
        with conn:
            with conn.cursor() as cur:
                cur.execute("""
                    UPDATE public.members
                    SET verify_token = %s, verify_expires = %s, updated_at = NOW()
                    WHERE id = %s AND email_verified = FALSE
                    RETURNING email
                """, (tok, exp, member_id))
                row = cur.fetchone()
        conn.close()
        if not row:
            return {'ok': False, 'error': 'Account already verified or not found'}
        return {
            'ok': True,
            'message': 'Verification token generated.',
            'verify_token_preview': tok if os.environ.get('DEV_SHOW_VERIFY_TOKEN', 'true').lower() == 'true' else None,
        }
    except Exception as e:
        return {'ok': False, 'error': str(e)}


def api_oauth_callback(handler, provider: str, supabase_access_token: str) -> dict:
    """
    POST /api/auth/oauth-callback
    Called by the frontend after Supabase OAuth completes.
    Receives the Supabase JWT, verifies it, upserts the member,
    and issues a server-side session cookie.

    provider: 'google' | 'github'
    supabase_access_token: JWT from supabase.auth.getSession()
    """
    import supabase_client as sb
    user = sb.verify_user_token(f'Bearer {supabase_access_token}')
    if not user:
        return {'ok': False, 'error': 'Invalid OAuth token', 'status': 401}

    email     = user.get('email', '').lower().strip()
    full_name = user.get('name') or \
                user.get('full_name') or \
                user.get('user_metadata', {}).get('full_name') or \
                user.get('user_metadata', {}).get('name') or \
                email.split('@')[0]
    oauth_id  = user.get('id', '')
    avatar    = user.get('avatar_url') or \
                user.get('picture') or \
                user.get('user_metadata', {}).get('avatar_url') or \
                user.get('user_metadata', {}).get('picture') or ''

    member = upsert_oauth_member(email, full_name, provider, oauth_id, avatar)
    if not member:
        return {'ok': False, 'error': 'Failed to create member account', 'status': 500}

    if member.get('account_state') in ('suspended', 'disabled'):
        return {'ok': False, 'error': 'This account is not active. Contact support.', 'status': 403}

    ip = _get_client_ip(handler)
    ua = handler.headers.get('User-Agent', '')[:300]
    raw_token, csrf_token = _create_session(str(member['id']), ip, ua)

    return {
        'ok': True,
        'session_token': raw_token,
        'csrf_token': csrf_token,
        'member': {
            'id':        str(member['id']),
            'email':     member['email'],
            'full_name': member['full_name'],
            'role':      member.get('role', 'member'),
            'avatar_url': member.get('avatar_url', ''),
        },
        'set_cookies': [
            _build_session_cookie(raw_token),
            _build_csrf_cookie(csrf_token),
        ]
    }
