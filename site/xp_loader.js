// Loads the transfer-portal feed (xp.json in topshelf-data, keyed by portal year) and
// flattens it to the row array the pages' transformXP() expects.
// Order: GitHub raw (fresh) -> local xp.json -> [] (callers then keep the xp_static.js fallback).
const XP_FEED_URL = "/data/xp.json";
function xpFlatten(d){
  if(Array.isArray(d)) return d; // legacy flat shape
  if(d && d.years) return Object.keys(d.years).sort().reverse().flatMap(y=>d.years[y]);
  return [];
}
function loadXP(){
  const get = u => fetch(u, { cache: "no-store" }).then(r => r.ok ? r.json() : Promise.reject(r.status));
  return get(XP_FEED_URL + "?_cb=" + Date.now())
    .catch(()=>get("xp.json?_cb=" + Date.now()))
    .then(xpFlatten)
    .catch(()=>[]);
}
