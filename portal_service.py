"""
portal_service.py — NexCell Member Portal Backend Service
==========================================================
Handles:
  1. Profile Management (view & update profile fields)
  2. Team Management (Create, Join via Invite Code, List Roster, Leave)
  3. Project Submissions (Draft, Submit, Status Tracking)
  4. QR Ticketing & Check-in (Opaque cryptographically random tokens)
  5. Nexcoin Wallet, Transaction Ledger & Reward Store
  6. Member Notifications System

All SQL queries use parameterized queries (psycopg2) to prevent SQL injection.
Transactions are used for capacity-sensitive and balance-sensitive operations.
"""

import hashlib
import json
import os
import secrets
import time
from datetime import datetime, timezone
from typing import Optional, List, Dict, Any

import psycopg2
import psycopg2.extras
from dotenv import load_dotenv

# Load .env
load_dotenv(os.path.join(os.path.dirname(os.path.abspath(__file__)), '.env'))
DATABASE_URL = os.environ.get('DATABASE_URL', '')

def _get_conn():
    if not DATABASE_URL:
        raise RuntimeError("DATABASE_URL is not configured in .env")
    return psycopg2.connect(DATABASE_URL, cursor_factory=psycopg2.extras.RealDictCursor)

# ═══════════════════════════════════════════════════════════════
# SCHEMA MIGRATION
# ═══════════════════════════════════════════════════════════════

def run_portal_migration():
    """Create all member portal tables in Supabase Postgres."""
    sql = """
    -- 1. Teams
    CREATE TABLE IF NOT EXISTS public.teams (
        id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        team_name       TEXT NOT NULL,
        team_code       TEXT UNIQUE NOT NULL,
        invite_code     TEXT UNIQUE NOT NULL,
        captain_id      UUID NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
        event_id        TEXT DEFAULT 'ideathon_2026',
        description     TEXT DEFAULT '',
        project_domain  TEXT DEFAULT 'General',
        max_size        INTEGER DEFAULT 4,
        logo_url        TEXT DEFAULT '',
        is_locked       BOOLEAN DEFAULT FALSE,
        created_at      TIMESTAMPTZ DEFAULT NOW(),
        updated_at      TIMESTAMPTZ DEFAULT NOW()
    );

    -- 2. Team Members
    CREATE TABLE IF NOT EXISTS public.team_members (
        id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        team_id         UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
        member_id       UUID NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
        role            TEXT NOT NULL DEFAULT 'member', -- 'captain' | 'member'
        joined_at       TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE (team_id, member_id)
    );

    -- 3. Project Submissions
    CREATE TABLE IF NOT EXISTS public.project_submissions (
        id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        team_id                 UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
        event_id                TEXT DEFAULT 'ideathon_2026',
        title                   TEXT NOT NULL,
        domain                  TEXT DEFAULT 'Tech / Innovation',
        problem_statement       TEXT DEFAULT '',
        solution_description    TEXT DEFAULT '',
        tech_stack              TEXT DEFAULT '',
        repo_url                TEXT DEFAULT '',
        demo_url                TEXT DEFAULT '',
        pitch_deck_url          TEXT DEFAULT '',
        verification_status     TEXT DEFAULT 'pending',     -- 'pending' | 'verified' | 'changes_requested'
        selection_status        TEXT DEFAULT 'in_review',   -- 'in_review' | 'shortlisted' | 'selected' | 'rejected'
        admin_feedback          TEXT DEFAULT '',
        version                 INTEGER DEFAULT 1,
        submitted_at            TIMESTAMPTZ DEFAULT NOW(),
        updated_at              TIMESTAMPTZ DEFAULT NOW()
    );

    -- 4. Event Tickets (QR Passes)
    CREATE TABLE IF NOT EXISTS public.tickets (
        id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        ticket_number   TEXT UNIQUE NOT NULL,
        member_id       UUID NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
        team_id         UUID REFERENCES public.teams(id) ON DELETE SET NULL,
        event_id        TEXT DEFAULT 'ideathon_2026',
        qr_token        TEXT UNIQUE NOT NULL,  -- opaque cryptographically random hex token
        is_checked_in   BOOLEAN DEFAULT FALSE,
        checked_in_at   TIMESTAMPTZ,
        checked_in_by   TEXT DEFAULT '',
        created_at      TIMESTAMPTZ DEFAULT NOW()
    );

    -- 5. Nexcoin Transaction Ledger
    CREATE TABLE IF NOT EXISTS public.nexcoin_transactions (
        id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        member_id       UUID NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
        amount          INTEGER NOT NULL,       -- positive credit, negative debit
        type            TEXT NOT NULL,          -- 'event_attendance' | 'project_submission' | 'bonus' | 'reward_redemption'
        description     TEXT NOT NULL,
        balance_after   INTEGER NOT NULL,
        created_at      TIMESTAMPTZ DEFAULT NOW()
    );

    -- 6. Reward Catalog
    CREATE TABLE IF NOT EXISTS public.rewards (
        id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        title           TEXT NOT NULL,
        description     TEXT DEFAULT '',
        cost_coins      INTEGER NOT NULL,
        stock           INTEGER DEFAULT 100,
        is_active       BOOLEAN DEFAULT TRUE,
        created_at      TIMESTAMPTZ DEFAULT NOW()
    );

    -- 7. Notifications
    CREATE TABLE IF NOT EXISTS public.notifications (
        id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        member_id       UUID NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
        title           TEXT NOT NULL,
        message         TEXT NOT NULL,
        type            TEXT DEFAULT 'system',
        is_read         BOOLEAN DEFAULT FALSE,
        created_at      TIMESTAMPTZ DEFAULT NOW()
    );

    -- Indexes for lightning fast lookups
    CREATE INDEX IF NOT EXISTS idx_teams_invite ON public.teams(invite_code);
    CREATE INDEX IF NOT EXISTS idx_team_members_member ON public.team_members(member_id);
    CREATE INDEX IF NOT EXISTS idx_team_members_team ON public.team_members(team_id);
    CREATE INDEX IF NOT EXISTS idx_submissions_team ON public.project_submissions(team_id);
    CREATE INDEX IF NOT EXISTS idx_tickets_token ON public.tickets(qr_token);
    CREATE INDEX IF NOT EXISTS idx_tickets_member ON public.tickets(member_id);
    CREATE INDEX IF NOT EXISTS idx_nexcoin_member ON public.nexcoin_transactions(member_id);
    CREATE INDEX IF NOT EXISTS idx_notifs_member ON public.notifications(member_id);
    """
    try:
        conn = _get_conn()
        with conn:
            with conn.cursor() as cur:
                cur.execute(sql)
                # Seed default rewards if empty
                cur.execute("SELECT COUNT(*) FROM public.rewards")
                if cur.fetchone()['count'] == 0:
                    cur.execute("""
                        INSERT INTO public.rewards (title, description, cost_coins, stock) VALUES
                        ('NexCell Founder Hoodie', 'Official embroidered heavyweight Venture Cell hoodie', 350, 45),
                        ('3D NexCell Coin (Physical)', 'Solid zinc alloy physical collector coin with stand', 250, 100),
                        ('Ideathon VIP Pitch Pass', 'Fast-track slot in front of seed angel investors', 500, 10),
                        ('Cloud Credits Pack ($100)', 'Compute and database hosting credits for your MVP', 150, 50),
                        ('NexCell Vinyl Sticker Pack', 'High-durability holographic laptop sticker kit', 50, 200)
                    """)
        conn.close()
        print("[Portal] Portal DB tables & rewards verified OK")
    except Exception as e:
        print(f"[Portal] Portal DB migration error: {e}")


