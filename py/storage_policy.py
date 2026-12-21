"""Storage responsibility policy (the company "3 business free days").

Business rule
-------------
When the company pays for a vehicle, the clock starts on the payment date. The company is not
responsible for storage during the first **3 business days** (the payment date
counts as day 1). Any storage charged on or before that third business day is
billed to the customer; storage charged from the next calendar day onwards is
the company's responsibility.

Example from the policy:
    purchase Monday, payment Tuesday
    Tue = day 1, Wed = day 2, Thu = day 3  -> free until Thursday
    storage through Thursday -> customer
    storage from Friday      -> the company

Weekends are skipped when *counting* the three free days. Once the cutoff date
is known, storage itself is counted in **calendar days**, because yards charge
every day. Public holidays can be supplied and are also skipped when counting.

This module is pure (no I/O), so it is safe to call from the API, the invoice
builder, tools and tests.
"""

from datetime import date, datetime, timedelta

DEFAULT_FREE_BUSINESS_DAYS = 3
DEFAULT_DAILY_RATE = 0.0


def _as_date(value):
    """Accept date/datetime/ISO string and return a date."""
    if value is None:
        return None
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    text = str(value).strip()
    if not text:
        return None
    # Accept full ISO timestamps and plain YYYY-MM-DD.
    try:
        return datetime.fromisoformat(text.replace('Z', '+00:00')).date()
    except ValueError:
        return date.fromisoformat(text[:10])


def _holiday_set(holidays):
    out = set()
    for h in holidays or ():
        d = _as_date(h)
        if d:
            out.add(d)
    return out


def is_business_day(day, holidays=()):
    """Monday-Friday and not in the holiday list."""
    d = _as_date(day)
    return d is not None and d.weekday() < 5 and d not in _holiday_set(holidays)


def next_business_day(day, holidays=()):
    """Return `day` if it is a business day, else the next business day."""
    d = _as_date(day)
    if d is None:
        return None
    hs = _holiday_set(holidays)
    while d.weekday() >= 5 or d in hs:
        d += timedelta(days=1)
    return d


def add_business_days(day, count, holidays=()):
    """Add `count` business days to `day` (count=0 returns the next business day).

    The start day itself is not counted; use `free_until()` when the start day
    should count as day 1.
    """
    d = next_business_day(day, holidays)
    if d is None:
        return None
    hs = _holiday_set(holidays)
    remaining = max(0, int(count))
    while remaining > 0:
        d += timedelta(days=1)
        if d.weekday() < 5 and d not in hs:
            remaining -= 1
    return d


def free_until(payment_date, free_days=DEFAULT_FREE_BUSINESS_DAYS, holidays=()):
    """Third business day counting the payment date as day 1.

    If the payment date is a weekend/holiday, counting starts on the next
    business day.
    """
    start = next_business_day(payment_date, holidays)
    if start is None:
        return None
    return add_business_days(start, max(0, int(free_days) - 1), holidays)


def analyze(payment_date, storage_start=None, storage_end=None,
            daily_rate=DEFAULT_DAILY_RATE, holidays=(),
            free_days=DEFAULT_FREE_BUSINESS_DAYS, today=None):
    """Split storage charges into customer-paid and company-paid portions.

    Returns a dict with ISO dates, day counts and amounts. `storage_start`
    defaults to the payment date and `storage_end` defaults to today.
    """
    pay = _as_date(payment_date)
    if pay is None:
        return {'ok': False, 'error': 'paymentDate is required (YYYY-MM-DD)'}

    start = _as_date(storage_start) or pay
    end = _as_date(storage_end) or _as_date(today) or date.today()
    free_end = free_until(pay, free_days, holidays)

    if end < start:
        return {'ok': False, 'error': 'storageEnd cannot be before storageStart'}
    if free_end is None:
        return {'ok': False, 'error': 'could not compute the free-storage cutoff'}

    total_days = (end - start).days + 1
    customer_end = min(end, free_end)
    customer_days = max(0, (customer_end - start).days + 1) if customer_end >= start else 0
    company_start = max(start, free_end + timedelta(days=1))
    company_days = max(0, (end - company_start).days + 1) if company_start <= end else 0

    rate = float(daily_rate or 0)

    return {
        'ok': True,
        'policy': {
            'freeBusinessDays': int(free_days),
            'paymentDate': pay.isoformat(),
            'freeUntil': free_end.isoformat(),
            'rule': 'Free until the 3rd business day (payment date = day 1); '
                    'storage through that date is billed to the customer, '
                    'storage after it is the company’s responsibility.',
        },
        'storageStart': start.isoformat(),
        'storageEnd': end.isoformat(),
        'totalDays': total_days,
        'customerDays': customer_days,
        'companyDays': company_days,
        'dailyRate': rate,
        'customerAmount': round(customer_days * rate, 2),
        'companyAmount': round(company_days * rate, 2),
        'totalAmount': round(total_days * rate, 2),
    }
