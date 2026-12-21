#!/usr/bin/env python3
"""Ingest a Hudl Instat deep packet (hub_extras/inbox/hudl_deep_<match>.json) into
hub_deep_hudl/games/<match>/<rev16>/.

The packet is captured in the signed-in browser by driving the Hudl match pages (shot map,
episodes search, lines, skaters, goalies) and recording the responses the page itself loads.
Nothing is called with copied tokens.

Writes per game:
  raw.json.gz     the whole packet (unchanged)
  shots.json      one row per shot attempt, both teams, names resolved
  passes.json     one row per pass episode (accurate flag from the 'completed' variant)
  events.json     every other action episode (entries, breakouts, battles, takeaways, ...)
  lines.json      Hudl line/pair unit stats (raw response)
  box.json        per-player stat tables (raw responses + page tables)
  quality.json    consistency checks (goals vs score, shots vs goalie SA, passes vs box score)
  manifest.json
and hub_deep_hudl/games/<match>/latest.json.

Usage: python3 tools/hudl_deep_ingest.py hub_extras/inbox/hudl_deep_<match>.json
"""
import base64, gzip, hashlib, json, os, sys, datetime

OUT_ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'hub_deep_hudl', 'games')

# Hudl lexicon codes seen in the shot map filter panel (data-lexic on the page)
ACT = {2932: 'goal', 3405: 'on_goal', 5881: 'miss', 12694: 'blocked'}
SHOT = {4058: 'slapshot', 4059: 'wrist', 5683: 'backhand', 6031: 'hard_slapshot', 6032: 'close_range', 6043: 'deflection'}
ATT = {920: 'positional', 6044: 'counterattack'}
STRENGTH = {13144: '4x3', 13145: '4x4', 13146: '4x5', 13148: '5x3', 13149: '5x4', 13150: '5x5'}
PERIOD = {12840: 1, 12841: 2, 12842: 3, 2963: 'OT'}
# action lexic codes (episodes search) -> name used in events.json
ACTION = {'2932': 'goal', '8902': 'scoring_chance', '5685': 'shot', '3053': 'shootout', '2985': 'faceoff',
          '11964': 'penalty', '13045': 'penalty_drawn', '11845': 'offside', '6395': 'icing', '125': 'pass',
          '12264': 'slot_pass', '13200': 'stretch_pass', '5890': 'puck_loss', '10027': 'puck_recovery',
          '11322': 'puck_battle', '3429': 'stickhandling', '5097': 'shot_block', '2939': 'hit',
          '11931': 'hit_against', '5694': 'entry', '5695': 'breakout', '13099': 'controlled_breakout',
          '13295': 'dump_in', '13296': 'dump_out'}
METHOD = {'5716': 'pass', '5717': 'carry', '5718': 'dump_in', '5719': 'dump_out'}


def load_packet(path):
    w = json.load(open(path))
    raw = gzip.decompress(base64.b64decode(w['data']))
    return json.loads(raw), raw


def calls_by_proc(p):
    out = {}
    for c in p['calls']:
        out.setdefault(c['proc'], []).append(c)
    return out


def unwrap(c):
    d = c['response']['data'][0]
    return d[c['proc']]


def build_players(C, p):
    players = {}
    for c in C.get('scout_players_in_match', []):
        d = unwrap(c)
        for side in ('own', 'opp'):
            for r in d.get(side) or []:
                players[r['pl']] = {'name': r['p_en'], 'teamId': r['tm'], 'team': r['t_en']}
    for c in C.get('scout_match_map_shoot_match_new_scout', []):
        for r in unwrap(c).get('player_data') or []:
            players.setdefault(r['id'], {'name': r['n_en'], 'teamId': None, 'team': None})
    return players


