"""d1_model.py -- US D1 outlook model, v2 (Nov 30 2026). Writes ../../hockeyfile/d1prob.json (site folder, owner-only; never the
public repo) for the playerview "D1 outlook" tab. Run: python3 d1_model.py   (prints the check against past classes).

v2 is a transparent scorecard (replaces the per-age logistic + stepped isotonic calibration of v1):
  1. Starting point = camp evidence only, by what the player was ELIGIBLE for at their age. Quartiles are the only performance
     grain (95th and 85th percentile are the same thing).
       age 15 (not yet U16-17 eligible): U15 quartile, or missed U15.
       age 16: U16-17 quartile carries the most weight, U15 quartile second; missing U16-17 is a large step down.
       age 17+: best U16-17 quartile, repeat appearance, small U15 term.
       U18 / WNT: near-certain.
  2. Adjustments (log-odds): club (major D1 pipeline club OR MHR top-10 team: one flag, every such club equal), sized by what camps
     already say (see CLUB), and TPE game data for skaters who missed U16-17 and are not on such a club (see TPE_ADJ).
  3. Range = fixed log-odds half-width by how much is known (widest for U15-only).
The weights are judgement anchored on observed D1 rates for 2006-2009 births; edit the WEIGHTS block to tune.
The tier-if-D1 model is unchanged (multinomial logistic, weak signal).
Excluding NEWHA (the page's default view): rating x (1 - share), where share = the part of past D1 commits at a similar rating
who went to a NEWHA school (one fitted curve, see NEWHA below). It lowers low ratings much more than high ones and keeps the order.
"""
import json,os,re,sys,math,collections as C
import numpy as np
from sklearn.linear_model import LogisticRegression
D=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..')+'/'
SYN=[('mn ','minnesota '),('ct ','connecticut '),('naha','north american academy'),('nh ','new hampshire '),('nj ','new jersey '),('honeybaked','detroit honeybaked'),('little caesars','detroit little caesars'),('belle tire','detroit belle tire'),('spitfires','massachusetts spitfires'),('islanders','middlesex islanders'),('cpc boston americans','boston americans'),('bk selects','bishop kearney selects'),('midfairfield','mid fairfield'),('jr whitecaps','whitecaps'),('tiger lillies','tiger lilies'),('lovell academy','lovell academy lions'),('culver academies','culver academies eagles'),('shattuck st mary s','shattuck st mary s')]
COLORS='silver|blue|white|gold|sky|green|black|navy|red|orange|vegas|purple'
def norm(s):
    # team colors are real distinct teams in MHR (Minnesota Elite (Silver) vs (Blue) ...): keep them, whether written in parentheses or not
    cols=' '.join(re.findall(r'\((%s)\)'%COLORS,s,flags=re.I))
    s=re.sub(r'\([^)]*\)','',s).lower()+' '+cols.lower()
    s=re.sub(r'\b(14u|16u|19u|u15|u18|u22|prep|jr\.?|junior|lady|girls|women|womens|hockey|club|the|major|royal|elite2|\d+ ?2)\b','',s)
    s=re.sub(r'[^a-z0-9]+',' ',s).strip()
    s=' '+s+' '
    for a,b in SYN: s=s.replace(' '+a.strip()+' ',' '+b+' ') if not a.endswith(' ') else s.replace(' '+a,' '+b)
    return re.sub(r'\s+',' ',s).strip()
def match(n,names):
    if n in names: return names[n]
    for m,v in names.items():
        if m.startswith(n) or n.startswith(m): return v
    return None
h=json.load(open(D+'mhr_history.json')); cur=json.load(open(D+'mhr_current.json'))
rank={}
for lvl,season,rk,team,*_ in h['rows']: rank.setdefault((season,lvl),{}).setdefault(norm(team),(rk,team))
for row in cur['rows']: rank.setdefault(('2026-27',row[0]),{}).setdefault(norm(row[2]),(row[1],row[2]))
r=json.load(open(D+'rosters.json')); c=json.load(open(D+'commits.json')); cs={x['personkey'] for x in c}
lv={'16U':'USA 16U','19U':'USA 19U'}

m=json.load(open(D+'master.json')); d1=json.load(open(D+'d1.json')); M={x['PersonKey']:x for x in m}
# ---- population (same as d1_rates.py)
pop={}
for s,teams in r.items():
    for t in teams:
        if t['country']!='US' or t['lvl'] not in lv: continue
        hit=match(norm(t['team']),rank.get((s,lv[t['lvl']]),{}))
        k=sum(p['pk'] in cs for p in t['players']); top=bool(hit and hit[0]<=25)
        if top or k:
            for p in t['players']: pop.setdefault(p['pk'],set()).add('x')
for x in json.load(open(D+'ndc.json')):
    if x.get('Country')=='US' or x.get('STATE'): pop.setdefault(x['personkey'],set()).add('camp')
# club per player (most frequent US 16U/19U roster club)
# club / team = the player's MOST RECENT US 16U/19U roster entry. Newer seasons win; when a player is rostered on several teams in that
# season (e.g. MN Elite Silver 16U and MN Whitecaps Black 19U) the BEST MHR-ranked team wins (unranked teams lose ties).
SW={'2024-25':1,'2025-26':10,'2026-27':100}
best_entry={}   # pk -> (season weight, -rank, club, rank)
for s,teams in r.items():
    for t in teams:
        if t['country']!='US' or t['lvl'] not in lv: continue
        hit=match(norm(t['team']),rank.get((s,lv[t['lvl']]),{})); rk=hit[0] if hit else None
        key=(SW[s],-(rk if rk is not None else 999))
        for p in t['players']:
            cur=best_entry.get(p['pk'])
            if cur is None or key>cur[0]: best_entry[p['pk']]=(key,t['club'],rk)
clubof=C.defaultdict(C.Counter); teamrank={}
for pk,(key,club,rk) in best_entry.items(): clubof[pk][club]=1; teamrank[pk]=(key[0],rk)
# ---- USAH TPE simplified composite (direct columns, z within camp x position)
S=open(os.path.join(D,'..','hockeyfile','tpe_static.js')).read()
T,_=json.JSONDecoder().raw_decode(S[S.index('const TPE_STATIC =')+18:].lstrip()); H=T['header']; R=T['rows']; ix={h:i for i,h in enumerate(H)}
# faithful re-implementation of tpe.html's composite (default weights; z within camp x position; percentile within the camp pool)
def f(row,c):
    v=row[ix[c]] if c in ix else None
    try: return float(v)
    except: return None
