import { useEffect, useState, useSyncExternalStore } from 'react';
import { PowerSyncDatabase, type PowerSyncBackendConnector } from '@powersync/web';
import { supabase } from '@/integrations/supabase/client';
import { appSchema, streamNames, columns, config } from './schema';
import { createLocalReadClient } from './localReadClient';

const endpoint = import.meta.env.VITE_POWERSYNC_URL?.trim();
type State = { configured: boolean; database: PowerSyncDatabase | null; userId: string | null; ready: boolean; connected: boolean; error: string };
let state: State = { configured: !!endpoint, database: null, userId: null, ready: false, connected: false, error: '' };
const listeners = new Set<() => void>();
let started = false;
let authRevision = 0;
let requestedUserId: string | null | undefined;
let lifecycle = Promise.resolve();
let removeStatusListener: (() => void) | undefined;
let removeManifestListener: (() => void) | undefined;
const publish = (patch: Partial<State>) => {
  if (Object.entries(patch).every(([key, value]) => state[key as keyof State] === value)) return;
  state = { ...state, ...patch };
  listeners.forEach(listener => listener());
};

async function switchUser(userId: string | null, revision: number) {
  if (revision !== authRevision) return;
  const previous = state.database;
  removeStatusListener?.(); removeManifestListener?.();
  publish({ database: null, userId: null, ready: false, connected: false, error: '' });
  if (previous) { await previous.disconnectAndClear(); await previous.close(); }
  if (!userId || revision !== authRevision) return;
  const project = new URL(import.meta.env.VITE_SUPABASE_URL).hostname.replace(/[^a-z0-9]/gi, '_');
  const instance = new URL(endpoint).hostname.replace(/[^a-z0-9]/gi, '_');
  const database = new PowerSyncDatabase({
    schema: appSchema,
    database: { dbFilename: `${config.app}-${project}-${instance}-${userId}.sqlite` },
  });
  publish({ database, userId });
  const connector: PowerSyncBackendConnector = {
    async fetchCredentials() {
      const { data: { session }, error } = await supabase.auth.getSession();
      if (error) throw error;
      if (!session || session.user.id !== userId || revision !== authRevision) return null;
      return { endpoint, token: session.access_token, expiresAt: session.expires_at ? new Date(session.expires_at * 1000) : undefined };
    },
    async uploadData(db) {
      // This integration exposes only SELECT. Never silently acknowledge writes.
      if (await db.getNextCrudTransaction()) throw new Error('Application PowerSync cache is read-only. Use the existing save operation.');
    },
  };
  const update = async () => {
    if (state.database !== database || revision !== authRevision) return;
    const status = database.currentStatus;
    try {
      const streamsSynced = streamNames.every(name => status.forStream(database.syncStream(name))?.subscription?.hasSynced);
      const manifest = streamsSynced ? await database.getOptional<{ version: number }>(
        `SELECT version FROM "${config.manifestTable}" WHERE id = ?`, [userId],
      ) : null;
      if (state.database !== database || revision !== authRevision) return;
      publish({ ready: streamsSynced && manifest?.version === 1, connected: status.connected,
        error: status.downloadError ? 'Live sync is disconnected. Reconnecting…'
          : streamsSynced && !manifest ? 'Application sync rules are not installed on this PowerSync instance.' : '' });
    } catch { if (state.database === database) publish({ ready: false, error: 'The local live database could not be read.' }); }
  };
  removeStatusListener = database.registerListener({ statusChanged: () => { void update(); } });
  await database.init();
  if (revision !== authRevision) return;
  removeManifestListener = database.onChange({ onChange: () => update() }, { tables: [config.manifestTable] });
  await update();
  await database.connect(connector, { includeDefaultStreams: false, appMetadata: { app: config.app } });
  // The shared instance also serves three other apps. Application opts in explicitly
  // instead of making every connected application download Application tables.
  for (const name of streamNames) {
    if (revision !== authRevision) return;
    await database.syncStream(name).subscribe();
  }
}

export function startPowerSync() {
  if (started || !endpoint) return;
  started = true;
  try { if (new URL(endpoint).protocol !== 'https:') throw new Error(); }
  catch { publish({ error: 'PowerSync requires a valid HTTPS instance URL.' }); return; }
  const schedule = (userId: string | null) => {
    if (requestedUserId === userId) return;
    requestedUserId = userId;
    const revision = ++authRevision;
    // Invalidate old-user reads synchronously, even if opening/closing SQLite
    // is still queued. A rapid A -> B -> A transition must keep the latest user.
    if (state.userId !== userId) publish({ ready: false, connected: false });
    // Never await SDK/auth operations within Supabase's auth callback.
    setTimeout(() => {
      lifecycle = lifecycle.then(() => switchUser(userId, revision)).catch(() => {
        if (revision === authRevision) {
          requestedUserId = undefined;
          publish({ ready: false, error: 'Live sync could not start. Server refresh remains available.' });
        }
      });
    }, 0);
  };
  supabase.auth.onAuthStateChange((_event, session) => { schedule(session?.user.id ?? null); });
  const initialRevision = authRevision;
  void supabase.auth.getSession().then(({ data: { session } }) => {
    if (initialRevision === authRevision) schedule(session?.user.id ?? null);
  });
}

export function usePowerSync() {
  return useSyncExternalStore(callback => { listeners.add(callback); return () => { listeners.delete(callback); }; }, () => state);
}
export function getPowerSyncState() { return state; }
export function getLiveReadClient(table?: string): any {
  return state.ready && state.database && (!table || Object.prototype.hasOwnProperty.call(columns, table)) ? createLocalReadClient(state.database) : supabase;
}
export function hasLocalReads(table?: string) { return state.ready && !!state.database && (!table || Object.prototype.hasOwnProperty.call(columns, table)); }

// A single bounded SQLite listener replaces per-screen network subscriptions.
export function useLiveRevision(tables: readonly string[]) {
  const sync = usePowerSync();
  const [revision, setRevision] = useState(0);
  const tableKey = JSON.stringify(tables.filter(table => Object.prototype.hasOwnProperty.call(columns, table)));
  useEffect(() => {
    if (!sync.ready || !sync.database || tableKey === '[]') return;
    return sync.database.onChange({ onChange: () => setRevision(value => value + 1) }, { tables: JSON.parse(tableKey), throttleMs: 250 });
  }, [sync.ready, sync.database, tableKey]);
  return `${sync.userId || ''}:${sync.ready}:${revision}`;
}
