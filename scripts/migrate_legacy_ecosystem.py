"""
scripts/migrate_legacy_ecosystem.py — Idempotent Legacy-to-Canonical Ecosystem Migration
======================================================================================
Preserves all existing legacy submissions (including 25xxxxxxx Team IDs, answers,
uploaded file references, and payment statuses) and maps them into the canonical
events, teams, event_registrations, payments, project_submissions, project_versions,
and tickets tables without overwriting or deleting historical records.

Usage:
    python3 scripts/migrate_legacy_ecosystem.py
"""

import json
import os
import secrets
import sys

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT_DIR)

import db_migrator  # noqa: E402
import ticket_service  # noqa: E402


def main():
    db_migrator.run_all_migrations()
    conn = db_migrator.get_conn()
    migrated = 0
    skipped = 0

    try:
        with conn:
            with conn.cursor() as cur:
                cur.execute("SELECT id, slug FROM public.events WHERE slug = 'ideathon-2026' LIMIT 1")
                ev = cur.fetchone()
                if not ev:
                    raise RuntimeError("Default event 'ideathon-2026' not found. Run migrations first.")
                default_event_uuid = str(ev['id'])

                cur.execute("SELECT * FROM public.submissions ORDER BY created_at ASC")
                legacy_rows = cur.fetchall()

                for row in legacy_rows:
                    sid = str(row['id'])
                    payload = dict(row.get('payload') or {})
                    if payload.get('isPreview'):
                        skipped += 1
                        continue

                    cur.execute("SELECT id FROM public.event_registrations WHERE legacy_submission_id = %s", (sid,))
                    if cur.fetchone():
                        skipped += 1
                        continue

                    # Only link to an existing verified member if user_id or verified email matches
                    member_id = None
                    if row.get('user_id'):
                        cur.execute("SELECT id FROM public.members WHERE oauth_id = %s OR LOWER(email) = LOWER(%s) LIMIT 1",
                                    (str(row['user_id']), str(row.get('user_email') or '')))
                        m = cur.fetchone()
                        if m:
                            member_id = str(m['id'])
                    elif row.get('user_email'):
                        cur.execute("SELECT id FROM public.members WHERE LOWER(email) = LOWER(%s) AND email_verified = TRUE LIMIT 1",
                                    (str(row['user_email']),))
                        m = cur.fetchone()
                        if m:
                            member_id = str(m['id'])

                    leader = payload.get('leader') or {}
                    answers = payload.get('answers') or {}
                    idea = payload.get('idea') or {}
                    members = payload.get('members') or []
                    legacy_tid = str(row.get('team_id') or payload.get('team_id') or sid).strip()
                    team_name = str(payload.get('team_name') or payload.get('teamName') or f"Team {legacy_tid}").strip()[:60]

                    team_id = None
                    if member_id:
                        cur.execute("SELECT id FROM public.teams WHERE team_code = %s LIMIT 1", (legacy_tid,))
                        t = cur.fetchone()
                        if t:
                            team_id = str(t['id'])
                        else:
                            cur.execute("SELECT team_id FROM public.team_members WHERE member_id = %s AND event_uuid = %s AND status = 'active'", (member_id, default_event_uuid))
                            tm_ex = cur.fetchone()
                            if tm_ex:
                                team_id = str(tm_ex['team_id'])
                            else:
                                cur.execute(
                                    """
                                    INSERT INTO public.teams (team_name, team_code, invite_code, captain_id, event_id, event_uuid, max_size)
                                    VALUES (%s, %s, %s, %s, 'ideathon-2026', %s, %s)
                                    RETURNING id
                                    """,
                                    (team_name, legacy_tid, f"INV-{secrets.token_hex(4).upper()}", member_id, default_event_uuid, max(5, 1 + len(members))),
                                )
                                team_id = str(cur.fetchone()['id'])
                                cur.execute(
                                    "INSERT INTO public.team_members (team_id, member_id, event_uuid, role, status) VALUES (%s, %s, %s, 'captain', 'active') ON CONFLICT DO NOTHING",
                                    (team_id, member_id, default_event_uuid),
                                )

                    roster_snapshot = [{'name': leader.get('name', ''), 'email': leader.get('email', ''), 'role': 'captain'}]
                    for mem in members:
                        roster_snapshot.append({'name': (mem or {}).get('name', ''), 'email': (mem or {}).get('email', ''), 'role': 'member'})

                    legacy_status = str(row.get('status') or 'pending').lower()
                    legacy_pay = str(row.get('payment_status') or 'pending').lower()
                    if legacy_status in ('accepted', 'confirmed') or legacy_pay == 'verified':
                        reg_status = 'confirmed'
                        pay_status = 'successful'
                    elif legacy_status == 'rejected':
                        reg_status = 'rejected'
                        pay_status = 'failed'
                    else:
                        reg_status = 'pending_verification'
                        pay_status = 'pending'

                    if team_id:
                        cur.execute(
                            """
                            SELECT id FROM public.event_registrations
                            WHERE event_uuid = %s AND team_id = %s AND status != 'cancelled'
                            LIMIT 1
                            """,
                            (default_event_uuid, team_id),
                        )
                        if cur.fetchone():
                            skipped += 1
                            continue

                    cur.execute(
                        """
                        INSERT INTO public.event_registrations
                            (registration_code, event_uuid, team_id, member_id, participation_mode,
                             roster_snapshot, form_id, answers, status, payment_status,
                             legacy_submission_id, legacy_team_id, confirmed_at)
                        VALUES (%s, %s, %s, %s, 'team', %s::jsonb, %s, %s::jsonb, %s, %s, %s, %s,
                                CASE WHEN %s = 'confirmed' THEN NOW() ELSE NULL END)
                        RETURNING id
                        """,
                        (
                            f"LEG-{sid}", default_event_uuid, team_id, member_id,
                            json.dumps(roster_snapshot), str(row.get('form_id') or 'form_ideathon_default'),
                            json.dumps(answers), reg_status, pay_status, sid, legacy_tid, reg_status,
                        ),
                    )
                    reg_id = str(cur.fetchone()['id'])

                    pay_info = payload.get('payment') or {}
                    cur.execute(
                        """
                        INSERT INTO public.payments (registration_id, event_uuid, member_id, amount, currency, fee_mode, provider, status, utr_number)
                        VALUES (%s, %s, %s, %s, 'INR', 'per_team', 'manual', %s, %s)
                        """,
                        (reg_id, default_event_uuid, member_id, int(pay_info.get('amount') or 0), pay_status, str(pay_info.get('utr_number') or payload.get('payment_utr') or '')[:80]),
                    )

                    if team_id and idea.get('title'):
                        cur.execute("SELECT id FROM public.project_submissions WHERE team_id = %s AND event_uuid = %s", (team_id, default_event_uuid))
                        if not cur.fetchone():
                            cur.execute(
                                """
                                INSERT INTO public.project_submissions
                                    (team_id, event_uuid, event_id, registration_id, title, problem_statement,
                                     solution_description, tech_stack, pitch_video_url, submission_status, verification_status, selection_status)
                                VALUES (%s, %s, 'ideathon-2026', %s, %s, %s, %s, %s, %s, 'submitted', 'pending', 'in_review')
                                RETURNING id
                                """,
                                (
                                    team_id, default_event_uuid, reg_id,
                                    str(idea.get('title'))[:160],
                                    str(answers.get('q_problem_statement') or idea.get('description') or '')[:2500],
                                    str(idea.get('description') or '')[:3500],
                                    str(answers.get('q_tech_stack') or '')[:400],
                                    str(idea.get('video_link') or '')[:250],
                                ),
                            )
                            proj_id = str(cur.fetchone()['id'])
                            cur.execute(
                                "INSERT INTO public.project_versions (project_id, version_number, submitted_by, snapshot) VALUES (%s, 1, %s, %s::jsonb)",
                                (proj_id, member_id, json.dumps({'title': idea.get('title'), 'description': idea.get('description')})),
                            )

                    if reg_status == 'confirmed':
                        ticket_service.issue_ticket_for_registration_tx(cur, reg_id)

                    migrated += 1
        print(f"Legacy migration complete. Migrated: {migrated}, Skipped/Already Migrated: {skipped}")
    finally:
        conn.close()


if __name__ == '__main__':
    main()
