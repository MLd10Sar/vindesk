"""
CRM Copilot - Pattern & Integrity Engine

The single source of truth for recognising *what a thing is*:

  1. isValidVin / vinCheckDigit  - VIN shape + ISO 3779 check digit
  2. classifyReference           - VIN vs container vs auction lot vs free ref
  3. canonicalCustomerName       - alias, typo and reversal folding, so
                                   "Silkroad", "Silkroad" and "SILKROAD MOTORS
                                   IMPORT LLC" cannot become three customers
  4. findDuplicateNames          - surfaces near-duplicate customer records
  5. caseTypeValid               - the closed vocabulary of case types

The server enforces this on every write (see DataManager._normalize_customers).
The browser mirrors the same rules in web/crm.js. Keeping the rules in one
small pure module is what makes them testable and reusable; this module has no
side effects and never touches the filesystem.
"""

import re
import unicodedata

# ---------------------------------------------------------------
# 1. VIN shape + check digit (ISO 3779 / North America standard)
# ---------------------------------------------------------------

# VINs never use the letters I, O or Q - that is what stops 1/0 and O/0
# transcription errors from silently creating a second vehicle record.
VIN_ALPHABET_RE = re.compile(r'^[A-HJ-NPR-Z0-9]{17}$')

# Transliteration: digits map to themselves, letters to their ordinal with the
# I/O/Q gap already applied.
_VIN_VALUES = {
    **{str(d): d for d in range(10)},
    **dict(zip(
        'ABCDEFGHJKLMNPRSTUVWXYZ',
        [1, 2, 3, 4, 5, 6, 7, 8, 1, 2, 3, 4, 5, 7, 9, 2, 3, 4, 5, 6, 7, 8, 9],
    )),
}

# Position weights. Position 9 (the check digit itself) carries weight 0.
_VIN_WEIGHTS = (8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2)

_CONTAINER_RE = re.compile(
    r'^[A-Z]{4}\d{7}$',          # MEDU8679689  - ISO 6346 (ship)
)
_CONTAINER_ALT_RE = re.compile(
    r'^[A-Z]{3}\d{7}$',          # older 3-letter owner codes
)


def vinCheckDigit(vin):
    """Return the check character a VIN must carry, or None if not VIN-shaped.

    The 9th character is computed from the other 16 per ISO 3779. A remainder
    of 10 is written as 'X'.
    """
    s = str(vin or '').strip().upper()
    if not VIN_ALPHABET_RE.match(s):
        return None
    total = 0
    for i, ch in enumerate(s):
        val = _VIN_VALUES.get(ch)
        if val is None:
            return None
        total += val * _VIN_WEIGHTS[i]
    rem = total % 11
    return 'X' if rem == 10 else str(rem)


def isValidVin(vin):
    """True only for a 17-char VIN whose check character is correct.

    Note this is deliberately strict: it rejects a mistyped 17-character
    string, which is exactly the class of bug that would otherwise create a
    phantom second vehicle.
    """
    s = str(vin or '').strip().upper()
    if not VIN_ALPHABET_RE.match(s):
        return False
    return vinCheckDigit(s) == s[8]


def vinLooksValid(vin):
    """Shape-only test (17 chars, legal alphabet) - ignores the check digit.

    Used where a reference came from a document that may itself be wrong and a
    hard reject would lose the record.
    """
    return bool(VIN_ALPHABET_RE.match(str(vin or '').strip().upper()))


def isContainer(vin):
    """True for ship container numbers such as MEDU8679689."""
    s = str(vin or '').strip().upper()
    return bool(_CONTAINER_RE.match(s) or _CONTAINER_ALT_RE.match(s))


# ---------------------------------------------------------------
# 2. Reference classification
# ---------------------------------------------------------------
# The vehicle table is keyed by a reference string. Not every reference is a
# VIN, and pretending otherwise is how "ABCDEF1234567890X" ends up counted as
# a car on the dashboard. Classification keeps the counts honest.

KIND_VIN = 'vin'
KIND_CONTAINER = 'container'
KIND_AUCTION = 'auction_lot'
KIND_PAYMENT_REF = 'payment_ref'
KIND_ACCOUNT = 'account'
KIND_FREE = 'free_ref'

