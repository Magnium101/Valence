/**
 * Phase 0 Security Specification Test Suite for Valence Firestore Rules.
 * Verifies all 12 adversarial "Dirty Dozen" payloads are denied by firestore.rules.
 */

export interface SecurityTestCase {
  id: string;
  title: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_SECURITY_TESTS: SecurityTestCase[] = [
  {
    id: 'DD-01',
    title: 'Unauthenticated list scrape on /projects',
    operation: 'list',
    path: '/projects',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    title: 'Unverified email user creating /projects/proj_1',
    operation: 'create',
    path: '/projects/proj_1',
    auth: { uid: 'user_a', email_verified: false },
    payload: {
      id: 'proj_1',
      ownerId: 'user_a',
      name: 'Support Bot',
      description: 'Test',
      domain: 'customer_support',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03',
    title: 'Cross-tenant ownerId spoofing on create',
    operation: 'create',
    path: '/projects/proj_spoof',
    auth: { uid: 'user_a', email_verified: true },
    payload: {
      id: 'proj_spoof',
      ownerId: 'user_b',
      name: 'Hijacked Project',
      description: 'Spoof attempt',
      domain: 'sales',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    title: 'Cross-tenant read on another user evalResult',
    operation: 'get',
    path: '/evalResults/res_user_b_1',
    auth: { uid: 'user_a', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05',
    title: 'Unfiltered list scrape on /testCases',
    operation: 'list',
    path: '/testCases',
    auth: { uid: 'user_a', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06',
    title: 'Shadow field injection (isAdmin: true) on project create',
    operation: 'create',
    path: '/projects/proj_ghost',
    auth: { uid: 'user_a', email_verified: true },
    payload: {
      id: 'proj_ghost',
      ownerId: 'user_a',
      name: 'Shadow Project',
      description: 'Injected ghost field',
      domain: 'customer_support',
      isAdmin: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07',
    title: 'Orphaned testCase referencing missing or foreign projectId',
    operation: 'create',
    path: '/testCases/tc_orphan',
    auth: { uid: 'user_a', email_verified: true },
    payload: {
      id: 'tc_orphan',
      projectId: 'proj_owned_by_user_b',
      ownerId: 'user_a',
      name: 'Orphan test',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08',
    title: 'ID poisoning with invalid path characters',
    operation: 'create',
    path: '/projects/bad$id..hack',
    auth: { uid: 'user_a', email_verified: true },
    payload: {
      id: 'bad$id..hack',
      ownerId: 'user_a',
      name: 'Poison ID',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09',
    title: 'Oversized string payload (resource exhaustion)',
    operation: 'create',
    path: '/projects/proj_huge',
    auth: { uid: 'user_a', email_verified: true },
    payload: {
      id: 'proj_huge',
      ownerId: 'user_a',
      name: 'A'.repeat(2000),
      description: 'Oversized',
      domain: 'customer_support',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-10',
    title: 'Array flood & non-string tag type poisoning on testCases',
    operation: 'create',
    path: '/testCases/tc_bad_tags',
    auth: { uid: 'user_a', email_verified: true },
    payload: {
      id: 'tc_bad_tags',
      projectId: 'proj_1',
      ownerId: 'user_a',
      tags: [123, 456],
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    title: 'Client-forged createdAt timestamp tampering',
    operation: 'create',
    path: '/projects/proj_time',
    auth: { uid: 'user_a', email_verified: true },
    payload: {
      id: 'proj_time',
      ownerId: 'user_a',
      name: 'Time Spoof',
      description: 'Forged time',
      domain: 'booking',
      createdAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-12',
    title: 'Terminal state tampering on completed EvalRun',
    operation: 'update',
    path: '/evalRuns/run_completed_1',
    auth: { uid: 'user_a', email_verified: true },
    payload: {
      overallScore: 100,
      passedCount: 99,
      status: 'completed',
    },
    expected: 'PERMISSION_DENIED',
  },
];
