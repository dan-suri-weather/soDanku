// Sudoku engine: solution generation, uniqueness check, and a human-style
// grader used to place each puzzle into one of five difficulty levels.
//
// Levels (from sudokugames.org's difficulty guide):
//   1 Easy     40-48 clues, singles only
//   2 Medium   28-35 clues, needs locked candidates / naked pairs
//   3 Hard     24-28 clues, needs hidden pairs / naked & hidden triples
//   4 Expert   22-26 clues, needs X-Wing / Swordfish / XY-Wing
//   5 Extreme  fewest clues, needs techniques beyond Expert (chains etc.)
// Every puzzle produced has exactly one solution.

var SudokuEngine = (function () {
  var ROW = [], COL = [], BOX = [], UNITS = [], PEERS = [];
  (function init() {
    var i, j;
    for (i = 0; i < 81; i++) {
      ROW[i] = (i / 9) | 0;
      COL[i] = i % 9;
      BOX[i] = ((ROW[i] / 3) | 0) * 3 + ((COL[i] / 3) | 0);
    }
    for (j = 0; j < 27; j++) UNITS.push([]);
    for (i = 0; i < 81; i++) {
      UNITS[ROW[i]].push(i);
      UNITS[9 + COL[i]].push(i);
      UNITS[18 + BOX[i]].push(i);
    }
    for (i = 0; i < 81; i++) {
      var p = [];
      for (j = 0; j < 81; j++) {
        if (j !== i && (ROW[i] === ROW[j] || COL[i] === COL[j] || BOX[i] === BOX[j])) p.push(j);
      }
      PEERS.push(p);
    }
  })();

  var ALL = 0x3fe; // bits 1..9

  function popcount(m) {
    var c = 0;
    while (m) { m &= m - 1; c++; }
    return c;
  }
  function bitToDigit(b) {
    var d = 0;
    while (b > 1) { b >>= 1; d++; }
    return d;
  }
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = (Math.random() * (i + 1)) | 0;
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  // Backtracking solver. Returns number of solutions found (stops at limit).
  // If `out` is given, the first solution is copied into it.
  // If `random` is true, candidates are tried in random order.
  function solve(grid, limit, out, random) {
    var cells = grid.slice();
    var rows = new Int32Array(9), cols = new Int32Array(9), boxes = new Int32Array(9);
    for (var i = 0; i < 81; i++) {
      var v = cells[i];
      if (v) {
        var b = 1 << v;
        if ((rows[ROW[i]] | cols[COL[i]] | boxes[BOX[i]]) & b) return 0;
        rows[ROW[i]] |= b; cols[COL[i]] |= b; boxes[BOX[i]] |= b;
      }
    }
    var count = 0;
    function rec() {
      var best = -1, bestMask = 0, bestCnt = 10;
      for (var i = 0; i < 81; i++) {
        if (cells[i] === 0) {
          var m = ALL & ~(rows[ROW[i]] | cols[COL[i]] | boxes[BOX[i]]);
          var c = popcount(m);
          if (c === 0) return;
          if (c < bestCnt) { best = i; bestMask = m; bestCnt = c; if (c === 1) break; }
        }
      }
      if (best === -1) {
        if (count === 0 && out) for (var k = 0; k < 81; k++) out[k] = cells[k];
        count++;
        return;
      }
      var bits = [];
      while (bestMask) { var bit = bestMask & -bestMask; bestMask ^= bit; bits.push(bit); }
      if (random) shuffle(bits);
      var r = ROW[best], c2 = COL[best], bx = BOX[best];
      for (var n = 0; n < bits.length; n++) {
        var bt = bits[n];
        cells[best] = bitToDigit(bt);
        rows[r] |= bt; cols[c2] |= bt; boxes[bx] |= bt;
        rec();
        rows[r] &= ~bt; cols[c2] &= ~bt; boxes[bx] &= ~bt;
        cells[best] = 0;
        if (count >= limit) return;
      }
    }
    rec();
    return count;
  }

  function randomSolution() {
    var out = new Array(81);
    var empty = [];
    for (var i = 0; i < 81; i++) empty.push(0);
    solve(empty, 1, out, true);
    return out;
  }

  // ---------- Human-style grader ----------
  // Returns the level (1-5) of the hardest technique needed, or 5 if the
  // techniques below are not enough to finish the puzzle.

  // `check` (optional, for testing) is the known solution; every step is
  // verified against it.
  function grade(grid, check) {
    var g = grid.slice();
    var cand = new Array(81);
    var i, j, k;
    for (i = 0; i < 81; i++) {
      if (g[i]) { cand[i] = 0; continue; }
      var m = ALL;
      for (j = 0; j < 20; j++) { var pv = g[PEERS[i][j]]; if (pv) m &= ~(1 << pv); }
      cand[i] = m;
    }
    var remaining = 0;
    for (i = 0; i < 81; i++) if (!g[i]) remaining++;

    function place(i, d) {
      g[i] = d; cand[i] = 0; remaining--;
      var b = ~(1 << d);
      var p = PEERS[i];
      for (var j = 0; j < 20; j++) cand[p[j]] &= b;
    }
    function eliminate(cells, mask) {
      var changed = false;
      for (var n = 0; n < cells.length; n++) {
        var c = cells[n];
        if (cand[c] & mask) { cand[c] &= ~mask; changed = true; }
      }
      return changed;
    }

    function nakedSingle() {
      for (var i = 0; i < 81; i++) {
        if (!g[i] && popcount(cand[i]) === 1) { place(i, bitToDigit(cand[i])); return true; }
      }
      return false;
    }
    function hiddenSingle() {
      for (var u = 0; u < 27; u++) {
        var unit = UNITS[u];
        for (var d = 1; d <= 9; d++) {
          var b = 1 << d, pos = -1, cnt = 0;
          for (var n = 0; n < 9; n++) if (cand[unit[n]] & b) { pos = unit[n]; cnt++; }
          if (cnt === 1) { place(pos, d); return true; }
        }
      }
      return false;
    }
    function lockedCandidates() {
      var changed = false;
      // Pointing: digit in a box confined to one row/col.
      for (var bx = 0; bx < 9; bx++) {
        var unit = UNITS[18 + bx];
        for (var d = 1; d <= 9; d++) {
          var b = 1 << d, r = -1, c = -1, sameR = true, sameC = true, cnt = 0;
          for (var n = 0; n < 9; n++) {
            var x = unit[n];
            if (cand[x] & b) {
              cnt++;
              if (r === -1) { r = ROW[x]; c = COL[x]; }
              else { if (ROW[x] !== r) sameR = false; if (COL[x] !== c) sameC = false; }
            }
          }
          if (cnt < 2) continue;
          var targets = [];
          if (sameR) { UNITS[r].forEach(function (y) { if (BOX[y] !== bx) targets.push(y); }); }
          else if (sameC) { UNITS[9 + c].forEach(function (y) { if (BOX[y] !== bx) targets.push(y); }); }
          if (targets.length && eliminate(targets, b)) changed = true;
        }
      }
      if (changed) return true;
      // Claiming: digit in a row/col confined to one box.
      for (var u = 0; u < 18; u++) {
        var line = UNITS[u];
        for (var d2 = 1; d2 <= 9; d2++) {
          var b2 = 1 << d2, box = -1, same = true, cnt2 = 0;
          for (var n2 = 0; n2 < 9; n2++) {
            var x2 = line[n2];
            if (cand[x2] & b2) { cnt2++; if (box === -1) box = BOX[x2]; else if (BOX[x2] !== box) same = false; }
          }
          if (cnt2 < 2 || !same) continue;
          var t2 = UNITS[18 + box].filter(function (y) { return line.indexOf(y) === -1; });
          if (eliminate(t2, b2)) changed = true;
        }
      }
      return changed;
    }
    function combos(arr, k, fn) {
      var idx = [];
      function rec(start, depth) {
        if (depth === k) return fn(idx.map(function (q) { return arr[q]; }));
        for (var q = start; q < arr.length; q++) {
          idx[depth] = q;
          if (rec(q + 1, depth + 1)) return true;
        }
        return false;
      }
      return rec(0, 0);
    }
    function nakedSubset(k) {
      for (var u = 0; u < 27; u++) {
        var unit = UNITS[u];
        var empt = unit.filter(function (x) { return !g[x] && popcount(cand[x]) <= k; });
        if (empt.length < k) continue;
        var hit = combos(empt, k, function (cells) {
          var union = 0;
          for (var n = 0; n < k; n++) union |= cand[cells[n]];
          if (popcount(union) !== k) return false;
          var others = unit.filter(function (x) { return !g[x] && cells.indexOf(x) === -1; });
          return eliminate(others, union);
        });
        if (hit) return true;
      }
      return false;
    }
    function hiddenSubset(k) {
      for (var u = 0; u < 27; u++) {
        var unit = UNITS[u];
        var digits = [];
        for (var d = 1; d <= 9; d++) {
          var b = 1 << d, cnt = 0;
          for (var n = 0; n < 9; n++) if (cand[unit[n]] & b) cnt++;
          if (cnt >= 1 && cnt <= k) digits.push(d);
        }
        if (digits.length < k) continue;
        var hit = combos(digits, k, function (ds) {
          var mask = 0;
          for (var n = 0; n < k; n++) mask |= 1 << ds[n];
          var cells = unit.filter(function (x) { return cand[x] & mask; });
          if (cells.length !== k) return false;
          var changed = false;
          for (var q = 0; q < k; q++) {
            var c = cells[q];
            if (cand[c] & ~mask) { cand[c] &= mask; changed = true; }
          }
          return changed;
        });
        if (hit) return true;
      }
      return false;
    }
    function fish(n) {
      for (var d = 1; d <= 9; d++) {
        var b = 1 << d;
        for (var orient = 0; orient < 2; orient++) {
          // orient 0: base = rows, cover = cols. orient 1: transposed.
          var lines = [];
          for (var L = 0; L < 9; L++) {
            var unit = UNITS[orient === 0 ? L : 9 + L];
            var m = 0;
            for (var q = 0; q < 9; q++) if (cand[unit[q]] & b) m |= 1 << q;
            var pc = popcount(m);
            if (pc >= 2 && pc <= n) lines.push({ line: L, mask: m });
          }
          if (lines.length < n) continue;
          var hit = combos(lines, n, function (sel) {
            var union = 0, base = [];
            for (var s = 0; s < n; s++) { union |= sel[s].mask; base.push(sel[s].line); }
            if (popcount(union) !== n) return false;
            var targets = [];
            for (var pos = 0; pos < 9; pos++) {
              if (!(union & (1 << pos))) continue;
              var cover = UNITS[orient === 0 ? 9 + pos : pos];
              for (var z = 0; z < 9; z++) if (base.indexOf(z) === -1) targets.push(cover[z]);
            }
            return eliminate(targets, b);
          });
          if (hit) return true;
        }
      }
      return false;
    }
    function xyWing() {
      for (var p = 0; p < 81; p++) {
        if (popcount(cand[p]) !== 2) continue;
        var pm = cand[p];
        var wings = PEERS[p].filter(function (x) {
          var m = cand[x];
          return popcount(m) === 2 && popcount(m & pm) === 1;
        });
        for (var a = 0; a < wings.length; a++) {
          for (var c = a + 1; c < wings.length; c++) {
            var w1 = wings[a], w2 = wings[c];
            var m1 = cand[w1], m2 = cand[w2];
            if ((m1 & pm) === (m2 & pm)) continue;
            var z = m1 & m2 & ~pm;
            if (popcount(z) !== 1) continue;
            if (((m1 | m2) & pm) !== pm) continue;
            var targets = PEERS[w1].filter(function (x) { return x !== w2 && x !== p && PEERS[w2].indexOf(x) !== -1; });
            if (eliminate(targets, z)) return true;
          }
        }
      }
      return false;
    }

    var steps = [
      [nakedSingle, 1], [hiddenSingle, 1],
      [lockedCandidates, 2], [function () { return nakedSubset(2); }, 2],
      [function () { return hiddenSubset(2); }, 3], [function () { return nakedSubset(3); }, 3],
      [function () { return hiddenSubset(3); }, 3],
      [function () { return fish(2); }, 4], [function () { return fish(3); }, 4], [xyWing, 4],
      [function () { return nakedSubset(4); }, 4], [function () { return hiddenSubset(4); }, 4]
    ];
    var level = 1;
    while (remaining > 0) {
      var progressed = false;
      for (k = 0; k < steps.length; k++) {
        if (steps[k][0]()) {
          if (steps[k][1] > level) level = steps[k][1];
          progressed = true;
          break;
        }
      }
      if (!progressed) break;
      if (check) {
        for (i = 0; i < 81; i++) {
          if (g[i] ? g[i] !== check[i] : !(cand[i] & (1 << check[i]))) throw new Error('grader eliminated the solution');
        }
      }
    }
    return remaining > 0 ? 5 : level;
  }

  var LEVELS = [
    null,
    { name: 'Easy', min: 40, max: 48 },
    { name: 'Medium', min: 28, max: 35 },
    { name: 'Hard', min: 24, max: 28 },
    { name: 'Expert', min: 22, max: 26 },
    { name: 'Extreme', min: 17, max: 23 }
  ];

  function clueCount(p) {
    var n = 0;
    for (var i = 0; i < 81; i++) if (p[i]) n++;
    return n;
  }

  // One attempt: dig holes from a random solution while the puzzle stays
  // unique and no harder than the target level.
  function attempt(level) {
    var cfg = LEVELS[level];
    var sol = randomSolution();
    var puz = sol.slice();
    var order = shuffle(Array.apply(null, Array(81)).map(function (_, i) { return i; }));
    var clues = 81;
    for (var n = 0; n < 81; n++) {
      if (clues <= cfg.min) break;
      var i = order[n], v = puz[i];
      puz[i] = 0;
      if (solve(puz, 2) !== 1) { puz[i] = v; continue; }
      if (level < 5 && grade(puz) > level) { puz[i] = v; continue; }
      clues--;
    }
    return { puzzle: puz, solution: sol, grade: grade(puz), clues: clues };
  }

  function generate(level, timeLimitMs) {
    var cfg = LEVELS[level];
    var deadline = Date.now() + (timeLimitMs || 25000);
    var best = null;
    do {
      var a = attempt(level);
      if (a.grade === level && a.clues <= cfg.max) return a;
      // Fallback: keep the attempt closest to the target.
      if (!best || Math.abs(a.grade - level) < Math.abs(best.grade - level) ||
          (a.grade === best.grade && a.clues < best.clues)) best = a;
    } while (Date.now() < deadline);
    return best;
  }

  return { generate: generate, solve: solve, grade: grade, clueCount: clueCount, LEVELS: LEVELS };
})();

if (typeof self !== 'undefined' && typeof window === 'undefined') {
  // Running as a Web Worker.
  self.onmessage = function (e) {
    var r = SudokuEngine.generate(e.data.level, e.data.timeLimit);
    self.postMessage({ id: e.data.id, level: e.data.level, result: r });
  };
}
