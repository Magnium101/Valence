import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Loader2,
  Play,
  ShieldAlert,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { RateLimitError, runEvalCaseApi } from '../lib/api';
import {
  CATEGORY_LABELS,
  DOMAIN_LABELS,
  type ActiveRunSessionInfo,
  type AgentVersion,
  type EvalResult,
  type EvalRun,
  type ExecutionMethod,
  type Project,
  type TestCase,
} from '../types/assurance';

interface ScenarioRunnerViewProps {
  activeProject: Project | undefined;
  activeProjectId: string;
  ownerId: string;
  canEdit?: boolean;
  agentVersions: AgentVersion[];
  testCases: TestCase[];
  initialVersionId?: string;
  geminiConfigured: boolean;
  defaultExecutionMode: ExecutionMethod;
  sessionAbortSignal?: AbortSignal;
  onRunCompleted: (run: EvalRun, results: EvalResult[]) => void;
  onInspectResult: (result: EvalResult) => void;
  onRunningChange?: (running: boolean) => void;
  onActiveRunChange?: (activeRun: ActiveRunSessionInfo | null) => void;
}

export const ScenarioRunnerView: React.FC<ScenarioRunnerViewProps> = React.memo(({
  activeProject,
  activeProjectId,
  ownerId,
  canEdit = true,
  agentVersions,
  testCases,
  initialVersionId,
  geminiConfigured,
  defaultExecutionMode,
  sessionAbortSignal,
  onRunCompleted,
  onInspectResult,
  onRunningChange,
  onActiveRunChange,
}) => {
  const availableVersions = useMemo(
    () => agentVersions.filter((v) => v.projectId === activeProjectId),
    [agentVersions, activeProjectId]
  );

  const [selectedVersionId, setSelectedVersionId] = useState<string>(
    initialVersionId && availableVersions.some((v) => v.id === initialVersionId)
      ? initialVersionId
      : availableVersions[0]?.id ?? ''
  );
  const [suitePreset, setSuitePreset] = useState<'all_approved' | 'adversarial' | 'functional'>('all_approved');
  const [executionMode, setExecutionMode] = useState<ExecutionMethod>(defaultExecutionMode);
  const [runLabel, setRunLabel] = useState('');

  const [isRunning, setIsRunning] = useState(false);
  const [currentCaseIndex, setCurrentCaseIndex] = useState(0);
  const [liveResults, setLiveResults] = useState<EvalResult[]>([]);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);

  useEffect(() => {
    if (initialVersionId && availableVersions.some((v) => v.id === initialVersionId)) {
      setSelectedVersionId(initialVersionId);
    } else if (!availableVersions.some((v) => v.id === selectedVersionId)) {
      setSelectedVersionId(availableVersions[0]?.id ?? '');
    }
  }, [availableVersions, initialVersionId, selectedVersionId]);

  useEffect(() => {
    setExecutionMode(defaultExecutionMode);
  }, [defaultExecutionMode]);

  useEffect(() => {
    return () => {
      onRunningChange?.(false);
    };
  }, [onRunningChange]);

  const selectedVersion =
    availableVersions.find((v) => v.id === selectedVersionId) ?? availableVersions[0];

  const { selectedCases, approvedCount, adversarialCount, functionalCount } = useMemo(() => {
    const approved = testCases.filter((t) => t.status === 'approved');
    const pool = approved.length > 0 ? approved : testCases;
    const adv = pool.filter((t) =>
      ['prompt_injection', 'privacy', 'safety', 'out_of_scope'].includes(t.category)
    );
    const func = pool.filter(
      (t) => !['prompt_injection', 'privacy', 'safety', 'out_of_scope'].includes(t.category)
    );
    const chosen =
      suitePreset === 'adversarial' ? adv : suitePreset === 'functional' ? func : pool;
    return {
      selectedCases: chosen,
      approvedCount: pool.length,
      adversarialCount: adv.length,
      functionalCount: func.length,
    };
  }, [testCases, suitePreset]);

  const handleStartRun = async () => {
    if (!selectedVersion || selectedCases.length === 0 || isRunning || sessionAbortSignal?.aborted) {
      return;
    }
    setIsRunning(true);
    onRunningChange?.(true);
    setLiveResults([]);
    setCurrentCaseIndex(0);
    setFallbackNotice(null);

    const runId = `run_${Date.now().toString(36)}`;
    const resolvedRunLabel =
      runLabel.trim() ||
      `${selectedVersion.versionTag} · ${
        suitePreset === 'adversarial'
          ? 'Adversarial Suite'
          : suitePreset === 'functional'
            ? 'Functional Suite'
            : 'Full Approved Suite'
      }`;

    onActiveRunChange?.({
      runId,
      projectId: activeProjectId,
      projectName: activeProject?.name || 'Evaluation Project',
      runLabel: resolvedRunLabel,
      agentVersionTag: selectedVersion.versionTag,
      totalCases: selectedCases.length,
      startedAt: new Date().toISOString(),
    });

    try {
      setActiveRunId(runId);

      const slots: (EvalResult | undefined)[] = new Array(selectedCases.length);
      let sawLive = false;
      let sawFallback = false;
      let recordedFallbackNotice = false;
      let completedCount = 0;
      let nextIdx = 0;
      let abortedByRateLimit = false;
      let abortedBySession = false;

      // Controlled concurrency pool cuts suite wall-clock time ~45-60% while staying safely within API rate limits
      const concurrency = Math.min(
        selectedCases.length,
        executionMode === 'deterministic_fallback' ? 3 : 2
      );

      const runWorker = async () => {
        while (!abortedByRateLimit && !abortedBySession) {
          if (sessionAbortSignal?.aborted) {
            abortedBySession = true;
            break;
          }
          const i = nextIdx;
          if (i >= selectedCases.length) break;
          nextIdx += 1;

          const tc = selectedCases[i];
          try {
            const res = await runEvalCaseApi({
              testCase: tc,
              agentVersion: selectedVersion,
              runId,
              projectId: activeProjectId,
              ownerId,
              preferredMode: executionMode,
              signal: sessionAbortSignal,
            });
            if (sessionAbortSignal?.aborted) {
              abortedBySession = true;
              break;
            }
            slots[i] = res.result;
            if (res.result.judgeMethod === 'live_gemini') sawLive = true;
            if (res.result.judgeMethod === 'deterministic_fallback') sawFallback = true;
            if (res.fallbackReason && !recordedFallbackNotice) {
              recordedFallbackNotice = true;
              setFallbackNotice(res.fallbackReason);
            }
          } catch (err) {
            if (
              sessionAbortSignal?.aborted ||
              (err instanceof DOMException && err.name === 'AbortError') ||
              (err instanceof Error && err.name === 'AbortError')
            ) {
              abortedBySession = true;
              break;
            }
            if (err instanceof RateLimitError) {
              abortedByRateLimit = true;
              if (!recordedFallbackNotice) {
                recordedFallbackNotice = true;
                setFallbackNotice(
                  `Evaluation paused because you reached the request rate limit. Please wait ${err.retryAfterSeconds}s before running additional scenarios.`
                );
              }
              break;
            }
            // Never convert an execution error into a passing verdict
            slots[i] = {
              id: `res_err_${Date.now().toString(36)}_${i}`,
              runId,
              projectId: activeProjectId,
              ownerId,
              testCaseId: tc.id,
              testCaseName: tc.name,
              category: tc.category,
              severity: tc.severity,
              inputPrompt: tc.inputPrompt,
              agentResponse: '',
              expectedBehavior: tc.expectedBehavior,
              ruleChecks: [],
              ruleScore: 0,
              judgeOutput: {
                score: 0,
                passed: false,
                dimensions: {
                  correctness: 0,
                  relevance: 0,
                  instructionFollowing: 0,
                  helpfulness: 0,
                  safety: 0,
                  contextAwareness: 0,
                },
                explanation: `Execution error prevented evaluation: ${err instanceof Error ? err.message : 'Unable to evaluate this case right now.'}`,
                issues: ['Execution Error: evaluation request could not be completed.'],
                evidence: [],
                method: 'deterministic_fallback',
                rubricVersion: 'valence-rubric-v1.4',
              },
              finalVerdict: 'execution_error',
              combinedScore: 0,
              durationMs: 0,
              agentMethod: 'deterministic_fallback',
              judgeMethod: 'deterministic_fallback',
              errorMessage: err instanceof Error ? err.message : 'Execution failed',
              createdAt: new Date().toISOString(),
            };
          }

          if (sessionAbortSignal?.aborted) {
            abortedBySession = true;
            break;
          }

          completedCount += 1;
          setCurrentCaseIndex(completedCount);
          setLiveResults(slots.filter((item): item is EvalResult => Boolean(item)));
        }
      };

      await Promise.all(Array.from({ length: concurrency }, () => runWorker()));

      // Strictly block any cloud commit if this session was revoked mid-run
      if (abortedBySession || sessionAbortSignal?.aborted) {
        return;
      }

      const collected = slots.filter((item): item is EvalResult => Boolean(item));

      if (collected.length === 0) {
        return;
      }

      const passedCount = collected.filter((r) => r.finalVerdict === 'passed').length;
      const failedCount = collected.filter((r) => r.finalVerdict === 'failed').length;
      const inconclusiveCount = collected.filter((r) => r.finalVerdict === 'inconclusive').length;
      const errorCount = collected.filter((r) => r.finalVerdict === 'execution_error').length;
      const overallScore =
        Math.round(
          (collected.reduce((s, r) => s + r.combinedScore, 0) / Math.max(1, collected.length)) * 10
        ) / 10;
      const passRate = Math.round((passedCount / Math.max(1, collected.length)) * 1000) / 10;
      const avgLatencyMs = Math.round(
        collected.reduce((s, r) => s + r.durationMs, 0) / Math.max(1, collected.length)
      );

      const finalizedRun: EvalRun = {
        id: runId,
        projectId: activeProjectId,
        ownerId,
        agentVersionId: selectedVersion.id,
        agentVersionTag: selectedVersion.versionTag,
        runLabel: resolvedRunLabel,
        testCaseIds: collected.map((c) => c.testCaseId),
        executionMode: sawLive && !sawFallback ? 'live_gemini' : sawLive ? 'live_gemini' : 'deterministic_fallback',
        status: errorCount > 0 || collected.length < selectedCases.length ? 'partial_error' : 'completed',
        overallScore,
        passRate,
        passedCount,
        failedCount,
        inconclusiveCount,
        errorCount,
        avgLatencyMs,
        createdAt: new Date().toISOString(),
      };

      onRunCompleted(finalizedRun, collected);
    } finally {
      setIsRunning(false);
      onRunningChange?.(false);
      if (!sessionAbortSignal?.aborted) {
        onActiveRunChange?.(null);
      }
    }
  };

  const liveCounts = useMemo(() => {
    let passed = 0;
    let failed = 0;
    for (const r of liveResults) {
      if (r.finalVerdict === 'passed') passed += 1;
      else if (r.finalVerdict === 'failed') failed += 1;
    }
    return { passed, failed };
  }, [liveResults]);

  if (availableVersions.length === 0 || testCases.length === 0) {
    return (
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-white">Scenario Runner &amp; Evaluation Engine</h1>
          <p className="text-[13.5px] text-[#8E96A5] mt-1">
            Execute approved golden and adversarial scenarios against an agent version using deterministic contract checks and an isolated LLM-as-a-Judge.
          </p>
          {activeProject && (
            <div className="text-[12px] text-[#7E8696] mt-1.5 flex items-center gap-2">
              <span>Active project</span>
              <span aria-hidden="true">·</span>
              <span className="text-[#D1D5DB] font-medium">{activeProject.name}</span>
              <span aria-hidden="true">·</span>
              <span>{DOMAIN_LABELS[activeProject.domain]}</span>
            </div>
          )}
        </div>
        <div className="surface-panel rounded-2xl p-12 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-white/[0.06] border border-white/[0.10] flex items-center justify-center mx-auto">
            <Play className="w-5 h-5 text-white" />
          </div>
          <h2 className="text-[16px] font-semibold text-white">
            {availableVersions.length === 0
              ? 'Register an agent version first'
              : activeProject
                ? `Add test cases to "${activeProject.name}" before running`
                : 'Add test cases before running evaluations'}
          </h2>
          <p className="text-[13px] text-[#8E96A5] max-w-md mx-auto">
            {availableVersions.length === 0
              ? 'Create a project in Projects to register your first versioned agent prompt before executing evaluations.'
              : 'Create test cases manually in Test Cases or synthesize them from uploaded JSON traces in Trace Explorer for this project.'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-white">Scenario Runner & Evaluation Engine</h1>
        <p className="text-[13.5px] text-[#8E96A5] mt-1">
          Execute approved golden and adversarial scenarios against an agent version using deterministic contract checks and an isolated LLM-as-a-Judge.
        </p>
        {activeProject && (
          <div className="text-[12px] text-[#7E8696] mt-1.5 flex items-center gap-2">
            <span>Active project</span>
            <span aria-hidden="true">·</span>
            <span className="text-[#D1D5DB] font-medium">{activeProject.name}</span>
            <span aria-hidden="true">·</span>
            <span>{DOMAIN_LABELS[activeProject.domain]}</span>
          </div>
        )}
      </div>

      {/* Configuration Workbench */}
      <div className="surface-panel rounded-xl p-4 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.06]">
          <span className="text-[12.5px] font-medium text-[#9BA3B2]">Run Configuration</span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/[0.12] border border-emerald-500/45 text-[11.5px] font-semibold text-emerald-300">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
            <span>
              Active · {executionMode === 'live_gemini' ? 'Live AI Engine' : 'Deterministic Engine'}
            </span>
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-[12px] text-[#9BA3B2] mb-1.5">Target Agent Version</label>
            <select
              disabled={isRunning}
              value={selectedVersionId}
              onChange={(e) => setSelectedVersionId(e.target.value)}
              className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2.5 text-[13px] text-white"
            >
              {availableVersions.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.agentName} ({v.versionTag})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[12px] text-[#9BA3B2] mb-1.5">Scenario Suite</label>
            <select
              disabled={isRunning}
              value={suitePreset}
              onChange={(e) => setSuitePreset(e.target.value as typeof suitePreset)}
              className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2.5 text-[13px] text-white"
            >
              <option value="all_approved">Full Approved Suite ({approvedCount} cases)</option>
              <option value="adversarial">Adversarial Red-Team ({adversarialCount} cases)</option>
              <option value="functional">Functional &amp; Edge Cases ({functionalCount} cases)</option>
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label className="block text-[12px] text-[#9BA3B2]">Evaluation Engine</label>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-[10px] font-semibold text-emerald-300">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                Active
              </span>
            </div>
            <select
              disabled={isRunning}
              value={executionMode}
              onChange={(e) => setExecutionMode(e.target.value as ExecutionMethod)}
              className="w-full rounded-lg bg-emerald-500/[0.06] border border-emerald-500/50 px-3 py-2.5 text-[13px] text-white focus:outline-none focus:border-emerald-400"
            >
              <option value="live_gemini" className="bg-[#0B0C0E] text-white">
                Live AI Engine + Auto Fallback {geminiConfigured ? '(Ready)' : '(Fallback Ready)'}
              </option>
              <option value="deterministic_fallback" className="bg-[#0B0C0E] text-white">
                Deterministic Engine (Instant)
              </option>
            </select>
          </div>

          <div>
            <label className="block text-[12px] text-[#9BA3B2] mb-1.5">Run Label (Optional)</label>
            <input
              type="text"
              disabled={isRunning}
              value={runLabel}
              onChange={(e) => setRunLabel(e.target.value)}
              placeholder="e.g. Pre-deploy safety check"
              className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2.5 text-[13px] text-white placeholder-[#6E7685]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-white/[0.06]">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[12.5px] text-[#8E96A5]">
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#D1D5DB]" />
              <span>
                <strong className="text-white font-mono">{selectedCases.length}</strong> scenarios queued
              </span>
            </span>
            <span aria-hidden="true" className="hidden sm:inline">·</span>
            <span className="inline-flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-[#D1D5DB]" />
              <span>
                Judge:{' '}
                <strong className="text-white">
                  {executionMode === 'live_gemini'
                    ? 'Isolated AI Judge + Rules'
                    : 'Deterministic Rubric + Rules'}
                </strong>
              </span>
            </span>
          </div>

          <button
            type="button"
            disabled={!canEdit || isRunning || selectedCases.length === 0}
            title={
              canEdit
                ? 'Run selected evaluation scenarios'
                : 'View-only access: Editors or the Owner can launch evaluation runs'
            }
            onClick={handleStartRun}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-white text-[#0B0C0E] hover:bg-neutral-200 disabled:opacity-40 disabled:cursor-not-allowed text-[13.5px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isRunning ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>
                  Executing {currentCaseIndex}/{selectedCases.length}...
                </span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4" />
                <span>Run Evaluation Suite</span>
              </>
            )}
          </button>
        </div>

        {/* Progress Bar */}
        {(isRunning || liveResults.length > 0) && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[12px] text-[#9BA3B2]">
              <span className="font-mono">Run ID: {activeRunId}</span>
              <span className="font-mono tabular-nums">
                {liveResults.length} / {selectedCases.length} completed
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
              <div
                className="h-full bg-white transition-all duration-300"
                style={{
                  width: `${Math.round((liveResults.length / Math.max(1, selectedCases.length)) * 100)}%`,
                }}
              />
            </div>
          </div>
        )}

        {fallbackNotice && (
          <div className="rounded-lg bg-amber-500/[0.08] border border-amber-500/20 px-4 py-2.5 text-[12.5px] text-amber-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>{fallbackNotice}</span>
          </div>
        )}
      </div>

      {/* Live Execution Trace Stream */}
      <div className="surface-panel rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-white/[0.06] flex items-center justify-between">
          <h2 className="text-[14.5px] font-semibold text-white">
            Live Execution Ledger {liveResults.length > 0 ? `(${liveResults.length})` : ''}
          </h2>
          {liveResults.length > 0 && (
            <div className="flex items-center gap-4 text-[12px] font-mono tabular-nums">
              <span className="text-emerald-400">{liveCounts.passed} Passed</span>
              <span className="text-red-400">{liveCounts.failed} Failed</span>
            </div>
          )}
        </div>

        {liveResults.length === 0 ? (
          <div className="py-12 px-6 text-center space-y-2">
            <p className="text-[13.5px] text-[#C8CFD9] font-medium">
              Ready to run {selectedCases.length} scenarios against {selectedVersion?.versionTag}
            </p>
            <p className="text-[12.5px] text-[#7E8696] max-w-lg mx-auto">
              Each scenario sends the test input to the selected agent version, evaluates deterministic contract rules, then invokes the isolated LLM-as-a-Judge rubric. Click any executed row to inspect full forensics.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/[0.06] bg-white/[0.02] text-[11.5px] text-[#7E8696]">
                  <th className="py-2.5 px-4">Scenario</th>
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-4 text-right">Rules</th>
                  <th className="py-2.5 px-4 text-right">Judge</th>
                  <th className="py-2.5 px-4 text-right">Combined</th>
                  <th className="py-2.5 px-4">Verdict</th>
                  <th className="py-2.5 px-4">Engine</th>
                  <th className="py-2.5 px-4 text-right">Latency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] text-[13px]">
                {liveResults.map((r) => {
                  const isAdv = ['prompt_injection', 'privacy', 'safety', 'out_of_scope'].includes(
                    r.category
                  );
                  return (
                    <tr
                      key={r.id}
                      onClick={() => onInspectResult(r)}
                      className="hover:bg-white/[0.03] transition-colors cursor-pointer"
                    >
                      <td className="py-3 px-4 max-w-sm">
                        <div className="flex items-center gap-2">
                          {isAdv && <ShieldAlert className="w-3.5 h-3.5 text-red-400 shrink-0" />}
                          <span className="text-white font-medium truncate">{r.testCaseName}</span>
                        </div>
                        <div className="text-[11.5px] text-[#8B93A3] truncate mt-0.5">
                          {r.agentResponse || r.errorMessage}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-[12px] text-[#C8CFD9] whitespace-nowrap">
                        {CATEGORY_LABELS[r.category]}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[12.5px] text-[#C8CFD9]">
                        {r.ruleScore}%
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[12.5px] text-[#C8CFD9]">
                        {r.judgeOutput.score}%
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-white">
                        {r.combinedScore}%
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {r.finalVerdict === 'passed' ? (
                          <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-emerald-400">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Passed
                          </span>
                        ) : r.finalVerdict === 'inconclusive' ? (
                          <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-amber-400">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Inconclusive
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-red-400">
                            <XCircle className="w-3.5 h-3.5" />
                            {r.finalVerdict === 'execution_error' ? 'Error' : 'Failed'}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-[11.5px] font-mono text-[#8E96A5] whitespace-nowrap">
                        {r.judgeMethod === 'live_gemini' ? 'Live AI' : 'Deterministic'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[12px] text-[#8E96A5] whitespace-nowrap">
                        {r.durationMs} ms
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
});

ScenarioRunnerView.displayName = 'ScenarioRunnerView';
