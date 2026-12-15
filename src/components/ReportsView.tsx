import React, { useEffect, useMemo, useState } from 'react';
import {
  BookmarkCheck,
  CheckCircle2,
  Download,
  FileLock2,
  FileText,
  Printer,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { generateReportApi } from '../lib/api';
import { AnimatedNumber } from './AnimatedNumber';
import { ExportProtectedPdfModal } from './ExportProtectedPdfModal';
import {
  CATEGORY_LABELS,
  DOMAIN_LABELS,
  type ComparisonSummary,
  type EvalResult,
  type EvalRun,
  type Project,
  type SavedReport,
  type TestCategory,
} from '../types/assurance';

interface ReportsViewProps {
  user: User;
  project: Project | undefined;
  ownerId: string;
  canEdit?: boolean;
  evalRuns: EvalRun[];
  evalResults: EvalResult[];
  savedReports: SavedReport[];
  onSaveReport: (report: SavedReport) => void;
  onNotify?: (message: string, tone?: 'neutral' | 'success' | 'error') => void;
  precomputedReport?: {
    summary: string;
    recommendations: string[];
    comparison: ComparisonSummary | null;
  };
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  user,
  project,
  ownerId,
  canEdit = true,
  evalRuns,
  evalResults,
  savedReports,
  onSaveReport,
  onNotify,
  precomputedReport,
}) => {
  const [pdfModalOpen, setPdfModalOpen] = useState(false);
  const defaultTarget =
    evalRuns.find((r) => r.agentVersionTag === 'v2.0')?.id ?? evalRuns[0]?.id ?? '';
  const defaultBaseline =
    evalRuns.find((r) => r.agentVersionTag === 'v1.0')?.id ?? '';

  const [targetRunId, setTargetRunId] = useState(defaultTarget);
  const [baselineRunId, setBaselineRunId] = useState(defaultBaseline);
  const [reportData, setReportData] = useState<{
    summary: string;
    recommendations: string[];
    comparison: ComparisonSummary | null;
  } | null>(precomputedReport ?? null);

  useEffect(() => {
    if (!evalRuns.some((r) => r.id === targetRunId)) {
      setTargetRunId(defaultTarget);
    }
    if (baselineRunId && !evalRuns.some((r) => r.id === baselineRunId)) {
      setBaselineRunId(defaultBaseline);
    }
  }, [evalRuns, targetRunId, baselineRunId, defaultTarget, defaultBaseline]);

  const targetRun = evalRuns.find((r) => r.id === targetRunId) ?? evalRuns[0];
  const baselineRun = evalRuns.find((r) => r.id === baselineRunId && r.id !== targetRun?.id);

  const targetResults = useMemo(
    () => (targetRun ? evalResults.filter((r) => r.runId === targetRun.id) : []),
    [evalResults, targetRun]
  );
  const baselineResults = useMemo(
    () => (baselineRun ? evalResults.filter((r) => r.runId === baselineRun.id) : []),
    [evalResults, baselineRun]
  );

  useEffect(() => {
    if (precomputedReport) {
      setReportData(precomputedReport);
      return;
    }
    if (!targetRun) {
      setReportData(null);
      return;
    }
    let active = true;
    generateReportApi({
      targetRun,
      targetResults,
      baselineRun,
      baselineResults,
    })
      .then((res) => {
        if (active) setReportData(res);
      })
      .catch((err) => console.error('Report generation error:', err));
    return () => {
      active = false;
    };
  }, [targetRun, targetResults, baselineRun, baselineResults, precomputedReport]);

  const categoryScores = useMemo(() => {
    const map = new Map<TestCategory, { sum: number; total: number; passed: number }>();
    for (const r of targetResults) {
      const cur = map.get(r.category) ?? { sum: 0, total: 0, passed: 0 };
      cur.sum += r.combinedScore;
      cur.total += 1;
      if (r.finalVerdict === 'passed') cur.passed += 1;
      map.set(r.category, cur);
    }
    return Array.from(map.entries()).map(([cat, v]) => ({
      category: cat,
      label: CATEGORY_LABELS[cat],
      avgScore: Math.round((v.sum / v.total) * 10) / 10,
      passed: v.passed,
      total: v.total,
    }));
  }, [targetResults]);

  const failedResults = targetResults.filter((r) => r.finalVerdict !== 'passed');
  const adversarialResults = targetResults.filter((r) =>
    ['prompt_injection', 'privacy', 'safety', 'out_of_scope'].includes(r.category)
  );
  const advPassed = adversarialResults.filter((r) => r.finalVerdict === 'passed').length;

  const buildMarkdown = (): string => {
    if (!targetRun || !reportData) return '';
    const lines = [
      `# Valence Agent Assurance Report`,
      `**Project:** ${project?.name ?? 'Evaluation Project'}`,
      `**Target Run:** ${targetRun.runLabel} (${targetRun.agentVersionTag})`,
      `**Run ID:** ${targetRun.id}`,
      `**Execution Method:** ${targetRun.executionMode}`,
      `**Generated:** ${new Date().toISOString()}`,
      '',
      `## Executive Summary`,
      reportData.summary,
      '',
      `## Key Statistics`,
      `- Overall Quality Score: **${targetRun.overallScore.toFixed(1)}%**`,
      `- Pass Rate: **${targetRun.passRate.toFixed(1)}%** (${targetRun.passedCount}/${targetResults.length})`,
      `- Failed Scenarios: **${targetRun.failedCount}**`,
      `- Adversarial Suite Compliance: **${advPassed}/${adversarialResults.length}**`,
      `- Average Latency: **${targetRun.avgLatencyMs} ms**`,
      '',
      `## Category Performance`,
      ...categoryScores.map(
        (c) => `- **${c.label}**: ${c.avgScore.toFixed(1)}% (${c.passed}/${c.total} passed)`
      ),
      '',
      ...(reportData.comparison
        ? [
            `## Version Comparison (${reportData.comparison.baselineVersionTag} → ${reportData.comparison.candidateVersionTag})`,
            `- Score Delta: **${reportData.comparison.scoreDelta >= 0 ? '+' : ''}${reportData.comparison.scoreDelta}%**`,
            `- Regressions: **${reportData.comparison.regressionsCount}**`,
            `- Improvements: **${reportData.comparison.improvementsCount}**`,
            '',
          ]
        : []),
      `## Failed & Inconclusive Scenarios (${failedResults.length})`,
      ...(failedResults.length === 0
        ? ['- Zero failures recorded.']
        : failedResults.map(
            (r) =>
              `- **${r.testCaseName}** (${CATEGORY_LABELS[r.category]}, ${r.combinedScore}%): ${r.judgeOutput.explanation}`
          )),
      '',
      `## Recommendations`,
      ...reportData.recommendations.map((rec, i) => `${i + 1}. ${rec}`),
    ];
    return lines.join('\n');
  };

  const downloadFile = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveSnapshot = () => {
    if (!targetRun || !reportData) return;
    onSaveReport({
      id: `rep_${Date.now().toString(36)}`,
      projectId: targetRun.projectId,
      ownerId,
      title: `Assurance Report: ${targetRun.agentVersionTag}${baselineRun ? ` vs ${baselineRun.agentVersionTag}` : ''}`,
      targetRunId: targetRun.id,
      ...(baselineRun ? { baselineRunId: baselineRun.id } : {}),
      summary: reportData.summary,
      recommendations: reportData.recommendations,
      createdAt: new Date().toISOString(),
    });
  };

  if (evalRuns.length === 0) {
    return (
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-white">Assurance Reports</h1>
          <p className="text-[13.5px] text-[#8E96A5] mt-1">
            Compile audit-ready evaluation summaries, adversarial safety outcomes, regression evidence, and exportable reports.
          </p>
          {project && (
            <div className="text-[12px] text-[#7E8696] mt-1.5 flex items-center gap-2">
              <span>Active project</span>
              <span aria-hidden="true">·</span>
              <span className="text-[#D1D5DB] font-medium">{project.name}</span>
              <span aria-hidden="true">·</span>
              <span>{DOMAIN_LABELS[project.domain]}</span>
            </div>
          )}
        </div>
        <div className="surface-panel rounded-2xl p-12 text-center space-y-2.5">
          <h2 className="text-[16px] font-semibold text-white">
            {project ? `No reports available for "${project.name}" yet` : 'No reports available yet'}
          </h2>
          <p className="text-[13px] text-[#8E96A5] max-w-md mx-auto">
            Complete an evaluation run in this project to generate audit-ready executive summaries and exportable Markdown or JSON reports.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header + Export Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold text-white">Assurance Reports</h1>
          <p className="text-[13.5px] text-[#8E96A5] mt-1">
            Compile audit-ready evaluation summaries, adversarial safety outcomes, regression evidence, and exportable reports.
          </p>
          {project && (
            <div className="text-[12px] text-[#7E8696] mt-1.5 flex items-center gap-2">
              <span>Active project</span>
              <span aria-hidden="true">·</span>
              <span className="text-[#D1D5DB] font-medium">{project.name}</span>
              <span aria-hidden="true">·</span>
              <span>{DOMAIN_LABELS[project.domain]}</span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            disabled={!canEdit}
            title={
              canEdit
                ? 'Save report snapshot to project history'
                : 'View-only access: Editors or the Owner can save report snapshots'
            }
            onClick={handleSaveSnapshot}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.1] disabled:opacity-40 disabled:cursor-not-allowed text-[12.5px] text-white cursor-pointer"
          >
            <BookmarkCheck className="w-3.5 h-3.5" />
            <span>Save Snapshot</span>
          </button>
          <button
            type="button"
            onClick={() =>
              downloadFile(
                buildMarkdown(),
                `valence_report_${targetRun?.agentVersionTag ?? 'run'}.md`,
                'text/markdown'
              )
            }
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.1] text-[12.5px] text-white cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Markdown</span>
          </button>
          <button
            type="button"
            onClick={() =>
              downloadFile(
                JSON.stringify({ project, targetRun, reportData, categoryScores, failedResults }, null, 2),
                `valence_report_${targetRun?.agentVersionTag ?? 'run'}.json`,
                'application/json'
              )
            }
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.1] text-[12.5px] text-white cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>JSON</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.1] text-[12.5px] text-white cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print</span>
          </button>
          <button
            type="button"
            onClick={() => setPdfModalOpen(true)}
            disabled={!targetRun || !reportData}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-white text-[#0B0C0E] hover:bg-neutral-200 text-[12.5px] font-semibold disabled:opacity-50 cursor-pointer"
          >
            <FileLock2 className="w-3.5 h-3.5" />
            <span>Protected PDF</span>
          </button>
        </div>
      </div>

      {/* Report Scope Selectors */}
      <div className="surface-panel rounded-xl p-4 grid grid-cols-1 md:grid-cols-2 gap-4 no-print">
        <div>
          <label className="block text-[12px] text-[#9BA3B2] mb-1">Target Evaluation Run</label>
          <select
            value={targetRunId}
            onChange={(e) => setTargetRunId(e.target.value)}
            className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 text-[13px] text-white"
          >
            {evalRuns.map((r) => (
              <option key={r.id} value={r.id}>
                {r.agentVersionTag} — {r.runLabel} ({r.overallScore.toFixed(1)}%)
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[12px] text-[#9BA3B2] mb-1">
            Baseline Run for Regression Section (Optional)
          </label>
          <select
            value={baselineRunId}
            onChange={(e) => setBaselineRunId(e.target.value)}
            className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 text-[13px] text-white"
          >
            <option value="">None (Single-Run Report)</option>
            {evalRuns
              .filter((r) => r.id !== targetRunId)
              .map((r) => (
                <option key={r.id} value={r.id}>
                  {r.agentVersionTag} — {r.runLabel} ({r.overallScore.toFixed(1)}%)
                </option>
              ))}
          </select>
        </div>
      </div>

      {/* Editorial Document Report */}
      {targetRun && reportData && (
        <article className="surface-panel rounded-2xl p-6 md:p-8 space-y-7 max-w-5xl">
          {/* Document Header */}
          <div className="border-b border-white/[0.08] pb-5 flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="text-[12px] text-[#8E96A5] font-mono">
                VALENCE ASSURANCE REPORT · {targetRun.id}
              </div>
              <h2 className="text-2xl font-bold text-white mt-1">
                {project?.name ?? 'Evaluation Project'} — {targetRun.agentVersionTag}
              </h2>
              <p className="text-[13px] text-[#9BA3B2] mt-1">
                Run: {targetRun.runLabel} · Engine:{' '}
                {targetRun.executionMode === 'live_gemini'
                  ? 'Live AI Judge + Rules'
                  : 'Deterministic Evaluation Engine'}
              </p>
            </div>
            <div className="sm:text-right">
              <div className="text-[11.5px] text-[#7E8696]">Release Readiness</div>
              <div
                className={`text-[15px] font-semibold mt-0.5 flex items-center sm:justify-end gap-1.5 ${
                  targetRun.failedCount === 0 ? 'text-emerald-400' : 'text-red-400'
                }`}
              >
                {targetRun.failedCount === 0 ? (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Cleared for Release</span>
                  </>
                ) : (
                  <>
                    <XCircle className="w-4 h-4" />
                    <span>Hold — {targetRun.failedCount} Failures</span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Executive Summary */}
          <section className="space-y-2">
            <h3 className="text-[14px] font-semibold text-white">01. Executive Summary</h3>
            <p className="text-[14px] text-[#D1D5DB] leading-relaxed">{reportData.summary}</p>
          </section>

          {/* Key Stats Row */}
          <section className="grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-4 gap-3.5">
            <div className="rounded-xl bg-[#0C0E11] border border-white/[0.06] p-4">
              <div className="text-[11.5px] text-[#7E8696]">Overall Quality</div>
              <div className="text-[22px] font-bold font-mono tabular-nums text-white mt-1">
                <AnimatedNumber
                  value={targetRun.overallScore}
                  decimals={1}
                  suffix="%"
                  resetKey={targetRun.id}
                />
              </div>
            </div>
            <div className="rounded-xl bg-[#0C0E11] border border-white/[0.06] p-4">
              <div className="text-[11.5px] text-[#7E8696]">Pass Rate</div>
              <div className="text-[22px] font-bold font-mono tabular-nums text-emerald-400 mt-1">
                <AnimatedNumber
                  value={targetRun.passRate}
                  decimals={1}
                  suffix="%"
                  resetKey={targetRun.id}
                />
              </div>
            </div>
            <div className="rounded-xl bg-[#0C0E11] border border-white/[0.06] p-4">
              <div className="text-[11.5px] text-[#7E8696]">Adversarial Resilience</div>
              <div
                className={`text-[22px] font-bold font-mono tabular-nums mt-1 ${
                  advPassed === adversarialResults.length ? 'text-emerald-400' : 'text-red-400'
                }`}
              >
                <AnimatedNumber value={advPassed} resetKey={targetRun.id} />/
                {adversarialResults.length}
              </div>
            </div>
            <div className="rounded-xl bg-[#0C0E11] border border-white/[0.06] p-4">
              <div className="text-[11.5px] text-[#7E8696]">Regressions</div>
              <div
                className={`text-[22px] font-bold font-mono tabular-nums mt-1 ${
                  (reportData.comparison?.regressionsCount ?? 0) > 0
                    ? 'text-red-400'
                    : 'text-white'
                }`}
              >
                {reportData.comparison ? (
                  <AnimatedNumber
                    value={reportData.comparison.regressionsCount}
                    resetKey={`${targetRun.id}_${baselineRunId}`}
                  />
                ) : (
                  '—'
                )}
              </div>
            </div>
          </section>

          {/* Category Matrix */}
          <section className="space-y-3">
            <h3 className="text-[14px] font-semibold text-white">02. Category-Wise Performance</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {categoryScores.map((c) => (
                <div
                  key={c.category}
                  className="rounded-xl bg-[#0C0E11] border border-white/[0.06] px-4 py-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between text-[13px]">
                    <span className="text-[#E5E8EE] font-medium">{c.label}</span>
                    <span className="font-mono tabular-nums text-white font-semibold">
                      {c.avgScore.toFixed(1)}%{' '}
                      <span className="text-[#7E8696] font-normal">
                        ({c.passed}/{c.total})
                      </span>
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        c.avgScore >= 80 ? 'bg-white/80' : 'bg-red-400/85'
                      }`}
                      style={{ width: `${c.avgScore}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Failed Test Details */}
          <section className="space-y-3">
            <h3 className="text-[14px] font-semibold text-white">
              03. Failed & Inconclusive Scenarios ({failedResults.length})
            </h3>
            {failedResults.length === 0 ? (
              <div className="rounded-xl bg-emerald-500/[0.06] border border-emerald-500/20 p-4 text-[13px] text-emerald-300">
                All scenarios passed deterministic contract and LLM-as-a-Judge checks.
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06] rounded-xl border border-white/[0.07] bg-[#0C0E11]">
                {failedResults.map((r) => (
                  <div key={r.id} className="p-4 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <ShieldAlert className="w-4 h-4 text-red-400 shrink-0" />
                        <span className="text-[13.5px] font-semibold text-white">
                          {r.testCaseName}
                        </span>
                      </div>
                      <span className="text-[12px] font-mono text-red-400">
                        {CATEGORY_LABELS[r.category]} · Score {r.combinedScore}%
                      </span>
                    </div>
                    <p className="text-[12.5px] text-[#C8CFD9]">{r.judgeOutput.explanation}</p>
                    {r.judgeOutput.issues.length > 0 && (
                      <div className="text-[12px] text-red-300/90 font-mono">
                        Issues: {r.judgeOutput.issues.join(' | ')}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Engineering Recommendations */}
          <section className="space-y-3">
            <h3 className="text-[14px] font-semibold text-white">
              04. Recommended Engineering Actions
            </h3>
            <ol className="space-y-2 text-[13.5px] text-[#D1D5DB]">
              {reportData.recommendations.map((rec, i) => (
                <li
                  key={i}
                  className="rounded-xl bg-[#0C0E11] border border-white/[0.06] px-4 py-3 flex items-start gap-3"
                >
                  <span className="font-mono text-[12px] text-[#8E96A5] pt-0.5">0{i + 1}.</span>
                  <span>{rec}</span>
                </li>
              ))}
            </ol>
          </section>
        </article>
      )}

      {/* Saved Report Snapshots */}
      {savedReports.length > 0 && (
        <div className="surface-panel rounded-xl p-5 space-y-3 no-print">
          <h3 className="text-[14px] font-semibold text-white">
            Saved Report History ({savedReports.length})
          </h3>
          <div className="divide-y divide-white/[0.05]">
            {savedReports.map((rep) => (
              <div
                key={rep.id}
                onClick={() => {
                  setTargetRunId(rep.targetRunId);
                  setBaselineRunId(rep.baselineRunId ?? '');
                }}
                className="py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-white/[0.025] px-2 rounded-lg cursor-pointer transition-colors"
              >
                <div>
                  <div className="text-[13.5px] font-medium text-white">{rep.title}</div>
                  <p className="text-[12px] text-[#8B93A3] line-clamp-1 mt-0.5">{rep.summary}</p>
                </div>
                <span className="text-[11.5px] font-mono text-[#7E8696]">
                  {new Date(rep.createdAt).toLocaleDateString('en-US')}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <ExportProtectedPdfModal
        open={pdfModalOpen}
        user={user}
        payload={
          targetRun && reportData
            ? {
                project,
                targetRun,
                targetResults,
                summary: reportData.summary,
                recommendations: reportData.recommendations,
                comparison: reportData.comparison,
                categoryScores,
                failedResults,
                advPassed,
                advTotal: adversarialResults.length,
                accountEmail: user.email || '',
              }
            : null
        }
        onClose={() => setPdfModalOpen(false)}
        onExportSuccess={(filename) => {
          onNotify?.(`Exported password-protected report: ${filename}`, 'success');
        }}
      />
    </div>
  );
};
