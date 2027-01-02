// Validate this site's Access session with Cloudflare. Never accept a client email header.
const allowed = new Set(["mjebben@gmail.com", "paulash@gmail.com", "simeen21@yahoo.com"]);
export async function onRequest({request}) {
  const headers = {"Cache-Control":"private, no-store", "Content-Type":"text/plain; charset=utf-8", "X-Content-Type-Options":"nosniff"};
  const deny = () => new Response("Recruiting Model access denied", {status:403, headers});
  if (new URL(request.url).hostname !== "topshelf.pages.dev") return deny();
  const cookie = (request.headers.get("Cookie") || "").split(";").map(v=>v.trim()).find(v=>v.startsWith("CF_Authorization="));
  const assertion = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!cookie && !assertion) return deny();
  try {
    const identity = await fetch("https://topshelf.pages.dev/cdn-cgi/access/get-identity", {
      headers:{Cookie:cookie || "CF_Authorization="+assertion, Accept:"application/json"},
      redirect:"manual", cache:"no-store"
    });
    if (!identity.ok) return deny();
    const user = await identity.json();
    if (!allowed.has(String(user.email || "").trim().toLowerCase())) return deny();
    return new Response(modelSource, {headers:{...headers, "Content-Type":"application/javascript; charset=utf-8","Cross-Origin-Resource-Policy":"same-origin"}});
  } catch { return deny(); }
}

