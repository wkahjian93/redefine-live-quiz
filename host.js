/* REDEFINE Live Quiz - host (big screen) */
(function () {
  'use strict';
  var C = window.QuizCore, QS = window.QUIZ_QUESTIONS, OPTS = C.OPTIONS;
  var SAVE_KEY = 'rlq-host';

  var be = null, pin = null, meta = null, state = null;
  var players = {}, results = {}, answersNow = {}, answersQ = null, unsubAnswers = null, unsubs = [];
  var closing = false, busy = false, renderedKey = '', tickTimer = null, renderedChips = {};
  var stage = $('stage');

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function gp(p) { return 'games/' + pin + (p ? '/' + p : ''); }
  function playerCount() { return Object.keys(players).length; }
  function fmtNum(n) { return Number(n || 0).toLocaleString('en-US'); }

  function toast(msg) {
    var t = document.createElement('div');
    t.textContent = msg;
    t.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#E5484D;color:#fff;padding:12px 20px;border-radius:12px;font-weight:700;z-index:99;max-width:90vw';
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 6000);
  }

  function readSaved() { try { return JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch (e) { return null; } }
  function writeSaved(v) { try { if (v) localStorage.setItem(SAVE_KEY, JSON.stringify(v)); else localStorage.removeItem(SAVE_KEY); } catch (e) {} }

  // ------------------------------------------------------------------ boot
  QuizBackend.create().then(function (b) {
    be = b;
    var badge = $('modeBadge');
    badge.textContent = be.mode === 'demo' ? 'DEMO MODE' : 'LIVE';
    badge.className = 'badge ' + (be.mode === 'demo' ? 'demo' : 'live');
    be.onConnection(function (ok) {
      var c = $('connBadge');
      c.textContent = 'OFFLINE - reconnecting';
      c.className = 'badge off' + (ok ? ' hidden' : '');
    });
    renderSetup();
  }).catch(function (err) {
    console.error(err);
    stage.innerHTML = '<div class="center"><h1>Could not connect</h1><p class="muted">' + esc(err.message) +
      '</p><p class="muted">Check the internet connection and config.js. To test without internet, open <b>host.html?demo=1</b>.</p></div>';
  });

  // ------------------------------------------------------------------ setup
  function renderSetup() {
    renderedKey = '';
    var saved = readSaved();
    var canResume = saved && saved.pin && saved.mode === be.mode;
    stage.innerHTML =
      '<div class="center"><div class="setup-card">' +
      '<h1>REDEFINE Live Quiz</h1>' +
      '<p class="muted">' + QS.length + ' questions &middot; answer on your phone &middot; Tables 1&ndash;' + C.TABLE_COUNT + '</p>' +
      '<label><input type="checkbox" id="shuffle" checked> Shuffle answer positions (recommended &mdash; in questions.js the right answer is always the 2nd option)</label>' +
      '<div class="row">' +
      '<button class="btn" data-act="create" type="button">Create game</button>' +
      (canResume ? '<button class="btn ghost" data-act="resume" type="button">Resume game ' + esc(saved.pin) + '</button>' : '') +
      (be.mode === 'demo' ? '<button class="btn ghost small" data-act="reset" type="button">Clear demo data</button>' : '') +
      '</div>' +
      (be.mode === 'demo'
        ? '<p class="hint">Demo mode: no internet needed, but players must be other tabs of this same browser (open index.html in new tabs). Fill in config.js for real phones.</p>'
        : '<p class="hint">Live mode (Firebase). Players scan the QR code with their phones.</p>') +
      '</div></div>';
  }

  function createGame() {
    var shuffle = !!($('shuffle') && $('shuffle').checked);
    var tries = 0;
    function attempt() {
      var p = C.generatePin();
      return be.get('games/' + p + '/meta').then(function (existing) {
        if (existing && ++tries < 8) return attempt();
        if (existing) throw new Error('Could not find a free PIN, try again.');
        pin = p;
        meta = { createdAt: be.TS, qCount: QS.length, shuffle: shuffle, title: 'REDEFINE Live Quiz' };
        return be.set(gp('meta'), meta)
          .then(function () { return be.set(gp('state'), { phase: 'lobby', q: -1, total: QS.length }); })
          .then(function () {
            writeSaved({ pin: pin, mode: be.mode, at: Date.now() });
            results = {};
            attach();
          });
      });
    }
    return attempt().catch(function (err) { console.error(err); toast('Could not create the game: ' + err.message); });
  }

  function resumeGame() {
    var saved = readSaved();
    if (!saved) return;
    pin = saved.pin;
    return Promise.all([be.get(gp('meta')), be.get(gp('results'))]).then(function (v) {
      if (!v[0]) { writeSaved(null); pin = null; toast('That game no longer exists.'); renderSetup(); return; }
      meta = v[0];
      results = {};
      var r = v[1] || {};
      Object.keys(r).forEach(function (k) { results[k] = r[k]; });
      attach();
    }).catch(function (err) { toast('Could not resume: ' + err.message); });
  }

  function newGame() {
    if (state && state.phase !== 'tables' && !confirm('Leave this game and start a new one?')) return;
    detach();
    writeSaved(null);
    pin = null; meta = null; state = null; players = {}; results = {};
    $('barPin').classList.add('hidden'); $('barCount').classList.add('hidden'); $('csvBtn').classList.add('hidden');
    renderSetup();
  }

  function attach() {
    detach();
    renderedChips = {};
    unsubs.push(be.on(gp('players'), function (v) { players = v || {}; onPlayers(); }));
    unsubs.push(be.on(gp('state'), function (v) { state = v; onState(); }));
    $('barPin').textContent = 'PIN ' + pin;
    $('barPin').classList.remove('hidden');
    $('barCount').classList.remove('hidden');
    $('csvBtn').classList.remove('hidden');
    tickTimer = setInterval(tick, 200);
    keepAwake();
  }

  function detach() {
    unsubs.forEach(function (u) { u(); }); unsubs = [];
    if (unsubAnswers) { unsubAnswers(); unsubAnswers = null; }
    answersQ = null; answersNow = {};
    if (tickTimer) clearInterval(tickTimer);
    tickTimer = null;
  }

  var wakeLock = null;
  function keepAwake() {
    try {
      if (navigator.wakeLock && !wakeLock) navigator.wakeLock.request('screen').then(function (l) {
        wakeLock = l; l.addEventListener('release', function () { wakeLock = null; });
      }).catch(function () {});
    } catch (e) {}
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden && pin) keepAwake(); });

  // ------------------------------------------------------------------ live data
  function onPlayers() {
    $('barCount').textContent = playerCount() + ' players';
    if (state && state.phase === 'lobby') updateLobbyPlayers();
  }

  function onState() {
    if (!state) return;
    if (state.phase !== 'question') closing = false;
    if (state.phase === 'question' && answersQ !== state.q) {
      if (unsubAnswers) unsubAnswers();
      answersNow = {};
      answersQ = state.q;
      unsubAnswers = be.on(gp('answers/' + state.q), function (v) { answersNow = v || {}; });
    }
    var key = state.phase + ':' + state.q;
    if (key !== renderedKey) { renderedKey = key; render(); }
  }

  function render() {
    switch (state.phase) {
      case 'lobby': return renderLobby();
      case 'question': return renderQuestion();
      case 'reveal': return renderReveal();
      case 'leaderboard': return renderLeaderboard();
      case 'podium': return renderPodium();
      case 'tables': return renderTables();
    }
  }

  function currentRanking() {
    return C.ranking(players, C.computeTotals(players, results, QS.length));
  }

  function orderOf(st) {
    return String(st.order || '0123').split('').map(Number);
  }

  // ------------------------------------------------------------------ lobby
  function joinUrl() {
    var u = new URL('index.html', location.href);
    u.search = ''; u.hash = '';
    u.searchParams.set('pin', pin);
    if (new URLSearchParams(location.search).get('demo') === '1') u.searchParams.set('demo', '1');
    return u.toString();
  }

  function renderLobby() {
    renderedChips = {};
    var url = joinUrl(), qr = '';
    try { qr = QR.toSvg(url, { ecl: 'M', border: 2 }); } catch (e) { qr = '<p style="color:#000">QR failed - use the link</p>'; }
    stage.innerHTML =
      '<div class="lobby">' +
      '<div class="join-box">' +
      '<div class="muted">Scan to join &middot; 扫码加入</div>' +
      '<div class="qr">' + qr + '</div>' +
      '<div class="url">' + esc(url) + '</div>' +
      '<div class="pin-label">Game PIN</div>' +
      '<div class="pin">' + esc(pin.slice(0, 3) + ' ' + pin.slice(3)) + '</div>' +
      '</div>' +
      '<div class="players-box">' +
      '<div><span class="count" id="pc">0</span> <span class="muted">players joined</span></div>' +
      '<div class="table-counts" id="tc"></div>' +
      '<div class="chips" id="chips"><span class="muted" id="nobody">Waiting for players&hellip;</span></div>' +
      '</div></div>' +
      '<div class="foot"><div class="left">Press <b>Space</b> or <b>Enter</b> (or click Start) when everyone is in.</div>' +
      '<button class="btn" data-act="next" type="button">Start &#9654;</button></div>';
    updateLobbyPlayers();
  }

  function updateLobbyPlayers() {
    var chips = $('chips');
    if (!chips) return;
    var names = C.assignDisplayNames(players);
    var ids = Object.keys(players).sort(function (a, b) { return (players[a].joinedAt || 0) - (players[b].joinedAt || 0); });
    $('pc').textContent = ids.length;
    var nobody = $('nobody');
    if (nobody && ids.length) nobody.remove();
    ids.forEach(function (pid) {
      var label = esc(names[pid]) + '<small>T' + esc(players[pid].table) + '</small>';
      if (renderedChips[pid]) {
        if (renderedChips[pid].innerHTML !== label) renderedChips[pid].innerHTML = label;
        return;
      }
      var el = document.createElement('span');
      el.className = 'chip';
      el.innerHTML = label;
      chips.appendChild(el);
      renderedChips[pid] = el;
    });
    Object.keys(renderedChips).forEach(function (pid) {
      if (!players[pid]) { renderedChips[pid].remove(); delete renderedChips[pid]; }
    });
    var counts = [];
    for (var t = 1; t <= C.TABLE_COUNT; t++) counts.push(0);
    ids.forEach(function (pid) { var t = Number(players[pid].table); if (t >= 1 && t <= C.TABLE_COUNT) counts[t - 1]++; });
    $('tc').innerHTML = counts.map(function (n, i) { return '<span>Table ' + (i + 1) + ': <b>' + n + '</b></span>'; }).join('');
  }

  // ------------------------------------------------------------------ question
  function optsHtml(q, order, correctDisplay) {
    return order.map(function (orig, d) {
      var cls = 'opt opt' + d + (correctDisplay == null ? '' : (d === correctDisplay ? ' right' : ' wrong'));
      return '<div class="' + cls + '"><span class="sym">' + OPTS[d].sym + '</span><span class="txt">' + esc(q.options[orig]) + '</span>' +
        (correctDisplay === d ? '<span class="tick">&#10003;</span>' : '') + '</div>';
    }).join('');
  }

  function renderQuestion() {
    var i = state.q, q = QS[i];
    if (!q) return;
    var order = orderOf(state);
    stage.innerHTML =
      '<div class="qhead"><span class="qnum">Question ' + (i + 1) + ' / ' + QS.length + '</span><span style="flex:1"></span>' +
      '<button class="btn ghost small" data-act="skip" type="button">End question now (S)</button></div>' +
      '<div class="qtext"><div class="en' + (q.q.length > 110 ? ' long' : '') + '">' + esc(q.q) + '</div><div class="zh">' + esc(q.zh || '') + '</div></div>' +
      '<div class="qmid"><div class="timer" id="timer"><span id="secs">' + (state.limit || 20) + '</span></div>' +
      '<div class="answers-in"><b id="ain">0 / ' + playerCount() + '</b><span class="muted">answers in</span></div></div>' +
      '<div class="opts">' + optsHtml(q, order, null) + '</div>';
    tick();
  }

  function answeredCount() {
    var n = 0;
    Object.keys(answersNow || {}).forEach(function (pid) { if (players[pid]) n++; });
    return n;
  }

  function tick() {
    if (!state || state.phase !== 'question') return;
    var limitMs = (Number(state.limit) || 20) * 1000;
    var startAt = Number(state.startAt);
    var now = be.now();
    var secsEl = $('secs'), timer = $('timer'), ain = $('ain');
    var n = answeredCount(), m = playerCount();
    if (ain) ain.textContent = n + ' / ' + m;
    if (!startAt) return;
    var left = startAt + limitMs - now;
    if (secsEl) {
      var s = Math.max(0, Math.ceil(left / 1000));
      secsEl.textContent = s;
      timer.style.setProperty('--p', Math.max(0, Math.min(100, left / limitMs * 100)) + '%');
      timer.classList.toggle('low', s <= 5);
    }
    if (closing) return;
    if ((m > 0 && n >= m) || now > startAt + limitMs + C.GRACE_MS) closeQuestion();
  }

  function closeQuestion() {
    if (closing || !state || state.phase !== 'question') return;
    closing = true;
    var st = state, i = st.q, q = QS[i];
    var order = orderOf(st);
    var correct = order.indexOf(q.answer);
    return be.get(gp('answers/' + i)).then(function (answers) {
      var r = C.scoreQuestion({
        answers: answers || {}, players: players, startAt: st.startAt, limitSec: st.limit, correctIndex: correct
      });
      results[i] = r;
      var ranked = currentRanking();
      var upd = {};
      upd['results/' + i] = { correct: r.correct, dist: r.dist, pts: r.pts, ms: r.ms, ch: r.ch, startAt: r.startAt, limit: r.limit };
      ranked.forEach(function (p) {
        var pts = r.pts[p.pid] || 0;
        upd['scores/' + p.pid] = {
          q: i, total: p.total, correct: p.correct, rank: p.rank, of: ranked.length,
          last: pts, ans: r.ch[p.pid] != null, ok: pts > 0, name: p.name
        };
      });
      upd.state = Object.assign({}, st, { phase: 'reveal' });
      return be.update(gp(), upd);
    }).catch(function (err) {
      console.error(err);
      closing = false;
      toast('Could not close the question (' + err.message + '). Retrying...');
    });
  }

  // ------------------------------------------------------------------ reveal
  function renderReveal() {
    var i = state.q, q = QS[i];
    var r = results[i];
    if (!r) { // e.g. host refreshed; fetch it
      be.get(gp('results/' + i)).then(function (v) { if (v) { results[i] = v; renderedKey = ''; onState(); } });
      stage.innerHTML = '<div class="center"><h2>Loading results&hellip;</h2></div>';
      return;
    }
    var order = orderOf(state);
    var dist = [0, 1, 2, 3].map(function (k) { return Number((r.dist || [])[k]) || 0; });
    var max = Math.max.apply(null, dist.concat([1]));
    var correct = Number(r.correct);
    var bars = dist.map(function (n, d) {
      return '<div class="bar-col' + (d === correct ? '' : ' wrong') + '"><span class="n">' + n + '</span>' +
        '<div class="b opt' + d + '" data-h="' + Math.max(3, n / max * 100) + '" style="height:3%">' + (d === correct ? '&#10003;' : '') + '</div>' +
        '<span class="s" style="color:var(--opt' + d + ')">' + OPTS[d].sym + '</span></div>';
    }).join('');
    var nRight = dist[correct] || 0, total = dist.reduce(function (a, b) { return a + b; }, 0);
    stage.innerHTML =
      '<div class="qhead"><span class="qnum">Question ' + (i + 1) + ' / ' + QS.length + '</span></div>' +
      '<div class="qtext" style="flex:none"><div class="en long">' + esc(q.q) + '</div></div>' +
      '<div class="reveal"><div class="bars">' + bars + '</div>' +
      '<div class="opts revealed" style="grid-template-columns:1fr">' + optsHtml(q, order, correct) + '</div></div>' +
      '<div class="correct-line muted">' + nRight + ' of ' + total + ' answers correct</div>' +
      '<div class="explain">' + esc(q.explain || '') + '</div>' +
      '<div class="foot"><div class="left">Space / Enter = next</div><button class="btn" data-act="next" type="button">Leaderboard &#9654;</button></div>';
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        Array.prototype.forEach.call(stage.querySelectorAll('.bar-col .b'), function (b) { b.style.height = b.getAttribute('data-h') + '%'; });
      });
    });
  }

  // ------------------------------------------------------------------ leaderboard
  function renderLeaderboard() {
    var i = state.q;
    var ranked = currentRanking();
    var last = i >= QS.length - 1;
    var rows = ranked.slice(0, 5).map(function (p, k) {
      return '<div class="row" style="animation-delay:' + (k * 0.08) + 's"><span class="r">' + p.rank + '</span><span class="nm">' + esc(p.name) +
        '</span><span class="tb">Table ' + esc(p.table) + '</span><span class="sc">' + fmtNum(p.total) + '</span></div>';
    }).join('') || '<p class="muted">No players yet.</p>';
    stage.innerHTML =
      '<div class="center"><h1>Top 5</h1><p class="muted" style="margin:0">after question ' + (i + 1) + ' of ' + QS.length + '</p>' +
      '<div class="board">' + rows + '</div></div>' +
      '<div class="foot"><div class="left">Space / Enter = next</div><button class="btn" data-act="next" type="button">' +
      (last ? 'Final results &#9654;' : 'Next question &#9654;') + '</button></div>';
  }

  // ------------------------------------------------------------------ podium + tables
  function renderPodium() {
    var ranked = currentRanking();
    var order = C.podiumOrder(ranked);
    var cls = ['p2', 'p1', 'p3'], place = ['2', '1', '3'];
    var cols = order.map(function (p, k) {
      return '<div class="pod ' + cls[k] + '">' +
        '<div class="who">' + (p ? esc(p.name) : '&nbsp;') + '</div>' +
        '<div class="pts">' + (p ? fmtNum(p.total) + ' pts &middot; Table ' + esc(p.table) : '&nbsp;') + '</div>' +
        '<div class="block">' + place[k] + '</div></div>';
    }).join('');
    stage.innerHTML =
      '<div class="center"><h1>Podium</h1><div class="podium">' + cols + '</div></div>' +
      '<div class="foot"><div class="left">Space / Enter = next</div><button class="btn" data-act="next" type="button">Table vs Table &#9654;</button></div>';
  }

  function renderTables() {
    var tables = C.tableRanking(currentRanking(), C.TABLE_COUNT);
    var max = Math.max.apply(null, tables.map(function (t) { return t.avg; }).concat([1]));
    var rows = tables.map(function (t) {
      return '<div class="trow' + (t.players ? '' : ' empty') + '"><span class="r">' + (t.rank || '&ndash;') + '</span>' +
        '<span class="nm">Table ' + t.table + '</span>' +
        '<div class="track"><div class="fill" data-w="' + (t.avg / max * 100) + '" style="width:0"></div></div>' +
        '<span class="avg">' + fmtNum(t.avg) + '</span>' +
        '<span class="ppl">' + t.players + (t.players === 1 ? ' player' : ' players') + '</span></div>';
    }).join('');
    stage.innerHTML =
      '<div class="center"><h1>Table vs Table</h1><p class="muted" style="margin:0">average score per player</p>' +
      '<div class="tables">' + rows + '</div></div>' +
      '<div class="foot"><div class="left">Game over &mdash; thanks for playing!</div>' +
      '<button class="btn ghost" data-act="newgame" type="button">New game</button>' +
      '<button class="btn" data-act="csv" type="button">Download CSV</button></div>';
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        Array.prototype.forEach.call(stage.querySelectorAll('.fill'), function (f) { f.style.width = f.getAttribute('data-w') + '%'; });
      });
    });
  }

  // ------------------------------------------------------------------ flow
  function setPhase(ph) {
    return be.set(gp('state'), Object.assign({}, state, { phase: ph }));
  }

  function startQuestion(i) {
    closing = false;
    var order = C.optionOrder(!!(meta && meta.shuffle), pin + ':' + i).join('');
    return be.set(gp('state'), {
      phase: 'question', q: i, qid: String(i), startAt: be.TS, limit: QS[i].time || 20, order: order, total: QS.length
    });
  }

  function next() {
    if (busy || !state) return;
    var p;
    switch (state.phase) {
      case 'lobby':
        if (!playerCount() && !confirm('Nobody has joined yet. Start anyway?')) return;
        p = startQuestion(0); break;
      case 'question': p = closeQuestion(); break;
      case 'reveal': p = setPhase('leaderboard'); break;
      case 'leaderboard': p = state.q < QS.length - 1 ? startQuestion(state.q + 1) : setPhase('podium'); break;
      case 'podium': p = setPhase('tables'); break;
      default: return;
    }
    busy = true;
    Promise.resolve(p).catch(function (err) { toast('Error: ' + err.message); }).then(function () { busy = false; });
  }

  function downloadCsv() {
    var csv = C.buildCsv(currentRanking(), QS.length);
    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    var d = new Date();
    var stamp = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '-' +
      String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0');
    a.href = URL.createObjectURL(blob);
    a.download = 'redefine-live-quiz-' + pin + '-' + stamp + '.csv';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  // ------------------------------------------------------------------ input
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]');
    if (!b) return;
    b.blur();
    switch (b.getAttribute('data-act')) {
      case 'create': b.disabled = true; createGame().then(function () { b.disabled = false; }); break;
      case 'resume': resumeGame(); break;
      case 'reset': if (confirm('Delete all demo games stored in this browser?')) { be.resetDemo(); writeSaved(null); renderSetup(); } break;
      case 'next': next(); break;
      case 'skip': closeQuestion(); break;
      case 'csv': downloadCsv(); break;
      case 'newgame': newGame(); break;
    }
  });
  $('csvBtn').addEventListener('click', function () { this.blur(); downloadCsv(); });

  document.addEventListener('keydown', function (e) {
    var tag = (e.target && e.target.tagName) || '';
    if (/INPUT|SELECT|TEXTAREA/.test(tag) || !state) return;
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      if (state.phase === 'question') return; // avoid accidental skips; use S or the button
      next();
    } else if ((e.key === 's' || e.key === 'S') && state.phase === 'question') {
      closeQuestion();
    }
  });

  // for debugging / tests in the browser console
  window.__host = { get state() { return state; }, get players() { return players; }, get results() { return results; }, get pin() { return pin; }, ranking: function () { return currentRanking(); } };
})();