# ═══════════════════════════════════════════════════════════════
# 1. PROFILE MANAGEMENT
# ═══════════════════════════════════════════════════════════════

def _json_safe(val: Any) -> Any:
    """Convert Postgres datetime/UUID values recursively into JSON-safe primitives."""
    if isinstance(val, datetime):
        return val.isoformat()
    if isinstance(val, dict):
        return {k: _json_safe(v) for k, v in val.items()}
    if isinstance(val, list):
        return [_json_safe(v) for v in val]
    if type(val).__name__ == 'UUID':
        return str(val)
    return val


def get_member_profile(member_id: str) -> Optional[dict]:
    try:
        conn = _get_conn()
        with conn.cursor() as cur:
            cur.execute("""
                SELECT id, email, full_name, phone, college, university, department,
                       academic_year, linkedin_url, github_url, avatar_url, role,
                       nexcoin_balance, profile_pct, account_state, created_at
                FROM public.members WHERE id = %s
            """, (member_id,))
            row = cur.fetchone()
        conn.close()
        return _json_safe(dict(row)) if row else None
    except Exception as e:
        print(f"[Portal] get_member_profile error: {e}")
        return None

def update_member_profile(member_id: str, data: dict) -> dict:
    try:
        full_name     = str(data.get('full_name', '')).strip()[:100]
        phone         = str(data.get('phone', '')).strip()[:20]
        college       = str(data.get('college', '')).strip()[:120]
        university    = str(data.get('university', '')).strip()[:120]
        department    = str(data.get('department', '')).strip()[:100]
        academic_year = str(data.get('academic_year', '')).strip()[:30]
        linkedin_url  = str(data.get('linkedin_url', '')).strip()[:250]
        github_url    = str(data.get('github_url', '')).strip()[:250]

        # Calculate completion percentage
        fields = [full_name, phone, college, department, academic_year, linkedin_url, github_url]
        filled = sum(1 for f in fields if f)
        pct = min(100, int((filled / len(fields)) * 100))

        conn = _get_conn()
        with conn:
            with conn.cursor() as cur:
                cur.execute("""
                    UPDATE public.members
                    SET full_name = COALESCE(NULLIF(%s, ''), full_name),
                        phone = %s,
                        college = %s,
                        university = %s,
                        department = %s,
                        academic_year = %s,
                        linkedin_url = %s,
                        github_url = %s,
                        profile_pct = %s,
                        updated_at = NOW()
                    WHERE id = %s
                    RETURNING id, full_name, college, profile_pct
                """, (full_name, phone, college, university, department, academic_year, linkedin_url, github_url, pct, member_id))
                updated = cur.fetchone()
        conn.close()
        return {'ok': True, 'profile': dict(updated)}
    except Exception as e:
        return {'ok': False, 'error': str(e)}


