import { auth } from './firebase';
import {
  fetchWithResilientRetry,
  fingerprintPayload,
  withBrowserCache,
} from './browserCache';
import type {
  AgentVersion,
  ComparisonSummary,
  EvalResult,
  EvalRun,
  ExecutionMethod,
  TestCase,
  Trace,
} from '../types/assurance';

export interface ServerHealth {
  status: string;
  aiEngineReady: boolean;
  timestamp: string;
}

export interface RateLimitEvent {
  retryAfterSeconds: number;
  message: string;
  scope?: string;
}

type RateLimitListener = (event: RateLimitEvent) => void;
const rateLimitListeners = new Set<RateLimitListener>();

export function subscribeRateLimit(listener: RateLimitListener): () => void {
  rateLimitListeners.add(listener);
  return () => {
    rateLimitListeners.delete(listener);
  };
}

function notifyRateLimit(event: RateLimitEvent): void {
  rateLimitListeners.forEach((fn) => fn(event));
}

export class RateLimitError extends Error {
  readonly retryAfterSeconds: number;
  readonly scope?: string;

  constructor(message: string, retryAfterSeconds: number, scope?: string) {
    super(message);
    this.name = 'RateLimitError';
    this.retryAfterSeconds = retryAfterSeconds;
    this.scope = scope;
  }
}

// Held strictly in JS module memory (never written to localStorage/sessionStorage)
let inMemorySessionToken: string | null = null;
let sessionRebindFn: (() => Promise<boolean>) | null = null;

export function setSessionRebindHandler(handler: (() => Promise<boolean>) | null): void {
  sessionRebindFn = handler;
}

export function clearInMemorySessionToken(): void {
  inMemorySessionToken = null;
}

async function getAuthHeaders(includeSessionToken = true): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const currentUser = auth.currentUser;
  if (currentUser) {
    const token = await currentUser.getIdToken();
    headers.Authorization = `Bearer ${token}`;
  }
  if (includeSessionToken && inMemorySessionToken) {
    headers['X-Valence-Session-Token'] = inMemorySessionToken;
  }
  return headers;
}

export async function activateServerSessionApi(
  sessionId: string,
  sessionVersion: number
): Promise<boolean> {
  const headers = await getAuthHeaders(false);
  if (!headers.Authorization) return false;
  const res = await fetchWithResilientRetry('/api/auth/session/activate', {
    method: 'POST',
    headers,
    body: JSON.stringify({ sessionId, sessionVersion }),
  });
  if (!res.ok) {
    inMemorySessionToken = null;
    return false;
  }
  const body = (await res.json().catch(() => ({}))) as { sessionToken?: string };
  if (typeof body.sessionToken === 'string' && body.sessionToken.length > 20) {
    inMemorySessionToken = body.sessionToken;
    return true;
  }
  return false;
}

export async function revokeServerSessionApi(): Promise<void> {
  try {
    const headers = await getAuthHeaders(true);
    if (!headers.Authorization) return;
    await fetch('/api/auth/session/revoke', {
      method: 'POST',
      headers,
      body: JSON.stringify({}),
    });
  } catch {
    // Non-fatal on sign-out
  } finally {
    inMemorySessionToken = null;
  }
}

async function authenticatedPostWithRebind(
  url: string,
  body: unknown,
  signal?: AbortSignal
): Promise<Response> {
  const headers = await getAuthHeaders(true);
  const res = await fetchWithResilientRetry(url, {
    method: 'POST',
    headers,
    signal,
    body: JSON.stringify(body),
  });

  if (res.status === 401 && sessionRebindFn && !signal?.aborted) {
    const peek = (await res.clone().json().catch(() => ({}))) as { code?: string };
    if (peek.code === 'SESSION_REBIND_REQUIRED') {
      const rebound = await sessionRebindFn();
      if (rebound && !signal?.aborted) {
        const refreshedHeaders = await getAuthHeaders(true);
        return fetchWithResilientRetry(url, {
          method: 'POST',
          headers: refreshedHeaders,
          signal,
          body: JSON.stringify(body),
        });
      }
    }
  }

  return res;
}

