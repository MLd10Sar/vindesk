"""
Job / notebook records.

A job is a server-owned note: a short title, a body, free-form tags, a status,
a priority, an optional due date and optional links back to the CRM graph
(customer / VIN / case). The browser never writes the file directly; it calls
the /api/jobs endpoints and the server merges, validates and versions every
change.

This module is pure: no disk, no HTTP, no globals that mutate. That keeps the
rules testable and lets the handler stay a thin transport layer.
"""

from __future__ import annotations

import re
import secrets
from datetime import date, datetime, timezone

STATUSES = ('open', 'doing', 'blocked', 'done')
PRIORITIES = ('low', 'normal', 'high')

TITLE_LIMIT = 200
BODY_LIMIT = 20000
TAG_LIMIT = 24
TAG_COUNT = 12
ASSIGNEE_LIMIT = 60
LINK_LIMIT = 120
HISTORY_LIMIT = 100
ID_RE = re.compile(r'^JOB-[A-Za-z0-9-]{4,40}$')
DATE_RE = re.compile(r'^\d{4}-\d{2}-\d{2}$')

_TAG_CLEAN_RE = re.compile(r'[^a-z0-9 _-]')


def now_iso():
    """UTC timestamp, second precision, always ends with Z."""
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace('+00:00', 'Z')


def new_id(when=None):
    """Readable, collision-safe id: JOB-20261113-8F3K2Q."""
    stamp = (when or datetime.now(timezone.utc)).strftime('%Y%m%d')
    return 'JOB-%s-%s' % (stamp, secrets.token_hex(3).upper())


def clean_text(value, limit):
    if value is None:
        return ''
    text = str(value).replace('\r\n', '\n').replace('\r', '\n').strip()
    return text[:limit]


def clean_tags(value):
    """Normalise a tag list: lowercase, trimmed, de-duplicated, capped.

    Tags are how the notebook is searched, so they are deliberately boring:
    letters, digits, spaces, dashes and underscores only.
    """
    if isinstance(value, str):
        raw = re.split(r'[,\n]', value)
    elif isinstance(value, (list, tuple, set)):
        raw = list(value)
    else:
        raw = []
    out = []
    for item in raw:
        tag = str(item or '').strip().lower()
        tag = _TAG_CLEAN_RE.sub('', tag)
        tag = re.sub(r'\s+', ' ', tag).strip(' -_')
        if not tag or len(tag) > TAG_LIMIT:
            continue
        if tag not in out:
            out.append(tag)
        if len(out) >= TAG_COUNT:
            break
    return out


def clean_due(value):
    """Accept '' or a real YYYY-MM-DD date. Anything else is rejected."""
    text = clean_text(value, 10)
    if not text:
        return ''
    if not DATE_RE.match(text):
        raise ValueError('due must be a date in YYYY-MM-DD form')
    try:
        date.fromisoformat(text)
    except ValueError:
        raise ValueError('due is not a real date')
    return text


def clean_links(value):
    if not isinstance(value, dict):
        return {}
    links = {}
    for key in ('customer', 'vin', 'caseId'):
        text = clean_text(value.get(key), LINK_LIMIT)
        if text:
            links[key] = text.upper() if key == 'vin' else text
    return links


def _snapshot(job):
    """The mutable fields, in a stable order, used to diff an update."""
    return {
        'title': job.get('title', ''),
        'body': job.get('body', ''),
        'tags': list(job.get('tags') or []),
        'status': job.get('status', 'open'),
        'priority': job.get('priority', 'normal'),
        'due': job.get('due', ''),
        'assignee': job.get('assignee', ''),
        'pinned': bool(job.get('pinned')),
        'archived': bool(job.get('archived')),
        'links': dict(job.get('links') or {}),
    }


def diff(before, after):
    """Field-level changes, used for the history entry and the audit log."""
    changes = []
    for field, new in after.items():
        old = before.get(field)
        if old != new:
            changes.append({'field': field, 'from': old, 'to': new})
    return changes


