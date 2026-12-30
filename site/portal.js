/* collegeview > League > Transfer Portal.
   portal.json (Gopher Puck D1 women, built by tools/build_portal.js) supplies who entered and their stats;
   xp.json (what the school Transfers tab reads) wins on destination/status, so the two views agree. */
(function(){
  const SKATER = [["Player Games","GP"],["Player Goals","G"],["Player Assists","A"],["Player Points","PTS"],["PtPG","PtPG"],["Player +/-","+/-"],["PIM","PIM"],["Shots","Shots"],["Sh%","Sh%"],["PPG","PPG"],["SHG","SHG"],["GWG","GWG"],["FO%","FO%"]];
  const GOALIE = [["Goalie Games","GP"],["Goalie Wins","W"],["Goalie Losses","L"],["Goalie Ties","T"],["Goalie Min","Min"],["GA","GA"],["Goalie GAA","GAA"],["SV","SV"],["Goalie SV%","SV%"],["SH","SO"],["League","League"]];
  const STATUS = [["all","Everyone"],["d1","New D1 school"],["other","Left D1"],["none","No destination"],["withdrawn","Withdrawn / returned"],["retired","Retired"]];
  const STORE = "cv-portal-cols-v2";
  // the default view; every Gopher Puck stat below can be added from the Stats Explorer
  const MAIN = { sk:[["flag","Flag"],["pts","G+A bar"],["hgp","GP (Hudl)"],["toi","TOI/GP (Hudl)"]],
                 gk:[["flag","Flag"],["hgp","GP (Hudl)"],["toi","TOI/GP (Hudl)"]] };
  const DEFAULTS = { sk:["flag","pts","hgp","toi"], gk:["flag","hgp","toi","Goalie SV%","Goalie GAA"] };
  const S = { year:null, status:"all", pos:"all", q:"", sort:{sk:{k:"date",d:-1}, gk:{k:"date",d:-1}}, explorer:false, tab:"sk",
              on:{ sk:new Set(DEFAULTS.sk), gk:new Set(DEFAULTS.gk) } };
  try{ const v = JSON.parse(localStorage.getItem(STORE)||"null"); if(v){ S.on.sk = new Set(v.sk); S.on.gk = new Set(v.gk); } }catch(_){}
  let DATA = null, LOADING = null, FAILED = false, HUDL = null, HOME = {};

  const getJson = f => fetch("/data/"+f+"?_cb="+Date.now(), {cache:"no-store"}).then(r=>r.ok?r.json():Promise.reject(r.status));

  function build(portal, xpRows){
    const byId = {}; xpRows.forEach(r=>{ if(r.id) byId[r.id] = r; });
    const used = new Set(), years = {};
    const classify = (x, from, gpTo) => {
      if(x && (x.status==="withdrawn" || x.status==="returned")) return { st:"withdrawn", to: x.status==="returned"?"Returned":"Withdrawn" };
      let to = (x && x["DESTINATION TEAM"]) || gpTo || "";
      const up = to.toUpperCase();
      if(up==="RETIRED") return { st:"retired", to:"Retired" };
      // xp still has them as gone (not on the old roster), so a "withdrawn" flag alone is not trusted
      if(up==="WITHDRAWN") return x && x.status==="left" ? { st:"none", to:"" } : { st:"withdrawn", to:"Withdrawn" };
      if(!to) return { st:"none", to:"" };
      if(to===from) return { st:"withdrawn", to:"Returned" };
      return { st: ALL_SCHOOLS.includes(to) ? "d1" : "other", to };
    };
    Object.keys(portal.years).forEach(y=>{
      years[y] = portal.years[y].map(p=>{
        const x = p.xp ? byId[p.xp] : null; if(x) used.add(p.xp);
        const from = x ? x["TEAM LEAVING"] : p.from;
        return { year:y, name: x?x.NAME:p.n, pk: x?x.personkey:p.pk, date:p.date || (x&&x["DATE ADDED"]) || "", from,
          pos: String(p.pos || (x&&x.POS) || "").charAt(0), yr: p.yr, elig:p.elig, nc:p.nc, gt:p.gt, dsa:p.dsa,
          note: (x&&x.NOTABLE) || p.note || "", season:p.season, stats:p.st || {}, ...classify(x, from, p.to) };
      });
    });
    // rows only xp.json knows about: the school tabs show them, so this list does too
    xpRows.forEach(x=>{
      if(!x.id || used.has(x.id)) return;
      const y = String(x.YEAR);
      (years[y] = years[y] || []).push({ year:y, name:x.NAME, pk:x.personkey, date:x["DATE ADDED"]||"", from:x["TEAM LEAVING"],
        pos:String(x.POS||"").charAt(0), yr:normYr(x["YR."]), note:x.NOTABLE||"", stats:{}, ...classify(x, x["TEAM LEAVING"], "") });
    });
    return { years, generated: portal.generated };
  }

  function load(){
    if(!LOADING) LOADING = Promise.all([getJson("portal.json"), loadXP(), getJson("ncaa/site/season_totals.json").catch(()=>null)])
      .then(([p,x,h])=>{ HUDL = h; HOME = {}; x.forEach(r=>{ if(r["STATE/COUNTRY"]) HOME[r.personkey] = r["STATE/COUNTRY"]; }); DATA = build(p,x); })
      .catch(err=>{ console.warn("portal load failed", err); FAILED = true; LOADING = null; })
      .then(()=>{ if(MODE==="league" && LEAGUE_MODE==="portal") render(); });
    return LOADING;
  }

  // Home-country flag(s): roster / Master first (same rule as the Rosters tab), else the hometown on the transfer row.
  const US_CA = { us:"alabama alaska arizona arkansas california colorado connecticut delaware florida georgia hawaii idaho illinois indiana iowa kansas kentucky louisiana maine maryland massachusetts michigan minnesota mississippi missouri montana nebraska nevada new_hampshire new_jersey new_mexico new_york north_carolina north_dakota ohio oklahoma oregon pennsylvania rhode_island south_carolina south_dakota tennessee texas utah vermont virginia washington washington_dc west_virginia wisconsin wyoming usa united_states",
                  ca:"canada ontario quebec british_columbia alberta manitoba saskatchewan nova_scotia new_brunswick newfoundland prince_edward_island yukon northwest_territories" };
  let ROSTER_HOME = null, ROSTER_SRC = null;
  function flags(r){
    if(ROSTER_SRC !== COLROSTERS_STATIC){
      ROSTER_SRC = COLROSTERS_STATIC; ROSTER_HOME = {};
      Object.keys(ROSTER_SRC||{}).sort().forEach(se=>Object.values(ROSTER_SRC[se]).forEach(ro=>(ro||[]).forEach(p=>{ if(p.pk) ROSTER_HOME[p.pk] = p; })));
    }
    const list = citizenFlags(ROSTER_HOME[r.pk] || {pk:r.pk});
    if(!list.length || (list.length===1 && !ROSTER_HOME[r.pk] && !MASTER_BY_PK[r.pk])){
      const h = String(HOME[r.pk]||"").trim().toLowerCase(), k = " "+h.replace(/ /g,"_")+" ";
      const c = !h ? "" : (" "+US_CA.us+" ").includes(k) ? "us" : (" "+US_CA.ca+" ").includes(k) ? "ca" : (FLAG_ALIASES[h]||"");
      if(c && !list.includes(c)) list.unshift(c);
    }
    return list;
  }

  // Hudl college season (the only one held): the row for the school the player went to or came from
  function hudl(r){
    const by = HUDL && HUDL.players[r.pk]; if(!by) return null;
    const keys = Object.keys(by), s = keys.includes(r.to) ? r.to : keys.includes(r.from) ? r.from : keys.length===1 ? keys[0] : null;
    return s ? by[s] : null;
  }
  // G and A: the current portal year uses the same Hudl games as GP and TOI; earlier years use the season before the portal
  function scoring(r){
    const h = hudl(r);
    if(h && `${r.year-1}-${String(r.year).slice(2)}` === HUDL.season) return { g:h.g, a:h.a, season:HUDL.season };
    const g = r.stats["Player Goals"], a = r.stats["Player Assists"];
    return g===undefined || g==="" ? null : { g:+g, a:+a||0, season:r.season };
  }

  // Class year from colrosters.json (more reliable than Gopher Puck). Portal year 2027 = leaving after 2026-27, so read that
  // season on the old school first; if she isn't on it, the nearest earlier roster, then a later one. The season is shown.
  const seasonOf = y => `${y-1}-${String(y).slice(2)}`;
  const nameKey = pk => { const [l,f] = String(pk||"").split("|"); return l+"|"+(f||"").charAt(0); };
  const YR_ORDER = ["fr","r-fr","so","r-so","jr","r-jr","sr","r-sr","gr","5th"];
  function classYear(r){
    const src = COLROSTERS_STATIC || {}, want = seasonOf(r.year), from = r.from==="Dartmouth College" ? "Dartmouth" : r.from;
    const all = Object.keys(src).sort();
    const order = all.filter(s=>s<=want).reverse().concat(all.filter(s=>s>want).slice(0,1)); // never more than one season later
    for(const se of order){
      const ro = src[se][from] || [];
      let p = ro.find(q=>q.pk===r.pk && q.y);
      if(!p){ const near = ro.filter(q=>nameKey(q.pk)===nameKey(r.pk) && q.y); if(near.length===1) p = near[0]; }
      if(!p) p = Object.values(src[se]).flat().find(q=>q && q.pk===r.pk && q.y);
      if(p) return { y:p.y, season:se };
    }
    return { y:r.yr||"", season:"" };
  }
  const yrCell = r => { const c = classYear(r); return !c.y ? "<td></td>" : c.season
    ? `<td title="Class year on the ${c.season} college roster">${esc(c.y)} <span class="pt-yrs">${c.season.slice(2)}</span></td>`
    : `<td class="pt-dim" title="Not on a college roster we have: class year from Gopher Puck">${esc(c.y)}</td>`; };

  const dateNum = d => { const m = /^(\d+)\/(\d+)\/(\d+)/.exec(d||""); return m ? +m[3]*10000 + +m[1]*100 + +m[2] : 0; };
  const sortVal = (r,k) => k==="flag" ? (flags(r).map(c=>FLAG_NAMES[c]).join(" / ") || null)
    : k==="pts" ? (s=>s?s.g+s.a+s.g/1000:null)(scoring(r))
    : k==="hgp" ? (h=>h?h.gp:null)(hudl(r)) : k==="toi" ? (h=>h?h.toi/h.gp:null)(hudl(r))
    : k==="date" ? dateNum(r.date) : k==="yr" ? (i=>i<0?null:i)(YR_ORDER.indexOf(classYear(r).y.toLowerCase()))
    : ["name","from","to","pos","elig"].includes(k) ? String(r[k]||"").toLowerCase()
    : (r.stats[k]===undefined || r.stats[k]==="" ? null : (isNaN(+r.stats[k]) ? String(r.stats[k]) : +r.stats[k]));
  function sortRows(rows, {k,d}){
    return rows.slice().sort((a,b)=>{
      const x = sortVal(a,k), y = sortVal(b,k);
      if(x===null || y===null) return x===y ? 0 : x===null ? 1 : -1; // blanks always last
      return (x<y?-1:x>y?1:a.name.localeCompare(b.name)) * d;
    });
  }
  const fmt = (k,v) => v===undefined || v==="" ? "" : (k==="Goalie SV%" ? (+v).toFixed(3).replace(/^0/,"") : (k==="Goalie GAA"||k==="PtPG") ? (+v).toFixed(2) : esc(v));

  function table(kind, rows, title){
    if(!rows.length) return "";
    const cols = (kind==="sk"?SKATER:GOALIE).filter(c=>S.on[kind].has(c[0]));
    const so = S.sort[kind], show = k => S.on[kind].has(k);
    const maxPts = Math.max(1, ...rows.map(r=>(s=>s?s.g+s.a:0)(scoring(r))));
    const maxToi = Math.max(1, ...rows.map(r=>(h=>h?h.toi/h.gp:0)(hudl(r))));
    const hs = HUDL ? HUDL.season.slice(2) : "";
    const ptsCell = r => { const s = scoring(r); if(!s) return '<td></td>';
      return `<td title="${s.g} G + ${s.a} A = ${s.g+s.a} PTS (${esc(s.season||"")})"><span class="pt-bar2"><span class="pt-track">${s.g?`<span class="pt-g" style="width:${s.g/maxPts*100}%">${s.g}</span>`:""}${s.a?`<span class="pt-a" style="width:${s.a/maxPts*100}%">${s.a}</span>`:""}</span><b>${s.g+s.a}</b><small>${esc((s.season||"").slice(2))}</small></span></td>`; };
    const toiCell = r => { const h = hudl(r); if(!h) return '<td></td>'; const t = Math.round(h.toi/h.gp);
      return `<td><span class="pt-bar2"><span class="pt-track toi"><span class="pt-t" style="width:${h.toi/h.gp/maxToi*100}%"></span></span><b>${Math.floor(t/60)}:${String(t%60).padStart(2,"0")}</b></span></td>`; };
    const main = r => (show("pts")&&kind==="sk" ? ptsCell(r) : "")
      + (show("hgp") ? `<td>${(h=>h?`<span class="pt-pill">${h.gp}</span>`:"")(hudl(r))}</td>` : "")
      + (show("toi") ? toiCell(r) : "");
    const th = (k,l,cls)=>`<th class="${cls||""}" data-pt-sort="${kind}|${esc(k)}">${l}${so.k===k?(so.d>0?" &#9650;":" &#9660;"):""}</th>`;
    const body = sortRows(rows, so).map(r=>{
      const flags_ = (r.gt?'<span class="pt-flag gt" title="Grad transfer">GT</span>':"") + (r.nc?'<span class="pt-flag nc" title="No contact">NC</span>':"") + (r.dsa?'<span class="pt-flag dsa" title="Designated student-athlete">DSA</span>':"");
      const to = r.st==="d1" ? `<span class="pt-in">${esc(r.to)}</span>` : r.st==="other" ? esc(r.to) : `<span class="pt-dim">${r.st==="none"?"—":esc(r.to)}</span>`;
      const cit = `<span class="r-cit pt-cit" title="${esc(flags(r).map(c=>FLAG_NAMES[c]).join(" / "))}">${flags(r).map(c=>`<img src="flags/${c}.svg" alt="${esc(FLAG_NAMES[c])}" loading="lazy">`).join("")}</span>`;
      return `<tr><td class="pt-name"${r.note?` title="${esc(r.note)}"`:""}>${nameLink(r.name, r.pk)}${flags_}</td>${show("flag")?`<td>${cit}</td>`:""}<td>${r.pos?`<span class="mv-pos pt-pos pos-${esc(r.pos)}">${esc(r.pos)}</span>`:""}</td>${yrCell(r)}<td class="pt-out">${esc(r.from)}</td><td>${to}</td>${main(r)}
        ${S.year==="all"?`<td>${r.year}</td>`:""}<td class="pt-dim">${esc(r.date)}</td><td>${esc(r.elig||"")}</td>
        ${cols.map(c=>`<td class="num">${fmt(c[0], r.stats[c[0]])}</td>`).join("")}
        ${cols.length?`<td class="pt-dim">${r.season?r.season.slice(2):""}</td>`:""}</tr>`;
    }).join("");
    return `<div class="pt-title">${title} <span>${rows.length}</span></div>
      <div class="pt-wrap"><table class="pt-table"><thead><tr>
        ${th("name","Player","pt-name")}${show("flag")?th("flag","Flag"):""}${th("pos","Pos")}${th("yr","Yr")}${th("from","From")}${th("to","To")}
        ${show("pts")&&kind==="sk"?th("pts",'<span class="pt-key g"></span>G + <span class="pt-key a"></span>A = PTS'):""}
        ${show("hgp")?th("hgp","GP "+hs):""}${show("toi")?th("toi","TOI/GP "+hs):""}
        ${S.year==="all"?"<th>Portal</th>":""}${th("date","Date")}${th("elig","Elig")}
        ${cols.map(c=>th(c[0],c[1],"num")).join("")}${cols.length?'<th title="Season the stats are from">Stats</th>':""}
      </tr></thead><tbody>${body}</tbody></table></div>`;
  }

  function summary(rows){
    const n = (f,p) => rows.filter(r=>f(r) && (!p || r.pos===p)).length;
    const line = (label,f,st) => `<tr class="${st&&S.status===st?"on":""}" ${st?`data-pt-status="${st}"`:""}><th>${label}</th><td>${n(f,"F")}</td><td>${n(f,"D")}</td><td>${n(f,"G")}</td><td><b>${n(f)}</b></td></tr>`;
    return `<table class="pt-sum"><thead><tr><th></th><th>F</th><th>D</th><th>G</th><th>Total</th></tr></thead><tbody>
      ${line("In portal", ()=>true, "all")}
      ${STATUS.slice(1).map(([k,l])=>line(l, r=>r.st===k, k)).join("")}
    </tbody></table>`;
  }

  function explorer(){
    const list = MAIN[S.tab].concat(S.tab==="sk" ? SKATER : GOALIE);
    return `<div class="pt-explorer">
      <div class="pt-ex-head">
        <div class="season-bar"><button class="seasonbtn ${S.tab==="sk"?"active":""}" data-pt-tab="sk">Skater</button><button class="seasonbtn ${S.tab==="gk"?"active":""}" data-pt-tab="gk">Goalie</button></div>
        <span><button type="button" class="pt-link" data-pt-default>Default</button> · <button type="button" class="pt-link" data-pt-all>Select all</button> · <button type="button" class="pt-link" data-pt-none>Clear</button></span>
      </div>
      <div class="pt-ex-grid">${list.map(([k,l])=>`<label><input type="checkbox" data-pt-stat="${esc(k)}" ${S.on[S.tab].has(k)?"checked":""}> ${l}</label>`).join("")}</div>
    </div>`;
  }

  function filtered(){
    const all = S.year==="all" ? Object.keys(DATA.years).flatMap(y=>DATA.years[y]) : (DATA.years[S.year]||[]);
    const q = S.q.trim().toLowerCase();
    return all.filter(r=>(S.status==="all"||r.st===S.status) && (S.pos==="all"||r.pos===S.pos)
      && (!q || (r.name+" "+r.from+" "+r.to).toLowerCase().includes(q)));
  }
  function tables(){
    const rows = filtered();
    return (table("sk", rows.filter(r=>r.pos!=="G"), "Skaters") + table("gk", rows.filter(r=>r.pos==="G"), "Goalies"))
      || '<div class="placeholder">No players match.</div>';
  }

  function render(){
    const el = document.getElementById("leagueView"); if(!el) return;
    const head = `${reportTabsHtml()}<div class="league-head"><div class="league-title">Transfer Portal</div>${DATA?`<div class="pt-src">D1 women · portal: <a href="https://gopherpucklive.com/ncaa-transfer-portal/" target="_blank" rel="noopener">Gopher Puck Live</a>, pulled ${esc(DATA.generated)}${HUDL?` · GP and TOI: Hudl ${esc(HUDL.season)}, through ${esc(HUDL.through)}`:""}</div>`:""}</div>`;
    if(!DATA){
      el.innerHTML = head + `<div class="placeholder">${FAILED?"Couldn't load the portal data. Switch reports and back to retry.":"Loading portal data…"}</div>`;
      wireReportTabs(el);
      if(!FAILED) load(); else FAILED = false;
      return;
    }
    const years = Object.keys(DATA.years).sort().reverse();
    if(!S.year) S.year = years[0];
    const yearRows = S.year==="all" ? years.flatMap(y=>DATA.years[y]) : DATA.years[S.year];
    const btn = (attr,v,label,on)=>`<button class="seasonbtn ${on?"active":""}" ${attr}="${v}">${label}</button>`;
    el.innerHTML = head + `
      <div class="season-bar pt-bar">${years.map(y=>btn("data-pt-year",y,y,S.year===y)).join("")}${btn("data-pt-year","all","All",S.year==="all")}</div>
      ${summary(yearRows)}
      <div class="pt-controls">
        <div class="season-bar">${[["all","All"],["F","F"],["D","D"],["G","G"]].map(([v,l])=>btn("data-pt-pos",v,l,S.pos===v)).join("")}</div>
        <select data-pt-statussel aria-label="Status">${STATUS.map(([k,l])=>`<option value="${k}" ${S.status===k?"selected":""}>${l}</option>`).join("")}</select>
        <input type="search" data-pt-q placeholder="Search player or school" value="${esc(S.q)}">
        <button type="button" class="seasonbtn ${S.explorer?"active":""}" data-pt-explorer>Stats Explorer</button>
      </div>
      ${S.explorer?explorer():""}
      <div data-pt-tables>${tables()}</div>`;
    wireReportTabs(el);
    const on = (sel,ev,fn)=>el.querySelectorAll(sel).forEach(n=>n.addEventListener(ev, ()=>fn(n)));
    const save = ()=>{ try{ localStorage.setItem(STORE, JSON.stringify({sk:[...S.on.sk], gk:[...S.on.gk]})); }catch(_){} render(); };
    on("[data-pt-year]","click", n=>{ S.year = n.dataset.ptYear; render(); });
    on("[data-pt-status]","click", n=>{ S.status = n.dataset.ptStatus; render(); });
    on("[data-pt-statussel]","change", n=>{ S.status = n.value; render(); });
    on("[data-pt-pos]","click", n=>{ S.pos = n.dataset.ptPos; render(); });
    on("[data-pt-q]","input", n=>{ S.q = n.value; el.querySelector("[data-pt-tables]").innerHTML = tables(); wireSort(); });
    on("[data-pt-explorer]","click", ()=>{ S.explorer = !S.explorer; render(); });
    on("[data-pt-tab]","click", n=>{ S.tab = n.dataset.ptTab; render(); });
    on("[data-pt-stat]","change", n=>{ S.on[S.tab][n.checked?"add":"delete"](n.dataset.ptStat); save(); });
    on("[data-pt-all]","click", ()=>{ S.on[S.tab] = new Set(MAIN[S.tab].concat(S.tab==="sk"?SKATER:GOALIE).map(s=>s[0])); save(); });
    on("[data-pt-default]","click", ()=>{ S.on[S.tab] = new Set(DEFAULTS[S.tab]); save(); });
    on("[data-pt-none]","click", ()=>{ S.on[S.tab] = new Set(); save(); });
    function wireSort(){
      el.querySelectorAll("[data-pt-sort]").forEach(h=>h.addEventListener("click", ()=>{
        const [kind,k] = h.dataset.ptSort.split("|"), so = S.sort[kind];
        S.sort[kind] = so.k===k ? {k, d:-so.d} : {k, d: ["name","flag","from","to","pos","yr"].includes(k) ? 1 : -1};
        el.querySelector("[data-pt-tables]").innerHTML = tables(); wireSort();
      }));
    }
    wireSort();
  }
  window.renderPortal = render;
})();
