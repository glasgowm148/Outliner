import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildDbOperations, cloneDb } from '../public/storage.js';
import { acknowledgeSave, resolveRow } from '../public/sync.js';

// Replay the example displayed in the static demo against two separate sessions
// on the disposable smoke-test server. Nothing is sent to a real account.
export async function checkThirdSave(baseUrl, requestJson) {
  const html = readFileSync('demo/conflict.html', 'utf8');
  const sample = JSON.parse(html.match(/<script type="application\/json" id="scenarios">(.+)<\/script>/)[1]).different;
  async function api(path, cookie, body, method = 'POST') {
    const result = await requestJson(baseUrl + path, { cookie, body, method });
    assert.equal(result.response.ok, true, path + ': ' + result.payload?.error);
    return result;
  }
  async function user(email) {
    return (await api('/api/auth/register', '', { email, password: 'local-workshop' })).cookie;
  }

  const owner = await user('sam@example.test');
  const other = await user('editor@example.test');
  const id = 'workshop';
  await api('/api/db', owner, { db: {
    currentId: id, lists: [{ id, name: 'Library workshop',
      rows: sample.before.map((row, i) => ({ ...row, id: 'setup-' + i })) }]
  } }, 'PUT');
  await api('/api/lists/workshop/share', owner, { email: 'editor@example.test', role: 'editor' });
  const read = async cookie => (await api('/api/db', cookie, undefined, 'GET')).payload.db;
  const plan = db => db.lists.find(list => list.id === id).rows;
  const visible = db => plan(db).map(({ text, level }) => ({ text, level }));

  const sam = await read(owner);
  const editor = await read(other);
  const first = cloneDb(sam);
  plan(first)[1].text = sample.first[1].text;
  await api('/api/db/ops', owner, buildDbOperations(sam, first));
  assert.deepEqual(visible(await read(owner)), sample.first);

  const second = cloneDb(editor);
  plan(second)[2].text = sample.local[2].text;
  const changes = buildDbOperations(editor, second);
  const reply = (await api('/api/db/ops', other, changes)).payload.db;
  assert.deepEqual(visible(reply), sample.saved);

  const third = cloneDb(second);
  plan(third)[2].text = 'Put out 20 chairs';
  // The old baseline would resend Sam's row with the original collection time.
  assert.deepEqual(buildDbOperations(reply, third).operations.map(op => op.row.id), ['setup-1', 'setup-2']);
  const base = acknowledgeSave(editor, second, reply, changes);
  const next = buildDbOperations(base, third);
  assert.deepEqual(next.operations.map(op => op.row.id), ['setup-2']);
  await api('/api/db/ops', other, next);
  assert.deepEqual(visible(await read(owner)), sample.third);
  assert.deepEqual(visible(await read(other)), sample.third);
  console.log('Three saves verified across two SQLite sessions, including the demo read-back.');

  // Removing a row between read and save must roll back the whole batch.
  const old = await read(other);
  const ownerDb = await read(owner);
  const withoutLast = cloneDb(ownerDb);
  const deleted = plan(withoutLast).pop();
  await api('/api/db/ops', owner, buildDbOperations(ownerDb, withoutLast));
  const local = cloneDb(old);
  plan(local)[0].text = 'Updated plan';
  plan(local).at(-1).text = 'Save this as a separate task';
  const removed = await requestJson(baseUrl + '/api/db/ops', {
    cookie: other, method: 'POST', body: buildDbOperations(old, local)
  });
  assert.equal(removed.response.status, 409);
  assert.equal(removed.payload.code, 'ROW_CONFLICT');
  assert.equal(removed.payload.details.deleted, true);
  assert.equal(removed.payload.details.serverRow, null);
  assert.deepEqual(visible(await read(owner)), visible(withoutLast));
  const copy = resolveRow({ ...removed.payload.details, baseDb: old, localDb: local }, 'copy-local');
  await api('/api/db/ops', other, buildDbOperations(copy.base, copy.local));
  const updated = await read(owner);
  assert.deepEqual(visible(updated), visible(local));
  assert.ok(plan(updated).every(row => row.id !== deleted.id));
  console.log('Remote deletion verified, including rollback and preserving the edit as a new row.');
}
