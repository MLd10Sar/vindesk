"""Contextual policy and rate reminders.

A rule is a short, structured note that is attached to the situations where it
applies: a customer (or a near spelling of it), a case type, one or more
keywords, a US state and a loading point. When a case is created the server
matches the rule against that case and returns the reminder, so a negotiated
rate or a new law is shown at the moment it matters instead of being buried in
an email thread.

The module is pure: validation, matching, usage accounting and the unused-rule
report. It has no disk, HTTP or global state, which keeps the rules testable and
lets the handler stay a thin transport layer.

A rule looks like this:

    {
      "id": "car-mate-wa-bill-of-sale",
      "title": "WA bill of sale - $50",
      "kind": "rate",              # policy | rate | law | note
      "customers": ["Silk Road Motors"],
      "caseTypes": ["Title Status"],
      "keywords": ["bill of sale", "WA"],
      "keywordMode": "any",        # any | all
      "states": ["WA"],
      "loadingPoints": ["CA"],
      "amount": 50,
      "currency": "USD",
      "note": "Charge $50 when the loading point is CA.",
      "source": "Silk Road Motors agreement",
      "priority": "warn",          # info | warn | critical
      "active": true,
      "effectiveDate": "2026-11-01",
      "expiresAt": ""
    }

At least one match group must be present. Groups are ANDed: a rule with a
customer and a keyword only fires when both match.
"""

from __future__ import annotations

import difflib
import re
from datetime import date, datetime

MAX_RULES = 1000
MAX_LIST = 20
MAX_KEYWORDS = 30
MAX_TEXT = 2000
MAX_SOURCE = 300

KINDS = ('policy', 'rate', 'law', 'note')
PRIORITIES = ('info', 'warn', 'critical')
KEYWORD_MODES = ('any', 'all')
_PRIORITY_RANK = {'critical': 0, 'warn': 1, 'info': 2}

US_STATES = {
    'AL': 'Alabama', 'AK': 'Alaska', 'AZ': 'Arizona', 'AR': 'Arkansas',
    'CA': 'California', 'CO': 'Colorado', 'CT': 'Connecticut', 'DE': 'Delaware',
    'FL': 'Florida', 'GA': 'Georgia', 'HI': 'Hawaii', 'ID': 'Idaho',
    'IL': 'Illinois', 'IN': 'Indiana', 'IA': 'Iowa', 'KS': 'Kansas',
    'KY': 'Kentucky', 'LA': 'Louisiana', 'ME': 'Maine', 'MD': 'Maryland',
    'MA': 'Massachusetts', 'MI': 'Michigan', 'MN': 'Minnesota',
    'MS': 'Mississippi', 'MO': 'Missouri', 'MT': 'Montana', 'NE': 'Nebraska',
    'NV': 'Nevada', 'NH': 'New Hampshire', 'NJ': 'New Jersey',
    'NM': 'New Mexico', 'NY': 'New York', 'NC': 'North Carolina',
    'ND': 'North Dakota', 'OH': 'Ohio', 'OK': 'Oklahoma', 'OR': 'Oregon',
    'PA': 'Pennsylvania', 'RI': 'Rhode Island', 'SC': 'South Carolina',
    'SD': 'South Dakota', 'TN': 'Tennessee', 'TX': 'Texas', 'UT': 'Utah',
    'VT': 'Vermont', 'VA': 'Virginia', 'WA': 'Washington',
    'WV': 'West Virginia', 'WI': 'Wisconsin', 'WY': 'Wyoming',
    'DC': 'District of Columbia',
}
_NAME_BY_NORMAL = {re.sub(r'[^a-z0-9]+', ' ', name.lower()).strip(): code
                   for code, name in US_STATES.items()}


def normalise(value):
    """Lower-case, punctuation-free text used for keyword and name matching."""
    text = str(value or '').replace('&', ' and ').lower()
    text = re.sub(r'[^a-z0-9]+', ' ', text)
    return re.sub(r'\s+', ' ', text).strip()


def clean_text(value, limit):
    if value is None:
        return ''
    text = str(value).replace('\r\n', '\n').replace('\r', '\n').strip()
    return text[:limit]


def clean_id(value):
    text = normalise(value).replace(' ', '-')
    return text[:80]


