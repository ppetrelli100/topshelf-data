#!/usr/bin/env python3
"""Ingest in-page deep captures (hub_extras/inbox/deep_<gameId>.json, schema 2: gzip+base64 columnar events + shotIds + summary)
into hub_deep/games/<gameId>/<rev>/ using tpe_deep_pull.convert (validates both teams against the portal summary).
Usage: python3 tools/tpe_deep_ingest.py hub_extras/inbox/deep_*.json"""
import sys, os, json, gzip, base64, datetime
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import tpe_deep_pull as D
P = D.P
for f in sys.argv[1:]:
    B = json.load(open(f))
    for b in (B if isinstance(B, list) else [B]):
        p = json.loads(gzip.decompress(base64.b64decode(b['data'], validate=True)))
        keys = p['eventKeys']; ev = [dict(zip(keys, r)) for r in p['events']]; ids = set(p['shotIds'])
        cap = dict(events=ev, shots=[e for e in ev if e['id'] in ids], summary=p['summary'])
        passes, q = D.convert(cap, p['gameId'], p['teamId'], p.get('shootout'))
        raw = D.dump(dict(schemaVersion=1, gameId=p['gameId'], events=cap['events'], shots=cap['shots'], summary=cap['summary']))
        rev = D.sha(raw); base = P('hub_deep') / 'games' / str(p['gameId']) / rev[:16]
        files = {'raw.json.gz': gzip.compress(raw, mtime=0), 'shots.json': D.dump(cap['shots']), 'passes.json': D.dump(passes), 'summary.json': D.dump(cap['summary']), 'quality.json': D.dump(q)}
        for n, c in files.items(): D.write(base / n, c)
        D.write(base / 'manifest.json', D.dump(dict(schemaVersion=1, gameId=p['gameId'], teamId=p['teamId'], sourceSha256=rev, capturedAt=datetime.datetime.now(datetime.timezone.utc).isoformat(), status=q['status'], files={n: dict(bytes=len(c), sha256=D.sha(c)) for n, c in files.items()})))
        if p.get('players'): D.write(P('hub_deep') / 'games' / str(p['gameId']) / 'players.json', D.dump(p['players']))  # [playerId, name, position, jersey]
        D.write(P('hub_deep') / 'games' / str(p['gameId']) / 'latest.json', D.dump(dict(gameId=p['gameId'], revision=rev[:16], status=q['status'])))
        print(p['gameId'], q['status'], rev[:16], {n: len(c) for n, c in files.items()})
