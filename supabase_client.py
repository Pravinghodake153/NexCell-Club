"""Modular Supabase REST client for NexCell (Auth, Postgres Forms/Submissions, Storage).

Uses httpx + python-dotenv directly against Supabase official REST endpoints so
zero extra SDK installation is needed and secrets remain strictly server-side.
"""

from __future__ import annotations

import json
import os
import time
from typing import Any, Optional
from urllib.parse import quote

import httpx
from dotenv import dotenv_values

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT_DIR = BASE_DIR
ENV_FILE = os.path.join(BASE_DIR, ".env")
ALLOWED_AUTH_PROVIDERS = {"google", "github"}


def _read_config() -> dict[str, str]:
    """Read Supabase settings from environment variables and local .env file."""
    file_vals = dotenv_values(ENV_FILE) if os.path.exists(ENV_FILE) else {}

    def get_val(key: str, default: str = "") -> str:
        env_v = (os.environ.get(key) or "").strip()
        if env_v:
            return env_v
        file_v = (file_vals.get(key) or "").strip()
        return file_v or default

    url = get_val("SUPABASE_URL").rstrip("/")
    return {
        "url": url,
        "anon_key": get_val("SUPABASE_ANON_KEY"),
        "service_key": get_val("SUPABASE_SERVICE_ROLE_KEY"),
        "bucket": get_val("SUPABASE_STORAGE_BUCKET", "nexcell-uploads"),
    }


def is_db_configured() -> bool:
    """Return True when Supabase URL and service_role key are configured."""
    cfg = _read_config()
    return bool(cfg["url"] and cfg["service_key"])


def is_auth_configured() -> bool:
    """Return True when Supabase URL and public anon key are configured."""
    cfg = _read_config()
    return bool(cfg["url"] and cfg["anon_key"])


def get_public_config() -> dict[str, Any]:
    """Return strictly non-secret configuration needed by browser OAuth clients."""
    cfg = _read_config()
    auth_ready = bool(cfg["url"] and cfg["anon_key"])
    db_ready = bool(cfg["url"] and cfg["service_key"])
    return {
        "configured": auth_ready,
        "authConfigured": auth_ready,
        "dbConfigured": db_ready,
        "storageConfigured": db_ready,
        "url": cfg["url"] if auth_ready else "",
        "anonKey": cfg["anon_key"] if auth_ready else "",
        "storageBucket": cfg["bucket"],
        "providers": ["google", "github"],
    }


def _service_headers(extra: Optional[dict[str, str]] = None) -> dict[str, str]:
    """Build authenticated headers for server-side Supabase API requests."""
    cfg = _read_config()
    headers = {
        "apikey": cfg["service_key"],
        "Authorization": f"Bearer {cfg['service_key']}",
        "Content-Type": "application/json",
    }
    if extra:
        headers.update(extra)
    return headers


def verify_user_token(access_token: str) -> Optional[dict[str, Any]]:
    """Verify a Supabase Auth JWT and return normalized Google/GitHub user info."""
    token = (access_token or "").strip()
    if token.lower().startswith("bearer "):
        token = token[7:].strip()
    if not token:
        return None

    cfg = _read_config()
    if not cfg["url"] or not (cfg["service_key"] or cfg["anon_key"]):
        return None

    api_key = cfg["service_key"] or cfg["anon_key"]
    try:
        resp = httpx.get(
            f"{cfg['url']}/auth/v1/user",
            headers={
                "apikey": api_key,
                "Authorization": f"Bearer {token}",
            },
            timeout=10.0,
        )
        if resp.status_code != 200:
            return None
        user = resp.json()
        app_meta = user.get("app_metadata") or {}
        user_meta = user.get("user_metadata") or {}
        provider = str(app_meta.get("provider") or "").lower()
        if not provider and isinstance(user.get("identities"), list) and user["identities"]:
            provider = str(user["identities"][0].get("provider") or "").lower()
        if not provider:
            provider = "google"

        full_name = user_meta.get("full_name") or user_meta.get("name") or user_meta.get("user_name") or user.get("email", "").split("@")[0]
        avatar_url = user_meta.get("avatar_url") or user_meta.get("picture") or ""

        return {
            "id": user.get("id"),
            "email": user.get("email") or user_meta.get("email") or "",
            "name": full_name,
            "full_name": full_name,
            "avatar_url": avatar_url,
            "picture": avatar_url,
            "provider": provider,
            "user_metadata": user_meta,
            "app_metadata": app_meta
        }
    except Exception as exc:
        print(f"[Supabase Auth] Token verification error: {exc}", flush=True)
        return None


