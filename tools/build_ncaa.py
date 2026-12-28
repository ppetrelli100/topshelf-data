#!/usr/bin/env python3
"""NCAA D1 games -> ncaa/ (kept apart from hub/: nothing here feeds the club / NEPSAC builds).
  in : ncaa/captures/hudl_*.json (Hudl, all columns), ncaa/captures/tpe_game_*.json (TPE standard capture), colrosters.json, d1.json, firstNameMap.json
  out: ncaa/games.json   {games, skaters:{header,rows}, goalies:{header,rows}}   positions and names from the college roster
       ncaa/deep/        TPE deep captures (tpe_deep_ingest.py run from inside ncaa/, folder renamed)
       ncaa/unmatched.csv  players not found on their school's 2026-27 roster
Usage: python3 tools/build_ncaa.py"""
import os, sys, json, glob, re, csv, subprocess, tempfile, unicodedata, difflib
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
sys.path.insert(0, os.path.join(R, 'tools'))
import tpe_capture_to_rows as T
J = lambda p: json.load(open(os.path.join(R, p), encoding='utf-8'))
ROST = J('colrosters.json')['2026-27']
ALIAS = {'Minnesota Duluth': 'Minnesota -Duluth', 'UConn': 'UCONN', 'University of Maine': 'Maine', 'Union College': 'Union',
         'Rensselaer Engineers': 'RPI', 'Stonehill College': 'Stonehill', "St. Michael's": "Saint Michael's"}
school = lambda t: ALIAS.get(t, t)
fold = lambda s: re.sub(r'[^a-z]', '', unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower())
caps = {}
for f in sorted(glob.glob(os.path.join(R, 'ncaa', 'captures', 'hudl_*.json'))):
    for g in json.load(open(f, encoding='utf-8')): caps[g['match']] = g

def norm(s):
    return fold(re.sub(r"\bsaint\b", "st", s.lower().replace("\u2019", "'").replace("'s", "").replace("university of ", "")))

def team_schools(tables, m):
    """skater-table labels -> school per table: match what we can, the other table is then the other team"""
    pair = (m['home'], m['away'])
    got = []
    for t in tables:
        hit = [(len(norm(x)), s) for s in pair for x in (s, school(s)) if norm(t['team']).startswith(norm(x))]
        got.append(max(hit)[1] if hit else None)
    for i, v in enumerate(got):
        if v is None and got[1 - i]: got[i] = pair[1] if got[1 - i] == pair[0] else pair[0]
    if None in got or got[0] == got[1]: raise SystemExit('team labels not resolved: %r %r' % ([t['team'] for t in tables], m))
    return {t['team']: school(s) for t, s in zip(tables, got)}

names = sorted({r[0].split(' ', 1)[1] if r[0].split(' ')[0].isdigit() else r[0] for g in caps.values() for k in ('skaters', 'goalies') for t in g[k] for r in t['rows']})
js = ("const RC=require(%s);const fs=require('fs');RC.setNameMaps(JSON.parse(fs.readFileSync(%s,'utf8')));const a=JSON.parse(fs.readFileSync(0,'utf8'));"
      "process.stdout.write(JSON.stringify(a.map(n=>RC.makePersonKey(n))));") % tuple(json.dumps(os.path.abspath(os.path.join(R, *p))) for p in (('tools', 'rosterClean.js'), ('firstNameMap.json',)))
keys = lambda ns: json.loads(subprocess.run(['node', '-e', js], input=json.dumps(ns), capture_output=True, text=True, check=True).stdout)
PK = dict(zip(names, keys(names)))

def match(sch, raw):
    no, nm = (raw.split(' ', 1) if raw.split(' ')[0].isdigit() else ('', raw))
    ro = ROST[sch]; pk = PK[nm]; last = fold(nm.split()[-1])
    for how, test in (('key', lambda p: p['pk'] == pk), ('name', lambda p: fold(p['name']) == fold(nm)),
                      ('number+last', lambda p: str(p.get('no')) == no and fold(p['name']).endswith(last)),
                      ('number+spelling', lambda p: str(p.get('no')) == no and difflib.SequenceMatcher(None, fold(p['name']), fold(nm)).ratio() >= 0.8),
                      ('last+initial', lambda p: fold(p['name'].split()[-1]) == last and fold(p['name'])[0] == fold(nm)[0])):
        h = [p for p in ro if test(p)]
        if len(h) == 1: return no, h[0]['name'], h[0]['pk'], h[0]['pos'], how
    return no, nm, pk, '', ''

