/* VINdesk demo backend - answers the app's /api/ requests inside the browser.
 *
 * The showcase has no server. This file stands in for it with the same
 * request and response shapes, using sample data, so the page opens instantly.
 * Read-only reference data (policies, title codes, rules) comes from
 * seed/static.json, produced by the real server at build time. Changes are
 * kept in this browser only; "Reset demo" restores the sample data.
 */
(function () {
  'use strict';
  var KEY = 'vindesk_demo_v2';
  var realFetch = window.fetch.bind(window);
  var S = null;          // static.json
  var st = null;         // mutable state
  var ready = null;

  // ---------- state ----------
  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function now() { return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'); }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* full: keep in memory */ } }
  function load() {
    if (ready) return ready;
    ready = realFetch('seed/static.json', {cache: 'no-cache'}).then(function (r) { return r.json(); }).then(function (s) {
      S = s;
      var kept = null;
      try { kept = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { kept = null; }
      st = kept && kept.built === S.built ? kept : {
        built: S.built, data: clone(S.data), jobs: [], rules: clone(S.rules.rules || []),
        policies: clone(S.policies), storage: clone(S.storage), sessions: {},
        users: clone(S.users)
      };
      return st;
    });
    return ready;
  }

  // ---------- helpers ----------
  function json(body, status) {
    return new Response(JSON.stringify(body), {status: status || 200, headers: {'Content-Type': 'application/json'}});
  }
  function hash(s) {   // short stable revision string per customer record
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return ('00000000' + (h >>> 0).toString(16)).slice(-8);
  }
  function revs(customers) {
    var out = {};
    Object.keys(customers || {}).forEach(function (k) { out[k] = hash(JSON.stringify(customers[k])); });
    return out;
  }

  // ---------- references (mirror of the server's pattern engine) ----------
  var VAL = {}; '0123456789'.split('').forEach(function (d) { VAL[d] = +d; });
  'ABCDEFGHJKLMNPRSTUVWXYZ'.split('').forEach(function (c, i) { VAL[c] = [1, 2, 3, 4, 5, 6, 7, 8, 1, 2, 3, 4, 5, 7, 9, 2, 3, 4, 5, 6, 7, 8, 9][i]; });
  var W = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];
  function classify(ref) {
    var s = String(ref || '').trim().toUpperCase();
    if (!s) return ['free_ref', false];
    if (/^SALE[A-Z0-9]{10,}$/.test(s)) return ['auction_lot', false];
    if (/^[A-HJ-NPR-Z0-9]{17}$/.test(s)) {
      var t = 0; for (var i = 0; i < 17; i++) t += VAL[s[i]] * W[i];
      var r = t % 11; return ['vin', (r === 10 ? 'X' : String(r)) === s[8]];
    }
    if (/^[A-Z]{3,4}\d{7}$/.test(s)) return ['container', false];
    if (/^\d{6,10}$/.test(s)) return ['auction_lot', false];
    return ['free_ref', false];
  }
  function refEntry(ref, cn, v) {
    var cases = v.cases || [], k = classify(ref);
    return {ref: ref, custName: cn, kind: k[0], valid: k[1], container: v.container || '',
      linkedCaseIds: v.linkedCaseIds || [], open: cases.filter(function (c) { return c.status === 'Open'; }).length,
      total: cases.length, cases: cases};
  }
  function resolve(q) {
    q = (q || '').trim();
    var out = {query: q, kind: 'empty', valid: false, refs: [], cases: [], customers: [], suggestion: null};
    if (!q) return out;
    var cl = classify(q); out.kind = cl[0]; out.valid = cl[1];
    var up = q.toUpperCase(), lo = q.toLowerCase(), cs = st.data.customers || {}, seen = {};
    Object.keys(cs).forEach(function (cn) {
      var vs = (cs[cn] || {}).vehicles || {};
      if (cn.toLowerCase().indexOf(lo) >= 0) {
        var open = 0; Object.keys(vs).forEach(function (r) { (vs[r].cases || []).forEach(function (c) { if (c.status === 'Open') open++; }); });
        out.customers.push({name: cn, vehicles: Object.keys(vs).length, open: open});
      }
      Object.keys(vs).forEach(function (ref) {
        var ctr = String(vs[ref].container || '').toUpperCase();
        if (ref.toUpperCase().indexOf(up) < 0 && !(ctr && ctr.indexOf(up) >= 0)) return;
        seen[ref] = 1; out.refs.push(refEntry(ref, cn, vs[ref]));
      });
      Object.keys(vs).forEach(function (ref) {
        (vs[ref].cases || []).forEach(function (c) {
          var id = String(c.id || ''), t = String(c.ticketNo || '');
          if (!id || (id.toUpperCase().indexOf(up) < 0 && !(t && t.toUpperCase().indexOf(up) >= 0))) return;
          out.cases.push({id: id, ticketNo: t, custName: cn, ref: ref, type: c.type, status: c.status,
            priority: c.priority, followUpDate: c.followUpDate, details: c.details || '',
            assignedTo: c.assignedTo || '', createdAt: c.createdAt});
          if (!seen[ref]) { seen[ref] = 1; out.refs.push(refEntry(ref, cn, vs[ref])); }
        });
      });
    });
    if (out.cases.length && !out.customers.length) out.kind = 'case';
    else if (out.customers.length && !out.cases.length) out.kind = 'customer';
    return out;
  }

  // ---------- jobs (mirror of server/jobs.py) ----------
  var STATUSES = ['open', 'doing', 'blocked', 'done'], PRIOS = ['low', 'normal', 'high'];
  function tags(v) {
    var raw = typeof v === 'string' ? v.split(/[,\n]/) : (Array.isArray(v) ? v : []), out = [];
    raw.forEach(function (t) {
      t = String(t || '').trim().toLowerCase().replace(/[^a-z0-9 _-]/g, '').replace(/\s+/g, ' ').replace(/^[ _-]+|[ _-]+$/g, '');
      if (t && t.length <= 24 && out.indexOf(t) < 0 && out.length < 12) out.push(t);
    });
    return out;
  }
  function txt(v, n) { return v == null ? '' : String(v).replace(/\r\n?/g, '\n').trim().slice(0, n); }
  function normaliseJob(raw, ex, user) {
    ex = ex || {};
    var title = txt(raw.title, 200), body = txt(raw.body, 20000);
    if (!title && !body) return [null, 'a job needs a title or a body'];
    var status = (txt(raw.status == null ? 'open' : raw.status, 12).toLowerCase()) || 'open';
    if (STATUSES.indexOf(status) < 0) return [null, 'status must be one of: ' + STATUSES.join(', ')];
    var pr = (txt(raw.priority == null ? 'normal' : raw.priority, 12).toLowerCase()) || 'normal';
    if (PRIOS.indexOf(pr) < 0) return [null, 'priority must be one of: ' + PRIOS.join(', ')];
    var due = txt(raw.due, 10);
    if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) return [null, 'due must be a date in YYYY-MM-DD form'];
    var links = {}, L = raw.links !== undefined ? raw.links : ex.links;
    if (L && typeof L === 'object') ['customer', 'vin', 'caseId'].forEach(function (k) {
      var t = txt(L[k], 120); if (t) links[k] = k === 'vin' ? t.toUpperCase() : t;
    });
    var t = now(), d = t.slice(0, 10).replace(/-/g, '');
    return [{
      id: ex.id || ('JOB-' + d + '-' + Math.random().toString(16).slice(2, 8).toUpperCase()),
      title: title, body: body, tags: tags(raw.tags !== undefined ? raw.tags : ex.tags), status: status, priority: pr, due: due,
      assignee: txt(raw.assignee, 60), pinned: !!(raw.pinned !== undefined ? raw.pinned : ex.pinned),
      archived: !!(raw.archived !== undefined ? raw.archived : ex.archived), links: links,
      createdAt: ex.createdAt || t, createdBy: ex.createdBy || user, updatedAt: t, updatedBy: user,
      rev: (ex.rev || 0) + 1, history: (ex.history || []).slice()
    }, ''];
  }
  function snap(j) {
    return {title: j.title, body: j.body, tags: j.tags || [], status: j.status, priority: j.priority, due: j.due,
      assignee: j.assignee, pinned: !!j.pinned, archived: !!j.archived, links: j.links || {}};
  }
  function hist(job, user, action, changes) {
    job.history = [{time: now(), by: user, action: action, changes: changes || []}].concat(job.history || []).slice(0, 100);
    return job;
  }
  function jobMatches(j, q, tag, status, assignee, arch) {
    if (!arch && j.archived) return false;
    if (status && j.status !== status) return false;
    if (tag && (j.tags || []).indexOf(tag) < 0) return false;
    if (assignee && (j.assignee || '').toLowerCase() !== assignee.toLowerCase()) return false;
    if (q) {
      var n = q.toLowerCase(), hay = [j.title, j.body, j.assignee, (j.tags || []).join(' '),
        Object.keys(j.links || {}).map(function (k) { return j.links[k]; }).join(' ')];
      if (!hay.some(function (p) { return String(p || '').toLowerCase().indexOf(n) >= 0; })) return false;
    }
    return true;
  }
  function jobOrder(a, b) {
    var sr = {doing: 0, open: 1, blocked: 2, done: 3}, pr = {high: 0, normal: 1, low: 2};
    var ka = [a.pinned ? 0 : 1, sr[a.status] == null ? 4 : sr[a.status], pr[a.priority] == null ? 3 : pr[a.priority], a.due || '9999-12-31'];
    var kb = [b.pinned ? 0 : 1, sr[b.status] == null ? 4 : sr[b.status], pr[b.priority] == null ? 3 : pr[b.priority], b.due || '9999-12-31'];
    for (var i = 0; i < 4; i++) if (ka[i] !== kb[i]) return ka[i] < kb[i] ? -1 : 1;
    return (b.updatedAt || '').localeCompare(a.updatedAt || '');
  }
  function facets() {
    var s = {}; STATUSES.forEach(function (k) { s[k] = 0; }); var t = {};
    st.jobs.forEach(function (j) {
      if (j.archived) return; if (s[j.status] != null) s[j.status]++;
      (j.tags || []).forEach(function (x) { t[x] = (t[x] || 0) + 1; });
    });
    return {statuses: s, tags: Object.keys(t).sort(function (a, b) { return t[b] - t[a] || a.localeCompare(b); })
      .map(function (k) { return {tag: k, count: t[k]}; })};
  }

  // ---------- policy reminders (simplified mirror of server/policy_rules.py) ----------
  function norm(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
  function has(text, term) { term = norm(term); return !!term && (' ' + text + ' ').indexOf(' ' + term + ' ') >= 0; }
  function matchRules(ctx) {
    var text = norm([ctx.details, ctx.state, ctx.loadingPoint, ctx.auction, ctx.port, ctx.customer, ctx.vin]
      .concat(ctx.tags || [], ctx.vins || []).filter(Boolean).join(' '));
    var today = new Date().toISOString().slice(0, 10), rank = {critical: 0, warn: 1, info: 2}, found = [];
    st.rules.forEach(function (r) {
      if (r.active === false || (r.expiresAt && r.expiresAt < today) || (r.effectiveDate && r.effectiveDate > today)) return;
      var why = [];
      if ((r.customers || []).length) {
        var c = norm(ctx.customer), hit = r.customers.filter(function (n) { n = norm(n); return n && c && (c.indexOf(n) >= 0 || n.indexOf(c) >= 0); })[0];
        if (!hit) return; why.push('customer: ' + hit);
      }
      if ((r.caseTypes || []).length) {
        if (r.caseTypes.map(norm).indexOf(norm(ctx.caseType)) < 0) return; why.push('case type: ' + (ctx.caseType || ''));
      }
      [['states', 'state', 'state: '], ['loadingPoints', 'loadingPoint', 'loading: ']].forEach(function (f) {
        if (!why || !(r[f[0]] || []).length) return;
        var h = r[f[0]].filter(function (v) { return has(text, v) || norm(ctx[f[1]]) === norm(v); })[0];
        if (!h) { why = null; return; } why.push(f[2] + String(h).toUpperCase());
      });
      if (!why) return;
      if ((r.keywords || []).length) {
        var k = r.keywords.filter(function (w) { return has(text, w); });
        if (r.keywordMode === 'all' ? k.length !== r.keywords.length : !k.length) return;
        why.push((r.keywordMode === 'all' ? 'keywords: ' + r.keywords.join(', ') : 'keyword: ' + k.slice(0, 3).join(', ')));
      }
      found.push({id: r.id, title: r.title, kind: r.kind || 'policy', priority: r.priority || 'info', amount: r.amount,
        currency: r.currency || 'USD', note: r.note || '', source: r.source || '', reason: why.join(' / ')});
    });
    found.sort(function (a, b) { return (rank[a.priority] || 9) - (rank[b.priority] || 9) || a.title.toLowerCase().localeCompare(b.title.toLowerCase()); });
    return {matches: found, checked: st.rules.length};
  }

  // ---------- routes ----------
  function userList() { return Object.keys(st.users).map(function (n) { return {username: n, role: st.users[n].role}; }); }
  function route(method, path, q, body, h) {
    var tok = h['x-auth-token'] || '', s = (tok && st.sessions[tok]) || null;
    var user = s ? s.username : '', admin = !!(s && s.role === 'admin');
    if (path === '/api/auth/login') {
      var u = st.users[body.username];
      if (!u || String(body.pin) !== u.pin) return json({success: false, error: 'Invalid username or PIN'}, 401);
      var token = Math.random().toString(16).slice(2) + Math.random().toString(16).slice(2) + Date.now().toString(16);
      var exp = Math.floor(Date.now() / 1000) + 12 * 3600;
      st.sessions[token] = {username: body.username, role: u.role, permissions: u.permissions, expires: exp};
      save();
      return json({success: true, token: token, username: body.username, role: u.role, permissions: u.permissions, expires: exp});
    }
    if (path === '/api/auth/verify') return s ? json(Object.assign({valid: true}, s)) : json({valid: false}, 401);
    if (!s) return json({error: 'authentication required'}, 401);
    if (path === '/api/me' || path === '/api/auth/me') return json(s);
    if (path === '/api/auth/logout') { delete st.sessions[tok]; save(); return json({success: true}); }

    if (method === 'GET') {
      if (path === '/api/data/all') {
        var all = clone(st.data);
        if (admin) all.users = userList();
        all._customer_revs = revs(st.data.customers);
        return json(all);
      }
      if (path.indexOf('/api/data/') === 0) {
        var name = path.split('/').pop();
        return name in st.data ? json(st.data[name]) : json({error: 'not found'}, 404);
      }
      if (path === '/api/resolve') return json(resolve(q.get('q')));
      if (path === '/api/policies') return json(st.policies);
      if (path === '/api/policy-rules') return json({rules: st.rules, count: st.rules.length, summary: S.rules.summary || {}});
      if (path === '/api/storage/policy') return json(st.storage);
      if (path === '/api/title-codes') return json(S.titleCodes);
      if (path === '/api/playbooks') return json(S.playbooks);
      if (path === '/api/backups') return json(S.backups);
      if (path === '/api/tasks/reminders') return json(S.taskReminders);
      if (path === '/api/tasks/stats') return json(S.taskStats);
      if (path === '/api/deals') return json({deals: st.data.deals || []});
      if (path === '/api/backup') return json({success: true, ok: true, name: 'backup_demo.json', note: 'Demo: nothing is written'});
      if (path === '/api/jobs') {
        var list = st.jobs.filter(function (j) {
          return jobMatches(j, (q.get('q') || '').trim(), (q.get('tag') || '').trim().toLowerCase(), (q.get('status') || '').trim().toLowerCase(),
            (q.get('assignee') || '').trim(), /^(1|true|yes|all)$/i.test(q.get('archived') || ''));
        }).sort(jobOrder);
        var lim = Math.min(Math.max(parseInt(q.get('limit') || '200', 10) || 200, 1), 500), off = Math.max(parseInt(q.get('offset') || '0', 10) || 0, 0);
        var page = list.slice(off, off + lim);
        return json({jobs: page, count: page.length, total: list.length, offset: off, limit: lim, facets: facets()});
      }
      if (path.indexOf('/api/jobs/') === 0) {
        var id = decodeURIComponent(path.slice(10)).replace(/\/+$/, ''), jb = st.jobs.filter(function (x) { return x.id === id; })[0];
        return jb ? json({job: jb}) : json({error: 'job not found'}, 404);
      }
      return json({error: 'Not available in the demo'}, 404);
    }

    // POST
    var resp, code = 200;
    if (path === '/api/data/save') {
      if (!body.name) return json({error: 'name required'}, 400);
      st.data[body.name] = body.data;
      resp = body.name === 'customers' ? {success: true, conflicts: [], customer_revs: revs(body.data)} : {success: true};
    } else if (path === '/api/data/save_batch' || path === '/api/data/save_all') {
      resp = {success: true};
      Object.keys(body).forEach(function (k) { if (['_customer_revs', 'customer_revs', 'users'].indexOf(k) < 0) st.data[k] = body[k]; });
      if (body.customers) { resp.conflicts = []; resp.customer_revs = revs(body.customers); }
    } else if (path === '/api/jobs') {
      var r1 = normaliseJob(body, null, user);
      if (r1[1]) return json({error: r1[1]}, 400);
      st.jobs.unshift(hist(r1[0], user, 'created')); resp = {success: true, job: r1[0]}; code = 201;
    } else if (path === '/api/jobs/update') {
      var i = -1; st.jobs.forEach(function (x, k) { if (x.id === body.id) i = k; });
      if (i < 0) return json({error: 'job not found'}, 404);
      var ex = st.jobs[i];
      if ('rev' in body && +body.rev !== +(ex.rev || 0)) return json({error: 'This note changed since you opened it. Reload it to see the latest version.', current: ex}, 409);
      var r2 = normaliseJob(Object.assign(snap(ex), body), ex, user);
      if (r2[1]) return json({error: r2[1]}, 400);
      var b4 = snap(ex), af = snap(r2[0]);
      var ch = Object.keys(af).filter(function (k) { return JSON.stringify(b4[k]) !== JSON.stringify(af[k]); })
        .map(function (k) { return {field: k, from: b4[k], to: af[k]}; });
      st.jobs[i] = hist(r2[0], user, 'updated', ch); resp = {success: true, job: st.jobs[i]};
    } else if (path === '/api/jobs/delete') {
      var n0 = st.jobs.length; st.jobs = st.jobs.filter(function (x) { return x.id !== body.id; });
      if (st.jobs.length === n0) return json({error: 'job not found'}, 404);
      resp = {success: true, deleted: body.id};
    } else if (path === '/api/jobs/bulk') {
      var ids = body.ids || [], saved = [];
      if (body.action === 'delete') st.jobs = st.jobs.filter(function (x) { return ids.indexOf(x.id) < 0; });
      else st.jobs.forEach(function (x, k) {
        if (ids.indexOf(x.id) < 0) return;
        var p = snap(x);
        if (body.action === 'status') p.status = body.value;
        else if (body.action === 'archive') p.archived = !!body.value;
        else if (body.action === 'pin') p.pinned = !!body.value;
        else if (body.action === 'assign') p.assignee = body.value || '';
        else if (body.action === 'tag') p.tags = (x.tags || []).concat([body.value]);
        var r3 = normaliseJob(p, x, user);
        if (!r3[1]) { st.jobs[k] = hist(r3[0], user, 'bulk ' + body.action); saved.push(st.jobs[k]); }
      });
      resp = {success: true, jobs: saved, count: saved.length};
    } else if (path === '/api/jobs/duplicates') {
      resp = {duplicates: [], count: 0};
    } else if (path === '/api/deals') {
      var deals = st.data.deals || [];
      if (body.delete) {
        var n1 = deals.length; deals = deals.filter(function (d) { return d.id !== String(body.delete); });
        if (deals.length === n1) return json({error: 'deal not found'}, 404);
        st.data.deals = deals; resp = {success: true, deleted: String(body.delete)};
      } else {
        var incoming = Array.isArray(body.deals) ? body.deals : [body.deal || body], out = [];
        incoming.forEach(function (d) {
          if (!d || typeof d !== 'object') return;
          d = clone(d); d.id = d.id || ('DEAL-' + Date.now().toString(36).toUpperCase());
          d.updatedAt = now(); d.createdAt = d.createdAt || d.updatedAt;
          deals = deals.filter(function (x) { return x.id !== d.id; }); deals.unshift(d); out.push(d);
        });
        st.data.deals = deals; resp = {success: true, saved: out, errors: []};
      }
    } else if (path === '/api/policies') {
      if (!admin) return json({error: 'admin only'}, 403);
      var defs = S.policies.defaults || [], secs;
      if (body.reset === true || body.reset === 'all') secs = clone(defs);
      else if (body.reset) {
        var keep = [].concat(body.reset).map(String);
        secs = st.policies.sections.map(function (x) {
          var d = defs.filter(function (y) { return y.id === x.id; })[0];
          return keep.indexOf(String(x.id)) >= 0 && d ? clone(d) : x;
        });
      } else if (Array.isArray(body.sections)) secs = body.sections;
      else return json({error: 'sections required'}, 400);
      st.policies = {sections: secs, defaults: defs, custom: JSON.stringify(secs) !== JSON.stringify(defs), count: secs.length};
      resp = {success: true, sections: secs};
    } else if (path === '/api/policy-rules') {
      st.rules = (body.rules || []).map(function (r, k) {
        r = clone(r); r.id = r.id || ('RULE-' + Date.now().toString(36).toUpperCase() + k); r.active = r.active !== false; return r;
      });
      resp = {success: true, rules: st.rules, count: st.rules.length, summary: {}};
    } else if (path === '/api/policy-rules/match') {
      resp = matchRules(body || {});
    } else if (path === '/api/policy-rules/used') {
      resp = {success: true, count: (body.ids || []).length};
    } else if (path === '/api/storage/policy') {
      if (!admin) return json({error: 'admin only'}, 403);
      st.storage = {freeBusinessDays: +body.freeBusinessDays || 3, dailyRate: +body.dailyRate || 0, holidays: body.holidays || []};
      resp = {success: true, storage: st.storage};
    } else if (path.indexOf('/api/tasks/') === 0) {
      var tasks = st.data.tasks || (st.data.tasks = []), act = path.slice(11);
      if (act === 'create') {
        if (!(body.title || '').trim()) return json({error: 'Missing title'}, 400);
        var task = {id: 'TSK-' + String(Date.now()).slice(-6), title: body.title.trim(), description: (body.description || '').trim(),
          assignee: (body.assignee || 'Unassigned').trim(), caseId: (body.caseId || '').trim(), custName: body.custName || '',
          vin: body.vin || '', priority: body.priority || 'Normal', dueDate: (body.dueDate || '').trim(),
          reminderMins: parseInt(body.reminderMins || 60, 10), status: 'Open', createdAt: new Date().toISOString(),
          completedAt: null, reassignments: 0};
        tasks.push(task); resp = {success: true, task: task, tasks: tasks};
      } else {
        var tk = tasks.filter(function (x) { return x.id === body.id; })[0];
        if (!tk) return json({error: 'Task not found'}, 404);
        if (act === 'update') { Object.keys(body.fields || {}).forEach(function (k) { tk[k] = body.fields[k]; }); resp = {success: true, task: tk, tasks: tasks}; }
        else if (act === 'complete') { tk.status = body.done ? 'Done' : 'Open'; tk.completedAt = body.done ? new Date().toISOString() : null; resp = {success: true, tasks: tasks}; }
        else if (act === 'delete') { st.data.tasks = tasks.filter(function (x) { return x.id !== body.id; }); resp = {success: true, tasks: st.data.tasks}; }
        else return json({error: 'unknown task action'}, 404);
      }
    } else if (path === '/api/case/delete') {
      var cu = (st.data.customers || {})[body.custName || body.customer] || {}, v = (cu.vehicles || {})[body.vin || body.ref];
      if (v) v.cases = (v.cases || []).filter(function (c) { return c.id !== body.caseId && c.id !== body.id; });
      resp = {success: true};
    } else if (path === '/api/customers/delete') {
      if (!admin) return json({error: 'admin only'}, 403);
      (body.names || [body.name]).forEach(function (n) { delete st.data.customers[n]; });
      resp = {success: true};
    } else if (path === '/api/auth/list_users') {
      if (!admin) return json({error: 'admin only'}, 403);
      resp = {success: true, users: userList()};
    } else if (path === '/api/auth/add_user') {
      if (!admin) return json({error: 'admin only'}, 403);
      if (!body.username || !body.pin) return json({error: 'username and pin required'}, 400);
      var role = body.role === 'admin' ? 'admin' : 'agent';
      st.users[body.username] = {pin: String(body.pin), role: role, permissions: (role === 'admin' ? st.users['Demo Admin'] : st.users['Agent One']).permissions};
      resp = {success: true};
    } else if (path === '/api/auth/remove_user') {
      if (!admin) return json({error: 'admin only'}, 403);
      if (body.username === 'Demo Admin') return json({error: 'The demo admin cannot be removed'}, 400);
      delete st.users[body.username]; resp = {success: true};
    } else if (path === '/api/auth/change_pin') {
      if (body.newPin) st.users[user].pin = String(body.newPin);
      resp = {success: true};
    } else if (path === '/api/auth/admin_reset_pin') {
      if (!admin) return json({error: 'admin only'}, 403);
      if (st.users[body.username] && body.newPin) st.users[body.username].pin = String(body.newPin);
      resp = {success: true};
    } else if (path === '/api/backup') {
      if (!admin) return json({error: 'admin only'}, 403);
      resp = {success: true, ok: true, name: 'backup_demo.json', note: 'Demo: nothing is written'};
    } else if (path === '/api/backups/restore') {
      return json({success: false, error: 'Restore is not available in the demo. Use "Reset demo" instead.'}, 400);
    } else if (['/api/playbooks/learn', '/api/bayesian/merge', '/api/bayesian/reset', '/api/migrate'].indexOf(path) >= 0) {
      resp = {success: true};
    } else {
      return json({error: 'Not available in the demo'}, 404);
    }
    save();
    return json(resp, code);
  }

  function headerObject(h) {
    var out = {};
    if (!h) return out;
    if (typeof Headers !== 'undefined' && h instanceof Headers) { h.forEach(function (v, k) { out[k.toLowerCase()] = v; }); return out; }
    if (Array.isArray(h)) { h.forEach(function (p) { out[String(p[0]).toLowerCase()] = p[1]; }); return out; }
    Object.keys(h).forEach(function (k) { out[k.toLowerCase()] = h[k]; });
    return out;
  }

  window.fetch = async function (input, init) {
    var url = new URL(typeof input === 'string' ? input : input.url, location.href);
    var at = url.pathname.indexOf('/api/');
    if (at < 0 || url.origin !== location.origin) return realFetch(input, init);
    init = init || {};
    await load();
    var method = String(init.method || (input && input.method) || 'GET').toUpperCase();
    var h = Object.assign(headerObject(input && input.headers), headerObject(init.headers));
    var raw = init.body == null ? '' : (typeof init.body === 'string' ? init.body : await new Response(init.body).text());
    var body = {};
    try { body = raw ? JSON.parse(raw) : {}; } catch (e) { body = {}; }
    try {
      return route(method, url.pathname.slice(at), url.searchParams, body || {}, h);
    } catch (e) {
      console.error('VINdesk demo backend', e);
      return json({error: 'Demo error: ' + (e && e.message || e)}, 500);
    }
  };

  window.vindeskResetDemo = function () {
    if (!confirm('Reset the demo? All changes you made in this browser are removed.')) return;
    localStorage.removeItem(KEY);
    Object.keys(localStorage).forEach(function (k) { if (/^(crm|vindesk_)/.test(k)) localStorage.removeItem(k); });
    location.reload();
  };

  function banner() {
    if (document.getElementById('vd-banner')) return;
    var b = document.createElement('div');
    b.id = 'vd-banner';
    b.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:99999;background:#1f3864;color:#fff;' +
      'font:13px/1.4 system-ui,sans-serif;padding:7px 14px;display:flex;gap:14px;align-items:center;flex-wrap:wrap';
    b.innerHTML = '<b>VINdesk demo</b><span>Sample data only. Your changes stay in this browser.</span>' +
      '<span>Log in: <b>Demo Admin</b> 111111 &middot; <b>Agent One</b> 222222 &middot; <b>Agent Two</b> 333333</span>' +
      '<button id="vd-reset" style="margin-left:auto;background:#fff;color:#1f3864;border:0;border-radius:6px;' +
      'padding:4px 10px;font-weight:600;cursor:pointer">Reset demo</button>';
    document.body.appendChild(b);
    document.getElementById('vd-reset').onclick = window.vindeskResetDemo;
    // the app keeps room for the banner, so Sign out and page bottoms are never hidden under it
    var root = document.documentElement;
    var fit = function () { root.style.setProperty('--vd-banner-h', (b.offsetHeight || 0) + 'px'); };
    fit();
    if (window.ResizeObserver) new ResizeObserver(fit).observe(b); else window.addEventListener('resize', fit);
  }
  function accounts() {   // a demo account button fills the sign-in form and moves focus to "Sign in"
    var btns = document.querySelectorAll('.vd-acct');
    Array.prototype.forEach.call(btns, function (b) {
      b.setAttribute('aria-pressed', 'false');
      b.addEventListener('click', function () {
        Array.prototype.forEach.call(btns, function (x) { x.setAttribute('aria-pressed', String(x === b)); });
        document.getElementById('loginUser').value = b.dataset.user;
        document.getElementById('loginPin').value = b.dataset.pin;
        var err = document.getElementById('loginError'); if (err) err.textContent = '';
        document.querySelector('.vd-landing .login-sub').focus();
      });
    });
  }
  function onReady() { banner(); accounts(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', onReady); else onReady();
  load();
})();
