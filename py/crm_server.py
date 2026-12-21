"""
CRM Copilot - Local Server

Serves the HTML CRM locally and provides:
- File system sync (JSON database)
- Clipboard monitoring integration
- API endpoints for the HTML frontend
- Obsidian vault sync
"""

import json
import os
import re
import sys
import hmac
import ssl
import shutil
import time
import webbrowser
import threading
import hashlib
import secrets
from pathlib import Path

# Fix encoding on Windows
if sys.platform == 'win32':
    os.environ['PYTHONIOENCODING'] = 'utf-8'
    try:
        sys.stdout.reconfigure(encoding='utf-8', errors='replace')
        sys.stderr.reconfigure(encoding='utf-8', errors='replace')
    except Exception:
        pass
from datetime import datetime, timedelta, timezone
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
import urllib.parse

# Pattern & integrity engine (VIN checksum, customer-name canonicalisation,
# case-type vocabulary). Kept in its own module so both the server and the
# offline tools share one set of rules. See server/pattern_engine.py.
try:
    from pattern_engine import (
        canonicalCustomerName, canonicalCaseType, isValidVin, isContainer,
        classifyReference,
    )
    _PATTERN_ENGINE = True
except Exception:  # pragma: no cover - engine missing -> degrade, never crash
    _PATTERN_ENGINE = False

# Authorization matrix (roles, permissions, route mapping). Shared with tests.
try:
    import access_control as AC
except Exception:  # pragma: no cover - fail closed below
    AC = None

# Shared Bayesian learning model: pure normalise/merge rules.
try:
    from learning import (
        normalise_model as _normalise_bayes_model,
        merge_models as _merge_bayes_models,
        HISTORY_LIMIT as _BAYES_HISTORY_LIMIT,
    )
    _LEARNING_ENGINE = True
except Exception:  # pragma: no cover
    _LEARNING_ENGINE = False

# Storage responsibility policy (3 business free days). Pure module.
try:
    from storage_policy import (
        analyze as analyze_storage,
        free_until as storage_free_until,
        DEFAULT_FREE_BUSINESS_DAYS, DEFAULT_DAILY_RATE,
    )
    _STORAGE_POLICY = True
except Exception:  # pragma: no cover
    _STORAGE_POLICY = False

# Job / notebook rules. Pure validation + ordering module, no side effects.
try:
    import jobs as job_rules
    _JOBS = True
except Exception:  # pragma: no cover - module missing -> endpoint degrades
    job_rules = None
    _JOBS = False

# Customer policies / procedures. Pure text module, editable at runtime.
try:
    from policies import (
        DEFAULT_POLICIES, clean_sections as clean_policies,
    )
    _POLICIES = True
except Exception:  # pragma: no cover
    DEFAULT_POLICIES = []
    _POLICIES = False

# Contextual policy / rate reminders. Pure rules module; the reminders are
# matched against a case at creation so a negotiated rate is not forgotten.
try:
    import policy_rules as PR
    _POLICY_RULES = True
except Exception:  # pragma: no cover
    PR = None
    _POLICY_RULES = False

# Title-code reference (exportable / non-exportable), generated from the the company PDFs.
try:
    import title_codes as TC
    _TITLE_CODES = True
except Exception:  # pragma: no cover
    TC = None
    _TITLE_CODES = False

# ============================================================
# CONFIGURATION
# ============================================================

BASE_DIR = Path(__file__).parent.parent

# CRM_DATA_DIR lets the test suite (and a second instance) run against an
# isolated data folder. Relative paths are resolved from the project root.
_data_override = (os.environ.get('CRM_DATA_DIR') or '').strip()
DATA_DIR = Path(_data_override).expanduser() if _data_override else (BASE_DIR / "data")
if not DATA_DIR.is_absolute():
    DATA_DIR = (BASE_DIR / DATA_DIR).resolve()
HTML_DIR = BASE_DIR / "web"
VAULT_DIR = BASE_DIR / "obsidian" / "vault"

# Ensure directories exist
DATA_DIR.mkdir(parents=True, exist_ok=True)
HTML_DIR.mkdir(exist_ok=True)
VAULT_DIR.mkdir(parents=True, exist_ok=True)

# Origins allowed to read API responses (CORS). 'null' allows file:// pages.
ALLOWED_ORIGINS = (
    'http://localhost:8080',
    'http://127.0.0.1:8080',
    'null',
)

# Largest accepted API body. /api/data/save_all can legitimately be several MB;
# anything above this is rejected before it is read into memory.
MAX_BODY_BYTES = 32 * 1024 * 1024

# Session policy. Absolute lifetime is a hard stop; idle timeout logs out a
# browser left open on a shared desk.
SESSION_TTL_HOURS = 12
SESSION_IDLE_MINUTES = 120
SESSION_TOUCH_SECONDS = 60

# PIN hashing. New/updated credentials use PBKDF2; legacy SHA-256 hashes are
# upgraded transparently on the next successful login.
PIN_KDF = 'pbkdf2_sha256'
PIN_ITERATIONS = 20000  # browser demo
PIN_MIN_LENGTH = 4

# Audit chain genesis. The chain runs oldest -> newest in time even though the
# file stores newest-first for fast display.
AUDIT_GENESIS = '0' * 64


# ============================================================
# DATA MANAGER
# ============================================================

def _has_vehicles(customer_record):
    """True when a customer record holds at least one vehicle."""
    try:
        return bool((customer_record or {}).get('vehicles'))
    except Exception:
        return False


# ------------------------------------------------------------
# Customer deals / agreements
# ------------------------------------------------------------
# A deal is one confirmed or proposed email agreement. `reference` is always
# the exact email subject because that is how the team finds the source mail.
# `customerKeys` and `appliesTo` let a deal surface for a customer name or a
# region (Georgia / Azerbaijan / Armenia) without guessing from free text.

def _deal_text(deal):
    parts = [
        deal.get('reference') or '',
        deal.get('customer') or '',
        deal.get('region') or '',
        deal.get('scope') or '',
        deal.get('status') or '',
        deal.get('notes') or '',
    ]
    for key in ('customerKeys', 'appliesTo'):
        value = deal.get(key)
        if isinstance(value, str):
            parts.append(value)
        elif isinstance(value, (list, tuple)):
            parts.extend(str(x) for x in value if x)
    items = deal.get('items')
    if isinstance(items, (list, tuple)):
        for item in items:
            if isinstance(item, dict):
                parts.append(str(item.get('label') or ''))
                parts.append(str(item.get('note') or ''))
    return ' '.join(parts).lower()


def _deal_matches(deal, needle):
    needle = (needle or '').strip().lower()
    if not needle:
        return True
    return needle in _deal_text(deal)


def _clean_tag_list(value, limit=24, max_len=40):
    """Normalise one tag list without destroying its display casing.

    Case and job tags are user-visible chips ("VIP", "Receiver Name", "At-Risk")
    and the UI matches them exactly, so the first spelling wins. Whitespace is
    collapsed, blanks and non-strings are dropped, duplicates are removed
    case-insensitively and the list is capped. This is intentionally not
    lowercasing: that is right for the notebook's free-form search tags, but
    wrong for the CRM's fixed chip vocabulary.
    """
    if isinstance(value, str):
        raw = value.split(',')
    elif isinstance(value, (list, tuple, set)):
        raw = list(value)
    else:
        return []
    out = []
    seen = set()
    for item in raw:
        if not isinstance(item, str):
            continue
        tag = ' '.join(item.split())
        if not tag or len(tag) > max_len:
            continue
        key = tag.casefold()
        if key in seen:
            continue
        seen.add(key)
        out.append(tag)
        if len(out) >= limit:
            break
    return out


# --------------------------------------------------------------- case state
# Canonical lifecycle. `status` (Open/Closed) is kept for every existing
# reader, but `state` is what drives clocks and the exception queue.
CASE_STATES = {
    'new', 'in_progress', 'waiting_customer', 'waiting_internal',
    'waiting_carrier', 'resolved', 'closed',
}
CASE_PAUSING_STATES = {'waiting_customer', 'waiting_carrier', 'resolved', 'closed'}


def _case_iso_ms(value):
    """Parse an ISO-ish timestamp to epoch milliseconds (local for naive)."""
    if value in (None, ''):
        return None
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return float(value)
    try:
        text = str(value).strip()
        if text.endswith('Z'):
            text = text[:-1] + '+00:00'
        dt = datetime.fromisoformat(text)
        if dt.tzinfo is None:
            dt = dt.astimezone()
        return dt.timestamp() * 1000.0
    except Exception:
        return None


def _case_ms_iso(ms):
    try:
        return datetime.fromtimestamp(float(ms) / 1000.0, tz=timezone.utc).isoformat().replace('+00:00', 'Z')
    except Exception:
        return None


def _case_state_of(c):
    state = str(c.get('state') or '').strip().lower()
    if state in CASE_STATES:
        return state
    if str(c.get('status') or '').strip().lower() == 'closed':
        return 'closed'
    tags = [str(t).strip().lower() for t in (c.get('tags') or []) if isinstance(t, str)]
    if 'waiting customer' in tags:
        return 'waiting_customer'
    if 'blocked' in tags:
        return 'waiting_internal'
    if c.get('resolvedAt'):
        return 'resolved'
    try:
        if int(c.get('stepIndex') or 0) > 0:
            return 'in_progress'
    except Exception:
        pass
    if c.get('firstResponseAt'):
        return 'in_progress'
    for row in (c.get('thread') or []):
        if isinstance(row, dict) and row.get('dir') == 'out':
            return 'in_progress'
    return 'new'


def _clean_case_thread(value, cap=200):
    rows = []
    if not isinstance(value, (list, tuple)):
        return rows
    for row in value:
        if not isinstance(row, dict):
            continue
        direction = str(row.get('dir') or '').strip().lower()
        if direction not in ('in', 'out', 'note'):
            continue
        text = str(row.get('text') or '').strip()
        if not text:
            continue
        at = _case_iso_ms(row.get('at'))
        if at is None:
            continue
        rows.append({
            'id': str(row.get('id') or ('TH-%d' % int(at)))[:40],
            'dir': direction,
            'text': text[:2000],
            'at': _case_ms_iso(at),
            'by': str(row.get('by') or 'unknown')[:60],
            'channel': str(row.get('channel') or ('note' if direction == 'note' else 'whatsapp'))[:30],
        })
    return rows[-cap:]


def _derive_case_response(c, thread):
    inbound = [_case_iso_ms(t.get('at')) for t in thread if t.get('dir') == 'in']
    inbound = [x for x in inbound if x is not None]
    start = min(inbound) if inbound else _case_iso_ms(c.get('createdAt'))
    outs = [_case_iso_ms(t.get('at')) for t in thread if t.get('dir') == 'out']
    outs = [x for x in outs if x is not None and (start is None or x >= start)]
    return (min(inbound) if inbound else None), (min(outs) if outs else None)


def _clean_deal(raw, existing=None):
    """Validate/normalise one deal. Returns (deal, error)."""
    if not isinstance(raw, dict):
        return None, 'deal must be an object'
    reference = str(raw.get('reference') or '').strip()
    if not reference:
        return None, 'reference (email subject) is required'
    customer = str(raw.get('customer') or '').strip()
    if not customer:
        return None, 'customer is required'

    items = []
    for item in raw.get('items') or []:
        if isinstance(item, str):
            label, amount, note = item, None, ''
        elif isinstance(item, dict):
            label = str(item.get('label') or item.get('name') or '').strip()
            amount = item.get('amount')
            note = str(item.get('note') or '').strip()
        else:
            continue
        if not label:
            continue
        if amount is not None:
            try:
                amount = round(float(amount), 2)
            except (TypeError, ValueError):
                amount = None
        items.append({'label': label[:160], 'amount': amount, 'note': note[:240]})
    if not items:
        return None, 'at least one deal item is required'

    def _clean_list(value, limit=20):
        out = []
        if isinstance(value, str):
            value = [value]
        elif not isinstance(value, (list, tuple)):
            value = []
        for entry in value:
            text = str(entry or '').strip()[:80]
            if text and text.lower() not in [x.lower() for x in out]:
                out.append(text)
        return out[:limit]

    deal = dict(existing or {})
    scope = str(raw.get('scope') or deal.get('scope') or '').strip().lower()
    if scope not in ('', 'customer', 'region', 'all'):
        return None, 'scope must be customer, region or all'
    deal.update({
        'id': str(raw.get('id') or deal.get('id') or '').strip()
              or 'DEAL-%d%s' % (int(datetime.now().timestamp() * 1000),
                                secrets.token_hex(2).upper()),
        'reference': reference[:300],
        'customer': customer[:160],
        'scope': scope,
        'customerKeys': _clean_list(raw.get('customerKeys')),
        'appliesTo': _clean_list(raw.get('appliesTo')),
        'region': str(raw.get('region') or '').strip()[:80],
        'effectiveDate': str(raw.get('effectiveDate') or '').strip()[:20] or None,
        'status': str(raw.get('status') or 'Active').strip()[:40],
        'currency': str(raw.get('currency') or 'USD').strip()[:8],
        'items': items,
        'notes': str(raw.get('notes') or '').strip()[:1200],
        'confirmedBy': str(raw.get('confirmedBy') or '').strip()[:120],
        'source': str(raw.get('source') or 'email').strip()[:40],
        'vin': str(raw.get('vin') or '').strip()[:40],
        'createdAt': deal.get('createdAt')
                     or datetime.now(timezone.utc).isoformat().replace('+00:00', 'Z'),
        'updatedAt': datetime.now(timezone.utc).isoformat().replace('+00:00', 'Z'),
    })
    return deal, None


