"""Customer-facing policies and procedures.

Single source of truth for the text agents quote to customers. The server
serves it through ``GET /api/policies``; an admin can edit it in the app and
the edits are persisted in ``data/policies.json`` as a full replacement list.

Keep the wording factual: these are commitments, not marketing copy. Each
section has:

    id       stable slug (used by the editor and the tests)
    group    heading in the UI ("Storage & payment", ...)
    title    card title
    summary  one sentence shown under the title
    bullets  the actual procedure, one point per bullet
    updated  ISO date of the last wording change
"""

DEFAULT_POLICIES = [
    {
        'id': 'yard-dropoff',
        'group': 'Yard & delivery',
        'title': 'Delivering your own vehicle to a company yard (self pickup)',
        'summary': 'Book an appointment first, and confirm we can load the vehicle before you deliver it.',
        'bullets': [
            'Get an appointment before delivering a vehicle to any company yard.',
            'Check with us that we can load the vehicle before delivering it. In rare cases we cannot or will not load: water/flood vehicles, fully burnt vehicles, or a vehicle with a theft record.',
            'Vehicles marked as mix loading are loaded within 1 day, and in the worst case within 2 weeks.',
            'Provide the receiver name. The vehicle is released to that receiver after we collect the shipping debt.',
            'After loading, allow 20 days to a maximum of 90 days for the vehicle to reach Poti or any final destination you choose.',
            'Self-pickup shipping charges are: shipping + SUV surcharge + electric/hybrid surcharge. If you ask us to load the vehicle as a single unit in a container, 2x shipping applies (1 unit instead of 2).',
            'If a vehicle arrives with a non-exportable title we must order a new title: $400 normal (2 weeks) or $450 urgent (1 week). Check the Titles tab for the code.',
        ],
        'updated': '2026-11-02',
    },
    {
        'id': 'pickup-request',
        'group': 'Pickup & dispatch',
        'title': 'Pickup and dispatch: the three options',
        'summary': 'What you need to request depends on whether you buy from your own account or through the company.',
        'bullets': [
            'Bought from your own account: request a pickup and we arrange the driver. If storage occurs we analyse it from the date of your pickup request and give you credit for anything that is not valid on you.',
            'Bought through our accounts: no request is needed. We handle pickup and dispatch, and calculate any storage or late-payment fee from your payment date.',
            'Bought through our accounts but you want to deliver it yourself: we can give a gate-pass PIN only if you promise to load the vehicle with us. If you buy through us but do not load with us, we cannot share our accounts and cannot give a gate-pass PIN.',
            'Full loading option: you send the vehicles yourself and create full container load plans. A full shipping rate is shared, and hybrid, EV, SUV and title-ordering charges are added according to dimensions, fuel type and documents.',
            'Mix loading option: we provide a mix-loading rate and calculate everything from the purchase date until delivery at the final destination.',
            'Towing: if you do the towing, only the shipping price list applies. If we tow for a full loading option, we share a towing rate file and the shipping price list separately.',
        ],
        'updated': '2026-11-02',
    },
    {
        'id': 'storage-free-days',
        'group': 'Storage & payment',
        'title': 'Storage: 3 business free days',
        'summary': 'The payment date is free day 1. Storage through the 3rd business day is yours; after that it is the company’s responsibility.',
        'bullets': [
            'We have 3 free business days for auction-side storage, counted from the payment date. The payment date itself is day 1.',
            'Example: you buy on the 1st and pay on the 2nd, so the free days are the 2nd, 3rd and 4th. Storage charged on those days is your responsibility.',
            'Storage charged from the next calendar day after the 3rd business day is covered by the company.',
            'If the vehicle is not picked up for a week, the first 3 days of storage are your responsibility and the remaining days are covered by us. Such delays happen while we deal with the auction and find drivers.',
            'Weekends and public holidays are skipped when counting the 3 free days. After the cutoff, storage is counted in calendar days because the yard charges every day.',
            'The Invoices tab calculates this split for you: enter the payment date, the storage period and the daily rate, then press "Calculate split". "Save storage to case" stores the split on the case.',
        ],
        'updated': '2026-11-02',
    },
    {
        'id': 'late-payment',
        'group': 'Storage & payment',
        'title': 'Late payment',
        'summary': 'Payment on the 4th day is late. Pay in the first days to avoid the fee.',
        'bullets': [
            'A late-payment fee applies when the payment is made on the 4th day, because the 3 free business days are counted from the payment date.',
            'This is standard for Copart. For IAAI it sometimes differs, and for some locations the rule may differ.',
            'Pay in the first days after purchase, and pay the shipping charges before the vehicle arrives, to avoid extra charges and delays.',
        ],
        'updated': '2026-11-02',
    },
    {
        'id': 'insurance',
        'group': 'Insurance & charges',
        'title': 'Insurance and damage',
        'summary': 'We cover damage caused on our side between loading and unloading. Before and after is not covered.',
        'bullets': [
            'We compensate for damage that occurs on our side from the day we load the vehicle until it is unloaded.',
            'Damage before loading or after unloading is not our responsibility and is not compensated.',
            'For luxury and expensive vehicles we recommend wrapping, which prevents potential minor damage. Accepting 2x shipping is the safer option for keeping the vehicle in the condition you bought it.',
        ],
        'updated': '2026-11-02',
    },
    {
        'id': 'extra-charges',
        'group': 'Insurance & charges',
        'title': 'Extra charges to expect',
        'summary': 'These are the charges that are added on top of the base shipping rate.',
        'bullets': [
            'Non-exportable title: ordering a new title costs $400 normal (2 weeks) or $450 urgent (1 week). The Titles tab lists the known codes; the list is not complete, so always confirm with the auction.',
            'Hybrid, EV and SUV surcharges are added per vehicle, according to fuel type and dimensions.',
            '2x shipping applies when you request a single unit in a container instead of two units.',
            'Towing is charged separately when the company arranges it (see the towing rate file).',
            'Wrapping is optional and recommended for luxury or expensive vehicles.',
        ],
        'updated': '2026-11-02',
    },
    {
        'id': 'customer-storage-message',
        'group': 'Customer messages',
        'title': 'Storage policy: message you can send a customer',
        'summary': 'Ready-to-copy wording that explains the 3 free business days in customer language.',
        'bullets': [
            'Dear customer, please allow us to explain our storage policy.',
            'The rule: when you pay for a car we cannot pick it up from the auction immediately. We need time to arrange a driver and collect the vehicle; location, distance to our warehouse, car condition, weather and driver availability all affect this.',
            'Therefore, for the first 3 business days after your payment we are not responsible for any storage charges during this period.',
            'Example: you buy a car on Monday and make payment on Tuesday. The free days are Tuesday, Wednesday and Thursday (3 business days). Storage charged until Thursday is charged on your invoice; storage charged after Thursday is charged to the company, we pay it.',
            'In short: once you pay, the auction storage fees for up to 3 business days are your responsibility; anything beyond that is ours.',
        ],
        'updated': '2026-11-02',
    },
    {
        'id': 'electric-restricted-vehicles',
        'group': 'Shipping & compliance',
        'title': 'Vehicle purchase, Copart and electric vehicle notice',
        'summary': 'What customers must know before buying: export-only vehicles, the Copart broker fee and the electric-vehicle loading rules.',
        'bullets': [
            'All vehicles bought through our accounts are for export only. They cannot be used, driven or registered in the United States.',
            'We are an authorized auction broker. We give you broker account access to buy at Copart auctions. A $50 broker fee is charged by the auction and added to your Copart invoice.',
            'Shipping is arranged only through the company. Third-party shipping companies are not allowed.',
            'Flooded EVs or EVs with damaged batteries will not be loaded or shipped.',
            'The company is not responsible for costs or delays that result from buying a flooded or battery-damaged EV.',
            'Vehicles marked Biohazard will not be loaded or shipped.',
            'Healthy EVs can be shipped: a maximum of 2 EVs per container, and the rest of the container is filled with gasoline vehicles.',
            'Please review these points before purchasing to avoid delays, extra costs or a rejected shipment.',
        ],
        'updated': '2026-11-17',
    },
    {
        'id': 'damage-claims-policy',
        'group': 'Damage claims',
        'title': 'Vehicle handling and damage claims policy',
        'summary': 'How a vehicle is handled and which minor cosmetic marks are not eligible for a claim.',
        'bullets': [
            'During shipping a vehicle is loaded, handled with forklifts, transported and unloaded. It may also be moved with other loading equipment.',
            'Because of this handling, and because of the long distances involved, minor cosmetic marks can occur. Some marks may have been present before shipment but not visible in the inspection photos.',
            'Minor cosmetic imperfections are not eligible for damage claims or compensation. This includes minor scratches and hairline marks, surface marks and scuffs, bumper scuffs and marks, and other minor cosmetic imperfections.',
            'The company will not accept claims or provide compensation for these minor cosmetic marks.',
            'Report any major damage with photos through your WhatsApp group so the CRM Department can review it.',
        ],
        'updated': '2026-11-17',
    },
]

