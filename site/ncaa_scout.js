// GENERATED from nepsac/scout.js for the NCAA D1 page (site/ncaa.html); only labels and data paths differ.
/* scout.js -- the Teams page "Scouting report" card (ported from TopShelf's hubice.js, card 1).
   For a coach preparing to play the team: forwards, defense and goalies with ice time (even strength / power play / penalty kill),
   production, camp level, commitment and birth year; TPE, Hudl and 49ing merged, with a checkbox per source.
   49ing is only loaded for its customer schools (tools/add_49ing_scout.py): ice time and shots, no goals / assists / xG / goalies.
   Data: data/scout_toi.json -- the NEPSAC slice of TopShelf's hub_toi.json (tools/build_scout.py; re-run after each hub rebuild).
   Merge rule: one source per game, TPE first, then Hudl, then 49ing -- never summed across sources.
   Exception, a 49ing customer (opts.first49): 49ing first for ice time and shots; it has no goals / assists / xG / goalies, so
   those still come from TPE, then Hudl, for the same game (merge49, built from the per-game rows). Each row carries `mask`
   (which sources hold that team-game: bit 1 TPE, 2 Hudl, 4 49ing); with sources E switched on a row counts when its source is the
   lowest-numbered source in (mask AND E).
   Team match: the hub team (for the season) holding the most of the roster's personkeys, per source. Position: master.json first. */