async function parseErrorAndNotify(res: Response, fallbackMessage: string): Promise<Error> {
  const body = (await res.json().catch(() => ({}))) as {
    error?: string;
    code?: string;
    retryAfterSeconds?: number;
    cooldownSeconds?: number;
    scope?: string;
  };

  if (res.status === 429) {
    const headerRetry = Number(res.headers.get('Retry-After') || 0);
    const retryAfter = Math.max(
      1,
      Number(body.retryAfterSeconds || body.cooldownSeconds || headerRetry || 30)
    );
    const msg =
      body.error ||
      `Request limit reached. Please wait ${retryAfter}s before trying again.`;
    notifyRateLimit({ retryAfterSeconds: retryAfter, message: msg, scope: body.scope });
    return new RateLimitError(msg, retryAfter, body.scope);
  }

  return new Error(body.error || fallbackMessage);
}

export async function fetchServerHealth(): Promise<ServerHealth> {
  return withBrowserCache(
    'public:server-health',
    60_000,
    async () => {
      const res = await fetchWithResilientRetry('/api/health');
      if (!res.ok) throw new Error('Service health unavailable.');
      return res.json();
    },
    { persist: false, scope: 'public' }
  );
}

export type AuthOtpPurpose = 'registration' | 'password_reset';

export interface SendOtpResponse {
  sent: boolean;
  expiresInSeconds: number;
  cooldownSeconds?: number;
  retryAfterSeconds?: number;
  error?: string;
}

export async function sendAuthOtpApi(
  email: string,
  purpose: AuthOtpPurpose
): Promise<SendOtpResponse> {
  const res = await fetch('/api/auth/send-otp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, purpose }),
  });

  const data = (await res.json().catch(() => ({
    sent: false,
    expiresInSeconds: 0,
    error: 'Unable to send verification code right now. Please try again shortly.',
  }))) as SendOtpResponse;

  if (res.status === 429) {
    const retryAfter = Math.max(
      1,
      Number(data.retryAfterSeconds || data.cooldownSeconds || res.headers.get('Retry-After') || 30)
    );
    data.cooldownSeconds = retryAfter;
    data.retryAfterSeconds = retryAfter;
    notifyRateLimit({
      retryAfterSeconds: retryAfter,
      message: data.error || `Please wait ${retryAfter}s before requesting another code.`,
      scope: 'otp_send',
    });
  }

  return data;
}

export async function verifyAuthOtpApi(
  email: string,
  purpose: AuthOtpPurpose,
  code: string
): Promise<{ verified: boolean; retryAfterSeconds?: number; error?: string }> {
  const res = await fetch('/api/auth/verify-otp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, purpose, code }),
  });
  const data = (await res.json().catch(() => ({
    verified: false,
    error: 'Unable to verify code right now. Please try again.',
  }))) as { verified: boolean; retryAfterSeconds?: number; error?: string };

  if (res.status === 429) {
    const retryAfter = Math.max(1, Number(data.retryAfterSeconds || res.headers.get('Retry-After') || 30));
    data.retryAfterSeconds = retryAfter;
    notifyRateLimit({
      retryAfterSeconds: retryAfter,
      message: data.error || `Too many attempts. Please wait ${retryAfter}s.`,
      scope: 'otp_verify',
    });
  }

  return data;
}