# ═══════════════════════════════════════════════════════════════
# 2. TEAM MANAGEMENT
# ═══════════════════════════════════════════════════════════════

def _extract_registration_project_fields(sub_data: dict) -> dict:
    """Normalize project idea fields from a /form registration payload."""
    answers = sub_data.get('answers') or {}
    idea = sub_data.get('idea') or {}

    raw_title = (idea.get('title') or answers.get('idea_title') or answers.get('ideaTitle') or '').strip()
    has_explicit_idea = bool(
        (answers.get('idea_title') or answers.get('ideaTitle') or '').strip()
        or (raw_title and raw_title != 'Innovative Project')
    )

    problem = (
        answers.get('q_problem_statement')
        or idea.get('description')
        or answers.get('idea_pitch')
        or answers.get('ideaDesc')
        or ''
    ).strip()[:2000]

    solution = (
        idea.get('description')
        or answers.get('idea_pitch')
        or answers.get('ideaDesc')
        or ''
    ).strip()[:3000]

    tech_stack = (answers.get('q_tech_stack') or '').strip()[:300]
    repo_url = (answers.get('q_prototype_link') or '').strip()[:250]
    demo_url = (idea.get('video_link') or answers.get('idea_video_link') or answers.get('ideaVideoLink') or '').strip()[:250]
    domain = (answers.get('q_startup_stage') or 'Tech / Innovation').strip()[:60]

    return {
        'has_idea': has_explicit_idea,
        'title': raw_title[:150],
        'domain': domain,
        'problem_statement': problem,
        'solution_description': solution,
        'tech_stack': tech_stack,
        'repo_url': repo_url,
        'demo_url': demo_url,
    }


def _find_registration_for_email(email: str) -> Optional[dict]:
    """Look up the latest non-preview registration in Postgres or local JSON for an email."""
    norm_email = (email or '').strip().lower()
    if not norm_email:
        return None

    try:
        conn = _get_conn()
        with conn.cursor() as cur:
            cur.execute("""
                SELECT id, form_id, team_id, user_id, user_email, user_name, auth_provider, payload
                FROM public.submissions
                WHERE COALESCE((payload->>'isPreview')::boolean, FALSE) = FALSE
                  AND (
                    LOWER(COALESCE(user_email, '')) = %s
                    OR LOWER(COALESCE(payload->>'auth_email', '')) = %s
                    OR LOWER(COALESCE(payload->'leader'->>'email', '')) = %s
                    OR LOWER(COALESCE(payload->'answers'->>'leader_email', '')) = %s
                    OR LOWER(COALESCE(payload->'answers'->>'email_address', '')) = %s
                    OR EXISTS (
                        SELECT 1
                        FROM jsonb_array_elements(COALESCE(payload->'members', '[]'::jsonb)) AS mem
                        WHERE LOWER(COALESCE(mem->>'email', '')) = %s
                    )
                  )
                ORDER BY created_at DESC
                LIMIT 1
            """, (norm_email, norm_email, norm_email, norm_email, norm_email, norm_email))
            row = cur.fetchone()
        conn.close()
        if row:
            payload = dict(row.get('payload') or {})
            payload.setdefault('id', row.get('id'))
            payload.setdefault('team_id', row.get('team_id') or row.get('id'))
            payload.setdefault('form_id', row.get('form_id'))
            if row.get('user_email'):
                payload.setdefault('auth_email', row.get('user_email'))
            if row.get('user_name'):
                payload.setdefault('auth_name', row.get('user_name'))
            if row.get('auth_provider'):
                payload.setdefault('auth_provider', row.get('auth_provider'))
            return payload
    except Exception as e:
        print(f"[Portal] _find_registration_for_email DB error: {e}")

    # Local JSON fallback
    try:
        base_dir = os.path.dirname(os.path.abspath(__file__))
        subs_path = os.path.join(base_dir, 'data', 'submissions.json')
        if os.path.exists(subs_path):
            with open(subs_path, 'r', encoding='utf-8') as f:
                items = json.load(f)
            if isinstance(items, list):
                for s in items:
                    if s.get('isPreview'):
                        continue
                    leader_email = ((s.get('leader') or {}).get('email') or (s.get('answers') or {}).get('leader_email') or (s.get('answers') or {}).get('email_address') or '').strip().lower()
                    auth_email = (s.get('auth_email') or s.get('user_email') or '').strip().lower()
                    mem_emails = [str((m or {}).get('email') or '').strip().lower() for m in (s.get('members') or [])]
                    if norm_email in (leader_email, auth_email) or norm_email in mem_emails:
                        return s
    except Exception as e:
        print(f"[Portal] _find_registration_for_email JSON fallback error: {e}")

    return None