// Only return this script after the Access check above.
const modelSource = `// CollegeView league report. Calculate from the shared feeds on every refresh.
const RecruitingModel = (function makeRecruitingModel(){
// ColRosters, four transitions from 2022-23 to 2026-27, continuing programs.
// [missing from next D1 season, Fr/So/Jr player-seasons], grouped by origin.
const historyLoss={
  'ECAC-Ivy':[32,465], 'ECAC-Other':[23,425], 'Hockey East':[37,715],
  WCHA:[32,542], AHA:[49,428], NEWHA:[72,549]
};
function historical(g){
  const [lost,total]=historyLoss[g] || [245,3124];
  return lost/total;
}
function forecast(rosters, commits, opt, rosterGeo, commitGeo) {
  const sum = xs => xs.reduce((a,b)=>a+b,0);
  const pos = p => /^(G|GK)$/.test(p.pos)?2:/^(D|LD|RD)$/.test(p.pos)?1:0;
  const indices = [0,1,2];
  const counts = list => indices.map(i=>list.filter(p=>pos(p)===i).length);
  const grade = p => ['Fr','So','Jr','Sr'].indexOf(p.y.replace(/^R-/,'')) + 1 || 5;
  const matrix = players => [1,2,3,4,5].map(k=>counts(players.filter(p=>grade(p)===k)));
  const season = y => y+'-'+String(y+1).slice(-2);
  const ratio = (a,b) => b ? a/b : 0;
  const groups = (list,bucket) => ['CAN','Intl'].map(g=>list.filter(p=>bucket(p)===g));
  // Largest remainders keep the league pool fixed before filtering.
  function apportion(total, weights, offset=0) {
    const den=sum(weights);
    const exact=weights.map(w=>total*ratio(w,den));
    const out=exact.map(Math.floor);
    const order=weights.map((_,i)=>i).sort((i,j)=>
      (exact[j]-out[j])-(exact[i]-out[i]) || (i+offset)%weights.length-(j+offset)%weights.length);
    if(den) for(let k=0,left=total-sum(out);k<left;k++) out[order[k]]++;
    return out;
  }
  const selected=name=>!opt.confs || opt.confs.length===LEAGUE_GROUP_ORDER.length || opt.confs.includes(leagueGroupFor(name));
  const actual=Object.values(rosters).flat();
  const teams=Object.entries(rosters).filter(([name])=>name!=="Saint Anselm").map(([name,list])=>{
    const arrivals=y=>commits[name]?.[season(y)]||[];
    const history=[...arrivals(2025),...arrivals(2026)];
    const mix=history.length?history:list;
    const [ca,other]=groups(mix,history.length?commitGeo:rosterGeo);
    const international=groups(list,rosterGeo).flat();
    return {name,ivy:LEAGUE_IVY.has(name),arrivals,n:list.length,positions:counts(list),
      prev:matrix(list),shares:[ca.length/mix.length,other.length/mix.length],
      carry:[1,2,3,4].map(k=>international.filter(p=>grade(p)===k).length)};
  });
  const sizes=teams.map(t=>t.n);
  const leagueSize=sum(sizes);
  const capacities=apportion(actual.length+opt.leagueChange,sizes);
  const original=matrix(actual);
  const fifth=sum(original[4])+opt.extra;
  const rate=ratio(fifth,sum(original[3]));
  const groupsByTeam=teams.map(t=>leagueGroupFor(t.name));
  const conferences=Object.keys(historyLoss);
  // Reweight each class before filtering. Saturate at 100% for extreme inputs.
  function classRates(j){
    const target=opt['loss'+j]/100;
    const weights=teams.map(t=>sum(t.prev[j]));
    const total=sum(weights);
    const rates={};
    if(!opt.adjustLoss || !total || target===0 || target===1){
      for(const g of conferences) rates[g]=target;
      return rates;
    }
    const shares=conferences.map(g=>sum(weights.map((w,i)=>groupsByTeam[i]===g?w:0))/total);
    let lo=0,hi=1/Math.min(...conferences.map(historical));
    for(let step=0;step<48;step++){
      const mid=(lo+hi)/2;
      const loss=sum(conferences.map((g,k)=>shares[k]*Math.min(1,mid*historical(g))));
      if(loss<target)lo=mid;else hi=mid;
    }
    for(const g of conferences) rates[g]=Math.min(1,hi*historical(g));
    return rates;
  }
  const additions=[4.75,3.75,0.5];
  const output=[{year:2026,classes:matrix(Object.entries(rosters).filter(([name])=>selected(name)).flatMap(([,list])=>list))}];
  output.teams=teams.filter(t=>selected(t.name)).length;
  for(let y=2027;y<=2031;y++){
    const first=y===2027;
    const enforced=opt.enabled && y>=opt.start;
    const keep=y===2027?opt.keep27/100:y===2028?opt.keep28/100:1;
    const openRate=opt.enabled && y===2028 ? opt.open28/100 : 1;
    const fifthRate=enforced ? opt.intlFifth/100 : 1;
    const seniors=teams.map(t=>sum(t.prev[3]));
    const fifthCount=Math.min(sum(seniors),first?fifth:Math.round(sum(seniors)*rate));
    const eligible=teams.map((t,i)=>t.ivy?0:seniors[i]);
    const fifths=apportion(fifthCount,sum(eligible)?eligible:teams.map(t=>t.ivy?0:t.n),y);
    // Balance rounding across schools instead of rounding small losses to zero at each school.
    const rates=indices.map(classRates);
    const retain=(i,j)=>1-(rates[j][groupsByTeam[i]]??opt['loss'+j]/100);
    const returning=indices.map(j=>{
      const values=teams.map((t,i)=>sum(t.prev[j])*retain(i,j)+additions[j]*t.n/leagueSize);
      return apportion(Math.round(sum(values)),values,y+13*j);
    });
    const emptyMix=()=>indices.map(()=>[0,0,0]);
    const row={year:y,rates,classes:matrix([]),without:emptyMix(),withCap:emptyMix(),
      over:0,excess:0,capacity:0,committed:0,open:0};
    // Prepare every school before allocating any uncommitted freshman seats.
    const constrained=opt.enforceCapacity && !first;
    const plans=teams.map((t,i)=>{
      const incoming=y<=2028?t.arrivals(y):[];
      const known=counts(incoming);
      const promoted=indices.map(j=>apportion(returning[j][i],sum(t.prev[j])?t.prev[j]:t.positions,i+y+j));
      const returningIntl=indices.map(j=>Math.min(sum(promoted[j]),t.carry[j]*retain(i,j)+additions[j]*t.n/leagueSize*sum(t.shares)));
      const room=capacities[i]-incoming.length-sum(promoted.flat());
      const need=indices.map(j=>capacities[i]*t.positions[j]/t.n-known[j]-sum(promoted.map(a=>a[j])));
      promoted.push([0,0,0]);
      returningIntl.push(0);
      return {incoming,known,promoted,returningIntl,room,need,movedIn:[0,0,0],movedOut:[0,0,0]};
    });
    // Keep the usual non-Ivy allocation where possible. Pool displaced fifth
    // years by position and carry their estimated international share with them.
    const pool=[];
    let budget=constrained?Math.max(0,sum(plans.map(p=>p.room))):fifthCount;
    for(const [i,p] of plans.entries()){
      const mix=apportion(fifths[i],seniors[i]?teams[i].prev[3]:teams[i].positions,i+y);
      const share=fifthRate*ratio(teams[i].carry[3],seniors[i]);
      const local=constrained?Math.max(0,Math.min(p.room,fifths[i],budget)):fifths[i];
      budget-=local;
      const kept=apportion(local,mix,i+y);
      p.promoted[3]=kept;
      p.returningIntl[3]=local*share;
      p.room-=local;
      for(const j of indices){
        p.need[j]-=kept[j];
        for(let k=kept[j];k<mix[j];k++)pool.push({j,share});
      }
    }
    // Reserve space for existing players before adding optional fifth years.
    const spare=Math.max(0,sum(plans.map(p=>p.room)));
    for(const {j,share} of pool.slice(0,spare)){
      let dest=null;
      for(const [i,p] of plans.entries()){
        if(teams[i].ivy || p.room<=0)continue;
        if(!dest || p.need[j]>dest.need[j] || (p.need[j]===dest.need[j] && p.room>dest.room))dest=p;
      }
      if(!dest)continue;
      dest.promoted[3][j]++;
      dest.returningIntl[3]+=share;
      dest.need[j]--;
      dest.room--;
    }
    // Match returning players to vacancies, prioritizing mutual position fit.
    // Known recruits stay at their school. No player is counted twice.
    if(constrained)for(const src of plans){
      while(src.room<0){
        let best=null;
        for(const dst of plans){
          if(dst.room<=0)continue;
          for(const j of indices){
            if(!src.promoted.some((a,k)=>k<3&&a[j]))continue;
            const score=dst.need[j]-src.need[j];
            if(!best || score>best.score)best={dst,j,score};
          }
        }
        if(!best)break;
        const {dst,j}=best;
        const k=indices.reduce((a,b)=>src.promoted[b][j]>src.promoted[a][j]?b:a);
        const share=ratio(src.returningIntl[k],sum(src.promoted[k]));
        src.promoted[k][j]--; dst.promoted[k][j]++;
        src.returningIntl[k]-=share; dst.returningIntl[k]+=share;
        src.movedOut[j]++; dst.movedIn[j]++;
        src.room++; dst.room--;
        src.need[j]++; dst.need[j]--;
      }
    }
    row.unplaced=constrained?fifthCount-sum(plans.map(p=>sum(p.promoted[3]))):0;
    row.overflow=constrained?sum(plans.map(p=>Math.max(0,-p.room))):0;
    row.movedIn=[0,0,0];
    row.movedOut=[0,0,0];
    // Carry fractional rounding differences across schools within each position.
    const errors=[[],[]].map(()=>indices.map(()=>[0,0]));
    for(const [i,t] of teams.entries()){
      const {incoming,known,promoted,returningIntl}=plans[i];
      const open=Math.max(0,capacities[i]-sum(promoted.flat()));
      const free=first?0:Math.max(0,open-incoming.length);
      const needs=indices.map(j=>Math.max(0,capacities[i]*t.positions[j]/t.n-known[j]-sum(promoted.map(a=>a[j]))));
      const added=apportion(free,sum(needs)?needs:t.positions,i+y);
      const fresh=indices.map(j=>known[j]+added[j]);
      const classes=[fresh,...promoted];
      const limit=Math.floor(t.n*opt.cap/100+1e-9);
      const used=sum(returningIntl);
      const beyond=enforced?Math.max(0,used-limit):0;
      const committed=groups(incoming,commitGeo).map(counts);
      const base=committed.map((a,k)=>a.map((v,j)=>v+added[j]*t.shares[k]));
      const desired=committed.map((a,k)=>a.map((v,j)=>v*keep+added[j]*t.shares[k]*openRate));
      const demand=sum(desired.flat());
      const admitted=enforced?Math.min(demand,Math.max(0,limit-used)):demand;
      const policy=desired.map(a=>a.map(v=>v*ratio(admitted,demand)));
      t.carry=[admitted,...returningIntl.slice(0,3).map(v=>v*(1-ratio(beyond,used)))];
      t.prev=classes;
      function rounded(mix,err,ceilings){
        const result=[[],[],[]];
        for(const j of indices){
          let left=fresh[j];
          for(const k of [0,1]){
            const v=mix[k][j];
            const target=Math.max(Math.floor(v),Math.round(v+err[j][k]));
            const n=Math.min(left,ceilings?ceilings[k][j]:Infinity,Math.ceil(v),target);
            err[j][k]+=v-n;
            result[k].push(n);
            left-=n;
          }
          result[2].push(left);
        }
        return result;
      }
      const without=rounded(base,errors[0]);
      const withCap=rounded(policy,errors[1],without);
      if(!selected(t.name)) continue;
      for(const [key,a] of Object.entries({classes,without,withCap})){
        a.forEach((values,k)=>values.forEach((v,j)=>row[key][k][j]+=v));
      }
      for(const j of indices){
        row.movedIn[j]+=plans[i].movedIn[j];
        row.movedOut[j]+=plans[i].movedOut[j];
      }
      row.capacity+=capacities[i];
      row.open+=open;
      row.committed+=incoming.length;
      if(beyond>1e-5) row.over++;
      row.excess+=beyond;
    }
    output.push(row);
  }
  return output;
}
  const defaults={enforceCapacity:true,adjustLoss:true,rateYear:2027,pos:'All',cap:20,enabled:true,start:2029,extra:60,leagueChange:-27,loss0:9,loss1:10,loss2:7,keep27:100,keep28:0,open28:0,intlFifth:0};
  let opt={...defaults};
  const names=['Freshmen','Sophomores','Juniors','Seniors','Fifth years'];
  const colors=['#748393','#435670','#557797','#266887','#153f58','#ffb54c','#08776e','#5a4b92','#9c3963','#813d40','#1c719d','#6a6a34','#376354','#7b4a84'];
  const geo=['US','Canada','Other international'],palette=['#2563ba','#d3473f','#ffbf41'];
  const num=n=>n.toLocaleString('en-US');
  const signed=n=>(n>0?'+':'')+n;
  function controls(){
    const group=(key,items)=>\`<div class="rm-seg">\${items.map(v=>\`<button type="button" data-choice="\${key}" data-value="\${v}" aria-pressed="\${opt[key]===v}">\${v}</button>\`).join('')}</div>\`;
    const field=(key,title,max=100,min=0,suffix='%')=>\`<label>\${title}<span class="rm-field"><input aria-label="\${title}" type="number" min="\${min}" max="\${max}" step="1" data-key="\${key}" value="\${opt[key]}">\${suffix}</span></label>\`;
    return \`<div class="rm-controls" style="column-gap:10px">
      <div>Position\${group('pos',['All','F','D','G'])}</div>
      <div>International cap <input type="checkbox" aria-label="Apply cap" data-key="enabled" \${opt.enabled?'checked':''}><span class="rm-field"><input aria-label="International cap" type="number" min="0" max="100" step="any" data-key="cap" value="\${opt.cap}">%</span></div>
      \${field('start','First season',2031,2027,'')}\${field('extra','Extra fifth years (league)',200,0,'')}
      \${field('keep27','Keep 2027 intl. commits')}\${field('keep28','Keep 2028 intl. commits')}
      <button type="button" class="rm-reset">Reset</button>
    </div>
    <details class="rm-settings"><summary>Attrition by class and recruiting assumptions</summary><div class="rm-controls">
      \${field('loss0','After freshman year')}\${field('loss1','After sophomore year')}\${field('loss2','After junior year')}
      \${field('leagueChange','League size change',0,-999,' spots')}
    </div>
    <label style="display:block;margin-top:12px;font-size:13px;font-weight:600"><input type="checkbox" data-key="enforceCapacity" \${opt.enforceCapacity?'checked':''}> Enforce league roster capacity</label>
    <p style="margin-top:6px"><strong class="rm-league-size"></strong> The 2027 class follows named commitments. From 2028, enforcement reallocates fifth years and returning players before filling openings.</p>
    <p style="margin-top:10px">Default −27 for Saint Anselm leaving D1 in 2027. <strong class="rm-target"></strong> Enter 0 to keep the original league size across the remaining programs.</p>
    <label style="display:block;margin-top:12px;font-size:13px;font-weight:600"><input type="checkbox" data-key="adjustLoss" \${opt.adjustLoss?'checked':''}> Use historical conference attrition rates</label>
    <details class="rm-data"><summary>Effective attrition by conference</summary>
      <p>Historical rates count freshmen through juniors missing from all D1 rosters the following season, across 2022–23 to 2026–27. D1 transfers count as retained. Saint Anselm is excluded.</p>
      <p>Each class keeps its league-wide rate before rounding. Conference rates adjust each year to reflect class sizes. Filters do not change the rates.</p>
      <label style="font-size:13px">Entering season <select data-key="rateYear">\${[2027,2028,2029,2030,2031].map(y=>\`<option value="\${y}" \${y===opt.rateYear?'selected':''}>\${y}–\${String(y+1).slice(-2)}</option>\`).join('')}</select></label>
      <div class="rm-scroll"><table><thead><tr><th>Conference</th><th>Historical</th><th>After Fr</th><th>After So</th><th>After Jr</th></tr></thead><tbody class="rm-rates"></tbody></table></div>
    </details>
    <div class="rm-controls">
      \${field('open28','New 2028 intl. recruits')}
      \${field('intlFifth','Intl. fifth years from cap start')}
    </div>
    <p style="margin-top:8px">With the cap on, 0% fills these spots with US players. At 100%, open 2028 spots follow each school’s historical recruiting mix and fifth years follow the senior class mix. Existing commitments use the separate settings above.</p></details>\`;
  }
  function draw(root,data){
    const n=xs=>opt.pos==='All'?xs.reduce((a,b)=>a+b,0):xs['FDG'.indexOf(opt.pos)];
    const rows=data.map(d=>{
      const sizes=d.classes.map(n),total=sizes.reduce((a,b)=>a+b,0);
      const mix=a=>a?[a[2],a[0],a[1]].map(n):[];
      const base=mix(d.without),policy=mix(d.withCap);
      return {...d,sizes,total,base,policy,gain:policy[0]-base[0]};
    });
    const future=rows.slice(1),peak=Math.max(...rows.map(r=>r.total),1),high=Math.max(...future.map(r=>r.sizes[0]),1);
    const legend=(items,swatches)=>\`<div class="rm-legend">\${items.map((name,i)=>\`<span><i style="background:\${swatches[i]}"></i>\${name}</span>\`).join('')}</div>\`;
    const column=(values,max,title,labels,fills,small=false)=>\`<div class="rm-column" title="\${title}" aria-label="\${title}" role="img">
       <b style="bottom:\${100*values.reduce((a,b)=>a+b,0)/max}%">\${num(values.reduce((a,b)=>a+b,0))}</b>
       \${values.map((v,k)=>v?\`<div title="\${labels[k]} · \${v}" style="height:\${100*v/max}%;background:\${fills[k]};color:\${fills[k].startsWith('#ff')?'#17263b':'white'}">\${v/max>(small ? .052 : .05)?v:''}</div>\`:'').join('')}
    </div>\`;
    const heading=(title,caption)=>\`<header><div><h3>\${title}</h3><p>\${caption}</p></div><strong>\${({All:'All positions',F:'Forwards',D:'Defense',G:'Goalies'})[opt.pos]}</strong></header>\`;
    const table=(arr,metrics)=>\`<details class="rm-data"><summary>View numbers</summary><div class="rm-scroll"><table><thead><tr><th>Season</th>\${arr.map(r=>\`<th>\${r.year}</th>\`).join('')}</tr></thead><tbody>\${metrics.map(([name,get])=>\`<tr><th>\${name}</th>\${arr.map(r=>\`<td>\${get(r)}</td>\`).join('')}</tr>\`).join('')}</tbody></table></div></details>\`;
    const active=future.find(r=>r.year===opt.start);
    const schoolNote=opt.enabled&&active?\`\${active.year} · \${active.over} of \${data.teams} teams above the limit before freshman intake. About \${Math.round(active.excess)} excess returning players across all positions.\`:
      opt.enabled?'The cap starts after the displayed seasons.':'Cap off. Changes to commitment retention still apply.';
    const last=2031-2022;
    const oldScroll=[...root.querySelectorAll('.rm-scroll')].map(e=>e.scrollLeft);
    const opened=[...root.querySelectorAll('details')].map(e=>e.open);
    root.innerHTML=\`<section class="rm-card">
      \${heading('Roster progression','Freshmen start at the bottom. Ivy schools have no projected fifth years.')}
      \${future.filter(r=>r.unplaced||r.overflow).map(r=>\`<p class="rm-insight">\${r.year} league-wide · \${r.unplaced?num(r.unplaced)+' fifth-year spots could not fit at non-Ivy schools. ':''}\${r.overflow?num(r.overflow)+' returning or committed players exceed available capacity.':''}</p>\`).join('')}
      \${legend(colors.slice(0,last+1).map((_,i)=>i?2022+i:'Grad / 5th'),colors)}
      <div class="rm-scroll" tabindex="0"><div class="rm-grid" style="min-width:\${rows.length*90}px">\${rows.map(r=>{
        
        return \`<div class="rm-year">\${column(r.sizes,peak,r.year+' · '+names.map((name,i)=>name+' '+r.sizes[i]).join(', '),names,names.map((_,i)=>colors[r.year-2022-i]))}
          <b>\${r.year}</b><small>\${r.year===2026?'Actual':r.year===2027?'Commits':'Projected'}</small></div>\`;
      }).join('')}</div></div>
      \${table(rows,[...names.map((name,i)=>[name,r=>r.sizes[i]]),['Total',r=>num(r.total)],...(opt.enforceCapacity?[['Returning transfers in',r=>r.year<2028?'—':n(r.movedIn)],['Returning transfers out',r=>r.year<2028?'—':n(r.movedOut)]]:[])])}
    </section>
    <section class="rm-card">
      \${heading('Cap impact on incoming classes',\`Each pair compares no cap (left) with your scenario (right). The number below is the change in US recruits.\`)}
      \${legend(geo,palette)}
      <div class="rm-scroll" tabindex="0"><div class="rm-grid rm-pairs" style="min-width:\${future.length*126}px">\${future.map(r=>\`<div class="rm-year">
        <div class="rm-pair">\${[r.base,r.policy].map((v,i)=>\`<div>\${column(v,high,r.year+' '+(i?'Scenario':'No cap')+' · '+geo.map((name,k)=>name+' '+v[k]).join(', '),geo,palette,true)}<small>\${i?(opt.enabled&&r.year>=opt.start?opt.cap+'%':'Scenario'):'No cap'}</small></div>\`).join('')}</div>
        <b>\${r.year}</b><span class="rm-delta">\${signed(r.gain)} US</span></div>\`).join('')}</div></div>
      <p class="rm-insight">\${schoolNote}</p>
      <p><strong>Note:</strong> Cap Exposure rolls forward known players. This forecast includes attrition, fifth years and new recruits.</p>
      \${table(future,[...['base','policy'].flatMap(k=>geo.map((label,i)=>[(k==='base'?'No cap':'Scenario')+' · '+label,r=>r[k][i]])),['Additional US',r=>signed(r.gain)],['Teams above cap',r=>r.over]])}
    </section>\`;
    root.querySelectorAll('details').forEach((e,i)=>e.open=!!opened[i]);
    root.querySelectorAll('.rm-scroll').forEach((e,i)=>e.scrollLeft=oldScroll[i]||0);
  }
  let cleanupChooser;
  function chooser(view,update){
    cleanupChooser?.();
    const panel=view.querySelector('.league-conf-panel');
    const toggle=view.querySelector('.league-conf-toggle');
    const boxes=[...panel.querySelectorAll('input')];
    function show(open){
      panel.hidden=!open;
      toggle.setAttribute('aria-expanded',String(open));
    }
    function sync(){
      opt.confs=boxes.filter(b=>b.checked).map(b=>b.value);
      const n=opt.confs.length;
      toggle.querySelector('span').textContent=n===boxes.length?'All conferences':n===1?opt.confs[0]:n+' of '+boxes.length+' conferences';
      update();
    }
    toggle.onclick=()=>show(panel.hidden);
    panel.onchange=sync;
    panel.querySelectorAll('button').forEach(b=>b.onclick=()=>{
      boxes.forEach(x=>x.checked=b.value==='all');
      sync();
    });
    const outside=e=>{if(!toggle.parentElement.contains(e.target))show(false)};
    document.addEventListener('pointerdown',outside);
    cleanupChooser=()=>document.removeEventListener('pointerdown',outside);
    toggle.parentElement.onkeydown=e=>{if(e.key==='Escape'){show(false);toggle.focus()}};
    toggle.parentElement.onfocusout=e=>{if(e.relatedTarget&&!toggle.parentElement.contains(e.relatedTarget))show(false)};
    sync();
  }
  function render(){
    const el=document.getElementById('leagueView');
    const rosters=COLROSTERS_STATIC['2026-27'];
    if(!rosters||!Object.keys(RECRUITS).length){
      el.innerHTML=reportTabsHtml()+'<p>Waiting for roster and commitment data. If loading fails, refresh CollegeView.</p>';
      wireReportTabs(el);
      return;
    }
    const wasOpen=el.querySelector('.rm-settings')?.open;
    el.innerHTML=reportTabsHtml()+\`<div id="rm-view"><div class="rm-card rm-top"><div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px">
      <h3>Assumptions</h3>
      <div class="league-conf-chooser" style="margin-left:auto">
        <button type="button" class="league-conf-toggle" aria-expanded="false" aria-controls="rm-confs"><span>All conferences</span> ▾</button>
        <div class="league-conf-panel" id="rm-confs" hidden>
          <div class="league-conf-actions"><button type="button" value="all">Select all</button><button type="button" value="none">Clear</button></div>
          \${LEAGUE_GROUP_ORDER.map(g=>\`<label class="league-conf-opt"><input type="checkbox" value="\${esc(g)}" \${!opt.confs||opt.confs.includes(g)?'checked':''}><span>\${esc(g)}</span></label>\`).join('')}
        </div>
      </div>
    </div>\${controls()}</div>
      <div class="rm-output"></div>
      <details class="rm-card rm-notes"><summary>Model assumptions and limits</summary>
      <p>2026–27 rosters include Saint Anselm. From 2027 the model excludes its players and commitments. The league size change applies once to the full 2026 roster total. Team cap limits still use each remaining school's 2026 roster size. Redshirts follow their listed class. F/D players count once as forwards.</p>
      <p>Filters show a share of the league forecast. Each school starts with its own roster and position mix. The league size change and extra fifth years are league-wide. The 2027 class uses named commitments. From 2028 each school fills its own vacancies, prioritizing positions below target. The 2027 roster may exceed its target. With enforcement on from 2028, schools reserve spots for returners and commitments. Fifth years move to available non-Ivy programs. Returning transfers match positional needs and carry their class and estimated international share. The transfer rows exclude fifth years. If capacity is insufficient, the model reduces fifth years first and flags remaining overages. Turning enforcement off lets schools exceed target independently. Each season adds 4.75 sophomores, 3.75 juniors and 0.5 seniors before rounding. D1 transfers stay in the league. The first fifth-year class includes the current graduate and fifth-year count plus the extra players above. Later seasons use the same percentage of league seniors. Ivy schools have no projected fifth years. Ivy seniors can transfer out. The league pool is initially allocated to non-Ivy schools in proportion to their senior classes. Individual transfers are not predicted.</p>
      <p>The baseline keeps all known commitments. The two retention settings affect international commitments only. Before scenario adjustments, open spots follow each school's 2025 and 2026 commitment mix. School estimates are rounded before conference totals are combined. Changing the cap changes the mix, not total intake.</p>
      <p>Each team’s allowance rounds down using its 2026 roster size. Canada counts as international. TopShelf eligibility overrides take precedence over home country, a proxy for status. Returners have priority. Excess returners are replaced outside freshman intake. The model assumes no early adjustment beyond the controls and no redistribution of unused cap space between teams. Treat the first cap year as a stress test.</p></details></div>\`;
    wireReportTabs(el);
    const strip=el.querySelector('.report-tabs');
    strip.scrollLeft=strip.scrollWidth;
    const view=el.querySelector('#rm-view');
    view.querySelector('.rm-settings').open=!!wasOpen;
    function update(){
      view.querySelectorAll('[data-choice]').forEach(b=>b.setAttribute('aria-pressed',String(String(opt[b.dataset.choice])===b.dataset.value)));
      const ready=Object.keys(rosters).every(s=>Object.hasOwn(historyLoss,leagueGroupFor(s)));
      if(!ready && opt.adjustLoss){
        view.querySelector('.rm-output').innerHTML='<p class="rm-card">Waiting for conference data. Refresh CollegeView or turn off conference attrition to use league rates.</p>';
        return;
      }
      const data=forecast(rosters,RECRUITS,opt,capRosterBucket,capCommitBucket);
      const rates=data.find(r=>r.year===opt.rateYear).rates;
      const pct=x=>(100*x).toFixed(1)+'%';
      view.querySelector('.rm-rates').innerHTML=LEAGUE_GROUP_ORDER.map(g=>
        \`<tr><th>\${esc(g)}</th><td>\${pct(historical(g))}</td>\${rates.map(r=>\`<td>\${pct(r[g])}</td>\`).join('')}</tr>\`
      ).join('');
      view.querySelector('.rm-league-size').textContent='League roster target: '+num(Object.values(rosters).flat().length+opt.leagueChange)+' players.';
      view.querySelector('.rm-target').textContent='Selected roster target: '+num(data[1].capacity)+' players.';
      if(opt.confs.length<LEAGUE_GROUP_ORDER.length && Object.keys(rosters).some(s=>!LEAGUE_GROUP_ORDER.includes(leagueGroupFor(s)))){
        view.querySelector('.rm-output').innerHTML='<p class="rm-card">Conference data unavailable. Select all conferences or refresh CollegeView.</p>';
        return;
      }
      if(!data.teams){
        view.querySelector('.rm-output').innerHTML='<p class="rm-card">Select a conference to see projections.</p>';
        return;
      }
      draw(view.querySelector('.rm-output'),data);
    }
    view.onclick=e=>{
      const b=e.target.closest('button');
      if(!b||b.closest('.league-conf-chooser'))return;
      if(b.classList.contains('rm-reset')){opt={...defaults};render();return;}
      const key=b.dataset.choice;
      opt[key]=key==='pos'?b.dataset.value:Number(b.dataset.value);
      update();
    };
    view.oninput=e=>{
      const input=e.target,key=input.dataset.key;
      if(!key||!input.validity.valid||input.value==='')return;
      opt[key]=input.type==='checkbox'?input.checked:Number(input.value);
      if(key==='cap'){opt.enabled=true;view.querySelector('[data-key=enabled]').checked=true;}
      update();
    };
    view.onchange=e=>{
      const field=e.target;
      if(field.type==='number')field.value=opt[field.dataset.key];
    };
    chooser(view,update);
  }
  return {render,forecast};
})();
`;
