/*
 * REDEFINE Live Quiz - unit tests. Run:  node test.js
 * No packages needed (uses Node's built-in assert).
 */
'use strict';
const assert = require('assert');
const C = require('./core.js');
const QR = require('./qr.js');
const QUESTIONS = require('./questions.js');

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ok  ' + name); }
  catch (e) { console.error('  FAIL ' + name + '\n       ' + (e && e.stack || e)); process.exitCode = 1; }
}

console.log('core.js');

test('pointsFor: formula 500..1000', () => {
  assert.strictEqual(C.pointsFor(true, 0, 20), 1000);
  assert.strictEqual(C.pointsFor(true, 20000, 20), 500);
  assert.strictEqual(C.pointsFor(true, 10000, 20), 750);
  assert.strictEqual(C.pointsFor(true, 1234, 20), Math.round(1000 * (1 - (1234 / 20000) / 2))); // 969
  assert.strictEqual(C.pointsFor(true, 1234, 20), 969);
  assert.strictEqual(C.pointsFor(false, 100, 20), 0);
});

test('pointsFor: grace window and late answers', () => {
  assert.strictEqual(C.pointsFor(true, 20500, 20), 500);   // inside 1 s grace -> clamped to 500
  assert.strictEqual(C.pointsFor(true, 21000, 20), 500);   // exactly at grace edge
  assert.strictEqual(C.pointsFor(true, 21001, 20), 0);     // too late
  assert.strictEqual(C.pointsFor(true, -300, 20), 1000);   // clock jitter: never above 1000
});

test('generatePin: 6 digits, no leading zero', () => {
  for (let i = 0; i < 500; i++) {
    const p = C.generatePin();
    assert.ok(/^[1-9][0-9]{5}$/.test(p), p);
    assert.ok(C.isValidPin(p));
  }
  assert.strictEqual(C.generatePin(() => 0), '100000');
  assert.strictEqual(C.generatePin(() => 0.9999), '999999');
  assert.ok(!C.isValidPin('12345'));
  assert.ok(!C.isValidPin('12345a'));
});

test('cleanNickname / uniqueNickname', () => {
  assert.strictEqual(C.cleanNickname('  @amy   tan <b> '), '@amy tan b');
  assert.ok(C.cleanNickname('x'.repeat(100)).length <= C.MAX_NAME - 3);
  assert.strictEqual(C.uniqueNickname('Amy', []), 'Amy');
  assert.strictEqual(C.uniqueNickname('Amy', ['amy']), 'Amy 2');
  assert.strictEqual(C.uniqueNickname('Amy', ['Amy', 'Amy 2']), 'Amy 3');
  assert.strictEqual(C.uniqueNickname('', []), 'Player');
});

test('assignDisplayNames: earlier joiner keeps the name', () => {
  const names = C.assignDisplayNames({
    b: { name: 'Amy', joinedAt: 200 },
    a: { name: 'amy', joinedAt: 100 },
    c: { name: 'Amy', joinedAt: 300 },
    d: { name: 'Ben', joinedAt: 50 }
  });
  assert.deepStrictEqual(names, { d: 'Ben', a: 'amy', b: 'Amy 2', c: 'Amy 3' });
});

test('scoreQuestion: distribution, points, late, invalid, unknown player', () => {
  const players = { p1: {}, p2: {}, p3: {}, p4: {}, p5: {} };
  const r = C.scoreQuestion({
    startAt: 1000, limitSec: 20, correctIndex: 2, players,
    answers: {
      p1: { c: 2, t: 1000 },        // instant correct -> 1000
      p2: { c: 2, t: 11000 },       // half time -> 750
      p3: { c: 0, t: 2000 },        // wrong -> 0
      p4: { c: 2, t: 22500 },       // 21.5 s -> late -> 0, not in distribution
      p5: { c: 7, t: 2000 },        // invalid choice ignored
      intruder: { c: 2, t: 1000 }   // not a player -> ignored
    }
  });
  assert.deepStrictEqual(r.dist, [1, 0, 2, 0]);
  assert.deepStrictEqual(r.pts, { p1: 1000, p2: 750, p3: 0, p4: 0 });
  assert.strictEqual(r.ms.p2, 10000);
  assert.strictEqual(r.ch.p3, 0);
  assert.ok(!('p5' in r.pts) && !('intruder' in r.pts));
});

