#!/usr/bin/env python3
"""Compare a Hudl deep capture (hub_deep_hudl) with the TPE deep capture (hub_deep) of the same game.

Usage: python3 tools/hudl_vs_tpe_compare.py <hudl match id> <tpe game id> <HudlTeamName=tpeTeamId> ...
Example: python3 tools/hudl_vs_tpe_compare.py 2315627 178491 "HS Dexter Southfield Upper School=9951" "The Hill School Girls Hockey=5578"

Method
- Clocks differ: TPE 'time' is the period clock in tenths of a second; Hudl 's' is elapsed seconds that run through
  stoppages. Both feeds log every faceoff, and faceoff counts agree per period, so faceoffs are the anchors: a Hudl time
  is converted as  tpe_time = tpe_faceoff + (hudl_s - hudl_faceoff) * 10  from the latest faceoff before it.
- Shots are paired one-to-one (same team, same period, within 6 s). Passes are paired one-to-one on time (4 s) AND place (6 m).
- Place: Hudl x,y are metres on a 60 x 26 rink (centre 30,13); TPE x,y are centimetres from centre. The per-team axis signs that
  fit best are found by trying all four flips and keeping the one that pairs the most passes.
Writes comparison.json next to the Hudl store files.
"""
import bisect, collections, glob, gzip, json, os, sys
import numpy as np

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')


def latest(root, gid):
    base = os.path.join(root, 'games', str(gid))
    lj = os.path.join(base, 'latest.json')
    if os.path.exists(lj):
        j = json.load(open(lj))
        return os.path.join(base, j.get('rev') or j['revision'])
    return [d for d in glob.glob(os.path.join(base, '*')) if os.path.isdir(d)][0]


def greedy(cands):
    cands.sort(key=lambda c: c[0])
    ua, ub, out = set(), set(), []
    for c in cands:
        _, i, j = c[:3]
        if i in ua or j in ub:
            continue
        ua.add(i); ub.add(j); out.append(c)
    return out, ua, ub


