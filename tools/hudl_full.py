#!/usr/bin/env python3
"""Full-column Hudl store: hub_hudl_full/games/<matchId>.json.gz, one file per match.

Separate from hub/: nothing existing is read for output, changed or indexed by it. Sources are the raw captures
(hub_extras/captures, hub_deep_hudl/*/*/box.json), which are never modified.
Rules: columns are kept by Hudl's own header ("label~code"), values as Hudl's text, "-" -> null (Hudl uses "-" both
for zero and for not tracked, so read 'tracking' before treating null as 0); a stored match is only replaced by a
capture with at least as many filled cells; reruns write identical bytes. Never combined with TPE.
Usage: python3 tools/hudl_full.py [REPO_DIR] [--dry-run]"""
import sys, os, json, glob, gzip, re, collections
args = [a for a in sys.argv[1:] if not a.startswith('--')]
R = args[0] if args else os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DRY = '--dry-run' in sys.argv
OUT = os.path.join(R, 'hub_hudl_full', 'games')
GROUPS = {'passing': 'Passes', 'puck_touches': 'Puck touches', 'puck_battles': 'Puck battles', 'takeaways': 'Takeaways',
          'puck_losses': 'Puck losses', 'entries': 'Entries', 'breakouts': 'Breakouts', 'scoring_chances': 'Scoring chances - total'}

def captures():
    for f in sorted(glob.glob(os.path.join(R, 'hub_extras', 'captures', '*.json'))):
        o = json.load(open(f, encoding='utf-8'))
        if not isinstance(o, dict): continue
        if isinstance(o.get('games'), dict): o = o['games']
        if o and all(str(k).isdigit() for k in o):
            for k, v in o.items(): yield str(k), v, v.get('meta') or {}, f
        elif 'skaters' in o and 'match' in o:
            yield str(o['match']), o, o.get('meta') or {}, f
    for f in sorted(glob.glob(os.path.join(R, 'hub_deep_hudl', 'games', '*', '*', 'box.json'))):
        d = os.path.dirname(f); m = json.load(open(os.path.join(d, 'manifest.json'), encoding='utf-8'))
        yield str(m['matchId']), json.load(open(f, encoding='utf-8'))['pages'], m.get('match') or {}, f

def tables(lst):
    out = []
    for t in lst or []:
        if not isinstance(t, dict) or not t.get('rows'): continue
        head = t['headers']; keep = [i for i, h in enumerate(head) if i and h]
        players = []
        for r in t['rows']:
            if len(r) > 1 and any(str(x).strip() in ('TOI', 'POS') for x in r[1:3]): continue   # a repeated header row inside the table
            jersey, _, name = str(r[0]).rpartition('~')
            players.append([jersey, name] + [None if i >= len(r) or str(r[i]).strip() in ('', '-') else str(r[i]).strip() for i in keep])
        out.append({'team': t.get('team') or head[0], 'columns': ['jersey', 'name'] + [head[i] for i in keep], 'players': players})
    return out

def filled(g):
    return sum(v is not None for k in ('skaters', 'goalies') for t in g[k] for p in t['players'] for v in p[2:])

best = {}; seen = collections.Counter(); skipped = []
for mid, v, meta, src in captures():
    g = {'schema': 1, 'source': 'hudl', 'match': int(mid), 'meta': meta, 'capture': os.path.relpath(src, R),
         'skaters': tables(v.get('skaters')), 'goalies': tables(v.get('goalies'))}
    # only tables with the full box score count (a basic ~35-column grab is not stored here)
    if not g['skaters'] or any(len(t['columns']) < 100 for t in g['skaters']):
        skipped.append((mid, g['capture'])); continue
    seen[mid] += 1
    if mid not in best or filled(g) >= filled(best[mid]): best[mid] = g

def tracking(g):
    res = {}
    for key, label in GROUPS.items():
        hit = False
        for t in g['skaters']:
            idx = [i for i, c in enumerate(t['columns']) if c.split('~')[0] == label]
            hit = hit or any(p[i] not in (None, '0') for i in idx for p in t['players'])
        res[key] = hit
    return res

wrote = kept = 0; bad = []; track = collections.Counter(); size = 0; rows = 0
if not DRY: os.makedirs(OUT, exist_ok=True)
for mid, g in sorted(best.items()):
    g['tracking'] = tracking(g)
    for k, v in g['tracking'].items(): track[k] += v
    rows += sum(len(t['players']) for t in g['skaters'])
    goals = []
    for t in g['skaters']:
        i = next(i for i, c in enumerate(t['columns']) if c.split('~')[0] == 'Goals')
        goals.append(sum(int(p[i] or 0) for p in t['players']))
    hs, as_ = g['meta'].get('hs'), g['meta'].get('as')
    if len(goals) == 2 and hs is not None and sorted(goals) != sorted([int(hs), int(as_)]): bad.append((mid, goals, hs, as_))
    if len(goals) != 2: bad.append((mid, 'one team table only', goals))
    blob = gzip.compress(json.dumps(g, separators=(',', ':'), ensure_ascii=False, sort_keys=True).encode(), 9, mtime=0)
    size += len(blob)
    p = os.path.join(OUT, mid + '.json.gz')
    if os.path.exists(p):
        old = json.loads(gzip.decompress(open(p, 'rb').read()))
        if filled(old) > filled(g): kept += 1; continue
        if open(p, 'rb').read() == blob: kept += 1; continue
    if not DRY: open(p, 'wb').write(blob)
    wrote += 1
print('matches %d, skater rows %d, written %d, unchanged %d, %.2f MB (%.1f KB a match)' % (len(best), rows, wrote, kept, size / 1e6, size / 1e3 / max(1, len(best))))
print('captured more than once:', sum(n > 1 for n in seen.values()), '| not full-column, left out:', len(skipped))
print('tracked (matches):', dict(track))
print('goal check failures:', len(bad), bad[:8])
