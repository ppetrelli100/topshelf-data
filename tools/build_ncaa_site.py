#!/usr/bin/env python3
"""ncaa/games.json -> ncaa/site/: the files the NCAA D1 page (site/ncaa.html) reads, in the same layouts the NEPSAC Teams
page reads for its Scouting report and Game Data cards. Run by build_ncaa.py; nothing here feeds hub/ or NEPSAC.
  scout_toi.json, scout_games.json  Scouting report (site/ncaa_scout.js, a copy of nepsac's scout.js)
  tpe_games.json, hudl_games.json   Game Data
  rosters.json                      {school:[{pk,name,no,pos,cls,camp:[Fr,So,Jr,Sr],yob}]} from colrosters + master
TPE first, then Hudl: a game is counted once per team (scout.js masks: bit 1 TPE, 2 Hudl)."""
import json, os, re, glob, sys
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
J = lambda *p: json.load(open(os.path.join(R, *p), encoding='utf-8'))
OUT = os.path.join(R, 'ncaa', 'site'); os.makedirs(OUT, exist_ok=True)
def dump(n, o): json.dump(o, open(os.path.join(OUT, n), 'w', encoding='utf-8'), separators=(',', ':'), ensure_ascii=False)
SEASON = '2026-27'
D = J('ncaa', 'games.json'); ROST = J('colrosters.json')[SEASON]
MASTER = {m['PersonKey']: m for m in J('master.json')}
sys.path.insert(0, os.path.join(R, 'tools')); import tpe_capture_to_rows as T

def secs(v):
    m = re.match(r'^(\d+):(\d\d)$', str(v)); return int(m[1]) * 60 + int(m[2]) if m else None
def num(v):
    s = str(v).replace('%', '').strip()
    if s in ('', '-'): return None
    try: f = float(s)
    except ValueError: return None
    return int(f) if f == int(f) else round(f, 3)

# Guessed citizenship, same rule as the flag column on the Rosters tab (citizenFlags in site/collegeview.html; the two
# name tables are read from that page so they cannot drift): hometown country, plus US for dual citizens in eligibility.json.
CV = open(os.path.join(R, 'site', 'collegeview.html'), encoding='utf-8').read()
def jsmap(name):
    body = re.search(r'const %s = \{(.*?)\};' % name, CV, re.S)[1]
    return {a or b: v for a, b, v in re.findall(r'(?:"([^"]+)"|(\w+)):\s*"([^"]*)"', body)}
FLAGS = jsmap('FLAG_NAMES'); ALIASF = jsmap('FLAG_ALIASES'); ALIASF.update({v.lower(): k for k, v in FLAGS.items()})
DUAL = {k for e in J('eligibility.json')['players'] if e.get('status') == 'US' and re.search('dual', e.get('basis') or '', re.I)
        for k in [e['personkey']] + e.get('alsoKeys', [])}
def flag(ctry, st):
    c = str(ctry or '').strip().upper()
    if c in ('US', 'USA'): return 'us'
    if c in ('CANADA', 'CAN'): return 'ca'
    return ALIASF.get(str(st or '').strip().lower(), '')
def citizen(p):
    m = MASTER.get(p['pk']) or {}; home = flag(p.get('ctry'), p.get('st')) or flag(m.get('Country'), m.get('State'))
    out = [home] if home else []
    if p['pk'] in DUAL and 'us' not in out: out.append('us')
    return [[c, FLAGS[c]] for c in out]

# Position comes from colrosters.json (Hudl and TPE are unreliable): the player by name key, else by jersey number on that
# school's roster. Master settles an 'F/D'; the platform's value is used only when the roster has neither name nor number.
def position(school, pk, no, fallback):
    ro = ROST.get(school, [])
    p = next((x for x in ro if x['pk'] == pk), None) or next((x for x in ro if str(no or '') and str(x.get('no') or '') == str(no)), None)
    c = str((p or {}).get('pos') or '').strip().upper()
    if c in ('F', 'D', 'G'): return c
    m = str((MASTER.get((p or {}).get('pk') or pk) or {}).get('Position') or '').strip().upper()
    if m in ('F', 'D', 'G'): return m
    return (c or str(fallback or '')).split('/')[0]
# A name that is not on the school's roster, wearing the number of a roster player who is not otherwise in that game, is that
# player: TPE carries stale names on some jerseys (Hudl shows the roster player, with matching ice time, in the same games).
for k in ('skaters', 'goalies', 'tpe'):
    there = {(r[0], r[1], r[2]) for r in D[k]['rows']}
    for r in D[k]['rows']:
        gi, school, pk, name, no = r[:5]; ro = ROST.get(school, [])
        if not str(no or '') or any(x['pk'] == pk for x in ro): continue
        hit = [x for x in ro if str(x.get('no') or '') == str(no)]
        if len(hit) == 1 and (gi, school, hit[0]['pk']) not in there:
            print('by number: %s #%s %s -> %s (%s)' % (school, no, name, hit[0]['name'], k))
            r[2], r[3] = hit[0]['pk'], hit[0]['name']