class DataManager:
    """Manages CRM data persistence - ALL data saved as JSON files on disk."""

    DATA_LOCK = threading.RLock()

    # Append-only audit trail depth. This is HISTORY, not business data:
    # customers/cases/notes have no cap at all. Raising this keeps a deeper
    # "who did what" log; it costs disk space only (~150 bytes / entry).
    AUDIT_LIMIT = 20000

    # Full-snapshot backups. One snapshot contains every durable key plus a
    # manifest of per-key type, count and SHA-256. Snapshots live outside
    # data/ by default, so losing the data folder does not also lose the
    # backup. CRM_BACKUP_DIR can point at an external drive or UNC share.
    BACKUP_VERSION = 2
    BACKUP_KEEP = 30
    BACKUP_MAX_AGE_HOURS = 26
    BACKUP_INTERVAL_HOURS = 24.0
    BACKUP_SKIP = ('case_playbooks', 'last_backup')

    def __init__(self):
        self._backup_lock = threading.Lock()
        self.queries_file = DATA_DIR / "queries.json"
        self.templates_file = DATA_DIR / "templates.json"
        self.customers_file = DATA_DIR / "customers.json"
        self.rates_file = DATA_DIR / "rates.json"
        self.settings_file = DATA_DIR / "settings.json"
        self.users_file = DATA_DIR / "users.json"
        self.sessions_file = DATA_DIR / "sessions.json"
        # New data files
        self.complaints_file = DATA_DIR / "complaints.json"
        self.subtasks_file = DATA_DIR / "subtasks.json"
        self.team_file = DATA_DIR / "team_members.json"
        self.email_templates_file = DATA_DIR / "email_templates.json"
        self.recurring_file = DATA_DIR / "recurring_tasks.json"
        self.tasks_file = DATA_DIR / "tasks.json"
        self.meetings_file = DATA_DIR / "meetings.json"
        self.error_log_file = DATA_DIR / "error_log.json"
        self.compliance_file = DATA_DIR / "compliance_log.json"
        self.satisfaction_file = DATA_DIR / "satisfaction.json"
        self.audit_file = DATA_DIR / "audit_log.json"
        self.parse_history_file = DATA_DIR / "parse_history.json"
        self.bayesian_file = DATA_DIR / "bayesian.json"
        self.sla_file = DATA_DIR / "sla_settings.json"
        self.streak_file = DATA_DIR / "streak.json"
        self.last_backup_file = DATA_DIR / "last_backup.json"
        self.damage_claims_file = DATA_DIR / "damage_claims.json"
        self.pending_replies_file = DATA_DIR / "pending_replies.json"
        self.containers_file = DATA_DIR / "containers.json"
        self.case_playbooks_file = DATA_DIR / "case_playbooks.json"
        self.whatsapp_groups_file = DATA_DIR / "whatsapp_groups.json"
        # Jobs / notebook. Deliberately NOT in FILE_MAP: the browser saves its
        # data blob there, and a stale tab must never be able to overwrite the
        # job board. Jobs only change through the dedicated /api/jobs routes.
        self.jobs_file = DATA_DIR / "jobs.json"
        # Server-owned reminder rules. Not in FILE_MAP: the browser reads them
        # through /api/policy-rules and never writes the file directly.
        self.policy_rules_file = DATA_DIR / "policy_rules.json"

    def _load(self, filepath: Path, default=None):
        if default is None:
            default = []
        if filepath.exists():
            try:
                with open(filepath, 'r', encoding='utf-8') as f:
                    return json.load(f)
            except:
                return default
        return default

    @staticmethod
    def _backup_dir():
        return DATA_DIR / "backups"

    @classmethod
    def _rel_key(cls, filepath: Path):
        """Stable, filesystem-safe key for a data file, e.g. 'customers.json'
        or 'backups__Foo.txt'."""
        try:
            return str(filepath.relative_to(DATA_DIR)).replace(os.sep, '__')
        except ValueError:
            return filepath.name

    def _backup_file(self, filepath: Path):
        """Copy the current file into data/backups before it gets overwritten.
        Keeps the last 10 versions per file. Some churn-heavy or computable
        files are skipped on purpose."""
        name = filepath.name
        if (name in ('sessions.json', 'last_backup.json', 'case_playbooks.json') or
                (name.startswith('backup_') and name.endswith('.json'))):
            return None
        if not filepath.exists():
            return None
        rel = self._rel_key(filepath)
        stamp = datetime.now().strftime('%Y%m%d_%H%M%S_%f')[:-3]
        bdir = self._backup_dir()
        bdir.mkdir(parents=True, exist_ok=True)
        dest = bdir / f"{rel}.{stamp}.bak.json"
        try:
            shutil.copy2(filepath, dest)
        except Exception:
            return None
        keep = sorted(bdir.glob(rel + '.*.bak.json'), reverse=True)
        for old in keep[10:]:
            try:
                old.unlink(missing_ok=True)
            except Exception:
                pass
        return str(dest)

    def _atomic_write(self, filepath: Path, data):
        """Write to a temp file in the same folder, fsync, then atomically
        rename over the target. A crash mid-write never leaves a half-written
        JSON file behind. The temp name is unique per call so concurrent
        writers can never clobber each other's temp file."""
        filepath.parent.mkdir(parents=True, exist_ok=True)
        tmp = filepath.with_name(filepath.name + '.' + str(os.getpid()) + '.' + str(time.time()) + '.tmp')
        with open(tmp, 'w', encoding='utf-8') as f:
            json.dump(data, f, indent=2, ensure_ascii=False)
            f.flush()
            try:
                os.fsync(f.fileno())
            except Exception:
                pass
        os.replace(tmp, filepath)

    def _save(self, filepath: Path, data):
        filepath.parent.mkdir(parents=True, exist_ok=True)
        self._backup_file(filepath)
        self._atomic_write(filepath, data)

    def _load_dict(self, filepath: Path, default=None):
        if default is None:
            default = {}
        return self._load(filepath, default)

    FILE_MAP = {
        'customers': 'customers.json',
        'templates': 'templates.json',
        'queries': 'queries.json',
        'rates': 'rates.json',
        'settings': 'settings.json',
        'complaints': 'complaints.json',
        'subtasks': 'subtasks.json',
        'team_members': 'team_members.json',
        'email_templates': 'email_templates.json',
        'recurring_tasks': 'recurring_tasks.json',
        'tasks': 'tasks.json',
        'meetings': 'meetings.json',
        'error_log': 'error_log.json',
        'compliance_log': 'compliance_log.json',
        'satisfaction': 'satisfaction.json',
        'audit_log': 'audit_log.json',
        'parse_history': 'parse_history.json',
        'bayesian': 'bayesian.json',
        'sla_settings': 'sla_settings.json',
        'streak': 'streak.json',
        'last_backup': 'last_backup.json',
        'damage_claims': 'damage_claims.json',
        'pending_replies': 'pending_replies.json',
        'deals': 'deals.json',
        'policies': 'policies.json',
        'containers': 'containers.json',
        'case_playbooks': 'case_playbooks.json',
        'whatsapp_groups': 'whatsapp_groups.json',
    }
    DEFAULTS = {
        'team_members': ["Agent One", "Agent Two"],
    }
    # 'users.json' + 'sessions.json' are managed internally, not via get_data.

    def _file_for(self, name):
        fname = self.FILE_MAP.get(name)
        return DATA_DIR / fname if fname else None

    def _data_default(self, name):
        d = self.DEFAULTS.get(name)
        return d if d is not None else ({} if name in ('customers', 'rates', 'settings', 'subtasks', 'bayesian', 'sla_settings', 'streak', 'last_backup', 'case_playbooks', 'whatsapp_groups') else [])

    # Generic get/save for any data file
    def get_data(self, name):
        filepath = self._file_for(name)
        if filepath is None:
            return None
        default = self._data_default(name)
        if name == 'case_playbooks':
            return self.compute_playbooks()
        if isinstance(default, dict):
            return self._load_dict(filepath, default)
        return self._load(filepath, default)

    def save_data(self, name, data):
        filepath = self._file_for(name)
        if filepath is None:
            return False
        if name == 'customers':
            data, notes = self._normalize_customers(data)
            for n in notes[:5]:
                self._record_audit('Integrity', 'auto-fix: ' + n, 'pattern_engine')
        elif name == 'sla_settings':
            data = self._clean_sla_settings(data)
        elif name == 'audit_log':
            data = self._chain_audit(data if isinstance(data, list) else [])
        self._save(filepath, data)
        return True

    @staticmethod
    def _clean_business_hours(raw):
        """Validate the shared working calendar. Returns None when unusable so
        the caller keeps the previously stored value instead of widening or
        silently shrinking every promise in the system."""
        if not isinstance(raw, dict):
            return None
        out = {'start': 0, 'end': 24, 'days': [0, 1, 2, 3, 4, 5, 6], 'holidays': []}
        touched = False
        if isinstance(raw.get('start'), (int, float)) and not isinstance(raw.get('start'), bool):
            out['start'] = max(0, min(24, int(round(raw['start']))))
            touched = True
        if isinstance(raw.get('end'), (int, float)) and not isinstance(raw.get('end'), bool):
            out['end'] = max(0, min(24, int(round(raw['end']))))
            touched = True
        if isinstance(raw.get('days'), list):
            seen = set()
            for d in raw['days']:
                try:
                    n = int(round(float(d)))
                except (TypeError, ValueError):
                    continue
                if 0 <= n <= 6:
                    seen.add(n)
            out['days'] = sorted(seen) if seen else []
            touched = True
        if isinstance(raw.get('holidays'), list):
            hset = set()
            for h in raw['holidays']:
                t = str(h or '').strip()
                if re.match(r'^\d{4}-\d{2}-\d{2}$', t):
                    hset.add(t)
            out['holidays'] = sorted(hset)
            touched = True
        if not touched:
            return None
        if out['end'] <= out['start']:
            out['end'] = 24
        if not out['days']:
            out['days'] = [0, 1, 2, 3, 4, 5, 6]
        return out

    def _clean_sla_settings(self, data):
        """Keep SLA hours numeric and the calendar structured.

        Missing `businessHours` is preserved from disk; an invalid calendar is
        rejected (kept as-is) rather than reset to 24/7.
        """
        if not isinstance(data, dict):
            return data
        out = {}
        for k, v in data.items():
            if k == 'businessHours':
                continue
            if isinstance(v, bool):
                continue
            if isinstance(v, (int, float)):
                out[k] = max(1, min(24 * 7, int(round(v))))
            elif isinstance(v, str) and re.match(r'^\d+$', v.strip()):
                out[k] = max(1, min(24 * 7, int(v.strip())))
        previous = self._load(self.sla_file, {})
        # A malformed client that sends only a calendar must not erase the
        # per-type hours. A partial calendar is likewise rejected, not widened.
        if not out and isinstance(previous, dict):
            for k, v in previous.items():
                if k != 'businessHours' and isinstance(v, (int, float)) and not isinstance(v, bool):
                    out[k] = max(1, min(24 * 7, int(round(v))))
        bh = self._clean_business_hours(data.get('businessHours'))
        if bh is None and isinstance(previous, dict):
            bh = self._clean_business_hours(previous.get('businessHours'))
        if bh is not None:
            out['businessHours'] = bh
        return out

    def _normalize_case_state(self, c, notes=None):
        """Enforce one truthful case lifecycle on every save.

        Rules:
          * `state` is canonical; `status` is derived (Closed only for closed).
          * A closed case must carry closedAt/closedBy/closeReason and no wake.
          * `wakeAt` is the single wake-up date; followUpDate is a mirror for
            legacy readers (only filled when missing, never rewritten, so a
            local-time legacy value cannot drift).
          * External waits (customer/carrier) and resolved cases carry pausedAt;
            internal waits do not, because the promise clock still runs.
          * The thread is the message log, capped, and first-response is derived
            from the first outbound row after the first inbound row.
        """
        notes = notes if notes is not None else []
        cid = c.get('id', '?')
        state = _case_state_of(c)

        if state == 'closed':
            c['status'] = 'Closed'
            if not c.get('closedAt'):
                c['closedAt'] = _case_ms_iso(_case_iso_ms(c.get('updatedAt')) or _case_iso_ms(c.get('createdAt')))
                notes.append('closedAt filled on %s' % cid)
            if not str(c.get('closedBy') or '').strip():
                c['closedBy'] = str(c.get('updatedBy') or 'unknown')
            if not str(c.get('closeReason') or '').strip():
                c['closeReason'] = 'Resolved'
            c['pausedAt'] = None
        else:
            c['status'] = 'Open'
            c['closedAt'] = None
            c['closedBy'] = None
            if state != 'resolved':
                c['closeReason'] = ''

        c['state'] = state
        if not c.get('stateChangedAt'):
            c['stateChangedAt'] = c.get('updatedAt') or c.get('createdAt')

        if state == 'resolved':
            if not c.get('resolvedAt'):
                c['resolvedAt'] = _case_ms_iso(_case_iso_ms(c.get('updatedAt')) or _case_iso_ms(c.get('createdAt')))
        elif state != 'closed':
            c['resolvedAt'] = None

        wake_ms = _case_iso_ms(c.get('wakeAt'))
        legacy_ms = _case_iso_ms(c.get('followUpDate'))
        if wake_ms is None and legacy_ms is not None:
            c['wakeAt'] = _case_ms_iso(legacy_ms)
            notes.append('wakeAt mirrored from followUpDate on %s' % cid)
        elif wake_ms is not None:
            c['wakeAt'] = _case_ms_iso(wake_ms)
        if not c.get('followUpDate') and c.get('wakeAt'):
            c['followUpDate'] = str(c['wakeAt'])[:16]
        if state == 'closed':
            c['wakeAt'] = None
            c['followUpDate'] = ''
            c['wakeReason'] = 'closed'

        # The promise clock starts at slaStartAt when present (legacy cutover
        # baseline), otherwise at createdAt. Normalise it but never invent it:
        # only the migration decides where a pre-model record's clock starts.
        if c.get('slaStartAt'):
            start_ms = _case_iso_ms(c.get('slaStartAt'))
            if start_ms is None:
                c['slaStartAt'] = c.get('createdAt')
            else:
                c['slaStartAt'] = _case_ms_iso(start_ms)

        try:
            paused_ms = int(c.get('slaPausedMs') or 0)
        except Exception:
            paused_ms = 0
        c['slaPausedMs'] = max(0, paused_ms)

        if state in CASE_PAUSING_STATES and state != 'closed':
            if not c.get('pausedAt'):
                # Do not rewrite history: a legacy waiting tag starts pausing
                # from the first save under the new model, not from creation.
                c['pausedAt'] = _case_ms_iso(time.time() * 1000)
        else:
            c['pausedAt'] = None

        thread = _clean_case_thread(c.get('thread'))
        c['thread'] = thread
        first_in, first_out = _derive_case_response(c, thread)
        c['firstInboundAt'] = _case_ms_iso(first_in) if first_in is not None else None
        c['firstResponseAt'] = _case_ms_iso(first_out) if first_out is not None else None

        pause_log = []
        for row in (c.get('pauseLog') or []):
            if not isinstance(row, dict):
                continue
            start = _case_iso_ms(row.get('from'))
            end = _case_iso_ms(row.get('to'))
            if start is None:
                continue
            pause_log.append({'from': _case_ms_iso(start), 'to': _case_ms_iso(end) if end is not None else None})
        c['pauseLog'] = pause_log[-100:]
        return c

    def _normalize_customers(self, customers):
        """Write-time integrity guard for the customer->vehicle->case graph.

        Enforces, on EVERY save:
          * customer keys are canonicalised (aliases/typos/reversals folded)
            and duplicate keys merged into one record;
          * every case carries its own vin, vins, custName and stepIndex, so
            flat reads (tasks, reminders, exports) never lose "whose case is
            this";
          * case types are snapped to the closed vocabulary so group routing
            and the queues keep working;
          * tag lists (customer and case) are trimmed, de-duplicated
            case-insensitively and capped, so filters cannot drift;
          * orphan cases whose owning customer/vin no longer exists are
            dropped rather than left dangling.

        Returns (cleaned, notes) where notes describe repairs applied, so the
        caller can record them in the audit trail.
        """
        notes = []
        if not isinstance(customers, dict):
            return {}, notes
        cleaned = {}
        for cn, cu in customers.items():
            if not isinstance(cu, dict):
                continue
            cu = dict(cu)
            cu['tags'] = _clean_tag_list(cu.get('tags'))
            vehicles = {}
            for vin, v in (cu.get('vehicles') or {}).items():
                if not isinstance(v, dict):
                    continue
                v = dict(v)
                cases = []
                for c in (v.get('cases') or []):
                    if not isinstance(c, dict):
                        continue
                    c = dict(c)
                    # `or` not .get(k, default): a client that sends an EMPTY
                    # STRING must still be repaired, otherwise the case is
                    # written with no owner and every flat read loses it.
                    c['vin'] = c.get('vin') or vin
                    c['vins'] = c.get('vins') or [c['vin']]
                    c['custName'] = c.get('custName') or cn
                    if not c.get('stepIndex') and c.get('stepIndex') != 0:
                        c['stepIndex'] = 0
                    c['tags'] = _clean_tag_list(c.get('tags'))
                    c = self._normalize_case_state(c, notes)
                    if _PATTERN_ENGINE and c.get('type') is not None:
                        snapped = canonicalCaseType(c.get('type'))
                        if snapped != c.get('type'):
                            notes.append('type %r->%r on %s' % (c.get('type'), snapped, c.get('id', '?')))
                            c['type'] = snapped
                    cases.append(c)
                v['cases'] = cases
                v['vin'] = v.get('vin') or vin
                vehicles[vin] = v
            cu['vehicles'] = vehicles
            cleaned[cn] = cu

        if _PATTERN_ENGINE and cleaned:
            cleaned, merge_notes = self._canonicalise_customer_keys(cleaned)
            notes.extend(merge_notes)
        return cleaned, notes

    def _canonicalise_customer_keys(self, customers):
        """Fold near-duplicate customer keys into their canonical record.

        SAFETY RULE: two customers are only auto-merged when one of them is an
        EMPTY SHELL (no vehicles at all). That is the signature of a typo -
        someone typed "Silkroad Auto Import LLC" and the system created a
        stub. When both records hold real vehicles they may legitimately be
        different companies (e.g. "NORTH STAR SHIPPING AND LOGISTICS" vs "Azad
        Transport LLC"), so they are left alone and reported for a human merge
        instead. Merging two populated records silently would weld two
        histories together - unrecoverable and worse than a visible duplicate.

        Returns (dict, notes).
        """
        notes = []
        final_keys = {}
        out = {}
        for name, cu in customers.items():
            canon = canonicalCustomerName(name, list(final_keys.keys()))
            final_keys[name] = canon
            if canon == name:
                out[canon] = cu
                continue
            if canon not in out:
                # canonical target was never seen - just rename the key
                out[canon] = cu
                notes.append('renamed customer key %r -> %r' % (name, canon))
                continue
            target = out[canon]
            if not _has_vehicles(target) and _has_vehicles(cu):
                # target is the empty stub, this is the real one: replace
                out[canon] = cu
                notes.append('dropped empty stub %r in favour of %r' % (canon, name))
            elif _has_vehicles(target) and not _has_vehicles(cu):
                # this one is the stub: drop it, keep the real record
                notes.append('dropped empty stub %r (folded into %r)' % (name, canon))
            elif _has_vehicles(target) and _has_vehicles(cu):
                # BOTH populated -> keep BOTH records intact. Overwriting or
                # dropping either one would destroy data, so the original name
                # is preserved and the pair is surfaced for a human merge.
                out[name] = cu
                notes.append(
                    'CONFLICT: %r and %r both have vehicles - NOT auto-merged, '
                    'both kept, review needed' % (canon, name))
            else:
                # both empty: keep one
                notes.append('merged empty record %r into %r' % (name, canon))
        return out, notes

    @staticmethod
    def _merge_customer_records(a, b):
        """Union two customer records, de-duplicating vehicles and case ids."""
        a = dict(a)
        b = dict(b)
        veh = dict(a.get('vehicles') or {})
        for vin, v in (b.get('vehicles') or {}).items():
            if vin not in veh:
                veh[vin] = v
                continue
            target = veh[vin]
            seen_ids = {c.get('id') for c in target.get('cases') or []}
            for c in (v.get('cases') or []):
                if c.get('id') not in seen_ids:
                    target.setdefault('cases', []).append(c)
                    seen_ids.add(c.get('id'))
            # keep the earliest createdAt
            tc, vc = target.get('createdAt'), v.get('createdAt')
            if vc and (not tc or vc < tc):
                target['createdAt'] = vc
        a['vehicles'] = veh
        # scalar list fields: union preserving order
        for fld in ('interactions', 'notes', 'commLog', 'tags'):
            merged = list(a.get(fld) or [])
            seen = {json.dumps(x, sort_keys=True, ensure_ascii=False) for x in merged}
            for x in (b.get(fld) or []):
                k = json.dumps(x, sort_keys=True, ensure_ascii=False)
                if k not in seen:
                    merged.append(x)
                    seen.add(k)
            a[fld] = merged
        if not a.get('createdAt'):
            a['createdAt'] = b.get('createdAt')
        return a


    # Batch save - save multiple data types at once
    def save_batch(self, data_dict):
        for name, data in data_dict.items():
            self.save_data(name, data)

    # ---------------------------------------------------------------
    # Jobs / notebook
    # ---------------------------------------------------------------
    # A job is a server-owned note. Unlike every other resource in this file it
    # is never part of /api/data/save_batch: the board is changed one record at
    # a time through /api/jobs so two people editing two notes cannot clobber
    # each other's work. Every write is versioned with `rev`.
    def jobs_read(self):
        with self.DATA_LOCK:
            data = self._load(self.jobs_file, [])
        return data if isinstance(data, list) else []

    def _jobs_write(self, jobs):
        with self.DATA_LOCK:
            self._save(self.jobs_file, jobs)

    # ------------------------------------------------------------
    # Policy / rate reminders
    # ------------------------------------------------------------
    def policy_rules_read(self):
        with self.DATA_LOCK:
            data = self._load(self.policy_rules_file, [])
        return data if isinstance(data, list) else []

    def _policy_rules_write(self, rules):
        with self.DATA_LOCK:
            self._save(self.policy_rules_file, rules)

    def policy_rules_save(self, raw, username=''):
        if PR is None:
            return None, 'policy rules module unavailable'
        with self.DATA_LOCK:
            current = self.policy_rules_read()
            clean, error = PR.clean_rules(raw, current)
            if error:
                return None, error
            for rule in clean:
                if not rule.get('createdBy'):
                    rule['createdBy'] = username or ''
            self._policy_rules_write(clean)
        return clean, ''

    def policy_rules_match(self, ctx):
        if PR is None:
            return None
        rules = self.policy_rules_read()
        return {
            'matches': PR.match_rules(rules, ctx or {}),
            'checked': len(rules),
        }

    def policy_rules_use(self, ids, case_id='', customer=''):
        if PR is None:
            return None
        with self.DATA_LOCK:
            rules = self.policy_rules_read()
            updated = PR.apply_usage(rules, ids, case_id, customer)
            self._policy_rules_write(updated)
        return updated

    def policy_rules_report(self):
        if PR is None:
            return None
        return PR.report(self.policy_rules_read())

    def jobs_list(self, q='', tag='', status='', assignee='',
                  include_archived=False, limit=200, offset=0):
        if job_rules is None:
            return None
        try:
            limit = int(limit)
        except (TypeError, ValueError):
            limit = 200
        try:
            offset = int(offset)
        except (TypeError, ValueError):
            offset = 0
        limit = min(max(limit, 1), 500)
        offset = max(offset, 0)
        jobs = self.jobs_read()
        matched = [
            job for job in jobs
            if isinstance(job, dict) and job_rules.matches(
                job, q, tag, status, assignee, include_archived)
        ]
        matched.sort(key=job_rules.sort_key)
        return {
            'jobs': matched[offset:offset + limit],
            'count': len(matched[offset:offset + limit]),
            'total': len(matched),
            'offset': offset,
            'limit': limit,
            'facets': job_rules.facet_counts(jobs),
        }

    def jobs_get(self, job_id):
        for job in self.jobs_read():
            if isinstance(job, dict) and job.get('id') == job_id:
                return job
        return None

    def jobs_duplicates(self, raw, exclude_id=''):
        """Near-duplicate notes for the one being written."""
        if job_rules is None:
            return None
        return job_rules.similar_jobs(self.jobs_read(), raw or {},
                                      exclude_id=exclude_id or '')

    def jobs_create(self, raw, username=''):
        if job_rules is None:
            return None, 'job module unavailable'
        job, error = job_rules.normalise_job(raw, None, username)
        if error:
            return None, error
        job = job_rules.add_history(job, username, 'created')
        with self.DATA_LOCK:
            jobs = self.jobs_read()
            jobs.insert(0, job)
            self._jobs_write(jobs)
        return job, ''

    def jobs_update(self, raw, username=''):
        """Update one job. Returns (job, error, conflict).

        `conflict` is the current stored record when the caller's `rev` is
        stale, so the UI can show what won instead of silently losing an edit.
        """
        if job_rules is None:
            return None, 'job module unavailable', None
        if not isinstance(raw, dict):
            return None, 'job payload must be an object', None
        job_id = str(raw.get('id') or '').strip()
        if not job_id:
            return None, 'id is required', None
        with self.DATA_LOCK:
            jobs = self.jobs_read()
            index = next((i for i, j in enumerate(jobs)
                          if isinstance(j, dict) and j.get('id') == job_id), None)
            if index is None:
                return None, 'job not found', None
            existing = jobs[index]
            if 'rev' in raw:
                try:
                    sent = int(raw.get('rev'))
                except (TypeError, ValueError):
                    return None, 'rev must be a number', existing
                if sent != int(existing.get('rev') or 0):
                    return None, 'conflict', existing
            # Merge onto the stored record first: a small action such as pin or
            # status sends only the fields it changes, and must not blank the
            # rest of the note.
            merged = dict(existing)
            merged.update(raw)
            job, error = job_rules.normalise_job(merged, existing, username)
            if error:
                return None, error, existing
            changes = job_rules.diff(job_rules._snapshot(existing),
                                     job_rules._snapshot(job))
            if not changes:
                return existing, '', None
            job = job_rules.add_history(job, username, 'updated', changes)
            jobs[index] = job
            self._jobs_write(jobs)
        return job, '', None

    def jobs_delete(self, job_id, username=''):
        if job_rules is None:
            return None, 'job module unavailable'
        job_id = str(job_id or '').strip()
        if not job_id:
            return None, 'id is required'
        with self.DATA_LOCK:
            jobs = self.jobs_read()
            kept = [j for j in jobs
                    if not (isinstance(j, dict) and j.get('id') == job_id)]
            if len(kept) == len(jobs):
                return None, 'job not found'
            self._jobs_write(kept)
        return {'id': job_id}, ''

    def jobs_bulk(self, ids, action, value, username=''):
        """Apply one change to many notes.

        Supported actions: status, pin, archive, tag_add, tag_remove, delete.
        Archived notes are hidden from the board but never destroyed; only an
        explicit delete removes a record.
        """
        if job_rules is None:
            return None, 'job module unavailable', []
        if not isinstance(ids, list) or not ids:
            return None, 'ids must be a non-empty list', []
        wanted = {str(i) for i in ids}
        action = str(action or '').strip()
        saved = []
        with self.DATA_LOCK:
            jobs = self.jobs_read()
            kept = []
            for job in jobs:
                if not isinstance(job, dict) or job.get('id') not in wanted:
                    kept.append(job)
                    continue
                if action == 'delete':
                    continue
                existing = dict(job)
                if action == 'status':
                    status = str(value or '').lower()
                    if status not in job_rules.STATUSES:
                        return None, 'invalid status', []
                    job['status'] = status
                elif action == 'pin':
                    job['pinned'] = bool(value)
                elif action == 'archive':
                    job['archived'] = bool(value)
                elif action in ('tag_add', 'tag_remove'):
                    tag = job_rules.clean_tags([value])
                    if not tag:
                        return None, 'invalid tag', []
                    tag = tag[0]
                    tags = list(job.get('tags') or [])
                    if action == 'tag_add' and tag not in tags:
                        tags.append(tag)
                    if action == 'tag_remove':
                        tags = [t for t in tags if t != tag]
                    job['tags'] = tags[:job_rules.TAG_COUNT]
                else:
                    return None, 'unknown bulk action', []
                changes = job_rules.diff(job_rules._snapshot(existing),
                                         job_rules._snapshot(job))
                if changes:
                    job['updatedAt'] = job_rules.now_iso()
                    job['updatedBy'] = username or ''
                    job['rev'] = int(job.get('rev') or 0) + 1
                    job_rules.add_history(job, username, action, changes)
                kept.append(job)
                saved.append(job)
            self._jobs_write(kept)
        return saved, '', kept

    # ---------------------------------------------------------------
    # Optimistic locking for the customer graph
    # ---------------------------------------------------------------
    # Every customer record gets a content hash ("revision"). The browser
    # receives that map on load and sends it back with each write. A write is
    # only applied when the record the browser started from is still the
    # record on disk. If another user saved in between, the record is NOT
    # overwritten: the current server copy is returned in `conflicts` so the
    # browser can show the winner and keep the loser in a local backup.
    # Records the browser did not touch are skipped (their content already
    # matches), and keys missing from the payload are never deleted - that is
    # what /api/customers/delete is for.
    @staticmethod
    def _record_rev(rec):
        try:
            blob = json.dumps(rec, sort_keys=True, ensure_ascii=False, separators=(',', ':'))
        except Exception:
            blob = repr(rec)
        return hashlib.sha1(blob.encode('utf-8')).hexdigest()

    def customer_revisions(self, customers=None):
        if customers is None:
            customers = self.get_data('customers') or {}
        if not isinstance(customers, dict):
            return {}
        return {k: self._record_rev(v) for k, v in customers.items() if isinstance(v, dict)}

    @staticmethod
    def _is_empty_customer(rec):
        """True for a record with no user-entered content at all.

        The browser builds a placeholder customer for every WhatsApp group it
        knows about. If such a placeholder is deleted here while a tab is
        still open, that tab can push the empty shell back with a full-copy
        save. A record with a vehicle, a note, a payment or a tag is real
        data and must never be dropped, so only fully empty shells are
        rejected.
        """
        if not isinstance(rec, dict):
            return True
        for key in ('vehicles', 'notes', 'commLog', 'interactions', 'payments'):
            if rec.get(key):
                return False
        if rec.get('tags'):
            return False
        try:
            if float(rec.get('rating') or 0) > 0:
                return False
        except (TypeError, ValueError):
            pass
        return True

    def save_customers_checked(self, incoming, base_revs=None):
        """Merge a full customer map into disk with per-record locking.

        Returns (conflicts, revisions) where conflicts maps customer name ->
        the current server record (the one that won).
        """
        # None means a legacy/offline client that has no baseline: accept its
        # records (old behaviour) rather than trapping it in permanent conflict.
        legacy = base_revs is None
        base_revs = base_revs if isinstance(base_revs, dict) else {}
        if not isinstance(incoming, dict):
            return {}, self.customer_revisions()
        with self.DATA_LOCK:
            filepath = self._file_for('customers')
            current = self._load_dict(filepath, {})
            clean_in = {}
            for k, v in incoming.items():
                if not isinstance(v, dict):
                    continue
                v = dict(v)
                v.pop('_rev', None)
                clean_in[k] = v
            cur_revs = {k: self._record_rev(v) for k, v in current.items() if isinstance(v, dict)}
            accepted = {}
            conflicts = {}
            for k, v in clean_in.items():
                cur = current.get(k)
                if not isinstance(cur, dict):
                    if base_revs.get(k):
                        # The server no longer has this record: a colleague
                        # deleted it after this client loaded. Do not let a
                        # stale full-copy save resurrect it.
                        conflicts[k] = None
                    elif self._is_empty_customer(v):
                        # A placeholder built from a WhatsApp group the client
                        # happened to still know about. Nothing to keep.
                        conflicts[k] = None
                    else:
                        accepted[k] = v
                    continue
                if self._record_rev(v) == cur_revs.get(k):
                    continue  # identical - nothing to write
                if legacy or base_revs.get(k) == cur_revs.get(k):
                    accepted[k] = v
                else:
                    conflicts[k] = cur
            merged = current
            if accepted:
                merged_in = dict(current)
                merged_in.update(accepted)
                merged, notes = self._normalize_customers(merged_in)
                for n in notes[:5]:
                    self._record_audit('Integrity', 'auto-fix: ' + n, 'pattern_engine')
                self._save(filepath, merged)
            revisions = {k: self._record_rev(v) for k, v in merged.items() if isinstance(v, dict)}
        return conflicts, revisions

    @staticmethod
    def _audit_hash(entry, prev_hash):
        """SHA-256 over the canonical entry plus the previous link."""
        payload = {k: v for k, v in entry.items() if k not in ('hash', 'prevHash')}
        canonical = json.dumps(payload, sort_keys=True, separators=(',', ':'),
                               ensure_ascii=False, default=str)
        return hashlib.sha256((prev_hash + ':' + canonical).encode('utf-8')).hexdigest()

    def _chain_audit(self, items):
        """Return the audit list (newest-first) with a complete hash chain.

        Used when a legacy (unchained) trail is first written, and when a
        client sends entries older than the current head.
        """
        clean = []
        for e in (items or []):
            if isinstance(e, dict):
                e = dict(e)
                e.pop('hash', None)
                e.pop('prevHash', None)
                clean.append(e)
        chron = list(reversed(clean))          # oldest -> newest
        prev = AUDIT_GENESIS
        for e in chron:
            e['prevHash'] = prev
            e['hash'] = self._audit_hash(e, prev)
            prev = e['hash']
        return list(reversed(chron))

    @staticmethod
    def _audit_head_chained(items):
        return bool(items) and isinstance(items[0], dict) \
            and bool(items[0].get('hash')) and items[0].get('prevHash') is not None

    def audit_chain_report(self, items=None):
        """Verify the stored audit chain. Returns a JSON-serialisable report.

        The first entry in chronological order is the anchor: its `prevHash`
        may point at an entry already trimmed by AUDIT_LIMIT, which is fine.
        Every later entry must match its own hash and the previous entry's
        hash, so an edit or deletion in the retained window is detectable.
        """
        if items is None:
            items = self.get_data('audit_log') or []
        if not isinstance(items, list):
            items = []
        chron = list(reversed(items))
        broken = []
        prev_hash = None
        missing = 0
        for index, e in enumerate(chron):
            if not isinstance(e, dict):
                broken.append({'index': index, 'reason': 'not an object'})
                continue
            stored = e.get('hash')
            stored_prev = e.get('prevHash')
            if not stored or stored_prev is None:
                missing += 1
                broken.append({'index': index, 'reason': 'missing hash link'})
                continue
            if prev_hash is not None and stored_prev != prev_hash:
                broken.append({'index': index, 'reason': 'previous link mismatch'})
            expected = self._audit_hash(e, stored_prev)
            if stored != expected:
                broken.append({'index': index, 'reason': 'entry hash mismatch'})
            prev_hash = stored
        return {
            'valid': not broken,
            'entries': len(chron),
            'unchained': missing,
            'broken': broken[:25],
        }

    def _record_audit(self, action, detail, username=''):
        """Append a server-side audit entry (never overwrites the shared trail)."""
        try:
            with self.DATA_LOCK:
                filepath = self._file_for('audit_log')
                if filepath is None:
                    return
                cur = self._load(filepath, [])
                if not isinstance(cur, list):
                    cur = []
                entry = {'time': datetime.now().isoformat(), 'action': action,
                         'detail': detail, 'by': username or 'system'}
                if self._audit_head_chained(cur):
                    prev = cur[0]['hash']
                    entry['prevHash'] = prev
                    entry['hash'] = self._audit_hash(entry, prev)
                    cur.insert(0, entry)
                else:
                    cur = self._chain_audit([entry] + cur)
                self._save(filepath, cur[:self.AUDIT_LIMIT])
        except Exception:
            pass

    def merge_audit_log(self, incoming, username):
        """Merge client-supplied audit entries into the append-only server trail.

        Entries are unique by (time, action, detail, by). Entries lacking a 'by'
        are stamped with the authenticated username. The server trail can only
        grow - no single client can wipe entries written by others. Every
        stored entry is hash-chained to the one before it.

        Returns the merged list (the canonical array that must be persisted),
        so callers always write an array back to disk - never a summary dict.
        """
        filepath = self._file_for('audit_log')
        if filepath is None:
            return []
        with self.DATA_LOCK:
            current = self._load(filepath, [])
            if not isinstance(current, list):
                current = []
            merged = list(current)
            seen = set()
            for e in merged:
                try:
                    seen.add((e.get('time', ''), e.get('action', ''), e.get('detail', ''), e.get('by', '')))
                except Exception:
                    pass
            new_entries = []                # newest-first, as received
            if isinstance(incoming, list):
                for e in incoming:
                    if not isinstance(e, dict):
                        continue
                    e = dict(e)
                    if not e.get('by'):
                        e['by'] = username or 'unknown'
                    if not e.get('time'):
                        e['time'] = datetime.now().isoformat()
                    key = (e.get('time', ''), e.get('action', ''), e.get('detail', ''), e.get('by', ''))
                    if key in seen:
                        continue
                    seen.add(key)
                    e.pop('hash', None)
                    e.pop('prevHash', None)
                    new_entries.append(e)
            if new_entries:
                if self._audit_head_chained(merged):
                    for e in reversed(new_entries):   # oldest new first
                        prev = merged[0]['hash']
                        e['prevHash'] = prev
                        e['hash'] = self._audit_hash(e, prev)
                        merged.insert(0, e)
                else:
                    merged = self._chain_audit(new_entries + merged)
            merged = merged[:self.AUDIT_LIMIT]
            self._save(filepath, merged)
            return merged

    def delete_case(self, cust_name, vin, case_id, username=''):
        """Admin-only hard delete of a case (and its linked references)."""
        customers = self._load_dict(self._file_for('customers'), {})
        cu = customers.get(cust_name)
        if not cu:
            return False, 'Customer not found'
        v = (cu.get('vehicles') or {}).get(vin)
        target = None
        if v:
            target = next((c for c in (v.get('cases') or []) if c.get('id') == case_id), None)
        if target is None:
            for vk, vv in (cu.get('vehicles') or {}).items():
                target = next((c for c in (vv.get('cases') or []) if c.get('id') == case_id), None)
                if target is not None:
                    v = vv
                    break
        if target is None:
            return False, 'Case not found'
        if v and isinstance(v.get('cases'), list):
            v['cases'] = [c for c in v['cases'] if c.get('id') != case_id]
        for vk, vv in (cu.get('vehicles') or {}).items():
            if vv.get('linkedCaseIds') and case_id in vv['linkedCaseIds']:
                vv['linkedCaseIds'] = [x for x in vv['linkedCaseIds'] if x != case_id]
            if not vv.get('timeline'):
                vv['timeline'] = []
            vv['timeline'].append({'time': datetime.now().isoformat(), 'type': 'Deleted',
                                   'text': 'Case ' + case_id + ' deleted by ' + (username or '?')})
        self._save(self._file_for('customers'), customers)
        self.prune_pending_replies(case_id=case_id, username=username)
        self.prune_case_subtasks(case_ids=[case_id], username=username)
        self._record_audit('Case', 'Deleted ' + case_id + ' for ' + cust_name, username)
        return True, 'Case ' + case_id + ' deleted'

    def prune_case_subtasks(self, case_ids=None, customer=None, username=''):
        """Drop subtask lists whose case was just deleted.

        A subtask entry is keyed by case id and lives in its own file, so
        deleting the case does not remove it. Left behind, it is invisible
        today but can resurface if an id is reused. Returns the number removed.
        """
        path = self._file_for('subtasks')
        if path is None or not path.exists():
            return 0
        wanted = {str(x).strip() for x in (case_ids or []) if str(x).strip()}
        if not wanted:
            return 0
        with self.DATA_LOCK:
            table = self._load(path, {})
            if not isinstance(table, dict):
                return 0
            removed = [k for k in list(table) if str(k).strip() in wanted]
            if not removed:
                return 0
            for k in removed:
                table.pop(k, None)
            self._save(path, table)
            self._record_audit(
                'Subtasks',
                'Removed %d orphaned subtask list(s) after deleting %s' % (
                    len(removed), customer or ', '.join(sorted(wanted)[:3])), username)
        return len(removed)

    def prune_pending_replies(self, customer=None, case_id=None, username=''):
        """Drop pending replies whose customer or case was just deleted.

        Without this, a deleted customer leaves "no case yet" cards in the
        Action Center forever: the reply still points at a record that no
        longer exists. Returns the number removed.
        """
        path = self._file_for('pending_replies')
        if path is None or not path.exists():
            return 0
        wanted = ' '.join(str(customer or '').split()).casefold()
        wanted_case = str(case_id or '').strip()
        if not wanted and not wanted_case:
            return 0
        with self.DATA_LOCK:
            rows = self._load(path, [])
            if not isinstance(rows, list):
                return 0
            kept = []
            removed = 0
            for row in rows:
                if not isinstance(row, dict):
                    continue
                row_customer = ' '.join(str(row.get('customer') or '').split()).casefold()
                row_case = str(row.get('caseId') or '').strip()
                if (wanted_case and row_case == wanted_case) or (
                        wanted and row_customer == wanted):
                    removed += 1
                    continue
                kept.append(row)
            if removed:
                self._save(path, kept)
                self._record_audit(
                    'Pending Reply',
                    'Removed %d orphaned reply/replies after deleting %s' % (
                        removed, wanted_case or customer), username)
        return removed

    def delete_customer(self, name, username=''):
        """Admin-only hard delete of a customer and all its vehicles/cases.

        The customer's WhatsApp group entry is removed too. Otherwise the
        browser rebuilds a stub customer from `whatsapp_groups.json` on the
        next page load and the deleted record silently comes back.
        """
        customers = self._load_dict(self._file_for('customers'), {})
        if name not in customers:
            return False, 'Customer not found'
        case_ids = [
            c.get('id')
            for v in ((customers.get(name) or {}).get('vehicles') or {}).values()
            for c in (v.get('cases') or [])
            if isinstance(c, dict) and c.get('id')
        ]
        del customers[name]
        customers, _notes = self._normalize_customers(customers)
        self._save(self._file_for('customers'), customers)

        groups_path = self._file_for('whatsapp_groups')
        if groups_path is not None and groups_path.exists():
            groups = self._load_dict(groups_path, {})
            changed = False
            for bucket in ('customerGroups',):
                entries = groups.get(bucket)
                if isinstance(entries, dict) and name in entries:
                    del entries[name]
                    changed = True
            if changed:
                self._save(groups_path, groups)

        self.prune_pending_replies(customer=name, username=username)
        self.prune_case_subtasks(case_ids=case_ids, customer=name, username=username)
        self._record_audit('Customer', 'Deleted ' + name + ' (all vehicles & cases)', username)
        return True, 'Customer ' + name + ' deleted'

    # Batch load - load multiple data types at once
    def load_batch(self, names):
        result = {}
        for name in names:
            result[name] = self.get_data(name)
        return result

    # ----------------------------------------------------------
    # Authentication
    # ----------------------------------------------------------
    USERS = {
        'Demo Admin': {'role': 'admin'},
    }

    @staticmethod
    def _hash_pin(pin, salt=None, iterations=PIN_ITERATIONS):
        """PBKDF2-HMAC-SHA256. Returns (salt_hex, digest_hex)."""
        if salt is None:
            salt = secrets.token_hex(16)
        digest = hashlib.pbkdf2_hmac(
            'sha256', str(pin).encode('utf-8'), bytes.fromhex(salt),
            int(iterations)).hex()
        return salt, digest

    def _pin_record(self, pin, role):
        salt, digest = self._hash_pin(str(pin))
        return {
            'salt': salt,
            'pin_hash': digest,
            'kdf': PIN_KDF,
            'iterations': PIN_ITERATIONS,
            'role': AC.normalize_role(role) if AC else (role or 'agent'),
        }

    def _load_users(self):
        return self._load_dict(self.users_file, {})

    def _save_users(self, users):
        self._save(self.users_file, users)

    def ensure_users_seeded(self):
        """Create users.json on first run with the initial 3 accounts.

        Existing credentials are never rewritten here: a legacy salted-SHA-256
        hash is upgraded only after a successful login, so a changed PIN is
        not silently reset to the seeded default.
        """
        users = self._load_users()
        if users:  # first run only: a deleted or renamed account is not re-created
            return
        changed = False
        for name, info in self.USERS.items():
            if name not in users:
                # No PINs live in source: a new account gets a random PIN, shown once.
                pin = '%06d' % secrets.randbelow(10 ** 6)
                users[name] = self._pin_record(pin, info['role'])
                print(f"  New account '{name}': PIN {pin}  (write it down; change it after login)")
                changed = True
        if changed:
            self._save_users(users)

    def _pin_matches(self, record, pin):
        salt = record.get('salt', '')
        stored = record.get('pin_hash', '')
        if not salt or not stored:
            return False
        if record.get('kdf') == PIN_KDF:
            try:
                iterations = int(record.get('iterations') or PIN_ITERATIONS)
            except (TypeError, ValueError):
                iterations = PIN_ITERATIONS
            _, digest = self._hash_pin(str(pin), salt, iterations)
        else:
            # Legacy format from older installs: salted SHA-256.
            digest = hashlib.sha256((salt + ':' + str(pin)).encode('utf-8')).hexdigest()
        return hmac.compare_digest(digest, stored)

    def verify_pin(self, username, pin):
        users = self._load_users()
        u = users.get(username)
        if not u or not self._pin_matches(u, pin):
            return None
        role = AC.normalize_role(u.get('role', 'user')) if AC else (u.get('role') or 'agent')
        if u.get('kdf') != PIN_KDF:
            # Transparent upgrade: keep the same PIN, modernise the hash.
            users[username] = self._pin_record(str(pin), role)
            self._save_users(users)
        return {'username': username, 'role': role}

    def add_user(self, username, pin, role='agent'):
        username = (username or '').strip()
        users = self._load_users()
        if username in users:
            return False, 'Username already exists'
        if not username or not str(pin):
            return False, 'Username and PIN are required'
        if len(str(pin)) < PIN_MIN_LENGTH:
            return False, 'PIN must be at least %d characters' % PIN_MIN_LENGTH
        if AC:
            role = str(role or 'agent').strip().lower()
            if role == 'user':
                role = 'agent'
            if role not in AC.ASSIGNABLE_ROLES:
                return False, 'Unknown role'
        users[username] = self._pin_record(str(pin), role)
        self._save_users(users)
        team = self.get_data('team_members')
        if not isinstance(team, list):
            team = []
        if username not in team:
            team.append(username)
            self.save_data('team_members', team)
        return True, 'ok'

    def remove_user(self, username):
        users = self._load_users()
        if username in self.USERS:
            return False, 'Cannot remove built-in account'
        if username not in users:
            return False, 'User not found'
        del users[username]
        self._save_users(users)
        team = self.get_data('team_members')
        if isinstance(team, list) and username in team:
            team = [m for m in team if m != username]
            self.save_data('team_members', team)
        return True, 'ok'

    def change_pin(self, username, new_pin):
        users = self._load_users()
        if username not in users:
            return False, 'User not found'
        if len(str(new_pin)) < PIN_MIN_LENGTH:
            return False, 'PIN must be at least %d characters' % PIN_MIN_LENGTH
        role = AC.normalize_role(users[username].get('role', 'agent')) if AC \
            else users[username].get('role', 'agent')
        users[username] = self._pin_record(str(new_pin), role)
        self._save_users(users)
        return True, 'ok'

    def list_users(self):
        users = self._load_users()
        return [{'username': n,
                 'role': AC.normalize_role(u.get('role', 'user')) if AC else u.get('role', 'agent'),
                 'permissions': AC.permissions_for(u.get('role', 'user')) if AC else []}
                for n, u in users.items()]

    # ----------------------------------------------------------
    # Session registry (thread-safe)
    # ----------------------------------------------------------
    SESSION_LOCK = threading.Lock()
    SESSIONS = {}

    def issue_token(self, username, role, ip=''):
        token = secrets.token_hex(24)
        now = time.time()
        record = {
            'username': username,
            'role': AC.normalize_role(role) if AC else (role or 'agent'),
            'created': datetime.now().isoformat(),
            'created_ts': now,
            'last_seen': now,
            'expires': now + SESSION_TTL_HOURS * 3600,
            'idle_expires': now + SESSION_IDLE_MINUTES * 60,
            'ip': ip or '',
        }
        with self.SESSION_LOCK:
            sessions = self._load_dict(self.sessions_file, {})
            sessions[token] = record
            self.SESSIONS[token] = record
            self._save(self.sessions_file, sessions)
        return token

    def revoke_token(self, token):
        with self.SESSION_LOCK:
            self.SESSIONS.pop(token, None)
            sessions = self._load_dict(self.sessions_file, {})
            sessions.pop(token, None)
            self._save(self.sessions_file, sessions)

    def _session_public(self, token, record):
        role = AC.normalize_role(record.get('role')) if AC else record.get('role', 'agent')
        return {
            'token': token,
            'username': record.get('username', ''),
            'role': role,
            'permissions': AC.permissions_for(role) if AC else [],
            'expires': record.get('expires', 0),
            'idleExpires': record.get('idle_expires', 0),
        }

    def get_session(self, token):
        if not token:
            return None
        now = time.time()
        with self.SESSION_LOCK:
            s = self.SESSIONS.get(token)
            dirty = False
            if s is None:
                s = self._load_dict(self.sessions_file, {}).get(token)
                if s:
                    self.SESSIONS[token] = s
            if not s:
                return None
            expires = float(s.get('expires') or 0)
            idle = float(s.get('idle_expires') or 0)
            if not idle:
                # Legacy session record: start its idle window now rather than
                # logging every open browser out on deploy.
                s['idle_expires'] = now + SESSION_IDLE_MINUTES * 60
                idle = s['idle_expires']
            last = float(s.get('last_seen') or s.get('created_ts') or 0)
            if expires <= now or idle <= now or (last and now - last > SESSION_IDLE_MINUTES * 60):
                self.SESSIONS.pop(token, None)
                sessions = self._load_dict(self.sessions_file, {})
                sessions.pop(token, None)
                self._save(self.sessions_file, sessions)
                return None
            if now - last >= SESSION_TOUCH_SECONDS:
                s['last_seen'] = now
                s['idle_expires'] = now + SESSION_IDLE_MINUTES * 60
                sessions = self._load_dict(self.sessions_file, {})
                sessions[token] = s
                self._save(self.sessions_file, sessions)
                dirty = True
            return self._session_public(token, s)

    # ----------------------------------------------------------
    # Full snapshots: complete, hashed, off-host capable
    # ----------------------------------------------------------
    @staticmethod
    def snapshot_dir():
        """Where full snapshots live. CRM_BACKUP_DIR can be an external
        drive or UNC share; relative paths resolve from the project root."""
        configured = (os.environ.get('CRM_BACKUP_DIR') or '').strip()
        if not configured:
            return BASE_DIR / "backups"
        path = Path(configured).expanduser()
        if not path.is_absolute():
            path = (BASE_DIR / path).resolve()
        return path

    @classmethod
    def backup_keys(cls):
        """Every durable data key. Sessions are deliberately excluded: a
        restore must force a fresh login, not resurrect live tokens."""
        keys = [name for name in cls.FILE_MAP if name not in cls.BACKUP_SKIP]
        for extra in ('users', 'jobs', 'policy_rules'):
            if extra not in keys:
                keys.append(extra)
        return keys

    @staticmethod
    def _backup_digest(value):
        raw = json.dumps(value, sort_keys=True, ensure_ascii=False, default=str)
        return hashlib.sha256(raw.encode('utf-8')).hexdigest()

    def _backup_payload(self):
        payload = {}
        for name in self.backup_keys():
            if name == 'users':
                value = self._load_users()
            elif name == 'jobs':
                value = self.jobs_read()
            elif name == 'policy_rules':
                value = self.policy_rules_read()
            else:
                value = self.get_data(name)
            payload[name] = value
        manifest = {
            'version': self.BACKUP_VERSION,
            'created_at': datetime.now().isoformat(timespec='seconds'),
            'host': os.environ.get('COMPUTERNAME') or 'unknown',
            'keys': {},
        }
        for name, value in payload.items():
            count = len(value) if isinstance(value, (dict, list)) else None
            manifest['keys'][name] = {
                'type': type(value).__name__,
                'count': count,
                'sha256': self._backup_digest(value),
            }
        payload['_manifest'] = manifest
        return payload

    def _prune_snapshots(self, target):
        try:
            keep = int(os.environ.get('CRM_BACKUP_KEEP') or self.BACKUP_KEEP)
        except (TypeError, ValueError):
            keep = self.BACKUP_KEEP
        keep = max(1, keep)
        snaps = sorted(target.glob('backup_*.json'))
        if len(snaps) <= keep:
            return
        for old in snaps[:-keep]:
            try:
                old.unlink(missing_ok=True)
            except Exception:
                pass

    def auto_backup(self):
        """Write one complete, hashed snapshot (serialised).

        The lock prevents a manual press and the scheduler from writing at
        the same moment.
        """
        with self._backup_lock:
            return self._write_snapshot()

    def _write_snapshot(self):
        """Write one complete, hashed snapshot and record the result.

        Returns a dict so the API can report success, path, key count and
        duration. Never raises: a failed backup is recorded in
        last_backup.json and surfaced by backup_status().
        """
        started = time.perf_counter()
        target = self.snapshot_dir()
        try:
            target.mkdir(parents=True, exist_ok=True)
            payload = self._backup_payload()
            name = 'backup_%s.json' % datetime.now().strftime('%Y%m%d_%H%M%S_%f')
            path = target / name
            self._atomic_write(path, payload)
            try:
                os.chmod(path, 0o600)
            except Exception:
                pass
            record = {
                'time': datetime.now().isoformat(timespec='seconds'),
                'ok': True,
                'name': name,
                'path': str(path),
                'target': str(target),
                'bytes': path.stat().st_size,
                'keys': len(payload) - 1,
                'seconds': round(time.perf_counter() - started, 3),
            }
            self._save(self.last_backup_file, record)
            self._prune_snapshots(target)
            return record
        except Exception as exc:
            record = {
                'time': datetime.now().isoformat(timespec='seconds'),
                'ok': False,
                'error': str(exc),
                'target': str(target),
            }
            try:
                self._save(self.last_backup_file, record)
            except Exception:
                pass
            return record

    def backup_status(self):
        """Last snapshot result, age and whether it is past the allowed age."""
        record = self._load_dict(self.last_backup_file, {})
        target = self.snapshot_dir()
        snaps = sorted(target.glob('backup_*.json')) if target.exists() else []
        try:
            max_age = float(os.environ.get('CRM_BACKUP_MAX_AGE_HOURS') or self.BACKUP_MAX_AGE_HOURS)
        except (TypeError, ValueError):
            max_age = float(self.BACKUP_MAX_AGE_HOURS)
        age_hours = None
        last_time = record.get('time')
        if last_time:
            try:
                age_hours = round(
                    (datetime.now() - datetime.fromisoformat(last_time)).total_seconds() / 3600, 1)
            except Exception:
                age_hours = None
        return {
            'ok': bool(record.get('ok')),
            'last': record,
            'age_hours': age_hours,
            'stale': (age_hours is None or age_hours > max_age),
            'max_age_hours': max_age,
            'target': str(target),
            'snapshots': len(snaps),
            'newest': snaps[-1].name if snaps else None,
            'newest_bytes': snaps[-1].stat().st_size if snaps else 0,
            'interval_hours': self.backup_interval_hours(),
        }

    def backup_interval_hours(self):
        """How often the scheduler writes a snapshot. 0 disables it."""
        raw = os.environ.get('CRM_BACKUP_INTERVAL_HOURS')
        if raw is None or not str(raw).strip():
            return float(self.BACKUP_INTERVAL_HOURS)
        try:
            value = float(raw)
        except (TypeError, ValueError):
            return float(self.BACKUP_INTERVAL_HOURS)
        return max(0.0, value)

    def backup_due(self, now=None):
        """True when a snapshot is missing, stale, or the interval elapsed.

        A failed attempt is retried after at most an hour, so a transient
        disk problem does not turn into a tight retry loop.
        """
        interval = self.backup_interval_hours()
        if interval <= 0:
            return False
        record = self._load_dict(self.last_backup_file, {})
        last_time = record.get('time')
        if not last_time:
            return True
        try:
            last = datetime.fromisoformat(last_time)
        except Exception:
            return True
        elapsed = ((now or datetime.now()) - last).total_seconds()
        if not record.get('ok'):
            return elapsed >= min(interval * 3600, 3600)
        return elapsed >= interval * 3600

    def start_backup_scheduler(self, stop_event=None):
        """Write a snapshot in the background on the configured interval.

        Returns the thread (None when disabled). Daemon thread, so it never
        holds the process open. The first check runs immediately, which means
        a fresh install gets its first snapshot at startup rather than a day
        later.
        """
        interval = self.backup_interval_hours()
        if interval <= 0:
            return None
        stop = stop_event or threading.Event()
        tick = max(30.0, min(300.0, interval * 3600 / 10))

        def loop():
            while not stop.is_set():
                try:
                    if self.backup_due():
                        record = self.auto_backup()
                        if not record.get('ok'):
                            print('  [Backup] scheduled snapshot failed: %s'
                                  % record.get('error'))
                except Exception as exc:
                    print('  [Backup] scheduler error: %s' % exc)
                if stop.wait(tick):
                    return

        thread = threading.Thread(target=loop, name='crm-backup', daemon=True)
        thread.start()
        return thread

    def verify_snapshot(self, path):
        """Check a snapshot against its own manifest.

        Detects a missing key, a changed value, a changed type/count and an
        invalid audit chain. Legacy snapshots (no _manifest) are reported as
        unverifiable rather than silently accepted.
        """
        path = Path(path)
        errors = []
        result = {'path': str(path), 'valid': False, 'errors': errors}
        try:
            with open(path, 'r', encoding='utf-8') as fh:
                payload = json.load(fh)
        except Exception as exc:
            errors.append('cannot read snapshot: %s' % exc)
            return result
        manifest = payload.get('_manifest')
        if not isinstance(manifest, dict):
            errors.append('legacy snapshot: no _manifest (completeness cannot be verified)')
            result['legacy'] = True
            result['keys'] = sorted(k for k in payload if k != '_manifest')
            return result
        result['legacy'] = False
        result['created_at'] = manifest.get('created_at')
        result['version'] = manifest.get('version')
        declared = manifest.get('keys') or {}
        result['declared_keys'] = len(declared)
        for name, meta in declared.items():
            if name not in payload:
                errors.append('missing key: %s' % name)
                continue
            value = payload[name]
            count = len(value) if isinstance(value, (dict, list)) else None
            if meta.get('count') != count:
                errors.append('%s: count %r != %r' % (name, meta.get('count'), count))
            if meta.get('type') != type(value).__name__:
                errors.append('%s: type %r != %r' % (name, meta.get('type'), type(value).__name__))
            if meta.get('sha256') != self._backup_digest(value):
                errors.append('%s: digest mismatch' % name)
        extra = sorted(k for k in payload if k not in declared and k != '_manifest')
        if extra:
            errors.append('undeclared keys: %s' % ', '.join(extra))
        audit = payload.get('audit_log')
        if isinstance(audit, list):
            report = self.audit_chain_report(audit)
            result['audit'] = {'valid': bool(report.get('valid')), 'entries': len(audit)}
            if not report.get('valid'):
                errors.append('audit chain invalid: %s' % (report.get('error') or 'unknown'))
        result['valid'] = not errors
        return result

    def verify_latest_snapshot(self):
        target = self.snapshot_dir()
        snaps = sorted(target.glob('backup_*.json')) if target.exists() else []
        if not snaps:
            return {'valid': False, 'errors': ['no snapshot found'], 'target': str(target)}
        return self.verify_snapshot(snaps[-1])

    # ----------------------------------------------------------
    # Data safety: per-file backups + manual restore
    # ----------------------------------------------------------
    def list_backups(self):
        result = {'files': {}, 'snapshots': [], 'target': str(self.snapshot_dir())}
        bdir = self._backup_dir()
        if bdir.exists():
            for p in sorted(bdir.glob('*.json'), reverse=True):
                name = p.name
                try:
                    mtime = datetime.fromtimestamp(p.stat().st_mtime).isoformat()
                except Exception:
                    mtime = ''
                size = p.stat().st_size if p.exists() else 0
                if name.endswith('.bak.json'):
                    base = name[:-len('.bak.json')]
                    rel = base.rsplit('.', 1)[0]
                    result['files'].setdefault(rel, []).append(
                        {'backup': name, 'time': mtime, 'size': size})
        seen = set()
        for folder in (DATA_DIR, self.snapshot_dir()):
            if not folder.exists():
                continue
            for p in sorted(folder.glob('backup_*.json'), reverse=True):
                key = str(p.resolve())
                if key in seen:
                    continue
                seen.add(key)
                try:
                    mtime = datetime.fromtimestamp(p.stat().st_mtime).isoformat()
                except Exception:
                    mtime = ''
                result['snapshots'].append({
                    'path': p.name,
                    'time': mtime,
                    'size': p.stat().st_size if p.exists() else 0,
                    'dir': str(folder),
                })
        return result

    def restore_backup(self, rel_key, backup_name):
        bdir = self._backup_dir()
        if not bdir.exists():
            return False, 'No backup folder yet.'
        if not backup_name or not backup_name.endswith('.json') or '..' in backup_name:
            return False, 'Invalid backup name.'
        dest = (bdir / backup_name).resolve()
        if not str(dest).startswith(str(bdir.resolve()) + os.sep) or not dest.exists():
            return False, 'Backup not found.'
        base = backup_name[:-len('.bak.json')]
        rel2 = base.rsplit('.', 1)[0]
        if rel2 != rel_key:
            return False, 'Backup does not belong to that file.'
        if rel_key in ('sessions.json', 'last_backup.json', 'case_playbooks.json'):
            return False, 'That file is handled automatically and cannot be restored.'
        rel_path = rel_key.replace('__', os.sep)
        target = (DATA_DIR / rel_path).resolve()
        if not str(target).startswith(str(DATA_DIR.resolve()) + os.sep) and target.parent != DATA_DIR:
            return False, 'Invalid target file.'
        if target.exists():
            self._backup_file(target)
        shutil.copy2(dest, target)
        return True, f"Restored {rel_key} from {backup_name}."

    def integrity_check(self):
        """On startup, verify every JSON data file parses AND has the correct
        shape (dict vs list). If a file is corrupt or the wrong type, restore
        the newest usable backup automatically."""
        print('\n[Data Safety] Checking data files...')
        restored = []
        files = {}
        for name, fname in self.FILE_MAP.items():
            if name != 'case_playbooks':
                files[name] = DATA_DIR / fname
        # users + sessions are managed internally, not in FILE_MAP - check them too.
        files['users'] = self.users_file
        files['sessions'] = self.sessions_file

        def _expected_type(name):
            d = self._data_default(name)
            return dict if isinstance(d, dict) else list

        def _is_good(fp, name):
            if not fp.exists():
                return False
            try:
                with open(fp, 'r', encoding='utf-8') as f:
                    data = json.load(f)
            except Exception:
                return False
            if name == 'case_playbooks':
                return True
            exp = _expected_type(name)
            if name == 'users':
                return isinstance(data, dict)
            if name == 'sessions':
                return isinstance(data, dict)
            if isinstance(data, exp):
                return True
            # Empty-but-legit fallback: allow an empty list where a dict is
            # expected ONLY as a last resort (never auto-restored over a good file).
            return False

        def _restore(fp, name):
            bdir = self._backup_dir()
            if not bdir.exists():
                return None
            # candidates sorted newest-last; walk backwards to newest GOOD one
            candidates = sorted(bdir.glob(self._rel_key(fp) + '.*.bak.json'), reverse=True)
            for cand in candidates:
                try:
                    with open(cand, 'r', encoding='utf-8') as f:
                        data = json.load(f)
                except Exception:
                    continue
                if name == 'users':
                    good = isinstance(data, dict)
                elif name == 'sessions':
                    good = isinstance(data, dict)
                elif name != 'case_playbooks':
                    good = isinstance(data, _expected_type(name))
                else:
                    good = True
                if good:
                    shutil.copy2(cand, fp)
                    return cand.name
            return None

        for name, fp in files.items():
            if fp is None or name == 'case_playbooks':
                continue
            if _is_good(fp, name):
                continue
            if not fp.exists():
                # Missing file is OK: it will be recreated lazily. No restore.
                continue
            print(f'  REPAIR {name}: corrupt or wrong shape, restoring backup...')
            baked = _restore(fp, name)
            if baked is not None:
                restored.append((name, baked))
            else:
                print(f'  WARN {name}: corrupt and no usable backup found')
        if restored:
            print('  Restored from backup: ' + ', '.join(f'{n} <- {b}' for n, b in restored))
        else:
            print('  All files parse OK, no data loss detected.')
        return restored

    # Automatic playbooks — learn effective follow-up steps from how cases
    # actually get solved. Defaults seed every case type; learned steps come
    # from subtasks other agents marked done on CLOSED cases, so patterns
    # improve every time a case is shared and resolved.
    DEFAULT_PLAYBOOKS = {
        'General Inquiry': ['Reply to the customer with the requested info', 'Log the answer in the case notes', 'Set a follow-up date'],
        'Bidding/Buy Now': ['Confirm VIN and auction with the customer', 'Place/confirm the bid', 'Charge the deposit', 'Send the auction result'],
        'Load Plan': ['Ask the customer for the ship date', 'Add the VIN to the load list', 'Confirm the vessel / ETD', 'Send the load confirmation'],
        'Damage Claim': ['Collect photos and documents', 'Submit the claim to the carrier', 'Track the claim', 'Confirm the payout to the customer'],
        'Receiver Name Change': ['Ask the customer for the new receiver details', 'Fill the name-change form', 'Send the fee quote', 'Submit and confirm the change'],
        'Payment/Finance': ['Send the payment reminder to the customer', 'Verify the wire receipt', 'Update the payment status', 'Confirm the payment to the team'],
        'Release/BL Request': ['Check the payment status', 'Prepare the Bill of Lading', 'Send the release confirmation', 'Save the BL copy'],
        'Value Added Service': ['Confirm which service (wrap/moisture/etc.)', 'Send the price quote', 'Schedule the service', 'Confirm when completed'],
        'Title Status': ['Check the title timeline at the auction', 'Request the title', 'Update the customer on the ETA', 'Set a follow-up date'],
        'Pickup Request': ['Get pickup location and time', 'Send the driver details', 'Confirm the pickup', 'Add the container number'],
        'Carfax Request': ['Request the Carfax report', 'Send the report to the customer', 'Log the report link'],
        'OTP Request': ['Confirm the OTP purpose', 'Send the OTP request', 'Track the OTP status'],
    }

    def compute_playbooks(self):
        """Learn per-case-type next-step playbooks from closed cases.
        Returns {steps: {type: [step,...]}, learned: {type: count}, total_solved}.
        Merges a static default list with the most frequent done-subtasks found
        on closed cases of the same type (minimum 2 sightings to count)."""
        customers = self.get_data('customers')
        if not isinstance(customers, dict):
            customers = {}
        subtasks = self.get_data('subtasks')
        if not isinstance(subtasks, dict):
            subtasks = {}

        counts = {}   # type -> {step: n}
        solved = {}   # type -> case count
        closed_cases = 0
        for cu in customers.values():
            if not isinstance(cu, dict):
                continue
            for v in (cu.get('vehicles') or {}).values():
                if not isinstance(v, dict):
                    continue
                for c in v.get('cases') or []:
                    if not isinstance(c, dict) or c.get('status') != 'Closed':
                        continue
                    closed_cases += 1
                    ctype = str(c.get('type') or 'General Inquiry')
                    solved[ctype] = solved.get(ctype, 0) + 1
                    if ctype not in counts:
                        counts[ctype] = {}
                    seen = set()
                    for s in (subtasks.get(c.get('id')) or []):
                        if not isinstance(s, dict) or not s.get('done'):
                            continue
                        step = str(s.get('text') or '').strip()
                        if not step or step in seen:
                            continue
                        seen.add(step)
                        counts[ctype][step] = counts[ctype].get(step, 0) + 1

        steps = {}
        for ctype in set(list(counts.keys()) + list(self.DEFAULT_PLAYBOOKS.keys())):
            learned = [s for s, n in counts.get(ctype, {}).items() if n >= 2]
            learned.sort(key=lambda s: -counts[ctype][s])
            merged = list(learned)
            for s in (self.DEFAULT_PLAYBOOKS.get(ctype) or []):
                if s not in merged:
                    merged.append(s)
            steps[ctype] = merged

        playbooks = {
            'steps': steps,
            'learned': {k: len(v) for k, v in counts.items()},
            'evidence': {k: dict(v) for k, v in counts.items()},
            'solved': solved,
            'total_solved': closed_cases,
            'updated': datetime.now().isoformat(),
        }
        self._save(self.case_playbooks_file, playbooks)
        return playbooks

    # ------------------------------------------------------------------
    # Shared Bayesian learning model
    # ------------------------------------------------------------------
    def merge_bayesian(self, incoming):
        """Merge one browser's cumulative model into the shared model.

        Counts merge with max(); a browser always sends its full cumulative
        counts, so max() is idempotent: retries and double clicks cannot
        inflate the training data. History is unioned by
        (time, text, category) and capped. Rules live in learning.py.
        """
        with self.DATA_LOCK:
            existing = self.get_data('bayesian') or {}
            if _LEARNING_ENGINE:
                merged = _merge_bayes_models(existing, incoming)
            else:  # pragma: no cover - defensive fallback
                merged = incoming if isinstance(incoming, dict) else {}
            self._save(self._file_for('bayesian'), merged)
        return merged

    def reset_bayesian(self):
        """Clear the shared classifier for everyone (admin only at the API).

        The returned resetAt timestamp is an epoch: browsers that still hold
        pre-reset counts cannot merge them back in.
        """
        stamp = datetime.now().isoformat()
        with self.DATA_LOCK:
            self._save(self._file_for('bayesian'), {'resetAt': stamp})
        return {'resetAt': stamp}

    def get_stats(self):
        customers = self.get_data('customers')
        active = 0
        urgent = 0
        today = datetime.now().strftime('%Y-%m-%d')
        today_count = 0
        total = 0
        if isinstance(customers, dict):
            for cu in customers.values():
                if isinstance(cu, dict):
                    vehicles = cu.get('vehicles', {})
                    for v in vehicles.values():
                        for c in v.get('cases', []):
                            total += 1
                            if c.get('status') == 'Open':
                                active += 1
                                if c.get('priority') == 'Urgent':
                                    urgent += 1
                            if c.get('createdAt', '').startswith(today):
                                today_count += 1
        return {'pending': active, 'urgent': urgent, 'today': today_count, 'total': total}


