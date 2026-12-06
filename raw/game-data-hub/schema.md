# Hub export schema (taken 2026-10-31)

All files are CSV with a header row, comma separated, UTF-8. Empty cell = missing value (NULL). Ids are UUIDs unless stated. Timestamps are UTC.

## How the tables connect

- game.team_id -> team.id; game.opponent_id -> opponent.id; game.season_id -> season.id
- game.source_system says where a game came from: tpe or hudl. game.superseded_by_game_id -> game.id (a replaced game)
- game_participant.game_id -> game.id; game_participant.team_identity_id -> team_identity.id
- game_roster_entry.game_id -> game.id; .team_id -> team.id; .player_id -> player.id
- team_game_stats.game_id -> game.id; .team_id -> team.id
- player_game_stats.game_id -> game.id; .player_id -> player.id; .team_id -> team.id
- player_game_stats_detail.pgs_id -> player_game_stats.id (same row, extra columns); .game_id -> game.id
- player_game_strength_stats.game_id -> game.id; .player_id -> player.id; .team_id -> team.id
- hudl_player_game_stats.pgs_id -> player_game_stats.id (same row, Hudl extras); .game_id -> game.id
- hudl_game_pair.hudl_game_id -> game.id (a Hudl game); .tpe_game_id -> game.id (the TPE game for the same match)
- team.identity_id and opponent.identity_id -> team_identity.id; player.opponent_id -> opponent.id
- game.dataset_context_id points to a table that is not in this export; ignore it.

**TPE and Hudl stats are separate and must never be added together.** A game and its stats belong to one source (game.source_system). The same real game can exist once as TPE and once as Hudl (see hudl_game_pair), so summing both would double count.

## Tables

### season  (4 rows)

The seasons used to group games (e.g. 2025-26).

Primary key: id

| column | type | links to |
|---|---|---|
| created_at | timestamp with time zone |  |
| end_date | date |  |
| id | uuid | PK |
| is_current | boolean |  |
| name | text |  |
| start_date | date |  |

### game  (22,745 rows)

One row per game, from either TPE or Hudl (see source_system). Score, date, home/away, level of play, and which team and opponent.

Primary key: id

| column | type | links to |
|---|---|---|
| actual_duration_min | integer |  |
| competition_label | text |  |
| competition_level | text |  |
| created_at | timestamp with time zone |  |
| dataset_context_id | uuid | dataset_context.id |
| game_date | date |  |
| id | uuid | PK |
| integrity_status | text |  |
| is_home | boolean |  |
| opponent_id | uuid | opponent.id |
| overtime | boolean |  |
| pp_opportunities | integer |  |
| reg_ot_score_against | integer |  |
| reg_ot_score_for | integer |  |
| regulation_length_min | integer |  |
| result | text |  |
| score_against | integer |  |
| score_for | integer |  |
| season_id | uuid | season.id |
| shootout | boolean |  |
| shootout_won | boolean |  |
| source_key | text |  |
| source_record_id | text |  |
| source_system | text |  |
| superseded_at | timestamp with time zone |  |
| superseded_by_game_id | uuid | game.id |
| team_id | uuid | team.id |
| times_shorthanded | integer |  |
| updated_at | timestamp with time zone |  |
| venue | text |  |

### team  (1,679 rows)

The teams games are recorded for (name, age level, competitive level).

Primary key: id

| column | type | links to |
|---|---|---|
| age_level | text |  |
| competitive_level | text |  |
| created_at | timestamp with time zone |  |
| id | uuid | PK |
| identity_id | uuid | team_identity.id |
| name | text |  |

### team_identity  (1,705 rows)

Master list of team names; one real-world team has one identity. game_participant and team/opponent rows point here.

Primary key: id

| column | type | links to |
|---|---|---|
| archived | boolean |  |
| created_at | timestamp with time zone |  |
| id | uuid | PK |
| identity_key | text |  |
| name | text |  |
| updated_at | timestamp with time zone |  |

### opponent  (1,448 rows)

Opposing teams as recorded on games (name only, with a link to team_identity).

Primary key: id

| column | type | links to |
|---|---|---|
| created_at | timestamp with time zone |  |
| id | uuid | PK |
| identity_id | uuid | team_identity.id |
| name | text |  |

### game_participant  (44,526 rows)