// ---- Simulated full game: 7 players, 3 questions ----
const players = {
  a: { name: '@amy', table: 1, joinedAt: 10 },
  b: { name: '@ben', table: 1, joinedAt: 20 },
  c: { name: '@chloe', table: 2, joinedAt: 30 },
  d: { name: '@dan', table: 3, joinedAt: 40 },
  e: { name: '@amy', table: 3, joinedAt: 50 },     // duplicate name -> "@amy 2"
  f: { name: '@fay', table: 3, joinedAt: 60 },
  g: { name: '@gus', table: 5, joinedAt: 70 }
};
const results = {
  0: C.scoreQuestion({ startAt: 0, limitSec: 20, correctIndex: 1, players, answers: {
    a: { c: 1, t: 0 }, b: { c: 1, t: 10000 }, c: { c: 0, t: 500 }, d: { c: 1, t: 20000 }, e: { c: 1, t: 4000 }, g: { c: 3, t: 1 } } }),
  1: C.scoreQuestion({ startAt: 100000, limitSec: 10, correctIndex: 3, players, answers: {
    a: { c: 3, t: 105000 }, b: { c: 3, t: 100000 }, c: { c: 3, t: 100000 }, f: { c: 3, t: 112000 } } }),
  2: C.scoreQuestion({ startAt: 200000, limitSec: 20, correctIndex: 0, players, answers: {
    a: { c: 1, t: 201000 }, c: { c: 0, t: 202000 }, d: { c: 0, t: 210000 }, e: { c: 0, t: 200000 } } })
};
const QN = 4; // pretend 4 questions in the game; Q4 not played yet
const totals = C.computeTotals(players, results, QN);
const ranked = C.ranking(players, totals);

test('computeTotals: per-question points and totals', () => {
  // a: 1000 + 750 + 0 ; b: 750 + 1000 ; c: 0 + 1000 + 950 ; d: 500 + 0 + 750 ; e: 900 + 0 + 1000 ; f: 0 + 0(late) ; g: 0
  assert.deepStrictEqual(totals.a.perQ, [1000, 750, 0, null]);
  assert.strictEqual(totals.a.total, 1750);
  assert.strictEqual(totals.b.total, 1750);
  assert.strictEqual(totals.c.total, 1950);
  assert.strictEqual(totals.d.total, 1250);
  assert.strictEqual(totals.e.total, 1900);
  assert.strictEqual(totals.f.total, 0);
  assert.strictEqual(totals.g.total, 0);
  assert.strictEqual(totals.c.correct, 2);
  assert.strictEqual(totals.a.correct, 2);
  assert.strictEqual(totals.f.answered, 1);
  assert.strictEqual(totals.f.correct, 0);
});

test('ranking: order, ties, display names', () => {
  assert.deepStrictEqual(ranked.map(r => r.pid), ['c', 'e', 'a', 'b', 'd', 'f', 'g']);
  assert.deepStrictEqual(ranked.map(r => r.rank), [1, 2, 3, 3, 5, 6, 6]);
  assert.strictEqual(ranked[1].name, '@amy 2');
  assert.strictEqual(ranked[2].name, '@amy');
  assert.strictEqual(C.rankOf(ranked, 'd'), 5);
  assert.strictEqual(C.rankOf(ranked, 'zzz'), null);
});

test('podiumOrder: 2nd-1st-3rd', () => {
  assert.deepStrictEqual(C.podiumOrder(ranked).map(r => r.pid), ['e', 'c', 'a']);
  assert.deepStrictEqual(C.podiumOrder(ranked.slice(0, 1)).map(r => r && r.pid), [null, 'c', null]);
  assert.deepStrictEqual(C.podiumOrder([]), [null, null, null]);
});

test('tableRanking: average per table, player counts, empty tables last', () => {
  const t = C.tableRanking(ranked, 6);
  // T1: a 1750 + b 1750 = 3500 / 2 = 1750 ; T2: c 1950 ; T3: d 1250 + e 1900 + f 0 = 3150 / 3 = 1050 ; T5: g 0
  assert.deepStrictEqual(t.map(x => x.table), [2, 1, 3, 5, 4, 6]);
  assert.deepStrictEqual(t.map(x => x.avg), [1950, 1750, 1050, 0, 0, 0]);
  assert.deepStrictEqual(t.map(x => x.players), [1, 2, 3, 1, 0, 0]);
  assert.deepStrictEqual(t.map(x => x.rank), [1, 2, 3, 4, null, null]);
});

test('tableRanking: equal averages share a rank', () => {
  const t = C.tableRanking([{ table: 1, total: 500 }, { table: 2, total: 500 }, { table: 4, total: 900 }], 6);
  assert.deepStrictEqual(t.slice(0, 3).map(x => [x.table, x.rank]), [[4, 1], [1, 2], [2, 2]]);
});

test('buildCsv: header, rows, escaping, BOM', () => {
  const csv = C.buildCsv(ranked, QN, ms => 'T' + ms);
  assert.ok(csv.startsWith('﻿'));
  const lines = csv.slice(1).trim().split('\r\n');
  assert.strictEqual(lines[0], 'Rank,Nickname,Table,Total Score,Correct,Q1,Q2,Q3,Q4,Join Time');
  assert.strictEqual(lines.length, 1 + 7);
  assert.strictEqual(lines[1], '1,@chloe,Table 2,1950,2,0,1000,950,,T30');
  assert.strictEqual(C.csvEscape('a,"b"'), '"a,""b"""');
  assert.strictEqual(C.csvEscape('=1+1'), "'=1+1");
  assert.strictEqual(C.csvEscape('@SUM(A1)'), "'@SUM(A1)");
  assert.strictEqual(C.csvEscape('-5'), "'-5");
});