# ============================================================
# HTTP HANDLER
# ============================================================

class CRMHandler(SimpleHTTPRequestHandler):
    """HTTP handler for CRM server."""

    data_manager = DataManager()
    _login_attempts = {}
    _login_lock = threading.Lock()
    _account_failures = {}
    ACCOUNT_MAX_FAILS = 5
    ACCOUNT_WINDOW_SECONDS = 600
    ACCOUNT_LOCK_SECONDS = 300

    @classmethod
    def _cors_origin(cls, headers):
        """Return the reflected Origin if it is allowed, else None."""
        origin = headers.get('Origin', '')
        return origin if origin in ALLOWED_ORIGINS else None

    def _origin_ok(self):
        """Reject cross-site state-changing requests.

        Same-origin and allow-listed origins pass. Requests without an Origin
        header (curl, health checks, server-side tools) are allowed because the
        bearer token is still required.
        """
        origin = self.headers.get('Origin', '')
        if not origin:
            return True
        if origin in ALLOWED_ORIGINS:
            return True
        try:
            parsed = urllib.parse.urlparse(origin)
            host = self.headers.get('Host', '')
            return parsed.scheme in ('http', 'https') and parsed.netloc == host
        except Exception:
            return False

    def _client_ip(self):
        """Peer address, or the first proxy hop when CRM_TRUST_PROXY=1.

        Only enable proxy trust when the app is bound to loopback behind a
        reverse proxy; otherwise a LAN client can spoof the header.
        """
        peer = self.client_address[0] if self.client_address else 'unknown'
        if os.environ.get('CRM_TRUST_PROXY') == '1':
            fwd = (self.headers.get('X-Forwarded-For') or '').split(',')[0].strip()
            if fwd:
                return fwd
        return peer

    def _account_locked(self, username):
        key = (username or '').strip().lower()
        now = time.time()
        with self._login_lock:
            rec = self._account_failures.get(key)
            if not rec:
                return 0
            return max(0.0, float(rec.get('locked_until') or 0) - now)

    def _rate_limit_ok(self, username=''):
        """True if this IP/account has not exceeded the failure limits."""
        ip = self._client_ip()
        now = time.time()
        with self._login_lock:
            count, first = self._login_attempts.get(ip, (0, now))
            if now - first > 60:
                self._login_attempts[ip] = (0, now)
                count = 0
            if count >= 5:
                return False
        return self._account_locked(username) <= 0

    def _record_failed_login(self, username=''):
        """Record one failure. Returns True when the account is now locked."""
        ip = self._client_ip()
        key = (username or '').strip().lower()
        now = time.time()
        with self._login_lock:
            count, first = self._login_attempts.get(ip, (0, now))
            if now - first > 60:
                count, first = 0, now
            self._login_attempts[ip] = (count + 1, first)

            rec = self._account_failures.get(key) or {'count': 0, 'first': now,
                                                      'locked_until': 0}
            if now - float(rec.get('first') or now) > self.ACCOUNT_WINDOW_SECONDS:
                rec = {'count': 0, 'first': now, 'locked_until': 0}
            rec['count'] = int(rec.get('count') or 0) + 1
            locked = False
            if rec['count'] >= self.ACCOUNT_MAX_FAILS:
                rec['locked_until'] = now + self.ACCOUNT_LOCK_SECONDS
                rec['count'] = 0
                rec['first'] = now
                locked = True
            self._account_failures[key] = rec
            return locked

    def _clear_login_attempts(self, username=''):
        ip = self._client_ip()
        key = (username or '').strip().lower()
        with self._login_lock:
            self._login_attempts.pop(ip, None)
            self._account_failures.pop(key, None)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)

        # API routes
        if parsed.path.startswith('/api/'):
            self.handle_api(parsed)
            return

        # Serve HTML files
        if parsed.path == '/' or parsed.path == '/index.html':
            self.serve_file(HTML_DIR / 'index.html', 'text/html')
        elif parsed.path.endswith('.js'):
            target = self._confine(HTML_DIR, parsed.path)
            if target is None:
                self.send_error(403)
                return
            self.serve_file(target, 'application/javascript')
        elif parsed.path.endswith('.css'):
            target = self._confine(HTML_DIR, parsed.path)
            if target is None:
                self.send_error(403)
                return
            self.serve_file(target, 'text/css')
        elif parsed.path.endswith('.json'):
            # Never serve raw data files: users.json holds PIN hashes and
            # sessions.json live tokens. The UI reads data only via /api/*.
            self.send_error(404)
        elif parsed.path.startswith('/invoice_templates/'):
            # Logos, flyers and the title-confirmation artwork used by print
            # layouts. Public read-only assets, no auth needed in a print tab.
            rel = parsed.path[len('/invoice_templates/'):]
            target = self._confine(BASE_DIR / 'invoice_templates', rel)
            if target is None:
                self.send_error(403)
                return
            self.serve_file(target, self._image_type(target))
        elif parsed.path.startswith('/assets/'):
            target = self._confine(HTML_DIR, parsed.path)
            if target is None:
                self.send_error(403)
                return
            self.serve_file(target, self._image_type(target))
        else:
            self.send_error(404)

    @staticmethod
    def _image_type(path: Path):
        """Content type for a static asset; fall back to octet-stream."""
        suffix = path.suffix.lower()
        return {
            '.png': 'image/png',
            '.jpg': 'image/jpeg',
            '.jpeg': 'image/jpeg',
            '.webp': 'image/webp',
            '.gif': 'image/gif',
            '.svg': 'image/svg+xml',
            '.ico': 'image/x-icon',
        }.get(suffix, 'application/octet-stream')

    @staticmethod
    def _confine(base: Path, url_path: str):
        """Resolve url_path under base, refusing anything that escapes it."""
        rel = urllib.parse.unquote(url_path).lstrip('/')
        target = (base / rel).resolve()
        try:
            base_resolved = base.resolve()
        except OSError:
            return None
        if target == base_resolved or base_resolved in target.parents:
            return target
        return None

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)

        if parsed.path.startswith('/api/'):
            if not self._origin_ok():
                self.json_response({'error': 'cross-origin request refused'}, 403)
                return
            try:
                content_length = int(self.headers.get('Content-Length', 0) or 0)
            except (TypeError, ValueError):
                self.json_response({'error': 'invalid Content-Length'}, 400)
                return
            if content_length < 0 or content_length > MAX_BODY_BYTES:
                self.json_response({'error': 'request body too large'}, 413)
                return
            body = self.rfile.read(content_length) if content_length > 0 else b''

            try:
                data = json.loads(body) if body else {}
            except:
                data = {}

            self.handle_api_post(parsed, data)
            return

        self.send_error(404)

    def _require_auth(self):
        """Return session info if a valid X-Auth-Token header is present, else None."""
        token = self.headers.get('X-Auth-Token', '')
        return self.data_manager.get_session(token)

    def _authorize(self, method, path, session):
        """Enforce the permission matrix. Returns False after writing a 401/403."""
        if not AC:
            # Fail closed: without the matrix, only GET reads are allowed.
            if method.upper() != 'GET':
                self.json_response({'error': 'authorization unavailable'}, 503)
                return False
            return True
        permission = AC.required_permission(method, path)
        if permission is None:
            return True                      # /api/auth/login only
        if not session:
            self.json_response({'error': 'authentication required'}, 401)
            return False
        if permission == AC.AUTHENTICATED:
            return True
        if not AC.allowed(session.get('role'), permission):
            self.data_manager._record_audit(
                'Auth', 'DENIED %s %s for %s (needs %s)' % (
                    method.upper(), path, session.get('username', '?'), permission),
                session.get('username', ''))
            self.json_response({'error': 'forbidden',
                                'permission': permission}, 403)
            return False
        return True

    def handle_api(self, parsed):
        """Handle GET API requests."""
        path = parsed.path
        session = self._require_auth()

        if path in ('/api/auth/verify', '/api/auth/me', '/api/me'):
            if not session:
                self.json_response({'valid': False} if path == '/api/auth/verify'
                                   else {'error': 'authentication required'}, 401)
                return
            public = dict(session)
            public.pop('token', None)
            if path == '/api/auth/verify':
                public['valid'] = True
            self.json_response(public)
            return

        if not self._authorize('GET', path, session):
            return

        if path == '/api/stats':
            self.json_response(self.data_manager.get_stats())

        elif path == '/api/data/all':
            # Load all data at once
            names = ['customers','templates','complaints','subtasks','team_members',
                     'email_templates','recurring_tasks','tasks','meetings','error_log',
                     'compliance_log','satisfaction','audit_log','parse_history',
                     'bayesian','sla_settings','streak','last_backup','damage_claims',
                     'pending_replies','case_playbooks','settings','whatsapp_groups',
                     'deals']
            payload = self.data_manager.load_batch(names)
            payload['users'] = self.data_manager.list_users()
            payload['_customer_revs'] = self.data_manager.customer_revisions(payload.get('customers') or {})
            # The audit trail is append-only and can grow to AUDIT_LIMIT on disk.
            # Only ship the most recent window to the browser to keep page loads
            # light; the full history stays safe on the server and in backups.
            al = payload.get('audit_log')
            if isinstance(al, list) and len(al) > 1000:
                payload['audit_log'] = al[:1000]
            # Sensitive cross-user data is trimmed by permission. The audit
            # trail and the user list are not needed to work a case.
            if not (AC and AC.allowed(session.get('role'), 'users.manage')):
                payload.pop('users', None)
            if not (AC and AC.allowed(session.get('role'), 'audit.read')):
                payload['audit_log'] = []
            self.json_response(payload)

        elif path == '/api/audit/verify':
            self.json_response(self.data_manager.audit_chain_report())

        elif path == '/api/resolve':
            # Entity-first lookup: given any raw reference (VIN, container,
            # auction lot, case id, customer name) return everything it
            # connects to. This is what lets the UI show the whole picture in
            # one shot instead of three disconnected searches.
            query = urllib.parse.parse_qs(parsed.query).get('q', [''])[0]
            self.json_response(self._resolve_entity(query))

        elif path.startswith('/api/data/'):
            name = path.split('/')[-1]
            data = self.data_manager.get_data(name)
            if data is not None:
                self.json_response(data)
            else:
                self.send_error(404)

        elif path == '/api/backup':
            session = self._require_auth()
            if not session or session.get('role') != 'admin':
                self.json_response({'error': 'admin only'}, 403)
                return
            result = self.data_manager.auto_backup()
            result['success'] = bool(result.get('ok'))
            self.json_response(result, 200 if result.get('success') else 500)

        elif path == '/api/backup/status':
            session = self._require_auth()
            if not session or session.get('role') != 'admin':
                self.json_response({'error': 'admin only'}, 403)
                return
            self.json_response(self.data_manager.backup_status())

        elif path == '/api/backup/verify':
            session = self._require_auth()
            if not session or session.get('role') != 'admin':
                self.json_response({'error': 'admin only'}, 403)
                return
            name = urllib.parse.parse_qs(parsed.query).get('name', [''])[0]
            if name:
                target = self.data_manager.snapshot_dir() / Path(name).name
                self.json_response(self.data_manager.verify_snapshot(target))
            else:
                self.json_response(self.data_manager.verify_latest_snapshot())

        elif path == '/api/tasks/reminders':
            self.json_response(self._task_reminders())

        elif path == '/api/tasks/stats':
            self.json_response(self._task_stats())

        elif path == '/api/playbooks':
            self.json_response(self.data_manager.compute_playbooks())

        elif path == '/api/backups':
            self.json_response(self.data_manager.list_backups())

        elif path == '/api/storage/policy':
            self.json_response(self._storage_config())

        elif path == '/api/jobs':
            if job_rules is None:
                self.json_response({'error': 'job module unavailable'}, 503)
                return
            params = urllib.parse.parse_qs(parsed.query)
            def _p(key, default=''):
                return (params.get(key, [default])[0] or default).strip()
            archived_raw = _p('archived', '0').lower()
            payload = self.data_manager.jobs_list(
                q=_p('q'),
                tag=_p('tag').lower(),
                status=_p('status').lower(),
                assignee=_p('assignee'),
                include_archived=archived_raw in ('1', 'true', 'yes', 'all'),
                limit=_p('limit', '200'),
                offset=_p('offset', '0'),
            )
            if payload is None:
                self.json_response({'error': 'job module unavailable'}, 503)
                return
            self.json_response(payload)

        elif path.startswith('/api/jobs/'):
            job_id = urllib.parse.unquote(path[len('/api/jobs/'):]).strip('/')
            job = self.data_manager.jobs_get(job_id)
            if not job:
                self.json_response({'error': 'job not found'}, 404)
                return
            self.json_response({'job': job})

        elif path == '/api/deals':
            deals = self.data_manager.get_data('deals') or []
            if not isinstance(deals, list):
                deals = []
            params = urllib.parse.parse_qs(parsed.query)
            q = (params.get('q', [''])[0] or '').strip()
            customer = (params.get('customer', [''])[0] or '').strip()
            needle = customer or q
            matched = [d for d in deals if isinstance(d, dict) and _deal_matches(d, needle)]
            self.json_response({'deals': matched[:500], 'count': len(matched),
                                'total': len(deals)})

        elif path == '/api/policies':
            stored = self.data_manager.get_data('policies') or []
            custom = isinstance(stored, list) and len(stored) > 0 and stored != DEFAULT_POLICIES
            sections = stored if custom else DEFAULT_POLICIES
            self.json_response({
                'sections': sections,
                'defaults': DEFAULT_POLICIES,
                'custom': custom,
                'count': len(sections),
            })

        elif path == '/api/policy-rules':
            if not _POLICY_RULES:
                self.json_response({'error': 'policy rules module unavailable'}, 500)
                return
            rules = self.data_manager.policy_rules_read()
            report = self.data_manager.policy_rules_report() or {}
            self.json_response({
                'rules': rules,
                'count': len(rules),
                'summary': report.get('summary') or {},
            })

        elif path == '/api/policy-rules/report':
            if not _POLICY_RULES:
                self.json_response({'error': 'policy rules module unavailable'}, 500)
                return
            self.json_response(self.data_manager.policy_rules_report())

        elif path == '/api/title-codes':
            if not _TITLE_CODES:
                self.json_response({'error': 'title code module unavailable'}, 500)
                return
            self.json_response({
                'exportable': TC.EXPORTABLE,
                'nonExportable': TC.NON_EXPORTABLE,
                'counts': {
                    'exportable': len(TC.EXPORTABLE),
                    'nonExportable': len(TC.NON_EXPORTABLE),
                },
                'charges': TC.CHARGES,
                'notes': TC.NOTES,
                'updated': TC.UPDATED,
            })

        else:
            self.send_error(404)

    def _storage_config(self):
        """Read the storage policy from settings.json with safe defaults."""
        try:
            settings = self.data_manager.get_data('settings') or {}
            st = settings.get('storage') if isinstance(settings, dict) else None
            if not isinstance(st, dict):
                st = {}
            return {
                'freeBusinessDays': int(st.get('freeBusinessDays', DEFAULT_FREE_BUSINESS_DAYS)),
                'dailyRate': float(st.get('dailyRate', DEFAULT_DAILY_RATE) or 0),
                'holidays': st.get('holidays') or [],
            }
        except Exception:
            return {'freeBusinessDays': DEFAULT_FREE_BUSINESS_DAYS,
                    'dailyRate': DEFAULT_DAILY_RATE, 'holidays': []}

    def _would_wipe_customers(self, new_payload):
        """Return True if replacing customers with new_payload would wipe >90% of data."""
        try:
            current = self.data_manager.get_data('customers') or {}
            if not isinstance(current, dict) or not isinstance(new_payload, dict):
                return False
            cur_keys = sum(len(cu.get('vehicles', {})) for cu in current.values())
            new_keys = sum(len(cu.get('vehicles', {})) for cu in new_payload.values())
            if cur_keys > 0 and new_keys < cur_keys * 0.1:
                return True
            if len(current) > 5 and len(new_payload) < len(current) * 0.1:
                return True
        except Exception:
            pass
        return False

    def handle_api_post(self, parsed, data):
        """Handle POST API requests."""
        path = parsed.path

        if path == '/api/auth/login':
            username = (data.get('username') or '').strip()
            pin = data.get('pin') or ''
            ip = self._client_ip()
            if not self._rate_limit_ok(username):
                self.json_response({'success': False,
                    'error': 'Too many attempts. Try again in a few minutes.'}, 429)
                return
            session = self.data_manager.verify_pin(username, pin)
            if not session:
                locked = self._record_failed_login(username)
                self.data_manager._record_audit(
                    'Auth', 'FAILED login for %s from %s' % (username or '?', ip),
                    'system')
                if locked:
                    self.data_manager._record_audit(
                        'Auth', 'Account %s locked for %d minutes' % (
                            username or '?', self.ACCOUNT_LOCK_SECONDS // 60),
                        'system')
                    self.json_response({'success': False,
                        'error': 'Too many attempts. Try again in a few minutes.'}, 429)
                    return
                self.json_response({'success': False, 'error': 'Invalid username or PIN'}, 401)
                return
            self._clear_login_attempts(username)
            token = self.data_manager.issue_token(session['username'], session['role'], ip)
            issued = self.data_manager.get_session(token) or {}
            permissions = AC.permissions_for(session['role']) if AC else []
            self.data_manager._record_audit('Auth', session['username'] + ' logged in',
                                            session['username'])
            self.json_response({'success': True, 'token': token,
                                'username': session['username'],
                                'role': session['role'],
                                'permissions': permissions,
                                'expires': issued.get('expires', 0),
                                'idleExpires': issued.get('idleExpires', 0)})
            return

        elif path == '/api/auth/logout':
            token = self.headers.get('X-Auth-Token', '')
            session = self._require_auth()
            self.data_manager.revoke_token(token)
            if session:
                self.data_manager._record_audit(
                    'Auth', session.get('username', '') + ' logged out',
                    session.get('username', ''))
            self.json_response({'success': True})
            return

        elif path == '/api/auth/add_user':
            session = self._require_auth()
            if not session:
                self.json_response({'error': 'authentication required'}, 401)
                return
            if session['role'] != 'admin':
                self.json_response({'error': 'admin only'}, 403)
                return
            username = (data.get('username') or '').strip()
            pin = str(data.get('pin') or '')
            role = str(data.get('role') or 'agent').strip().lower()
            if role == 'user':
                role = 'agent'
            if AC and role not in AC.ASSIGNABLE_ROLES:
                self.json_response({'success': False, 'error': 'Unknown role'}, 400)
                return
            ok, msg = self.data_manager.add_user(username, pin, role)
            if ok:
                self.data_manager._record_audit('Auth', session['username'] + ' added user ' + username + ' (' + role + ')', session['username'])
            else:
                self.data_manager._record_audit('Auth', session['username'] + ' FAILED add user ' + username + ':' + msg, session['username'])
            self.json_response({'success': ok, 'message': msg, 'users': self.data_manager.list_users()})
            return

        elif path == '/api/auth/remove_user':
            session = self._require_auth()
            if not session:
                self.json_response({'error': 'authentication required'}, 401)
                return
            if session['role'] != 'admin':
                self.json_response({'error': 'admin only'}, 403)
                return
            username = (data.get('username') or '').strip()
            ok, msg = self.data_manager.remove_user(username)
            if ok:
                self.data_manager._record_audit('Auth', session['username'] + ' removed user ' + username, session['username'])
            else:
                self.data_manager._record_audit('Auth', session['username'] + ' FAILED remove user ' + username + ':' + msg, session['username'])
            self.json_response({'success': ok, 'message': msg, 'users': self.data_manager.list_users()})
            return

        elif path == '/api/auth/list_users':
            session = self._require_auth()
            if not session:
                self.json_response({'error': 'authentication required'}, 401)
                return
            if session['role'] != 'admin':
                self.json_response({'error': 'admin only'}, 403)
                return
            self.json_response({'success': True, 'users': self.data_manager.list_users()})
            return

        elif path == '/api/auth/change_pin':
            session = self._require_auth()
            if not session:
                self.json_response({'error': 'authentication required'}, 401)
                return
            new_pin = str(data.get('newPin') or '')
            if len(new_pin) < PIN_MIN_LENGTH:
                self.json_response({'success': False, 'error': 'PIN too short (min %d characters)' % PIN_MIN_LENGTH}, 400)
                return
            ok, msg = self.data_manager.change_pin(session['username'], new_pin)
            self.data_manager._record_audit('Auth', session['username'] + ' changed own PIN', session['username'])
            self.json_response({'success': ok, 'message': msg})
            return

        elif path == '/api/auth/admin_reset_pin':
            session = self._require_auth()
            if not session:
                self.json_response({'error': 'authentication required'}, 401)
                return
            if session['role'] != 'admin':
                self.json_response({'error': 'admin only'}, 403)
                return
            username = (data.get('username') or '').strip()
            new_pin = str(data.get('newPin') or '')
            if len(new_pin) < PIN_MIN_LENGTH:
                self.json_response({'success': False, 'error': 'PIN too short (min %d characters)' % PIN_MIN_LENGTH}, 400)
                return
            ok, msg = self.data_manager.change_pin(username, new_pin)
            self.data_manager._record_audit('Auth', session['username'] + ' reset PIN for ' + username, session['username'])
            self.json_response({'success': ok, 'message': msg})
            return

        session = self._require_auth()
        if not self._authorize('POST', path, session):
            return

        if path == '/api/storage/analyze':
            cfg = self._storage_config()
            result = analyze_storage(
                data.get('paymentDate') or data.get('payment_date'),
                data.get('storageStart') or data.get('storage_start'),
                data.get('storageEnd') or data.get('storage_end'),
                data.get('dailyRate', cfg['dailyRate']),
                data.get('holidays', cfg['holidays']),
                data.get('freeBusinessDays', cfg['freeBusinessDays']),
            )
            self.json_response(result)
            return

        if path == '/api/storage/policy':
            if session.get('role') != 'admin':
                self.json_response({'error': 'admin only'}, 403)
                return
            settings = self.data_manager.get_data('settings') or {}
            if not isinstance(settings, dict):
                settings = {}
            try:
                free_days = int(data.get('freeBusinessDays', DEFAULT_FREE_BUSINESS_DAYS) or DEFAULT_FREE_BUSINESS_DAYS)
                rate = float(data.get('dailyRate') or 0)
            except Exception:
                self.json_response({'error': 'freeBusinessDays and dailyRate must be numbers'}, 400)
                return
            settings['storage'] = {
                'freeBusinessDays': max(0, free_days),
                'dailyRate': max(0.0, rate),
                'holidays': [str(h) for h in (data.get('holidays') or [])][:366],
            }
            self.data_manager.save_data('settings', settings)
            self.data_manager._record_audit('Settings', 'Storage policy updated', session.get('username', ''))
            self.json_response({'success': True, 'storage': settings['storage']})
            return

        if path == '/api/policies':
            if session.get('role') != 'admin':
                self.json_response({'error': 'admin only'}, 403)
                return
            if not _POLICIES:
                self.json_response({'error': 'policies module unavailable'}, 500)
                return
            if data.get('reset'):
                # Reset one section (or all) back to the shipped defaults.
                wanted = data.get('reset')
                if wanted is True or wanted == 'all':
                    sections = [dict(s) for s in DEFAULT_POLICIES]
                else:
                    keep = {str(i) for i in (wanted if isinstance(wanted, list) else [wanted])}
                    current = self.data_manager.get_data('policies') or []
                    current = current if isinstance(current, list) else []
                    merged = []
                    for section in current:
                        if section.get('id') in keep:
                            default = next((d for d in DEFAULT_POLICIES
                                            if d['id'] == section['id']), None)
                            merged.append(dict(default) if default else section)
                        else:
                            merged.append(section)
                    present = {s.get('id') for s in merged}
                    merged.extend(dict(d) for d in DEFAULT_POLICIES if d['id'] not in present)
                    sections = merged
            else:
                sections, err = clean_policies(data.get('sections'))
                if err:
                    self.json_response({'error': err}, 400)
                    return
            self.data_manager.save_data('policies', sections)
            self.data_manager._record_audit(
                'Policies', 'Policy text updated (%d sections)' % len(sections),
                session.get('username', ''))
            self.json_response({'success': True, 'sections': sections,
                                'count': len(sections)})
            return

        if path == '/api/policy-rules':
            if not _POLICY_RULES:
                self.json_response({'error': 'policy rules module unavailable'}, 500)
                return
            rules, err = self.data_manager.policy_rules_save(
                data.get('rules'), session.get('username', ''))
            if err:
                self.json_response({'error': err}, 400)
                return
            self.data_manager._record_audit(
                'Policy reminders',
                'Saved %d reminder(s)' % len(rules), session.get('username', ''))
            report = self.data_manager.policy_rules_report() or {}
            self.json_response({
                'success': True,
                'rules': rules,
                'count': len(rules),
                'summary': report.get('summary') or {},
            })
            return

        if path == '/api/policy-rules/match':
            if not _POLICY_RULES:
                self.json_response({'error': 'policy rules module unavailable'}, 500)
                return
            result = self.data_manager.policy_rules_match(
                data if isinstance(data, dict) else {})
            self.json_response(result or {'matches': [], 'checked': 0})
            return

        if path == '/api/policy-rules/used':
            if not _POLICY_RULES:
                self.json_response({'error': 'policy rules module unavailable'}, 500)
                return
            ids = data.get('ids')
            if not isinstance(ids, list):
                self.json_response({'error': 'ids must be a list'}, 400)
                return
            updated = self.data_manager.policy_rules_use(
                ids, data.get('caseId') or '', data.get('customer') or '')
            if updated is None:
                self.json_response({'error': 'policy rules module unavailable'}, 500)
                return
            self.json_response({'success': True, 'count': len(ids)})
            return

        if path == '/api/jobs/duplicates':
            result = self.data_manager.jobs_duplicates(
                data if isinstance(data, dict) else {},
                data.get('excludeId') if isinstance(data, dict) else '')
            if result is None:
                self.json_response({'error': 'job module unavailable'}, 503)
                return
            self.json_response({'duplicates': result, 'count': len(result)})
            return

        if path == '/api/jobs':
            job, error = self.data_manager.jobs_create(data, session.get('username', ''))
            if error:
                self.json_response({'error': error},
                                   job_rules.friendly_error(error) if job_rules else 400)
                return
            self.data_manager._record_audit(
                'Job', 'Created %s: %s' % (job['id'], job['title'][:60]),
                session.get('username', ''))
            self.json_response({'success': True, 'job': job}, 201)
            return

        if path == '/api/jobs/update':
            job, error, conflict = self.data_manager.jobs_update(
                data, session.get('username', ''))
            if error == 'conflict':
                self.json_response({'error': 'This note changed since you opened it. '
                                             'Reload it and try again.',
                                    'job': conflict}, 409)
                return
            if error:
                code = 404 if error == 'job not found' else 400
                self.json_response({'error': error}, code)
                return
            self.data_manager._record_audit(
                'Job', 'Updated %s: %s' % (job['id'], job['title'][:60]),
                session.get('username', ''))
            self.json_response({'success': True, 'job': job})
            return

        if path == '/api/jobs/delete':
            deleted, error = self.data_manager.jobs_delete(
                data.get('id'), session.get('username', ''))
            if error:
                self.json_response({'error': error},
                                   404 if error == 'job not found' else 400)
                return
            self.data_manager._record_audit(
                'Job', 'Deleted %s' % deleted['id'], session.get('username', ''))
            self.json_response({'success': True, 'deleted': deleted['id']})
            return

        if path == '/api/jobs/bulk':
            saved, error, kept = self.data_manager.jobs_bulk(
                data.get('ids'), data.get('action'), data.get('value'),
                session.get('username', ''))
            if error:
                self.json_response({'error': error}, 400)
                return
            self.data_manager._record_audit(
                'Job', 'Bulk %s on %d note(s)' % (data.get('action'), len(saved or [])),
                session.get('username', ''))
            self.json_response({'success': True, 'jobs': saved or [],
                                'total': len(kept or [])})
            return

        if path == '/api/deals':
            # Create/update one deal, bulk-import a list, or delete by id.
            raw_list = data.get('deals') if isinstance(data.get('deals'), list) else None
            if raw_list is None:
                if data.get('delete'):
                    delete_id = str(data.get('delete')).strip()
                    with self.data_manager.DATA_LOCK:
                        deals = self.data_manager.get_data('deals') or []
                        kept = [d for d in deals
                                if not (isinstance(d, dict) and str(d.get('id')) == delete_id)]
                        if len(kept) == len(deals):
                            self.json_response({'error': 'deal not found'}, 404)
                            return
                        self.data_manager.save_data('deals', kept)
                    self.data_manager._record_audit(
                        'Deal', 'Deleted deal %s' % delete_id,
                        session.get('username', ''))
                    self.json_response({'success': True, 'deleted': delete_id})
                    return
                raw_list = [data]

            with self.data_manager.DATA_LOCK:
                deals = self.data_manager.get_data('deals') or []
                if not isinstance(deals, list):
                    deals = []
                by_id = {str(d.get('id')): d for d in deals if isinstance(d, dict)}
                saved, errors = [], []
                for raw in raw_list:
                    existing = None
                    if isinstance(raw, dict) and raw.get('id'):
                        existing = by_id.get(str(raw.get('id')))
                    deal, err = _clean_deal(raw, existing)
                    if err:
                        errors.append(err)
                        continue
                    # Upsert by id; also replace the same reference+customer so
                    # re-importing the source emails cannot duplicate a deal.
                    replacement = None
                    for idx, old in enumerate(deals):
                        if not isinstance(old, dict):
                            continue
                        if old.get('id') == deal['id'] or (
                                old.get('reference') == deal['reference']
                                and old.get('customer') == deal['customer']):
                            replacement = idx
                            break
                    if replacement is None:
                        deals.append(deal)
                    else:
                        deal['createdAt'] = deals[replacement].get('createdAt') \
                            or deal.get('createdAt')
                        deals[replacement] = deal
                    by_id[deal['id']] = deal
                    saved.append(deal)
                if saved:
                    self.data_manager.save_data('deals', deals)
            if errors and not saved:
                self.json_response({'error': '; '.join(errors)}, 400)
                return
            if saved:
                self.data_manager._record_audit(
                    'Deal', 'Saved %d deal(s): %s' % (
                        len(saved), ', '.join(d.get('customer', '') for d in saved[:5])),
                    session.get('username', ''))
            self.json_response({'success': True, 'saved': saved, 'errors': errors})
            return

        if path == '/api/data/save':
            # Save single data type
            name = data.get('name')
            payload = data.get('data')
            if name == 'audit_log':
                trail = self.data_manager.merge_audit_log(payload, session.get('username', ''))
                self.json_response({'success': True, 'size': len(trail) if isinstance(trail, list) else 0})
            elif name and payload is not None:
                if AC and not AC.data_key_allowed(session.get('role'), name):
                    self.json_response({'error': 'forbidden',
                                        'permission': AC.data_key_permission(name)}, 403)
                    return
                if name == 'customers' and self._would_wipe_customers(payload):
                    self.json_response({'success': False,
                        'message': 'Blocked: customers payload is drastically smaller '
                                   'than the server copy. Use /api/data/save_all or '
                                   '/api/customers/delete (admin) for targeted removal.'}, 409)
                elif name == 'customers':
                    base_revs = data.get('_customer_revs', data.get('customer_revs'))
                    conflicts, revs = self.data_manager.save_customers_checked(payload, base_revs)
                    self.json_response({'success': True, 'conflicts': conflicts,
                                        'customer_revs': revs})
                else:
                    self.data_manager.save_data(name, payload)
                    self.json_response({'success': True})
            else:
                self.send_error(400)

        elif path == '/api/data/save_batch':
            # Save multiple data types at once
            if isinstance(data, dict):
                to_save = dict(data)
                base_revs = to_save.pop('_customer_revs', None)
                to_save.pop('customer_revs', None)
                to_save.pop('users', None)
                skipped = []
                if AC:
                    for key in list(to_save.keys()):
                        if not AC.data_key_allowed(session.get('role'), key):
                            to_save.pop(key, None)
                            skipped.append(key)
                if skipped:
                    self.data_manager._record_audit(
                        'Auth', 'Dropped keys from save_batch for %s: %s' % (
                            session.get('username', '?'), ', '.join(sorted(skipped))),
                        session.get('username', ''))
                if 'audit_log' in to_save:
                    to_save['audit_log'] = self.data_manager.merge_audit_log(
                        to_save['audit_log'], session.get('username', ''))
                if 'customers' in to_save and self._would_wipe_customers(to_save['customers']):
                    self.json_response({'success': False,
                        'message': 'Blocked: customers payload is drastically smaller '
                                   'than the server copy.'}, 409)
                else:
                    cust = to_save.pop('customers', None)
                    resp = {'success': True}
                    if cust is not None:
                        conflicts, revs = self.data_manager.save_customers_checked(cust, base_revs)
                        resp['conflicts'] = conflicts
                        resp['customer_revs'] = revs
                    if to_save:
                        self.data_manager.save_batch(to_save)
                    self.json_response(resp)
            else:
                self.send_error(400)

        elif path == '/api/data/save_all':
            # Save everything at once (full sync from frontend) - admin only
            if session.get('role') != 'admin':
                self.json_response({'error': 'admin only'}, 403)
                return
            allowed = ['customers','templates','complaints','subtasks','team_members',
                       'email_templates','recurring_tasks','tasks','meetings','error_log',
                       'compliance_log','satisfaction','audit_log','parse_history',
 'bayesian','sla_settings','streak','last_backup','damage_claims',
                        'pending_replies','containers','case_playbooks']
            to_save = {k: v for k, v in data.items() if k in allowed}
            base_revs = data.get('_customer_revs')
            if 'audit_log' in to_save:
                to_save['audit_log'] = self.data_manager.merge_audit_log(
                    to_save['audit_log'], session.get('username', ''))
            if 'customers' in to_save and self._would_wipe_customers(to_save['customers']):
                self.json_response({'success': False,
                    'message': 'Blocked: customers payload is drastically smaller '
                               'than the server copy.'}, 409)
            else:
                cust = to_save.pop('customers', None)
                resp = {'success': True, 'saved': list(data.keys() & set(allowed))}
                if cust is not None:
                    conflicts, revs = self.data_manager.save_customers_checked(cust, base_revs)
                    resp['conflicts'] = conflicts
                    resp['customer_revs'] = revs
                    resp['saved'] = [k for k in resp['saved'] if k != 'customers'] + ['customers']
                if to_save:
                    self.data_manager.save_batch(to_save)
                self.json_response(resp)

        elif path == '/api/backup':
            if session.get('role') != 'admin':
                self.json_response({'error': 'admin only'}, 403)
                return
            result = self.data_manager.auto_backup()
            result['success'] = bool(result.get('ok'))
            self.json_response(result, 200 if result.get('success') else 500)

        elif path == '/api/tasks/create':
            tasks = self._task_list()
            title = (data.get('title') or '').strip()
            if not title:
                self.send_error(400, 'Missing title')
                return
            linked = self._find_case(data.get('caseId') or '')
            task = {
                'id': 'TSK-' + str(int(datetime.now().timestamp() * 1000))[-6:],
                'title': title,
                'description': (data.get('description') or '').strip(),
                'assignee': (data.get('assignee') or 'Unassigned').strip(),
                'caseId': (data.get('caseId') or '').strip(),
                'custName': data.get('custName') or (linked['custName'] if linked else ''),
                'vin': data.get('vin') or (linked['vin'] if linked else ''),
                'priority': data.get('priority') or 'Normal',
                'dueDate': (data.get('dueDate') or '').strip(),
                'reminderMins': int(data.get('reminderMins') or 60),
                'status': 'Open',
                'createdAt': datetime.now().isoformat(),
                'completedAt': None,
                'reassignments': 0,
            }
            tasks.append(task)
            self._task_save(tasks)
            self.json_response({'success': True, 'task': task, 'tasks': tasks})

        elif path == '/api/tasks/update':
            tasks = self._task_list()
            tid = data.get('id')
            fields = data.get('fields') or {}
            found = None
            for t in tasks:
                if t.get('id') == tid:
                    found = t
                    break
            if not found:
                self.send_error(404, 'Task not found')
                return
            for k in ('title', 'description', 'assignee', 'caseId', 'priority', 'dueDate'):
                if k in fields:
                    found[k] = str(fields[k]).strip()
            if 'reminderMins' in fields:
                try:
                    found['reminderMins'] = int(fields['reminderMins'])
                except Exception:
                    pass
            if fields.get('caseId'):
                linked = self._find_case(fields['caseId'])
                if linked:
                    found['custName'] = linked['custName']
                    found['vin'] = linked['vin']
            self._task_save(tasks)
            self.json_response({'success': True, 'task': found, 'tasks': tasks})

        elif path == '/api/tasks/complete':
            tasks = self._task_list()
            tid = data.get('id')
            done = bool(data.get('done'))
            for t in tasks:
                if t.get('id') == tid:
                    t['status'] = 'Done' if done else 'Open'
                    t['completedAt'] = datetime.now().isoformat() if done else None
                    break
            else:
                self.send_error(404, 'Task not found')
                return
            self._task_save(tasks)
            self.json_response({'success': True, 'tasks': tasks})

        elif path == '/api/tasks/delete':
            tasks = self._task_list()
            tid = data.get('id')
            before = len(tasks)
            tasks = [t for t in tasks if t.get('id') != tid]
            if len(tasks) == before:
                self.send_error(404, 'Task not found')
                return
            self._task_save(tasks)
            self.json_response({'success': True, 'tasks': tasks})

        elif path == '/api/migrate':
            # Migrate localStorage data from browser to disk (admin only: bulk overwrite)
            if session.get('role') != 'admin':
                self.json_response({'error': 'admin only'}, 403)
                return
            if 'customers' in data and self._would_wipe_customers(data['customers']):
                self.json_response({'success': False,
                    'message': 'Blocked: customers payload is drastically smaller '
                               'than the server copy.'}, 409)
                return
            for key, value in data.items():
                self.data_manager.save_data(key, value)
            self.json_response({'success': True, 'migrated': list(data.keys())})

        elif path == '/api/playbooks/learn':
            # Recompute playbooks from the saved data (called whenever a case
            # is closed) and return the refreshed playbooks.
            playbooks = self.data_manager.compute_playbooks()
            self.json_response({'success': True, **playbooks})

        elif path == '/api/bayesian/merge':
            model = data.get('model') if isinstance(data, dict) else None
            if not isinstance(model, dict):
                self.json_response({'success': False,
                                    'error': 'model object required'}, 400)
                return
            merged = self.data_manager.merge_bayesian(model)
            self.json_response({'success': True, 'model': merged})

        elif path == '/api/bayesian/reset':
            if session.get('role') != 'admin':
                self.json_response({'success': False, 'error': 'admin only'}, 403)
                return
            epoch = self.data_manager.reset_bayesian()
            self.data_manager._record_audit(
                'Bayesian', 'Classifier reset', session.get('username', ''))
            self.json_response({'success': True, 'resetAt': epoch.get('resetAt', '')})

        elif path == '/api/backups/restore':
            if session.get('role') != 'admin':
                self.json_response({'error': 'admin only'}, 403)
                return
            ok, msg = self.data_manager.restore_backup(str(data.get('file') or ''), str(data.get('backup') or ''))
            if ok:
                self.json_response({'success': True, 'message': msg, 'backups': self.data_manager.list_backups()})
            else:
                self.json_response({'success': False, 'message': msg}, 400)

        elif path == '/api/case/delete':
            if session.get('role') != 'admin':
                self.json_response({'error': 'admin only'}, 403)
                return
            ok, msg = self.data_manager.delete_case(str(data.get('custName') or ''),
                                                    str(data.get('vin') or ''),
                                                    str(data.get('caseId') or ''),
                                                    session.get('username', ''))
            if ok:
                self.json_response({'success': True, 'message': msg,
                                    'customers': self.data_manager.get_data('customers'),
                                    'customer_revs': self.data_manager.customer_revisions()})
            else:
                self.json_response({'success': False, 'message': msg}, 400)

        elif path == '/api/customers/delete':
            if session.get('role') != 'admin':
                self.json_response({'error': 'admin only'}, 403)
                return
            ok, msg = self.data_manager.delete_customer(str(data.get('name') or ''),
                                                        session.get('username', ''))
            if ok:
                self.json_response({'success': True, 'message': msg,
                                    'customers': self.data_manager.get_data('customers'),
                                    'customer_revs': self.data_manager.customer_revisions()})
            else:
                self.json_response({'success': False, 'message': msg}, 400)

        else:
            self.send_error(404)

    def _https_active(self):
        conn = getattr(self, 'connection', None)
        if isinstance(conn, ssl.SSLSocket):
            return True
        return (self.headers.get('X-Forwarded-Proto', '') or '').lower() == 'https'

    def _security_headers(self):
        """Defence-in-depth headers for every response.

        The CSP keeps the current single-page app working (inline styles and
        handlers are part of the shipped UI) while blocking foreign script
        origins, framing and plugin content.
        """
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('X-Frame-Options', 'SAMEORIGIN')
        self.send_header('Referrer-Policy', 'no-referrer')
        self.send_header('Permissions-Policy',
                         'geolocation=(), camera=(), microphone=(), payment=()')
        self.send_header(
            'Content-Security-Policy',
            "default-src 'self'; "
            "img-src 'self' data: blob: https:; "
            "media-src 'self' blob:; "
            "style-src 'self' 'unsafe-inline'; "
            "script-src 'self' 'unsafe-inline' 'unsafe-eval'; "
            "connect-src 'self' https: wss:; "
            "font-src 'self' data:; "
            "frame-ancestors 'self'; base-uri 'self'; form-action 'self'")
        if self._https_active():
            self.send_header('Strict-Transport-Security',
                             'max-age=31536000; includeSubDomains')

    def serve_file(self, filepath: Path, content_type: str):
        """Serve a file."""
        if not filepath.exists():
            self.send_error(404)
            return
        try:
            self.send_response(200)
            if content_type.startswith('text/') or content_type in (
                    'application/javascript', 'application/json'):
                self.send_header('Content-Type', f'{content_type}; charset=utf-8')
            else:
                self.send_header('Content-Type', content_type)
            origin = self._cors_origin(self.headers)
            if origin:
                self.send_header('Access-Control-Allow-Origin', origin)
            self._security_headers()
            self.send_header('Cache-Control', 'no-cache')
            self.end_headers()
            with open(filepath, 'rb') as f:
                self.wfile.write(f.read())
        except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError):
            # Client closed the connection mid-download (refresh/abort); nothing to do.
            pass

    def json_response(self, data, status=200):
        """Send JSON response."""
        try:
            self.send_response(status)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            origin = self._cors_origin(self.headers)
            if origin:
                self.send_header('Access-Control-Allow-Origin', origin)
            self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
            self.send_header('Access-Control-Allow-Headers', 'Content-Type, X-Auth-Token')
            self._security_headers()
            self.send_header('Cache-Control', 'no-store')
            self.end_headers()
            self.wfile.write(json.dumps(data, ensure_ascii=False).encode('utf-8'))
        except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError):
            # Client closed the connection mid-response (refresh/abort); nothing to do.
            pass

    def do_OPTIONS(self):
        """Handle CORS preflight."""
        self.send_response(200)
        origin = self._cors_origin(self.headers)
        if origin:
            self.send_header('Access-Control-Allow-Origin', origin)
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type, X-Auth-Token')
        self._security_headers()
        self.end_headers()

    def log_message(self, format, *args):
        """Suppress default logging."""
        pass


