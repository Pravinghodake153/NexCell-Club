-- ══════════════════════════════════════════════════════════════
-- NEXCELL INTEGRATED ECOSYSTEM MIGRATION 001
-- Safe, idempotent schema upgrade preserving all existing data.
-- ══════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS public.schema_migrations (
    version     TEXT PRIMARY KEY,
    applied_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 1. MEMBERS UPGRADES
ALTER TABLE public.members
    ADD COLUMN IF NOT EXISTS pending_nexcoin_balance INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS onboarded BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;

-- 2. CENTRAL EVENTS
CREATE TABLE IF NOT EXISTS public.events (
    id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug                        TEXT UNIQUE NOT NULL,
    title                       TEXT NOT NULL,
    description                 TEXT NOT NULL DEFAULT '',
    poster_url                  TEXT NOT NULL DEFAULT '',
    category                    TEXT NOT NULL DEFAULT 'Ideathon',
    location                    TEXT NOT NULL DEFAULT 'Mirai Innovation Campus, Bengaluru',
    timezone                    TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    event_start                 TIMESTAMPTZ,
    event_end                   TIMESTAMPTZ,
    registration_open           TIMESTAMPTZ,
    registration_close          TIMESTAMPTZ,
    submission_deadline         TIMESTAMPTZ,
    verification_start          TIMESTAMPTZ,
    verification_end            TIMESTAMPTZ,
    evaluation_start            TIMESTAMPTZ,
    evaluation_end              TIMESTAMPTZ,
    status                      TEXT NOT NULL DEFAULT 'draft'
                                CHECK (status IN ('draft','upcoming','registration_open','registration_closed','in_progress','completed','cancelled')),
    participation_type          TEXT NOT NULL DEFAULT 'team'
                                CHECK (participation_type IN ('individual','team','both')),
    eligibility_rules           TEXT NOT NULL DEFAULT '',
    min_team_size               INTEGER NOT NULL DEFAULT 1,
    max_team_size               INTEGER NOT NULL DEFAULT 5,
    allow_individual            BOOLEAN NOT NULL DEFAULT FALSE,
    allow_multiple_entries      BOOLEAN NOT NULL DEFAULT FALSE,
    requires_project_submission BOOLEAN NOT NULL DEFAULT TRUE,
    requires_prototype          BOOLEAN NOT NULL DEFAULT FALSE,
    requires_ticket             BOOLEAN NOT NULL DEFAULT TRUE,
    payment_required            BOOLEAN NOT NULL DEFAULT FALSE,
    fee_amount                  INTEGER NOT NULL DEFAULT 0,
    fee_mode                    TEXT NOT NULL DEFAULT 'free'
                                CHECK (fee_mode IN ('free','per_team','per_member')),
    currency                    TEXT NOT NULL DEFAULT 'INR',
    upi_id                      TEXT NOT NULL DEFAULT '',
    payee_name                  TEXT NOT NULL DEFAULT '',
    payment_qr_url              TEXT NOT NULL DEFAULT '',
    form_id                     TEXT,
    max_registrations           INTEGER NOT NULL DEFAULT 500,
    created_by                  UUID REFERENCES public.members(id) ON DELETE SET NULL,
    created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_events_status ON public.events(status);
CREATE INDEX IF NOT EXISTS idx_events_slug ON public.events(slug);

-- 3. EVENT-SCOPED TEAMS & INVITATIONS
ALTER TABLE public.teams
    ADD COLUMN IF NOT EXISTS event_uuid UUID REFERENCES public.events(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS locked_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS locked_reason TEXT NOT NULL DEFAULT '';

ALTER TABLE public.team_members
    ADD COLUMN IF NOT EXISTS event_uuid UUID REFERENCES public.events(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active';

CREATE INDEX IF NOT EXISTS idx_teams_event_uuid ON public.teams(event_uuid);
CREATE UNIQUE INDEX IF NOT EXISTS uq_team_members_event_member
    ON public.team_members(event_uuid, member_id)
    WHERE event_uuid IS NOT NULL AND status = 'active';

CREATE TABLE IF NOT EXISTS public.team_invitations (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    token_hash      TEXT UNIQUE NOT NULL,
    invite_code     TEXT UNIQUE NOT NULL,
    event_uuid      UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
    team_id         UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
    created_by      UUID NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
    invited_email   TEXT NOT NULL DEFAULT '',
    expires_at      TIMESTAMPTZ NOT NULL,
    max_uses        INTEGER NOT NULL DEFAULT 5,
    current_uses    INTEGER NOT NULL DEFAULT 0,
    status          TEXT NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending','accepted','expired','revoked','rejected')),
    accepted_by     UUID REFERENCES public.members(id) ON DELETE SET NULL,
    accepted_at     TIMESTAMPTZ,
    revoked_at      TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_invites_team ON public.team_invitations(team_id);
CREATE INDEX IF NOT EXISTS idx_invites_code ON public.team_invitations(invite_code);

-- 4. PRIVATE FILES (Protected Uploads)
CREATE TABLE IF NOT EXISTS public.private_files (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_member_id UUID REFERENCES public.members(id) ON DELETE SET NULL,
    team_id         UUID REFERENCES public.teams(id) ON DELETE SET NULL,
    event_uuid      UUID REFERENCES public.events(id) ON DELETE SET NULL,
    purpose         TEXT NOT NULL DEFAULT 'general',
    original_name   TEXT NOT NULL,
    mime_type       TEXT NOT NULL,
    size_bytes      INTEGER NOT NULL,
    storage_backend TEXT NOT NULL DEFAULT 'local',
    storage_path    TEXT NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_private_files_owner ON public.private_files(owner_member_id);
CREATE INDEX IF NOT EXISTS idx_private_files_team ON public.private_files(team_id);

-- 5. CANONICAL EVENT REGISTRATIONS & PAYMENTS
CREATE TABLE IF NOT EXISTS public.event_registrations (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    registration_code       TEXT UNIQUE NOT NULL,
    event_uuid              UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
    team_id                 UUID REFERENCES public.teams(id) ON DELETE SET NULL,
    member_id               UUID REFERENCES public.members(id) ON DELETE SET NULL,
    participation_mode      TEXT NOT NULL DEFAULT 'team' CHECK (participation_mode IN ('team','individual')),
    roster_snapshot         JSONB NOT NULL DEFAULT '[]'::jsonb,
    form_id                 TEXT NOT NULL DEFAULT '',
    answers                 JSONB NOT NULL DEFAULT '{}'::jsonb,
    status                  TEXT NOT NULL DEFAULT 'draft'
                            CHECK (status IN ('draft','submitted','pending_payment','pending_verification','confirmed','waitlisted','cancelled','rejected')),
    payment_status          TEXT NOT NULL DEFAULT 'not_required'
                            CHECK (payment_status IN ('not_required','pending','successful','failed','refund_pending','refunded')),
    legacy_submission_id    TEXT UNIQUE,
    legacy_team_id          TEXT,
    confirmed_at            TIMESTAMPTZ,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_evreg_event ON public.event_registrations(event_uuid);
CREATE INDEX IF NOT EXISTS idx_evreg_team ON public.event_registrations(team_id);
CREATE INDEX IF NOT EXISTS idx_evreg_member ON public.event_registrations(member_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_evreg_event_team
    ON public.event_registrations(event_uuid, team_id)
    WHERE team_id IS NOT NULL AND status NOT IN ('cancelled','rejected');
CREATE UNIQUE INDEX IF NOT EXISTS uq_evreg_event_individual
    ON public.event_registrations(event_uuid, member_id)
    WHERE participation_mode = 'individual' AND member_id IS NOT NULL AND status NOT IN ('cancelled','rejected');

CREATE TABLE IF NOT EXISTS public.payments (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    registration_id     UUID NOT NULL REFERENCES public.event_registrations(id) ON DELETE CASCADE,
    event_uuid          UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
    member_id           UUID REFERENCES public.members(id) ON DELETE SET NULL,
    amount              INTEGER NOT NULL DEFAULT 0,
    currency            TEXT NOT NULL DEFAULT 'INR',
    fee_mode            TEXT NOT NULL DEFAULT 'free',
    provider            TEXT NOT NULL DEFAULT 'manual',
    status              TEXT NOT NULL DEFAULT 'not_required'
                        CHECK (status IN ('not_required','pending','successful','failed','refund_pending','refunded')),
    utr_number          TEXT NOT NULL DEFAULT '',
    receipt_file_id     UUID REFERENCES public.private_files(id) ON DELETE SET NULL,
    gateway_order_id    TEXT NOT NULL DEFAULT '',
    gateway_payment_id  TEXT NOT NULL DEFAULT '',
    gateway_signature   TEXT NOT NULL DEFAULT '',
    verified_by         UUID REFERENCES public.members(id) ON DELETE SET NULL,
    verified_at         TIMESTAMPTZ,
    notes               TEXT NOT NULL DEFAULT '',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_payments_reg ON public.payments(registration_id);

-- 6. SHARED PROJECT WORKSPACE, VERSIONS & REVIEWS
ALTER TABLE public.project_submissions
    ADD COLUMN IF NOT EXISTS event_uuid UUID REFERENCES public.events(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS registration_id UUID REFERENCES public.event_registrations(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS short_summary TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS target_audience TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS innovation TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS market_opportunity TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS expected_impact TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS prototype_url TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS pitch_video_url TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS figma_url TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS submission_status TEXT NOT NULL DEFAULT 'draft',
    ADD COLUMN IF NOT EXISTS draft_version INTEGER NOT NULL DEFAULT 1,
    ADD COLUMN IF NOT EXISTS last_edited_by UUID REFERENCES public.members(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS last_edited_at TIMESTAMPTZ DEFAULT NOW(),
    ADD COLUMN IF NOT EXISTS submitted_by UUID REFERENCES public.members(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS is_locked BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS evaluation_score NUMERIC(5,2);

CREATE UNIQUE INDEX IF NOT EXISTS uq_project_team_event
    ON public.project_submissions(team_id, event_uuid)
    WHERE event_uuid IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.project_versions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id      UUID NOT NULL REFERENCES public.project_submissions(id) ON DELETE CASCADE,
    version_number  INTEGER NOT NULL,
    submitted_by    UUID REFERENCES public.members(id) ON DELETE SET NULL,
    snapshot        JSONB NOT NULL,
    file_ids        JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (project_id, version_number)
);

CREATE TABLE IF NOT EXISTS public.project_reviews (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id      UUID NOT NULL REFERENCES public.project_submissions(id) ON DELETE CASCADE,
    reviewer_id     UUID NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
    score           NUMERIC(5,2),
    recommendation  TEXT NOT NULL DEFAULT '',
    public_feedback TEXT NOT NULL DEFAULT '',
    private_notes   TEXT NOT NULL DEFAULT '',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_reviews_project ON public.project_reviews(project_id);

CREATE TABLE IF NOT EXISTS public.status_history (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    entity_type TEXT NOT NULL,
    entity_id   TEXT NOT NULL,
    field_name  TEXT NOT NULL,
    old_value   TEXT NOT NULL DEFAULT '',
    new_value   TEXT NOT NULL,
    reason      TEXT NOT NULL DEFAULT '',
    changed_by  UUID REFERENCES public.members(id) ON DELETE SET NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_status_history_entity ON public.status_history(entity_type, entity_id);

-- 7. UNIFIED QR TICKETS & PER-MEMBER CHECK-IN
ALTER TABLE public.tickets
    ADD COLUMN IF NOT EXISTS registration_id UUID REFERENCES public.event_registrations(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS event_uuid UUID REFERENCES public.events(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS ticket_type TEXT NOT NULL DEFAULT 'team',
    ADD COLUMN IF NOT EXISTS token_hash TEXT UNIQUE,
    ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active',
    ADD COLUMN IF NOT EXISTS revoked_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS revoked_reason TEXT NOT NULL DEFAULT '';

ALTER TABLE public.tickets ALTER COLUMN member_id DROP NOT NULL;

CREATE TABLE IF NOT EXISTS public.ticket_checkins (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_id           UUID NOT NULL REFERENCES public.tickets(id) ON DELETE CASCADE,
    event_uuid          UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
    member_id           UUID REFERENCES public.members(id) ON DELETE CASCADE,
    participant_name    TEXT NOT NULL DEFAULT '',
    participant_email   TEXT NOT NULL DEFAULT '',
    checked_in_by       UUID REFERENCES public.members(id) ON DELETE SET NULL,
    checked_in_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    notes               TEXT NOT NULL DEFAULT '',
    UNIQUE (ticket_id, member_id)
);
CREATE INDEX IF NOT EXISTS idx_checkins_ticket ON public.ticket_checkins(ticket_id);

-- 8. CONFIGURABLE NEXCOIN RULES, SOCIAL PROOF & REDEMPTIONS
CREATE TABLE IF NOT EXISTS public.nexcoin_rules (
    rule_key            TEXT PRIMARY KEY,
    title               TEXT NOT NULL,
    description         TEXT NOT NULL DEFAULT '',
    amount              INTEGER NOT NULL DEFAULT 0,
    distribution_mode   TEXT NOT NULL DEFAULT 'individual'
                        CHECK (distribution_mode IN ('individual','team_split','team_each')),
    is_active           BOOLEAN NOT NULL DEFAULT TRUE,
    updated_by          UUID REFERENCES public.members(id) ON DELETE SET NULL,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.nexcoin_transactions
    ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'system',
    ADD COLUMN IF NOT EXISTS reference_id TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS approval_status TEXT NOT NULL DEFAULT 'available',
    ADD COLUMN IF NOT EXISTS idempotency_key TEXT UNIQUE;

CREATE TABLE IF NOT EXISTS public.social_proof_submissions (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    member_id           UUID NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
    event_uuid          UUID REFERENCES public.events(id) ON DELETE SET NULL,
    platform            TEXT NOT NULL,
    post_url            TEXT NOT NULL,
    screenshot_file_id  UUID REFERENCES public.private_files(id) ON DELETE SET NULL,
    campaign            TEXT NOT NULL DEFAULT '',
    description         TEXT NOT NULL DEFAULT '',
    status              TEXT NOT NULL DEFAULT 'pending_review'
                        CHECK (status IN ('pending_review','approved','rejected')),
    coins_awarded       INTEGER NOT NULL DEFAULT 0,
    reviewer_id         UUID REFERENCES public.members(id) ON DELETE SET NULL,
    review_notes        TEXT NOT NULL DEFAULT '',
    reviewed_at         TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_social_proof_member ON public.social_proof_submissions(member_id);

ALTER TABLE public.rewards
    ADD COLUMN IF NOT EXISTS image_url TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS max_per_member INTEGER NOT NULL DEFAULT 1,
    ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS terms TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS public.reward_redemptions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    redemption_code TEXT UNIQUE NOT NULL,
    reward_id       UUID NOT NULL REFERENCES public.rewards(id) ON DELETE CASCADE,
    member_id       UUID NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
    cost_coins      INTEGER NOT NULL,
    status          TEXT NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending','approved','ready_for_collection','fulfilled','rejected','cancelled','refunded')),
    pickup_notes    TEXT NOT NULL DEFAULT '',
    fulfilled_by    UUID REFERENCES public.members(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_redemptions_member ON public.reward_redemptions(member_id);

-- 9. NOTIFICATIONS & AUDIT LOGS
ALTER TABLE public.notifications
    ADD COLUMN IF NOT EXISTS link_url TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS event_uuid UUID REFERENCES public.events(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS public.audit_logs (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id    UUID REFERENCES public.members(id) ON DELETE SET NULL,
    actor_role  TEXT NOT NULL DEFAULT '',
    action      TEXT NOT NULL,
    target_type TEXT NOT NULL DEFAULT '',
    target_id   TEXT NOT NULL DEFAULT '',
    details     JSONB NOT NULL DEFAULT '{}'::jsonb,
    ip_address  TEXT NOT NULL DEFAULT '',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON public.audit_logs(created_at DESC);
