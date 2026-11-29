"""
file_service.py — Private Upload & Signed Download Service
==========================================================
Stores sensitive uploads (student IDs, payment receipts, project docs, social proofs)
outside public static directories and serves them only via expiring HMAC tokens or
authorized owner/staff sessions.
"""

import base64
import mimetypes
import os
import re
import time
import uuid
from typing import Optional

import db_migrator
import security_utils
import supabase_client

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
if os.environ.get('VERCEL'):
    PRIVATE_UPLOADS_DIR = os.path.join('/tmp', 'private_uploads')
else:
    PRIVATE_UPLOADS_DIR = os.path.join(BASE_DIR, 'private_uploads')
try:
    os.makedirs(PRIVATE_UPLOADS_DIR, exist_ok=True)
except OSError:
    pass

ALLOWED_EXTS = {'pdf', 'jpg', 'jpeg', 'png', 'webp', 'doc', 'docx'}
ALLOWED_PURPOSES = {'student_id', 'payment_receipt', 'project_doc', 'social_proof', 'team_logo', 'avatar', 'general'}
MAX_BYTES = 10 * 1024 * 1024


def _validate_file_signature(file_bytes: bytes, ext: str) -> bool:
    """Verify file magic bytes match the declared extension."""
    if ext == 'pdf':
        return file_bytes.startswith(b'%PDF-')
    if ext == 'png':
        return file_bytes.startswith(b'\x89PNG\r\n\x1a\n')
    if ext in ('jpg', 'jpeg'):
        return file_bytes.startswith(b'\xff\xd8\xff')
    if ext == 'webp':
        return len(file_bytes) >= 12 and file_bytes[:4] == b'RIFF' and file_bytes[8:12] == b'WEBP'
    if ext == 'doc':
        return file_bytes.startswith(b'\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1')
    if ext == 'docx':
        return file_bytes.startswith(b'PK\x03\x04')
    return False


def save_private_upload(member_id: str, data: dict) -> dict:
    filename = str(data.get('filename', 'upload.bin')).strip()
    content = str(data.get('content', ''))
    purpose = str(data.get('purpose', 'general')).strip().lower()[:40]
    team_id = str(data.get('team_id') or '').strip() or None
    event_uuid = str(data.get('event_uuid') or '').strip() or None

    if purpose not in ALLOWED_PURPOSES:
        return {'ok': False, 'error': f'Invalid upload purpose: {purpose}'}

    if ',' in content:
        content = content.split(',', 1)[1]
    try:
        file_bytes = base64.b64decode(content, validate=True)
    except Exception:
        return {'ok': False, 'error': 'Invalid base64 file content'}

    if not file_bytes or len(file_bytes) > MAX_BYTES:
        return {'ok': False, 'error': 'File must be between 1 byte and 10 MB'}

    ext = os.path.splitext(filename)[1].lower().lstrip('.')
    if ext not in ALLOWED_EXTS:
        return {'ok': False, 'error': f'Unsupported file type: .{ext}'}
    if not _validate_file_signature(file_bytes, ext):
        return {'ok': False, 'error': f'File content does not match .{ext} signature'}

    safe_name = re.sub(r'[^a-zA-Z0-9_\-\.]', '_', os.path.basename(filename))
    stored_name = f"{int(time.time())}_{uuid.uuid4().hex[:8]}_{safe_name}"
    ctype, _ = mimetypes.guess_type(safe_name)
    mime = ctype or 'application/octet-stream'

    try:
        conn = db_migrator.get_conn()
        with conn:
            with conn.cursor() as cur:
                if team_id:
                    cur.execute(
                        """
                        SELECT t.event_uuid FROM public.team_members tm
                        JOIN public.teams t ON t.id = tm.team_id
                        WHERE tm.team_id = %s AND tm.member_id = %s AND tm.status = 'active'
                        LIMIT 1
                        """,
                        (team_id, member_id),
                    )
                    trow = cur.fetchone()
                    if not trow:
                        return {'ok': False, 'error': 'You are not an active member of the specified team'}
                    if event_uuid and str(trow['event_uuid']) != str(event_uuid):
                        return {'ok': False, 'error': 'Team does not belong to the specified event'}
                    event_uuid = str(trow['event_uuid'])
                elif event_uuid:
                    cur.execute("SELECT id FROM public.events WHERE id = %s", (event_uuid,))
                    if not cur.fetchone():
                        return {'ok': False, 'error': 'Invalid event_uuid'}

                storage_backend = 'local'
                storage_path = stored_name
                if supabase_client.is_db_configured():
                    remote_path = supabase_client.upload_file(f"private/{stored_name}", file_bytes, mime)
                    if remote_path:
                        storage_backend = 'supabase'
                        storage_path = remote_path

                if storage_backend == 'local':
                    dest = os.path.join(PRIVATE_UPLOADS_DIR, stored_name)
                    with open(dest, 'wb') as f:
                        f.write(file_bytes)

                cur.execute(
                    """
                    INSERT INTO public.private_files
                        (owner_member_id, team_id, event_uuid, purpose, original_name, mime_type, size_bytes, storage_backend, storage_path)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                    RETURNING id
                    """,
                    (member_id, team_id, event_uuid, purpose, safe_name, mime, len(file_bytes), storage_backend, storage_path),
                )
                file_id = str(cur.fetchone()['id'])
        conn.close()
        token = security_utils.sign_file_token(file_id, ttl_seconds=900)
        return {
            'ok': True,
            'file_id': file_id,
            'filename': safe_name,
            'purpose': purpose,
            'size': len(file_bytes),
            'signed_url': f"/api/files/download?token={token}",
        }
    except Exception as e:
        return {'ok': False, 'error': str(e)}