def per20(row,c,scale=1):
    v=f(row,c); toi=f(row,'TOI_min')
    return None if v is None or not toi or toi<=0 else v*scale/toi*20
def mval(row,key):
    if key=='possTime':
        a,b=f(row,'Number of possessions'),f(row,'Time per possession'); return None if a is None or b is None else a*b
    if key=='numPoss': return per20(row,'Number of possessions')
    if key=='carryOut': return per20(row,'Carry out exits')
    if key=='carryIn': return per20(row,'Carry in entries')
    if key=='ozPoss': return per20(row,'Possession time  OZ',1440)
    if key=='oiShotsAg': return per20(row,'On ice shots against')
    return f(row,{'givePct':'Giveaways  %','ctrlOutPct':'Controlled exits  %','dzShots':'SOG_DangerZone_per20','scChances':'ScoringChances_per20','xg':'xG_per20','ctrlIn':'CtrlEntries_per20','oiXgAg':'OnIce_xGAgainst_per20','oiXgShare':'OnIce_xGRatio','passAcc':'Passing accuracy  %','passAccDZ':'Passing accuracy DZ  %'}[key])
LOWER={'givePct','oiShotsAg','oiXgAg'}
CATS={'F':[('Shot',30,['dzShots','scChances','xg']),('Poss',20,['possTime','numPoss','givePct']),('Entries',15,['carryIn','ctrlIn']),('Def',30,['oiShotsAg','oiXgShare']),('Pass',5,['passAcc'])],
      'D':[('Poss',40,['possTime','numPoss','givePct','carryOut','ctrlOutPct']),('Supp',25,['oiShotsAg','oiXgAg']),('Off',30,['ctrlIn','ozPoss','scChances']),('Pass',5,['passAcc','passAccDZ'])]}
# TPE exports can predate a name override: apply firstNameMap.json overrides to any key master does not know
OV={o['from']:o['to'] for o in json.load(open(D+'firstNameMap.json'))['overrides']}
def pkfix(k): return OV[k] if k not in M and OV.get(k) in M else k
pl=C.defaultdict(list)
for row in R:
    pk=pkfix(row[ix['ResolvedPersonKey']]); pos=(M.get(pk) or {}).get('Position') or row[ix['Position']]
    if pos in CATS: pl[(row[ix['ImportLabel']],pos)].append((pk,row))
BADROWS=[]
usah2=C.defaultdict(list)   # pk -> [(year, level, pctl)]
for (lab,pos),lst in pl.items():
    yr=int(re.search(r'20\d\d',lab).group()); lv_=re.search(r'NDC (\S+)',lab).group(1)
    keys=[k for _,_,ks in CATS[pos] for k in ks]; Z={}
    for k in keys:
        vs=[mval(rw,k) for _,rw in lst]; vv=[v for v in vs if v is not None]
        if len(vv)<3 or np.std(vv)==0: continue
        mu,sd=np.mean(vv),np.std(vv)
        Z[k]=[(None if v is None else (-1 if k in LOWER else 1)*(v-mu)/sd) for v in vs]
    comp=[]
    for i in range(len(lst)):
        num=den=0
        for _,w,ks in CATS[pos]:
            zs=[Z[k][i] for k in ks if k in Z and Z[k][i] is not None]
            if zs: num+=w*np.mean(zs); den+=w
        comp.append(num/den if den else None)
    ok=sorted(c for c in comp if c is not None)
    born=[int(v) for v in re.findall(r'20\d\d',lab.split('(',1)[1])]   # birth years the camp was for, e.g. (2009-2010)
    for (pk,_),c in zip(lst,comp):
        if c is None: continue
        by_=(M.get(pk) or {}).get('BirthYr')
        if isinstance(by_,int) and not min(born)<=by_<=max(born):
            BADROWS.append((pk,by_,lab)); continue   # wrong-player match: don't credit it
        below=sum(1 for v in ok if v<c); usah2[pk].append((yr,lv_,below/(len(ok)-1) if len(ok)>1 else .5,c))

# ---- camp record: ndc.json plus any camp the player has tracked TPE games from. ndc keeps both rows when someone did U16-17 and U18
# the same summer (master's one-slot-per-year does not).
CAMPS=C.defaultdict(set)
for z_ in json.load(open(D+'ndc.json')):
    if str(z_.get('YEAR')).isdigit() and z_.get('CAMP') in ('U15','U1617','U18'):
        CAMPS[z_['personkey']].add((int(z_['YEAR']),'WNT' if str(z_.get('WNT'))=='1' else z_['CAMP']))
NDC_YEARS={y for v in CAMPS.values() for y,_ in v}
TL={'U15':'U15','U1617':'U16-17','U18':'U18','WNT':'U18'}
for pk_,v_ in usah2.items():
    for y_,lv_,pc_,z_ in v_:
        l_={'U15':'U15','U16-17':'U1617','U18':'U18'}[lv_]
        if not any(y==y_ and TL[l]==lv_ for y,l in CAMPS.get(pk_,())): CAMPS[pk_].add((y_,l_))
