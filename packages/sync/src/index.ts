/**
 * @oblicua-canvas/sync
 *
 * Sincronización del documento sobre Loro (CRDT): adaptador `DocBackend` para `core`,
 * persistencia local en IndexedDB y sincronización entre pestañas.
 * Usa APIs de Worker (no del DOM) para poder correr en un Web Worker.
 *
 * Arquitectura: docs/arquitectura.md §4.3 y §4.11; ADR 0005 y 0019.
 */
export { LOCAL_ORIGIN, LoroBackend, type LoroBackendOptions } from './loro/backend';
export {
  COMMENTS_MAP,
  CommentStore,
  type CommentStoreOptions,
  CommentsReadOnlyError,
  type NewComment,
  readComments,
  writeComments,
} from './loro/comments';
export {
  documentRoot,
  nodesTree,
  readFile,
  repairDocument,
  TREE_NAME,
  writeFile,
} from './loro/document';
export {
  DocumentLoadError,
  fileFromLoro,
  type LoroSession,
  loroFromFile,
  openLoroSession,
} from './loro/session';
export {
  type NewVersion,
  readVersions,
  VERSIONS_MAP,
  type VersionFrontier,
  type VersionPoint,
  VersionStore,
  type VersionStoreOptions,
  VersionsReadOnlyError,
} from './loro/versions';
export {
  copyRoomToDevice,
  duplicateStoredDocument,
  renameRoomDocument,
  renameStoredDocument,
} from './manage';
export {
  initLoro,
  type NewDocumentNames,
  newDocumentFile,
  type OpenDocument,
  type OpenDocumentOptions,
  openDocument,
  RemoteDeniedError,
  RemoteTimeoutError,
} from './open';
export {
  type Peer,
  PRESENCE_COLORS,
  Presence,
  type PresenceOptions,
  type PresencePoint,
  type PresenceReaction,
  type PresenceRect,
  type PresenceState,
  type PresenceTimer,
  type PresenceVotes,
  type PresenceVoting,
  presenceColor,
  presenceTextColor,
  readPeer,
} from './presence';
export {
  apiUrl,
  connectRemote,
  createRoom,
  createShareToken,
  openRemote,
  RemoteApiError,
  type RemoteConnection,
  type RemoteLink,
  type RemoteOptions,
  type RemotePermission,
  type RemoteStatus,
  readToken,
  roomUrl,
  type ShareLinkOptions,
  type TokenClaims,
} from './remote';
export { LocalPersistence, type PersistenceOptions, type SaveStatus } from './storage/persistence';
export {
  type DocumentMeta,
  DocumentRepository,
  type RepositoryOptions,
  type StoredContent,
  type StoredDocument,
} from './storage/repository';
export { TabSync, type TabSyncOptions } from './tabs/tab-sync';
export { pushStoredDocument } from './upload';
