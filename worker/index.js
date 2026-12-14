const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store"
    }
  });
}

function validCode(code) {
  return /^[A-HJ-NP-Z2-9]{10}$/.test(code || "");
}

function validGroup(group) {
  return group && typeof group === "object" &&
    typeof group.name === "string" && group.name.trim().length > 0 &&
    Array.isArray(group.members) &&
    Array.isArray(group.expenses) &&
    Array.isArray(group.contributions);
}

function makeCode() {
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, byte => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join("");
}

async function handleGroups(request, env, url) {
  if (!env.TABSY_DB) {
    return json({ error: "Group sharing is not configured yet. Add the TABSY_DB D1 binding to the tabsy Worker." }, 503);
  }

  if (url.pathname === "/api/groups" && request.method === "POST") {
    let body;
    try { body = await request.json(); }
    catch { return json({ error: "Invalid JSON body." }, 400); }

    const group = body?.group;
    if (!validGroup(group)) return json({ error: "Group data is incomplete." }, 400);

    const serialized = JSON.stringify(group);
    if (serialized.length > 900000) return json({ error: "This group is too large to share." }, 413);

    const now = new Date().toISOString();
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = makeCode();
      try {
        await env.TABSY_DB.prepare(
          "INSERT INTO shared_groups (invite_code, group_json, created_at, updated_at) VALUES (?, ?, ?, ?)"
        ).bind(code, serialized, now, now).run();
        return json({ code, updatedAt: now }, 201);
      } catch (error) {
        if (attempt === 4) {
          console.error("Tabsy invite creation failed", error);
          return json({ error: "Could not create an invite code. Please try again." }, 500);
        }
      }
    }
  }

  const match = url.pathname.match(/^\/api\/groups\/([^/]+)$/);
  if (!match) return json({ error: "Not found." }, 404);
  const code = decodeURIComponent(match[1]).toUpperCase();
  if (!validCode(code)) return json({ error: "Invalid invite code." }, 400);

  if (request.method === "GET") {
    const row = await env.TABSY_DB.prepare(
      "SELECT group_json, updated_at FROM shared_groups WHERE invite_code = ?"
    ).bind(code).first();
    if (!row) return json({ error: "No group was found for that invite code." }, 404);
    try {
      return json({ group: JSON.parse(row.group_json), updatedAt: row.updated_at });
    } catch {
      return json({ error: "This group's saved data is damaged." }, 500);
    }
  }

  if (request.method === "PUT") {
    let body;
    try { body = await request.json(); }
    catch { return json({ error: "Invalid JSON body." }, 400); }

    const group = body?.group;
    if (!validGroup(group)) return json({ error: "Group data is incomplete." }, 400);
    const serialized = JSON.stringify(group);
    if (serialized.length > 900000) return json({ error: "This group is too large to sync." }, 413);

    const updatedAt = new Date().toISOString();
    const result = await env.TABSY_DB.prepare(
      "UPDATE shared_groups SET group_json = ?, updated_at = ? WHERE invite_code = ?"
    ).bind(serialized, updatedAt, code).run();
    if (!result.meta?.changes) return json({ error: "This invite code is no longer active." }, 404);
    return json({ updatedAt });
  }

  return json({ error: "Method not allowed." }, 405);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/health") {
      if (!env.TABSY_DB) return json({ ok: false, worker: "tabsy", databaseConfigured: false }, 503);
      const result = await env.TABSY_DB.prepare("SELECT COUNT(*) AS groups FROM shared_groups").first();
      return json({ ok: true, worker: "tabsy", databaseConfigured: true, databaseReady: true, groups: result?.groups ?? 0 });
    }
    if (url.pathname === "/api/groups" || url.pathname.startsWith("/api/groups/")) {
      try {
        return await handleGroups(request, env, url);
      } catch (error) {
        console.error("Tabsy group API error", error);
        return json({ error: "The group service is temporarily unavailable. Please try again." }, 500);
      }
    }

    return env.ASSETS.fetch(request);
  }
};
