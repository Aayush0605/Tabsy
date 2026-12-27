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

test('stale phones do not erase others; only admin deletes for all', async () => {
  const group = { name: 'T', members: [], contributions: [], expenses: [] };
  const { code, group: start } = await call('POST', '', 'a', { group });
  const send = (device, id) => call('PUT', '/' + code, device, { base: start, group: { ...start, expenses: [{ id, title: id, amount: 1 }] } });
  await send('m', 'one');
  const { group: end } = await send('a', 'two');
  assert.deepEqual(end.expenses.map(e => e.id).sort(), ['one', 'two']);
  assert.ok((await call('DELETE', '/' + code, 'm')).error);
});

test('members set their own payment details, not someone else\'s', async () => {
  const group = { name: 'T', members: [{ id: 'x', name: 'X' }], contributions: [], expenses: [] };
  const { code } = await call('POST', '', 'a', { group });
  const set = async (device, upi) => {
    const { group: g } = await call('GET', '/' + code, device);
    g.members[0].upi = upi;
    return (await call('PUT', '/' + code, device, { group: g })).group.members[0];
  };
  assert.equal((await set('m', 'x@bank')).upi, 'x@bank');
  assert.equal((await set('n', 'n@bank')).upi, 'x@bank');
  const admin = await set('a', 'fixed@bank');
  assert.equal(admin.upi, 'fixed@bank');
  assert.ok(!admin._device);
});
