"""One-time migration script to sync local JSON forms, submissions, site content, and uploads into Supabase.

Run after pasting keys into .env and running supabase/schema.sql:
    python3 scripts/migrate_to_supabase.py
"""

import json
import mimetypes
import os
import sys

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT_DIR)

import supabase_client  # noqa: E402


def load_json(path, default):
    if not os.path.exists(path):
        return default
    with open(path, "r", encoding="utf-8") as fh:
        return json.load(fh)


def main():
    if not supabase_client.is_db_configured():
        print("Error: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env before migrating.")
        sys.exit(1)

    # 1. Migrate Forms
    forms_dir = os.path.join(ROOT_DIR, "data", "forms")
    forms_migrated = 0
    if os.path.isdir(forms_dir):
        for fname in sorted(os.listdir(forms_dir)):
            if fname.endswith(".json"):
                form_data = load_json(os.path.join(forms_dir, fname), {})
                if form_data.get("id") and supabase_client.upsert_form(form_data):
                    forms_migrated += 1
    print(f"Migrated forms: {forms_migrated}")

    # 2. Migrate Submissions (merge submissions.json + registrations.json deduplicated by id)
    subs = load_json(os.path.join(ROOT_DIR, "data", "submissions.json"), [])
    regs = load_json(os.path.join(ROOT_DIR, "data", "registrations.json"), [])
    seen = set()
    subs_migrated = 0
    for item in list(subs) + list(regs):
        sid = str(item.get("id") or item.get("submission_id") or item.get("team_id") or "").strip()
        if not sid or sid in seen:
            continue
        seen.add(sid)
        item.setdefault("id", sid)
        if supabase_client.upsert_submission(item):
            subs_migrated += 1
    print(f"Migrated submissions: {subs_migrated}")

    # 3. Migrate Site Content
    site_content = load_json(os.path.join(ROOT_DIR, "data", "site-content.json"), None)
    if site_content and supabase_client.upsert_site_content(site_content):
        print("Migrated site-content.json")

    # 4. Migrate existing local uploads -> Supabase Storage
    uploads_dir = os.path.join(ROOT_DIR, "uploads")
    files_uploaded = 0
    if os.path.isdir(uploads_dir):
        for fname in sorted(os.listdir(uploads_dir)):
            if fname.startswith("."):
                continue
            fpath = os.path.join(uploads_dir, fname)
            if os.path.isfile(fpath):
                ctype, _ = mimetypes.guess_type(fpath)
                with open(fpath, "rb") as fh:
                    url = supabase_client.upload_file(f"legacy/{fname}", fh.read(), ctype or "application/octet-stream")
                if url:
                    files_uploaded += 1
    print(f"Uploaded legacy files to Supabase Storage: {files_uploaded}")


if __name__ == "__main__":
    main()
