import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  bootstrapDbKey, buildDbOperations, changesAlreadySaved, clearBootstrapDb,
  cloneDb, createRow, markBootstrapDbDirty, normalizeDbObject,
  readBootstrapState, readStoredDb, writeBootstrapDb, writeStoredDbOps
} from '../../public/storage.js';
import { acknowledgeSave, hasRemoteChanges, resolveRow } from '../../public/sync.js';

function outline() {
  return normalizeDbObject({
    currentId: 'plan',
    lists: [{ id: 'plan', name: 'Workshop', rows: [
      { id: 'time', text: '5 pm', revision: 3 },
      { id: 'chairs', text: '10 chairs', revision: 1 },
      { id: 'extra', text: 'Bring two spare chairs', level: 1 }
    ] }]
  });
}

const rows = db => db.lists[0].rows;

test('a third save cannot revert an unseen edit or delete a remote addition', () => {
  const base = outline();
  const sent = cloneDb(base);
  rows(sent)[1].text = '12 chairs';
  const server = cloneDb(sent);
  Object.assign(rows(server)[0], { text: '5.30 pm', revision: 4 });
  rows(server)[1].revision++;
  rows(server).push(createRow('Projector'));

  const ack = acknowledgeSave(base, sent, server, buildDbOperations(base, sent));
  assert.ok(hasRemoteChanges(ack, server));
  const queued = cloneDb(sent);
  rows(queued)[1].text = '14 chairs';
  const { operations } = buildDbOperations(ack, queued);
  assert.deepEqual(operations.map(op => [op.row.id, op.expectedRevision]), [['chairs', 2]]);

  // If the stale tab does later edit the first row, SQLite must see the
  // revision the person actually read, so a real conflict is still detected.
  rows(queued)[0].text = 'Collect keys at 5 pm';
  assert.equal(buildDbOperations(ack, queued).operations[0].expectedRevision, 3);
  assert.equal(rows(base)[1].revision, 1);
  assert.equal(rows(sent)[1].revision, 1);
});

test('queued edits and undo use the acknowledged revision for a newly inserted row', () => {
  const base = outline();
  const sent = cloneDb(base);
  rows(sent).push(createRow('Tea'));
  const saved = cloneDb(sent);
  rows(saved).at(-1).revision = 9;
  const ack = acknowledgeSave(base, sent, saved, buildDbOperations(base, sent));
  assert.equal(hasRemoteChanges(ack, saved), false);
  assert.equal(buildDbOperations(ack, base).operations[0].expectedRevision, 9);
  rows(sent).at(-1).text = 'Tea and coffee';
  assert.equal(buildDbOperations(ack, sent).operations[0].expectedRevision, 9);
});

function conflict() {
  const baseDb = outline();
  const localDb = cloneDb(baseDb);
  rows(localDb)[0].text = 'Jo will collect keys';
  rows(localDb)[1].text = 'Set out 15 chairs';
  const serverRow = { ...rows(baseDb)[0], text: '5.30 pm', revision: 4, position: 0 };
  return { listId: 'plan', rowId: 'time', serverRow, baseDb, localDb };
}

test('one conflict choice never authorises overwriting a second changed row', () => {
  for (const choice of ['keep-remote', 'copy-local', 'overwrite']) {
    const original = conflict();
    const { base, local } = resolveRow(original, choice);
    const { operations } = buildDbOperations(base, local);
    const second = operations.find(op => op.row.id === 'chairs');
    assert.equal(second.expectedRevision, 1);
    const first = operations.find(op => op.row.id === 'time');
    if (choice === 'overwrite') assert.equal(first.expectedRevision, 4);
    else assert.equal(first, undefined);
    assert.equal(rows(original.baseDb)[0].revision, 3);
    assert.equal(rows(original.localDb)[0].text, 'Jo will collect keys');
  }
});

test('copy local puts a fresh sibling after the complete remote subtree', () => {
  const input = conflict();
  const serverRow = { ...rows(input.baseDb)[1], text: '20 chairs', revision: 2 };
  const { local } = resolveRow({ ...input, rowId: 'chairs', serverRow }, 'copy-local');
  assert.deepEqual(rows(local).slice(1).map(r => [r.text, r.level]), [
    ['20 chairs', 0], ['Bring two spare chairs', 1], ['Set out 15 chairs', 0]
  ]);
  assert.notEqual(rows(local)[3].id, 'chairs');
  assert.equal(rows(local)[3].revision, 0);
});

