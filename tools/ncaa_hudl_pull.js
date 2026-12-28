// NCAA D1 Hudl pull, one page load per game: box score (skaters + goalies) and shot map. Run on app.hudl.com/instat in
// the signed-in browser, after setting window.__list from the tournament page ({id:{t:'Home1:3Away12.12.2026. Comp'}}).
//   __run(ids, 2)  -> works in the background; poll window.__st. Results are kept in IndexedDB 'ncaa' (store 'g').
(()=>{
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const until=async(fn,ms)=>{const t=Date.now(); while(Date.now()-t<ms){ const v=fn(); if(v) return v; await sleep(200);} return null;};
const db=()=>new Promise((res,rej)=>{const q=indexedDB.open('ncaa',1); q.onupgradeneeded=()=>q.result.createObjectStore('g'); q.onsuccess=()=>res(q.result); q.onerror=()=>rej(q.error);});
window.__db={ put:async(k,v)=>{const d=await db(); await new Promise(r=>{const t=d.transaction('g','readwrite'); t.objectStore('g').put(v,k); t.oncomplete=r;});},
  keys:async()=>{const d=await db(); return new Promise(r=>{const q=d.transaction('g').objectStore('g').getAllKeys(); q.onsuccess=()=>r(q.result);});},
  get:async k=>{const d=await db(); return new Promise(r=>{const q=d.transaction('g').objectStore('g').get(k); q.onsuccess=()=>r(q.result);});} };
const tables=d=>{const m=new Map(); d.querySelectorAll('[class*="Table__TableRow"]').forEach(r=>{const t=r.parentElement.parentElement; if(!m.has(t)) m.set(t,[]); m.get(t).push(r);});
  return [...m.values()].map(rows=>{const c=rows.map(r=>[...r.children].map(x=>x.innerText.trim().replace(/\s*\n\s*/g,' '))); return {team:c[0][0], headers:c[0], rows:c.slice(1)};});};
const tab=(d,name)=>[...d.querySelectorAll('*')].find(e=>e.childElementCount===0&&e.textContent.trim().toUpperCase()===name);
window.__game=async function(id, withBox){
  const f=document.createElement('iframe'); f.style.cssText='position:fixed;left:0;top:0;width:1400px;height:900px;opacity:0.01;z-index:-1';
  const got=[]; const take=t=>{ if(!t.includes('shoots_data')) return; const j=JSON.parse(t).data[0]; got.push(j[Object.keys(j)[0]].shoots_data); };
  const hook=()=>{const w=f.contentWindow; try{ if(!w||w.__h||w.location.href==='about:blank') return; w.__h=1;
    const S=w.XMLHttpRequest.prototype.send; w.XMLHttpRequest.prototype.send=function(b){this.addEventListener('load',()=>{try{take(this.responseText)}catch(e){}}); return S.apply(this,arguments)}; }catch(e){}};
  const iv=setInterval(hook,5); f.src='/instat/hockey/matches/'+id+(withBox?'/skaters':'/shots'); document.body.appendChild(f);
  try{
    const out={match:String(id)};
    if(withBox){
      const li=window.__list[id].t.replace(/\s+/g,' ').trim();
      const m=li.match(/^(.*?)(\d+)\s*:\s*(\d+)(.*?)(\d\d)\.(\d\d)\.(\d{4})\.\s*(.*)$/);
      if(!m) throw new Error('list text '+li);
      const sk=await until(()=>{const t=tables(f.contentDocument); return t.length>=2&&t.every(x=>x.rows.length>5)&&t;},20000);
      if(!sk) throw new Error('no skater table');
      await sleep(300); out.skaters=tables(f.contentDocument);
      const per=f.contentDocument.body.innerText.split('OVERVIEW')[0].split('\n').map(s=>s.trim()).filter(s=>/^\d+:\d+$/.test(s));
      out.meta={date:m[7]+'-'+m[6]+'-'+m[5], competition:m[8].trim(), home:m[1].trim(), away:m[4].trim(), hs:+m[2], as:+m[3], periods:per.join(' / ')};
      const sig=out.skaters[0].headers.join('|');
      const gb=tab(f.contentDocument,'GOALIES'); if(!gb) throw new Error('no goalies tab'); gb.click();
      const gl=await until(()=>{const t=tables(f.contentDocument); return t.length&&t.every(x=>x.headers.join('|')!==sig&&x.rows.length)&&t;},12000);
      if(!gl) throw new Error('no goalie table');
      await sleep(300); out.goalies=tables(f.contentDocument);
      const sb=tab(f.contentDocument,'SHOT MAP'); if(sb) sb.click();
    }
    const teams=()=>[...new Set(got.filter(a=>a.length).map(a=>a[0].tm_en))];
    await until(()=>got.length,12000);
    if(got.length&&teams().length<2){ await sleep(600); const a=got.find(a=>a.length); const opp=a&&a[0].opp_tm_en;
      const el=[...f.contentDocument.querySelectorAll('*')].filter(e=>e.childElementCount===0&&opp&&e.textContent.trim().toLowerCase()===opp.toLowerCase());
      for(const e of el){ e.click(); if(await until(()=>teams().length>1,5000)) break; } }
    out.shots={}; got.filter(a=>a.length).forEach(a=>out.shots[a[0].tm_en]=a.map(s=>({x:s.x,y:s.y,act:s.lex_act,half:s.lex_half,s:s.s,pl:s.pl_id,xg:s.xg,shot:s.lex_shoot,str:s.field_pl})));
    return out;
  } finally { clearInterval(iv); f.remove(); }
};
// jobs: [[id, withBox], ...]
window.__run=async function(jobs, n){
  const st=window.__st={total:jobs.length, done:0, fail:{}, noShots:[], running:true, t0:Date.now()};
  const have=new Set(await window.__db.keys()); const q=jobs.filter(j=>!have.has(String(j[0]))); st.done=jobs.length-q.length;
  const work=async()=>{ while(q.length&&!window.__stop){ const [id,box]=q.shift();
    try{ const g=await window.__game(id,box); if(Object.keys(g.shots).length<2) st.noShots.push(id); await window.__db.put(String(id),g); st.done++; }
    catch(e){ st.fail[id]=String(e.message||e); } } };
  await Promise.all(Array.from({length:n},work)); st.running=false;
};
})();
