// Validate this site's Access session with Cloudflare. Never accept a client email header.
const allowed = new Set(["mjebben@gmail.com", "paulash@gmail.com"]);
export async function onRequest({request}) {
  const headers = {"Cache-Control":"private, no-store", "Content-Type":"text/plain; charset=utf-8", "X-Content-Type-Options":"nosniff"};
  const deny = () => new Response("Recruiting Model access denied", {status:403, headers});
  if (new URL(request.url).hostname !== "topshelf.pages.dev") return deny();
  const cookie = (request.headers.get("Cookie") || "").split(";").map(v=>v.trim()).find(v=>v.startsWith("CF_Authorization="));
  const assertion = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!cookie && !assertion) return deny();
  try {
    const identity = await fetch("https://topshelf.pages.dev/cdn-cgi/access/get-identity", {
      headers:{Cookie:cookie || "CF_Authorization="+assertion, Accept:"application/json"},
      redirect:"manual", cache:"no-store"
    });
    if (!identity.ok) return deny();
    const user = await identity.json();
    if (!allowed.has(String(user.email || "").trim().toLowerCase())) return deny();
    return new Response("Recruiting Model access allowed", {headers});
  } catch { return deny(); }
}