The two sides of each game (home/away) with each side's score, linked to team_identity.

Primary key: id

| column | type | links to |
|---|---|---|
| created_at | timestamp with time zone |  |
| game_id | uuid | game.id |
| id | uuid | PK |
| score | integer |  |
| side | text |  |
| team_identity_id | uuid | team_identity.id |
| updated_at | timestamp with time zone |  |

### game_roster_entry  (281,999 rows)

Which player dressed for which team in which game, with jersey number and position, as the provider listed them.

Primary key: id

| column | type | links to |
|---|---|---|
| created_at | timestamp with time zone |  |
| game_id | uuid | game.id |
| id | uuid | PK |
| jersey | integer |  |
| player_id | uuid | player.id |
| position | text |  |
| position_source | text |  |
| provider | text |  |
| provider_game_player_id | text |  |
| provider_player_id | text |  |
| side | text |  |
| team_id | uuid | team.id |
| updated_at | timestamp with time zone |  |

### team_game_stats  (44,347 rows)

Team-level stats for each side of a game (possession, shot attempts, entries/exits, power play and penalty kill figures).

Primary key: id

| column | type | links to |
|---|---|---|
| created_at | timestamp with time zone |  |
| dz_possession_seconds | numeric |  |
| entries | integer |  |
| entries_controlled | integer |  |
| ev_goals_against | integer |  |
| ev_goals_for | integer |  |
| ev_scoring_chances_against | integer |  |
| ev_scoring_chances_for | integer |  |
| ev_shot_attempts_against | integer |  |
| ev_shot_attempts_for | integer |  |
| ev_sog_against | integer |  |
| ev_sog_for | integer |  |
| ev_toi_seconds | integer |  |
| ev_xg_for | numeric |  |
| exits | integer |  |
| exits_controlled | integer |  |
| game_id | uuid | game.id |
| id | uuid | PK |
| is_opponent | boolean |  |
| nz_possession_seconds | numeric |  |
| opponent_possession_seconds | numeric |  |
| oz_possession_seconds | numeric |  |
| pk_goals_allowed | integer |  |
| pk_shot_attempts_against | integer |  |
| pk_shots_on_goal_against | integer |  |
| pk_toi_seconds | integer |  |
| possession_share_pct | numeric |  |
| pp_goals | integer |  |
| pp_opportunities | integer |  |
| pp_shot_attempts | integer |  |
| pp_shots_on_goal | integer |  |
| pp_toi_seconds | integer |  |
| sh_shot_attempts | integer |  |
| sh_shots_on_goal | integer |  |
| st_xg_for | numeric |  |
| team_id | uuid | team.id |
| team_possession_seconds | numeric |  |
| times_shorthanded | integer |  |
| updated_at | timestamp with time zone |  |

### player  (68,781 rows)

One row per player: name, date of birth, birth year, position, shoots, height, weight, jersey. Contains names and dates of birth.

Primary key: id

| column | type | links to |
|---|---|---|
| active | boolean |  |
| birth_year | integer |  |
| created_at | timestamp with time zone |  |
| date_of_birth | date |  |
| first_name | text |  |
| grad_year | integer |  |
| height_inches | integer |  |
| id | uuid | PK |
| is_tracked | boolean |  |
| jersey_number | integer |  |
| last_name | text |  |
| opponent_id | uuid | opponent.id |
| position_broad | USER-DEFINED |  |
| primary_position | text |  |
| shoots | USER-DEFINED |  |
| updated_at | timestamp with time zone |  |
| weight_lbs | integer |  |

### player_game_stats  (732,137 rows)

Main player-per-game stats table (about 79 columns: ice time, goals, assists, possession, passes, entries, shots, and more).

Primary key: id