rosters = {s: [{'pk': p['pk'], 'name': (MASTER.get(p['pk']) or {}).get('Name') or p['name'], 'no': str(p.get('no') or ''), 'pos': position(s, p['pk'], p.get('no'), p.get('pos')), 'cls': p.get('y') or '',
                'camp': [(MASTER.get(p['pk']) or {}).get(k) or '' for k in ('Fresh', 'Soph', 'Jr', 'Sr')], 'yob': (MASTER.get(p['pk']) or {}).get('BirthYr') or '', 'cit': citizen(p)} for p in ro] for s, ro in ROST.items()}
dump('rosters.json', rosters)
NAME = {(s, p['pk']): p['name'] for s, ro in rosters.items() for p in ro}

# Hudl column (name without its short code) -> Game Data metric key, as nepsac/tools/import_hudl.py
HK = {'Time on ice': 'toi', 'All shifts': 'shifts', 'Power play time': 'ppt', 'Short-handed time': 'sht', 'Puck control time': 'pct', 'Playing in attack': 'att', 'Playing in defense': 'def',
      'Goals': 'g', 'First assist': 'a1', 'Second assist': 'a2', 'Assists': 'a', 'Points': 'pts', '+/-': 'pm', 'Plus': 'plus', 'Minus': 'minus', 'Shots': 'sh', 'Shots on goal': 'sog', 'Missed shots': 'miss',
      'Blocked shots': 'blk', 'Shots 5 v 5': 'sh5', 'Power play shots': 'ppsh', 'Short-handed shots': 'shsh', 'Slapshot': 'slap', 'Wrist shot': 'wrist', 'Scoring chances - total': 'sc',
      'Inner slot shots - total': 'inner', 'Outer slot shots - total': 'outer', 'xG (Expected goals)': 'xg', 'xG with a player on': 'xgon', "Opponent's xG with a player on": 'xgopp',
      "Net xG (xG player on - opp. team's xG)": 'nxg', 'CORSI+': 'cf', 'CORSI-': 'ca', 'CORSI': 'corsi', 'Fenwick for': 'ff', 'Fenwick against': 'fa', 'Hits': 'hits', 'Hits against': 'hitsag',
      'Shots blocking': 'sblk', 'Puck retrievals after shots': 'ret', 'Blocked shots from the slot': 'bslot', 'Penalties': 'pen', 'Penalty time': 'pent', 'Penalties drawn': 'pend',
      'Faceoffs': 'fo', 'Faceoffs won': 'fow', 'Faceoffs lost': 'fol', 'Faceoffs in DZ': 'fodz', 'Faceoffs won in DZ': 'fodzw', 'Faceoffs in NZ': 'fonz', 'Faceoffs won in NZ': 'fonzw',
      'Faceoffs in OZ': 'fooz', 'Faceoffs won in OZ': 'foozw'}
TIMES = {'toi', 'ppt', 'sht', 'pct', 'att', 'def', 'pent'}
def colkey(label): return HK.get('+/-' if label.startswith('+/-') else label.rsplit(' ', 1)[0])
lost = set(HK.values()) - {colkey(h) for h in D['skaters']['header'][6:]}
if lost: raise SystemExit('Hudl columns not found for: %s' % sorted(lost))

G = D['games']
meta = lambda g, gid: {'id': gid, 'date': g['date'], 'season': SEASON, 'home': g['home'], 'away': g['away'], 'hs': g['hs'], 'as': g['as']}
hudl = {'games': [], 'players': [], 'goalies': [], 'maps': {}}; tpe = {'games': [], 'players': [], 'goalies': [], 'maps': {}}
for g in G:
    if g.get('id'): hudl['games'].append(meta(g, str(g['id'])))
    if g.get('tpeId'): tpe['games'].append(meta(g, str(g['tpeId'])))
H = D['skaters']['header']
for r in D['skaters']['rows']:
    gi, school, pk, name, no = r[:5]; m = {}
    for h, v in zip(H[6:], r[6:]):
        k = colkey(h)
        if not k: continue
        x = secs(v) if k in TIMES else num(v)
        if x is not None: m[k] = x
    pos = position(school, pk, no, r[5])
    if not m.get('toi') or pos == 'G': continue
    hudl['players'].append({'gid': str(G[gi]['id']), 'team': school, 'pk': pk, 'name': NAME.get((school, pk), name), 'pos': pos, 'n': no, 'm': m})
