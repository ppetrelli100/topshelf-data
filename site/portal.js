/* collegeview > League > Transfer Portal.
   portal.json (Gopher Puck D1 women, built by tools/build_portal.js) supplies who entered and their stats;
   xp.json (what the school Transfers tab reads) wins on destination/status, so the two views agree. */
(function(){
  const SKATER = [["Player Games","GP"],["Player Goals","G"],["Player Assists","A"],["Player Points","PTS"],["PtPG","PtPG"],["Player +/-","+/-"],["PIM","PIM"],["Shots","Shots"],["Sh%","Sh%"],["PPG","PPG"],["SHG","SHG"],["GWG","GWG"],["FO%","FO%"]];
  const GOALIE = [["Goalie Games","GP"],["Goalie Wins","W"],["Goalie Losses","L"],["Goalie Ties","T"],["Goalie Min","Min"],["GA","GA"],["Goalie GAA","GAA"],["SV","SV"],["Goalie SV%","SV%"],["SH","SO"],["League","League"]];
  const STATUS = [["all","Everyone"],["d1","New D1 school"],["other","Left D1"],["none","No destination"],["withdrawn","Withdrawn / returned"],["retired","Retired"]];
  const STORE = "cv-portal-stats";
  const S = { year:null, status:"all", pos:"all", q:"", sort:{sk:{k:"date",d:-1}, gk:{k:"date",d:-1}}, explorer:false, tab:"sk",
              on:{ sk:new Set(SKATER.map(s=>s[0])), gk:new Set(GOALIE.map(s=>s[0])) } };
  try{ const v = JSON.parse(localStorage.getItem(STORE)||"null"); if(v){ S.on.sk = new Set(v.sk); S.on.gk = new Set(v.gk); } }catch(_){}
  let DATA = null, LOADING = null, FAILED = false;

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
    if(!LOADING) LOADING = Promise.all([getJson("portal.json"), loadXP()])
      .then(([p,x])=>{ DATA = build(p,x); })
      .catch(err=>{ console.warn("portal load failed", err); FAILED = true; LOADING = null; })
      .then(()=>{ if(MODE==="league" && LEAGUE_MODE==="portal") render(); });
    return LOADING;
  }

  const dateNum = d => { const m = /^(\d+)\/(\d+)\/(\d+)/.exec(d||""); return m ? +m[3]*10000 + +m[1]*100 + +m[2] : 0; };
  const sortVal = (r,k) => k==="date" ? dateNum(r.date) : ["name","from","to","pos","yr","elig"].includes(k) ? String(r[k]||"").toLowerCase()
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
    const so = S.sort[kind];
    const th = (k,l,cls)=>`<th class="${cls||""}" data-pt-sort="${kind}|${esc(k)}">${l}${so.k===k?(so.d>0?" &#9650;":" &#9660;"):""}</th>`;
    const body = sortRows(rows, so).map(r=>{
      const flags = (r.gt?'<span class="pt-flag gt" title="Grad transfer">GT</span>':"") + (r.nc?'<span class="pt-flag nc" title="No contact">NC</span>':"") + (r.dsa?'<span class="pt-flag dsa" title="Designated student-athlete">DSA</span>':"");
      const to = r.st==="d1" ? `<span class="pt-in">${esc(r.to)}</span>` : r.st==="other" ? esc(r.to) : `<span class="pt-dim">${r.st==="none"?"—":esc(r.to)}</span>`;
      return `<tr><td class="pt-name"${r.note?` title="${esc(r.note)}"`:""}>${nameLink(r.name, r.pk)}${flags}</td>
        <td>${esc(r.pos)}</td><td>${esc(r.yr||"")}</td><td class="pt-out">${esc(r.from)}</td><td>${to}</td>
        ${S.year==="all"?`<td>${r.year}</td>`:""}<td class="pt-dim">${esc(r.date)}</td><td>${esc(r.elig||"")}</td>
        ${cols.map(c=>`<td class="num">${fmt(c[0], r.stats[c[0]])}</td>`).join("")}
        ${cols.length?`<td class="pt-dim">${r.season?r.season.slice(2):""}</td>`:""}</tr>`;
    }).join("");
    return `<div class="pt-title">${title} <span>${rows.length}</span></div>
      <div class="pt-wrap"><table class="pt-table"><thead><tr>
        ${th("name","Player","pt-name")}${th("pos","Pos")}${th("yr","Yr")}${th("from","From")}${th("to","To")}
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
    const list = S.tab==="sk" ? SKATER : GOALIE;
    return `<div class="pt-explorer">
      <div class="pt-ex-head">
        <div class="season-bar"><button class="seasonbtn ${S.tab==="sk"?"active":""}" data-pt-tab="sk">Skater</button><button class="seasonbtn ${S.tab==="gk"?"active":""}" data-pt-tab="gk">Goalie</button></div>
        <span><button type="button" class="pt-link" data-pt-all>Select all</button> · <button type="button" class="pt-link" data-pt-none>Clear</button></span>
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
    const head = `${reportTabsHtml()}<div class="league-head"><div class="league-title">Transfer Portal</div>${DATA?`<div class="pt-src">D1 women · source: <a href="https://gopherpucklive.com/ncaa-transfer-portal/" target="_blank" rel="noopener">Gopher Puck Live</a>, pulled ${esc(DATA.generated)}</div>`:""}</div>`;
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
        <button type="button" class="seasonbtn ${S.explorer?"active":""}" data-pt-explorer>Stats Explorer (${S.on.sk.size+S.on.gk.size}/${SKATER.length+GOALIE.length})</button>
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
    on("[data-pt-all]","click", ()=>{ S.on[S.tab] = new Set((S.tab==="sk"?SKATER:GOALIE).map(s=>s[0])); save(); });
    on("[data-pt-none]","click", ()=>{ S.on[S.tab] = new Set(); save(); });
    function wireSort(){
      el.querySelectorAll("[data-pt-sort]").forEach(h=>h.addEventListener("click", ()=>{
        const [kind,k] = h.dataset.ptSort.split("|"), so = S.sort[kind];
        S.sort[kind] = so.k===k ? {k, d:-so.d} : {k, d: ["name","from","to","pos","yr"].includes(k) ? 1 : -1};
        el.querySelector("[data-pt-tables]").innerHTML = tables(); wireSort();
      }));
    }
    wireSort();
  }
  window.renderPortal = render;
})();
