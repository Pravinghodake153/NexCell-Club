import os
import sys
from urllib.parse import urlparse, parse_qs, urlencode

# Ensure project root is in sys.path
PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)

import db_migrator
from server import NexCellServerHandler

_migrated = False

def _ensure_migration():
    global _migrated
    if not _migrated:
        try:
            db_migrator.run_all_migrations()
        except Exception as e:
            print(f"[Vercel Init] Migration note: {e}")
        _migrated = True

class handler(NexCellServerHandler):
    def _normalize_path(self):
        _ensure_migration()
        parsed = urlparse(self.path)
        qs = parse_qs(parsed.query, keep_blank_values=True)
        if '__vercel_path' in qs:
            real_path = qs.pop('__vercel_path')[0]
            # Flatten single values in qs for urlencode
            clean_qs = {k: v if len(v) > 1 else v[0] for k, v in qs.items()}
            new_query = urlencode(clean_qs)
            self.path = real_path + ('?' + new_query if new_query else '')
        else:
            orig = (
                self.headers.get('x-forwarded-uri')
                or self.headers.get('x-matched-path')
                or self.headers.get('x-vercel-matched-path')
                or self.path
            )
            if orig and orig.startswith('/api') and not orig.startswith('/api/index'):
                if '?' in self.path and '?' not in orig:
                    orig += '?' + self.path.split('?', 1)[1]
                self.path = orig

    def do_GET(self):
        self._normalize_path()
        return super().do_GET()

    def do_HEAD(self):
        self._normalize_path()
        return super().do_HEAD()

    def do_POST(self):
        self._normalize_path()
        return super().do_POST()

    def do_OPTIONS(self):
        self._normalize_path()
        return super().do_OPTIONS()
