// Loads the NDC feed (ndc.json in topshelf-data, flat array of rows) --
// same pattern as xp_loader.js.
// Order: GitHub raw (fresh) -> local ndc.json -> [] (callers then keep the
// ndc_static.js fallback until it's confirmed safe to remove).
const NDC_FEED_URL = "/data/ndc.json";
function loadNDC(){
  const get = u => fetch(u, { cache: "no-store" }).then(r => r.ok ? r.json() : Promise.reject(r.status));
  return get(NDC_FEED_URL + "?_cb=" + Date.now())
    .catch(()=>get("ndc.json?_cb=" + Date.now()))
    .catch(()=>[]);
}