def upload_file(object_path: str, file_bytes: bytes, content_type: str) -> Optional[str]:
    """Upload bytes to Supabase Storage and return its public object URL."""
    cfg = _read_config()
    if not cfg["url"] or not cfg["service_key"]:
        return None

    clean_path = object_path.lstrip("/")
    encoded_path = quote(clean_path, safe="/")
    bucket = quote(cfg["bucket"], safe="")
    endpoint = f"{cfg['url']}/storage/v1/object/{bucket}/{encoded_path}"

    try:
        resp = httpx.post(
            endpoint,
            headers={
                "apikey": cfg["service_key"],
                "Authorization": f"Bearer {cfg['service_key']}",
                "Content-Type": content_type or "application/octet-stream",
                "x-upsert": "true",
            },
            content=file_bytes,
            timeout=30.0,
        )
        if resp.status_code in (200, 201):
            return clean_path
        print(f"[Supabase Storage] Upload failed ({resp.status_code}): {resp.text[:300]}", flush=True)
        return None
    except Exception as exc:
        print(f"[Supabase Storage] Upload exception: {exc}", flush=True)
        return None


def download_private_file(object_path: str) -> Optional[tuple[bytes, str]]:
    """Download a private file from Supabase Storage using service_role credentials."""
    cfg = _read_config()
    if not cfg["url"] or not cfg["service_key"]:
        return None
    clean_path = object_path.lstrip("/")
    encoded_path = quote(clean_path, safe="/")
    bucket = quote(cfg["bucket"], safe="")
    endpoint = f"{cfg['url']}/storage/v1/object/authenticated/{bucket}/{encoded_path}"
    try:
        resp = httpx.get(
            endpoint,
            headers={
                "apikey": cfg["service_key"],
                "Authorization": f"Bearer {cfg['service_key']}",
            },
            timeout=20.0,
        )
        if resp.status_code == 200:
            return resp.content, resp.headers.get("content-type", "application/octet-stream")
        return None
    except Exception as exc:
        print(f"[Supabase Storage] Private download exception: {exc}", flush=True)
        return None


# ── FORMS TABLE CRUD ──

def list_forms() -> Optional[list[dict[str, Any]]]:
    """Return form registry metadata from Supabase with live submission counts."""
    cfg = _read_config()
    if not cfg["url"] or not cfg["service_key"]:
        return None

    try:
        forms_resp = httpx.get(
            f"{cfg['url']}/rest/v1/forms",
            params={
                "select": "id,slug,title,description,status,is_default,created_at,updated_at",
                "order": "created_at.desc",
            },
            headers=_service_headers(),
            timeout=10.0,
        )
        if forms_resp.status_code != 200:
            print(f"[Supabase Forms] List error ({forms_resp.status_code}): {forms_resp.text[:250]}", flush=True)
            return None

        subs_resp = httpx.get(
            f"{cfg['url']}/rest/v1/submissions",
            params={"select": "form_id"},
            headers=_service_headers(),
            timeout=10.0,
        )
        counts: dict[str, int] = {}
        if subs_resp.status_code == 200:
            for row in subs_resp.json():
                fid = row.get("form_id") or "form_ideathon_default"
                counts[fid] = counts.get(fid, 0) + 1

        result = []
        for row in forms_resp.json():
            fid = row["id"]
            result.append({
                "id": fid,
                "slug": row.get("slug", fid),
                "title": row.get("title", "Untitled Form"),
                "description": row.get("description", ""),
                "status": row.get("status", "draft"),
                "isDefault": bool(row.get("is_default", False)),
                "submissionCount": counts.get(fid, 0),
                "createdAt": row.get("created_at", ""),
                "updatedAt": row.get("updated_at", ""),
            })
        return result
    except Exception as exc:
        print(f"[Supabase Forms] List exception: {exc}", flush=True)
        return None


