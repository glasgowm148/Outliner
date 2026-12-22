import { cloneDb, createId, normalizeDbObject } from './storage.js';

// A reply includes the entire account, even rows the editor has never seen.
// Diff the next local save against what this editor sent. Only advance revisions
// for rows the server acknowledged in this batch. This also covers undo and
// queued edits whose snapshots predate the previous save's reply.
export function acknowledgeSave(base, sent, saved, changes) {
  if (!base) return normalizeDbObject(saved);
  const acknowledged = normalizeDbObject(sent);
  const written = new Set();
  for (const op of changes.operations) {
    if (op.type === 'row-create' || op.type === 'row-update') written.add(op.row.id);
  }

  const revisions = new Map();
  for (const list of base.lists) {
    for (const row of list.rows) revisions.set(row.id, row.revision);
  }
  for (const list of saved.lists) {
    for (const row of list.rows) {
      if (written.has(row.id)) revisions.set(row.id, row.revision);
    }
  }
  for (const list of acknowledged.lists) {
    for (const row of list.rows) row.revision = revisions.get(row.id) ?? 0;
  }
  return acknowledged;
}

export function hasRemoteChanges(local, saved) {
  if (local.lists.length !== saved.lists.length) return true;
  return local.lists.some((list, i) => {
    const other = saved.lists[i];
    return list.id !== other.id || list.name !== other.name || list.canEdit !== other.canEdit
      || list.rows.length !== other.rows.length || list.rows.some((row, j) => {
        const next = other.rows[j];
        return row.id !== next.id || row.revision !== next.revision || row.text !== next.text
          || row.level !== next.level || row.color !== next.color || row.collapsed !== next.collapsed;
      });
  });
}

// The operation batch rolled back. A choice authorises exactly one observed
// revision. Other edits keep their original preconditions, even if that means
// asking about a second conflict on retry.
export function resolveRow(conflict, strategy) {
  const { listId, rowId, serverRow } = conflict;
  const base = cloneDb(conflict.baseDb);
  const local = cloneDb(conflict.localDb);
  const before = base.lists.find(list => list.id === listId)?.rows;
  const after = local.lists.find(list => list.id === listId)?.rows;
  const index = before?.findIndex(row => row.id === rowId) ?? -1;
  const deleted = conflict.deleted === true && serverRow === null;
  if (index < 0 || !after || (!deleted && serverRow?.id !== rowId)) {
    throw new Error('Could not match this edit to the saved row. Download a backup before reloading.');
  }
  const localIndex = after.findIndex(row => row.id === rowId);
  if (deleted) {
    before.splice(index, 1);
    if (strategy === 'keep-remote') {
      if (localIndex >= 0) after.splice(localIndex, 1);
    } else if (strategy === 'copy-local' && localIndex >= 0) {
      after[localIndex] = { ...after[localIndex], id: createId(), revision: 0 };
    } else {
      throw new Error('A deleted row can only be kept as a new copy.');
    }
    return { base, local };
  }
  const remote = cloneDb(serverRow);
  delete remote.position;
  before[index] = remote;
  if (strategy === 'overwrite') return { base, local };
  if (strategy !== 'keep-remote' && strategy !== 'copy-local') throw new Error('Unknown conflict choice.');
  if (localIndex < 0) {
    // Undo just this deletion. Keep any other deletions in the batch.
    after.splice(index, 0, cloneDb(remote));
  } else {
    const edited = after[localIndex];
    after[localIndex] = cloneDb(remote);
    if (strategy === 'copy-local') {
      let end = localIndex + 1;
      while (end < after.length && after[end].level > remote.level) end++;
      after.splice(end, 0, { ...edited, id: createId(), revision: 0, level: remote.level });
    }
  }
  return { base, local };
}
