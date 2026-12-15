import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { NextFunction, Request, Response } from 'express';
import type { AuthenticatedRequest } from './firebaseTokenVerifier.ts';

interface ServerSessionRecord {
  uid: string;
  sessionId: string;
  sessionVersion: number;
  uaHash: string;
  activatedAt: number;
  lastSeenAt: number;
}

interface SessionTokenPayload {
  uid: string;
  sid: string;
  ver: number;
  uah: string;
  iat: number;
  exp: number;
  nonce: string;
}

interface FirestoreConfig {
  projectId: string;
  databaseId: string;
}

const SESSION_TOKEN_TTL_SEC = 6 * 60 * 60; // 6 hours
const MAX_ACTIVE_SESSIONS = 10_000;
const SAFE_SESSION_ID_RE = /^[a-zA-Z0-9_-]{8,128}$/;

let cachedFirestoreConfig: FirestoreConfig | null = null;
function loadFirestoreConfig(): FirestoreConfig {
  if (cachedFirestoreConfig) return cachedFirestoreConfig;
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  const raw = JSON.parse(fs.readFileSync(configPath, 'utf8')) as {
    projectId?: string;
    firestoreDatabaseId?: string;
  };
  cachedFirestoreConfig = {
    projectId: String(raw.projectId || '').trim(),
    databaseId: String(raw.firestoreDatabaseId || '(default)').trim() || '(default)',
  };
  return cachedFirestoreConfig;
}

async function verifySessionLockInFirestore(params: {
  uid: string;
  rawIdToken: string;
  expectedSessionId: string;
  expectedVersion: number;
}): Promise<{ ok: true } | { ok: false; status: number; code: string; error: string }> {
  const { projectId, databaseId } = loadFirestoreConfig();
  if (!projectId) {
    return { ok: false, status: 503, code: 'SESSION_VERIFY_UNAVAILABLE', error: 'Session verification service is unavailable.' };
  }

  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/userSessions/${encodeURIComponent(params.uid)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${params.rawIdToken}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });

    if (res.status === 404 || res.status === 403 || res.status === 401) {
      return {
        ok: false,
        status: 401,
        code: 'SESSION_LOCK_MISMATCH',
        error: 'No matching active session lock was found for this device.',
      };
    }
    if (!res.ok) {
      return {
        ok: false,
        status: 503,
        code: 'SESSION_VERIFY_UNAVAILABLE',
        error: 'Unable to confirm active session state right now. Please try again.',
      };
    }

    const doc = (await res.json()) as {
      fields?: {
        activeSessionId?: { stringValue?: string };
        sessionVersion?: { integerValue?: string | number };
      };
    };
    const cloudSessionId = doc.fields?.activeSessionId?.stringValue || '';
    const cloudVersion = Number(doc.fields?.sessionVersion?.integerValue ?? 0);

    if (
      cloudSessionId !== params.expectedSessionId ||
      !Number.isInteger(cloudVersion) ||
      cloudVersion !== params.expectedVersion
    ) {
      return {
        ok: false,
        status: 401,
        code: 'SESSION_REVOKED',
        error: 'This session does not match the active cloud lock and has been revoked.',
      };
    }

    return { ok: true };
  } catch {
    return {
      ok: false,
      status: 503,
      code: 'SESSION_VERIFY_UNAVAILABLE',
      error: 'Unable to confirm active session state right now. Please try again.',
    };
  } finally {
    clearTimeout(timer);
  }
}

// Server-only HMAC signing secret (process.env override or cryptographically strong per-boot key)
const SESSION_HMAC_KEY =
  process.env.SESSION_SIGNING_SECRET && process.env.SESSION_SIGNING_SECRET.trim().length >= 32
    ? process.env.SESSION_SIGNING_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const activeSessionsByUid = new Map<string, ServerSessionRecord>();

function computeUaHash(req: Request): string {
  const ua = String(req.headers['user-agent'] || '').trim().slice(0, 400);
  return crypto.createHash('sha256').update(`ua:${ua}`).digest('hex').slice(0, 24);
}

function signPayload(payloadB64: string): string {
  return crypto
    .createHmac('sha256', SESSION_HMAC_KEY)
    .update(payloadB64)
    .digest('base64url');
}

