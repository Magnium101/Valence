import { auth } from './firebase';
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

async function getAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const currentUser = auth.currentUser;
  if (currentUser) {
    const token = await currentUser.getIdToken();
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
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
  const res = await fetch('/api/health');
  if (!res.ok) throw new Error('Service health unavailable.');
  return res.json();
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
  const headers = await getAuthHeaders();
  const res = await fetch('/api/projects/delete-otp/send', {
    method: 'POST',
    headers,
    body: JSON.stringify({ projectId, projectName }),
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
  const headers = await getAuthHeaders();
  const res = await fetch('/api/projects/delete-otp/verify', {
    method: 'POST',
    headers,
    body: JSON.stringify({ projectId, code }),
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
  const headers = await getAuthHeaders();
  const res = await fetch('/api/traces/validate', {
    method: 'POST',
    headers,
    body: JSON.stringify({ payload, projectId, sourceFile }),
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
  const headers = await getAuthHeaders();
  const res = await fetch('/api/traces/generate-tests', {
    method: 'POST',
    headers,
    body: JSON.stringify({ traces, projectId, preferredMode }),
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
}): Promise<{ result: EvalResult; fallbackReason?: string }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/eval/run-case', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      testCase: params.testCase,
      agentVersion: params.agentVersion,
      runId: params.runId,
      projectId: params.projectId,
      preferredMode: params.preferredMode,
    }),
  });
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
  const headers = await getAuthHeaders();
  const res = await fetch('/api/eval/compare', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    throw await parseErrorAndNotify(res, 'Unable to compare evaluation runs right now.');
  }
  return res.json();
}

export async function generateReportApi(params: {
  targetRun: EvalRun;
  targetResults: EvalResult[];
  baselineRun?: EvalRun;
  baselineResults?: EvalResult[];
}): Promise<{ summary: string; recommendations: string[]; comparison: ComparisonSummary | null }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/reports/generate', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    throw await parseErrorAndNotify(res, 'Unable to compile the assurance report right now.');
  }
  return res.json();
}
