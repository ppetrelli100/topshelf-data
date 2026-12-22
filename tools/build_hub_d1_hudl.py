#!/usr/bin/env python3
"""build_hub_d1_hudl.py -- Hudl twin of build_hub_d1.py. Writes hub/hub_d1_hudl.json and hub_d1_hudl_ps.json in the same
shape, from hub_hudl.json only (never mixed with TPE). Usage: python3 tools/build_hub_d1_hudl.py [REPO_DIR]"""
import json, re, os, sys, datetime
import numpy as np, pandas as pd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import d1_metrics as dm
R = sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
J = lambda p: json.load(open(os.path.join(R, p), encoding='utf-8'))
master = {r['PersonKey']: r for r in J('master.json')}
commits = {r['personkey']: r for r in J('commits.json')}
d3 = {r['personkey']: r for r in J('commits_d3.json')}
d1 = J('d1.json'); d1tier = {k: int(v['tier']) for k, v in d1.items()}
norm = lambda s: re.sub(r'[^a-z]', '', (s or '').lower()); d1n = {norm(k): k for k in d1}
meta = J('hub/hub_meta.json'); hh = J('hub/hub_hudl.json')
S = pd.DataFrame(hh['rows'], columns=hh['header'])
S['season'] = S.si.map(lambda i: hh['seasons'][i]); S['team'] = S.ti.map(lambda i: hh['teams'][i])
S['hubpos'] = S['pos']
# extra box-score columns (hub_hudl_ext.json, from full captures): joined to the player's biggest row of that season
EXT = J('hub/hub_hudl_ext.json'); EC = EXT['cols']
ext = {(r[0], r[1]): r for r in EXT['rows']}
S['ext'] = None; S['egp'] = 0; S['tm'] = None; TC = EXT['team_cols']
for ix in S.sort_values('gp', ascending=False).drop_duplicates(['pk', 'season']).index:
    e = ext.get((S.at[ix, 'pk'], S.at[ix, 'season']))
    if e is not None and e[2] >= 5: S.at[ix, 'ext'] = e[3]; S.at[ix, 'egp'] = e[2]; S.at[ix, 'tm'] = e[4]
def level(t):
    mm = re.search(r'U\s?(\d\d)|(\d\d)\s?U', str(t))
    if not mm: return 3
    n = int(mm.group(1) or mm.group(2)); return 0 if n in (14, 15) else 1 if n in (16, 17, 18) else 2 if n in (19, 22) else 3
S['lvl'] = S.team.map(level)
S5 = S[(S.gp >= 5) & S['pos'].isin(['F', 'D'])].copy(); S5['tpos'] = S5['pos']
GROUPS = ['none', 'D3/other', 'T4', 'T3', 'T2', 'T1']
def outcome(pk):
    c = commits.get(pk)
    if c:
        t = str(c.get('Tier')).strip(); col = c.get('College')
        t = int(t) if t in ('1', '2', '3', '4') else d1tier.get(d1n.get(norm(col)))
        return ('T%d' % t) if t else None
    col = master.get(pk, {}).get('College')
    if col and norm(col) in d1n: return 'T%d' % d1tier[d1n[norm(col)]]
    if pk in d3 or col: return 'D3/other'
    return 'none'

