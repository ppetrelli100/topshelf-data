/* hubd1.js -- "D1 commits" tab on tpe.html: which TPE metrics separate uncommitted players from D1 tiers 4..1.
   Data: hub/hub_d1.json (built by tools/build_hub_d1.py). Left: metric list (by position) with a mini heat strip
   (standardized group means, uncommitted -> Tier 1). Right: ladder chart of the chosen metric by outcome group.
   Needs hubteam.css (ht-seg / hd-dd styles) and hubd1.css. HubD1.init(el, {base}) is the TPE sub-tab; HubD1Hudl.init(el, {base}) is the D1-hudl sub-tab (hub_d1_hudl*.json, built by tools/build_hub_d1_hudl.py). */
(function(){
  'use strict';
  // One independent copy per data source, so the two sub-tabs share this code but never any state or data.
  function makeHubD1(SRC, MERGED){
  var D = null, S = { src: SRC, base: '', pos: 'F', grads: { 2024: 1, 2025: 1, 2026: 1 }, levels: { 0: 1, 1: 1, 2: 1, 3: 1 }, lens: 1, minGp: 5, sort: 'cat', ours: true, dots: false, sel: { F: null, D: null, G: null }, el: null, res: null };
  // MERGED (the "D1 commits (merged)" sub-tab): each stat is labelled by how well it separates D1 from non-D1 under the current filters,
  // not-predictive stats are hidden unless asked for, and the Hudl combined score is left out (the D1 outlook is where a player is rated).
  var STRONG = 0.70, WEAK = 0.60, MIN_D1 = 20, TIER_TXT = { strong: 'Strong', weak: 'Weak', none: 'Not predictive', few: 'Too few' };
  function tierOf(o){
    var n1 = 0, i; for(i = 0; i < o.gr.length; i++) if(o.gr[i] >= 1) n1++;
    if(n1 < MIN_D1 || o.gr.length - n1 < MIN_D1 || isNaN(o.aucD1)) return 'few';
    return o.aucD1 >= STRONG ? 'strong' : o.aucD1 >= WEAK ? 'weak' : 'none';
  }
  function shown(o, M){ return o.ok && (!oursOn(M) || M[o.k].ours) && (!MERGED || S.showNP || tierOf(o) !== 'none'); }
  var TI = /team-influenced/i;
  if(SRC === 'hudl') S.grads[2027] = 1;   // the full box-score columns come from 2024–25 and 2026–27 games, so 2027s carry most of them
  var GLS = ['Non-D1', 'Tier 4', 'Tier 3', 'Tier 2', 'Tier 1'];
  var GL = ['Non-D1 / uncommitted', 'D1 Tier 4', 'D1 Tier 3', 'D1 Tier 2', 'D1 Tier 1'];
  var GCOL = ['#9aa3ad', '#9bbcf5', '#5b8def', '#2f5fd0', '#133a99'], NG = 5;
  var GRADS = [2024, 2025, 2026, 2027, 2028], LEVELS = ['14U / U15', '16U / U18', '19U / U22', 'Other'], HDR = 7;
  var LENS_TXT = ['raw values', 'SD vs the average player at the same level and season', 'SD vs the player\u2019s own teammates (same team, season, position)'];

  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"]/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function ranks(a){
    var n = a.length, idx = new Array(n), r = new Array(n), i, j, k;
    for(i = 0; i < n; i++) idx[i] = i;
    idx.sort(function(p, q){ return a[p] - a[q]; });
    i = 0;
    while(i < n){ j = i; while(j + 1 < n && a[idx[j + 1]] === a[idx[i]]) j++; var rk = (i + j) / 2 + 1; for(k = i; k <= j; k++) r[idx[k]] = rk; i = j + 1; }
    return r;
  }
  function pearson(a, b){
    var n = a.length, sa = 0, sb = 0, i;
    for(i = 0; i < n; i++){ sa += a[i]; sb += b[i]; }
    var ma = sa / n, mb = sb / n, sxy = 0, sxx = 0, syy = 0;
    for(i = 0; i < n; i++){ var x = a[i] - ma, y = b[i] - mb; sxy += x * y; sxx += x * x; syy += y * y; }
    return (sxx && syy) ? sxy / Math.sqrt(sxx * syy) : NaN;
  }
  function quant(s, p){ if(!s.length) return NaN; var h = (s.length - 1) * p, lo = Math.floor(h), hi = Math.ceil(h); return s[lo] + (s[hi] - s[lo]) * (h - lo); }
  function auc(x, isPos){
    var n1 = 0, i; for(i = 0; i < isPos.length; i++) if(isPos[i]) n1++;
    var n0 = isPos.length - n1; if(n1 < 5 || n0 < 5) return NaN;
    var r = ranks(x), s = 0; for(i = 0; i < isPos.length; i++) if(isPos[i]) s += r[i];
    return (s - n1 * (n1 + 1) / 2) / (n1 * n0);
  }
  function numSort(a, b){ return a - b; }

  // 'Key metrics only' only applies to positions that have key metrics (goalies have none)
  function oursOn(M){ return S.ours && M.some(function(m){ return m.ours; }); }
  function activeRows(){
    return D.rows[S.pos].filter(function(r){ return S.grads[r[2]] && S.levels[r[4]] && r[6] >= S.minGp; });
  }
  // statistics for every metric of the current position under the current filters and lens
  function compute(){
    var rows = activeRows(), M = D.metrics[S.pos], K = M.length, off = HDR + S.lens * K, res = { rows: rows, n: [0, 0, 0, 0, 0], met: [] }, i, k, g;
    rows.forEach(function(r){ res.n[r[3]]++; });
    for(k = 0; k < K; k++){
      var v = [], gr = [], ri = [];
      for(i = 0; i < rows.length; i++){ var x = rows[i][off + k]; if(x != null){ v.push(x); gr.push(rows[i][3]); ri.push(i); } }
      var o = { k: k, ok: v.length >= (M[k].cat === 'Limited data' ? 10 : 30), n: v.length, grp: [], rho: NaN, sep: NaN, aucD1: NaN, aucTop: NaN, steps: 0, v: v, gr: gr, ri: ri, off: off };
      if(!o.ok){ res.met.push(o); continue; }
      var dir = M[k].dir, by = [[], [], [], [], []], sum = 0, ss = 0;
      for(i = 0; i < v.length; i++){ by[gr[i]].push(v[i]); sum += v[i]; ss += v[i] * v[i]; }
      var mean = sum / v.length, sd = Math.sqrt(Math.max(0, ss / v.length - mean * mean));
      for(g = 0; g < NG; g++){
        var s = by[g].slice().sort(numSort), m = 0; s.forEach(function(q){ m += q; });
        o.grp.push({ n: s.length, mean: s.length ? m / s.length : NaN, q10: quant(s, .1), q25: quant(s, .25), q50: quant(s, .5), q75: quant(s, .75), q90: quant(s, .9), z: (s.length && sd) ? (m / s.length - mean) / sd : NaN });
      }
      o.rho = pearson(ranks(v), ranks(gr)); o.sep = o.rho * dir;
      var a1 = auc(v, gr.map(function(q){ return q >= 1; })); o.aucD1 = dir > 0 ? a1 : 1 - a1;
      var vd = [], pd = []; for(i = 0; i < v.length; i++) if(gr[i] >= 1){ vd.push(v[i]); pd.push(gr[i] >= 3); }
      var a2 = auc(vd, pd); o.aucTop = dir > 0 ? a2 : 1 - a2;
      for(g = 0; g < NG - 1; g++){ var A = o.grp[g], B = o.grp[g + 1]; if(A.n >= 3 && B.n >= 3 && (B.mean - A.mean) * Math.sign(o.rho || 1) > 0) o.steps++; }
      res.met.push(o);
    }
    return res;
  }
  function clock(sec){ sec = Math.round(sec); var m = Math.floor(sec / 60), s = sec % 60; return m + ':' + (s < 10 ? '0' : '') + s; }
  // percentiles are shown as whole numbers from 1 to 99 (a rank can't reach 0 or 100)
  function pdisp(p){ return Math.min(99, Math.max(1, Math.round(p))); }
  function fmtVal(label, v){
    if(v == null || isNaN(v)) return '\u2013';
    if(S.lens > 0) return (v >= 0 ? '+' : '\u2212') + Math.abs(v).toFixed(2);
    if(label === 'Possession time per game (s)') return clock(v);
    if(label === 'Save %') return v.toFixed(1) + '%';
    if(/%/.test(label)) return Math.round(v) + '%';
    var a = Math.abs(v); return a >= 100 ? v.toFixed(0) : a >= 10 ? v.toFixed(1) : v.toFixed(2);
  }
  function heatColor(z){
    if(z == null || isNaN(z)) return '#f1f3f5';
    var a = Math.min(1, Math.abs(z) / 1.1), c = z >= 0 ? '47,138,92' : '193,80,63';
    return 'rgba(' + c + ',' + (0.12 + 0.88 * a).toFixed(2) + ')';
  }
  function sgn(x, d){ return (x >= 0 ? '+' : '\u2212') + Math.abs(x).toFixed(d == null ? 2 : d); }

  // ---------- rendering ----------
  function firstActive(){ for(var a = 0; a < OV.n; a++) if(OV.state === 'ready' && OV.slots[a].row != null && POSL[OV.ps.players[ovRows()[OV.slots[a].row][0]][2]] === S.pos) return a; return null; }
  // the player's highest-percentile strong stat; team-influenced ones only if nothing else is available
  function bestFor(a, res, M){
    if(a == null || !res) return null;
    var best = null, bp = -1, bt = true;
    res.met.forEach(function(o){
      if(!shown(o, M) || tierOf(o) !== 'strong') return;
      var v = ovPlayerVal(a, M[o.k].label); if(v == null) return;
      var less = 0, eq = 0, i; for(i = 0; i < o.v.length; i++){ if(o.v[i] < v) less++; else if(o.v[i] === v) eq++; }
      var p = 100 * (less + eq / 2) / o.v.length; if(M[o.k].dir < 0) p = 100 - p;
      var t = TI.test(M[o.k].cat);
      if(best == null || (bt && !t) || (bt === t && p > bp)){ best = o.k; bp = p; bt = t; }
    });
    return best;
  }
  function pickDefault(res){
    var M = D.metrics[S.pos], cur = S.sel[S.pos];
    if(MERGED && !S.manual){ var b0 = bestFor(firstActive(), res, M); if(b0 != null){ S.sel[S.pos] = b0; return; } }
    if(cur != null && res.met[cur] && shown(res.met[cur], M)) return;
    var want = { F: 'Shot attempts /20' }[S.pos];
    if(want){ for(var wi = 0; wi < M.length; wi++){ if(M[wi].label === want && shown(res.met[wi], M)){ S.sel[S.pos] = wi; return; } } }
    var best = null;
    res.met.forEach(function(o){ if(shown(o, M) && (best == null || (M[o.k].ours ? 1 : 0) > (M[best.k].ours ? 1 : 0) || ((M[o.k].ours ? 1 : 0) === (M[best.k].ours ? 1 : 0) && Math.abs(o.rho) > Math.abs(best.rho)))) best = o; });
    S.sel[S.pos] = best ? best.k : null;
  }
  function rowHtml(o, M){
    var m = M[o.k];
    if(MERGED){
      var t = tierOf(o), tip = t === 'few' ? 'Fewer than ' + MIN_D1 + ' D1 or non-D1 players with this stat' : 'A D1 player ranks above a non-D1 player ' + Math.round(100 * o.aucD1) + '% of the time (50% is a coin flip)';
      return '<div class="d1x-m' + (S.sel[S.pos] === o.k ? ' sel' : '') + '" data-k="' + o.k + '"><span class="d1x-star">' + (m.ours ? '\u2605' : '') + '</span><span class="d1x-mn">' + esc(m.label) + '</span><span class="d1x-sep ' + (t === 'strong' ? 'hi' : t === 'weak' ? 'mid' : '') + '" title="' + esc(tip) + '">' + TIER_TXT[t] + '</span></div>';
    }
    return '<div class="d1x-m' + (S.sel[S.pos] === o.k ? ' sel' : '') + '" data-k="' + o.k + '"><span class="d1x-star" title="' + (m.ours ? 'In our recommended set' : '') + '">' + (m.ours ? '\u2605' : '') + '</span><span class="d1x-mn">' + esc(m.label) + '</span><span class="d1x-sep ' + (o.sep >= 0.3 ? 'hi' : o.sep >= 0.15 ? 'mid' : o.sep <= -0.15 ? 'neg' : '') + '">' + sgn(o.sep) + '</span></div>';
  }
  function listHtml(res){
    var M = D.metrics[S.pos], items = res.met.filter(function(o){ return shown(o, M); }), h = '';
    var head = '<div class="d1x-lh"><span></span><span>Metric</span><span>' + (MERGED ? '<i class="d1x-tip" title="' + esc('How often a D1 player outranks a non-D1 player\nStrong: 70%+\nWeak: 60\u201369%\nNot predictive: under 60%\nTeam strength inflates it.' + (SRC === 'hudl' && S.pos === 'D' ? '\nHudl D is weak for now.' : '')) + '">Predictive?</i>' : 'Separation') + '</span></div>';
    if(!items.length) return head + '<div class="ht-note">' + (MERGED && !S.showNP ? 'No predictive stats for these filters. Tick \u201cShow not-predictive stats\u201d to see them all.' : 'No metrics with enough data for these filters.') + '</div>';
    var cats = [], by = {};
    items.forEach(function(o){ var c = M[o.k].cat; if(!by[c]){ by[c] = []; cats.push(c); } by[c].push(o); });
    var order = (D.meta && D.meta.catOrder && D.meta.catOrder[S.pos]) || [], at = function(c){ var i = order.indexOf(c); return i < 0 ? order.length : i; };
    var rank = function(c){ return at(c) + (MERGED && TI.test(c) ? 1000 : 0); };
    cats.sort(function(a, b){ return rank(a) - rank(b); });
    cats.forEach(function(c){
      by[c].sort(function(a, b){ return Math.abs(b.rho) - Math.abs(a.rho); });
      h += '<div class="d1x-cat">' + esc(c.replace(/\s*\(team-influenced\)/i, '')) + (/\(team-influenced\)/i.test(c) ? ' <span class="d1x-ti">(Mostly reflects team)</span>' : '') + '</div>' + by[c].map(function(o){ return rowHtml(o, M); }).join('');
    });
    return head + h;
  }
  // tooltip text for the D1 tier rows: which schools are in that tier
  function tierTip(g){
    var ts = D.meta && D.meta.tierSchools, list = ts && ts['T' + (5 - g)];
    return (g >= 1 && list && list.length) ? '<title>' + esc(GL[g] + ' (' + list.length + ' schools):\n' + list.slice().sort(function(x, y){ return String(x).localeCompare(String(y)); }).join('\n')) + '</title>' : '';
  }
  function niceStep(raw){ var p = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10)), f = raw / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; }
  function chartSvg(res, o, m){
    var mks = ovCompute(m.label).mks, mk = mks.length, NARROW = window.innerWidth <= 700, W = NARROW ? 360 : 720, L = NARROW ? 78 : 152, R = NARROW ? 46 : 74, T = mk ? 38 + 16 * (mk - 1) : 14, RH = NARROW ? 44 : 48, B = 34, H = T + RH * NG + B, i, g, all = o.v.slice().sort(numSort);
    var lo = quant(all, .02), hi = quant(all, .98); if(!(hi > lo)){ lo -= 1; hi += 1; }
    var pad = (hi - lo) * .06; lo -= pad; hi += pad;
    mks.forEach(function(q){ lo = Math.min(lo, q.v - pad); hi = Math.max(hi, q.v + pad); });
    var PCTM = S.d1Scale === 'pct';
    function pb(v){
      var n = all.length, a = 0, b = n, c, less, eqc, p;
      while(a < b){ c = (a + b) >> 1; if(all[c] < v) a = c + 1; else b = c; } less = a; b = n;
      while(a < b){ c = (a + b) >> 1; if(all[c] <= v) a = c + 1; else b = c; } eqc = a - less;
      p = 100 * (less + eqc / 2) / n; return m.dir > 0 ? p : 100 - p;
    }
    function X(v){
      if(PCTM) return L + Math.max(0, Math.min(100, pb(v))) / 100 * (W - L - R);
      var f = (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo); if(m.dir < 0) f = 1 - f; return L + f * (W - L - R);
    }
    var step = niceStep((hi - lo) / 5), s = '<svg class="d1x-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(m.label) + ' by outcome group">';
    var tickVals = [];
    if(PCTM) tickVals = [25, 50, 75]; else for(var t0 = Math.ceil(lo / step) * step; t0 <= hi + 1e-9; t0 += step) tickVals.push(t0);
    for(var ti = 0; ti < tickVals.length; ti++){
      var t = tickVals[ti], tx = PCTM ? L + t / 100 * (W - L - R) : X(t), lab = PCTM ? String(t) : S.lens > 0 ? sgn(t, step < 1 ? 1 : 0) : fmtVal(m.label, t);
      s += '<line class="d1x-grid' + (((PCTM && t === 50) || (!PCTM && S.lens > 0 && Math.abs(t) < 1e-9)) ? ' zero' : '') + '" x1="' + tx.toFixed(1) + '" x2="' + tx.toFixed(1) + '" y1="' + T + '" y2="' + (T + RH * NG) + '"/><text class="d1x-tick" x="' + tx.toFixed(1) + '" y="' + (T + RH * NG + 16) + '" text-anchor="middle">' + lab + '</text>';
    }
    for(g = 0; g < NG; g++){
      var G = o.grp[g], cy = T + RH * (NG - 1 - g) + RH / 2;
      var tip = tierTip(g);
      s += '<text class="d1x-gl' + (tip ? ' tip' : '') + '" x="' + (L - 10) + '" y="' + (cy - 2) + '" text-anchor="end">' + tip + (NARROW ? GLS[g] : GL[g]) + '</text><text class="d1x-gn' + (tip ? ' tip' : '') + '" x="' + (L - 10) + '" y="' + (cy + 12) + '" text-anchor="end">' + tip + 'n=' + res.n[g] + '</text>';
      if(g === 0) s += '<line class="d1x-sepline" x1="8" x2="' + (W - 8) + '" y1="' + (T + RH * 4) + '" y2="' + (T + RH * 4) + '"/>';
      if(S.dots){
        var pts = [], k; for(k = 0; k < o.v.length; k++) if(o.gr[k] === g) pts.push(k);
        var stride = Math.max(1, Math.ceil(pts.length / 260));
        for(k = 0; k < pts.length; k += stride){
          var q = pts[k], r = res.rows[o.ri[q]], jy = (((q * 37) % 100) / 100 - .5) * (RH - 16);
          s += '<a href="playerview.html?pk=' + encodeURIComponent(r[1]) + '" target="_blank"><circle class="d1x-dot" cx="' + X(o.v[q]).toFixed(1) + '" cy="' + (cy + jy).toFixed(1) + '" r="2.1" fill="' + GCOL[g] + '"><title>' + esc(r[0] + ' \u00b7 ' + r[2] + ' \u00b7 ' + fmtVal(m.label, o.v[q])) + '</title></circle></a>';
        }
      }
      if(G.n >= 3){
        s += '<line class="d1x-wh" x1="' + X(G.q10).toFixed(1) + '" x2="' + X(G.q90).toFixed(1) + '" y1="' + cy + '" y2="' + cy + '" stroke="' + GCOL[g] + '"/>' +
             '<rect class="d1x-box" x="' + Math.min(X(G.q25), X(G.q75)).toFixed(1) + '" y="' + (cy - 10) + '" width="' + Math.max(2, Math.abs(X(G.q75) - X(G.q25))).toFixed(1) + '" height="20" rx="3" fill="' + GCOL[g] + '"/>' +
             '<line class="d1x-med" x1="' + X(G.q50).toFixed(1) + '" x2="' + X(G.q50).toFixed(1) + '" y1="' + (cy - 12) + '" y2="' + (cy + 12) + '"/>' +
             '<text class="d1x-mv" x="' + (W - R + 10) + '" y="' + (cy + 4) + '">' + (PCTM ? pdisp(pb(G.q50)) : fmtVal(m.label, G.q50)) + '</text>';
      } else s += '<text class="d1x-mv" x="' + (W - R + 10) + '" y="' + (cy + 4) + '">n&lt;3</text>';
    }
    mks.forEach(function(q, qi){ q.pv = PCTM ? pb(q.v) : null; s += markerSvg(q, m, X, T, RH, W, R, L, qi); });
    return s + '<text class="d1x-ax" x="' + (W - R + 10) + '" y="' + (T - 3) + '">' + (NARROW ? 'med.' : 'median') + '</text></svg>';
  }
  function chip(label, val, tip){ return '<div class="d1x-chip" title="' + esc(tip) + '"><span>' + label + '</span><b>' + val + '</b></div>'; }
  function detailHtml(res){
    var k = S.sel[S.pos], M = D.metrics[S.pos];
    if(k == null || !res.met[k] || !shown(res.met[k], M)) return '<div class="ht-note">' + (MERGED ? 'Pick a stat from the list to see its chart.' : 'Pick a metric on the left.') + '</div>';
    var o = res.met[k], m = M[k], dirTxt = m.dir > 0 ? 'higher is better' : 'lower is better';
    var h = '<div class="d1x-dh"><h3>' + esc(m.label) + '</h3><span class="d1x-dc">Box = middle 50%, whisker = 10th\u201390th percentile' + (S.d1Scale !== 'pct' && m.dir < 0 ? '. Scale flipped: lower is better, so better is to the right.' : '') + '</span></div>';
    h += '<div class="d1x-chartwrap">' + chartSvg(res, o, m) + '</div>';
    if(S.lens === 0) h += '<div class="d1x-note">Raw values mix leagues and age levels. \u201cAdjusted\u201d compares each player with others at the same level and season.</div>';
    return h;
  }
  function chipsN(res){
    return res.n.map(function(n, g){ return '<span class="d1x-n"><i style="background:' + GCOL[g] + '"></i>' + GL[g] + ' <b>' + n + '</b></span>'; }).join('');
  }
  function warnText(){
    var w = [];
    if(!MERGED && (S.grads[2027] || S.grads[2028])) w.push('Classes of 2027 and 2028 are still committing, so \u201cNon-D1 / uncommitted\u201d includes future commits and will understate separation.');
    if(S.pos === 'G') w.push('Goalie samples are small (Tier 1 has single digits), so treat these as directional.');
    return w.join(' ');
  }
  function syncScale(){
    if(!S.el) return;
    var bs = S.el.querySelectorAll('#d1Scale button');
    bs.forEach(function(b){ b.classList.toggle('on', b.dataset.sc === S.d1Scale); if(b.dataset.sc === 'val') b.textContent = S.lens > 0 ? 'SD' : 'Raw'; });
  }
  function render(){
    if(!D) return;
    var el = S.el;
    if(S.pos === 'G' && S.lens === 2) S.lens = 1;   // too few goalies per team for a teammate comparison
    el.querySelector('#d1Lens').value = String(S.lens); el.querySelector('#d1Lens').querySelector('option[value="2"]').disabled = (S.pos === 'G');
    var res = S.res = compute(); pickDefault(res); syncScale();
    el.querySelector('#d1Warn').textContent = warnText();
    if(MERGED) el.querySelector('#d1NP').checked = !!S.showNP;
    el.querySelector('#d1List').innerHTML = listHtml(res);
    el.querySelector('#d1Detail').innerHTML = detailHtml(res);
    renderOv();
    el.querySelectorAll('#d1Pos button').forEach(function(b){ b.classList.toggle('on', b.dataset.p === S.pos); });
    el.querySelector('#d1Pos button[data-p="G"]').disabled = (S.src === 'hudl');
    el.querySelector('#d1Ours').checked = S.ours; el.querySelector('#d1Ours').disabled = !D.metrics[S.pos].some(function(m){ return m.ours; }); el.querySelector('#d1Dots').checked = S.dots;
    renderDd('grad'); renderDd('lvl');
  }
  function renderDd(kind){
    var set = kind === 'grad' ? S.grads : S.levels, items = kind === 'grad' ? GRADS.map(function(g){ return { v: g, label: 'Class of ' + g + (g >= 2027 ? ' (still committing)' : '') }; }) : LEVELS.map(function(l, i){ return { v: i, label: l }; });
    var wrap = S.el.querySelector(kind === 'grad' ? '#d1GradDd' : '#d1LvlDd'), n = items.filter(function(it){ return set[it.v]; }).length, all = n === items.length;
    var sel = items.filter(function(it){ return set[it.v]; });
    wrap.querySelector('.hd-ddb').textContent = all ? (kind === 'grad' ? 'All classes' : 'All levels') : n === 0 ? 'None' : n === 1 ? sel[0].label.replace(' (still committing)', '') : (kind === 'grad' ? sel.map(function(x){ return x.v; }).join(', ') : n + ' levels');
    wrap.querySelector('.hd-ddp').innerHTML = '<label class="hd-all"><input type="checkbox" data-d1dd="' + kind + '" data-all="1"' + (all ? ' checked' : '') + '>Select all</label>' +
      items.map(function(it){ return '<label><input type="checkbox" data-d1dd="' + kind + '" value="' + it.v + '"' + (set[it.v] ? ' checked' : '') + '>' + esc(it.label) + '</label>'; }).join('');
  }

  function build(el){
    el.innerHTML =
      '<div class="ht-head ht-static"><h2>' + (MERGED ? 'D1 commits' : SRC === 'hudl' ? 'D1-hudl' : 'D1 commits') + ' <span class="ht-sub">' + (MERGED ? (SRC === 'hudl' ? 'Hudl stats' : 'TPE stats') + ' that separate D1 commits' : SRC === 'hudl' ? 'Hudl metrics that separate D1 commits' : 'metrics that separate D1 commits') + '</span></h2></div>' +
      '<div class="ht-body" style="display:block">' +
        '<div class="d1x-bar">' +
          '<div class="hd-field"><label>Position</label><span class="ht-seg" id="d1Pos"><button type="button" data-p="F">F</button><button type="button" data-p="D">D</button><button type="button" data-p="G">G</button></span></div>' +
          '<div class="hd-field"><label>Grad class</label><div class="hd-dd" id="d1GradDd"><button type="button" class="hd-ddb">\u2013</button><div class="hd-ddp"></div></div></div>' +
          '<div class="hd-field"><label>Level</label><div class="hd-dd" id="d1LvlDd"><button type="button" class="hd-ddb">\u2013</button><div class="hd-ddp"></div></div></div>' +
          '<div class="hd-field"><label>Compare</label><select id="d1Lens" class="d1x-sel"><option value="1">Adjusted for level &amp; season</option><option value="0">Raw values</option><option value="2">Relative to teammates</option></select></div>' +
          '<div class="hd-field"><label>Min games</label><select id="d1Gp" class="d1x-sel"><option value="5">5+</option><option value="10">10+</option><option value="15">15+</option><option value="20">20+</option></select></div>' +
        '</div>' +
        '<div class="hd-warn" id="d1Warn"></div>' +
        '<div class="d1x-layout">' +
          '<div class="d1x-left"><div class="d1x-tools"><label class="d1x-chk"><input type="checkbox" id="d1Ours"> \u2605 Key metrics only</label>' + (MERGED ? '<label class="d1x-chk"><input type="checkbox" id="d1NP"> Show not-predictive stats</label>' : '') + '</div><div id="d1List" class="d1x-list"><div class="ht-note">Loading\u2026</div></div></div>' +
          '<div class="d1x-right"><div id="d1Detail"></div><label class="d1x-chk d1x-dotchk"><input type="checkbox" id="d1Dots"> Show individual players</label><div class="d1x-scale"><span class="ht-seg" id="d1Scale"><button type="button" data-sc="pct">Percentile</button><button type="button" data-sc="val">SD</button></span></div></div>' +
        '</div>' +
      '</div>';
    el.querySelector('#d1Lens').value = String(S.lens); el.querySelector('#d1Gp').value = String(S.minGp);
    document.addEventListener('click', function(e){ if(!e.target.closest || !e.target.closest('.hd-dd')) el.querySelectorAll('.hd-dd.open').forEach(function(x){ x.classList.remove('open'); }); });
    el.addEventListener('click', function(e){
      var t = e.target, b;
      if((b = t.closest('.hd-ddb'))){ var dd = b.parentNode, was = dd.classList.contains('open'); el.querySelectorAll('.hd-dd.open').forEach(function(x){ x.classList.remove('open'); }); if(!was) dd.classList.add('open'); return; }
      if((b = t.closest('#d1Scale button'))){ S.d1Scale = b.dataset.sc; syncScale(); if(S.res) el.querySelector('#d1Detail').innerHTML = detailHtml(S.res); return; }
      if((b = t.closest('#d1Pos button'))){ S.pos = b.dataset.p; render(); return; }
      if((b = t.closest('.d1x-m'))){ S.sel[S.pos] = +b.dataset.k; S.manual = true; var r = S.res; el.querySelector('#d1List').innerHTML = listHtml(r); el.querySelector('#d1Detail').innerHTML = detailHtml(r); renderOv(); }
    });
    el.addEventListener('change', function(e){
      var t = e.target;
      if(t.dataset && t.dataset.d1dd){
        var set = t.dataset.d1dd === 'grad' ? S.grads : S.levels, all = t.dataset.d1dd === 'grad' ? GRADS : [0, 1, 2, 3];
        if(t.dataset.all){ all.forEach(function(v){ if(t.checked) set[v] = 1; else delete set[v]; }); }
        else { if(t.checked) set[+t.value] = 1; else delete set[+t.value]; }
        render(); return;
      }
      if(t.id === 'd1Lens'){ S.lens = +t.value; render(); }
      else if(t.id === 'd1Gp'){ S.minGp = +t.value; render(); }
      else if(t.id === 'd1Ours'){ S.ours = t.checked; render(); }
      else if(t.id === 'd1NP'){ S.showNP = t.checked; render(); }
      else if(t.id === 'd1Dots'){ S.dots = t.checked; S.dotsPrev = null; var r = S.res; el.querySelector('#d1Detail').innerHTML = detailHtml(r); }
    });
  }

  // ---------- Overlay: put one player or team on the chart ----------
  // Data: hub_d1_ps.json (raw metrics for every player-season-team row). The adjusted and teammate z-scores are rebuilt here with
  // the same rules as tools/build_hub_d1.py: reference = rows with 5+ games; level cell = season x level x position (needs 15);
  // teammates = same team-season-position (needs 5), the player's own row excluded.
  var OV = { ps: null, state: 'idle', slots: [{ pidx: null, row: null }, { pidx: null, row: null }, { pidx: null, row: null }], n: 1, el: null, cstat: {}, tstat: {} };
  var POSL = ['F', 'D', 'G'], MINREF = 5, OVCS = ['#e8590c', '#7c3aed', '#0e9f8e'];
  function ovRows(){ return OV.ps.rows; }
  function ovLoad(cb){
    if(OV.state === 'ready'){ if(cb) cb(); return; }
    if(OV.state === 'loading') return;
    OV.state = 'loading'; ovMsg([['info', 'Loading player data…']]);
    fetch(S.base + FILES[S.src][1], { cache: 'no-store' }).then(function(r){ if(!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then(function(d){
      OV.ps = d; ovIndex(); OV.state = 'ready'; ovMsg([]); if(cb) cb();
    }).catch(function(err){ console.error('HubD1 overlay:', err); OV.state = 'idle'; ovMsg([['warn', 'Overlay data unavailable (' + esc(String(err.message || err)) + ' for ' + FILES[S.src][1] + '). It has to be pushed to topshelf-data/hub first.']]); });
  }
  function ovIndex(){
    var R = ovRows(), P = OV.ps, i, r, k;
    OV.byPlayer = []; OV.best = []; OV.latest = []; OV.cellRows = {}; OV.teamRows = {}; OV.teamAll = {};
    for(i = 0; i < R.length; i++){
      r = R[i];
      (OV.byPlayer[r[0]] = OV.byPlayer[r[0]] || []).push(i);
      var b = OV.best[r[0]];
      if(b == null || r[5] > R[b][5] || (r[5] === R[b][5] && r[1] > R[b][1])) OV.best[r[0]] = i;
      var l = OV.latest[r[0]];
      if(l == null || r[1] > R[l][1] || (r[1] === R[l][1] && r[5] > R[l][5])) OV.latest[r[0]] = i;
      var tk = r[1] + '|' + r[2] + '|' + r[3];
      (OV.teamAll[tk] = OV.teamAll[tk] || []).push(i);
      if(r[5] >= MINREF){
        (OV.teamRows[tk] = OV.teamRows[tk] || []).push(i);
        k = r[1] + '|' + r[4] + '|' + r[3]; (OV.cellRows[k] = OV.cellRows[k] || []).push(i);
      }
    }
    OV.lower = P.players.map(function(p){ return String(p[0]).toLowerCase(); });
    OV.teamList = [];
    Object.keys(OV.teamAll).forEach(function(tk){ var a = tk.split('|'), si = +a[0], ti = +a[1]; if(!OV.teamList.some(function(t){ return t.si === si && t.ti === ti; })) OV.teamList.push({ si: si, ti: ti, name: P.meta.teams[ti], low: String(P.meta.teams[ti]).toLowerCase() }); });
  }
  function colOf(code, label){ var j = OV.ps.meta.metrics[POSL[code]].indexOf(label); return j < 0 ? -1 : 6 + j; }
  function cellStat(key, col){
    var k = key + '#' + col, c = OV.cstat[k]; if(c) return c;
    var L = OV.cellRows[key] || [], R = ovRows(), v = [], i, s = 0, n;
    for(i = 0; i < L.length; i++){ var x = R[L[i]][col]; if(x != null){ v.push(x); s += x; } }
    n = v.length; var mu = n ? s / n : NaN, ss = 0; for(i = 0; i < n; i++) ss += (v[i] - mu) * (v[i] - mu);
    return OV.cstat[k] = { n: n, mu: mu, sd: n > 1 ? Math.sqrt(ss / (n - 1)) : NaN };
  }
  function teamStat(key, col){
    var k = key + '#' + col, c = OV.tstat[k]; if(c) return c;
    var L = OV.teamRows[key] || [], R = ovRows(), n = 0, s = 0, i;
    for(i = 0; i < L.length; i++){ var x = R[L[i]][col]; if(x != null){ n++; s += x; } }
    return OV.tstat[k] = { n: n, sum: s };
  }
  // value of row i for column col under lens (0 raw, 1 level-adjusted z, 2 teammate z); null when it cannot be computed
  function zRow(i, col, lens){
    var r = ovRows()[i], x = r[col];
    if(x == null) return null;
    if(lens === 0) return x;
    var cs = cellStat(r[1] + '|' + r[4] + '|' + r[3], col);
    if(!(cs.n >= 15) || !(cs.sd > 0)) return null;
    if(lens === 1) return (x - cs.mu) / cs.sd;
    var ts = teamStat(r[1] + '|' + r[2] + '|' + r[3], col);
    if(ts.n < 5) return null;
    var tm = r[5] >= MINREF ? (ts.sum - x) / (ts.n - 1) : ts.sum / ts.n;
    return (x - tm) / cs.sd;
  }
  // markers for the metric currently charted: { mks: [{v, name, kind, slot}], msgs: [[type, text]] } (mk = first marker)
  function ovCompute(label){
    var out = { mks: [], mk: null, msgs: [] };
    if(OV.state !== 'ready') return out;
    var R = ovRows(), P = OV.ps, lens = S.lens, why, s;
    for(s = 0; s < OV.n; s++){
      var row = OV.slots[s].row; if(row == null) continue;
      var r = R[row], pl = P.players[r[0]], col = colOf(r[3], label), pre = OV.n > 1 ? esc(pl[0]) + ': ' : '';
      if(POSL[pl[2]] !== S.pos){ out.msgs.push(['info', esc(pl[0]) + ' is listed as ' + POSL[pl[2]] + '. Switch Position to ' + POSL[pl[2]] + ' to see the marker.']); continue; }
      if(col < 0){ out.msgs.push(['info', pre + 'This metric is not tracked for the position tag (' + POSL[r[3]] + ') this player had that season.']); continue; }
      var v = zRow(row, col, lens);
      if(v == null){
        why = R[row][col] == null ? 'No value for this metric in that season.' : lens === 1 ? 'Fewer than 15 players at that level and season to adjust against.' : lens === 2 ? 'Fewer than 5 teammates at this position with 5+ games, so a teammate comparison is not possible.' : 'No value.';
        out.msgs.push(['info', pre + why]); continue;
      }
      out.mks.push({ v: v, name: pl[0], kind: 'player', slot: s });
    }
    out.mk = out.mks[0] || null;
    return out;
  }
  function markerSvg(mk, m, X, T, RH, W, R, L, idx){
    var mx = X(mk.v), anchor = mx > W - R - 120 ? 'end' : mx < L + 120 ? 'start' : 'middle', lx = anchor === 'end' ? mx + 8 : anchor === 'start' ? mx - 8 : mx;
    var col = OVCS[mk.slot || 0], ly = T - 24 - idx * 16, nmL = mk.name;
    if(W < 500){ var pp = String(mk.name).split(/\s+/); if(pp.length > 1) nmL = pp[0].charAt(0) + '. ' + pp.slice(1).join(' '); }
    return '<g><title>' + esc(mk.name + ': ' + (mk.pv != null ? pdisp(mk.pv) + 'th percentile' : fmtVal(m.label, mk.v))) + '</title><line class="d1x-mk" style="stroke:' + col + '" x1="' + mx.toFixed(1) + '" x2="' + mx.toFixed(1) + '" y1="' + (ly + 8) + '" y2="' + (T + RH * NG) + '"/>' +
      '<path class="d1x-mkt" style="fill:' + col + '" d="M' + (mx - 6).toFixed(1) + ' ' + (ly + 5) + ' L' + (mx + 6).toFixed(1) + ' ' + (ly + 5) + ' L' + mx.toFixed(1) + ' ' + (ly + 17) + ' Z"/>' +
      '<text class="d1x-mkl" style="fill:' + col + '" x="' + lx.toFixed(1) + '" y="' + ly + '" text-anchor="' + anchor + '">' + esc(nmL) + ' · ' + (mk.pv != null ? pdisp(mk.pv) : fmtVal(m.label, mk.v)) + '</text></g>';
  }
  function pctBetter(o, g, v, dir){
    var less = 0, eq = 0, more = 0, n = 0, i;
    for(i = 0; i < o.v.length; i++){ if(o.gr[i] !== g) continue; n++; if(o.v[i] < v) less++; else if(o.v[i] > v) more++; else eq++; }
    if(n < 3) return null;
    return Math.round(100 * ((dir > 0 ? less : more) + eq / 2) / n);
  }
  var U14TXT = '14U data - may not be age-comparable.';
  function ovMsg(list){
    if(!OV.el) return;
    OV.el.querySelector('#ovMsg').innerHTML = list.map(function(w){ return w[0] === 'warn' ? '<div class="hd-warn">' + w[1] + '</div>' : '<div class="d1x-note">' + w[1] + '</div>'; }).join('');
  }
  function ovFmtRow(i){ var r = ovRows()[i], P = OV.ps; return P.meta.seasons[r[1]] + ' · ' + P.meta.teams[r[2]] + ' · ' + r[5] + ' GP' + (r[5] < MINREF ? ' ⚠' : '') + (r[4] === 0 ? ' · 14U/U15 ⚠' : ''); }
  // ---------- Profile: every metric on one standardized scale ----------
  // Percentile mode (default): position = percentile among all players in the current filters, flipped so right is always better;
  // tier dot = the tier's median player, band = the tier's 25th-75th percentile. SD mode: position = SD from the pooled average.
  var PZ = 2.5; S.d1Scale = 'pct';
  S.pfMode = 'pct'; S.pfLow = true;
  function ovPlayerVal(s, label){
    var row = OV.slots[s].row; if(row == null) return null;
    var r = ovRows()[row], col = colOf(r[3], label);
    if(POSL[OV.ps.players[r[0]][2]] !== S.pos || col < 0) return null;
    return zRow(row, col, S.lens);
  }
  function profileHtml(res, M){
    var s, act = [], pl = [], pct = S.pfMode === 'pct';
    for(s = 0; s < OV.n; s++) if(OV.slots[s].row != null){ act.push(s); pl.push(OV.ps.players[ovRows()[OV.slots[s].row][0]]); }
    if(!act.length && !MERGED) return '';
    if(act.length && pl.every(function(p){ return POSL[p[2]] !== S.pos; })){ if(!MERGED) return ''; act = []; pl = []; }
    var items = res.met.filter(function(o){ return shown(o, M); });
    if(!items.length) return '';
    if(MERGED && !S.pfWeak) items = items.filter(function(o){ return tierOf(o) === 'strong'; });
    var cats = [], by = {};
    items.forEach(function(o){ var c = M[o.k].cat; if(!by[c]){ by[c] = []; cats.push(c); } by[c].push(o); });
    var h = '<div class="pf ' + (pct ? 'pf-pct' : 'pf-sd') + '@@CLS@@"><div class="pf-h">' + (!MERGED ? 'Profile — all metrics ' : act.length ? 'Player profile ' : 'Overview by D1 group ') +
      '<span class="ht-seg pf-mode"><button type="button" data-pm="pct"' + (pct ? ' class="on"' : '') + '>Percentile</button><button type="button" data-pm="sd"' + (pct ? '' : ' class="on"') + '>SD</button></span>' +
      (MERGED ? '<label class="pf-weakbox"><input type="checkbox" id="pfWeak"' + (S.pfWeak ? ' checked' : '') + '> Show weaker predictors</label>' : '') + '</div>';
    if(MERGED && !items.length) return h + '<div class="ov-hint">No strong stats under this comparison. Tick \u201cShow weaker predictors\u201d to see the others.</div></div>';
    if(MERGED) h += '<div class="d1x-note pf-line">Individual stats, not a player rating. See D1 outlook for that.</div>';
    h += '@@AX@@';
    var ri = 0, pcsList = [], sums = {}, cnts = {}, needLo = false, needHi = false;
    act.forEach(function(a){ sums[a] = 0; cnts[a] = 0; });
    var top = {}; act.forEach(function(a){ if(MERGED) top[a] = bestFor(a, res, M); });
    var order = (D.meta && D.meta.catOrder && D.meta.catOrder[S.pos]) || [], at = function(c){ var i = order.indexOf(c); return i < 0 ? order.length : i; };
    var rank = function(c){ return at(c) + (MERGED && TI.test(c) ? 1000 : 0); };
    cats.sort(function(a, b){ return rank(a) - rank(b); });
    cats.forEach(function(c){
      by[c].sort(function(a, b){ return Math.abs(b.rho) - Math.abs(a.rho); });
      h += '<div class="d1x-cat">' + esc(c.replace(/\s*\(team-influenced\)/i, '')) + (TI.test(c) ? ' <span class="d1x-ti">(Mostly reflects team)</span>' : '') + '</div>';
      by[c].forEach(function(o){
        var m = M[o.k], dir = m.dir >= 0 ? 1 : -1, n = o.v.length, sum = 0, ss = 0, i, sorted = o.v.slice().sort(numSort);
        for(i = 0; i < n; i++){ sum += o.v[i]; ss += o.v[i] * o.v[i]; }
        var mu = sum / n, sd = Math.sqrt(Math.max(0, ss / n - mu * mu)); if(!(sd > 0)) return;
        function lowerCount(v){ var lo = 0, hi = n; while(lo < hi){ var mid = (lo + hi) >> 1; if(sorted[mid] < v) lo = mid + 1; else hi = mid; } return lo; }
        function upperCount(v){ var lo = 0, hi = n; while(lo < hi){ var mid = (lo + hi) >> 1; if(sorted[mid] <= v) lo = mid + 1; else hi = mid; } return lo; }
        function pctOf(v){ var less = lowerCount(v), eqc = upperCount(v) - less, p = 100 * (less + eqc / 2) / n; return dir > 0 ? p : 100 - p; }
        function pos(v){
          if(pct){ var p = pctOf(v); return { x: p, p: p }; }
          var z = dir * (v - mu) / sd; return { x: (Math.max(-PZ, Math.min(PZ, z)) + PZ) / (2 * PZ) * 100, p: pctOf(v) };
        }
        var bands = '', dots = '', mks = '', pcs = {}, rowLo = 101, rowHi = -1;
        o.grp.forEach(function(g, gi){
          if(g.n < 3 || isNaN(g.mean)) return;
          if(!S.pfLow && (gi === 1 || gi === 2)) return;
          var c50 = pos(pct ? g.q50 : g.mean), a = pos(g.q25).x, b = pos(g.q75).x;
          rowLo = Math.min(rowLo, a, b); rowHi = Math.max(rowHi, a, b);
          bands += '<i class="pf-bd" style="left:' + Math.min(a, b).toFixed(1) + '%;width:' + Math.abs(b - a).toFixed(1) + '%;background:' + GCOL[gi] + '"></i>';
          dots += '<i class="pf-d" style="left:' + c50.x.toFixed(1) + '%;background:' + GCOL[gi] + '" title="' + esc(GL[gi] + ' ' + (pct ? 'median: ' + fmtVal(m.label, g.q50) : 'average: ' + fmtVal(m.label, g.mean)) + ' (n=' + g.n + ', ' + pdisp(c50.p) + 'th pctl)') + '"></i>';
        });
        act.forEach(function(a, ai){
          var v = ovPlayerVal(a, m.label);
          if(v == null){ pcs[a] = '<span class="pf-na">–</span>'; return; }
          var p = pos(v);
          if(pct){ if(p.x < rowLo) needLo = true; if(p.x > rowHi) needHi = true; }
          mks += '<i class="pf-m" style="left:' + p.x.toFixed(1) + '%;background:' + OVCS[a] + '" title="' + esc(pl[ai][0] + ': ' + fmtVal(m.label, v) + ' · ' + pdisp(p.p) + 'th percentile') + '"></i>';
          pcs[a] = top[a] === o.k ? '<span class="pf-pp pf-best" style="background:' + OVCS[a] + '" title="Best strong stat">' + pdisp(p.p) + '</span>' : '<span class="pf-pp" style="color:' + OVCS[a] + '">' + pdisp(p.p) + '</span>'; sums[a] += p.p; cnts[a]++;
        });
        h += '<div class="pf-r' + (ri++ % 2 ? ' alt' : '') + (MERGED && tierOf(o) !== 'strong' ? ' pf-weak' : '') + '"><span class="pf-n">' + esc(m.label) + '</span><span class="pf-t">' + bands + dots + mks + '</span><span class="pf-p">@@P' + pcsList.length + '@@</span></div>';
        pcsList.push(pcs);
      });
    });
    // the player further right on average (higher mean percentile) goes in the rightmost column, and last in the legend
    var avg = function(a){ return cnts[a] ? sums[a] / cnts[a] : -1; };
    var ord = act.slice().sort(function(a, b){ return avg(a) - avg(b); });
    var leg = '<div class="pf-leg">' + GL.map(function(g, i){ return (!S.pfLow && (i === 1 || i === 2)) ? '' : '<span><i style="background:' + GCOL[i] + '"></i>' + esc(g) + '</span>'; }).join('') +
      ord.map(function(a){ return '<span><i class="pf-pm" style="background:' + OVCS[a] + '"></i>' + esc(pl[act.indexOf(a)][0]) + '</span>'; }).join('') + '</div>';
    h = h.replace(/@@P(\d+)@@/g, function(_, n){ var pc = pcsList[+n]; return ord.map(function(a){ return pc[a] || ''; }).join(''); });
    var axis = '<div class="pf-axis"><span></span><span class="pf-ax">' + (pct ? (needLo ? [0] : []).concat([25, 50, 75], needHi ? [100] : []).map(function(q){ return '<em style="left:' + q + '%">' + q + '</em>'; }).join('') : '<em style="left:0">worse</em><em style="left:50%">average</em><em style="left:100%">better</em>') + '</span><span class="pf-pl">%-ile</span></div>';
    h = h.replace('@@AX@@', axis).replace('@@CLS@@', (needLo ? ' pf-lo' : '') + (needHi ? ' pf-hi' : ''));
    var note = (pct ? 'Dot = group median, shaded band = middle 50%' : 'Dot = group average, scale = SD from the average player') + (S.lens === 0 ? ' \u00b7 raw values, not level-adjusted' : '');
    return h + '<div class="pf-axis pf-lg"><span></span><div class="pf-legw">' + leg + '<div class="ov-sub pf-note">' + note + ' ' + '<label class="pf-low"><input type="checkbox" id="pfLow"' + (S.pfLow ? ' checked' : '') + '> show D1 Tier 4 &amp; 3</label>' + '</div></div><span></span></div></div>';
  }
  function renderOv(){
    if(!OV.el || OV.state !== 'ready') return;
    OV.el.querySelectorAll('.ov-mt').forEach(function(e){ e.innerHTML = ''; });
    var out = OV.el.querySelector('#ovOut'), P = OV.ps, R = ovRows(), warns = [], html = '', res = S.res, M = D && D.metrics[S.pos], k = S.sel[S.pos], s, any = false;
    for(s = 0; s < OV.n; s++){
      var row = OV.slots[s].row; if(row == null) continue;
      any = true;
      var r = R[row], pl = P.players[r[0]], nm = OV.n > 1 ? esc(pl[0]) + ': ' : '';
      var mt = OV.el.querySelector('#ovMeta' + s); if(mt) mt.innerHTML = POSL[pl[2]] + (pl[3] ? ' \u00b7 Class of ' + pl[3] : '') + ' \u00b7 <a href="playerview.html?pk=' + encodeURIComponent(pl[1]) + '" target="_blank">player card \u2197</a>';
      if(r[4] === 0) warns.push(['warn', nm + U14TXT]);
      if(r[5] < MINREF) warns.push(['warn', nm + 'Only ' + r[5] + ' game' + (r[5] === 1 ? '' : 's') + ' of data - risk of non-representative.']);
    }
    if(!any){ out.innerHTML = MERGED ? (res && M ? profileHtml(res, M) : '') : '<div class="ov-hint">Pick a player to add a marker to the chart above.</div>'; ovMsg([]); return; }
    if(!res || k == null || !M){ out.innerHTML = html + (MERGED && res && M ? profileHtml(res, M) : ''); ovMsg(warns); return; }
    var c = ovCompute(M[k].label); warns = warns.concat(c.msgs);
    if(c.mks.length && S.lens === 0) warns.push(['info', 'Raw values are not adjusted for level or season. Switch Compare to “Adjusted” for a like-for-like marker.']);
    out.innerHTML = html + profileHtml(res, M); ovMsg(warns);
  }
  function ovList(s){
    var inp = OV.el.querySelector('#ovInp' + s), list = OV.el.querySelector('#ovList' + s), q = inp.value.trim().toLowerCase(), P = OV.ps, h = '';
    if(OV.state !== 'ready'){ list.innerHTML = '<div class="hd-item" style="cursor:default">Loading…</div>'; return; }
    if(q.length < 2){ list.innerHTML = '<div class="hd-item" style="cursor:default">Type at least 2 letters…</div>'; return; }
    var toks = q.split(/\s+/), m = [], i;
    for(i = 0; i < OV.lower.length && m.length < 400; i++){ var nm = OV.lower[i], ok = true; for(var t = 0; t < toks.length; t++) if(nm.indexOf(toks[t]) < 0){ ok = false; break; } if(ok && OV.best[i] != null) m.push(i); }
    m.sort(function(a, b){ var sa = OV.lower[a].indexOf(q) === 0 ? 0 : 1, sb = OV.lower[b].indexOf(q) === 0 ? 0 : 1; return sa - sb || ovRows()[OV.best[b]][5] - ovRows()[OV.best[a]][5]; });
    h = m.slice(0, 40).map(function(i){ var p = P.players[i], b = ovRows()[OV.best[i]]; return '<div class="hd-item" data-p="' + i + '" data-s="' + s + '"><span>' + esc(p[0]) + '</span><span class="ov-r">' + POSL[p[2]] + (p[3] ? ' · ' + p[3] : '') + ' · ' + b[5] + ' GP</span></div>'; }).join('');
    list.innerHTML = h || '<div class="hd-item" style="cursor:default">No matching players</div>';
  }
  function ovSyncControls(){
    var el = OV.el, s;
    el.querySelector('#ovSlot1').style.display = OV.n > 1 ? '' : 'none';
    el.querySelector('#ovSlot2').style.display = OV.n > 2 ? '' : 'none';
    el.querySelector('#ovAdd').style.display = OV.n > 2 ? 'none' : '';
    for(s = 0; s < 3; s++){
      var sl = OV.slots[s], f = el.querySelector('#ovSeasonF' + s), sel = el.querySelector('#ovSeason' + s);
      f.style.display = sl.pidx != null ? '' : 'none';
      if(sl.pidx != null){
        var rows = OV.byPlayer[sl.pidx].slice().sort(function(a, b){ var A = ovRows()[a], B = ovRows()[b]; return B[1] - A[1] || B[5] - A[5]; });
        sel.innerHTML = rows.map(function(i){ return '<option value="' + i + '"' + (i === sl.row ? ' selected' : '') + '>' + esc(ovFmtRow(i)) + '</option>'; }).join('');
      }
    }
  }
  function ovDotsSync(){ if(S.el){ var c = S.el.querySelector('#d1Dots'); if(c) c.checked = S.dots; } }
  function ovDotsOff(){ if(S.dotsPrev == null) S.dotsPrev = S.dots; S.dots = false; ovDotsSync(); }
  function ovDotsRestore(){ if(S.dotsPrev != null){ S.dots = S.dotsPrev; S.dotsPrev = null; ovDotsSync(); } }
  function ovRefresh(){ if(S.res && S.el){ S.el.querySelector('#d1Detail').innerHTML = detailHtml(S.res); } renderOv(); }
  function ovAny(){ for(var i = 0; i < OV.n; i++) if(OV.slots[i].row != null) return true; return false; }
  function ovClearSlot(s){
    OV.slots[s] = { pidx: null, row: null }; OV.el.querySelector('#ovInp' + s).value = '';
    if(!ovAny()) ovDotsRestore();
  }
  function ovClear(){ ovClearSlot(0); ovClearSlot(1); ovClearSlot(2); OV.n = 1; ovSyncControls(); ovMsg([]); S.manual = false; render(); }
  function ovRemove(s){
    OV.slots.splice(s, 1); OV.slots.push({ pidx: null, row: null }); OV.n = Math.max(1, OV.n - 1);
    for(var i = 0; i < 3; i++) OV.el.querySelector('#ovInp' + i).value = OV.slots[i].pidx != null ? OV.ps.players[OV.slots[i].pidx][0] : '';
    if(!ovAny()) ovDotsRestore();
    ovSyncControls(); ovMsg([]); S.manual = false; render();
  }
  function slotHtml(s){
    return '<div class="hd-field hd-combo-wrap"><label>' + '<i class="ov-dot" style="background:' + OVCS[s] + '"></i>' + (s ? 'Player ' + (s + 1) : 'Player') + '</label><div class="hd-combo"><input id="ovInp' + s + '" type="search" autocomplete="off" placeholder="Search players…"><div class="hd-list" id="ovList' + s + '"></div></div></div>' +
      '<div class="hd-field" id="ovSeasonF' + s + '" style="display:none"><label>Season / team</label><select id="ovSeason' + s + '" class="d1x-sel" data-s="' + s + '"></select></div>' +
      '<div class="hd-field"><label>&nbsp;</label><span class="ov-mt" id="ovMeta' + s + '"></span></div>';
  }
  function buildOv(host){
    var ov = document.createElement('div'); ov.className = 'card ht-card d1x d1x-ov'; ov.id = 'd1Ov'; OV.el = ov;
    if(MERGED) ov.classList.add('open');
    host.parentNode.insertBefore(ov, host.nextSibling);
    ov.innerHTML =
      '<div class="ht-head" id="ovHead"><h2>' + 'Overlay <span class="ht-sub">add up to three players to the chart above</span>' + '</h2><span class="ov-hr"><button type="button" class="ov-clear" id="ovClear">Reset</button><span class="ht-chev">▾</span></span></div>' +
      '<div class="ht-body"><div class="d1x-bar">' + slotHtml(0) +
              '</div><div class="d1x-bar" id="ovSlot1" style="display:none">' + slotHtml(1) +
        '<div class="hd-field"><label>&nbsp;</label><button type="button" class="ov-clear ov-del" data-s="1" title="Remove player 2">×</button></div>' +
      '</div><div class="d1x-bar" id="ovSlot2" style="display:none">' + slotHtml(2) +
        '<div class="hd-field"><label>&nbsp;</label><button type="button" class="ov-clear ov-del" data-s="2" title="Remove player 3">×</button></div>' +
      '</div><div class="ov-addrow"><button type="button" class="ov-clear ov-plus" id="ovAdd" title="Add another player">+</button></div>' +
      '<div id="ovMsg"></div><div id="ovOut"><div class="ov-hint">Pick a player to add a marker to the chart above.</div></div></div>';
    ovSyncControls();
    document.addEventListener('click', function(e){ if(!e.target.closest || !e.target.closest('#d1Ov .hd-combo')) ov.querySelectorAll('.hd-list').forEach(function(l){ l.classList.remove('open'); }); });
    [0, 1, 2].forEach(function(s){
      var inp = ov.querySelector('#ovInp' + s), list = ov.querySelector('#ovList' + s);
      inp.addEventListener('focus', function(){ ovLoad(function(){ ovList(s); list.classList.add('open'); }); ovList(s); list.classList.add('open'); });
      inp.addEventListener('input', function(){ ovList(s); list.classList.add('open'); });
    });
    ov.addEventListener('click', function(e){
      var t = e.target, b;
      if(t.closest('#ovClear')){ ovClear(); return; }
      if(t.closest('#ovHead')){ ov.classList.toggle('open'); if(ov.classList.contains('open')) ovLoad(function(){ renderOv(); }); else ovClear(); return; }
      if((b = t.closest('.pf-mode button'))){ S.pfMode = b.dataset.pm; renderOv(); return; }
      if(t.closest('#ovAdd')){ OV.n = Math.min(3, OV.n + 1); ovSyncControls(); ov.querySelector('#ovInp' + (OV.n - 1)).focus(); return; }
      if((b = t.closest('.ov-del'))){ ovRemove(+b.dataset.s); return; }
      if((b = t.closest('.hd-item[data-p]'))){
        var s = +b.dataset.s, pi = +b.dataset.p;
        OV.slots[s] = { pidx: pi, row: OV.latest[pi] };
        ov.querySelector('#ovInp' + s).value = OV.ps.players[pi][0]; ov.querySelector('#ovList' + s).classList.remove('open'); ovSyncControls(); ovDotsOff(); S.manual = false;
        var want = POSL[OV.ps.players[pi][2]]; S.pos = want; render();
        return;
      }
    });
    ov.addEventListener('change', function(e){ if(e.target.id === 'pfLow'){ S.pfLow = e.target.checked; renderOv(); return; } if(e.target.id === 'pfWeak'){ S.pfWeak = e.target.checked; renderOv(); return; } if(/^ovSeason[012]$/.test(e.target.id)){ OV.slots[+e.target.dataset.s].row = +e.target.value; S.manual = false; render(); } });
  }

  // TPE and Hudl are separate files and are never combined.
  var FILES = { tpe: ['hub_d1.json', 'hub_d1_ps.json'], hudl: ['hub_d1_hudl.json', 'hub_d1_hudl_ps.json'] }, CACHE = {};
  function load(){
    var src = S.src;
    if(CACHE[src]){ D = CACHE[src]; render(); return; }
    fetch(S.base + FILES[src][0], { cache: 'no-store' }).then(function(r){ if(!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then(function(d){
      ['F', 'D', 'G'].forEach(function(p){ d.rows[p].forEach(function(r){ r[3] = r[3] > 0 ? r[3] - 1 : 0; }); });
      if(MERGED) ['F', 'D', 'G'].forEach(function(p){   // drop the combined score column (stored once per lens)
        var M = d.metrics[p], K = M.length, drop = -1; M.forEach(function(m, i){ if(m.cat === 'Combined score') drop = i; });
        if(drop < 0) return;
        d.rows[p] = d.rows[p].map(function(r){ return r.filter(function(_, i){ return i < HDR || (i - HDR) % K !== drop; }); });
        M.splice(drop, 1);
      }); CACHE[src] = d; if(S.src === src){ D = d; render(); }
    }).catch(function(err){ console.error('HubD1:', err); S.el.querySelector('#d1List').innerHTML = '<div class="ht-note">D1 commit data unavailable (' + esc(String(err.message || err)) + ' for ' + FILES[src][0] + ').</div>'; });
  }
  return {
    init: function(el, o){
      S.el = el; el.className = 'card ht-card open d1x'; (function(){ var last = window.innerWidth <= 700; window.addEventListener('resize', function(){ var n = window.innerWidth <= 700; if(n !== last){ last = n; if(S.res && S.el) S.el.querySelector('#d1Detail').innerHTML = detailHtml(S.res); } }); })(); S.base = (o && o.base) || ''; build(el); buildOv(el); if(MERGED) ovLoad(function(){ renderOv(); }); renderDd('grad'); renderDd('lvl'); el.querySelectorAll('#d1Pos button').forEach(function(b){ b.classList.toggle('on', b.dataset.p === S.pos); }); el.querySelectorAll('#d1Sort button').forEach(function(b){ b.classList.toggle('on', b.dataset.s === S.sort); });
      load();
    },
    _t: { OV: OV, ovLoad: ovLoad, zRow: zRow, colOf: colOf, ovCompute: ovCompute, compute: compute, setData: function(d){ D = d; }, S: S, ranks: ranks }
  };
  }
  window.HubD1 = makeHubD1('tpe');
  window.HubD1Hudl = makeHubD1('hudl');
  window.HubD1M = makeHubD1('tpe', true);
  window.HubD1MHudl = makeHubD1('hudl', true);
  if(typeof module !== 'undefined') module.exports = window.HubD1;
})();