def sync_registration_to_portal(sub_data: dict, session_member_id: Optional[str] = None) -> dict:
    """
    Idempotently link a /form registration submission to public.members, public.teams,
    public.team_members, and public.project_submissions so Project Submission opens
    immediately upon registration.
    """
    if not DATABASE_URL or not isinstance(sub_data, dict) or sub_data.get('isPreview'):
        return {'ok': False, 'skipped': True}

    leader = sub_data.get('leader') or {}
    answers = sub_data.get('answers') or {}

    reg_email = (
        sub_data.get('auth_email')
        or leader.get('email')
        or answers.get('leader_email')
        or answers.get('email_address')
        or ''
    ).strip().lower()

    reg_name = (
        leader.get('name')
        or answers.get('leader_name')
        or answers.get('full_name')
        or sub_data.get('auth_name')
        or (reg_email.split('@')[0] if reg_email else 'Member')
    ).strip()[:100]

    team_name = (
        sub_data.get('team_name')
        or sub_data.get('teamName')
        or answers.get('team_name')
        or answers.get('teamName')
        or (f"{reg_name}'s Team" if reg_name else 'NexCell Team')
    ).strip()[:60]

    raw_tid = str(sub_data.get('team_id') or sub_data.get('teamId') or sub_data.get('id') or '').strip()
    team_code = raw_tid if raw_tid else f"NX-{secrets.token_hex(3).upper()}"
    event_id = str(sub_data.get('form_id') or sub_data.get('formId') or 'ideathon_2026').strip()[:60]
    members_list = sub_data.get('members') or []
    max_size = max(5, 1 + len(members_list))
    proj = _extract_registration_project_fields(sub_data)

    try:
        conn = _get_conn()
        with conn:
            with conn.cursor() as cur:
                # 1. Resolve or create primary member
                member_id = None
                if session_member_id:
                    cur.execute("SELECT id FROM public.members WHERE id = %s", (session_member_id,))
                    r = cur.fetchone()
                    if r:
                        member_id = str(r['id'])

                if not member_id and reg_email:
                    cur.execute("SELECT id FROM public.members WHERE LOWER(email) = %s", (reg_email,))
                    r = cur.fetchone()
                    if r:
                        member_id = str(r['id'])
                    else:
                        provider = str(sub_data.get('auth_provider') or 'email').strip().lower()
                        if provider not in ('google', 'github', 'email'):
                            provider = 'email'
                        cur.execute("""
                            INSERT INTO public.members
                                (email, full_name, phone, college, university, department,
                                 academic_year, linkedin_url, github_url, auth_provider,
                                 account_state, email_verified, role)
                            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 'active', TRUE, 'member')
                            ON CONFLICT (email) DO UPDATE
                                SET full_name = COALESCE(NULLIF(EXCLUDED.full_name, ''), members.full_name),
                                    updated_at = NOW()
                            RETURNING id
                        """, (
                            reg_email,
                            reg_name,
                            str(leader.get('phone') or '')[:20],
                            str(leader.get('college') or '')[:120],
                            str(leader.get('university') or '')[:120],
                            str(leader.get('stream') or '')[:100],
                            str(leader.get('year') or '')[:30],
                            str(answers.get('leader_linkedin') or '')[:250],
                            str(answers.get('leader_github') or '')[:250],
                            provider,
                        ))
                        member_id = str(cur.fetchone()['id'])

                if not member_id:
                    return {'ok': False, 'error': 'No registrant member identity found'}

                # 2. Check if member already belongs to a team
                cur.execute("SELECT team_id FROM public.team_members WHERE member_id = %s LIMIT 1", (member_id,))
                existing_tm = cur.fetchone()
                team_id = str(existing_tm['team_id']) if existing_tm else None

                # 3. Otherwise reuse team with matching team_code, or create it
                created_new_team = False
                if not team_id:
                    cur.execute("SELECT id FROM public.teams WHERE team_code = %s LIMIT 1", (team_code,))
                    existing_team = cur.fetchone()
                    if existing_team:
                        team_id = str(existing_team['id'])
                        cur.execute("""
                            INSERT INTO public.team_members (team_id, member_id, role)
                            VALUES (%s, %s, 'member')
                            ON CONFLICT (team_id, member_id) DO NOTHING
                        """, (team_id, member_id))
                    else:
                        invite_code = f"INV-{secrets.token_hex(4).upper()}"
                        cur.execute("""
                            INSERT INTO public.teams
                                (team_name, team_code, invite_code, captain_id, event_id, description, project_domain, max_size)
                            VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                            RETURNING id
                        """, (
                            team_name,
                            team_code,
                            invite_code,
                            member_id,
                            event_id,
                            proj['solution_description'][:300],
                            proj['domain'][:50],
                            max_size,
                        ))
                        team_id = str(cur.fetchone()['id'])
                        cur.execute("""
                            INSERT INTO public.team_members (team_id, member_id, role)
                            VALUES (%s, %s, 'captain')
                            ON CONFLICT (team_id, member_id) DO NOTHING
                        """, (team_id, member_id))
                        created_new_team = True

                        cur.execute("""
                            INSERT INTO public.notifications (member_id, title, message, type)
                            VALUES (%s, %s, %s, 'team')
                        """, (
                            member_id,
                            'Registration Confirmed — Project Submission Open',
                            f"Team '{team_name}' ({team_code}) is registered. Your Project Submission workspace is now open in the dashboard."
                        ))

                # 4. Link any teammates who already have portal member accounts
                for tm in members_list:
                    tm_email = str((tm or {}).get('email') or '').strip().lower()
                    if not tm_email or tm_email == reg_email:
                        continue
                    cur.execute("SELECT id FROM public.members WHERE LOWER(email) = %s", (tm_email,))
                    tm_row = cur.fetchone()
                    if tm_row:
                        cur.execute("""
                            INSERT INTO public.team_members (team_id, member_id, role)
                            VALUES (%s, %s, 'member')
                            ON CONFLICT (team_id, member_id) DO NOTHING
                        """, (team_id, str(tm_row['id'])))

                # 5. Seed project submission from registration idea if team has no submission yet
                if proj['has_idea']:
                    cur.execute("SELECT id FROM public.project_submissions WHERE team_id = %s LIMIT 1", (team_id,))
                    if not cur.fetchone():
                        cur.execute("""
                            INSERT INTO public.project_submissions
                                (team_id, event_id, title, domain, problem_statement, solution_description,
                                 tech_stack, repo_url, demo_url, pitch_deck_url, verification_status, selection_status)
                            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, '', 'pending', 'in_review')
                        """, (
                            team_id,
                            event_id,
                            proj['title'],
                            proj['domain'],
                            proj['problem_statement'],
                            proj['solution_description'],
                            proj['tech_stack'],
                            proj['repo_url'],
                            proj['demo_url'],
                        ))

        conn.close()
        return {'ok': True, 'team_id': team_id, 'created_new_team': created_new_team}
    except Exception as e:
        print(f"[Portal] sync_registration_to_portal error: {e}")
        return {'ok': False, 'error': str(e)}


