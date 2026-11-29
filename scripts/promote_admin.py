"""
scripts/promote_admin.py — Promote a member account to admin / superadmin / reviewer / checkin
===============================================================================================
Usage:
    python3 scripts/promote_admin.py <email> [role]
Default role: superadmin
"""

import os
import sys

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT_DIR)

import auth_service  # noqa: E402

ALLOWED_ROLES = {'member', 'captain', 'reviewer', 'checkin', 'admin', 'superadmin'}


def main():
    if len(sys.argv) < 2:
        print("Usage: python3 scripts/promote_admin.py <email> [role]")
        sys.exit(1)
    email = sys.argv[1].strip().lower()
    role = (sys.argv[2] if len(sys.argv) > 2 else 'superadmin').strip().lower()
    if role not in ALLOWED_ROLES:
        print(f"Invalid role '{role}'. Allowed: {sorted(ALLOWED_ROLES)}")
        sys.exit(1)

    conn = auth_service._get_conn()
    with conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE public.members
                SET role = %s, account_state = 'active', email_verified = TRUE, updated_at = NOW()
                WHERE LOWER(email) = %s
                RETURNING id, email, role, account_state
                """,
                (role, email),
            )
            row = cur.fetchone()
    conn.close()
    if not row:
        print(f"Member with email '{email}' not found. Sign in once first, then promote.")
        sys.exit(1)
    print(f"Updated member: {dict(row)}")


if __name__ == '__main__':
    main()
