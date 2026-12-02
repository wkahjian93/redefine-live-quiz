/* REDEFINE Live Quiz - player (phone) */
(function () {
  'use strict';
  var C = window.QuizCore, OPTS = C.OPTIONS;
  var SAVE_KEY = 'rlq-player';

  var be = null, me = null, state = null, score = null, unsubs = [];
  var answered = {};            // { qIndex: choice } for this game (also kept in localStorage)
  var checked = {};             // { qIndex: true } compared with the server during this page load
  var renderedKey = '', timer = null;
  var view = $('view');

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  // Live mode: localStorage (survives refresh, screen lock and closing the tab).
  // Demo mode: sessionStorage, because all demo "phones" are tabs of one browser and share localStorage;
  // sessionStorage is per tab and still survives a refresh of that tab.
  function store() {
    try { return be && be.mode === 'demo' ? window.sessionStorage : window.localStorage; } catch (e) { return null; }
  }
  function load(k) { try { return JSON.parse(store().getItem(k) || 'null'); } catch (e) { return null; } }
  function save(k, v) { try { if (v == null) store().removeItem(k); else store().setItem(k, JSON.stringify(v)); } catch (e) {} }
  function ansKey() { return 'rlq-ans:' + me.pin + ':' + me.pid; }
  function gp(p) { return 'games/' + me.pin + (p ? '/' + p : ''); }
  function fmtNum(n) { return Number(n || 0).toLocaleString('en-US'); }

  // ------------------------------------------------------------------ boot
  QuizBackend.create().then(function (b) {
    be = b;
    if (be.mode === 'demo') $('modeBadge').classList.remove('hidden');
    be.onConnection(function (ok) { $('connBadge').classList.toggle('hidden', ok); });
    var urlPin = new URLSearchParams(location.search).get('pin') || '';
    var saved = load(SAVE_KEY);
    if (saved && saved.mode === be.mode && saved.pin && saved.pid && (!urlPin || urlPin === saved.pin)) {
      view.innerHTML = '<div class="muted">Reconnecting to game ' + esc(saved.pin) + '&hellip;</div>';
      be.get('games/' + saved.pin + '/players/' + saved.pid).then(function (p) {
        if (p) { me = saved; me.name = p.name; me.table = p.table; enterGame(); }
        else { save(SAVE_KEY, null); renderJoin(urlPin || saved.pin); }
      }).catch(function () { renderJoin(urlPin || saved.pin); });
    } else {
      renderJoin(urlPin);
    }
  }).catch(function (err) {
    view.innerHTML = '<div class="icon">&#9888;</div><div class="big">Can\'t connect</div><div class="muted">' + esc(err.message) +
      '</div><button class="btn" onclick="location.reload()">Try again</button>';
  });

  // ------------------------------------------------------------------ join
  function renderJoin(pin, errMsg, nick, table) {
    renderedKey = '';
    view.className = '';
    var opts = '<option value="" disabled' + (table ? '' : ' selected') + '>Choose your table</option>';
    for (var t = 1; t <= C.TABLE_COUNT; t++) opts += '<option value="' + t + '"' + (String(table) === String(t) ? ' selected' : '') + '>Table ' + t + '</option>';
    view.innerHTML =
      '<form class="card" id="joinForm" novalidate>' +
      '<h1>Join the quiz</h1><div class="muted">加入游戏</div>' +
      '<div class="field"><label for="pin">Game PIN</label>' +
      '<input id="pin" class="pin" inputmode="numeric" autocomplete="off" maxlength="6" pattern="[0-9]*" value="' + esc(pin || '') + '" placeholder="000000"></div>' +
      '<div class="field"><label for="nick">Nickname</label>' +
      '<input id="nick" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="' + (C.MAX_NAME - 3) + '" placeholder="@yourname" value="' + esc(nick || '') + '">' +
      '<div class="help">Use your Instagram handle as your name, e.g. @yourname</div></div>' +
      '<div class="field"><label for="table">Your table</label><select id="table" required>' + opts + '</select></div>' +
      '<div class="err" id="err">' + esc(errMsg || '') + '</div>' +
      '<button class="btn" type="submit" id="joinBtn">Join &#9654;</button>' +
      '</form>';
    var form = $('joinForm');
    form.addEventListener('submit', function (e) { e.preventDefault(); join(); });
    var first = !pin ? $('pin') : (!nick ? $('nick') : null);
    if (first) setTimeout(function () { first.focus(); }, 50);
  }

  function join() {
    var pin = $('pin').value.replace(/\D/g, '');
    var nick = C.cleanNickname($('nick').value);
    var table = Number($('table').value);
    var err = $('err'), btn = $('joinBtn');
    if (!C.isValidPin(pin)) { err.textContent = 'Enter the 6-digit PIN from the big screen.'; return; }
    if (!nick) { err.textContent = 'Enter a nickname (e.g. your Instagram handle).'; return; }
    if (!(table >= 1 && table <= C.TABLE_COUNT)) { err.textContent = 'Choose your table.'; return; }
    err.textContent = '';
    btn.disabled = true; btn.textContent = 'Joining…';
    var base = 'games/' + pin;
    Promise.all([be.get(base + '/meta'), be.get(base + '/state'), be.get(base + '/players')]).then(function (v) {
      if (!v[0]) throw new Error('Game not found. Check the PIN on the big screen.');
      var st = v[1] || {};
      if (st.phase === 'podium' || st.phase === 'tables') throw new Error('This game has already finished.');
      var names = Object.keys(v[2] || {}).map(function (k) { return v[2][k].name; });
      var name = C.uniqueNickname(nick, names);
      var pid = C.randomId();
      return be.setIfAbsent(base + '/players/' + pid, { name: name, table: table, joinedAt: be.TS }).then(function (ok) {
        if (!ok) throw new Error('Could not join, please try again.');
        me = { pin: pin, pid: pid, name: name, table: table, mode: be.mode };
        save(SAVE_KEY, me);
        enterGame();
      });
    }).catch(function (e) {
      renderJoin(pin, e.message, $('nick').value, table || '');
    });
  }

  function leave() {
    if (!confirm('Leave this game on this phone? Your score stays on the big screen.')) return;
    unsubs.forEach(function (u) { u(); }); unsubs = [];
    save(SAVE_KEY, null);
    var pin = me && me.pin;
    me = null; state = null; score = null;
    renderJoin(pin);
  }

  // ------------------------------------------------------------------ in game
  function enterGame() {
    answered = load(ansKey()) || {};
    unsubs.push(be.on(gp('state'), function (v) { state = v; onChange(); }));
    unsubs.push(be.on(gp('scores/' + me.pid), function (v) { score = v; onChange(); }));
    if (!timer) timer = setInterval(updateClock, 200);
  }

  function onChange() {
    if (!state) {
      renderedKey = '';
      view.className = 'msg';
      view.innerHTML = '<div class="big">Connecting to the game&hellip;</div>' + header() + '<button class="link" data-act="leave">Join another game</button>';
      return;
    }
    var q = state.q;
    // Once per question per page load, compare with the server:
    //  - server has our answer but this phone forgot it -> show "locked in"
    //  - this phone saved an answer but the write never arrived (refresh right after tapping) -> send it again
    if (state.phase === 'question' && !checked[q]) {
      checked[q] = true;
      be.get(gp('answers/' + q + '/' + me.pid)).then(function (a) {
        if (a && answered[q] == null) { answered[q] = a.c; save(ansKey(), answered); onChange(); }
        else if (!a && answered[q] != null && state && state.phase === 'question' && state.q === q && !timeOver()) sendAnswer(q, answered[q]);
      });
    }
    var scoreFresh = score && score.q === q;
    var key = [state.phase, q, answered[q] != null, scoreFresh, scoreFresh ? score.total : ''].join('|');
    if (key === renderedKey) return;
    renderedKey = key;
    render();
  }

  function header() {
    return '<div class="me">' + esc(me.name) + ' &middot; Table ' + esc(me.table) + '</div>';
  }

  function render() {
    var ph = state.phase, q = state.q;
    view.className = 'msg';
    if (ph === 'lobby') {
      view.innerHTML = '<div class="icon">&#9989;</div><div class="big">You\'re in!</div><div>Look at the big screen</div>' +
        '<div class="muted">请看大屏幕</div>' + header() + '<button class="link" data-act="leave">Not you? Leave</button>';
    } else if (ph === 'question') {
      if (answered[q] != null) {
        var c = answered[q];
        view.innerHTML = '<div class="abtn opt' + c + '" style="width:120px;height:120px;font-size:64px">' + OPTS[c].sym + '</div>' +
          '<div class="big">Answer locked in</div><div class="muted">已提交 &middot; waiting for the others&hellip;</div>' + header();
      } else if (timeOver()) {
        view.innerHTML = '<div class="icon">&#8987;</div><div class="big">Time\'s up</div>' + header();
      } else {
        view.className = '';
        view.style.display = 'flex'; view.style.flexDirection = 'column'; view.style.flex = '1'; view.style.gap = '12px';
        view.innerHTML = '<div class="tbar"><div id="tfill"></div></div>' +
          '<div class="answer-grid">' + OPTS.map(function (o, d) {
            return '<button type="button" class="abtn opt' + d + '" data-choice="' + d + '" aria-label="' + o.label + '">' + o.sym + '</button>';
          }).join('') + '</div>' +
          '<div class="me" style="text-align:center">Question ' + (q + 1) + ' &middot; tap the symbol shown on the big screen</div>';
        updateClock();
        return;
      }
    } else if (ph === 'reveal' || ph === 'leaderboard') {
      view.innerHTML = resultHtml(q);
    } else if (ph === 'podium' || ph === 'tables') {
      view.innerHTML = finalHtml();
    }
    view.style.display = ''; view.style.flexDirection = ''; view.style.flex = ''; view.style.gap = '';
  }

  function resultHtml(q) {
    if (!score || score.q !== q) return '<div class="big">Results coming&hellip;</div>' + header();
    var card;
    if (score.ok) card = '<div class="result ok"><div class="icon">&#10004;</div><div class="big">Correct!</div><div class="big">+' + fmtNum(score.last) + '</div></div>';
    else if (score.ans) card = '<div class="result no"><div class="icon">&#10006;</div><div class="big">Not this time</div><div style="color:#fff">+0 points</div></div>';
    else card = '<div class="result no"><div class="icon">&#8987;</div><div class="big">No answer</div><div style="color:#fff">+0 points</div></div>';
    return card +
      '<div class="stat"><div><span class="muted">Rank</span><b>#' + score.rank + '</b><span class="muted">of ' + score.of + '</span></div>' +
      '<div><span class="muted">Score</span><b>' + fmtNum(score.total) + '</b><span class="muted">' + score.correct + ' correct</span></div></div>' +
      header();
  }

  function finalHtml() {
    if (!score) return '<div class="big">Game over</div><div class="muted">Thanks for playing!</div>' + header();
    var medal = score.rank === 1 ? '&#129351;' : score.rank === 2 ? '&#129352;' : score.rank === 3 ? '&#129353;' : '&#127881;';
    var total = (state && state.total) || '';
    return '<div class="icon">' + medal + '</div><div class="big">Final rank #' + score.rank + '</div><div class="muted">of ' + score.of + ' players</div>' +
      '<div class="stat"><div><span class="muted">Score</span><b>' + fmtNum(score.total) + '</b></div>' +
      '<div><span class="muted">Correct</span><b>' + score.correct + (total ? ' / ' + total : '') + '</b></div></div>' +
      '<div>Thanks for playing! 谢谢参与！</div>' + header();
  }

  function deadline() { return Number(state.startAt) + (Number(state.limit) || 20) * 1000; }
  function timeOver() { return state && state.startAt && be.now() > deadline() + C.GRACE_MS; }

  function updateClock() {
    if (!state || state.phase !== 'question') return;
    var fill = $('tfill');
    if (fill && state.startAt) {
      var left = deadline() - be.now();
      fill.style.width = Math.max(0, Math.min(100, left / ((Number(state.limit) || 20) * 1000) * 100)) + '%';
    }
    if (answered[state.q] == null && timeOver() && $('tfill')) { renderedKey = ''; onChange(); }
  }

  function answer(choice) {
    var q = state.q;
    if (state.phase !== 'question' || answered[q] != null) return;
    answered[q] = choice;
    save(ansKey(), answered);
    try { if (navigator.vibrate) navigator.vibrate(30); } catch (e) {}
    checked[q] = true; // the write below is the source of truth for this page load
    onChange();
    sendAnswer(q, choice);
  }

  function sendAnswer(q, choice) {
    be.setIfAbsent(gp('answers/' + q + '/' + me.pid), { c: choice, t: be.TS }).then(function (ok) {
      if (!ok) console.warn('answer refused (already answered or too late)');
    }).catch(function (err) { console.error(err); });
  }

  view.addEventListener('click', function (e) {
    var b = e.target.closest('[data-choice]');
    if (b) { answer(Number(b.getAttribute('data-choice'))); return; }
    var l = e.target.closest('[data-act="leave"]');
    if (l) leave();
  });

  // Phone woke up / tab came back: listeners resume by themselves; just refresh the screen.
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && me) { renderedKey = ''; if (state) onChange(); }
  });
})();