_ISO6346_ALPHA_RE = re.compile(r'^[A-Z]{4}\d{7}$')
# Copart/IAA auction sale numbers: literally "SALE" + 13 characters. They are
# 17 characters long and drawn from the legal VIN alphabet, so shape alone
# cannot tell them apart from a VIN - the SALE prefix can.
_SALE_AUCTION_RE = re.compile(r'^SALE[A-Z0-9]{10,}$', re.I)
_AUCTION_LOT_RE = re.compile(r'^\d{6,10}$')


def classifyReference(ref):
    """Return (kind, valid_as_vin) for a vehicle-table key.

    kind  one of the KIND_* constants above.
    valid True ONLY when the reference is a 17-character VIN whose ISO 3779
          check character is correct. Containers, auction lots and free-text
          refs all return False here - that is what keeps a container number
          from being counted as a car on the dashboard.

    Order matters: Copart "SALE" numbers are exactly 17 characters made of
    legal VIN letters, so the auction test has to run before the VIN test or
    every auction lot would masquerade as a vehicle.
    """
    s = str(ref or '').strip().upper()
    if not s:
        return KIND_FREE, False
    if _SALE_AUCTION_RE.match(s):
        return KIND_AUCTION, False
    if VIN_ALPHABET_RE.match(s):
        return KIND_VIN, vinCheckDigit(s) == s[8]
    if isContainer(s):
        return KIND_CONTAINER, False
    if _AUCTION_LOT_RE.match(s):
        return KIND_AUCTION, False
    return KIND_FREE, False


# ---------------------------------------------------------------
# 3. Customer name canonicalisation
# ---------------------------------------------------------------
# The customer table is a dict keyed by name, so "one customer = one key" is
# the whole integrity story. Without folding, every typo becomes a new customer
# and history fragments. We fold aliases, obvious typos and name reversals so
# the writer can resolve to the canonical record instead of forking a new one.

# Alias -> canonical. Mirrors the browser's customerAliases map.
# Only entries that are genuinely unambiguous belong here. Short company
# prefixes like "north" or "zm" are deliberately EXCLUDED: "NORTH STAR SHIPPING AND
# LOGISTICS" is a different company from "North Star Transport LLC", and a
# token-phrase rule would weld them together. Those need a human merge.
CUSTOMER_ALIASES = {
    'silkroad': 'Silk Road Motors',
    'silk road': 'Silk Road Motors',
    'tevosyan': 'Tevosyan Arman Karen',
    'arman tevosyan': 'Tevosyan Arman Karen',
    'baku hub': 'Baku Car Hub',
}

_LLC_TOKENS = ('llc', 'ltd', 'inc', 'llp', 'mme', 'pjsc', 'ojsc', 'co', 'company')
_PERSON_TOKENS = ('nicat', 'samir', 'oglu', 'oghlu', 'qizi', 'bey', 'mammad', 'hasan', 'aliyev')


def _fold(text):
    """Lower-case, strip accents and punctuation - the comparison key."""
    s = unicodedata.normalize('NFKD', str(text or '')).encode('ascii', 'ignore').decode()
    s = s.lower()
    s = re.sub(r'[^a-z0-9]+', '', s)
    return s