def add_history(job, username, action, changes=None):
    entry = {
        'time': now_iso(),
        'by': username or '',
        'action': action,
        'changes': changes or [],
    }
    history = list(job.get('history') or [])
    history.insert(0, entry)
    job['history'] = history[:HISTORY_LIMIT]
    return job


def normalise_job(raw, existing=None, username='', job_id=None):
    """Validate one job payload.

    Returns (job, error). `existing` is the stored record when updating. The
    caller checks `rev` before calling this; this function only validates the
    values and rebuilds the record.
    """
    if not isinstance(raw, dict):
        return None, 'job payload must be an object'

    title = clean_text(raw.get('title'), TITLE_LIMIT)
    body = clean_text(raw.get('body'), BODY_LIMIT)
    if not title and not body:
        return None, 'a job needs a title or a body'

    status = clean_text(raw.get('status', 'open'), 12).lower() or 'open'
    if status not in STATUSES:
        return None, 'status must be one of: ' + ', '.join(STATUSES)

    priority = clean_text(raw.get('priority', 'normal'), 12).lower() or 'normal'
    if priority not in PRIORITIES:
        return None, 'priority must be one of: ' + ', '.join(PRIORITIES)

    try:
        due = clean_due(raw.get('due'))
    except ValueError as exc:
        return None, str(exc)

    stamp = now_iso()
    job = {
        'id': job_id or (existing or {}).get('id') or new_id(),
        'title': title,
        'body': body,
        'tags': clean_tags(raw.get('tags', (existing or {}).get('tags'))),
        'status': status,
        'priority': priority,
        'due': due,
        'assignee': clean_text(raw.get('assignee'), ASSIGNEE_LIMIT),
        'pinned': bool(raw.get('pinned', (existing or {}).get('pinned', False))),
        'archived': bool(raw.get('archived', (existing or {}).get('archived', False))),
        'links': clean_links(raw.get('links', (existing or {}).get('links'))),
        'createdAt': (existing or {}).get('createdAt') or stamp,
        'createdBy': (existing or {}).get('createdBy') or (username or ''),
        'updatedAt': stamp,
        'updatedBy': username or '',
        'rev': int((existing or {}).get('rev') or 0) + 1,
        'history': list((existing or {}).get('history') or []),
    }
    return job, ''


def friendly_error(error):
    """Map validation errors to HTTP status codes."""
    if not error:
        return 200
    if error.startswith('status must') or error.startswith('priority must') \
            or error.startswith('due') or error.startswith('a job needs') \
            or error.startswith('job payload'):
        return 400
    return 400


def matches(job, query='', tag='', status='', assignee='', include_archived=False):
    """Filter predicate used by the list endpoint. All filters are ANDed."""
    if not include_archived and job.get('archived'):
        return False
    if status and job.get('status') != status:
        return False
    if tag and tag not in (job.get('tags') or []):
        return False
    if assignee and (job.get('assignee') or '').lower() != assignee.lower():
        return False
    if query:
        needle = query.lower()
        hay = [
            job.get('title', ''), job.get('body', ''), job.get('assignee', ''),
            ' '.join(job.get('tags') or []),
            ' '.join(str(v) for v in (job.get('links') or {}).values()),
        ]
        if not any(needle in str(part).lower() for part in hay):
            return False
    return True


def sort_key(job):
    """Board order: pinned, then running work, then due date, then recency."""
    status_rank = {'doing': 0, 'open': 1, 'blocked': 2, 'done': 3}.get(job.get('status'), 4)
    priority_rank = {'high': 0, 'normal': 1, 'low': 2}.get(job.get('priority'), 3)
    due = job.get('due') or '9999-12-31'
    return (
        0 if job.get('pinned') else 1,
        status_rank,
        priority_rank,
        due,
        _desc(job.get('updatedAt', '')),
    )


def _desc(value):
    """Invert a string so a plain ascending sort puts newest first."""
    return ''.join(chr(0x10FFFF - ord(ch)) for ch in str(value))


