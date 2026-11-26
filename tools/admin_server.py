#!/usr/bin/env python3
"""Local-only importer and library editor for CINELIST."""
import argparse
import csv
from hashlib import sha256
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import secrets
import threading

from import_csfd import (
    DEFAULT_WATCH_STATUS, WATCH_STATUSES, ImportFailure, atomic_json, import_error_details, library_write_lock,
    load_db, now_utc, parse_text_lines, run_import, scan_csv, scan_text, unique_csfd_links, validate_import_statuses,
)

ROOT = Path(__file__).resolve().parents[1]
TOOL = Path(__file__).resolve().parent
MEDIA_TYPES = ('movie', 'series')
LIBRARY_ERRORS = {
    'invalidInput': 400,
    'invalidImport': 400,
    'noUrls': 400,
    'entryMissing': 404,
    'libraryBusy': 409,
    'libraryConflict': 409,
    'privateFormat': 422,
    'privatePath': 422,
}


def check_import_input(mode, contents):
    if mode not in ('txt', 'csv') or not isinstance(contents, str) or len(contents) > 1_500_000:
        raise ImportFailure('invalidImport', 'Neplatný vstup pro import.')


def validate_text_import(contents):
    check_import_input('txt', contents)
    valid = 0
    issues = []
    for line, _, reason in parse_text_lines(contents):
        if reason is None:
            valid += 1
        else:
            issues.append({'line': line, 'reason': reason})
    return {'valid': valid, 'total': valid + len(issues), 'issues': issues}


def parse_import_input(mode, contents):
    check_import_input(mode, contents)
    try:
        links, ignored = scan_csv(contents) if mode == 'csv' else scan_text(contents)
    except csv.Error as error:
        raise ImportFailure('invalidImport', 'CSV se nepodařilo přečíst.') from error
    if not links:
        raise ImportFailure('noUrls', 'Ve vstupu nebyly nalezeny žádné platné odkazy.')
    return links, ignored


def record_revision(record):
    return sha256(json.dumps(record, sort_keys=True).encode('ascii')).hexdigest()


def editor_record(record):
    genres = record.get('genres')
    status = record.get('status')
    media_type = record.get('type')
    year = record.get('year')
    return {
        'id': record['id'], 'title': record['title'], 'type': media_type if media_type in MEDIA_TYPES else None,
        'year': year if type(year) is int else None,
        'genres': [genre for genre in genres if isinstance(genre, str)] if isinstance(genres, list) else [],
        'status': status if status in WATCH_STATUSES else DEFAULT_WATCH_STATUS,
        'revision': record_revision(record),
    }


def record_reference(entry):
    record_id = entry.get('id') if isinstance(entry, dict) else None
    revision = entry.get('revision') if isinstance(entry, dict) else None
    if not isinstance(record_id, str) or not record_id or not isinstance(revision, str):
        raise ImportFailure('invalidInput', 'Neplatný identifikátor nebo revize titulu.')
    return record_id, revision


def validate_changes(changes):
    invalid = ImportFailure('invalidInput', 'Neplatná úprava titulu.')
    if not isinstance(changes, dict) or not changes or changes.keys() - {'title', 'genres', 'type', 'status'}:
        raise invalid
    if 'title' in changes:
        title = changes['title']
        if not isinstance(title, str) or not title.strip():
            raise invalid
        changes['title'] = title.strip()
    if 'genres' in changes:
        genres = changes['genres']
        if not isinstance(genres, list) or any(not isinstance(genre, str) or not genre.strip() for genre in genres):
            raise invalid
        changes['genres'] = list(dict.fromkeys(genre.strip() for genre in genres))
    if 'type' in changes and changes['type'] not in MEDIA_TYPES:
        raise invalid
    if 'status' in changes and changes['status'] not in WATCH_STATUSES:
        raise invalid
    return changes


def load_library(path):
    db = load_db(path)
    ids = set()
    for record in db['media']:
        if (
            not isinstance(record, dict) or not isinstance(record.get('id'), str) or not record['id']
            or not isinstance(record.get('title'), str) or record['id'] in ids
        ):
            raise ImportFailure('privateFormat', 'Knihovna obsahuje neplatný nebo duplicitní titul.')
        ids.add(record['id'])
    return db


