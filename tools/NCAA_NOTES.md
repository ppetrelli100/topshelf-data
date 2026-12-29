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

## Full-season pull (Dec 28 2026): 418 games
- tools/ncaa_hudl_pull.js captures box score + shot map in one page load (about 10 s a game, two at a time ran at ~9 a minute).
  It replaces ncaa_hudl_shots.js. Next pull: only ids not already in ncaa/games.json.
- Keep the Hudl tab the visible one: Chrome slows hidden tabs badly. Hudl's app loads data with fetch, so hook fetch.
- Big hand-offs: gzip + base64 the JSON, paste into ncaa/captures/inbox/, unpack in the cloud into the normal capture files.
- TPE: standard capture per game plus the shot feed (stored as "shots" in ncaa/captures/tpe_game_<id>.json); no deep capture.
- Shootout shots (Hudl half code 3053) are left off the maps. Non-D1 opponents' players are not listed.

## Positions and jersey numbers
build_ncaa_site.py takes every position from colrosters.json (by name key, else jersey number), never from Hudl or TPE when the
roster has the player. A platform name not on the roster but wearing a roster number not otherwise in that game is renamed to
the roster player.
