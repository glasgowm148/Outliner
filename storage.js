// This module is copied into the static demo only. No sessions, network or disk.
import { cloneDb, createRow, normalizeDbObject } from './model.js';
import { items } from './notes.js';

export {
  DEFAULT_LIST_NAME, buildDbOperations, changesAlreadySaved, changeSetTouchesCollaborativeList,
  cloneDb, createDefaultDb, createId, createRow, normalizeDbObject,
  normalizeListName, normalizeText, parseDbBackupText, serializeDbBackup
} from './model.js';

let sample = normalizeDbObject({
  currentId: 'workshop',
  lists: [{
    id: 'workshop',
    name: 'Library workshop',
    rows: items.map(([text, level = 0, color = '']) => createRow(text, level, color))
  }]
});

export const readAuthSession = async () => ({
  authenticated: true,
  user: { id: 'demo', email: 'Demo editor' }
});
export const readStoredDb = async () => cloneDb(sample);
export async function writeStoredDb(snapshot) {
  sample = normalizeDbObject(cloneDb(snapshot));
  return cloneDb(sample);
}
export const writeStoredDbOps = (_before, after) => writeStoredDb(after);

export const readBootstrapState = () => ({ db: null, base: null, pending: false });
const noCache = () => false;
export {
  noCache as clearBootstrapDb, noCache as loadBootstrapDb, noCache as isBootstrapDbDirty,
  noCache as markBootstrapDbDirty, noCache as migrateLegacyBootstrapDb, noCache as writeBootstrapDb
};

async function serverOnly() {
  throw new Error('This action requires a self-hosted Outliner server.');
}
export {
  serverOnly as createListCheckpoint, serverOnly as disablePublicListShare,
  serverOnly as enablePublicListShare, serverOnly as leaveSharedList, serverOnly as loginUser,
  serverOnly as logoutUser, serverOnly as readListRevisions, serverOnly as readPublicList,
  serverOnly as readStorageStats, serverOnly as restoreListRevision, serverOnly as registerUser,
  serverOnly as revokeListShare, serverOnly as shareListWithEmail, serverOnly as updateListShareRole
};
