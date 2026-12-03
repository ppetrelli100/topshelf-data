# US girls U18 stages: handoff (written 2026-12-03)

Read with us_u18_sources.md. Data: us_u18_rosters.csv. Muse notes: us_u18f_muse_commentary.md, us_u18f_muse_sources.md.

## Naming
U18 (U18 camp) -> U18s (August select series vs Canada) -> U18f (fall selection camp) -> WNT18 (U18 Women's National Team, plays Worlds in January).
"WNT" means the senior women's team only. Badges need no new colors (suggestion was neutral gray, green pill on the player card).
Year = when the selection process finished.

## Data rules (from Paulash)
- Names and personkey follow firstNameMap.json (formal/canonical); source spelling goes in listed_as. Keep "Callinan"; it is "Alexis" Ulrich.
- States/provinces as 2-letter codes; height as feet-inches; fix source typos.
- Caroline and Margaret Averill are sisters (two players).
- The USA Hockey site is the source of truth for WNT18, including over progression.html. He prefers primary sources.
- Pages that refuse Claude's automated fetch (e.g. 2025u18seriesroster) are not to be pulled another way; he can save or paste them.

## Status
| Stage | State |
|---|---|
| WNT18 | 2021-2026 complete from official pages (2021 = June 2022 Worlds team; 2022 = Jan 2023) |
| U18s | 2022-2026, user-supplied compilation; no 2021 series |
| U18f | 2023 (30), 2025 (31), 2026 (34), compiled by Muse, not independently verified. 2021 no camp pool, 2022 no camp found, 2024 camp held but roster missing |
| U18 camp | in ndc.json 2021-2026, not checked against official rosters. Size went from ~72-77 (4 teams) to ~46 (2 teams) as of 2025 |

## Open
1. Replace the old NDC WNT flag with U18s / U18f / WNT18 (he said: once all data is in). Distinguish "no camp" (2022) and "unknown" (2024) from not invited. The old flag mostly means WNT18 for 2021-2024 and tracks U18s for 2026.
2. Draft how the new stages appear in master.json and on badges (offered, not yet answered).
3. 2024 U18f roster; 2026 name-and-position-only: Bowman, Conklin, Hochbaum, MacLeish. 2025/2026 U18f lack weights and numbers.
4. Roster players with no U18 camp row for their year, believed correct unusual cases: Dilbone 2023, Derrenbacher 2024, Landsverk, Running, Schlieman 2026; Grace Dwyer (2021) has no NDC rows. Revisit with U18f data: Dilbone attended 2023 camp, Landsverk and Schlieman 2026 camp, Running did not attend 2026.
5. Syd Fogu (2023 U18f) is not in master.json.
6. progression.html (hockeyfile folder, deployed by dragging to Cloudflare; not in git): stage labels still use old "WNT" / "Canada Select Series" wording; relabel not requested. Mary Derrenbacher is routed via "U1617 -> U18" rather than Returning WNT (flagged, unanswered).
7. Match/migrate old WNT values to personkeys.
8. Canada U18 process: deferred.