def metrics(df):
    toi = df.toi_seconds.replace(0, np.nan); gp = df.gp.replace(0, np.nan); nz = lambda s: s.replace(0, np.nan)
    M = pd.DataFrame(index=df.index); p20 = lambda x: x / toi * 1200
    M['TOI per game (min)'] = toi / gp / 60; M['Shifts per game'] = df.shifts / gp; M['Avg shift length (s)'] = toi / nz(df.shifts)
    M['PP TOI share %'] = df.pp_toi_seconds / toi * 100; M['PK TOI share %'] = df.pk_toi_seconds / toi * 100
    ast = (df.points_hudl - df.goals_hudl).clip(lower=0)
    M['Points /20'] = p20(df.points_hudl); M['Points per game'] = df.points_hudl / gp; M['Goals /20'] = p20(df.goals_hudl); M['Assists /20'] = p20(ast)
    M['Plus-minus /20'] = p20(df.plus_minus)
    M['SOG /20'] = p20(df.shots_on_goal); M['Shot attempts /20'] = p20(df.shot_attempts); M['xG /20'] = p20(df.xg_hudl)
    M['SOG per attempt %'] = df.shots_on_goal / nz(df.shot_attempts) * 100
    M['Shooting % (goals/SOG)'] = df.goals_hudl / nz(df.shots_on_goal) * 100
    M['xG per shot attempt'] = df.xg_hudl / nz(df.shot_attempts)
    M['Goals minus xG /20'] = p20(df.goals_hudl - df.xg_hudl)
    M['Blocked shots /20'] = p20(df.blocked_shots)
    M['Penalties /20'] = p20(df.penalties); M['Penalty minutes /20'] = p20(df.pim_seconds / 60)
    M['Faceoffs /20'] = p20(df.faceoffs_won + df.faceoffs_lost)
    M['Faceoff %'] = df.faceoffs_won / nz(df.faceoffs_won + df.faceoffs_lost) * 100
    M['Corsi share %'] = df.corsi_for / nz(df.corsi_for + df.corsi_against) * 100
    M['Fenwick share %'] = df.fenwick_for / nz(df.fenwick_for + df.fenwick_against) * 100
    M['On-ice attempts for /20'] = p20(df.corsi_for); M['On-ice attempts against /20'] = p20(df.corsi_against)
    M['On-ice xGF /20'] = p20(df.xg_on_ice_for); M['On-ice xGA /20'] = p20(df.xg_on_ice_against)
    M['On-ice xG share %'] = df.xg_on_ice_for / nz(df.xg_on_ice_for + df.xg_on_ice_against) * 100
    M['On-ice xG diff /20'] = p20(df.xg_on_ice_for - df.xg_on_ice_against)
    M['Player share of on-ice xGF %'] = df.xg_hudl / nz(df.xg_on_ice_for) * 100
    col = lambda n, j: pd.Series([x[EC.index(n)][j] if isinstance(x, list) else np.nan for x in df.ext], index=df.index, dtype=float)
    s_ = lambda n: col(n, 0).where(col(n, 1) > 0); r20 = lambda n: s_(n) / nz(col(n, 1)) * 1200
    M['Scoring chances /20'] = r20('Scoring chances - total')
    M['Scoring chance conversion %'] = s_('Scoring chances - scored') / nz(s_('Scoring chances - total')) * 100
    M['Inner slot shots /20'] = r20('Inner slot shots - total')
    M['Inner slot share of shots %'] = s_('Inner slot shots - total') / nz(s_('Inner slot shots - total') + s_('Outer slot shots - total')) * 100
    M['5v5 shots /20'] = r20('Shots 5 v 5'); M['Power play shots /20'] = r20('Power play shots')
    M['Primary assists /20'] = r20('First assist'); M['Secondary assists /20'] = r20('Second assist'); M['Penalties drawn /20'] = r20('Penalties drawn')
    M['Blocked shots from slot /20'] = r20('Blocked shots from the slot'); M['Puck retrievals after shots /20'] = r20('Puck retrievals after shots'); M['Hits /20'] = r20('Hits')
    att = s_('Playing in attack'); dfn = s_('Playing in defense')
    M['Attack zone time share %'] = att / nz(att + dfn) * 100
    M['Puck control time (s) /20'] = r20('Puck control time')
    t_ = lambda n: pd.Series([x[TC.index(n)] if isinstance(x, list) else np.nan for x in df.tm], index=df.index, dtype=float)
    on, game = t_('toi'), t_('game'); off = game - on
    M['Ice time share %'] = on / nz(game) * 100
    M['Power-play share %'] = t_('pp') / nz(t_('team_pp')) * 100
    M['Penalty-kill share %'] = t_('sh') / nz(t_('team_sh')) * 100
    cf, ca, xf, xa = t_('cf_on'), t_('ca_on'), t_('cf_off'), t_('ca_off')
    M['Shot share, on vs off'] = (cf / nz(cf + ca) - xf / nz(xf + xa)) * 100
    M['Attempts against /20, on vs off'] = ca / nz(on) * 1200 - xa / nz(off) * 1200
    M['Pass accuracy %'] = t_('pass_ok') / t_('passes').where(t_('passes') >= 10) * 100
    M['Puck battle win %'] = t_('battles_won') / t_('battles').where(t_('battles') >= 10) * 100
    return M.replace([np.inf, -np.inf], np.nan)
