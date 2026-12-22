# The third save

Two editors can change different rows without a conflict. What happens if one of them saves again before reloading?

| Step | Sam's view | Jo's view | SQLite after the save |
| --- | --- | --- | --- |
| Open the list | 5 pm, 12 chairs | 5 pm, 12 chairs | 5 pm, 12 chairs |
| Sam changes the time | 5.30 pm, 12 chairs | 5 pm, 12 chairs | 5.30 pm, 12 chairs |
| Jo changes the count | 5.30 pm, 12 chairs | 5 pm, 18 chairs | 5.30 pm, 18 chairs |
| Jo changes the count again | 5.30 pm, 12 chairs | 5 pm, 20 chairs | **5.30 pm, 20 chairs** |

## Why the first two saves passed

The second save returns a complete snapshot. It contains Sam's new time and the revision number for that change. Jo's screen still shows 5 pm.

Previously the editor compared Jo's next save with that full reply. It saw two differences and sent both rows. The update to the time carried Sam's latest revision number, so SQLite accepted the change back to 5 pm. A test that ended after the second save would have passed.

## Which changes belong to Jo?

[The client](../public/app.js) serialises saves. [The acknowledgement step](../public/sync.js) starts with the outline Jo submitted and advances the revisions of rows written by that batch. Other rows retain their previous revisions. The next [diff](../public/storage.js) contains only the chair count.

If Jo deliberately edits the time, the old revision will trigger a conflict. Choosing a resolution approves only the revision shown for that row. A second conflicting row gets its own decision. Other changes are available on reload, which keeps an active draft and its undo history intact while someone else edits.

If the other person deleted the row, retrying the same update would fail indefinitely. **Keep deleted** accepts the removal and saves any unrelated changes. **Save as a new row** gives the edited text a fresh identity. Neither option restores the deleted ID.

## Repeat the test

With Node.js 24.3 or newer, run this from the repository root.

~~~sh
npm run test:smoke
npm run test:unit
~~~

[The replay test](../tests/three-saves.mjs) uses two accounts on a temporary loopback server. It checks that the old comparison would send two rows, the new one sends just one, and both accounts read back the same values shown in the [demo](../demo/conflict.html). The [unit tests](../tests/unit/sync.test.mjs) also check same-row conflicts, queued edits, undo, failed writes and lost acknowledgements.

## Limits

There is no live subscription. Ordering is positional. Concurrent moves may still need a manual review, and list renames have no per-title revision. A browser draft can help recover a failed request, but clearing site data, exhausting browser storage or logging out can lose unsaved work. Export a backup before switching devices or replacing a list.
