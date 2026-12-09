// In-memory catalog cache, one per server instance.
//
// Why not the Next data cache: on Vercel, when an entry went stale every
// request fired its own refresh, and under load that sent ~57k requests a
// minute to Supabase and took the API down (2026-12-09). Here each key has at
// most one refresh in flight per instance; everyone else gets the last good
// value meanwhile. A failed refresh keeps serving the old value, so a slow or
// down database never multiplies the traffic.
//
// Panel changes call clearCatalogCache(), which empties the instance that ran
// the action; other instances catch up within FRESH_MS. Checkout still checks
// stock and price in the database, so a stale page can't sell what is gone.

export const FRESH_MS = 30_000;
// How long an old value may stand in while refreshes keep failing.
export const STALE_MS = 10 * 60_000;
// After a failed refresh, wait this long before trying again.
export const RETRY_MS = 5_000;
// A load that takes longer gives up, so one stuck request can never hold the
// key (and everyone waiting on it) forever.
export const LOAD_TIMEOUT_MS = 10_000;
const MAX_ENTRIES = 1_000;

type Entry = {
  has: boolean;
  value: unknown;
  freshUntil: number;
  staleUntil: number;
  // A failed load with nothing cached: answer with the same error until then.
  failedUntil: number;
  failure?: unknown;
  inflight?: Promise<unknown>;
};

const globalStore = globalThis as typeof globalThis & { __cake67CatalogCache?: Map<string, Entry> };
// globalThis so every bundle of the app (pages, actions, route handlers)
// shares one map per process.
const store = (globalStore.__cake67CatalogCache ??= new Map<string, Entry>());

export function clearCatalogCache() {
  store.clear();
}

export function catalogCacheSize() {
  return store.size;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`timed out after ${ms}ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function refresh<T>(key: string, entry: Entry, load: () => Promise<T>): Promise<T> {
  if (entry.inflight) return entry.inflight as Promise<T>;
  const run = (async () => {
    try {
      const value = await withTimeout(load(), LOAD_TIMEOUT_MS);
      const now = Date.now();
      entry.has = true;
      entry.value = value;
      entry.freshUntil = now + FRESH_MS;
      entry.staleUntil = now + STALE_MS;
      entry.failedUntil = 0;
      entry.failure = undefined;
      return value;
    } catch (error) {
      // Keep the old value; hold off the next try so a down database is not
      // hammered on every request.
      // Logged here, once per failed load (not once per waiting reader).
      console.error(`catalog cache ${key.slice(0, 120)}: ${error instanceof Error ? error.message.slice(0, 200) : error}`);
      if (entry.has) entry.freshUntil = Date.now() + RETRY_MS;
      else {
        entry.failedUntil = Date.now() + RETRY_MS;
        entry.failure = error;
      }
      throw error;
    } finally {
      entry.inflight = undefined;
    }
  })();
  entry.inflight = run;
  return run;
}

export async function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  let entry = store.get(key);
  if (!entry) {
    if (store.size >= MAX_ENTRIES) {
      const oldest = store.keys().next().value;
      if (oldest !== undefined) store.delete(oldest);
    }
    entry = { has: false, value: undefined, freshUntil: 0, staleUntil: 0, failedUntil: 0 };
    store.set(key, entry);
  }

  const now = Date.now();
  if (entry.has && now < entry.freshUntil) return entry.value as T;
  if (entry.has && now < entry.staleUntil) {
    // Serve the old value now; one refresh runs in the background.
    refresh(key, entry, load).catch(() => {}); // already logged in refresh()
    return entry.value as T;
  }
  // Nothing usable and the last load just failed: fail fast instead of
  // queueing another request to a database that is already struggling.
  if (!entry.has && now < entry.failedUntil) throw entry.failure;
  // Nothing usable yet: wait for the single shared load.
  return refresh(key, entry, load);
}
