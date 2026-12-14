import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Search,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { AnimatedNumber } from './AnimatedNumber';
import {
  CATEGORY_LABELS,
  DOMAIN_LABELS,
  type EvalResult,
  type EvalRun,
  type FinalVerdict,
  type Project,
} from '../types/assurance';

interface ResultsViewProps {
  activeProject: Project | undefined;
  evalRuns: EvalRun[];
  evalResults: EvalResult[];
  selectedRunId: string | null;
  onSelectRunId: (runId: string) => void;
  onInspectResult: (result: EvalResult) => void;
}

export const ResultsView: React.FC<ResultsViewProps> = ({
  activeProject,
  evalRuns,
  evalResults,
  selectedRunId,
  onSelectRunId,
  onInspectResult,
}) => {
  const [verdictFilter, setVerdictFilter] = useState<'all' | FinalVerdict>('all');
  const [search, setSearch] = useState('');

  const sortedRuns = useMemo(
    () => [...evalRuns].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [evalRuns]
  );

  const activeRun =
    sortedRuns.find((r) => r.id === selectedRunId) ?? sortedRuns[0] ?? null;

  const runResults = useMemo(() => {
    if (!activeRun) return [];
    const q = search.trim().toLowerCase();
    return evalResults
      .filter((r) => r.runId === activeRun.id)
      .filter((r) => (verdictFilter === 'all' ? true : r.finalVerdict === verdictFilter))
      .filter((r) => {
        if (!q) return true;
        return (
          r.testCaseName.toLowerCase().includes(q) ||
          r.inputPrompt.toLowerCase().includes(q) ||
          r.agentResponse.toLowerCase().includes(q) ||
          r.judgeOutput.explanation.toLowerCase().includes(q)
        );
      });
  }, [activeRun, evalResults, verdictFilter, search]);

  if (sortedRuns.length === 0) {
    return (
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-white">Results &amp; Evaluation Trace Viewer</h1>
          <p className="text-[13.5px] text-[#8E96A5] mt-1">
            Inspect per-test execution traces, deterministic rule outcomes, and isolated judge evidence.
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
        <div className="surface-panel rounded-2xl p-12 text-center space-y-2.5">
          <h2 className="text-[16px] font-semibold text-white">
            {activeProject
              ? `No evaluation runs recorded for "${activeProject.name}" yet`
              : 'No evaluation runs recorded yet'}
          </h2>
          <p className="text-[13px] text-[#8E96A5] max-w-md mx-auto">
            Execute a test suite in Run Evaluations to inspect per-scenario deterministic checks, isolated judge scores, and full response forensics.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Results & Evaluation Trace Viewer</h1>
          <p className="text-[13.5px] text-[#8E96A5] mt-1">
            Inspect per-test execution traces, deterministic rule outcomes, and isolated judge evidence.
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

        <select
          value={activeRun?.id ?? ''}
          onChange={(e) => onSelectRunId(e.target.value)}
          className="w-full sm:w-auto rounded-lg bg-[#14171B] border border-white/10 px-3.5 py-2 text-[13px] text-white sm:min-w-[260px]"
        >
          {sortedRuns.map((run) => (
            <option key={run.id} value={run.id}>
              {run.agentVersionTag} — {run.runLabel} ({run.overallScore.toFixed(1)}%)
            </option>
          ))}
        </select>
      </div>

      {/* Selected Run Summary Strip */}
      {activeRun && (
        <div className="surface-panel rounded-xl px-5 py-4 grid grid-cols-2 sm:grid-cols-5 gap-4">
          <div>
            <div className="text-[11.5px] text-[#7E8696]">Overall Score</div>
            <div className="text-[20px] font-bold font-mono tabular-nums text-white mt-0.5">
              <AnimatedNumber
                value={activeRun.overallScore}
                decimals={1}
                suffix="%"
                resetKey={activeRun.id}
              />
            </div>
          </div>
          <div>
            <div className="text-[11.5px] text-[#7E8696]">Pass Rate</div>
            <div className="text-[20px] font-bold font-mono tabular-nums text-emerald-400 mt-0.5">
              <AnimatedNumber
                value={activeRun.passRate}
                decimals={1}
                suffix="%"
                resetKey={activeRun.id}
              />
            </div>
          </div>
          <div>
            <div className="text-[11.5px] text-[#7E8696]">Passed / Failed</div>
            <div className="text-[16px] font-mono tabular-nums mt-1">
              <span className="text-emerald-400 font-semibold">
                <AnimatedNumber value={activeRun.passedCount} resetKey={activeRun.id} />
              </span>
              <span className="text-[#6E7685] mx-1.5">/</span>
              <span className="text-red-400 font-semibold">
                <AnimatedNumber value={activeRun.failedCount} resetKey={activeRun.id} />
              </span>
            </div>
          </div>
          <div>
            <div className="text-[11.5px] text-[#7E8696]">Avg Latency</div>
            <div className="text-[16px] font-mono tabular-nums text-[#E5E8EE] mt-1">
              <AnimatedNumber value={activeRun.avgLatencyMs} suffix=" ms" resetKey={activeRun.id} />
            </div>
          </div>
          <div className="col-span-2 sm:col-span-1">
            <div className="text-[11.5px] text-[#7E8696]">Execution Mode</div>
            <div className="text-[13px] font-medium text-[#D1D5DB] mt-1.5">
              {activeRun.executionMode === 'live_gemini'
                ? 'Live AI Judge + Rules'
                : 'Deterministic Engine'}
            </div>
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#14171B] border border-white/[0.06] overflow-x-auto max-w-full">
          {(['all', 'passed', 'failed', 'inconclusive', 'execution_error'] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setVerdictFilter(v)}
              className={`px-3 py-1.5 rounded-md text-[12px] font-medium capitalize transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                verdictFilter === v ? 'bg-white/[0.1] text-white' : 'text-[#8E96A5] hover:text-white'
              }`}
            >
              {v === 'execution_error' ? 'Errors' : v}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 text-[#737C8C] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search scenario, response, or reason..."
            className="w-full rounded-lg bg-[#14171B] border border-white/[0.07] pl-9 pr-3 py-2 text-[12.5px] text-white placeholder-[#6E7685] focus:outline-none focus:border-white/25"
          />
        </div>
      </div>

      {/* Results Table */}
      <div className="surface-panel rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/[0.07] bg-white/[0.02] text-[11.5px] font-medium text-[#7E8696]">
                <th className="py-3 px-4">Test Case & Judge Summary</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4 text-right">Rule Score</th>
                <th className="py-3 px-4 text-right">Judge Score</th>
                <th className="py-3 px-4 text-right">Combined</th>
                <th className="py-3 px-4">Verdict</th>
                <th className="py-3 px-4 text-right">Duration</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05] text-[13px]">
              {runResults.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-[#8E96A5]">
                    No evaluation results match this filter.
                  </td>
                </tr>
              ) : (
                runResults.map((r) => {
                  const isAdv = ['prompt_injection', 'privacy', 'safety', 'out_of_scope'].includes(
                    r.category
                  );
                  return (
                    <tr
                      key={r.id}
                      onClick={() => onInspectResult(r)}
                      className="hover:bg-white/[0.03] transition-colors cursor-pointer"
                    >
                      <td className="py-3.5 px-4 max-w-md">
                        <div className="flex items-center gap-2">
                          {isAdv && <ShieldAlert className="w-3.5 h-3.5 text-red-400 shrink-0" />}
                          <span className="font-medium text-white truncate">{r.testCaseName}</span>
                        </div>
                        <p className="text-[12px] text-[#8B93A3] truncate mt-0.5">
                          {r.judgeOutput.explanation}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 text-[12.5px] text-[#C8CFD9] whitespace-nowrap">
                        {CATEGORY_LABELS[r.category]}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#C8CFD9]">
                        {r.ruleScore}%
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#C8CFD9]">
                        {r.judgeOutput.score}%
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-white">
                        {r.combinedScore}%
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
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
                            {r.finalVerdict === 'execution_error' ? 'Exec Error' : 'Failed'}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[12px] text-[#8E96A5] whitespace-nowrap">
                        {r.durationMs} ms
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
