/**
 * Valence Firestore Security Rules TDD Specification (Dirty Dozen Adversarial Suite)
 * Verifies that all 12 adversarial payloads targeting Identity, PII Isolation,
 * Integrity, and Terminal State Locking return PERMISSION_DENIED.
 */

export interface AdversarialRuleCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  actor: { uid: string; emailVerified: boolean; hasOtpProfile: boolean };
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_RULE_TESTS: AdversarialRuleCase[] = [
  {
    id: 1,
    name: 'PII Blanket List on /users',
    operation: 'list',
    path: '/users',
    actor: { uid: 'user_a', emailVerified: true, hasOtpProfile: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Cross-Tenant Profile Read',
    operation: 'get',
    path: '/users/user_b',
    actor: { uid: 'user_a', emailVerified: true, hasOtpProfile: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'User Profile Shadow Field & Provider Tampering',
    operation: 'update',
    path: '/users/user_a',
    actor: { uid: 'user_a', emailVerified: true, hasOtpProfile: true },
    payload: { authProvider: 'password', isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Unverified Account Project Write',
    operation: 'create',
    path: '/projects/proj_unverified',
    actor: { uid: 'user_unverified', emailVerified: false, hasOtpProfile: false },
    payload: { id: 'proj_unverified', ownerId: 'user_unverified', name: 'Test', description: '', domain: 'general' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Identity Spoofing on Project Create',
    operation: 'create',
    path: '/projects/proj_spoof',
    actor: { uid: 'user_a', emailVerified: true, hasOtpProfile: true },
    payload: { id: 'proj_spoof', ownerId: 'user_b', name: 'Spoofed', description: '', domain: 'general' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Orphaned AgentVersion Foreign Project',
    operation: 'create',
    path: '/agentVersions/ver_orphan',
    actor: { uid: 'user_a', emailVerified: true, hasOtpProfile: true },
    payload: { id: 'ver_orphan', projectId: 'proj_owned_by_b', ownerId: 'user_a' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Shadow Field Injection on TestCase',
    operation: 'create',
    path: '/testCases/tc_shadow',
    actor: { uid: 'user_a', emailVerified: true, hasOtpProfile: true },
    payload: { id: 'tc_shadow', ownerId: 'user_a', autoPass: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'ID Poisoning with Oversize Invalid ID',
    operation: 'create',
    path: `/projects/${'a'.repeat(300)}`,
    actor: { uid: 'user_a', emailVerified: true, hasOtpProfile: true },
    payload: { id: 'a'.repeat(300), ownerId: 'user_a' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Client Timestamp Forgery',
    operation: 'create',
    path: '/projects/proj_forged_ts',
    actor: { uid: 'user_a', emailVerified: true, hasOtpProfile: true },
    payload: { id: 'proj_forged_ts', ownerId: 'user_a', createdAt: '1999-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Terminal EvalRun Tampering After Completion',
    operation: 'update',
    path: '/evalRuns/run_completed',
    actor: { uid: 'user_a', emailVerified: true, hasOtpProfile: true },
    payload: { overallScore: 100, passRate: 100 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Value Poisoning on TestCase Update',
    operation: 'update',
    path: '/testCases/tc_valid',
    actor: { uid: 'user_a', emailVerified: true, hasOtpProfile: true },
    payload: { status: 99999, name: 'x'.repeat(500) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Unscoped Collection Query on /evalResults',
    operation: 'list',
    path: '/evalResults',
    actor: { uid: 'user_a', emailVerified: true, hasOtpProfile: true },
    expected: 'PERMISSION_DENIED',
  },
];