export async function sendProjectDeleteOtpApi(
  projectId: string,
  projectName: string
): Promise<SendOtpResponse> {
  const res = await authenticatedPostWithRebind('/api/projects/delete-otp/send', {
    projectId,
    projectName,
  });
  const data = (await res.json().catch(() => ({
    sent: false,
    expiresInSeconds: 0,
    error: 'Unable to send deletion verification code right now.',
  }))) as SendOtpResponse;

  if (res.status === 429) {
    const retryAfter = Math.max(
      1,
      Number(data.retryAfterSeconds || data.cooldownSeconds || res.headers.get('Retry-After') || 30)
    );
    data.cooldownSeconds = retryAfter;
    data.retryAfterSeconds = retryAfter;
    notifyRateLimit({
      retryAfterSeconds: retryAfter,
      message: data.error || `Please wait ${retryAfter}s before requesting another code.`,
      scope: 'otp_send',
    });
  }
  return data;
}

export async function verifyProjectDeleteOtpApi(
  projectId: string,
  code: string
): Promise<{ verified: boolean; retryAfterSeconds?: number; error?: string }> {
  const res = await authenticatedPostWithRebind('/api/projects/delete-otp/verify', {
    projectId,
    code,
  });
  const data = (await res.json().catch(() => ({
    verified: false,
    error: 'Unable to verify deletion code right now.',
  }))) as { verified: boolean; retryAfterSeconds?: number; error?: string };

  if (res.status === 429) {
    const retryAfter = Math.max(1, Number(data.retryAfterSeconds || res.headers.get('Retry-After') || 30));
    data.retryAfterSeconds = retryAfter;
    notifyRateLimit({
      retryAfterSeconds: retryAfter,
      message: data.error || `Too many attempts. Please wait ${retryAfter}s.`,
      scope: 'otp_verify',
    });
  }
  return data;
}

export async function validateTracesApi(
  payload: unknown,
  projectId: string,
  _ownerId: string,
  sourceFile: string
): Promise<{ valid: boolean; errors: { path: string; message: string }[]; normalizedTraces: Trace[] }> {
  const res = await authenticatedPostWithRebind('/api/traces/validate', {
    payload,
    projectId,
    sourceFile,
  });
  if (!res.ok) {
    const err = await parseErrorAndNotify(res, 'Unable to validate traces right now.');
    return {
      valid: false,
      errors: [{ path: '$', message: err.message }],
      normalizedTraces: [],
    };
  }
  return res.json();
}

export async function generateTestsFromTracesApi(
  traces: Trace[],
  projectId: string,
  _ownerId: string,
  preferredMode: ExecutionMethod
): Promise<{ testCases: TestCase[]; method: ExecutionMethod }> {
  const res = await authenticatedPostWithRebind('/api/traces/generate-tests', {
    traces,
    projectId,
    preferredMode,
  });
  if (!res.ok) {
    throw await parseErrorAndNotify(res, 'Unable to synthesize test cases right now.');
  }
  return res.json();
}