class LocalAdmin(ThreadingHTTPServer):
    allow_reuse_address = True

    def __init__(self, addr, handler):
        super().__init__(addr, handler)
        self.token = secrets.token_urlsafe(32)
        self.lock = threading.Lock()
        self.job = {'status':'idle','events':[], 'progress':0, 'total':0,'summary':None}
        self.out = ROOT/'private/movies.json'
        self.report = ROOT/'private/last-import.json'

    def update(self, **fields):
        with self.lock:
            self.job.update(fields)

    def read_status(self):
        with self.lock:
            return json.loads(json.dumps(self.job, ensure_ascii=False))

    def add_event(self, event):
        with self.lock:
            entry = {key: event[key] for key in ('code', 'values', 'index', 'total')}
            self.job['events'] = (self.job['events'] + [entry])[-100:]
            if event.get('index') is not None:
                self.job['progress'] = max(0, event['index'] - (1 if event.get('stage') == 'loading' else 0))
            if event.get('total') is not None:
                self.job['total'] = event['total']

    def library_path(self):
        if not self.out.resolve().is_relative_to(ROOT / 'private'):
            raise ImportFailure('privatePath', 'Knihovna musí být uložená v private/.')
        return self.out

    def read_library(self):
        return {'items': [editor_record(record) for record in load_library(self.library_path())['media']]}

    def preview_import(self, payload):
        links, _ = parse_import_input(payload.get('mode'), payload.get('content'))
        records = {item['id']: item for item in load_library(self.library_path())['media']}
        items = []
        for record_id, url in unique_csfd_links(links).items():
            item = {'id': record_id, 'url': url}
            if record_id in records:
                record = records[record_id]
                status = record.get('status')
                item['existing'] = {
                    'title': record['title'],
                    'status': status if status in WATCH_STATUSES else None,
                    'automaticStatus': DEFAULT_WATCH_STATUS,
                }
            items.append(item)
        return {'items': items}

    def change_library(self, payload, *, delete=False):
        record_id, revision = record_reference(payload)
        changes = None if delete else validate_changes(payload.get('changes'))
        action = 'delete' if delete else 'update'
        records = self.apply_library_changes({record_id: revision}, action, changes)
        return {} if delete else {'item': editor_record(records[0])}

    def change_library_batch(self, payload):
        entries = payload.get('entries')
        if not isinstance(entries, list) or not entries:
            raise ImportFailure('invalidInput', 'Vyber alespoň jeden titul.')
        revisions = dict(record_reference(entry) for entry in entries)
        if len(revisions) != len(entries):
            raise ImportFailure('invalidInput', 'Výběr obsahuje duplicitní titul.')

        action = payload.get('action')
        value = payload.get('value')
        if action == 'status':
            changes = validate_changes({'status': value})
            records = self.apply_library_changes(revisions, 'update', changes)
        elif action == 'tag':
            if not isinstance(value, str) or not value.strip():
                raise ImportFailure('invalidInput', 'Zadej tag.')
            records = self.apply_library_changes(revisions, 'tag', value.strip())
        elif action == 'delete':
            self.apply_library_changes(revisions, 'delete')
            return {}
        else:
            raise ImportFailure('invalidInput', 'Neplatná hromadná akce.')
        return {'items': [editor_record(record) for record in records]}

    def apply_library_changes(self, revisions, action, value=None):
        with self.lock:
            if self.job['status'] == 'running':
                raise ImportFailure('libraryBusy', 'Právě probíhá import.')
            path = self.library_path()
            with library_write_lock(path):
                db = load_library(path)
                records = db['media']
                targets = [record for record in records if record['id'] in revisions]
                if len(targets) != len(revisions):
                    raise ImportFailure('entryMissing', 'Titul už v knihovně není.')
                if any(record_revision(record) != revisions[record['id']] for record in targets):
                    raise ImportFailure('libraryConflict', 'Titul byl mezitím změněn.')

                changed = False
                if action == 'delete':
                    db['media'] = [record for record in records if record['id'] not in revisions]
                    changed = True
                elif action == 'tag':
                    for record in targets:
                        genres = record.get('genres')
                        genres = genres if isinstance(genres, list) else []
                        if value not in genres:
                            record['genres'] = [*genres, value]
                            changed = True
                else:
                    for record in targets:
                        if any(record.get(field) != new_value for field, new_value in value.items()):
                            record.update(value)
                            changed = True

                if changed:
                    db['updatedAt'] = now_utc()
                    atomic_json(path, db)
                return targets

    def start_import(self, mode, contents, refresh, *, default_status=None, status_overrides=None,
                     existing_statuses=None):
        if not isinstance(refresh, bool):
            return False, 'invalidImport'
        try:
            links, ignored = parse_import_input(mode, contents)
            unique = unique_csfd_links(links)
            overrides = {} if status_overrides is None else status_overrides
            existing = {} if existing_statuses is None else existing_statuses
            validate_import_statuses(unique, default_status, overrides)
            validate_import_statuses(unique, None, existing)
        except ImportFailure as error:
            return False, error.code
        with self.lock:
            if self.job['status']=='running':
                return False, 'importBusy'
            self.job={'status':'running','events':[], 'progress':0, 'total':len(unique), 'summary':None}
        def worker():
            try:
                # No env/API values are sent from the browser or written to the public folder.
                import os
                summary=run_import(links, ignored, self.out, self.report, refresh=refresh,
                    tmdb_bearer=os.environ.get('TMDB_BEARER',''),tmdb_key=os.environ.get('TMDB_API_KEY',''),
                    omdb_key=os.environ.get('OMDB_API_KEY',''), on_event=self.add_event,
                    default_status=default_status, status_overrides=overrides, existing_statuses=existing)
                self.update(status='finished', summary=summary)
            except Exception as e:
                self.add_event({
                    'code': 'eventInterrupted', 'values': {'error': import_error_details(e)},
                    'index': None, 'total': None
                })
                self.update(status='error')
        threading.Thread(target=worker, daemon=True).start()
        return True, 'importStarted'


