/* hubice.js -- two cards at the bottom of the Teams detail view (teamview.html):
     1. "Scouting report": for a coach preparing to play the team -- forwards, defense and goalies with ice time (even strength /
        power play / penalty kill), production, camp level, commitment and birth year; TPE and Hudl merged, with a checkbox per source.
     2. "Game data": one tile per source (TPE n games, Hudl n games); click a tile to see everything that source has.
   Data: hub/hub_toi.json (merged TOI, built by tools/build_hub_hudl.py), hub/hub_hudl.json (full Hudl data); the TPE panel is
   the Team Data presentation from hubdata.js.
   Merge rule: one source per game, TPE first, then Hudl -- never summed across sources. Each hub_toi row carries `mask`
   (which sources hold that team-game: bit 1 TPE, 2 Hudl); with sources E switched on a row counts when its source is the
   lowest-numbered source in (mask AND E).
   Team match: the Hub teams (for the season) holding the roster's personkeys. Position: master.json first, then the row's. */
(function(){
  'use strict';
  var cfg = { base: '', getMaster: function(){ return {}; } };
  var TOI = null, TOIP = null, HUD = null, HUDP = null, token = 0, ptoken = 0;
  var ST = {};                 // per team|season: { on:{tpe,hudl}, tile, v:{pos,sel,tot} }
  var cur = null;              // { el, team, season, key, roster:Set }
  var LBL = { tpe: 'TPE', hudl: 'Hudl' };

  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"]/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function clock(s){ s = Math.round(s || 0); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
  function fetchJson(f, tries){
    tries = tries || 3;
    return fetch(cfg.base + f, { cache: 'no-cache' }).then(function(r){ if(!r.ok) throw new Error(f + ' ' + r.status); return r.json(); }).catch(function(err){
      if(tries <= 1) throw err;
      return new Promise(function(res){ setTimeout(res, 700 * (4 - tries)); }).then(function(){ return fetchJson(f, tries - 1); });
    });
  }
  function loadToi(){
    return TOIP || (TOIP = fetchJson('hub_toi.json').then(function(j){
      j.by = new Map();
      j.rows.forEach(function(r){ var k = r[1] + '|' + r[0], a = j.by.get(k); if(!a){ a = []; j.by.set(k, a); } a.push(r); });
      j.gby = new Map();
      (j.goalies || []).forEach(function(r){ var k = r[1] + '|' + r[0], a = j.gby.get(k); if(!a){ a = []; j.gby.set(k, a); } a.push(r); });
      return (TOI = j);
    }).catch(function(e){ TOIP = null; throw e; }));
  }
  function loadHudl(){
    return HUDP || (HUDP = fetchJson('hub_hudl.json').then(function(j){
      j.by = new Map(); var h = {}; j.header.forEach(function(c, i){ h[c] = i; }); j.h = h;
      j.rows.forEach(function(r){ var k = r[h.si] + '|' + r[h.ti], a = j.by.get(k); if(!a){ a = []; j.by.set(k, a); } a.push(r); });
      return (HUD = j);
    }).catch(function(e){ HUDP = null; throw e; }));
  }

  // Roster overlap per Hub team for this season: Map ti -> number of roster players with rows there.
  function overlaps(by, pkOf, si, roster, keep){
    var tally = new Map();
    by.forEach(function(rows, k){
      var p = k.split('|'); if(+p[0] !== si) return;
      var seen = new Set();
      rows.forEach(function(r){ if(keep && !keep(r)) return; var pk = pkOf(r); if(roster.has(pk)) seen.add(pk); });
      if(seen.size >= 3) tally.set(+p[1], seen.size);
    });
    return tally;
  }
  // The single best-matching team (most roster players) among those that pass ok(ti); -1 if none. Sibling squads that share
  // players (16U / 19U Prep) are never merged: at most one team per source.
  function bestTeam(tally, ok){
    var best = -1, bc = 0;
    tally.forEach(function(c, ti){ if(ok(ti) && c > bc){ bc = c; best = ti; } });
    return best;
  }
  function posOf(pk, fallback){
    var m = cfg.getMaster() || {}, mm = m[pk], p = mm ? String(mm.Position || '').trim().toUpperCase() : '';
    return (p === 'F' || p === 'D' || p === 'G') ? p : fallback;
  }
  function nameOf(pk, fallback){ var mm = (cfg.getMaster() || {})[pk]; return mm && mm.Name ? mm.Name : fallback; }

  // ---------------- merge: one source per game ----------------
  function iceHtml(){
    var c = cur, st = ST[c.key]; c.scout = null; c.chips = '';
    if(!TOI) return '<div class="ht-note">Loading ice-time data…</div>';
    var si = TOI.seasons.indexOf(String(c.season).replace('-', '–'));
    // one team per source: the Hub team whose rows FROM THAT SOURCE hold most of the roster (a club can run two squads that
    // one platform files under the same name and another under different names; counting every source's rows would pick the wrong one)
    var pick = [-1, -1], cand = [];
    if(si >= 0) [0, 1].forEach(function(s2){
      var tl = overlaps(TOI.by, function(r){ return r[2]; }, si, c.roster, function(r){ return r[5] === s2; });
      pick[s2] = bestTeam(tl, function(ti){ var g = TOI.games[ti + '|' + si]; return g && g[s2] > 0; });
      if(pick[s2] >= 0 && cand.indexOf(pick[s2]) < 0) cand.push(pick[s2]);
    });
    c.cand = cand; c.si = si;
    var cnt = [0, 0];
    [0, 1].forEach(function(s2){ if(pick[s2] >= 0) cnt[s2] = TOI.games[pick[s2] + '|' + si][s2]; });
    c.cnt = cnt;
    if(!cand.length || (!cnt[0] && !cnt[1])) return '<div class="ht-note">No ice-time data for this team in ' + esc(c.season) + ' (TPE or Hudl).</div>';
    var E = (st.on.tpe && cnt[0] ? 1 : 0) | (st.on.hudl && cnt[1] ? 2 : 0);
    var chips = ['tpe', 'hudl'].map(function(k, i){
      var n = cnt[i];
      return '<label class="hi-src' + (n ? '' : ' hi-off') + '"><input type="checkbox" name="hiSrc" value="' + k + '"' + (st.on[k] && n ? ' checked' : '') + (n ? '' : ' disabled') + '>' + LBL[k] + ' <b>' + n + '</b></label>';
    }).join('');
    var by = new Map();
    cand.forEach(function(ti){
      (TOI.by.get(si + '|' + ti) || []).forEach(function(r){
        var src = r[5], on = E & r[6];
        if(pick[src] !== ti) return;                       // each source only from its own team
        if(!on || (on & -on) !== (1 << src)) return;
        var pk = r[2], o = by.get(pk);
        if(!o){ o = { pk: pk, name: nameOf(pk, r[3]), pos: posOf(pk, r[4]), gp: 0, toi: 0, sh: 0, pp: 0, pk2: 0, g: 0, a: 0, sog: 0, xf: 0, xa: 0, xn: 0, ros: c.roster.has(pk) }; by.set(pk, o); }
        o.gp += r[7]; o.toi += r[8]; o.sh += r[9]; o.pp += r[10]; o.pk2 += r[11]; o.g += r[12] || 0; o.a += r[13] || 0; o.sog += r[14] || 0;
        if(r.length > 17){ o.xf += r[15] || 0; o.xa += r[16] || 0; o.xn += r[17] || 0; }      // on-ice expected goals for / against, and the games that carry them
      });
    });
    var all = Array.from(by.values()).filter(function(o){ return o.gp > 0 && (o.pos === 'F' || o.pos === 'D'); });
    all.forEach(function(o){ o.avg = o.toi / o.gp; });
    // goalies, same rule (one source per game, each source only from its own team)
    var gl = new Map();
    cand.forEach(function(ti){
      (TOI.gby.get(si + '|' + ti) || []).forEach(function(r){
        var src = r[4], on = E & r[5];
        if(pick[src] !== ti || !on || (on & -on) !== (1 << src)) return;
        var pk = r[2], o = gl.get(pk);
        if(!o){ o = { pk: pk, name: nameOf(pk, r[3]), gp: 0, toi: 0, sa: 0, ga: 0, td: 0, ros: c.roster.has(pk) }; gl.set(pk, o); }
        o.gp += r[6]; o.toi += r[7]; o.sa += r[8]; o.ga += r[9]; o.td += r[10];
      });
    });
    c.scout = { sk: all, gl: Array.from(gl.values()).filter(function(o){ return o.gp > 0; }), hasProd: TOI.header.length > 12, hasXg: TOI.header.length > 17,
                games: all.reduce(function(m, o){ return Math.max(m, o.gp); }, 0) };
    c.chips = '<div class="hi-ctl">' + chips + '' + (c.scout.games > 0 && c.scout.games < 5 ? '<span class="hi-hint hi-warn" style="font-weight:700;color:#cc5500">Note: &lt;5 games total across TPE/Hudl/49ing</span>' : '<span class="hi-hint">one source per game, TPE first</span>') + '</div>';
    return '';
  }
  function renderIce(){
    renderScout(iceHtml());
    renderTiles();
  }

  // ---------------- card 1: Scouting report ----------------
  function ord(n){ var t = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (t[(v - 20) % 10] || t[v] || t[0]); }
  function infoOf(pk){ return (cur.info && cur.info(String(pk).toLowerCase())) || null; }
  function tagsHtml(pk){
    var i = infoOf(pk); if(!i) return '';
    return (i.camp ? i.camp : '') + (i.commit ? '<span class="commit sc-commit">' + esc(i.commit) + '</span>' : '');
  }
  // Highlight thresholds (met or beaten, compared on the one-decimal value shown, so a 3.0 that displays as 3.0 is blue): forwards on shots and points per game, defense on points per game only.
  var XMIN = 5, XHOT = 0.05;      // on-ice chances: games needed before a percentage is shown; points above the team figure that get highlighted
  var THREAT = { F: { sh: 3, pts: 0.8 }, D: { sh: 3, pts: 0.5 } };
  function scoutHtml(){
    var S = cur.scout; if(!S) return '<div class="ht-note">No game data for this team in ' + esc(cur.season) + ' (TPE or Hudl).</div>';
    var P = S.hasProd, sk = S.sk;
    if(!sk.length && !S.gl.length) return '<div class="ht-note">No game data in this view. Tick a source above.</div>';
    // every count is a per-game rate: we don't hold all of a team's games, so totals would mislead
    sk.forEach(function(o){ o.gG = o.g / o.gp; o.aG = o.a / o.gp; o.ptsG = (o.g + o.a) / o.gp; o.ppT = o.pp / o.gp; o.pkT = o.pk2 / o.gp; o.sogG = o.sog / o.gp; });
    var X = !!S.hasXg && P;
    var tF = 0, tA = 0;
    sk.forEach(function(o){ o.xs = (X && o.xn >= XMIN && o.xf + o.xa > 0) ? o.xf / (o.xf + o.xa) : null; if(o.xn >= XMIN){ tF += o.xf; tA += o.xa; } });
    var teamX = (X && tF + tA > 0) ? tF / (tF + tA) : null;
    var maxT = Math.max.apply(null, [1].concat(sk.map(function(o){ return o.avg; })));
    function jersey(pk){ return esc(cur.jer.get(String(pk).toLowerCase()) || ''); }
    function table(p, title){
      var l = sk.filter(function(o){ return o.pos === p; }).sort(function(a, b){ return (a.gp < 3) - (b.gp < 3) || b.avg - a.avg || a.name.localeCompare(b.name); });
      if(!l.length) return '';
      var TH = THREAT[p];
      function hot(on){ return on ? ' sc-hot' : ''; }
      var cols = [34, 168, 0].concat(P ? [54, 54, 58, 80] : []).concat(X ? [66] : []).concat([74, 130, 56]);
      return '<div class="sc-sec"><h3>' + title + '</h3><div class="sc-scroll"><table class="sc-tbl"><colgroup>' + cols.map(function(w){ return '<col' + (w ? ' style="width:' + w + 'px"' : '') + '>'; }).join('') + '</colgroup>' +
        '<thead><tr><th class="sc-hnum">#</th><th class="sc-hname">Player</th><th>Ice time / game</th>' +
        (P ? '<th class="num">G/g</th><th class="num">A/g</th><th class="num">Pts/g</th><th class="num">Shots/g</th>' : '') + (X ? '<th class="num sc-xg" title="Team\'s share of scoring chances while player is on the ice.">xGF%</th>' : '') + '<th>Camp</th><th>Commit</th><th class="num">Year</th></tr></thead><tbody>' + l.map(function(o){
          var i = infoOf(o.pk), es = Math.max(0, o.toi - o.pp - o.pk2) / o.gp;
          var tip = o.name + ': ' + o.gp + ' game' + (o.gp === 1 ? '' : 's') + ' · ' + o.g + ' G, ' + o.a + ' A, ' + o.sog + ' shots · even strength ' + clock(es) + ', power play ' + clock(o.ppT) + ', penalty kill ' + clock(o.pkT) + (o.ros ? '' : ' · not on the Teams-page roster');
          return '<tr class="' + (o.gp < 3 ? 'hi-thin ' : '') + (o.ros ? '' : 'hi-unm') + '" title="' + esc(tip) + '"><td class="hi-j sc-jn">' + jersey(o.pk) + '</td><td class="sc-pn">' + esc(o.name) + '</td>' +
            '<td class="sc-tt"><div class="sc-ttw"><span class="hi-bar sc-bar"><span class="hi-es" style="width:' + (100 * es / maxT).toFixed(1) + '%"></span><span class="hi-pp" style="width:' + (100 * o.ppT / maxT).toFixed(1) + '%"></span><span class="hi-pk" style="width:' + (100 * o.pkT / maxT).toFixed(1) + '%"></span></span><span class="hi-v">' + clock(o.avg) + '</span></div></td>' +
            (P ? '<td class="num">' + o.gG.toFixed(1) + '</td><td class="num">' + o.aG.toFixed(1) + '</td><td class="num' + hot(+o.ptsG.toFixed(1) >= TH.pts) + '">' + o.ptsG.toFixed(1) + '</td><td class="num' + hot(TH.sh != null && +o.sogG.toFixed(1) >= TH.sh) + '">' + o.sogG.toFixed(1) + '</td>' : '') +
            (X ? '<td class="num' + hot(o.xs != null && teamX != null && o.xs - teamX >= XHOT) + '">' + (o.xs != null ? Math.round(100 * o.xs) + '%' : '–') + '</td>' : '') +
            '<td>' + (i && i.camp ? i.camp : '') + '</td><td>' + (i && i.commit ? '<span class="commit sc-commit">' + esc(i.commit) + '</span>' : '') + '</td><td class="num sc-cl">' + esc(i && i.yob ? i.yob : '') + '</td></tr>';
        }).join('') + '</tbody></table></div></div>';
    }
    var tot = S.gl.reduce(function(a, g){ return a + g.toi; }, 0), top = S.gl.slice().sort(function(a, b){ return b.toi - a.toi; })[0];
    var gcols = [34, 168, 0, 54, 54, 58, 80].concat(X ? [66] : []).concat([74, 130, 56]);     // same grid as the skater tables (with production) so camp / commit / year line up
    var glH = !S.gl.length ? '<div class="sc-sec"><h3>Goalies</h3><div class="ht-note">No goalie data in this view.</div></div>' :
      '<div class="sc-sec"><h3>Goalies</h3><div class="sc-scroll"><table class="sc-tbl"><colgroup>' + gcols.map(function(w){ return '<col' + (w ? ' style="width:' + w + 'px"' : '') + '>'; }).join('') + '</colgroup>' +
      '<thead><tr><th class="sc-hnum">#</th><th class="sc-hname">Player</th><th></th><th class="num">SV%</th><th class="num">GA/60</th><th class="num">SA/60</th><th class="num">Min</th>' + (X ? '<th></th>' : '') + '<th>Camp</th><th>Commit</th><th class="num">Year</th></tr></thead><tbody>' +
      S.gl.slice().sort(function(a, b){ return b.toi - a.toi; }).map(function(g){
        var sv = g.sa > 0 ? 1 - g.ga / g.sa : NaN, gaa = g.td > 0 ? g.ga * 3600 / g.td : NaN, saa = g.td > 0 ? g.sa * 3600 / g.td : NaN, thin = g.sa < 40, i = infoOf(g.pk);
        var note = [g === top && S.gl.length > 1 ? 'most minutes' : '', thin && !isNaN(sv) ? 'small sample' : ''].filter(Boolean).join(' · ');
        return '<tr class="' + (thin ? 'hi-thin ' : '') + (g.ros ? '' : 'hi-unm') + '" title="' + esc(g.name + ': ' + g.gp + ' game' + (g.gp === 1 ? '' : 's') + ', ' + g.sa + ' shots against, ' + g.ga + ' goals against') + '"><td class="hi-j sc-jn">' + jersey(g.pk) + '</td><td class="sc-pn">' + esc(g.name) + '</td>' +
          '<td class="sc-gnote">' + esc(note) + '</td><td class="num">' + (isNaN(sv) ? '–' : sv.toFixed(3).replace(/^0/, '')) + '</td><td class="num">' + (isNaN(gaa) ? '–' : gaa.toFixed(2)) + '</td><td class="num">' + (isNaN(saa) ? '–' : saa.toFixed(1)) + '</td><td class="num">' + Math.round(100 * g.toi / (tot || 1)) + '%</td>' + (X ? '<td></td>' : '') +
          '<td>' + (i && i.camp ? i.camp : '') + '</td><td>' + (i && i.commit ? '<span class="commit sc-commit">' + esc(i.commit) + '</span>' : '') + '</td><td class="num sc-cl">' + esc(i && i.yob ? i.yob : '') + '</td></tr>';
      }).join('') + '</tbody></table></div></div>';
    var foot = '<div class="hi-foot"><span class="hi-k hi-es"></span>even strength <span class="hi-k hi-pp"></span><span class="lg-f">power play</span><span class="lg-s">PP</span> <span class="hi-k hi-pk"></span><span class="lg-f">penalty kill</span><span class="lg-s">PK</span> &middot; <span class="sc-hot" title="Forwards: over ' + THREAT.F.sh + ' shots or ' + THREAT.F.pts + ' points per game. Defense: over ' + THREAT.D.sh + ' shots or ' + THREAT.D.pts + ' points per game.">highlight</span> = threat' + (X ? ' &middot; xGF% = team\'s share of scoring chances while player is on the ice &middot; TPE and Hudl use different models' : '') + (P ? '' : ' &middot; production not in this data build yet') + '</div>';
    return table('F', 'Forwards') + table('D', 'Defense') + foot + glH;
  }
  function renderScout(msg){
    var box = cur && cur.el.querySelector('#hiScBody'); if(!box) return;
    box.innerHTML = msg || (cur.chips + scoutHtml());
    var sub = cur.el.querySelector('#hiScSub');
    if(sub) sub.textContent = cur.season + (cur.scout && cur.scout.games >= 5 ? ' · ' + cur.scout.games + ' games' : '');
  }

  // ---------------- card 2: Game data ----------------
  function renderTiles(){
    var box = cur && cur.el.querySelector('#hiTiles'); if(!box) return;
    var st = ST[cur.key], cnt = cur.cnt || [0, 0];
    box.innerHTML = ['tpe', 'hudl'].map(function(k, i){
      return '<button type="button" class="hi-tile' + (st.tile === k ? ' active' : '') + (cnt[i] ? '' : ' hi-off') + '" data-tile="' + k + '"' + (cnt[i] ? '' : ' disabled') + '><span class="hi-tn">' + LBL[k] + '</span><span class="hi-tc">' + (TOI ? cnt[i] : '–') + '</span><span class="hi-ts">games</span></button>';
    }).join('');
  }
  function renderPanel(){
    var p = cur && cur.el.querySelector('#hiPanel'); if(!p) return;
    var st = ST[cur.key], my = ++ptoken;
    p.innerHTML = '';
    if(!st.tile) return;
    if(st.tile === 'tpe'){
      var box = document.createElement('div'); box.id = 'hiTpe'; p.appendChild(box);
      var A = window.HubTeam && window.HubTeam.api;
      if(!A || !window.HubData){ box.innerHTML = '<div class="ht-note">TPE panel unavailable.</div>'; return; }
      box.innerHTML = '<div class="ht-note">Loading TPE data…</div>';
      A.load().then(function(){
        if(my !== ptoken) return;
        var M = A.matchTeam(cur.team, cur.season);
        if(M.error){ box.innerHTML = '<div class="ht-note">' + esc(M.error) + '</div>'; return; }
        var fresh = document.createElement('div'); fresh.className = 'hi-tpe'; box.innerHTML = ''; box.appendChild(fresh);
        window.HubData.mountCard(fresh, { team: { si: M.si, ti: M.ti, name: M.name, games: M.games }, getMaster: cfg.getMaster, jersey: function(pk){ return cur.jer.get(String(pk || '').toLowerCase()) || ''; } });
      }).catch(function(){ if(my === ptoken) box.innerHTML = '<div class="ht-note">TPE data unavailable.</div>'; });
      return;
    }
    p.innerHTML = '<div class="ht-note">Loading Hudl data…</div>';
    loadHudl().then(function(){ if(my === ptoken) { p.innerHTML = '<div class="hi-hudl" id="hiHudl"></div>'; renderHudl(); } })
      .catch(function(){ if(my === ptoken) p.innerHTML = '<div class="ht-note">Hudl data unavailable.</div>'; });
  }

  // Hudl variables: g = value from a data row (r = object), rate = divide by games, fmt: c clock | n number | p percent | d2 two decimals
  var HV = [
    ['Ice time', [['toi', 'Time on ice', 'c', 1, 'toi_seconds'], ['shifts', 'Shifts', 'n', 1, 'shifts'], ['pp', 'Power-play time', 'c', 1, 'pp_toi_seconds'], ['pk', 'Penalty-kill time', 'c', 1, 'pk_toi_seconds']]],
    ['Scoring', [['goals', 'Goals', 'n', 0, 'goals_hudl'], ['points', 'Points', 'n', 0, 'points_hudl'], ['pm', 'Plus / minus', 'n', 0, 'plus_minus']]],
    ['Shots', [['sog', 'Shots on goal', 'n', 1, 'shots_on_goal'], ['att', 'Shot attempts', 'n', 1, 'shot_attempts'], ['miss', 'Missed shots', 'n', 1, 'shots_missed_net'], ['blk', 'Blocked shots', 'n', 1, 'blocked_shots']]],
    ['Possession', [['cf', 'Corsi for', 'n', 1, 'corsi_for'], ['ca', 'Corsi against', 'n', 1, 'corsi_against'], ['cfp', 'Corsi %', 'p', 0, null], ['ff', 'Fenwick for', 'n', 1, 'fenwick_for'], ['fa', 'Fenwick against', 'n', 1, 'fenwick_against'], ['ffp', 'Fenwick %', 'p', 0, null]]],
    ['Expected goals (Hudl model)', [['xg', 'xG', 'd2', 1, 'xg_hudl'], ['xgf', 'On-ice xG for', 'd2', 1, 'xg_on_ice_for'], ['xga', 'On-ice xG against', 'd2', 1, 'xg_on_ice_against']]],
    ['Faceoffs and penalties', [['fow', 'Faceoffs won', 'n', 1, 'faceoffs_won'], ['fop', 'Faceoff %', 'p', 0, null], ['pen', 'Penalties', 'n', 1, 'penalties'], ['pim', 'Penalty minutes', 'd2', 1, 'pim_seconds']]]
  ];
  var HVBY = {}; HV.forEach(function(g){ g[1].forEach(function(v){ HVBY[v[0]] = { id: v[0], label: v[1], fmt: v[2], rate: !!v[3], col: v[4] }; }); });
  function hval(v, o, h, r){
    function g(c){ var x = r[h[c]]; return x == null ? 0 : x; }
    if(v.id === 'cfp'){ var d = g('corsi_for') + g('corsi_against'); return d > 0 ? 100 * g('corsi_for') / d : NaN; }
    if(v.id === 'ffp'){ var d2 = g('fenwick_for') + g('fenwick_against'); return d2 > 0 ? 100 * g('fenwick_for') / d2 : NaN; }
    if(v.id === 'fop'){ var d3 = g('faceoffs_won') + g('faceoffs_lost'); return d3 >= 5 ? 100 * g('faceoffs_won') / d3 : NaN; }
    var x = g(v.col); if(v.id === 'pim') x = x / 60;
    return v.rate ? (o.gp > 0 ? x / o.gp : NaN) : x;
  }
  function hfmt(v, x){
    if(x == null || isNaN(x)) return '–';
    if(v.fmt === 'c') return clock(x);
    if(v.fmt === 'p') return Math.round(x) + '%';
    if(v.fmt === 'd2') return x.toFixed(2);
    return v.rate ? x.toFixed(1) : String(Math.round(x));
  }
  function renderHudl(){
    var box = cur.el.querySelector('#hiHudl'); if(!box || !HUD) return;
    var st = ST[cur.key], V = st.v, h = HUD.h;
    var si = HUD.seasons.indexOf(String(cur.season).replace('-', '–'));
    var cand = [];
    if(si >= 0){ var hb = bestTeam(overlaps(HUD.by, function(r){ return r[h.pk]; }, si, cur.roster), function(){ return true; }); if(hb >= 0) cand.push(hb); }
    var rows = []; cand.forEach(function(ti){ rows = rows.concat(HUD.by.get(si + '|' + ti) || []); });
    if(!rows.length){ box.innerHTML = '<div class="ht-note">No Hudl data for this team in ' + esc(cur.season) + '.</div>'; return; }
    var teamName = HUD.teams[cand[0]] || '';
    var v = HVBY[V.sel] || HVBY.toi, per = v.rate;
    var seg = '<div class="hd-controls"><span class="ht-seg" id="hiPos">' + ['A:All', 'F:F', 'D:D'].map(function(x){ var p = x.split(':'); return '<button type="button" data-p="' + p[0] + '"' + (V.pos === p[0] ? ' class="on"' : '') + '>' + p[1] + '</button>'; }).join('') + '</span></div>';
    var picker = '<div class="ht-picker"><h4>Choose a variable</h4>' + HV.map(function(g){
      return '<div class="ht-cat"><div class="ht-cat-t">' + esc(g[0]) + '</div>' + g[1].map(function(x){ return '<label><input type="radio" name="hiVar" value="' + x[0] + '"' + (x[0] === V.sel ? ' checked' : '') + '>' + esc(x[1]) + '</label>'; }).join('') + '</div>';
    }).join('') + '</div>';
    var pl = V.pos === 'A' ? ['F', 'D'] : [V.pos], TITLE = { F: 'Forwards', D: 'Defense' };
    var charts = pl.map(function(pp){
      var vals = [];
      rows.forEach(function(r){
        var pk = r[h.pk], pos = posOf(pk, r[h.pos]); if(pos !== pp) return;
        var o = { gp: r[h.gp] };
        var x = hval(v, o, h, r); if(isNaN(x)) return;
        vals.push({ v: x, gp: o.gp, name: nameOf(pk, r[h.name]), pk: pk, ros: cur.roster.has(pk) });
      });
      vals.sort(function(a, b){ return b.v - a.v; });
      var head = '<div class="ht-chart-h"><h3>' + esc(teamName) + ' · ' + TITLE[pp] + ' · ' + esc(v.label) + (per ? ' / game' : '') + ' · Hudl</h3></div>';
      if(!vals.length) return '<div class="ht-chart">' + head + '<div class="ht-note">No ' + TITLE[pp].toLowerCase() + ' with this metric.</div></div>';
      var max = vals[0].v, min = vals[vals.length - 1].v, lo = min < 0 ? min : 0, span = (max - lo) || 1;
      return '<div class="ht-chart">' + head + vals.map(function(x){
        return '<div class="ht-bar' + (x.ros ? '' : ' hi-unm') + '" title="' + esc(x.name) + ' · ' + x.gp + ' GP' + (x.ros ? '' : ' · not on the Teams-page roster') + '"><span class="hi-j">' + esc(cur.jer.get(String(x.pk).toLowerCase()) || '') + '</span><span class="ht-bar-n">' + esc(x.name) + '</span><span class="ht-bar-t"><span class="ht-bar-f" style="width:' + (Math.max(0, (x.v - lo) / span) * 100).toFixed(1) + '%"></span></span><span class="ht-bar-v">' + hfmt(v, x.v) + '</span></div>';
      }).join('') + '</div>';
    });
    box.innerHTML = seg + '<div class="hd-layout">' + picker + '<div class="ht-viz hd-chart' + (V.pos === 'A' ? ' hd-multi' : '') + '">' + charts.join('') + '</div></div>';
  }

  // ---------------- shell ----------------
  function shell(){
    return '<div class="card ht-card open ht-sc"><div class="ht-head ht-static"><h2>Scouting report <span class="ht-sub" id="hiScSub"></span></h2></div><div class="ht-body" style="display:block" id="hiScBody"><div class="ht-note">Loading…</div></div></div>' +
      '<div class="card ht-card open ht-gd"><div class="ht-head ht-static"><h2>All game data <span class="ht-sub">click a source to see everything it has</span></h2></div><div class="ht-body" style="display:block"><div class="hi-tiles" id="hiTiles"></div><div id="hiPanel"></div></div></div>';
  }
  function bind(el){
    if(el._hiBound) return; el._hiBound = true;
    el.addEventListener('change', function(e){
      var t = e.target, st = cur && ST[cur.key]; if(!st) return;
      if(t.name === 'hiSrc'){ st.on[t.value] = t.checked; renderIce(); }
      else if(t.name === 'hiVar'){ st.v.sel = t.value; renderHudl(); }
    });
    el.addEventListener('click', function(e){
      var st = cur && ST[cur.key]; if(!st) return;
      var b = e.target.closest('.hi-tile');
      if(b && !b.disabled){ st.tile = st.tile === b.dataset.tile ? null : b.dataset.tile; renderTiles(); renderPanel(); return; }
      b = e.target.closest('#hiPos button');
      if(b){ st.v.pos = b.dataset.p; renderHudl(); }
    });
  }
  window.HubIce = {
    init: function(o){ cfg = Object.assign(cfg, o || {}); },
    show: function(el, team, season, opts){
      var key = team.team + '|' + season;
      if(!ST[key]) ST[key] = { on: { tpe: true, hudl: true }, tile: null, v: { pos: 'A', sel: 'toi' } };
      var roster = new Set(), jer = new Map(); (team.players || []).forEach(function(p){ if(p.pk){ var k = String(p.pk).toLowerCase(); roster.add(k); if(p.n !== undefined && p.n !== null && String(p.n) !== '') jer.set(k, String(p.n)); } });
      cur = { el: el, team: team, season: season, key: key, roster: roster, jer: jer, info: (opts && opts.info) || null, cnt: null, scout: null };
      el.innerHTML = shell(); bind(el);
      renderTiles(); renderPanel();
      var my = ++token;
      loadToi().then(function(){ if(cur && cur.key === key && my === token){ renderIce(); } })
        .catch(function(e){ console.error('HubIce:', e); var b = el.querySelector('#hiScBody'); if(b) b.innerHTML = '<div class="ht-note">Game data unavailable.</div>'; });
    },
    hide: function(){ cur = null; token++; ptoken++; }
  };
})();
