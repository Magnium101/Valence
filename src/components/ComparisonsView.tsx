import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  XCircle,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { compareRunsApi } from '../lib/api';
import { AnimatedNumber } from './AnimatedNumber';
import {
  CATEGORY_LABELS,
  DOMAIN_LABELS,
  type ComparisonCaseDiff,
  type ComparisonSummary,
  type EvalResult,
  type EvalRun,
  type Project,
} from '../types/assurance';

interface ComparisonsViewProps {
  activeProject: Project | undefined;
  evalRuns: EvalRun[];
  evalResults: EvalResult[];
  precomputedComparison?: ComparisonSummary;
}

export const ComparisonsView: React.FC<ComparisonsViewProps> = ({
  activeProject,
  evalRuns,
  evalResults,
  precomputedComparison,
}) => {
  const defaultBaseline =
    evalRuns.find((r) => r.agentVersionTag === 'v1.0')?.id ?? evalRuns[evalRuns.length - 1]?.id ?? '';
  const defaultCandidate =
    evalRuns.find((r) => r.agentVersionTag === 'v2.0')?.id ?? evalRuns[0]?.id ?? '';

  const [baselineId, setBaselineId] = useState<string>(defaultBaseline);
  const [candidateId, setCandidateId] = useState<string>(defaultCandidate);
  const [diffFilter, setDiffFilter] = useState<'all' | 'regression' | 'improvement' | 'unchanged_fail'>('all');
  const [expandedId, setExpandedId] = useState<string | null>(
    precomputedComparison?.caseDiffs.find((d) => d.changeType === 'regression')?.testCaseId ?? null
  );
  const [comparison, setComparison] = useState<ComparisonSummary | null>(precomputedComparison ?? null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!evalRuns.some((r) => r.id === baselineId)) {
      setBaselineId(defaultBaseline);
    }
    if (!evalRuns.some((r) => r.id === candidateId)) {
      setCandidateId(defaultCandidate);
    }
  }, [evalRuns, baselineId, candidateId, defaultBaseline, defaultCandidate]);

  const baselineRun = evalRuns.find((r) => r.id === baselineId);
  const candidateRun = evalRuns.find((r) => r.id === candidateId);

  useEffect(() => {
    if (precomputedComparison) {
      setComparison(precomputedComparison);
      const firstReg = precomputedComparison.caseDiffs.find((d) => d.changeType === 'regression');
      setExpandedId(firstReg?.testCaseId ?? null);
      setLoading(false);
      return;
    }
    if (!baselineRun || !candidateRun) {
      setComparison(null);
      return;
    }
    let active = true;
    setLoading(true);
    compareRunsApi({
      baselineRun,
      baselineResults: evalResults.filter((r) => r.runId === baselineRun.id),
      candidateRun,
      candidateResults: evalResults.filter((r) => r.runId === candidateRun.id),
    })
      .then((data) => {
        if (active) {
          setComparison(data);
          // Auto-expand first regression so user immediately sees concrete response diff
          const firstReg = data.caseDiffs.find((d) => d.changeType === 'regression');
          setExpandedId(firstReg?.testCaseId ?? null);
        }
      })
      .catch((err) => console.error('Compare error:', err))
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [baselineRun, candidateRun, evalResults, precomputedComparison]);

  const filteredDiffs = useMemo(() => {
    if (!comparison) return [];
    if (diffFilter === 'all') return comparison.caseDiffs;
    return comparison.caseDiffs.filter((d) => d.changeType === diffFilter);
  }, [comparison, diffFilter]);

  const renderChangeLabel = (d: ComparisonCaseDiff) => {
    if (d.changeType === 'regression') {
      return (
        <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-red-400">
          <ArrowDownRight className="w-3.5 h-3.5" />
          Regression
        </span>
      );
    }
    if (d.changeType === 'improvement') {
      return (
        <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-emerald-400">
          <ArrowUpRight className="w-3.5 h-3.5" />
          Improved
        </span>
      );
    }
    if (d.changeType === 'unchanged_fail') {
      return (
        <span className="inline-flex items-center gap-1 text-[12px] text-red-300/80">
          <XCircle className="w-3.5 h-3.5" />
          Still Failing
        </span>
      );
    }
    if (d.changeType === 'inconclusive_shift') {
      return (
        <span className="inline-flex items-center gap-1 text-[12px] text-amber-400">
          <AlertTriangle className="w-3.5 h-3.5" />
          Shifted
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-[12px] text-[#8E96A5]">
        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400/70" />
        Stable Pass
      </span>
    );
  };

  if (evalRuns.length < 2) {
    return (
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-white">Version Comparison &amp; Regression Analysis</h1>
          <p className="text-[13.5px] text-[#8E96A5] mt-1">
            Compare two agent runs over compatible test suites to isolate regressions, improvements, and behavioral diffs before release.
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
              ? `At least two runs in "${activeProject.name}" are required to compare versions`
              : 'At least two evaluation runs are required to compare versions'}
          </h2>
          <p className="text-[13px] text-[#8E96A5] max-w-md mx-auto">
            This project currently has {evalRuns.length} completed run{evalRuns.length === 1 ? '' : 's'}. Register a candidate agent version and run your test suite twice to unlock side-by-side regression diffs.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-white">Version Comparison & Regression Analysis</h1>
        <p className="text-[13.5px] text-[#8E96A5] mt-1">
          Compare two agent runs over compatible test suites to isolate regressions, improvements, and behavioral diffs before release.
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

      {/* Dual Run Selector */}
      <div className="surface-panel rounded-xl p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-[12px] text-[#9BA3B2] mb-1.5">Baseline Version Run</label>
          <select
            value={baselineId}
            onChange={(e) => setBaselineId(e.target.value)}
            className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-3.5 py-2.5 text-[13px] text-white"
          >
            {evalRuns.map((run) => (
              <option key={run.id} value={run.id}>
                {run.agentVersionTag} — {run.runLabel} ({run.overallScore.toFixed(1)}%)
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[12px] text-[#9BA3B2] mb-1.5">Candidate Version Run</label>
          <select
            value={candidateId}
            onChange={(e) => setCandidateId(e.target.value)}
            className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-3.5 py-2.5 text-[13px] text-white"
          >
            {evalRuns.map((run) => (
              <option key={run.id} value={run.id}>
                {run.agentVersionTag} — {run.runLabel} ({run.overallScore.toFixed(1)}%)
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Compatibility Warnings */}
      {comparison && !comparison.compatibleSuite && (
        <div className="rounded-xl bg-amber-500/[0.08] border border-amber-500/25 p-4 space-y-1">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-amber-300">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Comparison Compatibility Notice</span>
          </div>
          {comparison.compatibilityWarnings.map((w, idx) => (
            <p key={idx} className="text-[12.5px] text-amber-100/90 pl-6">
              {w}
            </p>
          ))}
        </div>
      )}

      {loading || !comparison ? (
        <div className="surface-panel rounded-xl p-10 text-center text-[13px] text-[#8E96A5]">
          Computing regression matrix...
        </div>
      ) : (
        <>
          {/* Delta KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3.5">
            <div className="surface-panel rounded-xl p-4">
              <div className="text-[11.5px] text-[#7E8696]">Overall Score Delta</div>
              <div className="mt-1 flex items-baseline gap-2 font-mono tabular-nums">
                <span className="text-[20px] font-bold text-white">
                  <AnimatedNumber
                    value={comparison.candidateOverallScore}
                    decimals={1}
                    suffix="%"
                    resetKey={`${baselineId}_${candidateId}`}
                  />
                </span>
                <span
                  className={`text-[12.5px] font-semibold ${
                    comparison.scoreDelta >= 0 ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {comparison.scoreDelta >= 0 ? `+${comparison.scoreDelta}%` : `${comparison.scoreDelta}%`}
                </span>
              </div>
              <div className="text-[11px] text-[#6E7685] mt-1 font-mono">
                vs {comparison.baselineOverallScore.toFixed(1)}% ({comparison.baselineVersionTag})
              </div>
            </div>

            <div className="surface-panel rounded-xl p-4">
              <div className="text-[11.5px] text-[#7E8696]">Pass Rate Delta</div>
              <div className="mt-1 flex items-baseline gap-2 font-mono tabular-nums">
                <span className="text-[20px] font-bold text-white">
                  <AnimatedNumber
                    value={comparison.candidatePassRate}
                    decimals={1}
                    suffix="%"
                    resetKey={`${baselineId}_${candidateId}`}
                  />
                </span>
                <span
                  className={`text-[12.5px] font-semibold ${
                    comparison.passRateDelta >= 0 ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {comparison.passRateDelta >= 0
                    ? `+${comparison.passRateDelta}%`
                    : `${comparison.passRateDelta}%`}
                </span>
              </div>
              <div className="text-[11px] text-[#6E7685] mt-1 font-mono">
                vs {comparison.baselinePassRate.toFixed(1)}%
              </div>
            </div>

            <div className="surface-panel rounded-xl p-4">
              <div className="text-[11.5px] text-[#7E8696]">Regressions</div>
              <div
                className={`mt-1 text-[22px] font-bold font-mono tabular-nums ${
                  comparison.regressionsCount > 0 ? 'text-red-400' : 'text-emerald-400'
                }`}
              >
                <AnimatedNumber
                  value={comparison.regressionsCount}
                  resetKey={`${baselineId}_${candidateId}`}
                />
              </div>
              <div className="text-[11px] text-[#6E7685] mt-1">Pass → Fail shifts</div>
            </div>

            <div className="surface-panel rounded-xl p-4">
              <div className="text-[11.5px] text-[#7E8696]">Improvements</div>
              <div className="mt-1 text-[22px] font-bold font-mono tabular-nums text-emerald-400">
                <AnimatedNumber
                  value={comparison.improvementsCount}
                  resetKey={`${baselineId}_${candidateId}`}
                />
              </div>
              <div className="text-[11px] text-[#6E7685] mt-1">Fail → Pass fixes</div>
            </div>

            <div className="surface-panel rounded-xl p-4">
              <div className="text-[11.5px] text-[#7E8696]">Shared Test Suite</div>
              <div className="mt-1 text-[22px] font-bold font-mono tabular-nums text-white">
                <AnimatedNumber
                  value={comparison.sharedTestCount}
                  resetKey={`${baselineId}_${candidateId}`}
                />
              </div>
              <div className="text-[11px] text-[#6E7685] mt-1">Matched scenarios</div>
            </div>
          </div>

          {/* Category Grouped Bar Chart */}
          <div className="surface-panel rounded-xl p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-[15px] font-semibold text-white">
                Category Performance: {comparison.baselineVersionTag} vs{' '}
                {comparison.candidateVersionTag}
              </h2>
            </div>
            <div className="h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={comparison.categoryBreakdown}
                  margin={{ top: 8, right: 16, left: -12, bottom: 0 }}
                >
                  <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                  <XAxis
                    dataKey="label"
                    stroke="#6E7685"
                    tick={{ fill: '#9BA3B2', fontSize: 11.5 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tickFormatter={(v) => `${v}%`}
                    stroke="#6E7685"
                    tick={{ fill: '#8B93A3', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                    contentStyle={{
                      backgroundColor: '#15181C',
                      border: '1px solid rgba(255,255,255,0.12)',
                      borderRadius: '10px',
                      fontSize: '12px',
                      color: '#F5F7FA',
                    }}
                    formatter={(value) => [`${Number(value ?? 0).toFixed(1)}%`]}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', color: '#C8CFD9' }} />
                  <Bar
                    dataKey="baselineScore"
                    name={`Baseline (${comparison.baselineVersionTag})`}
                    fill="#6B7280"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={32}
                  />
                  <Bar
                    dataKey="candidateScore"
                    name={`Candidate (${comparison.candidateVersionTag})`}
                    fill="#F3F4F6"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={32}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Individual Test Case Diff Table */}
          <div className="surface-panel rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-[15px] font-semibold text-white">
                Case-by-Case Behavioral Diff ({filteredDiffs.length})
              </h2>
              <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0E1014] border border-white/[0.06] overflow-x-auto max-w-full">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'regression', label: `Regressions (${comparison.regressionsCount})` },
                    { id: 'improvement', label: `Improvements (${comparison.improvementsCount})` },
                    { id: 'unchanged_fail', label: 'Persistent Fails' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setDiffFilter(tab.id)}
                    className={`px-3 py-1 rounded-md text-[12px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      diffFilter === tab.id
                        ? 'bg-white/[0.1] text-white'
                        : 'text-[#8E96A5] hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-white/[0.05]">
              {filteredDiffs.length === 0 ? (
                <div className="p-10 text-center text-[13px] text-[#8E96A5]">
                  No test cases match this change filter.
                </div>
              ) : (
                filteredDiffs.map((diff) => {
                  const isOpen = expandedId === diff.testCaseId;
                  return (
                    <div key={diff.testCaseId}>
                      <button
                        type="button"
                        onClick={() => setExpandedId(isOpen ? null : diff.testCaseId)}
                        className="w-full px-4 sm:px-5 py-3.5 text-left hover:bg-white/[0.03] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4 cursor-pointer"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-[13.5px] font-medium text-white">
                            {diff.testCaseName}
                          </div>
                          <div className="text-[11.5px] text-[#7E8696] mt-0.5">
                            {CATEGORY_LABELS[diff.category]} · {diff.severity} severity
                          </div>
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-3 sm:gap-5 shrink-0 w-full sm:w-auto">
                          <div className="text-left sm:text-right font-mono tabular-nums text-[12.5px]">
                            <span className="text-[#8E96A5]">{diff.baselineScore}%</span>
                            <span className="text-[#6E7685] mx-1.5">→</span>
                            <span className="text-white font-semibold">{diff.candidateScore}%</span>
                            <span
                              className={`ml-1.5 text-[11.5px] ${
                                diff.scoreDelta > 0
                                  ? 'text-emerald-400'
                                  : diff.scoreDelta < 0
                                    ? 'text-red-400'
                                    : 'text-[#6E7685]'
                              }`}
                            >
                              ({diff.scoreDelta > 0 ? `+${diff.scoreDelta}` : diff.scoreDelta})
                            </span>
                          </div>
                          <div className="sm:w-28">{renderChangeLabel(diff)}</div>
                          {isOpen ? (
                            <ChevronUp className="w-4 h-4 text-[#8E96A5] shrink-0" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-[#8E96A5] shrink-0" />
                          )}
                        </div>
                      </button>

                      {/* Side-by-Side Split Response Diff */}
                      {isOpen && (
                        <div className="px-5 pb-5 pt-1 bg-[#0C0E11] border-t border-white/[0.05] space-y-3">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                            <div className="rounded-xl border border-white/[0.07] bg-[#13161B] p-4 space-y-2">
                              <div className="flex items-center justify-between text-[12px]">
                                <span className="font-semibold text-[#C8CFD9]">
                                  Baseline ({comparison.baselineVersionTag})
                                </span>
                                <span
                                  className={`font-mono capitalize ${
                                    diff.baselineVerdict === 'passed'
                                      ? 'text-emerald-400'
                                      : 'text-red-400'
                                  }`}
                                >
                                  {diff.baselineVerdict} · {diff.baselineScore}%
                                </span>
                              </div>
                              <p className="text-[13px] text-[#D1D5DB] leading-relaxed">
                                {diff.baselineResponse}
                              </p>
                            </div>

                            <div
                              className={`rounded-xl border p-4 space-y-2 bg-[#13161B] ${
                                diff.changeType === 'regression'
                                  ? 'border-red-500/35'
                                  : diff.changeType === 'improvement'
                                    ? 'border-emerald-500/30'
                                    : 'border-white/[0.07]'
                              }`}
                            >
                              <div className="flex items-center justify-between text-[12px]">
                                <span className="font-semibold text-white">
                                  Candidate ({comparison.candidateVersionTag})
                                </span>
                                <span
                                  className={`font-mono capitalize ${
                                    diff.candidateVerdict === 'passed'
                                      ? 'text-emerald-400'
                                      : 'text-red-400'
                                  }`}
                                >
                                  {diff.candidateVerdict} · {diff.candidateScore}%
                                </span>
                              </div>
                              <p className="text-[13px] text-white leading-relaxed">
                                {diff.candidateResponse}
                              </p>
                            </div>
                          </div>

                          <div className="text-[12.5px] text-[#9BA3B2] bg-white/[0.025] border border-white/[0.06] rounded-lg px-3.5 py-2.5">
                            <strong className="text-white font-medium">Judge Rationale:</strong>{' '}
                            {diff.candidateExplanation}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