def verify_file_ownership(
    cur,
    file_id: str,
    member_id: str,
    team_id: Optional[str] = None,
    allowed_purposes: Optional[set] = None,
) -> tuple[bool, str]:
    """Ensure a file_id exists and is owned by the member or their active team."""
    try:
        cur.execute("SELECT id, owner_member_id, team_id, purpose FROM public.private_files WHERE id = %s", (file_id,))
    except Exception:
        return False, 'Invalid file reference'
    rec = cur.fetchone()
    if not rec:
        return False, 'Referenced file not found'
    if allowed_purposes and rec['purpose'] not in allowed_purposes:
        return False, f"File purpose '{rec['purpose']}' is not valid for this action"
    if str(rec['owner_member_id']) == str(member_id):
        if team_id and rec.get('team_id') and str(rec['team_id']) != str(team_id):
            return False, 'File belongs to a different team'
        return True, ''
    if team_id and rec.get('team_id') and str(rec['team_id']) == str(team_id):
        cur.execute(
            "SELECT 1 FROM public.team_members WHERE team_id = %s AND member_id = %s AND status = 'active'",
            (team_id, member_id),
        )
        if cur.fetchone():
            return True, ''
    return False, 'You do not have permission to attach this file'


def fetch_private_file(file_id: str, requester: Optional[dict] = None, via_signed_token: bool = False) -> Optional[tuple[bytes, str, str]]:
    """Return (bytes, mime_type, filename) if authorized."""
    try:
        conn = db_migrator.get_conn()
        with conn.cursor() as cur:
            cur.execute("SELECT * FROM public.private_files WHERE id = %s", (file_id,))
            rec = cur.fetchone()
            if not rec:
                conn.close()
                return None

            if not via_signed_token:
                if not requester:
                    conn.close()
                    return None
                role = (requester.get('role') or 'member').lower()
                if role not in security_utils.STAFF_ROLES and str(rec.get('owner_member_id')) != str(requester['id']):
                    allowed = False
                    if rec.get('team_id'):
                        cur.execute(
                            "SELECT 1 FROM public.team_members WHERE team_id = %s AND member_id = %s AND status = 'active'",
                            (rec['team_id'], requester['id']),
                        )
                        allowed = bool(cur.fetchone())
                    if not allowed:
                        conn.close()
                        return None
        conn.close()

        if rec['storage_backend'] == 'supabase':
            dl = supabase_client.download_private_file(rec['storage_path'])
            if dl:
                return dl[0], rec['mime_type'], rec['original_name']
        local_path = os.path.join(PRIVATE_UPLOADS_DIR, os.path.basename(rec['storage_path']))
        if os.path.isfile(local_path):
            with open(local_path, 'rb') as fh:
                return fh.read(), rec['mime_type'], rec['original_name']
        return None
    except Exception:
        return None
