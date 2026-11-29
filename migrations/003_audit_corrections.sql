-- ══════════════════════════════════════════════════════════════
-- NEXCELL AUDIT CORRECTIONS MIGRATION 003
-- Safe, idempotent upgrades for:
-- - Configurable draft-before-confirmation permission on events
-- - Explicit project selection_status states (not_evaluated default)
-- - Full team_members membership history (Active/Left/Removed/Transferred)
-- - Multi-entry alignment & payment QR public asset path update
-- ══════════════════════════════════════════════════════════════

-- 1. Events: configurable draft-before-confirmation & public QR path
ALTER TABLE public.events
    ADD COLUMN IF NOT EXISTS allow_draft_before_confirmation BOOLEAN NOT NULL DEFAULT FALSE;

-- Migrate legacy uploads/ payment QR path to explicit public assets folder
UPDATE public.events
SET payment_qr_url = '/images/payment/upi-qr.png'
WHERE payment_qr_url LIKE '/uploads/%' OR payment_qr_url LIKE 'uploads/%';

-- 2. Project submissions: explicit not_evaluated default & valid states
UPDATE public.project_submissions
SET selection_status = 'not_evaluated'
WHERE submission_status = 'draft' AND selection_status = 'in_review';

ALTER TABLE public.project_submissions
    ALTER COLUMN selection_status SET DEFAULT 'not_evaluated';

-- 3. Team members: preserve historical rows (left / removed / transferred)
ALTER TABLE public.team_members
    ADD COLUMN IF NOT EXISTS left_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS removed_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS reason TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS action_by UUID REFERENCES public.members(id) ON DELETE SET NULL;

-- Expand status check constraint to include 'transferred'
DO $$
DECLARE
    cname TEXT;
BEGIN
    SELECT conname INTO cname
    FROM pg_constraint
    WHERE conrelid = 'public.team_members'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%status%';
    IF cname IS NOT NULL THEN
        EXECUTE format('ALTER TABLE public.team_members DROP CONSTRAINT %I', cname);
    END IF;
    ALTER TABLE public.team_members
        ADD CONSTRAINT team_members_status_check
        CHECK (status IN ('active', 'left', 'removed', 'transferred'));
END $$;

-- Replace blanket UNIQUE(team_id, member_id) with active-only partial unique index
-- so historical left/removed/transferred records are never overwritten on rejoin.
DO $$
DECLARE
    ucname TEXT;
BEGIN
    SELECT conname INTO ucname
    FROM pg_constraint
    WHERE conrelid = 'public.team_members'::regclass
      AND contype = 'u'
      AND pg_get_constraintdef(oid) LIKE '%team_id, member_id%';
    IF ucname IS NOT NULL THEN
        EXECUTE format('ALTER TABLE public.team_members DROP CONSTRAINT %I', ucname);
    END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_team_member_active
    ON public.team_members(team_id, member_id) WHERE status = 'active';
