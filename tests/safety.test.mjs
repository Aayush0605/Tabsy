import test from 'node:test';
import assert from 'node:assert';
import worker from '../worker/index.js';

function setup(extra = {}) {
  const rows = new Map();
  const db = { prepare: sql => ({ bind: (...v) => ({
    first: async () => { const r = rows.get(v[0]); const copy = r && { ...r }; await new Promise(f => setTimeout(f, 5)); return copy; },
    run: async () => {
      if (sql.startsWith('INSERT')) rows.set(v[0], { group_json: v[1], updated_at: v[3] });
      else {
        if (rows.get(v[2])?.updated_at !== v[3]) return { meta: { changes: 0 } };
        rows.set(v[2], { group_json: v[0], updated_at: v[1] });
      }
      return { meta: { changes: 1 } };
    }
  }) }) };
  const env = { TABSY_DB: db, ...extra };
  const call = async (method, path, device, body) => {
    const res = await worker.fetch(new Request('https://x/api/groups' + path, {
      method, headers: { 'x-tabsy-device': device.repeat(20) }, body: body && JSON.stringify(body) }), env);
    return { status: res.status, ...(await res.json()) };
  };
  return { call };
}
const seed = { id: 'g', name: 'T', members: [{ id: 'a', name: 'A' }], contributions: [], expenses: [] };

test('hostile values are removed before they are stored', async () => {
  const { call } = setup();
  const { code, group } = await call('POST', '', 'a', { group: seed });
  const bad = { ...group,
    members: [...group.members, { id: ['"><img src=x onerror=alert(1)>'], name: 'x' }, null],
    expenses: [{ id: 'e', title: { a: 1 }, amount: 'NaN', splitIds: 'oops', date: ['x'], receipt: 'javascript:1', extra: '<b>' }] };
  const res = await call('PUT', '/' + code, 'm', { base: group, group: bad });
  assert.equal(res.status, 200);
  assert.deepEqual(res.group.members.map(m => m.id), ['a']);
  const e = res.group.expenses[0];
  assert.deepEqual([e.title, e.amount, e.splitIds, e.date, e.receipt, e.extra], ['', 0, [], '', '', undefined]);
});

test('simultaneous saves keep both changes', async () => {
  const { call } = setup();
  const { code, group } = await call('POST', '', 'a', { group: seed });
  const add = id => call('PUT', '/' + code, 'm', { base: group, group: { ...group, expenses: [{ id, title: id, amount: 1 }] } });
  await Promise.all([add('one'), add('two'), add('three')]);
  const end = await call('GET', '/' + code, 'a');
  assert.deepEqual(end.group.expenses.map(e => e.id).sort(), ['one', 'three', 'two']);
});

test('payments added by members are labelled, and rate limits apply', async () => {
  const { call } = setup();
  const { code, group } = await call('POST', '', 'a', { group: seed });
  const res = await call('PUT', '/' + code, 'm', { base: group, group: { ...group, payments: [{ id: 'p', fromId: 'a', toId: 'a', amount: 1 }] } });
  assert.equal(res.group.payments[0].byMember, true);
  const blocked = setup({ CREATE_LIMIT: { limit: async () => ({ success: false }) } });
  assert.equal((await blocked.call('POST', '', 'a', { group: seed })).status, 429);
});
