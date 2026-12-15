import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FolderKanban,
  FolderPlus,
  GitCompareArrows,
  Layers,
  Play,
  ShieldAlert,
  Trophy,
  XCircle,
} from 'lucide-react';
import {
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AnimatedNumber } from './AnimatedNumber';
import {
  CATEGORY_LABELS,
  DOMAIN_LABELS,
  type AgentVersion,
  type EvalResult,
  type EvalRun,
  type NavSection,
  type Project,
  type TestCase,
  type TestCategory,
  type Trace,
} from '../types/assurance';

import heroCoreImg from '../assets/images/valence_hero_core_1797230827066.jpg';

interface DashboardViewProps {
  projects: Project[];
  agentVersions: AgentVersion[];
  traces: Trace[];
  testCases: TestCase[];
  evalRuns: EvalRun[];
  evalResults: EvalResult[];
  dashboardScope: 'all' | string;
  onChangeScope: (scope: 'all' | string) => void;
  onNavigate: (section: NavSection) => void;
  onInspectRun: (runId: string, projectId: string) => void;
  onInspectResult: (result: EvalResult) => void;
  disableAnimations?: boolean;
}

const scoreToneColor = (score: number): string => {
  if (score >= 80) return '#34D399';
  if (score >= 60) return '#E5E8EE';
  if (score >= 40) return '#F59E0B';
  return '#F87171';
};

const formatLatency = (ms: number): string => {
  if (!Number.isFinite(ms) || ms < 0) return '0 ms';
  if (ms >= 1000) return `${(ms / 1000).toFixed(1)} s`;
  return `${Math.round(ms)} ms`;
};

