# game-data-hub: what this folder is

Base game data from the Graycen Hockey Hub (TPE + Hudl), every table gzipped losslessly with ALL columns (nothing dropped; the full export also stays on Drive). Includes the Hudl tables `hudl_player_game_stats` and `hudl_game_pair`. README.txt and schema.md are the friend's originals.

- **Base export taken: 2026-10-31.** This folder is a snapshot and is not updated in place.
- **Latest data: 2026-12-04** (TPE batches and Hudl captures in `hub_extras/`, layered on top of this base by `tools/build_hub_json.py`). The live `hub/*.json` = this base + `hub_extras/` + the `hub/hub_*.json` config files.
- Full 14-CSV export (about 800 MB) is only on Paulash's Drive: `dev\Hub Export 2026-10-31`.
- Renamed from `raw/hub-2026-10-31/` on 2026-12-06.