| column | type | links to |
|---|---|---|
| assists | integer |  |
| avg_possession_seconds | numeric |  |
| avg_shift_seconds | numeric |  |
| blocked_shots | integer |  |
| created_at | timestamp with time zone |  |
| danger_shot_attempts | integer |  |
| danger_shots_on_goal | integer |  |
| dz_possession_seconds | numeric |  |
| dz_possession_segments | integer |  |
| entries_carry_in | integer |  |
| entries_dump_in | integer |  |
| entries_pass_in | integer |  |
| exits_carry_out | integer |  |
| exits_dump_out | integer |  |
| exits_pass_out | integer |  |
| game_id | uuid | game.id |
| giveaways | integer |  |
| giveaways_dz | integer |  |
| giveaways_nz | integer |  |
| giveaways_oz | integer |  |
| goals | integer |  |
| id | uuid | PK |
| is_opponent | boolean |  |
| key_passes | integer |  |
| nz_possession_seconds | numeric |  |
| nz_possession_segments | integer |  |
| on_ice_goals_against | integer |  |
| on_ice_goals_for | integer |  |
| on_ice_oz_puck_time_pct | numeric |  |
| on_ice_possession_pct | numeric |  |
| on_ice_scoring_chances_against | integer |  |
| on_ice_scoring_chances_for | integer |  |
| on_ice_scoring_chances_pct | numeric |  |
| on_ice_shots_against | integer |  |
| on_ice_shots_for | integer |  |
| on_ice_xg_against | numeric |  |
| on_ice_xg_for | numeric |  |
| oz_possession_seconds | numeric |  |
| oz_possession_segments | integer |  |
| passes_successful | integer |  |
| passes_successful_dz | integer |  |
| passes_successful_nz | integer |  |
| passes_successful_oz | integer |  |
| passes_unsuccessful | integer |  |
| passes_unsuccessful_dz | integer |  |
| passes_unsuccessful_nz | integer |  |
| passes_unsuccessful_oz | integer |  |
| player_id | uuid | player.id |
| plus_minus | integer |  |
| potential_assists | integer |  |
| potential_primary_assists | integer |  |
| potential_secondary_assists | integer |  |
| primary_assists | integer |  |
| provider_game_player_id | text |  |
| recoveries | integer |  |
| recoveries_dz | integer |  |
| recoveries_nz | integer |  |
| recoveries_oz | integer |  |
| scoring_chances | integer |  |
| secondary_assists | integer |  |
| shifts | integer |  |
| shot_attempts | integer |  |
| shots_blocked | integer |  |
| shots_missed_net | integer |  |
| shots_on_goal | integer |  |
| shots_with_rebound | integer |  |
| team_id | uuid | team.id |
| toi_seconds | integer |  |
| total_possession_seconds | numeric |  |
| tpe_entries_failed_controlled | integer |  |
| tpe_entries_failed_uncontrolled | integer |  |
| tpe_entries_successful_controlled | integer |  |
| tpe_entries_successful_uncontrolled | integer |  |
| tpe_exits_failed_controlled | integer |  |
| tpe_exits_failed_uncontrolled | integer |  |
| tpe_exits_successful_controlled | integer |  |
| tpe_exits_successful_uncontrolled | integer |  |
| true_total_possessions | integer |  |
| updated_at | timestamp with time zone |  |

### player_game_stats_detail  (691,391 rows)

Extra per-player-per-game detail that extends player_game_stats (one row per player_game_stats row).

Primary key: pgs_id

| column | type | links to |
|---|---|---|
| avg_rest_seconds | numeric |  |
| body_checks_dz | integer |  |
| body_checks_nz | integer |  |
| body_checks_oz | integer |  |
| created_at | timestamp with time zone |  |
| dispossessed_dz | integer |  |
| dispossessed_nz | integer |  |
| dispossessed_oz | integer |  |
| dz_faceoffs | integer |  |
| dz_on_ice_seconds | integer |  |
| faceoffs_lost | integer |  |
| faceoffs_won | integer |  |
| game_id | uuid | game.id |
| goals_after_rebounds | integer |  |
| goals_against | integer |  |
| goals_against_danger_zone | integer |  |
| goals_danger_zone | integer |  |
| goals_one_timer | integer |  |
| hits_drawn | integer |  |
| hits_taken | integer |  |
| interceptions_dz | integer |  |
| interceptions_nz | integer |  |
| interceptions_oz | integer |  |
| nz_faceoffs | integer |  |
| on_ice_blocked_against | integer |  |
| on_ice_blocked_for | integer |  |
| on_ice_goals_against_danger_zone | integer |  |
| on_ice_possession_against_seconds | integer |  |
| on_ice_possession_for_seconds | integer |  |
| on_ice_sog_against | integer |  |
| on_ice_sog_for | integer |  |
| oz_faceoffs | integer |  |
| oz_on_ice_seconds | integer |  |
| pgs_id | uuid | player_game_stats.id |
| pk_toi_seconds | integer |  |
| possessions_started_dz | integer |  |
| possessions_started_nz | integer |  |
| possessions_started_oz | integer |  |
| pp_toi_seconds | integer |  |
| rebound_recoveries_dz | integer |  |
| rebound_recoveries_nz | integer |  |
| rebound_recoveries_oz | integer |  |
| saves | integer |  |
| saves_danger_zone | integer |  |
| shots_against | integer |  |
| shots_against_danger_zone | integer |  |
| stick_checks_dz | integer |  |
| stick_checks_nz | integer |  |
| stick_checks_oz | integer |  |
| takeaways | integer |  |
| updated_at | timestamp with time zone |  |
| xa | numeric |  |
| xa2 | numeric |  |
| xa_against | numeric |  |
| xg | numeric |  |
| xg_against | numeric |  |
| xg_behind_net_against | numeric |  |
| xg_cl_against | numeric |  |
| xg_danger_zone | numeric |  |