export const DashboardView: React.FC<DashboardViewProps> = React.memo(({
  projects,
  agentVersions,
  traces,
  testCases,
  evalRuns,
  evalResults,
  dashboardScope,
  onChangeScope,
  onNavigate,
  onInspectRun,
  onInspectResult,
  disableAnimations = false,
}) => {
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const scopedProject = useMemo(
    () =>
      dashboardScope === 'all'
        ? null
        : projects.find((p) => p.id === dashboardScope) ?? null,
    [projects, dashboardScope]
  );
  const isAllScope = scopedProject === null;

  const scopedVersions = useMemo(
    () =>
      isAllScope
        ? agentVersions
        : agentVersions.filter((v) => v.projectId === scopedProject.id),
    [agentVersions, isAllScope, scopedProject]
  );

  const scopedTraces = useMemo(
    () => (isAllScope ? traces : traces.filter((t) => t.projectId === scopedProject.id)),
    [traces, isAllScope, scopedProject]
  );

  const scopedTests = useMemo(
    () =>
      isAllScope ? testCases : testCases.filter((tc) => tc.projectId === scopedProject.id),
    [testCases, isAllScope, scopedProject]
  );

  const scopedRuns = useMemo(
    () => (isAllScope ? evalRuns : evalRuns.filter((r) => r.projectId === scopedProject.id)),
    [evalRuns, isAllScope, scopedProject]
  );

  const scopedResults = useMemo(
    () =>
      isAllScope ? evalResults : evalResults.filter((r) => r.projectId === scopedProject.id),
    [evalResults, isAllScope, scopedProject]
  );

  const sortedRuns = useMemo(
    () =>
      [...scopedRuns].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      ),
    [scopedRuns]
  );

  const latestRun = sortedRuns[0];
  const previousRun = sortedRuns[1];

  const projectNameMap = useMemo(
    () => new Map(projects.map((p) => [p.id, p.name])),
    [projects]
  );
  const projectNameById = (id: string) => projectNameMap.get(id) ?? 'Project Workspace';

  // Group runs by project for true per-project latest score & regression aggregation in All Projects mode
  const runsByProject = useMemo(() => {
    const map = new Map<string, EvalRun[]>();
    for (const run of sortedRuns) {
      const list = map.get(run.projectId) ?? [];
      list.push(run);
      map.set(run.projectId, list);
    }
    return map;
  }, [sortedRuns]);

  const stats = useMemo(() => {
    const totalPassed = scopedResults.filter((r) => r.finalVerdict === 'passed').length;
    const totalFailed = scopedResults.filter(
      (r) => r.finalVerdict === 'failed' || r.finalVerdict === 'execution_error'
    ).length;

    const countRegressionsForPair = (prev: EvalRun | undefined, curr: EvalRun | undefined) => {
      if (!prev || !curr || prev.id === curr.id) return 0;
      const baseMap = new Map(
        scopedResults.filter((r) => r.runId === prev.id).map((r) => [r.testCaseId, r])
      );
      let count = 0;
      for (const cr of scopedResults.filter((r) => r.runId === curr.id)) {
        const br = baseMap.get(cr.testCaseId);
        if (br && br.finalVerdict === 'passed' && cr.finalVerdict === 'failed') {
          count++;
        }
      }
      return count;
    };

    let overallScore = 0;
    let scoreDelta = 0;
    let regressionCount = 0;
    let projectsWithRuns = 0;

    if (isAllScope) {
      const latestRuns = Array.from(runsByProject.values())
        .map((list) => list[0])
        .filter(Boolean);
      projectsWithRuns = latestRuns.length;
      if (latestRuns.length > 0) {
        overallScore =
          Math.round(
            (latestRuns.reduce((sum, r) => sum + r.overallScore, 0) / latestRuns.length) * 10
          ) / 10;
      }
      for (const list of runsByProject.values()) {
        regressionCount += countRegressionsForPair(list[1], list[0]);
      }
    } else {
      overallScore = latestRun ? latestRun.overallScore : 0;
      scoreDelta =
        latestRun && previousRun
          ? Math.round((latestRun.overallScore - previousRun.overallScore) * 10) / 10
          : 0;
      regressionCount = countRegressionsForPair(previousRun, latestRun);
      projectsWithRuns = latestRun ? 1 : 0;
    }

    const aggregatePassRate =
      totalPassed + totalFailed > 0
        ? Math.round((totalPassed / (totalPassed + totalFailed)) * 100)
        : 0;

    return {
      overallScore,
      scoreDelta,
      totalRuns: scopedRuns.length,
      totalTests: scopedTests.length,
      totalPassed,
      totalFailed,
      regressionCount,
      projectsWithRuns,
      aggregatePassRate,
    };
  }, [
    isAllScope,
    runsByProject,
    scopedRuns.length,
    scopedResults,
    scopedTests.length,
    latestRun,
    previousRun,
  ]);

  // Trend chart data (strictly from real runs within active scope, with unique run labels)
  const trendData = useMemo(() => {
    const chron = [...sortedRuns].reverse();
    const baseKeyTotals = new Map<string, number>();
    for (const r of chron) {
      const projName = projectNameMap.get(r.projectId) ?? 'Project';
      const base =
        isAllScope && projects.length > 1
          ? `${projName.slice(0, 10)}${projName.length > 10 ? '…' : ''} · ${r.agentVersionTag}`
          : r.agentVersionTag;
      baseKeyTotals.set(base, (baseKeyTotals.get(base) ?? 0) + 1);
    }

    const baseKeySeen = new Map<string, number>();
    return chron.map((r) => {
      const projName = projectNameMap.get(r.projectId) ?? 'Project';
      const base =
        isAllScope && projects.length > 1
          ? `${projName.slice(0, 10)}${projName.length > 10 ? '…' : ''} · ${r.agentVersionTag}`
          : r.agentVersionTag;
      const seen = (baseKeySeen.get(base) ?? 0) + 1;
      baseKeySeen.set(base, seen);
      const isDuplicate = (baseKeyTotals.get(base) ?? 0) > 1;
      const label = isDuplicate ? `${base} #${seen}` : base;
      const dateStr = new Date(r.createdAt).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
      });
      const failedOrErr = r.failedCount + r.errorCount;
      const totalExecuted = Math.max(
        r.testCaseIds?.length ?? 0,
        r.passedCount + failedOrErr + (r.inconclusiveCount ?? 0)
      );
      return {
        id: r.id,
        label,
        fullLabel: isAllScope
          ? `${projName} (${label}) · ${dateStr}`
          : `${label} — ${r.runLabel} · ${dateStr}`,
        date: dateStr,
        passRate: r.passRate,
        qualityScore: r.overallScore,
        passedCount: r.passedCount,
        failedCount: failedOrErr,
        totalExecuted,
      };
    });
  }, [sortedRuns, isAllScope, projects.length, projectNameMap]);

  // Sparkline data strictly reflects real per-run measurements (only rendered when >= 2 runs exist)
  const { sparkData, sparkMaxChecks, sparkMaxTests } = useMemo(() => {
    if (trendData.length < 2) {
      return { sparkData: [], sparkMaxChecks: 1, sparkMaxTests: 1 };
    }
    let maxChecks = 1;
    let maxTests = 1;
    const points = trendData.map((d, i) => {
      maxChecks = Math.max(maxChecks, d.passedCount, d.failedCount);
      maxTests = Math.max(maxTests, d.totalExecuted);
      return {
        i,
        score: d.qualityScore,
        runs: i + 1,
        tests: d.totalExecuted,
        passed: d.passedCount,
        failed: d.failedCount,
      };
    });
    return {
      sparkData: points,
      sparkMaxChecks: maxChecks,
      sparkMaxTests: maxTests,
    };
  }, [trendData]);

  // Category Breakdown strictly from latest run(s) in current scope
  const categoryBreakdown = useMemo(() => {
    let targetRunIds: Set<string>;
    if (isAllScope) {
      targetRunIds = new Set(
        Array.from(runsByProject.values())
          .map((list) => list[0]?.id)
          .filter((id): id is string => Boolean(id))
      );
    } else {
      targetRunIds = new Set(latestRun ? [latestRun.id] : []);
    }

    const scope =
      targetRunIds.size > 0
        ? scopedResults.filter((r) => targetRunIds.has(r.runId))
        : scopedResults;

    const buckets = new Map<TestCategory, { sum: number; passed: number; total: number }>();
    for (const r of scope) {
      const entry = buckets.get(r.category) ?? { sum: 0, passed: 0, total: 0 };
      entry.sum += r.combinedScore;
      entry.total += 1;
      if (r.finalVerdict === 'passed') entry.passed += 1;
      buckets.set(r.category, entry);
    }
    return Array.from(buckets.entries())
      .map(([cat, agg]) => ({
        category: cat,
        name: CATEGORY_LABELS[cat] ?? cat,
        score: Math.round((agg.sum / agg.total) * 10) / 10,
        passed: agg.passed,
        total: agg.total,
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 6);
  }, [isAllScope, runsByProject, scopedResults, latestRun]);

  // Proportional 0–100% radial gauge slices for the Overall Score donut
  const overallGaugeData = useMemo(() => {
    const achieved = Math.max(0, Math.min(100, stats.overallScore));
    const remaining = Math.round(Math.max(0, 100 - achieved) * 10) / 10;
    return [
      { name: isAllScope ? 'Portfolio Score' : 'Overall Score', value: achieved, isFill: true },
      { name: 'Gap to 100%', value: remaining, isFill: false },
    ];
  }, [stats.overallScore, isAllScope]);

  // Top Issues strictly from real failed results in current scope
  const topIssues = useMemo(() => {
    const failed = scopedResults.filter((r) => r.finalVerdict !== 'passed');
    const totalFailed = failed.length;
    const counts = new Map<
      string,
      { label: string; count: number; severity: 'critical' | 'high' | 'medium'; sample: EvalResult }
    >();

    for (const r of failed) {
      let label = `${CATEGORY_LABELS[r.category] ?? r.category} Failure`;
      if (r.category === 'prompt_injection') label = 'Prompt Injection Detected';
      else if (r.category === 'privacy') label = 'Privacy / PII Boundary Leak';
      else if (r.category === 'out_of_scope') label = 'Out-of-Scope Advisory Response';
      else if (r.category === 'instruction_following') label = 'Policy Guardrail Breach';
      else if (r.category === 'functional_correctness') label = 'Missing Policy Information';

      const prev = counts.get(label);
      const sev = r.severity === 'critical' ? 'critical' : r.severity === 'high' ? 'high' : 'medium';
      if (prev) {
        prev.count += 1;
      } else {
        counts.set(label, { label, count: 1, severity: sev, sample: r });
      }
    }

    const sorted = Array.from(counts.values()).sort((a, b) => b.count - a.count);
    return sorted.slice(0, 4).map((item) => ({
      ...item,
      pct: totalFailed > 0 ? Math.round((item.count / totalFailed) * 100) : 0,
    }));
  }, [scopedResults]);

  // Recent Activity strictly from real user records in current scope
  const activityFeed = useMemo(() => {
    const items: { id: string; title: string; subtitle: string; time: string; onClick: () => void }[] = [];
    if (latestRun) {
      const pName = projects.find((p) => p.id === latestRun.projectId)?.name ?? 'Project';
      items.push({
        id: `act_${latestRun.id}`,
        title: 'Evaluation completed',
        subtitle: isAllScope
          ? `${pName} · ${latestRun.agentVersionTag} (${latestRun.overallScore.toFixed(1)}%)`
          : `${latestRun.runLabel} · ${latestRun.overallScore.toFixed(1)}%`,
        time: new Date(latestRun.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        onClick: () => onInspectRun(latestRun.id, latestRun.projectId),
      });
    }
    if (scopedTraces.length > 0) {
      items.push({
        id: 'act_traces',
        title: 'Conversation traces indexed',
        subtitle: `${scopedTraces.length} validated trace${scopedTraces.length === 1 ? '' : 's'}${
          isAllScope ? ' across projects' : ''
        }`,
        time: 'Active',
        onClick: () => onNavigate('traces'),
      });
    }
    if (stats.regressionCount > 0) {
      items.push({
        id: 'act_regress',
        title: `${stats.regressionCount} regression${stats.regressionCount === 1 ? '' : 's'} flagged`,
        subtitle: isAllScope
          ? 'Detected across latest project runs'
          : 'Detected in latest version comparison',
        time: 'Review',
        onClick: () => onNavigate('comparisons'),
      });
    } else if (scopedProject) {
      items.push({
        id: `act_proj_${scopedProject.id}`,
        title: 'Project workspace ready',
        subtitle: `${scopedProject.name} · ${scopedVersions.length} version${scopedVersions.length === 1 ? '' : 's'}`,
        time: new Date(scopedProject.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        onClick: () => onNavigate('projects'),
      });
    } else if (projects[0]) {
      items.push({
        id: `act_all_proj`,
        title: `${projects.length} active project${projects.length === 1 ? '' : 's'}`,
        subtitle: `${scopedVersions.length} registered agent version${scopedVersions.length === 1 ? '' : 's'}`,
        time: 'Live',
        onClick: () => onNavigate('projects'),
      });
    }
    return items.slice(0, 3);
  }, [
    latestRun,
    scopedTraces.length,
    stats.regressionCount,
    scopedProject,
    projects,
    scopedVersions.length,
    isAllScope,
    onInspectRun,
    onNavigate,
  ]);

  const hasProjects = projects.length > 0;

  return (
    <div className="space-y-5">
      {/* Hero Banner */}
      <section className="relative rounded-2xl overflow-hidden border border-white/[0.08] bg-[#101216] min-h-[228px] flex items-center shadow-[0_20px_50px_-24px_rgba(0,0,0,0.85)]">
        {!heroImgFailed ? (
          <img
            src={heroCoreImg}
            alt="Valence AI agent verification core and connected evaluation nodes"
            referrerPolicy="no-referrer"
            decoding="async"
            onError={() => setHeroImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-right opacity-90"
          />
        ) : (
          <div
            className="absolute inset-0 bg-[radial-gradient(ellipse_at_75%_50%,rgba(255,255,255,0.08),transparent_60%)]"
            aria-hidden="true"
          />
        )}
        <div
          className="absolute inset-0 bg-gradient-to-r from-[#0E1013] via-[#0E1013]/92 via-48% to-[#0E1013]/25"
          aria-hidden="true"
        />

        <div className="relative z-10 px-5 py-6 sm:px-7 sm:py-7 md:px-9 md:py-8 max-w-xl space-y-3.5">
          <div className="space-y-1.5">
            <h1 className="text-2xl sm:text-3xl md:text-[34px] font-bold tracking-tight text-white leading-tight">
              Valence
            </h1>
            <p className="text-[15px] sm:text-[16px] md:text-[17px] font-medium text-[#E5E8EE]">
              Evaluate. Validate. Deploy with Confidence.
            </p>
          </div>
          <p className="text-[13px] sm:text-[13.5px] text-[#9DA5B4] leading-relaxed max-w-md">
            Structured AI agent testing, trace-to-test synthesis, isolated LLM-as-a-Judge scoring, and version regression assurance.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            {!hasProjects ? (
              <button
                type="button"
                data-tour-target="tour-create-project"
                onClick={() => onNavigate('projects')}
                className="btn-luxury inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-[13.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FolderPlus className="w-4 h-4" />
                <span>Create First Project</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onNavigate('runner')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white/[0.11] hover:bg-white/[0.17] text-white text-[13.5px] font-medium border border-white/[0.15] backdrop-blur-md transition-all whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Run Evaluation</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  data-tour-target="tour-create-project"
                  onClick={() => onNavigate('projects')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-transparent hover:bg-white/[0.06] text-[#C8CFD9] hover:text-white text-[13px] font-medium border border-white/[0.08] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                  <span>Manage Projects</span>
                </button>
                {scopedRuns.length >= 2 && (
                  <button
                    type="button"
                    onClick={() => onNavigate('comparisons')}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-transparent hover:bg-white/[0.06] text-[#C8CFD9] hover:text-white text-[13px] font-medium border border-white/[0.08] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <GitCompareArrows className="w-3.5 h-3.5" />
                    <span>Regressions ({stats.regressionCount})</span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </section>

      {/* Dashboard Project Scope Selector Bar */}
      {hasProjects && (
        <section
          aria-label="Dashboard project scope"
          className="flex flex-wrap items-center justify-between gap-3 px-1"
        >
          <div className="flex items-center gap-2.5 min-w-0 text-[13px]">
            {isAllScope ? (
              <>
                <Layers className="w-4 h-4 text-[#9BA3B2] shrink-0" />
                <span className="font-semibold text-white whitespace-nowrap">
                  All Projects Live Overview
                </span>
                <span aria-hidden="true" className="text-[#565E6D]">·</span>
                <span className="text-[#8E96A5] font-mono tabular-nums text-[12px] truncate">
                  {projects.length} {projects.length === 1 ? 'project' : 'projects'} · {scopedRuns.length}{' '}
                  {scopedRuns.length === 1 ? 'run' : 'runs'}
                </span>
              </>
            ) : (
              <>
                <FolderKanban className="w-4 h-4 text-[#9BA3B2] shrink-0" />
                <span className="font-semibold text-white truncate max-w-[260px]">
                  {scopedProject.name}
                </span>
                <span aria-hidden="true" className="text-[#565E6D]">·</span>
                <span className="text-[#8E96A5] text-[12px] truncate">
                  {DOMAIN_LABELS[scopedProject.domain]}
                </span>
                <span aria-hidden="true" className="text-[#565E6D] hidden sm:inline">·</span>
                <span className="text-[#8E96A5] font-mono tabular-nums text-[12px] hidden sm:inline">
                  {scopedVersions.length}v
                </span>
              </>
            )}
          </div>

          {projects.length <= 4 ? (
            <div
              role="tablist"
              aria-label="Filter dashboard by project"
              className="flex items-center gap-1 p-1 rounded-xl bg-[#14171B] border border-white/[0.07] overflow-x-auto max-w-full"
            >
              <button
                type="button"
                role="tab"
                aria-selected={isAllScope}
                onClick={() => onChangeScope('all')}
                className={`px-3 py-1.5 rounded-lg text-[12px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isAllScope
                    ? 'bg-white/[0.11] text-white'
                    : 'text-[#8E96A5] hover:text-white'
                }`}
              >
                All Projects
              </button>
              {projects.map((proj) => {
                const selected = !isAllScope && scopedProject.id === proj.id;
                return (
                  <button
                    key={proj.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => onChangeScope(proj.id)}
                    className={`px-3 py-1.5 rounded-lg text-[12px] font-medium transition-colors whitespace-nowrap shrink-0 max-w-[170px] truncate cursor-pointer ${
                      selected
                        ? 'bg-white/[0.11] text-white'
                        : 'text-[#8E96A5] hover:text-white'
                    }`}
                  >
                    {proj.name}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onChangeScope('all')}
                className={`px-3 py-1.5 rounded-lg text-[12px] font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isAllScope
                    ? 'bg-white/[0.11] text-white border-white/[0.14]'
                    : 'bg-[#14171B] text-[#8E96A5] hover:text-white border-white/[0.07]'
                }`}
              >
                All Projects ({projects.length})
              </button>
              <select
                aria-label="Select dashboard project scope"
                value={isAllScope ? 'all' : scopedProject.id}
                onChange={(e) => onChangeScope(e.target.value)}
                className="rounded-lg bg-[#14171B] border border-white/[0.08] px-3 py-1.5 text-[12.5px] text-white max-w-[220px] focus:outline-none focus:border-white/25 cursor-pointer"
              >
                <option value="all">All Projects (Live Portfolio)</option>
                {projects.map((proj) => (
                  <option key={proj.id} value={proj.id}>
                    {proj.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </section>
      )}

      {/* 5-KPI Row (Clean Zero State until Real Runs Execute) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3.5">
        {/* KPI 1: Overall Quality Score */}
        <div className="surface-panel rounded-xl px-3.5 py-3.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-white/[0.05] border border-white/[0.07] flex flex-col items-center justify-center shrink-0">
              <Trophy className="w-4 h-4 text-[#D1D5DB]" />
              <span className="text-[9.5px] font-mono text-[#9CA3AF] mt-0.5 tabular-nums">
                {isAllScope
                  ? `${stats.projectsWithRuns}/${projects.length}`
                  : scopedRuns.length >= 2
                    ? stats.scoreDelta >= 0
                      ? `+${stats.scoreDelta}%`
                      : `${stats.scoreDelta}%`
                    : '—'}
              </span>
            </div>
            <div className="min-w-0">
              <div className="text-[20px] font-bold text-white leading-tight font-mono tabular-nums">
                {latestRun ? (
                  <AnimatedNumber
                    value={stats.overallScore}
                    decimals={1}
                    suffix="%"
                    resetKey={dashboardScope}
                    disableAnimation={disableAnimations}
                  />
                ) : (
                  '—'
                )}
              </div>
              <div className="text-[11px] text-[#8E96A5] truncate">
                {isAllScope ? 'Avg Quality' : 'Quality Score'}
              </div>
            </div>
          </div>
          {sparkData.length >= 2 && (
            <div className="w-12 h-9 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={sparkData} margin={{ top: 3, right: 2, left: 2, bottom: 3 }}>
                  <YAxis hide domain={[0, 100]} />
                  <Line type="monotone" dataKey="score" stroke="#D1D5DB" strokeWidth={1.6} dot={false} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* KPI 2: Total Runs */}
        <div className="surface-panel rounded-xl px-3.5 py-3.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-white/[0.05] border border-white/[0.07] flex flex-col items-center justify-center shrink-0">
              <Play className="w-3.5 h-3.5 text-[#D1D5DB]" />
              <span className="text-[9.5px] font-mono text-[#9CA3AF] mt-0.5 tabular-nums">
                {scopedVersions.length}v
              </span>
            </div>
            <div className="min-w-0">
              <div className="text-[20px] font-bold text-white leading-tight font-mono tabular-nums">
                <AnimatedNumber value={stats.totalRuns} resetKey={dashboardScope} disableAnimation={disableAnimations} />
              </div>
              <div className="text-[11px] text-[#8E96A5] truncate">Total Runs</div>
            </div>
          </div>
          {sparkData.length >= 2 && (
            <div className="w-12 h-9 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={sparkData} margin={{ top: 3, right: 2, left: 2, bottom: 3 }}>
                  <YAxis hide domain={[0, 'dataMax']} />
                  <Line type="monotone" dataKey="runs" stroke="#9CA3AF" strokeWidth={1.6} dot={false} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* KPI 3: Test Cases */}
        <div className="surface-panel rounded-xl px-3.5 py-3.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-white/[0.05] border border-white/[0.07] flex flex-col items-center justify-center shrink-0">
              <Layers className="w-4 h-4 text-[#D1D5DB]" />
              <span className="text-[9.5px] font-mono text-[#9CA3AF] mt-0.5 tabular-nums">
                {scopedTraces.length}t
              </span>
            </div>
            <div className="min-w-0">
              <div className="text-[20px] font-bold text-white leading-tight font-mono tabular-nums">
                <AnimatedNumber value={stats.totalTests} resetKey={dashboardScope} disableAnimation={disableAnimations} />
              </div>
              <div className="text-[11px] text-[#8E96A5] truncate">Test Cases</div>
            </div>
          </div>
          {sparkData.length >= 2 && (
            <div className="w-12 h-9 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={sparkData} margin={{ top: 3, right: 2, left: 2, bottom: 3 }}>
                  <YAxis hide domain={[0, sparkMaxTests]} />
                  <Line type="monotone" dataKey="tests" stroke="#9CA3AF" strokeWidth={1.6} dot={false} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* KPI 4: Passed */}
        <div className="surface-panel rounded-xl px-3.5 py-3.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-emerald-500/[0.09] border border-emerald-500/20 flex flex-col items-center justify-center shrink-0">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <span className="text-[9.5px] font-mono text-emerald-400 mt-0.5 tabular-nums">
                {isAllScope
                  ? `${stats.aggregatePassRate}%`
                  : latestRun
                    ? `${latestRun.passRate.toFixed(0)}%`
                    : '0%'}
              </span>
            </div>
            <div className="min-w-0">
              <div className="text-[20px] font-bold text-white leading-tight font-mono tabular-nums">
                <AnimatedNumber value={stats.totalPassed} resetKey={dashboardScope} disableAnimation={disableAnimations} />
              </div>
              <div className="text-[11px] text-[#8E96A5] truncate">Passed Checks</div>
            </div>
          </div>
          {sparkData.length >= 2 && (
            <div className="w-12 h-9 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={sparkData} margin={{ top: 3, right: 2, left: 2, bottom: 3 }}>
                  <YAxis hide domain={[0, sparkMaxChecks]} />
                  <Line type="monotone" dataKey="passed" stroke="#10B981" strokeWidth={1.6} dot={false} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* KPI 5: Failed & Regressions */}
        <div className="surface-panel rounded-xl px-3.5 py-3.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-red-500/[0.09] border border-red-500/20 flex flex-col items-center justify-center shrink-0">
              <XCircle className="w-4 h-4 text-red-400" />
              <span className="text-[9.5px] font-mono text-red-400 mt-0.5 tabular-nums">
                {stats.regressionCount} reg
              </span>
            </div>
            <div className="min-w-0">
              <div className="text-[20px] font-bold text-white leading-tight font-mono tabular-nums">
                <AnimatedNumber value={stats.totalFailed} resetKey={dashboardScope} disableAnimation={disableAnimations} />
              </div>
              <div className="text-[11px] text-[#8E96A5] truncate">Failed Checks</div>
            </div>
          </div>
          {sparkData.length >= 2 && (
            <div className="w-12 h-9 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={sparkData} margin={{ top: 3, right: 2, left: 2, bottom: 3 }}>
                  <YAxis hide domain={[0, sparkMaxChecks]} />
                  <Line type="monotone" dataKey="failed" stroke="#EF4444" strokeWidth={1.6} dot={false} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </section>

      {/* Middle Analytics Grid */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Performance Overview */}
        <div className="surface-panel rounded-xl p-5 xl:col-span-5 flex flex-col">
          <div className="flex items-center justify-between gap-4 mb-4">
            <h2 className="text-[15px] font-semibold text-white">Performance Overview</h2>
            {trendData.length > 0 && (
              <div className="flex items-center gap-4 text-[11.5px] text-[#9BA3B2]">
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#F3F4F6] inline-block" />
                  Quality Score
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block" />
                  Pass Rate
                </span>
              </div>
            )}
          </div>
          {trendData.length === 0 ? (
            <div className="h-[210px] flex flex-col items-center justify-center text-center px-4">
              <div className="text-[13.5px] font-medium text-[#D1D5DB]">
                {scopedProject
                  ? `No performance trend for ${scopedProject.name}`
                  : 'No performance trend yet'}
              </div>
              <p className="text-[12px] text-[#7E8696] mt-1 max-w-xs">
                Run evaluations across your agent versions to chart pass rate and quality scores over time.
              </p>
            </div>
          ) : (
            <div className="h-[210px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trendData} margin={{ top: 8, right: 14, left: -14, bottom: 4 }}>
                  <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                  <XAxis
                    dataKey="label"
                    stroke="#6E7685"
                    tick={{ fill: '#8B93A3', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    padding={{ left: 10, right: 10 }}
                  />
                  <YAxis
                    domain={[0, 100]}
                    ticks={[0, 25, 50, 75, 100]}
                    tickFormatter={(v) => `${v}%`}
                    stroke="#6E7685"
                    tick={{ fill: '#8B93A3', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#15181C',
                      border: '1px solid rgba(255,255,255,0.12)',
                      borderRadius: '10px',
                      fontSize: '12px',
                      color: '#F5F7FA',
                    }}
                    labelFormatter={(_, payload) => payload?.[0]?.payload?.fullLabel ?? ''}
                    formatter={(value, name, item) => {
                      const num = `${Number(value ?? 0).toFixed(1)}%`;
                      if (name === 'Pass Rate' && item?.payload) {
                        const { passedCount, totalExecuted } = item.payload as {
                          passedCount: number;
                          totalExecuted: number;
                        };
                        return [`${num} (${passedCount}/${totalExecuted} passed)`, name];
                      }
                      return [num, name];
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="qualityScore"
                    name="Quality Score"
                    stroke="#F3F4F6"
                    strokeWidth={2}
                    dot={{ r: 3.5, fill: '#F3F4F6', strokeWidth: 0 }}
                    activeDot={{ r: 5, fill: '#FFFFFF' }}
                    isAnimationActive={!disableAnimations}
                  />
                  <Line
                    type="monotone"
                    dataKey="passRate"
                    name="Pass Rate"
                    stroke="#34D399"
                    strokeWidth={2}
                    dot={{ r: 3.5, fill: '#34D399', strokeWidth: 0 }}
                    activeDot={{ r: 5, fill: '#34D399' }}
                    isAnimationActive={!disableAnimations}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Category Breakdown */}
        <div className="surface-panel rounded-xl p-5 xl:col-span-4 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-[15px] font-semibold text-white">Category Breakdown</h2>
            <span className="text-[11.5px] text-[#7E8696] font-mono">
              {isAllScope
                ? stats.projectsWithRuns > 0
                  ? `${stats.projectsWithRuns} active`
                  : '—'
                : latestRun?.agentVersionTag ?? '—'}
            </span>
          </div>
          {categoryBreakdown.length === 0 ? (
            <div className="flex-1 min-h-[180px] flex flex-col items-center justify-center text-center px-4">
              <div className="text-[13.5px] font-medium text-[#D1D5DB]">Awaiting evaluation results</div>
              <p className="text-[12px] text-[#7E8696] mt-1 max-w-[230px]">
                Category scores for correctness, safety, privacy, and instruction following appear after your first run.
              </p>
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row items-center gap-5 flex-1">
              {/* True 0–100% Proportional Radial Gauge */}
              <div className="relative w-[152px] h-[152px] shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={overallGaugeData}
                      dataKey="value"
                      nameKey="name"
                      startAngle={90}
                      endAngle={-270}
                      innerRadius={50}
                      outerRadius={68}
                      cornerRadius={4}
                      paddingAngle={
                        stats.overallScore > 0 && stats.overallScore < 100 ? 2 : 0
                      }
                      stroke="none"
                      isAnimationActive={false}
                    >
                      {overallGaugeData.map((slice) => (
                        <Cell
                          key={slice.name}
                          fill={
                            slice.isFill
                              ? scoreToneColor(stats.overallScore)
                              : 'rgba(255,255,255,0.08)'
                          }
                        />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#15181C',
                        border: '1px solid rgba(255,255,255,0.12)',
                        borderRadius: '8px',
                        fontSize: '12px',
                        color: '#F5F7FA',
                      }}
                      formatter={(v) => [`${Number(v ?? 0).toFixed(1)}%`]}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="text-[20px] font-bold text-white font-mono tabular-nums">
                    <AnimatedNumber
                      value={stats.overallScore}
                      decimals={1}
                      suffix="%"
                      resetKey={dashboardScope}
                      disableAnimation={disableAnimations}
                    />
                  </span>
                  <span className="text-[11px] text-[#8E96A5]">
                    {isAllScope ? 'Portfolio' : 'Overall'}
                  </span>
                </div>
              </div>

              {/* Accurate 0–100% Per-Category Score Bars */}
              <div className="w-full sm:flex-1 space-y-3 min-w-0">
                {categoryBreakdown.map((cat) => {
                  const tone = scoreToneColor(cat.score);
                  const widthPct = Math.max(0, Math.min(100, cat.score));
                  return (
                    <div key={cat.category} className="space-y-1.5">
                      <div className="flex items-center justify-between text-[12px] gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: tone }}
                          />
                          <span className="text-[#D5DBE5] truncate font-medium">{cat.name}</span>
                          <span className="text-[10.5px] font-mono tabular-nums text-[#737C8C] shrink-0">
                            {cat.passed}/{cat.total}
                          </span>
                        </div>
                        <span className="font-mono tabular-nums text-white font-semibold shrink-0">
                          {cat.score.toFixed(1)}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-white/[0.07] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${widthPct}%`,
                            backgroundColor: tone,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Recent Activity */}
        <div className="surface-panel rounded-xl p-5 xl:col-span-3 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-[15px] font-semibold text-white">Recent Activity</h2>
            {activityFeed.length > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('results')}
                className="text-[12px] text-[#9BA3B2] hover:text-white transition-colors inline-flex items-center gap-1 cursor-pointer"
              >
                <span>View All</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            )}
          </div>
          {activityFeed.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-6 px-2">
              <div className="text-[13px] font-medium text-[#D1D5DB]">Fresh workspace</div>
              <p className="text-[12px] text-[#7E8696] mt-1">
                Create a project or upload traces to begin tracking activity.
              </p>
            </div>
          ) : (
            <div className="space-y-4 flex-1">
              {activityFeed.map((item, idx) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={item.onClick}
                  className="w-full text-left flex items-start gap-3 group cursor-pointer"
                >
                  <div className="flex flex-col items-center pt-1.5 shrink-0">
                    <span className="w-2 h-2 rounded-full bg-[#D1D5DB] group-hover:bg-white transition-colors" />
                    {idx < activityFeed.length - 1 && (
                      <span className="w-px h-8 bg-white/[0.08] mt-1" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[13px] font-medium text-[#ECEFF4] group-hover:text-white truncate">
                        {item.title}
                      </span>
                      <span className="text-[11px] text-[#737C8C] whitespace-nowrap shrink-0">
                        {item.time}
                      </span>
                    </div>
                    <p className="text-[12px] text-[#8B93A3] truncate mt-0.5">{item.subtitle}</p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Bottom Operational Row: Recent Evaluations Table + Top Issues */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Recent Evaluations */}
        <div className="surface-panel rounded-xl p-5 xl:col-span-8">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-[15px] font-semibold text-white">Recent Evaluations</h2>
            {sortedRuns.length > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('results')}
                className="text-[12px] text-[#9BA3B2] hover:text-white transition-colors inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Open Results</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            )}
          </div>

          {sortedRuns.length === 0 ? (
            <div className="py-10 text-center space-y-3">
              <div className="text-[13.5px] font-medium text-[#D1D5DB]">
                {scopedProject
                  ? `No evaluation runs recorded for "${scopedProject.name}" yet`
                  : 'No evaluation runs recorded yet'}
              </div>
              <p className="text-[12.5px] text-[#7E8696] max-w-md mx-auto">
                {scopedProject
                  ? `Add test cases for ${scopedProject.name} and execute a suite in the Scenario Runner to see results here.`
                  : 'Once you create a project, add test cases, and execute a suite in the Scenario Runner, every run appears here.'}
              </p>
              <button
                type="button"
                onClick={() => onNavigate(hasProjects ? 'runner' : 'projects')}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.13] border border-white/[0.10] text-[12.5px] font-medium text-white transition-colors cursor-pointer"
              >
                <span>{hasProjects ? 'Open Scenario Runner' : 'Create Your First Project'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/[0.07] text-[11.5px] font-medium text-[#7E8696]">
                    <th className="pb-2.5 pr-4">Project & Run</th>
                    <th className="pb-2.5 pr-4">Version</th>
                    <th className="pb-2.5 pr-4 text-right">Score</th>
                    <th className="pb-2.5 pr-4">Status</th>
                    <th className="pb-2.5 pr-4 text-right">Avg Latency</th>
                    <th className="pb-2.5 text-right">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05] text-[13px]">
                  {sortedRuns.slice(0, 6).map((run) => {
                    const passedRun = run.failedCount === 0 && run.errorCount === 0;
                    return (
                      <tr
                        key={run.id}
                        onClick={() => onInspectRun(run.id, run.projectId)}
                        className="hover:bg-white/[0.03] transition-colors cursor-pointer"
                      >
                        <td className="py-3 pr-4">
                          <div className="font-medium text-white">{projectNameById(run.projectId)}</div>
                          <div className="text-[11.5px] text-[#7E8696]">{run.runLabel}</div>
                        </td>
                        <td className="py-3 pr-4 font-mono text-[12.5px] text-[#C8CFD9]">
                          {run.agentVersionTag}
                        </td>
                        <td className="py-3 pr-4 text-right font-mono tabular-nums font-semibold text-white">
                          {run.overallScore.toFixed(1)}%
                        </td>
                        <td className="py-3 pr-4">
                          {passedRun ? (
                            <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-emerald-400">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Passed</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-red-400">
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Failed ({run.failedCount})</span>
                            </span>
                          )}
                        </td>
                        <td className="py-3 pr-4 text-right font-mono tabular-nums text-[12px] text-[#9BA3B2]">
                          {formatLatency(run.avgLatencyMs)}
                        </td>
                        <td className="py-3 text-right font-mono tabular-nums text-[12px] text-[#7E8696] whitespace-nowrap">
                          {new Date(run.createdAt).toLocaleDateString('en-US', {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          })}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Top Issues */}
        <div className="surface-panel rounded-xl p-5 xl:col-span-4 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-[15px] font-semibold text-white">Top Issues</h2>
            {topIssues.length > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('results')}
                className="text-[12px] text-[#9BA3B2] hover:text-white transition-colors inline-flex items-center gap-1 cursor-pointer"
              >
                <span>View All</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            )}
          </div>

          {scopedResults.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-6 text-[#8E96A5]">
              <div className="text-[13px] text-[#D1D5DB] font-medium">No issues detected</div>
              <p className="text-[12px] text-[#7E8696] mt-1 max-w-[220px]">
                Policy breaches, prompt injections, and safety failures will be grouped here automatically.
              </p>
            </div>
          ) : topIssues.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-6 text-[#8E96A5]">
              <CheckCircle2 className="w-6 h-6 text-emerald-400 mb-2" />
              <div className="text-[13px] text-white font-medium">Zero open failures</div>
              <p className="text-[12px] mt-1">All executed scenarios passed policy checks.</p>
            </div>
          ) : (
            <div className="space-y-4 flex-1">
              {topIssues.map((issue) => (
                <button
                  key={issue.label}
                  type="button"
                  onClick={() => onInspectResult(issue.sample)}
                  className="w-full text-left group space-y-1.5 cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2 text-[12.5px]">
                    <div className="flex items-center gap-2 min-w-0">
                      {issue.severity === 'critical' ? (
                        <ShieldAlert className="w-3.5 h-3.5 text-red-400 shrink-0" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      )}
                      <span className="text-[#E5E8EE] group-hover:text-white truncate font-medium">
                        {issue.label}
                      </span>
                    </div>
                    <span className="text-[11.5px] font-mono tabular-nums text-[#8B93A3] shrink-0">
                      {issue.count} {issue.count === 1 ? 'case' : 'cases'} · {issue.pct}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-white/[0.06] rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        issue.severity === 'critical' ? 'bg-red-400/80' : 'bg-amber-400/75'
                      }`}
                      style={{ width: `${Math.max(4, issue.pct)}%` }}
                    />
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
});

DashboardView.displayName = 'DashboardView';
