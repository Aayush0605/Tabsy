import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker/index.js";

function createDatabase() {
  const groups = new Map();
  return {
    groups,
    prepare(sql) {
      let values = [];
      return {
        bind(...args) {
          values = args;
          return this;
        },
        async run() {
          if (sql.startsWith("INSERT INTO shared_groups")) {
            const [code, groupJson, createdAt, updatedAt] = values;
            if (groups.has(code)) throw new Error("duplicate invite code");
            groups.set(code, { group_json: groupJson, created_at: createdAt, updated_at: updatedAt });
            return { meta: { changes: 1 } };
          }
          if (sql.startsWith("UPDATE shared_groups")) {
            const [groupJson, updatedAt, code] = values;
            const row = groups.get(code);
            if (!row) return { meta: { changes: 0 } };
            row.group_json = groupJson;
            row.updated_at = updatedAt;
            return { meta: { changes: 1 } };
          }
          throw new Error("Unexpected SQL in test: " + sql);
        },
        async first() {
          if (sql.includes("COUNT(*)")) return { groups: groups.size };
          if (sql.startsWith("SELECT group_json")) {
            const row = groups.get(values[0]);
            return row || null;
          }
          throw new Error("Unexpected SQL in test: " + sql);
        }
      };
    }
  };
}

const request = (path, method = "GET", body) => new Request("https://tabsy.test" + path, {
  method,
  headers: body === undefined ? {} : { "content-type": "application/json" },
  body: body === undefined ? undefined : JSON.stringify(body)
});

const sampleGroup = () => ({
  id: "group-test",
  name: "Smoke test group",
  members: [{ id: "member-1", name: "Tester" }],
  expenses: [],
  contributions: []
});

test("health endpoint reports missing D1 binding clearly", async () => {
  const response = await worker.fetch(request("/api/health"), {});
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {
    ok: false,
    worker: "tabsy",
    databaseConfigured: false
  });
});

test("health endpoint responds when D1 is configured", async () => {
  const response = await worker.fetch(request("/api/health"), { TABSY_DB: createDatabase() });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.ok, true);
  assert.equal(data.databaseReady, true);
  assert.equal(data.groups, 0);
});

test("group sharing validates input and supports create, read and update", async () => {
  const db = createDatabase();
  const env = { TABSY_DB: db };

  const invalid = await worker.fetch(request("/api/groups", "POST", { group: { name: "Missing fields" } }), env);
  assert.equal(invalid.status, 400);

  const created = await worker.fetch(request("/api/groups", "POST", { group: sampleGroup() }), env);
  assert.equal(created.status, 201);
  const createdData = await created.json();
  assert.match(createdData.code, /^[A-HJ-NP-Z2-9]{10}$/);
  assert.ok(createdData.updatedAt);

  const fetched = await worker.fetch(request("/api/groups/" + createdData.code), env);
  assert.equal(fetched.status, 200);
  const fetchedData = await fetched.json();
  assert.equal(fetchedData.group.name, "Smoke test group");

  const updatedGroup = { ...sampleGroup(), name: "Updated smoke test group" };
  const updated = await worker.fetch(request("/api/groups/" + createdData.code, "PUT", { group: updatedGroup }), env);
  assert.equal(updated.status, 200);

  const fetchedAgain = await worker.fetch(request("/api/groups/" + createdData.code), env);
  assert.equal((await fetchedAgain.json()).group.name, "Updated smoke test group");
});

test("group sharing rejects malformed invite codes and unknown codes", async () => {
  const env = { TABSY_DB: createDatabase() };
  const malformed = await worker.fetch(request("/api/groups/not-valid"), env);
  assert.equal(malformed.status, 400);

  const missing = await worker.fetch(request("/api/groups/ABCDEFG234"), env);
  assert.equal(missing.status, 404);
});