def _clean_list(value, limit=MAX_LIST, item_limit=80):
    if isinstance(value, str):
        raw = re.split(r'[,\n]', value)
    elif isinstance(value, (list, tuple, set)):
        raw = list(value)
    else:
        raw = []
    out = []
    for item in raw:
        text = clean_text(item, item_limit)
        if text and text not in out:
            out.append(text)
        if len(out) >= limit:
            break
    return out


def _clean_date(value):
    text = clean_text(value, 10)
    if not text:
        return ''
    if not re.match(r'^\d{4}-\d{2}-\d{2}$', text):
        raise ValueError('dates must be in YYYY-MM-DD form')
    try:
        date.fromisoformat(text)
    except ValueError:
        raise ValueError('not a real date: ' + text)
    return text


def _clean_amount(value):
    if value in (None, ''):
        return None
    try:
        amount = float(value)
    except (TypeError, ValueError):
        raise ValueError('amount must be a number')
    if amount < 0 or amount > 10000000:
        raise ValueError('amount is out of range')
    return round(amount, 2)


def _clean_usage(value):
    if not isinstance(value, dict):
        return {'count': 0}
    try:
        count = max(0, int(value.get('count') or 0))
    except (TypeError, ValueError):
        count = 0
    usage = {'count': count}
    for key in ('lastAt', 'lastCaseId', 'lastCustomer'):
        text = clean_text(value.get(key), 120)
        if text:
            usage[key] = text
    return usage


def clean_rules(raw, existing=None):
    """Validate a full replacement list from the browser.

    Returns ``(rules, error)``. Bad input is rejected as a whole: a half-written
    rate is worse than no edit, because agents act on it. Usage counters and
    creation metadata are server-owned and are carried over from ``existing``
    by id, never taken from the client.
    """
    if not isinstance(raw, list):
        return None, 'rules must be a list'
    if len(raw) > MAX_RULES:
        return None, 'too many rules (max %d)' % MAX_RULES

    existing_by_id = {}
    for rule in existing or []:
        if isinstance(rule, dict) and rule.get('id'):
            existing_by_id[rule['id']] = rule

    clean, seen = [], set()
    for item in raw:
        if not isinstance(item, dict):
            return None, 'each rule must be an object'
        rid = clean_id(item.get('id') or item.get('title'))
        title = clean_text(item.get('title'), 200)
        if not rid or not title:
            return None, 'every rule needs an id and a title'
        if rid in seen:
            return None, 'duplicate rule id: ' + rid

        kind = clean_text(item.get('kind') or 'policy', 12).lower()
        if kind not in KINDS:
            return None, 'rule %s: kind must be one of %s' % (rid, ', '.join(KINDS))
        priority = clean_text(item.get('priority') or 'info', 12).lower()
        if priority not in PRIORITIES:
            return None, 'rule %s: priority must be one of %s' % (rid, ', '.join(PRIORITIES))
        mode = clean_text(item.get('keywordMode') or 'any', 8).lower()
        if mode not in KEYWORD_MODES:
            return None, 'rule %s: keywordMode must be any or all' % rid

        customers = _clean_list(item.get('customers'))
        case_types = _clean_list(item.get('caseTypes'), limit=MAX_LIST, item_limit=120)
        keywords = _clean_list(item.get('keywords'), limit=MAX_KEYWORDS)
        states = _clean_list(item.get('states'), limit=MAX_LIST, item_limit=40)
        loading = _clean_list(item.get('loadingPoints'), limit=MAX_LIST, item_limit=40)
        if not (customers or case_types or keywords or states or loading):
            return None, ('rule %s needs at least one matcher '
                          '(customer, case type, keyword, state or loading point)' % rid)

        try:
            amount = _clean_amount(item.get('amount'))
            effective = _clean_date(item.get('effectiveDate'))
            expires = _clean_date(item.get('expiresAt'))
        except ValueError as exc:
            return None, 'rule %s: %s' % (rid, exc)
        if effective and expires and expires < effective:
            return None, 'rule %s: expiresAt is before effectiveDate' % rid

        previous = existing_by_id.get(rid) or {}
        rule = {
            'id': rid,
            'title': title,
            'kind': kind,
            'priority': priority,
            'customers': customers,
            'caseTypes': case_types,
            'keywords': keywords,
            'keywordMode': mode,
            'states': states,
            'loadingPoints': loading,
            'amount': amount,
            'currency': clean_text(item.get('currency') or 'USD', 8).upper(),
            'note': clean_text(item.get('note'), MAX_TEXT),
            'source': clean_text(item.get('source'), MAX_SOURCE),
            'active': bool(item.get('active', True)),
            'effectiveDate': effective,
            'expiresAt': expires,
            'createdAt': previous.get('createdAt') or datetime.now().isoformat(timespec='seconds'),
            'createdBy': previous.get('createdBy') or clean_text(item.get('createdBy'), 80),
            'updatedAt': datetime.now().isoformat(timespec='seconds'),
            'usage': _clean_usage(previous.get('usage')),
        }
        clean.append(rule)
        seen.add(rid)
    return clean, None


