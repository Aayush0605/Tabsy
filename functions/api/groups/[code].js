function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
}
function validCode(code) { return /^[A-HJ-NP-Z2-9]{10}$/.test(code || ""); }
function validGroup(group) {
  return group && typeof group === "object" && typeof group.name === "string" &&
    group.name.trim().length > 0 && Array.isArray(group.members) &&
    Array.isArray(group.expenses) && Array.isArray(group.contributions);
}
export async function onRequestGet({ params, env }) {
  if (!env.TABSY_DB) return json({ error: "Group sharing is not configured yet." }, 503);
  const code = String(params.code || "").toUpperCase();
  if (!validCode(code)) return json({ error: "Invalid invite code." }, 400);
  const row = await env.TABSY_DB.prepare("SELECT group_json, updated_at FROM shared_groups WHERE invite_code = ?").bind(code).first();
  if (!row) return json({ error: "No group was found for that invite code." }, 404);
  try { return json({ group: JSON.parse(row.group_json), updatedAt: row.updated_at }); }
  catch { return json({ error: "This group's saved data is damaged." }, 500); }
}
export async function onRequestPut({ request, params, env }) {
  if (!env.TABSY_DB) return json({ error: "Group sharing is not configured yet." }, 503);
  const code = String(params.code || "").toUpperCase();
  if (!validCode(code)) return json({ error: "Invalid invite code." }, 400);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Invalid JSON body." }, 400); }
  const group = body?.group;
  if (!validGroup(group)) return json({ error: "Group data is incomplete." }, 400);
  const serialized = JSON.stringify(group);
  if (serialized.length > 900000) return json({ error: "This group is too large to sync." }, 413);
  const updatedAt = new Date().toISOString();
  const result = await env.TABSY_DB.prepare("UPDATE shared_groups SET group_json = ?, updated_at = ? WHERE invite_code = ?")
    .bind(serialized, updatedAt, code).run();
  if (!result.meta?.changes) return json({ error: "This invite code is no longer active." }, 404);
  return json({ updatedAt });
}
