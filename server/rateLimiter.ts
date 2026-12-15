import type { NextFunction, Request, Response } from 'express';
import type { AuthenticatedRequest } from './firebaseTokenVerifier.ts';

export type RateLimitBucket =
  | 'ai_eval_case'
  | 'ai_generate_tests'
  | 'workspace_compute'
  | 'otp_send'
  | 'otp_verify';

interface BucketConfig {
  readonly userMaxRequests: number;
  readonly ipMaxRequests: number;
  readonly windowMs: number;
  readonly friendlyLabel: string;
}

/**
 * Server-authoritative rate limit policies.
 * Strictly frozen on the server; clients cannot read, override, or reset these limits.
 */
const BUCKET_CONFIGS: Readonly<Record<RateLimitBucket, BucketConfig>> = Object.freeze({
  ai_eval_case: Object.freeze({
    userMaxRequests: 25,
    ipMaxRequests: 50,
    windowMs: 60 * 1000,
    friendlyLabel: 'evaluation requests',
  }),
  ai_generate_tests: Object.freeze({
    userMaxRequests: 6,
    ipMaxRequests: 14,
    windowMs: 60 * 1000,
    friendlyLabel: 'test synthesis requests',
  }),
  workspace_compute: Object.freeze({
    userMaxRequests: 60,
    ipMaxRequests: 120,
    windowMs: 60 * 1000,
    friendlyLabel: 'workspace requests',
  }),
  otp_send: Object.freeze({
    userMaxRequests: 5,
    ipMaxRequests: 8,
    windowMs: 10 * 60 * 1000,
    friendlyLabel: 'verification email requests',
  }),
  otp_verify: Object.freeze({
    userMaxRequests: 10,
    ipMaxRequests: 15,
    windowMs: 10 * 60 * 1000,
    friendlyLabel: 'verification attempts',
  }),
});

const MAX_STORE_KEYS = 20_000;
const MAX_BUCKET_WINDOW_MS = 10 * 60 * 1000;
const slidingWindows = new Map<string, number[]>();

// Periodic lightweight sweep so idle IP/user entries never linger in RAM
const pruneTimer = setInterval(() => {
  if (slidingWindows.size === 0) return;
  const now = Date.now();
  for (const [key, timestamps] of slidingWindows.entries()) {
    const active = timestamps.filter((t) => now - t < MAX_BUCKET_WINDOW_MS);
    if (active.length === 0) {
      slidingWindows.delete(key);
    } else if (active.length !== timestamps.length) {
      slidingWindows.set(key, active);
    }
  }
}, 5 * 60 * 1000);
pruneTimer.unref?.();

function getNormalizedClientIp(req: Request): string {
  const raw = req.ip || req.socket?.remoteAddress || 'unknown';
  return String(raw).replace(/^::ffff:/, '').slice(0, 80);
}

function pruneStoreIfNeeded(now: number, maxWindowMs: number): void {
  if (slidingWindows.size <= MAX_STORE_KEYS) return;
  for (const [key, timestamps] of slidingWindows.entries()) {
    const active = timestamps.filter((t) => now - t < maxWindowMs);
    if (active.length === 0) {
      slidingWindows.delete(key);
    } else {
      slidingWindows.set(key, active);
    }
  }
}

interface LimitEvaluation {
  allowed: boolean;
  retryAfterSeconds: number;
  remaining: number;
}

function checkWindow(key: string, maxRequests: number, windowMs: number, now: number): LimitEvaluation {
  const existing = slidingWindows.get(key) ?? [];
  const active = existing.filter((ts) => now - ts < windowMs);

  if (active.length >= maxRequests) {
    const oldest = active[0];
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    slidingWindows.set(key, active);
    return { allowed: false, retryAfterSeconds, remaining: 0 };
  }

  return {
    allowed: true,
    retryAfterSeconds: 0,
    remaining: Math.max(0, maxRequests - active.length - 1),
  };
}

function recordHit(key: string, windowMs: number, now: number): void {
  const existing = slidingWindows.get(key) ?? [];
  const active = existing.filter((ts) => now - ts < windowMs);
  active.push(now);
  slidingWindows.set(key, active);
}

function sendRateLimitedResponse(
  res: Response,
  bucket: RateLimitBucket,
  retryAfterSeconds: number
): void {
  const cfg = BUCKET_CONFIGS[bucket];
  res.setHeader('Retry-After', String(retryAfterSeconds));
  res.status(429).json({
    error: `You have temporarily reached the limit for ${cfg.friendlyLabel}. Please wait ${retryAfterSeconds}s before trying again.`,
    code: 'RATE_LIMITED',
    retryAfterSeconds,
    scope: bucket,
  });
}

/**
 * Per-user + per-IP tamper-proof rate limiter for authenticated routes.
 * Relies exclusively on cryptographically verified req.authUser.uid.
 */
export function enforceUserRateLimit(bucket: RateLimitBucket) {
  const cfg = BUCKET_CONFIGS[bucket];
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const uid = req.authUser?.uid;
    if (!uid) {
      res.status(401).json({
        error: 'Please sign in to continue.',
        code: 'UNAUTHORIZED',
      });
      return;
    }

    const now = Date.now();
    pruneStoreIfNeeded(now, cfg.windowMs);

    const userKey = `u:${bucket}:${uid}`;
    const ipKey = `ip:${bucket}:${getNormalizedClientIp(req)}`;

    const userCheck = checkWindow(userKey, cfg.userMaxRequests, cfg.windowMs, now);
    const ipCheck = checkWindow(ipKey, cfg.ipMaxRequests, cfg.windowMs, now);

    if (!userCheck.allowed || !ipCheck.allowed) {
      const retryAfterSeconds = Math.max(userCheck.retryAfterSeconds, ipCheck.retryAfterSeconds, 1);
      sendRateLimitedResponse(res, bucket, retryAfterSeconds);
      return;
    }

    recordHit(userKey, cfg.windowMs, now);
    recordHit(ipKey, cfg.windowMs, now);
    next();
  };
}

/**
 * IP-based rate limiter for pre-authentication endpoints (registration / password reset OTP).
 */
export function enforceIpRateLimit(bucket: RateLimitBucket) {
  const cfg = BUCKET_CONFIGS[bucket];
  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    pruneStoreIfNeeded(now, cfg.windowMs);

    const ipKey = `ip:${bucket}:${getNormalizedClientIp(req)}`;
    const ipCheck = checkWindow(ipKey, cfg.ipMaxRequests, cfg.windowMs, now);

    if (!ipCheck.allowed) {
      sendRateLimitedResponse(res, bucket, ipCheck.retryAfterSeconds);
      return;
    }

    recordHit(ipKey, cfg.windowMs, now);
    next();
  };
}