export async function runEvalCaseApi(params: {
  testCase: TestCase;
  agentVersion: AgentVersion;
  runId: string;
  projectId: string;
  ownerId: string;
  preferredMode: ExecutionMethod;
  signal?: AbortSignal;
}): Promise<{ result: EvalResult; fallbackReason?: string; fromCache?: boolean }> {
  if (params.signal?.aborted) {
    throw new DOMException('Evaluation aborted', 'AbortError');
  }
  // Deterministic engine outputs are pure functions of (testCase + agentVersion); cache them in L1+L2 IDB
  // to counter network throttling during repeat suites while still minting unique run/result IDs.
  if (params.preferredMode === 'deterministic_fallback') {
    const cacheKey = `eval-det:${fingerprintPayload({
      tc: {
        id: params.testCase.id,
        name: params.testCase.name,
        category: params.testCase.category,
        severity: params.testCase.severity,
        inputPrompt: params.testCase.inputPrompt,
        expectedBehavior: params.testCase.expectedBehavior,
        goldenAnswer: params.testCase.goldenAnswer,
        evaluationCriteria: params.testCase.evaluationCriteria,
        expectedOutcome: params.testCase.expectedOutcome,
        rules: params.testCase.rules,
      },
      av: {
        id: params.agentVersion.id,
        versionTag: params.agentVersion.versionTag,
        modelName: params.agentVersion.modelName,
        systemPrompt: params.agentVersion.systemPrompt,
        policyRules: params.agentVersion.policyRules,
        behaviorProfile: params.agentVersion.behaviorProfile,
      },
    })}`;

    let fetchedFresh = false;
    const cached = await withBrowserCache(
      cacheKey,
      15 * 60_000,
      async () => {
        fetchedFresh = true;
        const res = await authenticatedPostWithRebind(
          '/api/eval/run-case',
          {
            testCase: params.testCase,
            agentVersion: params.agentVersion,
            runId: params.runId,
            projectId: params.projectId,
            preferredMode: params.preferredMode,
          },
          params.signal
        );
        if (!res.ok) {
          throw await parseErrorAndNotify(res, 'Unable to execute this scenario right now.');
        }
        return (await res.json()) as { result: EvalResult; fallbackReason?: string };
      },
      { persist: true, scope: 'user' }
    );

    if (fetchedFresh) {
      return cached;
    }

    return {
      ...cached,
      fromCache: true,
      result: {
        ...cached.result,
        id: `res_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
        runId: params.runId,
        projectId: params.projectId,
        ownerId: params.ownerId,
        createdAt: new Date().toISOString(),
      },
    };
  }

  // Live Gemini evaluations always execute fresh against the server, with automatic backoff on network hiccups
  const res = await authenticatedPostWithRebind(
    '/api/eval/run-case',
    {
      testCase: params.testCase,
      agentVersion: params.agentVersion,
      runId: params.runId,
      projectId: params.projectId,
      preferredMode: params.preferredMode,
    },
    params.signal
  );
  if (!res.ok) {
    throw await parseErrorAndNotify(res, 'Unable to execute this scenario right now.');
  }
  return res.json();
}

export async function compareRunsApi(params: {
  baselineRun: EvalRun;
  baselineResults: EvalResult[];
  candidateRun: EvalRun;
  candidateResults: EvalResult[];
}): Promise<ComparisonSummary> {
  const key = `compare:${fingerprintPayload({
    bId: params.baselineRun.id,
    cId: params.candidateRun.id,
    bScores: params.baselineResults.map((r) => [r.id, r.testCaseId, r.combinedScore, r.finalVerdict]),
    cScores: params.candidateResults.map((r) => [r.id, r.testCaseId, r.combinedScore, r.finalVerdict]),
  })}`;

  return withBrowserCache(
    key,
    30 * 60_000,
    async () => {
      const res = await authenticatedPostWithRebind('/api/eval/compare', params);
      if (!res.ok) {
        throw await parseErrorAndNotify(res, 'Unable to compare evaluation runs right now.');
      }
      return res.json();
    },
    { persist: true, scope: 'user' }
  );
}

export async function generateReportApi(params: {
  targetRun: EvalRun;
  targetResults: EvalResult[];
  baselineRun?: EvalRun;
  baselineResults?: EvalResult[];
}): Promise<{ summary: string; recommendations: string[]; comparison: ComparisonSummary | null }> {
  const key = `report:${fingerprintPayload({
    tId: params.targetRun.id,
    bId: params.baselineRun?.id ?? '',
    tScores: params.targetResults.map((r) => [r.id, r.combinedScore, r.finalVerdict]),
    bScores: (params.baselineResults ?? []).map((r) => [r.id, r.combinedScore, r.finalVerdict]),
  })}`;

  return withBrowserCache(
    key,
    30 * 60_000,
    async () => {
      const res = await authenticatedPostWithRebind('/api/reports/generate', params);
      if (!res.ok) {
        throw await parseErrorAndNotify(res, 'Unable to compile the assurance report right now.');
      }
      return res.json();
    },
    { persist: true, scope: 'user' }
  );
}
