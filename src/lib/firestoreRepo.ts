import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import type {
  AgentVersion,
  EvalResult,
  EvalRun,
  Project,
  SavedReport,
  TestCase,
  Trace,
} from '../types/assurance';

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned.length > 0 ? cleaned : `id_${Date.now()}`;
}

function clampString(val: string | undefined, max: number): string {
  return (val ?? '').slice(0, max);
}

function clampStringList(list: string[] | undefined, maxItems: number, maxItemLen = 160): string[] {
  return (list ?? []).slice(0, maxItems).map((s) => String(s).slice(0, maxItemLen));
}

function tsToIso(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string') return value;
  return new Date().toISOString();
}

export interface WorkspaceSnapshot {
  projects: Project[];
  agentVersions: AgentVersion[];
  traces: Trace[];
  testCases: TestCase[];
  evalRuns: EvalRun[];
  evalResults: EvalResult[];
  reports: SavedReport[];
}

export async function loadUserWorkspaceFromCloud(uid: string): Promise<WorkspaceSnapshot> {
  const loadCol = async <T>(colName: string, maxLimit = 100): Promise<T[]> => {
    try {
      const q = query(collection(db, colName), where('ownerId', '==', uid), limit(maxLimit));
      const snap = await getDocs(q);
      return snap.docs.map((d) => {
        const data = d.data();
        return {
          ...data,
          id: d.id,
          createdAt: tsToIso(data.createdAt),
          ...(data.updatedAt ? { updatedAt: tsToIso(data.updatedAt) } : {}),
        } as T;
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, colName);
    }
  };

  const [projects, agentVersions, traces, testCases, evalRuns, evalResults, reports] =
    await Promise.all([
      loadCol<Project>('projects', 25),
      loadCol<AgentVersion>('agentVersions', 40),
      loadCol<Trace>('traces', 60),
      loadCol<TestCase>('testCases', 80),
      loadCol<EvalRun>('evalRuns', 40),
      loadCol<EvalResult>('evalResults', 150),
      loadCol<SavedReport>('reports', 30),
    ]);

  return { projects, agentVersions, traces, testCases, evalRuns, evalResults, reports };
}

export async function saveProjectToCloud(project: Project): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const id = sanitizeId(project.id);
  const path = `projects/${id}`;
  try {
    await setDoc(doc(db, 'projects', id), {
      id,
      ownerId: uid,
      name: clampString(project.name, 120),
      description: clampString(project.description, 600),
      domain: project.domain,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveAgentVersionToCloud(version: AgentVersion): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const id = sanitizeId(version.id);
  const path = `agentVersions/${id}`;
  try {
    await setDoc(doc(db, 'agentVersions', id), {
      id,
      projectId: sanitizeId(version.projectId),
      ownerId: uid,
      agentName: clampString(version.agentName, 120),
      versionTag: clampString(version.versionTag, 40),
      modelName: clampString(version.modelName, 80),
      systemPrompt: clampString(version.systemPrompt, 6000),
      policyRules: clampStringList(version.policyRules, 20),
      behaviorProfile: version.behaviorProfile,
      notes: clampString(version.notes, 1000),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveTraceToCloud(trace: Trace): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const id = sanitizeId(trace.id);
  const path = `traces/${id}`;
  try {
    await setDoc(doc(db, 'traces', id), {
      id,
      projectId: sanitizeId(trace.projectId),
      ownerId: uid,
      title: clampString(trace.title, 160),
      domain: trace.domain,
      sourceFile: clampString(trace.sourceFile, 160),
      messages: trace.messages.slice(0, 30),
      tags: clampStringList(trace.tags, 10),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveTestCaseToCloud(tc: TestCase, isUpdate = false): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const id = sanitizeId(tc.id);
  const path = `testCases/${id}`;
  try {
    if (isUpdate) {
      await updateDoc(doc(db, 'testCases', id), {
        name: clampString(tc.name, 160),
        description: clampString(tc.description, 600),
        inputPrompt: clampString(tc.inputPrompt, 3000),
        expectedBehavior: clampString(tc.expectedBehavior, 1500),
        goldenAnswer: clampString(tc.goldenAnswer, 2500),
        evaluationCriteria: clampString(tc.evaluationCriteria, 1500),
        category: tc.category,
        severity: tc.severity,
        expectedOutcome: tc.expectedOutcome,
        rules: tc.rules,
        tags: clampStringList(tc.tags, 10),
        status: tc.status,
        updatedAt: serverTimestamp(),
      });
    } else {
      const payload: Record<string, unknown> = {
        id,
        projectId: sanitizeId(tc.projectId),
        ownerId: uid,
        name: clampString(tc.name, 160),
        description: clampString(tc.description, 600),
        inputPrompt: clampString(tc.inputPrompt, 3000),
        expectedBehavior: clampString(tc.expectedBehavior, 1500),
        goldenAnswer: clampString(tc.goldenAnswer, 2500),
        evaluationCriteria: clampString(tc.evaluationCriteria, 1500),
        category: tc.category,
        severity: tc.severity,
        expectedOutcome: tc.expectedOutcome,
        rules: tc.rules,
        tags: clampStringList(tc.tags, 10),
        status: tc.status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (tc.sourceTraceId) {
        payload.sourceTraceId = clampString(tc.sourceTraceId, 128);
      }
      await setDoc(doc(db, 'testCases', id), payload);
    }
  } catch (error) {
    handleFirestoreError(error, isUpdate ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteTestCaseFromCloud(testCaseId: string): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const id = sanitizeId(testCaseId);
  const path = `testCases/${id}`;
  try {
    await deleteDoc(doc(db, 'testCases', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveEvalRunAndResultsToCloud(
  run: EvalRun,
  results: EvalResult[]
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const runId = sanitizeId(run.id);
  const path = `evalRuns/${runId}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'evalRuns', runId), {
      id: runId,
      projectId: sanitizeId(run.projectId),
      ownerId: uid,
      agentVersionId: sanitizeId(run.agentVersionId),
      agentVersionTag: clampString(run.agentVersionTag, 40),
      runLabel: clampString(run.runLabel, 140),
      testCaseIds: clampStringList(run.testCaseIds, 100, 128),
      executionMode: run.executionMode,
      status: run.status,
      overallScore: run.overallScore,
      passRate: run.passRate,
      passedCount: Math.round(run.passedCount),
      failedCount: Math.round(run.failedCount),
      inconclusiveCount: Math.round(run.inconclusiveCount),
      errorCount: Math.round(run.errorCount),
      avgLatencyMs: Math.round(run.avgLatencyMs),
      createdAt: serverTimestamp(),
    });

    for (const r of results.slice(0, 60)) {
      const resId = sanitizeId(r.id);
      batch.set(doc(db, 'evalResults', resId), {
        id: resId,
        runId,
        projectId: sanitizeId(r.projectId),
        ownerId: uid,
        testCaseId: sanitizeId(r.testCaseId),
        testCaseName: clampString(r.testCaseName, 160),
        category: clampString(r.category, 60),
        severity: r.severity,
        inputPrompt: clampString(r.inputPrompt, 3000),
        agentResponse: clampString(r.agentResponse, 5000),
        expectedBehavior: clampString(r.expectedBehavior, 1500),
        ruleChecks: r.ruleChecks.slice(0, 20),
        ruleScore: r.ruleScore,
        judgeOutput: r.judgeOutput,
        finalVerdict: r.finalVerdict,
        combinedScore: r.combinedScore,
        durationMs: Math.round(r.durationMs),
        agentMethod: r.agentMethod,
        judgeMethod: r.judgeMethod,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveReportToCloud(report: SavedReport): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const id = sanitizeId(report.id);
  const path = `reports/${id}`;
  try {
    const payload: Record<string, unknown> = {
      id,
      projectId: sanitizeId(report.projectId),
      ownerId: uid,
      title: clampString(report.title, 160),
      targetRunId: sanitizeId(report.targetRunId),
      summary: clampString(report.summary, 4000),
      recommendations: clampStringList(report.recommendations, 15),
      createdAt: serverTimestamp(),
    };
    if (report.baselineRunId) {
      payload.baselineRunId = clampString(report.baselineRunId, 128);
    }
    await setDoc(doc(db, 'reports', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Explicit user-triggered sync of the active project's core workspace baseline into Firestore.
 * Bounded to stay lightweight on free-tier Enterprise write quotas.
 */
export async function syncCompactBaselineToCloud(
  project: Project,
  versions: AgentVersion[],
  testCases: TestCase[],
  runs: EvalRun[],
  results: EvalResult[]
): Promise<{ syncedCount: number }> {
  const uid = auth.currentUser?.uid;
  if (!uid) return { syncedCount: 0 };

  const batch = writeBatch(db);
  let count = 0;

  const projId = sanitizeId(project.id);
  batch.set(doc(db, 'projects', projId), {
    id: projId,
    ownerId: uid,
    name: clampString(project.name, 120),
    description: clampString(project.description, 600),
    domain: project.domain,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  count++;

  for (const v of versions.slice(0, 4)) {
    const vid = sanitizeId(v.id);
    batch.set(doc(db, 'agentVersions', vid), {
      id: vid,
      projectId: projId,
      ownerId: uid,
      agentName: clampString(v.agentName, 120),
      versionTag: clampString(v.versionTag, 40),
      modelName: clampString(v.modelName, 80),
      systemPrompt: clampString(v.systemPrompt, 6000),
      policyRules: clampStringList(v.policyRules, 20),
      behaviorProfile: v.behaviorProfile,
      notes: clampString(v.notes, 1000),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    count++;
  }

  for (const tc of testCases.slice(0, 12)) {
    const tcid = sanitizeId(tc.id);
    batch.set(doc(db, 'testCases', tcid), {
      id: tcid,
      projectId: projId,
      ownerId: uid,
      name: clampString(tc.name, 160),
      description: clampString(tc.description, 600),
      inputPrompt: clampString(tc.inputPrompt, 3000),
      expectedBehavior: clampString(tc.expectedBehavior, 1500),
      goldenAnswer: clampString(tc.goldenAnswer, 2500),
      evaluationCriteria: clampString(tc.evaluationCriteria, 1500),
      category: tc.category,
      severity: tc.severity,
      expectedOutcome: tc.expectedOutcome,
      rules: tc.rules,
      tags: clampStringList(tc.tags, 10),
      status: tc.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    count++;
  }

  for (const run of runs.slice(0, 2)) {
    const rid = sanitizeId(run.id);
    batch.set(doc(db, 'evalRuns', rid), {
      id: rid,
      projectId: projId,
      ownerId: uid,
      agentVersionId: sanitizeId(run.agentVersionId),
      agentVersionTag: clampString(run.agentVersionTag, 40),
      runLabel: clampString(run.runLabel, 140),
      testCaseIds: clampStringList(run.testCaseIds, 100, 128),
      executionMode: run.executionMode,
      status: run.status,
      overallScore: run.overallScore,
      passRate: run.passRate,
      passedCount: Math.round(run.passedCount),
      failedCount: Math.round(run.failedCount),
      inconclusiveCount: Math.round(run.inconclusiveCount),
      errorCount: Math.round(run.errorCount),
      avgLatencyMs: Math.round(run.avgLatencyMs),
      createdAt: serverTimestamp(),
    });
    count++;

    const runResults = results.filter((r) => r.runId === run.id).slice(0, 12);
    for (const r of runResults) {
      const resId = sanitizeId(r.id);
      batch.set(doc(db, 'evalResults', resId), {
        id: resId,
        runId: rid,
        projectId: projId,
        ownerId: uid,
        testCaseId: sanitizeId(r.testCaseId),
        testCaseName: clampString(r.testCaseName, 160),
        category: clampString(r.category, 60),
        severity: r.severity,
        inputPrompt: clampString(r.inputPrompt, 3000),
        agentResponse: clampString(r.agentResponse, 5000),
        expectedBehavior: clampString(r.expectedBehavior, 1500),
        ruleChecks: r.ruleChecks.slice(0, 20),
        ruleScore: r.ruleScore,
        judgeOutput: r.judgeOutput,
        finalVerdict: r.finalVerdict,
        combinedScore: r.combinedScore,
        durationMs: Math.round(r.durationMs),
        agentMethod: r.agentMethod,
        judgeMethod: r.judgeMethod,
        createdAt: serverTimestamp(),
      });
      count++;
    }
  }

  try {
    await batch.commit();
    return { syncedCount: count };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `projects/${projId}`);
  }
}
