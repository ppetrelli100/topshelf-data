// Builds portal.json (collegeview > League > Transfer Portal) from the Gopher Puck D1 women snapshot
// in raw/portal/gopherpuck_d1w.json, linking each row to its xp.json row.  Run: node tools/build_portal.js
const fs=require('fs'), path=require('path'); process.chdir(path.join(__dirname,'..'));
const R=require('./rosterClean.js'); const read=f=>JSON.parse(fs.readFileSync(f));
R.setNameMaps(read('firstNameMap.json'));
const gp=read('raw/portal/gopherpuck_d1w.json'), xp=read('xp.json');
const sch=s=>{s=(s||'').replace(/ \(D1\)$/,'').trim(); return {'Connecticut':'UCONN','Minnesota Duluth':'Minnesota -Duluth','Minnesota-Duluth':'Minnesota -Duluth','Bemdiji State':'Bemidji State'}[s]||s};
const yes=v=>/^y/i.test(v||''), out={generated:new Date().toISOString().slice(0,10), source:'gopherpucklive.com/ncaa-transfer-portal', years:{}};
for(const y of Object.keys(gp).sort()){
  const X=xp.years[y]||[], used=new Set(), seen=new Set();
  out.years[y]=[];
  for(const p of gp[y]){
    const pk=R.makePersonKey(p.public_name), from=sch(p.origin_school), to=sch(p.destination_school);
    const key=[pk,from,to,p.portal_date].join('|'); if(seen.has(key))continue; seen.add(key);
    const x=X.find(r=>!used.has(r.id)&&r.personkey===pk) || X.find(r=>!used.has(r.id)&&r.personkey.split('|')[0]===pk.split('|')[0]&&r['TEAM LEAVING']===from);
    if(x)used.add(x.id);
    const st=p.stats||{}; const src=/_(\d\d)(\d\d)$/.exec(p.stats_source||'');
    const row={n:p.public_name, pk:x?x.personkey:pk, date:p.portal_date||'', from, to,
      pos:{Fwd:'F',Def:'D',Goal:'G'}[p.position]||(x&&x.POS)||'', yr:p.academic_year||(x&&x['YR.'])||'', elig:p.eligibility||'',
      nc:yes(p.no_contact)||undefined, gt:yes(p.grad_transfer)||undefined, dsa:yes(p.dsa)||undefined,
      note:p.notes||undefined, ep:p.elite_url||undefined, xp:x?x.id:undefined,
      season:Object.keys(st).length?(src?`20${src[1]}-${src[2]}`:`${y-1}-${String(y).slice(2)}`):undefined,
      st:Object.keys(st).length?st:undefined};
    out.years[y].push(row);
  }
}
fs.writeFileSync('portal.json', JSON.stringify(out));
for(const y in out.years) console.log(y, out.years[y].length, 'linked', out.years[y].filter(r=>r.xp).length, 'of xp', (xp.years[y]||[]).length);
