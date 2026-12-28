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