def _has_term(text, term):
    needle = normalise(term)
    if not needle:
        return False
    if len(needle) <= 3:
        return re.search(r'(?<![a-z0-9])' + re.escape(needle) + r'(?![a-z0-9])',
                         text) is not None
    return needle in text


def _state_terms(value):
    """Both the code and the full name, so 'WA' and 'Washington' are equal."""
    raw = clean_text(value, 40)
    if not raw:
        return set()
    code = raw.upper()
    terms = {normalise(raw)}
    if code in US_STATES:
        terms.add(code.lower())
        terms.add(normalise(US_STATES[code]))
    elif normalise(raw) in _NAME_BY_NORMAL:
        found = _NAME_BY_NORMAL[normalise(raw)]
        terms.add(found.lower())
        terms.add(normalise(US_STATES[found]))
    return {t for t in terms if t}


def name_matches(rule_name, customer):
    """Customer match with room for the near spellings people type.

    Exact and substring matches win; then token overlap; then a high
    similarity ratio. This is what stops 'Silk Road Motors LLC' from missing a rule
    written for 'Silk Road Motors'.
    """
    a, b = normalise(rule_name), normalise(customer)
    if not a or not b:
        return False
    if a == b or a in b or b in a:
        return True
    ta, tb = set(a.split()), set(b.split())
    if ta and tb:
        overlap = len(ta & tb) / float(max(len(ta), len(tb)))
        if overlap >= 0.6:
            return True
    return difflib.SequenceMatcher(None, a, b).ratio() >= 0.88


def _context_text(ctx):
    parts = [
        ctx.get('details'), ctx.get('state'), ctx.get('loadingPoint'),
        ctx.get('auction'), ctx.get('port'), ctx.get('customer'),
        ctx.get('vin'),
    ]
    parts.extend(ctx.get('tags') or [])
    parts.extend(ctx.get('vins') or [])
    return normalise(' '.join(str(p) for p in parts if p))


def rule_is_live(rule, today=None):
    today = today or date.today()
    if not rule.get('active', True):
        return False
    expires = rule.get('expiresAt')
    if expires:
        try:
            if date.fromisoformat(expires) < today:
                return False
        except ValueError:
            return False
    effective = rule.get('effectiveDate')
    if effective:
        try:
            if date.fromisoformat(effective) > today:
                return False
        except ValueError:
            return False
    return True


def match_rule(rule, ctx, today=None):
    """Return a reminder dict when the rule applies to this case, else None."""
    if not rule_is_live(rule, today):
        return None

    reasons = []
    customer = ctx.get('customer') or ''
    if rule.get('customers'):
        hit = next((name for name in rule['customers']
                    if name_matches(name, customer)), None)
        if not hit:
            return None
        reasons.append('customer: ' + hit)

    if rule.get('caseTypes'):
        wanted = {normalise(x) for x in rule['caseTypes']}
        if normalise(ctx.get('caseType')) not in wanted:
            return None
        reasons.append('case type: ' + str(ctx.get('caseType') or ''))

    text = _context_text(ctx)
    state_value = ctx.get('state') or ''
    if rule.get('states'):
        hit = None
        for value in rule['states']:
            for term in _state_terms(value):
                if _has_term(text, term) or normalise(state_value) == term:
                    hit = value
                    break
            if hit:
                break
        if not hit:
            return None
        reasons.append('state: ' + hit.upper())

    loading_value = ctx.get('loadingPoint') or ''
    if rule.get('loadingPoints'):
        hit = None
        for value in rule['loadingPoints']:
            for term in _state_terms(value):
                if _has_term(text, term) or normalise(loading_value) == term:
                    hit = value
                    break
            if hit:
                break
        if not hit:
            return None
        reasons.append('loading: ' + hit.upper())

    if rule.get('keywords'):
        found = [k for k in rule['keywords'] if _has_term(text, k)]
        if rule.get('keywordMode') == 'all':
            if len(found) != len(rule['keywords']):
                return None
            reasons.append('keywords: ' + ', '.join(rule['keywords']))
        else:
            if not found:
                return None
            reasons.append('keyword: ' + ', '.join(found[:3]))

    return {
        'id': rule['id'],
        'title': rule['title'],
        'kind': rule.get('kind', 'policy'),
        'priority': rule.get('priority', 'info'),
        'amount': rule.get('amount'),
        'currency': rule.get('currency', 'USD'),
        'note': rule.get('note', ''),
        'source': rule.get('source', ''),
        'reason': ' / '.join(reasons),
    }


