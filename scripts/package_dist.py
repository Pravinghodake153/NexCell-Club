#!/usr/bin/env python3
"""
package_dist.py — Safe, Secret-Free Distributable ZIP Builder for NEXCELL
=========================================================================
Excludes .env, .env.* (except .env.example), private JSON records, uploads/,
private_uploads/, __pycache__/, *.pyc, .DS_Store, .git/, .venv/, and DB backups.
"""

import fnmatch
import os
import sys
import zipfile

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_OUT = os.path.expanduser('~/Desktop/nexcell-safe-dist.zip')

EXCLUDED_DIRS = {
    '.git', '.venv', 'venv', 'node_modules', '__pycache__',
    'uploads', 'private_uploads', 'backups', '.pytest_cache',
}

EXCLUDED_EXACT_REL = {
    'data/registrations.json',
    'data/submissions.json',
    'data/form-config.json',
}

EXCLUDED_PATTERNS = (
    '*.pyc', '*.pyo', '.DS_Store', '*.dump', '*.bak', '*.sql.bak',
    '*.sqlite', '*.sqlite3', '*.db', '*.log',
)


def should_exclude(rel_path: str, is_dir: bool = False) -> bool:
    rel_norm = rel_path.replace(os.sep, '/')
    if rel_norm.startswith('./'):
        rel_norm = rel_norm[2:]
    parts = [p for p in rel_norm.split('/') if p]
    if any(p in EXCLUDED_DIRS for p in parts):
        return True
    name = parts[-1]
    if is_dir:
        return name in EXCLUDED_DIRS
    if rel_norm in EXCLUDED_EXACT_REL:
        return True
    if name == '.env' or (name.startswith('.env.') and name != '.env.example'):
        return True
    for pat in EXCLUDED_PATTERNS:
        if fnmatch.fnmatch(name, pat) or fnmatch.fnmatch(rel_norm, pat):
            return True
    return False


def build_zip(output_path: str = DEFAULT_OUT) -> str:
    os.makedirs(os.path.dirname(os.path.abspath(output_path)), exist_ok=True)
    added = 0
    with zipfile.ZipFile(output_path, 'w', compression=zipfile.ZIP_DEFLATED) as zf:
        for root, dirs, files in os.walk(BASE_DIR):
            rel_root = os.path.relpath(root, BASE_DIR)
            if rel_root == '.':
                rel_root = ''
            dirs[:] = [d for d in sorted(dirs) if not should_exclude(os.path.join(rel_root, d), is_dir=True)]
            for fname in sorted(files):
                rel_file = os.path.join(rel_root, fname) if rel_root else fname
                if should_exclude(rel_file, is_dir=False):
                    continue
                full_path = os.path.join(root, fname)
                arcname = os.path.join('nexcell-update', rel_file)
                zf.write(full_path, arcname)
                added += 1
    print(f"[Package] Created {output_path} ({added} files, secrets & private data excluded)")
    return output_path


if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_OUT
    build_zip(out)
