/* hubdata.js -- "Team data" card on tpe.html (Team Data tab).
   Pick a team (any Hub team-season), a position (F/D/G) and one variable; shows a horizontal bar chart
   of that variable for the team's players. Same metric catalog, categories and position rules as the
   Team TPE data card (hubteam.js exposes them as HubTeam.api). Needs hubteam.js + hubteam.css.
   HubData.init(el, {masterUrl}). */
(function(){
  'use strict';
  var A = null, D = null, MASTER = null, teamList = null, getMasterFn = null, jerseyFn = null;
  function getM(){ return (getMasterFn ? getMasterFn() : MASTER) || {}; }
  var S = { vars: 1, pos: 'A', sel: { A: 'toi', F: 'toi', D: 'toi', G: 'gToi' }, xy: { A: { x: 'ctrlOut', y: 'ctrlIn' }, F: { x: 'ctrlOut', y: 'ctrlIn' }, D: { x: 'ctrlOut', y: 'ctrlIn' }, G: { x: 'gToi', y: 'gSvPct' } }, team: null, ready: false, el: null, seasons: new Set(), levels: new Set(['16U']), showPick: true, noData: null };
  var POS_TITLE = { A: 'All skaters', F: 'Forwards', D: 'Defense', G: 'Goalies' };

  var LEVEL_LABEL = { '14U': '14U / U15', '16U': '16U / U18', '19U': '19U / U22', 'other': 'Other / no level' };
  var LEVEL_ORDER = ['14U', '16U', '19U', 'other'];
  // same convention as teamview: 14U == U15, 16U == U18, 19U == U22 (matched on the team name)
  function levelOf(name){
    var n = String(name || '').toUpperCase(), m = n.match(/\bU\s?(\d{2})/) || n.match(/\b(\d{2})\s?U\b/) || n.match(/\b(14|15|16|17|18|19|22)(?:AA|A|-\d)\b/);
    if(!m && /\bM15\b/.test(n)) return '14U';
    if(!m) return 'other';
    var k = +m[1];
    return (k === 14 || k === 15) ? '14U' : (k >= 16 && k <= 18) ? '16U' : (k === 19 || k === 22) ? '19U' : 'other';
  }
  function esc(s){ return A.esc(s); }
  function seasonLabel(si){ return D.meta.seasons[si]; }
  function byId(id){ for(var i = 0; i < A.COLS.length; i++) if(A.COLS[i].id === id) return A.COLS[i]; return null; }

  // every team-season in the Hub: { si, ti, name, games }
  function buildTeams(){
    var out = [], seen = new Map();
    D.bySeason.forEach(function(rows, si){
      var per = new Map();
      rows.forEach(function(r){ var o = per.get(r.ti); if(!o){ o = { si: si, ti: r.ti, maxgp: 0 }; per.set(r.ti, o); } if(r.gp > o.maxgp) o.maxgp = r.gp; });
      per.forEach(function(o){
        var name = D.meta.teams[o.ti], g = D.games.get(si + '|' + name);
        out.push({ si: si, ti: o.ti, name: name, level: levelOf(name), games: g != null ? g : o.maxgp });
      });
    });
    out.sort(function(a, b){ return b.si - a.si || a.name.localeCompare(b.name); });
    return out;
  }

  function rowsFor(team, pos){
    var master = getM();
    return (S.rowsOv || D.bySeason.get(team.si) || []).filter(function(r){ return r.ti === team.ti && (pos === 'A' ? A.posOf(r, master) !== 'G' : A.posOf(r, master) === pos); });
  }
  function fmt(c, v){
    if(v == null || isNaN(v)) return '–';
    if(c.fmt === 'c') return A.clock(v);
    if(c.fmt === 'p') return Math.round(v) + '%';
    if(c.fmt === 'd2') return v.toFixed(2);
    return c.rate ? v.toFixed(1) : String(Math.round(v));
  }

  function pickerHtml(){
    var all = A.colsFor(S.pos), cats = S.pos === 'G' ? ['Goaltending'] : A.CAT_ORDER, cur = S.sel[S.pos];
    var h = '<div class="ht-picker" id="hdPicker"><h4>Choose a variable</h4>';
    cats.forEach(function(cat){
      var cs = all.filter(function(c){ return c.cat === cat; });
      if(!cs.length) return;
      h += '<div class="ht-cat"><div class="ht-cat-t">' + esc(cat) + '</div>' + cs.map(function(c){
        return '<label><input type="radio" name="hdVar" value="' + c.id + '"' + (c.id === cur ? ' checked' : '') + '>' + esc(c.label) + '</label>';
      }).join('') + '</div>';
    });
    return h + '</div>';
  }
  function chartHtml(pos){
    var c = byId(S.sel[S.pos]), t = S.team;
    var head = '<div class="ht-chart-h"><h3>' + esc(t.name) + ' · ' + POS_TITLE[pos] + ' · ' + esc(c.label) + (c.rate ? ' / game' : '') + '</h3></div>';
    var master = getM();
    var vals = rowsFor(t, pos).map(function(r){
      var v = c.get(r); if(c.rate) v = r.gp > 0 ? v / r.gp : NaN;
      var p = D.players[r.pi], mm = master[p.pk];
      return { v: v, gp: r.gp, name: mm && mm.Name ? mm.Name : p.name, j: jerseyFn ? jerseyFn(p.pk) : '' };
    }).filter(function(x){ return !isNaN(x.v); }).sort(function(a, b){ return b.v - a.v; });
    if(!vals.length) return '<div class="ht-chart">' + head + '<div class="ht-note">No ' + POS_TITLE[pos].toLowerCase() + ' with this metric.</div></div>';
    var max = vals[0].v, min = vals[vals.length - 1].v, lo = min < 0 ? min : 0, span = (max - lo) || 1;
    return '<div class="ht-chart">' + head + vals.map(function(x){
      return '<div class="ht-bar" title="' + esc(x.name) + ' · ' + x.gp + ' GP"><span class="hi-j">' + esc(x.j || '') + '</span><span class="ht-bar-n">' + esc(x.name) + '</span><span class="ht-bar-t"><span class="ht-bar-f" style="width:' + (Math.max(0, (x.v - lo) / span) * 100).toFixed(1) + '%"></span></span><span class="ht-bar-v">' + fmt(c, x.v) + '</span></div>';
    }).join('') + '</div>';
  }

  // ---- 2-variable scatter: one dot per player, name above the dot ----
  function val(c, r){ var v = c.get(r); if(c.rate) v = r.gp > 0 ? v / r.gp : NaN; return v; }
  function niceStep(raw){ var p = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10)), f = raw / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; }
  function axisFmt(c, v, step){
    if(c.fmt === 'c') return A.clock(v);
    if(c.fmt === 'p') return Math.round(v) + '%';
    var d = step >= 1 ? 0 : (step >= 0.1 ? 1 : 2);
    return v.toFixed(d);
  }
  function selectHtml(id, cur){
    var all = A.colsFor(S.pos), cats = S.pos === 'G' ? ['Goaltending'] : A.CAT_ORDER;
    return '<select id="' + id + '">' + cats.map(function(cat){
      var cs = all.filter(function(c){ return c.cat === cat; });
      if(!cs.length) return '';
      return '<optgroup label="' + esc(cat) + '">' + cs.map(function(c){ return '<option value="' + c.id + '"' + (c.id === cur ? ' selected' : '') + '>' + esc(c.label) + '</option>'; }).join('') + '</optgroup>';
    }).join('') + '</select>';
  }
  function scatterSvg(cx, cy, pts){
    var W = 760, H = 480, m = { l: 66, r: 28, t: 28, b: 58 };
    var xs = pts.map(function(p){ return p.x; }), ys = pts.map(function(p){ return p.y; });
    function dom(a){ var lo = Math.min.apply(null, a), hi = Math.max.apply(null, a); if(lo === hi){ lo -= 1; hi += 1; } var pad = (hi - lo) * 0.1; return [lo - pad, hi + pad]; }
    var dx = dom(xs), dy = dom(ys);
    function ticks(d){ var step = niceStep((d[1] - d[0]) / 5), t = [], v = Math.ceil(d[0] / step) * step; for(; v <= d[1] + step * 1e-6; v += step) t.push(Math.round(v / step) * step); return { t: t, step: step }; }
    var tx = ticks(dx), ty = ticks(dy);
    function X(v){ return m.l + (v - dx[0]) / (dx[1] - dx[0]) * (W - m.l - m.r); }
    function Y(v){ return H - m.b - (v - dy[0]) / (dy[1] - dy[0]) * (H - m.t - m.b); }
    var g = '';
    ty.t.forEach(function(v){ g += '<line x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + Y(v).toFixed(1) + '" y2="' + Y(v).toFixed(1) + '" class="hd-grid"/><text x="' + (m.l - 8) + '" y="' + (Y(v) + 4).toFixed(1) + '" text-anchor="end" class="hd-tick">' + axisFmt(cy, v, ty.step) + '</text>'; });
    tx.t.forEach(function(v){ g += '<line y1="' + m.t + '" y2="' + (H - m.b) + '" x1="' + X(v).toFixed(1) + '" x2="' + X(v).toFixed(1) + '" class="hd-grid"/><text x="' + X(v).toFixed(1) + '" y="' + (H - m.b + 18) + '" text-anchor="middle" class="hd-tick">' + axisFmt(cx, v, tx.step) + '</text>'; });
    g += '<line x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + (H - m.b) + '" y2="' + (H - m.b) + '" class="hd-axis"/><line x1="' + m.l + '" x2="' + m.l + '" y1="' + m.t + '" y2="' + (H - m.b) + '" class="hd-axis"/>';
    g += '<text x="' + ((m.l + W - m.r) / 2) + '" y="' + (H - 12) + '" text-anchor="middle" class="hd-axt">' + esc(cx.label) + (cx.rate ? ' / game' : '') + '</text>';
    g += '<text transform="translate(16,' + ((m.t + H - m.b) / 2) + ') rotate(-90)" text-anchor="middle" class="hd-axt">' + esc(cy.label) + (cy.rate ? ' / game' : '') + '</text>';
    // labels: above the dot; nudge to a free slot when two would overlap
    var placed = [];
    function hit(a, b){ return !(a.x2 < b.x1 || a.x1 > b.x2 || a.y2 < b.y1 || a.y1 > b.y2); }
    pts.slice().sort(function(a, b){ return a.x - b.x; }).forEach(function(p){
      var px = X(p.x), py = Y(p.y), w = p.name.length * 5.6 + 4, best = null;
      [-9, 20, -22, 33, -35].some(function(dyo){
        var box = { x1: px - w / 2, x2: px + w / 2, y1: py + dyo - 11, y2: py + dyo + 2 };
        if(!placed.some(function(q){ return hit(box, q); })){ best = { dy: dyo, box: box }; return true; }
        return false;
      });
      if(!best){ var d0 = -9; best = { dy: d0, box: { x1: px - w / 2, x2: px + w / 2, y1: py + d0 - 11, y2: py + d0 + 2 } }; }
      placed.push(best.box);
      p.px = px; p.py = py; p.ly = py + best.dy;
    });
    pts.forEach(function(p){
      g += '<g><title>' + esc(p.name) + ' \u00b7 ' + p.gp + ' GP \u00b7 ' + esc(fmt(cx, p.x)) + ' / ' + esc(fmt(cy, p.y)) + '</title><circle cx="' + p.px.toFixed(1) + '" cy="' + p.py.toFixed(1) + '" r="5" class="hd-dot"/><text x="' + p.px.toFixed(1) + '" y="' + p.ly.toFixed(1) + '" text-anchor="middle" class="hd-lab">' + esc(p.name) + '</text></g>';
    });
    return '<svg class="hd-scatter" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(cy.label) + ' versus ' + esc(cx.label) + '">' + g + '</svg>';
  }
  function scatterHtml(pos, shared){
    var xy = S.xy[S.pos], cx = byId(xy.x), cy = byId(xy.y), master = getM();
    var rows = rowsFor(S.team, pos), pts = [];
    rows.forEach(function(r){
      var x = val(cx, r), y = val(cy, r);
      if(isNaN(x) || isNaN(y)) return;
      var p = D.players[r.pi], mm = master[p.pk];
      pts.push({ x: x, y: y, gp: r.gp, name: mm && mm.Name ? mm.Name : p.name });
    });
    var head = '<div class="ht-chart-h"><h3>' + esc(S.team.name) + ' \u00b7 ' + POS_TITLE[pos] + ' \u00b7 ' + esc(cy.label) + ' vs ' + esc(cx.label) + '</h3></div>' +
      (shared ? '' : '<div class="hd-xy"><label>Y axis ' + selectHtml('hdY', xy.y) + '</label></div>');
    var xsel = shared ? '' : '<div class="hd-xsel"><label>X axis ' + selectHtml('hdX', xy.x) + '</label></div>';
    if(!pts.length) return '<div class="ht-chart">' + head + '<div class="ht-note">No ' + POS_TITLE[pos].toLowerCase() + ' with both metrics.</div>' + xsel + '</div>';
    var skipped = rows.length - pts.length;
    return '<div class="ht-chart">' + head + scatterSvg(cx, cy, pts) + xsel + (skipped > 0 ? '<div class="hd-skip">' + skipped + ' player' + (skipped === 1 ? '' : 's') + ' not shown (no value for one of the metrics).</div>' : '') + '</div>';
  }

  function renderWarn(){
    var w = S.el.querySelector('#hdWarn'), t = S.team;
    if(!t && S.noData){ w.innerHTML = 'No TPE data found for ' + esc(S.noData) + ' in this season (or TPE data is still loading \u2013 try again in a moment).'; return; }
    w.innerHTML = (t && t.games < A.MIN_GP) ? 'Only ' + t.games + ' game' + (t.games === 1 ? '' : 's') + ' for this team in ' + esc(seasonLabel(t.si)) + ' – fewer than ' + A.MIN_GP + ', so the numbers may not be meaningful.' : '';
  }
  function renderContent(){
    var box = S.el.querySelector('#hdContent');
    if(!S.ready){ box.innerHTML = '<div class="ht-note">Loading TPE data…</div>'; return; }
    if(!S.team){ box.innerHTML = '<div class="ht-note">' + (S.noData ? 'No TPE data found for ' + esc(S.noData) + ' (or TPE data is still loading \u2013 try again in a moment).' : 'Click a team above to see its chart.') + '</div>'; return; }
    var all = S.pos === 'A', pl = all ? ['F', 'D'] : [S.pos];
    if(S.vars === 2){
      var xy = S.xy[S.pos], ctl = all ? '<div class="hd-xy"><label>Y axis ' + selectHtml('hdY', xy.y) + '</label><label>X axis ' + selectHtml('hdX', xy.x) + '</label></div>' : '';
      box.innerHTML = '<div class="ht-viz hd-chart hd-plot' + (all ? ' hd-multi' : '') + '">' + ctl + pl.map(function(q){ return scatterHtml(q, all); }).join('') + '</div>';
      return;
    }
    box.innerHTML = '<div class="hd-layout">' + pickerHtml() + '<div class="ht-viz hd-chart' + (all ? ' hd-multi' : '') + '">' + pl.map(chartHtml).join('') + '</div></div>';
  }
  function renderSeg(){
    S.el.querySelectorAll('#hdVars button').forEach(function(b){ b.classList.toggle('on', +b.dataset.v === S.vars); });
    S.el.querySelectorAll('#hdPos button').forEach(function(b){ b.classList.toggle('on', b.dataset.p === S.pos); });
  }
  function filtered(){ return (teamList || []).filter(function(t){ return S.seasons.has(t.si) && S.levels.has(t.level); }); }
  function teamText(t){ return t.name + (S.seasons.size > 1 ? ' \u00b7 ' + seasonLabel(t.si) : ''); }
  // multi-select dropdowns (Season, Level) with a Select all box
  function ddItems(kind){
    if(kind === 'season') return D.meta.seasons.map(function(l, i){ return { v: i, label: l }; }).reverse();
    return LEVEL_ORDER.map(function(k){ return { v: k, label: LEVEL_LABEL[k] }; });
  }
  function renderDd(kind){
    var wrap = S.el.querySelector('#hd' + (kind === 'season' ? 'Season' : 'Level') + 'Dd'), set = kind === 'season' ? S.seasons : S.levels, items = ddItems(kind);
    var n = items.filter(function(it){ return set.has(it.v); }).length, all = n === items.length;
    wrap.querySelector('.hd-ddb').textContent = all ? (kind === 'season' ? 'All seasons' : 'All levels') : n === 1 ? items.filter(function(it){ return set.has(it.v); })[0].label : n === 0 ? 'None' : n + (kind === 'season' ? ' seasons' : ' levels');
    wrap.querySelector('.hd-ddp').innerHTML = '<label class="hd-all"><input type="checkbox" data-dd="' + kind + '" data-all="1"' + (all ? ' checked' : '') + '>Select all</label>' +
      items.map(function(it){ return '<label><input type="checkbox" data-dd="' + kind + '" value="' + it.v + '"' + (set.has(it.v) ? ' checked' : '') + '>' + esc(it.label) + '</label>'; }).join('');
  }
  function pickSeason(){
    var fr = S.el && S.el.querySelector('#hdPick'), ids = Array.from(S.seasons);
    if(!fr || !fr.contentWindow || !ids.length || !D) return;
    try{ fr.contentWindow.postMessage({ tpeSeason: String(seasonLabel(Math.max.apply(null, ids))).replace('\u2013', '-') }, '*'); }catch(e){}
  }
  function renderPick(){
    var w = S.el.querySelector('#hdPickWrap'), b = S.el.querySelector('#hdBrowse');
    w.style.display = S.showPick ? '' : 'none';
    b.textContent = S.showPick ? 'Hide all teams' : 'Browse all teams';
  }
  function afterFilterChange(){
    var inp = S.el.querySelector('#hdTeam');
    if(S.team && !(S.seasons.has(S.team.si) && S.levels.has(S.team.level))){ S.team = null; inp.value = ''; }
    else if(S.team) inp.value = teamText(S.team);
    renderDd('season'); renderDd('level'); renderList(); renderWarn(); renderContent(); pickSeason();
  }
  function renderList(){
    var list = S.el.querySelector('#hdList'), q = S.el.querySelector('#hdTeam').value.trim().toLowerCase();
    if(!teamList){ list.innerHTML = ''; return; }
    var multi = S.seasons.size > 1;
    var m = filtered().filter(function(t){ return !q || (t.name + (multi ? ' ' + seasonLabel(t.si) : '')).toLowerCase().indexOf(q) >= 0; }).slice(0, 40);
    list.innerHTML = m.length ? m.map(function(t){
      return '<div class="hd-item" data-k="' + t.si + '|' + t.ti + '"><span>' + esc(t.name) + (multi ? ' \u00b7 ' + esc(seasonLabel(t.si)) : '') + '</span><span class="' + (t.games < A.MIN_GP ? 'ht-low' : '') + '">' + t.games + ' gm</span></div>';
    }).join('') : '<div class="hd-item" style="cursor:default">No matching teams</div>';
  }

  function build(el){
    el.innerHTML =
      '<div class="ht-head ht-static"><h2>Team data <span class="ht-sub">one variable, one team</span></h2></div>' +
      '<div class="ht-body" style="display:block">' +
        '<div class="hd-controls"><span class="ht-seg" id="hdVars"><button type="button" data-v="1">1 variable</button><button type="button" data-v="2">2 variables</button></span>' +
        '<span class="ht-seg" id="hdPos"><button type="button" data-p="A">All</button><button type="button" data-p="F">F</button><button type="button" data-p="D">D</button><button type="button" data-p="G">G</button></span></div>' +
        '<div class="hd-team"><div class="hd-field hd-combo-wrap"><label>Team</label><div class="hd-combo"><input id="hdTeam" type="search" autocomplete="off" placeholder="Search teams\u2026"><div class="hd-list" id="hdList"></div></div></div>' +
        '<div class="hd-field"><label>Season</label><div class="hd-dd" id="hdSeasonDd"><button type="button" class="hd-ddb">\u2013</button><div class="hd-ddp"></div></div></div>' +
        '<div class="hd-field"><label>Level</label><div class="hd-dd" id="hdLevelDd"><button type="button" class="hd-ddb">\u2013</button><div class="hd-ddp"></div></div></div>' +
        '<div class="hd-field"><label>&nbsp;</label><span class="ht-seg"><button type="button" id="hdBrowse">Hide all teams</button></span></div></div>' +
        '<div id="hdPickWrap"><iframe id="hdPick" title="Pick a team" src="teamview.html?view=tpepick" style="width:100%;height:700px;border:0;display:block"></iframe></div>' +
        '<div class="hd-warn" id="hdWarn"></div>' +
        '<div id="hdContent"></div>' +
      '</div>';
    var inp = el.querySelector('#hdTeam'), list = el.querySelector('#hdList');
    inp.addEventListener('focus', function(){ renderList(); list.classList.add('open'); });
    inp.addEventListener('input', function(){ renderList(); list.classList.add('open'); });
    el.querySelector('#hdPick').addEventListener('load', pickSeason);
    document.addEventListener('click', function(e){
      if(!e.target.closest || !e.target.closest('.hd-combo')) list.classList.remove('open');
      if(!e.target.closest || !e.target.closest('.hd-dd')) el.querySelectorAll('.hd-dd.open').forEach(function(x){ x.classList.remove('open'); });
    });
    window.addEventListener('message', function(e){
      var d = e.data, fr = el.querySelector('#hdPick');
      if(!d || !fr || e.source !== fr.contentWindow) return;
      if(d.tpePickH){ fr.style.height = Math.max(400, d.tpePickH + 8) + 'px'; return; }
      if(!d.tpePick || !teamList) return;
      var p = d.tpePick, si = D.meta.seasons.indexOf(String(p.season).replace('-', '\u2013')), hit = null;
      if(si < 0) si = D.meta.seasons.indexOf(p.season);
      if(!p.hub && p.tm){ try{ p.hub = A.hubNameFor ? A.hubNameFor(p.tm, p.season) : null; }catch(err){ console.error('HubData pick:', err); } }
      if(p.hub) hit = teamList.filter(function(x){ return x.si === si && x.name === p.hub; })[0] || null;
      S.team = hit; S.noData = hit ? null : p.team;
      if(hit){ S.seasons = new Set([hit.si]); S.levels.add(hit.level); S.showPick = false; el.querySelector('#hdTeam').value = teamText(hit); renderDd('season'); renderDd('level'); renderList(); renderPick(); }
      renderWarn(); renderContent();
    });
    el.addEventListener('click', function(e){
      var t = e.target, b;
      if((b = t.closest('.hd-ddb'))){ var dd = b.parentNode, was = dd.classList.contains('open'); el.querySelectorAll('.hd-dd.open').forEach(function(x){ x.classList.remove('open'); }); if(!was) dd.classList.add('open'); return; }
      if((b = t.closest('#hdVars button'))){ S.vars = +b.dataset.v; renderSeg(); renderContent(); return; }
      if(t.closest('#hdBrowse')){ S.showPick = !S.showPick; renderPick(); pickSeason(); return; }
      if((b = t.closest('#hdPos button'))){ S.pos = b.dataset.p; renderSeg(); renderContent(); return; }
      if((b = t.closest('.hd-item[data-k]'))){
        var k = b.dataset.k.split('|'), si = +k[0], ti = +k[1];
        S.team = teamList.filter(function(x){ return x.si === si && x.ti === ti; })[0] || null;
        if(S.team) inp.value = teamText(S.team);
        S.noData = null; S.showPick = false; list.classList.remove('open'); renderList(); renderPick(); renderWarn(); renderContent();
      }
    });
    el.addEventListener('change', function(e){
      var t = e.target;
      if(t.dataset && t.dataset.dd){
        var kind = t.dataset.dd, set = kind === 'season' ? S.seasons : S.levels;
        if(t.dataset.all){ set.clear(); if(t.checked) ddItems(kind).forEach(function(it){ set.add(it.v); }); }
        else { var v = kind === 'season' ? +t.value : t.value; if(t.checked) set.add(v); else set.delete(v); }
        afterFilterChange(); return;
      }
      if(t.name === 'hdVar'){ S.sel[S.pos] = t.value; renderContent(); }
      else if(t.id === 'hdX'){ S.xy[S.pos].x = t.value; renderContent(); }
      else if(t.id === 'hdY'){ S.xy[S.pos].y = t.value; renderContent(); }
    });
  }

  window.HubData = {
    init: function(el, o){
      S.el = el; el.className = 'card ht-card open'; build(el); renderSeg(); renderPick(); renderContent();
      A = window.HubTeam && window.HubTeam.api;
      if(!A){ el.querySelector('#hdContent').innerHTML = '<div class="ht-note">TPE data unavailable.</div>'; return; }
      A.load().then(function(d){
        D = d; teamList = buildTeams(); S.seasons = new Set([Math.max.apply(null, teamList.map(function(t){ return t.si; }))]); S.ready = true; renderDd('season'); renderDd('level'); renderList(); renderContent(); pickSeason();
      }).catch(function(err){ console.error('HubData:', err); el.querySelector('#hdContent').innerHTML = '<div class="ht-note">TPE data unavailable.</div>'; });
      if(o && o.masterUrl){
        fetch(o.masterUrl, { cache: 'no-store' }).then(function(r){ return r.json(); }).then(function(rows){
          MASTER = {}; rows.forEach(function(r){ if(r.PersonKey) MASTER[r.PersonKey] = r; });
          if(S.ready){ renderContent(); }
        }).catch(function(err){ console.error('HubData master:', err); });
      }
    },
    // Card mode (teamview.html, Team TPE data card): same presentation for one already-matched Hub team.
    // o = { team: {si, ti, name, games}, getMaster: fn, rows: [row objects] | null, lead: html placed first in the controls row }. Safe to call again on every re-render of the host card.
    mountCard: function(box, o){
      A = window.HubTeam && window.HubTeam.api;
      if(!A || !box) return null;
      getMasterFn = o.getMaster || null; jerseyFn = o.jersey || null;
      return A.load().then(function(d){
        D = d; S.el = box; S.team = o.team; S.ready = true; S.noData = null;
        S.rowsOv = o.rows || null;      // card mode: rows rebuilt from a chosen set of games (same shape as hub_player_seasons rows); null = the season sums
        box.innerHTML = '<div class="hd-controls">' + (o.lead || '') + '<span class="ht-seg" id="hdVars"><button type="button" data-v="1">1 variable</button><button type="button" data-v="2">2 variables</button></span>' +
          '<span class="ht-seg" id="hdPos"><button type="button" data-p="A">All</button><button type="button" data-p="F">F</button><button type="button" data-p="D">D</button><button type="button" data-p="G">G</button></span></div>' +
          '<div class="hd-warn" id="hdWarn"></div><div id="hdContent"></div>';
        box.addEventListener('click', function(e){
          var b;
          if((b = e.target.closest('#hdVars button'))){ S.vars = +b.dataset.v; renderSeg(); renderContent(); }
          else if((b = e.target.closest('#hdPos button'))){ S.pos = b.dataset.p; renderSeg(); renderContent(); }
        });
        box.addEventListener('change', function(e){
          var t = e.target;
          if(t.name === 'hdVar'){ S.sel[S.pos] = t.value; renderContent(); }
          else if(t.id === 'hdX'){ S.xy[S.pos].x = t.value; renderContent(); }
          else if(t.id === 'hdY'){ S.xy[S.pos].y = t.value; renderContent(); }
        });
        renderSeg(); renderWarn(); renderContent();
      });
    },
    getMaster: function(){ return getM(); }
  };
})();