SHOT, BOX, ON, DEF, USE = 'Shot & chance generation', 'Box score', 'On-ice results (team-influenced)', 'Defensive actions', 'Usage'
def cat_of(l):
    if l in ('TOI per game (min)', 'Shifts per game', 'Avg shift length (s)', 'PP TOI share %', 'PK TOI share %'): return USE
    if l in ('Primary assists /20', 'Secondary assists /20', 'Penalties drawn /20', 'Puck control time (s) /20'): return BOX
    if l in ('Blocked shots from slot /20', 'Puck retrievals after shots /20', 'Hits /20'): return DEF
    if l in ('Points /20', 'Points per game', 'Goals /20', 'Assists /20', 'Plus-minus /20', 'Faceoff %', 'Faceoffs /20'): return BOX
    if l in ('Blocked shots /20', 'Penalties /20', 'Penalty minutes /20'): return DEF
    if l.startswith(('Corsi', 'Fenwick', 'On-ice', 'Attack zone', 'Shot share', 'Attempts against')): return ON
    return SHOT
LOWER = {'On-ice attempts against /20', 'On-ice xGA /20', 'Penalties /20', 'Penalty minutes /20', 'Attempts against /20, on vs off'}
# Recommended ("key") metrics by position, grouped the way the tab shows them. Metrics not listed keep the general categories.
TRUST = "Coach's trust"
KEYSET = {
    'F': [('Combined score', ['Combined D1 score (0-100)']), (TRUST, ['Power-play share %', 'Ice time share %']),
          ('Creating shots', ['Shot attempts /20', 'SOG /20', 'xG /20', 'Scoring chances /20']),
          ('Winning it back', ['Puck retrievals after shots /20']), ('Production', ['Points /20', 'Goals /20', 'Primary assists /20']),
          ('Driving play (team-influenced)', ['Shot share, on vs off', 'Corsi share %'])],
    'D': [('Combined score', ['Combined D1 score (0-100)']), (TRUST, ['Ice time share %', 'Power-play share %', 'Penalty-kill share %']),
          ('Driving play (team-influenced)', ['Attack zone time share %', 'Shot share, on vs off']),
          ('Shot suppression (team-influenced)', ['Attempts against /20, on vs off', 'On-ice attempts against /20']),
          ('Offense', ['Puck retrievals after shots /20', 'SOG /20', 'Points /20']),
          ('Limited data', ['Pass accuracy %', 'Puck battle win %'])]}
def meta_for(pos, labels):
    key = {l: c for c, ls in KEYSET[pos] for l in ls}
    assert set(key) <= set(labels), set(key) - set(labels)
    return [{'label': l, 'cat': key.get(l) or cat_of(l), 'dir': -1 if l in LOWER else 1, 'ours': l in key} for l in labels]
def grad_of(pk):
    mr = master.get(pk) or {}
    g = mr.get('Grad') or (mr.get('BirthYr') + 18 if mr.get('BirthYr') else None)
    return int(g) if g else 0