def get_member_team(member_id: str, auto_sync: bool = True) -> Optional[dict]:
    """Fetch the active team the member belongs to, along with all teammates."""
    try:
        conn = _get_conn()
        with conn.cursor() as cur:
            # 1. Check if member belongs to a team
            cur.execute("""
                SELECT t.id, t.team_name, t.team_code, t.invite_code, t.captain_id,
                       t.event_id, t.description, t.project_domain, t.max_size,
                       t.is_locked, t.created_at, tm.role as user_role
                FROM public.team_members tm
                JOIN public.teams t ON t.id = tm.team_id
                WHERE tm.member_id = %s
                LIMIT 1
            """, (member_id,))
            team_row = cur.fetchone()
            if not team_row:
                cur.execute("SELECT email FROM public.members WHERE id = %s", (member_id,))
                m_row = cur.fetchone()
                conn.close()
                if auto_sync and m_row and m_row.get('email'):
                    reg_sub = _find_registration_for_email(m_row['email'])
                    if reg_sub:
                        sync_res = sync_registration_to_portal(reg_sub, session_member_id=member_id)
                        if sync_res.get('ok'):
                            return get_member_team(member_id, auto_sync=False)
                return None

            team = dict(team_row)

            # 2. Get all team members
            cur.execute("""
                SELECT m.id, m.full_name, m.email, m.college, m.department,
                       m.academic_year, m.avatar_url, tm.role, tm.joined_at
                FROM public.team_members tm
                JOIN public.members m ON m.id = tm.member_id
                WHERE tm.team_id = %s
                ORDER BY tm.role DESC, tm.joined_at ASC
            """, (team['id'],))
            members = [_json_safe(dict(r)) for r in cur.fetchall()]
            team['members'] = members
            team['member_count'] = len(members)
            team['is_captain'] = str(team['captain_id']) == str(member_id)
        conn.close()
        return _json_safe(team)
    except Exception as e:
        print(f"[Portal] get_member_team error: {e}")
        return None

def create_team(captain_id: str, data: dict) -> dict:
    """Create a new team. The creator automatically becomes the Captain."""
    try:
        team_name   = str(data.get('team_name', '')).strip()[:60]
        description = str(data.get('description', '')).strip()[:300]
        domain      = str(data.get('domain', 'Tech / Innovation')).strip()[:50]
        event_id    = str(data.get('event_id', 'ideathon_2026')).strip()

        if not team_name:
            return {'ok': False, 'error': 'Team name is required'}

        # Check if user already in a team for this event
        existing = get_member_team(captain_id)
        if existing:
            return {'ok': False, 'error': f'You are already in team "{existing["team_name"]}"'}

        # Generate unique codes
        team_code   = f"NX-{secrets.token_hex(3).upper()}"
        invite_code = f"INV-{secrets.token_hex(4).upper()}"

        conn = _get_conn()
        with conn:
            with conn.cursor() as cur:
                # Insert team
                cur.execute("""
                    INSERT INTO public.teams
                        (team_name, team_code, invite_code, captain_id, event_id, description, project_domain)
                    VALUES (%s, %s, %s, %s, %s, %s, %s)
                    RETURNING id
                """, (team_name, team_code, invite_code, captain_id, event_id, description, domain))
                team_id = cur.fetchone()['id']

                # Insert captain into team_members
                cur.execute("""
                    INSERT INTO public.team_members (team_id, member_id, role)
                    VALUES (%s, %s, 'captain')
                """, (team_id, captain_id))

                # Notify captain
                cur.execute("""
                    INSERT INTO public.notifications (member_id, title, message, type)
                    VALUES (%s, %s, %s, 'team')
                """, (captain_id, f"Team '{team_name}' Created",
                      f"Your team code is {team_code}. Share invite code {invite_code} with teammates."))

                # Award Nexcoins for team formation (50 NX)
                _credit_coins_tx(cur, captain_id, 50, 'bonus', f"Formed team '{team_name}'")

        conn.close()
        return {'ok': True, 'team_id': str(team_id), 'team_code': team_code, 'invite_code': invite_code}
    except Exception as e:
        return {'ok': False, 'error': str(e)}

