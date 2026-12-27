import test from 'node:test';
import assert from 'node:assert';
import worker from '../worker/index.js';

let row;
const env = { TABSY_DB: { prepare: sql => ({ bind: (...v) => ({
  first: async () => row,
  run: async () => { row = { group_json: sql.startsWith('INSERT') ? v[1] : v[0], updated_at: v[2] }; return { meta: { changes: 1 } }; }
}) }) } };
const call = async (method, path, device, body) => (await worker.fetch(new Request('https://x/api/groups' + path, {
  method, headers: { 'x-tabsy-device': device.repeat(20) }, body: body && JSON.stringify(body) }), env)).json();

test('only admin edits others; members need permission', async () => {
  const exp = { id: 'e1', title: 'Cab', amount: 100 };
  const { code } = await call('POST', '', 'a', { group: { name: 'T', members: [], contributions: [], expenses: [exp] } });
  let { group } = await call('GET', '/' + code, 'm');
  assert.equal(group.role, 'member');
  group.expenses[0].amount = 1;
  group.expenses.push({ id: 'e2', title: 'Tea', amount: 20 });
  ({ group } = await call('PUT', '/' + code, 'm', { group }));
  assert.equal(group.expenses[0].amount, 100);
  group.expenses[1].amount = 30;
  group.expenses[1].editAllowed = true;
  ({ group } = await call('PUT', '/' + code, 'm', { group }));
  assert.equal(group.expenses[1].amount, 20);
  const admin = (await call('GET', '/' + code, 'a')).group;
  admin.expenses[1].editAllowed = true;
  await call('PUT', '/' + code, 'a', { group: admin });
  group.expenses[1].amount = 30;
  ({ group } = await call('PUT', '/' + code, 'm', { group }));
  assert.equal(group.expenses[1].amount, 30);
  assert.ok(!group.expenses[1].editAllowed);
});
