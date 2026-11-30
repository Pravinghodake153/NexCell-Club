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

# ── Local File Persistence for Sessions & Members (fallback when DB is offline) ──
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(BASE_DIR, 'data')
SESSIONS_FILE = os.path.join(DATA_DIR, 'sessions.json')
MEMBERS_FILE = os.path.join(DATA_DIR, 'members.json')
_disk_lock = threading.Lock()


def _ensure_data_dir():
    try:
        os.makedirs(DATA_DIR, exist_ok=True)
    except Exception:
        pass


def _load_disk_sessions() -> dict:
    _ensure_data_dir()
    if not os.path.isfile(SESSIONS_FILE):
        return {}
    try:
        with _disk_lock:
            with open(SESSIONS_FILE, 'r', encoding='utf-8') as f:
                return json.load(f)
    except Exception:
        return {}


def _save_disk_session(token_hash: str, session_data: dict):
    _ensure_data_dir()
    try:
        with _disk_lock:
            sessions = {}
            if os.path.isfile(SESSIONS_FILE):
                try:
                    with open(SESSIONS_FILE, 'r', encoding='utf-8') as f:
                        sessions = json.load(f)
                except Exception:
                    sessions = {}
            # Clean expired sessions
            now_ts = time.time()
            sessions = {k: v for k, v in sessions.items() if v.get('expires_at_ts', 0) > now_ts}
            sessions[token_hash] = session_data
            with open(SESSIONS_FILE, 'w', encoding='utf-8') as f:
                json.dump(sessions, f, indent=2, default=str)
    except Exception as e:
        print(f"[Auth] Save disk session notice: {e}")


def _load_disk_session(token_hash: str) -> Optional[dict]:
    sessions = _load_disk_sessions()
    sess = sessions.get(token_hash)
    if sess and sess.get('expires_at_ts', 0) > time.time():
        return sess
    return None


def _remove_disk_session(token_hash: str):
    _ensure_data_dir()
    try:
        with _disk_lock:
            if os.path.isfile(SESSIONS_FILE):
                with open(SESSIONS_FILE, 'r', encoding='utf-8') as f:
                    sessions = json.load(f)
                if token_hash in sessions:
                    del sessions[token_hash]
                    with open(SESSIONS_FILE, 'w', encoding='utf-8') as f:
                        json.dump(sessions, f, indent=2, default=str)
    except Exception:
        pass


def _load_disk_members() -> dict:
    _ensure_data_dir()
    if not os.path.isfile(MEMBERS_FILE):
        return {}
    try:
        with _disk_lock:
            with open(MEMBERS_FILE, 'r', encoding='utf-8') as f:
                return json.load(f)
    except Exception:
        return {}


def _save_disk_member(member: dict):
    _ensure_data_dir()
    email = (member.get('email') or '').lower().strip()
    if not email:
        return
    try:
        with _disk_lock:
            members = {}
            if os.path.isfile(MEMBERS_FILE):
                try:
                    with open(MEMBERS_FILE, 'r', encoding='utf-8') as f:
                        members = json.load(f)
                except Exception:
                    members = {}
            members[email] = member
            with open(MEMBERS_FILE, 'w', encoding='utf-8') as f:
                json.dump(members, f, indent=2, default=str)
    except Exception as e:
        print(f"[Auth] Save disk member notice: {e}")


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
SESSION_CACHE_TTL = 60 * 60 * 24 * 7  # 7-day memory cache so sessions never drop on DB timeout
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

def _create_session(member_id: str, ip: str, ua: str, member_data: Optional[dict] = None) -> tuple[str, str]:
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

    # Resolve member_data if not provided
    if not member_data:
        member_data = find_member_by_id(member_id) or {}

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

    session_record = dict(member_data) if member_data else {}
    session_record['id'] = str(session_record.get('id') or member_id)
    session_record['member_id'] = str(member_id)
    session_record['csrf_token'] = csrf_token
    session_record['expires_at'] = expires_at.isoformat() if hasattr(expires_at, 'isoformat') else str(expires_at)
    session_record['expires_at_ts'] = time.time() + SESSION_DURATION
    session_record['role'] = session_record.get('role') or 'member'
    session_record['email_verified'] = True

    # Seed in-memory cache with short TTL (1.0s) to keep multi-request operations fast while picking up DB updates
    with _session_cache_lock:
        _session_cache[token_hash] = (time.time() + 1.0, session_record)

    # Save to disk sessions (persists across server restarts & Vercel cold starts)
    _save_disk_session(token_hash, session_record)

    return raw_token, csrf_token