function issueSignedSessionToken(params: {
  uid: string;
  sessionId: string;
  sessionVersion: number;
  uaHash: string;
}): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload: SessionTokenPayload = {
    uid: params.uid,
    sid: params.sessionId,
    ver: params.sessionVersion,
    uah: params.uaHash,
    iat: nowSec,
    exp: nowSec + SESSION_TOKEN_TTL_SEC,
    nonce: crypto.randomBytes(12).toString('base64url'),
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigB64 = signPayload(payloadB64);
  return `${payloadB64}.${sigB64}`;
}

function verifySignedSessionToken(token: string): SessionTokenPayload | null {
  if (typeof token !== 'string' || token.length < 30 || token.length > 2048) {
    return null;
  }
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0 || dotIdx !== token.lastIndexOf('.')) return null;

  const payloadB64 = token.slice(0, dotIdx);
  const providedSig = token.slice(dotIdx + 1);
  if (!payloadB64 || !providedSig) return null;

  const expectedSig = signPayload(payloadB64);
  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as SessionTokenPayload;
    const nowSec = Math.floor(Date.now() / 1000);
    if (
      !parsed ||
      typeof parsed.uid !== 'string' ||
      typeof parsed.sid !== 'string' ||
      typeof parsed.ver !== 'number' ||
      typeof parsed.uah !== 'string' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= nowSec
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function pruneSessionsIfNeeded(): void {
  if (activeSessionsByUid.size <= MAX_ACTIVE_SESSIONS) return;
  const now = Date.now();
  const maxIdleMs = 12 * 60 * 60 * 1000;
  for (const [uid, rec] of activeSessionsByUid.entries()) {
    if (now - rec.lastSeenAt > maxIdleMs) {
      activeSessionsByUid.delete(uid);
    }
  }
  if (activeSessionsByUid.size > MAX_ACTIVE_SESSIONS) {
    const excess = activeSessionsByUid.size - MAX_ACTIVE_SESSIONS;
    const keys = activeSessionsByUid.keys();
    for (let i = 0; i < excess; i += 1) {
      const next = keys.next();
      if (!next.done) activeSessionsByUid.delete(next.value);
    }
  }
}

/**
 * Registers the single active session for an authenticated user after verifying the
 * claimed (sessionId, sessionVersion) directly against the authoritative Firestore lock.
 * Immediately invalidates any older session version on the server.
 */
export async function handleActivateSession(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const authUser = req.authUser;
    if (!authUser) {
      res.status(401).json({ error: 'Please sign in to continue.', code: 'UNAUTHORIZED' });
      return;
    }

    const authHeader = String(req.headers.authorization || '');
    const rawIdToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!rawIdToken) {
      res.status(401).json({ error: 'Please sign in to continue.', code: 'UNAUTHORIZED' });
      return;
    }

    const { sessionId, sessionVersion } = (req.body ?? {}) as {
      sessionId?: unknown;
      sessionVersion?: unknown;
    };

    if (typeof sessionId !== 'string' || !SAFE_SESSION_ID_RE.test(sessionId.trim())) {
      res.status(400).json({ error: 'Invalid session identifier.', code: 'INVALID_SESSION' });
      return;
    }

    const cleanSessionId = sessionId.trim();
    const parsedVersion =
      typeof sessionVersion === 'number' &&
      Number.isInteger(sessionVersion) &&
      sessionVersion >= 1 &&
      sessionVersion <= 1_000_000_000
        ? sessionVersion
        : 0;

    if (parsedVersion < 1) {
      res.status(400).json({ error: 'Invalid session epoch.', code: 'INVALID_SESSION' });
      return;
    }

    // Reject downgrade attempts immediately before hitting Firestore
    const existing = activeSessionsByUid.get(authUser.uid);
    if (existing && parsedVersion < existing.sessionVersion) {
      res.status(401).json({
        error: 'This session has been superseded by a newer login.',
        code: 'SESSION_REVOKED',
      });
      return;
    }
    if (
      existing &&
      parsedVersion === existing.sessionVersion &&
      existing.sessionId !== cleanSessionId
    ) {
      res.status(401).json({
        error: 'Another active session already holds this session epoch.',
        code: 'SESSION_CONFLICT',
      });
      return;
    }

    // Confirm against authoritative Firestore lock so a stolen JWT cannot forge a higher sessionVersion
    const cloudCheck = await verifySessionLockInFirestore({
      uid: authUser.uid,
      rawIdToken,
      expectedSessionId: cleanSessionId,
      expectedVersion: parsedVersion,
    });
    if (!cloudCheck.ok) {
      res.status(cloudCheck.status).json({ error: cloudCheck.error, code: cloudCheck.code });
      return;
    }

    // Re-check local map after async Firestore call in case an even newer session won concurrently
    const latest = activeSessionsByUid.get(authUser.uid);
    if (latest && parsedVersion < latest.sessionVersion) {
      res.status(401).json({
        error: 'This session has been superseded by a newer login.',
        code: 'SESSION_REVOKED',
      });
      return;
    }

    pruneSessionsIfNeeded();
    const now = Date.now();
    const uaHash = computeUaHash(req);
    activeSessionsByUid.set(authUser.uid, {
      uid: authUser.uid,
      sessionId: cleanSessionId,
      sessionVersion: parsedVersion,
      uaHash,
      activatedAt: now,
      lastSeenAt: now,
    });

    const sessionToken = issueSignedSessionToken({
      uid: authUser.uid,
      sessionId: cleanSessionId,
      sessionVersion: parsedVersion,
      uaHash,
    });

    res.json({
      active: true,
      sessionToken,
      sessionVersion: parsedVersion,
    });
  } catch {
    res.status(503).json({
      error: 'Unable to activate session right now. Please try again.',
      code: 'SESSION_VERIFY_UNAVAILABLE',
    });
  }
}