def get_form(form_id: Optional[str] = None, slug: Optional[str] = None) -> Optional[dict[str, Any]]:
    """Fetch a single form schema from Supabase by id, slug, or default/published fallback."""
    cfg = _read_config()
    if not cfg["url"] or not cfg["service_key"]:
        return None

    try:
        query_params: dict[str, str] = {"select": "id,slug,title,description,status,is_default,schema,created_at,updated_at"}
        if form_id and form_id != "default":
            query_params["id"] = f"eq.{form_id}"
            query_params["limit"] = "1"
        elif slug:
            query_params["slug"] = f"eq.{slug}"
            query_params["limit"] = "1"
        else:
            query_params["order"] = "is_default.desc,updated_at.desc"
            query_params["limit"] = "1"

        resp = httpx.get(
            f"{cfg['url']}/rest/v1/forms",
            params=query_params,
            headers=_service_headers(),
            timeout=10.0,
        )
        if resp.status_code != 200:
            return None
        rows = resp.json()
        if not rows:
            return None

        row = rows[0]
        form_data = dict(row.get("schema") or {})
        form_data["id"] = row["id"]
        form_data["slug"] = row.get("slug", row["id"])
        form_data["title"] = row.get("title", form_data.get("title", "Untitled Form"))
        form_data["description"] = row.get("description", form_data.get("description", ""))
        form_data["status"] = row.get("status", form_data.get("status", "draft"))
        form_data["isDefault"] = bool(row.get("is_default", False))
        form_data["createdAt"] = row.get("created_at", form_data.get("createdAt", ""))
        form_data["updatedAt"] = row.get("updated_at", form_data.get("updatedAt", ""))
        return form_data
    except Exception as exc:
        print(f"[Supabase Forms] Get exception: {exc}", flush=True)
        return None


def upsert_form(form_data: dict[str, Any], clear_other_defaults: bool = False) -> bool:
    """Insert or update a form schema row in Supabase."""
    cfg = _read_config()
    if not cfg["url"] or not cfg["service_key"]:
        return False

    form_id = str(form_data.get("id") or f"form_{int(time.time() * 1000)}")
    now_iso = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    row = {
        "id": form_id,
        "slug": str(form_data.get("slug") or form_id),
        "title": str(form_data.get("title") or "Untitled Form"),
        "description": str(form_data.get("description") or ""),
        "status": str(form_data.get("status") or "draft"),
        "is_default": bool(form_data.get("isDefault", False)),
        "schema": form_data,
        "created_at": form_data.get("createdAt") or now_iso,
        "updated_at": form_data.get("updatedAt") or now_iso,
    }

    try:
        if clear_other_defaults and row["is_default"]:
            httpx.patch(
                f"{cfg['url']}/rest/v1/forms",
                params={"id": f"neq.{form_id}"},
                headers=_service_headers(),
                json={"is_default": False},
                timeout=10.0,
            )

        resp = httpx.post(
            f"{cfg['url']}/rest/v1/forms",
            params={"on_conflict": "id"},
            headers=_service_headers({"Prefer": "resolution=merge-duplicates,return=minimal"}),
            json=row,
            timeout=10.0,
        )
        if resp.status_code in (200, 201, 204):
            return True
        print(f"[Supabase Forms] Upsert error ({resp.status_code}): {resp.text[:250]}", flush=True)
        return False
    except Exception as exc:
        print(f"[Supabase Forms] Upsert exception: {exc}", flush=True)
        return False


def delete_form(form_id: str) -> bool:
    """Delete a form row from Supabase."""
    cfg = _read_config()
    if not cfg["url"] or not cfg["service_key"]:
        return False

    try:
        resp = httpx.delete(
            f"{cfg['url']}/rest/v1/forms",
            params={"id": f"eq.{form_id}"},
            headers=_service_headers(),
            timeout=10.0,
        )
        return resp.status_code in (200, 204)
    except Exception as exc:
        print(f"[Supabase Forms] Delete exception: {exc}", flush=True)
        return False


# ── SUBMISSIONS TABLE CRUD ──

def _flatten_submission_row(row: dict[str, Any]) -> dict[str, Any]:
    """Convert a Supabase submissions row back into the shape expected by frontends."""
    payload = dict(row.get("payload") or {})
    sid = row["id"]
    payload["id"] = sid
    payload["submission_id"] = sid
    payload["team_id"] = row.get("team_id") or payload.get("team_id") or sid
    payload["teamId"] = payload["team_id"]
    payload["form_id"] = row.get("form_id") or payload.get("form_id") or "form_ideathon_default"
    payload["status"] = row.get("status", payload.get("status", "pending"))
    payload["attendance"] = bool(row.get("attendance", payload.get("attendance", False)))
    payload["payment_status"] = row.get("payment_status", payload.get("payment_status", "pending"))
    if row.get("checked_in_at"):
        payload["checked_in_at"] = row["checked_in_at"]
    if row.get("user_id"):
        payload["user_id"] = row["user_id"]
    if row.get("user_email"):
        payload["auth_email"] = row["user_email"]
    if row.get("user_name"):
        payload["auth_name"] = row["user_name"]
    if row.get("auth_provider"):
        payload["auth_provider"] = row["auth_provider"]
    if row.get("created_at") and "createdAt" not in payload:
        payload["createdAt"] = row["created_at"]
    return payload