# ============================================================
    # TASK API HELPERS
    # ============================================================

    def _resolve_entity(self, query):
        """Resolve one raw reference to everything connected to it.

        The UI's whole "copy a VIN, get the picture" behaviour lives here.
        A reference is classified with the shared pattern engine, then matched
        against registered vehicles, case ids, and customer names. Open AND
        closed cases are returned so nothing silently disappears.
        """
        q = (query or '').strip()
        out = {
            'query': q, 'kind': 'empty', 'valid': False,
            'refs': [], 'cases': [], 'customers': [], 'suggestion': None,
        }
        if not q:
            return out

        cls = classifyReference(q) if _PATTERN_ENGINE else ('free_ref', False)
        if isinstance(cls, tuple):
            kind, valid = cls
        else:
            kind, valid = 'free_ref', False
        out['kind'] = kind
        out['valid'] = bool(valid)

        customers = self.data_manager.get_data('customers')
        if not isinstance(customers, dict):
            customers = {}

        q_up = q.upper()
        q_lo = q.lower()

        # Case-id -> case index. A vehicle can point at cases that live on a
        # different vehicle through linkedCaseIds (one shipment, several VINs),
        # so those cases must travel with the reference or a search for the VIN
        # reports "0 total" even though the paperwork exists.
        case_index = {}
        for _cn, _cu in customers.items():
            if not isinstance(_cu, dict):
                continue
            for _ref, _v in (_cu.get('vehicles') or {}).items():
                if not isinstance(_v, dict):
                    continue
                for _c in (_v.get('cases') or []):
                    _cid = str(_c.get('id') or '').upper()
                    if _cid:
                        case_index[_cid] = _c

        for cn, cu in customers.items():
            if not isinstance(cu, dict):
                continue
            if q_lo in cn.lower():
                out['customers'].append({
                    'name': cn,
                    'vehicles': len(cu.get('vehicles') or {}),
                    'open': sum(
                        1 for v in (cu.get('vehicles') or {}).values()
                        for c in (v.get('cases') or []) if c.get('status') == 'Open'
                    ),
                })
            for ref, v in (cu.get('vehicles') or {}).items():
                if not isinstance(v, dict):
                    continue
                # A reference matches either as the vehicle key itself or as
                # the container recorded on the vehicle - a container is a
                # field, not a key, so without this a pasted container number
                # would resolve to nothing even though the cars are here.
                ctr = str(v.get('container') or '').upper()
                if not (q_up == ref.upper() or q_up in ref.upper()
                        or (ctr and (q_up == ctr or q_up in ctr))):
                    continue
                direct = list(v.get('cases') or [])
                linked = []
                for lid in (v.get('linkedCaseIds') or []):
                    hit = case_index.get(str(lid).upper())
                    if hit is not None and hit not in direct:
                        linked.append(hit)
                cases = direct + linked
                out['refs'].append({
                    'ref': ref,
                    'custName': cn,
                    'kind': (classifyReference(ref)[0] if _PATTERN_ENGINE else 'free_ref'),
                    'valid': bool(classifyReference(ref)[1]) if _PATTERN_ENGINE else False,
                    'container': v.get('container') or '',
                    'linkedCaseIds': v.get('linkedCaseIds') or [],
                    'open': sum(1 for c in cases if c.get('status') == 'Open'),
                    'total': len(cases),
                    'cases': cases,
                })
            for ref, v in (cu.get('vehicles') or {}).items():
                if not isinstance(v, dict):
                    continue
                for c in (v.get('cases') or []):
                    cid = str(c.get('id') or '')
                    ticket = str(c.get('ticketNo') or '')
                    if cid and (cid.upper() == q_up or q_up in cid.upper()
                                or (ticket and (ticket.upper() == q_up
                                                or q_up in ticket.upper()))):
                        out['cases'].append({
                            'id': cid, 'ticketNo': ticket,
                            'custName': cn, 'ref': ref,
                            'type': c.get('type'), 'status': c.get('status'),
                            'priority': c.get('priority'),
                            'followUpDate': c.get('followUpDate'),
                            'details': c.get('details', ''),
                            'assignedTo': c.get('assignedTo', ''),
                            'createdAt': c.get('createdAt'),
                        })

        # A case-ID hit should still show the vehicle it lives on, otherwise the
        # user sees the case but loses the car/customer context around it.
        if out['cases']:
            seen_refs = {r['ref'] for r in out['refs']}
            for c in out['cases']:
                cn, ref = c.get('custName'), c.get('ref')
                if not ref or ref in seen_refs:
                    continue
                seen_refs.add(ref)
                cu = customers.get(cn) or {}
                v = (cu.get('vehicles') or {}).get(ref) or {}
                cases = v.get('cases') or []
                cls = classifyReference(ref) if _PATTERN_ENGINE else ('free_ref', False)
                out['refs'].append({
                    'ref': ref, 'custName': cn, 'kind': cls[0], 'valid': bool(cls[1]),
                    'container': v.get('container') or '',
                    'linkedCaseIds': v.get('linkedCaseIds') or [],
                    'open': sum(1 for x in cases if x.get('status') == 'Open'),
                    'total': len(cases), 'cases': cases,
                })

        # Make the label honest: a query that only matched a case id or a
        # customer name is not a "free reference" - it is a case/customer hit.
        if out['cases'] and not out['customers']:
            out['kind'] = 'case'
        elif out['customers'] and not out['cases']:
            out['kind'] = 'customer'

        # If a typed customer name is not exact, offer the canonical record so
        # the user can jump straight to it instead of creating a duplicate.
        if not out['customers'] and _PATTERN_ENGINE:
            try:
                canon = canonicalCustomerName(q)
                for cn in customers:
                    if cn == canon and cn != q:
                        out['suggestion'] = cn
                        break
            except Exception:
                pass

        return out

    def _task_list(self):
        return self.data_manager.get_data('tasks')

    def _task_save(self, tasks):
        self.data_manager.save_data('tasks', tasks)

    def _find_case(self, case_id):
        """Return the first customer/vin/case matching case_id."""
        customers = self.data_manager.get_data('customers')
        if not isinstance(customers, dict):
            return None
        for cn, cu in customers.items():
            if not isinstance(cu, dict):
                continue
            for vin, v in (cu.get('vehicles') or {}).items():
                if not isinstance(v, dict):
                    continue
                for c in v.get('cases', []):
                    if c.get('id') == case_id:
                        return {'custName': cn, 'vin': vin, 'case': c}
        return None

    def _task_reminders(self):
        tasks = self._task_list()
        now = datetime.now()
        overdue = []
        due_soon = []
        for t in tasks:
            if t.get('status') == 'Done' or not t.get('dueDate'):
                continue
            try:
                due = datetime.fromisoformat(t['dueDate'].replace('Z', ''))
            except Exception:
                continue
            diff_min = (due - now).total_seconds() / 60.0
            if diff_min < 0:
                overdue.append(t)
            elif diff_min <= int(t.get('reminderMins') or 60):
                due_soon.append(t)
        overdue.sort(key=lambda x: x.get('dueDate', ''))
        due_soon.sort(key=lambda x: x.get('dueDate', ''))
        return {'overdue': overdue, 'dueSoon': due_soon}

    def _task_stats(self):
        tasks = self._task_list()
        now = datetime.now()
        by = {}
        for t in tasks:
            a = t.get('assignee') or 'Unassigned'
            if a not in by:
                by[a] = {'open': 0, 'done': 0, 'overdue': 0}
            if t.get('status') == 'Done':
                by[a]['done'] += 1
            else:
                by[a]['open'] += 1
                try:
                    due = datetime.fromisoformat((t.get('dueDate') or '').replace('Z', ''))
                    if due < now:
                        by[a]['overdue'] += 1
                except Exception:
                    pass
        return by