### player_game_strength_stats  (777,092 rows)

Player stats per game split by game strength (even strength, power play, penalty kill).

Primary key: id

| column | type | links to |
|---|---|---|
| created_at | timestamp with time zone |  |
| game_id | uuid | game.id |
| goals | integer |  |
| id | uuid | PK |
| on_ice_goals_against | integer |  |
| on_ice_goals_for | integer |  |
| on_ice_shots_against | integer |  |
| on_ice_shots_for | integer |  |
| on_ice_xg_against | numeric |  |
| on_ice_xg_for | numeric |  |
| player_id | uuid | player.id |
| primary_assists | integer |  |
| scoring_chances | integer |  |
| secondary_assists | integer |  |
| shot_attempts | integer |  |
| shots_on_goal | integer |  |
| strength_group | text |  |
| team_id | uuid | team.id |
| toi_seconds | integer |  |
| updated_at | timestamp with time zone |  |
| xg | numeric |  |

### hudl_player_game_stats  (471,455 rows)

Hudl-only extras per player per game (Corsi/Fenwick, expected goals, penalties, shootout, shot types). One row per Hudl player_game_stats row.

Primary key: pgs_id

| column | type | links to |
|---|---|---|
| corsi | numeric |  |
| corsi_against | numeric |  |
| corsi_for | numeric |  |
| corsi_pct | numeric |  |
| created_at | timestamp with time zone |  |
| fenwick_against | numeric |  |
| fenwick_for | numeric |  |
| fenwick_pct | numeric |  |
| game_id | uuid | game.id |
| goalie | boolean |  |
| goals_hudl | numeric |  |
| hudl_player_id | text |  |
| hudl_team_id | bigint |  |
| instat_index | numeric |  |
| jersey | text |  |
| penalties | integer |  |
| penalties_drawn | integer |  |
| pgs_id | uuid | player_game_stats.id |
| pim_seconds | numeric |  |
| points_hudl | numeric |  |
| position | text |  |
| shootout_against | integer |  |
| shootout_allowed | integer |  |
| shootout_attempts | integer |  |
| shootout_goals | integer |  |
| shootout_missed | integer |  |
| shootout_saves | integer |  |
| shot_types | jsonb |  |
| shots_slap | integer |  |
| shots_wrist | integer |  |
| side | text |  |
| xg_against_hudl | numeric |  |
| xg_hudl | numeric |  |
| xg_on_ice_against | numeric |  |
| xg_on_ice_for | numeric |  |

### hudl_game_pair  (1,386 rows)

Links a Hudl game to the TPE record of the same real game (about 1,386 pairs), with how it was matched.

Primary key: hudl_game_id

| column | type | links to |
|---|---|---|
| created_at | timestamp with time zone |  |
| date_diff | integer |  |
| hudl_game_id | uuid | game.id |
| rule | text |  |
| score_agrees | boolean |  |
| tpe_game_id | uuid | game.id |

## Left out on purpose
Columns holding user ids, emails, logins, notes, raw provider payloads, internal import ids and links to profile or EliteProspects identity were removed. Tables for EliteProspects, rosters/pathway, accounts, personal data, play-by-play (game_zone_change) and internal queues/logs/archives are not included.
