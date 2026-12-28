# NCAA D1 games (kept apart from hub/)

- Data lives in `ncaa/`; nothing in hub/, hub_extras/ or hub_deep/ reads or holds it. Platform coverage: nepsac repo PLATFORMS.md, section NCAA D1.
- Season: 2026-27 only for now.
- Base source Hudl (tournament page /instat/hockey/tournaments/3202, match links = game ids). Capture skaters + goalies of each match (133-column box score) as a list of
  {match, meta{date,competition,home,away,hs,as,periods}, skaters:[{team,headers,rows}], goalies:[...]} into `ncaa/captures/hudl_batch_<date>_<name>.json` (GitHub new-file paste).
- TPE for New Hampshire, Vermont, Providence (UConn likely) games: standard capture per game -> `ncaa/captures/tpe_game_<id>.json`
  ({gid, meta{date,home,away,homeId,awayId,hs,as}, feeds}); deep capture: run tools/tpe_deep_ingest.py from inside ncaa/, rename ncaa/hub_deep to ncaa/deep.
  passes.json is not kept (regenerate from raw.json.gz with tpe_deep_pull.convert).
- `python3 tools/build_ncaa.py` -> ncaa/games.json + ncaa/unmatched.csv. Names/positions from colrosters.json 2026-27. games[i].use says which copy counts
  (tpe over hudl); never add the two together.

## The NCAA D1 page (TPE/Hudl tab -> NCAA D1 sub-tab)
`python3 tools/build_ncaa.py` rebuilds ncaa/games.json and then ncaa/site/ (tools/build_ncaa_site.py), which the page reads through /data/ncaa/site/.
site/ncaa.html and site/ncaa_scout.js/.css were generated from nepsac's teams.html and scout.js so the two cards match; change both when a card changes.
Initial focus (user, Dec 27 2026): time on ice.

## Hudl shot maps (tested on match 2302520, Dec 27 2026)
- Capture with tools/ncaa_hudl_shots.js (same visit can follow the box-score capture). Name the file
  ncaa/captures/shots_hudl_<match>.json (not hudl_*, which build_ncaa.py reads as box scores).
- tools/build_ncaa_site.py turns them into the dots on the NCAA D1 page; goals are checked against the score.
