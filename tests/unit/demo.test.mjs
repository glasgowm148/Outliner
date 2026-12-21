import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

execFileSync(process.execPath, ['tools/build-demo.mjs']);
const storage = await import('../../.tmp/demo/storage.js');

test('the demo works from a subdirectory without a server connection', () => {
  const html = readFileSync('.tmp/demo/index.html', 'utf8');
  assert.match(html, /connect-src 'none'/);
  assert.match(html, /href="conflict.html"/);
  assert.doesNotMatch(html, /(?:src|href)="\//);
  assert.equal(storage.loadBootstrapDb(), false);
});

test('the demo isolates unsaved edits and starts over on reload', async () => {
  const snapshot = await storage.readStoredDb();
  const before = snapshot.lists[0].rows[1].text;
  snapshot.lists[0].rows[1].text = 'Change the time';
  assert.equal((await storage.readStoredDb()).lists[0].rows[1].text, before);
  await storage.writeStoredDbOps(null, snapshot);
  assert.equal((await storage.readStoredDb()).lists[0].rows[1].text, 'Change the time');
  const fresh = await import('../../.tmp/demo/storage.js?fresh');
  assert.equal((await fresh.readStoredDb()).lists[0].rows[1].text, before);
  await assert.rejects(storage.enablePublicListShare(), /self-hosted/);
});