SECTION_IDS = [s['id'] for s in DEFAULT_POLICIES]

MAX_SECTIONS = 60
MAX_BULLETS = 40
MAX_TEXT = 2000


def clean_sections(sections):
    """Validate + normalise a policy list from the browser.

    Returns (clean, error). A malformed payload is rejected as a whole: a
    half-written policy is worse than no edit, because agents quote it.
    """
    if not isinstance(sections, list) or not sections:
        return None, 'policies must be a non-empty list'
    if len(sections) > MAX_SECTIONS:
        return None, 'too many sections (max %d)' % MAX_SECTIONS

    clean, seen = [], set()
    for raw in sections:
        if not isinstance(raw, dict):
            return None, 'each policy must be an object'
        sid = str(raw.get('id') or '').strip()
        title = str(raw.get('title') or '').strip()
        if not sid or not title:
            return None, 'every policy needs an id and a title'
        if sid in seen:
            return None, 'duplicate policy id: ' + sid
        if len(sid) > 80 or len(title) > 200:
            return None, 'policy id or title is too long'
        bullets = raw.get('bullets')
        if not isinstance(bullets, list):
            return None, 'policy %s needs a bullets list' % sid
        if len(bullets) > MAX_BULLETS:
            return None, 'too many bullets in %s (max %d)' % (sid, MAX_BULLETS)
        clean_bullets = []
        for item in bullets:
            text = str(item or '').strip()
            if not text:
                continue
            clean_bullets.append(text[:MAX_TEXT])
        if not clean_bullets:
            return None, 'policy %s has no text' % sid
        clean.append({
            'id': sid,
            'group': str(raw.get('group') or 'General').strip()[:120] or 'General',
            'title': title[:200],
            'summary': str(raw.get('summary') or '').strip()[:400],
            'bullets': clean_bullets,
            'updated': str(raw.get('updated') or '').strip()[:32],
        })
        seen.add(sid)
    return clean, None


def as_text(section):
    """Plain-text rendering used by the Copy button and by the tests."""
    parts = [section.get('title') or '']
    if section.get('summary'):
        parts.append(section['summary'])
    parts.extend(section.get('bullets') or [])
    return '\n\n'.join(p for p in parts if p)
