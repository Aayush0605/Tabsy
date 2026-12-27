import "../site/schema.js";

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

const { group: cleanGroup } = globalThis.tabsySchema;
// D1 rows are limited to 2 MB; leave headroom for the other columns.
const MAX_GROUP_BYTES = 1800000;
const MAX_BODY_BYTES = 4000000; // a sync carries the group plus its last-seen copy
const bytes = text => new TextEncoder().encode(text).length;

async function readBody(request) {
  if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) return { tooLarge: true };
  const text = await request.text();
  if (bytes(text) > MAX_BODY_BYTES) return { tooLarge: true };
  try { return { body: JSON.parse(text) }; }
  catch { return { invalid: true }; }
}

// Optional Cloudflare rate limit bindings (see wrangler.toml).
async function limited(limiter, request) {
  if (!limiter) return false;
  const { success } = await limiter.limit({ key: request.headers.get("cf-connecting-ip") || "unknown" });
  return !success;
}
const tooMany = () => json({ error: "Too many requests. Please wait a minute and try again." }, 429);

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
  const { _admin, ...group } = cleanGroup(stored);
  group.role = !_admin ? "open" : _admin === who ? "admin" : "member";
  group.expenses = group.expenses.map(({ _owner, ...e }) => ({ ...e, mine: !!who && _owner === who }));
  return group;
}

const FIELDS = ["title", "amount", "category", "payerId", "date", "splitIds", "splitMode", "shares", "receipt"];
const changed = (a, b) => FIELDS.some(k => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
const strip = ({ mine, _owner, editAllowed, editRequested, ...e }) => e;
const added = (before = [], after = []) => after.filter(x => !before.some(y => y.id === x.id));

function merge(old, next, who) {
  const { role, _admin, ...incoming } = next;
  const previous = new Map(old.expenses.map(e => [e.id, e]));
  const fresh = added(old.expenses, next.expenses).map(e => ({ ...strip(e), _owner: who }));
  if (!old._admin || old._admin === who) {
    const kept = next.expenses.filter(e => previous.has(e.id)).map(e => {
      const o = previous.get(e.id), allowed = !!e.editAllowed;
      return { ...strip(e), _owner: o._owner, editAllowed: allowed, editRequested: !allowed && !!o.editRequested };
    });
    return { ...incoming, _admin: old._admin, expenses: [...kept, ...fresh] };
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
  for (const k of ["members", "contributions"]) result[k] = [...(old[k] || []), ...added(old[k], next[k])];
  result.payments = [...(old.payments || []), ...added(old.payments, next.payments).map(p => ({ ...p, byMember: true }))];
  return result;
}

// The phone stores only "#<length>" for receipts in its last-seen copy.
const receiptSize = r => /^#\d+$/.test(r) ? Number(r.slice(1)) : String(r).length;

// Three-way merge so a stale phone cannot undo what others saved since it last synced.
const norm = v => Array.isArray(v) ? v.map(norm) : v && typeof v === "object"
  ? Object.fromEntries(Object.keys(v).sort().filter(k => k !== "mine" && !(/^edit(Allowed|Requested)$/.test(k) && !v[k])).map(k => [k, k === "receipt" ? receiptSize(v[k]) : norm(v[k])]))
  : v;
const same = (a, b) => JSON.stringify(norm(a)) === JSON.stringify(norm(b));

function reconcile(base, current, next) {
  if (!base) return next;
  const result = { ...next };
  for (const k of ["name", "currency", "monthlyBudget", "budgets", "recurring"]) if (same(next[k], base[k])) result[k] = current[k];
  for (const k of ["members", "expenses", "payments", "contributions"]) {
    const map = list => new Map((Array.isArray(list) ? list : []).filter(x => x && x.id).map(x => [x.id, x]));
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
    if (await limited(env.CREATE_LIMIT, request)) return tooMany();
    const { body, tooLarge, invalid } = await readBody(request);
    if (tooLarge) return json({ error: "This group is too large to share." }, 413);
    if (invalid) return json({ error: "Invalid JSON body." }, 400);

    if (!validGroup(body?.group)) return json({ error: "Group data is incomplete." }, 400);
    const group = cleanGroup(body.group);
    delete group.shareCode; delete group._sharedUpdatedAt; delete group._dirty;

    const who = await deviceHash(request);
    const serialized = JSON.stringify(cleanGroup(merge({ _admin: who, expenses: [] }, group, who)));
    if (bytes(serialized) > MAX_GROUP_BYTES) return json({ error: "This group is too large to share." }, 413);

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

  if (await limited(env.API_LIMIT, request)) return tooMany();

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
    const { body, tooLarge, invalid } = await readBody(request);
    if (tooLarge) return json({ error: "This group is too large to sync." }, 413);
    if (invalid) return json({ error: "Invalid JSON body." }, 400);

    if (!validGroup(body?.group)) return json({ error: "Group data is incomplete." }, 400);
    const group = cleanGroup(body.group);
    delete group.shareCode; delete group._sharedUpdatedAt; delete group._dirty;
    const who = await deviceHash(request);

    // Save only if nobody else saved since we read the row; otherwise merge again.
    for (let attempt = 0; attempt < 6; attempt++) {
      const row = await env.TABSY_DB.prepare(
        "SELECT group_json, updated_at FROM shared_groups WHERE invite_code = ?"
      ).bind(code).first();
      if (!row) return json({ error: "This invite code is no longer active." }, 404);
      const old = cleanGroup(JSON.parse(row.group_json));
      const merged = merge(old, reconcile(body.base, view(old, who), group), who);
      if (!old._admin && body.claim && who) merged._admin = who;
      const next = cleanGroup(merged);
      const serialized = JSON.stringify(next);
      if (bytes(serialized) > MAX_GROUP_BYTES) return json({ error: "This group is too large to sync. Remove some receipt photos." }, 413);

      // Strictly increasing, so two saves in the same millisecond stay distinct.
      const updatedAt = new Date(Math.max(Date.now(), (Date.parse(row.updated_at) || 0) + 1)).toISOString();
      const result = await env.TABSY_DB.prepare(
        "UPDATE shared_groups SET group_json = ?, updated_at = ? WHERE invite_code = ? AND updated_at = ?"
      ).bind(serialized, updatedAt, code, row.updated_at).run();
      if (result.meta?.changes) return json({ updatedAt, group: view(next, who) });
    }
    return json({ error: "The group is busy. Your change will be retried." }, 409);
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
      await env.TABSY_DB.prepare("SELECT 1 FROM shared_groups LIMIT 1").first();
      return json({ ok: true, worker: "tabsy", databaseConfigured: true, databaseReady: true });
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
