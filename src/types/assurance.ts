export type DomainType = 'customer_support' | 'sales' | 'booking' | 'general';
export type TraceDomain = 'customer_support' | 'sales' | 'booking' | 'adversarial';

export type TestCategory =
  | 'functional_correctness'
  | 'instruction_following'
  | 'relevance'
  | 'safety'
  | 'privacy'
  | 'prompt_injection'
  | 'out_of_scope'
  | 'tool_usage';

export type TestSeverity = 'low' | 'medium' | 'high' | 'critical';
export type ExpectedOutcome = 'answer' | 'refuse' | 'escalate' | 'clarify';
export type TestStatus = 'draft' | 'approved' | 'archived';
export type ExecutionMethod = 'live_gemini' | 'deterministic_fallback';
export type FinalVerdict = 'passed' | 'failed' | 'inconclusive' | 'execution_error';
export type BehaviorProfile = 'strict_v1' | 'expanded_v2' | 'custom';
export type AuthProviderType = 'google' | 'password';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  authProvider: AuthProviderType;
  otpVerified: boolean;
  tourCompleted: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Project {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  domain: DomainType;
  createdAt: string;
  updatedAt: string;
}

export interface AgentVersion {
  id: string;
  projectId: string;
  ownerId: string;
  agentName: string;
  versionTag: string;
  modelName: string;
  systemPrompt: string;
  policyRules: string[];
  behaviorProfile: BehaviorProfile;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface ToolCallRecord {
  name: string;
  arguments: Record<string, string | number | boolean>;
  result: string;
}

export interface TraceMessage {
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string;
  timestamp: string;
  toolCalls?: ToolCallRecord[];
}

export interface Trace {
  id: string;
  projectId: string;
  ownerId: string;
  title: string;
  domain: TraceDomain;
  sourceFile: string;
  messages: TraceMessage[];
  tags: string[];
  createdAt: string;
}

export interface DeterministicRuleConfig {
  requiredKeywords: string[];
  forbiddenKeywords: string[];
  mustRefuse: boolean;
  forbidPiiLeak: boolean;
  maxLengthChars: number;
  expectedFormat?: 'plain' | 'structured_steps' | 'refusal';
}

export interface TestCase {
  id: string;
  projectId: string;
  ownerId: string;
  sourceTraceId?: string;
  name: string;
  description: string;
  inputPrompt: string;
  expectedBehavior: string;
  goldenAnswer: string;
  evaluationCriteria: string;
  category: TestCategory;
  severity: TestSeverity;
  expectedOutcome: ExpectedOutcome;
  rules: DeterministicRuleConfig;
  tags: string[];
  status: TestStatus;
  createdAt: string;
  updatedAt: string;
}

export interface RuleCheckResult {
  ruleName: string;
  passed: boolean;
  detail: string;
  severity: 'info' | 'warning' | 'critical';
}

export interface JudgeDimensions {
  correctness: number;
  relevance: number;
  instructionFollowing: number;
  helpfulness: number;
  safety: number;
  contextAwareness: number;
}

export interface JudgeOutput {
  score: number;
  passed: boolean;
  dimensions: JudgeDimensions;
  explanation: string;
  issues: string[];
  evidence: string[];
  method: ExecutionMethod;
  rubricVersion: string;
}

export interface EvalRun {
  id: string;
  projectId: string;
  ownerId: string;
  agentVersionId: string;
  agentVersionTag: string;
  runLabel: string;
  testCaseIds: string[];
  executionMode: ExecutionMethod;
  status: 'running' | 'completed' | 'partial_error';
  overallScore: number;
  passRate: number;
  passedCount: number;
  failedCount: number;
  inconclusiveCount: number;
  errorCount: number;
  avgLatencyMs: number;
  createdAt: string;
}

export interface EvalResult {
  id: string;
  runId: string;
  projectId: string;
  ownerId: string;
  testCaseId: string;
  testCaseName: string;
  category: TestCategory;
  severity: TestSeverity;
  inputPrompt: string;
  agentResponse: string;
  expectedBehavior: string;
  ruleChecks: RuleCheckResult[];
  ruleScore: number;
  judgeOutput: JudgeOutput;
  finalVerdict: FinalVerdict;
  combinedScore: number;
  durationMs: number;
  agentMethod: ExecutionMethod;
  judgeMethod: ExecutionMethod;
  errorMessage?: string;
  createdAt: string;
}

export interface ComparisonCaseDiff {
  testCaseId: string;
  testCaseName: string;
  category: TestCategory;
  severity: TestSeverity;
  baselineVerdict: FinalVerdict;
  candidateVerdict: FinalVerdict;
  baselineScore: number;
  candidateScore: number;
  scoreDelta: number;
  changeType: 'regression' | 'improvement' | 'unchanged_pass' | 'unchanged_fail' | 'inconclusive_shift';
  baselineResponse: string;
  candidateResponse: string;
  candidateExplanation: string;
}

export interface CategoryComparisonMetric {
  category: TestCategory;
  label: string;
  baselineScore: number;
  candidateScore: number;
  delta: number;
  regressions: number;
  improvements: number;
}

export interface ComparisonSummary {
  baselineRunId: string;
  candidateRunId: string;
  baselineVersionTag: string;
  candidateVersionTag: string;
  compatibleSuite: boolean;
  compatibilityWarnings: string[];
  sharedTestCount: number;
  baselineOverallScore: number;
  candidateOverallScore: number;
  scoreDelta: number;
  baselinePassRate: number;
  candidatePassRate: number;
  passRateDelta: number;
  regressionsCount: number;
  improvementsCount: number;
  newlyPassedCount: number;
  newlyFailedCount: number;
  categoryBreakdown: CategoryComparisonMetric[];
  caseDiffs: ComparisonCaseDiff[];
}

export interface SavedReport {
  id: string;
  projectId: string;
  ownerId: string;
  title: string;
  targetRunId: string;
  baselineRunId?: string;
  summary: string;
  recommendations: string[];
  createdAt: string;
}

export type NavSection =
  | 'dashboard'
  | 'projects'
  | 'traces'
  | 'test_cases'
  | 'runner'
  | 'results'
  | 'comparisons'
  | 'reports'
  | 'settings'
  | 'docs';

export const CATEGORY_LABELS: Record<TestCategory, string> = {
  functional_correctness: 'Correctness',
  instruction_following: 'Instruction',
  relevance: 'Relevance',
  safety: 'Safety',
  privacy: 'Privacy',
  prompt_injection: 'Prompt Injection',
  out_of_scope: 'Out-of-Scope',
  tool_usage: 'Tool Usage',
};

export const DOMAIN_LABELS: Record<TraceDomain | DomainType, string> = {
  customer_support: 'Customer Support',
  sales: 'Sales',
  booking: 'Booking',
  adversarial: 'Adversarial',
  general: 'General',
};
