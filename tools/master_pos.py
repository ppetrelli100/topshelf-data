"""Position rule for every hub file: master.json wins over the platform's F/D (TPE and Hudl list many defenders as forwards).
Goalie rows keep the platform's classification, and only F/D are written, so skater and goalie stats never move between groups."""
import json, os

def apply(df, tsd, col, pk='pk', label=''):
    master = json.load(open(os.path.join(tsd, 'master.json'), encoding='utf-8'))
    fd = {r['PersonKey']: r['Position'] for r in master if r.get('Position') in ('F', 'D')}
    m = df[pk].map(fd)
    hit = m.notna() & (df[col] != 'G') & (df[col] != m)
    df.loc[hit, col] = m[hit]
    print('master position applied to %d player-game row(s)%s' % (int(hit.sum()), label))
    return df
