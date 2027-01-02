/* collegeview > My Schools.
   Pick schools, a start year and positions; shows who leaves before that fall (eligibility runs out), so what each school
   has to replace. Rosters and projection are the same ones the Rosters tab uses (ROSTERS); ice time and G/A are the
   current college season from ncaa/site/scout_toi.json (Hudl, TPE where Hudl has no game). */
(function(){
  const STORE = "cv-myschools-v1";
  const YEARS = [2027, 2028, 2029, 2030];
  const POS = ["F","D","G"];
  const S = { schools:new Set(), year:2029, pos:new Set(["F","D","G"]), picker:null, shut:new Set() };
  try{
    const v = JSON.parse(localStorage.getItem(STORE) || "null");
    if(v){ S.schools = new Set(v.schools||[]); if(YEARS.includes(v.year)) S.year = v.year; if(v.pos && v.pos.length) S.pos = new Set(v.pos); }
  }catch(_){}
  const save = ()=>{ try{ localStorage.setItem(STORE, JSON.stringify({schools:[...S.schools], year:S.year, pos:[...S.pos]})); }catch(_){} };
  let STATS = null, LOADING = null;

  const css = `
  .ms-card{background:var(--card); border:1px solid var(--line); border-radius:var(--radius); margin:0 2px 14px; overflow:hidden}
  .ms-head{display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; padding:12px 14px; cursor:pointer; user-select:none}
  .ms-head:hover{background:#f6f7f5}
  .ms-head b{font-size:14px}
  .ms-head b::before{content:attr(data-arrow); display:inline-block; width:18px; color:var(--muted)}
  .ms-link{font:inherit; font-size:12.5px; color:var(--accent); background:none; border:0; padding:0; cursor:pointer}
  .ms-confs{display:grid; grid-template-columns:repeat(auto-fill,minmax(160px,1fr)); gap:14px; padding:4px 14px 12px}
  .ms-confs label{display:flex; align-items:center; gap:7px; font-size:13px; padding:3px 0; cursor:pointer}
  .ms-confs label.ms-conf{font-weight:800; border-bottom:1px solid var(--line-soft); margin-bottom:3px; padding-bottom:5px}
  .ms-controls{display:flex; gap:18px; flex-wrap:wrap; align-items:center; margin:0 2px 14px}
  .ms-controls .season-bar{margin:0}
  .ms-lbl{font-size:12px; font-weight:700; color:var(--muted)}
  .ms-total{font-size:13px; margin:0 2px 12px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px}
  .ms-big{display:inline-block; font-size:20px; font-weight:800; background:var(--ink); color:#fff; border-radius:8px; padding:5px 14px; margin-right:6px}
  .ms-school{background:var(--card); border:1px solid var(--line); border-radius:var(--radius); margin:0 2px 10px; overflow:hidden}
  .ms-school summary{display:flex; align-items:center; flex-wrap:wrap; row-gap:6px; padding:10px 14px; cursor:pointer; list-style:none}
  .ms-school summary::-webkit-details-marker{display:none}
  .ms-school summary::before{content:"\\25B8"; color:var(--muted); width:18px; flex-shrink:0}
  .ms-school[open] summary::before{content:"\\25BE"}
  .ms-id{display:flex; align-items:center; gap:10px; width:242px; flex-shrink:0}
  .ms-name{font-size:15px; font-weight:800}
  .ms-counts{display:flex; justify-content:center; gap:6px; width:var(--ms-posw); flex-shrink:0}
  .ms-table col.c-pos{width:var(--ms-posw)}
  .ms-table .ms-pos{text-align:center}
  .ms-n{font-size:12.5px; font-weight:800; border-radius:999px; padding:2px 10px; white-space:nowrap}
  .ms-n.zero{color:var(--muted); background:#eef0f3; font-weight:600}
  .ms-n.pos-F{background:#dbe5f5; color:#2c4770; box-shadow:inset 0 0 0 2px #3b5a8a} .ms-n.pos-D{background:#fde3cf; color:#a34000; box-shadow:inset 0 0 0 2px #b84b00} .ms-n.pos-G{background:#d6eee1; color:#2a5f45; box-shadow:inset 0 0 0 2px #3a7a5a}
  .ms-com{font-size:12px; color:var(--muted)}
  summary .ms-com{margin-left:14px}
  .ms-wrap{overflow-x:auto; border-top:1px solid var(--line-soft)}
  table.ms-table{border-collapse:collapse; width:100%; min-width:820px; table-layout:fixed; font-size:13px; white-space:nowrap}
  .ms-table col.c-no{width:44px} .ms-table col.c-pl{width:230px} .ms-table col.c-flag{width:58px} .ms-table col.c-ht{width:56px} .ms-table col.c-gp{width:52px}
  .ms-table td{overflow:hidden; text-overflow:ellipsis}
  .ms-table .ms-gp{text-align:right; padding-right:16px; font-variant-numeric:tabular-nums}
  .ms-table th.ms-gp{text-align:right}
  .ms-logo{width:26px; height:26px; object-fit:contain; flex-shrink:0}
  .ms-table th{font-size:11px; color:var(--muted); text-align:left; padding:6px 8px; background:#f6f7f5}
  .ms-table td{padding:5px 8px; border-top:1px solid var(--line-soft)}
  .ms-table .ms-no{width:26px; text-align:right; color:var(--muted); font-variant-numeric:tabular-nums}
  .ms-table .ms-pl{font-weight:700}
  .ms-table .ms-yr{font-size:10.5px; color:var(--muted); font-weight:600; margin-left:5px}
  .ms-flags img{width:17px; height:auto; margin-right:2px; vertical-align:middle; box-shadow:0 0 0 1px var(--line)}
  .ms-bar{display:flex; align-items:center; gap:7px; font-variant-numeric:tabular-nums}
  .ms-track{display:flex; flex:1 1 auto; max-width:220px; height:14px; background:var(--line-soft); border-radius:3px; overflow:hidden}
  .ms-track i{display:block; height:100%; font-style:normal; font-size:10px; font-weight:700; line-height:14px; text-align:center; overflow:hidden}
  .ms-bar b{flex:0 0 40px}
  .ms-es{background:var(--accent)} .ms-pp{background:#2f9e6b} .ms-pk{background:#8da6e8}
  .ms-g{background:#1d4ed8; color:#fff} .ms-a{background:#a9c0f5; color:#15181d}
  .ms-key{display:inline-block; width:9px; height:9px; border-radius:2px; margin:0 4px 0 10px; vertical-align:baseline}
  .ms-foot{font-size:11.5px; color:var(--muted); margin:10px 4px 0; line-height:1.9}
  @media (max-width:700px){
    .ms-confs{grid-template-columns:repeat(2,1fr)}
    .ms-id{width:auto; flex:1 1 0; min-width:0; gap:8px}
    /* one position picked: centre the count over the badge column of the rows below (117px in from the right) */
    .ms-counts{width:78px; margin-right:78px}
    .ms-counts.many{width:100%; margin:0; padding-left:18px; justify-content:flex-start}
    summary .ms-com{margin-left:18px; white-space:normal}
    table.ms-table, .ms-table tbody{display:block; min-width:0}
    .ms-table thead, .ms-table colgroup{display:none}
    .ms-table tr{display:grid; grid-template-columns:24px 1fr 26px 28px 40px 40px; align-items:center; padding:7px 10px 8px; border-top:1px solid var(--line-soft)}
    .ms-table td{padding:0 3px; border:0; min-width:0}
    .ms-table .ms-pl{overflow:hidden; text-overflow:ellipsis}
    .ms-table td.ms-gp{padding-right:0; font-size:11.5px; color:var(--muted)}
    .ms-table td.ms-gp:not(:empty)::after{content:" GP"}
    .ms-table td{text-overflow:clip}
    .ms-table .ms-pl{text-overflow:ellipsis}
    .ms-table td.ms-toi{grid-column:2 / 7; margin-top:6px}
    .ms-table td.ms-pts{grid-column:2 / 7; margin-top:4px}
    .ms-track{max-width:none}
    .ms-bar b{text-align:right}
    .ms-wrap{overflow:visible}
  }`;
  document.head.insertAdjacentHTML("beforeend", `<style>${css}</style>`);

  // Season totals per player: {pk: [{team, src, gp, toi, pp, pk, g, a}]}
  function index(d){
    const h = {}; d.header.forEach((k,i)=>h[k]=i);
    const out = {};
    d.rows.forEach(r=>{
      const pk = r[h.pk], team = d.teams[r[h.ti]], src = r[h.src];
      const list = out[pk] || (out[pk] = []);
      let t = list.find(x=>x.team===team && x.src===src);
      if(!t){ t = {team, src, gp:0, toi:0, pp:0, pk:0, g:0, a:0}; list.push(t); }
      t.gp += r[h.gp]; t.toi += r[h.toi]; t.pp += r[h.pp]; t.pk += r[h.pk2]; t.g += r[h.g]; t.a += r[h.a];
    });
    return { players:out, season:String(d.seasons[0]) };
  }
  function load(){
    if(!LOADING) LOADING = fetch("/data/ncaa/site/scout_toi.json?_cb="+Date.now(), {cache:"no-store"})
      .then(r=>r.ok?r.json():Promise.reject(r.status))
      .then(d=>{ STATS = index(d); })
      .catch(err=>{ console.warn("college ice time load failed", err); STATS = {players:{}, season:"", failed:true}; })
      .then(()=>{ if(MODE==="mine") render(); });
  }
  function statsFor(p, school){
    const list = (STATS && STATS.players[p.pk]) || [];
    const own = list.filter(x=>x.team===school), use = own.length ? own : list;
    return use.find(x=>x.src===1) || use[0] || null;   // 1 = Hudl, 0 = TPE
  }

  const seasonOf = y => `${y}-${String(y+1).slice(2)}`;
  const posParts = p => String(p.pos||"").split("/");
  const wanted = p => posParts(p).some(x=>S.pos.has(x));
  // Her position for counting: F/D counts once, under the first of the two that is selected.
  const countPos = p => posParts(p).find(x=>S.pos.has(x));

  // Players on the season before the start year who have no eligibility left after it.
  function leaving(school){
    const R = ROSTERS[school], last = seasonOf(S.year-1);
    const roster = R && R.seasons[last];
    if(!roster || !roster.length) return null;
    return roster.filter(p=>!advanceClassYear(p.y) && wanted(p));
  }
  function committed(school){
    const rows = (RECRUITS[school] && RECRUITS[school][seasonOf(S.year)]) || [];
    return rows.map(c=>({name:c.name, pk:c.personkey||"", pos:c.pos})).filter(wanted);
  }
  // Class year she is in now (the leaving list is built from a projected season, where everyone reads Sr).
  function nowClass(school, p){
    const R = ROSTERS[school], cur = R && R.currentSeason;
    const q = cur && (R.seasons[cur]||[]).find(x=>p.pk ? x.pk===p.pk : x.name===p.name);
    return q ? q.y : "";
  }

  const clock = s => { const t = Math.round(s); return Math.floor(t/60)+":"+String(t%60).padStart(2,"0"); };
  const seg = (cls, v, max, label) => v>0 ? `<i class="${cls}" style="width:${v/max*100}%">${label===undefined?"":label}</i>` : "";

  function groups(){
    const by = {};
    ALL_SCHOOLS.forEach(s=>{ const g = leagueGroupFor(s); (by[g]||(by[g]=[])).push(s); });
    const order = LEAGUE_GROUP_ORDER.filter(g=>by[g]).concat(Object.keys(by).filter(g=>!LEAGUE_GROUP_ORDER.includes(g)));
    return order.map(g=>[g, by[g].sort((a,b)=>a.localeCompare(b, undefined, {sensitivity:"base"}))]);
  }

  function pickerHtml(gs){
    const open = S.picker === null ? !S.schools.size : S.picker;
    return `<div class="ms-card">
      <div class="ms-head" data-ms-head><b data-arrow="${open?"\u25BE":"\u25B8"}">Schools <span class="ms-com">${S.schools.size} selected</span></b>
        <span><button type="button" class="ms-link" data-ms-picker>${open?"Hide list":"Choose schools"}</button>${open?` · <button type="button" class="ms-link" data-ms-all>Select all</button> · <button type="button" class="ms-link" data-ms-clear>Clear</button>`:""}</span></div>
      ${open?`<div class="ms-confs">${gs.map(([g,list])=>`<div>
        <label class="ms-conf"><input type="checkbox" data-ms-conf="${esc(g)}" ${list.every(s=>S.schools.has(s))?"checked":""}> ${esc(g)}</label>
        ${list.map(s=>`<label><input type="checkbox" data-ms-school="${esc(s)}" ${S.schools.has(s)?"checked":""}> ${esc(s)}</label>`).join("")}
      </div>`).join("")}</div>`:""}
    </div>`;
  }

  function playerRows(school, list, maxToi, maxPts){
    return list.map(p=>{
      const st = statsFor(p, school), m = MASTER_BY_PK[p.pk] || {};
      const flags = citizenFlags(p), yr = nowClass(school, p);
      let gp = "", toi = '<span class="ms-com">—</span>', pts = '<span class="ms-com">—</span>';
      if(st && st.gp){
        gp = st.gp;
        const es = Math.max(0, st.toi-st.pp-st.pk)/st.gp, pp = st.pp/st.gp, pk = st.pk/st.gp;
        const tip = `${st.gp} games (${st.src===1?"Hudl":"TPE"}) · even strength ${clock(es)}, power play ${clock(pp)}, penalty kill ${clock(pk)}`;
        toi = `<span class="ms-bar" title="${tip}"><span class="ms-track">${seg("ms-es",es,maxToi)}${seg("ms-pp",pp,maxToi)}${seg("ms-pk",pk,maxToi)}</span><b>${clock(st.toi/st.gp)}</b></span>`;
        pts = `<span class="ms-bar" title="${st.g} G + ${st.a} A = ${st.g+st.a} PTS"><span class="ms-track pts">${seg("ms-g",st.g,maxPts,st.g)}${seg("ms-a",st.a,maxPts,st.a)}</span><b>${st.g+st.a}</b></span>`;
      }
      return `<tr>
        <td class="ms-no">${esc(p.no||"")}</td>
        <td class="ms-pl">${nameLink(p.name, p.pk)}${yr?`<span class="ms-yr" title="Class year now">${esc(yr)}</span>`:""}</td>
        <td class="ms-pos"><span class="mv-pos pos-${esc(posParts(p)[0])}" style="display:inline-block">${esc(p.pos)}</span></td>
        <td class="ms-flags" title="${esc(flags.map(c=>FLAG_NAMES[c]).join(" / "))}">${flags.map(c=>`<img src="flags/${c}.svg" alt="${esc(FLAG_NAMES[c])}" loading="lazy">`).join("")}</td>
        <td>${esc(normHt(p.ht || m.Height))}</td>
        <td class="ms-gp">${gp}</td><td class="ms-toi">${toi}</td><td class="ms-pts">${pts}</td></tr>`;
    }).join("");
  }

  function results(gs){
    const picked = gs.flatMap(([g,list])=>list.filter(s=>S.schools.has(s)));
    if(!picked.length) return '<div class="placeholder">Check one or more schools above.</div>';
    const data = picked.map(s=>({school:s, out:leaving(s), com:committed(s)}));
    let maxToi = 1, maxPts = 1;
    data.forEach(d=>(d.out||[]).forEach(p=>{ const st = statsFor(p, d.school); if(st && st.gp){ maxToi = Math.max(maxToi, st.toi/st.gp); maxPts = Math.max(maxPts, st.g+st.a); } }));
    const sel = POS.filter(x=>S.pos.has(x));
    const count = (list, x) => list.filter(p=>countPos(p)===x).length;
    const all = data.flatMap(d=>d.out||[]);
    const order = p => POS.indexOf(countPos(p));
    const season = STATS && STATS.season ? STATS.season.replace("\u2013","-") : "";
    const logo = s => `<img class="ms-logo" src="${LOGO_BASE + encodeURIComponent(logoFilename(s))}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">`;
    const cards = data.map(d=>{
      if(!d.out) return `<div class="ms-school"><summary style="display:flex;gap:10px;padding:10px 14px">${logo(d.school)}<span class="ms-name">${esc(d.school)}</span><span class="ms-com">No roster for this school</span></summary></div>`;
      const list = d.out.slice().sort((a,b)=>order(a)-order(b) || ((s=>s&&s.gp?s.toi/s.gp:0)(statsFor(b,d.school)) - (s=>s&&s.gp?s.toi/s.gp:0)(statsFor(a,d.school))));
      const chips = `<span class="ms-counts${sel.length>1?" many":""}">${sel.map(x=>{ const n = count(d.out,x); return `<span class="ms-n ${n?"pos-"+x:"zero"}">${n} ${x} open</span>`; }).join("")}</span>`;
      const com = d.com.length ? `<span class="ms-com">Already committed for ${seasonOf(S.year)}: ${d.com.map(c=>nameLink(c.name,c.pk)+" ("+esc(c.pos)+")").join(", ")}</span>` : "";
      return `<details class="ms-school" style="--ms-posw:${Math.max(82, sel.length*80)}px" data-ms-det="${esc(d.school)}" ${S.shut.has(d.school)?"":"open"}>
        <summary><span class="ms-id">${logo(d.school)}<span class="ms-name">${esc(d.school)}</span></span>${chips}${com}</summary>
        ${list.length?`<div class="ms-wrap"><table class="ms-table"><colgroup><col class="c-no"><col class="c-pl"><col class="c-pos"><col class="c-flag"><col class="c-ht"><col class="c-gp"><col><col></colgroup><thead><tr><th class="ms-no">#</th><th>Leaving</th><th class="ms-pos">Pos</th><th>Flag</th><th>Ht</th><th class="ms-gp">GP</th><th>Ice time / game</th><th>G + A = PTS</th></tr></thead><tbody>${playerRows(d.school, list, maxToi, maxPts)}</tbody></table></div>`:""}
      </details>`;
    }).join("");
    return `<div class="ms-total"><span><b class="ms-big">${all.length} opening${all.length===1?"":"s"}</b> at ${picked.length} school${picked.length===1?"":"s"} for ${seasonOf(S.year)}${sel.length>1?": "+sel.map(x=>count(all,x)+" "+x).join(" · "):""}</span>
        <span><button type="button" class="ms-link" data-ms-open="1">Expand all</button> · <button type="button" class="ms-link" data-ms-open="0">Collapse all</button></span></div>
      ${cards}
      <div class="ms-foot">Openings = players whose eligibility ends before fall ${S.year}. Transfers and extra (5th) years that aren't announced yet are not predicted.<br>
        ${STATS && STATS.failed ? "Ice time and scoring couldn't be loaded." : STATS ? `GP, ice time and scoring: ${esc(season)} season to date.<span class="ms-key ms-es"></span>even strength<span class="ms-key ms-pp"></span>power play<span class="ms-key ms-pk"></span>penalty kill<span class="ms-key ms-g"></span>goals<span class="ms-key ms-a"></span>assists` : "Loading ice time…"}</div>`;
  }

  function render(){
    const el = document.getElementById("mineView"); if(!el) return;
    if(!STATS) load();
    if(COLROSTERS_LOADING){ el.innerHTML = '<div class="placeholder">Loading rosters…</div>'; return; }
    const gs = groups(), y = window.scrollY;
    const btn = (attr,v,on)=>`<button type="button" class="seasonbtn ${on?"active":""}" ${attr}="${v}" aria-pressed="${on}">${v}</button>`;
    el.innerHTML = pickerHtml(gs) + `
      <div class="ms-controls">
        <div class="season-bar"><span class="ms-lbl">Start year</span>${YEARS.map(v=>btn("data-ms-year",v,S.year===v)).join("")}</div>
        <div class="season-bar"><span class="ms-lbl">Positions</span>${POS.map(v=>btn("data-ms-pos",v,S.pos.has(v))).join("")}</div>
      </div>` + results(gs);
    window.scrollTo(window.scrollX, y);
    const on = (sel,ev,fn)=>el.querySelectorAll(sel).forEach(n=>n.addEventListener(ev, ()=>fn(n)));
    const redo = ()=>{ save(); render(); };
    // ticking the first school must not fold the list away under her cursor
    const keepOpen = ()=>{ if(S.picker===null) S.picker = true; };
    el.querySelector("[data-ms-head]").addEventListener("click", e=>{ if(e.target.closest("[data-ms-all],[data-ms-clear]")) return; S.picker = !(S.picker===null ? !S.schools.size : S.picker); render(); });
    on("[data-ms-all]","click", ()=>{ keepOpen(); ALL_SCHOOLS.forEach(s=>S.schools.add(s)); redo(); });
    on("[data-ms-clear]","click", ()=>{ keepOpen(); S.schools.clear(); redo(); });
    on("[data-ms-school]","change", n=>{ keepOpen(); S.schools[n.checked?"add":"delete"](n.dataset.msSchool); redo(); });
    on("[data-ms-conf]","change", n=>{ keepOpen(); const list = (gs.find(g=>g[0]===n.dataset.msConf)||[])[1]||[]; list.forEach(s=>S.schools[n.checked?"add":"delete"](s)); redo(); });
    on("[data-ms-year]","click", n=>{ S.year = +n.dataset.msYear; redo(); });
    on("[data-ms-pos]","click", n=>{ const p = n.dataset.msPos; if(!S.pos.has(p)) S.pos.add(p); else if(S.pos.size>1) S.pos.delete(p); redo(); });
    on("details[data-ms-det]","toggle", n=>{ S.shut[n.open?"delete":"add"](n.dataset.msDet); });
    on("[data-ms-open]","click", n=>{ const open = n.dataset.msOpen==="1"; el.querySelectorAll("details[data-ms-det]").forEach(d=>{ d.open = open; S.shut[open?"delete":"add"](d.dataset.msDet); }); });
  }
  window.renderMySchools = render;
})();
