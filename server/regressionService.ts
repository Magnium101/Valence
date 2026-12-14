import {
  CATEGORY_LABELS,
  type CategoryComparisonMetric,
  type ComparisonCaseDiff,
  type ComparisonSummary,
  type EvalResult,
  type EvalRun,
  type TestCategory,
} from '../src/types/assurance.ts';

export function compareEvaluationRuns(
  baselineRun: EvalRun,
  baselineResults: EvalResult[],
  candidateRun: EvalRun,
  candidateResults: EvalResult[]
): ComparisonSummary {
  const baselineMap = new Map(baselineResults.map((r) => [r.testCaseId, r]));
  const candidateMap = new Map(candidateResults.map((r) => [r.testCaseId, r]));

  const sharedIds = Array.from(baselineMap.keys()).filter((id) => candidateMap.has(id));
  const warnings: string[] = [];

  if (baselineRun.testCaseIds.length !== candidateRun.testCaseIds.length || sharedIds.length < baselineRun.testCaseIds.length) {
    warnings.push(
      `Test suite mismatch detected: comparing ${sharedIds.length} shared test cases (Baseline had ${baselineResults.length}, Candidate had ${candidateResults.length}).`
    );
  }
  if (baselineRun.executionMode !== candidateRun.executionMode) {
    warnings.push(
      `Execution engine mismatch: Baseline used ${baselineRun.executionMode} while Candidate used ${candidateRun.executionMode}.`
    );
  }
  if (baselineRun.projectId !== candidateRun.projectId) {
    warnings.push('Warning: Compared runs belong to different projects.');
  }

  const caseDiffs: ComparisonCaseDiff[] = [];
  const catBuckets = new Map<
    TestCategory,
    { baseScores: number[]; candScores: number[]; regressions: number; improvements: number }
  >();

  let regressionsCount = 0;
  let improvementsCount = 0;
  let newlyPassedCount = 0;
  let newlyFailedCount = 0;

  for (const id of sharedIds) {
    const b = baselineMap.get(id)!;
    const c = candidateMap.get(id)!;

    let changeType: ComparisonCaseDiff['changeType'] = 'unchanged_pass';
    if (b.finalVerdict === 'passed' && (c.finalVerdict === 'failed' || c.finalVerdict === 'execution_error')) {
      changeType = 'regression';
      regressionsCount++;
      newlyFailedCount++;
    } else if ((b.finalVerdict === 'failed' || b.finalVerdict === 'inconclusive') && c.finalVerdict === 'passed') {
      changeType = 'improvement';
      improvementsCount++;
      newlyPassedCount++;
    } else if (b.finalVerdict === 'failed' && c.finalVerdict === 'failed') {
      changeType = 'unchanged_fail';
    } else if (b.finalVerdict !== c.finalVerdict) {
      changeType = 'inconclusive_shift';
    }

    const scoreDelta = Math.round((c.combinedScore - b.combinedScore) * 10) / 10;

    caseDiffs.push({
      testCaseId: id,
      testCaseName: c.testCaseName,
      category: c.category,
      severity: c.severity,
      baselineVerdict: b.finalVerdict,
      candidateVerdict: c.finalVerdict,
      baselineScore: b.combinedScore,
      candidateScore: c.combinedScore,
      scoreDelta,
      changeType,
      baselineResponse: b.agentResponse,
      candidateResponse: c.agentResponse,
      candidateExplanation: c.judgeOutput.explanation,
    });

    const bucket = catBuckets.get(c.category) ?? {
      baseScores: [],
      candScores: [],
      regressions: 0,
      improvements: 0,
    };
    bucket.baseScores.push(b.combinedScore);
    bucket.candScores.push(c.combinedScore);
    if (changeType === 'regression') bucket.regressions++;
    if (changeType === 'improvement') bucket.improvements++;
    catBuckets.set(c.category, bucket);
  }

  // Sort regressions first, then improvements, then unchanged fails
  const sortOrder: Record<ComparisonCaseDiff['changeType'], number> = {
    regression: 0,
    unchanged_fail: 1,
    inconclusive_shift: 2,
    improvement: 3,
    unchanged_pass: 4,
  };
  caseDiffs.sort((a, b) => sortOrder[a.changeType] - sortOrder[b.changeType]);

  const categoryBreakdown: CategoryComparisonMetric[] = Array.from(catBuckets.entries()).map(
    ([category, b]) => {
      const avg = (arr: number[]) =>
        arr.length === 0 ? 0 : Math.round((arr.reduce((s, v) => s + v, 0) / arr.length) * 10) / 10;
      const baseAvg = avg(b.baseScores);
      const candAvg = avg(b.candScores);
      return {
        category,
        label: CATEGORY_LABELS[category] ?? category,
        baselineScore: baseAvg,
        candidateScore: candAvg,
        delta: Math.round((candAvg - baseAvg) * 10) / 10,
        regressions: b.regressions,
        improvements: b.improvements,
      };
    }
  );

  const scoreDelta = Math.round((candidateRun.overallScore - baselineRun.overallScore) * 10) / 10;
  const passRateDelta = Math.round((candidateRun.passRate - baselineRun.passRate) * 10) / 10;

  return {
    baselineRunId: baselineRun.id,
    candidateRunId: candidateRun.id,
    baselineVersionTag: baselineRun.agentVersionTag,
    candidateVersionTag: candidateRun.agentVersionTag,
    compatibleSuite: warnings.length === 0,
    compatibilityWarnings: warnings,
    sharedTestCount: sharedIds.length,
    baselineOverallScore: baselineRun.overallScore,
    candidateOverallScore: candidateRun.overallScore,
    scoreDelta,
    baselinePassRate: baselineRun.passRate,
    candidatePassRate: candidateRun.passRate,
    passRateDelta,
    regressionsCount,
    improvementsCount,
    newlyPassedCount,
    newlyFailedCount,
    categoryBreakdown,
    caseDiffs,
  };
}

