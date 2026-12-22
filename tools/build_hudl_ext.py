#!/usr/bin/env python3
"""build_hudl_ext.py -- season sums of the extra Hudl box-score columns, from the full-column store in topshelf-archive.
Writes hub/hub_hudl_ext.json: one row per player-season with games, and for each column [sum, time on ice of the games
where that column was tracked] (a game where no player on either side has a value counts as not tracked, not as zero).
Read by build_hub_d1_hudl.py. Hudl only. Usage: python3 tools/build_hudl_ext.py TOPSHELF_ARCHIVE_DIR [REPO_DIR]"""
import glob,gzip,json,re,subprocess,collections,os,sys,tempfile
A=sys.argv[1]; R=sys.argv[2] if len(sys.argv)>2 else os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
J=lambda p:json.load(open(os.path.join(R,p),encoding='utf-8'))
def sec(v):
    p=str(v).split(':')
    try:
        t=0
        for x in p: t=t*60+float(x)
        return t
    except ValueError: return 0
rows=[]
for f in sorted(glob.glob(A+'/hub_hudl_full/games/*.json.gz')):
    g=json.loads(gzip.decompress(open(f,'rb').read()))
    m=re.match(r'(\d\d)\.(\d\d)\.(\d{4})',g['meta'].get('date') or ''); d=f'{m[3]}-{m[2]}-{m[1]}' if m else g['meta'].get('date')
    y,mo=int(d[:4]),int(d[5:7]); s=y if mo>=8 else y-1; season=f'{s}\u2013{str(s+1)[2:]}'
    live={c.split('~')[0] for t in g['skaters'] for i,c in enumerate(t['columns']) if any(p[i] not in (None,'0','00:00','0%') for p in t['players'])}
    for t in g['skaters']:
        cols=[c.split('~')[0] for c in t['columns']]
        for p in t['players']:
            v=dict(zip(cols,p))
            if sec(v.get('Time on ice') or 0)>0: rows.append((v['name'],season,live,v))
names=sorted({r[0] for r in rows})
TMP=os.path.join(tempfile.gettempdir(),'hudl_ext_%d.json'%os.getpid())
json.dump([{'n':n} for n in names],open(TMP,'w'))
js="const fs=require('fs'),path=require('path');const RC=require(path.join(process.argv[1],'tools/rosterClean.js'));RC.setNameMaps(JSON.parse(fs.readFileSync(path.join(process.argv[1],'firstNameMap.json'),'utf8')));const a=JSON.parse(fs.readFileSync(process.argv[2]));for(const p of a)p.pk=RC.makePersonKey(p.n);fs.writeFileSync(process.argv[2],JSON.stringify(a))"
subprocess.run(['node','-e',js,R,TMP],check=True)
PK={x['n']:x['pk'] for x in json.load(open(TMP))}; os.remove(TMP)

COLS=['Scoring chances - total','Scoring chances - scored','Inner slot shots - total','Outer slot shots - total','Shots 5 v 5','Power play shots',
      'Blocked shots from the slot','Puck retrievals after shots','Penalties drawn','First assist','Second assist','Playing in attack','Playing in defense','Puck control time','Hits']
S={}
for name,season,live,v in rows:
    e=S.setdefault((PK[name],season),{'gp':0,'c':[[0,0] for _ in COLS]}); e['gp']+=1; toi=sec(v['Time on ice'])
    for i,c in enumerate(COLS):
        if c not in live: continue
        x=v.get(c); e['c'][i][0]+=0 if x is None else sec(x); e['c'][i][1]+=toi
out={'cols':COLS,'header':['pk','season','gp','sums'],'rows':[[pk,s,e['gp'],[[round(a),round(b)] for a,b in e['c']]] for (pk,s),e in sorted(S.items())]}
p=os.path.join(R,'hub','hub_hudl_ext.json'); json.dump(out,open(p,'w',encoding='utf-8'),separators=(',',':'),ensure_ascii=False); print(len(out['rows']),os.path.getsize(p))
