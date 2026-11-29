"""
db_migrator.py — Versioned SQL Migration Runner for NexCell
============================================================
Applies ordered SQL files from migrations/ idempotently using public.schema_migrations.
"""

import os
import psycopg2
import psycopg2.extras
from dotenv import load_dotenv

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
load_dotenv(os.path.join(BASE_DIR, '.env'))
MIGRATIONS_DIR = os.path.join(BASE_DIR, 'migrations')


def get_conn():
    db_url = os.environ.get('DATABASE_URL', '')
    if not db_url:
        raise RuntimeError('DATABASE_URL is not configured in .env')
    return psycopg2.connect(db_url, cursor_factory=psycopg2.extras.RealDictCursor)


def run_all_migrations() -> list[str]:
    """Run all unapplied *.sql files in migrations/ in sorted order."""
    if not os.path.isdir(MIGRATIONS_DIR):
        return []

    applied_now: list[str] = []
    files = sorted(f for f in os.listdir(MIGRATIONS_DIR) if f.endswith('.sql'))
    conn = get_conn()
    try:
        with conn:
            with conn.cursor() as cur:
                cur.execute("""
                    CREATE TABLE IF NOT EXISTS public.schema_migrations (
                        version     TEXT PRIMARY KEY,
                        applied_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
                    );
                """)
                cur.execute("SELECT version FROM public.schema_migrations")
                already = {r['version'] for r in cur.fetchall()}

        for fname in files:
            if fname in already:
                continue
            fpath = os.path.join(MIGRATIONS_DIR, fname)
            with open(fpath, 'r', encoding='utf-8') as fh:
                sql = fh.read()
            with conn:
                with conn.cursor() as cur:
                    cur.execute(sql)
                    cur.execute(
                        "INSERT INTO public.schema_migrations (version) VALUES (%s) ON CONFLICT DO NOTHING",
                        (fname,),
                    )
            applied_now.append(fname)
            print(f"[Migrator] Applied {fname}")
    finally:
        conn.close()
    return applied_now


if __name__ == '__main__':
    applied = run_all_migrations()
    print(f"Migrations complete. Newly applied: {applied}")
