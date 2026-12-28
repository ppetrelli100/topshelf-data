#!/usr/bin/env python3
"""NCAA D1 games -> ncaa/ (kept apart from hub/: nothing here feeds the club / NEPSAC builds).
  in : ncaa/captures/hudl_*.json (list of Hudl captures, all columns), colrosters.json, d1.json, firstNameMap.json
  out: ncaa/games.json   {games, skaters:{header,rows}, goalies:{header,rows}}   positions and names from the college roster
       ncaa/unmatched.csv  players not found on their school's 2026-27 roster
Usage: python3 tools/build_ncaa.py"""
import os, json, glob, re, csv, subprocess, tempfile, unicodedata, difflib
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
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
PK = dict(zip(names, json.loads(subprocess.run(['node', '-e', js], input=json.dumps(names), capture_output=True, text=True, check=True).stdout)))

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
    for k in ('skaters', 'goalies'):
        for t in g[k]:
            sch = who[t['team']]
            lab = [LBL(h) for h in t['headers'][1:]]
            for c in lab:
                if c not in cols[k]: cols[k].append(c)
            for r in t['rows']:
                if k == 'goalies' and not any(re.match(r'\d+:\d\d$', c) for c in r[1:3]): continue
                no, name, pk, pos, how = match(sch, r[0])
                if not how: un[(sch, no, name)] = un.get((sch, no, name), 0) + 1
                v = {l: ('' if x == '-' else x) for l, x in zip(lab, r[1:])}
                out[k].append(([gi, sch, pk, name, no, pos or v.get('Position', '')], v))
os.makedirs(os.path.join(R, 'ncaa'), exist_ok=True)
data = {'games': games}
for k in out:
    c = [x for x in cols[k] if x != 'Position']
    data[k] = {'header': ['game', 'school', 'pk', 'name', 'no', 'pos'] + c, 'rows': [a + [v.get(x, '') for x in c] for a, v in out[k]]}
json.dump(data, open(os.path.join(R, 'ncaa', 'games.json'), 'w', encoding='utf-8'), separators=(',', ':'), ensure_ascii=False)
with open(os.path.join(R, 'ncaa', 'unmatched.csv'), 'w', newline='', encoding='utf-8') as f:
    w = csv.writer(f); w.writerow(['school', 'number', 'name', 'games']); w.writerows([*k, n] for k, n in sorted(un.items()))
n = len(out['skaters']) + len(out['goalies'])
print('games', len(games), 'player-games', n, 'unmatched player-games', sum(un.values()), 'schools', len({r[0][1] for r in out['skaters']}))
for k, v in sorted(un.items()): print(' ', k, v)
