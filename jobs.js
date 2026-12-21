/* ==========================================================================
   JOBS — shared notebook board
   Server-owned records, one HTTP call per change. This file only touches the
   #jobs-tab subtree; it never writes into crm.js globals or the save_batch
   blob, so a stale tab can't overwrite the board.

   API: GET /api/jobs, GET /api/jobs/<id>, POST /api/jobs,
        POST /api/jobs/update, POST /api/jobs/delete, POST /api/jobs/bulk
   ========================================================================== */
(function () {
  'use strict';

  var API = '/api/jobs';
  var STATUS_ORDER = ['open', 'doing', 'blocked', 'done'];
  var STATUS_LABEL = {open: 'Open', doing: 'In progress', blocked: 'Blocked', done: 'Done'};
  var PRIORITY_LABEL = {low: 'Low', normal: 'Normal', high: 'High'};
  var LINK_LABEL = {customer: 'Customer', vin: 'VIN', caseId: 'Case'};

  var state = {
    jobs: [],
    facets: {statuses: {}, tags: []},
    total: 0,
    q: '',
    tag: '',
    status: '',
    archived: false,
    editing: null,
    confirmDelete: '',
    saving: false,
    loaded: false,
    error: '',
    links: {},
    dismissed: {},
    suggestions: [],
    dupe: null,
    dupeAcked: ''
  };
  var requestSeq = 0;

  var VIN_RE = /\b[A-HJ-NPR-Z0-9]{17}\b/gi;
  var CASE_RE = /\bCRM-[A-Za-z0-9-]{3,}\b/gi;

  function $(id) { return document.getElementById(id); }

  function crmGraph() {
    try { return (typeof customers !== 'undefined' && customers) || {}; } catch (e) { return {}; }
  }

  function findCrmCase(id) {
    try { return typeof findCaseById === 'function' ? findCaseById(id) : null; } catch (e) { return null; }
  }

  function hasVin(vin) {
    var graph = crmGraph();
    var needle = String(vin || '').toUpperCase();
    return Object.keys(graph).some(function (name) {
      var vehicles = (graph[name] || {}).vehicles || {};
      return Object.keys(vehicles).some(function (key) { return key.toUpperCase() === needle; });
    });
  }

  function namePattern(name) {
    var escaped = String(name).toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp('(^|[^a-z0-9])' + escaped + '($|[^a-z0-9])', 'i');
  }

  function detectSuggestions(text, links) {
    links = links || {};
    var out = [];
    var seen = {};
    var add = function (key, value, label, context) {
      if (!value || links[key]) return;
      var sig = key + ':' + String(value).toLowerCase();
      if (seen[sig]) return;
      seen[sig] = true;
      out.push({key: key, value: value, label: label, context: context});
    };

    var vins = String(text).match(VIN_RE) || [];
    vins.forEach(function (vin) {
      vin = vin.toUpperCase();
      if (hasVin(vin)) add('vin', vin, 'VIN ' + vin, 'from the note');
    });

    var caseIds = String(text).match(CASE_RE) || [];
    caseIds.forEach(function (id) {
      id = String(id).toUpperCase();
      var hit = findCrmCase(id);
      if (!hit) return;
      add('caseId', id, 'case ' + id, hit.cn || '');
      add('customer', hit.cn, hit.cn, 'from case ' + id);
      add('vin', hit.vin, 'VIN ' + hit.vin, 'from case ' + id);
    });

    if (String(text).length >= 4) {
      var names = Object.keys(crmGraph())
        .filter(function (name) { return String(name).length >= 4; })
        .sort(function (a, b) { return String(b).length - String(a).length; });
      names.forEach(function (name) {
        if (out.some(function (s) { return s.key === 'customer'; })) return;
        if (namePattern(name).test(String(text))) add('customer', name, name, 'customer');
      });
    }
    return out.slice(0, 6);
  }

  function syncLinksFromText(auto) {
    var title = $('jobTitle') ? $('jobTitle').value : '';
    var body = $('jobBody') ? $('jobBody').value : '';
    var found = detectSuggestions(title + '\n' + body, state.links).filter(function (s) {
      return !state.dismissed[s.key + ':' + String(s.value).toLowerCase()];
    });
    if (auto) {
      var strong = found.filter(function (s) { return s.key !== 'customer'; });
      strong.forEach(function (s) {
        if (!state.links[s.key]) state.links[s.key] = s.value;
      });
      var customers = found.filter(function (s) { return s.key === 'customer'; });
      if (!state.links.customer && customers.length === 1) {
        state.links.customer = customers[0].value;
      }
      found = found.filter(function (s) { return !state.links[s.key]; });
    }
    state.suggestions = found;
    renderLinks();
  }


  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[ch];
    });
  }

  function request(path, options) {
    if (typeof apiFetch === 'function') return apiFetch(path, options || {});
    var opts = options || {};
    opts.headers = Object.assign({'Content-Type': 'application/json'}, opts.headers || {});
    var token = '';
    try { token = localStorage.getItem('crm_token') || ''; } catch (e) { token = ''; }
    if (token) opts.headers['X-Auth-Token'] = token;
    return fetch(path, opts);
  }

  function todayISO() {
    var now = new Date();
    return now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') +
      '-' + String(now.getDate()).padStart(2, '0');
  }

  function shortDate(iso) {
    if (!iso) return '';
    var d = new Date(iso + 'T00:00:00');
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleDateString(undefined, {day: 'numeric', month: 'short'});
  }

  function relTime(iso) {
    if (!iso) return '';
    var then = new Date(iso);
    if (isNaN(then.getTime())) return '';
    var seconds = Math.round((Date.now() - then.getTime()) / 1000);
    if (seconds < 90) return 'just now';
    if (seconds < 3600) return Math.round(seconds / 60) + 'm ago';
    if (seconds < 86400) return Math.round(seconds / 3600) + 'h ago';
    if (seconds < 604800) return Math.round(seconds / 86400) + 'd ago';
    return then.toLocaleDateString(undefined, {day: 'numeric', month: 'short'});
  }

  function bodyHtml(text) {
    return esc(text)
      .replace(/(https?:\/\/[^\s<]+)/g, function (url) {
        return '<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + url + '</a>';
      })
      .replace(/\n/g, '<br>');
  }

  /* ---------------------------------------------------------------- data */

  function placeholder() {
    var list = $('jobList');
    if (!list) return;
    list.innerHTML = '<div class="job-board-skeleton" aria-hidden="true">' +
      '<div class="job-skeleton"></div><div class="job-skeleton"></div><div class="job-skeleton"></div>' +
      '</div>';
  }

  function refresh() {
    var seq = ++requestSeq;
    if (!state.loaded) placeholder();
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.tag) params.set('tag', state.tag);
    if (state.status) params.set('status', state.status);
    if (state.archived) params.set('archived', '1');
    params.set('limit', '500');
    return request(API + '?' + params.toString())
      .then(function (res) {
        return res.json().then(function (data) {
          if (!res.ok) throw new Error(data && data.error ? data.error : 'Could not load jobs.');
          return data;
        });
      })
      .then(function (data) {
        if (seq !== requestSeq) return;
        state.jobs = Array.isArray(data.jobs) ? data.jobs : [];
        state.facets = data.facets || {statuses: {}, tags: []};
        state.total = data.total || state.jobs.length;
        state.loaded = true;
        state.error = '';
        render();
        renderSummary();
      })
      .catch(function (err) {
        if (seq !== requestSeq) return;
        state.error = (err && err.message) || 'Could not load jobs.';
        render();
      });
  }

  /* -------------------------------------------------------------- render */

  function renderSummary() {
    var count = $('jobCount');
    if (count) {
      count.textContent = state.loaded ? (state.total + (state.total === 1 ? ' job' : ' jobs')) : '';
    }
    var badge = $('jobsTabCount');
    if (badge) {
      var open = (state.facets && state.facets.statuses) || {};
      var live = (open.open || 0) + (open.doing || 0) + (open.blocked || 0);
      badge.textContent = state.loaded && live ? String(live) : '';
      badge.hidden = !(state.loaded && live);
    }
  }

  function renderStatusFilters() {
    var host = $('jobStatusFilters');
    if (!host) return;
    var counts = (state.facets && state.facets.statuses) || {};
    var all = 0;
    STATUS_ORDER.forEach(function (key) { all += counts[key] || 0; });
    var html = '<button type="button" class="job-filter' + (state.status ? '' : ' is-active') +
      '" data-status-filter="">All <span>' + all + '</span></button>';
    STATUS_ORDER.forEach(function (key) {
      html += '<button type="button" class="job-filter' + (state.status === key ? ' is-active' : '') +
        '" data-status-filter="' + key + '">' + STATUS_LABEL[key] +
        ' <span>' + (counts[key] || 0) + '</span></button>';
    });
    host.innerHTML = html;
  }

  function renderTagFilters() {
    var host = $('jobTagFilters');
    if (!host) return;
    var tags = (state.facets && state.facets.tags) || [];
    if (state.tag && !tags.some(function (t) { return t.tag === state.tag; })) {
      tags = [{tag: state.tag, count: 0}].concat(tags);
    }
    if (!tags.length) { host.innerHTML = ''; return; }
    var html = '<span class="job-chips-label">Tags</span>';
    html += tags.slice(0, 18).map(function (item) {
      return '<button type="button" class="job-chip' + (state.tag === item.tag ? ' is-active' : '') +
        '" data-tag-filter="' + esc(item.tag) + '" aria-pressed="' + (state.tag === item.tag) + '">' +
        esc(item.tag) + '<span>' + item.count + '</span></button>';
    }).join('');
    if (state.tag) {
      html += '<button type="button" class="job-chip job-chip-clear" data-tag-filter="">Clear tag</button>';
    }
    host.innerHTML = html;
  }

  function linkChips(job) {
    var links = job.links || {};
    var keys = ['customer', 'vin', 'caseId'].filter(function (key) { return links[key]; });
    if (!keys.length) return '';
    return '<div class="job-links">' + keys.map(function (key) {
      return '<span class="job-link" title="' + LINK_LABEL[key] + '">' +
        '<span class="job-link-label">' + LINK_LABEL[key] + '</span>' +
        '<span class="job-link-value">' + esc(links[key]) + '</span></span>';
    }).join('') + '</div>';
  }

  function cardHtml(job) {
    var overdue = job.due && job.status !== 'done' && job.due < todayISO();
    var editing = state.editing && state.editing.id === job.id;
    var tags = (job.tags || []).map(function (tag) {
      return '<button type="button" class="job-tag" data-act="tag" data-tag="' + esc(tag) + '">#' + esc(tag) + '</button>';
    }).join('');
    var meta = [];
    if (job.due) meta.push('<span class="job-due' + (overdue ? ' is-overdue' : '') + '">' +
      (overdue ? 'Overdue ' : 'Due ') + shortDate(job.due) + '</span>');
    if (job.assignee) meta.push('<span class="job-owner">' + esc(job.assignee) + '</span>');
    meta.push('<span class="job-stamp">' + (job.updatedAt ? relTime(job.updatedAt) : '') + '</span>');
    var archived = !!job.archived;
    var deleteLabel = state.confirmDelete === job.id ? 'Confirm delete' : 'Delete';

    return '<article class="job-card' + (job.pinned ? ' is-pinned' : '') +
      (editing ? ' is-editing' : '') + '" data-id="' + esc(job.id) + '" data-status="' + esc(job.status) + '">' +
      '<div class="job-card-top">' +
        '<button type="button" class="job-pin' + (job.pinned ? ' is-on' : '') + '" data-act="pin" ' +
          'aria-pressed="' + (!!job.pinned) + '" title="' + (job.pinned ? 'Unpin' : 'Pin to top') + '">' +
          '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" ' +
            'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
            '<path d="M12 17v5"/><path d="M9 3h6l-1 6 4 4H6l4-4-1-6z"/></svg>' +
        '</button>' +
        '<h3 class="job-title">' + (job.title ? esc(job.title) : '<span class="job-untitled">Untitled note</span>') + '</h3>' +
        '<span class="job-prio p-' + esc(job.priority) + '">' + PRIORITY_LABEL[job.priority] + '</span>' +
      '</div>' +
      (job.body ? '<div class="job-body">' + bodyHtml(job.body) + '</div>' : '') +
      (tags ? '<div class="job-tags">' + tags + '</div>' : '') +
      linkChips(job) +
      '<div class="job-foot">' +
        '<label class="job-status-wrap"><span class="sr-only">Status</span>' +
          '<select class="job-status" data-act="status">' +
            STATUS_ORDER.map(function (key) {
              return '<option value="' + key + '"' + (job.status === key ? ' selected' : '') + '>' +
                STATUS_LABEL[key] + '</option>';
            }).join('') +
          '</select></label>' +
        '<div class="job-meta">' + meta.join('') + '</div>' +
      '</div>' +
      '<div class="job-tools">' +
        '<button type="button" class="job-tool" data-act="edit">' + (editing ? 'Editing' : 'Edit') + '</button>' +
        '<button type="button" class="job-tool" data-act="to-case" title="Draft a case from this note">To case</button>' +
        '<button type="button" class="job-tool" data-act="archive">' + (archived ? 'Restore' : 'Archive') + '</button>' +
        '<button type="button" class="job-tool' + (state.confirmDelete === job.id ? ' is-danger' : '') +
          '" data-act="delete">' + deleteLabel + '</button>' +
      '</div>' +
    '</article>';
  }

  function renderBoard() {
    var list = $('jobList');
    if (!list) return;
    if (state.error) {
      list.innerHTML = '<div class="job-state job-state-error">' +
        '<h3>Jobs could not load</h3><p>' + esc(state.error) + '</p>' +
        '<button type="button" class="btn btn-primary" data-act="retry">Try again</button></div>';
      return;
    }
    var groups = STATUS_ORDER.filter(function (key) {
      return !state.status || state.status === key;
    });
    var visible = 0;
    var html = '<div class="job-board">';
    groups.forEach(function (key) {
      var items = state.jobs.filter(function (job) { return job.status === key; });
      visible += items.length;
      html += '<section class="job-group" aria-label="' + STATUS_LABEL[key] + '">' +
        '<header class="job-group-head"><h2>' + STATUS_LABEL[key] + '</h2>' +
        '<span>' + items.length + '</span></header>' +
        (items.length ? items.map(cardHtml).join('') :
          '<p class="job-group-empty">Nothing here.</p>') +
        '</section>';
    });
    html += '</div>';
    if (!visible) {
      var filtered = state.q || state.tag || state.status;
      html = '<div class="job-state">' +
        '<h3>' + (filtered ? 'No jobs match these filters' : 'The board is empty') + '</h3>' +
        '<p>' + (filtered
          ? 'Clear the search or tag, or add a job that fits.'
          : 'Add the first note above — a short title is enough.') + '</p>' +
        (filtered ? '<button type="button" class="btn btn-secondary" data-act="clear-filters">Clear filters</button>' : '') +
        '</div>';
    }
    list.innerHTML = html;
  }

  function render() {
    renderStatusFilters();
    renderTagFilters();
    renderBoard();
    renderSummary();
  }

  /* ------------------------------------------------------------ composer */

  function fillOwnerList() {
    var list = $('jobOwnerList');
    if (!list) return;
    var names = {};
    state.jobs.forEach(function (job) {
      if (job.assignee) names[job.assignee] = true;
    });
    var select = $('taskAssignee');
    if (select && select.options) {
      Array.prototype.forEach.call(select.options, function (opt) {
        if (opt.value) names[opt.value] = true;
      });
    }
    list.innerHTML = Object.keys(names).sort().map(function (name) {
      return '<option value="' + esc(name) + '"></option>';
    }).join('');
  }

  function showComposerError(message) {
    var box = $('jobComposerError');
    if (!box) return;
    box.textContent = message || '';
    box.hidden = !message;
  }

  function setBusy(busy) {
    state.saving = busy;
    var form = $('jobComposer');
    if (form) form.classList.toggle('is-busy', !!busy);
    var btn = $('jobSaveBtn');
    if (btn) btn.disabled = !!busy;
  }

  function startNew() {
    resetComposer();
    var title = $('jobTitle');
    if (title) title.focus();
    var tab = $('jobs-tab');
    if (tab) tab.scrollIntoView({block: 'start', behavior: 'smooth'});
  }

  function startFromCase(data) {
    resetComposer();
    data = data || {};
    if (data.title) $('jobTitle').value = data.title;
    if (data.body) $('jobBody').value = data.body;
    if (data.tags) $('jobTags').value = Array.isArray(data.tags) ? data.tags.join(', ') : data.tags;
    if (data.due) $('jobDue').value = String(data.due).slice(0, 10);
    if (data.priority) $('jobPriority').value = data.priority;
    if (data.assignee) $('jobAssignee').value = data.assignee;
    if (data.customer) addLink('customer', data.customer);
    if (data.vin) addLink('vin', data.vin);
    if (data.caseId) addLink('caseId', data.caseId);
    syncLinksFromText(false);
    renderLinks();
    var title = $('jobTitle');
    if (title) title.focus();
    var composer = $('jobComposer');
    if (composer) composer.scrollIntoView({block: 'center', behavior: 'smooth'});
  }

  function focusJob(id) {
    var card = document.querySelector('.job-card[data-id="' + String(id).replace(/"/g, '\\"') + '"]');
    if (!card) return false;
    card.scrollIntoView({block: 'center', behavior: 'smooth'});
    card.style.outline = '2px solid var(--accent)';
    window.setTimeout(function () { card.style.outline = ''; }, 1600);
    return true;
  }

  function resetComposer() {
    state.editing = null;
    state.links = {};
    state.dismissed = {};
    state.suggestions = [];
    state.dupeAcked = '';
    var form = $('jobComposer');
    if (form) form.reset();
    hideDupe();
    var status = $('jobStatus');
    if (status) status.value = 'open';
    var priority = $('jobPriority');
    if (priority) priority.value = 'normal';
    var save = $('jobSaveBtn');
    if (save) save.textContent = 'Add job';
    var cancel = $('jobCancelBtn');
    if (cancel) cancel.hidden = true;
    showComposerError('');
    renderLinks();
    render();
  }

  function startEdit(job) {
    state.editing = job;
    state.links = Object.assign({}, job.links || {});
    state.dismissed = {};
    state.suggestions = [];
    state.dupeAcked = '';
    hideDupe();
    showComposerError('');
    $('jobTitle').value = job.title || '';
    $('jobBody').value = job.body || '';
    $('jobTags').value = (job.tags || []).join(', ');
    $('jobStatus').value = job.status || 'open';
    $('jobPriority').value = job.priority || 'normal';
    $('jobDue').value = job.due || '';
    $('jobAssignee').value = job.assignee || '';
    var save = $('jobSaveBtn');
    if (save) save.textContent = 'Save changes';
    var cancel = $('jobCancelBtn');
    if (cancel) cancel.hidden = false;
    renderLinks();
    render();
    $('jobTitle').focus();
    var composer = $('jobComposer');
    if (composer) composer.scrollIntoView({block: 'center', behavior: 'smooth'});
  }

  function renderLinks() {
    var host = $('jobLinkChips');
    if (!host) return;
    var links = state.links || {};
    var keys = ['customer', 'vin', 'caseId'].filter(function (key) { return links[key]; });
    host.innerHTML = keys.length ? keys.map(function (key) {
      return '<span class="job-link-pill"><b>' + LINK_LABEL[key] + '</b>' + esc(links[key]) +
        '<button type="button" data-unlink="' + key + '" aria-label="Remove ' + LINK_LABEL[key] +
        '">&times;</button></span>';
    }).join('') :
      '<span class="job-links-empty">A customer, VIN or case found in the note is linked automatically.</span>';

    var box = $('jobLinkSuggestions');
    if (!box) return;
    var suggestions = (state.suggestions || []).filter(function (s) { return !state.links[s.key]; });
    box.hidden = !suggestions.length;
    box.innerHTML = suggestions.map(function (s) {
      return '<button type="button" class="job-suggest" data-link-key="' + esc(s.key) +
        '" data-link-value="' + esc(s.value) + '">Link ' + esc(s.label) +
        (s.context ? ' <span style="opacity:.7">(' + esc(s.context) + ')</span>' : '') + '</button>';
    }).join('');
  }

  function addLink(key, value) {
    if (!key || !value) return;
    if (key === 'vin' && String(value).toUpperCase() === 'UNKNOWN') return;
    state.links[key] = key === 'vin' ? String(value).toUpperCase() : String(value);
    state.suggestions = (state.suggestions || []).filter(function (s) { return !(s.key === key); });
    renderLinks();
  }

  function removeLink(key) {
    var value = state.links[key];
    delete state.links[key];
    if (value) state.dismissed[key + ':' + String(value).toLowerCase()] = true;
    syncLinksFromText(false);
  }

  function payloadFromForm() {
    syncLinksFromText(true);
    return {
      title: $('jobTitle').value.trim(),
      body: $('jobBody').value.trim(),
      tags: $('jobTags').value,
      status: $('jobStatus').value,
      priority: $('jobPriority').value,
      due: $('jobDue').value,
      assignee: $('jobAssignee').value.trim(),
      links: Object.assign({}, state.links)
    };
  }

  function dupeSignature(payload) {
    return JSON.stringify([
      (payload.title || '').toLowerCase().trim(),
      (payload.body || '').toLowerCase().trim(),
      payload.links || {}
    ]);
  }

  function hideDupe() {
    state.dupe = null;
    var box = $('jobDupeWarning');
    if (box) { box.hidden = true; box.innerHTML = ''; }
  }

  function renderDupe(payload, duplicates) {
    var box = $('jobDupeWarning');
    if (!box) return;
    box.hidden = false;
    box.innerHTML =
      '<strong>Possible duplicate</strong> — ' + duplicates.length + ' existing note' +
      (duplicates.length === 1 ? '' : 's') + ' look like this one.' +
      '<ul>' + duplicates.map(function (item) {
        return '<li><button type="button" class="job-tool" data-dupe-open="' + esc(item.id) +
          '">Open</button> ' + esc(item.title || item.id) + ' <span style="opacity:.75">(' +
          esc(item.reason) + ')</span></li>';
      }).join('') + '</ul>' +
      '<div class="job-dupe-actions">' +
        '<button type="button" class="btn btn-small btn-primary" data-dupe-force>Add it anyway</button>' +
        '<button type="button" class="btn btn-small btn-secondary" data-dupe-cancel>Keep editing</button>' +
      '</div>';
    state.dupe = {signature: dupeSignature(payload), items: duplicates};
  }

  function sendJob(payload) {
    var editing = state.editing;
    if (editing) {
      payload.id = editing.id;
      payload.rev = editing.rev;
    }
    setBusy(true);
    showComposerError('');
    return request(editing ? API + '/update' : API, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(payload)
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        return {res: res, data: data};
      });
    }).then(function (out) {
      if (out.res.status === 409) {
        resetComposer();
        refresh();
        showToast('That job changed while you were editing. The latest version is showing.', 'warning');
        return;
      }
      if (!out.res.ok) {
        showComposerError(out.data.error || 'Could not save the job.');
        return;
      }
      resetComposer();
      refresh();
    }).catch(function () {
      showComposerError('Network error — the job was not saved.');
    }).then(function () {
      setBusy(false);
    });
  }

  function checkDuplicates(payload) {
    var body = Object.assign({}, payload, {
      excludeId: state.editing ? state.editing.id : ''
    });
    return request(API + '/duplicates', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(body)
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) throw new Error(data.error || 'Duplicate check failed.');
        return Array.isArray(data.duplicates) ? data.duplicates : [];
      });
    });
  }

  function submitComposer(event) {
    if (event && event.preventDefault) event.preventDefault();
    var payload = payloadFromForm();
    if (!payload.title && !payload.body) {
      showComposerError('Add a title or a note first.');
      $('jobTitle').focus();
      return;
    }
    var signature = dupeSignature(payload);
    if (state.dupeAcked && state.dupeAcked === signature) {
      state.dupeAcked = '';
      hideDupe();
      sendJob(payload);
      return;
    }
    // Editing an existing note must not nag about itself.
    if (state.editing) {
      sendJob(payload);
      return;
    }
    setBusy(true);
    checkDuplicates(payload).then(function (duplicates) {
      setBusy(false);
      if (duplicates.length) {
        renderDupe(payload, duplicates);
        return;
      }
      sendJob(payload);
    }).catch(function () {
      setBusy(false);
      // A failed check must never block the save.
      sendJob(payload);
    });
  }

  /* ------------------------------------------------------------- actions */

  function findJob(id) {
    return state.jobs.find(function (job) { return job.id === id; }) || null;
  }

  function replaceJob(updated) {
    var index = state.jobs.findIndex(function (job) { return job.id === updated.id; });
    if (index >= 0) state.jobs[index] = updated;
  }

  function updateJob(payload) {
    return request(API + '/update', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(payload)
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) throw new Error(data.error || 'Could not update the job.');
        if (data.job) replaceJob(data.job);
        render();
        renderSummary();
        return data.job;
      });
    }).catch(function (err) {
      showToast(err.message || 'Could not update the job.', 'error');
      refresh();
    });
  }

  function deleteJob(job) {
    if (state.confirmDelete !== job.id) {
      state.confirmDelete = job.id;
      render();
      window.setTimeout(function () {
        if (state.confirmDelete === job.id) {
          state.confirmDelete = '';
          render();
        }
      }, 4000);
      return;
    }
    state.confirmDelete = '';
    request(API + '/delete', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({id: job.id})
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) throw new Error(data.error || 'Could not delete the job.');
        state.jobs = state.jobs.filter(function (item) { return item.id !== job.id; });
        if (state.editing && state.editing.id === job.id) resetComposer();
        render();
        refresh();
      });
    }).catch(function (err) {
      showToast(err.message || 'Could not delete the job.', 'error');
    });
  }

  function showToast(message, tone) {
    if (typeof showNotification === 'function') {
      showNotification(message, tone === 'error' ? 'error' : tone === 'warning' ? 'warning' : 'success');
    }
  }

  function onClick(event) {
    var target = event.target.closest('[data-act], [data-tag-filter], [data-status-filter]');
    if (!target) return;

    if (target.hasAttribute('data-tag-filter')) {
      state.tag = target.getAttribute('data-tag-filter');
      refresh();
      return;
    }
    if (target.hasAttribute('data-status-filter')) {
      state.status = target.getAttribute('data-status-filter');
      refresh();
      return;
    }

    var act = target.getAttribute('data-act');
    var card = target.closest('.job-card');
    var job = card ? findJob(card.getAttribute('data-id')) : null;

    if (act === 'retry') { refresh(); return; }
    if (act === 'clear-filters') {
      state.q = '';
      state.tag = '';
      state.status = '';
      var search = $('jobSearch');
      if (search) search.value = '';
      refresh();
      return;
    }
    if (act === 'tag' && target.hasAttribute('data-tag')) {
      state.tag = target.getAttribute('data-tag');
      refresh();
      return;
    }
    if (!job) return;

    if (act === 'edit') { startEdit(job); return; }
    if (act === 'to-case') {
      if (typeof window.createCaseFromJob === 'function') {
        window.createCaseFromJob(job.id);
        return;
      }
      showToast('Open the CRM tab to draft a case; the note stays here.', 'warning');
      return;
    }
    if (act === 'pin') { updateJob({id: job.id, rev: job.rev, pinned: !job.pinned}); return; }
    if (act === 'archive') {
      updateJob({id: job.id, rev: job.rev, archived: !job.archived}).then(function () { refresh(); });
      return;
    }
    if (act === 'delete') { deleteJob(job); return; }
  }

  function onChange(event) {
    var select = event.target.closest('select[data-act="status"]');
    if (!select) return;
    var card = select.closest('.job-card');
    var job = card ? findJob(card.getAttribute('data-id')) : null;
    if (!job || job.status === select.value) return;
    updateJob({id: job.id, rev: job.rev, status: select.value});
  }

  /* ----------------------------------------------------------------- init */

  function bind() {
    var form = $('jobComposer');
    if (form) form.addEventListener('submit', submitComposer);

    ['jobTitle', 'jobBody'].forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener('input', function () { syncLinksFromText(true); });
    });

    var linkChips = $('jobLinkChips');
    if (linkChips) {
      linkChips.addEventListener('click', function (event) {
        var button = event.target.closest('[data-unlink]');
        if (!button) return;
        removeLink(button.getAttribute('data-unlink'));
      });
    }

    var suggestions = $('jobLinkSuggestions');
    if (suggestions) {
      suggestions.addEventListener('click', function (event) {
        var button = event.target.closest('[data-link-key]');
        if (!button) return;
        addLink(button.getAttribute('data-link-key'), button.getAttribute('data-link-value'));
      });
    }

    var dupe = $('jobDupeWarning');
    if (dupe) {
      dupe.addEventListener('click', function (event) {
        var target = event.target.closest('[data-dupe-force], [data-dupe-open], [data-dupe-cancel]');
        if (!target) return;
        if (target.hasAttribute('data-dupe-cancel')) { hideDupe(); return; }
        if (target.hasAttribute('data-dupe-open')) {
          var id = target.getAttribute('data-dupe-open');
          if (!focusJob(id)) showToast('That note is not on the visible board. Clear filters and retry.', 'warning');
          return;
        }
        if (target.hasAttribute('data-dupe-force') && state.dupe) {
          state.dupeAcked = state.dupe.signature;
          if (form && form.requestSubmit) form.requestSubmit();
          return;
        }
      });
    }

    var cancel = $('jobCancelBtn');
    if (cancel) cancel.addEventListener('click', resetComposer);

    var newBtn = $('jobNewBtn');
    if (newBtn) newBtn.addEventListener('click', startNew);

    var archive = $('jobArchiveToggle');
    if (archive) {
      archive.addEventListener('click', function () {
        state.archived = !state.archived;
        archive.setAttribute('aria-pressed', String(state.archived));
        archive.textContent = state.archived ? 'Hide archive' : 'Show archive';
        archive.classList.toggle('is-active', state.archived);
        refresh();
      });
    }

    var search = $('jobSearch');
    if (search) {
      var timer = null;
      search.addEventListener('input', function () {
        window.clearTimeout(timer);
        timer = window.setTimeout(function () {
          state.q = search.value.trim();
          refresh();
        }, 220);
      });
    }

    var list = $('jobList');
    if (list) {
      list.addEventListener('click', onClick);
      list.addEventListener('change', onChange);
    }

    var filters = $('jobStatusFilters');
    if (filters) filters.addEventListener('click', onClick);
    var chips = $('jobTagFilters');
    if (chips) chips.addEventListener('click', onClick);

    document.addEventListener('keydown', function (event) {
      var tab = $('jobs-tab');
      if (!tab || !tab.classList.contains('active')) return;
      var el = event.target;
      var typing = el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' ||
        el.tagName === 'SELECT' || el.isContentEditable);
      if (event.key === 'Escape') {
        if (state.editing) { resetComposer(); }
        else if (typing && el.blur) { el.blur(); }
        return;
      }
      if (typing) return;
      if (event.key === 'n' || event.key === 'N') {
        event.preventDefault();
        startNew();
      } else if (event.key === '/') {
        event.preventDefault();
        if (search) search.focus();
      }
    });
  }

  window.Jobs = {
    refresh: refresh,
    init: bind,
    startFromCase: startFromCase,
    startNew: startNew,
    get: findJob
  };
  window.renderJobsSummary = renderSummary;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bind);
  } else {
    bind();
  }
})();