test('optionOrder: permutation, deterministic, off = identity', () => {
  assert.deepStrictEqual(C.optionOrder(false, 'x'), [0, 1, 2, 3]);
  const o = C.optionOrder(true, '123456:0');
  assert.deepStrictEqual(o.slice().sort(), [0, 1, 2, 3]);
  assert.deepStrictEqual(C.optionOrder(true, '123456:0'), o);
  // over many seeds, the correct option (index 1) lands in every position
  const seen = [0, 0, 0, 0];
  for (let i = 0; i < 400; i++) seen[C.optionOrder(true, 'pin' + i).indexOf(1)]++;
  seen.forEach(n => assert.ok(n > 60, 'position count ' + n));
});

test('secondsLeft', () => {
  assert.strictEqual(C.secondsLeft(1000, 20, 1000), 20);
  assert.strictEqual(C.secondsLeft(1000, 20, 1001), 20);
  assert.strictEqual(C.secondsLeft(1000, 20, 2000), 19);
  assert.strictEqual(C.secondsLeft(1000, 20, 99999), 0);
});

console.log('questions.js');

test('10 questions, valid shape', () => {
  assert.strictEqual(QUESTIONS.length, 10);
  QUESTIONS.forEach((q, i) => {
    assert.ok(q.q && q.zh && q.explain, 'text Q' + (i + 1));
    assert.strictEqual(q.options.length, 4, 'options Q' + (i + 1));
    assert.ok([0, 1, 2, 3].includes(q.answer), 'answer Q' + (i + 1));
    assert.strictEqual(q.time, 20);
  });
  assert.ok(/Option B/.test(QUESTIONS[3].q), 'Q4 is the Option A / Option B question');
});

console.log('qr.js');

test('Reed-Solomon matches ISO 18004 example ("01234567", 1-M)', () => {
  const data = [0x10, 0x20, 0x0C, 0x56, 0x61, 0x80, 0xEC, 0x11, 0xEC, 0x11, 0xEC, 0x11, 0xEC, 0x11, 0xEC, 0x11];
  const ecc = QR._rsRemainder(data, QR._rsDivisor(10));
  assert.deepStrictEqual(ecc, [0xA5, 0x24, 0xD4, 0xC1, 0xED, 0x36, 0xC7, 0x87, 0x2C, 0x55]);
});

test('format and version information bits match the spec tables', () => {
  assert.strictEqual(QR._formatBits(1, 0), 0x5412);           // M, mask 0: 101010000010010
  assert.strictEqual(QR._formatBits(0, 0), 0x77C4);           // L, mask 0: 111011111000100
  assert.strictEqual(QR._formatBits(3, 7), 0b000100000111011); // H, mask 7
  assert.strictEqual(QR._versionBits(7), 0x07C94);
  assert.strictEqual(QR._versionBits(40), 0x28C69);
});

test('capacities match the spec (byte mode, level M)', () => {
  const byteCap = v => Math.floor((QR._numDataCodewords(v, 1) * 8 - 4 - (v <= 9 ? 8 : 16)) / 8);
  assert.strictEqual(byteCap(1), 14);
  assert.strictEqual(byteCap(2), 26);
  assert.strictEqual(byteCap(5), 84);
  assert.strictEqual(byteCap(10), 213);
  assert.strictEqual(Math.floor(QR._numRawDataModules(40) / 8), 3706);
  assert.deepStrictEqual(QR._alignmentPositions(7, 45), [6, 22, 38]);
  assert.deepStrictEqual(QR._alignmentPositions(32, 145), [6, 34, 60, 86, 112, 138]);
});

