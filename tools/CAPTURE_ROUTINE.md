# "Get [game] from TPE" -- the one routine for TopShelf AND NEPSAC (Dec 6, 2026)
One standard capture feeds both sites. No shot maps / passing detail (those are a separate "deep capture", on request only).
Needs the user's Chrome (Claude in Chrome) signed in to TPE and GitHub. No tokens. Not possible from a phone's Chrome (no extensions).

1. Find the game: TPE home page (portal.tpeteam.com/premium/home) recent activity, click Analytics on the row; the game id is in the page requests (gameIds=NNN) / the row. Team ids: GET /api/teams with header X-Auth-Token = localStorage 'auth-key' (inside the page).
2. Capture: run tools/tpe_capture.js in the TPE tab (GAME_ID filled in). Data ends up in window.name (the tool output is truncated at ~1 KB, so it cannot be read back directly).
3. Hand-off: in the same tab navigate to https://github.com/ppetrelli100/topshelf-data/new/main?filename=hub_extras/inbox/tpe_game_<id>.json . window.name survives the cross-site navigation.
   Paste into the editor: el=document.querySelector('.cm-content'); el.focus(); dispatch a ClipboardEvent('paste') with DataTransfer text/plain = window.name; then click "Commit changes..." and the green Commit button (commit to main).
   (Several games: join as one file only if converter is extended; default = one file per game.)
4. Cloud side (sandbox clone of topshelf-data, git pull first):
   - cp hub_extras/inbox/tpe_game_<id>.json /tmp/cap/ ; write hub_extras/spec_<date>_<name>.json (team_ids from step 1, alias {}, "roster_school": {portal team name: NEPSAC school} for NEPSAC teams so placeholder players are named from the roster by jersey; games[] with tpe_id/date/home/away/scores/competition; home = first team listed on the portal)
   - python3 tools/make_extra_batch.py SPEC /tmp/cap hub_extras/batch_<date>_<name>.json   (checks goals vs score; a mismatch = stop and look)
   - git mv hub_extras/inbox/tpe_game_<id>.json hub_extras/captures/
   - python3 tools/build_hub_json.py ; python3 tools/build_hub_hudl.py ; python3 tools/build_hub_d1.py ; python3 tools/build_hub_d1_hudl.py   (hub_hudl_ext.json only changes after new full-column captures: python3 tools/build_hudl_ext.py ../topshelf-archive first)   (~3 min total; run in the background and poll; commit all hub/*.json together, including the per-game files hub_tg_<season>.json and hub_hg_<season>.json that feed the game dropdowns on the Teams page cards)
   - commit + push topshelf-data (updates TopShelf incl. the TPE tab D1 Overlay; data is served live, no site rebuild)
5. NEPSAC (clone ppetrelli100/nepsac): python3 -I tools/import_hub_capture.py /path/to/topshelf-data <id> ; python3 tools/build_toi.py ; python3 tools/build_counts.py ; python3 tools/build_scout.py /path/to/topshelf-data/hub/hub_toi.json ; commit data/*.json + teams.html + push (auto-deploys). Skips games where both teams are not NEPSAC schools.
6. Verify: fetch https://topshelf.pages.dev/data/hub/hub_meta.json (built date) and a player's rows in hub_d1_ps.json from a signed-in Chrome tab; for NEPSAC check data/tpe_games.json on origin/main.
Known gaps: TPE team-name placeholder players are only named when the team is in roster_school (jersey -> roster name); period scores are blank; playoff games are typed "Regular season".


## Hudl Instat capture (browser, Chrome signed in to Hudl)
Needs only: Hudl signed in in Chrome + the match id (app.hudl.com/instat/hockey/matches/<id>). No tokens.
1. Open /matches/<id>/skaters, gear icon -> BOX SCORE picker -> Select all -> OK (133 columns).
2. In page JS read `[class*="Table__TableRow"]`: header row per team (cell 1 contains "POS"), then player rows. Do the same on /goalies (rows with TOI "mm:ss").
3. Save {match, meta{date,competition,home,away,hs,as,periods}, skaters:[{team,headers,rows}], goalies:[...]} in window.name, paste into GitHub new-file `hub_extras/inbox/hudl_game_<id>.json`, commit.
4. Cloud: `git pull`, move the file to hub_extras/captures/, run `python3 tools/hudl_capture_to_txt.py <name> hub_extras/captures/hudl_game_<id>.json` (columns found by header name), then rerun build_hub_json.py, build_hub_hudl.py, build_hub_d1.py, commit, push.
NEPSAC schools: import_hudl.py still expects a Hudl .db; a capture-json path for NEPSAC is not built yet.