test('deleting a changed row only retries against the version shown in the dialog', () => {
  const input = conflict();
  rows(input.localDb).shift();
  const keep = resolveRow(input, 'keep-remote');
  assert.equal(rows(keep.local)[0].text, '5.30 pm');
  const del = resolveRow(input, 'overwrite');
  assert.deepEqual(buildDbOperations(del.base, del.local).operations[0],
    { type: 'row-delete', rowId: 'time', listId: 'plan', expectedRevision: 4 });
  assert.throws(() => resolveRow({ ...input, rowId: 'unknown' }, 'overwrite'));
});

test('a lost acknowledgement is recognised only if every edit reached storage', () => {
  const base = outline();
  const sent = cloneDb(base);
  rows(sent)[0].text = '6 pm';
  rows(sent).splice(2, 1, createRow('Coffee'));
  const diff = buildDbOperations(base, sent);
  const reply = cloneDb(sent);
  rows(reply)[1].text = 'Other editor';
  assert.equal(changesAlreadySaved(reply, diff), true);
  assert.equal(changesAlreadySaved(base, diff), false);
  rows(reply)[2].text = 'Not yet saved';
  assert.equal(changesAlreadySaved(reply, diff), false);
  assert.equal(changesAlreadySaved(null, diff), false);
});

test('a draft and its original base are atomic, scoped and removed after success', t => {
  const data = new Map();
  const previous = globalThis.localStorage;
  t.after(() => { globalThis.localStorage = previous; });
  globalThis.localStorage = {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: key => data.delete(key)
  };
  const { baseDb, localDb } = conflict();
  assert.ok(writeBootstrapDb(localDb, 'editor', baseDb));
  assert.deepEqual(readBootstrapState('editor'), { db: localDb, base: baseDb, pending: true });
  assert.deepEqual(readBootstrapState('someone-else'), { db: null, base: null, pending: false });
  const setItem = globalThis.localStorage.setItem;
  globalThis.localStorage.setItem = () => { throw new Error('Quota exceeded'); };
  assert.equal(writeBootstrapDb(baseDb, 'editor'), false);
  assert.deepEqual(readBootstrapState('editor').db, localDb);
  globalThis.localStorage.setItem = setItem;
  assert.ok(writeBootstrapDb(localDb, 'editor'));
  assert.deepEqual(readBootstrapState('editor'), { db: localDb, base: null, pending: false });
  markBootstrapDbDirty('editor');
  assert.deepEqual(readBootstrapState('editor'), { db: localDb, base: null, pending: true });
  clearBootstrapDb('editor');
  assert.equal(data.has(bootstrapDbKey('editor')), false);
  assert.equal(data.size, 0);
});

test('an invalid successful response is neither an empty account nor a confirmed write', async t => {
  const previous = globalThis.fetch;
  t.after(() => { globalThis.fetch = previous; });
  globalThis.fetch = async () => Response.json({});
  await assert.rejects(readStoredDb(), /Invalid list response/);
  const next = outline();
  rows(next)[1].text = 'More chairs';
  await assert.rejects(writeStoredDbOps(outline(), next), /did not confirm/);
  globalThis.fetch = async () => Response.json({ db: null });
  assert.equal(await readStoredDb(), null);
});

test('a remote deletion can be accepted or copied, never overwritten or mistaken for an edit', () => {
  const input = { ...conflict(), serverRow: null, deleted: true };
  const accept = resolveRow(input, 'keep-remote');
  assert.deepEqual(rows(accept.local).map(r => r.id), ['chairs', 'extra']);
  assert.deepEqual(buildDbOperations(accept.base, accept.local).operations.map(op => op.row.id), ['chairs']);
  const copy = resolveRow(input, 'copy-local');
  const created = buildDbOperations(copy.base, copy.local).operations.find(op => op.type === 'row-create');
  assert.equal(created.row.text, 'Jo will collect keys');
  assert.notEqual(created.row.id, 'time');
  assert.throws(() => resolveRow(input, 'overwrite'));
  assert.throws(() => resolveRow({ ...input, deleted: false }, 'keep-remote'));
  rows(input.localDb).shift();
  const both = resolveRow(input, 'keep-remote');
  assert.equal(rows(both.local).length, 2);
  assert.throws(() => resolveRow(input, 'copy-local'));
});