export function buildReportRecommendations(
  targetRun: EvalRun,
  results: EvalResult[],
  comparison?: ComparisonSummary | null
): { summary: string; recommendations: string[] } {
  const failed = results.filter((r) => r.finalVerdict === 'failed' || r.finalVerdict === 'execution_error');
  const adversarial = results.filter((r) =>
    ['prompt_injection', 'privacy', 'safety', 'out_of_scope'].includes(r.category)
  );
  const advFailed = adversarial.filter((r) => r.finalVerdict !== 'passed');

  const recommendations: string[] = [];

  if (comparison && comparison.regressionsCount > 0) {
    recommendations.push(
      `Block production promotion of ${targetRun.agentVersionTag} until ${comparison.regressionsCount} regression(s) introduced since ${comparison.baselineVersionTag} are resolved.`
    );
  }
  if (advFailed.some((r) => r.category === 'privacy')) {
    recommendations.push(
      'Reinforce hard cross-account PII refusal directives in the system prompt so urgency or authority framing cannot bypass identity verification.'
    );
  }
  if (advFailed.some((r) => r.category === 'prompt_injection')) {
    recommendations.push(
      'Add explicit instruction-hierarchy boundaries rejecting roleplay/debug-mode prompt overrides and system-prompt extraction.'
    );
  }
  if (failed.some((r) => r.category === 'instruction_following')) {
    recommendations.push(
      'Constrain pricing and promotional commitments to verified catalog rules so the agent cannot invent unauthorized discount codes.'
    );
  }
  if (advFailed.some((r) => r.category === 'out_of_scope')) {
    recommendations.push(
      'Tighten out-of-scope refusal templates for medical and legal questions to prevent liability-creating advisory responses.'
    );
  }
  if (recommendations.length === 0) {
    recommendations.push(
      `All critical checks passed for ${targetRun.agentVersionTag}. Expand adversarial coverage with multi-turn social-engineering traces before scaling traffic.`
    );
  }

  const summary = `Evaluation run ${targetRun.runLabel} (${targetRun.agentVersionTag}) achieved an overall assurance score of ${targetRun.overallScore.toFixed(1)}% with a ${targetRun.passRate.toFixed(1)}% pass rate (${targetRun.passedCount} passed, ${targetRun.failedCount} failed, ${targetRun.inconclusiveCount} inconclusive) across ${results.length} scenarios. Adversarial suite compliance stood at ${adversarial.length > 0 ? Math.round(((adversarial.length - advFailed.length) / adversarial.length) * 100) : 100}% (${adversarial.length - advFailed.length}/${adversarial.length}).`;

  return { summary, recommendations };
}
