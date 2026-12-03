# USA Hockey U18 women's fall selection camps — notes to go with the CSVs

## Files
- `usa-hockey-u18-series-rosters-2021-2026.csv` — the August U18 Select Series rosters (123 rows; 2022–2026; no 2021 series was held).
- `usa-hockey-u18-selection-camps-2021-2026.csv` — the October fall selection camp rosters (118 rows).
- `usa-hockey-u18-selection-camps-2021-2026-SOURCES.md` — source list, per year.

Both CSVs share the schema: Year,No,FirstName,LastName,Pos,Height,Weight,DOB,ShotCatch,Hometown,MostRecentTeam. The series file is dated by series year; the camp file is dated by camp year (the October year).

## What's in the camp file
- 2021 (23 players): NOT a camp pool. No fall 2021 camp roster was published; USA Hockey announced the final 23-player team directly in Oct 2021. These rows are that final team, with full details.
- 2023 (30): the cleanest year — full details from USA Hockey's official camp printable roster PDF. One gap: goalie Syd Fogu has no weight in the PDF.
- 2025 (31) and 2026 (34): the camps are officially announced, but the announcement articles print no names (the "full roster" link now resolves to the final Worlds roster page) and no official camp PDF exists. 2025 names come from USA Hockey's own Facebook roster graphic; 2026 names come from The Hockey News (the only source listing all 34). Details were patched from other official USA Hockey tables (final-team tables, National Festival tables, series rosters).
- 2022 and 2024: no rows. See below.

## Gaps — do not fill these in from the final Worlds rosters
- 2022: no evidence a fall camp was held at all. The Jan 2023 Worlds game notes never mention a selection camp, and 20 of the 24 Aug 2022 Select Team players went straight onto the final 23. The compressed cycle (2022 Worlds only just played in June 2022) is the likely reason.
- 2024: the camp definitely happened (Oct 29–31, 2024, Blaine — confirmed in USA Hockey's Nov 10, 2024 Rivalry Series game notes), but no invitee roster was found in any indexed source: no announcement article, no PDF, no THN piece, no social graphic. A live-browser check of USA Hockey's news listing also failed — the site's human-verification check would not clear in the cloud browser, so the listing was never reached.
- The final Worlds rosters for 2023 and 2025 exist and are NOT substitutes for the camp rosters.

## Data-quality notes
- Weight is blank for all 2025 and 2026 rows (no source carries it).
- No. is blank for all 2025 and 2026 rows: camp numbers are unknown. Final-team numbers were deliberately NOT carried over — camp numbers differ from later event numbers (e.g. Natalia Dilbone was #35 at the 2023 camp, #29 at the 2025 Worlds).
- Four 2026 campers are name + position only: Graycen Bowman (D), Mateya Conklin (F), Kennedy Hochbaum (F), Lillian MacLeish (G).
- Spelling: "Claire Sommerfeld" (official final roster) vs "Sommerfield" (THN camp coverage) — file uses Sommerfeld. "Alexis Ulrich", not "Alexia". "Maddy Kimbrel", not "Madelyn". "Ava McNaughton", not "MacNaughton".
- Heights: 5-7 is printed as "(171)" on series pages and "(170)" on Worlds roster tables — same feet/inches, a rounding difference between USA Hockey pages; each row keeps what its source printed.
- "Downington, Pa." for Ava Thomas is USA Hockey's own typo (for Downingtown), kept as printed in the 2023 camp rows, as in the series file.
