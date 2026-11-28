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
from urllib.parse import urlparse, parse_qs

import supabase_client
import auth_service
import portal_service

mimetypes.add_type('model/gltf-binary', '.glb')
mimetypes.add_type('model/gltf+json', '.gltf')
mimetypes.add_type('application/pdf', '.pdf')
mimetypes.add_type('image/webp', '.webp')
mimetypes.add_type('image/avif', '.avif')

PORT = 8000
DIRECTORY = os.path.dirname(os.path.abspath(__file__))
FORMS_DIR = os.path.join(DIRECTORY, 'data', 'forms')
REGISTRY_FILE = os.path.join(DIRECTORY, 'data', 'forms-registry.json')
SUBMISSIONS_FILE = os.path.join(DIRECTORY, 'data', 'submissions.json')
UPLOADS_DIR = os.path.join(DIRECTORY, 'uploads')

os.makedirs(FORMS_DIR, exist_ok=True)
os.makedirs(UPLOADS_DIR, exist_ok=True)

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
    os.makedirs(os.path.dirname(filepath), exist_ok=True)
    with open(filepath, 'w', encoding='utf-8') as f:
        json.dump(data, f, indent=2, ensure_ascii=False)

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

    def end_headers(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Cache-Control', 'no-cache, no-store, must-revalidate')
        self.send_header('Pragma', 'no-cache')
        self.send_header('Expires', '0')
        super().end_headers()

    def do_GET(self):
        try:
            parsed = urlparse(self.path)
            path = parsed.path
            
            if path == '/api/auth/config':
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps(supabase_client.get_public_config()).encode('utf-8'))
            elif path == '/api/auth/me':
                # ── Cookie-based session auth ──
                result = auth_service.api_me(self)
                status = result.pop('status', 200)
                self._send_json(result, status)
            # ── Portal Protected GET Endpoints ────────────────────
            elif path.startswith('/api/portal/'):
                session = auth_service.get_session_from_request(self)
                if not session:
                    self._send_json({'ok': False, 'error': 'Not authenticated'}, status=401)
                    return
                member_id = str(session['id'])

                if path == '/api/portal/profile':
                    prof = portal_service.get_member_profile(member_id)
                    self._send_json({'ok': True, 'profile': prof})
                elif path == '/api/portal/team':
                    team = portal_service.get_member_team(member_id)
                    self._send_json({'ok': True, 'team': team})
                elif path == '/api/portal/submission':
                    state = portal_service.get_submission_portal_state(member_id)
                    self._send_json(state)
                elif path == '/api/portal/ticket':
                    tkt_res = portal_service.get_or_create_ticket(member_id)
                    self._send_json(tkt_res)
                elif path == '/api/portal/nexcoins':
                    wallet = portal_service.get_nexcoin_wallet(member_id)
                    self._send_json(wallet)
                elif path == '/api/portal/notifications':
                    notifs = portal_service.get_member_notifications(member_id)
                    self._send_json(notifs)
                else:
                    self._send_json({'ok': False, 'error': 'Not found'}, status=404)
                return
            elif path in ('/api/team', '/api/teams'):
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
                    self.send_header('Access-Control-Allow-Origin', '*')
                    self.end_headers()
                    self.wfile.write(json.dumps(found_team).encode('utf-8'))
                else:
                    self.send_response(404)
                    self.send_header('Content-Type', 'application/json')
                    self.send_header('Access-Control-Allow-Origin', '*')
                    self.end_headers()
                    self.wfile.write(json.dumps({'error': 'Team not found'}).encode('utf-8'))
            elif path == '/api/forms':
                forms = get_forms_registry()
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Access-Control-Allow-Origin', '*')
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
                    self.send_header('Access-Control-Allow-Origin', '*')
                    self.end_headers()
                    self.wfile.write(json.dumps(form_data).encode('utf-8'))
                else:
                    self.send_response(404)
                    self.send_header('Content-Type', 'application/json')
                    self.send_header('Access-Control-Allow-Origin', '*')
                    self.end_headers()
                    self.wfile.write(json.dumps({'error': 'Form not found'}).encode('utf-8'))
            elif path == '/api/submissions':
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
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                self.wfile.write(json.dumps(filtered).encode('utf-8'))
            elif path.startswith('/uploads/'):
                fname = os.path.basename(path)
                safe_path = os.path.join(UPLOADS_DIR, fname)
                if os.path.exists(safe_path) and os.path.isfile(safe_path):
                    ctype, _ = mimetypes.guess_type(safe_path)
                    if not ctype:
                        ctype = 'application/octet-stream'
                    self.send_response(200)
                    self.send_header('Content-Type', ctype)
                    self.send_header('Access-Control-Allow-Origin', '*')
                    self.end_headers()
                    with open(safe_path, 'rb') as f:
                        self.wfile.write(f.read())
                else:
                    self.send_response(404)
                    self.end_headers()
            elif path == '/api/registrations':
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
                self.send_header('Access-Control-Allow-Origin', '*')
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
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                self.wfile.write(json.dumps(cfg_data).encode('utf-8'))
            elif path in ('/register', '/register/', '/privacy', '/privacy/', '/terms', '/terms/', '/guidelines', '/guidelines/'):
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
                # Serves dynamic form for /form, /form/, /form/:slug
                form_path = os.path.join(DIRECTORY, 'form', 'index.html')
                if os.path.exists(form_path):
                    self.send_response(200)
                    self.send_header('Content-Type', 'text/html; charset=utf-8')
                    self.end_headers()
                    with open(form_path, 'rb') as f:
                        self.wfile.write(f.read())
                    return
                else:
                    self.send_response(404)
                    self.end_headers()
                    return
            elif path == '/cell/admin':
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
                # Dashboard routing — serve dashboard/index.html for /dashboard and all sub-paths
                if clean_slug == 'dashboard' or clean_slug.startswith('dashboard/'):
                    dash_html = os.path.join(DIRECTORY, 'dashboard', 'index.html')
                    if os.path.exists(dash_html):
                        self.send_response(200)
                        self.send_header('Content-Type', 'text/html; charset=utf-8')
                        self.end_headers()
                        with open(dash_html, 'rb') as f:
                            self.wfile.write(f.read())
                        return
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
                super().do_GET()
        except Exception as e:
            print(f"[Server] Error handling GET {self.path}: {e}")
            try:
                self.send_response(500)
                self.send_header('Content-Type', 'text/plain')
                self.end_headers()
                self.wfile.write(f"500 Internal Server Error: {str(e)}".encode('utf-8'))
            except Exception:
                pass

    def do_POST(self):
        parsed = urlparse(self.path)
        path = parsed.path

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

        # ── Portal Protected POST Endpoints ───────────────────
        elif path.startswith('/api/portal/'):
            try:
                session = auth_service.get_session_from_request(self)
                if not session:
                    self._send_json({'ok': False, 'error': 'Not authenticated'}, status=401)
                    return
                member_id = str(session['id'])

                content_length = int(self.headers.get('Content-Length', 0))
                post_body = self.rfile.read(content_length) if content_length > 0 else b'{}'
                try:
                    body_data = json.loads(post_body.decode('utf-8'))
                except Exception:
                    body_data = {}

                if path == '/api/portal/profile':
                    res = portal_service.update_member_profile(member_id, body_data)
                    self._send_json(res, status=(200 if res.get('ok') else 400))
                elif path == '/api/portal/team/create':
                    res = portal_service.create_team(member_id, body_data)
                    self._send_json(res, status=(200 if res.get('ok') else 400))
                elif path == '/api/portal/team/join':
                    invite_code = body_data.get('invite_code', '')
                    res = portal_service.join_team_by_code(member_id, invite_code)
                    self._send_json(res, status=(200 if res.get('ok') else 400))
                elif path == '/api/portal/team/leave':
                    res = portal_service.leave_team(member_id)
                    self._send_json(res, status=(200 if res.get('ok') else 400))
                elif path == '/api/portal/submission':
                    res = portal_service.submit_project(member_id, body_data)
                    self._send_json(res, status=(200 if res.get('ok') else 400))
                elif path == '/api/portal/nexcoins/redeem':
                    reward_id = body_data.get('reward_id', '')
                    res = portal_service.redeem_reward(member_id, reward_id)
                    self._send_json(res, status=(200 if res.get('ok') else 400))
                elif path == '/api/portal/notifications/read':
                    notif_id = body_data.get('notification_id', '')
                    res = portal_service.mark_notification_read(member_id, notif_id)
                    self._send_json(res)
                else:
                    self._send_json({'ok': False, 'error': 'Not found'}, status=404)
                return
            except Exception as e:
                self._send_json({'ok': False, 'error': str(e)}, status=500)
                return

        if self.path == '/api/save':
            try:
                content_length = int(self.headers.get('Content-Length', 0))
                post_body = self.rfile.read(content_length)
                data = json.loads(post_body.decode('utf-8'))
                
                os.makedirs(os.path.join(DIRECTORY, 'data'), exist_ok=True)
                file_path = os.path.join(DIRECTORY, 'data', 'site-content.json')
                with open(file_path, 'w', encoding='utf-8') as f:
                    json.dump(data, f, indent=2, ensure_ascii=False)
                if supabase_client.is_db_configured():
                    supabase_client.upsert_site_content(data)

                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                response = {
                    'success': True,
                    'message': 'Site content saved permanently to data/site-content.json'
                }
                self.wfile.write(json.dumps(response).encode('utf-8'))
                print('[Server] Content saved successfully to data/site-content.json')
            except Exception as e:
                self.send_response(500)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                response = {'success': False, 'error': str(e)}
                self.wfile.write(json.dumps(response).encode('utf-8'))
                print('[Server] Error saving content:', str(e))
        elif self.path == '/api/form-config':
            try:
                content_length = int(self.headers.get('Content-Length', 0))
                post_body = self.rfile.read(content_length)
                data = json.loads(post_body.decode('utf-8'))
                
                os.makedirs(os.path.join(DIRECTORY, 'data'), exist_ok=True)
                cfg_file_path = os.path.join(DIRECTORY, 'data', 'form-config.json')
                with open(cfg_file_path, 'w', encoding='utf-8') as cf:
                    json.dump(data, cf, indent=2, ensure_ascii=False)

                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Access-Control-Allow-Origin', '*')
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
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                response = {'success': False, 'error': str(e)}
                self.wfile.write(json.dumps(response).encode('utf-8'))
                print('[Server] Error saving form config:', str(e))
        elif self.path in ('/api/forms', '/api/forms/list'):
            forms = get_forms_registry()
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(json.dumps({'ok': True, 'forms': forms}).encode('utf-8'))
        elif self.path in ('/api/submissions/get', '/api/submissions/list'):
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
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                self.wfile.write(json.dumps({'ok': True, 'submissions': filtered}).encode('utf-8'))
            except Exception as e:
                self.send_response(500)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({'ok': False, 'error': str(e)}).encode('utf-8'))
        elif self.path == '/api/forms/save':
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
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                self.wfile.write(json.dumps({'success': True, 'ok': True, 'id': form_id, 'form': data}).encode('utf-8'))
                print(f"[Server] Form '{data.get('title')}' (ID: {form_id}) saved successfully.")
            except Exception as e:
                self.send_response(500)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                self.wfile.write(json.dumps({'success': False, 'error': str(e)}).encode('utf-8'))
                print('[Server] Error saving form:', str(e))
        elif self.path == '/api/forms/publish':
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
                    self.send_header('Access-Control-Allow-Origin', '*')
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
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                self.wfile.write(json.dumps({'success': True, 'ok': True, 'id': target_id, 'status': new_status, 'isLive': is_live}).encode('utf-8'))
                print(f"[Server] Form {target_id} publication status updated to {new_status} (isLive={is_live})")
            except Exception as e:
                self.send_response(500)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                self.wfile.write(json.dumps({'success': False, 'ok': False, 'error': str(e)}).encode('utf-8'))
        elif self.path == '/api/forms/duplicate':
            try:
                content_length = int(self.headers.get('Content-Length', 0))
                post_body = self.rfile.read(content_length)
                req = json.loads(post_body.decode('utf-8'))
                source_id = req.get('id')
                source = get_form_by_id_or_slug(source_id)
                if not source:
                    self.send_response(404)
                    self.send_header('Content-Type', 'application/json')
                    self.send_header('Access-Control-Allow-Origin', '*')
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
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                self.wfile.write(json.dumps({'success': True, 'ok': True, 'form': new_form}).encode('utf-8'))
                print(f"[Server] Duplicated form {source_id} -> {new_id}")
            except Exception as e:
                self.send_response(500)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                self.wfile.write(json.dumps({'success': False, 'ok': False, 'error': str(e)}).encode('utf-8'))
        elif self.path == '/api/forms/delete':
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
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                self.wfile.write(json.dumps({'success': True, 'ok': True, 'id': target_id}).encode('utf-8'))
                print(f"[Server] Deleted form {target_id}")
            except Exception as e:
                self.send_response(500)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                self.wfile.write(json.dumps({'success': False, 'error': str(e)}).encode('utf-8'))
        elif self.path == '/api/upload':
            try:
                content_length = int(self.headers.get('Content-Length', 0))
                post_body = self.rfile.read(content_length)
                data = json.loads(post_body.decode('utf-8'))
                
                filename = data.get('filename', 'upload.bin')
                content = data.get('content', '')
                
                if ',' in content:
                    content = content.split(',', 1)[1]
                
                file_bytes = base64.b64decode(content)
                
                if len(file_bytes) > 10 * 1024 * 1024:
                    self.send_response(400)
                    self.send_header('Content-Type', 'application/json')
                    self.send_header('Access-Control-Allow-Origin', '*')
                    self.end_headers()
                    self.wfile.write(json.dumps({'success': False, 'error': 'File exceeds maximum 10 MB limit'}).encode('utf-8'))
                    return
                
                allowed_exts = {'pdf', 'jpg', 'jpeg', 'png', 'doc', 'docx', 'webp'}
                ext = os.path.splitext(filename)[1].lower().lstrip('.')
                if not ext or ext not in allowed_exts:
                    self.send_response(400)
                    self.send_header('Content-Type', 'application/json')
                    self.send_header('Access-Control-Allow-Origin', '*')
                    self.end_headers()
                    self.wfile.write(json.dumps({'success': False, 'error': f'Unsupported file type: .{ext}'}).encode('utf-8'))
                    return
                
                safe_name = re.sub(r'[^a-zA-Z0-9_\-\.]', '_', filename)
                stored_filename = f"{int(time.time())}_{uuid.uuid4().hex[:6]}_{safe_name}"
                ctype, _ = mimetypes.guess_type(safe_name)

                file_url = None
                storage_provider = 'local'
                if supabase_client.is_db_configured():
                    file_url = supabase_client.upload_file(f"uploads/{stored_filename}", file_bytes, ctype or 'application/octet-stream')
                    if file_url:
                        storage_provider = 'supabase'

                if not file_url:
                    dest_path = os.path.join(UPLOADS_DIR, stored_filename)
                    with open(dest_path, 'wb') as f:
                        f.write(file_bytes)
                    file_url = f"/uploads/{stored_filename}"

                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                self.wfile.write(json.dumps({
                    'ok': True,
                    'success': True,
                    'file_url': file_url,
                    'storage': storage_provider,
                    'filename': safe_name,
                    'original_name': safe_name,
                    'size': len(file_bytes)
                }).encode('utf-8'))
                print(f"[Server] File uploaded ({storage_provider}): {file_url} ({len(file_bytes)} bytes)")
            except Exception as e:
                self.send_response(500)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                self.wfile.write(json.dumps({'success': False, 'error': str(e)}).encode('utf-8'))
                print('[Server] File upload error:', str(e))
        elif self.path in ('/api/register', '/api/submissions', '/api/forms/submit'):
            try:
                content_length = int(self.headers.get('Content-Length', 0))
                post_body = self.rfile.read(content_length)
                data = json.loads(post_body.decode('utf-8'))
                
                # Form liveness validation: check specific form status
                form_id = data.get('form_id') or data.get('formId') or 'form_ideathon_default'
                slug = data.get('slug')
                target_form = get_form_by_id_or_slug(form_id, slug)

                is_form_live = True
                if data.get('isPreview'):
                    is_form_live = True
                elif target_form:
                    is_published = (target_form.get('status') == 'published')
                    is_live_setting = (target_form.get('settings', {}).get('isLive', True) is not False)
                    is_form_live = is_published and is_live_setting
                else:
                    cfg_file_path = os.path.join(DIRECTORY, 'data', 'form-config.json')
                    if os.path.exists(cfg_file_path):
                        try:
                            with open(cfg_file_path, 'r', encoding='utf-8') as cf:
                                cfg = json.load(cf)
                                is_form_live = cfg.get('isLive', True)
                        except Exception:
                            is_form_live = True

                if not is_form_live and not data.get('isPreview'):
                    self.send_response(403)
                    self.send_header('Content-Type', 'application/json')
                    self.send_header('Access-Control-Allow-Origin', '*')
                    self.end_headers()
                    response = {
                        'success': False,
                        'error': 'This registration form is currently closed or unpublished.'
                    }
                    self.wfile.write(json.dumps(response).encode('utf-8'))
                    return

                # Public Registration Auth Check (Google / GitHub OAuth only when Supabase Auth is configured)
                if supabase_client.is_auth_configured() and not data.get('isPreview'):
                    auth_header = self.headers.get('Authorization', '')
                    authed_user = supabase_client.verify_user_token(auth_header)
                    if not authed_user:
                        self.send_response(401)
                        self.send_header('Content-Type', 'application/json')
                        self.send_header('Access-Control-Allow-Origin', '*')
                        self.end_headers()
                        self.wfile.write(json.dumps({
                            'success': False,
                            'error': 'Please continue with Google or GitHub to complete registration.'
                        }).encode('utf-8'))
                        return
                    data['user_id'] = authed_user.get('id')
                    data['auth_email'] = authed_user.get('email')
                    data['auth_name'] = authed_user.get('name')
                    data['auth_provider'] = authed_user.get('provider')

                os.makedirs(os.path.join(DIRECTORY, 'data'), exist_ok=True)
                
                # Assign ID: Unify Submission ID and Team ID as a 9-digit number
                tid = str(data.get('team_id') or data.get('teamId') or data.get('submission_id') or data.get('id') or '').strip()
                if not tid or tid.startswith('sub_') or len(tid) != 9 or not tid.isdigit():
                    tid = f"25{random.randint(1000000, 9999999)}"
                data['id'] = tid
                data['submission_id'] = tid
                data['team_id'] = tid
                data['teamId'] = tid
                data['form_id'] = form_id
                if 'status' not in data:
                    data['status'] = 'pending'
                if 'attendance' not in data:
                    data['attendance'] = False
                if 'payment_status' not in data:
                    data['payment_status'] = 'verified' if (data.get('fee_payment', {}).get('amount') == 0) else 'pending'
                if 'createdAt' not in data:
                    data['createdAt'] = data.get('submitted_at', time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()))

                if supabase_client.is_db_configured():
                    supabase_client.upsert_submission(data)
                
                # Upsert locally (prevent duplicate entries when /api/register follows /api/submissions)
                all_subs = load_json_file(SUBMISSIONS_FILE, [])
                existing_idx = next((i for i, s in enumerate(all_subs) if str(s.get('id')) == tid), None)
                if existing_idx is not None:
                    all_subs[existing_idx] = data
                else:
                    all_subs.insert(0, data)
                save_json_file(SUBMISSIONS_FILE, all_subs)

                # Save to legacy registrations.json
                reg_file_path = os.path.join(DIRECTORY, 'data', 'registrations.json')
                registrations = load_json_file(reg_file_path, [])
                reg_idx = next((i for i, s in enumerate(registrations) if str(s.get('id')) == tid), None)
                if reg_idx is not None:
                    registrations[reg_idx] = data
                else:
                    registrations.insert(0, data)
                save_json_file(reg_file_path, registrations)

                # Update registry submission count when inserting fresh row
                if existing_idx is None:
                    reg = get_forms_registry()
                    for r in reg:
                        if r.get('id') == form_id:
                            r['submissionCount'] = r.get('submissionCount', 0) + 1
                            break
                    save_json_file(REGISTRY_FILE, reg)

                # Sync registration into Member Portal (team + initial project submission)
                portal_sync = {'ok': False}
                if not data.get('isPreview'):
                    try:
                        session = auth_service.get_session_from_request(self)
                        session_member_id = str(session['id']) if session else None
                        portal_sync = portal_service.sync_registration_to_portal(data, session_member_id=session_member_id)
                    except Exception as sync_err:
                        print(f"[Server] Portal registration sync notice: {sync_err}")

                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                response = {
                    'success': True,
                    'ok': True,
                    'message': 'Submission recorded successfully',
                    'submission_id': data.get('id'),
                    'team_id': data.get('team_id') or data.get('id'),
                    'id': data.get('id'),
                    'project_submission_open': bool(portal_sync.get('ok')) or not data.get('isPreview'),
                    'project_submission_url': '/dashboard/submissions'
                }
                self.wfile.write(json.dumps(response).encode('utf-8'))
                print(f"[Server] Submission recorded for Form: {form_id} (ID: {data.get('id')})")
            except Exception as e:
                self.send_response(500)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                response = {'success': False, 'error': str(e)}
                self.wfile.write(json.dumps(response).encode('utf-8'))
                print('[Server] Error recording submission:', str(e))
        elif self.path in ('/api/submissions/update-status', '/api/teams/update-status'):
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
                    self.send_header('Access-Control-Allow-Origin', '*')
                    self.end_headers()
                    self.wfile.write(json.dumps({'success': True, 'id': target_id}).encode('utf-8'))
                    print(f"[Server] Updated submission status for {target_id}")
                else:
                    self.send_response(404)
                    self.send_header('Content-Type', 'application/json')
                    self.send_header('Access-Control-Allow-Origin', '*')
                    self.end_headers()
                    self.wfile.write(json.dumps({'success': False, 'error': 'Submission not found'}).encode('utf-8'))
            except Exception as e:
                self.send_response(500)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                self.wfile.write(json.dumps({'success': False, 'error': str(e)}).encode('utf-8'))
        elif self.path in ('/api/submissions/checkin', '/api/teams/checkin'):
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
                    self.send_header('Access-Control-Allow-Origin', '*')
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
                    self.send_header('Access-Control-Allow-Origin', '*')
                    self.end_headers()
                    self.wfile.write(json.dumps({'ok': False, 'success': False, 'error': f'Team ID {target_id} not found in registration database'}).encode('utf-8'))
            except Exception as e:
                self.send_response(500)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                self.wfile.write(json.dumps({'ok': False, 'success': False, 'error': str(e)}).encode('utf-8'))
        elif self.path in ('/api/submissions/delete', '/api/teams/delete'):
            try:
                content_length = int(self.headers.get('Content-Length', 0))
                post_body = self.rfile.read(content_length)
                req = json.loads(post_body.decode('utf-8'))

                # Administrative Security Check: Require Passphrase
                if req.get('password') != 'Nexcell@2026':
                    self.send_response(403)
                    self.send_header('Content-Type', 'application/json')
                    self.send_header('Access-Control-Allow-Origin', '*')
                    self.end_headers()
                    self.wfile.write(json.dumps({'success': False, 'error': 'Invalid administrator passphrase. Deletion unauthorized.'}).encode('utf-8'))
                    return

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
                    self.send_header('Access-Control-Allow-Origin', '*')
                    self.end_headers()
                    self.wfile.write(json.dumps({'success': True, 'id': target_id}).encode('utf-8'))
                    print(f"[Server] Deleted submission {target_id} with admin passphrase authorization")
                else:
                    self.send_response(404)
                    self.send_header('Content-Type', 'application/json')
                    self.send_header('Access-Control-Allow-Origin', '*')
                    self.end_headers()
                    self.wfile.write(json.dumps({'success': False, 'error': 'Submission not found'}).encode('utf-8'))
            except Exception as e:
                self.send_response(500)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                self.wfile.write(json.dumps({'success': False, 'error': str(e)}).encode('utf-8'))
        else:
            self.send_response(404)
            self.end_headers()

    def do_OPTIONS(self):
        self.send_response(200)
        origin = self.headers.get('Origin')
        if origin:
            self.send_header('Access-Control-Allow-Origin', origin)
            self.send_header('Access-Control-Allow-Credentials', 'true')
        else:
            self.send_header('Access-Control-Allow-Origin', '*')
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
    try:
        auth_service.run_migration()
        portal_service.run_portal_migration()
    except Exception as e:
        print(f"[NexCell Server] Note: portal migration: {e}")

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
