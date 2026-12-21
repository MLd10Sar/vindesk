"""Pure helpers for the shared Bayesian learning model.

The CRM stores one cumulative model in ``data/bayesian.json``. Every browser
sends its own cumulative counts; the server merges them with ``max()`` so a
retry, a double click or two tabs cannot inflate the training data.

No I/O happens here, which keeps the merge rules unit-testable.
"""

from datetime import datetime

HISTORY_LIMIT = 500


def _as_int(value):
    try:
        return int(value)
    except (TypeError, ValueError):
        return 0


def normalise_model(model):
    """Return a clean ``{wc, cc, td, v, history, updated}`` model.

    Accepts the browser shape (``wc/cc/td/v``) and the older
    ``wordCounts/categoryCounts/totalDocuments/vocab`` shape, so learning
    survives UI changes.
    """
    empty = {'wc': {}, 'cc': {}, 'td': 0, 'v': [], 'history': [], 'updated': '', 'resetAt': ''}
    if not isinstance(model, dict):
        return empty

    raw_wc = model.get('wc')
    if not isinstance(raw_wc, dict):
        raw_wc = model.get('wordCounts')
    raw_cc = model.get('cc')
    if not isinstance(raw_cc, dict):
        raw_cc = model.get('categoryCounts')
    raw_v = model.get('v')
    if not isinstance(raw_v, list):
        raw_v = model.get('vocab')
    raw_history = model.get('history')

    wc = {}
    for category, words in (raw_wc or {}).items():
        if not isinstance(words, dict):
            continue
        clean_words = {}
        for word, count in words.items():
            count = _as_int(count)
            if count > 0:
                clean_words[str(word)] = count
        if clean_words:
            wc[str(category)] = clean_words

    cc = {}
    for category, count in (raw_cc or {}).items():
        count = _as_int(count)
        if count > 0:
            cc[str(category)] = count

    total = _as_int(model.get('td') or model.get('totalDocuments') or 0)
    vocab = sorted({str(word) for word in (raw_v or []) if str(word)})

    history = []
    seen = set()
    for item in (raw_history if isinstance(raw_history, list) else []):
        if not isinstance(item, dict):
            continue
        text = str(item.get('text') or '').strip()[:240]
        category = str(item.get('category') or '').strip()
        if not text or not category:
            continue
        key = (str(item.get('time') or ''), text, category)
        if key in seen:
            continue
        seen.add(key)
        confidence = item.get('confidence')
        history.append({
            'time': str(item.get('time') or ''),
            'text': text,
            'category': category,
            'predicted': str(item.get('predicted') or ''),
            'confidence': confidence if isinstance(confidence, (int, float)) else None,
            'by': str(item.get('by') or ''),
        })
    history.sort(key=lambda entry: entry.get('time') or '', reverse=True)

    return {
        'wc': wc,
        'cc': cc,
        'td': total,
        'v': vocab,
        'history': history[:HISTORY_LIMIT],
        'updated': str(model.get('updated') or ''),
        'resetAt': str(model.get('resetAt') or ''),
    }


def merge_models(current, incoming, now=None):
    """Merge two cumulative models without double counting.

    Counts merge with ``max()`` because each browser sends its full cumulative
    counts. History is unioned by ``(time, text, category)`` and capped.
    """
    current = normalise_model(current)
    incoming = normalise_model(incoming)

    # A reset creates a new epoch. A stale browser must not merge its old
    # counts back in after an admin reset, so the current epoch wins.
    current_epoch = current.get('resetAt') or ''
    incoming_epoch = incoming.get('resetAt') or ''
    if current_epoch and incoming_epoch != current_epoch:
        return current

    merged_wc = {}
    for category in set(current['wc']) | set(incoming['wc']):
        left = current['wc'].get(category, {})
        right = incoming['wc'].get(category, {})
        merged_wc[category] = {
            word: max(left.get(word, 0), right.get(word, 0))
            for word in set(left) | set(right)
        }

    merged_cc = {}
    for category in set(current['cc']) | set(incoming['cc']):
        merged_cc[category] = max(current['cc'].get(category, 0),
                                  incoming['cc'].get(category, 0))

    history = current['history'] + incoming['history']
    seen = set()
    unique = []
    for entry in history:
        key = (entry.get('time'), entry.get('text'), entry.get('category'))
        if key in seen:
            continue
        seen.add(key)
        unique.append(entry)
    unique.sort(key=lambda entry: entry.get('time') or '', reverse=True)

    total = sum(merged_cc.values())
    stamp = (now or datetime.now()).isoformat()

    return {
        'wc': merged_wc,
        'cc': merged_cc,
        'td': total or max(current['td'], incoming['td']),
        'v': sorted(set(current['v']) | set(incoming['v'])),
        'history': unique[:HISTORY_LIMIT],
        'updated': stamp,
        'resetAt': current_epoch or incoming_epoch,
    }
