/*
 * Small offline QR code generator (byte mode, ECC L/M/Q/H, versions 1-40, auto mask).
 * Written for REDEFINE Live Quiz, following the QR Code Model 2 spec (ISO/IEC 18004),
 * same structure as Project Nayuki's public-domain-style reference algorithm.
 *
 *   QR.encode(text, ecl)  -> { size, modules: boolean[][] , version, mask }
 *   QR.toSvg(text, opts)  -> SVG string   opts: { ecl:'M', border:4, dark:'#000', light:'#fff' }
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.QR = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var ECL = { L: 0, M: 1, Q: 2, H: 3 };
  var ECL_FORMAT_BITS = [1, 0, 3, 2]; // L, M, Q, H

  var ECC_CODEWORDS_PER_BLOCK = [
    [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
    [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30]
  ];
  var NUM_ERROR_CORRECTION_BLOCKS = [
    [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
    [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
    [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
    [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81]
  ];

  var PENALTY_N1 = 3, PENALTY_N2 = 3, PENALTY_N3 = 40, PENALTY_N4 = 10;

  function getBit(x, i) { return ((x >>> i) & 1) !== 0; }

  function utf8Bytes(str) {
    var out = [];
    var s = unescape(encodeURIComponent(str));
    for (var i = 0; i < s.length; i++) out.push(s.charCodeAt(i));
    return out;
  }

  function numRawDataModules(ver) {
    var result = (16 * ver + 128) * ver + 64;
    if (ver >= 2) {
      var numAlign = Math.floor(ver / 7) + 2;
      result -= (25 * numAlign - 10) * numAlign - 55;
      if (ver >= 7) result -= 36;
    }
    return result;
  }

  function numDataCodewords(ver, ecl) {
    return Math.floor(numRawDataModules(ver) / 8) -
      ECC_CODEWORDS_PER_BLOCK[ecl][ver] * NUM_ERROR_CORRECTION_BLOCKS[ecl][ver];
  }

  // ---- Reed-Solomon over GF(256), polynomial 0x11D ----
  function rsMultiply(x, y) {
    var z = 0;
    for (var i = 7; i >= 0; i--) {
      z = (z << 1) ^ ((z >>> 7) * 0x11D);
      z ^= ((y >>> i) & 1) * x;
    }
    return z & 0xFF;
  }

  function rsDivisor(degree) {
    var result = [];
    for (var i = 0; i < degree - 1; i++) result.push(0);
    result.push(1);
    var r = 1;
    for (var j = 0; j < degree; j++) {
      for (var k = 0; k < result.length; k++) {
        result[k] = rsMultiply(result[k], r);
        if (k + 1 < result.length) result[k] ^= result[k + 1];
      }
      r = rsMultiply(r, 0x02);
    }
    return result;
  }

  function rsRemainder(data, divisor) {
    var result = divisor.map(function () { return 0; });
    data.forEach(function (b) {
      var factor = b ^ result.shift();
      result.push(0);
      divisor.forEach(function (coef, i) { result[i] ^= rsMultiply(coef, factor); });
    });
    return result;
  }

  function addEccAndInterleave(data, ver, ecl) {
    var numBlocks = NUM_ERROR_CORRECTION_BLOCKS[ecl][ver];
    var blockEccLen = ECC_CODEWORDS_PER_BLOCK[ecl][ver];
    var rawCodewords = Math.floor(numRawDataModules(ver) / 8);
    var numShortBlocks = numBlocks - rawCodewords % numBlocks;
    var shortBlockLen = Math.floor(rawCodewords / numBlocks);
    var blocks = [];
    var div = rsDivisor(blockEccLen);
    for (var i = 0, k = 0; i < numBlocks; i++) {
      var dat = data.slice(k, k + shortBlockLen - blockEccLen + (i < numShortBlocks ? 0 : 1));
      k += dat.length;
      var ecc = rsRemainder(dat, div);
      if (i < numShortBlocks) dat.push(0);
      blocks.push(dat.concat(ecc));
    }
    var result = [];
    for (var c = 0; c < blocks[0].length; c++) {
      blocks.forEach(function (block, bi) {
        if (c !== shortBlockLen - blockEccLen || bi >= numShortBlocks) result.push(block[c]);
      });
    }
    return result;
  }

  function alignmentPositions(ver, size) {
    if (ver === 1) return [];
    var numAlign = Math.floor(ver / 7) + 2;
    var step = (ver === 32) ? 26 : Math.ceil((ver * 4 + 4) / (numAlign * 2 - 2)) * 2;
    var result = [6];
    for (var pos = size - 7; result.length < numAlign; pos -= step) result.splice(1, 0, pos);
    return result;
  }

  function formatBits(ecl, mask) {
    var data = (ECL_FORMAT_BITS[ecl] << 3) | mask;
    var rem = data;
    for (var i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    return ((data << 10) | rem) ^ 0x5412;
  }

  function versionBits(ver) {
    var rem = ver;
    for (var i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25);
    return (ver << 12) | rem;
  }

  function Matrix(ver) {
    this.ver = ver;
    this.size = ver * 4 + 17;
    this.mod = [];
    this.fn = [];
    for (var i = 0; i < this.size; i++) {
      this.mod.push(new Array(this.size).fill(false));
      this.fn.push(new Array(this.size).fill(false));
    }
  }
  Matrix.prototype.set = function (x, y, dark) { this.mod[y][x] = dark; this.fn[y][x] = true; };

  Matrix.prototype.drawFunctionPatterns = function (ecl) {
    var size = this.size, i, j;
    for (i = 0; i < size; i++) {
      this.set(6, i, i % 2 === 0);
      this.set(i, 6, i % 2 === 0);
    }
    this.finder(3, 3); this.finder(size - 4, 3); this.finder(3, size - 4);
    var pos = alignmentPositions(this.ver, size);
    var n = pos.length;
    for (i = 0; i < n; i++) for (j = 0; j < n; j++) {
      if (!((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0))) this.alignment(pos[i], pos[j]);
    }
    this.drawFormat(ecl, 0);
    this.drawVersion();
  };

  Matrix.prototype.finder = function (x, y) {
    for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) {
      var dist = Math.max(Math.abs(dx), Math.abs(dy));
      var xx = x + dx, yy = y + dy;
      if (xx >= 0 && xx < this.size && yy >= 0 && yy < this.size) this.set(xx, yy, dist !== 2 && dist !== 4);
    }
  };

  Matrix.prototype.alignment = function (x, y) {
    for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) {
      this.set(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
  };

  Matrix.prototype.drawFormat = function (ecl, mask) {
    var bits = formatBits(ecl, mask), size = this.size, i;
    for (i = 0; i <= 5; i++) this.set(8, i, getBit(bits, i));
    this.set(8, 7, getBit(bits, 6));
    this.set(8, 8, getBit(bits, 7));
    this.set(7, 8, getBit(bits, 8));
    for (i = 9; i < 15; i++) this.set(14 - i, 8, getBit(bits, i));
    for (i = 0; i < 8; i++) this.set(size - 1 - i, 8, getBit(bits, i));
    for (i = 8; i < 15; i++) this.set(8, size - 15 + i, getBit(bits, i));
    this.set(8, size - 8, true); // dark module
  };

  Matrix.prototype.drawVersion = function () {
    if (this.ver < 7) return;
    var bits = versionBits(this.ver);
    for (var i = 0; i < 18; i++) {
      var bit = getBit(bits, i);
      var a = this.size - 11 + i % 3, b = Math.floor(i / 3);
      this.set(a, b, bit);
      this.set(b, a, bit);
    }
  };

  Matrix.prototype.drawCodewords = function (data) {
    var i = 0, size = this.size;
    for (var right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var vert = 0; vert < size; vert++) {
        for (var j = 0; j < 2; j++) {
          var x = right - j;
          var upward = ((right + 1) & 2) === 0;
          var y = upward ? size - 1 - vert : vert;
          if (!this.fn[y][x] && i < data.length * 8) {
            this.mod[y][x] = getBit(data[i >>> 3], 7 - (i & 7));
            i++;
          }
        }
      }
    }
  };

  function maskBit(mask, x, y) {
    switch (mask) {
      case 0: return (x + y) % 2 === 0;
      case 1: return y % 2 === 0;
      case 2: return x % 3 === 0;
      case 3: return (x + y) % 3 === 0;
      case 4: return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
      case 5: return x * y % 2 + x * y % 3 === 0;
      case 6: return (x * y % 2 + x * y % 3) % 2 === 0;
      case 7: return ((x + y) % 2 + x * y % 3) % 2 === 0;
    }
    return false;
  }

  Matrix.prototype.applyMask = function (mask) {
    for (var y = 0; y < this.size; y++) for (var x = 0; x < this.size; x++) {
      if (!this.fn[y][x] && maskBit(mask, x, y)) this.mod[y][x] = !this.mod[y][x];
    }
  };

  Matrix.prototype.penalty = function () {
    var size = this.size, mod = this.mod, result = 0, x, y, runColor, run, hist;
    var self = this;
    function addHistory(len, h) {
      if (h[0] === 0) len += size;
      h.pop(); h.unshift(len);
    }
    function countPatterns(h) {
      var n = h[1];
      var core = n > 0 && h[2] === n && h[3] === n * 3 && h[4] === n && h[5] === n;
      return (core && h[0] >= n * 4 && h[6] >= n ? 1 : 0) + (core && h[6] >= n * 4 && h[0] >= n ? 1 : 0);
    }
    function terminate(color, len, h) {
      if (color) { addHistory(len, h); len = 0; }
      len += size;
      addHistory(len, h);
      return countPatterns(h);
    }
    for (y = 0; y < size; y++) {
      runColor = false; run = 0; hist = [0, 0, 0, 0, 0, 0, 0];
      for (x = 0; x < size; x++) {
        if (mod[y][x] === runColor) {
          run++;
          if (run === 5) result += PENALTY_N1; else if (run > 5) result++;
        } else {
          addHistory(run, hist);
          if (!runColor) result += countPatterns(hist) * PENALTY_N3;
          runColor = mod[y][x]; run = 1;
        }
      }
      result += terminate(runColor, run, hist) * PENALTY_N3;
    }
    for (x = 0; x < size; x++) {
      runColor = false; run = 0; hist = [0, 0, 0, 0, 0, 0, 0];
      for (y = 0; y < size; y++) {
        if (mod[y][x] === runColor) {
          run++;
          if (run === 5) result += PENALTY_N1; else if (run > 5) result++;
        } else {
          addHistory(run, hist);
          if (!runColor) result += countPatterns(hist) * PENALTY_N3;
          runColor = mod[y][x]; run = 1;
        }
      }
      result += terminate(runColor, run, hist) * PENALTY_N3;
    }
    for (y = 0; y < size - 1; y++) for (x = 0; x < size - 1; x++) {
      var c = mod[y][x];
      if (c === mod[y][x + 1] && c === mod[y + 1][x] && c === mod[y + 1][x + 1]) result += PENALTY_N2;
    }
    var dark = 0;
    mod.forEach(function (row) { row.forEach(function (v) { if (v) dark++; }); });
    var total = size * size;
    var k = Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1;
    result += k * PENALTY_N4;
    void self;
    return result;
  };

  function encode(text, eclName) {
    var ecl = ECL[eclName || 'M'];
    if (ecl == null) ecl = 1;
    var bytes = utf8Bytes(String(text));
    var ver, cap;
    for (ver = 1; ver <= 40; ver++) {
      cap = numDataCodewords(ver, ecl) * 8;
      var ccBits = ver <= 9 ? 8 : 16;
      if (4 + ccBits + bytes.length * 8 <= cap) break;
    }
    if (ver > 40) throw new Error('Text too long for a QR code');
    // Boost ECC level if it still fits in the same version
    [ECL.M, ECL.Q, ECL.H].forEach(function (e) {
      if (e > ecl && 4 + (ver <= 9 ? 8 : 16) + bytes.length * 8 <= numDataCodewords(ver, e) * 8) ecl = e;
    });
    cap = numDataCodewords(ver, ecl) * 8;

    var bits = [];
    function append(val, len) { for (var i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); }
    append(0x4, 4);
    append(bytes.length, ver <= 9 ? 8 : 16);
    bytes.forEach(function (b) { append(b, 8); });
    append(0, Math.min(4, cap - bits.length));
    append(0, (8 - bits.length % 8) % 8);
    for (var pad = 0xEC; bits.length < cap; pad ^= 0xEC ^ 0x11) append(pad, 8);

    var data = [];
    for (var i = 0; i < bits.length; i += 8) {
      var b = 0;
      for (var j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
      data.push(b);
    }
    var all = addEccAndInterleave(data, ver, ecl);

    var m = new Matrix(ver);
    m.drawFunctionPatterns(ecl);
    m.drawCodewords(all);
    var best = 0, minPenalty = Infinity;
    for (var mask = 0; mask < 8; mask++) {
      m.applyMask(mask);
      m.drawFormat(ecl, mask);
      var p = m.penalty();
      if (p < minPenalty) { best = mask; minPenalty = p; }
      m.applyMask(mask); // undo (XOR)
    }
    m.applyMask(best);
    m.drawFormat(ecl, best);
    return { size: m.size, modules: m.mod, version: ver, mask: best, ecl: ecl };
  }

  function toSvg(text, opts) {
    opts = opts || {};
    var qr = encode(text, opts.ecl || 'M');
    var border = opts.border == null ? 4 : opts.border;
    var dim = qr.size + border * 2;
    var parts = [];
    for (var y = 0; y < qr.size; y++) for (var x = 0; x < qr.size; x++) {
      if (qr.modules[y][x]) parts.push('M' + (x + border) + ',' + (y + border) + 'h1v1h-1z');
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + dim + ' ' + dim +
      '" shape-rendering="crispEdges" role="img" aria-label="QR code"><rect width="100%" height="100%" fill="' +
      (opts.light || '#FFFFFF') + '"/><path d="' + parts.join('') + '" fill="' + (opts.dark || '#000000') + '"/></svg>';
  }

  return {
    encode: encode,
    toSvg: toSvg,
    // exposed for unit tests
    _rsDivisor: rsDivisor,
    _rsRemainder: rsRemainder,
    _formatBits: formatBits,
    _versionBits: versionBits,
    _numRawDataModules: numRawDataModules,
    _numDataCodewords: numDataCodewords,
    _alignmentPositions: alignmentPositions
  };
});
