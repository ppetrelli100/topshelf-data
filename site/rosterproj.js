/* =========================================================================
   ROSTER PROJECTION  —  shared vacancy engine.

   Extracted so more than one page can ask "how many spots are open?" without
   each page re-deriving it. Mirrors collegeview.html's projection exactly:
   same targets, same cap, same advancement rules, same portal handling.

   Inputs (all optional -- missing input just means fewer schools projected):
     ROSTERS_STATIC  (rosters_static.js)  actual rosters by season, by school
     XP_STATIC       (xp_static.js)       transfer portal moves
     commits rows    (commits.json)       incoming recruits, passed in

   Output: RosterProj.vacanciesByGroup(season, groupFor) -> per-conference
   vacancy counts, where groupFor(school) maps a school to a group label.

   Only counts are computed here. Bio fields (height, hometown) are
   deliberately omitted -- nothing downstream of a vacancy number needs them.
========================================================================= */
const RosterProj = (function(){

  const ROSTER_TARGETS = { F:{mid:14}, D:{mid:9}, G:{mid:3} };
  const ROSTER_CAP = 26;
  const ALL_SEASONS = ["2025-26","2026-27","2027-28","2028-29"];

  // ---- Per-school targets ----
  // Ported from collegeview.html's schoolTarget()/schoolIsCapped() so every
  // page computes vacancies the same way collegeview's own Vacancy Report
  // does: instead of one flat 14F/9D/3G target for every school, each
  // school's target is the average of its OWN F/D/G/Total across its two
  // most recent seasons (2025-26 and 2026-27) -- see collegeview.html for
  // the full rationale (settlement-cap scaling, largest-remainder rounding).
  // SCHOOL_FACTS here only needs settlementStatus/optInYear/conference --
  // populated from d1.json (same feed collegeview.html fetches), passed
  // into build() as the optional second argument.
  const SCHOOL_FACTS = {};
  const SCHOOL_TARGET_SEASONS = ["2025-26","2026-27"];
  const SCHOOL_TARGET_POS_ORDER = ["F","D","G"];

  function schoolIsCapped(school, season){
    const facts = SCHOOL_FACTS[school] || {};
    const status = facts.settlementStatus || "";
    if(status === "Opted out") return false;
    if(status === "Future opt-in announced"){
      const optInYear = facts.optInYear || "";
      if(optInYear && season && season < optInYear) return false;
    }
    return true;
  }

  function schoolTarget(school){
    const R = ROSTERS[school];
    const sums = {F:0,D:0,G:0};
    let n = 0;
    SCHOOL_TARGET_SEASONS.forEach(season=>{
      const players = R && R.seasons[season];
      if(!players || !players.length) return;
      n++;
      const counts = {F:0,D:0,G:0};
      players.forEach(p=>{ if(counts[p.pos]!=null) counts[p.pos]++; });
      const seasonTotal = counts.F + counts.D + counts.G;
      const scale = (schoolIsCapped(school, season) && seasonTotal > ROSTER_CAP)
        ? ROSTER_CAP / seasonTotal
        : 1;
      sums.F += counts.F * scale;
      sums.D += counts.D * scale;
      sums.G += counts.G * scale;
    });
    if(!n) return { F: ROSTER_TARGETS.F.mid, D: ROSTER_TARGETS.D.mid, G: ROSTER_TARGETS.G.mid };

    const exact = { F: sums.F/n, D: sums.D/n, G: sums.G/n };
    const totalRounded = Math.round(exact.F + exact.D + exact.G);

    const floors = {}, remainders = {};
    SCHOOL_TARGET_POS_ORDER.forEach(pos=>{
      floors[pos] = Math.floor(exact[pos]);
      remainders[pos] = exact[pos] - floors[pos];
    });
    const leftover = totalRounded - (floors.F + floors.D + floors.G);
    const byRemainder = SCHOOL_TARGET_POS_ORDER.slice().sort((a,b)=>
      remainders[b] - remainders[a] || SCHOOL_TARGET_POS_ORDER.indexOf(a) - SCHOOL_TARGET_POS_ORDER.indexOf(b)
    );
    const result = {...floors};
    for(let i=0; i<leftover; i++) result[byRemainder[i]]++;
    return result;
  }

  // Fr->So->Jr->Sr->leaves. Gr and 5th default to leaving, same as Sr: a
  // player only continues past that if an actual future roster shows it.
  const ADVANCE_YEAR_BASE = {Fr:"So", So:"Jr", Jr:"Sr", Sr:null, Gr:null, "5th":null};
  function baseClassYear(y){ return (y||"").replace(/^R-/, ""); }
  function advanceClassYear(y){
    const isRedshirt = /^R-/.test(y||"");
    const nextBase = ADVANCE_YEAR_BASE[baseClassYear(y)];
    if(!nextBase) return null;
    return isRedshirt ? "R-"+nextBase : nextBase;
  }

  function portalYearForSeason(season){ return season.split("-")[0]; }

  // ---- Transfer portal: raw XP rows -> per-school in/out by portal year ----
  function transformXP(rows){
    const bySchool = {};
    function ensureYear(school, yr){
      if(!bySchool[school]) bySchool[school] = {};
      if(!bySchool[school][yr]) bySchool[school][yr] = { out:[], in:[] };
      return bySchool[school][yr];
    }
    (rows||[]).forEach(r=>{
      const leaving = String(r["TEAM LEAVING"]||"").trim();
      const destRaw = String(r["DESTINATION TEAM"]||"").trim();
      const yr = String(r["YEAR"]||"").trim();
      if(!leaving || !yr) return;

      // A withdrawn entry never actually left -- it counts as neither an
      // out for the old school nor an in anywhere.
      const isWithdrawn = destRaw.toUpperCase() === "WITHDRAWN" || r.status === "withdrawn" || r.status === "returned";
      const dest = destRaw && !isWithdrawn ? destRaw : "";
      const move = {
        name: r["NAME"]||"",
        pk:   r["personkey"]||"",
        pos:  r["POS"]||"",
        year: String(r["YR."]||"").replace(/\.$/,""),
      };
      if(!isWithdrawn) ensureYear(leaving, yr).out.push(move);
      // Only a tracked destination produces an arrival. Departures to
      // USports/D3/pro leave the system entirely.
      if(dest) ensureYear(dest, yr).in.push(move);
    });
    return bySchool;
  }

  // ---- Commits: raw rows -> per-school, per-arrival-season recruit lists ----
  function transformCommits(rows){
    const bySchool = {};
    (rows||[]).forEach(r=>{
      const school = String(r["College"]||"").trim();
      const classYear = String(r["EST. ARRIVAL"]||"").trim();
      if(!school || !classYear) return;
      if(!bySchool[school]) bySchool[school] = {};
      if(!bySchool[school][classYear]) bySchool[school][classYear] = [];
      bySchool[school][classYear].push({ pk: r["personkey"]||"", pos: r["POS"]||"" });
    });
    return bySchool;
  }

  // ---- Projection ----
  // Seeds from each school's LATEST actual season and chains forward. A
  // school with an actual 2026-27 roster projects 2027-28 onward from that,
  // not from 2025-26.
  const ROSTERS = {};

  // d1Facts: optional, the parsed d1.json object (school -> {settlementStatus,
  // optInYear, conference, ...}), same feed collegeview.html loads via
  // loadSchoolFacts(). Only settlementStatus/optInYear are used here, for
  // schoolTarget()'s settlement-cap scaling. Missing/omitted just means
  // every school is treated as capped (schoolIsCapped()'s safe default),
  // same as collegeview.html before its D1 fetch resolves.
  function build(commitRows, d1Facts, xpRows){
    const src = (typeof ROSTERS_STATIC !== "undefined") ? ROSTERS_STATIC : null;
    if(!src) return false;

    if(d1Facts && typeof d1Facts === "object"){
      Object.keys(SCHOOL_FACTS).forEach(k=>delete SCHOOL_FACTS[k]);
      Object.keys(d1Facts).forEach(school=>{
        const r = d1Facts[school] || {};
        SCHOOL_FACTS[school] = {
          conference: r.conference || "",
          settlementStatus: r.settlementStatus || "",
          optInYear: r.optInYear || "",
        };
      });
    }

    const TRANSFERS = transformXP((Array.isArray(xpRows) && xpRows.length) ? xpRows : (typeof XP_STATIC !== "undefined" ? XP_STATIC : []));
    const RECRUITS = transformCommits(commitRows);

    Object.keys(ROSTERS).forEach(k=>delete ROSTERS[k]);

    const allSchools = new Set();
    ALL_SEASONS.forEach(s=>{ if(src[s]) Object.keys(src[s]).forEach(x=>allSchools.add(x)); });

    allSchools.forEach(school=>{
      const R = { seasons:{}, actual:{}, currentSeason:null };
      ALL_SEASONS.forEach(season=>{
        const players = src[season] && src[season][school];
        if(players){
          R.seasons[season] = players.map(p=>({pk:p.pk||"", pos:p.pos, y:p.y}));
          R.actual[season] = true;
          R.currentSeason = season; // ALL_SEASONS is chronological, so last wins
        }
      });
      ROSTERS[school] = R;
    });

    Object.keys(ROSTERS).forEach(school=>{
      const R = ROSTERS[school];
      if(!R.currentSeason) return;
      const chain = ALL_SEASONS.slice(ALL_SEASONS.indexOf(R.currentSeason));

      for(let i = 1; i < chain.length; i++){
        const prev = chain[i-1], curr = chain[i];
        const portalYear = portalYearForSeason(curr);
        const xfer = (TRANSFERS[school] && TRANSFERS[school][portalYear]) || null;
        const outMoves = xfer ? xfer.out : [];
        const inMoves  = xfer ? xfer.in  : [];

        // Departure matching prefers personkey, falling back to name+pos for
        // the XP rows that don't carry one yet.
        const outPks = new Set(outMoves.filter(m=>m.pk).map(m=>m.pk));
        const outNamePos = new Set(outMoves.filter(m=>!m.pk).map(m=>`${m.name}|${m.pos}`));

        const returning = (R.seasons[prev]||[])
          .map(p=>{
            const nextY = advanceClassYear(p.y);
            return nextY ? {pk:p.pk, pos:p.pos, y:nextY} : null;
          })
          .filter(Boolean)
          .filter(p=>!(p.pk ? outPks.has(p.pk) : outNamePos.has(`${p.name}|${p.pos}`)));

        const freshmen = ((RECRUITS[school] && RECRUITS[school][curr]) || [])
          .map(c=>({pk:c.pk, pos:c.pos, y:"Fr"}));

        // XP's class year is the player's standing in the season they LEFT
        // (the portal runs right after the season ends), so it advances one
        // year onto the new roster, same as a returning player.
        const transfersIn = inMoves.map(m=>({
          pk: m.pk, pos: m.pos, y: advanceClassYear(m.year) || m.year || "Fr"
        }));

        R.seasons[curr] = [...returning, ...freshmen, ...transfersIn];
      }
    });
    return true;
  }

  // ---- Vacancy math ----
  // Per-position gap is left UNCLAMPED (negative = surplus), matching
  // collegeview's leagueStats() so a school's F/D/G always reconciles with
  // its Total. The Total gap is likewise the plain net figure. Target is
  // now the per-school schoolTarget() average (not a flat league-wide
  // number), same switch collegeview.html's Vacancy Report made.
  function schoolVacancy(school, season){
    const R = ROSTERS[school];
    if(!R) return null;
    const players = R.seasons[season];
    if(!players) return null;
    const isActual = !!R.actual[season];
    const byPos = {F:0,D:0,G:0};
    players.forEach(p=>{ if(byPos[p.pos] != null) byPos[p.pos]++; });
    const total = players.length;
    const t = schoolTarget(school);
    const gap = {
      F: t.F - byPos.F,
      D: t.D - byPos.D,
      G: t.G - byPos.G,
    };
    return { school, isActual, byPos, total, target: t, gap, totalGap: gap.F + gap.D + gap.G };
  }

  // Conference roll-up. `vacancies` sums ONLY schools showing a positive
  // Total gap -- the red badges in collegeview's Total column. A school at or
  // over the cap contributes 0 rather than a credit that would cancel out a
  // real opening elsewhere, so the figure matches what someone counts by eye
  // on the vacancy report. Actual rosters are skipped entirely (no
  // meaningful "open" concept).
  function vacanciesByGroup(season, groupFor){
    const out = {};
    Object.keys(ROSTERS).forEach(school=>{
      const st = schoolVacancy(school, season);
      if(!st) return;
      const g = groupFor(school);
      if(!g) return;
      if(!out[g]) out[g] = { vacancies:0, schools:0, schoolsWithOpen:0 };
      out[g].schools++;
      if(st.isActual) return;
      if(st.totalGap > 0){ out[g].vacancies += st.totalGap; out[g].schoolsWithOpen++; }
    });
    return out;
  }

  // League-wide open spots, UNCLAMPED per school (a surplus school's
  // negative gap offsets a shortfall elsewhere) -- this is exactly what
  // collegeview.html's League totals card shows (grand.totalOpen), unlike
  // vacanciesByGroup() above which floors each school's contribution at 0.
  // groupFor is optional; when given, only schools it maps to a truthy
  // group are counted (same filtering vacanciesByGroup uses).
  function leagueOpenTotal(season, groupFor){
    let totalOpen = 0, schools = 0;
    Object.keys(ROSTERS).forEach(school=>{
      const st = schoolVacancy(school, season);
      if(!st) return;
      if(groupFor && !groupFor(school)) return;
      schools++;
      if(!st.isActual) totalOpen += st.totalGap;
    });
    return { totalOpen, schools };
  }

  function hasSeason(season){ return ALL_SEASONS.includes(season); }

  return { build, schoolVacancy, vacanciesByGroup, leagueOpenTotal, schoolTarget, hasSeason, ALL_SEASONS, ROSTERS };
})();
