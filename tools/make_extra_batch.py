#!/usr/bin/env python3
"""Turn portal captures (tpe_game_<id>.json) into a hub_extras batch file.
Usage: python3 make_extra_batch.py SPEC.json CAPTURE_DIR OUT_BATCH.json
SPEC (see hub_extras/spec_*.json): batch name, team_ids {portal team name: TPE team id}, alias {portal name: hub name}, defaults, games[].
Each game: tpe_id, date, home, away, home_score, away_score, competition (+ optional result/overtime overrides). The 'home' team is the tracked team
(hub convention for TPE games: tracked_team = home, is_opponent = 1 for the away side)."""
import sys, os, json, uuid, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tpe_capture_to_rows as C
spec = json.load(open(sys.argv[1], encoding='utf-8')); CAP = sys.argv[2]; OUTP = sys.argv[3]
IDS = spec['team_ids']; ALIAS = spec.get('alias', {}); D = dict(dict(result='REGULATION', overtime=False, age_bracket='Unlabeled', event_type='League / season',
      league_family='Prep / high school', country_guess='Unknown', tracked_in_topshelf='N'), **spec.get('defaults', {}))
def season_of(date):  # hub season label, e.g. 2025-12-05 -> '2025–26' (seasons start Aug 1)
    y, m = int(date[:4]), int(date[5:7]); y0 = y if m >= 8 else y - 1
    return '%d–%02d' % (y0, (y0 + 1) % 100)
# TPE sometimes holds a player only as a team-name placeholder (born 1900-01-01). For NEPSAC games, name them from the school's official roster by jersey number.
# spec 'roster_school': {portal team name: NEPSAC school}; roster file: env NEPSAC_STATIC or ../../nepsac/nepsac_static.js (nepsac repo clone).
import re
_RS = spec.get('roster_school', {}); _ROST = {}
if _RS:
    _rp = os.environ.get('NEPSAC_STATIC') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'nepsac', 'nepsac_static.js')
    for p in json.loads(re.search(r'const NEPSAC_ROSTERS = (\[.*?\]);\n', open(_rp, encoding='utf-8').read(), re.S).group(1)):
        _ROST[(p['School'], p['Year2'], str(p['Jersey']))] = p['Name']
def _resolve(team, season, jersey, r):
    """-> (first, last) from the roster when this row is a team-name placeholder, else None"""
    sch = _RS.get(team)
    if not sch or jersey is None: return None
    nm = ((r['first'] or '') + ' ' + (r['last'] or '')).strip()
    if nm and nm not in team: return None
    y2 = int(season[:4]) + 1
    full = _ROST.get((sch, y2, str(jersey)))
    if not full: return None
    a = full.split(' ', 1); return a[0], (a[1] if len(a) > 1 else '')
def unnamed(team, first, last):
    w = lambda x: re.sub(r'[^a-z]', '', x.lower())
    return w(first + last).startswith(w(team)[:12])
games = []; bad = 0
for s in spec['games']:
    rows = C.convert(os.path.join(CAP, 'tpe_game_%d.json' % s['tpe_id']))
    htid, atid = IDS[s['home']], IDS[s['away']]
    assert {r['team_id'] for r in rows} == {htid, atid}, (s['tpe_id'], sorted({r['team_id'] for r in rows}), htid, atid)
    hn, an = ALIAS.get(s['home'], s['home']), ALIAS.get(s['away'], s['away'])
    tname = {htid: hn, atid: an}
    gs = collections.Counter()
    for r in rows:
        if r['position'] == 'G' or (not r['position'] and not (r['first'] or r['last'])): continue  # skip goalies and unnamed team-aggregate rows
        if not r['position'] and unnamed(tname[r['team_id']], r['first'], r['last']): continue  # team-name placeholder with no position = an unnamed goalie; its 'goals' are goals against
        gs[r['team_id']] += r['goals']
    ok = gs[htid] == s['home_score'] and gs[atid] == s['away_score']; bad += (not ok)
    print(s['tpe_id'], s['date'], hn, s['home_score'], '-', s['away_score'], an, 'goals check', 'OK' if ok else 'MISMATCH %s' % dict(gs))
    out = []
    for r in rows:
        _n = _resolve(tname[r['team_id']], season_of(s['date']), r.get('jersey'), r)
        if _n: print('  placeholder -> roster name: #%s %s %s' % (r['jersey'], _n[0], _n[1])); r['first'], r['last'] = _n
        if r['toi_seconds'] <= 0 or (not r['position'] and not (r['first'] or r['last'])): continue
        d = {k: r[k] for k in C.HUBCOLS}
        d.update(player_id='tpe:%d' % r['player_id'], team_id='tpe:%d' % r['team_id'], team_name=tname[r['team_id']],
                 is_opponent=0 if r['team_id'] == htid else 1, position=r['position'], first_name=r['first'], last_name=r['last'])
        out.append(d)
    g = dict(D); g.update({k: s[k] for k in ('result', 'overtime', 'age_bracket', 'event_type', 'league_family', 'country_guess') if k in s})
    games.append(dict(tpe_id=s['tpe_id'], gid=str(uuid.uuid5(uuid.NAMESPACE_URL, 'tpe-game:%d' % s['tpe_id'])), game_date=s['date'], season=season_of(s['date']),
        tracked_team=hn, opponent=an, score_for=s['home_score'], score_against=s['away_score'], result=g['result'], overtime=g['overtime'],
        age_bracket=g['age_bracket'], event_type=g['event_type'], league_family=g['league_family'], country_guess=g['country_guess'],
        competition_label=s['competition'], tracked_in_topshelf=g['tracked_in_topshelf'], rows=out))
json.dump({'batch': spec['batch'], 'source': spec.get('source', ''), 'games': games}, open(OUTP, 'w'), separators=(',', ':'))
print('games', len(games), 'rows', sum(len(g['rows']) for g in games), '| goal mismatches:', bad)
