/* hubcard.js -- TPE game-data comparison card for playerview.html.
   Port of the tpe.html (USA Hockey camp) card to the Hub game data in topshelf-data/hub/.
   Entry points: HubCard.init({base, getMaster, selectMasterPlayer}), HubCard.show(masterRow), HubCard.hide().
   Data: hub_meta / hub_players / hub_player_seasons / hub_team_rank (fetched once, lazily).
   Metrics, composite weights and tiers are the same as tpe.html; the comparison basis is replaced by
   team-based comparators (same team / top 10 teams / top 25 teams, MHR rank at the player's age level). */
(function(){
  'use strict';
  var MIN_GP = 5;                       // games with one team-season to show the card, and to be in a comparison pool
  var cfg = { base: '', getMaster: function(){ return []; }, selectMasterPlayer: null };
  var D = null, loadP = null, token = 0;

  var POS_PLURAL = { F: 'Forwards', D: 'Defense', G: 'Goalies' };
  var POS_LABEL = { F: 'Forward', D: 'Defense', G: 'Goalie' };

  // ---------------- metrics ----------------
  function n0(v){ return v == null ? 0 : v; }
  function per20(f){ return function(r){ return r.toi > 0 ? n0(r[f]) / r.toi * 20 : NaN; }; }
  function ratio(a, b, mult){ return function(r){ var d = b(r); return d > 0 ? a(r) / d * (mult || 1) : NaN; }; }
  var M = {
    possTime:  { label: 'Possession time / game', higher: true, format: 'clock', val: function(r){ return r.gp > 0 ? n0(r.total_possession_seconds) / r.gp : NaN; } },
    numPoss:   { label: 'Number of possessions', unit: '/20', higher: true, decimals: 0, val: per20('true_total_possessions') },
    givePct:   { label: 'Giveaways %', unit: '%', higher: false, isPct: true, val: function(r){ var p = n0(r.true_total_possessions); return p > 0 ? n0(r.giveaways) / p * 100 : NaN; } },
    carryOut:  { label: 'Carry out exits', unit: '/20', higher: true, val: per20('exits_carry_out') },
    ctrlOutPct:{ label: 'Controlled exit %', unit: '%', higher: true, isPct: true, val: function(r){
      var sc = n0(r.tpe_exits_successful_controlled), fc = n0(r.tpe_exits_failed_controlled), tot = sc + fc + n0(r.tpe_exits_successful_uncontrolled) + n0(r.tpe_exits_failed_uncontrolled);
      return tot > 0 ? (sc + fc) / tot * 100 : NaN; } },
    shotAtt:   { label: 'Shot attempts', unit: '/20', higher: true, val: per20('shot_attempts') },
    dzShots:   { label: 'SOG danger zone', unit: '/20', higher: true, val: per20('danger_shots_on_goal') },
    scChances: { label: 'Scoring chances', unit: '/20', higher: true, val: per20('scoring_chances') },
    xg:        { label: 'xG', unit: '/20', higher: true, val: per20('xg') },
    carryIn:   { label: 'Carry in entries', unit: '/20', higher: true, val: per20('entries_carry_in') },
    ctrlIn:    { label: 'Controlled entries', unit: '/20', higher: true, val: per20('tpe_entries_successful_controlled') },
    ozPoss:    { label: 'OZ possession (s)', unit: '/20', higher: true, val: per20('oz_possession_seconds') },
    oiShotsAg: { label: 'On-ice shots against', unit: '/20', higher: false, note: 'onice', val: per20('on_ice_shots_against') },
    oiXgAg:    { label: 'On-ice xG against', unit: '/20', higher: false, note: 'onice', val: per20('on_ice_xg_against') },
    oiXgShare: { label: 'On-ice xG share', unit: '%', higher: true, isPct: true, note: 'onice', val: function(r){
      var f = n0(r.on_ice_xg_for), a = n0(r.on_ice_xg_against); return f + a > 0 ? f / (f + a) * 100 : NaN; } },
    passAcc:   { label: 'Overall passing accuracy', unit: '%', higher: true, isPct: true, val: function(r){
      var s = n0(r.passes_successful), u = n0(r.passes_unsuccessful); return s + u > 0 ? s / (s + u) * 100 : NaN; } },
    passAccDZ: { label: 'DZ passing accuracy', unit: '%', higher: true, isPct: true, val: function(r){
      var s = n0(r.passes_successful_dz), u = n0(r.passes_unsuccessful_dz); return s + u > 0 ? s / (s + u) * 100 : NaN; } }
  };
  var FOOTNOTES = { onice: 'Reflects linemates/matchups, not player alone' };
  var CONFIG = {
    F: [
      { category: 'Shot generation', metrics: [M.dzShots, M.scChances, M.xg] },
      { category: 'Puck possession & security', metrics: [M.possTime, M.numPoss, M.givePct] },
      { category: 'Zone entries', metrics: [M.carryIn, M.ctrlIn] },
      { category: 'Defensive metrics', metrics: [M.oiShotsAg, M.oiXgShare] },
      { category: 'Passing', metrics: [M.passAcc] }
    ],
    D: [
      { category: 'Puck possession, security & exits', metrics: [M.possTime, M.numPoss, M.givePct, M.carryOut, M.ctrlOutPct] },
      { category: 'Offense suppression', metrics: [M.oiShotsAg, M.oiXgAg] },
      { category: 'Passing', metrics: [M.passAcc, M.passAccDZ] },
      { category: 'Offensive metrics', metrics: [M.ctrlIn, M.ozPoss, M.scChances] }
    ]
  };
  var DEFAULT_WEIGHTS = {
    F: { 'Shot generation': 30, 'Puck possession & security': 20, 'Zone entries': 15, 'Defensive metrics': 30, 'Passing': 5 },
    D: { 'Puck possession, security & exits': 40, 'Offense suppression': 25, 'Offensive metrics': 30, 'Passing': 5 }
  };
  var weights = { F: Object.assign({}, DEFAULT_WEIGHTS.F), D: Object.assign({}, DEFAULT_WEIGHTS.D) };
  function flat(pos){ var o = []; (CONFIG[pos] || CONFIG.F).forEach(function(c){ c.metrics.forEach(function(m){ o.push(m); }); }); return o; }
  function categoriesFor(pos){ return (CONFIG[pos] || CONFIG.F).map(function(c){ return c.category; }); }
  function metricsIn(pos, cat){ var c = (CONFIG[pos] || CONFIG.F).filter(function(x){ return x.category === cat; })[0]; return c ? c.metrics : []; }

  // ---------------- stats helpers (same maths as tpe.html) ----------------
  function mean(a){ return a.reduce(function(x, y){ return x + y; }, 0) / a.length; }
  function buildZ(pool, pos){
    var table = new Map(); pool.forEach(function(r){ table.set(r, {}); });
    flat(pos).forEach(function(m){
      var vals = []; pool.forEach(function(r){ var v = m.val(r); if(!isNaN(v)) vals.push(v); });
      if(vals.length < 3) return;
      var mu = mean(vals), sd = Math.sqrt(vals.reduce(function(a, b){ return a + (b - mu) * (b - mu); }, 0) / vals.length);
      if(sd === 0) return;
      pool.forEach(function(r){ var v = m.val(r); if(isNaN(v)) return; var z = (v - mu) / sd; table.get(r)[m.label] = m.higher ? z : -z; });
    });
    return table;
  }
  function categoryZ(rz, pos, cat){ var s = 0, n = 0; metricsIn(pos, cat).forEach(function(m){ var z = rz[m.label]; if(z !== undefined){ s += z; n++; } }); return n ? s / n : null; }
  function compositeZ(rz, pos, w){
    var s = 0, ws = 0;
    categoriesFor(pos).forEach(function(c){ var z = categoryZ(rz, pos, c); if(z === null) return; var wt = w[c] || 0; s += wt * z; ws += wt; });
    return ws ? s / ws : null;
  }
  function zToIndex(z){ return Math.max(0, Math.min(100, 50 + 15 * z)); }
  // tiers by rank within the comparison group: top 10% / next 25% / next 45% / bottom 20% (same cuts as tpe.html -- change both together)
  var TIER_CUTS = [0.90, 0.65, 0.20], TIER_NAMES = ['Tier 1', 'Tier 2', 'Tier 3', 'Tier 4'];
  function tierFromPct(p){ for(var i = 0; i < TIER_CUTS.length; i++){ if(p >= TIER_CUTS[i]) return TIER_NAMES[i]; } return TIER_NAMES[3]; }
  function pctOf(sorted, v){ if(!sorted.length) return 0.5; var below = 0; for(var i = 0; i < sorted.length; i++){ if(sorted[i] < v) below++; else break; } return sorted.length > 1 ? below / (sorted.length - 1) : 0.5; }
  function pctVal(sorted, p){ if(!sorted.length) return NaN; var k = (sorted.length - 1) * p, lo = Math.floor(k), hi = Math.ceil(k); return lo === hi ? sorted[lo] : sorted[lo] + (sorted[hi] - sorted[lo]) * (k - lo); }
  function rebalance(pos, changed, nv){
    var w = weights[pos], cats = categoriesFor(pos);
    nv = Math.max(0, Math.min(100, Math.round(nv)));
    var others = cats.filter(function(c){ return c !== changed; });
    var ot = others.reduce(function(a, c){ return a + (w[c] || 0); }, 0), rem = 100 - nv;
    w[changed] = nv;
    if(ot === 0) others.forEach(function(c){ w[c] = rem / others.length; });
    else others.forEach(function(c){ w[c] = (w[c] || 0) * rem / ot; });
    var acc = 0; others.forEach(function(c){ w[c] = Math.round(w[c]); acc += w[c]; });
    var drift = rem - acc;
    if(drift !== 0 && others.length){ var big = others.slice().sort(function(a, b){ return w[b] - w[a]; })[0]; w[big] = Math.max(0, w[big] + drift); }
  }
  function clock(s){ if(s == null || isNaN(s)) return '—'; var r = Math.round(s); return Math.floor(r / 60) + ':' + String(r % 60).padStart(2, '0'); }
  function fmt(v, m){ if(isNaN(v)) return '—'; if(m.format === 'clock') return clock(v); if(m.isPct) return Math.round(v) + '%'; return v.toFixed(m.decimals === undefined ? 1 : m.decimals); }
  function metricStats(m, pool, self){
    var es = pool.map(function(r){ return { v: m.val(r), self: r === self }; }).filter(function(e){ return !isNaN(e.v); });
    if(!es.length) return null;
    es.sort(m.higher ? function(a, b){ return a.v - b.v; } : function(a, b){ return b.v - a.v; });
    var weak = es[0].v, strong = es[es.length - 1].v;   // worst and best value in the pool
    var si = es.findIndex(function(e){ return e.self; });
    if(si < 0) return { n: es.length, selfValue: null };
    var sv = es[si].v, frac = strong === weak ? 0.5 : Math.max(0, Math.min(1, (sv - weak) / (strong - weak)));
    return { n: es.length, selfValue: sv, frac: frac, weakD: fmt(weak, m), strongD: fmt(strong, m), selfD: fmt(sv, m) };
  }
  function tierFor(f){ return f === null ? 'na' : f >= 0.67 ? 'green' : f <= 0.33 ? 'red' : 'amber'; }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"]/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  // ---------------- data ----------------
  function lowKey(r){ return r.pi + '|' + r.si + '|' + r.ti; }
  function isLow(r){ return !!r.thin && !S.forced.has(lowKey(r)); }
  function gpHtml(r){ return r.thin ? '<span class="hc-low">' + r.gp + ' game' + (r.gp === 1 ? '' : 's') + '</span>' : r.gp + ' games'; }
  function fetchJson(f){ return fetch(cfg.base + f, { cache: 'no-store' }).then(function(r){ if(!r.ok) throw new Error(f + ' ' + r.status); return r.json(); }); }
  function load(){
    if(D) return Promise.resolve(D);
    if(loadP) return loadP;
    loadP = Promise.all([fetchJson('hub_meta.json'), fetchJson('hub_players.json'), fetchJson('hub_player_seasons.json'), fetchJson('hub_team_rank.json')])
      .then(function(a){
        var meta = a[0], pl = a[1], ps = a[2], rk = a[3], h = ps.header;
        var d = { meta: meta, players: pl.rows.map(function(r){ return { pk: r[0], name: r[1], inMaster: r[2], pos: r[3] }; }), rows: [], bySP: new Map(), bySPall: new Map(), byPlayer: new Map(), rank: new Map(), levelTeams: new Map(), pkIdx: new Map() };
        d.players.forEach(function(p, i){ d.pkIdx.set(p.pk, i); var mm = masterMap().get(p.pk), mp = mm ? String(mm.Position || '').trim().toUpperCase() : ''; p.pos = (mp === 'F' || mp === 'D' || mp === 'G') ? mp : p.pos; });   // position: master first (TPE positions are unreliable), then the Hub's overall position
        ps.rows.forEach(function(row){
          var o = {}; for(var i = 0; i < h.length; i++) o[h[i]] = row[i];
          o.toi = (o.toi_seconds || 0) / 60;
          var pp = d.players[o.pi]; if(pp && pp.pos) o.pos = pp.pos;   // never use the per-season TPE position
          if(o.gp < MIN_GP || !(o.toi > 0)) { o.thin = true; }
          d.rows.push(o);
          if(!o.thin){
            var k = o.si + '|' + o.pos; if(!d.bySP.has(k)) d.bySP.set(k, []); d.bySP.get(k).push(o);
          }
          if(o.toi > 0){ var k2 = o.si + '|' + o.pos; if(!d.bySPall.has(k2)) d.bySPall.set(k2, []); d.bySPall.get(k2).push(o); }
          if(!d.byPlayer.has(o.pi)) d.byPlayer.set(o.pi, []); d.byPlayer.get(o.pi).push(o);
        });
        rk.rows.forEach(function(r){
          d.rank.set(r[0] + '|' + r[1], { level: r[2], rank: r[3], name: r[4] });
          var k = r[2] + '|' + r[1]; if(!d.levelTeams.has(k)) d.levelTeams.set(k, []); d.levelTeams.get(k).push({ ti: r[0], rank: r[3] });
        });
        D = d; return d;
      });
    loadP.catch(function(){ loadP = null; });
    return loadP;
  }
  function hubLevel(nm){
    var m = /\bU\s?(\d{2})\b|\b(\d{2})\s?U\b/i.exec(nm || ''); if(!m) return null;
    return { 16: 'USA 16U', 19: 'USA 19U', 18: 'Canada U18', 22: 'Canada U22', 14: 'USA 14U', 15: 'Canada U15' }[parseInt(m[1] || m[2], 10)] || null;
  }

  // ---------------- state / DOM ----------------
  var S = { open: false, idx: null, tss: [], sel: 0, basis: 'team', view: 'metrics', grad: new Set(), noteOpen: false, metaOpen: false, listOpen: true, sortCol: null, sortDir: 1, last: null, forced: new Set() };
  var masterByPk = null;
  function masterMap(){
    if(masterByPk) return masterByPk;
    masterByPk = new Map(); var m = cfg.getMaster() || [];
    m.forEach(function(r){ var k = String(r.PersonKey || '').trim().toLowerCase(); if(k) masterByPk.set(k, r); });
    return masterByPk;
  }
  function gradOf(r){ var p = D.players[r.pi], m = masterMap().get(p.pk); return m && m.Grad ? String(m.Grad) : ''; }
  function el(){ return document.getElementById('hubCard'); }
  function wrapEl(){ return document.querySelector('.wrap'); }
  function setVisible(on){ var c = el(); if(c) c.style.display = on ? 'block' : 'none'; }
  function hide(){ token++; S.idx = null; setVisible(false); }

  function poolFor(self){
    var lowSelf = !!self.thin, key = self.si + '|' + self.pos;
    var base = ((lowSelf && S.basis === 'team' ? D.bySPall : D.bySP).get(key) || []);
    var teamName = D.meta.teams[self.ti], info = D.rank.get(self.ti + '|' + self.si), level = info ? info.level : hubLevel(teamName);
    var out = { pool: [], label: '', note: '', level: level, error: '' };
    var posP = POS_PLURAL[self.pos] || self.pos;
    var season = D.meta.seasons[self.si];
    if(S.basis === 'team'){
      out.pool = base.filter(function(r){ return r.ti === self.ti; });
      out.label = out.pool.length + ' ' + posP + ' on ' + teamName + ' (' + season + (lowSelf ? ', all players with any TPE games' : ', ' + MIN_GP + '+ games') + ')';
      if(lowSelf) out.note = 'Low-sample comparison: this player has fewer than ' + MIN_GP + ' games, so teammates with fewer than ' + MIN_GP + ' games are included too.';
    } else {
      var N = S.basis === 'top10' ? 10 : 25;
      if(!level){ out.error = 'Can’t tell this team’s age level from its name, so a top-' + N + ' comparison isn’t available.'; return out; }
      var list = (D.levelTeams.get(level + '|' + self.si) || []).filter(function(t){ return t.rank <= N; });
      if(!list.length){ out.error = 'No ranked ' + level + ' teams with TPE data for ' + season + '.'; return out; }
      var tset = new Set(list.map(function(t){ return t.ti; }));
      out.pool = base.filter(function(r){ return tset.has(r.ti); });
      var inTop = tset.has(self.ti);
      if(!inTop && out.pool.indexOf(self) === -1) out.pool.push(self);
      out.label = (out.pool.length) + ' ' + posP + ' from the ' + tset.size + ' teams in the MHR ' + level + ' top ' + N + ' that have TPE data (' + season + ', ' + MIN_GP + '+ games)';
      out.note = inTop ? '' : 'This player’s team (' + esc(teamName) + (info ? ', MHR #' + info.rank : ', unranked') + ') is not in the top ' + N + '; the player is added to the pool for comparison.';
    }
    if(self.toi > 0 && out.pool.indexOf(self) === -1){ out.pool.push(self); if(self.thin && S.basis !== 'team') out.note = (out.note ? out.note + ' ' : '') + 'This player has fewer than ' + MIN_GP + ' games and is added to the pool for comparison.'; }
    return out;
  }

  function render(){
    var c = el(); if(!c || S.idx == null) return;
    var p = D.players[S.idx], self = S.tss[S.sel], pos = self.pos;
    var master = masterMap().get(p.pk);
    var h = '';
    h += '<div class="player-line"><span class="player-name">' + esc(master ? master.Name : p.name) + '</span>' +
         '<span class="pos-pill">' + esc(pos) + '</span>' +
         '<span class="player-meta">' + esc(D.meta.teams[self.ti]) + '<span class="sep">·</span>' + gpHtml(self) + '<span class="sep">·</span>' + (self.gp ? (self.toi / self.gp).toFixed(1) : '0.0') + ' min/gm</span></div>';
    if(S.tss.length > 1){
      h += '<div class="year-picker"><span class="year-picker-label">Season / team</span><div class="segmented" id="hcTs" style="flex-wrap:wrap">';
      S.tss.forEach(function(r, i){
        h += '<input type="radio" name="hcts" id="hcts' + i + '" value="' + i + '"' + (i === S.sel ? ' checked' : '') + '><label for="hcts' + i + '">' +
             esc(D.meta.seasons[r.si]) + ' · ' + esc(D.meta.teams[r.ti]) + (r.thin ? ' <span class="hc-low">(' + r.gp + ' gm)</span>' : '') + '</label>';
      });
      h += '</div></div>';
    } else {
      h += '<div class="player-location">' + esc(D.meta.seasons[self.si]) + '</div>';
    }
    if(isLow(self)){
      h += '<div class="compare-note">Fewer than ' + MIN_GP + ' TPE games for this team and season, so comparisons may not be meaningful. <a href="#" class="hc-load">(load anyway)</a></div>';
      put(h, self); return;
    }
    if(pos === 'G'){
      h += '<div class="compare-note">This metric set is skater-specific — goalie comparisons are coming in a future update.</div>';
      put(h, self); return;
    }
    var pr = poolFor(self);
    // grad-year options come from the unfiltered pool
    var years = {}; pr.pool.forEach(function(r){ var g = gradOf(r); if(g) years[g] = (years[g] || 0) + 1; });
    Array.from(S.grad).forEach(function(y){ if(!years[y]) S.grad.delete(y); });
    var pool = S.grad.size ? pr.pool.filter(function(r){ return r === self || S.grad.has(gradOf(r)); }) : pr.pool;

    h += '<div class="compare-basis-row" style="margin-top:12px"><select class="hc-select" id="hcBasis" aria-label="Comparison basis">' +
         '<option value="team"' + (S.basis === 'team' ? ' selected' : '') + '>Teammates (same team)</option>' +
         '<option value="top10"' + (S.basis === 'top10' ? ' selected' : '') + '>Top 10 teams</option>' +
         '<option value="top25"' + (S.basis === 'top25' ? ' selected' : '') + '>Top 25 teams</option></select></div>';
    h += '<div class="meta-row"><button type="button" class="meta-toggle" id="hcMetaT" aria-expanded="' + S.metaOpen + '"><span>Details</span><span class="meta-chevron">▾</span></button>' +
         '<select id="hcView" class="view-select" aria-label="View"><option value="metrics"' + (S.view === 'metrics' ? ' selected' : '') + '>Metrics</option><option value="composite"' + (S.view === 'composite' ? ' selected' : '') + '>Composite</option></select>';
    var gl = S.grad.size === 0 ? 'All grad years' : (S.grad.size <= 2 ? Array.from(S.grad).sort().join(', ') : S.grad.size + ' grad years');
    h += '<div class="grad-filter"><button type="button" class="grad-btn" id="hcGradBtn" aria-expanded="false"><span>' + esc(gl) + '</span><span class="meta-chevron">▾</span></button><div class="grad-panel" id="hcGradPanel">';
    var ys = Object.keys(years).sort();
    ys.forEach(function(y){ h += '<label class="grad-opt"><input type="checkbox" value="' + y + '"' + (S.grad.has(y) ? ' checked' : '') + '>' + y + ' <span style="color:var(--ink-soft)">(' + years[y] + ')</span></label>'; });
    if(S.grad.size) h += '<button type="button" class="grad-clear">Clear</button>';
    if(!ys.length) h += '<div class="grad-opt" style="cursor:default">No grad years</div>';
    h += '</div></div></div>';

    var det = '<div class="compare-meta-title">Compared to:</div>';
    if(pr.error){ det += '<div class="compare-meta-line">' + esc(pr.error) + '</div>'; }
    else {
      det += '<div class="compare-meta-line">' + esc(pr.label) + (S.grad.size ? ', filtered to ' + pool.length : '') + '.</div>';
      if(pr.note) det += '<div class="compare-meta-line">' + pr.note + '</div>';
      if(pool.length < 10) det += '<div class="compare-meta-caution">Small sample — interpret with caution.</div>';
    }
    h += '<div class="compare-meta' + (S.metaOpen ? '' : ' collapsed') + '">' + det + '</div>';

    if(pr.error){ h += '<div class="compare-note">' + esc(pr.error) + '</div>'; put(h, self); return; }
    S.last = { pool: pool, self: self, pos: pos };
    h += S.view === 'composite' ? summaryHtml(self, pool, pos) : metricsHtml(self, pool, pos);
    h += listHtml(pool, self, pos);
    put(h, self);
  }

  function put(h, self){
    var c = el(), sum = self ? esc(D.meta.seasons[self.si]) + ' \u00b7 ' + esc(D.meta.teams[self.ti]) + ' \u00b7 ' + (self.thin ? gpHtml(self) + (isLow(self) ? ' \u00b7 fewer than ' + MIN_GP + ' games <a href="#" class="hc-load">(load anyway)</a>' : '') : self.gp + ' games') : '';
    c.className = 'collapse-card' + (S.open ? ' open' : '');
    c.innerHTML = '<div class="collapse-head" id="hcHead"><h2>TPE game data <span class="hc-headsub">' + sum + '</span></h2><span class="collapse-chevron">&#9662;</span></div><div class="collapse-body">' + h + '</div>';
  }

  function metricsHtml(self, pool, pos){
    var h = '<div class="scale-header"><div class="scale-header-label"></div><div class="scale-header-ends"><span class="scale-end weak">Bottom</span><span class="scale-end-spacer"></span><span class="scale-end strong">Top</span></div></div>';
    var syms = {}, SY = ['*', '†', '‡'];
    CONFIG[pos].forEach(function(cg){ cg.metrics.forEach(function(m){ if(m.note && !(m.note in syms)) syms[m.note] = SY[Object.keys(syms).length] || '*'; }); });
    CONFIG[pos].forEach(function(cg){
      h += '<div class="cat-header">' + cg.category + '</div>';
      var used = [];
      cg.metrics.forEach(function(m){
        var mark = m.note ? '<sup class="fn-mark">' + syms[m.note] + '</sup>' : '';
        if(m.note && used.indexOf(m.note) === -1) used.push(m.note);
        var st = metricStats(m, pool, self);
        h += '<div class="metric-row"><div class="metric-label">' + m.label + mark + '</div>';
        if(!st || st.selfValue === null) h += '<div class="na-row">Not enough data for this player/metric.</div>';
        else {
          h += '<div class="metric-track-wrap"><span class="track-end weak">' + st.weakD + '</span><div class="track"><div class="badge tier-' + tierFor(st.frac) + '" style="left:' + (8 + st.frac * 84).toFixed(1) + '%;">' + st.selfD + '</div></div><span class="track-end strong">' + st.strongD + '</span></div>';
        }
        h += '</div>';
      });
      used.forEach(function(nn){ h += '<div class="fn-text"><span class="fn-mark">' + syms[nn] + '</span> ' + FOOTNOTES[nn] + '</div>'; });
    });
    return h;
  }

  function summaryHtml(self, pool, pos){
    var zt = buildZ(pool, pos), w = weights[pos], cats = categoriesFor(pos), selfZ = zt.get(self) || {};
    function sortedScores(fn){ var v = []; pool.forEach(function(r){ var s = fn(zt.get(r) || {}); if(s !== null && !isNaN(s)) v.push(s); }); return v.sort(function(a, b){ return a - b; }); }
    function bar(sv, sorted, disp){
      if(sv === null || sorted.length < 2) return '<div class="na-row">Not enough data.</div>';
      var lo = pctVal(sorted, 0.05), hi = pctVal(sorted, 0.95), span = hi - lo, f = span > 0 ? (sv - lo) / span : 0.5;
      f = Math.max(0, Math.min(1, f));
      return '<div class="track"><div class="badge tier-' + tierFor(f) + '" style="left:' + (8 + f * 84).toFixed(1) + '%;">' + disp + '</div></div>';
    }
    var h = '<div class="cat-head-row"><div class="cat-row-label"></div><div class="cat-head-ends"><span class="cat-head-label"><span class="lbl-full">5th percentile</span><span class="lbl-short">5th %</span></span><span class="spacer"></span><span class="cat-head-label"><span class="lbl-full">95th percentile</span><span class="lbl-short">95th %</span></span></div><div class="cat-head-weight"><span class="lbl-full">% weighting</span><span class="lbl-short">Weight</span></div></div>';
    cats.forEach(function(cat){
      var fn = function(rz){ return categoryZ(rz, pos, cat); }, sorted = sortedScores(fn), mine = fn(selfZ), wt = Math.round(w[cat] || 0);
      h += '<div class="cat-row"><div class="cat-row-label">' + cat + '</div><div class="cat-row-track">' + bar(mine, sorted, mine === null ? '—' : zToIndex(mine).toFixed(0)) + '</div>' +
           '<div class="cat-row-weight"><input type="range" class="wslider" min="0" max="100" step="1" value="' + wt + '" data-cat="' + esc(cat) + '" aria-label="' + esc(cat) + ' weight"><div class="wval">' + wt + '%</div></div></div>';
    });
    h += '<div class="reset-row"><span class="spacer"></span><button type="button" class="weights-reset">Reset</button></div>';
    var cf = function(rz){ return compositeZ(rz, pos, w); }, cs = sortedScores(cf), mc = cf(selfZ);
    var tier = mc === null ? '—' : tierFromPct(pctOf(cs, mc));
    h += '<div class="composite-block"><div class="composite-title">Composite score</div><div class="cat-row composite-row"><div class="cat-row-label"></div><div class="cat-row-track">' +
         bar(mc, cs, mc === null ? '—' : zToIndex(mc).toFixed(0)) + '</div><div class="composite-tier">' + tier + '</div></div><div class="tier-scope">Tier is relative to the ' + (pos === 'D' ? 'defenders' : 'forwards') + ' in this comparison group.</div></div>';
    h += '<button type="button" class="note-toggle" aria-expanded="' + S.noteOpen + '"><span>Details</span><span class="meta-chevron">▾</span></button>' +
         '<div class="summary-note' + (S.noteOpen ? '' : ' collapsed') + '">Score is an index centred on 50 for this comparison group (~15 points per standard deviation), built from z-scores within the group and position. By rank within that group, Tier 1 is the top 10%, Tier 2 the next 25%, Tier 3 the next 45% and Tier 4 the bottom 20%. A tier describes this comparison only and changes with the group chosen. Tiers are the honest resolution here — sample sizes support separating groups, not exact ranks.</div>';
    return h;
  }

  function listHtml(pool, self, pos){
    var fm = flat(pos), rows;
    var h = '<div id="hcListSec"><button type="button" class="fulllist-toggle" id="hcListT" aria-expanded="' + S.listOpen + '"><span>Full list of players</span><span class="fulllist-chevron">▾</span></button>';
    h += '<div class="fulllist-table-wrap" style="display:' + (S.listOpen ? 'block' : 'none') + '">';
    if(S.view === 'composite'){
      var zt = buildZ(pool, pos), w = weights[pos];
      var sc = pool.map(function(r){ return { r: r, z: compositeZ(zt.get(r) || {}, pos, w) }; });
      sc.sort(function(a, b){ if(a.z === null && b.z === null) return 0; if(a.z === null) return 1; if(b.z === null) return -1; return b.z - a.z; });
      var sz = sc.filter(function(e){ return e.z !== null; }).map(function(e){ return e.z; }).sort(function(a, b){ return a - b; });
      h += '<table><thead><tr><th>Name</th><th class="hc-team">Team</th><th>Score</th><th>Tier</th></tr></thead><tbody>';
      sc.slice(0, 400).forEach(function(e){ h += '<tr class="' + (e.r === self ? 'active-player' : '') + '">' + nameCell(e.r) + '<td class="hc-team">' + esc(D.meta.teams[e.r.ti]) + '</td><td>' + (e.z === null ? '—' : zToIndex(e.z).toFixed(0)) + '</td><td>' + (e.z === null ? '—' : tierFromPct(pctOf(sz, e.z))) + '</td></tr>'; });
      h += '</tbody></table>';
    } else {
      var sc2 = S.sortCol, di = fm.findIndex(function(m){ return m === M.possTime; });
      if(sc2 === null) sc2 = di === -1 ? -1 : di;
      if(sc2 >= fm.length) sc2 = -1;
      rows = pool.slice().sort(function(a, b){
        if(sc2 === -1) return D.players[a.pi].name.localeCompare(D.players[b.pi].name) * S.sortDir;
        var m = fm[sc2], va = m.val(a), vb = m.val(b), na = isNaN(va), nb = isNaN(vb);
        if(na && nb) return 0; if(na) return 1; if(nb) return -1;
        return (m.higher ? vb - va : va - vb) * S.sortDir;
      });
      var arrow = function(i){ return sc2 !== i ? '<span class="sort-arrow"></span>' : '<span class="sort-arrow active">' + (S.sortDir === 1 ? '▲' : '▼') + '</span>'; };
      h += '<table><thead><tr><th class="sortable" data-col="-1">Name' + arrow(-1) + '</th><th class="hc-team">Team</th>';
      fm.forEach(function(m, i){ h += '<th class="sortable" data-col="' + i + '">' + m.label + arrow(i) + '</th>'; });
      h += '</tr></thead><tbody>';
      rows.slice(0, 400).forEach(function(r){
        h += '<tr class="' + (r === self ? 'active-player' : '') + '">' + nameCell(r) + '<td class="hc-team">' + esc(D.meta.teams[r.ti]) + '</td>';
        fm.forEach(function(m){ h += '<td>' + fmt(m.val(r), m) + '</td>'; });
        h += '</tr>';
      });
      h += '</tbody></table>';
    }
    if(pool.length > 400) h += '<div class="compare-note">Showing the first 400 of ' + pool.length + '.</div>';
    return h + '</div></div>';
  }
  function nameCell(r){
    var p = D.players[r.pi];
    return '<td><button type="button" class="player-link" data-pk="' + esc(p.pk) + '">' + esc(p.name) + '</button></td>';
  }

  // ---------------- events (delegated; #hubCard content is re-rendered) ----------------
  function bind(){
    var c = el(); if(!c || c._hcBound) return; c._hcBound = true;
    c.addEventListener('change', function(e){
      var t = e.target;
      if(t.name === 'hcts'){ S.sel = parseInt(t.value, 10); S.grad.clear(); render(); return; }
      if(t.id === 'hcBasis'){ S.basis = t.value; render(); return; }
      if(t.id === 'hcView'){ S.view = t.value; render(); return; }
      if(t.closest && t.closest('#hcGradPanel') && t.type === 'checkbox'){
        if(t.checked) S.grad.add(t.value); else S.grad.delete(t.value);
        render(); var b = document.getElementById('hcGradBtn'), pn = document.getElementById('hcGradPanel');
        if(pn){ pn.classList.add('open'); b.setAttribute('aria-expanded', 'true'); }
      }
    });
    c.addEventListener('input', function(e){
      var sl = e.target.closest('.wslider'); if(!sl || !S.last) return;
      rebalance(S.last.pos, sl.dataset.cat, parseFloat(sl.value)); render();
    });
    c.addEventListener('click', function(e){
      var t = e.target;
      var ld = t.closest('.hc-load');
      if(ld){ e.preventDefault(); if(S.last || S.tss[S.sel]){ var sf = S.tss[S.sel]; S.forced.add(lowKey(sf)); S.open = true; render(); } return; }
      if(t.closest('#hcHead')){ S.open = !S.open; el().classList.toggle('open', S.open); return; }
      if(t.closest('#hcMetaT')){ S.metaOpen = !S.metaOpen; render(); return; }
      if(t.closest('#hcGradBtn')){ var pn = document.getElementById('hcGradPanel'), o = pn.classList.toggle('open'); document.getElementById('hcGradBtn').setAttribute('aria-expanded', String(o)); return; }
      if(t.closest('.grad-clear')){ S.grad.clear(); render(); return; }
      if(t.closest('.note-toggle')){ S.noteOpen = !S.noteOpen; render(); return; }
      if(t.closest('.weights-reset')){ if(S.last) weights[S.last.pos] = Object.assign({}, DEFAULT_WEIGHTS[S.last.pos]); render(); return; }
      if(t.closest('#hcListT')){ S.listOpen = !S.listOpen; render(); return; }
      var th = t.closest('th.sortable');
      if(th){ var i = parseInt(th.dataset.col, 10); if(S.sortCol === i) S.sortDir = -S.sortDir; else { S.sortCol = i; S.sortDir = 1; } render(); return; }
      var pl = t.closest('.player-link');
      if(pl) openPk(pl.dataset.pk, true);
    });
    document.addEventListener('click', function(e){
      if(e.target.closest && e.target.closest('.grad-filter')) return;
      var pn = document.getElementById('hcGradPanel'); if(pn) pn.classList.remove('open');
    });
  }

  function tssFor(idx){
    return (D.byPlayer.get(idx) || [])
      .sort(function(a, b){ return (a.thin ? 1 : 0) - (b.thin ? 1 : 0) || b.si - a.si || b.gp - a.gp; });
  }
  function openIdx(idx, keepSeason){
    var tss = tssFor(idx);
    if(!tss.length){ hide(); return false; }
    var prev = S.last && S.last.self;
    S.idx = idx; S.tss = tss; S.sel = 0; S.grad.clear(); if(!keepSeason && !S.keepOpenOnce) S.open = false; S.keepOpenOnce = false;
    if(keepSeason && prev){ var j = tss.findIndex(function(r){ return r.si === prev.si; }); if(j >= 0) S.sel = j; }
    bind(); setVisible(true); render(); return true;
  }
  function openPk(pk, fromList){
    var idx = D.pkIdx.get(pk); if(idx == null) return;
    var m = masterMap().get(pk);
    // players who are in master get the full PlayerView card too (which re-opens this card)
    if(m && fromList && typeof cfg.selectMasterPlayer === 'function'){ S.keepOpenOnce = true; cfg.selectMasterPlayer(m); return; }
    openIdx(idx, true);
  }

  window.HubCard = {
    init: function(o){ cfg = Object.assign(cfg, o || {}); masterByPk = null; },
    show: function(master){
      var my = ++token, pk = String(master && master.PersonKey || '').trim().toLowerCase();
      masterByPk = null;
      if(!pk){ hide(); return Promise.resolve(false); }
      return load().then(function(){
        if(my !== token) return false;
        var idx = D.pkIdx.get(pk); if(idx == null){ setVisible(false); return false; }
        S.last = null; return openIdx(idx, false);
      }).catch(function(err){ console.error('HubCard:', err); if(my === token) setVisible(false); return false; });
    },
    hide: hide,
    refreshLayout: function(){ if(S.idx == null) setVisible(false); }
  };
})();
