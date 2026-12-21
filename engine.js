/* VINdesk demo engine.
 *
 * Runs the CRM's own Python server inside this browser tab (Pyodide), so the
 * showcase needs no backend: every /api/ request the app makes is answered by
 * the same code the desktop version runs. Changes are kept in this browser
 * only (localStorage); "Reset demo" brings back the sample data.
 */
(function () {
  'use strict';
  var PYODIDE = 'https://cdn.jsdelivr.net/pyodide/v0.27.7/full/';
  var STORE = 'vindesk_demo_files_v1';
  var realFetch = window.fetch.bind(window);
  var ready = null;
  var built = '';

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
  }

  function overlay(msg) {
    var o = document.getElementById('vd-overlay');
    if (!msg) { if (o) o.remove(); return; }
    if (!document.body) { document.addEventListener('DOMContentLoaded', function () { overlay(msg); }); return; }
    if (!o) {
      o = document.createElement('div');
      o.id = 'vd-overlay';
      o.style.cssText = 'position:fixed;inset:0;z-index:100000;background:rgba(15,23,42,.82);color:#fff;display:flex;' +
        'align-items:center;justify-content:center;text-align:center;font:15px/1.6 system-ui,sans-serif;padding:24px';
      document.body.appendChild(o);
    }
    o.innerHTML = '<div style="max-width:460px"><div style="font-size:22px;font-weight:700;margin-bottom:8px">VINdesk demo</div>' + msg + '</div>';
  }

  function loadScript(src) {
    return new Promise(function (ok, fail) {
      var s = document.createElement('script');
      s.src = src; s.onload = ok;
      s.onerror = function () { fail(new Error('Could not load ' + src)); };
      document.head.appendChild(s);
    });
  }

  async function text(path) {
    var r = await realFetch(path, {cache: 'no-cache'});
    if (!r.ok) throw new Error(path + ' ' + r.status);
    return r.text();
  }

  function saved() {
    try { return JSON.parse(localStorage.getItem(STORE) || 'null'); } catch (e) { return null; }
  }

  function persist(py) {
    var files = {};
    py.FS.readdir('/app/data').forEach(function (f) {
      if (/\.json$/.test(f)) files[f] = py.FS.readFile('/app/data/' + f, {encoding: 'utf8'});
    });
    try { localStorage.setItem(STORE, JSON.stringify({built: built, files: files})); } catch (e) { /* storage full: demo still works this session */ }
  }

  function boot() {
    if (ready) return ready;
    ready = (async function () {
      overlay('Starting the demo engine&hellip;<br><small>The first visit downloads about 10 MB; after that it opens quickly.</small>');
      await loadScript(PYODIDE + 'pyodide.js');
      var py = await window.loadPyodide({indexURL: PYODIDE});
      await py.loadPackage('ssl');
      var man = JSON.parse(await text('manifest.json'));
      built = man.built;
      py.FS.mkdirTree('/app/server');
      py.FS.mkdirTree('/app/data');
      for (var i = 0; i < man.py.length; i++) {
        py.FS.writeFile('/app/server/' + man.py[i], await text('py/' + man.py[i]));
      }
      var keep = saved();
      if (keep && keep.built === built && keep.files) {
        Object.keys(keep.files).forEach(function (f) { py.FS.writeFile('/app/data/' + f, keep.files[f]); });
      } else {
        for (var j = 0; j < man.seed.length; j++) {
          py.FS.writeFile('/app/data/' + man.seed[j], await text('seed/' + man.seed[j]));
        }
      }
      py.runPython("import os, sys\nos.environ['CRM_DATA_DIR'] = '/app/data'\nos.environ['CRM_NO_BROWSER'] = '1'\n" +
                   "sys.path.insert(0, '/app/server')\nos.chdir('/app/server')\nimport vindesk_bridge");
      var handle = py.pyimport('vindesk_bridge').handle;
      overlay(null);
      banner();
      return {py: py, handle: handle};
    })().catch(function (e) {
      overlay('The demo engine could not start: ' + String(e && e.message || e) +
              '<br><small>Check your internet connection and reload the page.</small>');
      ready = null;
      throw e;
    });
    return ready;
  }

  function headerObject(h) {
    var out = {};
    if (!h) return out;
    if (typeof Headers !== 'undefined' && h instanceof Headers) { h.forEach(function (v, k) { out[k] = v; }); return out; }
    if (Array.isArray(h)) { h.forEach(function (p) { out[p[0]] = p[1]; }); return out; }
    Object.keys(h).forEach(function (k) { out[k] = h[k]; });
    return out;
  }

  window.fetch = async function (input, init) {
    var url = new URL(typeof input === 'string' ? input : input.url, location.href);
    var at = url.pathname.indexOf('/api/');
    if (at < 0 || url.origin !== location.origin) return realFetch(input, init);
    init = init || {};
    var eng = await boot();
    var method = String(init.method || (input && input.method) || 'GET').toUpperCase();
    var headers = Object.assign(headerObject(input && input.headers), headerObject(init.headers));
    var body = init.body == null ? '' : (typeof init.body === 'string' ? init.body : await new Response(init.body).text());
    var pyHeaders = eng.py.toPy(headers);
    var result = eng.handle(method, url.pathname.slice(at) + url.search, pyHeaders, body);
    pyHeaders.destroy();
    var r = result.toJs({dict_converter: Object.fromEntries});
    result.destroy();
    if (method === 'POST') persist(eng.py);
    var status = r[0], payload = r[2];
    return new Response(status === 204 ? null : payload, {status: status, headers: r[1]});
  };

  window.vindeskResetDemo = function () {
    if (!confirm('Reset the demo? All changes you made in this browser are removed.')) return;
    localStorage.removeItem(STORE);
    Object.keys(localStorage).forEach(function (k) { if (/^crm/.test(k)) localStorage.removeItem(k); });
    location.reload();
  };

  boot();
})();
