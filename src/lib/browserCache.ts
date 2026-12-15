/**
 * Multi-tier client-side browser cache for Valence:
 *  - L1: Bounded in-memory LRU cache (sub-millisecond reads, strict RAM cap)
 *  - L2: Persistent IndexedDB object store (survives reloads, counters network throttle)
 *  - Media Cache: Browser Cache Storage API + singleton local Blob URLs for instant 0ms audio/media seeking
 *  - Singleflight coalescing + transient-error retry with backoff for throttled networks
 */

interface CacheEnvelope<T = unknown> {
  key: string;
  value: T;
  expiresAt: number;
  createdAt: number;
  scope: 'user' | 'public';
}

const DB_NAME = 'valence_perf_cache_v1';
const DB_VERSION = 1;
const STORE_NAME = 'kv_cache';
const MEDIA_CACHE_NAME = 'valence-media-v1';

const L1_MAX_ENTRIES = 120;
const L2_MAX_ENTRIES = 220;

const l1Cache = new Map<string, CacheEnvelope>();
const inflightRequests = new Map<string, Promise<unknown>>();

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openCacheDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'key' });
          store.createIndex('expiresAt', 'expiresAt', { unique: false });
          store.createIndex('scope', 'scope', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
}

function l1Set(envelope: CacheEnvelope): void {
  if (l1Cache.has(envelope.key)) {
    l1Cache.delete(envelope.key);
  }
  l1Cache.set(envelope.key, envelope);
  while (l1Cache.size > L1_MAX_ENTRIES) {
    const oldestKey = l1Cache.keys().next().value;
    if (oldestKey !== undefined) {
      l1Cache.delete(oldestKey);
    } else {
      break;
    }
  }
}

