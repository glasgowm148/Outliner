import assert from 'node:assert/strict';
import { test } from 'node:test';
import { visibleSearchMeta } from '../../public/outline.js';
import { referenceSearch } from '../search-reference.mjs';

test('a hidden match shows the outer closed branch, even in a focused subtree', () => {
  const rows = [0, 1, 2, 3, 2, 0].map((level, i) => ({
    level, id: String(i), collapsed: i === 1 || i === 2, text: i === 3 ? 'target' : 'other'
  }));
  assert.deepEqual(visibleSearchMeta(rows, 1, 5, 1, 'target').map(r => [r.index, r.displayLevel]), [[1, 0]]);
  assert.deepEqual(visibleSearchMeta(rows, 1, 5, 1, 'none', '3').map(r => r.index), [1, 2, 3]);
});

test('search preserves matches, paths, collapsed parents and active editors in mixed outlines', () => {
  let seed = 123;
  const random = n => (seed = (seed * 16807) % 2147483647) % n;
  for (let run = 0; run < 250; run++) {
    let depth = 0;
    const rows = Array.from({ length: 90 }, (_, i) => ({
      id: String(i), level: i ? depth = Math.max(0, depth + random(3) - 1) : 0,
      text: random(3) ? 'other' : 'TARGET', collapsed: !random(5)
    }));
    const start = run % 2 ? 0 : random(70);
    let end = start + 1;
    if (start === 0) end = rows.length;
    else while (end < rows.length && rows[end].level > rows[start].level) end++;
    const editing = run % 3 ? String(random(rows.length)) : null;
    const result = visibleSearchMeta(rows, start, end, rows[start].level, 'target', editing);
    assert.deepEqual(result.map(meta => meta.index), referenceSearch(rows, start, end, 'target', editing));
  }
});

test('filtering 10,000 matches uses a bounded number of row reads per entry', () => {
  for (const level of [i => i, i => i ? 1 : 0]) {
    const rows = Array.from({ length: 10000 }, (_, i) => ({ id: String(i), level: level(i), text: 'tea' }));
    let reads = 0;
    const measured = new Proxy(rows, { get(target, key) { reads++; return target[key]; } });
    assert.equal(visibleSearchMeta(measured, 0, rows.length, 0, 'tea').length, rows.length);
    assert.ok(reads < rows.length * 8, reads + ' row reads');
  }
});