def main(mid, gid, teams):
    TEAM = dict(t.rsplit('=', 1) for t in teams)
    TEAM = {k: int(v) for k, v in TEAM.items()}
    hd = latest(os.path.join(ROOT, 'hub_deep_hudl'), mid)
    td = latest(os.path.join(ROOT, 'hub_deep'), gid)
    H = json.load(open(os.path.join(hd, 'shots.json')))
    HP = json.load(open(os.path.join(hd, 'passes.json')))
    HE = json.load(open(os.path.join(hd, 'events.json')))
    box = json.load(open(os.path.join(hd, 'box.json')))
    P = json.load(gzip.open(os.path.join(hd, 'raw.json.gz'), 'rt'))
    raw = json.load(gzip.open(os.path.join(td, 'raw.json.gz'), 'rt'))
    T = json.load(open(os.path.join(td, 'shots.json')))
    ev = raw['events']
    TP = [e for e in ev if e['eventType'] == 'PASS']
    tag = {}
    for k, v in P['episodes'].items():
        tag[k.split('|')[0]] = v['team']
    # anchors
    anch = {}
    for per in (1, 2, 3, 4):
        t = sorted(e['time'] for e in ev if e['eventType'] == 'FACE_OFF' and e['period'] == per)
        h = sorted({r['s'] for k in P['episodes'] if k.endswith('|2985|all') for r in (P['episodes'][k].get('rows') or []) if r['h'] == per})
        anch[per] = (h, t)
    anchors_ok = all(len(h) == len(t) for h, t in anch.values())

    def tmap(per, s):
        h, t = anch[per]
        i = max(bisect.bisect_right(h, s) - 1, 0)
        return t[i] + (s - h[i]) * 10

    def hper(x):
        return x['period'] if isinstance(x['period'], int) else 4

    for s in H:
        s['_team'] = TEAM[s['team']]; s['_per'] = s['periodNum']; s['_t'] = tmap(s['_per'], s['t'])
    for s in T:
        s['_team'] = s['teamId']; s['_per'] = s['period']; s['_t'] = s['time']
    cands = []
    for i, a in enumerate(H):
        for j, b in enumerate(T):
            if a['_team'] == b['_team'] and a['_per'] == b['_per'] and abs(a['_t'] - b['_t']) <= 60:
                cands.append((abs(a['_t'] - b['_t']), i, j))
    sp, ua, ub = greedy(cands)

    def tout(s):
        if s['goal']: return 'goal'
        if s['eventType'] == 'SHOT_ATTEMPT_BLOCKED': return 'blocked'
        return 'on_goal' if s['shotOnGoal'] else 'miss'
    conf = collections.Counter((tout(T[j]), H[i]['outcome']) for _, i, j in sp)
    hx = np.array([H[i]['xg'] for _, i, j in sp]); tx = np.array([T[j]['xgValue'] for _, i, j in sp]) / 100
    X = np.array([[H[i]['x'], abs(T[j]['x'])] for _, i, j in sp]); a, b = np.polyfit(X[:, 1], X[:, 0], 1)
    shots = {
        'hudlAttempts': len(H), 'tpeAttempts': len(T), 'paired': len(sp),
        'tpeUnpaired': len(T) - len(ub), 'hudlOnly': len(H) - len(ua),
        'meanClockGapTenths': round(float(np.mean([d for d, *_ in sp])), 1),
        'outcomeAgree': sum(v for (x, y), v in conf.items() if x == y),
        'outcomeMatrix(TPE,Hudl)': {f'{k[0]}|{k[1]}': v for k, v in conf.items()},
        'hudlOnlyByOutcome': dict(collections.Counter(H[i]['outcome'] for i in range(len(H)) if i not in ua)),
        'hudlOnlyByTeam': dict(collections.Counter(H[i]['team'] for i in range(len(H)) if i not in ua)),
        'xgCorr': round(float(np.corrcoef(hx, tx)[0, 1]), 3), 'xgSumHudlPaired': round(float(hx.sum()), 2), 'xgSumTpePaired': round(float(tx.sum()), 2),
        'xgSumHudlOnly': round(sum(H[i]['xg'] for i in range(len(H)) if i not in ua), 2),
        'shotXFit': {'hudlM_per_tpeCm': round(float(a), 4), 'intercept': round(float(b), 2)},
    }
    # shooter identity: TPE playerId -> modal Hudl shooter
    mm = collections.defaultdict(collections.Counter)
    for _, i, j in sp:
        mm[T[j]['playerId']][H[i]['shooter']] += 1
    shots['shooterConsistency'] = f"{sum(c.most_common(1)[0][1] for c in mm.values())}/{len(sp)}"

    # passes
    for s in HP:
        s['_team'] = TEAM[s['team']]; s['_per'] = hper(s); s['_t'] = tmap(s['_per'], s['t'])
    for e in TP:
        e['_team'] = e['teamId']; e['_per'] = e['period']; e['_t'] = e['time']

    def run(team, fx, fy):
        c = []
        for i, a_ in enumerate(HP):
            if a_['_team'] != team: continue
            for j, b_ in enumerate(TP):
                if b_['_team'] != team or a_['_per'] != b_['_per']: continue
                dt = abs(a_['_t'] - b_['_t'])
                if dt > 40: continue
                ds = ((a_['x'] - (30 + fx * b_['x'] / 100)) ** 2 + (a_['y'] - (13 + fy * b_['y'] / 100)) ** 2) ** .5
                if ds <= 6:
                    c.append((dt / 10 + ds, i, j, dt, ds))
        return greedy(c)[0]
    flips, pp = {}, []
    for team in set(TEAM.values()):
        if not HP:
            continue
        best = max(((fx, fy) for fx in (1, -1) for fy in (1, -1)), key=lambda f: len(run(team, *f)))
        flips[team] = best; pp += run(team, *best)
    uah = {i for _, i, *_ in pp}; ubt = {j for _, _, j, *_ in pp}
    cc = collections.Counter((bool(TP[j]['successPass']), bool(HP[i]['accurate'])) for _, i, j, *_ in pp)
    pm = collections.defaultdict(collections.Counter)
    for _, i, j, *_ in pp:
        pm[TP[j]['playerId']][HP[i]['player']] += 1
    passes = {
        'hudlPasses': len(HP), 'tpePasses': len(TP), 'paired': len(pp), 'hudlUnpaired': len(HP) - len(pp), 'tpeUnpaired': len(TP) - len(pp),
        'hudlAccurate': sum(1 for p in HP if p['accurate']), 'tpeSuccess': sum(1 for e in TP if e['successPass']),
        'accuracyAgree': cc[(True, True)] + cc[(False, False)], 'accuracyMatrix(TPEsuccess,HudlAccurate)': {f'{k[0]}|{k[1]}': v for k, v in cc.items()},
        'medianClockGapTenths': float(np.median([p[3] for p in pp])) if pp else None, 'medianPlaceGapM': round(float(np.median([p[4] for p in pp])), 2) if pp else None,
        'axisFlipPerTpeTeam(fx,fy)': {str(k): v for k, v in flips.items()},
        'passerConsistency': f"{sum(c.most_common(1)[0][1] for c in pm.values())}/{len(pp)}",
        'tpeUnpairedFailed': sum(1 for j in range(len(TP)) if j not in ubt and not TP[j]['successPass']),
    }
    # other event counts
    S = raw['summary']
    cnt = lambda a: sum(1 for e in HE if e['action'] == a)
    other = {
        'faceoffs': {'hudlDistinct': len({(e['period'], e['t']) for e in HE if e['action'] == 'faceoff'}), 'hudlRowsBothTeams': cnt('faceoff'), 'tpe': sum(1 for e in ev if e['eventType'] == 'FACE_OFF')},
        'tpeSummaryShotsOnGoal(for,against)': [S['shotsOnGoal']['for'], S['shotsOnGoal']['against']],
        'tpeSummaryShotAttempts(for,against)': [S['shotAttempts']['for'], S['shotAttempts']['against']],
        'tpeGiveaways': sum(1 for e in ev if e.get('giveaway')), 'hudlPuckLosses': cnt('puck_loss'),
        'tpeTakeaways': sum(1 for e in ev if e.get('takeaway')), 'hudlPuckRecoveries': cnt('puck_recovery'),
        'tpeRecoveries': sum(1 for e in ev if e.get('recovery')),
        'hudlEntries': cnt('entry'), 'hudlBreakouts': cnt('breakout'),
    }
    out = {'hudlMatch': mid, 'tpeGame': gid, 'anchorsPerPeriodEqual': anchors_ok,
           'faceoffAnchors': {str(p): len(h) for p, (h, t) in anch.items()}, 'shots': shots, 'passes': passes, 'other': other}
    json.dump(out, open(os.path.join(hd, 'comparison.json'), 'w'), indent=1)
    print(json.dumps(out, indent=1))


if __name__ == '__main__':
    main(int(sys.argv[1]), int(sys.argv[2]), sys.argv[3:])
