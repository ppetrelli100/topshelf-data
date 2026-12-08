#!/usr/bin/env python3
"""Hudl Instat browser capture (hub_extras/inbox/hudl_game_<id>.json, all box-score columns) -> hub_extras/hudl_<date>_<name>.txt + .json
(the hand-captured format hudl_extras.py reads). The full capture (all 133 skater columns, goalie columns) is archived in hub_extras/captures/.
Usage: python3 tools/hudl_capture_to_txt.py NAME CAPTURE.json [CAPTURE2.json ...]   -> hub_extras/hudl_<today>_<NAME>.{txt,json}"""
import sys, os, json, datetime
SK_MAP = [('name', None), ('pos', 'Position'), ('toi', 'Time on ice'), ('shifts', 'All shifts'), ('g', 'Goals'), ('a1', 'First assist'), ('a2', 'Second assist'),
  ('p', 'Points'), ('pm', '+/-'), ('pea', 'Penalties drawn'), ('pen', 'Penalty time'), ('fo', 'Faceoffs'), ('fow', 'Faceoffs won'), ('fol', 'Faceoffs lost'),
  ('s', 'Shots'), ('sog', 'Shots on goal'), ('sbl', 'Blocked shots'), ('miss', 'Missed shots'), ('ppt', 'Power play time'), ('sht', 'Short-handed time'),
  ('pe', 'Penalties'), ('cf', 'CORSI+'), ('ca', 'CORSI-'), ('ff', 'Fenwick for'), ('fa', 'Fenwick against'), ('xg', 'xG (Expected goals)'),
  ('xgon', 'xG with a player on'), ('xgopp', 'Opponent'), ('fod', 'Faceoffs in DZ'), ('fodw', 'Faceoffs won in DZ'), ('fon', 'Faceoffs in NZ'),
  ('fonw', 'Faceoffs won in NZ'), ('foa', 'Faceoffs in OZ'), ('foaw', 'Faceoffs won in OZ'), ('wgt', 'Weight'), ('hgt', 'Height')]
GK_MAP = [('name', None), ('toi', 'Time on ice'), ('ga', 'Goals against'), ('sa', 'Shots on goal'), ('sv', 'Saves'), ('xgc', 'xG conceded')]
def idx(headers, label):
    names = [h.split('~')[0].strip().replace('’', "'") for h in headers]
    if label == 'Opponent': return next(i for i, n in enumerate(names) if n.startswith("Opponent's xG with"))
    return names.index(label)
def cell(v):
    v = (v or '').strip()
    return '' if v in ('-', '') else v
def nm(c0):
    p = c0.strip().split(' ', 1)
    return (p[0] + '~' + p[1]) if p[0].isdigit() and len(p) > 1 else c0.strip()
def block(t, mp):
    ix = [None if lab is None else idx(t['headers'], lab) for _, lab in mp]
    out = []
    for r in t['rows']:
        out.append('|'.join(nm(r[0]) if i is None else cell(r[i]) for i in ix))
    return out
name = sys.argv[1]; files = sys.argv[2:]
HERE = os.path.dirname(os.path.abspath(__file__)); EX = os.path.join(HERE, '..', 'hub_extras')
today = datetime.date.today().isoformat(); base = os.path.join(EX, 'hudl_%s_%s' % (today, name))
lines, games = [], {}
for f in files:
    d = json.load(open(f, encoding='utf-8')); m = d['meta']; gid = d['match']
    lines.append('#' + gid)
    for k, t in enumerate(d['skaters']):
        lines.append('T%d|%s' % (k, t['team'])); lines += block(t, SK_MAP)
    for k, t in enumerate(d['goalies']):
        lines.append('G%d' % k); lines += block(t, GK_MAP)
    games[gid] = {'date': m['date'], 'competition': m['competition'], 'home': m['home'], 'away': m['away'], 'hs': m['hs'], 'as': m['as']}
open(base + '.txt', 'w', encoding='utf-8').write('\n'.join(lines) + '\n')
json.dump({'batch': os.path.basename(base), 'source': 'Hudl Instat web app (logged in), match Skaters + Goalies tabs with all columns, captured %s via hub_extras/inbox' % today,
  'skater_fields': [k for k, _ in SK_MAP], 'goalie_fields': [k for k, _ in GK_MAP], 'games': games}, open(base + '.json', 'w', encoding='utf-8'), indent=1)
print(base, len(lines), 'lines', len(games), 'games')