def canonicalCustomerName(name, existing_names=None):
    """Resolve an incoming name to the canonical key already in use.

    Deliberately CONSERVATIVE - a wrong merge is far worse than a missed one:
    merging two real customers welds their histories together, while a missed
    duplicate only shows up as a reportable near-duplicate.

    Resolution order (first match wins):
      1. exact match (accent/punctuation/case-insensitive) against existing keys
      2. explicit alias table, matched on the FULL folded name or as a whole
         token sequence - never as a loose prefix, so "NORTH STAR SHIPPING AND
         LOGISTICS" cannot collapse into "North Star Transport LLC"
      3. reversal of a personal name ("Arman Tevosyan" <-> "Tevosyan Arman")
      4. the input, trimmed

    existing_names is the iterable of keys already in the table; pass it to
    avoid creating a near-duplicate. Returns the canonical key string.
    """
    raw = str(name or '').strip()
    if not raw:
        return raw
    existing = [n for n in (existing_names or []) if n]
    existing_fold = {_fold(n): n for n in existing}

    # 1. exact / case+punctuation-insensitive
    f = _fold(raw)
    if f in existing_fold:
        return existing_fold[f]

    # 2. alias table - match the alias against the whole folded name, or
    #    against the name's tokens as a contiguous phrase. Deliberately not a
    #    substring test: that is what produced the NORTH STAR false merge.
    folded_tokens = _tokens(raw)
    for alias in sorted(CUSTOMER_ALIASES, key=len, reverse=True):
        target = CUSTOMER_ALIASES[alias]
        a_fold = _fold(alias)
        if f == a_fold:
            return existing_fold.get(_fold(target), target)
        a_tokens = _tokens(alias)
        # contiguous token-sequence match (e.g. "x shipping ..." contains
        # ["x","shipping"])
        if a_tokens and _contains_phrase(folded_tokens, a_tokens):
            canonical = existing_fold.get(_fold(target), target)
            return canonical

    # 3. personal-name reversal: "Arman Tevosyan" -> "Tevosyan Arman ..."
    words = raw.split()
    if len(words) == 2 or (len(words) == 3 and words[-1].lower().strip('.') in _PERSON_TOKENS):
        if len(words) == 2:
            reversed_name = f'{words[1]} {words[0]}'
        else:
            reversed_name = f'{words[1]} {words[0]} {words[2]}'
        rf = _fold(reversed_name)
        if rf in existing_fold:
            return existing_fold[rf]

    return raw


def _tokens(text):
    """Lower-case ASCII word tokens of a name."""
    s = unicodedata.normalize('NFKD', str(text or '')).encode('ascii', 'ignore').decode()
    return [w for w in re.split(r'[^a-z0-9]+', s.lower()) if w]


def _contains_phrase(tokens, phrase):
    """True if `phrase` appears as a contiguous run inside `tokens`."""
    n, m = len(tokens), len(phrase)
    if m == 0 or m > n:
        return False
    for i in range(n - m + 1):
        if tokens[i:i + m] == phrase:
            return True
    return False


def nameSimilarity(a, b):
    """Jaccard token similarity, 0.0-1.0, used for near-duplicate reporting."""
    ta = set(_fold(a).split()) or set()
    tb = set(_fold(b).split()) or set()
    if not ta or not tb:
        return 0.0
    return len(ta & tb) / len(ta | tb)


def _levenshtein_le(a, b, cap):
    """Bounded edit distance; returns cap+1 once it is known to exceed cap."""
    if abs(len(a) - len(b)) > cap:
        return cap + 1
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]


def findDuplicateNames(names, threshold=0.82, edit_threshold=2):
    """Return likely-duplicate name pairs among the keys.

    Catches what folding alone misses: real typos ("Logistcis") and
    transposition variants that never appear in the alias table.
    """
    items = [n for n in dict.fromkeys(names) if n]
    folded = [(n, _fold(n)) for n in items]
    pairs = []
    for i in range(len(folded)):
        for j in range(i + 1, len(folded)):
            na, fa = folded[i]
            nb, fb = folded[j]
            if fa == fb:
                pairs.append((na, nb, 1.0, 'same-when-folded'))
                continue
            # single-token typo check (e.g. Logistcis / Logistics)
            if fa and fb and len(fa) <= 32 and len(fb) <= 32:
                if _levenshtein_le(fa, fb, edit_threshold) <= edit_threshold:
                    pairs.append((na, nb, 0.95, 'within-2-chars'))
                    continue
            if ' ' in fa or ' ' in fb:
                sim = nameSimilarity(na, nb)
                if sim >= threshold:
                    pairs.append((na, nb, sim, 'token-overlap'))
    return pairs


# ---------------------------------------------------------------
# 4. Case-type vocabulary
# ---------------------------------------------------------------
# The closed set the UI dropdowns, the Bayes classifier and the group router
# all agree on. A case outside this set is a data-integrity defect: it breaks
# group routing and the "mine-first" queues.