/**
 * Explicitly clears the active server session on sign-out.
 */
export function handleRevokeSession(req: AuthenticatedRequest, res: Response): void {
  const authUser = req.authUser;
  if (!authUser) {
    res.status(401).json({ error: 'Please sign in to continue.', code: 'UNAUTHORIZED' });
    return;
  }

  const rawToken = req.headers['x-valence-session-token'];
  const existing = activeSessionsByUid.get(authUser.uid);
  if (existing && typeof rawToken === 'string') {
    const verified = verifySignedSessionToken(rawToken);
    if (
      verified &&
      verified.uid === authUser.uid &&
      verified.sid === existing.sessionId &&
      verified.ver === existing.sessionVersion
    ) {
      activeSessionsByUid.delete(authUser.uid);
    }
  }

  res.json({ revoked: true });
}

/**
 * Middleware enforcing server-bound active session proof on every protected API request.
 * Blocks:
 *  1. Revoked/evicted device JWT replay (even while Firebase ID token is not yet expired)
 *  2. Stolen token replay from a different browser / CLI tool (User-Agent binding mismatch)
 *  3. Tampered or forged session tokens (HMAC-SHA256 + timingSafeEqual)
 */
export function requireActiveSession(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const authUser = req.authUser;
  if (!authUser) {
    res.status(401).json({ error: 'Please sign in to continue.', code: 'UNAUTHORIZED' });
    return;
  }

  const rawToken = req.headers['x-valence-session-token'];
  if (typeof rawToken !== 'string' || !rawToken.trim()) {
    res.status(401).json({
      error: 'Active session proof is required. Please reload or sign in again.',
      code: 'SESSION_REBIND_REQUIRED',
    });
    return;
  }

  const verified = verifySignedSessionToken(rawToken.trim());
  if (!verified || verified.uid !== authUser.uid) {
    res.status(401).json({
      error: 'Your session proof is invalid or expired. Please sign in again.',
      code: 'SESSION_REBIND_REQUIRED',
    });
    return;
  }

  // Bind session proof to the browser User-Agent family (blocks stolen token replay via curl/scripts/other devices)
  const currentUaHash = computeUaHash(req);
  if (verified.uah !== currentUaHash) {
    res.status(401).json({
      error: 'Session environment mismatch detected. Please sign in again.',
      code: 'SESSION_HIJACK_BLOCKED',
    });
    return;
  }

  const active = activeSessionsByUid.get(authUser.uid);
  if (!active) {
    res.status(401).json({
      error: 'Session state expired on server. Re-verifying active lock...',
      code: 'SESSION_REBIND_REQUIRED',
    });
    return;
  }

  if (active.sessionId !== verified.sid || active.sessionVersion !== verified.ver) {
    res.status(401).json({
      error: 'This session was revoked because another device signed into your account.',
      code: 'SESSION_REVOKED',
    });
    return;
  }

  active.lastSeenAt = Date.now();
  next();
}