class Handler(BaseHTTPRequestHandler):
    server: LocalAdmin

    def allowed_host(self):
        return self.headers.get('Host') in (f'127.0.0.1:{self.server.server_port}',f'localhost:{self.server.server_port}')

    def authorized(self):
        return self.headers.get('X-CINELIST-LOCAL-KEY') == self.server.token

    def write(self, status, data, content_type):
        self.send_response(status)
        self.send_header('Content-Type',content_type)
        self.send_header('Cache-Control','no-store')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('X-Frame-Options','DENY')
        self.send_header('Referrer-Policy','no-referrer')
        self.send_header('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
        self.send_header('Content-Length',str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def json(self, status, data):
        self.write(status,json.dumps(data).encode('ascii'),'application/json; charset=utf-8')

    def library_response(self, action, *args, **kwargs):
        try:
            data = action(*args, **kwargs)
        except ImportFailure as error:
            self.json(LIBRARY_ERRORS[error.code], {'error': error.code})
        except (json.JSONDecodeError, UnicodeError):
            self.json(422, {'error': 'privateFormat'})
        except OSError:
            self.json(500, {'error': 'libraryFileError'})
        else:
            self.json(200, data)

    def check_host(self):
        if not self.allowed_host():
            self.json(403,{'error':'invalidHost'})
            return False
        return True

    def do_GET(self):
        if not self.check_host():return
        if self.path in ('/', '/index.html', '/library'):
            data=(TOOL/'admin.html').read_text(encoding='utf-8').replace('%%LOCAL_TOKEN%%',self.server.token)
            self.write(200,data.encode('utf-8'),'text/html; charset=utf-8')
        elif self.path in ('/admin.css', '/admin.mjs', '/admin-library.mjs', '/admin-messages.mjs', '/i18n.mjs', '/genres.mjs'):
            name = self.path[1:]
            directory = ROOT / 'docs' if name in ('i18n.mjs', 'genres.mjs') else TOOL
            media = 'text/css' if name.endswith('.css') else 'text/javascript'
            self.write(200, (directory / name).read_bytes(), f'{media}; charset=utf-8')
        elif self.path=='/api/status':
            if not self.authorized():return self.json(403,{'error':'unauthorized'})
            self.json(200,self.server.read_status())
        elif self.path == '/api/library':
            if not self.authorized():
                return self.json(403, {'error': 'unauthorized'})
            self.library_response(self.server.read_library)
        else:
            self.json(404,{'error':'notFound'})

    def do_POST(self):
        if not self.check_host():return
        expected=(f'http://127.0.0.1:{self.server.server_port}',f'http://localhost:{self.server.server_port}')
        if self.headers.get('Origin') not in expected or not self.authorized():
            return self.json(403,{'error':'unauthorized'})
        if self.path not in ('/api/import', '/api/import/preview', '/api/import/validate',
                             '/api/library/update', '/api/library/delete', '/api/library/batch'):
            return self.json(404, {'error': 'notFound'})
        if not self.headers.get('Content-Type','').startswith('application/json'):
            return self.json(415,{'error':'jsonRequired'})
        try:
            size=int(self.headers.get('Content-Length','0'))
            if size < 2 or size > 2_000_000:
                return self.json(413,{'error':'fileTooLarge'})
            payload=json.loads(self.rfile.read(size))
            if not isinstance(payload, dict):
                raise ValueError('Expected JSON object')
        except ValueError:
            return self.json(400, {'error': 'invalidInput'})
        if self.path == '/api/import':
            ok, code = self.server.start_import(
                payload.get('mode'), payload.get('content'), payload.get('refresh', False),
                default_status=payload.get('defaultStatus'), status_overrides=payload.get('statusOverrides'),
                existing_statuses=payload.get('existingStatuses'),
            )
            self.json(202 if ok else 400,{'message' if ok else 'error': code})
        elif self.path == '/api/import/preview':
            self.library_response(self.server.preview_import, payload)
        elif self.path == '/api/import/validate':
            self.library_response(validate_text_import, payload.get('content'))
        elif self.path == '/api/library/batch':
            self.library_response(self.server.change_library_batch, payload)
        else:
            self.library_response(self.server.change_library, payload, delete=self.path == '/api/library/delete')


def main():
    p=argparse.ArgumentParser(description='Soukromá lokální administrační stránka, pouze 127.0.0.1')
    p.add_argument('--port',type=int,default=8765)
    args=p.parse_args()
    with LocalAdmin(('127.0.0.1',args.port),Handler) as server:
        print(f'CINELIST lokální import: http://127.0.0.1:{server.server_port}/',flush=True)
        print('Přístup je povolen pouze z tohoto počítače. Ukončíš Ctrl+C.',flush=True)
        try: server.serve_forever()
        except KeyboardInterrupt: pass

if __name__=='__main__':main()
