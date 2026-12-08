// Serves the data files that live in the topshelf-data repo (same repo as this site)
// from the site's own origin, so the repo can be private and Cloudflare Access protects the data too.
//   /data/commits.json            -> repo file commits.json (fresh, no rebuild needed)
//   /data/hub/hub_games.json      -> repo file hub/hub_games.json
//   /data/_list/clublogos         -> [{name,type}] directory listing (replaces the public GitHub API call)
// Needs one secret in the Pages project: GH_TOKEN (fine-grained, read-only "Contents" on this repo).
const REPO = "ppetrelli100/topshelf-data";
const REF = "main";
const TYPES = {
  json: "application/json", js: "text/javascript", csv: "text/csv", md: "text/plain", txt: "text/plain",
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", svg: "image/svg+xml", gif: "image/gif",
};

function bad(status, msg){ return new Response(msg, { status, headers: { "content-type": "text/plain" } }); }

export async function onRequestGet({ params, env }) {
  const parts = Array.isArray(params.path) ? params.path : [params.path || ""];
  const isList = parts[0] === "_list";
  const segs = (isList ? parts.slice(1) : parts).map(s => decodeURIComponent(s));
  if (!segs.length || segs.some(s => !s || s === "." || s === ".." || s.startsWith(".") || s.includes("\\"))) return bad(400, "bad path");
  if (segs[0] === "site" || segs[0] === "functions") return bad(404, "not found");
  const path = segs.map(encodeURIComponent).join("/");

  const headers = {
    "User-Agent": "topshelf-data-proxy",
    "X-GitHub-Api-Version": "2022-11-28",
    "Accept": isList ? "application/vnd.github+json" : "application/vnd.github.raw+json",
  };
  if (env.GH_TOKEN) headers["Authorization"] = "Bearer " + env.GH_TOKEN;

  const up = await fetch(`https://api.github.com/repos/${REPO}/contents/${path}?ref=${REF}`, { headers });
  if (!up.ok) return bad(up.status === 404 ? 404 : 502, up.status === 404 ? "not found" : "upstream " + up.status);

  if (isList) {
    const arr = await up.json();
    if (!Array.isArray(arr)) return bad(400, "not a directory");
    return new Response(JSON.stringify(arr.map(f => ({ name: f.name, type: f.type }))), {
      headers: { "content-type": "application/json", "cache-control": "no-store" },
    });
  }
  const ext = (segs[segs.length - 1].split(".").pop() || "").toLowerCase();
  const isImg = /^(png|jpe?g|webp|svg|gif)$/.test(ext);
  return new Response(up.body, {
    headers: {
      "content-type": TYPES[ext] || "application/octet-stream",
      "cache-control": isImg ? "public, max-age=3600" : "no-store",
    },
  });
}
