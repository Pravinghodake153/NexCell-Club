import base64
import http.server
import json
import mimetypes
import os
import random
import re
import socketserver
import sys
import threading
import time
import uuid
import posixpath
from urllib.parse import urlparse, parse_qs, unquote

import db_migrator
import supabase_client
import auth_service
import portal_service
import security_utils
import event_service
import team_service
import registration_service
import project_service
import ticket_service
import nexcoin_service
import notification_service
import admin_service
import file_service

mimetypes.add_type('model/gltf-binary', '.glb')
mimetypes.add_type('model/gltf+json', '.gltf')
mimetypes.add_type('application/pdf', '.pdf')
mimetypes.add_type('image/webp', '.webp')
mimetypes.add_type('image/avif', '.avif')
mimetypes.add_type('audio/mpeg', '.mp3')
mimetypes.add_type('audio/wav', '.wav')

PORT = 8000
DIRECTORY = os.path.dirname(os.path.abspath(__file__))
FORMS_DIR = os.path.join(DIRECTORY, 'data', 'forms')
REGISTRY_FILE = os.path.join(DIRECTORY, 'data', 'forms-registry.json')
SUBMISSIONS_FILE = os.path.join(DIRECTORY, 'data', 'submissions.json')
if os.environ.get('VERCEL'):
    UPLOADS_DIR = os.path.join('/tmp', 'uploads')
else:
    UPLOADS_DIR = os.path.join(DIRECTORY, 'uploads')

try:
    os.makedirs(FORMS_DIR, exist_ok=True)
except OSError:
    pass
try:
    os.makedirs(UPLOADS_DIR, exist_ok=True)
except OSError:
    pass

def load_json_file(filepath, default=None):
    if default is None:
        default = {}
    if os.path.exists(filepath):
        try:
            with open(filepath, 'r', encoding='utf-8') as f:
                return json.load(f)
        except Exception as e:
            print(f"[Server] Error reading {filepath}: {e}")
    return default

def save_json_file(filepath, data):
    try:
        os.makedirs(os.path.dirname(filepath), exist_ok=True)
        with open(filepath, 'w', encoding='utf-8') as f:
            json.dump(data, f, indent=2, ensure_ascii=False)
    except OSError as e:
        print(f"[Server] Note: Could not write {filepath}: {e}")

def get_forms_registry():
    if supabase_client.is_db_configured():
        remote_forms = supabase_client.list_forms()
        if remote_forms:
            return remote_forms

    registry = load_json_file(REGISTRY_FILE, [])
    if not registry:
        if os.path.exists(FORMS_DIR):
            for fname in os.listdir(FORMS_DIR):
                if fname.endswith('.json'):
                    fpath = os.path.join(FORMS_DIR, fname)
                    data = load_json_file(fpath, None)
                    if data and isinstance(data, dict) and 'id' in data:
                        registry.append({
                            'id': data.get('id'),
                            'slug': data.get('slug', data.get('id')),
                            'title': data.get('title', 'Untitled Form'),
                            'description': data.get('description', ''),
                            'status': data.get('status', 'draft'),
                            'isDefault': data.get('isDefault', False),
                            'submissionCount': 0,
                            'createdAt': data.get('createdAt', ''),
                            'updatedAt': data.get('updatedAt', '')
                        })
            save_json_file(REGISTRY_FILE, registry)
            
    submissions = load_json_file(SUBMISSIONS_FILE, [])
    if not submissions:
        submissions = load_json_file(os.path.join(DIRECTORY, 'data', 'registrations.json'), [])
    counts = {}
    for s in submissions:
        fid = s.get('form_id') or s.get('formId') or 'form_ideathon_default'
        counts[fid] = counts.get(fid, 0) + 1
    for item in registry:
        item['submissionCount'] = counts.get(item['id'], 0)
    return registry

def get_form_by_id_or_slug(form_id=None, slug=None):
    if supabase_client.is_db_configured():
        remote_form = supabase_client.get_form(form_id=form_id, slug=slug)
        if remote_form:
            return remote_form

    reg = get_forms_registry()
    target_id = form_id
    if slug and not target_id:
        for item in reg:
            if item.get('slug') == slug:
                target_id = item.get('id')
                break
    if not target_id or target_id == 'default':
        # 1. Prioritize explicit isDefault form
        for item in reg:
            if item.get('isDefault'):
                target_id = item.get('id')
                break
        # 2. Then look for published form
        if not target_id:
            for item in reg:
                if item.get('status') == 'published':
                    target_id = item.get('id')
                    break
        # 3. Fallback to first registry item
        if not target_id and reg:
            target_id = reg[0].get('id')
    if target_id:
        form_path = os.path.join(FORMS_DIR, f"{target_id}.json")
        if os.path.exists(form_path):
            return load_json_file(form_path)
    default_path = os.path.join(FORMS_DIR, "form_ideathon_default.json")
    if os.path.exists(default_path):
        return load_json_file(default_path)
    return None

class NexCellServerHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=DIRECTORY, **kwargs)

    def _send_json(self, data: dict, status: int = 200, extra_headers: list = None):
        """Helper: send a JSON response with optional extra headers (e.g. Set-Cookie)."""
        body = json.dumps(data, default=str).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        if extra_headers:
            for name, value in extra_headers:
                self.send_header(name, value)
        self.end_headers()
        self.wfile.write(body)

    def _read_json_body(self) -> dict:
        content_length = int(self.headers.get('Content-Length', 0) or 0)
        if content_length <= 0:
            return {}
        return json.loads(self.rfile.read(content_length).decode('utf-8'))

    def _client_ip(self) -> str:
        trusted = {x.strip() for x in os.environ.get('TRUSTED_PROXIES', '127.0.0.1,::1').split(',') if x.strip()}
        peer = self.client_address[0] if self.client_address else ''
        if peer in trusted:
            fwd = self.headers.get('X-Forwarded-For', '')
            if fwd:
                return fwd.split(',')[0].strip()[:64]
        return peer

    def _allowed_origins(self) -> set[str]:
        raw = os.environ.get('ALLOWED_ORIGINS', 'http://localhost:8000,http://127.0.0.1:8000,http://localhost:3000,http://127.0.0.1:3000')
        origins = {o.strip().rstrip('/') for o in raw.split(',') if o.strip()}
        pub = os.environ.get('PUBLIC_BASE_URL', '').strip().rstrip('/')
        if pub:
            origins.add(pub)
        v_url = os.environ.get('VERCEL_URL', '').strip().rstrip('/')
        if v_url:
            origins.add(f"https://{v_url}")
        return origins

    def _is_allowed_origin(self, origin: str) -> bool:
        if not origin:
            return False
        clean = origin.strip().rstrip('/')
        if clean in self._allowed_origins():
            return True
        if clean.endswith('.vercel.app') or clean.endswith('.nexcell.club'):
            return True
        if clean.startswith('http://localhost:') or clean.startswith('http://127.0.0.1:'):
            return True
        return False

    def _send_cors_headers(self):
        origin = (self.headers.get('Origin') or '').strip().rstrip('/')
        self.send_header('Vary', 'Origin')
        if origin and self._is_allowed_origin(origin):
            self.send_header('Access-Control-Allow-Origin', origin)
            self.send_header('Access-Control-Allow-Credentials', 'true')

    def _resolve_safe_static_path(self, raw_path: str) -> str | None:
        """Strictly decode, normalize, and allowlist static file paths inside DIRECTORY."""
        if not raw_path or '\x00' in raw_path or '\\' in raw_path:
            return None
        decoded = unquote(unquote(raw_path))
        if '\x00' in decoded or '\\' in decoded:
            return None
        norm = posixpath.normpath('/' + decoded).lstrip('/')
        if not norm or norm == '.':
            norm = 'index.html'

        # Map nested admin relative assets to root static assets
        if norm.startswith('cell/admin/images/'):
            norm = norm[len('cell/admin/'):]
        elif norm.startswith('cell/form/admin/images/'):
            norm = norm[len('cell/form/admin/'):]
        parts = [p for p in norm.split('/') if p]
        if any(p in ('..', '.') or p.startswith('.') for p in parts):
            return None

        # Explicit deny for sensitive/backend directories
        blocked_roots = {'uploads', 'private_uploads', 'data', 'migrations', 'scripts', 'supabase', 'tests', '__pycache__', 'backups'}
        if parts[0].lower() in blocked_roots:
            return None

        real_base = os.path.realpath(DIRECTORY)
        candidate = os.path.realpath(os.path.join(real_base, norm))
        if os.path.isdir(candidate):
            norm = posixpath.join(norm, 'index.html')
            candidate = os.path.realpath(os.path.join(real_base, norm))

        allowed_top_files = {'index.html', 'style.css', 'script.js', 'robots.txt', 'sitemap.xml', 'favicon.ico'}
        allowed_dirs = (
            'images/', 'models/', 'audio/', 'legal/', 'form/css/', 'form/js/', 'form/images/',
            'dashboard/', 'ticket/', 'invite/', 'privacy/', 'terms/',
            'guidelines/', 'preview/', 'cell/admin/', 'cell/form/admin/',
        )
        allowed_exts = {
            '.html', '.css', '.js', '.svg', '.png', '.jpg', '.jpeg', '.webp', '.avif',
            '.gif', '.ico', '.glb', '.gltf', '.woff2', '.woff', '.ttf', '.txt', '.xml',
            '.mp3', '.wav', '.ogg',
        }
        lower_norm = norm.lower()
        if lower_norm not in allowed_top_files and not any(lower_norm.startswith(d) for d in allowed_dirs):
            return None
        ext = os.path.splitext(lower_norm)[1]
        if ext not in allowed_exts:
            return None

        if candidate != real_base and not candidate.startswith(real_base + os.sep):
            return None
        if not os.path.isfile(candidate):
            return None
        return candidate

    def _serve_safe_file(self, file_path: str, content_type: str = None):
        """Safely send a static file with correct content type and length."""
        if not file_path or not os.path.exists(file_path) or not os.path.isfile(file_path):
            self._send_json({'ok': False, 'error': 'File not found'}, status=404)
            return
        ctype = content_type or mimetypes.guess_type(file_path)[0] or 'application/octet-stream'
        if file_path.endswith('.html'):
            ctype = 'text/html; charset=utf-8'
        elif file_path.endswith('.css'):
            ctype = 'text/css; charset=utf-8'
        elif file_path.endswith('.js'):
            ctype = 'application/javascript; charset=utf-8'
        self.send_response(200)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(os.path.getsize(file_path)))
        self.end_headers()
        with open(file_path, 'rb') as f:
            self.wfile.write(f.read())

    def _is_blocked_static_path(self, path: str) -> bool:
        decoded = unquote(unquote(path or ''))
        if '\\' in decoded or '\x00' in decoded:
            return True
        norm = posixpath.normpath('/' + decoded).lstrip('/').lower()
        if not norm or norm == '.':
            return False
        parts = [p for p in norm.split('/') if p]
        if any(p.startswith('.') or p == '..' for p in parts):
            return True
        if parts[0] in ('uploads', 'private_uploads', 'data', 'migrations', 'scripts', 'supabase', 'tests', '__pycache__', 'backups'):
            return True
        if norm.endswith(('.py', '.pyc', '.sql', '.env', '.dump', '.bak', '.db', '.sqlite', '.sqlite3')):
            return True
        return False

    def end_headers(self):
        self._send_cors_headers()
        self.send_header('Cache-Control', 'no-cache, no-store, must-revalidate')
        self.send_header('Pragma', 'no-cache')
        self.send_header('Expires', '0')
        super().end_headers()

    def do_GET(self):
        try:
            parsed = urlparse(self.path)
            path = parsed.path

            if path in ('/api/health', '/api/healthz', '/api/status'):
                self._send_json({
                    'ok': True,
                    'status': 'online',
                    'service': 'nexcell-serverless',
                    'environment': 'vercel' if os.environ.get('VERCEL') else 'localhost',
                    'database': supabase_client.is_db_configured(),
                    'timestamp': time.time(),
                    'message': 'NexCell Backend is 100% online and operational'
                })
                return

            if path in ('/api/site-content', '/api/admin/site-content', '/data/site-content.json'):
                content = supabase_client.get_site_content()
                if not content:
                    content = load_json_file(os.path.join(DIRECTORY, 'data', 'site-content.json'), {})
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Cache-Control', 'no-cache, no-store, must-revalidate')
                self.end_headers()
                self.wfile.write(json.dumps(content).encode('utf-8'))
                return

            if self._is_blocked_static_path(path):
                self._send_json({'ok': False, 'error': 'Access denied'}, status=403)
                return
            elif path == '/api/auth/config':
                self._send_json(supabase_client.get_public_config())
                return
            elif path == '/api/auth/me':
                result = auth_service.api_me(self)
                status = result.pop('status', 200)
                self._send_json(result, status)
                return
            elif path == '/api/events':
                params = parse_qs(parsed.query)
                include_drafts = False
                if params.get('all', [''])[0] == 'true':
                    s = auth_service.get_session_from_request(self)
                    include_drafts = bool(s and (s.get('role') or '').lower() in security_utils.STAFF_ROLES)
                self._send_json(event_service.list_events(include_drafts=include_drafts))
                return
            elif path == '/api/events/get':
                params = parse_qs(parsed.query)
                key = params.get('id', [None])[0] or params.get('slug', [None])[0] or ''
                evt = event_service.get_event(key)
                if not evt:
                    self._send_json({'ok': False, 'error': 'Event not found'}, status=404)
                elif evt.get('status') == 'draft':
                    s = auth_service.get_session_from_request(self)
                    if not s or (s.get('role') or '').lower() not in security_utils.STAFF_ROLES:
                        self._send_json({'ok': False, 'error': 'Event not found'}, status=404)
                    else:
                        self._send_json({'ok': True, 'event': evt})
                else:
                    self._send_json({'ok': True, 'event': evt})
            elif path == '/api/portal/invitations/preview':
                params = parse_qs(parsed.query)
                code = params.get('token', [None])[0] or params.get('code', [None])[0] or ''
                res = team_service.preview_invitation(code)
                self._send_json(res, status=(200 if res.get('ok') else 404))
            elif path == '/api/files/download':
                params = parse_qs(parsed.query)
                tok = params.get('token', [None])[0]
                file_id = params.get('id', [None])[0]
                if tok:
                    fid = security_utils.verify_file_token(tok)
                    if not fid:
                        self._send_json({'ok': False, 'error': 'Invalid or expired download token'}, status=403)
                        return
                    dl = file_service.fetch_private_file(fid, via_signed_token=True)
                elif file_id:
                    session = security_utils.require_auth(self)
                    if not session:
                        return
                    dl = file_service.fetch_private_file(file_id, requester=session, via_signed_token=False)
                else:
                    self._send_json({'ok': False, 'error': 'Missing token or file id'}, status=400)
                    return
                if not dl:
                    self._send_json({'ok': False, 'error': 'File not found or unauthorized'}, status=404)
                    return
                raw_bytes, mime, fname = dl
                self.send_response(200)
                self.send_header('Content-Type', mime)
                self.send_header('Content-Disposition', f'inline; filename="{fname}"')
                self.send_header('Content-Length', str(len(raw_bytes)))
                self.end_headers()
                self.wfile.write(raw_bytes)
                return

            # ── Portal Protected GET Endpoints ────────────────────
            elif path.startswith('/api/portal/'):
                session = security_utils.require_auth(self)
                if not session:
                    return
                member_id = str(session['id'])
                params = parse_qs(parsed.query)

                if path == '/api/portal/profile':
                    self._send_json({'ok': True, 'profile': portal_service.get_member_profile(member_id)})
                elif path == '/api/portal/teams':
                    self._send_json(team_service.list_member_teams(member_id))
                elif path == '/api/portal/team':
                    ev = params.get('event', [None])[0] or params.get('event_uuid', [None])[0]
                    if ev:
                        evt = event_service.get_event(ev)
                        t = team_service.get_team_for_event(member_id, str(evt['id'])) if evt else None
                    else:
                        tlist = team_service.list_member_teams(member_id).get('teams', [])
                        t = tlist[0] if tlist else None
                    self._send_json({'ok': True, 'team': t})
                elif path == '/api/portal/registrations':
                    self._send_json(registration_service.list_my_registrations(member_id))
                elif path in ('/api/portal/project', '/api/portal/submission'):
                    ev = params.get('event', [None])[0] or params.get('event_uuid', [None])[0]
                    self._send_json(project_service.get_workspace(member_id, ev))
                elif path == '/api/portal/tickets':
                    self._send_json(ticket_service.list_my_tickets(member_id))
                elif path == '/api/portal/ticket':
                    res = ticket_service.list_my_tickets(member_id)
                    tkts = res.get('tickets', [])
                    self._send_json({'ok': True, 'ticket': tkts[0] if tkts else None, 'tickets': tkts})
                elif path == '/api/portal/ticket/view':
                    key = params.get('key', [None])[0] or params.get('id', [None])[0] or params.get('token', [None])[0] or ''
                    is_staff = (session.get('role') or '').lower() in security_utils.STAFF_ROLES
                    res = ticket_service.get_ticket_for_view(member_id, key, is_staff=is_staff)
                    self._send_json(res, status=(200 if res.get('ok') else 404))
                elif path == '/api/portal/nexcoins':
                    self._send_json(nexcoin_service.get_wallet(member_id))
                elif path == '/api/portal/notifications':
                    self._send_json(notification_service.list_notifications(member_id))
                else:
                    self._send_json({'ok': False, 'error': 'Not found'}, status=404)
                return

            # ── Admin / Staff Protected GET Endpoints ─────────────
            elif path.startswith('/api/admin/'):
                params = parse_qs(parsed.query)
                if path == '/api/admin/projects':
                    session = security_utils.require_role(self, security_utils.REVIEWER_ROLES)
                    if not session:
                        return
                    self._send_json(admin_service.list_projects_for_review(params.get('event_uuid', [None])[0]))
                    return

                session = security_utils.require_role(self, security_utils.ADMIN_ROLES)
                if not session:
                    return
                if path == '/api/admin/overview':
                    self._send_json(admin_service.get_overview_stats())
                elif path == '/api/admin/members':
                    self._send_json(admin_service.list_members(params.get('q', [''])[0]))
                elif path == '/api/admin/events':
                    self._send_json(event_service.list_events(include_drafts=True))
                elif path == '/api/admin/registrations':
                    self._send_json(admin_service.list_registrations(params.get('event_uuid', [None])[0]))
                elif path == '/api/admin/nexcoins/rules':
                    self._send_json(nexcoin_service.list_rules())
                elif path == '/api/admin/social-proofs':
                    self._send_json(admin_service.list_social_proofs())
                elif path == '/api/admin/redemptions':
                    self._send_json(admin_service.list_redemptions())
                elif path == '/api/admin/audit-logs':
                    self._send_json(admin_service.list_audit_logs())
                else:
                    self._send_json({'ok': False, 'error': 'Not found'}, status=404)
                return

            elif path in ('/api/team', '/api/teams'):
                session = security_utils.require_role(self, security_utils.STAFF_ROLES)
                if not session:
                    return
                params = parse_qs(parsed.query)
                target_id = params.get('id', [None])[0] or params.get('team', [None])[0] or params.get('teamId', [None])[0]
                
                found_team = None
                if target_id:
                    tid_str = str(target_id).strip()
                    if supabase_client.is_db_configured():
                        found_team = supabase_client.find_team(tid_str)
                    # 1. Search submissions.json
                    if not found_team:
                        subs = load_json_file(SUBMISSIONS_FILE, [])
                        for s in subs:
                            if str(s.get('team_id')) == tid_str or str(s.get('teamId')) == tid_str or str(s.get('id')) == tid_str or str(s.get('submission_id')) == tid_str:
                                found_team = s
                                break
                    # 2. Search legacy registrations.json
                    if not found_team:
                        reg_file_path = os.path.join(DIRECTORY, 'data', 'registrations.json')
                        if os.path.exists(reg_file_path):
                            regs = load_json_file(reg_file_path, [])
                            for r in regs:
                                if str(r.get('team_id')) == tid_str or str(r.get('teamId')) == tid_str or str(r.get('id')) == tid_str:
                                    found_team = r
                                    break

                if found_team:
                    self.send_response(200)
                    self.send_header('Content-Type', 'application/json')
                    self.end_headers()
                    self.wfile.write(json.dumps(found_team).encode('utf-8'))
                else:
                    self.send_response(404)
                    self.send_header('Content-Type', 'application/json')
                    self.end_headers()
                    self.wfile.write(json.dumps({'error': 'Team not found'}).encode('utf-8'))
            elif path == '/api/forms':
                forms = get_forms_registry()
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps(forms).encode('utf-8'))
            elif path == '/api/forms/get':
                params = parse_qs(parsed.query)
                target_id = params.get('id', [None])[0]
                target_slug = params.get('slug', [None])[0]
                form_data = get_form_by_id_or_slug(target_id, target_slug)
                if form_data:
                    self.send_response(200)
                    self.send_header('Content-Type', 'application/json')
                    self.end_headers()
                    self.wfile.write(json.dumps(form_data).encode('utf-8'))
                else:
                    self.send_response(404)
                    self.send_header('Content-Type', 'application/json')
                    self.end_headers()
                    self.wfile.write(json.dumps({'error': 'Form not found'}).encode('utf-8'))
            elif path == '/api/submissions':
                session = security_utils.require_role(self, security_utils.STAFF_ROLES)
                if not session:
                    return
                params = parse_qs(parsed.query)
                target_fid = params.get('form_id', [None])[0]
                filtered = None
                if supabase_client.is_db_configured():
                    filtered = supabase_client.list_submissions(target_fid if (target_fid and target_fid != 'all') else None)
                if filtered is None:
                    all_subs = load_json_file(SUBMISSIONS_FILE, [])
                    if not all_subs:
                        all_subs = load_json_file(os.path.join(DIRECTORY, 'data', 'registrations.json'), [])
                    if target_fid and target_fid != 'all':
                        filtered = [s for s in all_subs if (s.get('form_id') == target_fid or s.get('formId') == target_fid or (target_fid == 'form_ideathon_default' and not s.get('form_id')))]
                    else:
                        filtered = all_subs
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps(filtered).encode('utf-8'))
            elif path.startswith('/uploads/'):
                self._send_json({'ok': False, 'error': 'Access denied'}, status=403)
                return
            elif path == '/api/registrations':
                session = security_utils.require_role(self, security_utils.STAFF_ROLES)
                if not session:
                    return
                reg_file_path = os.path.join(DIRECTORY, 'data', 'registrations.json')
                registrations = []
                if os.path.exists(reg_file_path):
                    try:
                        with open(reg_file_path, 'r', encoding='utf-8') as rf:
                            registrations = json.load(rf)
                    except Exception:
                        registrations = []
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps(registrations).encode('utf-8'))
            elif path == '/api/form-config':
                cfg_file_path = os.path.join(DIRECTORY, 'data', 'form-config.json')
                cfg_data = {}
                if os.path.exists(cfg_file_path):
                    try:
                        with open(cfg_file_path, 'r', encoding='utf-8') as cf:
                            cfg_data = json.load(cf)
                    except Exception:
                        cfg_data = {}
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps(cfg_data).encode('utf-8'))
            elif path in ('/register', '/register/'):
                self.send_response(302)
                loc = '/?open_auth=1' + ('&' + parsed.query if parsed.query else '')
                self.send_header('Location', loc)
                self.end_headers()
                return
            elif path in ('/privacy', '/privacy/', '/terms', '/terms/', '/guidelines', '/guidelines/', '/invite', '/invite/'):
                route_folder = path.strip('/')
                page_path = os.path.join(DIRECTORY, route_folder, 'index.html')
                if os.path.exists(page_path):
                    self.send_response(200)
                    self.send_header('Content-Type', 'text/html; charset=utf-8')
                    self.end_headers()
                    with open(page_path, 'rb') as f:
                        self.wfile.write(f.read())
                else:
                    self.send_response(404)
                    self.end_headers()
                return
            elif path == '/dashboard' or path == '/dashboard/' or path.startswith('/dashboard/'):
                clean_slug = path.strip('/')
                dash_sub = clean_slug[len('dashboard'):].lstrip('/')
                if dash_sub:
                    asset_path = os.path.join(DIRECTORY, 'dashboard', dash_sub)
                    if os.path.exists(asset_path) and os.path.isfile(asset_path):
                        return self._serve_safe_file(asset_path)
                dash_html = os.path.join(DIRECTORY, 'dashboard', 'index.html')
                if os.path.exists(dash_html):
                    self.send_response(200)
                    self.send_header('Content-Type', 'text/html; charset=utf-8')
                    self.end_headers()
                    with open(dash_html, 'rb') as f:
                        self.wfile.write(f.read())
                else:
                    self.send_response(404)
                    self.end_headers()
                return
            elif path in ('/ticket', '/ticket/', '/qr-ticket', '/qr-ticket/'):
                ticket_path = os.path.join(DIRECTORY, 'ticket', 'index.html')
                if os.path.exists(ticket_path):
                    self.send_response(200)
                    self.send_header('Content-Type', 'text/html; charset=utf-8')
                    self.end_headers()
                    with open(ticket_path, 'rb') as f:
                        self.wfile.write(f.read())
                else:
                    self.send_response(404)
                    self.end_headers()
                return
            elif path in ('/cell/form/admin/scan', '/cell/form/admin/scan/', '/cell/form/admin/scan-qr'):
                admin_path = os.path.join(DIRECTORY, 'cell', 'form', 'admin', 'index.html')
                if os.path.exists(admin_path):
                    self.send_response(200)
                    self.send_header('Content-Type', 'text/html; charset=utf-8')
                    self.end_headers()
                    with open(admin_path, 'rb') as f:
                        self.wfile.write(f.read())
                else:
                    self.send_response(404)
                    self.end_headers()
                return
            elif path.startswith('/preview/form'):
                # Serves 24/7 preview for /preview/form, /preview/form/, /preview/form/:slug
                preview_path = os.path.join(DIRECTORY, 'preview', 'form', 'index.html')
                if os.path.exists(preview_path):
                    self.send_response(200)
                    self.send_header('Content-Type', 'text/html; charset=utf-8')
                    self.end_headers()
                    with open(preview_path, 'rb') as f:
                        self.wfile.write(f.read())
                    return
                else:
                    self.send_response(301)
                    loc = '/form/?preview=true' + ('&' + parsed.query if parsed.query else '')
                    self.send_header('Location', loc)
                    self.end_headers()
                    return
            elif (path == '/form' or path == '/form/' or path.startswith('/form/')) and not (path.startswith('/form/css/') or path.startswith('/form/js/') or path.startswith('/form/images/')):
                # Redirect standalone /form to member dashboard event workspace
                self.send_response(302)
                target_url = '/dashboard/events' + ('?' + parsed.query if parsed.query else '')
                self.send_header('Location', target_url)
                self.end_headers()
                return
            elif path in ('/cell/admin', '/admin', '/admin/'):
                self.send_response(301)
                loc = '/cell/admin/' + ('?' + parsed.query if parsed.query else '')
                self.send_header('Location', loc)
                self.end_headers()
                return
            elif path == '/cell/form/admin':
                self.send_response(301)
                loc = '/cell/form/admin/' + ('?' + parsed.query if parsed.query else '')
                self.send_header('Location', loc)
                self.end_headers()
                return
            else:
                # Pretty URL support for forms (e.g. /ideathon-2026 or /form-334316)
                clean_slug = path.strip('/')
                if clean_slug and clean_slug not in ('api', 'cell', 'ticket', 'images', 'uploads', 'models', 'preview', 'form', 'register', 'privacy', 'terms', 'guidelines', 'legal', 'dashboard', 'style.css', 'script.js', 'robots.txt', 'sitemap.xml'):
                    reg = get_forms_registry()
                    if any(r.get('slug') == clean_slug or r.get('id') == clean_slug for r in reg):
                        form_html = os.path.join(DIRECTORY, 'form', 'index.html')
                        if os.path.exists(form_html):
                            self.send_response(200)
                            self.send_header('Content-Type', 'text/html; charset=utf-8')
                            self.end_headers()
                            with open(form_html, 'rb') as f:
                                self.wfile.write(f.read())
                            return
                safe_file = self._resolve_safe_static_path(path)
                if safe_file:
                    ctype, _ = mimetypes.guess_type(safe_file)
                    self.send_response(200)
                    self.send_header('Content-Type', ctype or 'application/octet-stream')
                    self.send_header('Content-Length', str(os.path.getsize(safe_file)))
                    self.end_headers()
                    with open(safe_file, 'rb') as f:
                        self.wfile.write(f.read())
                else:
                    self._send_json({'ok': False, 'error': 'Not found or access denied'}, status=404)
        except Exception as e:
            print(f"[Server] Error handling GET {self.path}: {e}")
            try:
                self.send_response(500)
                self.send_header('Content-Type', 'text/plain')
                self.end_headers()
                self.wfile.write(f"500 Internal Server Error: {str(e)}".encode('utf-8'))
            except Exception:
                pass

    def do_HEAD(self):
        self.do_GET()

    def do_POST(self):
        parsed = urlparse(self.path)
        path = parsed.path

        if path in ('/api/health', '/api/healthz', '/api/status'):
            self._send_json({
                'ok': True,
                'status': 'online',
                'service': 'nexcell-serverless',
                'environment': 'vercel' if os.environ.get('VERCEL') else 'localhost',
                'database': supabase_client.is_db_configured(),
                'timestamp': time.time()
            })
            return

        # ── Member Portal Auth Endpoints ────────────────────────
        if path == '/api/auth/register':
            try:
                content_length = int(self.headers.get('Content-Length', 0))
                post_body = self.rfile.read(content_length)
                data = json.loads(post_body.decode('utf-8'))
                res = auth_service.api_register(self, data)
                cookies = res.pop('set_cookies', [])
                headers = [('Set-Cookie', c) for c in cookies]
                status = 200 if res.get('ok') else 400
                self._send_json(res, status=status, extra_headers=headers)
            except Exception as e:
                self._send_json({'ok': False, 'error': str(e)}, status=500)
            return
        elif path == '/api/auth/login':
            try:
                content_length = int(self.headers.get('Content-Length', 0))
                post_body = self.rfile.read(content_length)
                data = json.loads(post_body.decode('utf-8'))
                res = auth_service.api_login(self, data)
                cookies = res.pop('set_cookies', [])
                headers = [('Set-Cookie', c) for c in cookies]
                status = 200 if res.get('ok') else (429 if res.get('rate_limited') else 400)
                self._send_json(res, status=status, extra_headers=headers)
            except Exception as e:
                self._send_json({'ok': False, 'error': str(e)}, status=500)
            return
        elif path == '/api/auth/logout':
            try:
                res = auth_service.api_logout(self)
                clear_cookies = res.pop('clear_cookies', [])
                headers = [('Set-Cookie', c) for c in clear_cookies]
                self._send_json(res, status=200, extra_headers=headers)
            except Exception as e:
                self._send_json({'ok': False, 'error': str(e)}, status=500)
            return
        elif path == '/api/auth/oauth-callback':
            try:
                content_length = int(self.headers.get('Content-Length', 0))
                post_body = self.rfile.read(content_length)
                data = json.loads(post_body.decode('utf-8'))
                provider = data.get('provider', 'google')
                access_token = data.get('access_token', '')
                res = auth_service.api_oauth_callback(self, provider, access_token)
                cookies = res.pop('set_cookies', [])
                headers = [('Set-Cookie', c) for c in cookies]
                status = res.pop('status', 200 if res.get('ok') else 400)
                self._send_json(res, status=status, extra_headers=headers)
            except Exception as e:
                self._send_json({'ok': False, 'error': str(e)}, status=500)
            return

        elif path == '/api/auth/verify-email':
            session = security_utils.require_auth(self)
            if not session or not security_utils.require_csrf(self, session):
                return
            data = self._read_json_body()
            res = auth_service.api_verify_email(str(session['id']), data.get('token', ''))
            self._send_json(res, status=(200 if res.get('ok') else 400))
            return
        elif path == '/api/auth/resend-verification':
            session = security_utils.require_auth(self)
            if not session or not security_utils.require_csrf(self, session):
                return
            res = auth_service.api_resend_verification(str(session['id']))
            self._send_json(res, status=(200 if res.get('ok') else 400))
            return

        # ── Private File Upload (Auth + CSRF) ───────────────────
        elif path == '/api/files/upload':
            session = security_utils.require_auth(self)
            if not session or not security_utils.require_csrf(self, session):
                return
            try:
                body_data = self._read_json_body()
                res = file_service.save_private_upload(str(session['id']), body_data)
                self._send_json(res, status=(200 if res.get('ok') else 400))
            except Exception as e:
                self._send_json({'ok': False, 'error': str(e)}, status=500)
            return

        # ── Portal Protected POST Endpoints (Auth + CSRF) ───────
        elif path.startswith('/api/portal/'):
            try:
                session = security_utils.require_auth(self)
                if not session or not security_utils.require_csrf(self, session):
                    return
                member_id = str(session['id'])
                body_data = self._read_json_body()
                ip = self._client_ip()

                if path == '/api/portal/profile':
                    res = portal_service.update_member_profile(member_id, body_data)
                elif path == '/api/portal/team/create':
                    res = team_service.create_team(member_id, body_data)
                elif path == '/api/portal/team/invite':
                    res = team_service.create_invitation(member_id, body_data.get('team_id', ''), body_data)
                elif path == '/api/portal/team/join':
                    code = body_data.get('invite_code') or body_data.get('token') or ''
                    res = team_service.accept_invitation(member_id, code)
                elif path == '/api/portal/team/leave':
                    res = team_service.leave_team(member_id, body_data.get('team_id', ''))
                elif path == '/api/portal/team/transfer-captain':
                    res = team_service.transfer_captain(session, body_data.get('team_id', ''), body_data.get('new_captain_id', ''), ip=ip)
                elif path == '/api/portal/team/remove-member':
                    res = team_service.remove_member(session, body_data.get('team_id', ''), body_data.get('member_id', ''), ip=ip)
                elif path == '/api/portal/invitations/accept':
                    res = team_service.accept_invitation(member_id, body_data.get('token') or body_data.get('invite_code') or '')
                elif path == '/api/portal/invitations/decline':
                    res = team_service.decline_invitation(member_id, body_data.get('token') or body_data.get('invite_code') or '')
                elif path == '/api/portal/invitations/revoke':
                    res = team_service.revoke_invitation(session, body_data.get('invite_id', ''), ip=ip)
                elif path == '/api/portal/registrations/submit':
                    res = registration_service.submit_registration(member_id, body_data)
                elif path == '/api/portal/project/draft':
                    res = project_service.save_draft_or_submit(member_id, body_data, submit=False)
                    status = 409 if res.get('conflict') else (200 if res.get('ok') else 400)
                    self._send_json(res, status=status)
                    return
                elif path in ('/api/portal/project/submit', '/api/portal/submission'):
                    res = project_service.save_draft_or_submit(member_id, body_data, submit=True)
                    status = 409 if res.get('conflict') else (200 if res.get('ok') else 400)
                    self._send_json(res, status=status)
                    return
                elif path == '/api/portal/nexcoins/social-proof':
                    res = nexcoin_service.submit_social_proof(member_id, body_data)
                elif path == '/api/portal/nexcoins/redeem':
                    res = nexcoin_service.redeem_reward(member_id, body_data.get('reward_id', ''))
                elif path == '/api/portal/notifications/read':
                    res = notification_service.mark_read(member_id, body_data.get('notification_id', ''))
                elif path == '/api/portal/notifications/read-all':
                    res = notification_service.mark_all_read(member_id)
                else:
                    self._send_json({'ok': False, 'error': 'Not found'}, status=404)
                    return

                self._send_json(res, status=(200 if res.get('ok') else 400))
                return
            except Exception as e:
                self._send_json({'ok': False, 'error': str(e)}, status=500)
                return

        # ── Check-In Scanner Endpoints (Check-In / Admin + CSRF) ─
        elif path.startswith('/api/checkin/'):
            session = security_utils.require_role(self, security_utils.CHECKIN_ROLES)
            if not session or not security_utils.require_csrf(self, session):
                return
            try:
                body_data = self._read_json_body()
                ip = self._client_ip()
                if path == '/api/checkin/validate':
                    res = ticket_service.validate_qr_for_checkin(body_data.get('qr_token', ''), body_data.get('event_uuid'))
                    self._send_json(res, status=(200 if res.get('ok') else 400))
                elif path == '/api/checkin/mark':
                    res = ticket_service.checkin_member(session, body_data.get('ticket_id', ''), body_data.get('member_id', ''), ip=ip)
                    self._send_json(res, status=(200 if res.get('ok') else 400))
                else:
                    self._send_json({'ok': False, 'error': 'Not found'}, status=404)
            except Exception as e:
                self._send_json({'ok': False, 'error': str(e)}, status=500)
            return

        # ── Admin & Reviewer Protected POST Endpoints (RBAC + CSRF) ─
        elif path.startswith('/api/admin/'):
            try:
                body_data = self._read_json_body()
                ip = self._client_ip()

                if path == '/api/admin/projects/review':
                    session = security_utils.require_role(self, security_utils.REVIEWER_ROLES)
                    if not session or not security_utils.require_csrf(self, session):
                        return
                    res = project_service.review_project(session, body_data.get('project_id', ''), body_data, ip=ip)
                    self._send_json(res, status=(200 if res.get('ok') else 400))
                    return

                session = security_utils.require_role(self, security_utils.ADMIN_ROLES)
                if not session or not security_utils.require_csrf(self, session):
                    return

                if path == '/api/admin/members/update':
                    res = admin_service.update_member_access(session, body_data.get('member_id', ''), body_data, ip=ip)
                elif path == '/api/admin/events/save':
                    res = event_service.upsert_event(session, body_data, event_id=body_data.get('id'), ip=ip)
                elif path == '/api/admin/teams/lock':
                    res = team_service.lock_team(session, body_data.get('team_id', ''), bool(body_data.get('locked', True)), body_data.get('reason', ''), ip=ip)
                elif path == '/api/admin/teams/transfer-captain':
                    res = team_service.transfer_captain(session, body_data.get('team_id', ''), body_data.get('new_captain_id', ''), ip=ip)
                elif path == '/api/admin/teams/remove-member':
                    res = team_service.remove_member(session, body_data.get('team_id', ''), body_data.get('member_id', ''), ip=ip)
                elif path == '/api/admin/registrations/status':
                    res = registration_service.update_registration_status(session, body_data.get('registration_id', ''), body_data.get('status', ''), body_data.get('reason', ''), ip=ip)
                elif path == '/api/admin/payments/verify':
                    res = registration_service.verify_payment(session, body_data.get('payment_id', ''), body_data.get('decision', ''), body_data.get('notes', ''), ip=ip)
                elif path == '/api/admin/tickets/manage':
                    res = ticket_service.revoke_or_regenerate(session, body_data.get('ticket_id', ''), body_data.get('action', 'revoke'), body_data.get('reason', ''), ip=ip)
                elif path == '/api/admin/nexcoins/rules/save':
                    res = nexcoin_service.update_rule(session, body_data.get('rule_key', ''), body_data, ip=ip)
                elif path == '/api/admin/social-proofs/review':
                    res = nexcoin_service.review_social_proof(session, body_data.get('proof_id', ''), body_data.get('decision', ''), body_data.get('notes', ''), ip=ip)
                elif path == '/api/admin/redemptions/status':
                    res = nexcoin_service.update_redemption_status(session, body_data.get('redemption_id', ''), body_data.get('status', ''), body_data.get('pickup_notes', ''), ip=ip)
                elif path == '/api/admin/rewards/save':
                    res = nexcoin_service.upsert_reward(session, body_data, ip=ip)
                else:
                    self._send_json({'ok': False, 'error': 'Not found'}, status=404)
                    return

                self._send_json(res, status=(200 if res.get('ok') else 400))
            except Exception as e:
                self._send_json({'ok': False, 'error': str(e)}, status=500)
            return

        elif path in ('/api/save', '/api/admin/site-content'):
            session = security_utils.require_role(self, security_utils.ADMIN_ROLES)
            if not session or not security_utils.require_csrf(self, session):
                return
            try:
                content_length = int(self.headers.get('Content-Length', 0))
                post_body = self.rfile.read(content_length)
                data = json.loads(post_body.decode('utf-8'))
                
                # Persist to Supabase and keep disk backup synchronized
                saved = supabase_client.upsert_site_content(data)

                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                response = {
                    'ok': True,
                    'success': True,
                    'message': 'Site content saved permanently to Supabase' if saved else 'Site content saved to disk'
                }
                self.wfile.write(json.dumps(response).encode('utf-8'))
                print('[Server] Content saved successfully to Supabase & disk backup')
            except Exception as e:
                self.send_response(500)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                response = {'ok': False, 'success': False, 'error': str(e)}
                self.wfile.write(json.dumps(response).encode('utf-8'))
                print('[Server] Error saving content:', str(e))
        elif path == '/api/form-config':
            session = security_utils.require_role(self, security_utils.ADMIN_ROLES)
            if not session or not security_utils.require_csrf(self, session):
                return
            try:
                content_length = int(self.headers.get('Content-Length', 0))
                post_body = self.rfile.read(content_length)
                data = json.loads(post_body.decode('utf-8'))
                
                try:
                    os.makedirs(os.path.join(DIRECTORY, 'data'), exist_ok=True)
                    cfg_file_path = os.path.join(DIRECTORY, 'data', 'form-config.json')
                    with open(cfg_file_path, 'w', encoding='utf-8') as cf:
                        json.dump(data, cf, indent=2, ensure_ascii=False)
                except OSError:
                    pass

                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                response = {
                    'success': True,
                    'message': 'Form configuration saved successfully to data/form-config.json'
                }
                self.wfile.write(json.dumps(response).encode('utf-8'))
                print('[Server] Form configuration updated successfully.')
            except Exception as e:
                self.send_response(500)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                response = {'success': False, 'error': str(e)}
                self.wfile.write(json.dumps(response).encode('utf-8'))
                print('[Server] Error saving form config:', str(e))
        elif path in ('/api/forms', '/api/forms/list'):
            forms = get_forms_registry()
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps({'ok': True, 'forms': forms}).encode('utf-8'))
        elif path in ('/api/submissions/get', '/api/submissions/list'):
            session = security_utils.require_role(self, security_utils.STAFF_ROLES)
            if not session or not security_utils.require_csrf(self, session):
                return
            try:
                content_length = int(self.headers.get('Content-Length', 0))
                data = {}
                if content_length > 0:
                    data = json.loads(self.rfile.read(content_length).decode('utf-8'))
                target_fid = data.get('form_id')
                filtered = None
                if supabase_client.is_db_configured():
                    filtered = supabase_client.list_submissions(target_fid if (target_fid and target_fid != 'all') else None)
                if filtered is None:
                    all_subs = load_json_file(SUBMISSIONS_FILE, [])
                    if not all_subs:
                        all_subs = load_json_file(os.path.join(DIRECTORY, 'data', 'registrations.json'), [])
                    if target_fid and target_fid != 'all':
                        filtered = [s for s in all_subs if (s.get('form_id') == target_fid or s.get('formId') == target_fid or (target_fid == 'form_ideathon_default' and not s.get('form_id')))]
                    else:
                        filtered = all_subs
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({'ok': True, 'submissions': filtered}).encode('utf-8'))
            except Exception as e:
                self.send_response(500)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({'ok': False, 'error': str(e)}).encode('utf-8'))
        elif path == '/api/forms/save':
            session = security_utils.require_role(self, security_utils.ADMIN_ROLES)
            if not session or not security_utils.require_csrf(self, session):
                return
            try:
                content_length = int(self.headers.get('Content-Length', 0))
                post_body = self.rfile.read(content_length)
                data = json.loads(post_body.decode('utf-8'))
                
                form_id = data.get('id')
                if not form_id:
                    form_id = f"form_{int(time.time()*1000)}"
                    data['id'] = form_id
                
                if 'createdAt' not in data:
                    data['createdAt'] = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
                data['updatedAt'] = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
                
                # Save schema file
                form_path = os.path.join(FORMS_DIR, f"{form_id}.json")
                save_json_file(form_path, data)
                if supabase_client.is_db_configured():
                    supabase_client.upsert_form(data, clear_other_defaults=bool(data.get('isDefault')))
                
                # Update registry
                reg = get_forms_registry()
                found = False
                for r in reg:
                    if r.get('id') == form_id:
                        r['title'] = data.get('title', r.get('title'))
                        r['slug'] = data.get('slug', r.get('slug'))
                        r['description'] = data.get('description', r.get('description'))
                        r['status'] = data.get('status', r.get('status'))
                        r['isDefault'] = data.get('isDefault', r.get('isDefault'))
                        r['updatedAt'] = data['updatedAt']
                        found = True
                        break
                if not found:
                    reg.insert(0, {
                        'id': form_id,
                        'slug': data.get('slug', form_id),
                        'title': data.get('title', 'Untitled Form'),
                        'description': data.get('description', ''),
                        'status': data.get('status', 'draft'),
                        'isDefault': data.get('isDefault', False),
                        'submissionCount': 0,
                        'createdAt': data['createdAt'],
                        'updatedAt': data['updatedAt']
                    })
                save_json_file(REGISTRY_FILE, reg)
                
                # Also sync settings to legacy form-config.json if default
                if data.get('isDefault') or data.get('status') == 'published':
                    legacy_cfg = load_json_file(os.path.join(DIRECTORY, 'data', 'form-config.json'), {})
                    if 'settings' in data and 'isLive' in data['settings']:
                        legacy_cfg['isLive'] = data['settings']['isLive']
                    save_json_file(os.path.join(DIRECTORY, 'data', 'form-config.json'), legacy_cfg)

                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({'success': True, 'ok': True, 'id': form_id, 'form': data}).encode('utf-8'))
                print(f"[Server] Form '{data.get('title')}' (ID: {form_id}) saved successfully.")
            except Exception as e:
                self.send_response(500)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({'success': False, 'error': str(e)}).encode('utf-8'))
                print('[Server] Error saving form:', str(e))
        elif path == '/api/forms/publish':
            session = security_utils.require_role(self, security_utils.ADMIN_ROLES)
            if not session or not security_utils.require_csrf(self, session):
                return
            try:
                content_length = int(self.headers.get('Content-Length', 0))
                post_body = self.rfile.read(content_length)
                req = json.loads(post_body.decode('utf-8'))
                target_id = req.get('id')
                is_live = req.get('isLive', True)
                new_status = req.get('status', 'published' if is_live else 'closed')
                
                form_data = get_form_by_id_or_slug(target_id)
                if not form_data:
                    self.send_response(404)
                    self.send_header('Content-Type', 'application/json')
                    self.end_headers()
                    self.wfile.write(json.dumps({'success': False, 'error': 'Form not found'}).encode('utf-8'))
                    return
                
                if 'settings' not in form_data:
                    form_data['settings'] = {}
                form_data['settings']['isLive'] = is_live
                form_data['status'] = new_status
                form_data['updatedAt'] = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
                
                form_path = os.path.join(FORMS_DIR, f"{target_id}.json")
                save_json_file(form_path, form_data)
                if req.get('makeDefault'):
                    form_data['isDefault'] = True
                if supabase_client.is_db_configured():
                    supabase_client.upsert_form(form_data, clear_other_defaults=bool(req.get('makeDefault')))
                
                reg = get_forms_registry()
                for r in reg:
                    if r.get('id') == target_id:
                        r['status'] = new_status
                        r['updatedAt'] = form_data['updatedAt']
                        if req.get('makeDefault'):
                            r['isDefault'] = True
                    elif req.get('makeDefault'):
                        r['isDefault'] = False
                save_json_file(REGISTRY_FILE, reg)
                
                # Only update global legacy form-config.json if target_id is default or requested as default
                if target_id == 'form_ideathon_default' or req.get('makeDefault'):
                    legacy_cfg = load_json_file(os.path.join(DIRECTORY, 'data', 'form-config.json'), {})
                    legacy_cfg['isLive'] = is_live
                    save_json_file(os.path.join(DIRECTORY, 'data', 'form-config.json'), legacy_cfg)
                
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({'success': True, 'ok': True, 'id': target_id, 'status': new_status, 'isLive': is_live}).encode('utf-8'))
                print(f"[Server] Form {target_id} publication status updated to {new_status} (isLive={is_live})")
            except Exception as e:
                self.send_response(500)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({'success': False, 'ok': False, 'error': str(e)}).encode('utf-8'))
        elif path == '/api/forms/duplicate':
            session = security_utils.require_role(self, security_utils.ADMIN_ROLES)
            if not session or not security_utils.require_csrf(self, session):
                return
            try:
                content_length = int(self.headers.get('Content-Length', 0))
                post_body = self.rfile.read(content_length)
                req = json.loads(post_body.decode('utf-8'))
                source_id = req.get('id')
                source = get_form_by_id_or_slug(source_id)
                if not source:
                    self.send_response(404)
                    self.send_header('Content-Type', 'application/json')
                    self.end_headers()
                    self.wfile.write(json.dumps({'success': False, 'ok': False, 'error': 'Source form not found'}).encode('utf-8'))
                    return
                
                new_id = f"form_{int(time.time()*1000)}"
                new_form = json.loads(json.dumps(source))
                new_form['id'] = new_id
                new_form['title'] = f"{source.get('title', 'Form')} (Copy)"
                new_form['slug'] = f"{source.get('slug', 'form')}-copy-{str(uuid.uuid4())[:4]}"
                new_form['status'] = 'draft'
                new_form['isDefault'] = False
                new_form['createdAt'] = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
                new_form['updatedAt'] = new_form['createdAt']
                
                new_path = os.path.join(FORMS_DIR, f"{new_id}.json")
                save_json_file(new_path, new_form)
                if supabase_client.is_db_configured():
                    supabase_client.upsert_form(new_form)
                
                reg = get_forms_registry()
                reg.insert(0, {
                    'id': new_id,
                    'slug': new_form['slug'],
                    'title': new_form['title'],
                    'description': new_form.get('description', ''),
                    'status': 'draft',
                    'isDefault': False,
                    'submissionCount': 0,
                    'createdAt': new_form['createdAt'],
                    'updatedAt': new_form['updatedAt']
                })
                save_json_file(REGISTRY_FILE, reg)
                
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({'success': True, 'ok': True, 'form': new_form}).encode('utf-8'))
                print(f"[Server] Duplicated form {source_id} -> {new_id}")
            except Exception as e:
                self.send_response(500)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({'success': False, 'ok': False, 'error': str(e)}).encode('utf-8'))
        elif path == '/api/forms/delete':
            session = security_utils.require_role(self, security_utils.ADMIN_ROLES)
            if not session or not security_utils.require_csrf(self, session):
                return
            try:
                content_length = int(self.headers.get('Content-Length', 0))
                post_body = self.rfile.read(content_length)
                req = json.loads(post_body.decode('utf-8'))
                target_id = req.get('id')
                
                form_path = os.path.join(FORMS_DIR, f"{target_id}.json")
                if os.path.exists(form_path):
                    os.remove(form_path)
                if supabase_client.is_db_configured():
                    supabase_client.delete_form(target_id)
                
                reg = get_forms_registry()
                reg = [r for r in reg if r.get('id') != target_id]
                save_json_file(REGISTRY_FILE, reg)
                
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({'success': True, 'ok': True, 'id': target_id}).encode('utf-8'))
                print(f"[Server] Deleted form {target_id}")
            except Exception as e:
                self.send_response(500)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({'success': False, 'error': str(e)}).encode('utf-8'))
        elif path == '/api/upload':
            session = security_utils.require_auth(self)
            if not session or not security_utils.require_csrf(self, session):
                return
            try:
                data = self._read_json_body()
                res = file_service.save_private_upload(str(session['id']), data)
                if res.get('ok'):
                    self._send_json({
                        'ok': True, 'success': True,
                        'file_id': res['file_id'],
                        'file_url': res['signed_url'],
                        'signed_url': res['signed_url'],
                        'filename': res['filename'],
                        'original_name': res['filename'],
                        'size': res['size'],
                    })
                else:
                    self._send_json({'success': False, 'error': res.get('error', 'Upload failed')}, status=400)
            except Exception as e:
                self._send_json({'success': False, 'error': str(e)}, status=500)
            return
        elif path == '/api/admin/upload-image':
            session = security_utils.require_role(self, security_utils.ADMIN_ROLES)
            if not session or not security_utils.require_csrf(self, session):
                return
            try:
                data = self._read_json_body()
                filename = data.get('filename', f'team_{int(time.time())}.jpg')
                file_bytes_b64 = data.get('file_bytes') or data.get('dataUrl', '')
                if ',' in file_bytes_b64:
                    file_bytes_b64 = file_bytes_b64.split(',', 1)[1]
                import base64
                raw_bytes = base64.b64decode(file_bytes_b64)
                content_type = data.get('mimeType') or 'image/jpeg'
                clean_name = re.sub(r'[^a-zA-Z0-9._-]', '_', filename)
                remote_path = f'team/{clean_name}'

                if supabase_client.is_db_configured():
                    uploaded = supabase_client.upload_file(remote_path, raw_bytes, content_type)
                    if uploaded:
                        cfg = supabase_client._read_config()
                        public_url = f"{cfg['url']}/storage/v1/object/public/{cfg['bucket']}/{remote_path}"
                        self._send_json({'success': True, 'ok': True, 'url': public_url})
                        return

                local_dir = os.path.join(DIRECTORY, 'images', 'team')
                os.makedirs(local_dir, exist_ok=True)
                local_path = os.path.join(local_dir, clean_name)
                with open(local_path, 'wb') as f:
                    f.write(raw_bytes)
                self._send_json({'success': True, 'ok': True, 'url': f'/images/team/{clean_name}'})
            except Exception as e:
                self._send_json({'success': False, 'error': str(e)}, status=500)
            return
        elif path in ('/api/register', '/api/submissions', '/api/forms/submit'):
            try:
                data = self._read_json_body()
                if data.get('isPreview'):
                    self._send_json({
                        'success': True,
                        'ok': True,
                        'preview': True,
                        'message': 'Preview validated (not persisted)',
                    })
                    return

                session = security_utils.require_auth(self)
                if not session or not security_utils.require_csrf(self, session):
                    return

                res = registration_service.submit_registration(str(session['id']), data)
                if res.get('ok'):
                    reg = res.get('registration') or {}
                    self._send_json({
                        'success': True,
                        'ok': True,
                        'message': 'Registration recorded successfully',
                        'registration': reg,
                        'ticket': res.get('ticket'),
                        'amount_due': res.get('amount_due', 0),
                        'submission_id': reg.get('id'),
                        'team_id': reg.get('team_id'),
                        'id': reg.get('id'),
                    })
                else:
                    self._send_json({'success': False, 'ok': False, 'error': res.get('error', 'Registration failed')}, status=400)
            except Exception as e:
                self._send_json({'success': False, 'ok': False, 'error': str(e)}, status=500)
            return
        elif path in ('/api/submissions/update-status', '/api/teams/update-status'):
            session = security_utils.require_role(self, security_utils.STAFF_ROLES)
            if not session or not security_utils.require_csrf(self, session):
                return
            try:
                content_length = int(self.headers.get('Content-Length', 0))
                post_body = self.rfile.read(content_length)
                req = json.loads(post_body.decode('utf-8'))
                target_id = req.get('submission_id') or req.get('id') or req.get('team_id')
                
                all_subs = load_json_file(SUBMISSIONS_FILE, [])
                reg_file_path = os.path.join(DIRECTORY, 'data', 'registrations.json')
                registrations = load_json_file(reg_file_path, [])
                
                updated = False
                for item_list in (all_subs, registrations):
                    for s in item_list:
                        if s.get('id') == target_id or s.get('submission_id') == target_id or s.get('team_id') == target_id or s.get('teamId') == target_id:
                            if 'status' in req:
                                s['status'] = req['status']
                            if 'attendance' in req:
                                s['attendance'] = req['attendance']
                            if 'payment_status' in req:
                                s['payment_status'] = req['payment_status']
                            updated = True
                            break
                
                if supabase_client.is_db_configured():
                    patch_fields = {k: req[k] for k in ('status', 'attendance', 'payment_status') if k in req}
                    if patch_fields and supabase_client.update_submission(str(target_id), patch_fields):
                        updated = True

                if updated:
                    save_json_file(SUBMISSIONS_FILE, all_subs)
                    save_json_file(reg_file_path, registrations)
                    self.send_response(200)
                    self.send_header('Content-Type', 'application/json')
                    self.end_headers()
                    self.wfile.write(json.dumps({'success': True, 'id': target_id}).encode('utf-8'))
                    print(f"[Server] Updated submission status for {target_id}")
                else:
                    self.send_response(404)
                    self.send_header('Content-Type', 'application/json')
                    self.end_headers()
                    self.wfile.write(json.dumps({'success': False, 'error': 'Submission not found'}).encode('utf-8'))
            except Exception as e:
                self.send_response(500)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({'success': False, 'error': str(e)}).encode('utf-8'))
        elif path in ('/api/submissions/checkin', '/api/teams/checkin'):
            session = security_utils.require_role(self, security_utils.CHECKIN_ROLES)
            if not session or not security_utils.require_csrf(self, session):
                return
            try:
                content_length = int(self.headers.get('Content-Length', 0))
                post_body = self.rfile.read(content_length)
                req = json.loads(post_body.decode('utf-8'))
                target_id = str(req.get('team_id') or req.get('submission_id') or req.get('id') or '').strip()
                
                all_subs = load_json_file(SUBMISSIONS_FILE, [])
                reg_file_path = os.path.join(DIRECTORY, 'data', 'registrations.json')
                registrations = load_json_file(reg_file_path, [])
                
                matched_item = None
                already_present = False
                checkin_time = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())

                for item_list in (all_subs, registrations):
                    for s in item_list:
                        sid = str(s.get('id', '')).strip()
                        sub_id = str(s.get('submission_id', '')).strip()
                        team_id = str(s.get('team_id', '')).strip()
                        team_id2 = str(s.get('teamId', '')).strip()
                        if target_id in (sid, sub_id, team_id, team_id2):
                            matched_item = s
                            already_present = bool(s.get('attendance', False))
                            s['attendance'] = True
                            if not s.get('checked_in_at'):
                                s['checked_in_at'] = checkin_time
                            break
                    if matched_item:
                        break

                if not matched_item and supabase_client.is_db_configured():
                    remote_item = supabase_client.find_team(target_id)
                    if remote_item:
                        already_present = bool(remote_item.get('attendance', False))
                        patch = {'attendance': True}
                        if not remote_item.get('checked_in_at'):
                            patch['checked_in_at'] = checkin_time
                        matched_item = supabase_client.update_submission(target_id, patch) or remote_item

                if matched_item:
                    if supabase_client.is_db_configured():
                        supabase_client.update_submission(target_id, {
                            'attendance': True,
                            'checked_in_at': matched_item.get('checked_in_at', checkin_time)
                        })
                    save_json_file(SUBMISSIONS_FILE, all_subs)
                    save_json_file(reg_file_path, registrations)
                    self.send_response(200)
                    self.send_header('Content-Type', 'application/json')
                    self.end_headers()
                    resp = {
                        'ok': True,
                        'success': True,
                        'already_present': already_present,
                        'checked_in_at': matched_item.get('checked_in_at', checkin_time),
                        'team': matched_item
                    }
                    self.wfile.write(json.dumps(resp).encode('utf-8'))
                    print(f"[Server] Check-in confirmed for {target_id} (already_present={already_present})")
                else:
                    self.send_response(404)
                    self.send_header('Content-Type', 'application/json')
                    self.end_headers()
                    self.wfile.write(json.dumps({'ok': False, 'success': False, 'error': f'Team ID {target_id} not found in registration database'}).encode('utf-8'))
            except Exception as e:
                self.send_response(500)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({'ok': False, 'success': False, 'error': str(e)}).encode('utf-8'))
        elif path in ('/api/submissions/delete', '/api/teams/delete'):
            session = security_utils.require_role(self, security_utils.ADMIN_ROLES)
            if not session or not security_utils.require_csrf(self, session):
                return
            try:
                req = self._read_json_body()

                target_id = str(req.get('submission_id') or req.get('id') or req.get('team_id') or '').strip()
                
                all_subs = load_json_file(SUBMISSIONS_FILE, [])
                orig_len = len(all_subs)
                all_subs = [s for s in all_subs if str(s.get('id')) != target_id and str(s.get('submission_id')) != target_id and str(s.get('team_id')) != target_id and str(s.get('teamId')) != target_id]
                
                reg_file_path = os.path.join(DIRECTORY, 'data', 'registrations.json')
                registrations = load_json_file(reg_file_path, [])
                orig_reg_len = len(registrations)
                registrations = [t for t in registrations if str(t.get('id')) != target_id and str(t.get('submission_id')) != target_id and str(t.get('team_id')) != target_id and str(t.get('teamId')) != target_id]
                
                remote_deleted = False
                if supabase_client.is_db_configured():
                    remote_deleted = supabase_client.delete_submission(target_id)

                if len(all_subs) < orig_len or len(registrations) < orig_reg_len or remote_deleted:
                    save_json_file(SUBMISSIONS_FILE, all_subs)
                    save_json_file(reg_file_path, registrations)
                    get_forms_registry()
                    self.send_response(200)
                    self.send_header('Content-Type', 'application/json')
                    self.end_headers()
                    self.wfile.write(json.dumps({'success': True, 'id': target_id}).encode('utf-8'))
                    print(f"[Server] Deleted submission {target_id} with admin passphrase authorization")
                else:
                    self.send_response(404)
                    self.send_header('Content-Type', 'application/json')
                    self.end_headers()
                    self.wfile.write(json.dumps({'success': False, 'error': 'Submission not found'}).encode('utf-8'))
            except Exception as e:
                self.send_response(500)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({'success': False, 'error': str(e)}).encode('utf-8'))
        else:
            self.send_response(404)
            self.end_headers()

    def do_OPTIONS(self):
        origin = (self.headers.get('Origin') or '').strip().rstrip('/')
        if origin and not self._is_allowed_origin(origin):
            self.send_response(403)
            self.send_header('Vary', 'Origin')
            self.end_headers()
            return
        self.send_response(204)
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-CSRF-Token')
        self.end_headers()

class ThreadingHTTPServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    daemon_threads = True
    allow_reuse_address = True

def serve_on_port(port):
    try:
        with ThreadingHTTPServer(("", port), NexCellServerHandler) as httpd:
            print(f"[NexCell Server] Serving HTTP on port {port} (http://localhost:{port}/)...")
            sys.stdout.flush()
            httpd.serve_forever()
    except Exception as e:
        print(f"[NexCell Server] Note: Port {port} could not be bound ({e})")

def run_server():
    if os.environ.get('DATABASE_URL'):
        try:
            db_migrator.run_all_migrations()
            auth_service.run_migration()
            portal_service.run_portal_migration()
        except Exception as e:
            if os.environ.get('NEXCELL_ENV', '').lower() == 'production':
                print(f"[FATAL] Mandatory schema migration failed: {e}", file=sys.stderr)
                sys.exit(1)
            else:
                print(f"[WARNING] Direct database migration skipped ({e}). Operating with Supabase REST API & disk storage fallback.", file=sys.stderr)
    elif os.environ.get('NEXCELL_ENV', '').lower() == 'production':
        print("[FATAL] DATABASE_URL is required in production", file=sys.stderr)
        sys.exit(1)

    # Also run on port 3000 in background so both http://localhost:8000 and http://localhost:3000 work
    t3000 = threading.Thread(target=serve_on_port, args=(3000,), daemon=True)
    t3000.start()
    
    print(f"[NexCell Server] Main site ready at http://localhost:{PORT}/")
    print(f"[NexCell Server] Form ready at http://localhost:{PORT}/form")
    print(f"[NexCell Server] Form Admin ready at http://localhost:{PORT}/cell/form/admin")
    sys.stdout.flush()
    serve_on_port(PORT)

if __name__ == '__main__':
    run_server()