(function(){
  'use strict';
  var cfg = { base: '', getMaster: function(){ return {}; } };
  var TOI = null, TOIP = null, PG = null, PGP = null, token = 0;
  var ST = {};                 // per team|season: { on:{tpe,hudl,49ing} }
  var cur = null;              // { el, team, season, key, roster:Set }
  var LBL = { tpe: 'TPE', hudl: 'Hudl', '49ing': '49ing' };
  var SRCS = ['tpe', 'hudl', '49ing'];        // index = source code in the data
  var CLUB = /\b(U1\d|1\dU|U2\d|2\dU|AAA?|T1)\b/i;     // a club squad (age tag / tier), never a school team, even if it holds a few of the school's players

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
    return TOIP || (TOIP = fetchJson('scout_toi.json').then(function(j){
      j.by = new Map();
      j.rows.forEach(function(r){ var k = r[1] + '|' + r[0], a = j.by.get(k); if(!a){ a = []; j.by.set(k, a); } a.push(r); });
      j.gby = new Map();
      (j.goalies || []).forEach(function(r){ var k = r[1] + '|' + r[0], a = j.gby.get(k); if(!a){ a = []; j.gby.set(k, a); } a.push(r); });
      return (TOI = j);
    }).catch(function(e){ TOIP = null; throw e; }));
  }
  // Per-game rows (data/scout_games.json), loaded the first time a game is unticked.
  function loadPg(){
    return PGP || (PGP = fetchJson('scout_games.json').then(function(j){ return (PG = j); }).catch(function(e){ PGP = null; throw e; }));
  }
  // Rows of one NEPSAC-captured team-season rebuilt from the ticked games only (same layout as the aggregate rows).
  function aggPg(ti, si, off){
    var d = (PG.games || {})[ti + '|' + si] || {}, m = new Map(), gm = new Map();
    ((TOI.glist || {})[ti + '|' + si] || []).forEach(function(x){
      if(off[x[0]]) return; var g = d[x[0]]; if(!g) return;
      g.r.forEach(function(v){
        var k = v[0] + '|' + v[3] + '|' + g.m + '|' + v[2], a = m.get(k);
        if(!a){ a = [ti, si, v[0], v[1], v[2], v[3], g.m, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]; m.set(k, a); }
        a[7]++; a[8] += v[4]; a[9] += v[5]; a[10] += v[6]; a[11] += v[7]; a[12] += v[8]; a[13] += v[9]; a[14] += v[10];
        if(v[11] != null && v[12] != null){ a[15] += v[11]; a[16] += v[12]; a[17]++; }
      });
      g.g.forEach(function(v){
        var k = v[0] + '|' + v[2] + '|' + g.m, a = gm.get(k);
        if(!a){ a = [ti, si, v[0], v[1], v[2], g.m, 0, 0, 0, 0, 0]; gm.set(k, a); }
        a[6]++; a[7] += v[3]; a[8] += v[4]; a[9] += v[5]; a[10] += v[3];
      });
    });
    return { r: Array.from(m.values()), g: Array.from(gm.values()) };
  }
  // 49ing customer: game by game, ice time and shots from 49ing if it holds the game (else TPE, then Hudl);
  // goals / assists / xG and goalies from TPE, then Hudl. ok = bit mask of the sources switched on for this team.
  // Same row layout as the aggregates, plus [18] = games carrying goals / assists.
  function merge49(ti, si, off, ok){
    var d = (PG.games || {})[ti + '|' + si] || {}, m = new Map(), gm = new Map();
    function has(rows, col, s){ return ((ok >> s) & 1) && rows.some(function(v){ return v[col] === s; }); }
    function row(v){
      var a = m.get(v[0]);
      if(!a){ a = [ti, si, v[0], v[1], v[2], 2, 7, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]; m.set(v[0], a); }
      return a;
    }
    ((TOI.glist || {})[ti + '|' + si] || []).forEach(function(x){
      if(off[x[0]]) return; var g = d[x[0]]; if(!g) return;
      var ice = [2, 0, 1].filter(function(s){ return has(g.r, 3, s); })[0];
      var prod = [0, 1].filter(function(s){ return has(g.r, 3, s); })[0];
      var net = [0, 1].filter(function(s){ return has(g.g, 2, s); })[0];
      g.r.forEach(function(v){
        if(v[3] === ice){ var a = row(v); a[7]++; a[8] += v[4]; a[9] += v[5]; a[10] += v[6]; a[11] += v[7]; a[14] += v[10]; }
        if(v[3] === prod){ var b = row(v); b[12] += v[8]; b[13] += v[9]; b[18]++; if(v[11] != null && v[12] != null){ b[15] += v[11]; b[16] += v[12]; b[17]++; } }
      });
      g.g.forEach(function(v){
        if(v[2] !== net) return;
        var k = v[0], a = gm.get(k);
        if(!a){ a = [ti, si, v[0], v[1], v[2], 7, 0, 0, 0, 0, 0]; gm.set(k, a); }
        a[6]++; a[7] += v[3]; a[8] += v[4]; a[9] += v[5]; a[10] += v[3];
      });
    });
    return { r: Array.from(m.values()), g: Array.from(gm.values()) };
  }
  function gameLabel(x){
    var mo = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'], d = String(x[1]).split('-');
    return mo[+d[1] - 1] + ' ' + +d[2] + ' · ' + (x[3] ? 'vs ' : 'at ') + x[2] + ' (' + (x[4] > x[5] ? 'W' : x[4] < x[5] ? 'L' : 'T') + ' ' + x[4] + '-' + x[5] + ')';
  }
  // Roster overlap per Hub team for this season: Map ti -> number of roster players with rows there.
  function overlaps(by, pkOf, si, roster, keep){
    var tally = new Map();
    by.forEach(function(rows, k){
      var p = k.split('|'); if(+p[0] !== si) return;
      var seen = new Set(), all = new Set();
      rows.forEach(function(r){ if(keep && !keep(r)) return; var pk = pkOf(r); all.add(pk); if(roster.has(pk)) seen.add(pk); });
      // a real match is mostly this roster: a club team that happens to hold a few of the players (a school player's club squad) is not the school
      if(seen.size >= 3 && seen.size >= 0.4 * all.size) tally.set(+p[1], seen.size);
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
    if(!TOI) return '<div class="sc-note">Loading ice-time data…</div>';
    var si = TOI.seasons.indexOf(String(c.season).replace('-', '–'));
    // one team per source: the Hub team whose rows FROM THAT SOURCE hold most of the roster (a club can run two squads that
    // one platform files under the same name and another under different names; counting every source's rows would pick the wrong one)
    var pick = [-1, -1, -1], cand = [];
    if(si >= 0) [0, 1, 2].forEach(function(s2){
      var tl = overlaps(TOI.by, function(r){ return r[2]; }, si, c.roster, function(r){ return r[5] === s2; });
      pick[s2] = bestTeam(tl, function(ti){ var g = TOI.games[ti + '|' + si]; return g && g[s2] > 0 && !CLUB.test(TOI.teams[ti] || ''); });
      if(pick[s2] >= 0 && cand.indexOf(pick[s2]) < 0) cand.push(pick[s2]);
    });
    c.cand = cand; c.si = si;
    var glg = []; cand.forEach(function(ti){ ((TOI.glist || {})[ti + '|' + si] || []).forEach(function(x){ glg.push(x.concat([ti])); }); });
    var off = st.off || (st.off = {}), anyOff = glg.some(function(x){ return off[x[0]]; });
    if(anyOff && !PG){ loadPg().then(function(){ if(cur === c) renderIce(); }).catch(function(e){ console.error('NepScout:', e); }); return '<div class="sc-note">Loading…</div>'; }
    c.glist = glg.map(function(x){ return x[0]; });
    var PGR = {};      // ti -> rebuilt rows, only for teams where a game is unticked
    if(anyOff) cand.forEach(function(ti){ if((TOI.glist || {})[ti + '|' + si]) PGR[ti] = aggPg(ti, si, off); });
    var cnt = [0, 0, 0];
    [0, 1, 2].forEach(function(s2){ if(pick[s2] >= 0) cnt[s2] = TOI.games[pick[s2] + '|' + si][s2]; });
    c.cnt = cnt;
    var cntAll = cnt.slice();
    if(anyOff) [0, 1, 2].forEach(function(s2){ if(pick[s2] >= 0 && PGR[pick[s2]]) cnt[s2] = glg.filter(function(x){ return !off[x[0]] && ((x[6] >> s2) & 1) && x[7] === pick[s2]; }).length; });
    if(!cand.length || (!cntAll[0] && !cntAll[1] && !cntAll[2])) return '<div class="sc-note">No ice-time data for this team in ' + esc(c.season) + ' (TPE or Hudl).</div>';
    var E = SRCS.reduce(function(m, k, i){ return m | (st.on[k] && cnt[i] ? 1 << i : 0); }, 0);
    var chips = SRCS.map(function(k, i){
      var n = cnt[i];
      if(k === '49ing' && !cntAll[i]) return '';      // not a 49ing customer (or no games): no chip
      return '<label class="hi-src' + (n ? '' : ' hi-off') + '"><input type="checkbox" name="hiSrc" value="' + k + '"' + (st.on[k] && n ? ' checked' : '') + (n ? '' : ' disabled') + '>' + LBL[k] + ' <b>' + n + '</b></label>';
    }).join('');
    // 49ing customer with 49ing switched on: that team's rows are rebuilt game by game, 49ing first
    var first49 = !!(c.first49 && (E & 4)), M49 = null;
    if(first49){
      if(!PG){ loadPg().then(function(){ if(cur === c) renderIce(); }).catch(function(e){ console.error('NepScout:', e); }); return '<div class="sc-note">Loading…</div>'; }
      M49 = merge49(pick[2], si, off, [0, 1, 2].reduce(function(m, s){ return m | (pick[s] === pick[2] ? E & (1 << s) : 0); }, 0));
    }
    var by = new Map();
    cand.forEach(function(ti){
      var mg = !!(M49 && ti === pick[2]);
      (mg ? M49.r : PGR[ti] ? PGR[ti].r : (TOI.by.get(si + '|' + ti) || [])).forEach(function(r){
        var src = r[5], on = E & r[6];
        if(!mg && pick[src] !== ti) return;                // each source only from its own team
        if(!mg && (!on || (on & -on) !== (1 << src))) return;
        var pk = r[2], o = by.get(pk);
        if(!o){ o = { pk: pk, name: nameOf(pk, r[3]), pos: posOf(pk, r[4]), gp: 0, toi: 0, sh: 0, pp: 0, pk2: 0, g: 0, a: 0, sog: 0, pn: 0, xf: 0, xa: 0, xn: 0, ros: c.roster.has(pk) }; by.set(pk, o); }
        o.gp += r[7]; o.toi += r[8]; o.sh += r[9]; o.pp += r[10]; o.pk2 += r[11]; o.g += r[12] || 0; o.a += r[13] || 0; o.sog += r[14] || 0;
        o.pn += mg ? r[18] : src !== 2 ? r[7] : 0;         // games that carry goals / assists (49ing does not)
        if(r.length > 17){ o.xf += r[15] || 0; o.xa += r[16] || 0; o.xn += r[17] || 0; }      // on-ice expected goals for / against, and the games that carry them
      });
    });
    var all = Array.from(by.values()).filter(function(o){ return o.gp > 0 && (o.pos === 'F' || o.pos === 'D'); });
    all.forEach(function(o){ o.avg = o.toi / o.gp; });
    // goalies, same rule (one source per game, each source only from its own team)
    var gl = new Map();
    cand.forEach(function(ti){
      var mg = !!(M49 && ti === pick[2]);
      (mg ? M49.g : PGR[ti] ? PGR[ti].g : (TOI.gby.get(si + '|' + ti) || [])).forEach(function(r){
        var src = r[4], on = E & r[5];
        if(!mg && (pick[src] !== ti || !on || (on & -on) !== (1 << src))) return;
        var pk = r[2], o = gl.get(pk);
        if(!o){ o = { pk: pk, name: nameOf(pk, r[3]), gp: 0, toi: 0, sa: 0, ga: 0, td: 0, ros: c.roster.has(pk) }; gl.set(pk, o); }
        o.gp += r[6]; o.toi += r[7]; o.sa += r[8]; o.ga += r[9]; o.td += r[10];
      });
    });
    c.scout = { sk: all, gl: Array.from(gl.values()).filter(function(o){ return o.gp > 0; }), hasProd: TOI.header.length > 12, hasXg: TOI.header.length > 17,
                games: all.reduce(function(m, o){ return Math.max(m, o.gp); }, 0) };
    var picker = '';
    if(glg.length){
      var sel = glg.filter(function(x){ return !off[x[0]]; }), allOn = sel.length === glg.length;
      var btn = allOn ? 'All games' : !sel.length ? 'No games selected' : sel.length === 1 ? gameLabel(sel[0]) : sel.length + ' games';
      picker = '<span class="gd49-dd sc-dd"><button type="button" class="gd49-ddb" data-scdd="1">' + esc(btn) + ' <span class="gd49-ddn">(' + glg.length + ' game' + (glg.length === 1 ? '' : 's') + ')</span> &#9662;</button>' +
        (st.dd ? '<div class="gd49-ddp"><label class="gd49-all"><input type="checkbox" name="scAll"' + (allOn ? ' checked' : '') + '>All</label>' +
          glg.map(function(x){ var tag = SRCS.filter(function(k, i){ return (x[6] >> i) & 1; }).map(function(k){ return LBL[k]; }).join('+');
            if(first49 && (x[6] & 4) && (x[6] & E & 3)) tag = '49ing, goals from ' + ((x[6] & E & 1) ? 'TPE' : 'Hudl');
            return '<label><input type="checkbox" name="scGame" value="' + esc(x[0]) + '"' + (off[x[0]] ? '' : ' checked') + '>' + esc(gameLabel(x)) + ' <span class="gd49-ddn">' + tag + '</span></label>'; }).join('') + '</div>' : '') + '</span>';
    }
    var gradBox = c.gradYear ? '<label class="hi-src hi-grad"><input type="checkbox" name="hiNoGrad"' + (st.noGrad ? ' checked' : '') + '>Remove ' + c.gradYear + ' graduates</label>' : '';
    var order = first49 ? 'each game counted once, 49ing first' : 'one source per game, ' + (cnt[2] ? 'TPE, Hudl, then 49ing' : 'TPE first, then Hudl');
    var few = c.scout.games > 0 && c.scout.games < 5;
    c.chips = '<div class="hi-ctl">' + chips + picker + (few ? '<span class="hi-hint" style="font-weight:700;color:#cc5500">Note: &lt;5 games total across TPE/Hudl</span>' : '') +
      (!few || first49 ? '<span class="hi-hint">' + order + (!few && c.scout.games ? ' &middot; ' + c.scout.games + ' games' : '') + '</span>' : '') + gradBox + '</div>';
    return '';
  }
  function renderIce(){ renderScout(iceHtml()); }

  // ---------------- card 1: Scouting report ----------------
  function ord(n){ var t = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (t[(v - 20) % 10] || t[v] || t[0]); }
  function infoOf(pk){ return (cur.info && cur.info(String(pk).toLowerCase())) || null; }
  function tagsHtml(pk){
    var i = infoOf(pk); if(!i) return '';
    return (i.camp ? i.camp : '') + (i.commit ? '<span class="commit sc-commit">' + esc(i.commit) + '</span>' : '');
  }
  // Highlight thresholds (compared on the one-decimal value shown): forwards on shots and points per game, defense on points per game only.
  var XMIN = 5, XHOT = 0.05;      // on-ice chances: games needed before a percentage is shown; points above the team figure that get highlighted
  var THREAT = { F: { sh: 3, pts: 0.8 }, D: { sh: 3, pts: 0.5 } };
  function scoutHtml(){
    var S = cur.scout; if(!S) return '<div class="sc-note">No game data for this team in ' + esc(cur.season) + ' (TPE or Hudl).</div>';
    var P = S.hasProd, sk = S.sk;
    // the whole college roster is listed: anyone with no ice time in the selected games goes at the bottom of her table
    var seen = new Set(sk.concat(S.gl).map(function(o){ return String(o.pk).toLowerCase(); }));
    if(!sk.length && !S.gl.length) return '<div class="sc-note">No game data in this view. Tick a source above.</div>';
    // graduates are hidden from the tables only: team-wide figures (xGF% baseline, goalie minute shares) still count them
    var noGrad = !!(cur.gradYear && cur.isGrad && ST[cur.key].noGrad);
    function stays(o){ return !noGrad || !cur.isGrad(String(o.pk).toLowerCase()); }
    var shown = sk.filter(stays), gls = S.gl.filter(stays);
    var idle = (cur.team.players || []).filter(function(p){ return p.pk && !seen.has(String(p.pk).toLowerCase()) && stays(p); })
      .sort(function(a, b){ return (+a.n || 999) - (+b.n || 999) || String(a.name).localeCompare(String(b.name)); });
    function idleRows(p, span){
      return idle.filter(function(o){ return (o.pos === 'G' || o.pos === 'D' ? o.pos : 'F') === p; }).map(function(o){
        var i = infoOf(o.pk);
        return '<tr class="sc-idle" title="' + esc(o.name + ': on the roster, no ice time in the selected games') + '"><td class="hi-j sc-jn">' + jersey(o.pk) + '</td><td class="sc-pn">' + esc(o.name) + '</td><td class="sc-gnote">no ice time</td>' +
          new Array(span + 1).join('<td></td>') + '<td>' + (i && i.camp ? i.camp : '') + '</td><td>' + (i && i.commit ? '<span class="commit sc-commit">' + esc(i.commit) + '</span>' : '') + '</td><td>' + (i && i.cit || '') + '</td><td class="num sc-cl">' + esc(i && i.yob ? i.yob : '') + '</td></tr>';
      }).join('');
    }
    // every count is a per-game rate: we don't hold all of a team's games, so totals would mislead
    sk.forEach(function(o){ o.gG = o.pn ? o.g / o.pn : null; o.aG = o.pn ? o.a / o.pn : null; o.ptsG = o.pn ? (o.g + o.a) / o.pn : null; o.ppT = o.pp / o.gp; o.pkT = o.pk2 / o.gp; o.sogG = o.sog / o.gp; });
    var X = !!S.hasXg && P;
    var tF = 0, tA = 0;
    sk.forEach(function(o){ o.xs = (X && o.xn >= XMIN && o.xf + o.xa > 0) ? o.xf / (o.xf + o.xa) : null; if(o.xn >= XMIN){ tF += o.xf; tA += o.xa; } });
    var teamX = (X && tF + tA > 0) ? tF / (tF + tA) : null;
    var maxT = Math.max.apply(null, [1].concat(shown.map(function(o){ return o.avg; })));
    function jersey(pk){ return esc(cur.jer.get(String(pk).toLowerCase()) || ''); }
    function table(p, title){
      var l = shown.filter(function(o){ return o.pos === p; }).sort(function(a, b){ return !a.ros - !b.ros || (a.gp < 3) - (b.gp < 3) || b.avg - a.avg || a.name.localeCompare(b.name); });
      var rest = idleRows(p, (P ? 4 : 0) + (X ? 1 : 0));
      if(!l.length && !rest) return '';
      var TH = THREAT[p];
      function hot(on){ return on ? ' sc-hot' : ''; }
      function rate(v){ return v == null ? '–' : v.toFixed(1); }
      var cols = [34, 168, 0].concat(P ? [54, 54, 58, 80] : []).concat(X ? [66] : []).concat([74, 70, 56, 56]);
      return '<div class="sc-sec"><h3>' + title + '</h3><div class="sc-scroll"><table class="sc-tbl"><colgroup>' + cols.map(function(w){ return '<col' + (w ? ' style="width:' + w + 'px"' : '') + '>'; }).join('') + '</colgroup>' +
        '<thead><tr><th class="sc-hnum">#</th><th class="sc-hname">Player</th><th>Ice time / game</th>' +
        (P ? '<th class="num">G/g</th><th class="num">A/g</th><th class="num">Pts/g</th><th class="num">Shots/g</th>' : '') + (X ? '<th class="num sc-xg" title="Team\'s share of scoring chances while player is on the ice.">xGF%</th>' : '') + '<th>Camp</th><th>Class</th><th title="Citizenship, guessed from hometown; two flags = dual">Cit</th><th class="num">Year</th></tr></thead><tbody>' + l.map(function(o){
          var i = infoOf(o.pk), es = Math.max(0, o.toi - o.pp - o.pk2) / o.gp;
          var tip = o.name + ': ' + o.gp + ' game' + (o.gp === 1 ? '' : 's') + ' · ' + (o.pn ? o.g + ' G, ' + o.a + ' A' + (o.pn < o.gp ? ' in ' + o.pn + ' game' + (o.pn === 1 ? '' : 's') : '') + ', ' : 'no goal / assist data, ') + o.sog + ' shots · even strength ' + clock(es) + ', power play ' + clock(o.ppT) + ', penalty kill ' + clock(o.pkT) + (o.ros ? '' : ' · not on the college roster');
          return '<tr class="' + (o.gp < 3 ? 'hi-thin ' : '') + (o.ros ? '' : 'hi-unm') + '" title="' + esc(tip) + '"><td class="hi-j sc-jn">' + jersey(o.pk) + '</td><td class="sc-pn">' + esc(o.name) + '</td>' +
            '<td class="sc-tt"><div class="sc-ttw"><span class="hi-bar sc-bar"><span class="hi-es" style="width:' + (100 * es / maxT).toFixed(1) + '%"></span><span class="hi-pp" style="width:' + (100 * o.ppT / maxT).toFixed(1) + '%"></span><span class="hi-pk" style="width:' + (100 * o.pkT / maxT).toFixed(1) + '%"></span></span><span class="hi-v">' + clock(o.avg) + '</span></div></td>' +
            (P ? '<td class="num">' + rate(o.gG) + '</td><td class="num">' + rate(o.aG) + '</td><td class="num' + hot(o.pn && +o.ptsG.toFixed(1) >= TH.pts) + '">' + rate(o.ptsG) + '</td><td class="num' + hot(TH.sh != null && +o.sogG.toFixed(1) >= TH.sh) + '">' + o.sogG.toFixed(1) + '</td>' : '') +
            (X ? '<td class="num' + hot(o.xs != null && teamX != null && o.xs - teamX >= XHOT) + '">' + (o.xs != null ? Math.round(100 * o.xs) + '%' : '–') + '</td>' : '') +
            '<td>' + (i && i.camp ? i.camp : '') + '</td><td>' + (i && i.commit ? '<span class="commit sc-commit">' + esc(i.commit) + '</span>' : '') + '</td><td>' + (i && i.cit || '') + '</td><td class="num sc-cl">' + esc(i && i.yob ? i.yob : '') + '</td></tr>';
        }).join('') + rest + '</tbody></table></div></div>';
    }
    var tot = S.gl.reduce(function(a, g){ return a + g.toi; }, 0), top = gls.slice().sort(function(a, b){ return b.toi - a.toi; })[0];
    var gcols = [34, 168, 0, 54, 54, 58, 80].concat(X ? [66] : []).concat([74, 70, 56, 56]);     // same grid as the skater tables (with production) so camp / commit / year line up
    var glIdle = idleRows('G', 3 + (X ? 1 : 0));
    var glH = !gls.length && !glIdle ? '<div class="sc-sec"><h3>Goalies</h3><div class="sc-note">No goalie data in this view.</div></div>' :
      '<div class="sc-sec"><h3>Goalies</h3><div class="sc-scroll"><table class="sc-tbl"><colgroup>' + gcols.map(function(w){ return '<col' + (w ? ' style="width:' + w + 'px"' : '') + '>'; }).join('') + '</colgroup>' +
      '<thead><tr><th class="sc-hnum">#</th><th class="sc-hname">Player</th><th></th><th class="num">SV%</th><th class="num">GA/60</th><th class="num">SA/60</th><th class="num">Min</th>' + (X ? '<th></th>' : '') + '<th>Camp</th><th>Class</th><th title="Citizenship, guessed from hometown; two flags = dual">Cit</th><th class="num">Year</th></tr></thead><tbody>' +
      gls.slice().sort(function(a, b){ return b.toi - a.toi; }).map(function(g){
        var sv = g.sa > 0 ? 1 - g.ga / g.sa : NaN, gaa = g.td > 0 ? g.ga * 3600 / g.td : NaN, saa = g.td > 0 ? g.sa * 3600 / g.td : NaN, thin = g.sa < 40, i = infoOf(g.pk);
        var note = [g === top && gls.length > 1 ? 'most minutes' : '', thin && !isNaN(sv) ? 'small sample' : ''].filter(Boolean).join(' · ');
        return '<tr class="' + (thin ? 'hi-thin ' : '') + (g.ros ? '' : 'hi-unm') + '" title="' + esc(g.name + ': ' + g.gp + ' game' + (g.gp === 1 ? '' : 's') + ', ' + g.sa + ' shots against, ' + g.ga + ' goals against') + '"><td class="hi-j sc-jn">' + jersey(g.pk) + '</td><td class="sc-pn">' + esc(g.name) + '</td>' +
          '<td class="sc-gnote">' + esc(note) + '</td><td class="num">' + (isNaN(sv) ? '–' : sv.toFixed(3).replace(/^0/, '')) + '</td><td class="num">' + (isNaN(gaa) ? '–' : gaa.toFixed(2)) + '</td><td class="num">' + (isNaN(saa) ? '–' : saa.toFixed(1)) + '</td><td class="num">' + Math.round(100 * g.toi / (tot || 1)) + '%</td>' + (X ? '<td></td>' : '') +
          '<td>' + (i && i.camp ? i.camp : '') + '</td><td>' + (i && i.commit ? '<span class="commit sc-commit">' + esc(i.commit) + '</span>' : '') + '</td><td>' + (i && i.cit || '') + '</td><td class="num sc-cl">' + esc(i && i.yob ? i.yob : '') + '</td></tr>';
      }).join('') + glIdle + '</tbody></table></div></div>';
    var foot = '<div class="hi-foot"><span class="hi-k hi-es"></span>even strength <span class="hi-k hi-pp"></span><span class="lg-f">power play</span><span class="lg-s">PP</span> <span class="hi-k hi-pk"></span><span class="lg-f">penalty kill</span><span class="lg-s">PK</span> &middot; <span class="sc-hot" title="Forwards: over ' + THREAT.F.sh + ' shots or ' + THREAT.F.pts + ' points per game. Defense: over ' + THREAT.D.sh + ' shots or ' + THREAT.D.pts + ' points per game.">highlight</span> = threat' + (P ? '' : ' &middot; production not in this data build yet') + '</div>';
    return table('F', 'Forwards') + table('D', 'Defense') + foot + glH;
  }
  function renderScout(msg){
    if(cur) cur.el.innerHTML = msg || (cur.chips + scoutHtml());
  }

  // ---------------- shell ----------------
  function bind(el){
    if(el._hiBound) return; el._hiBound = true;
    el.addEventListener('change', function(e){
      var t = e.target, st = cur && cur.el === el && ST[cur.key]; if(!st) return;
      if(t.name === 'hiSrc'){ st.on[t.value] = t.checked; renderIce(); }
      if(t.name === 'hiNoGrad'){ st.noGrad = t.checked; renderIce(); }
      if(t.name === 'scAll'){ st.off = {}; if(!t.checked) (cur.glist || []).forEach(function(id){ st.off[id] = true; }); renderIce(); }
      if(t.name === 'scGame'){ if(t.checked) delete st.off[t.value]; else st.off[t.value] = true; renderIce(); }
    });
    el.addEventListener('click', function(e){
      var st = cur && cur.el === el && ST[cur.key]; if(!st) return;
      if(e.target.closest('[data-scdd]')){ st.dd = !st.dd; renderIce(); }
    });
    document.addEventListener('click', function(e){
      var st = cur && ST[cur.key]; if(st && st.dd && !e.target.closest('.sc-dd')){ st.dd = false; renderIce(); }
    });
  }
  window.NepScout = {
    init: function(o){ cfg = Object.assign(cfg, o || {}); },
    // el: the card body; team: { team, players:[{pk, n}] } for the season; opts.info(pk) -> { camp (html), commit, yob };
    // opts.first49: 49ing customer, so 49ing leads; opts.gradYear + opts.isGrad(pk) add the "Remove <year> graduates" checkbox
    show: function(el, team, season, opts){
      var key = team.team + '|' + season;
      if(!ST[key]) ST[key] = { on: { tpe: true, hudl: true, '49ing': true }, off: {}, dd: false };
      var roster = new Set(), jer = new Map(); (team.players || []).forEach(function(p){ if(p.pk){ var k = String(p.pk).toLowerCase(); roster.add(k); if(p.n !== undefined && p.n !== null && String(p.n) !== '') jer.set(k, String(p.n)); } });
      cur = { el: el, team: team, season: season, key: key, roster: roster, jer: jer, info: (opts && opts.info) || null, gradYear: (opts && opts.gradYear) || null, isGrad: (opts && opts.isGrad) || null, first49: !!(opts && opts.first49), cnt: null, scout: null };
      el.innerHTML = '<div class="sc-note">Loading…</div>'; bind(el);
      var my = ++token;
      loadToi().then(function(){ if(cur && cur.key === key && my === token){ renderIce(); } })
        .catch(function(e){ console.error('NepScout:', e); if(cur && cur.key === key) el.innerHTML = '<div class="sc-note">Scouting data unavailable.</div>'; });
    },
    hide: function(){ cur = null; token++; }
  };
})();