# Combined D1 score: fixed metric set per position, weights fit (logistic, D1 vs not, classes 2024-27) on full-detail rows,
# shown as a 0-100 percentile among same season, level and position. Missing when any input is missing.
COMBO = 'Combined D1 score (0-100)'
INPUTS = {'F': ['Points /20', 'Scoring chances /20', 'Puck retrievals after shots /20', 'Corsi share %', 'Ice time share %'],
          'D': ['Points /20', 'Puck retrievals after shots /20', 'Attack zone time share %', 'Ice time share %']}
def cells(df): return df[['season', 'lvl', 'tpos']].astype(str).agg('|'.join, axis=1)
def logit(X, y, l=1.0):
    X = np.c_[np.ones(len(X)), X]; w = np.zeros(X.shape[1]); P = np.eye(X.shape[1]) * l; P[0, 0] = 0
    for _ in range(40):
        p = 1 / (1 + np.exp(-X @ w)); w += np.linalg.solve((X * (p * (1 - p))[:, None]).T @ X + P, X.T @ (y - p) - P @ w)
    return w
def fit_combo(M, df):
    fit = {}
    for pos, cols in INPUTS.items():
        rows = (df.tpos == pos) & M[cols].notna().all(axis=1); X = M.loc[rows, cols]; key = cells(df[rows])
        g = X.groupby(key); n = g[cols[0]].transform('count'); mu = g.mean(); sd = g.std().replace(0, np.nan)
        ok = set(key[n >= 15]); mu = mu.loc[sorted(ok)]; sd = sd.loc[sorted(ok)]
        Z = ((X - g.transform('mean')) / g.transform('std').replace(0, np.nan))[n >= 15].dropna()
        lab = pd.Series({i: outcome(df.at[i, 'pk']) for i in Z.index}); grad = pd.Series({i: grad_of(df.at[i, 'pk']) for i in Z.index})
        tr = lab.notna() & (lab != 'D3/other') & grad.between(2024, 2027)
        w = logit(Z[tr].values, (lab[tr] != 'none').astype(float).values)
        lin = pd.Series(w[0] + Z.values @ w[1:], index=Z.index); ref = {k: np.sort(v.values) for k, v in lin.groupby(key.loc[Z.index])}
        fit[pos] = (mu, sd, w, ref)
        print(pos, 'combined score: fit on', int(tr.sum()), 'players; weights', dict(zip(cols, np.round(w[1:], 2))))
    return fit
def add_combo(M, df, fit):
    out = pd.Series(np.nan, index=M.index)
    for pos, cols in INPUTS.items():
        mu, sd, w, ref = fit[pos]; key = cells(df); rows = (df.tpos == pos) & key.isin(mu.index) & M[cols].notna().all(axis=1)
        Z = (M.loc[rows, cols] - mu.loc[key[rows]].values) / sd.loc[key[rows]].values
        lin = w[0] + Z.values @ w[1:]
        for i, k, v in zip(Z.index, key[rows], lin):
            if v == v: out.at[i] = round(100 * (np.searchsorted(ref[k], v, 'left') + np.searchsorted(ref[k], v, 'right')) / 2 / len(ref[k]), 1)
    M.insert(0, COMBO, out)
    return M
MF = metrics(S5); FIT = fit_combo(MF, S5); MF = add_combo(MF, S5, FIT); LABELS = list(MF.columns)
def lens(M, ref, col):
    key = col[['season', 'lvl', 'tpos']].astype(str).agg('|'.join, axis=1); tk = col[['season', 'ti', 'tpos']].astype(str).agg('|'.join, axis=1)
    Z = pd.DataFrame(index=M.index); W = pd.DataFrame(index=M.index)
    for c in M.columns:
        x = M[c]; mu = x.groupby(key).transform('mean'); sd = x.groupby(key).transform('std'); n = x.groupby(key).transform('count')
        Z[c] = np.where(n >= 15, (x - mu) / sd.replace(0, np.nan), np.nan)
        tn = x.groupby(tk).transform('count'); tm = (x.groupby(tk).transform('sum') - x) / (tn - 1).replace(0, np.nan)
        W[c] = np.where((tn >= 5) & (n >= 15), (x - tm) / sd.replace(0, np.nan), np.nan)
    return Z, W