def list_submissions(form_id: Optional[str] = None) -> Optional[list[dict[str, Any]]]:
    """Return submissions from Supabase ordered newest first."""
    cfg = _read_config()
    if not cfg["url"] or not cfg["service_key"]:
        return None

    try:
        params: dict[str, str] = {
            "select": "id,form_id,team_id,user_id,user_email,user_name,auth_provider,status,attendance,payment_status,checked_in_at,payload,created_at",
            "order": "created_at.desc",
        }
        if form_id and form_id != "all":
            params["form_id"] = f"eq.{form_id}"

        resp = httpx.get(
            f"{cfg['url']}/rest/v1/submissions",
            params=params,
            headers=_service_headers(),
            timeout=10.0,
        )
        if resp.status_code != 200:
            print(f"[Supabase Submissions] List error ({resp.status_code}): {resp.text[:250]}", flush=True)
            return None
        return [_flatten_submission_row(r) for r in resp.json()]
    except Exception as exc:
        print(f"[Supabase Submissions] List exception: {exc}", flush=True)
        return None


def find_team(target_id: str) -> Optional[dict[str, Any]]:
    """Find a submission/team by id or team_id in Supabase."""
    cfg = _read_config()
    if not cfg["url"] or not cfg["service_key"] or not target_id:
        return None

    try:
        resp = httpx.get(
            f"{cfg['url']}/rest/v1/submissions",
            params={
                "select": "id,form_id,team_id,user_id,user_email,user_name,auth_provider,status,attendance,payment_status,checked_in_at,payload,created_at",
                "or": f"(id.eq.{target_id},team_id.eq.{target_id})",
                "limit": "1",
            },
            headers=_service_headers(),
            timeout=10.0,
        )
        if resp.status_code != 200:
            return None
        rows = resp.json()
        return _flatten_submission_row(rows[0]) if rows else None
    except Exception as exc:
        print(f"[Supabase Submissions] Find team exception: {exc}", flush=True)
        return None


def upsert_submission(sub_data: dict[str, Any]) -> bool:
    """Save or update a registration submission in Supabase (idempotent on id)."""
    cfg = _read_config()
    if not cfg["url"] or not cfg["service_key"]:
        return False

    now_iso = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    sid = str(sub_data.get("id") or sub_data.get("submission_id") or sub_data.get("team_id") or "").strip()
    if not sid:
        return False

    row = {
        "id": sid,
        "form_id": str(sub_data.get("form_id") or sub_data.get("formId") or "form_ideathon_default"),
        "team_id": str(sub_data.get("team_id") or sub_data.get("teamId") or sid),
        "user_id": sub_data.get("user_id") or None,
        "user_email": sub_data.get("auth_email") or sub_data.get("user_email") or None,
        "user_name": sub_data.get("auth_name") or sub_data.get("user_name") or None,
        "auth_provider": sub_data.get("auth_provider") or None,
        "status": str(sub_data.get("status") or "pending"),
        "attendance": bool(sub_data.get("attendance", False)),
        "payment_status": str(sub_data.get("payment_status") or "pending"),
        "checked_in_at": sub_data.get("checked_in_at") or None,
        "payload": sub_data,
        "created_at": sub_data.get("createdAt") or now_iso,
        "updated_at": now_iso,
    }

    try:
        resp = httpx.post(
            f"{cfg['url']}/rest/v1/submissions",
            params={"on_conflict": "id"},
            headers=_service_headers({"Prefer": "resolution=merge-duplicates,return=minimal"}),
            json=row,
            timeout=10.0,
        )
        if resp.status_code in (200, 201, 204):
            return True
        print(f"[Supabase Submissions] Upsert error ({resp.status_code}): {resp.text[:250]}", flush=True)
        return False
    except Exception as exc:
        print(f"[Supabase Submissions] Upsert exception: {exc}", flush=True)
        return False


def update_submission(target_id: str, updates: dict[str, Any]) -> Optional[dict[str, Any]]:
    """Patch submission fields (status, attendance, payment_status, checked_in_at) in Supabase."""
    existing = find_team(target_id)
    if not existing:
        return None

    existing.update(updates)
    if upsert_submission(existing):
        return existing
    return None


