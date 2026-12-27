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

async function deviceHash(request) {
  const key = request.headers.get("x-tabsy-device") || "";
  if (key.length < 16) return "";
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("");
}

// What one device is allowed to see: its role, and which expenses are its own.
function view(stored, who) {
  const { _admin, ...group } = stored;
  group.members = (stored.members || []).map(({ _device, ...m }) => m);
  group.role = !_admin ? "open" : _admin === who ? "admin" : "member";
  group.expenses = stored.expenses.map(({ _owner, ...e }) => ({ ...e, mine: !!who && _owner === who }));
  return group;
}

const FIELDS = ["title", "amount", "category", "payerId", "date", "splitIds", "splitMode", "shares", "receipt"];
const changed = (a, b) => FIELDS.some(k => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
const strip = ({ mine, _owner, editAllowed, editRequested, ...e }) => e;
const added = (before = [], after = []) => after.filter(x => !before.some(y => y.id === x.id));

// A device may set UPI and phone on a member nobody else has claimed; the admin may edit anyone.
function profiles(before = [], result = [], next = [], who, isAdmin) {
  return result.map(m => {
    const o = before.find(x => x.id === m.id), n = next.find(x => x.id === m.id);
    if (!o) return m;
    const keys = ["upi", "phone", "email"];
    const wants = n && keys.some(k => (n[k] || "") !== (o[k] || ""));
    if (!wants || (!isAdmin && o._device && o._device !== who)) return o;
    return { ...o, ...Object.fromEntries(keys.map(k => [k, n[k] || ""])), ...(isAdmin ? {} : { _device: who }) };
  });
}

function merge(old, next, who) {
  const { role, _admin, ...incoming } = next;
  const previous = new Map(old.expenses.map(e => [e.id, e]));
  const fresh = added(old.expenses, next.expenses).map(e => ({ ...strip(e), _owner: who }));
  if (!old._admin || old._admin === who) {
    const kept = next.expenses.filter(e => previous.has(e.id)).map(e => {
      const o = previous.get(e.id), allowed = !!e.editAllowed;
      return { ...strip(e), _owner: o._owner, editAllowed: allowed, editRequested: !allowed && !!o.editRequested };
    });
    const members = profiles(old.members, next.members, next.members, who, true);
    return { ...incoming, members, _admin: old._admin, expenses: [...kept, ...fresh] };
  }
  // Members may add records, and change their own expense once after the admin allows it.
  const expenses = old.expenses.flatMap(o => {
    if (o._owner !== who) return [o];
    const e = next.expenses.find(x => x.id === o.id);
    if (o.editAllowed) {
      if (!e) return [];
      if (changed(o, e)) return [{ ...strip(e), _owner: who }];
      return [o];
    }
    return [{ ...o, editRequested: o.editRequested || !!e?.editRequested }];
  });
  const result = { ...old, expenses: [...expenses, ...fresh] };
  for (const k of ["members", "payments", "contributions"]) result[k] = [...(old[k] || []), ...added(old[k], next[k])];
  result.members = profiles(old.members, result.members, next.members, who, false);
  return result;
}

// Three-way merge so a stale phone cannot undo what others saved since it last synced.
const norm = v => Array.isArray(v) ? v.map(norm) : v && typeof v === "object"
  ? Object.fromEntries(Object.keys(v).sort().filter(k => k !== "mine" && !(/^edit(Allowed|Requested)$/.test(k) && !v[k])).map(k => [k, k === "receipt" ? String(v[k]).length : norm(v[k])]))
  : v;
const same = (a, b) => JSON.stringify(norm(a)) === JSON.stringify(norm(b));

function reconcile(base, current, next) {
  if (!base) return next;
  const result = { ...next };
  for (const k of ["name", "currency", "monthlyBudget", "budgets", "recurring"]) if (same(next[k], base[k])) result[k] = current[k];
  for (const k of ["members", "expenses", "payments", "contributions"]) {
    const map = list => new Map((list || []).map(x => [x.id, x]));
    const b = map(base[k]), o = map(current[k]), n = map(next[k]);
    result[k] = [...new Set([...o.keys(), ...n.keys()])].flatMap(id => {
      if (!o.has(id)) return b.has(id) ? [] : [n.get(id)];
      if (!n.has(id)) return b.has(id) ? [] : [o.get(id)];
      return [b.has(id) && same(n.get(id), b.get(id)) ? o.get(id) : n.get(id)];
    });
  }
  return result;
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

    const who = await deviceHash(request);
    const serialized = JSON.stringify(merge({ _admin: who, expenses: [] }, group, who));
    if (serialized.length > 900000) return json({ error: "This group is too large to share." }, 413);

    const now = new Date().toISOString();
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = makeCode();
      try {
        await env.TABSY_DB.prepare(
          "INSERT INTO shared_groups (invite_code, group_json, created_at, updated_at) VALUES (?, ?, ?, ?)"
        ).bind(code, serialized, now, now).run();
        return json({ code, updatedAt: now, group: view(JSON.parse(serialized), who) }, 201);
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
      return json({ group: view(JSON.parse(row.group_json), await deviceHash(request)), updatedAt: row.updated_at });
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
    const row = await env.TABSY_DB.prepare(
      "SELECT group_json, updated_at FROM shared_groups WHERE invite_code = ?"
    ).bind(code).first();
    if (!row) return json({ error: "This invite code is no longer active." }, 404);
    const who = await deviceHash(request);
    const old = JSON.parse(row.group_json);
    const merged = merge(old, reconcile(body.base, view(old, who), group), who);
    if (!old._admin && body.claim && who) merged._admin = who;
    const serialized = JSON.stringify(merged);
    if (serialized.length > 900000) return json({ error: "This group is too large to sync." }, 413);

    const updatedAt = new Date().toISOString();
    const result = await env.TABSY_DB.prepare(
      "UPDATE shared_groups SET group_json = ?, updated_at = ? WHERE invite_code = ?"
    ).bind(serialized, updatedAt, code).run();
    if (!result.meta?.changes) return json({ error: "This invite code is no longer active." }, 404);
    return json({ updatedAt, group: view(merged, who) });
  }

  if (request.method === "DELETE") {
    const row = await env.TABSY_DB.prepare("SELECT group_json FROM shared_groups WHERE invite_code = ?").bind(code).first();
    if (!row) return json({ ok: true });
    const who = await deviceHash(request);
    if (!who || JSON.parse(row.group_json)._admin !== who) return json({ error: "Only the admin can delete this group for everyone." }, 403);
    await env.TABSY_DB.prepare("DELETE FROM shared_groups WHERE invite_code = ?").bind(code).run();
    return json({ ok: true });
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
