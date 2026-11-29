# NexCell Production Deployment Guide

## Architecture Note
NexCell is **not** a pure static GitHub Pages site anymore: the Member Portal, Event Registration, Shared Project Workspace, QR Check-In, Nexcoin Ledger, and Admin Studio require the Python backend and PostgreSQL (Supabase).

- **Frontend + API**: Host behind an HTTPS reverse proxy (Nginx / Caddy / Cloudflare) on a VPS, Render, Railway, or Fly.io.
- **Database & Storage**: Supabase PostgreSQL (`DATABASE_URL`) + Private Supabase Storage bucket (`nexcell-uploads`, `public = false`).

---

## 1. Environment Setup
1. Copy `.env.example` to `.env` and populate all secrets.
2. Set `COOKIE_SECURE=true` in production (requires HTTPS).
3. Set `DEV_SHOW_VERIFY_TOKEN=false` in production and configure SMTP/email delivery for verification tokens.
4. Set `BOOTSTRAP_SUPERADMIN_EMAILS` to the initial admin email(s), or promote an account via:
   ```bash
   python3 scripts/promote_admin.py admin@example.com superadmin
   ```

## 2. Database & Legacy Migration
```bash
pip install -r requirements.txt
python3 db_migrator.py
python3 scripts/migrate_legacy_ecosystem.py
```

## 3. Supabase OAuth & Storage
- In Supabase Dashboard -> Authentication -> URL Configuration:
  - Site URL: `https://nexcell.club`
  - Redirect URLs: `https://nexcell.club/register`, `https://nexcell.club/dashboard`
- Enable Google and GitHub OAuth providers.
- Run `supabase/schema.sql` and ensure `nexcell-uploads` bucket has `public = false`.

## 4. Running Behind Nginx / Caddy (Production)
Do not expose `python3 server.py` directly on port 80/443 without a reverse proxy:
```nginx
server {
    listen 443 ssl http2;
    server_name nexcell.club;
    client_max_body_size 12M;

    location / {
        proxy_pass http://127.0.0.1:8000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

## 5. Backups & Recovery
- Schedule daily `pg_dump` backups of PostgreSQL and snapshot `private_uploads/` (or rely on Supabase automated PITR + Storage backups).
- Never commit `.env`, `private_uploads/`, `data/submissions.json`, or `data/registrations.json`.