_STOPWORDS = frozenset("""
a an and are as at be been but by can could did do does for from had has have
he her his how i if in into is it its may me might more most my no not of on
or our out she should so some than that the their them then there these they
this to up us was we were what when where which who why will with would you
your note notes please need needs needed call called email emailed check
""".split())


def _tokens(text):
    """Lowercase word set used for duplicate detection."""
    words = re.findall(r'[a-z0-9]+', str(text or '').lower())
    return {word for word in words if len(word) > 1 and word not in _STOPWORDS}


def _overlap(left, right):
    """Sørensen–Dice overlap of two token sets, 0..1."""
    if not left or not right:
        return 0.0
    shared = left & right
    return 2.0 * len(shared) / (len(left) + len(right))


def similar_jobs(jobs, candidate, exclude_id='', limit=3):
    """Find notes that look like the one being written.

    The pain this solves: the board fills with the same request twice because
    two people worded it differently. The score combines title wording, body
    wording and the links (same case or VIN is a strong signal). Only jobs
    above 0.55 are returned, so ordinary short notes do not nag.

    Returns a list of {id, title, status, score, reason} newest-first.
    """
    if not isinstance(candidate, dict):
        return []
    title_tokens = _tokens(candidate.get('title'))
    body_tokens = _tokens(candidate.get('body'))
    cand_tags = {t.lower() for t in (clean_tags(candidate.get('tags')) or [])}
    cand_links = clean_links(candidate.get('links') or {})

    found = []
    for job in jobs:
        if not isinstance(job, dict) or job.get('archived'):
            continue
        if exclude_id and job.get('id') == exclude_id:
            continue
        job_title = _tokens(job.get('title'))
        job_body = _tokens(job.get('body'))
        title_score = _overlap(title_tokens, job_title)
        body_score = _overlap(body_tokens, job_body)
        text_score = max(title_score, body_score)
        score = title_score * 0.7 + body_score * 0.3
        reasons = []
        if title_score >= 0.4:
            reasons.append('similar title')
        if body_score >= 0.35:
            reasons.append('similar wording')
        job_links = job.get('links') or {}
        for key, label in (('caseId', 'same case'), ('vin', 'same VIN'),
                           ('customer', 'same customer')):
            if not (cand_links.get(key) and job_links.get(key)) or \
                    str(cand_links[key]).lower() != str(job_links[key]).lower():
                continue
            # A shared case is a strong signal on its own. A shared VIN or
            # customer alone is not: two different notes about the same truck
            # are normal, so those need some shared wording too.
            if key == 'vin' and text_score < 0.25:
                continue
            if key == 'customer' and text_score < 0.3:
                continue
            if key == 'caseId':
                score = max(score, 0.85)
            elif key == 'vin':
                score = max(score, 0.7)
            else:
                score = max(score, 0.6)
            reasons.append(label)
        job_tags = {t.lower() for t in (job.get('tags') or [])}
        if cand_tags and job_tags and len(cand_tags & job_tags) >= 2:
            score = min(1.0, score + 0.05)
            reasons.append('shared tags')
        if score < 0.55:
            continue
        found.append({
            'id': job.get('id', ''),
            'title': job.get('title', ''),
            'status': job.get('status', 'open'),
            'score': round(score, 2),
            'reason': ' / '.join(dict.fromkeys(reasons)) or 'similar note',
        })
    found.sort(key=lambda item: (-item['score'], item['id']))
    return found[:limit]


def facet_counts(jobs):
    """Counts for the sidebar chips: statuses and tags, archived excluded."""
    statuses = {key: 0 for key in STATUSES}
    tags = {}
    for job in jobs:
        if job.get('archived'):
            continue
        status = job.get('status')
        if status in statuses:
            statuses[status] += 1
        for tag in job.get('tags') or []:
            tags[tag] = tags.get(tag, 0) + 1
    ordered_tags = sorted(tags.items(), key=lambda kv: (-kv[1], kv[0]))
    return {
        'statuses': statuses,
        'tags': [{'tag': tag, 'count': count} for tag, count in ordered_tags],
    }
