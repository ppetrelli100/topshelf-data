// CollegeView league report. Calculate from the shared feeds on every refresh.
const RecruitingModel = (function makeRecruitingModel(){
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
  // Allocate whole players, preserving both the league total and the available places.
  function split(total, weights, room=[total,total,total]) {
    let left=total;
    return indices.map(i=>{
      const target=sum(weights)?total*weights[i]/sum(weights):0;
      const n=Math.max(0,left-sum(room.slice(i+1)),Math.min(left,room[i],Math.round(target)));
      left-=n;
      return n;
    });
  }
  const actual=Object.values(rosters).flat();
  const teams=Object.entries(rosters).filter(([name])=>name!=="Saint Anselm").map(([name,list])=>{
    const arrivals=y=>commits[name]?.[season(y)]||[];
    const history=[...arrivals(2025),...arrivals(2026)];
    const mix=history.length?history:list;
    const [ca,other]=groups(mix,history.length?commitGeo:rosterGeo);
    const international=groups(list,rosterGeo).flat();
    return {list,arrivals,n:list.length,shares:[ca.length/mix.length,other.length/mix.length],
      carry:[1,2,3,4].map(k=>international.filter(p=>grade(p)===k).length)};
  });
  const continuing=teams.flatMap(t=>t.list);
  // This is a one-time league target change, not another deduction from the continuing schools.
  const capacity=actual.length+opt.leagueChange;
  const targets=split(capacity,counts(continuing));
  const original=matrix(actual);
  let prev=matrix(continuing);
  const fifth=sum(original[4])+opt.extra;
  const rate=ratio(fifth,sum(original[3]));
  const retain=indices.map(j=>1-opt['loss'+j]/100);
  const additions=[4.75,3.75,0.5];
  const output=[{year:2026,classes:original}];
  for(let y=2027;y<=2031;y++){
    const first=y===2027;
    const named=y<=2028?teams.flatMap(t=>t.arrivals(y)):[];
    const fifthCount=Math.min(sum(prev[3]),first?fifth:Math.round(sum(prev[3])*rate));
    const returning=indices.map(j=>split(Math.round(sum(prev[j])*retain[j]+additions[j]),prev[j]));
    returning.push(split(fifthCount,prev[3]));
    const needs=indices.map(j=>Math.max(0,targets[j]-sum(returning.map(row=>row[j]))));
    const open=Math.max(0,capacity-sum(returning.flat()));
    const intake=first?named.length:Math.max(named.length,open);
    const known=counts(named);
    const fresh=first?known:split(intake,needs);
    // Honor the known position minimum even when a scenario leaves too few openings.
    if(fresh.some((n,j)=>n<known[j])){
      const free=split(intake-named.length,needs.map((v,j)=>Math.max(0,v-known[j])));
      indices.forEach(j=>fresh[j]=known[j]+free[j]);
    }
    const classes=[fresh,...returning];
    const enforced=opt.enabled && y>=opt.start;
    const keep=y===2027?opt.keep27/100:y===2028?opt.keep28/100:1;
    const openRate=opt.enabled && y===2028 ? opt.open28/100 : 1;
    const fifthRate=enforced ? opt.intlFifth/100 : 1;
    const base=[0,0],policy=[0,0];
    let over=0,excess=0;
    for(const t of teams){
      const weight=t.n/continuing.length;
      const incoming=y<=2028?t.arrivals(y):[];
      const incomingGroups=groups(incoming,commitGeo);
      const returningIntl=indices.map(j=>t.carry[j]*retain[j]+additions[j]*weight*sum(t.shares));
      returningIntl.push(fifthRate*t.carry[3]*ratio(fifthCount,first?sum(original[3]):sum(prev[3])));
      const limit=Math.floor(t.n*opt.cap/100+1e-9);
      const used=sum(returningIntl);
      const beyond=enforced?Math.max(0,used-limit):0;
      if(beyond>1e-5)over++;
      excess+=beyond;
      const desired=t.shares.map((share,k)=>{
        const newIntl=(intake-named.length)*weight*share;
        base[k]+=incomingGroups[k].length+newIntl;
        return incomingGroups[k].length*keep+openRate*newIntl;
      });
      const admitted=enforced?Math.min(sum(desired),Math.max(0,limit-used)):sum(desired);
      desired.forEach((v,k)=>policy[k]+=admitted*ratio(v,sum(desired)));
      // Excess returning players are replaced outside freshman intake.
      t.carry=[admitted,...returningIntl.slice(0,3).map(v=>v*(1-ratio(beyond,used)))];
    }
    const committed=groups(named,commitGeo).map(counts);
    function allocate(values,reference){
      const remaining=fresh.slice();
      const result=values.map((value,k)=>{
        const total=Math.min(sum(remaining),Math.round(value));
        const weights=reference?reference[k]:indices.map(j=>committed[k][j]+
          (total-sum(committed[k]))*ratio(fresh[j]-known[j],intake-named.length));
        const seats=split(total,weights,remaining);
        seats.forEach((n,j)=>remaining[j]-=n);
        return seats;
      });
      return [...result,remaining];
    }
    const without=allocate(base);
    const withCap=allocate(policy,without);
    output.push({year:y,classes,open,without,withCap,over,excess,capacity,committed:named.length});
    prev=classes;
  }
  return output;
}
  const defaults={pos:'All',cap:20,enabled:true,start:2029,extra:60,leagueChange:-27,loss0:9,loss1:10,loss2:7,keep27:100,keep28:100,open28:0,intlFifth:0};
  let opt={...defaults};
  const names=['Freshmen','Sophomores','Juniors','Seniors','Fifth years'];
  const colors=['#748393','#435670','#557797','#266887','#153f58','#ffb54c','#08776e','#5a4b92','#9c3963','#813d40','#1c719d','#6a6a34','#376354','#7b4a84'];
  const geo=['US','Canada','Other international'],palette=['#2563ba','#d3473f','#ffbf41'];
  const num=n=>n.toLocaleString('en-US');
  const signed=n=>(n>0?'+':'')+n;
  function controls(){
    const group=(key,items)=>`<div class="rm-seg">${items.map(v=>`<button type="button" data-choice="${key}" data-value="${v}" aria-pressed="${opt[key]===v}">${v}</button>`).join('')}</div>`;
    const field=(key,title,max=100,min=0,suffix='%')=>`<label>${title}<span class="rm-field"><input aria-label="${title}" type="number" min="${min}" max="${max}" step="1" data-key="${key}" value="${opt[key]}">${suffix}</span></label>`;
    return `<div class="rm-controls" style="column-gap:10px">
      <div>Position${group('pos',['All','F','D','G'])}</div>
      <div>International cap <input type="checkbox" aria-label="Apply cap" data-key="enabled" ${opt.enabled?'checked':''}><span class="rm-field"><input aria-label="International cap" type="number" min="0" max="100" step="any" data-key="cap" value="${opt.cap}">%</span></div>
      ${field('start','First season',2031,2027,'')}${field('extra','Extra fifth years',200,0,'')}
      ${field('keep27','Keep 2027 intl. commits')}${field('keep28','Keep 2028 intl. commits')}
      <button type="button" class="rm-reset">Reset</button>
    </div>
    <details class="rm-settings"><summary>Attrition by class and recruiting assumptions</summary><div class="rm-controls">
      ${field('loss0','After freshman year')}${field('loss1','After sophomore year')}${field('loss2','After junior year')}
      ${field('leagueChange','League size change',0,-999,' spots')}
    </div>
    <p style="margin-top:10px">Default −27 for Saint Anselm leaving D1 in 2027. <strong class="rm-target"></strong> Enter 0 to keep the original league size across the remaining programs. The 2027 class follows named commitments.</p>
    <div class="rm-controls">
      ${field('open28','New 2028 intl. recruits')}
      ${field('intlFifth','Intl. fifth years from cap start')}
    </div>
    <p style="margin-top:8px">With the cap on, 0% fills these spots with US players. At 100%, open 2028 spots follow each school’s historical recruiting mix and fifth years follow the senior class mix. Existing commitments use the separate settings above.</p></details>`;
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
    const legend=(items,swatches)=>`<div class="rm-legend">${items.map((name,i)=>`<span><i style="background:${swatches[i]}"></i>${name}</span>`).join('')}</div>`;
    const column=(values,max,title,labels,fills,small=false)=>`<div class="rm-column" title="${title}" aria-label="${title}" role="img">
       <b style="bottom:${100*values.reduce((a,b)=>a+b,0)/max}%">${num(values.reduce((a,b)=>a+b,0))}</b>
       ${values.map((v,k)=>v?`<div title="${labels[k]} · ${v}" style="height:${100*v/max}%;background:${fills[k]};color:${fills[k].startsWith('#ff')?'#17263b':'white'}">${v/max>(small ? .052 : .05)?v:''}</div>`:'').join('')}
    </div>`;
    const heading=(title,caption)=>`<header><div><h3>${title}</h3><p>${caption}</p></div><strong>${({All:'All positions',F:'Forwards',D:'Defense',G:'Goalies'})[opt.pos]}</strong></header>`;
    const table=(arr,metrics)=>`<details class="rm-data"><summary>View numbers</summary><div class="rm-scroll"><table><thead><tr><th>Season</th>${arr.map(r=>`<th>${r.year}</th>`).join('')}</tr></thead><tbody>${metrics.map(([name,get])=>`<tr><th>${name}</th>${arr.map(r=>`<td>${get(r)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`;
    const active=future.find(r=>r.year===opt.start);
    const schoolNote=opt.enabled&&active?`${active.year} · ${active.over} of ${data.teams} teams above the limit before freshman intake. About ${Math.round(active.excess)} excess returning players across all positions.`:
      opt.enabled?'The cap starts after the displayed seasons.':'Cap off. Changes to commitment retention still apply.';
    const last=2031-2022;
    const summary=root.parentElement.querySelector('.rm-summary');
    const focus=future.find(r=>r.year===opt.start);
    summary.textContent=opt.enabled && focus ?
      `${focus.year}   ·   ${focus.sizes[0]} incoming   ·   US recruits: ${focus.base[0]} without cap → ${focus.policy[0]} with ${opt.cap}% cap (${signed(focus.gain)})`
      : schoolNote;
    const oldScroll=[...root.querySelectorAll('.rm-scroll')].map(e=>e.scrollLeft);
    const opened=[...root.querySelectorAll('details')].map(e=>e.open);
    root.innerHTML=`<section class="rm-card">
      ${heading('Roster progression','Entering classes move up each season. Freshmen start at the bottom.')}
      ${legend(colors.slice(0,last+1).map((_,i)=>i?2022+i:'Grad / 5th'),colors)}
      <div class="rm-scroll" tabindex="0"><div class="rm-grid" style="min-width:${rows.length*90}px">${rows.map(r=>{
        
        return `<div class="rm-year">${column(r.sizes,peak,r.year+' · '+names.map((name,i)=>name+' '+r.sizes[i]).join(', '),names,names.map((_,i)=>colors[r.year-2022-i]))}
          <b>${r.year}</b><small>${r.year===2026?'Actual':r.year===2027?'Commits':'Projected'}</small></div>`;
      }).join('')}</div></div>
      ${table(rows,[...names.map((name,i)=>[name,r=>r.sizes[i]]),['Total',r=>num(r.total)]])}
    </section>
    <section class="rm-card">
      ${heading('Cap impact on incoming classes',`Each pair compares no cap (left) with your scenario (right). The number below is the change in US recruits.`)}
      ${legend(geo,palette)}
      <div class="rm-scroll" tabindex="0"><div class="rm-grid rm-pairs" style="min-width:${future.length*126}px">${future.map(r=>`<div class="rm-year">
        <div class="rm-pair">${[r.base,r.policy].map((v,i)=>`<div>${column(v,high,r.year+' '+(i?'Scenario':'No cap')+' · '+geo.map((name,k)=>name+' '+v[k]).join(', '),geo,palette,true)}<small>${i?(opt.enabled&&r.year>=opt.start?opt.cap+'%':'Scenario'):'No cap'}</small></div>`).join('')}</div>
        <b>${r.year}</b><span class="rm-delta">${signed(r.gain)} US</span></div>`).join('')}</div></div>
      <p class="rm-insight">${schoolNote}</p>
      <p>Cap Exposure rolls forward known players. This forecast includes attrition, fifth years and new recruits. The 2028 open spots and international fifth years have separate controls under recruiting assumptions. A team counts as over if its projected count exceeds the limit before rounding.</p>
      ${table(future,[...['base','policy'].flatMap(k=>geo.map((label,i)=>[(k==='base'?'No cap':'Scenario')+' · '+label,r=>r[k][i]])),['Additional US',r=>signed(r.gain)],['Teams above cap',r=>r.over]])}
    </section>`;
    root.querySelectorAll('details').forEach((e,i)=>e.open=!!opened[i]);
    root.querySelectorAll('.rm-scroll').forEach((e,i)=>e.scrollLeft=oldScroll[i]||0);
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
    el.innerHTML=reportTabsHtml()+`<div id="rm-view"><div class="rm-card rm-top">${controls()}<div class="rm-summary" aria-live="polite"></div></div>
      <div class="rm-output"></div>
      <details class="rm-card rm-notes"><summary>Model assumptions and limits</summary>
      <p>2026–27 rosters include Saint Anselm. From 2027 the model excludes its players and commitments. The league size change applies once to the full 2026 roster total. Team cap limits still use each remaining school's 2026 roster size. Redshirts follow their listed class. F/D players count once as forwards.</p>
      <p>2027 intake uses named commits. From 2028, intake fills openings with at least the known 2028 commitments. Each season adds 4.75 sophomores, 3.75 juniors and 0.5 seniors before rounding. D1 transfers stay in the league. The first fifth-year class includes the current graduate and fifth-year count plus the extra players above. Later seasons use the same percentage of seniors.</p>
      <p>The baseline keeps all known commitments. The two retention settings affect international commitments only. Before scenario adjustments, open recruits follow team size and the 2025 and 2026 commit mix. Position splits use known commitments, then proportional estimates. Changing the cap changes the mix, not total intake.</p>
      <p>Each team’s allowance rounds down using its 2026 roster size. Canada counts as international. TopShelf eligibility overrides take precedence over home country, a proxy for status. Returners have priority. Excess returners are replaced outside freshman intake. The model assumes no early adjustment beyond the controls and no redistribution between teams. Treat the first cap year as a stress test.</p></details></div>`;
    wireReportTabs(el);
    const strip=el.querySelector('.report-tabs');
    strip.scrollLeft=strip.scrollWidth;
    const view=el.querySelector('#rm-view');
    view.querySelector('.rm-settings').open=!!wasOpen;
    function update(){
      view.querySelectorAll('[data-choice]').forEach(b=>b.setAttribute('aria-pressed',String(String(opt[b.dataset.choice])===b.dataset.value)));
      const data=forecast(rosters,RECRUITS,opt,capRosterBucket,capCommitBucket);
      view.querySelector('.rm-target').textContent='Roster target: '+num(data[1].capacity)+' players.';
      data.teams=Object.keys(rosters).filter(k=>k!=="Saint Anselm").length;
      draw(view.querySelector('.rm-output'),data);
    }
    view.onclick=e=>{
      const b=e.target.closest('button');
      if(!b)return;
      if(b.classList.contains('rm-reset')){opt={...defaults};render();return;}
      const key=b.dataset.choice;
      opt[key]=key==='pos'?b.dataset.value:Number(b.dataset.value);
      update();
    };
    view.oninput=e=>{
      const input=e.target,key=input.dataset.key;
      if(!key||!input.validity.valid||input.value==='')return;
      opt[key]=input.type==='checkbox'?input.checked:input.valueAsNumber;
      if(key==='cap'){opt.enabled=true;view.querySelector('[data-key=enabled]').checked=true;}
      update();
    };
    view.onchange=e=>{
      const field=e.target;
      if(field.type==='number')field.value=opt[field.dataset.key];
    };
    update();
  }
  return {render,forecast};
})();
