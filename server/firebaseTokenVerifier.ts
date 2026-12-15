import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { NextFunction, Request, Response } from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

interface FirebaseConfigFile {
  projectId?: string;
}

function loadFirebaseProjectId(): string {
  try {
    const configPath = path.resolve(__dirname, '../firebase-applet-config.json');
    const raw = fs.readFileSync(configPath, 'utf-8');
    const parsed = JSON.parse(raw) as FirebaseConfigFile;
    if (typeof parsed.projectId === 'string' && parsed.projectId.trim().length > 0) {
      return parsed.projectId.trim();
    }
  } catch (err) {
    console.error('Failed to read Firebase projectId from config:', err);
  }
  return process.env.FIREBASE_PROJECT_ID?.trim() || '';
}

const FIREBASE_PROJECT_ID = loadFirebaseProjectId();

let cachedCerts: Record<string, string> = {};
let certsExpiresAt = 0;
let lastCertFetchAttempt = 0;

async function getGooglePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && Object.keys(cachedCerts).length > 0 && now < certsExpiresAt) {
    return cachedCerts;
  }
  // Avoid hammering Google cert endpoint on malformed kid floods
  if (forceRefresh && now - lastCertFetchAttempt < 10_000 && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }

  lastCertFetchAttempt = now;
  const response = await fetch(GOOGLE_CERTS_URL, {
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    throw new Error(`Unable to fetch public signing certificates (${response.status})`);
  }

  const certs = (await response.json()) as Record<string, string>;
  const cacheControl = response.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Math.min(86_400, Math.max(60, Number(maxAgeMatch[1]))) : 3600;

  cachedCerts = certs;
  certsExpiresAt = now + maxAgeSec * 1000;
  return cachedCerts;
}

function decodeBase64UrlJson<T>(segment: string): T | null {
  try {
    const json = Buffer.from(segment, 'base64url').toString('utf-8');
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

export interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

interface JwtHeader {
  alg?: string;
  kid?: string;
}

interface FirebaseJwtPayload {
  aud?: string;
  iss?: string;
  sub?: string;
  user_id?: string;
  email?: string;
  email_verified?: boolean;
  exp?: number;
  iat?: number;
  auth_time?: number;
}

export async function verifyFirebaseIdToken(token: string): Promise<VerifiedFirebaseUser | null> {
  if (!FIREBASE_PROJECT_ID || typeof token !== 'string') return null;

  const trimmed = token.trim();
  const parts = trimmed.split('.');
  if (parts.length !== 3) return null;

  const [headerB64, payloadB64, signatureB64] = parts;
  if (!headerB64 || !payloadB64 || !signatureB64) return null;

  const header = decodeBase64UrlJson<JwtHeader>(headerB64);
  const payload = decodeBase64UrlJson<FirebaseJwtPayload>(payloadB64);
  if (!header || !payload) return null;

  // Enforce RS256 strictly and constrain kid format (blocks alg=none, key confusion, and prototype-key lookup)
  if (
    header.alg !== 'RS256' ||
    typeof header.kid !== 'string' ||
    !/^[a-zA-Z0-9_-]{4,128}$/.test(header.kid)
  ) {
    return null;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;

  if (
    payload.aud !== FIREBASE_PROJECT_ID ||
    payload.iss !== expectedIssuer ||
    typeof payload.sub !== 'string' ||
    !/^[a-zA-Z0-9_-]{1,128}$/.test(payload.sub) ||
    (payload.user_id !== undefined && payload.user_id !== payload.sub) ||
    typeof payload.exp !== 'number' ||
    payload.exp <= nowSec ||
    typeof payload.iat !== 'number' ||
    payload.iat > nowSec + 300 ||
    typeof payload.auth_time !== 'number' ||
    payload.auth_time > nowSec + 300
  ) {
    return null;
  }

  let certs = await getGooglePublicCerts(false);
  let certPem = Object.prototype.hasOwnProperty.call(certs, header.kid) ? certs[header.kid] : '';
  if (!certPem) {
    certs = await getGooglePublicCerts(true);
    certPem = Object.prototype.hasOwnProperty.call(certs, header.kid) ? certs[header.kid] : '';
  }
  if (!certPem) {
    return null;
  }

  try {
    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const sigBuf = Buffer.from(signatureB64, 'base64url');
    const isValid = verifier.verify(certPem, sigBuf);
    if (!isValid) return null;
  } catch {
    return null;
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '',
    emailVerified: Boolean(payload.email_verified),
  };
}

export interface AuthenticatedRequest extends Request {
  authUser?: VerifiedFirebaseUser;
}

export async function requireFirebaseAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      error: 'Please sign in to continue.',
      code: 'UNAUTHORIZED',
    });
    return;
  }

  const rawToken = authHeader.slice(7).trim();
  if (rawToken.length < 20 || rawToken.length > 8192) {
    res.status(401).json({
      error: 'Your session is invalid or expired. Please sign in again.',
      code: 'UNAUTHORIZED',
    });
    return;
  }

  try {
    const verified = await verifyFirebaseIdToken(rawToken);
    if (!verified) {
      res.status(401).json({
        error: 'Your session has expired. Please sign in again.',
        code: 'UNAUTHORIZED',
      });
      return;
    }

    req.authUser = verified;
    next();
  } catch (err) {
    console.error('Firebase token verification error:', err);
    res.status(401).json({
      error: 'Unable to verify your session right now. Please try again.',
      code: 'UNAUTHORIZED',
    });
  }
}
