"""
portal_service.py — NexCell Member Portal Facade & Profile Operations
====================================================================
Delegates domain operations to focused services while preserving
profile updates and DB migration bootstrap.
"""

from typing import Optional

import db_migrator
import nexcoin_service
import security_utils


def run_portal_migration():
    """Run all versioned SQL migrations cleanly."""
    try:
        db_migrator.run_all_migrations()
        print("[Portal] Versioned portal migrations verified OK")
    except Exception as e:
        print(f"[Portal] Migration error: {e}")


def get_member_profile(member_id: str) -> Optional[dict]:
    try:
        conn = db_migrator.get_conn()
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, email, full_name, phone, college, university, department,
                       academic_year, linkedin_url, github_url, avatar_url, role,
                       email_verified, onboarded, nexcoin_balance, pending_nexcoin_balance,
                       profile_pct, account_state, created_at
                FROM public.members WHERE id = %s
                """,
                (member_id,),
            )
            row = cur.fetchone()
        conn.close()
        return security_utils.json_safe(dict(row)) if row else None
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
        avatar_url    = str(data.get('avatar_url', '')).strip()[:300]

        for u in (linkedin_url, github_url, avatar_url):
            if not security_utils.is_safe_http_url(u):
                return {'ok': False, 'error': 'Profile URLs must start with http:// or https://'}

        fields = [full_name, phone, college, department, academic_year, linkedin_url, github_url]
        filled = sum(1 for f in fields if f)
        pct = min(100, int((filled / len(fields)) * 100))
        onboarded = bool(full_name and phone and college and department and academic_year)

        conn = db_migrator.get_conn()
        with conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE public.members
                    SET full_name = COALESCE(NULLIF(%s, ''), full_name),
                        phone = %s,
                        college = %s,
                        university = %s,
                        department = %s,
                        academic_year = %s,
                        linkedin_url = %s,
                        github_url = %s,
                        avatar_url = COALESCE(NULLIF(%s, ''), avatar_url),
                        profile_pct = %s,
                        onboarded = (onboarded OR %s),
                        updated_at = NOW()
                    WHERE id = %s
                    RETURNING id, full_name, college, profile_pct, onboarded
                    """,
                    (full_name, phone, college, university, department, academic_year,
                     linkedin_url, github_url, avatar_url, pct, onboarded, member_id),
                )
                updated = cur.fetchone()
                if pct == 100:
                    nexcoin_service.award_by_rule(
                        cur, 'profile_completion', [member_id],
                        reference_id=member_id, description='Completed 100% of member profile',
                        idempotency_prefix='profile_complete',
                    )
                if onboarded:
                    nexcoin_service.award_by_rule(
                        cur, 'member_onboarding', [member_id],
                        reference_id=member_id, description='Completed member onboarding',
                        idempotency_prefix='member_onboarded',
                    )
        conn.close()
        try:
            import auth_service
            auth_service.invalidate_member_cache(member_id)
        except Exception:
            pass
        return {'ok': True, 'profile': security_utils.json_safe(dict(updated))}
    except Exception as e:
        return {'ok': False, 'error': str(e)}
