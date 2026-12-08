HOCKEY GAME DATA EXPORT - taken 2026-10-31

What this is
Game, team, player and stats tables from the Graycen Hockey Hub, as CSV files (one per table, header row, comma separated, UTF-8).
Two sources are included: TPE and Hudl. Each game says which one it came from in game.source_system ("tpe" or "hudl").
Player names and dates of birth are included in player.csv. Please keep this data private and do not share it onward.

Date range
Games run from 2023-08-16 to 2026-10-28, which is seasons 2023-24, 2024-25, 2025-26 and the start of 2026-27.

IMPORTANT - TPE and Hudl are separate
Stats from TPE and from Hudl must never be added together. The same real game can appear once as a TPE game and once as a Hudl game
(hudl_game_pair.csv lists those matches), so adding them would count it twice. Always filter or group by game.source_system.

Files
schema.md      what every table and column means, primary keys, and how tables connect (start here)
row_counts.csv rows in each CSV compared with the live database count taken right after export
*.csv          the data: season, game, team, team_identity, opponent, game_participant, game_roster_entry, team_game_stats,
               player, player_game_stats, player_game_stats_detail, player_game_strength_stats, hudl_player_game_stats, hudl_game_pair

Timing
The export was taken on 2026-10-31 while the app was running, so very small drift is possible between tables.
