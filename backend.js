/*
 * REDEFINE Live Quiz - backend adapters behind one small interface.
 *
 *   const be = await QuizBackend.create();
 *   be.mode               'firebase' | 'demo'
 *   be.TS                 server-timestamp placeholder to put inside written values
 *   be.now()              current SERVER time estimate (ms)
 *   be.get(path)          -> Promise<value|null>
 *   be.set(path, value)   -> Promise
 *   be.update(path, obj)  -> Promise   (obj keys are paths relative to `path`, like Firebase multi-path update)
 *   be.setIfAbsent(path, value) -> Promise<boolean>  (false if something was already there / rules refused)
 *   be.on(path, cb)       -> unsubscribe()   cb(value) now and on every change
 *   be.onConnection(cb)   -> unsubscribe()   cb(true|false)
 *
 * Mode: DEMO when config.js is empty or the URL has ?demo=1, otherwise Firebase Realtime Database.
 */
(function (root) {
  'use strict';

  var TS = { '.sv': 'timestamp' }; // same shape as firebase.database.ServerValue.TIMESTAMP

  function clean(path) { return String(path || '').replace(/^\/+|\/+$/g, ''); }

  function wantsDemo() {
    var q = new URLSearchParams(location.search);
    if (q.get('demo') === '1') return true;
    var cfg = root.QUIZ_FIREBASE || {};
    return !cfg.databaseURL; // Realtime Database without logins only needs its URL
  }

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = function () { reject(new Error('Could not load ' + src)); };
      document.head.appendChild(s);
    });
  }

  // ---------------------------------------------------------------- Firebase
  var FIREBASE_VERSION = '10.12.2';

  function createFirebase() {
    var base = 'https://www.gstatic.com/firebasejs/' + FIREBASE_VERSION + '/';
    var ready = root.firebase && root.firebase.database
      ? Promise.resolve()
      : loadScript(base + 'firebase-app-compat.js').then(function () { return loadScript(base + 'firebase-database-compat.js'); });

    return ready.then(function () {
      var fb = root.firebase;
      var app = fb.apps.length ? fb.app() : fb.initializeApp(root.QUIZ_FIREBASE);
      var db = app.database();
      var offset = 0;
      db.ref('.info/serverTimeOffset').on('value', function (s) { offset = Number(s.val()) || 0; });

      return {
        mode: 'firebase',
        TS: fb.database.ServerValue.TIMESTAMP,
        now: function () { return Date.now() + offset; },
        get: function (path) {
          return db.ref(clean(path)).once('value').then(function (s) { return s.val(); });
        },
        set: function (path, value) { return db.ref(clean(path)).set(value); },
        update: function (path, obj) { return db.ref(clean(path)).update(obj); },
        setIfAbsent: function (path, value) {
          // Plain set (NOT a transaction: transactions would resolve TIMESTAMP on the phone's clock).
          // First-write-wins is enforced by database.rules.json ("!data.exists()").
          return db.ref(clean(path)).set(value).then(function () { return true; }, function (err) {
            if (err && /permission/i.test(String(err.code || err.message))) return false;
            throw err;
          });
        },
        on: function (path, cb) {
          var ref = db.ref(clean(path));
          var h = ref.on('value', function (s) { cb(s.val()); }, function (err) {
            console.warn('listen failed', path, err);
          });
          return function () { ref.off('value', h); };
        },
        onConnection: function (cb) {
          var ref = db.ref('.info/connected');
          var h = ref.on('value', function (s) { cb(!!s.val()); });
          return function () { ref.off('value', h); };
        }
      };
    });
  }

  // ---------------------------------------------------------------- Demo (same browser, no internet)
  // Each written path is stored as its own localStorage key ("rlqdb:" + path), so tabs writing
  // different players' nodes never overwrite each other. Changes are announced over BroadcastChannel.
  var PFX = 'rlqdb:';

  function createDemo() {
    var ls = root.localStorage;
    var chan = ('BroadcastChannel' in root) ? new BroadcastChannel('rlq-demo') : null;
    var listeners = [];

    function resolveTS(v) {
      if (v && typeof v === 'object') {
        if (v['.sv'] === 'timestamp') return Date.now();
        var out = Array.isArray(v) ? [] : {};
        Object.keys(v).forEach(function (k) { out[k] = resolveTS(v[k]); });
        return out;
      }
      return v === undefined ? null : v;
    }

    function allKeys() {
      var keys = [];
      for (var i = 0; i < ls.length; i++) {
        var k = ls.key(i);
        if (k && k.indexOf(PFX) === 0) keys.push(k.slice(PFX.length));
      }
      return keys;
    }

    function parse(raw) { try { return JSON.parse(raw); } catch (e) { return null; } }

    function prune(v) {
      // mimic Firebase: empty objects / nulls disappear
      if (v && typeof v === 'object') {
        var keys = Object.keys(v), any = false;
        keys.forEach(function (k) {
          var c = prune(v[k]);
          if (c === null) delete v[k]; else { v[k] = c; any = true; }
        });
        return any ? v : null;
      }
      return v === undefined ? null : v;
    }

    function read(path) {
      path = clean(path);
      var segs = path ? path.split('/') : [];
      for (var i = segs.length; i >= 1; i--) {
        var anc = segs.slice(0, i).join('/');
        var raw = ls.getItem(PFX + anc);
        if (raw != null) {
          var v = parse(raw);
          for (var j = i; j < segs.length; j++) v = (v && typeof v === 'object') ? v[segs[j]] : null;
          return v == null ? null : JSON.parse(JSON.stringify(v));
        }
      }
      var result = null;
      allKeys().forEach(function (k) {
        if (path && k.indexOf(path + '/') !== 0) return;
        var rel = (path ? k.slice(path.length + 1) : k).split('/');
        result = result || {};
        var o = result;
        for (var n = 0; n < rel.length - 1; n++) {
          if (!o[rel[n]] || typeof o[rel[n]] !== 'object') o[rel[n]] = {};
          o = o[rel[n]];
        }
        o[rel[rel.length - 1]] = parse(ls.getItem(PFX + k));
      });
      return prune(result);
    }

    function write(path, value) {
      path = clean(path);
      value = resolveTS(value);
      var segs = path.split('/');
      for (var i = segs.length - 1; i >= 1; i--) {
        var anc = segs.slice(0, i).join('/');
        var raw = ls.getItem(PFX + anc);
        if (raw != null) {
          var obj = parse(raw) || {};
          var o = obj;
          for (var j = i; j < segs.length - 1; j++) {
            if (!o[segs[j]] || typeof o[segs[j]] !== 'object') o[segs[j]] = {};
            o = o[segs[j]];
          }
          if (value == null) delete o[segs[segs.length - 1]]; else o[segs[segs.length - 1]] = value;
          ls.setItem(PFX + anc, JSON.stringify(obj));
          return path;
        }
      }
      allKeys().forEach(function (k) {
        if (k.indexOf(path + '/') === 0 || (k === path && value == null)) ls.removeItem(PFX + k);
      });
      if (value != null) ls.setItem(PFX + path, JSON.stringify(value));
      return path;
    }

    function overlaps(a, b) {
      return a === b || a.indexOf(b + '/') === 0 || b.indexOf(a + '/') === 0 || a === '' || b === '';
    }

    function notifyLocal(paths) {
      listeners.slice().forEach(function (l) {
        if (!paths.some(function (p) { return overlaps(l.path, p); })) return;
        var v = read(l.path);
        var j = JSON.stringify(v);
        if (j === l.last) return;
        l.last = j;
        try { l.cb(v); } catch (e) { console.error(e); }
      });
    }

    function announce(paths) {
      notifyLocal(paths);
      if (chan) chan.postMessage({ paths: paths });
    }

    // Chrome copies localStorage to other tabs asynchronously, so a BroadcastChannel message can arrive
    // before the data does. Listen to both: the "storage" event fires only once the change is visible here.
    // Duplicate notifications are harmless (listeners skip unchanged values).
    if (chan) chan.onmessage = function (e) { if (e.data && e.data.paths) notifyLocal(e.data.paths); };
    root.addEventListener('storage', function (e) {
      if (e.key == null) notifyLocal(['']);
      else if (e.key.indexOf(PFX) === 0) notifyLocal([e.key.slice(PFX.length)]);
    });

    // Run the write right away (so a page reload straight after cannot lose it), resolve asynchronously.
    function later(fn) { try { return Promise.resolve(fn()); } catch (e) { return Promise.reject(e); } }

    return Promise.resolve({
      mode: 'demo',
      TS: TS,
      now: function () { return Date.now(); },
      get: function (path) { return later(function () { return read(path); }); },
      set: function (path, value) { return later(function () { announce([write(path, value)]); }); },
      update: function (path, obj) {
        return later(function () {
          var base = clean(path);
          var paths = Object.keys(obj).map(function (k) { return write(base + '/' + clean(k), obj[k]); });
          announce(paths);
        });
      },
      setIfAbsent: function (path, value) {
        return later(function () {
          if (read(path) != null) return false;
          announce([write(path, value)]);
          return true;
        });
      },
      on: function (path, cb) {
        var l = { path: clean(path), cb: cb, last: undefined };
        listeners.push(l);
        setTimeout(function () {
          if (listeners.indexOf(l) < 0) return;
          var v = read(l.path); l.last = JSON.stringify(v); cb(v);
        }, 0);
        return function () { var i = listeners.indexOf(l); if (i >= 0) listeners.splice(i, 1); };
      },
      onConnection: function (cb) { setTimeout(function () { cb(true); }, 0); return function () {}; },
      // demo only: wipe all demo games from this browser
      resetDemo: function () { allKeys().forEach(function (k) { ls.removeItem(PFX + k); }); announce(['']); }
    });
  }

  root.QuizBackend = {
    TS: TS,
    isDemo: wantsDemo,
    create: function () { return wantsDemo() ? createDemo() : createFirebase(); }
  };
})(typeof self !== 'undefined' ? self : this);