ZF, WF = lens(MF, None, S5)
best = S5.assign(has=S5.egp > 0).sort_values(['pk', 'has', 'gp', 'si'], ascending=[True, False, False, False]).groupby('pk').head(1)
sig = lambda v: None if v is None or v != v else float('%.4g' % v)
r2 = lambda v: None if v != v else round(float(v), 2)
tier_schools = {'T%d' % t: sorted(k for k, v in d1tier.items() if v == t) for t in (1, 2, 3, 4)}
LV = ['14U/U15', '16U/U18', '19U/U22', 'Other']
out = {'meta': {'tierSchools': tier_schools, 'built': datetime.date.today().isoformat(), 'groups': GROUPS, 'levels': LV, 'seasons': hh['seasons'], 'note': 'Hudl only.', 'catOrder': {p: [c for c, _ in KEYSET[p]] for p in 'FD'}},
       'metrics': {'F': meta_for('F', LABELS), 'D': meta_for('D', LABELS), 'G': []}, 'rows': {'F': [], 'D': [], 'G': []}}
pos_of = lambda pk, hp: (master.get(pk) or {}).get('Position') if (master.get(pk) or {}).get('Position') in ('F', 'D', 'G') else hp
for idx, r in best.iterrows():
    mr = master.get(r.pk)
    if not mr: continue
    pos = pos_of(r.pk, r.hubpos); grad = grad_of(r.pk); g = outcome(r.pk)
    if pos not in ('F', 'D') or not (2024 <= grad <= 2028) or not g: continue
    out['rows'][pos].append([mr.get('Name') or r.pk, r.pk, grad, GROUPS.index(g), int(r.lvl), int(r.si), int(r.gp)] + [sig(MF.at[idx, l]) for l in LABELS] + [r2(ZF.at[idx, l]) for l in LABELS] + [r2(WF.at[idx, l]) for l in LABELS])
for p in 'FD': out['rows'][p].sort(key=lambda x: x[0])
Sall = S[S.tpos_all.isin(['F', 'D'])] if 'tpos_all' in S else S[S['pos'].isin(['F', 'D'])]
Sall = Sall.assign(tpos=Sall['pos'])
MA = add_combo(metrics(Sall), Sall, FIT); CODE = {'F': 0, 'D': 1, 'G': 2}; pl, players, rows = {}, [], []
for idx, r in Sall.iterrows():
    if r.pk not in pl:
        pl[r.pk] = len(players)
        players.append([(master.get(r.pk) or {}).get('Name') or r['name'], r.pk, CODE.get(pos_of(r.pk, r.hubpos), 0), grad_of(r.pk)])
    rows.append([pl[r.pk], int(r.si), int(r.ti), CODE[r['pos']], int(r.lvl), int(r.gp)] + [sig(MA.at[idx, l]) for l in LABELS])
psout = {'meta': {'built': out['meta']['built'], 'seasons': hh['seasons'], 'teams': hh['teams'], 'levels': LV, 'metrics': {'F': LABELS, 'D': LABELS, 'G': []}}, 'players': players, 'rows': rows}
for name, obj in (('hub_d1_hudl.json', out), ('hub_d1_hudl_ps.json', psout)):
    p = os.path.join(R, 'hub', name); json.dump(obj, open(p, 'w', encoding='utf-8'), separators=(',', ':'), ensure_ascii=False); print(name, os.path.getsize(p))
for p in 'FD':
    c = [sum(1 for x in out['rows'][p] if x[3] == i and x[2] <= 2026) for i in range(6)]; print(p, 'classes 2024-26', dict(zip(GROUPS, c)))