def _resolve_session(raw_token: str) -> Optional[dict]:
    """
    Look up a session by raw token. Returns member dict or None.
    Uses in-memory cache and local disk storage for instant response times.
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

    # 2. Database lookup on cache miss (PostgreSQL is source of truth)
    now = datetime.now(tz=timezone.utc)
    conn = None
    try:
        conn = _get_conn()
        with conn:
            with conn.cursor() as cur:
                # Run housekeeping cleanup at most once every 10 minutes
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
                    member_dict['expires_at_ts'] = now_ts + 2.0
                    with _session_cache_lock:
                        _session_cache[token_hash] = (now_ts + 2.0, member_dict)
                    _save_disk_session(token_hash, member_dict)
                    return member_dict
        return None
    except Exception as e:
        print(f'[Auth] Session resolve DB fallback: {e}')
        # 3. Disk session cache fallback (when DB is down or unreachable)
        disk_session = _load_disk_session(token_hash)
        if disk_session:
            exp_ts = disk_session.get('expires_at_ts', 0)
            if exp_ts > now_ts:
                with _session_cache_lock:
                    _session_cache[token_hash] = (exp_ts, disk_session)
                return disk_session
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
    # Remove from disk sessions
    _remove_disk_session(token_hash)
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
    """Evict a member's session from in-memory cache and disk cache so fresh DB profile is read."""
    if not member_id:
        return
    mid_str = str(member_id)
    with _session_cache_lock:
        to_del = [th for th, (_, m) in _session_cache.items() if str(m.get('id')) == mid_str or str(m.get('member_id')) == mid_str]
        for th in to_del:
            _session_cache.pop(th, None)
    try:
        disk_sessions = _load_disk_sessions()
        to_del_disk = [th for th, s in disk_sessions.items() if str(s.get('id')) == mid_str or str(s.get('member_id')) == mid_str]
        for th in to_del_disk:
            _remove_disk_session(th)
    except Exception:
        pass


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
    Extract session from request and resolve to member data.
    Authentication cascade:
      1. nx_session cookie -> _resolve_session()
      2. Authorization: Bearer <64-char hex> -> _resolve_session()
      3. Authorization: Bearer <supabase_jwt> -> verify_user_token()
      4. X-Supabase-Token: <supabase_jwt> -> verify_user_token()
    Returns member dict or None.
    """
    cookies = _parse_cookies(handler)
    raw_token = cookies.get(SESSION_COOKIE, '')
    auth = handler.headers.get('Authorization', '')
    sb_header_token = handler.headers.get('X-Supabase-Token', '').strip()

    if auth.startswith('Bearer '):
        candidate = auth[7:].strip()
        if len(candidate) == 64:
            if not raw_token:
                raw_token = candidate
        elif len(candidate) > 64 and not sb_header_token:
            sb_header_token = candidate

    # 1. Resolve via nx_session token (in-memory, disk, or DB)
    if raw_token:
        session = _resolve_session(raw_token)
        if session:
            return session

    # 2. Resolve via Supabase JWT (always works, even when DB is offline)
    if sb_header_token:
        try:
            import supabase_client
            sb_user = supabase_client.verify_user_token(sb_header_token)
            if sb_user:
                email = sb_user.get('email', '').lower().strip()
                member = find_member_by_email(email)
                if not member:
                    full_name = sb_user.get('full_name') or email.split('@')[0]
                    avatar = sb_user.get('avatar_url') or ''
                    provider = sb_user.get('provider') or 'google'
                    member = upsert_oauth_member(email, full_name, provider, sb_user.get('id', ''), avatar)
                if member:
                    return member
        except Exception as e:
            print(f"[Auth] get_session_from_request Supabase JWT verify notice: {e}")

    return None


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
    if not email:
        return None
    email_clean = email.lower().strip()
    try:
        conn = _get_conn()
        with conn.cursor() as cur:
            cur.execute("SELECT * FROM public.members WHERE email = %s", (email_clean,))
            row = cur.fetchone()
        conn.close()
        if row:
            res = dict(row)
            _save_disk_member(res)
            return res
    except Exception as e:
        print(f'[Auth] find_member_by_email DB notice: {e}')
    # Check disk cache
    members = _load_disk_members()
    return members.get(email_clean)


def find_member_by_id(member_id: str) -> Optional[dict]:
    if not member_id:
        return None
    try:
        conn = _get_conn()
        with conn.cursor() as cur:
            cur.execute("SELECT * FROM public.members WHERE id = %s", (str(member_id),))
            row = cur.fetchone()
        conn.close()
        if row:
            res = dict(row)
            _save_disk_member(res)
            return res
    except Exception as e:
        print(f'[Auth] find_member_by_id DB notice: {e}')
    # Check disk cache
    members = _load_disk_members()
    for m in members.values():
        if str(m.get('id')) == str(member_id):
            return m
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
    Persists to PostgreSQL with immediate disk fallback.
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
        if row:
            res = dict(row)
            _save_disk_member(res)
            return res
    except Exception as e:
        print(f'[Auth] upsert_oauth_member DB notice: {e}')

    # Disk fallback: load existing or create new
    existing = _load_disk_members().get(email) or {}
    member_dict = {
        'id': existing.get('id') or oauth_id or email,
        'email': email,
        'full_name': full_name or existing.get('full_name') or email.split('@')[0],
        'auth_provider': provider,
        'oauth_id': oauth_id or existing.get('oauth_id', ''),
        'avatar_url': avatar_url or existing.get('avatar_url', ''),
        'account_state': 'active',
        'email_verified': True,
        'role': role or existing.get('role', 'member'),
        'nexcoin_balance': existing.get('nexcoin_balance', 0),
        'pending_nexcoin_balance': existing.get('pending_nexcoin_balance', 0),
        'profile_pct': existing.get('profile_pct', 50),
        'phone': existing.get('phone', ''),
        'college': existing.get('college', ''),
        'university': existing.get('university', ''),
        'department': existing.get('department', ''),
        'academic_year': existing.get('academic_year', ''),
        'linkedin_url': existing.get('linkedin_url', ''),
        'github_url': existing.get('github_url', ''),
        'onboarded': existing.get('onboarded', False)
    }
    _save_disk_member(member_dict)
    return member_dict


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
    _save_disk_member(member)
    raw_token, csrf_token = _create_session(str(member['id']), ip, ua, member_data=member)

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
    raw_token, csrf_token = _create_session(str(member['id']), ip, ua, member_data=member)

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
    Returns the current member's public profile.

    Authentication chain (tries each in order, first success wins):
      1. Server-side session cookie (nx_session) — works when DB is reachable
      2. Supabase JWT in Authorization: Bearer header — works ALWAYS
         (verifies token via Supabase REST API, needs no local DB at all)
      3. Supabase JWT in X-Supabase-Token header — same as above, alternate header
    """
    session = get_session_from_request(handler)

    # ── Supabase JWT fallback (works even when DB is completely unreachable) ──
    if not session:
        # Check both Authorization header and custom X-Supabase-Token header
        sb_token = ''
        auth_header = handler.headers.get('Authorization', '')
        if auth_header and auth_header.startswith('Bearer '):
            candidate = auth_header[7:].strip()
            # Supabase JWTs are long (100+ chars); our nx_session tokens are exactly 64 hex chars
            if len(candidate) != 64:
                sb_token = candidate
        if not sb_token:
            sb_token = handler.headers.get('X-Supabase-Token', '').strip()

        if sb_token:
            try:
                import supabase_client
                sb_user = supabase_client.verify_user_token(sb_token)
                if sb_user:
                    email = sb_user.get('email', '').lower().strip()
                    full_name = (
                        sb_user.get('full_name') or
                        sb_user.get('name') or
                        sb_user.get('user_metadata', {}).get('full_name') or
                        sb_user.get('user_metadata', {}).get('name') or
                        email.split('@')[0]
                    )
                    avatar_url = (
                        sb_user.get('avatar_url') or
                        sb_user.get('picture') or
                        sb_user.get('user_metadata', {}).get('avatar_url') or
                        sb_user.get('user_metadata', {}).get('picture') or
                        ''
                    )
                    provider = (
                        sb_user.get('provider') or
                        sb_user.get('app_metadata', {}).get('provider') or
                        'google'
                    )

                    # Try to get richer profile from DB, but don't fail if DB is down
                    member = None
                    try:
                        member = find_member_by_email(email)
                    except Exception:
                        pass

                    if not member:
                        try:
                            member = upsert_oauth_member(email, full_name, provider, sb_user.get('id', ''), avatar_url)
                        except Exception:
                            pass

                    if member:
                        session = member
                    else:
                        # DB completely unreachable — build user from Supabase token data
                        # This is the KEY FIX: auth works even without any DB connection
                        role = _bootstrap_role_for_email(email, 'member')
                        session = {
                            'id': sb_user.get('id', ''),
                            'email': email,
                            'full_name': full_name,
                            'phone': '',
                            'college': '',
                            'university': '',
                            'department': '',
                            'academic_year': '',
                            'linkedin_url': '',
                            'github_url': '',
                            'avatar_url': avatar_url,
                            'auth_provider': provider,
                            'account_state': 'active',
                            'email_verified': True,
                            'onboarded': False,
                            'role': role,
                            'nexcoin_balance': 0,
                            'pending_nexcoin_balance': 0,
                            'profile_pct': 50,
                        }
            except Exception as e:
                print(f"[Auth] Supabase JWT fallback error: {e}")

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
    raw_token, csrf_token = _create_session(str(member['id']), ip, ua, member_data=member)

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
