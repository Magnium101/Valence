import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from './firebase';
import type { ActiveRunSessionInfo, UserSessionRecord } from '../types/assurance';

// Low-frequency heartbeat (60s) safely inside the 2-minute (120s) stale recovery window
export const SESSION_HEARTBEAT_MS = 60_000;
export const SESSION_STALE_MS = 120_000;

const TAB_SESSION_STORAGE_KEY = 'valence:tab-session-id';
const BROWSER_ID_STORAGE_KEY = 'valence:browser-id';

function generateToken(prefix: string): string {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${hex}`;
}

let cachedTabSessionId: string | null = null;
let cachedBrowserId: string | null = null;
let cachedDeviceLabel: string | null = null;

/**
 * Per-tab unique session ID persisted in sessionStorage so same-tab refreshes
 * seamlessly retain ownership while every extra tab or separate device gets a new ID.
 */
export function getTabSessionId(): string {
  if (cachedTabSessionId) return cachedTabSessionId;
  try {
    const existing = window.sessionStorage.getItem(TAB_SESSION_STORAGE_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,128}$/.test(existing)) {
      cachedTabSessionId = existing;
      return existing;
    }
    const created = generateToken('tab');
    window.sessionStorage.setItem(TAB_SESSION_STORAGE_KEY, created);
    cachedTabSessionId = created;
    return created;
  } catch {
    cachedTabSessionId = generateToken('tab');
    return cachedTabSessionId;
  }
}

/**
 * Rotates the per-tab session ID after a forced eviction or sign-out to prevent session fixation.
 */
export function rotateTabSessionId(): string {
  const fresh = generateToken('tab');
  cachedTabSessionId = fresh;
  try {
    window.sessionStorage.setItem(TAB_SESSION_STORAGE_KEY, fresh);
  } catch {
    // Ignore storage restrictions
  }
  return fresh;
}

/**
 * Per-browser ID persisted in localStorage so same-browser tab takeovers
 * never invoke global Firebase Auth signOut() (which would sign out the winning tab).
 */
export function getBrowserInstanceId(): string {
  if (cachedBrowserId) return cachedBrowserId;
  try {
    const existing = window.localStorage.getItem(BROWSER_ID_STORAGE_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,128}$/.test(existing)) {
      cachedBrowserId = existing;
      return existing;
    }
    const created = generateToken('brw');
    window.localStorage.setItem(BROWSER_ID_STORAGE_KEY, created);
    cachedBrowserId = created;
    return created;
  } catch {
    cachedBrowserId = generateToken('brw');
    return cachedBrowserId;
  }
}

export function getDeviceLabel(): string {
  if (cachedDeviceLabel) return cachedDeviceLabel;
  if (typeof navigator === 'undefined') {
    cachedDeviceLabel = 'Web Browser';
    return cachedDeviceLabel;
  }
  const ua = navigator.userAgent || '';
  let browser = 'Browser';
  if (ua.includes('Edg/')) browser = 'Edge';
  else if (ua.includes('OPR/') || ua.includes('Opera')) browser = 'Opera';
  else if (ua.includes('Firefox/')) browser = 'Firefox';
  else if (ua.includes('Chrome/') && !ua.includes('Chromium')) browser = 'Chrome';
  else if (ua.includes('Safari/') && !ua.includes('Chrome')) browser = 'Safari';

  let os = 'Desktop';
  if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Linux/i.test(ua)) os = 'Linux';

  cachedDeviceLabel = `${browser} on ${os}`.slice(0, 120);
  return cachedDeviceLabel;
}

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
}

function clampActiveRun(run: ActiveRunSessionInfo | null): ActiveRunSessionInfo | null {
  if (!run) return null;
  const runId = sanitizeId(run.runId);
  const projectId = sanitizeId(run.projectId);
  if (!runId || !projectId) return null;
  return {
    runId,
    projectId,
    projectName: (run.projectName || 'Project').trim().slice(0, 120) || 'Project',
    runLabel: (run.runLabel || 'Evaluation Run').trim().slice(0, 140) || 'Evaluation Run',
    agentVersionTag: (run.agentVersionTag || 'v1.0').trim().slice(0, 40) || 'v1.0',
    totalCases: Math.max(1, Math.min(500, Math.round(Number(run.totalCases) || 1))),
    startedAt: (run.startedAt || new Date().toISOString()).slice(0, 40),
  };
}

function mapSessionDoc(uid: string, data: Record<string, unknown>): UserSessionRecord {
  const hbRaw = data.lastHeartbeatAt;
  const startedRaw = data.startedAt;
  const hbDate =
    hbRaw instanceof Timestamp
      ? hbRaw.toDate()
      : typeof hbRaw === 'string'
        ? new Date(hbRaw)
        : new Date();
  const startedDate =
    startedRaw instanceof Timestamp
      ? startedRaw.toDate()
      : typeof startedRaw === 'string'
        ? new Date(startedRaw)
        : hbDate;

  const rawRun = data.activeRun;
  let activeRun: ActiveRunSessionInfo | null = null;
  if (rawRun && typeof rawRun === 'object') {
    const r = rawRun as Record<string, unknown>;
    if (typeof r.runId === 'string' && typeof r.projectId === 'string') {
      activeRun = {
        runId: r.runId,
        projectId: r.projectId,
        projectName: typeof r.projectName === 'string' ? r.projectName : 'Project',
        runLabel: typeof r.runLabel === 'string' ? r.runLabel : 'Evaluation Run',
        agentVersionTag: typeof r.agentVersionTag === 'string' ? r.agentVersionTag : 'v1.0',
        totalCases: typeof r.totalCases === 'number' ? r.totalCases : 1,
        startedAt: typeof r.startedAt === 'string' ? r.startedAt : startedDate.toISOString(),
      };
    }
  }

  const rawVersion = typeof data.sessionVersion === 'number' && Number.isInteger(data.sessionVersion)
    ? data.sessionVersion
    : 0;

  return {
    uid: typeof data.uid === 'string' ? data.uid : uid,
    activeSessionId: typeof data.activeSessionId === 'string' ? data.activeSessionId : '',
    browserId: typeof data.browserId === 'string' ? data.browserId : '',
    sessionVersion: rawVersion,
    deviceLabel: typeof data.deviceLabel === 'string' ? data.deviceLabel : 'Another Device',
    activeRun,
    startedAt: startedDate.toISOString(),
    lastHeartbeatAt: hbDate.toISOString(),
    lastHeartbeatMs: hbDate.getTime(),
  };
}

export function isSessionStale(session: UserSessionRecord, nowMs = Date.now()): boolean {
  if (!session.activeSessionId) return true;
  return nowMs - session.lastHeartbeatMs > SESSION_STALE_MS;
}

/**
 * Fetches the authoritative cloud session lock directly from server on login
 * (avoiding stale local IndexedDB cache from prior tabs).
 */
export async function fetchUserSessionLock(uid: string): Promise<UserSessionRecord | null> {
  const safeUid = sanitizeId(uid);
  const ref = doc(db, 'userSessions', safeUid);
  try {
    const snap = await getDocFromServer(ref);
    if (!snap.exists()) return null;
    return mapSessionDoc(safeUid, snap.data() as Record<string, unknown>);
  } catch {
    try {
      const snap = await getDoc(ref);
      if (!snap.exists()) return null;
      return mapSessionDoc(safeUid, snap.data() as Record<string, unknown>);
    } catch {
      return null;
    }
  }
}

export interface SessionSnapshotMeta {
  fromCache: boolean;
  hasPendingWrites: boolean;
}

/**
 * Single lightweight document listener (~300 bytes) with metadata awareness so callers
 * NEVER self-evict on stale local IndexedDB cache echoes during a fresh takeover.
 */
export function subscribeUserSessionLock(
  uid: string,
  onUpdate: (session: UserSessionRecord | null, meta: SessionSnapshotMeta) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const safeUid = sanitizeId(uid);
  const ref = doc(db, 'userSessions', safeUid);
  return onSnapshot(
    ref,
    { includeMetadataChanges: true },
    (snap) => {
      const meta: SessionSnapshotMeta = {
        fromCache: snap.metadata.fromCache,
        hasPendingWrites: snap.metadata.hasPendingWrites,
      };
      if (!snap.exists()) {
        onUpdate(null, meta);
        return;
      }
      onUpdate(mapSessionDoc(safeUid, snap.data() as Record<string, unknown>), meta);
    },
    (err) => {
      onError?.(err);
    }
  );
}

export interface ClaimedSessionLock {
  sessionId: string;
  browserId: string;
  sessionVersion: number;
}

/**
 * Atomically claims or resumes /userSessions/{uid} for the current tab via a single-doc
 * transaction and returns the authoritative monotonic sessionVersion.
 */
export async function claimUserSessionLock(uid: string): Promise<ClaimedSessionLock> {
  const safeUid = sanitizeId(uid);
  const ref = doc(db, 'userSessions', safeUid);
  let activeSessionId = getTabSessionId();
  const browserId = getBrowserInstanceId();
  const deviceLabel = getDeviceLabel();

  const claimedVersion = await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      tx.set(ref, {
        uid: safeUid,
        activeSessionId,
        browserId,
        sessionVersion: 1,
        deviceLabel,
        activeRun: null,
        startedAt: serverTimestamp(),
        lastHeartbeatAt: serverTimestamp(),
      });
      return 1;
    }

    const existing = snap.data() as Record<string, unknown>;
    const existingVersion =
      typeof existing.sessionVersion === 'number' && Number.isInteger(existing.sessionVersion)
        ? existing.sessionVersion
        : 0;

    if (
      existingVersion >= 1 &&
      existing.activeSessionId === activeSessionId &&
      existing.browserId === browserId
    ) {
      // Same-tab resume: preserve epoch, refresh heartbeat
      tx.update(ref, {
        deviceLabel,
        activeRun: null,
        lastHeartbeatAt: serverTimestamp(),
      });
      return existingVersion;
    }

    // Guard against cloned sessionStorage across different browsers
    if (existing.activeSessionId === activeSessionId && existing.browserId !== browserId) {
      activeSessionId = rotateTabSessionId();
    }

    // Authorized takeover (or legacy doc migration): bump monotonic epoch by +1 with full schema-clean replacement
    const nextVersion = existingVersion >= 1 ? existingVersion + 1 : 1;
    tx.set(ref, {
      uid: safeUid,
      activeSessionId,
      browserId,
      sessionVersion: nextVersion,
      deviceLabel,
      activeRun: null,
      startedAt: serverTimestamp(),
      lastHeartbeatAt: serverTimestamp(),
    });
    return nextVersion;
  });

  return {
    sessionId: activeSessionId,
    browserId,
    sessionVersion: claimedVersion,
  };
}

/**
 * Ownership-verified heartbeat (every 60s). Uses a lightweight transaction check so an
 * evicted tab can NEVER overwrite lastHeartbeatAt or activeRun on a newer session.
 */
export async function touchUserSessionHeartbeat(
  uid: string,
  activeRun: ActiveRunSessionInfo | null
): Promise<boolean> {
  const safeUid = sanitizeId(uid);
  const ref = doc(db, 'userSessions', safeUid);
  const mySessionId = getTabSessionId();
  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) return false;
      const data = snap.data() as Record<string, unknown>;
      if (data.activeSessionId !== mySessionId) {
        return false;
      }
      tx.update(ref, {
        deviceLabel: getDeviceLabel(),
        activeRun: clampActiveRun(activeRun),
        lastHeartbeatAt: serverTimestamp(),
      });
      return true;
    });
  } catch {
    return false;
  }
}

/**
 * Ownership-verified activeRun state write (1 write on run start, 1 write on completion).
 */
export async function updateUserSessionActiveRun(
  uid: string,
  activeRun: ActiveRunSessionInfo | null
): Promise<boolean> {
  return touchUserSessionHeartbeat(uid, activeRun);
}

/**
 * Releases the lock on explicit sign-out strictly if this tab still owns it.
 */
export async function releaseUserSessionLock(uid: string): Promise<void> {
  const safeUid = sanitizeId(uid);
  const ref = doc(db, 'userSessions', safeUid);
  const mySessionId = getTabSessionId();
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) return;
      const data = snap.data() as Record<string, unknown>;
      if (data.activeSessionId === mySessionId) {
        tx.delete(ref);
      }
    });
  } catch {
    // Non-fatal on sign-out
  }
}

/**
 * Targeted cloud rollback executed ONLY when taking over or recovering from an active mid-run session.
 * Uses exact runId lookups (zero full-collection scans) to remove any partial run, results, or activity docs.
 */
export async function cleanupAbortedRunFromCloud(params: {
  runId: string;
  projectId: string;
  uid: string;
  userEmail: string;
}): Promise<{ removedDocs: number }> {
  const safeRunId = sanitizeId(params.runId);
  const safeProjectId = sanitizeId(params.projectId);
  const safeUid = sanitizeId(params.uid);
  const emailLower = (params.userEmail || '').trim().toLowerCase();

  let removedDocs = 0;
  const refsToDelete = new Map<string, ReturnType<typeof doc>>();

  try {
    const runRef = doc(db, 'evalRuns', safeRunId);
    const runSnap = await getDoc(runRef);
    if (runSnap.exists()) {
      refsToDelete.set(runRef.path, runRef);
    }
  } catch {
    // Non-fatal
  }

  try {
    const ownedResSnap = await getDocs(
      query(
        collection(db, 'evalResults'),
        where('ownerId', '==', safeUid),
        where('runId', '==', safeRunId),
        limit(200)
      )
    );
    ownedResSnap.docs.forEach((d) => refsToDelete.set(d.ref.path, d.ref));
  } catch {
    // Ignore if user is an editor rather than owner
  }

  if (emailLower) {
    try {
      const sharedResSnap = await getDocs(
        query(
          collection(db, 'evalResults'),
          where('memberEmails', 'array-contains', emailLower),
          where('runId', '==', safeRunId),
          limit(200)
        )
      );
      sharedResSnap.docs.forEach((d) => refsToDelete.set(d.ref.path, d.ref));
    } catch {
      // Non-fatal
    }
  }

  if (safeProjectId) {
    try {
      const actSnap = await getDocs(
        query(
          collection(db, 'projects', safeProjectId, 'activities'),
          where('entityId', '==', safeRunId),
          limit(10)
        )
      );
      actSnap.docs.forEach((d) => refsToDelete.set(d.ref.path, d.ref));
    } catch {
      // Non-fatal
    }

    try {
      await deleteDoc(doc(db, 'projects', safeProjectId, 'presence', safeUid));
    } catch {
      // Non-fatal
    }
  }

  const list = Array.from(refsToDelete.values());
  for (let i = 0; i < list.length; i += 450) {
    const batch = writeBatch(db);
    const chunk = list.slice(i, i + 450);
    for (const ref of chunk) {
      batch.delete(ref);
    }
    try {
      await batch.commit();
      removedDocs += chunk.length;
    } catch {
      for (const ref of chunk) {
        try {
          await deleteDoc(ref);
          removedDocs += 1;
        } catch {
          // Ignore individual failures
        }
      }
    }
  }

  return { removedDocs };
}
