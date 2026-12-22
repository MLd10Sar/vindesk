/* VINdesk demo: auction deadline clock.
 *
 * Every car won at auction has two clocks: the payment deadline and the last
 * free storage day. This module adds a Deadlines tab and a strip on the
 * Action Center that count both down, lets the team mark a car paid or picked
 * up, and totals the late fees and storage that were avoided.
 *
 * Demo only: sale dates are generated from each VIN relative to today, so the
 * countdowns are always live. Rules start from public auction pages and are
 * editable; marks and rules are kept in this browser.
 */
(function () {
  'use strict';
  var KEY = 'vindesk_deadlines_v1';
  var DAY = 864e5;
  var DEFAULT_RULES = {
    Copart:  { payDays: 3, payCount: 'business', inclusive: true,  lateFee: 50, freeDays: 3,  freeInclusive: true,  storage: 25,
               note: 'Pay within 3 business days counting the sale day; $50 late fee. Storage after 3 days counting the sale day; the daily rate depends on the yard (example rate).' },
    IAAI:    { payDays: 4, payCount: 'calendar', inclusive: false, lateFee: 50, freeDays: 2,  freeInclusive: false, storage: 50,
               note: 'Foreign buyers: award day + 4 days; late fee $50 or 2%, whichever is higher. Free storage award day + 2 at many branches, then about $50 a day.' },
    Manheim: { payDays: 3, payCount: 'business', inclusive: false, lateFee: 40, freeDays: 14, freeInclusive: false, storage: 10,
               note: 'Due on the purchase date; a 3% late fee (minimum $40) after business day 3. Some locations charge $10 a day after 14 days.' }
  };
  var SOURCES = '<a href="https://copart.com/content/us/en/blog/how-auction-fees-work-at-copart" target="_blank" rel="noopener">Copart fees</a> · ' +
    '<a href="https://www.iaai.com/US/Locations/334" target="_blank" rel="noopener">IAAI branch rules</a> · ' +
    '<a href="https://site.manheim.com/en/marketplace-policies/us-policies/purchase-terms-overview.html" target="_blank" rel="noopener">Manheim purchase terms</a>';

  // ---------- state ----------
  function loadState() {
    var s = null;
    try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { s = null; }
    s = s || {};
    s.marks = s.marks || {};
    s.rules = s.rules || JSON.parse(JSON.stringify(DEFAULT_RULES));
    return s;
  }
  var state = loadState();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* storage full: keep in memory */ } }
  var filter = 'open';

  // ---------- dates ----------
  function startOfDay(d) { var x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
  function addDays(d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; }
  function addBusinessDays(d, n) { var x = new Date(d); while (n > 0) { x = addDays(x, 1); if (x.getDay() % 6) n--; } return x; }
  function dueAt(sale, days, count, inclusive) {   // deadline is 5 PM on the last allowed day
    var n = inclusive ? days - 1 : days, d = startOfDay(sale);
    if (count === 'business') { if (inclusive && !(d.getDay() % 6)) d = addBusinessDays(d, 1); d = addBusinessDays(d, n); }
    else d = addDays(d, n);
    d.setHours(17, 0, 0, 0); return d;
  }
  function fmtDate(d) { return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }) + ', ' + d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); }
  function fmtLeft(ms) {
    var a = Math.abs(ms), d = Math.floor(a / DAY), h = Math.floor(a % DAY / 36e5), m = Math.floor(a % 36e5 / 6e4);
    return d ? d + ' d ' + h + ' h' : h ? h + ' h ' + m + ' m' : m + ' m';
  }
  function money(n) { return '$' + Math.round(n).toLocaleString(); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  // ---------- demo cars ----------
  function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function cars() {
    var list = [], cs = (typeof customers !== 'undefined' && customers) || {}, today = startOfDay(new Date());
    Object.keys(cs).forEach(function (cn) {
      Object.keys((cs[cn] && cs[cn].vehicles) || {}).forEach(function (vin) {
        var h = hash(vin), auction = ['Copart', 'Copart', 'IAAI', 'Manheim', 'IAAI'][h % 5];
        var ago = (h >>> 3) % 12, sale = addDays(today, -ago); sale.setHours(10, 0, 0, 0);
        // a believable mix: older cars mostly done, recent ones still open, a few slipping
        var paid = null, picked = null, r = (h >>> 7) % 10;
        if (ago >= 6) { if (r) { paid = addDays(sale, 1); if (r > 2) picked = addDays(sale, 2); } }
        else if (ago >= 2) { if (r < 6) paid = addDays(sale, 1); if (r < 3) picked = addDays(sale, 2); }
        var m = state.marks[vin] || {};
        if ('paid' in m) paid = m.paid ? new Date(m.paid) : null;
        if ('picked' in m) picked = m.picked ? new Date(m.picked) : null;
        list.push({ vin: vin, customer: cn, auction: auction, sale: sale, paid: paid, picked: picked });
      });
    });
    return list;
  }
  function evaluate(c, now) {
    var r = state.rules[c.auction] || DEFAULT_RULES[c.auction];
    var payDue = dueAt(c.sale, r.payDays, r.payCount, r.inclusive), freeEnd = dueAt(c.sale, r.freeDays, 'calendar', r.freeInclusive);
    var step, deadline, risk = 0, avoided = 0;
    if (!c.paid) { step = 'pay'; deadline = payDue; if (now > payDue) risk += r.lateFee; }
    else if (!c.picked) { step = 'pickup'; deadline = freeEnd; }
    else step = 'done';
    if (!c.picked && now > freeEnd) risk += Math.ceil((now - freeEnd) / DAY) * r.storage;
    if (c.paid && c.paid <= payDue) avoided += r.lateFee;
    // storage avoided: what would have built up by today if the car had stayed at the yard (capped at 30 days)
    if (c.picked && c.picked <= freeEnd && now > freeEnd) avoided += Math.min(30, Math.ceil((now - freeEnd) / DAY)) * r.storage;
    var left = deadline ? deadline - now : Infinity;
    var level = step === 'done' ? 'done' : left < 0 ? 'late' : left < DAY ? 'soon' : 'ok';
    return { step: step, deadline: deadline, left: left, level: level, risk: risk, avoided: avoided, payDue: payDue, freeEnd: freeEnd, rule: r };
  }
  function summary() {
    var now = new Date(), month = new Date(now.getFullYear(), now.getMonth(), 1), rows = cars().map(function (c) { return { c: c, e: evaluate(c, now) }; });
    var s = { rows: rows, late: 0, soon: 0, risk: 0, avoided: 0, met: 0 };
    rows.forEach(function (x) {
      if (x.e.level === 'late') s.late++; else if (x.e.level === 'soon') s.soon++;
      s.risk += x.e.risk;
      if ((x.c.paid && x.c.paid >= month) || (x.c.picked && x.c.picked >= month)) { s.avoided += x.e.avoided; if (x.e.avoided) s.met++; }
    });
    return s;
  }

  // ---------- view ----------
  var CSS = '' +
    '#deadlines-tab .dl-sub{color:var(--muted,#6f695e);margin:-4px 0 18px;max-width:70ch}' +
    '.dl-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:18px}' +
    '.dl-kpi{background:var(--surface,#fffdf9);border:1px solid var(--line,#e3ddd1);border-radius:12px;padding:14px 16px}' +
    '.dl-kpi b{display:block;font-size:28px;line-height:1.1;font-variant-numeric:tabular-nums;letter-spacing:-.01em}' +
    '.dl-kpi span{font-size:13px;color:var(--muted,#6f695e)}' +
    '.dl-kpi.late b{color:var(--bad,#9f3a2c)}.dl-kpi.soon b{color:var(--warn,#8a6516)}.dl-kpi.good b{color:var(--ok,#2f6b46)}' +
    '.dl-bar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:10px}' +
    '.dl-chip{font:inherit;font-size:13px;font-weight:600;padding:5px 12px;border-radius:99px;border:1px solid var(--line,#e3ddd1);background:var(--surface,#fff);cursor:pointer;color:inherit}' +
    '.dl-chip[aria-pressed="true"]{background:var(--ink,#1c1a17);color:#fff;border-color:var(--ink,#1c1a17)}' +
    '.dl-table{width:100%;border-collapse:collapse;background:var(--surface,#fffdf9);border:1px solid var(--line,#e3ddd1);border-radius:12px;overflow:hidden}' +
    '.dl-table th{text-align:left;font-size:12px;letter-spacing:.04em;text-transform:uppercase;color:var(--muted,#6f695e);padding:10px 12px;border-bottom:1px solid var(--line,#e3ddd1);background:var(--surface-2,#f7f4ee)}' +
    '.dl-table td{padding:10px 12px;border-bottom:1px solid var(--line,#efe9dd);vertical-align:middle;font-size:14px}' +
    '.dl-table tr:last-child td{border-bottom:0}' +
    '.dl-vin{font:inherit;font-weight:600;font-variant-numeric:tabular-nums;letter-spacing:.03em;cursor:pointer;color:inherit;background:none;border:0;padding:0;text-decoration:underline;text-decoration-color:var(--line,#d1c9b8);text-underline-offset:3px}' +
    '.dl-clock{display:inline-flex;align-items:center;gap:6px;font-weight:700;font-size:13px;padding:4px 10px;border-radius:99px;white-space:nowrap;font-variant-numeric:tabular-nums}' +
    '.dl-clock.late{background:var(--bad-soft,#f6e2de);color:var(--bad,#9f3a2c)}.dl-clock.soon{background:var(--warn-soft,#f4edda);color:var(--warn,#8a6516)}' +
    '.dl-clock.ok{background:var(--ok-soft,#e3efe6);color:var(--ok,#2f6b46)}.dl-clock.done{background:var(--surface-2,#efebe2);color:var(--muted,#6f695e)}' +
    '.dl-auction{font-size:12px;font-weight:700;padding:2px 8px;border-radius:6px;background:var(--surface-2,#efebe2)}' +
    '.dl-acts{display:flex;gap:6px;justify-content:flex-end}' +
    '.dl-risk{color:var(--bad,#9f3a2c);font-weight:600;font-size:13px;margin-top:4px}' +
    '.dl-rules{margin-top:18px;background:var(--surface,#fffdf9);border:1px solid var(--line,#e3ddd1);border-radius:12px;padding:12px 16px}' +
    '.dl-rules summary{cursor:pointer;font-weight:700}' +
    '.dl-rules table{margin-top:12px;border-collapse:collapse;width:100%}.dl-rules td,.dl-rules th{padding:6px 8px;font-size:13px;text-align:left;vertical-align:top}' +
    '.dl-rules input,.dl-rules select{width:72px;padding:4px 6px;font:inherit;font-size:13px;border:1px solid var(--line,#d1c9b8);border-radius:6px;background:#fff}' +
    '.dl-rules select{width:96px}.dl-rules .note{color:var(--muted,#6f695e);max-width:46ch}' +
    '.dl-strip{display:flex;align-items:center;gap:16px;flex-wrap:wrap;padding:12px 16px;margin:0 0 14px;border-radius:12px;background:var(--surface,#fffdf9);border:1px solid var(--line,#e3ddd1);border-left:4px solid var(--accent,#9a3f22)}' +
    '.dl-strip b{font-variant-numeric:tabular-nums}.dl-strip .late{color:var(--bad,#9f3a2c)}.dl-strip .soon{color:var(--warn,#8a6516)}.dl-strip .good{color:var(--ok,#2f6b46)}' +
    '.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}' +
    '@media (max-width:900px){.dl-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.dl-table .hide-sm{display:none}}';

  function clockHtml(e) {
    if (e.level === 'done') return '<span class="dl-clock done">Picked up</span>';
    var what = e.step === 'pay' ? 'Pay' : 'Storage';
    var txt = e.left < 0 ? (e.step === 'pay' ? 'Payment late ' : 'Storage running ') + fmtLeft(e.left)
                         : (e.step === 'pay' ? 'Pay in ' : 'Free storage ends in ') + fmtLeft(e.left);
    return '<span class="dl-clock ' + e.level + '" title="' + what + ' deadline: ' + esc(fmtDate(e.deadline)) + '">' + txt + '</span>';
  }
  function render() {
    var box = document.getElementById('deadlines-tab');
    if (!box) return;
    var s = summary(), order = { late: 0, soon: 1, ok: 2, done: 3 };
    var rows = s.rows.filter(function (x) {
      return filter === 'all' ? true : filter === 'open' ? x.e.step !== 'done' : filter === 'pay' ? x.e.step === 'pay' : filter === 'pickup' ? x.e.step === 'pickup' : x.e.step === 'done';
    }).sort(function (a, b) { return order[a.e.level] - order[b.e.level] || a.e.left - b.e.left; });
    var chips = [['open', 'Open'], ['pay', 'Unpaid'], ['pickup', 'Waiting pickup'], ['done', 'Picked up'], ['all', 'All']].map(function (c) {
      return '<button type="button" class="dl-chip" aria-pressed="' + (filter === c[0]) + '" data-dl-filter="' + c[0] + '">' + c[1] + '</button>';
    }).join('');
    var body = rows.map(function (x) {
      var c = x.c, e = x.e, acts = '';
      if (e.step === 'pay') acts = '<button type="button" class="btn btn-small btn-primary" data-dl-mark="paid" data-vin="' + esc(c.vin) + '">Mark paid</button>';
      else if (e.step === 'pickup') acts = '<button type="button" class="btn btn-small btn-primary" data-dl-mark="picked" data-vin="' + esc(c.vin) + '">Mark picked up</button>' +
        '<button type="button" class="btn btn-small" data-dl-undo="paid" data-vin="' + esc(c.vin) + '">Undo paid</button>';
      else acts = '<button type="button" class="btn btn-small" data-dl-undo="picked" data-vin="' + esc(c.vin) + '">Undo</button>';
      return '<tr><td>' + clockHtml(e) + (e.risk ? '<div class="dl-risk">' + money(e.risk) + ' in fees so far</div>' : '') + '</td>' +
        '<td><button type="button" class="dl-vin" data-dl-open="' + esc(c.customer) + '">' + esc(c.vin) + '</button><div style="font-size:13px;color:var(--muted,#6f695e)">' + esc(c.customer) + '</div></td>' +
        '<td><span class="dl-auction">' + esc(c.auction) + '</span></td>' +
        '<td class="hide-sm">' + esc(c.sale.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })) + '</td>' +
        '<td class="hide-sm">' + (e.deadline ? esc(fmtDate(e.deadline)) : '—') + '</td>' +
        '<td><div class="dl-acts">' + acts + '</div></td></tr>';
    }).join('') || '<tr><td colspan="6" style="padding:28px;text-align:center;color:var(--muted,#6f695e)">Nothing here. Every car in this view is on time.</td></tr>';
    var rules = Object.keys(state.rules).map(function (a) {
      var r = state.rules[a];
      return '<tr><th>' + a + '</th>' +
        '<td><input type="number" min="0" max="30" aria-label="' + a + ' days to pay" data-dl-rule="' + a + '.payDays" value="' + r.payDays + '"> ' +
        '<select aria-label="' + a + ' day type" data-dl-rule="' + a + '.payCount"><option value="business"' + (r.payCount === 'business' ? ' selected' : '') + '>business</option><option value="calendar"' + (r.payCount === 'calendar' ? ' selected' : '') + '>calendar</option></select></td>' +
        '<td>$<input type="number" min="0" aria-label="' + a + ' late fee" data-dl-rule="' + a + '.lateFee" value="' + r.lateFee + '"></td>' +
        '<td><input type="number" min="0" max="60" aria-label="' + a + ' free storage days" data-dl-rule="' + a + '.freeDays" value="' + r.freeDays + '"></td>' +
        '<td>$<input type="number" min="0" aria-label="' + a + ' storage per day" data-dl-rule="' + a + '.storage" value="' + r.storage + '"></td>' +
        '<td class="note">' + esc(r.note || '') + '</td></tr>';
    }).join('');
    box.innerHTML = '<h2>Auction deadlines</h2>' +
      '<p class="dl-sub">Every car won at auction has two clocks: the payment deadline and the last free storage day. VINdesk counts both down, so nothing slips into late fees or storage.</p>' +
      '<div class="dl-kpis">' +
      '<div class="dl-kpi late"><b>' + s.late + '</b><span>past a deadline now</span></div>' +
      '<div class="dl-kpi soon"><b>' + s.soon + '</b><span>due in the next 24 hours</span></div>' +
      '<div class="dl-kpi late"><b>' + money(s.risk) + '</b><span>fees building up now</span></div>' +
      '<div class="dl-kpi good"><b>' + money(s.avoided) + '</b><span>fees avoided this month (' + s.met + ' cars on time)</span></div></div>' +
      '<div class="dl-bar">' + chips + '</div>' +
      '<table class="dl-table"><thead><tr><th>Clock</th><th>Car</th><th>Auction</th><th class="hide-sm">Sold</th><th class="hide-sm">Deadline</th><th><span class="sr-only">Actions</span></th></tr></thead><tbody>' + body + '</tbody></table>' +
      '<details class="dl-rules"><summary>Auction rules (editable)</summary>' +
      '<table><thead><tr><th></th><th>Pay within</th><th>Late fee</th><th>Free storage days</th><th>Storage / day</th><th>From the auction</th></tr></thead><tbody>' + rules + '</tbody></table>' +
      '<p style="font-size:13px;color:var(--muted,#6f695e);margin:10px 0 0">Starting values come from public pages (' + SOURCES + ') and vary by branch: set your own yards. ' +
      '<button type="button" class="btn btn-small" data-dl-reset-rules>Reset rules</button></p></details>';
    renderStrip(s);
    renderCount(s);
  }
  function renderStrip(s) {
    var host = document.getElementById('action-tab');
    if (!host) return;
    var el = document.getElementById('dlStrip');
    if (!el) {
      el = document.createElement('div'); el.id = 'dlStrip'; el.className = 'dl-strip';
      var h2 = host.querySelector('h2'); if (h2) h2.insertAdjacentElement('afterend', el); else host.prepend(el);
    }
    s = s || summary();
    el.innerHTML = '<b>Auction deadlines</b>' +
      '<span><b class="late">' + s.late + '</b> past due</span>' +
      '<span><b class="soon">' + s.soon + '</b> due in 24 h</span>' +
      '<span><b class="good">' + money(s.avoided) + '</b> fees avoided this month</span>' +
      '<button type="button" class="btn btn-small" style="margin-left:auto" onclick="switchTab(\'deadlines\')">Open deadlines</button>';
  }
  function renderCount(s) {
    var c = document.getElementById('dlTabCount');
    if (!c) return;
    var n = s.late + s.soon; c.textContent = n; c.hidden = !n;
  }

  // ---------- events ----------
  document.addEventListener('click', function (ev) {
    var t = ev.target.closest && ev.target.closest('[data-dl-filter],[data-dl-mark],[data-dl-undo],[data-dl-open],[data-dl-reset-rules]');
    if (!t) return;
    if (t.dataset.dlFilter) filter = t.dataset.dlFilter;
    if (t.dataset.dlMark) { var m = state.marks[t.dataset.vin] = state.marks[t.dataset.vin] || {}; m[t.dataset.dlMark] = new Date().toISOString(); if (t.dataset.dlMark === 'picked' && !m.paid && !('paid' in m)) m.paid = m.picked; save(); }
    if (t.dataset.dlUndo) { var u = state.marks[t.dataset.vin] = state.marks[t.dataset.vin] || {}; u[t.dataset.dlUndo] = null; if (t.dataset.dlUndo === 'paid') u.picked = null; save(); }
    if (t.dataset.dlOpen) { if (typeof jumpToCase === 'function') jumpToCase(t.dataset.dlOpen); return; }
    if ('dlResetRules' in t.dataset) { state.rules = JSON.parse(JSON.stringify(DEFAULT_RULES)); save(); }
    render();
  });
  document.addEventListener('change', function (ev) {
    var t = ev.target; if (!t.dataset || !t.dataset.dlRule) return;
    var p = t.dataset.dlRule.split('.'), r = state.rules[p[0]];
    r[p[1]] = t.type === 'number' ? Math.max(0, Number(t.value) || 0) : t.value;
    save(); render();
  });

  // ---------- mount ----------
  function mount() {
    if (!document.getElementById('deadlines-tab')) {
      var style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
      var jobsBtn = document.querySelector('.tab[onclick*="\'jobs\'"]');
      if (jobsBtn) jobsBtn.insertAdjacentHTML('afterend', '<button class="tab" onclick="switchTab(\'deadlines\')">Deadlines<span class="tab-count" id="dlTabCount" hidden></span></button>');
      var jobsTab = document.getElementById('jobs-tab'), sec = document.createElement('div');
      sec.id = 'deadlines-tab'; sec.className = 'tab-content';
      if (jobsTab) jobsTab.insertAdjacentElement('afterend', sec); else document.body.appendChild(sec);
    }
    if (typeof window.switchTab === 'function' && !window.switchTab._dl) {
      var orig = window.switchTab;
      window.switchTab = function (n) { var r = orig.apply(this, arguments); if (n === 'deadlines' || n === 'action') render(); return r; };
      window.switchTab._dl = true;
    }
    render();
  }
  function whenReady() {   // the app fills `customers` after sign-in; render again once it has data
    mount();
    var tries = 0, t = setInterval(function () {
      tries++;
      if ((typeof customers !== 'undefined' && Object.keys(customers || {}).length) || tries > 120) { clearInterval(t); render(); }
    }, 500);
    setInterval(function () {   // keep the clocks ticking while a screen that shows them is open
      var tab = document.getElementById('deadlines-tab'), act = document.getElementById('action-tab');
      if ((tab && tab.classList.contains('active')) || (act && act.classList.contains('active'))) render();
    }, 30000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', whenReady); else whenReady();
  window.vindeskDeadlines = { render: render, summary: summary, dueAt: dueAt };
})();