def build_shots(C, players):
    rows = []
    for c in C.get('scout_match_map_shoot_match_new_scout', []):
        d = unwrap(c)
        for s in d['shoots_data']:
            pl = players.get(s['pl_id'], {})
            rows.append({
                'id': s['id'], 'team': s['tm_en'], 'period': PERIOD.get(s['lex_half'], s['h']),
                'periodNum': s['h'], 't': s['s'], 'tVideo': s['sc'],
                'x': s['x'], 'y': s['y'], 'zone': s['z'], 'netX': s['cx'], 'netY': s['cy'], 'netZone': s['gz'],
                'shooterId': s['pl_id'], 'shooter': pl.get('name'), 'goalieId': s['gk_id'],
                'goalie': players.get(s['gk_id'], {}).get('name'),
                'outcome': ACT.get(s['lex_act'], s['lex_act']), 'shotType': SHOT.get(s['lex_shoot'], s['lex_shoot']),
                'attack': ATT.get(s['lex_att'], s['lex_att']), 'strength': STRENGTH.get(s['field_pl'], s['field_pl']),
                'xg': s['xg'], 'xgBucket': s['xgs'], 'homeScore': s['scr'], 'awayScore': s['opp_scr'],
                'shooterOnIce': None, 'raw': {k: s[k] for k in ('lex_act', 'lex_shoot', 'lex_att', 'field_pl', 'lex_half', 'is_opp', 'opp_arr')},
            })
    rows.sort(key=lambda r: (r['periodNum'], r['t']))
    # the same shot can appear in both teams' responses; de-duplicate on id
    seen, out = set(), []
    for r in rows:
        if r['id'] in seen:
            continue
        seen.add(r['id']); out.append(r)
    return out


def ep_rows(E, key):
    v = E.get(key)
    return (v or {}).get('rows') or []


def episode(r, team, team_id, players, accurate=None, method=None):
    return {
        'id': r['id'], 'team': team, 'teamId': team_id, 'period': r['h'],
        't': r['s'], 'tEnd': r['e'], 'tVideo': r['cs'], 'tVideoEnd': r['ce'],
        'x': r['x'], 'y': r['y'], 'endX': r.get('dx'), 'endY': r.get('dy'),
        'playerId': r['pl'], 'player': players.get(r['pl'], {}).get('name'),
        'oppPlayerId': r.get('plo'), 'oppPlayer': players.get(r.get('plo'), {}).get('name') if r.get('plo') else None,
        'onIce': r.get('pls'), 'onIceOpp': r.get('plso'), 'flags': r.get('f'),
        **({'accurate': accurate} if accurate is not None else {}),
        **({'method': method} if method else {}),
    }


def build_events(p, players):
    E = p['episodes']
    teams = {int(k): v for k, v in p['teams'].items()}
    tag = {'DEX': None, 'HIL': None}
    for k, v in E.items():
        if v.get('team') is not None:
            tag[k.split('|')[0]] = v['team']
    passes, events = [], []
    for t, tid in tag.items():
        tname = teams.get(tid)
        # passes: all + completed ids
        ok = set(E.get(f'{t}|125|green', {}).get('ids') or [])
        for r in ep_rows(E, f'{t}|125|all'):
            passes.append(episode(r, tname, tid, players, accurate=(r['id'] in ok)))
        for k, v in E.items():
            parts = k.split('|')
            if parts[0] != t or parts[-1] != 'all':
                continue
            lex = parts[-2]
            if lex == '125':
                continue
            sub = parts[1] if len(parts) == 4 else None  # 'ent' / 'brk'
            name = ACTION.get(lex, lex)
            method = None
            if sub:
                name = 'entry' if sub == 'ent' else 'breakout'
                method = METHOD.get(lex, lex)
                # method-split sets are separate records, kept as <name>_by_method
                name += '_by_method'
            ok = set(E.get(k.replace('|all', '|green'), {}).get('ids') or [])
            has_green = k.replace('|all', '|green') in E
            for r in v.get('rows') or []:
                events.append({'action': name, **episode(r, tname, tid, players, accurate=(r['id'] in ok) if has_green else None, method=method)})
    passes.sort(key=lambda r: (r['period'], r['t']))
    events.sort(key=lambda r: (r['action'], r['period'], r['t']))
    return passes, events


