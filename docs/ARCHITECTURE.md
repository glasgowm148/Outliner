# Architecture

## Data Storage

The editor keeps three versions separate.

| Version | Purpose |
| --- | --- |
| Working copy | The rows on screen, including changes waiting to save. |
| Acknowledged copy | The last local snapshot accepted by SQLite, with revisions advanced for the rows that changed. This is the base for the next diff. |
| Server reply | All currently accessible lists, including other people's edits. Used on reload and to signal that newer content is available. |

The editor stays inactive until the first authenticated read completes. An unavailable server offers a retry. Only an explicit empty database response can initialise storage with a snapshot. Subsequent edits use `/api/db/ops`, including large batches. Each request is one SQLite transaction. The server permits up to 20,000 operations and 5 MiB per request. A rejected batch stays unsaved.

Queued saves calculate one diff when they reach the front of the queue. Responses are scoped to the signed-in session. The client records the draft and the original base in one per-user browser storage entry while a save is pending. If the browser loses a response, retry checks whether all intended changes are already present. An older draft without its base requires explicit recovery. A local backup is available before discarding it.

SQLite stores the canonical data in `data/outliner.sqlite` by default. Read [The third save](THREE-SAVES.md) for a worked example with two accounts and a regression test.

## Collaboration Model

List owners can share a list with a registered user by email, choose `Viewer` or `Editor`, change collaborator roles, remove collaborators, create or revoke a read-only public link, create named checkpoints, and restore earlier revisions.

Editors can edit shared rows, rename the shared list, and leave the shared list. Viewers can read, search, navigate, expand/collapse locally, and leave the shared list.

A stale update or delete returns HTTP 409 with a `ROW_CONFLICT`. A deleted target carries `deleted: true` and a null `serverRow`. A replacement gets a new ID. Conflicts roll back the entire operation batch, including any earlier changes.

Collaboration uses explicit saves and reloads. There are no live cursors, presence indicators, or CRDT merges.

## Static demo

`npm run build:demo` copies the editor, styles and parsing modules into `.tmp/demo/`. Serve that directory over HTTP. The demo uses the same row and list model as the self-hosted app. Its storage adapter starts with a fictional workshop plan, holds edits in memory and skips the bootstrap cache. Reloading resets the list. A content security policy blocks network connections from the editor.

The separate conflict page replays saved and restored rows from a local Outliner server. The smoke suite checks the three-save example against SQLite. Run the self-hosted app to try sharing or concurrent editing with other accounts.

## Project Structure

```text
.
├── .editorconfig
├── .env.example
├── .github/
├── CONTRIBUTING.md
├── LICENSE
├── README.md
├── server.js
├── docs/
├── public/
│   ├── app.js
│   ├── index.html
│   ├── markdown.js
│   ├── outline.js
│   ├── storage.js
│   └── styles.css
├── src/
│   └── server.cjs
├── SECURITY.md
├── tests/
└── data/
```

## Current Limits

- Collaboration is not live real-time editing.
- Conflict handling is row-based, not CRDT/OT.
- Public links are read-only.
- The app expects to run through the Node server; opening `public/index.html` directly bypasses auth and SQLite.
- `node:sqlite` is still experimental in Node.
