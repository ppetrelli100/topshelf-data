// Server-side proxy for the "Screenshot extract" feature in updates.html, so the Anthropic API key
// never ships to the browser. Needs the Pages secret ANTHROPIC_API_KEY. Only reachable behind Cloudflare Access.
export async function onRequestPost({ request, env }) {
  if (!env.ANTHROPIC_API_KEY) return new Response("ANTHROPIC_API_KEY not set", { status: 503 });
  let body;
  try { body = await request.json(); } catch (e) { return new Response("bad json", { status: 400 }); }
  if (!body || !Array.isArray(body.messages)) return new Response("bad request", { status: 400 });
  body.max_tokens = Math.min(Number(body.max_tokens) || 512, 1024);
  const up = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": env.ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify(body),
  });
  return new Response(up.body, { status: up.status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
}
