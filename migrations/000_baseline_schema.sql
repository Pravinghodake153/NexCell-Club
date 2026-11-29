-- ══════════════════════════════════════════════════════════════
-- NEXCELL BASELINE SCHEMA 000
-- Creates all foundational tables idempotently so migrations work
-- from a completely empty PostgreSQL / Supabase database.
-- ══════════════════════════════════════════════════════════════

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.schema_migrations (
    version     TEXT PRIMARY KEY,
    applied_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 1. MEMBERS & SESSIONS
CREATE TABLE IF NOT EXISTS public.members (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email                   TEXT UNIQUE NOT NULL,
    full_name               TEXT NOT NULL DEFAULT '',
    phone                   TEXT DEFAULT '',
    college                 TEXT DEFAULT '',
    university              TEXT DEFAULT '',
    department              TEXT DEFAULT '',
    academic_year           TEXT DEFAULT '',
    linkedin_url            TEXT DEFAULT '',
    github_url              TEXT DEFAULT '',
    avatar_url              TEXT DEFAULT '',
    password_hash           TEXT DEFAULT '',
    password_salt           TEXT DEFAULT '',
    auth_provider           TEXT DEFAULT 'email',
    oauth_id                TEXT DEFAULT '',
    account_state           TEXT DEFAULT 'unverified'
                            CHECK (account_state IN ('unverified','active','suspended','disabled')),
    email_verified          BOOLEAN DEFAULT FALSE,
    verify_token            TEXT DEFAULT '',
    verify_expires          TIMESTAMPTZ,
    reset_token             TEXT DEFAULT '',
    reset_expires           TIMESTAMPTZ,
    role                    TEXT DEFAULT 'member',
    nexcoin_balance         INTEGER DEFAULT 0,
    pending_nexcoin_balance INTEGER NOT NULL DEFAULT 0,
    profile_pct             INTEGER DEFAULT 0,
    onboarded               BOOLEAN NOT NULL DEFAULT FALSE,
    last_login_at           TIMESTAMPTZ,
    created_at              TIMESTAMPTZ DEFAULT NOW(),
    updated_at              TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.member_sessions (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    member_id   UUID NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
    token_hash  TEXT UNIQUE NOT NULL,
    csrf_token  TEXT NOT NULL,
    ip_address  TEXT DEFAULT '',
    user_agent  TEXT DEFAULT '',
    created_at  TIMESTAMPTZ DEFAULT NOW(),
    expires_at  TIMESTAMPTZ NOT NULL,
    last_active TIMESTAMPTZ DEFAULT NOW()
);

-- 2. DYNAMIC FORMS & LEGACY SUBMISSIONS
CREATE TABLE IF NOT EXISTS public.forms (
    id          TEXT PRIMARY KEY,
    slug        TEXT UNIQUE,
    title       TEXT NOT NULL DEFAULT 'Untitled Form',
    description TEXT NOT NULL DEFAULT '',
    status      TEXT NOT NULL DEFAULT 'draft',
    is_default  BOOLEAN NOT NULL DEFAULT FALSE,
    data        JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.submissions (
    id             TEXT PRIMARY KEY,
    form_id        TEXT,
    team_id        TEXT,
    status         TEXT NOT NULL DEFAULT 'pending',
    attendance     BOOLEAN NOT NULL DEFAULT FALSE,
    payment_status TEXT NOT NULL DEFAULT 'pending',
    checked_in_at  TIMESTAMPTZ,
    data           JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.site_content (
    key        TEXT PRIMARY KEY,
    data       JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. NEXCOIN & REWARDS BASELINE
CREATE TABLE IF NOT EXISTS public.rewards (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title          TEXT NOT NULL,
    description    TEXT NOT NULL DEFAULT '',
    cost_coins     INTEGER NOT NULL CHECK (cost_coins > 0),
    category       TEXT NOT NULL DEFAULT 'general',
    stock          INTEGER NOT NULL DEFAULT -1,
    max_per_member INTEGER NOT NULL DEFAULT 1,
    terms          TEXT NOT NULL DEFAULT '',
    is_active      BOOLEAN NOT NULL DEFAULT TRUE,
    image_url      TEXT NOT NULL DEFAULT '',
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.nexcoin_transactions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    member_id       UUID NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
    amount          INTEGER NOT NULL,
    type            TEXT NOT NULL DEFAULT 'earn',
    source          TEXT NOT NULL DEFAULT 'system',
    description     TEXT NOT NULL DEFAULT '',
    balance_after   INTEGER NOT NULL DEFAULT 0,
    reference_id    TEXT DEFAULT '',
    approval_status TEXT NOT NULL DEFAULT 'approved',
    idempotency_key TEXT UNIQUE,
    event_uuid      UUID,
    rule_key        TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.reward_redemptions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    redemption_code TEXT UNIQUE NOT NULL,
    member_id       UUID NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
    reward_id       UUID NOT NULL REFERENCES public.rewards(id) ON DELETE RESTRICT,
    reward_title    TEXT NOT NULL DEFAULT '',
    cost_coins      INTEGER NOT NULL DEFAULT 0,
    status          TEXT NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending','approved','ready_for_collection','collected','fulfilled','rejected','cancelled','refunded')),
    pickup_notes    TEXT NOT NULL DEFAULT '',
    fulfilled_by    UUID REFERENCES public.members(id) ON DELETE SET NULL,
    reviewed_by     UUID REFERENCES public.members(id) ON DELETE SET NULL,
    admin_notes     TEXT NOT NULL DEFAULT '',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.notifications (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    member_id  UUID NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
    title      TEXT NOT NULL,
    message    TEXT NOT NULL DEFAULT '',
    type       TEXT NOT NULL DEFAULT 'info',
    link_url   TEXT NOT NULL DEFAULT '',
    event_uuid UUID,
    is_read    BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. TEAMS, TEAM MEMBERS, PROJECTS & TICKETS BASELINE
CREATE TABLE IF NOT EXISTS public.teams (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    team_name      TEXT NOT NULL,
    team_code      TEXT UNIQUE NOT NULL,
    invite_code    TEXT UNIQUE NOT NULL,
    captain_id     UUID NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
    event_id       TEXT NOT NULL DEFAULT 'ideathon-2026',
    project_domain TEXT NOT NULL DEFAULT 'Tech / Innovation',
    description    TEXT NOT NULL DEFAULT '',
    logo_url       TEXT NOT NULL DEFAULT '',
    max_size       INTEGER NOT NULL DEFAULT 5,
    is_locked      BOOLEAN NOT NULL DEFAULT FALSE,
    locked_reason  TEXT NOT NULL DEFAULT '',
    locked_at      TIMESTAMPTZ,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.team_members (
    id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    team_id   UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
    member_id UUID NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
    role      TEXT NOT NULL DEFAULT 'member',
    status    TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','left','removed','transferred')),
    joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (team_id, member_id)
);

CREATE TABLE IF NOT EXISTS public.project_submissions (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    team_id             UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
    event_id            TEXT NOT NULL DEFAULT 'ideathon-2026',
    title               TEXT NOT NULL DEFAULT '',
    domain              TEXT NOT NULL DEFAULT 'Tech / Innovation',
    problem_statement   TEXT NOT NULL DEFAULT '',
    solution_description TEXT NOT NULL DEFAULT '',
    tech_stack          TEXT NOT NULL DEFAULT '',
    repo_url            TEXT NOT NULL DEFAULT '',
    demo_url            TEXT NOT NULL DEFAULT '',
    pitch_video_url     TEXT NOT NULL DEFAULT '',
    pitch_deck_url      TEXT NOT NULL DEFAULT '',
    version             INTEGER NOT NULL DEFAULT 1,
    evaluation_score    NUMERIC,
    submission_status   TEXT NOT NULL DEFAULT 'draft',
    verification_status TEXT NOT NULL DEFAULT 'pending',
    selection_status    TEXT NOT NULL DEFAULT 'not_evaluated',
    admin_feedback      TEXT NOT NULL DEFAULT '',
    submitted_by        UUID REFERENCES public.members(id) ON DELETE SET NULL,
    submitted_at        TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.tickets (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_number TEXT UNIQUE NOT NULL,
    member_id     UUID REFERENCES public.members(id) ON DELETE CASCADE,
    team_id       UUID REFERENCES public.teams(id) ON DELETE SET NULL,
    event_id      TEXT NOT NULL DEFAULT 'ideathon-2026',
    ticket_type   TEXT NOT NULL DEFAULT 'team',
    qr_token      TEXT NOT NULL DEFAULT '',
    is_checked_in BOOLEAN NOT NULL DEFAULT FALSE,
    checked_in_at TIMESTAMPTZ,
    checked_in_by TEXT NOT NULL DEFAULT '',
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