CASE_TYPES = (
    'General Inquiry',
    'Bidding/Buy Now',
    'Load Plan',
    'Damage Claim',
    'Receiver Name Change',
    'Payment/Finance',
    'Release/BL Request',
    'Value Added Service',
    'Title Status',
    'Pickup Request',
    'Carfax Request',
    'OTP Request',
)

CASE_STATUSES = ('Open', 'Closed', 'Hold')
CASE_PRIORITIES = ('Low', 'Normal', 'High', 'Urgent')


def caseTypeValid(case_type):
    return case_type in CASE_TYPES


# Real-world synonyms the team types by hand, mapped onto the closed
# vocabulary. These are only applied when the incoming value is recognisably
# one of these words - anything else is PRESERVED, because silently rewriting
# an unknown type ("Green request") destroys meaning the team wrote on purpose.
CASE_TYPE_SYNONYMS = {
    'export': 'Release/BL Request',
    'bl': 'Release/BL Request',
    'release': 'Release/BL Request',
    'greenlight': 'Release/BL Request',
    'data entry': 'Value Added Service',
    'vas': 'Value Added Service',
    'account': 'General Inquiry',
    'rm': 'Payment/Finance',
    'finance': 'Payment/Finance',
    'payment': 'Payment/Finance',
    'title': 'Title Status',
    'title status': 'Title Status',
    'pickup': 'Pickup Request',
    'load': 'Load Plan',
    'loading': 'Load Plan',
    'damage': 'Damage Claim',
    'receiver': 'Receiver Name Change',
    'general': 'General Inquiry',
}
# NOTE: "green request" is deliberately NOT in the table above. It appears in
# live data (a real case) with a meaning only the team knows.
# Guessing "green light = release" and rewriting it on the next save would
# destroy intent, so it is preserved and reported instead. Add it here once
# the team confirms the intended mapping.
AMBIGUOUS_TYPES = ('Green request',)


def canonicalCaseType(case_type):
    """Snap a near-miss onto the closed vocabulary.

    1. exact member of CASE_TYPES            -> unchanged
    2. same words, different case/spacing   -> normalised to the member
    3. a known hand-typed synonym            -> the mapped member
    4. anything else                         -> returned UNCHANGED so the
       original meaning survives; callers flag it via caseTypeValid().
    """
    t = str(case_type or '').strip()
    if t in CASE_TYPES:
        return t
    key = re.sub(r'[^a-z]+', '', t.lower())
    for ct in CASE_TYPES:
        if re.sub(r'[^a-z]+', '', ct.lower()) == key:
            return ct
    flat = re.sub(r'[^a-z ]+', '', t.lower()).strip()
    if flat in CASE_TYPE_SYNONYMS:
        return CASE_TYPE_SYNONYMS[flat]
    return t


if __name__ == '__main__':  # tiny self-check
    assert isValidVin('21NMRSJF21F8N3P01')
    assert isValidVin('PK6MYFF792CUA4P0F')
    assert not isValidVin('PK6MYFF792CUA4P00')
    assert isContainer('MEDU8679689')
    assert classifyReference('45684950')[0] == KIND_AUCTION
    assert canonicalCaseType('  title status ') == 'Title Status'
    assert canonicalCaseType('Export') == 'Release/BL Request'
    # ambiguous live type must survive untouched
    assert canonicalCaseType('Green request') == 'Green request'
    # unknown types must SURVIVE, not be silently rewritten
    assert canonicalCaseType('Some bespoke thing') == 'Some bespoke thing'
    assert canonicalCustomerName('Silkroad', ['Silk Road Motors']) == 'Silk Road Motors'
    assert canonicalCustomerName('Arman Tevosyan', ['Tevosyan Arman Karen']) == 'Tevosyan Arman Karen'
    # the NORTH STAR false-merge must NOT happen
    existing = ['North Star Transport LLC', 'NORTH STAR SHIPPING AND LOGISTICS']
    assert canonicalCustomerName('NORTH STAR SHIPPING AND LOGISTICS', existing) == 'NORTH STAR SHIPPING AND LOGISTICS'
    assert canonicalCustomerName('NORTH STAR TRANSPORT LLC', existing) == 'North Star Transport LLC'
    print('pattern_engine self-check OK')
