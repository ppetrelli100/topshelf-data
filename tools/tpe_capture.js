// Run in the TPE portal tab (portal.tpeteam.com, signed in) with the game id.  Returns nothing sensitive; stores the capture in window.name for the GitHub hand-off.
// Auth: TPE's own session key, localStorage 'auth-key', sent as header X-Auth-Token (never printed or saved).
window.confirm = () => true; window.alert = () => {}; window.onbeforeunload = null;
(async (G) => {
  const k = localStorage.getItem('auth-key'), H = { 'Content-Type': 'application/json', 'X-Auth-Token': k };
  const mets = ['toi','shifts','goals','primary_assists','secondary_assists','shots_on_goal','shot_attempts','blocked_shots_by','scoring_chances','shot_attempts_from_danger_zone','plus_minus','successful_passes_in_oz','successful_passes_in_nz','successful_passes_in_dz','unsuccessful_passes_in_oz','unsuccessful_passes_in_nz','unsuccessful_passes_in_dz','key_passes','possession_time','possession_time_oz','possession_time_nz','possession_time_dz','recoveries','giveaways','controlled_successful_entries','uncontrolled_successful_entries','controlled_failed_entries','uncontrolled_failed_entries','controlled_successful_exits','uncontrolled_successful_exits','controlled_failed_exits','uncontrolled_failed_exits','on_ice_goals_for','on_ice_goals_against','shots_on_goal_danger_zone','carry_in_entries','carry_out_count','on_ice_shots_for','on_ice_shots_against','on_ice_xg_for','on_ice_xg_against','interceptions','xg','xa','face_off_won','face_off_lost'];
  const post = async (u, b) => { const r = await fetch(u, { method: 'POST', credentials: 'include', headers: H, body: JSON.stringify(b) }); return { s: r.status, t: await r.text(), b: JSON.stringify(b) }; };
  const F = {}, add = (u, o) => { (F[u] = F[u] || []).push({ b: o.b, t: o.t }); }, st = {};
  const mu = '/api/stat/players/metrics/total?' + mets.map(m => 'metric=' + m).join('&');
  let r = await post(mu, { gameIds: [G] }); st.metrics = r.s; add(mu, r);
  const pids = []; for (const t of JSON.parse(r.t)) for (const p of t.players) pids.push(p.playerId);
  for (const [u, b] of [['/api/games/possession/players', { gameIds: [G] }], ['/api/games/score/players', { gameIds: [G] }],
      ['/api/func/extract-players-by-game-ids-without-placeholders', [G]], ['/api/players/profiles/extract', pids]]) { r = await post(u, b); st[u.split('/').pop()] = r.s; add(u, r); }
  window.__S = JSON.stringify({ gid: G, feeds: F }); window.name = window.__S; return JSON.stringify(st);
})(GAME_ID);   // replace GAME_ID with the number