# ============================================================
# SERVER
# ============================================================

def _get_local_ip() -> str:
    """Return this machine's LAN IP address (e.g. 192.168.1.5)."""
    import socket
    try:
        # Connect to a public address — doesn't actually send data,
        # just forces the OS to pick the right outbound interface.
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(('8.8.8.8', 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return '127.0.0.1'


def start_server(port=8080):
    """Start the CRM server.

    Environment:
      CRM_HOST       bind address (default 0.0.0.0 for LAN use; use 127.0.0.1
                     when a reverse proxy terminates TLS)
      CRM_TLS_CERT   path to a PEM certificate; enables native HTTPS with CRM_TLS_KEY
      CRM_TLS_KEY    path to the matching PEM private key
      CRM_NO_BROWSER set to 1 to skip opening a local browser tab
    """
    host = (os.environ.get('CRM_HOST') or '0.0.0.0').strip()
    dm = DataManager()
    dm.ensure_users_seeded()
    dm.integrity_check()
    backup_state = dm.backup_status()
    if backup_state.get('stale'):
        last = (backup_state.get('last') or {}).get('time') or 'never'
        print(f"  [Backup] WARNING: no complete snapshot in the last "
              f"{backup_state.get('max_age_hours')} hours (last: {last}).")
        print(f"  [Backup] Target: {backup_state.get('target')}  "
              f"(set CRM_BACKUP_DIR for an off-host folder)")
    interval = backup_state.get('interval_hours') or 0
    if interval > 0:
        dm.start_backup_scheduler()
        print(f"  [Backup] Scheduled every {interval:g}h -> {backup_state.get('target')}")
    else:
        print("  [Backup] Scheduler disabled (CRM_BACKUP_INTERVAL_HOURS=0)")
    try:
        import sheet_sync
        sheet_cfg = sheet_sync.load_config(BASE_DIR / 'sheet_sync.json')
        if sheet_cfg:
            sheet_sync.start(dm, sheet_cfg, dm.snapshot_dir())
            print(f"  [Sheet] Tracking-sheet sync every {sheet_cfg['minutes']} min")
    except Exception as exc:  # a bad sheet config must never stop the CRM
        print(f"  [Sheet] Sync disabled: {exc}")
    CRMHandler.data_manager = dm
    server = ThreadingHTTPServer((host, port), CRMHandler)

    scheme = 'http'
    cert = (os.environ.get('CRM_TLS_CERT') or '').strip()
    key = (os.environ.get('CRM_TLS_KEY') or '').strip()
    if cert and key:
        context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        context.minimum_version = ssl.TLSVersion.TLSv1_2
        context.load_cert_chain(cert, key)
        server.socket = context.wrap_socket(server.socket, server_side=True)
        scheme = 'https'

    local_ip = _get_local_ip()
    local_url = f'{scheme}://localhost:{port}'
    network_url = f'{scheme}://{local_ip}:{port}'
    if host == '127.0.0.1':
        network_url = '(loopback only - use your reverse proxy address)'

    print("")
    print("=" * 60)
    print("           VINdesk (demo)")
    print("=" * 60)
    print("")
    print(f"  ✅ This computer :  {local_url}")
    print(f"  🌐 Other computers: {network_url}")
    print(f"  🔐 Transport     :  {'TLS' if scheme == 'https' else 'plain HTTP (put a TLS proxy in front for remote access)'}")
    print("")
    print("  Share the network URL with colleagues on the same Wi-Fi.")
    print("  They just open that address in their browser — no install.")
    print("")
    print("  Press Ctrl+C to stop")
    print("=" * 60)
    print("")

    if os.environ.get('CRM_NO_BROWSER') != '1':
        threading.Timer(1.0, lambda: webbrowser.open(local_url)).start()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServer stopped.")
        server.server_close()


if __name__ == "__main__":
    import sys
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
    start_server(port)