async function l2Get<T>(key: string): Promise<CacheEnvelope<T> | null> {
  const db = await openCacheDb();
  if (!db) return null;

  return new Promise<CacheEnvelope<T> | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => {
        const rec = req.result as CacheEnvelope<T> | undefined;
        resolve(rec ?? null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function l2Set(envelope: CacheEnvelope): Promise<void> {
  const db = await openCacheDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(envelope);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });

  // Occasional non-blocking eviction check to keep IndexedDB footprint lean
  if (Math.random() < 0.08) {
    void pruneL2Cache();
  }
}

async function pruneL2Cache(): Promise<void> {
  const db = await openCacheDb();
  if (!db) return;

  try {
    const now = Date.now();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => {
      const rows = (req.result as CacheEnvelope[]) || [];
      const valid: CacheEnvelope[] = [];
      for (const row of rows) {
        if (row.expiresAt <= now) {
          store.delete(row.key);
        } else {
          valid.push(row);
        }
      }
      if (valid.length > L2_MAX_ENTRIES) {
        valid.sort((a, b) => a.createdAt - b.createdAt);
        const overflow = valid.length - L2_MAX_ENTRIES;
        for (let i = 0; i < overflow; i++) {
          store.delete(valid[i].key);
        }
      }
    };
  } catch {
    // Non-fatal maintenance
  }
}

/**
 * Fast, deterministic FNV-1a 64-bit-equivalent dual-32 hash for structured cache keys.
 * Runs synchronously in <0.2ms with zero async crypto overhead.
 */
export function fingerprintPayload(payload: unknown): string {
  const raw = typeof payload === 'string' ? payload : JSON.stringify(payload);
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < raw.length; i++) {
    const c = raw.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + ((i & 0xff) << 3);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(36)}_${(h2 >>> 0).toString(36)}_${raw.length.toString(36)}`;
}

export async function getCachedValue<T>(key: string): Promise<T | null> {
  const now = Date.now();

  const memHit = l1Cache.get(key);
  if (memHit) {
    if (memHit.expiresAt > now) {
      // Refresh LRU order
      l1Cache.delete(key);
      l1Cache.set(key, memHit);
      return memHit.value as T;
    }
    l1Cache.delete(key);
  }

  const diskHit = await l2Get<T>(key);
  if (diskHit && diskHit.expiresAt > now) {
    l1Set(diskHit);
    return diskHit.value;
  }

  return null;
}

export async function setCachedValue<T>(
  key: string,
  value: T,
  ttlMs: number,
  options?: { persist?: boolean; scope?: 'user' | 'public' }
): Promise<void> {
  const now = Date.now();
  const envelope: CacheEnvelope<T> = {
    key,
    value,
    createdAt: now,
    expiresAt: now + ttlMs,
    scope: options?.scope ?? 'user',
  };
  l1Set(envelope);
  if (options?.persist !== false) {
    await l2Set(envelope);
  }
}

/**
 * Singleflight + multi-tier cache wrapper:
 * Checks L1 RAM -> L2 IndexedDB -> coalesced inflight promise -> fresh loader.
 */
export async function withBrowserCache<T>(
  key: string,
  ttlMs: number,
  loader: () => Promise<T>,
  options?: { persist?: boolean; scope?: 'user' | 'public' }
): Promise<T> {
  const cached = await getCachedValue<T>(key);
  if (cached !== null) {
    return cached;
  }

  const existing = inflightRequests.get(key);
  if (existing) {
    return existing as Promise<T>;
  }

  const promise = loader()
    .then(async (result) => {
      await setCachedValue(key, result, ttlMs, options);
      return result;
    })
    .finally(() => {
      inflightRequests.delete(key);
    });

  inflightRequests.set(key, promise);
  return promise;
}

/**
 * Clears all user-scoped cached entries (called on sign-out so private workspace data
 * never persists across user accounts on shared browsers). Public media cache stays intact.
 */
export async function clearUserScopedBrowserCache(): Promise<void> {
  for (const [key, entry] of l1Cache.entries()) {
    if (entry.scope === 'user') {
      l1Cache.delete(key);
    }
  }

  const db = await openCacheDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = (req.result as CacheEnvelope[]) || [];
        for (const row of rows) {
          if (row.scope === 'user') {
            store.delete(row.key);
          }
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/**
 * Resilient fetch wrapper that automatically retries transient network stalls (502/503/504
 * or offline hiccups during throttled connections) with jittered exponential backoff.
 * Never retries 4xx or 429 rate-limit responses.
 */
export async function fetchWithResilientRetry(
  input: RequestInfo | URL,
  init?: RequestInit,
  maxRetries = 2
): Promise<Response> {
  let attempt = 0;
  let lastError: unknown = null;

  while (attempt <= maxRetries) {
    if (init?.signal?.aborted) {
      throw new DOMException('Request aborted', 'AbortError');
    }
    try {
      const res = await fetch(input, init);
      if (res.status !== 502 && res.status !== 503 && res.status !== 504) {
        return res;
      }
      if (attempt === maxRetries) {
        return res;
      }
    } catch (err) {
      if (
        init?.signal?.aborted ||
        (err instanceof DOMException && err.name === 'AbortError') ||
        (err instanceof Error && err.name === 'AbortError')
      ) {
        throw err;
      }
      lastError = err;
      if (attempt === maxRetries) {
        throw err;
      }
    }

    const baseDelay = 320 * Math.pow(2, attempt);
    const jitter = Math.floor(Math.random() * 140);
    await new Promise((r) => window.setTimeout(r, baseDelay + jitter));
    attempt += 1;
  }

  throw lastError instanceof Error ? lastError : new Error('Network request failed.');
}

const mediaBlobUrls = new Map<string, string>();
const mediaBlobRefCounts = new Map<string, number>();
const mediaRevokeTimers = new Map<string, number>();
const mediaInflight = new Map<string, Promise<string>>();

/**
 * Returns an already-live local Blob URL synchronously if available (and cancels any pending revoke).
 */
export function getReadyMediaBlobUrl(url: string): string | null {
  const existing = mediaBlobUrls.get(url);
  if (!existing) return null;
  const pendingTimer = mediaRevokeTimers.get(url);
  if (pendingTimer !== undefined) {
    window.clearTimeout(pendingTimer);
    mediaRevokeTimers.delete(url);
  }
  return existing;
}

/**
 * Caches a media asset (such as the walkthrough film audio track) inside the browser's
 * persistent Cache Storage API and returns a reference-counted in-RAM Blob URL.
 *
 * Seeking an HTMLAudioElement backed by a local Blob URL executes in <2ms in RAM with
 * ZERO HTTP byte-range stalls even under severe network throttling.
 */
export async function getCachedMediaBlobUrl(url: string): Promise<string> {
  if (typeof window === 'undefined') return url;

  const pendingTimer = mediaRevokeTimers.get(url);
  if (pendingTimer !== undefined) {
    window.clearTimeout(pendingTimer);
    mediaRevokeTimers.delete(url);
  }

  const existingBlobUrl = mediaBlobUrls.get(url);
  if (existingBlobUrl) {
    mediaBlobRefCounts.set(url, (mediaBlobRefCounts.get(url) ?? 0) + 1);
    return existingBlobUrl;
  }

  const pending = mediaInflight.get(url);
  if (pending) {
    const resolved = await pending;
    if (resolved.startsWith('blob:') && mediaBlobUrls.get(url) === resolved) {
      mediaBlobRefCounts.set(url, (mediaBlobRefCounts.get(url) ?? 0) + 1);
    }
    return resolved;
  }

  const loader = (async (): Promise<string> => {
    try {
      let response: Response | undefined;

      if ('caches' in window) {
        try {
          const cache = await window.caches.open(MEDIA_CACHE_NAME);
          const matched = await cache.match(url);
          if (matched && matched.ok) {
            response = matched;
          } else {
            const fetched = await fetch(url, { cache: 'force-cache' });
            if (fetched.ok) {
              await cache.put(url, fetched.clone()).catch(() => {});
              response = fetched;
            }
          }
        } catch {
          // Cache Storage may be unavailable in restricted contexts; fall through to direct fetch
        }
      }

      if (!response) {
        const fetched = await fetch(url);
        if (!fetched.ok) return url;
        response = fetched;
      }

      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      mediaBlobUrls.set(url, blobUrl);
      mediaBlobRefCounts.set(url, (mediaBlobRefCounts.get(url) ?? 0) + 1);
      return blobUrl;
    } catch {
      return url;
    } finally {
      mediaInflight.delete(url);
    }
  })();

  mediaInflight.set(url, loader);
  return loader;
}

/**
 * Quietly warms a media asset into Cache Storage + Blob URL on explicit user intent (e.g. Watch Film hover/click)
 * so playback and chapter seeks start instantaneously.
 */
export function prefetchMediaAsset(url: string): void {
  if (typeof window === 'undefined' || mediaBlobUrls.has(url) || mediaInflight.has(url)) {
    return;
  }
  void getCachedMediaBlobUrl(url).then(() => {
    // Prefetch alone does not hold a permanent consumer lease
    releaseMediaBlobUrl(url);
  });
}

/**
 * Releases one consumer lease on a media Blob URL. Once all active players finish,
 * revokes the in-RAM Blob URL after a brief grace window (protecting against rapid reopens
 * or dev StrictMode double-mounts) while keeping the audio cached on disk in Cache Storage.
 */
export function releaseMediaBlobUrl(url: string): void {
  if (typeof window === 'undefined') return;
  const currentCount = mediaBlobRefCounts.get(url) ?? 0;
  const nextCount = Math.max(0, currentCount - 1);
  mediaBlobRefCounts.set(url, nextCount);

  if (nextCount > 0) return;

  const existingTimer = mediaRevokeTimers.get(url);
  if (existingTimer !== undefined) {
    window.clearTimeout(existingTimer);
  }

  const timerId = window.setTimeout(() => {
    mediaRevokeTimers.delete(url);
    if ((mediaBlobRefCounts.get(url) ?? 0) > 0) return;
    const blobUrl = mediaBlobUrls.get(url);
    if (blobUrl) {
      try {
        URL.revokeObjectURL(blobUrl);
      } catch {
        // Ignore revoke errors
      }
      mediaBlobUrls.delete(url);
      mediaBlobRefCounts.delete(url);
    }
  }, 2500);

  mediaRevokeTimers.set(url, timerId);
}

const mediaBufferInflight = new Map<string, Promise<ArrayBuffer | null>>();

/**
 * Fetches an opaque binary media asset (e.g. /api/walkthrough/track) into Cache Storage
 * and returns a fresh ArrayBuffer copy ready for Web Audio API decodeAudioData.
 * Completely bypasses HTML <audio>/<video> elements and media MIME sniffing (immune to IDM).
 */
export async function fetchCachedMediaBuffer(url: string): Promise<ArrayBuffer | null> {
  if (typeof window === 'undefined') return null;

  const existing = mediaBufferInflight.get(url);
  if (existing) {
    const shared = await existing;
    return shared ? shared.slice(0) : null;
  }

  const loader = (async (): Promise<ArrayBuffer | null> => {
    try {
      let response: Response | undefined;

      if ('caches' in window) {
        try {
          const cache = await window.caches.open(MEDIA_CACHE_NAME);
          const matched = await cache.match(url);
          if (matched && matched.ok) {
            response = matched;
          } else {
            const fetched = await fetch(url, {
              method: 'GET',
              cache: 'force-cache',
              headers: { Accept: 'application/octet-stream' },
            });
            if (fetched.ok) {
              await cache.put(url, fetched.clone()).catch(() => {});
              response = fetched;
            }
          }
        } catch {
          // Fall through to direct fetch
        }
      }

      if (!response) {
        const fetched = await fetch(url, {
          method: 'GET',
          cache: 'force-cache',
          headers: { Accept: 'application/octet-stream' },
        });
        if (!fetched.ok) return null;
        response = fetched;
      }

      return await response.arrayBuffer();
    } catch {
      return null;
    } finally {
      mediaBufferInflight.delete(url);
    }
  })();

  mediaBufferInflight.set(url, loader);
  const result = await loader;
  return result ? result.slice(0) : null;
}