def join_team_by_code(member_id: str, invite_code: str) -> dict:
    """Join an existing team using its invite code with transactional capacity check."""
    invite_code = invite_code.strip().upper()
    if not invite_code:
        return {'ok': False, 'error': 'Enter an invitation code'}

    existing = get_member_team(member_id)
    if existing:
        return {'ok': False, 'error': f'You are already part of team "{existing["team_name"]}"'}

    try:
        conn = _get_conn()
        with conn:
            with conn.cursor() as cur:
                # Find team with lock to prevent race condition over capacity
                cur.execute("""
                    SELECT id, team_name, max_size, is_locked
                    FROM public.teams
                    WHERE invite_code = %s
                    FOR UPDATE
                """, (invite_code,))
                team = cur.fetchone()
                if not team:
                    return {'ok': False, 'error': 'Invalid invitation code'}

                if team['is_locked']:
                    return {'ok': False, 'error': 'This team is locked and no longer accepting members'}

                # Count current members
                cur.execute("SELECT COUNT(*) FROM public.team_members WHERE team_id = %s", (team['id'],))
                current_count = cur.fetchone()['count']
                if current_count >= team['max_size']:
                    return {'ok': False, 'error': f'Team "{team["team_name"]}" is already full (max {team["max_size"]} members)'}

                # Add member
                cur.execute("""
                    INSERT INTO public.team_members (team_id, member_id, role)
                    VALUES (%s, %s, 'member')
                """, (team['id'], member_id))

                # Notify member & team
                cur.execute("""
                    INSERT INTO public.notifications (member_id, title, message, type)
                    VALUES (%s, %s, %s, 'team')
                """, (member_id, f"Joined {team['team_name']}", f"You are now a registered teammate of {team['team_name']}."))

                # Award Nexcoins for joining a team (25 NX)
                _credit_coins_tx(cur, member_id, 25, 'bonus', f"Joined team '{team['team_name']}'")

        conn.close()
        return {'ok': True, 'team_name': team['team_name'], 'team_id': str(team['id'])}
    except Exception as e:
        return {'ok': False, 'error': str(e)}

def leave_team(member_id: str) -> dict:
    """Leave current team. Captains cannot leave without transferring or disbanding."""
    try:
        team = get_member_team(member_id)
        if not team:
            return {'ok': False, 'error': 'You are not in any team'}

        if team['is_captain'] and team['member_count'] > 1:
            return {'ok': False, 'error': 'As captain, you must transfer captaincy to a teammate before leaving'}

        conn = _get_conn()
        with conn:
            with conn.cursor() as cur:
                if team['is_captain'] and team['member_count'] == 1:
                    # Disband team
                    cur.execute("DELETE FROM public.teams WHERE id = %s", (team['id'],))
                else:
                    cur.execute("DELETE FROM public.team_members WHERE team_id = %s AND member_id = %s", (team['id'], member_id))
        conn.close()
        return {'ok': True, 'message': 'You have left the team'}
    except Exception as e:
        return {'ok': False, 'error': str(e)}


# ═══════════════════════════════════════════════════════════════
# 3. PROJECT SUBMISSIONS
# ═══════════════════════════════════════════════════════════════

def get_team_submission(team_id: str) -> Optional[dict]:
    try:
        conn = _get_conn()
        with conn.cursor() as cur:
            cur.execute("""
                SELECT * FROM public.project_submissions
                WHERE team_id = %s
                ORDER BY updated_at DESC LIMIT 1
            """, (team_id,))
            row = cur.fetchone()
        conn.close()
        return _json_safe(dict(row)) if row else None
    except Exception as e:
        print(f"[Portal] get_team_submission error: {e}")
        return None

def get_submission_portal_state(member_id: str) -> dict:
    """Return whether project submission is open for this member along with any submission."""
    team = get_member_team(member_id)
    if not team:
        return {
            'ok': True,
            'submission_open': False,
            'has_team': False,
            'team': None,
            'submission': None,
        }
    sub = get_team_submission(team['id'])
    return {
        'ok': True,
        'submission_open': True,
        'has_team': True,
        'team': {
            'id': str(team['id']),
            'team_name': team['team_name'],
            'team_code': team['team_code'],
            'is_captain': team['is_captain'],
        },
        'submission': sub,
    }