H = D['goalies']['header']
for r in D['goalies']['rows']:
    gi, school, pk, name, no = r[:5]; v = dict(zip(H[6:], r[6:]))
    toi = secs(v['Time on ice TOI'])
    if not toi: continue
    hudl['goalies'].append({'gid': str(G[gi]['id']), 'team': school, 'pk': pk, 'name': NAME.get((school, pk), name), 'n': no, 'toi': toi,
        'ga': num(v['Goals against GA']) or 0, 'sa': num(v['Shots on goal SA']) or 0, 'sv': num(v['Saves SV']) or 0, 'xgc': num(v.get('xG conceded xG', '')) or 0})
H = D['tpe']['header']
for r in D['tpe']['rows']:
    gi, school, pk, name, no = r[:5]; v = dict(zip(H[6:], r[6:])); gid = str(G[gi]['tpeId']); pos = position(school, pk, no, r[5])
    base = {'gid': gid, 'team': school, 'pk': pk, 'name': NAME.get((school, pk), name), 'n': no}
    if pos == 'G':
        tpe['goalies'].append(dict(base, toi=v['toi_seconds'], ga=v['goals_against'], sa=v['shots_against'], sv=v['saves']))
    else:
        tpe['players'].append(dict(base, pos=pos, m={k: num(x) for k, x in v.items() if k not in ('saves', 'shots_against', 'goals_against') and num(x) is not None}))

# TPE shot maps from the deep captures (same frame as the Hudl rink image)
import tpe_shotmap
caps = {}
for f in glob.glob(os.path.join(R, 'ncaa', 'captures', 'tpe_game_*.json')):
    c = json.load(open(f, encoding='utf-8')); caps[str(c['gid'])] = c
for g in tpe['games']:
    base = os.path.join(R, 'ncaa', 'deep', 'games', g['id'])
    if os.path.exists(os.path.join(base, 'latest.json')):
        rev = J('ncaa', 'deep', 'games', g['id'], 'latest.json')['revision']; ev = J('ncaa', 'deep', 'games', g['id'], rev, 'shots.json')
    elif caps[g['id']].get('shots'): ev = caps[g['id']]['shots']
    else: continue
    m = caps[g['id']]['meta']; home, away = m['homeId'], m['awayId']
    # TPE and Hudl sometimes list home/away the other way round (neutral ice): line TPE's sides up with the game's
    low_ = lambda t: re.sub(r'[^a-z]', '', t.lower().replace('university', '').replace(' of ', ' '))
    if low_(caps[g['id']]['meta']['away']).startswith(low_(g['home'])) or low_(caps[g['id']]['meta']['home']).startswith(low_(g['away'])): home, away = away, home
    d = tpe_shotmap.from_events(ev, home, away)
    if abs(d['goals'][0] - g['hs']) + abs(d['goals'][1] - g['as']) > 1: print('shot map skipped', g['id'], d['goals'], g['hs'], g['as']); continue
    tpe['maps'][g['id']] = {g['home']: d['h'], g['away']: d['a']}
# Hudl shot maps: ncaa/captures/shots_hudl_<match>.json = {match, teams:{Hudl team name:[{x, y, act, ...}]}}.
# x = metres along the ice toward the attacked goal, y = metres across. The factors put them on the 400x426 rink image
# (fitted to the dots Hudl itself draws, within 2 px). act 2932 goal, 3405 on goal, 5881 miss, 12694 blocked.
ACT = {2932: 1, 3405: 0, 5881: 2, 12694: 2}
low = lambda s: re.sub(r'[^a-z]', '', s.lower().replace('university of ', ''))
def shot_files():
    for f in sorted(glob.glob(os.path.join(R, 'ncaa', 'captures', 'shots_hudl_*.json'))):
        c = json.load(open(f, encoding='utf-8')); yield from (c if isinstance(c, list) else [c])
for c in shot_files():
    gid = str(c['match'])
    g = next((g for g in hudl['games'] if g['id'] == gid), None)
    if not g: print('shot map without a game', gid); continue
    m = {}; labels = next(x for x in D['games'] if str(x.get('id')) == gid).get('labels') or {}
    for label, shots in c['teams'].items():
        side = [s for s in (g['home'], g['away']) if low(s) in low(label) or low(label).startswith(low(s)[:8])]
        if labels.get(label) in (g['home'], g['away']): side = [labels[label]]
        if len(side) != 1: raise SystemExit('shot map team not resolved: %r %r' % (label, gid))
        m[side[0]] = [[ACT[s['act']], round(404.65 - 15.441 * s['y'], 1), round(971.48 - 15.856 * s['x'], 1)] for s in shots if s.get('act') in ACT and s['x'] is not None and s.get('half') != 3053]   # 3053 = shootout
    goals = [sum(d[0] == 1 for d in m.get(g[k], [])) for k in ('home', 'away')]
    if abs(goals[0] - g['hs']) + abs(goals[1] - g['as']) > 1: print('shot map skipped', gid, goals, g['hs'], g['as']); continue
    hudl['maps'][gid] = m