def delete_submission(target_id: str) -> bool:
    """Delete a submission row from Supabase."""
    cfg = _read_config()
    if not cfg["url"] or not cfg["service_key"]:
        return False

    try:
        resp = httpx.delete(
            f"{cfg['url']}/rest/v1/submissions",
            params={"or": f"(id.eq.{target_id},team_id.eq.{target_id})"},
            headers=_service_headers({"Prefer": "return=representation"}),
            timeout=10.0,
        )
        if resp.status_code in (200, 204):
            try:
                rows = resp.json() if resp.text else []
                return len(rows) > 0 or resp.status_code == 204
            except Exception:
                return True
        return False
    except Exception as exc:
        print(f"[Supabase Submissions] Delete exception: {exc}", flush=True)
        return False


# ── SITE CONTENT TABLE CRUD ──

def get_site_content(key: str = "main") -> dict[str, Any] | None:
    """Fetch website CMS content directly from Supabase PostgreSQL or REST API with disk fallback."""
    # 1. Try direct PostgreSQL connection first (fastest and most reliable)
    try:
        import auth_service
        conn = auth_service._get_conn()
        if conn:
            with conn.cursor() as cur:
                cur.execute("SELECT data FROM public.site_content WHERE key = %s LIMIT 1;", (key,))
                row = cur.fetchone()
                if row and row.get('data'):
                    return row['data']
            conn.close()
    except Exception as exc:
        print(f"[Supabase SiteContent] DB fetch exception: {exc}", flush=True)

    # 2. Try Supabase REST API fallback
    cfg = _read_config()
    if cfg["url"] and cfg["service_key"]:
        try:
            resp = httpx.get(
                f"{cfg['url']}/rest/v1/site_content",
                params={"key": f"eq.{key}", "select": "data"},
                headers=_service_headers(),
                timeout=10.0,
            )
            if resp.status_code == 200:
                rows = resp.json()
                if rows and isinstance(rows, list) and len(rows) > 0 and "data" in rows[0]:
                    return rows[0]["data"]
        except Exception as exc:
            print(f"[Supabase SiteContent] REST fetch exception: {exc}", flush=True)

    # 3. Fallback to local data/site-content.json on disk if offline
    try:
        local_path = os.path.join(ROOT_DIR, "data", "site-content.json")
        if os.path.exists(local_path):
            with open(local_path, "r", encoding="utf-8") as f:
                return json.load(f)
    except Exception:
        pass

    return None


def upsert_site_content(data: dict[str, Any], key: str = "main") -> bool:
    """Save website CMS configuration into Supabase site_content table and disk backup."""
    # 1. Keep local disk backup updated
    try:
        os.makedirs(os.path.join(ROOT_DIR, "data"), exist_ok=True)
        local_path = os.path.join(ROOT_DIR, "data", "site-content.json")
        with open(local_path, "w", encoding="utf-8") as f:
            json.dump(data, f, indent=2, ensure_ascii=False)
    except Exception as exc:
        print(f"[Supabase SiteContent] Disk backup error: {exc}", flush=True)

    # 2. Direct PostgreSQL upsert (fast & transactional)
    try:
        import auth_service
        conn = auth_service._get_conn()
        if conn:
            with conn.cursor() as cur:
                cur.execute("""
                    INSERT INTO public.site_content (key, data, updated_at)
                    VALUES (%s, %s, NOW())
                    ON CONFLICT (key) DO UPDATE
                    SET data = EXCLUDED.data, updated_at = NOW();
                """, (key, json.dumps(data)))
                conn.commit()
            conn.close()
            return True
    except Exception as exc:
        print(f"[Supabase SiteContent] DB upsert exception: {exc}", flush=True)

    # 3. Fallback to Supabase REST API
    cfg = _read_config()
    if not cfg["url"] or not cfg["service_key"]:
        return False

    row = {
        "key": key,
        "data": data,
        "updated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }
    try:
        resp = httpx.post(
            f"{cfg['url']}/rest/v1/site_content",
            params={"on_conflict": "key"},
            headers=_service_headers({"Prefer": "resolution=merge-duplicates,return=minimal"}),
            json=row,
            timeout=10.0,
        )
        return resp.status_code in (200, 201, 204)
    except Exception as exc:
        print(f"[Supabase SiteContent] Upsert exception: {exc}", flush=True)
        return False
