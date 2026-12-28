import re, subprocess, tempfile, os
RX0, RX1, RCY = 318.174, 718.4, 267.6   # rink in page units: x range (200 ft), centre line
def _info(a):
    d = re.search(r' d="([^"]*)"', a)
    if not d or 'C' not in d.group(1): return None
    n = [float(x) for x in re.findall(r'-?\d+\.?\d*', d.group(1))]
    t = re.search(r'transform="matrix\(([^)]*)\)"', a); M = [float(x) for x in t.group(1).split(',')] if t else [1,0,0,1,0,0]
    P = [(M[0]*n[i]+M[2]*n[i+1]+M[4], M[1]*n[i]+M[3]*n[i+1]+M[5]) for i in range(0, len(n)-1, 2)]
    xs = [p[0] for p in P]; ys = [p[1] for p in P]; w = max(xs)-min(xs); h = max(ys)-min(ys)
    if not (6 <= w <= 26 and abs(w-h) < 1.5): return None
    f = re.search(r'fill="([^"]*)"', a); st = re.search(r'stroke="([^"]*)"', a)
    return ((min(xs)+max(xs))/2, (min(ys)+max(ys))/2, f.group(1) if f else None, bool(st))
def raw_dots(pdf):
    """[(team 'b'|'r', kind 0 on-goal|1 goal|2 pale(missed/blocked/deflected), x, y)] in page units (blue = home, red = away)."""
    with tempfile.TemporaryDirectory() as td:
        f = td + '/p.svg'
        subprocess.run(['pdftocairo', '-svg', '-f', '1', '-l', '1', pdf, f], check=True, capture_output=True)
        s = open(f, encoding='utf-8').read()
    defs = s[:s.index('</defs>')]; body = s[s.index('</defs>'):]
    src = {}
    for m in re.finditer(r'<g id="(source-\d+)"[^>]*>(.*?)</g>\s*</g>', defs, re.S):
        p = re.search(r'<path ([^>]*?)/>', m.group(2))
        if p:
            r = _info(p.group(1))
            if r: src[m.group(1)] = r
    out = []; stack = []
    col = lambda fill: 'b' if fill and fill.startswith('rgb(16.0') else 'r' if fill and fill.startswith('rgb(83.5') else None
    for m in re.finditer(r'<g ([^>]*)>|</g>|<path ([^>]*?)/?>|<use xlink:href="#(source-\d+)"([^>]*)/>', body):
        t = m.group(0)
        if t.startswith('<g'): stack.append(m.group(1))
        elif t == '</g>': stack.pop()
        else:
            masked = any('mask=' in g for g in stack)
            if m.group(2) is not None: r = _info(m.group(2)); x0 = y0 = 0
            else:
                r = src.get(m.group(3)); tr = re.search(r'matrix\(1, 0, 0, 1, (-?[\d.]+), (-?[\d.]+)\)', m.group(4) or '')
                if not r or not tr: continue
                x0, y0 = float(tr.group(1)), float(tr.group(2))
            if not r: continue
            c = col(r[2])
            if not c: continue
            out.append((c, 2 if masked else (1 if r[3] else 0), r[0]+x0, r[1]+y0))
    return out
def to_site(dots):
    """Per team, attacking zone with the goal at the top of a 400x426 image (same frame as the Hudl rink)."""
    res = {}
    for c in 'br':
        ds = [d for d in dots if d[0] == c]
        if not ds: res[c] = []; continue
        left = sum(d[2] for d in ds)/len(ds) < (RX0+RX1)/2
        out = []
        for _, k, x, y in ds:
            depth = ((x-(RX0+22)) if left else ((RX1-22)-x))/2.0         # feet out from the goal line
            lat = (y-RCY)/2.0
            xi = 200 + (-lat if left else lat)*4.69
            yi = 52 + depth*4.69
            out.append([k, round(xi), round(yi)])
        res[c] = out
    return res


# ---- shot events from the portal's shots API (preferred; the PDF is the fallback) -------------------------
# The portal's own /api/games/filtered_events/shots returns one JSON event per shot attempt with rink
# coordinates x (length) and y (width) centred on the rink, teamId, goal, shotOnGoal. Teams swap ends each
# period, so each event is rotated 180 degrees when it lies at the negative end so every team attacks +x.
# Calibrated against the PDF-derived dots of Dexter-BB&N 137797: 83 events vs 84 dots, mean offset 0.6 px (BB&N)
# and 2.1 px (Dexter, one unmatched dot). Constants are the least-squares fit: lateral 0.1335 px/unit, depth 0.1565 px/unit.
LAT_K, LAT_C, DEP_K, DEP_C = 0.1335, 200.3, -0.1565, 469.8

def from_events(events, home_id, away_id):
    """events: list of dicts from the shots API for ONE game (both teams). Returns {'h':[[t,x,y]], 'a':[...], 'goals':(h,a)}."""
    res = {'h': [], 'a': []}
    goals = [0, 0]
    for e in events:
        x, y = e['x'], e['y']
        if x < 0: x, y = -x, -y
        t = 1 if e.get('goal') else (0 if e.get('shotOnGoal') else 2)
        px, py = LAT_C + LAT_K * y, DEP_C + DEP_K * x
        side = 'h' if e['teamId'] == home_id else 'a' if e['teamId'] == away_id else None
        if side is None: continue
        res[side].append([t, int(round(px)), int(round(py))])
        if t == 1: goals[0 if side == 'h' else 1] += 1
    res['goals'] = tuple(goals)
    return res