def submit_project(member_id: str, data: dict) -> dict:
    """Save or update project submission for the member's registered team."""
    team = get_member_team(member_id)
    if not team:
        return {'ok': False, 'error': 'Complete event registration or join a team to open project submission'}

    title       = str(data.get('title', '')).strip()[:150]
    domain      = str(data.get('domain', 'Tech / Innovation')).strip()[:60]
    problem     = str(data.get('problem_statement', '')).strip()[:2000]
    solution    = str(data.get('solution_description', '')).strip()[:3000]
    tech_stack  = str(data.get('tech_stack', '')).strip()[:300]
    repo_url    = str(data.get('repo_url', '')).strip()[:250]
    demo_url    = str(data.get('demo_url', '')).strip()[:250]
    pitch_deck  = str(data.get('pitch_deck_url', '')).strip()[:250]

    if not title:
        return {'ok': False, 'error': 'Project title is required'}

    try:
        conn = _get_conn()
        with conn:
            with conn.cursor() as cur:
                # Upsert project submission (one per team)
                cur.execute("""
                    SELECT id FROM public.project_submissions
                    WHERE team_id = %s
                    ORDER BY updated_at DESC LIMIT 1
                """, (team['id'],))
                existing_row = cur.fetchone()

                is_first_submission = False
                if existing_row:
                    cur.execute("""
                        UPDATE public.project_submissions
                        SET title = %s, domain = %s, problem_statement = %s,
                            solution_description = %s, tech_stack = %s, repo_url = %s,
                            demo_url = %s, pitch_deck_url = %s,
                            version = version + 1, updated_at = NOW()
                        WHERE id = %s
                        RETURNING id
                    """, (title, domain, problem, solution, tech_stack, repo_url, demo_url, pitch_deck, existing_row['id']))
                    sub_id = cur.fetchone()['id']
                else:
                    cur.execute("""
                        INSERT INTO public.project_submissions
                            (team_id, event_id, title, domain, problem_statement, solution_description,
                             tech_stack, repo_url, demo_url, pitch_deck_url, verification_status, selection_status)
                        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 'pending', 'in_review')
                        RETURNING id
                    """, (team['id'], team.get('event_id') or 'ideathon_2026', title, domain, problem, solution, tech_stack, repo_url, demo_url, pitch_deck))
                    sub_id = cur.fetchone()['id']
                    is_first_submission = True

                # Notify all teammates
                for tm in team['members']:
                    cur.execute("""
                        INSERT INTO public.notifications (member_id, title, message, type)
                        VALUES (%s, %s, %s, 'verification')
                    """, (tm['id'], f"Project '{title}' Submitted",
                          f"Your team has updated the project submission. Status: In Verification."))

                # Award Nexcoins only on first project submission (100 NX)
                awarded_coins = 0
                if is_first_submission:
                    _credit_coins_tx(cur, member_id, 100, 'project_submission', f"Submitted project idea '{title}'")
                    awarded_coins = 100

        conn.close()
        return {'ok': True, 'submission_id': str(sub_id), 'title': title, 'awarded_coins': awarded_coins}
    except Exception as e:
        return {'ok': False, 'error': str(e)}


# ═══════════════════════════════════════════════════════════════
# 4. QR TICKETING & EVENT PASS
# ═══════════════════════════════════════════════════════════════

def get_or_create_ticket(member_id: str) -> dict:
    """Fetch or create the cryptographic event QR ticket for a member."""
    try:
        conn = _get_conn()
        with conn:
            with conn.cursor() as cur:
                cur.execute("""
                    SELECT t.*, m.full_name, m.email, m.college
                    FROM public.tickets t
                    JOIN public.members m ON m.id = t.member_id
                    WHERE t.member_id = %s AND t.event_id = 'ideathon_2026'
                """, (member_id,))
                ticket = cur.fetchone()

                if not ticket:
                    # Create unique ticket
                    ticket_number = f"NX-TKT-{secrets.token_hex(3).upper()}-{secrets.token_hex(2).upper()}"
                    qr_token      = secrets.token_urlsafe(32) # 43-char cryptographically secure token

                    team = get_member_team(member_id)
                    team_id = team['id'] if team else None

                    cur.execute("""
                        INSERT INTO public.tickets
                            (ticket_number, member_id, team_id, event_id, qr_token)
                        VALUES (%s, %s, %s, 'ideathon_2026', %s)
                        RETURNING *
                    """, (ticket_number, member_id, team_id, qr_token))
                    ticket = cur.fetchone()

                    # Fetch member details
                    cur.execute("SELECT full_name, email, college FROM public.members WHERE id = %s", (member_id,))
                    m_info = cur.fetchone()
                    ticket = dict(ticket)
                    ticket.update(m_info)
                else:
                    ticket = dict(ticket)

        conn.close()
        # Build ticket QR pass payload (token is opaque - no PII inside payload)
        return {
            'ok': True,
            'ticket': {
                'id': str(ticket['id']),
                'ticket_number': ticket['ticket_number'],
                'qr_token': ticket['qr_token'],
                'full_name': ticket.get('full_name', ''),
                'email': ticket.get('email', ''),
                'college': ticket.get('college', 'MSOT Bengaluru'),
                'event_name': 'Ideathon 2026 — Venture Cell Cohort',
                'event_date': 'November 2026',
                'venue': 'Rathinam Campus, MSOT Bengaluru',
                'is_checked_in': ticket.get('is_checked_in', False),
                'checked_in_at': str(ticket.get('checked_in_at') or '')
            }
        }
    except Exception as e:
        return {'ok': False, 'error': str(e)}


# ═══════════════════════════════════════════════════════════════
# 5. NEXCOIN WALLET & REWARD REDEMPTION
# ═══════════════════════════════════════════════════════════════