def match_rules(rules, ctx, today=None):
    """Every live rule that applies, most urgent first."""
    found = []
    for rule in rules or []:
        hit = match_rule(rule, ctx, today)
        if hit:
            found.append(hit)
    return sorted(found, key=lambda r: (_PRIORITY_RANK.get(r.get('priority'), 9),
                                        r.get('title', '').lower()))


def apply_usage(rules, used_ids, case_id='', customer='', when=None):
    """Return a copy with usage counters increased for ``used_ids``."""
    wanted = {str(i) for i in (used_ids or []) if i}
    if not wanted:
        return list(rules or [])
    stamp = (when or datetime.now()).isoformat(timespec='seconds')
    out = []
    for rule in rules or []:
        rule = dict(rule)
        if rule.get('id') in wanted:
            usage = dict(rule.get('usage') or {})
            try:
                usage['count'] = int(usage.get('count') or 0) + 1
            except (TypeError, ValueError):
                usage['count'] = 1
            usage['lastAt'] = stamp
            usage['lastCaseId'] = clean_text(case_id, 120)
            usage['lastCustomer'] = clean_text(customer, 120)
            rule['usage'] = usage
        out.append(rule)
    return out


def report(rules, today=None, stale_days=90):
    """Which rules have never fired or have gone quiet.

    A rate nobody uses is either dead or forgotten. This report makes that
    visible instead of letting the list grow into a graveyard.
    """
    today = today or date.today()
    rows = []
    summary = {'total': 0, 'active': 0, 'never_used': 0, 'stale': 0,
               'expired': 0, 'scheduled': 0, 'inactive': 0}
    for rule in rules or []:
        flags = []
        summary['total'] += 1
        active = bool(rule.get('active', True))
        if not active:
            flags.append('inactive')
            summary['inactive'] += 1
        else:
            summary['active'] += 1

        expires = rule.get('expiresAt')
        if expires:
            try:
                if date.fromisoformat(expires) < today:
                    flags.append('expired')
                    summary['expired'] += 1
            except ValueError:
                pass
        effective = rule.get('effectiveDate')
        if effective and active:
            try:
                if date.fromisoformat(effective) > today:
                    flags.append('scheduled')
                    summary['scheduled'] += 1
            except ValueError:
                pass

        usage = rule.get('usage') or {}
        try:
            count = int(usage.get('count') or 0)
        except (TypeError, ValueError):
            count = 0
        age_days = None
        if usage.get('lastAt'):
            try:
                last = datetime.fromisoformat(usage['lastAt'])
                age_days = (datetime.now() - last).days
            except ValueError:
                age_days = None
        if count == 0:
            flags.append('never_used')
            summary['never_used'] += 1
        elif age_days is not None and age_days >= stale_days:
            flags.append('stale')
            summary['stale'] += 1

        row = dict(rule)
        row['flags'] = flags
        row['age_days'] = age_days
        rows.append(row)

    order = {'never_used': 0, 'expired': 1, 'stale': 2, 'scheduled': 3,
             'inactive': 4}
    rows.sort(key=lambda r: (min([order.get(f, 9) for f in r['flags']] or [9]),
                             r.get('title', '').lower()))
    return {'summary': summary, 'rules': rows}
