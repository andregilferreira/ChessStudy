/**
 * Future backend sync. Records carry `id`, `updatedAt` and `deletedAt`, so a
 * server can merge with last-write-wins and tombstones. The app currently
 * uses the no-op adapter; a real one would push records changed since the
 * last sync and pull remote changes into the same Dexie tables.
 */
export interface SyncAdapter {
  readonly enabled: boolean;
  /** Push local changes since `since` and pull remote ones. Returns the new sync point. */
  sync(since: number): Promise<number>;
}

export const noopSync: SyncAdapter = {
  enabled: false,
  async sync(since) {
    return since;
  },
};
