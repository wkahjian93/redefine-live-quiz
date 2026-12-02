/*
 * REDEFINE Live Quiz - core game logic (pure functions, no DOM, no network).
 * Works in the browser (window.QuizCore) and in Node (require('./core.js')) for tests.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.QuizCore = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var TABLE_COUNT = 6;
  var GRACE_MS = 1000;           // answers up to 1 s after the deadline still count (network delay)
  var MAX_NAME = 24;

  // Four answer options: own colours + symbols (symbol is what colour-blind players rely on).
  var OPTIONS = [
    { key: 'star',    sym: '★', label: 'Star',     color: '#D94F3D', ink: '#FFFFFF' }, // coral
    { key: 'diamond', sym: '◆', label: 'Diamond',  color: '#0F7C80', ink: '#FFFFFF' }, // teal
    { key: 'circle',  sym: '●', label: 'Circle',   color: '#F2B134', ink: '#1B1B1B' }, // amber
    { key: 'triangle',sym: '▲', label: 'Triangle', color: '#6C4AB6', ink: '#FFFFFF' }  // violet
  ];

  function generatePin(rand) {
    rand = rand || Math.random;
    var s = String(1 + Math.floor(rand() * 9));
    for (var i = 0; i < 5; i++) s += String(Math.floor(rand() * 10));
    return s;
  }

  function isValidPin(pin) { return /^[0-9]{6}$/.test(String(pin || '')); }

  function randomId(rand, len) {
    rand = rand || Math.random;
    len = len || 12;
    var chars = 'abcdefghijkmnopqrstuvwxyz23456789';
    var s = 'p';
    for (var i = 0; i < len; i++) s += chars[Math.floor(rand() * chars.length)];
    return s;
  }

  function cleanNickname(raw) {
    var s = String(raw == null ? '' : raw)
      .replace(/[\u0000-\u001F\u007F<>]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (s.length > MAX_NAME - 3) s = s.slice(0, MAX_NAME - 3).trim();
    return s;
  }

  // Returns a name not already in `existing` (case-insensitive). "Amy" -> "Amy 2" -> "Amy 3".
  function uniqueNickname(name, existing) {
    var base = cleanNickname(name) || 'Player';
    var taken = {};
    (existing || []).forEach(function (n) { taken[String(n).toLowerCase()] = true; });
    if (!taken[base.toLowerCase()]) return base;
    for (var i = 2; i < 1000; i++) {
      var cand = base + ' ' + i;
      if (!taken[cand.toLowerCase()]) return cand;
    }
    return base + ' ' + Date.now();
  }

  // Deterministic display names: earlier joiner keeps the name, later duplicates get " 2", " 3".
  // players: { pid: {name, table, joinedAt} }  ->  { pid: displayName }
  function assignDisplayNames(players) {
    var list = Object.keys(players || {}).map(function (pid) {
      return { pid: pid, p: players[pid] || {} };
    });
    list.sort(function (a, b) {
      return (num(a.p.joinedAt) - num(b.p.joinedAt)) || (a.pid < b.pid ? -1 : a.pid > b.pid ? 1 : 0);
    });
    var used = [];
    var out = {};
    list.forEach(function (x) {
      var n = uniqueNickname(x.p.name, used);
      used.push(n);
      out[x.pid] = n;
    });
    return out;
  }

  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }

  /*
   * Points for one answer.
   *   correct: round(1000 * (1 - (responseTime / timeLimit) / 2))  -> 500..1000
   *   wrong / no answer / later than deadline + grace: 0
   * responseMs is clamped into [0, limit] so an answer inside the grace window gets 500.
   */
  function pointsFor(isCorrect, responseMs, limitSec, graceMs) {
    if (!isCorrect) return 0;
    var limitMs = num(limitSec) * 1000;
    if (limitMs <= 0) return 0;
    graceMs = graceMs == null ? GRACE_MS : graceMs;
    var rt = num(responseMs);
    if (rt > limitMs + graceMs) return 0;
    rt = Math.min(Math.max(rt, 0), limitMs);
    return Math.round(1000 * (1 - (rt / limitMs) / 2));
  }

  function validChoice(c) { return c === 0 || c === 1 || c === 2 || c === 3; }

  /*
   * Score one closed question.
   * answers: { pid: { c: 0..3, t: serverTimestamp } }
   * players (optional): only these pids are scored; others ignored.
   * returns { correct, startAt, limit, dist:[4], pts:{pid:n}, ms:{pid:n}, ch:{pid:c} }
   */
  function scoreQuestion(opts) {
    var answers = opts.answers || {};
    var players = opts.players || null;
    var startAt = num(opts.startAt);
    var limit = num(opts.limitSec);
    var correct = opts.correctIndex;
    var grace = opts.graceMs == null ? GRACE_MS : opts.graceMs;
    var res = { correct: correct, startAt: startAt, limit: limit, dist: [0, 0, 0, 0], pts: {}, ms: {}, ch: {} };
    Object.keys(answers).forEach(function (pid) {
      if (players && !players[pid]) return;
      var a = answers[pid] || {};
      var c = typeof a.c === 'string' ? Number(a.c) : a.c;
      if (!validChoice(c)) return;
      var ms = num(a.t) - startAt;
      var late = ms > limit * 1000 + grace;
      if (!late) res.dist[c] += 1;
      res.ch[pid] = c;
      res.ms[pid] = Math.max(0, ms);
      res.pts[pid] = late ? 0 : pointsFor(c === correct, ms, limit, grace);
    });
    return res;
  }

  /*
   * Totals across all closed questions.
   * results: { "0": scoreQuestion(...), "3": ... } (keys = question index)
   * returns { pid: { total, correct, answered, perQ:[...] } }
   */
  function computeTotals(players, results, qCount) {
    var out = {};
    Object.keys(players || {}).forEach(function (pid) {
      var perQ = [];
      for (var i = 0; i < qCount; i++) perQ.push(null);
      out[pid] = { total: 0, correct: 0, answered: 0, perQ: perQ };
    });
    Object.keys(results || {}).forEach(function (k) {
      var qi = Number(k);
      var r = results[k];
      if (!r || !(qi >= 0 && qi < qCount)) return;
      Object.keys(out).forEach(function (pid) {
        var t = out[pid];
        var p = r.pts && r.pts[pid] != null ? num(r.pts[pid]) : 0;
        t.perQ[qi] = p;
        t.total += p;
        if (r.ch && r.ch[pid] != null) t.answered += 1;
        if (p > 0) t.correct += 1;
      });
    });
    return out;
  }

  /*
   * Ranked list. Sort: total desc, correct desc, earlier join, name.
   * Rank uses "competition" ranking on total score (1, 2, 2, 4).
   */
  function ranking(players, totals, names) {
    names = names || assignDisplayNames(players);
    var list = Object.keys(players || {}).map(function (pid) {
      var p = players[pid] || {};
      var t = (totals && totals[pid]) || { total: 0, correct: 0, answered: 0, perQ: [] };
      return {
        pid: pid,
        name: names[pid] || p.name || 'Player',
        table: num(p.table),
        joinedAt: num(p.joinedAt),
        total: t.total,
        correct: t.correct,
        answered: t.answered,
        perQ: t.perQ
      };
    });
    list.sort(function (a, b) {
      return (b.total - a.total) || (b.correct - a.correct) || (a.joinedAt - b.joinedAt) ||
        (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    });
    list.forEach(function (r, i) {
      r.rank = (i > 0 && list[i - 1].total === r.total) ? list[i - 1].rank : i + 1;
    });
    return list;
  }

  // Podium display order: [2nd, 1st, 3rd]; missing places are null.
  function podiumOrder(ranked) {
    return [ranked[1] || null, ranked[0] || null, ranked[2] || null];
  }

  /*
   * Table vs Table: average score per table (Tables 1..tableCount).
   * Tables with players are ranked by average desc (tie: more players, then table number);
   * empty tables are listed last with rank null.
   */
  function tableRanking(ranked, tableCount) {
    tableCount = tableCount || TABLE_COUNT;
    var tables = [];
    for (var i = 1; i <= tableCount; i++) tables.push({ table: i, players: 0, total: 0, avg: 0, rank: null });
    (ranked || []).forEach(function (r) {
      var t = tables[r.table - 1];
      if (!t) return;
      t.players += 1;
      t.total += r.total;
    });
    tables.forEach(function (t) { t.avg = t.players ? Math.round(t.total / t.players) : 0; });
    tables.sort(function (a, b) {
      if (!!b.players !== !!a.players) return b.players ? 1 : -1;
      return (b.avg - a.avg) || (b.players - a.players) || (a.table - b.table);
    });
    var r = 0;
    tables.forEach(function (t, idx) {
      if (!t.players) return;
      r = (idx > 0 && tables[idx - 1].players && tables[idx - 1].avg === t.avg) ? tables[idx - 1].rank : idx + 1;
      t.rank = r;
    });
    return tables;
  }

  // Which rank does this player have? (null if not found)
  function rankOf(ranked, pid) {
    for (var i = 0; i < ranked.length; i++) if (ranked[i].pid === pid) return ranked[i].rank;
    return null;
  }

  function csvEscape(v) {
    var s = v == null ? '' : String(v);
    // Neutralise spreadsheet formulas ("=..", "+..", "-..", "@SUM(..)"); plain "@handle" stays readable.
    if (/^[=+\-\t\r]/.test(s) || (/^@/.test(s) && /[(!]/.test(s))) s = "'" + s;
    if (/[",\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  // Local-time "YYYY-MM-DD HH:mm:ss"
  function formatTime(ms) {
    if (!ms) return '';
    var d = new Date(Number(ms));
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' +
      pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
  }

  /*
   * CSV: Rank, Nickname, Table, Total Score, Correct, Q1..Qn points, Join Time.
   * Per-question cell is blank for questions not played yet, 0 for wrong/no answer.
   * Starts with a UTF-8 BOM so Excel shows Chinese / emoji correctly.
   */
  function buildCsv(ranked, qCount, fmt) {
    fmt = fmt || formatTime;
    var head = ['Rank', 'Nickname', 'Table', 'Total Score', 'Correct'];
    for (var i = 1; i <= qCount; i++) head.push('Q' + i);
    head.push('Join Time');
    var lines = [head.map(csvEscape).join(',')];
    (ranked || []).forEach(function (r) {
      var row = [r.rank, r.name, 'Table ' + r.table, r.total, r.correct];
      for (var i = 0; i < qCount; i++) {
        var v = r.perQ ? r.perQ[i] : null;
        row.push(v == null ? '' : v);
      }
      row.push(fmt(r.joinedAt));
      lines.push(row.map(csvEscape).join(','));
    });
    return '﻿' + lines.join('\r\n') + '\r\n';
  }

  // Deterministic pseudo-random generator from a text seed (same seed -> same numbers).
  function seededRandom(seed) {
    var h = 1779033703 ^ String(seed).length;
    for (var i = 0; i < String(seed).length; i++) {
      h = Math.imul(h ^ String(seed).charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    var a = h >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /*
   * Display order of the 4 options for one question. order[displayPos] = original option index.
   * shuffle=false -> [0,1,2,3]. Seed with PIN + question index so a host refresh gives the same order.
   */
  function optionOrder(shuffle, seed) {
    var order = [0, 1, 2, 3];
    if (!shuffle) return order;
    var rnd = seededRandom(seed);
    for (var i = order.length - 1; i > 0; i--) {
      var j = Math.floor(rnd() * (i + 1));
      var t = order[i]; order[i] = order[j]; order[j] = t;
    }
    return order;
  }

  // Seconds left on the clock, from a server-time "now".
  function secondsLeft(startAt, limitSec, nowServer) {
    var ms = num(startAt) + num(limitSec) * 1000 - num(nowServer);
    return Math.max(0, Math.ceil(ms / 1000));
  }

  return {
    TABLE_COUNT: TABLE_COUNT,
    GRACE_MS: GRACE_MS,
    MAX_NAME: MAX_NAME,
    OPTIONS: OPTIONS,
    generatePin: generatePin,
    isValidPin: isValidPin,
    randomId: randomId,
    cleanNickname: cleanNickname,
    uniqueNickname: uniqueNickname,
    assignDisplayNames: assignDisplayNames,
    pointsFor: pointsFor,
    scoreQuestion: scoreQuestion,
    computeTotals: computeTotals,
    ranking: ranking,
    podiumOrder: podiumOrder,
    tableRanking: tableRanking,
    rankOf: rankOf,
    csvEscape: csvEscape,
    formatTime: formatTime,
    buildCsv: buildCsv,
    seededRandom: seededRandom,
    optionOrder: optionOrder,
    secondsLeft: secondsLeft
  };
});