def check(p, shots, passes, events, players):
    q = {'status': 'validated', 'warnings': []}
    box = p['box']
    teams = {int(k): v for k, v in p['teams'].items()}
    names = {v: k for k, v in teams.items()}
    # goals vs score
    goals = {p['match']['home']: 0, p['match']['away']: 0}
    for s in shots:
        if s['outcome'] == 'goal':
            goals[s['team']] = goals.get(s['team'], 0) + 1
    q['goalsByTeam'] = goals
    q['scoreExpected'] = {p['match']['home']: p['match']['hs'], p['match']['away']: p['match']['as']}
    if goals != q['scoreExpected']:
        q['status'] = 'check'; q['warnings'].append('goals in shot map differ from score')
    # shots on goal vs goalie shots against (box.goalies: [team, headers, rows])
    sog = {p['match']['home']: 0, p['match']['away']: 0}
    for s in shots:
        if s['outcome'] in ('goal', 'on_goal'):
            sog[s['team']] = sog.get(s['team'], 0) + 1
    q['shotsOnGoalByTeam'] = sog
    gk = {}
    for t in box['goalies']:
        hdr = [h.split('~')[-1] for h in t['headers']]
        for r in t['rows']:
            try:
                gk[t['team']] = gk.get(t['team'], 0) + int(r[hdr.index('SA')])
            except Exception:
                pass
    q['goalieShotsAgainst'] = gk   # keyed by the goalie's team (shots faced)
    for team, n in sog.items():
        opp = [x for x in gk if x != team]
        if opp and gk[opp[0]] != n:
            q['warnings'].append(f'{team} SOG {n} vs opposing goalie SA {gk[opp[0]]}')
    # passes vs box-score pass totals
    pb = {}
    for t in box['skaters']:
        hdr = [h.replace('\n', '~') for h in t['headers']]
        try:
            i = hdr.index('Passes~P')
        except ValueError:
            continue
        for r in t['rows']:
            try:
                pb[t['team']] = pb.get(t['team'], 0) + int(r[i].split('~')[0])
            except Exception:
                pass
    pe = {}
    for r in passes:
        pe[r['team']] = pe.get(r['team'], 0) + 1
    q['passEpisodesByTeam'] = pe
    q['passBoxScoreByTeam'] = pb
    for team in pe:
        if pb.get(team) is not None and pb[team] != pe[team]:
            q['warnings'].append(f'{team} pass episodes {pe[team]} vs box score {pb[team]}')
    q['counts'] = {'shots': len(shots), 'passes': len(passes), 'events': len(events)}
    q['passesWithEnd'] = sum(1 for r in passes if r['endX'] is not None)
    q['passAccurate'] = sum(1 for r in passes if r.get('accurate'))
    q['nullShotXg'] = sum(1 for s in shots if s['xg'] is None)
    return q


def main(path):
    p, raw = load_packet(path)
    C = calls_by_proc(p)
    players = build_players(C, p)
    shots = build_shots(C, players)
    passes, events = build_events(p, players)
    q = check(p, shots, passes, events, players)
    mid = p['matchId']
    sha = hashlib.sha256(raw).hexdigest()
    rev = sha[:16]
    d = os.path.join(OUT_ROOT, str(mid), rev)
    os.makedirs(d, exist_ok=True)
    with gzip.open(os.path.join(d, 'raw.json.gz'), 'wt') as f:
        json.dump(p, f)
    def w(name, obj):
        json.dump(obj, open(os.path.join(d, name), 'w'), separators=(',', ':'))
    w('shots.json', shots); w('passes.json', passes); w('events.json', events)
    units = [unwrap(c) for c in C.get('scout_uni_match_units_stat', [])]
    w('lines.json', units)
    w('box.json', {'pages': p['box'], 'playerStats': {str(c['params'].get('_p_is_gk')): unwrap(c) for c in C.get('scout_uni_match_players_stat', [])}})
    w('quality.json', q)
    w('manifest.json', {'schemaVersion': 1, 'source': 'hudl-instat', 'matchId': mid, 'match': p['match'], 'teams': p['teams'],
                        'sourceSha256': sha, 'capturedAt': p['capturedAt'], 'ingestedAt': datetime.datetime.utcnow().isoformat() + 'Z',
                        'status': q['status']})
    json.dump({'matchId': mid, 'rev': rev}, open(os.path.join(OUT_ROOT, str(mid), 'latest.json'), 'w'))
    print(json.dumps(q, indent=1))
    print('wrote', d)


if __name__ == '__main__':
    main(sys.argv[1])