// Independent read-back: unmask, read codewords in placement order, de-interleave,
// check Reed-Solomon syndromes are zero and the byte payload equals the input.
function readBack(qr) {
  const n = qr.size, m = qr.modules;
  // format bits (first copy)
  let bits = 0;
  const fpos = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]];
  fpos.forEach(([x, y], i) => { if (m[y][x]) bits |= 1 << i; });
  const fmt = (bits ^ 0x5412) >>> 10;
  const mask = fmt & 7, eclBits = fmt >>> 3;
  // second copy must match
  let bits2 = 0;
  for (let i = 0; i < 8; i++) if (m[8][n - 1 - i]) bits2 |= 1 << i;
  for (let i = 8; i < 15; i++) if (m[n - 15 + i][8]) bits2 |= 1 << i;
  assert.strictEqual(bits2, bits, 'format copies differ');
  assert.ok(m[n - 8][8], 'dark module');
  // function-module map rebuilt from scratch
  const fn = Array.from({ length: n }, () => new Array(n).fill(false));
  const mark = (x, y) => { if (x >= 0 && y >= 0 && x < n && y < n) fn[y][x] = true; };
  for (let i = 0; i < n; i++) { mark(6, i); mark(i, 6); }
  [[0, 0], [n - 8, 0], [0, n - 8]].forEach(([x0, y0]) => { for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) mark(x0 + x, y0 + y); });
  const ap = QR._alignmentPositions(qr.version, n);
  ap.forEach((ax, i) => ap.forEach((ay, j) => {
    const last = ap.length - 1;
    if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) mark(ax + dx, ay + dy);
  }));
  for (let i = 0; i < 9; i++) { mark(8, i); mark(i, 8); }
  for (let i = 0; i < 8; i++) { mark(n - 1 - i, 8); mark(8, n - 1 - i); }
  if (qr.version >= 7) for (let i = 0; i < 18; i++) { mark(n - 11 + i % 3, Math.floor(i / 3)); mark(Math.floor(i / 3), n - 11 + i % 3); }
  const maskFns = [
    (x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => (x * y) % 2 + (x * y) % 3 === 0,
    (x, y) => ((x * y) % 2 + (x * y) % 3) % 2 === 0, (x, y) => ((x + y) % 2 + (x * y) % 3) % 2 === 0];
  const raw = [];
  let cur = 0, cnt = 0, upward = true;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let v = 0; v < n; v++) {
      const y = upward ? n - 1 - v : v;
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        if (fn[y][x]) continue;
        cur = (cur << 1) | ((m[y][x] !== maskFns[mask](x, y)) ? 1 : 0);
        if (++cnt === 8) { raw.push(cur); cur = 0; cnt = 0; }
      }
    }
    upward = !upward;
  }
  const eclIdx = [1, 0, 3, 2][eclBits];
  const total = Math.floor(QR._numRawDataModules(qr.version) / 8);
  assert.strictEqual(raw.length, total, 'codeword count');
  const dataCw = QR._numDataCodewords(qr.version, eclIdx);
  const eccLen = (total - dataCw);
  // de-interleave (we know block structure from the capacities)
  // block count is not stored in the symbol; brute-force the layout whose RS checks all pass
  let blocks = null;
  for (let b = 1; b <= 81 && !blocks; b++) {
    if (eccLen % b) continue;
    const ePer = eccLen / b, shortLen = Math.floor(total / b), nShort = b - total % b;
    const bl = Array.from({ length: b }, (_, i) => []);
    let k = 0;
    const dShort = shortLen - ePer;
    for (let c = 0; c < dShort + 1; c++) for (let i = 0; i < b; i++) { if (c === dShort && i < nShort) continue; bl[i].push(raw[k++]); }
    for (let c = 0; c < ePer; c++) for (let i = 0; i < b; i++) bl[i].push(raw[k++]);
    const div = QR._rsDivisor(ePer);
    const ok = bl.every(blk => { const d = blk.slice(0, blk.length - ePer); return QR._rsRemainder(d, div).every((v, i) => v === blk[d.length + i]); });
    if (ok) blocks = { bl, ePer };
  }
  assert.ok(blocks, 'Reed-Solomon check failed for every block layout');
  const data = [].concat(...blocks.bl.map(blk => blk.slice(0, blk.length - blocks.ePer)));
  let bitStr = data.map(b => b.toString(2).padStart(8, '0')).join('');
  assert.strictEqual(bitStr.slice(0, 4), '0100', 'byte mode');
  const ccLen = qr.version <= 9 ? 8 : 16;
  const len = parseInt(bitStr.slice(4, 4 + ccLen), 2);
  const bytes = [];
  for (let i = 0; i < len; i++) bytes.push(parseInt(bitStr.slice(4 + ccLen + i * 8, 12 + ccLen + i * 8), 2));
  return Buffer.from(bytes).toString('utf8');
}

test('QR read-back round trip (short, URL, long, UTF-8)', () => {
  const samples = [
    'HELLO',
    'http://192.168.1.23:5190/index.html?pin=482913',
    'https://redefine-live-quiz-xmum.netlify.app/index.html?pin=482913&demo=1',
    'x'.repeat(300),
    'REDEFINE 改变与守护 ★'
  ];
  samples.forEach(s => {
    const qr = QR.encode(s, 'M');
    assert.strictEqual(readBack(qr), s, 'round trip v' + qr.version);
  });
  assert.ok(QR.toSvg('abc').startsWith('<svg'));
});

console.log('\n' + passed + ' passed' + (process.exitCode ? ', SOME FAILED' : ', all good'));
