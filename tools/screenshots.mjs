// Capture the editor against a fresh, disposable Outliner database.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';
import { items } from '../demo/notes.js';

const host = '127.0.0.1';
const output = resolve('output/playwright');
await mkdir(output, { recursive: true });
const directory = await mkdtemp(join(tmpdir(), 'outliner-preview-'));
const server = spawn(process.execPath, ['server.js'], {
  stdio: ['ignore', 'pipe', 'inherit'],
  env: {
    HOST: host, PORT: '0', OUTLINER_DATA_DIR: directory,
    OUTLINER_DB_PATH: join(directory, 'demo.sqlite')
  }
});
const stopped = once(server, 'exit');
let browser, context, page;
let log = '';
server.stdout.on('data', data => { log += data; });

try {
  for (let count = 0; count < 100 && !/127\.0\.0\.1:\d+/.test(log); count++) {
    if (server.exitCode !== null) break;
    await delay(50);
  }
  const base = log.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
  assert(base, 'The local demo server did not start');
  const headers = { 'Content-Type': 'application/json', 'X-Outliner-Request': '1' };
  let session;
  async function api(path, body, method = 'POST') {
    const response = await fetch(base + path, {
      method, headers: session ? { ...headers, Cookie: session } : headers,
      body: JSON.stringify(body), signal: AbortSignal.timeout(5000)
    });
    assert(response.ok, path + ' returned ' + response.status);
    session ??= response.headers.get('set-cookie')?.split(';')[0];
    return response.json();
  }

  const email = 'lee@example.org';
  const password = randomUUID();
  await api('/api/auth/register', { email, password });
  const rows = items.map(([text, level = 0, color = ''], i) =>
    ({ id: 'task-' + i, text, level, color, collapsed: false }));
  const listId = 'workshop';
  const db = { currentId: listId, lists: [{ id: listId, name: 'Library workshop', rows }] };
  await api('/api/db', { db }, 'PUT');
  await api('/api/lists/workshop/revisions', { label: 'Before edits' });

  browser = await chromium.launch({ headless: true, timeout: 15000 });
  context = await browser.newContext({ viewport: { width: 1070, height: 725 }, deviceScaleFactor: 1.5 });
  context.setDefaultTimeout(10000);
  page = await context.newPage();
  await page.goto(base);
  await page.locator('#authEmail').fill(email);
  await page.locator('#authPassword').fill(password);
  await page.locator('#authSubmitBtn').click();
  const original = page.locator('.row').filter({ hasText: 'Collect keys at 5 pm' });
  await original.waitFor();
  await page.mouse.move(1, 1);
  async function capture(name) {
    await page.screenshot({ path: join(output, name + '.png'), animations: 'disabled' });
  }
  await capture('editor');
  await page.setViewportSize({ width: 390, height: 770 });
  await capture('mobile');
  await page.setViewportSize({ width: 1070, height: 725 });
  // A second session edits the same row while the first still has the old revision.
  const latest = await api('/api/db', undefined, 'GET');
  const row = latest.db.lists[0].rows[1];
  await api('/api/db/ops', { currentId: listId, operations: [{
    type: 'row-update', listId, position: 1, expectedRevision: row.revision,
    row: { ...row, text: 'Collect keys at 5.30 pm' }
  }] });
  // Start after login so the footage contains only the fictional list.
  await page.screencast.start({
    path: join(output, 'resolve.webm'), size: { width: 1070, height: 724 }, quality: 95
  });
  try {
    // Leave enough reading time in the silent clip. Locators still gate every action.
    await delay(1300);
    await original.dblclick();
    const editor = page.locator('.editor');
    await editor.waitFor();
    await delay(600);
    await editor.evaluate(input => {
      const caret = 'Collect keys'.length;
      input.setSelectionRange(caret, caret);
    });
    await editor.pressSequentially(' from Jo', { delay: 110 });
    assert.equal(await editor.inputValue(), 'Collect keys from Jo at 5 pm');
    await delay(850);
    await page.locator('#searchInput').click();
    await page.locator('#conflictModal').waitFor();
    await capture('conflict');
    await delay(2700);
    const keepBoth = page.locator('#conflictCopyLocalBtn');
    await keepBoth.hover();
    await delay(950);
    await keepBoth.click();
    await page.locator('#conflictModal').waitFor({ state: 'hidden' });
    await page.locator('.row').filter({ hasText: 'Collect keys at 5.30 pm' }).waitFor();
    await page.locator('.row').filter({ hasText: 'Collect keys from Jo at 5 pm' }).waitFor();
    await page.mouse.move(1, 1);
    await capture('resolved');
    await delay(3000);
  } finally {
    await page.screencast.stop();
  }

  // Serve just the generated static files at a project subpath, with no backend.
  const blocked = [];
  const issues = [];
  page.on('pageerror', error => issues.push(error.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    const file = url.pathname.match(/^[/]Outliner[/]([a-z.-]*)$/)?.[1];
    if (url.origin !== 'https://example.invalid' || file === undefined || file.includes('..')) {
      blocked.push(url.pathname);
      return route.abort();
    }
    return route.fulfill({ path: join('.tmp/demo', file || 'index.html') });
  });
  await page.goto('https://example.invalid/Outliner/');
  await original.waitFor();
  await capture('sandbox');
  await page.setViewportSize({ width: 390, height: 820 });
  await capture('sandbox-mobile');
  await page.setViewportSize({ width: 1070, height: 725 });
  await original.dblclick();
  await page.locator('.editor').fill('Change of plan');
  await page.locator('#searchInput').click();
  await page.locator('.row').filter({ hasText: 'Change of plan' }).waitFor();
  await page.reload();
  await original.waitFor();
  await page.getByRole('link', { name: 'Try a conflict' }).click();
  const outline = page.locator('#outline .row');
  await page.locator('[data-choice="keep-remote"]').click();
  assert.equal(await outline.nth(1).textContent(), 'Collect keys at 5.30 pm');
  await page.locator('[data-choice="overwrite"]').click();
  assert.equal(await outline.nth(1).textContent(), 'Collect keys from Jo at 5 pm');
  await page.locator('[data-choice="copy-local"]').click();
  assert.equal(await outline.count(), 5);
  await page.locator('#restore').click();
  assert.equal(await outline.count(), 4);
  await page.locator('#different').click();
  await page.getByText('Put out 18 chairs', { exact: true }).last().waitFor();
  await page.setViewportSize({ width: 390, height: 800 });
  await capture('replay-mobile');
  const video = page.locator('#recording video');
  await video.evaluate(element => { element.muted = true; return element.play(); });
  await page.waitForFunction(() => document.querySelector('#recording video').currentTime > 0);
  await video.evaluate(element => element.pause());
  assert.deepEqual(blocked, []);
  assert.deepEqual(issues, []);
} finally {
  await page?.close().catch(() => {});
  await context?.close().catch(() => {});
  await browser?.close().catch(() => {});
  if (server.exitCode === null && !server.signalCode) server.kill('SIGTERM');
  const timeout = setTimeout(() => server.kill('SIGKILL'), 2000);
  await stopped;
  clearTimeout(timeout);
  await rm(directory, { recursive: true, force: true });
}
