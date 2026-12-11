#!/usr/bin/env python3
"""Passing by position pairing for every deep-pulled TPE game -> hub_deep/passing_summary.json
Usage: python3 tools/passing_summary.py          (run after tpe_deep_ingest.py)

Position comes from master.json (name -> personkey via makePersonKey + hub_player_fixes.json); the platform's F/D is only the
fallback for players master doesn't have. The raw captures in hub_deep/games are never edited.
Zone is relative to the passing team. TPE names no receiver: it is the next same-team touch, so only completed passes have one.
Needs the game's standard capture (hub_extras/captures/tpe_game_<id>.json) for player names."""
import json, os, glob, subprocess, collections
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import pandas as pd, hub_pk_fixes

master = {r['PersonKey']: r.get('Position') for r in json.load(open('master.json', encoding='utf-8'))}
team_names = {}
for f in glob.glob('hub_extras/batch_*.json'):
    for g in json.load(open(f, encoding='utf-8'))['games']:
        for r in g.get('rows', []): team_names[str(r['team_id']).split(':')[-1]] = r['team_name']

games, people, skipped = [], {}, []
for d in sorted(glob.glob('hub_deep/games/*')):
    gid = int(os.path.basename(d)); cap = f'hub_extras/captures/tpe_game_{gid}.json'
    own = f'{d}/players.json'          # written by tpe_deep_ingest.py when the deep packet carries its own player list
    if not os.path.exists(cap) and not os.path.exists(own): skipped.append(gid); continue
    rev = json.load(open(d + '/latest.json'))['revision']
    passes = json.load(open(f'{d}/{rev}/passes.json'))
    if os.path.exists(own):
        for i, name, tpe, _ in json.load(open(own, encoding='utf-8')): people.setdefault(i, {}).update({k: x for k, x in (('name', name), ('tpe', tpe)) if x})
    for url, v in (json.load(open(cap, encoding='utf-8'))['feeds'].items() if os.path.exists(cap) else []):
        if 'profiles' in url:
            for x in json.loads(v[0]['t']): people.setdefault(x['id'], {})['name'] = x['nameLatin']
        if 'extract-players' in url:
            for x in json.loads(v[0]['t']): people.setdefault(x['playerId'], {})['tpe'] = x['playerPosition']
    games.append((gid, passes))

js = """const fs=require('fs');const RC=require('./tools/rosterClean.js');
RC.setNameMaps(JSON.parse(fs.readFileSync('firstNameMap.json','utf8')));
process.stdout.write(JSON.stringify(JSON.parse(fs.readFileSync(0,'utf8')).map(n=>RC.makePersonKey(n))));"""
ids = [i for i in people if people[i].get('name')]
pks = json.loads(subprocess.run(['node', '-e', js], input=json.dumps([people[i]['name'] for i in ids]), capture_output=True, text=True, check=True).stdout)
df = hub_pk_fixes.apply(pd.DataFrame({'id': ids, 'pk': pks, 'team_name': '', 'gseason': ''}), 'hub', label=' [passing]')
pk = dict(zip(df.id, df.pk))

def pos(i):
    p = master.get(pk.get(i))
    return p if p in ('F', 'D', 'G') else (people.get(i, {}).get('tpe') or '?')[:1]

rows = []
for gid, passes in games:
    c = collections.defaultdict(collections.Counter)
    for p in passes:
        s, inf = p['source'], p['inference']
        k = (s['teamId'], s['relationalZoneType'], pos(s['playerId']))
        c[k]['attempts'] += 1
        if not s['successPass']: continue
        c[k]['completed'] += 1
        if inf['status'] == 'inferred_next_same_team_possession':
            c[k]['to_' + pos(inf['receiverPlayerId'])] += 1
    for (tid, zone, passer), n in sorted(c.items()):
        rows.append(dict(gameId=gid, teamId=tid, team=team_names.get(str(tid), str(tid)), zone=zone, passer=passer,
                         attempts=n['attempts'], completed=n['completed'], to_F=n['to_F'], to_D=n['to_D'], to_other=n['to_G'] + n['to_?']))
json.dump(dict(games=len(games), skipped_no_capture=skipped, rows=rows), open('hub_deep/passing_summary.json', 'w'), separators=(',', ':'))
print('passing_summary.json: %d games, %d rows, skipped %s' % (len(games), len(rows), skipped))
