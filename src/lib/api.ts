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
  geminiConfigured: boolean;
  smtpConfigured?: boolean;
  defaultModel: string;
  timestamp: string;
}

export async function fetchServerHealth(): Promise<ServerHealth> {
  const res = await fetch('/api/health');
  if (!res.ok) throw new Error('Health check failed');
  return res.json();
}

export type AuthOtpPurpose = 'registration' | 'password_reset';

export interface SendOtpResponse {
  sent: boolean;
  delivery: 'smtp' | 'local_preview';
  expiresInSeconds: number;
  cooldownSeconds?: number;
  previewCode?: string;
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
  return res.json();
}

export async function verifyAuthOtpApi(
  email: string,
  purpose: AuthOtpPurpose,
  code: string
): Promise<{ verified: boolean; error?: string }> {
  const res = await fetch('/api/auth/verify-otp', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, purpose, code }),
  });
  return res.json();
}

export async function validateTracesApi(
  payload: unknown,
  projectId: string,
  ownerId: string,
  sourceFile: string
): Promise<{ valid: boolean; errors: { path: string; message: string }[]; normalizedTraces: Trace[] }> {
  const res = await fetch('/api/traces/validate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ payload, projectId, ownerId, sourceFile }),
  });
  return res.json();
}

export async function generateTestsFromTracesApi(
  traces: Trace[],
  projectId: string,
  ownerId: string,
  preferredMode: ExecutionMethod
): Promise<{ testCases: TestCase[]; method: ExecutionMethod }> {
  const res = await fetch('/api/traces/generate-tests', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ traces, projectId, ownerId, preferredMode }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Generation failed' }));
    throw new Error(err.error || 'Failed to generate test cases');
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
  const res = await fetch('/api/eval/run-case', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Evaluation execution error' }));
    throw new Error(err.error || 'Failed to execute scenario');
  }
  return res.json();
}

export async function compareRunsApi(params: {
  baselineRun: EvalRun;
  baselineResults: EvalResult[];
  candidateRun: EvalRun;
  candidateResults: EvalResult[];
}): Promise<ComparisonSummary> {
  const res = await fetch('/api/eval/compare', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    throw new Error('Failed to compare evaluation runs');
  }
  return res.json();
}

export async function generateReportApi(params: {
  targetRun: EvalRun;
  targetResults: EvalResult[];
  baselineRun?: EvalRun;
  baselineResults?: EvalResult[];
}): Promise<{ summary: string; recommendations: string[]; comparison: ComparisonSummary | null }> {
  const res = await fetch('/api/reports/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    throw new Error('Failed to generate report');
  }
  return res.json();
}