def _credit_coins_tx(cur, member_id: str, amount: int, tx_type: str, description: str):
    """Internal transaction helper: updates balance and records immutable ledger row."""
    cur.execute("SELECT nexcoin_balance FROM public.members WHERE id = %s FOR UPDATE", (member_id,))
    row = cur.fetchone()
    current_balance = row['nexcoin_balance'] if row else 0
    new_balance = max(0, current_balance + amount)

    cur.execute("UPDATE public.members SET nexcoin_balance = %s WHERE id = %s", (new_balance, member_id))
    cur.execute("""
        INSERT INTO public.nexcoin_transactions
            (member_id, amount, type, description, balance_after)
        VALUES (%s, %s, %s, %s, %s)
    """, (member_id, amount, tx_type, description, new_balance))

def get_nexcoin_wallet(member_id: str) -> dict:
    try:
        conn = _get_conn()
        with conn.cursor() as cur:
            # Balance
            cur.execute("SELECT nexcoin_balance FROM public.members WHERE id = %s", (member_id,))
            m_row = cur.fetchone()
            balance = m_row['nexcoin_balance'] if m_row else 0

            # Ledger history (last 20 transactions)
            cur.execute("""
                SELECT id, amount, type, description, balance_after, created_at
                FROM public.nexcoin_transactions
                WHERE member_id = %s
                ORDER BY created_at DESC LIMIT 20
            """, (member_id,))
            txs = [dict(r) for r in cur.fetchall()]

            # Active rewards
            cur.execute("SELECT * FROM public.rewards WHERE is_active = TRUE ORDER BY cost_coins ASC")
            rewards = [dict(r) for r in cur.fetchall()]

        conn.close()
        return {
            'ok': True,
            'balance': balance,
            'transactions': [{
                'id': str(t['id']),
                'amount': t['amount'],
                'type': t['type'],
                'description': t['description'],
                'balance_after': t['balance_after'],
                'created_at': t['created_at'].strftime('%b %d, %Y %H:%M') if t['created_at'] else ''
            } for t in txs],
            'rewards': [{
                'id': str(r['id']),
                'title': r['title'],
                'description': r['description'],
                'cost': r['cost_coins'],
                'stock': r['stock']
            } for r in rewards]
        }
    except Exception as e:
        return {'ok': False, 'error': str(e)}

def redeem_reward(member_id: str, reward_id: str) -> dict:
    """Atomic reward redemption: deducts coins and reduces inventory in a single transaction."""
    try:
        conn = _get_conn()
        with conn:
            with conn.cursor() as cur:
                # 1. Check reward stock & cost
                cur.execute("SELECT * FROM public.rewards WHERE id = %s FOR UPDATE", (reward_id,))
                reward = cur.fetchone()
                if not reward or not reward['is_active']:
                    return {'ok': False, 'error': 'Reward is not available'}
                if reward['stock'] <= 0:
                    return {'ok': False, 'error': 'This reward is currently out of stock'}

                cost = reward['cost_coins']

                # 2. Check member balance
                cur.execute("SELECT nexcoin_balance FROM public.members WHERE id = %s FOR UPDATE", (member_id,))
                member = cur.fetchone()
                if not member or member['nexcoin_balance'] < cost:
                    return {'ok': False, 'error': f'Insufficient Nexcoins. Need {cost} NX, but you have {member["nexcoin_balance"] if member else 0} NX'}

                # 3. Deduct balance and record transaction
                _credit_coins_tx(cur, member_id, -cost, 'reward_redemption', f"Redeemed: {reward['title']}")

                # 4. Decrement inventory
                cur.execute("UPDATE public.rewards SET stock = stock - 1 WHERE id = %s", (reward_id,))

                # 5. Notify member
                cur.execute("""
                    INSERT INTO public.notifications (member_id, title, message, type)
                    VALUES (%s, %s, %s, 'reward')
                """, (member_id, f"Reward Claimed: {reward['title']}",
                      f"You spent {cost} NX. Present your ticket or claim details at the Venture Cell desk to collect."))

        conn.close()
        return {'ok': True, 'reward_title': reward['title'], 'spent': cost}
    except Exception as e:
        return {'ok': False, 'error': str(e)}


# ═══════════════════════════════════════════════════════════════
# 6. NOTIFICATIONS
# ═══════════════════════════════════════════════════════════════

def get_member_notifications(member_id: str) -> dict:
    try:
        conn = _get_conn()
        with conn.cursor() as cur:
            cur.execute("""
                SELECT id, title, message, type, is_read, created_at
                FROM public.notifications
                WHERE member_id = %s
                ORDER BY created_at DESC LIMIT 30
            """, (member_id,))
            notifs = [dict(r) for r in cur.fetchall()]
        conn.close()
        return {
            'ok': True,
            'notifications': [{
                'id': str(n['id']),
                'title': n['title'],
                'message': n['message'],
                'type': n['type'],
                'is_read': n['is_read'],
                'created_at': n['created_at'].strftime('%b %d, %H:%M') if n['created_at'] else 'Just now'
            } for n in notifs]
        }
    except Exception as e:
        return {'ok': False, 'error': str(e)}

def mark_notification_read(member_id: str, notif_id: str) -> dict:
    try:
        conn = _get_conn()
        with conn:
            with conn.cursor() as cur:
                cur.execute("""
                    UPDATE public.notifications
                    SET is_read = TRUE
                    WHERE id = %s AND member_id = %s
                """, (notif_id, member_id))
        conn.close()
        return {'ok': True}
    except Exception as e:
        return {'ok': False, 'error': str(e)}
