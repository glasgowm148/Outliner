import { expect, test } from '@playwright/test';

async function start(page) {
  const response = await page.request.post('/api/auth/register', {
    data: { email: 'edit-' + crypto.randomUUID() + '@example.test', password: 'local-test-123' },
    headers: { 'X-Outliner-Request': '1' }
  });
  expect(response.ok()).toBeTruthy();
  const db = await read(page);
  const rows = db.lists[0].rows;
  rows[0].text = 'Collect keys';
  rows.push({ ...rows[0], id: crypto.randomUUID(), text: 'Call Jo', level: 1 });
  const seed = await page.request.put('/api/db', {
    data: { db }, headers: { 'X-Outliner-Request': '1' }
  });
  expect(seed.ok()).toBeTruthy();
  await page.goto('/');
  await expect(page.locator('#authScreen')).toBeHidden();
  await expect(page.locator('.row')).toHaveCount(2);
}

async function read(page) {
  return (await (await page.request.get('/api/db')).json()).db;
}

async function edit(page, index, text) {
  await page.locator('.row').nth(index).dblclick();
  await page.getByRole('textbox', { name: 'Edit row' }).fill(text);
  await page.locator('#searchInput').click();
}

test('an unavailable first read cannot turn starter content into a server write', async ({ page }) => {
  await start(page);
  const writes = [];
  await page.evaluate(() => localStorage.clear());
  page.on('request', req => {
    if (req.url().includes('/api/db') && req.method() !== 'GET') writes.push(req.method());
  });
  await page.route('**/api/db', route => route.fulfill({ status: 503, json: {} }), { times: 1 });
  await page.reload();
  await expect(page.locator('#retryLoad')).toBeFocused();
  await expect(page.locator('main')).toHaveJSProperty('inert', true);
  await page.keyboard.press('Enter');
  await expect(page.locator('.row').first()).toContainText('Collect keys');
  await expect(page.locator('#authScreen')).toBeHidden();
  expect(writes).toEqual([]);
});

test('reloading a failed save preserves the other editor’s update', async ({ page }) => {
  await start(page);
  await page.route('**/api/db/ops', route => route.fulfill({ status: 503, json: {} }), { times: 1 });
  await edit(page, 1, 'Call Jo on Monday');
  await expect(page.locator('#retrySave')).toBeVisible();

  const db = await read(page);
  const list = db.lists[0];
  const row = list.rows[0];
  const remote = await page.request.post('/api/db/ops', {
    headers: { 'X-Outliner-Request': '1' },
    data: { currentId: db.currentId, operations: [{
      type: 'row-update', listId: list.id, position: 0,
      row: { ...row, text: 'Keys at 5.30' }, expectedRevision: row.revision
    }] }
  });
  expect(remote.ok()).toBeTruthy();
  await page.reload();
  await expect(page.locator('#authScreen')).toBeHidden();
  await expect(page.locator('.row').first()).toContainText('Keys at 5.30');
  expect((await read(page)).lists[0].rows.map(r => r.text)).toEqual(['Keys at 5.30', 'Call Jo on Monday']);
});

test('an edit to a deleted row can be saved under a fresh id', async ({ page }) => {
  await start(page);
  const db = await read(page);
  const list = db.lists[0];
  const removed = list.rows[1];
  const response = await page.request.post('/api/db/ops', {
    headers: { 'X-Outliner-Request': '1' },
    data: { currentId: db.currentId, operations: [{
      type: 'row-delete', listId: list.id, rowId: removed.id, expectedRevision: removed.revision
    }] }
  });
  expect(response.ok()).toBeTruthy();
  await edit(page, 1, 'Call Jo after lunch');
  await expect(page.locator('#conflictKeepRemoteBtn')).toHaveText('Keep deleted');
  await expect(page.locator('#conflictOverwriteBtn')).toBeHidden();
  await page.getByRole('button', { name: 'Save as a new row' }).click();
  await expect(page.locator('#conflictModal')).toBeHidden();
  const saved = (await read(page)).lists[0].rows;
  expect(saved.map(row => row.text)).toEqual(['Collect keys', 'Call Jo after lunch']);
  expect(saved[1].id).not.toBe(removed.id);
});

test('retry after a lost acknowledgement skips an already committed batch', async ({ page }) => {
  await start(page);
  let writes = 0;
  await page.route('**/api/db/ops', async route => {
    writes++;
    const saved = await route.fetch();
    expect(saved.ok()).toBeTruthy();
    await route.abort('failed');
  });
  await edit(page, 1, 'Already received');
  await page.locator('#retrySave').click();
  await expect(page.locator('#saveStatus')).toBeHidden();
  await expect(page.locator('#conflictModal')).toBeHidden();
  expect(writes).toBe(1);
  expect((await read(page)).lists[0].rows[1].text).toBe('Already received');
});

test('keyboard users can toggle a branch, exit its menu, and edit by name', async ({ page }) => {
  await start(page);
  const collapse = page.getByRole('button', { name: 'Collapse Collect keys' });
  await collapse.focus();
  await page.keyboard.press('Space');
  const expand = page.getByRole('button', { name: 'Expand Collect keys' });
  await expect(expand).toBeFocused();
  await expect(expand).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('.row')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(collapse).toBeFocused();
  const menu = page.getByRole('button', { name: 'Row options for Call Jo' });
  await menu.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Edit', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('textbox', { name: 'Edit row' })).toBeFocused();
});