LBL = lambda h: h.split('~')[0].strip().replace('’', "'")
games, out, un, cols = [], {'skaters': [], 'goalies': []}, {}, {'skaters': [], 'goalies': []}
for gi, g in enumerate(sorted(caps.values(), key=lambda g: (g['meta']['date'], g['match']))):
    m = g['meta']
    games.append({'id': g['match'], 'date': m['date'], 'home': school(m['home']), 'away': school(m['away']), 'hs': m['hs'], 'as': m['as'], 'periods': m['periods'], 'source': 'hudl'})
    who = team_schools(g['skaters'], m)
    games[-1]['labels'] = who
    for k in ('skaters', 'goalies'):
        for t in g[k]:
            sch = who[t['team']]
            if sch not in ROST: continue   # non-D1 opponent (Concordia etc.): the game counts, its players are not listed
            lab = [LBL(h) for h in t['headers'][1:]]
            for c in lab:
                if c not in cols[k]: cols[k].append(c)
            for r in t['rows']:
                if k == 'goalies' and not any(re.match(r'\d+:\d\d$', c) for c in r[1:3]): continue
                if re.search(r'noname|Pioneers W \d', r[0], re.I): continue   # unidentified in Hudl
                no, name, pk, pos, how = match(sch, r[0])
                if not how: un[(sch, no, name)] = un.get((sch, no, name), 0) + 1
                v = {l: ('' if x == '-' else x) for l, x in zip(lab, r[1:])}
                out[k].append(([gi, sch, pk, name, no, pos or v.get('Position', '')], v))
# TPE copies (player rows from the standard capture). Where a game is held on both, TPE is the one to use; the Hudl rows stay for cross-checking.
for g in games: g['use'] = 'hudl'
tpe = []
for f in sorted(glob.glob(os.path.join(R, 'ncaa', 'captures', 'tpe_game_*.json'))):
    d = json.load(open(f, encoding='utf-8')); m = d['meta']; rows = T.convert(f)
    def sch_of(label):
        hit = [s for s in ROST if norm(label).startswith(norm(s))] + [school(a) for a in ALIAS if norm(label).startswith(norm(a))]
        return max(hit, key=len)
    side = {m['homeId']: sch_of(m['home']), m['awayId']: sch_of(m['away'])}
    hit = [i for i, g in enumerate(games) if g['date'] == m['date'] and {g['home'], g['away']} == set(side.values())]
    if hit: gi = hit[0]
    else:
        gi = len(games); games.append({'date': m['date'], 'home': side[m['homeId']], 'away': side[m['awayId']], 'hs': m['hs'], 'as': m['as']})
    games[gi].update(tpeId=d['gid'], use='tpe')
    for r in rows:
        if r['toi_seconds'] <= 0 or not (r['first'] or r['last']): continue
        sch = side[r['team_id']]; nm = ('%s %s' % (r['first'], r['last'])).strip(); raw = ('%s %s' % (r['jersey'] or '', nm)).strip()
        if nm not in PK: PK[nm] = keys([nm])[0]
        no, name, pk, pos, how = match(sch, raw)
        if not how: un[(sch, no, name)] = un.get((sch, no, name), 0) + 1
        tpe.append([gi, sch, pk, name, no, pos or r['position'] or ''] + [r[c] for c in T.HUBCOLS])
os.makedirs(os.path.join(R, 'ncaa'), exist_ok=True)
data = {'games': games}
for k in out:
    c = [x for x in cols[k] if x != 'Position']
    data[k] = {'header': ['game', 'school', 'pk', 'name', 'no', 'pos'] + c, 'rows': [a + [v.get(x, '') for x in c] for a, v in out[k]]}
data['tpe'] = {'header': ['game', 'school', 'pk', 'name', 'no', 'pos'] + T.HUBCOLS, 'rows': tpe}
json.dump(data, open(os.path.join(R, 'ncaa', 'games.json'), 'w', encoding='utf-8'), separators=(',', ':'), ensure_ascii=False)
with open(os.path.join(R, 'ncaa', 'unmatched.csv'), 'w', newline='', encoding='utf-8') as f:
    w = csv.writer(f); w.writerow(['school', 'number', 'name', 'games']); w.writerows([*k, n] for k, n in sorted(un.items()))
n = len(out['skaters']) + len(out['goalies'])
print('games', len(games), 'player-games', n, 'unmatched player-games', sum(un.values()), 'schools', len({r[0][1] for r in out['skaters']}))
for k, v in sorted(un.items()): print(' ', k, v)

# files for the NCAA D1 page
subprocess.run([sys.executable, os.path.join(R, "tools", "build_ncaa_site.py")], check=True)
