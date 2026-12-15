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

export type CollaboratorRole = 'editor' | 'viewer';
export type ProjectRole = 'owner' | CollaboratorRole;

export type ActivityActionType = 'create' | 'update' | 'delete' | 'revert' | 'access';
export type ActivityEntityType =
  | 'project'
  | 'agent_version'
  | 'trace'
  | 'test_case'
  | 'eval_run'
  | 'report'
  | 'member';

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

export interface ActiveRunSessionInfo {
  runId: string;
  projectId: string;
  projectName: string;
  runLabel: string;
  agentVersionTag: string;
  totalCases: number;
  startedAt: string;
}

export interface UserSessionRecord {
  uid: string;
  activeSessionId: string;
  browserId: string;
  sessionVersion: number;
  deviceLabel: string;
  activeRun: ActiveRunSessionInfo | null;
  startedAt: string;
  lastHeartbeatAt: string;
  lastHeartbeatMs: number;
}

export interface SessionRevokedNotice {
  code: 'VALENCE_SYS_SESSION_REVOKED';
  takenOverByDevice: string;
  revokedAt: string;
  hadActiveRun: boolean;
  abortedRunLabel?: string;
  sameBrowserTakeover: boolean;
}

export interface Project {
  id: string;
  ownerId: string;
  ownerEmail?: string;
  ownerName?: string;
  name: string;
  description: string;
  domain: DomainType;
  memberEmails?: string[];
  memberRoles?: Record<string, CollaboratorRole>;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectActivity {
  id: string;
  projectId: string;
  actorUid: string;
  actorName: string;
  actorEmail: string;
  actorRole: ProjectRole;
  actionType: ActivityActionType;
  entityType: ActivityEntityType;
  entityId: string;
  summary: string;
  revertible: boolean;
  reverted: boolean;
  revertedByUid?: string;
  revertedByName?: string;
  revertedAt?: string;
  beforeSnapshot?: Record<string, unknown> | null;
  afterSnapshot?: Record<string, unknown> | null;
  createdAt: string;
}

export interface ProjectPresence {
  uid: string;
  projectId: string;
  displayName: string;
  email: string;
  role: ProjectRole;
  activeSection: NavSection;
  lastSeenAt: string;
}

export interface AgentVersion {
  id: string;
  projectId: string;
  ownerId: string;
  memberEmails?: string[];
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
  memberEmails?: string[];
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
  memberEmails?: string[];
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
  memberEmails?: string[];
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
  memberEmails?: string[];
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
  memberEmails?: string[];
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

export const SECTION_LABELS: Record<NavSection, string> = {
  dashboard: 'Dashboard',
  projects: 'Projects',
  traces: 'Trace Explorer',
  test_cases: 'Test Cases',
  runner: 'Run Evaluations',
  results: 'Results',
  comparisons: 'Comparisons',
  reports: 'Reports',
  settings: 'Settings',
  docs: 'Help & Docs',
};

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

export function getUserProjectRole(
  project: Project | undefined,
  uid: string,
  email: string
): ProjectRole | null {
  if (!project || !uid) return null;
  if (project.ownerId === uid) return 'owner';
  const emailLower = email.trim().toLowerCase();
  if (!emailLower) return null;
  const members = project.memberEmails ?? [];
  if (!members.includes(emailLower)) return null;
  const role = project.memberRoles?.[emailLower];
  return role === 'editor' ? 'editor' : 'viewer';
}