dump('tpe_games.json', tpe); dump('hudl_games.json', hudl)

# Hudl season totals per player and school, for collegeview > League > Transfer Portal (site/portal.js)
tot = {}
for p in hudl['players'] + hudl['goalies']:
    t = tot.setdefault(p['pk'], {}).setdefault(p['team'], {'gp': 0, 'toi': 0, 'g': 0, 'a': 0})
    m = p.get('m', p); t['gp'] += 1; t['toi'] += m.get('toi') or 0; t['g'] += m.get('g') or 0; t['a'] += m.get('a') or 0
dump('season_totals.json', {'season': SEASON, 'through': max(g['date'] for g in hudl['games']), 'players': tot})

# ---- Scouting report: one team per school, one season ----
TI = {s: i for i, s in enumerate(sorted(ROST))}
own = {}
for src, data in ((0, tpe), (1, hudl)):
    gm = {g['id']: g for g in data['games']}
    rows = [(0, p) for p in data['players']] + [(1, p) for p in data['goalies']]
    for gk, p in rows:
        g = gm[p['gid']]
        key = (g['date'], g['home'], g['away'])
        e = own.setdefault(p['team'], {}).setdefault(key, {'src': {}})
        s = e['src'].setdefault(src, {'g': g, 'r': [], 'gl': []})
        if gk: s['gl'].append([p['pk'], p['name'], src, p['toi'], p['sa'], p['ga']])
        else:
            m = p['m']
            if src == 0:
                if m.get('toi_seconds') is None: continue
                v = [m['toi_seconds'], m.get('shifts') or 0, m.get('pp_toi_seconds') or 0, m.get('pk_toi_seconds') or 0, m.get('goals') or 0, m.get('assists') or 0, m.get('shots_on_goal') or 0, m.get('on_ice_xg_for'), m.get('on_ice_xg_against')]
            else:
                v = [m['toi'], m.get('shifts') or 0, m.get('ppt') or 0, m.get('sht') or 0, m.get('g') or 0, m.get('a') or 0, m.get('sog') or 0, m.get('xgon', 0), m.get('xgopp', 0)]
            s['r'].append([p['pk'], p['name'], p['pos'], src] + v)
games, glist, per, rows, gls = {}, {}, {}, [], []
for school, gg in own.items():
    ti = TI[school]; k = '%d|0' % ti; n = [0, 0]; lst = []; dat = {}; agg = {}; gagg = {}
    for (date, home, away), e in sorted(gg.items()):
        have = sorted(e['src']); mask = sum(1 << s for s in have)
        g = e['src'][have[0]]['g']; ish = g['home'] == school; gid = g['id']
        lst.append([gid, date, g['away'] if ish else g['home'], 1 if ish else 0, g['hs'] if ish else g['as'], g['as'] if ish else g['hs'], mask])
        dat[gid] = {'m': mask, 'r': [], 'g': []}
        for s in have:
            n[s] += 1; x = e['src'][s]; dat[gid]['r'] += x['r']; dat[gid]['g'] += x['gl']
            for row in x['r']:
                pk, nm, pos = row[:3]; v = row[4:]
                a = agg.setdefault((pk, nm, pos, s, mask), [0] * 11); a[0] += 1
                for i in range(6): a[i + 1] += v[i]
                a[7] += v[6]
                if v[7] is not None and v[8] is not None: a[8] += v[7]; a[9] += v[8]; a[10] += 1
            for row in x['gl']:
                a = gagg.setdefault((row[0], row[1], s, mask), [0, 0, 0, 0]); a[0] += 1; a[1] += row[3]; a[2] += row[4]; a[3] += row[5]
    games[k] = n; glist[k] = lst; per[k] = dat
    rows += [[ti, 0, pk, nm, pos, s, mask] + a[:8] + [round(a[8], 2), round(a[9], 2), a[10]] for (pk, nm, pos, s, mask), a in sorted(agg.items())]
    gls += [[ti, 0, pk, nm, s, mask, a[0], a[1], a[2], a[3], a[1]] for (pk, nm, s, mask), a in sorted(gagg.items())]
dump('scout_toi.json', {'header': ['ti', 'si', 'pk', 'name', 'pos', 'src', 'mask', 'gp', 'toi', 'shifts', 'pp', 'pk2', 'g', 'a', 'sog', 'xgf', 'xga', 'xn'], 'seasons': ['2026–27'],
                        'teams': sorted(ROST), 'games': games, 'glist': glist, 'rows': rows, 'goalies': gls})
dump('scout_games.json', {'games': per})
print('ncaa/site: tpe %d games, hudl %d games, %d shot maps, scout %d rows %d goalie rows' % (len(tpe['games']), len(hudl['games']), len(tpe['maps']) + len(hudl['maps']), len(rows), len(gls)))
