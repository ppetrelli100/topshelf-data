// Run on any app.hudl.com/instat page in the signed-in browser. await __shots(matchId) -> {Hudl team name: shoots_data}
// (about 10 s per game). Loads the match's own Shot Map tab in a hidden iframe, reads the responses the page itself
// requests (no copied tokens), then clicks the second team's tab. Save per game as ncaa/captures/shots_hudl_<id>.json:
// {match, teams:{name:[{x,y,act:lex_act,half:lex_half,s,pl:pl_id,xg,shot:lex_shoot,str:field_pl}]}}
window.__shots=async function(id){ const f=document.createElement('iframe'); f.style.cssText='position:fixed;left:0;top:0;width:1400px;height:900px;opacity:0.01;z-index:-1';
  const got=[]; const take=t=>{ if(!t.includes('shoots_data')) return; const d=JSON.parse(t).data[0]; got.push(d[Object.keys(d)[0]].shoots_data) };
  const hook=()=>{const w=f.contentWindow; try{ if(!w||w.__h||w.location.href==='about:blank') return; w.__h=1;
    const S=w.XMLHttpRequest.prototype.send; w.XMLHttpRequest.prototype.send=function(b){this.addEventListener('load',()=>{try{take(this.responseText)}catch(e){}}); return S.apply(this,arguments)};
    const F=w.fetch; w.fetch=async function(...a){const r=await F.apply(this,a); try{take(await r.clone().text())}catch(e){} return r}; }catch(e){}};
  const iv=setInterval(hook,5); f.src='/instat/hockey/matches/'+id+'/shots'; document.body.appendChild(f);
  const sleep=ms=>new Promise(r=>setTimeout(r,ms)); const teams=()=>[...new Set(got.filter(a=>a.length).map(a=>a[0].tm_en))];
  for(let i=0;i<60&&!got.length;i++) await sleep(250);
  if(got.length&&teams().length<2){ await sleep(800); const opp=got[0][0]&&got[0][0].opp_tm_en;
    const el=[...f.contentDocument.querySelectorAll('*')].filter(e=>e.childElementCount===0&&opp&&e.textContent.trim().toLowerCase()===opp.toLowerCase());
    for(const e of el){ e.click(); for(let i=0;i<20&&teams().length<2;i++) await sleep(250); if(teams().length>1) break; } }
  clearInterval(iv); f.remove(); const out={}; got.filter(a=>a.length).forEach(a=>out[a[0].tm_en]=a); return out; };