CNAME={'U15':'U15 camp','U1617':'U16/17 camp','U18':'U18 camp','WNT':'WNT'}
CORD={'U15':1,'U1617':2,'U18':3,'WNT':4}
def quart(pc): return 'top quartile' if pc>=.75 else '2nd quartile' if pc>=.5 else '3rd quartile' if pc>=.25 else 'bottom quartile'
def camp_line(pk,by):
    att=CAMPS.get(pk,set()); items=[]; cnt=C.Counter(l for _,l in att)
    for yr,l in att:
        pcs=[pc for y_,lv_,pc,z_ in usah2.get(pk,[]) if y_==yr and lv_==TL[l]]
        items.append((yr,CORD[l],CNAME[l]+(' %d'%yr if cnt[l]>1 else '')+' (%s)'%(quart(max(pcs)) if pcs else 'no quartile')))
    held=lambda y: min(NDC_YEARS)<=y<=max(NDC_YEARS)
    # U16/17: eligible the summers at age 16 and 17; a U18/WNT invite that summer is not a miss
    el=[y for y in (by+16,by+17) if held(y)]; up={y for y,l in att if l!='U15'}
    if el and not up: items.append((max(el),2,'missed U16/17 camp'))
    else: items+=[(y,2,'missed %d U16/17 camp'%y) for y in el if y not in up]
    # U15: the summer at age 15
    if held(by+15) and not any(l=='U15' or y==by+15 for y,l in att): items.append((by+15,1,'missed U15 camp'))
    s=', '.join(t for _,_,t in sorted(items,key=lambda a:(-a[0],-a[1])))
    return s[:1].upper()+s[1:] if s else 'No camp eligible yet'

