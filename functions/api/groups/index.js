const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
}
function validGroup(group) {
  return group && typeof group === "object" && typeof group.name === "string" &&
    group.name.trim().length > 0 && Array.isArray(group.members) &&
    Array.isArray(group.expenses) && Array.isArray(group.contributions);
}
function makeCode() {
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, b => alphabet[b % alphabet.length]).join("");
}
export async function onRequestPost({ request, env }) {
  if (!env.TABSY_DB) return json({ error: "Group sharing is not configured yet. Add the TABSY_DB D1 binding." }, 503);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Invalid JSON body." }, 400); }
  const group = body?.group;
  if (!validGroup(group)) return json({ error: "Group data is incomplete." }, 400);
  const serialized = JSON.stringify(group);
  if (serialized.length > 900000) return json({ error: "This group is too large to share." }, 413);
  const now = new Date().toISOString();
  for (let attempt = 0; attempt < 4; attempt++) {
    const code = makeCode();
    try {
      await env.TABSY_DB.prepare("INSERT INTO shared_groups (invite_code, group_json, created_at, updated_at) VALUES (?, ?, ?, ?)")
        .bind(code, serialized, now, now).run();
      return json({ code, updatedAt: now });
    } catch (error) {
      if (attempt === 3) return json({ error: "Could not create an invite code. Please try again." }, 500);
    }
  }
  return json({ error: "Could not create an invite code." }, 500);
}
