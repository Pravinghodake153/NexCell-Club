# NEXCELL — Venture Cell Ecosystem (Mirai School of Technology, Bengaluru)

Official web platform and integrated member ecosystem for **NEXCELL — Venture Cell, Mirai School of Technology, Bengaluru**.

The platform unifies the public landing page, authentication & member onboarding, central event management, event-scoped teams & invitations, dynamic event registrations, versioned project workspaces, QR ticketing & check-in, Nexcoin rewards, and role-based admin panels behind a single Python HTTP server + PostgreSQL/Supabase backend.

---

## Architecture Overview

- **Frontend**: Vanilla HTML, CSS, and JavaScript (`index.html`, `register/`, `invite/`, `dashboard/`, `form/`, `ticket/`, `cell/admin/`, `cell/form/admin/`).
- **Backend Server**: Python HTTP server (`server.py`) with modular domain services:
  - `auth_service.py`: Google/GitHub OAuth + Email/Password login, email verification, HTTP-only session cookies, CSRF tokens, RBAC (`member`, `staff`, `admin`, `superadmin`).
  - `event_service.py`: Central `events` catalog, registration windows, team size rules, payment configs.
  - `team_service.py`: Event-scoped teams, cryptographic team invitations, captaincy transfer, member leave/remove.
  - `registration_service.py`: Dynamic form sync & canonical `event_registrations` + `payments`.
  - `project_service.py`: Autosaved drafts (`draft_version` optimistic locking), immutable `project_versions`, verification vs. selection separation, private reviewer notes vs. public feedback.
  - `ticket_service.py`: Confirmed-registration QR tickets (`qr_token`) and per-member `ticket_checkins`.
  - `nexcoin_service.py`: Configurable `nexcoin_rules`, append-only idempotent `nexcoin_transactions`, social proof verification, `rewards` & `reward_redemptions`.
  - `notification_service.py`, `admin_service.py`, `file_service.py`, `security_utils.py`.
- **Database & Storage**: PostgreSQL (Supabase) managed via `migrations/` and `db_migrator.py`, plus private document storage (`private_uploads/` / Supabase private bucket) served via short-lived HMAC-signed URLs (`/api/files/...`).

---

## Local Development Setup

1. **Install dependencies**:
   ```bash
   python3 -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   ```
2. **Configure environment**:
   Copy `.env.example` to `.env` and fill in `DATABASE_URL` (or `POSTGRES_URL`), `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SESSION_SECRET`, and OAuth credentials.
3. **Run database migrations**:
   ```bash
   python3 db_migrator.py
   ```
4. **Optionally migrate legacy submissions** (idempotent):
   ```bash
   python3 scripts/migrate_legacy_ecosystem.py
   ```
5. **Promote an admin user**:
   ```bash
   python3 scripts/promote_admin.py you@example.com superadmin
   ```
6. **Start the server**:
   ```bash
   python3 server.py
   ```
   Open `http://localhost:8000` (or the configured `PORT`).

---

## Testing

Run the end-to-end verification suite against a running server:

```bash
python3 tests/test_ecosystem_e2e.py
```

---

## Production Deployment

See [`DEPLOYMENT.md`](DEPLOYMENT.md) for full production environment variables, cookie/TLS settings, migration checklist, and admin bootstrap instructions.