# ---- club-season TPE: the list's "TPE" column, and the age-16 season used by the TPE adjustment (TPE_ADJ).
# Skaters: the TopShelf Hub's key metrics, each as SD within season x level x position (15+ players), averaged, then ranked in that
# same group. Goalies: save %. Season shown = the latest with 10+ games, else the one with the most games (5+).
import pandas as pd
sys.path.insert(0,D+'tools'); import d1_metrics as dm
def club_tpe():
    hm=json.load(open(D+'hub/hub_meta.json')); hp=json.load(open(D+'hub/hub_players.json')); ps=json.load(open(D+'hub/hub_player_seasons.json'))
    P=pd.DataFrame(hp['rows'],columns=hp['header']); T_=pd.DataFrame(ps['rows'],columns=ps['header'])
    T_=T_[T_.gp>=5].copy()
    def level(t):
        mm=re.search(r'U\s?(\d\d)|(\d\d)\s?U',str(t))
        if not mm: return 'Other'
        n=int(mm.group(1) or mm.group(2)); return '14U' if n in (14,15) else '16U' if n in (16,17,18) else '19U' if n in (19,22) else 'Other'
    T_['lvl']=T_.ti.map(lambda i:level(hm['teams'][i]))
    T_['pk']=[pkfix(k) for k in T_.pi.map(P.pk)]
    T_['tpos']=[(M.get(k) or {}).get('Position') if (M.get(k) or {}).get('Position') in ('F','D','G') else h_ for k,h_ in zip(T_.pk,T_.pos)]
    cell=T_.si.astype(str)+'|'+T_.lvl+'|'+T_.tpos.astype(str)
    comp=pd.Series(np.nan,index=T_.index)
    for pos,cat in (('F',dm.CAT_F),('D',dm.CAT_D),('G',None)):
        sel=T_.tpos==pos
        mets=[(l,d) for l,c_,d,ours in cat if ours] if cat else [('Save %',1)]
        A=(dm.metrics if cat else dm.goalie_metrics)(T_[sel]); Z=pd.DataFrame(index=A.index)
        for l,d in mets:
            g=A[l].groupby(cell[sel]); mu=g.transform('mean'); sd=g.transform('std'); n=g.transform('count')
            Z[l]=np.where(n>=15,d*(A[l]-mu)/sd.replace(0,np.nan),np.nan)
        comp[sel]=Z.mean(axis=1).where(Z.notna().sum(axis=1)>=(len(mets)+1)//2)
    g=comp.groupby(cell); n=g.transform('count')
    T_['pctl']=np.where(n>=15,(g.rank(method='min')-1)/(n-1),np.nan)
    q_=lambda v:1 if v>=.75 else 2 if v>=.5 else 3 if v>=.25 else 4
    first_recent=int(hm['seasons'][-1][:4])-1      # last season and this one; anything older is not shown or counted today
    T_=T_[T_.lvl!='14U']                           # 14U games are never shown or counted (percentiles above are already computed)
    recent=T_.si.map(lambda i:int(hm['seasons'][int(i)][:4])>=first_recent)
    by_season={}                 # pk -> {season start year: (quartile, level, season, games)}; the season with most games
    for x in T_[T_.pctl.notna()].sort_values('gp').itertuples():
        sn=hm['seasons'][int(x.si)]; by_season.setdefault(x.pk,{})[int(sn[:4])]=(q_(x.pctl),x.lvl,sn,int(x.gp))
    got={}
    for pk,l in T_[T_.pctl.notna()&recent].groupby('pk'):
        rec=l[l.gp>=10]
        if len(rec): x=rec.sort_values(['si','gp'],ascending=False).iloc[0]
        else: x=l.sort_values(['gp','si'],ascending=False).iloc[0]
        q=1 if x.pctl>=.75 else 2 if x.pctl>=.5 else 3 if x.pctl>=.25 else 4
        got[pk]=[q,x.lvl,hm['seasons'][int(x.si)],int(x.gp)]
    return got,hm.get('built','')[:10],by_season,first_recent
CTPE,tpe_built,TPE_SEASONS,TPE_FROM=club_tpe()

# ================= WEIGHTS =================
# Starting probability from camp evidence. Quartile key: 1 top ... 4 bottom, 0 = attended but no quartile (goalies, no tracked data),
# None = did not attend. Comments give the observed D1 share among comparable past players.
U15_ONLY = {1:.77, 2:.50, 3:.40, 4:.18, 0:.45, None:.12}      # age 15. seen (born 08-09, 09s still committing): 75 / 46 / 37 / 17 / none 12
MADE_16  = {1:.85, 2:.75, 3:.62, 4:.45, 0:.60}                # age 16, made U16-17. seen (07-09): 85 / 75 / 66 / 44
MISS_16  = {1:.44, 2:.28, 3:.24, 4:.07, 0:.25, None:.07}      # age 16, missed U16-17, by U15. seen (07-09): 44 / 28 / 24 / 7 / no U15 10
MADE_16_U15 = {1:.35, 2:0, 3:-.15, 4:-.30, 0:0, None:-.30}    # log-odds add: U15 is the second signal once U16-17 is known
MADE_17  = {1:.80, 2:.72, 3:.55, 4:.38, 0:.50}                # age 17+, best U16-17. seen (06-08): 76 / 74 / 54 / 40
MISS_17  = {1:.28, 2:.20, 3:.14, 4:.07, 0:.20, None:.08}      # age 17+, never made U16-17, by U15
MADE_17_U15 = {1:.20, 2:0, 3:0, 4:-.20, 0:0, None:-.15}
TWICE_17, ONCE_17 = .40, -.10     # two U16-17 summers vs one of two (seen: repeat players 74% vs 54% single)
TOPCAMP = .97                     # any U18 / WNT selection (seen 99%)
# Club adjustment, log-odds added: (on a major pipeline club or MHR top-10 team, on neither). It depends on what camps already say.
# Fitted to past players (club judged without their own birth year): top-half U16-17, 76% vs 75% D1, so club is ignored; lower half,
# 62% vs 33% at 17+ (65% vs 49% at 16); missed U16-17, 39% vs 14% at 17+ (31% vs 11% at 16).
CLUB = {'top':(0,0), 'lower':(.60,-.40), 'missed':(1.00,-.15),
        'young':(.75,-.75),     # not yet U16-17 eligible. Born 2008-09, strong against other clubs, share going D1 by U15 result:
                                # top half 75 v 47%, lower half 54 v 14%, no U15 25 v 5%
        'noq':(.20,-.15)}       # U16-17 with no quartile: the small nudge
CLUB_CAP = .549                 # a club on its own never lifts a rating to "Likely" ...
YOUNG_CAP = .60                 # ... except a 2nd or 3rd quartile U15 on a strong club: born 2008-09, 61% (28 of 46) and
                                # 59% (22 of 37) went D1
# TPE adjustment, log-odds added by quartile (same season, level and position). Only for skaters who missed U16-17 and are not on a
# major pipeline or top-10 club, using the season that ended before that summer camp (starting in birth year + 15). Born 2008-09:
# D1 share 33 / 12 / 8 / 2% from top to bottom quartile (6 of 18, 3 of 25, 3 of 36, 1 of 43). Top-half and strong-club players showed
# no dependable effect. Together with the club term it never lifts a rating to "Likely".
TPE_ADJ = {1:1.00, 2:0.0, 3:-.40, 4:-.80}
# range at 15 and 16: middle 80% of the ratings that past players in the same camp group carried one year later
NEXT = {15:(2008,2009), 16:(2007,2008,2009)}   # birth years with quartile data and a following summer
MIN_GROUP = 20                    # smaller groups are pooled across quartiles
HALF = {15:1.05, 16:.60, 17:.45}  # range half-width in log-odds: used at 17+, and if a group has no past players
MAJOR_SHARE, MAJOR_SHARE_N, MAJOR_COMMITS = .50, 8, 20
# an estimate of 35-55% is worded by the player's situation, not split by odds
SCALE=['Near-certain','Very likely','Likely','In the mix','Wide open','Still in play','Possible','Unlikely','Long shot']
SEASON=max(NDC_YEARS)

def slots(p,by):
    # camp slot i is the summer of (Grad-4+i); only used to train the tier model
    g=p.get('Grad') if isinstance(p.get('Grad'),int) else by+19
    return [(g-4+i-by,p.get(k)) for i,k in enumerate(['Fresh','Soph','Jr','Sr'])]
RANK={'U15':1,'U1617':2,'U18':3,'WNT':4,'WNT-C':4}
def labs_to(x,age): return [l for (a,l) in x['labs'] if a<=age]
def best(l): return max([RANK.get(x,0) for x in l]+[0])
def clubname(pk): return clubof[pk].most_common(1)[0][0] if clubof.get(pk) else None

# past, resolved players (training for the tier model; comparison groups for the check)
rows=[]
for pk in pop:
    p=M.get(pk)
    if not p or p.get('Country')!='US' or p.get('BirthYr') not in (2006,2007,2008,2009): continue
    col=p.get('College'); out='D1' if col in d1 else ('other' if col else 'none')
    rows.append(dict(pk=pk,by=p['BirthYr'],pos=p.get('Position'),y=int(out=='D1'),tier=int(d1[col]['tier']) if col in d1 else None,
        grad=p.get('Grad'),labs=slots(p,p['BirthYr']),club=clubname(pk)))
def resolved(x): return x['by']<2008 or (x['by']==2008 and (x['grad'] if isinstance(x['grad'],int) else 2026)<=2026)
train=[x for x in rows if resolved(x)]

# major D1 pipeline clubs: high share of tracked past players went D1, or many D1 commits in the commits list (classes 2025-26..2028-29)
CLUBN={}
for x in train:
    if x['club']: a_=CLUBN.setdefault(x['club'],[0,0]); a_[0]+=x['y']; a_[1]+=1
COMMITS_N=C.Counter(x.get('Club(clean)') or x.get('School(clean)') for x in json.load(open(D+'commits.json'))
                    if x.get('College') in d1 and x.get('EST. ARRIVAL') in ('2025-26','2026-27','2027-28','2028-29'))
MAJOR={k for k,v in CLUBN.items() if v[1]>=MAJOR_SHARE_N and v[0]/v[1]>=MAJOR_SHARE} | {k for k,v in COMMITS_N.items() if k and v>=MAJOR_COMMITS}

def quartile(pk,lv,upto):
    v=[pc for y,l,pc,z in usah2.get(pk,[]) if l==lv and y<=upto]
    if not v: return 0
    pc=max(v); return 1 if pc>=.75 else 2 if pc>=.5 else 3 if pc>=.25 else 4
def evidence(pk,by,season):
    """camp evidence as of the summer of `season`"""
    age=min(17,max(15,season-by)); att={(y,l) for y,l in CAMPS.get(pk,()) if y<=season}
    top=any(l in('U18','WNT') for y,l in att)
    y17={y for y,l in att if l=='U1617'}
    q17=quartile(pk,'U16-17',season) if y17 else None
    q15=quartile(pk,'U15',season) if any(l=='U15' for y,l in att) else None
    return dict(age=age,top=top,n17=len(y17),q17=q17,q15=q15)
def logit(p): return math.log(p/(1-p))
def inv(v): return 1/(1+math.exp(-v))
def camp_base(e):
    """-> (log-odds from camps alone, comparison-group key)"""
    a,q17,q15=e['age'],e['q17'],e['q15']
    if e['top']: return logit(TOPCAMP),('top',)
    if q17 is None and a==15: return logit(U15_ONLY[q15]),(15,q15)
    if q17 is None:
        t=MISS_16 if a==16 else MISS_17; return logit(t[q15]),(a,'miss',q15)
    if a<=16: return logit(MADE_16[q17])+MADE_16_U15[q15],(16,'made',q17)
    v=logit(MADE_17[q17])+MADE_17_U15[q15]
    v+=TWICE_17 if e['n17']>=2 else ONCE_17
    return v,(17,'made',q17)

def exposure(pk):
    club=clubname(pk); rk=teamrank.get(pk,(0,None))[1]
    return club,rk,(club in MAJOR),(rk is not None and rk<=10)
def score(pk,by,season,current=False):     # current: today's rating, so old TPE seasons do not count
    e=evidence(pk,by,season); base,key=camp_base(e)
    club,rk,major,top10=exposure(pk)
    q=e['q17']
    kind='top' if q in (1,2) else 'lower' if q in (3,4) else 'noq' if q==0 else 'missed' if e['age']>=16 else 'young'
    want=0 if (e['top'] or not club) else CLUB[kind][0 if (major or top10) else 1]   # no club on file: neither credit nor mark-down
    t16=None
    if kind=='missed' and not e['top'] and club and not (major or top10) and (M.get(pk) or {}).get('Position')!='G' and season>=by+16:
        if not current or by+15>=TPE_FROM: t16=TPE_SEASONS.get(pk,{}).get(by+15)
    adj=TPE_ADJ[t16[0]] if t16 else 0
    p0=inv(base); p=inv(base+want+adj); capped=False
    young_likely=kind=='young' and e['q15'] in (2,3) and bool(club) and (major or top10)
    cap=YOUNG_CAP if young_likely else CLUB_CAP
    if not e['top'] and p>max(p0,cap): p=max(p0,cap); capped=not young_likely
    ex=(logit(inv(base+want)) if adj else logit(p))-base if want else 0      # club adjustment actually applied
    tp=logit(p)-base-ex if adj else 0                                       # TPE adjustment actually applied
    v=logit(p); half=HALF[e['age']]
    if e['top']: lo,hi=.94,.99
    else:
        nr=next_range(key,None if (kind=='top' or not club) else bool(major or top10))   # ranges differ by kind of club
        lo,hi=(min(nr[0],p),max(nr[1],p)) if nr else (inv(v-half),inv(v+half))
    return dict(e=e,nr=None if e['top'] else nr,key=key,base=base,ex=ex,tp=tp,t16=t16,p=p,kind=kind,capped=capped,lo=lo,hi=hi,club=club,rk=rk,major=major,top10=top10)
LATER={}                          # camp group -> ratings one year later (filled once past players are loaded)
LATER_S={True:{},False:{}}        # the same, for players on strong clubs and on other clubs
def next_range(key,strong=None):
    """-> (low, high, whether it is specific to the kind of club) or None"""
    for pool,own in ([(LATER_S[strong],True)] if strong is not None else [])+[(LATER,False)]:
        v=pool.get(key,[])
        if len(v)<MIN_GROUP and key!=('top',):
            v=[x for k,l in pool.items() if k[:-1]==key[:-1] and k[-1] is not None for x in l]
            if key[-1] is None: v=pool.get(key,[])
        if len(v)>=MIN_GROUP:
            v=sorted(v); at=lambda f:v[min(len(v)-1,int(f*len(v)))]
            return at(.1),at(.9),own
    return None
def fill_later():
    got=C.defaultdict(list); by_club={True:C.defaultdict(list),False:C.defaultdict(list)}
    for a,yrs in NEXT.items():
        for x in rows:
            if x['by'] not in yrs or x['pos']=='G' or x['by']+a+1>SEASON: continue
            e=evidence(x['pk'],x['by'],x['by']+a)
            if e['top']: continue
            s_=score(x['pk'],x['by'],x['by']+a+1); key=camp_base(e)[1]
            got[key].append(s_['p'])
            if s_['club']: by_club[bool(s_['major'] or s_['top10'])][key].append(s_['p'])
    LATER.update(got)             # filled in one go so the later ratings never depend on LATER itself
    for k,v in by_club.items(): LATER_S[k].update(v)
def near5(x): return math.floor(x*20+.5)/20
def middle(e):
    return 'In the mix' if e['q17'] is not None else 'Wide open' if e['age']==15 else 'Still in play'
def scale(p,top,mid,u15only=False,open_hi=None):
    # open_hi = top of the range for a low-information (age 15) player: under 35% but still able to reach 50%+ reads "Possible"
    if top: return 'Near-certain'
    if open_hi is not None and p<.35 and near5(open_hi)>=.5: return 'Possible'
    if u15only: p=min(p,.7499)    # no U16/17 result yet: never above Likely
    return 'Very likely' if p>=.75 else 'Likely' if p>=.55 else mid if p>=.35 else 'Unlikely' if p>=.15 else 'Long shot'
def label(s_):
    e=s_['e']; return scale(s_['p'],e['top'],middle(e),e['q17'] is None,s_['hi'] if e['age']==15 else None)

# ---- check against past classes, scored as they stood at each age (weights were set using these same players, so this is a
# consistency check, not an independent test; 2009s are still partly uncommitted, which understates their D1 share)
fill_later()
PAST={15:(2008,2009),16:(2007,2008,2009),17:(2006,2007,2008)}
bt={a:{s_:[0,0] for s_ in SCALE} for a in PAST}; COMP=C.defaultdict(lambda:[0,0])
for a,yrs in PAST.items():
    for x in rows:
        if x['by'] not in yrs or x['pos']=='G' or (a==17 and not resolved(x)): continue
        s_=score(x['pk'],x['by'],x['by']+a); lab=label(s_)
        bt[a][lab][0]+=1; bt[a][lab][1]+=x['y']
        COMP[(a,)+s_['key']][0]+=1; COMP[(a,)+s_['key']][1]+=x['y']

QN={1:'top quartile',2:'2nd quartile',3:'3rd quartile',4:'bottom quartile',0:'no quartile'}
def factors(pk,by,s_):
    e=s_['e']; out=[]; line=camp_line(pk,by)
    p0=inv(s_['base']); sg='+' if p0>=.5 else '-' if p0<.35 else '0'
    st=3 if (p0>=.7 or p0<=.15) else 2 if (p0>=.55 or p0<=.25) else 1
    if e['top']: text='Selected to a U18/WNT camp. '+line+'. Players with this almost always play D1.'
    else: text=line+(' (not yet eligible for U16/17)' if e['age']==15 else '')
    out.append(['Camp selection',sg,st,text,line,'Thin' if e['age']==15 else 'Solid'])
    club,rk=s_['club'],s_['rk']
    if not e['top']:
        why=[]
        if s_['major']: why.append(club+' is a major D1 pipeline club (all such clubs count the same)')
        if s_['top10']: why.append('team ranked #%d in MHR (top 10)'%rk)
        if why: t='; '.join(why); t=t[:1].upper()+t[1:]
        else: t=(club+': neither a major pipeline club nor a top-10 MHR team') if club else 'No club on file: not counted either way'
        ex=s_['ex']; strength=0 if abs(ex)<.05 else 1 if abs(ex)<.3 else 2 if abs(ex)<.8 else 3
        if not club: pass
        elif s_['kind']=='top': t+='. Not counted: with a top-half U16/17 result, club has made no difference'
        elif s_['capped'] and not s_['t16']: t+=('. No lift added: the rating is already Likely without it' if s_['p']>CLUB_CAP+1e-9 else '. Club alone does not lift a rating to Likely')
        elif s_['kind'] in ('lower','missed','young') and why: t+='. Players with this camp record on such clubs have gone D1 more often'
        elif s_['kind']=='young': t+='. Before any U16/17 result, players on other clubs have gone D1 less often'
        short=(club+' (major pipeline)') if s_['major'] else ('MHR #%d team'%rk if s_['top10'] else '')
        out.append(['Exposure','0' if not strength else '+' if ex>0 else '-',strength,t,short,'Moderate'])
    if s_['t16']:
        q,lvl,sn,gp=s_['t16']; v=s_['tp']; strength=0 if abs(v)<.05 else 1 if abs(v)<.3 else 2 if abs(v)<.8 else 3
        t='%s season (%d games, %s): %s against same-level players at her position'%(sn,gp,lvl,QN[q])
        t+='. No change for this quartile' if q==2 else '. Counted because she missed U16/17 and is not on a strong club'
        if s_['capped'] and q==1: t+='. It does not lift a rating to Likely'
        out.append(['Game data (TPE)','0' if not strength else '+' if v>0 else '-',strength,t,'%s TPE (%s)'%(QN[q],sn) if v>=.05 else '','Thin'])
    return out
def drivers(pk,by,fa):
    # camps always lead; then whatever else pushes the player up
    return [camp_line(pk,by)]+[f[4] for f in fa[1:] if f[1]=='+' and f[4]]
NOTE={15:'Born %d: only U15 markers exist so far (not yet U16/17 eligible), so the range is wide.',
      16:'Born %d: first U16/17 summer is in. A second summer can still move this.',
      17:'Born %d: camp record is largely complete.'}

CLUB_A=20.0; INTERACT=True
def clubrate(train,club,exclude_pk=None,a=None):
    a=CLUB_A if a is None else a
    g=sum(x['y'] for x in train)/len(train); n=k=0
    for x in train:
        if x['club']==club and x['pk']!=exclude_pk: n+=1; k+=x['y']
    return (k+a*g)/(n+a), n
def design(x,age,sets,train,loo):
    labs=labs_to(x,age); b=best(labs); n16=sum(1 for l in labs if l=='U1617'); names=[]; f=[]
    f+=[b==1,b==2,b>=3,n16>=1,x['pos']=='D']; names+=['camp:U15','camp:U1617','camp:U18/WNT','n16','pos:D']
    cr=None
    if 'club' in sets:
        g=sum(t['y'] for t in train)/len(train)
        cr,n=clubrate(train,x['club'],x['pk'] if loo else None) if x['club'] else (g,0)
        lc=math.log(cr/(1-cr)); f.append(lc); names.append('club')
        if INTERACT: f.append(lc*float(b>0)); names.append('club*camp')
    if 'mhr' in sets:
        rk=teamrank.get(x['pk'],(0,None))[1]
        f+=[float(rk is not None and rk<=10), float(rk is not None and 10<rk<=25)]; names+=['mhr10','mhr25']
    if 'hub' in sets:
        raise ValueError('hub feature removed')
    if 'usah' in sets:
        cm=[(l,pc) for (yr,l,pc,z) in usah2.get(x['pk'],[]) if yr-x['by']<=age]
        p17=[pc for l,pc in cm if l=='U16-17']; p15=[pc for l,pc in cm if l=='U15']
        pc17=max(p17) if p17 else None; pc15=max(p15) if p15 else None
        f+=[(pc17-0.5) if p17 else 0.0, float(bool(p17) and pc17>=0.75), (pc15-0.5) if p15 else 0.0, 0.0 if cm else 1.0]; names+=['pc1617','q4','pc15','usah?']
    return f,names,cr
SETS=['club','mhr','usah']
def fit(age):
    Xl=[];ys=[]
    for x in rows:
        f,names,_=design(x,age,SETS,rows,True); Xl.append(f); ys.append(x['y'])
    X=np.array(Xl,float); mu=X.mean(0); sd=X.std(0)+1e-9
    clf=LogisticRegression(C=0.5,max_iter=500).fit(np.clip((X-mu)/sd,-2.5,2.5),ys)
    return dict(clf=clf,mu=mu,sd=sd,names=names)
def tier_model():
    d=[x for x in train if x['tier']]; Xl=[design(x,17,['club','usah'],train,True)[0] for x in d]
    X=np.array(Xl,float); mu=X.mean(0); sd=X.std(0)+1e-9
    clf=LogisticRegression(C=0.1,max_iter=1000).fit(np.clip((X-mu)/sd,-2.5,2.5),[x['tier'] for x in d]); return clf,mu,sd
import datetime

tclf,tmu,tsd=tier_model(); SEEN={x['pk'] for x in train}
CSORT={}; out=[]; HALF17=set(); U15TOP=set()   # top-half U16/17 players; players with only a top-quartile U15
# NEWHA: the chance a D1 player lands at a NEWHA school falls steadily as the rating rises (about 58% of past D1 players rated
# under 15, 18% at 55-75, under 5% at 90+). Fitted on D1 skaters from resolved birth years, each scored as they stood at each age
# (2009s are left out: still committing, and NEWHA schools tend to commit late). All NEWHA schools are tier 4.
NEWHA={k for k,v in d1.items() if v.get('conference')=='NEWHA'}
NEWHA_YEARS={15:(2008,),16:(2007,2008),17:(2006,2007,2008)}
nx_,ny_=[],[]
for a_,yrs_ in NEWHA_YEARS.items():
    for x_ in rows:
        if x_['by'] in yrs_ and x_['y'] and x_['pos']!='G':
            nx_.append([logit(score(x_['pk'],x_['by'],x_['by']+a_)['p'])]); ny_.append(int(M[x_['pk']]['College'] in NEWHA))
nclf_=LogisticRegression(C=1e6,max_iter=1000).fit(nx_,ny_); NW_A,NW_B=float(nclf_.intercept_[0]),float(nclf_.coef_[0][0])
assert NW_B<0   # if this ever flips, the excluded view would need rethinking
def newha_share(p): return inv(NW_A+NW_B*logit(min(max(p,1e-4),1-1e-4)))
def outside(p): return p*(1-newha_share(p))
def label_x(s_):
    e=s_['e']; return scale(outside(s_['p']),e['top'],middle(e),e['q17'] is None,outside(s_['hi']) if e['age']==15 else None)
btx={a:{s_:[0,0] for s_ in SCALE} for a in PAST}   # same check as bt, for the excluding-NEWHA words (success = D1 outside NEWHA)
for a,yrs in PAST.items():
    for x in rows:
        if x['by'] not in yrs or x['pos']=='G' or (a==17 and not resolved(x)): continue
        lab=label_x(score(x['pk'],x['by'],x['by']+a))
        btx[a][lab][0]+=1; btx[a][lab][1]+=int(x['y'] and M[x['pk']]['College'] not in NEWHA)
XROW={}
for pk in sorted(pop):
    p=M.get(pk)
    if not p or p.get('Country')!='US' or not isinstance(p.get('BirthYr'),int) or not (2007<=p['BirthYr']<=2011): continue
    by=p['BirthYr']; col=p.get('College'); cm='D1' if col in d1 else ('other' if col else '')
    s_=score(pk,by,SEASON,current=True); e=s_['e']; age=e['age']; fa=factors(pk,by,s_)
    x=dict(pk=pk,by=by,pos=p.get('Position'),labs=slots(p,by),club=s_['club'])
    tf,_,_=design(x,17,['club','usah'],train,pk in SEEN)
    tp=tclf.predict_proba(np.clip((np.array(tf,float)-tmu)/tsd,-2.5,2.5).reshape(1,-1))[0]
    n,k=COMP.get((age,)+s_['key'],[0,0])
    nudge=s_['ex']+s_['tp']
    QV={1:4,2:3,3:2,4:1}   # camp column sort order: highest camp level reached, then quartile
    CSORT[pk]=300 if e['top'] else 200+QV.get(e['q17'],0) if e['q17'] is not None else 100+QV.get(e['q15'],0) if e['q15'] is not None else 0
    if not e['top'] and e['q17'] in (1,2): HALF17.add(pk)
    if not e['top'] and e['q17'] is None and e['q15']==1 and age==15: U15TOP.add(pk)
    bwhy='Camps set the starting point.'+((' Past players in the same main camp group: %d of %d went D1.'%(k,n)) if n>=8 else '')
    if not e['top']:
        if s_['kind']=='top': bwhy+=' Club and game data are not counted at this camp level.'
        else: bwhy+=' %s then move%s it %s.'%('Club and game data' if s_['t16'] else 'Club','' if s_['t16'] else 's',
            'up' if nudge>=.5 else 'down' if nudge<=-.3 else 'up a little' if nudge>.05 else 'down a little' if nudge<-.05 else 'very little')
    if not e['top'] and age in NEXT and s_['nr']: bwhy+=' The range is where the middle 80%% of similar past players%s were rated one year later.'%(' (same camp group and kind of club)' if s_['nr'][2] else '')
    if not e['top'] and e['q17'] is None and s_['p']>=.75: bwhy+=' Held at \u201cLikely\u201d until there is a U16/17 result.'
    out.append([pk,p['Name'],by,x['pos'],age,round(s_['p'],3),cm,col or '',(d1[col]['tier'] if col in d1 else ''),[round(float(v),3) for v in tp],drivers(pk,by,fa),s_['club'] or '',
                (p['Grad'] if isinstance(p.get('Grad'),int) else by+18),label(s_),near5(s_['lo']),near5(s_['hi']),
                {15:'Low',16:'Medium',17:'High'}[age],NOTE[age]%by,fa,bwhy])
    XROW[pk]=[round(outside(s_['p']),3),near5(outside(s_['lo'])),near5(outside(s_['hi'])),label_x(s_),round(newha_share(s_['p']),3)]
# list order only (rating, label and range are untouched): a top-half U16/17 result sorts above everyone who has just a
# top-quartile U15. Past D1 share: about 82% against 75%. Applied within each class, so classes with no such U15 players are unaffected.
ceil=C.defaultdict(float)
for r in out:
    if r[0] in U15TOP: ceil[r[12]]=max(ceil[r[12]],r[5])
for r in out: r.append(round(ceil[r[12]]+r[5]/1000,6) if r[0] in HALF17 and r[5]<=ceil.get(r[12],0) else r[5])
for r in out:
    _,rk_,major_,_=exposure(r[0]); r+= [CSORT[r[0]],[rk_,int(major_)],CTPE.get(r[0]),XROW[r[0]]]
# projected positions for each recruiting class: D1 players due to graduate as seniors the spring before it arrives, minus the
# players assumed to stay for a 5th year (FIFTH is only the default; the page has a slider and does the subtraction and the split).
# Counted from the latest rosters (this year's Sr/Jr/So/Fr become the next four classes' graduating seniors); redshirts count with their class year.
FIFTH=40
rosters_=json.load(open(D+'colrosters.json')); season=max(rosters_); first=int(season[:4])+1
def d1list_(s,skip=()): return [p for school,l in rosters_[s].items() if school in d1 and school not in skip for p in l]
def pos_(p): c=str(p.get('pos') or '')[:1].upper(); return c if c in ('F','D','G') else ''
positions={}
for i,yr_ in enumerate(['Sr','Jr','So','Fr']):
    c_=C.Counter(pos_(p) for p in d1list_(season) if str(p.get('y') or '').replace('R-','')==yr_)
    positions[str(first+i)]=dict(seniors=sum(c_.values()),now=yr_,season=season,byPos={k:c_[k] for k in ('F','D','G')})
    c_=C.Counter(pos_(p) for p in d1list_(season,NEWHA) if str(p.get('y') or '').replace('R-','')==yr_)
    positions[str(first+i)]['x']=dict(seniors=sum(c_.values()),byPos={k:c_[k] for k in ('F','D','G')})
# US positions: the share of past D1 commits who were American, by position, applied (on the page) to each class's projected positions.
# "Past" = commit classes that have already arrived (arrival season no later than the latest rosters); later classes are still committing.
past_=[x for x in json.load(open(D+'commits.json')) if x.get('College') in d1 and re.match(r'\d{4}-\d\d$',str(x.get('EST. ARRIVAL') or '')) and x['EST. ARRIVAL']<=season]
arr_=sorted({int(x['EST. ARRIVAL'][:4]) for x in past_})
def shares_(l):
    tot_=C.Counter(pos_({'pos':x.get('POS')}) for x in l); am_=C.Counter(pos_({'pos':x.get('POS')}) for x in l if x.get('Country')=='USA')
    return {k:dict(us=am_[k],commits=tot_[k]) for k in ('F','D','G')}
usShare=dict(first=arr_[0],last=arr_[-1],byPos=shares_(past_),x=shares_([x for x in past_ if x.get('College') not in NEWHA]))
# spots already taken: D1 commits listed so far for each class, by position (all and American). "later" (junior and senior
# classes only) = the average number of commits that classes already on campus added after this same date at the same stage.
def day_(x):
    try: return datetime.datetime.strptime(str(x.get('Date Added_clean')),'%m/%d/%Y').date()
    except ValueError: return None
def arrive_(y): return f'{y}-{(y+1)%100:02d}'
D1C_=[x for x in json.load(open(D+'commits.json')) if x.get('College') in d1]
today_=datetime.date.today()
def taken_(yr_,commits_):
    """-> committed spots for a class, plus (junior and senior classes) the average later commits of classes now on campus"""
    cl_=[x for x in commits_ if x.get('EST. ARRIVAL')==arrive_(int(yr_))]
    got_=dict(committed={k:dict(n=sum(pos_({'pos':x.get('POS')})==k for x in cl_),
                                us=sum(pos_({'pos':x.get('POS')})==k and x.get('Country')=='USA' for x in cl_)) for k in ('F','D','G','')})
    if int(yr_)-int(season[:4]) not in (1,2): return got_
    after_={}
    for a_ in arr_:
        shift_=a_-int(yr_)
        cut_=today_.replace(year=today_.year+shift_,day=min(today_.day,28) if today_.month==2 else today_.day)
        l_=[x for x in commits_ if x.get('EST. ARRIVAL')==arrive_(a_) and day_(x)]
        if any(day_(x)<=cut_ for x in l_):       # only classes already being tracked at that date
            after_[a_]=C.Counter(pos_({'pos':x.get('POS')}) for x in l_ if day_(x)>cut_)
    if after_:
        got_['later']=dict(classes=sorted(after_),all=sum(sum(c.values()) for c in after_.values())/len(after_),
                           **{k:sum(c[k] for c in after_.values())/len(after_) for k in ('F','D','G')})
    return got_
for yr_,v_ in positions.items():
    v_.update(taken_(yr_,D1C_))
    v_['x'].update(taken_(yr_,[x for x in D1C_ if x.get('College') not in NEWHA]))
meta=dict(built=datetime.date.today().isoformat(),model='v2 scorecard',
          note='Rating scale + range for US players in the recruited pool; camp-led scorecard; club and TPE game data adjust it where camps say less.',
          fields=['pk','name','by','pos','asofAge','centre','committedTo','college','tier','tierProbs(1-4|D1)','drivers','club','gradYr','scale','lo','hi','info','infoNote','factors[group,sign,strength,text,short,certainty]','bandWhy','sortKey','campSort','team[mhrRank,majorPipeline]','clubTpe[quartile,level,season,gp]','exNewha[centre,lo,hi,scale,newhaShare]'],
          newha=dict(schools=sorted(NEWHA),a=round(NW_A,4),b=round(NW_B,4),n=len(ny_)),backtestX={str(a):v for a,v in btx.items()},
          n=len(out),positions=positions,usShare=usShare,fifth=FIFTH,tpeBuilt=tpe_built,train=len(train),majorClubs=sorted(MAJOR),scale=SCALE,backtest={str(a):v for a,v in bt.items()})
json.dump(dict(meta=meta,rows=out),open(os.path.join(D,'..','hockeyfile','d1prob.json'),'w'),separators=(',',':'))
print('CHECK against past players (n, share who went D1) by age and rating')
for a in bt: print(' age',a,{s_:(v[0],round(v[1]/v[0],2) if v[0] else None) for s_,v in bt[a].items()})
print('CHECK excluding NEWHA (n, share who went D1 outside NEWHA)')
for a in btx: print(' age',a,{s_:(v[0],round(v[1]/v[0],2) if v[0] else None) for s_,v in btx[a].items()})
print('NEWHA schools:',', '.join(sorted(NEWHA)),'| curve',round(NW_A,3),round(NW_B,3),'on',len(ny_))
print('camp rows skipped (birth year does not fit the camp):',BADROWS)
print('major pipeline clubs:',', '.join(sorted(MAJOR)))
print('wrote d1prob.json',len(out),'players')
