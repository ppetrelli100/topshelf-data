/* hubteam.js -- "Team TPE data" card for teamview.html (Detailed view, under the roster).
   Whole-team, all-games tables built from the Hub season sums (topshelf-data/hub/), modelled on the
   bbngvh Whole Team tab: Forwards / Defense / Goalies tables, each with a "Customize columns" picker.
   Entry points: HubTeam.init({base, getMaster}), HubTeam.show(el, team, season), HubTeam.hide().
   Team match: the Hub team (that season) holding most of the teamview roster's personkeys.
   Position: master.json first, then the Hub player's overall position (TPE per-season positions are unreliable). */
(function(){
  'use strict';
  var MIN_GP = 5;
  var cfg = { base: '', getMaster: function(){ return {}; }, playerHref: function(pk){ return 'playerview.html?pk=' + encodeURIComponent(pk); } };
  var D = null, loadP = null, token = 0;
  var S = { open: false, key: null, mode: 'game', forced: {}, cols: {}, sort: {}, viz: { F: 'toi', D: 'toi' }, M: null, el: null, el2: null, roster: {} };

  function n0(v){ return v == null ? 0 : v; }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"]/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function sum(f){ return function(r){ return n0(r[f]); }; }
  function pct(a, b){ return function(r){ var d = b(r); return d > 0 ? a(r) / d * 100 : NaN; }; }
  var ent = function(r){ return n0(r.tpe_entries_successful_controlled) + n0(r.tpe_entries_successful_uncontrolled); };
  var entAll = function(r){ return ent(r) + n0(r.tpe_entries_failed_controlled) + n0(r.tpe_entries_failed_uncontrolled); };
  var ext = function(r){ return n0(r.tpe_exits_successful_controlled) + n0(r.tpe_exits_successful_uncontrolled); };
  var extAll = function(r){ return ext(r) + n0(r.tpe_exits_failed_controlled) + n0(r.tpe_exits_failed_uncontrolled); };
  // fmt: i = integer, d2 = 2 decimals, p = percent, c = clock (m:ss)
  // rate:true -> divided by GP in "Per game" mode; ratios (rate:false) never change.
  function C(id, abbr, label, cat, fmt, get, rate, pos){ return { id: id, abbr: abbr, label: label, cat: cat, fmt: fmt, get: get, rate: !!rate, pos: pos || 'S' }; }
  var COLS = [
    C('goals','G','Goals','Shot Generation','i',sum('goals'),1),
    C('assists','A','Assists','Shot Generation','i',sum('assists'),1),
    C('points','PTS','Points','Shot Generation','i',function(r){ return n0(r.goals) + n0(r.assists); },1),
    C('sog','SOG','Shots on goal','Shot Generation','i',sum('shots_on_goal'),1),
    C('satt','SAtt','Shot attempts','Shot Generation','i',sum('shot_attempts'),1),
    C('blk','BLK','Blocked shots','Shot Generation','i',sum('blocked_shots'),1),
    C('sc','SC','Scoring chances','Shot Generation','i',sum('scoring_chances'),1),
    C('sogdz','SOG-DZ','Shots on goal from danger zone','Shot Generation','i',sum('danger_shots_on_goal'),1),
    C('attdz','ATT-DZ','Shot attempts from danger zone','Shot Generation','i',sum('danger_shot_attempts'),1),
    C('xg','xG','xG','Shot Generation','d2',sum('xg'),1),
    C('xa','xA','xA','Passing & Playmaking','d2',sum('xa'),1),
    C('pass','PASS','Passes completed','Passing & Playmaking','i',sum('passes_successful'),1),
    C('passAcc','PASS%','Passing accuracy','Passing & Playmaking','p',pct(sum('passes_successful'), function(r){ return n0(r.passes_successful) + n0(r.passes_unsuccessful); })),
    C('passAccDZ','DZ PASS%','Passing accuracy DZ','Passing & Playmaking','p',pct(sum('passes_successful_dz'), function(r){ return n0(r.passes_successful_dz) + n0(r.passes_unsuccessful_dz); })),
    C('keyPass','KEY PASS','Key passes','Passing & Playmaking','i',sum('key_passes'),1),
    C('a1','A1','Primary assists','Passing & Playmaking','i',sum('primary_assists'),1),
    C('a2','A2','Secondary assists','Passing & Playmaking','i',sum('secondary_assists'),1),
    C('carryIn','CARRY-IN ENTRY','Carry-in entries','Zone Entries','i',sum('entries_carry_in'),1),
    C('ctrlIn','CTRL ENTRIES','Successful controlled entries','Zone Entries','i',sum('tpe_entries_successful_controlled'),1),
    C('entOk','ENTRIES','Successful entries','Zone Entries','i',ent,1),
    C('entFail','FAILED ENT','Failed entries','Zone Entries','i',function(r){ return entAll(r) - ent(r); },1),
    C('ctrlInPct','CTRL ENT%','Controlled entries %','Zone Entries','p',pct(function(r){ return n0(r.tpe_entries_successful_controlled) + n0(r.tpe_entries_failed_controlled); }, entAll)),
    C('entPct','ENT SUCC%','Entry success %','Zone Entries','p',pct(ent, entAll)),
    C('carryOut','CARRY-OUT EXIT','Carry-out exits','Zone Exits','i',sum('exits_carry_out'),1),
    C('ctrlOut','CTRL EXITS','Successful controlled exits','Zone Exits','i',sum('tpe_exits_successful_controlled'),1),
    C('extOk','EXITS','Successful exits','Zone Exits','i',ext,1),
    C('extFail','FAILED EXIT','Failed exits','Zone Exits','i',function(r){ return extAll(r) - ext(r); },1),
    C('ctrlOutPct','CTRL EXIT%','Controlled exits %','Zone Exits','p',pct(function(r){ return n0(r.tpe_exits_successful_controlled) + n0(r.tpe_exits_failed_controlled); }, extAll)),
    C('extPct','EXIT SUCC%','Exit success %','Zone Exits','p',pct(ext, extAll)),
    C('recov','REC','Recoveries','Puck Management','i',sum('recoveries'),1),
    C('take','TAKE','Takeaways','Puck Management','i',sum('takeaways'),1),
    C('give','GIVE','Giveaways','Puck Management','i',sum('giveaways'),1),
    C('givePct','GV%','Giveaways %','Puck Management','p',pct(sum('giveaways'), sum('true_total_possessions'))),
    C('toi','TOI','Time on ice','Possession & Time','c',sum('toi_seconds'),1),
    C('shifts','SHIFTS','Shifts','Possession & Time','i',sum('shifts'),1),
    C('possTime','POSS TIME','Possession time','Possession & Time','c',sum('total_possession_seconds'),1),
    C('numPoss','# POSS','Number of possessions','Possession & Time','i',sum('true_total_possessions'),1),
    C('possOZ','POSS OZ','Possession time OZ','Possession & Time','c',sum('oz_possession_seconds'),1),
    C('possNZ','POSS NZ','Possession time NZ','Possession & Time','c',sum('nz_possession_seconds'),1),
    C('possDZ','POSS DZ','Possession time DZ','Possession & Time','c',sum('dz_possession_seconds'),1),
    C('ppToi','PP TOI','Power play time on ice','Possession & Time','c',sum('pp_toi_seconds'),1),
    C('pkToi','PK TOI','Penalty kill time on ice','Possession & Time','c',sum('pk_toi_seconds'),1),
    C('foW','FOW','Faceoffs won','Faceoffs','i',sum('faceoffs_won'),1),
    C('foL','FOL','Faceoffs lost','Faceoffs','i',sum('faceoffs_lost'),1),
    C('foPct','FO%','Faceoff %','Faceoffs','p',pct(sum('faceoffs_won'), function(r){ return n0(r.faceoffs_won) + n0(r.faceoffs_lost); })),
    C('pm','+/-','Plus/minus','On-Ice Impact','i',sum('plus_minus'),1),
    C('oiGF','OI GF','On-ice goals for','On-Ice Impact','i',sum('on_ice_goals_for'),1),
    C('oiGA','OI GA','On-ice goals against','On-Ice Impact','i',sum('on_ice_goals_against'),1),
    C('oiSF','OI SF','On-ice shots for','On-Ice Impact','i',sum('on_ice_shots_for'),1),
    C('oiSA','OI SA','On-ice shots against','On-Ice Impact','i',sum('on_ice_shots_against'),1),
    C('oiShotPct','OI SHOT%','On-ice shot share %','On-Ice Impact','p',pct(sum('on_ice_shots_for'), function(r){ return n0(r.on_ice_shots_for) + n0(r.on_ice_shots_against); })),
    C('oiXGF','OI xGF','On-ice xG for','On-Ice Impact','d2',sum('on_ice_xg_for'),1),
    C('oiXGA','OI xGA','On-ice xG against','On-Ice Impact','d2',sum('on_ice_xg_against'),1),
    C('oiXgPct','OI xG%','On-ice xG share %','On-Ice Impact','p',pct(sum('on_ice_xg_for'), function(r){ return n0(r.on_ice_xg_for) + n0(r.on_ice_xg_against); })),
    // goalies
    C('gToi','TOI','Time on ice','Goaltending','c',sum('toi_seconds'),1,'G'),
    C('gSA','SOG AGAINST','Shots on goal against','Goaltending','i',sum('shots_against'),1,'G'),
    C('gSv','SAVES','Saves','Goaltending','i',sum('saves'),1,'G'),
    C('gGA','GA','Goals against','Goaltending','i',sum('goals_against'),1,'G'),
    C('gSvPct','SV%','Save %','Goaltending','p',pct(sum('saves'), sum('shots_against')),0,'G')
  ];
  var BYID = {}; COLS.forEach(function(c){ BYID[c.id] = c; });
  var CAT_ORDER = ['Shot Generation','Passing & Playmaking','Zone Entries','Zone Exits','Puck Management','Possession & Time','Faceoffs','On-Ice Impact'];
  var DEFAULTS = {
    F: ['possTime','sogdz','sc','ctrlIn','carryIn','xg','givePct','numPoss','oiXgPct'],   // first entry = default sort
    D: ['possTime','numPoss','givePct','carryOut','ctrlOutPct','oiSA','oiXGA','passAcc','passAccDZ','ctrlIn'],
    G: ['gToi','gSA','gGA','gSvPct','gSv']
  };
  var POS_TITLE = { F: 'Forwards', D: 'Defense', G: 'Goalies' };

  function colsFor(pos){ return COLS.filter(function(c){ return pos === 'G' ? c.pos === 'G' : c.pos === 'S'; }); }
  function loadSel(pos){
    var all = colsFor(pos).map(function(c){ return c.id; });
    try{ var raw = localStorage.getItem('ts_team_cols_' + pos); if(raw){ var a = JSON.parse(raw).filter(function(id){ return all.indexOf(id) >= 0; }); if(a.length) return a; } }catch(e){}
    return DEFAULTS[pos].slice();
  }
  function saveSel(pos){ try{ localStorage.setItem('ts_team_cols_' + pos, JSON.stringify(S.cols[pos])); }catch(e){} }
  ['F','D','G'].forEach(function(p){ S.cols[p] = loadSel(p); S.sort[p] = null; });

  function clock(s){ if(s == null || isNaN(s)) return '–'; var r = Math.round(s); return Math.floor(r / 60) + ':' + String(r % 60).padStart(2, '0'); }
  function cellVal(c, r){
    var v = c.get(r);
    if(S.mode === 'game' && c.rate) v = r.gp > 0 ? v / r.gp : NaN;
    return v;
  }
  function fmtVal(c, v){
    if(v == null || isNaN(v)) return '–';
    if(c.fmt === 'c') return clock(v);
    if(c.fmt === 'p') return Math.round(v) + '%';
    if(c.fmt === 'd2') return v.toFixed(2);
    return S.mode === 'game' && c.rate ? v.toFixed(1) : String(Math.round(v));
  }

  // ---------------- data ----------------
  // Same-team key for name variants ("... U16 W" vs "... U16", "19U" vs "U19", a trailing "(TPE 1234)"): level number plus the sorted
  // name words, ignoring W/girls/the. Colour, tier and Major/Minor tags stay in the key so Black/White or T1/T2 teams are not merged.
  var STOPC = { w: 1, girls: 1, womens: 1, the: 1, u: 1 };
  var MERGE = new Map(), NAMEHINT = new Map();   // NAMEHINT: raw name with no level in it -> level taken from the games' age bracket
  function baseKey(name){
    var x = String(name == null ? '' : name).toLowerCase().replace(/['\u2019`]/g, '').replace(/&/g, ' ').replace(/\(\s*tpe\s*\d+\s*\)/g, ' ').replace(/tier\s*(\d)/g, 't$1');
    var m = x.match(/\bu\s?(\d{2})\b/) || x.match(/\b(\d{2})\s?u\b/) || x.match(/\b(1[4-9]|2[0-2])\b/), lv = '';
    if(m){ lv = String(+m[1]); x = x.slice(0, m.index) + ' ' + x.slice(m.index + m[0].length); }
    else lv = NAMEHINT.get(String(name == null ? '' : name)) || '';
    var toks = (x.match(/[a-z0-9]+/g) || []).filter(function(t){ return !STOPC[t]; });
    toks.sort(); return lv + '|' + toks.join(' ');
  }
  function canonKey(name){ var k = baseKey(name); return MERGE.get(k) || k; }
  // A name whose words are all contained in exactly one other same-level name is the same team under a shorter name
  // ("Mission 19" / "Chicago Mission U19"; "Valley Jr. Warriors U14 W" / "... U14 Tier 2 W"). Squad colours/labels are never merged.
  var SQUAD = { black: 1, white: 1, red: 1, blue: 1, light: 1, dark: 1, gold: 1, green: 1, silver: 1, orange: 1, purple: 1, pink: 1, grey: 1, gray: 1, yellow: 1, navy: 1, maroon: 1, teal: 1, futures: 1, prospects: 1 };
  function buildMerge(keys){
    var it = [], seen = new Set(), m = new Map();
    keys.forEach(function(k){ if(seen.has(k)) return; seen.add(k); var p = k.split('|'); if(p[0] && p[1]) it.push({ k: k, lv: p[0], t: p[1].split(' ') }); });
    it.forEach(function(a){
      var sup = it.filter(function(b){ return b !== a && b.lv === a.lv && b.t.length > a.t.length && a.t.every(function(w){ return b.t.indexOf(w) >= 0; }); });
      if(sup.length !== 1) return;
      var extra = sup[0].t.filter(function(w){ return a.t.indexOf(w) < 0; });
      if(extra.some(function(w){ return SQUAD[w]; })) return;
      m.set(a.k, sup[0].k);
    });
    // follow chains (A -> B -> C) to the final name
    m.forEach(function(v, k){ var n = 0; while(m.has(v) && n++ < 5) v = m.get(v); m.set(k, v); });
    return m;
  }
  // Club key: the club behind a squad name, so Philadelphia Jr. Flyers U16 T1 / 16U Black / U14 (Black) and Stanstead College Spartans U16 /
  // Varsity U22 all count as one club. Drops level, tier, colour/squad and league-tag words, then keeps the first 2 words (3 after a generic first word).
  var CDROP = { w: 1, girls: 1, womens: 1, the: 1, u: 1, prep: 1, varsity: 1, elite: 1, aa: 1, aaa: 1, a: 1, major: 1, minor: 1, major1: 1, minor1: 1, tpe: 1, jr: 1, junior: 1, black: 1, white: 1, red: 1, blue: 1, light: 1, dark: 1, gold: 1, green: 1, silver: 1, orange: 1, purple: 1, pink: 1, grey: 1, gray: 1, yellow: 1, navy: 1, maroon: 1, teal: 1, futures: 1, prospects: 1 };
  var CGEN = { team: 1, north: 1, south: 1, east: 1, west: 1, new: 1, st: 1, san: 1, los: 1, las: 1, wehl: 1, rink: 1 };
  function clubKey(name){
    var x = String(name == null ? '' : name).toLowerCase().replace(/['\u2019`]/g, '').replace(/\([^)]*\)/g, ' ').replace(/&/g, ' ').replace(/\bu\s?\d{2}\b|\b\d{2}\s?u\b|\b\d{2}\b/g, ' ').replace(/tier\s*\d|\bt\d\b/g, ' ');
    var t = (x.match(/[a-z]+/g) || []).filter(function(w){ return !CDROP[w]; });
    return t.slice(0, t.length && CGEN[t[0]] ? 3 : 2).join(' ');
  }
  // raw.githubusercontent.com is slow and occasionally throttles, so retry a few times; the normal browser cache is allowed (GitHub sends a 5-minute max-age plus an ETag).
  function fetchJson(f, tries){
    tries = tries || 3;
    return fetch(cfg.base + f).then(function(r){ if(!r.ok) throw new Error(f + ' ' + r.status); return r.json(); }).catch(function(err){
      if(tries <= 1) throw err;
      return new Promise(function(res){ setTimeout(res, 700 * (4 - tries)); }).then(function(){ return fetchJson(f, tries - 1); });
    });
  }
  function load(){
    if(D) return Promise.resolve(D);
    if(loadP) return loadP;
    loadP = Promise.all([fetchJson('hub_meta.json'), fetchJson('hub_players.json'), fetchJson('hub_player_seasons.json'), fetchJson('hub_games.json'), fetchJson('hub_srcgames.json', 2).catch(function(){ return null; })]).then(function(a){
      var meta = a[0], pl = a[1], ps = a[2], g = a[3], h = ps.header, gh = g.header;
      var d = { meta: meta, players: pl.rows.map(function(r){ return { pk: r[0], name: r[1], inMaster: r[2], pos: r[3] }; }), pkIdx: new Map(), bySeason: new Map(), tiByPi: new Map(), games: new Map(), opps: new Map(), trackedN: new Map(), totalN: new Map(), clubOf: new Map(), clubN: new Map() };
      d.players.forEach(function(p, i){ d.pkIdx.set(p.pk, i); });
      ps.rows.forEach(function(row){
        var o = {}; for(var i = 0; i < h.length; i++) o[h[i]] = row[i];
        if(!(o.toi_seconds > 0)) return;
        if(!d.bySeason.has(o.si)) d.bySeason.set(o.si, []);
        d.bySeason.get(o.si).push(o);
        var bp = d.tiByPi.get(o.si); if(!bp){ bp = new Map(); d.tiByPi.set(o.si, bp); }
        var al = bp.get(o.pi); if(!al){ al = []; bp.set(o.pi, al); } al.push(o.ti);
      });
      // A game counts for both sides: the tracked team (whose lineup was logged) and the opponent (whose lineup rides along in the same
      // game file). Each game row is counted once for each side (the few games logged from both sides are counted twice). d.games = games per season|team, d.opps = opponents behind that count.
      var iS = gh.indexOf('season'), iT = gh.indexOf('tracked_team'), iO = gh.indexOf('opponent'), seen = new Map();
      function addGame(k, opp, gk){
        var st = seen.get(k); if(!st){ st = new Set(); seen.set(k, st); }
        if(st.has(gk)) return; st.add(gk);
        d.games.set(k, (d.games.get(k) || 0) + 1);
        var om = d.opps.get(k); if(!om){ om = new Map(); d.opps.set(k, om); }
        om.set(opp, (om.get(opp) || 0) + 1);
      }
      var iA = g.header.indexOf('age_bracket'), hc = new Map();
      if(iA >= 0) g.rows.forEach(function(r){
        var am = String(r[iA] || '').match(/(\d{2})/);
        [r[iT], r[iO]].forEach(function(nm){
          nm = String(nm == null ? '' : nm); if(!nm || !am || +am[1] < 14 || +am[1] > 22) return;
          if(/\bu\s?\d{2}\b|\b\d{2}\s?u\b|\b(1[4-9]|2[0-2])\b/i.test(nm)) return;
          var c = hc.get(nm); if(!c){ c = {}; hc.set(nm, c); } c[am[1]] = (c[am[1]] || 0) + 1;
        });
      });
      hc.forEach(function(c, nm){ var b = null; Object.keys(c).forEach(function(k){ if(b == null || c[k] > c[b]) b = k; }); NAMEHINT.set(nm, String(+b)); });
      var pool = []; meta.teams.forEach(function(n){ pool.push(baseKey(n)); });
      g.rows.forEach(function(r){ pool.push(baseKey(r[iT]), baseKey(r[iO])); });
      MERGE = buildMerge(pool);
      g.rows.forEach(function(r){ var kk = r[iS] + '|' + canonKey(r[iT]); d.trackedN.set(kk, (d.trackedN.get(kk) || 0) + 1); [r[iT], r[iO]].forEach(function(nm){ var k2 = r[iS] + '|' + canonKey(nm); d.totalN.set(k2, (d.totalN.get(k2) || 0) + 1); }); });
      var repN = new Map();
      g.rows.forEach(function(r){ [r[iT], r[iO]].forEach(function(nm){ nm = String(nm == null ? '' : nm); var ck = canonKey(nm), cur = repN.get(ck); if(!cur || nm.length > cur.length) repN.set(ck, nm); }); });
      repN.forEach(function(nm, ck){ d.clubOf.set(ck, clubKey(nm)); });
      g.rows.forEach(function(r){
        var t = String(r[iT] || '').trim(), o = String(r[iO] || 'Unknown').trim() || 'Unknown', gk = r[0];
        addGame(r[iS] + '|' + canonKey(t), o, gk); addGame(r[iS] + '|' + canonKey(o), t, gk);
      });
      // Hudl team-games (hub_srcgames.json, optional): per season|canonical team, same merge as the TPE counts above
      d.hudlN = new Map();
      if(a[4] && a[4].hudl) Object.keys(a[4].hudl).forEach(function(k){ var i = k.indexOf('|'), kk = k.slice(0, i) + '|' + canonKey(k.slice(i + 1)); d.hudlN.set(kk, (d.hudlN.get(kk) || 0) + a[4].hudl[k]); });
      // Hudl opponents behind those counts, and Hudl games per club (for the subscriber colouring)
      d.hudlOpps = new Map(); d.hudlClubN = new Map();
      if(a[4] && a[4].hudl) Object.keys(a[4].hudl).forEach(function(k){ var i = k.indexOf('|'), kk = k.slice(0, i) + '|' + clubKey(k.slice(i + 1)); d.hudlClubN.set(kk, (d.hudlClubN.get(kk) || 0) + a[4].hudl[k]); });
      if(a[4] && a[4].hudl_opps) Object.keys(a[4].hudl_opps).forEach(function(k){ var i = k.indexOf('|'), kk = k.slice(0, i) + '|' + canonKey(k.slice(i + 1)); var om = d.hudlOpps.get(kk); if(!om){ om = new Map(); d.hudlOpps.set(kk, om); } var src = a[4].hudl_opps[k]; Object.keys(src).forEach(function(nm){ om.set(nm, (om.get(nm) || 0) + src[nm]); }); });
      d.games.forEach(function(n, k){ var i = k.indexOf('|'), cl = d.clubOf.get(k.slice(i + 1)); if(cl == null) return; var kk = k.slice(0, i) + '|' + cl; d.clubN.set(kk, (d.clubN.get(kk) || 0) + n); });
      D = d; return d;
    });
    loadP.catch(function(){ loadP = null; });
    return loadP;
  }

  // Find the Hub team (for this season) holding most of the roster's players.
  function matchTeam(team, season){
    var si = D.meta.seasons.indexOf(String(season).replace('-', '–'));
    if(si < 0) return { error: 'No TPE data for ' + season + '.' };
    var want = new Set();
    (team.players || []).forEach(function(p){ var i = D.pkIdx.get(String(p.pk || '').toLowerCase()); if(i != null) want.add(i); });
    var tally = new Map(), bp = D.tiByPi.get(si) || new Map();
    want.forEach(function(pi){ (bp.get(pi) || []).forEach(function(ti){ tally.set(ti, (tally.get(ti) || 0) + 1); }); });
    var best = null, bc = 0;
    tally.forEach(function(c, ti){ if(c > bc){ bc = c; best = ti; } });
    var n = (team.players || []).length;
    if(best == null || bc < 2 || bc < Math.ceil(n * 0.15)) return { error: 'No TPE data for this team.' };
    var name = D.meta.teams[best];
    var rows = (D.bySeason.get(si) || []).filter(function(r){ return r.ti === best; });
    var games = D.games.get(si + '|' + canonKey(name));
    if(games == null) games = rows.reduce(function(m, r){ return Math.max(m, r.gp); }, 0);
    return { si: si, ti: best, name: name, rows: rows, games: games };
  }

  // Games on record for a teamview team-season (0 if no Hub team matches); null until the Hub data is loaded.
  var gfCache = new Map();
  function gamesFor(team, season){
    if(!D) return null;
    var k = team.team + '|' + season, v = gfCache.get(k);
    if(v === undefined){
      var m = matchTeam(team, season);
      v = m.error ? 0 : m.games; gfCache.set(k, v);
    }
    return v;
  }

  // Hudl team-games for the same team-season (the "# TPE / Hudl" column); 0 when none, null until the Hub data is loaded.
  var hfCache = new Map();
  function hudlFor(team, season){
    if(!D) return null;
    var k = team.team + '|' + season, v = hfCache.get(k);
    if(v === undefined){
      var m = matchTeam(team, season), si = D.meta.seasons.indexOf(String(season).replace('-', '\u2013'));
      v = 0;
      if(!m.error) v = D.hudlN.get(m.si + '|' + canonKey(m.name)) || 0;
      else if(si >= 0) v = D.hudlN.get(si + '|' + canonKey(team.team)) || 0;
      hfCache.set(k, v);
    }
    return v;
  }

  // Opponents for the games counted by gamesFor: [{ name, n }], most games first, then A-Z; [] when none.
  var SUB_MIN = 8;   // a "subscriber" = a club with 8+ games (all its squads/levels, tracked or as opponent) in the season
  var ofCache = new Map();
  function oppsFor(team, season){
    if(!D) return [];
    var k = team.team + '|' + season, v = ofCache.get(k);
    if(v === undefined){
      var m = matchTeam(team, season), om = m.error ? null : D.opps.get(m.si + '|' + canonKey(m.name));
      v = [];
      if(om){
        var by = new Map();
        om.forEach(function(n, nm){
          var ck = canonKey(nm), o = by.get(ck);
          if(!o){ o = { name: nm, n: 0, best: 0, ck: ck }; by.set(ck, o); }
          o.n += n; if(n > o.best){ o.best = n; o.name = nm; }
        });
        by.forEach(function(o){ var tn = D.clubN.get(m.si + '|' + D.clubOf.get(o.ck)) || 0; v.push({ name: o.name, n: o.n, sub: tn >= SUB_MIN, tn: tn }); });
        v.sort(function(a, b){ return b.n - a.n || a.name.localeCompare(b.name); });
      }
      ofCache.set(k, v);
    }
    return v;
  }

  // Opponents for the games counted by hudlFor, same shape and subscriber rule as oppsFor (Hudl game counts).
  var hoCache = new Map();
  function hudlOppsFor(team, season){
    if(!D) return [];
    var k = team.team + '|' + season, v = hoCache.get(k);
    if(v === undefined){
      var m = matchTeam(team, season), si = D.meta.seasons.indexOf(String(season).replace('-', '\u2013'));
      var key = m.error ? (si >= 0 ? si + '|' + canonKey(team.team) : null) : m.si + '|' + canonKey(m.name);
      var om = key == null ? null : D.hudlOpps.get(key);
      v = [];
      if(om){
        var by = new Map();
        om.forEach(function(n, nm){
          var ck = canonKey(nm), o = by.get(ck);
          if(!o){ o = { name: nm, n: 0, best: 0 }; by.set(ck, o); }
          o.n += n; if(n > o.best){ o.best = n; o.name = nm; }
        });
        var s = key.slice(0, key.indexOf('|'));
        by.forEach(function(o){ var tn = D.hudlClubN.get(s + '|' + clubKey(o.name)) || 0; v.push({ name: o.name, n: o.n, sub: tn >= SUB_MIN, tn: tn }); });
        v.sort(function(a, b){ return b.n - a.n || a.name.localeCompare(b.name); });
      }
      hoCache.set(k, v);
    }
    return v;
  }

  // The Hub's own name for a teamview team-season ('Mission 19' for 'Chicago Mission 19U'), or null.
  function hubNameFor(team, season){ if(!D) return null; var m = matchTeam(team, season); return m.error ? null : m.name; }

  // ---------------- render ----------------
  function posOf(r, master){
    var p = D.players[r.pi], mm = master[p.pk], mp = mm ? String(mm.Position || '').trim().toUpperCase() : '';
    if(mp === 'F' || mp === 'D' || mp === 'G') return mp;
    return p.pos || r.pos;
  }
  function gamesHtml(M){ return '<span class="ht-low">' + M.games + ' game' + (M.games === 1 ? '' : 's') + '</span>'; }
  function head(M){
    var sub;
    if(!M) sub = 'Loading…';
    else if(M.error) sub = 'no TPE data';
    else if(M.games < MIN_GP && !S.forced[S.key]) sub = esc(M.name) + ' · ' + gamesHtml(M) + ' · fewer than ' + MIN_GP + ' games <a href="#" class="ht-load">(load anyway)</a>';
    else sub = esc(M.name) + ' · ' + (M.games < MIN_GP ? gamesHtml(M) : M.games + ' games');
    return '<div class="ht-head" id="htHead"><h2>Team TPE data <span class="ht-sub">' + sub + '</span></h2><span class="ht-chev">&#9662;</span></div>';
  }
  function bodyHtml(M){
    if(!M) return '<div class="ht-note">Loading TPE data…</div>';
    if(M.error) return '<div class="ht-note">' + esc(M.error) + '</div>';
    if(M.games < MIN_GP && !S.forced[S.key]) return '<div class="ht-note">Fewer than ' + MIN_GP + ' TPE games for this team and season, so the numbers may not be meaningful. <a href="#" class="ht-load">(load anyway)</a></div>';
    if(window.HubData && window.HubData.mountCard) return '<div id="htCardBox"></div>';   // Team Data tab presentation (hubdata.js)
    var master = cfg.getMaster() || {};
    var by = { F: [], D: [], G: [] };
    M.rows.forEach(function(r){ var p = posOf(r, master); (by[p] || by.F).push(r); });
    var h = '<div class="ht-toolbar"><span class="ht-seg" id="htMode"><button type="button" data-m="total" class="' + (S.mode === 'total' ? 'on' : '') + '">Totals</button><button type="button" data-m="game" class="' + (S.mode === 'game' ? 'on' : '') + '">Per game</button></span>' +
         (M.games < MIN_GP ? '<span class="ht-lownote">' + gamesHtml(M) + ' – low sample</span>' : '') + '</div>';
    ['F','D','G'].forEach(function(pos){
      if(!by[pos].length) return;
      var cols = colsFor(pos).filter(function(c){ return S.cols[pos].indexOf(c.id) >= 0; });
      var sort = S.sort[pos];
      if(!sort || !cols.some(function(c){ return c.id === sort.id; })) sort = S.sort[pos] = { id: (DEFAULTS[pos].filter(function(id){ return cols.some(function(c){ return c.id === id; }); })[0]) || (cols.length ? cols[0].id : null), dir: -1 };
      var sc = BYID[sort.id];
      var rows = by[pos].slice().sort(function(a, b){
        if(!sc) return b.toi_seconds - a.toi_seconds;
        var x = cellVal(sc, a), y = cellVal(sc, b);
        if(isNaN(x) && isNaN(y)) return 0;
        if(isNaN(x)) return 1;
        if(isNaN(y)) return -1;
        return (x - y) * sort.dir || (b.toi_seconds - a.toi_seconds);
      });
      h += '<div class="ht-block"><h3>' + POS_TITLE[pos] + '</h3><div class="ht-row"><div class="ht-tablewrap" id="htWrap' + pos + '"><div class="ht-scroll"><table class="ht-tbl" data-pos="' + pos + '"><thead><tr><th class="ht-pl">Player</th><th data-col="gp" class="num" title="Games played">GP</th>' +
           cols.map(function(c){ return '<th data-col="' + c.id + '" class="num' + (c.id === sort.id ? ' sorted' : '') + '" title="' + esc(c.label) + '">' + esc(c.abbr) + (c.id === sort.id ? '<span class="ar">' + (sort.dir < 0 ? '▼' : '▲') + '</span>' : '') + '</th>'; }).join('') +
           '</tr></thead><tbody>';
      rows.forEach(function(r){
        var p = D.players[r.pi], mm = master[p.pk], nm = mm && mm.Name ? mm.Name : p.name, jn = S.roster[p.pk];
        var nameHtml = (jn ? '<span class="ht-jn">' + esc(jn) + '</span>' : '') + (mm ? '<a href="' + esc(cfg.playerHref(p.pk)) + '">' + esc(nm) + '</a>' : '<span class="ht-nolink">' + esc(nm) + '</span>');
        h += '<tr><td class="ht-pl">' + nameHtml + '</td><td class="num">' + r.gp + '</td>' + cols.map(function(c){ return '<td class="num">' + fmtVal(c, cellVal(c, r)) + '</td>'; }).join('') + '</tr>';
      });
      h += '</tbody></table></div></div>' + pickerHtml(pos) + '</div></div>';
    });
    return h;
  }
  function groupRows(M){
    var master = cfg.getMaster() || {}, by = { F: [], D: [], G: [] };
    M.rows.forEach(function(r){ var p = posOf(r, master); (by[p] || by.F).push(r); });
    return by;
  }
  // Second card: horizontal bars of time on ice / shifts per game, forwards (left) and defense (right).
  function chartHtml(pos, rows){
    var k = S.viz[pos], master = cfg.getMaster() || {};
    var vals = rows.filter(function(r){ return r.gp > 0; }).map(function(r){
      var v = (k === 'toi' ? r.toi_seconds : n0(r.shifts)) / r.gp, p = D.players[r.pi], mm = master[p.pk];
      return { v: v, gp: r.gp, name: mm && mm.Name ? mm.Name : p.name };
    }).sort(function(a, b){ return b.v - a.v; });
    var max = vals.length ? vals[0].v : 0;
    var h = '<div class="ht-chart"><div class="ht-chart-h"><h3>' + POS_TITLE[pos] + '</h3><span class="ht-seg ht-vtog" data-pos="' + pos + '">' +
            '<button type="button" data-k="toi" class="' + (k === 'toi' ? 'on' : '') + '">TOI / game</button><button type="button" data-k="shifts" class="' + (k === 'shifts' ? 'on' : '') + '">Shifts / game</button></span></div>';
    if(!vals.length) return h + '<div class="ht-note">No players.</div></div>';
    vals.forEach(function(x){
      var lab = k === 'toi' ? clock(x.v) : x.v.toFixed(1);
      h += '<div class="ht-bar" title="' + esc(x.name) + ' \u00b7 ' + x.gp + ' GP"><span class="ht-bar-n">' + esc(x.name) + '</span><span class="ht-bar-t"><span class="ht-bar-f" style="width:' + (max > 0 ? (x.v / max * 100).toFixed(1) : 0) + '%"></span></span><span class="ht-bar-v">' + lab + '</span></div>';
    });
    return h + '</div>';
  }
  function vizHtml(M){
    var by = groupRows(M);
    return '<div class="ht-viz-in">' + chartHtml('F', by.F) + chartHtml('D', by.D) + '</div>';
  }
  function pickerHtml(pos){
    var all = colsFor(pos), cats = pos === 'G' ? ['Goaltending'] : CAT_ORDER;
    var h = '<div class="ht-picker" id="htPick' + pos + '"><h4>Customize Columns</h4>';
    cats.forEach(function(cat){
      var cs = all.filter(function(c){ return c.cat === cat; });
      if(!cs.length) return;
      h += '<div class="ht-cat"><div class="ht-cat-t">' + esc(cat) + '</div>' + cs.map(function(c){
        return '<label><input type="checkbox" data-pos="' + pos + '" value="' + c.id + '"' + (S.cols[pos].indexOf(c.id) >= 0 ? ' checked' : '') + '>' + esc(c.label) + '</label>';
      }).join('') + '</div>';
    });
    return h + '</div>';
  }
  function syncHeights(){
    var el = S.el; if(!el) return;
    var stacked = window.innerWidth <= 900;
    ['F','D','G'].forEach(function(pos){
      var w = el.querySelector('#htWrap' + pos), p = el.querySelector('#htPick' + pos);
      if(!w || !p) return;
      p.style.height = stacked ? '' : Math.max(220, Math.round(w.getBoundingClientRect().height)) + 'px';
    });
  }
  function render(){
    var el = S.el; if(!el) return;
    el.className = 'card ht-card' + (S.open ? ' open' : '');
    el.innerHTML = head(S.M) + '<div class="ht-body">' + (S.open ? bodyHtml(S.M) : '') + '</div>';
    var useHd = !!(window.HubData && window.HubData.mountCard), hb = el.querySelector('#htCardBox');
    if(hb && S.M && !S.M.error) window.HubData.mountCard(hb, { team: { si: S.M.si, ti: S.M.ti, name: S.M.name, games: S.M.games }, getMaster: cfg.getMaster });
    if(S.open) syncHeights();
    var v = S.el2;
    if(v){
      var ready = !useHd && S.open && S.M && !S.M.error && (S.M.games >= MIN_GP || S.forced[S.key]);
      v.className = 'card ht-card ht-viz';
      v.style.display = ready ? '' : 'none';
      v.innerHTML = ready ? '<div class="ht-head ht-static"><h2>Ice time <span class="ht-sub">per game, by player</span></h2></div><div class="ht-body" style="display:block">' + vizHtml(S.M) + '</div>' : '';
    }
  }
  function bind(el){
    if(el._htBound) return;
    el._htBound = true;
    el.addEventListener('click', function(e){
      var t = e.target;
      if(t.closest('.ht-load')){ e.preventDefault(); S.forced[S.key] = true; S.open = true; render(); return; }
      if(t.closest('#htHead')){ S.open = !S.open; render(); return; }
      var mb = t.closest('#htMode button');
      if(mb){ S.mode = mb.dataset.m; render(); return; }
      var th = t.closest('th[data-col]');
      if(th){
        var pos = th.closest('table').dataset.pos, id = th.dataset.col;
        if(id === 'gp') return;
        var s = S.sort[pos];
        S.sort[pos] = (s && s.id === id) ? { id: id, dir: -s.dir } : { id: id, dir: -1 };
        render();
      }
    });
    el.addEventListener('change', function(e){
      var t = e.target;
      if(!(t.type === 'checkbox' && t.closest('.ht-picker'))) return;
      var pos = t.dataset.pos, a = S.cols[pos], i = a.indexOf(t.value);
      if(t.checked && i < 0) a.push(t.value); else if(!t.checked && i >= 0) a.splice(i, 1);
      saveSel(pos); render();
    });
  }
  function bindViz(v){
    if(v._htBound) return;
    v._htBound = true;
    v.addEventListener('click', function(e){
      var b = e.target.closest('.ht-vtog button'); if(!b) return;
      S.viz[b.parentNode.dataset.pos] = b.dataset.k; render();
    });
  }
  window.addEventListener('resize', function(){ clearTimeout(window._htT); window._htT = setTimeout(syncHeights, 120); });

  window.HubTeam = {
    init: function(o){ cfg = Object.assign(cfg, o || {}); },
    show: function(el, team, season, opts){
      var my = ++token, key = team.team + '|' + season;
      if(S.key !== key){ S.open = false; S.M = null; }
      if(opts && opts.open) S.open = true;
      S.key = key; S.el = el; S.roster = {};
      var nx = el.nextElementSibling;
      if(!(nx && nx.id === 'hubTeamViz')){ nx = document.createElement('div'); nx.id = 'hubTeamViz'; el.parentNode.insertBefore(nx, el.nextSibling); }
      S.el2 = nx; bindViz(nx);
      (team.players || []).forEach(function(p){ if(p.pk && p.n) S.roster[String(p.pk).toLowerCase()] = p.n; });
      bind(el); render();
      return load().then(function(){
        if(my !== token) return;
        S.M = matchTeam(team, season); render();
      }).catch(function(err){
        console.error('HubTeam:', err);
        if(my === token){ S.M = { error: 'TPE data unavailable.' }; render(); }
      });
    },
    hide: function(){ token++; S.el = null; }
    ,
    // shared with hubdata.js (Team Data tab on tpe.html)
    api: { matchTeam: matchTeam, gamesFor: gamesFor, hudlFor: hudlFor, oppsFor: oppsFor, hudlOppsFor: hudlOppsFor, hubNameFor: hubNameFor, canonKey: canonKey, SUB_MIN: SUB_MIN, COLS: COLS, CAT_ORDER: CAT_ORDER, colsFor: colsFor, clock: clock, load: load, posOf: posOf, esc: esc, MIN_GP: MIN_GP }
  };
})();
