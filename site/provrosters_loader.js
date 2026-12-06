// Loads the ProvRosters feed (provrosters.json in topshelf-data, flat array
// of rows) -- same pattern as ndc_loader.js / xp_loader.js.
// Order: GitHub raw (fresh) -> local provrosters.json -> [] (callers then
// keep the provrosters_static.js fallback until it's confirmed safe to remove).
const PROVROSTERS_FEED_URL = "/data/provrosters.json";
function loadProvRosters(){
  const get = u => fetch(u, { cache: "no-store" }).then(r => r.ok ? r.json() : Promise.reject(r.status));
  return get(PROVROSTERS_FEED_URL + "?_cb=" + Date.now())
    .catch(()=>get("provrosters.json?_cb=" + Date.now()))
    .catch(()=>[]);
}
