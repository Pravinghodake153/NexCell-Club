-- ══════════════════════════════════════════════════════════════
-- NEXCELL INTEGRATED ECOSYSTEM MIGRATION 002
-- Seed default canonical event (if none) and configurable Nexcoin rules.
-- ══════════════════════════════════════════════════════════════

INSERT INTO public.events (
    slug, title, description, category, location, timezone,
    event_start, event_end, registration_open, registration_close, submission_deadline,
    status, participation_type, eligibility_rules, min_team_size, max_team_size,
    allow_individual, requires_project_submission, requires_ticket,
    payment_required, fee_amount, fee_mode, currency, upi_id, payee_name, payment_qr_url,
    form_id, max_registrations
)
SELECT
    'ideathon-2026',
    'NexCell Ideathon 2026: Venture Cell Cohort',
    'Mirai School of Technology, Bengaluru — Flagship Innovation Challenge. Build, validate, and pitch real startup prototypes.',
    'Ideathon',
    'Mirai Innovation Campus, Rathinam Campus, Bengaluru',
    'Asia/Kolkata',
    '2026-12-15T09:30:00+05:30',
    '2026-12-16T18:00:00+05:30',
    '2026-03-01T09:00:00+05:30',
    '2026-12-10T23:59:00+05:30',
    '2026-12-12T23:59:00+05:30',
    'registration_open',
    'team',
    'Open to college students and innovators. Teams of 1 to 5 members.',
    1, 5,
    FALSE, TRUE, TRUE,
    TRUE, 340, 'per_team', 'INR', 'nexcell@icici', 'NexCell Innovation Cell',
    '/images/payment/upi-qr.png',
    'form_ideathon_default',
    500
WHERE NOT EXISTS (SELECT 1 FROM public.events WHERE slug = 'ideathon-2026');

INSERT INTO public.nexcoin_rules (rule_key, title, description, amount, distribution_mode, is_active)
VALUES
    ('profile_completion', 'Profile Completion', 'Awarded once when member profile reaches 100% completion', 25, 'individual', TRUE),
    ('member_onboarding', 'Member Onboarding', 'Welcome bonus after email verification and onboarding', 20, 'individual', TRUE),
    ('event_registration', 'Event Registration Confirmed', 'Awarded when an event registration is confirmed', 50, 'team_each', TRUE),
    ('event_attendance', 'Verified Event Check-In', 'Awarded when checked in at the event venue', 75, 'individual', TRUE),
    ('project_submission', 'Project Submission', 'Awarded when a team submits its canonical project', 100, 'team_split', TRUE),
    ('prototype_completion', 'Verified Prototype Bonus', 'Awarded when prototype is verified by reviewers', 100, 'team_each', TRUE),
    ('social_post', 'Verified Social Post', 'Awarded when an admin approves a submitted social activity proof', 40, 'individual', TRUE),
    ('workshop_participation', 'Workshop Participation', 'Awarded for attending a NexCell workshop', 50, 'individual', TRUE),
    ('volunteering', 'Event Volunteering', 'Awarded for verified volunteering support', 80, 'individual', TRUE)
ON CONFLICT (rule_key) DO NOTHING;
