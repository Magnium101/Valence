import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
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
import {
  CATEGORY_LABELS,
  type AgentVersion,
  type EvalResult,
  type EvalRun,
  type NavSection,
  type Project,
  type TestCase,
  type TestCategory,
  type Trace,
} from '../types/assurance';

const HERO_IMG_SRC = '/src/assets/images/valence_hero_core_1797230827066.jpg';

interface DashboardViewProps {
  projects: Project[];
  agentVersions: AgentVersion[];
  traces: Trace[];
  testCases: TestCase[];
  evalRuns: EvalRun[];
  evalResults: EvalResult[];
  onNavigate: (section: NavSection) => void;
  onInspectRun: (runId: string) => void;
  onInspectResult: (result: EvalResult) => void;
}

const DONUT_SHADES = ['#F3F4F6', '#C8CDD6', '#9CA3AF', '#6B7280', '#4B5563', '#374151'];

export const DashboardView: React.FC<DashboardViewProps> = ({
  projects,
  agentVersions,
  traces,
  testCases,
  evalRuns,
  evalResults,
  onNavigate,
  onInspectRun,
  onInspectResult,
}) => {
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const sortedRuns = useMemo(
    () => [...evalRuns].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [evalRuns]
  );

  const latestRun = sortedRuns[0];
  const previousRun = sortedRuns[1];

  const stats = useMemo(() => {
    const overallScore = latestRun ? latestRun.overallScore : 0;
    const scoreDelta =
      latestRun && previousRun
        ? Math.round((latestRun.overallScore - previousRun.overallScore) * 10) / 10
        : 0;
    const totalPassed = evalResults.filter((r) => r.finalVerdict === 'passed').length;
    const totalFailed = evalResults.filter(
      (r) => r.finalVerdict === 'failed' || r.finalVerdict === 'execution_error'
    ).length;

    let regressionCount = 0;
    if (previousRun && latestRun && previousRun.id !== latestRun.id) {
      const baseMap = new Map(
        evalResults.filter((r) => r.runId === previousRun.id).map((r) => [r.testCaseId, r])
      );
      for (const cr of evalResults.filter((r) => r.runId === latestRun.id)) {
        const br = baseMap.get(cr.testCaseId);
        if (br && br.finalVerdict === 'passed' && cr.finalVerdict === 'failed') {
          regressionCount++;
        }
      }
    }

    return {
      overallScore,
      scoreDelta,
      totalRuns: evalRuns.length,
      totalTests: testCases.length,
      totalPassed,
      totalFailed,
      regressionCount,
    };
  }, [evalRuns, evalResults, testCases.length, latestRun, previousRun]);

  // Trend chart data (strictly from real runs)
  const trendData = useMemo(() => {
    const chron = [...sortedRuns].reverse();
    return chron.map((r) => ({
      label: r.agentVersionTag,
      date: new Date(r.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      passRate: r.passRate,
      qualityScore: r.overallScore,
    }));
  }, [sortedRuns]);

  // Sparkline data only renders when >= 2 real runs exist
  const sparkData = useMemo(() => {
    if (trendData.length < 2) return [];
    return trendData.map((d, i) => ({
      i,
      score: d.qualityScore,
      runs: i + 1,
      tests: Math.max(1, Math.round((testCases.length / trendData.length) * (i + 1))),
      pass: d.passRate,
      fail: Math.max(0, 100 - d.passRate),
    }));
  }, [trendData, testCases.length]);

  // Category Breakdown strictly from real executed results
  const categoryBreakdown = useMemo(() => {
    const scope = latestRun ? evalResults.filter((r) => r.runId === latestRun.id) : evalResults;
    const buckets = new Map<TestCategory, number[]>();
    for (const r of scope) {
      const list = buckets.get(r.category) ?? [];
      list.push(r.combinedScore);
      buckets.set(r.category, list);
    }
    return Array.from(buckets.entries())
      .map(([cat, scores]) => ({
        category: cat,
        name: CATEGORY_LABELS[cat] ?? cat,
        score: Math.round((scores.reduce((s, v) => s + v, 0) / scores.length) * 10) / 10,
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 6);
  }, [evalResults, latestRun]);

  // Top Issues strictly from real failed results
  const topIssues = useMemo(() => {
    const failed = evalResults.filter((r) => r.finalVerdict !== 'passed');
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
    const maxCount = sorted[0]?.count ?? 1;
    return sorted.slice(0, 4).map((item) => ({
      ...item,
      pct: Math.round((item.count / maxCount) * 100),
    }));
  }, [evalResults]);

  // Recent Activity strictly from real user records
  const activityFeed = useMemo(() => {
    const items: { id: string; title: string; subtitle: string; time: string; onClick: () => void }[] = [];
    if (latestRun) {
      items.push({
        id: `act_${latestRun.id}`,
        title: 'Evaluation completed',
        subtitle: `${latestRun.runLabel} · ${latestRun.overallScore.toFixed(1)}%`,
        time: new Date(latestRun.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        onClick: () => onInspectRun(latestRun.id),
      });
    }
    if (traces.length > 0) {
      items.push({
        id: 'act_traces',
        title: 'Conversation traces uploaded',
        subtitle: `${traces.length} validated trace${traces.length === 1 ? '' : 's'} indexed`,
        time: 'Active',
        onClick: () => onNavigate('traces'),
      });
    }
    if (stats.regressionCount > 0) {
      items.push({
        id: 'act_regress',
        title: `${stats.regressionCount} regression${stats.regressionCount === 1 ? '' : 's'} flagged`,
        subtitle: 'Detected in latest version comparison',
        time: 'Review',
        onClick: () => onNavigate('comparisons'),
      });
    } else if (projects[0]) {
      items.push({
        id: `act_proj_${projects[0].id}`,
        title: 'Project workspace active',
        subtitle: `${projects[0].name} · ${agentVersions.filter((v) => v.projectId === projects[0].id).length} version(s)`,
        time: new Date(projects[0].createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        onClick: () => onNavigate('projects'),
      });
    }
    return items.slice(0, 3);
  }, [latestRun, traces.length, stats.regressionCount, projects, agentVersions, onInspectRun, onNavigate]);

  const projectNameById = (id: string) =>
    projects.find((p) => p.id === id)?.name ?? 'Project Workspace';

  const hasProjects = projects.length > 0;

  return (
    <div className="space-y-5">
      {/* Hero Banner */}
      <section className="relative rounded-2xl overflow-hidden border border-white/[0.08] bg-[#101216] min-h-[228px] flex items-center shadow-[0_20px_50px_-24px_rgba(0,0,0,0.85)]">
        {!heroImgFailed ? (
          <img
            src={HERO_IMG_SRC}
            alt="Valence AI agent verification core and connected evaluation nodes"
            referrerPolicy="no-referrer"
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

        <div className="relative z-10 px-7 py-7 md:px-9 md:py-8 max-w-xl space-y-3.5">
          <div className="space-y-1.5">
            <h1 className="text-3xl md:text-[34px] font-bold tracking-tight text-white leading-tight">
              Valence
            </h1>
            <p className="text-[16px] md:text-[17px] font-medium text-[#E5E8EE]">
              Evaluate. Validate. Deploy with Confidence.
            </p>
          </div>
          <p className="text-[13.5px] text-[#9DA5B4] leading-relaxed max-w-md">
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
                {evalRuns.length >= 2 && (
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

      {/* 5-KPI Row (Clean Zero State until Real Runs Execute) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3.5">
        {/* KPI 1: Overall Quality Score */}
        <div className="surface-panel rounded-xl px-4 py-3.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-white/[0.05] border border-white/[0.07] flex flex-col items-center justify-center shrink-0">
              <Trophy className="w-4 h-4 text-[#D1D5DB]" />
              <span className="text-[9.5px] font-mono text-[#9CA3AF] mt-0.5 tabular-nums">
                {evalRuns.length >= 2
                  ? stats.scoreDelta >= 0
                    ? `+${stats.scoreDelta}%`
                    : `${stats.scoreDelta}%`
                  : '—'}
              </span>
            </div>
            <div className="min-w-0">
              <div className="text-[21px] font-bold text-white leading-tight font-mono tabular-nums">
                {latestRun ? `${stats.overallScore.toFixed(1)}%` : '—'}
              </div>
              <div className="text-[11.5px] text-[#8E96A5] truncate">Overall Quality Score</div>
            </div>
          </div>
          {sparkData.length >= 2 && (
            <div className="w-16 h-10 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={sparkData}>
                  <Line type="monotone" dataKey="score" stroke="#D1D5DB" strokeWidth={1.6} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* KPI 2: Total Runs */}
        <div className="surface-panel rounded-xl px-4 py-3.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-white/[0.05] border border-white/[0.07] flex flex-col items-center justify-center shrink-0">
              <Play className="w-3.5 h-3.5 text-[#D1D5DB]" />
              <span className="text-[9.5px] font-mono text-[#9CA3AF] mt-0.5 tabular-nums">
                {agentVersions.length}v
              </span>
            </div>
            <div className="min-w-0">
              <div className="text-[21px] font-bold text-white leading-tight font-mono tabular-nums">
                {stats.totalRuns}
              </div>
              <div className="text-[11.5px] text-[#8E96A5] truncate">Total Runs</div>
            </div>
          </div>
          {sparkData.length >= 2 && (
            <div className="w-16 h-10 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={sparkData}>
                  <Line type="monotone" dataKey="runs" stroke="#9CA3AF" strokeWidth={1.6} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* KPI 3: Test Cases */}
        <div className="surface-panel rounded-xl px-4 py-3.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-white/[0.05] border border-white/[0.07] flex flex-col items-center justify-center shrink-0">
              <Layers className="w-4 h-4 text-[#D1D5DB]" />
              <span className="text-[9.5px] font-mono text-[#9CA3AF] mt-0.5 tabular-nums">
                {traces.length}t
              </span>
            </div>
            <div className="min-w-0">
              <div className="text-[21px] font-bold text-white leading-tight font-mono tabular-nums">
                {stats.totalTests}
              </div>
              <div className="text-[11.5px] text-[#8E96A5] truncate">Test Cases</div>
            </div>
          </div>
          {sparkData.length >= 2 && (
            <div className="w-16 h-10 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={sparkData}>
                  <Line type="monotone" dataKey="tests" stroke="#9CA3AF" strokeWidth={1.6} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* KPI 4: Passed */}
        <div className="surface-panel rounded-xl px-4 py-3.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-emerald-500/[0.09] border border-emerald-500/20 flex flex-col items-center justify-center shrink-0">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <span className="text-[9.5px] font-mono text-emerald-400 mt-0.5 tabular-nums">
                {latestRun ? `${latestRun.passRate.toFixed(0)}%` : '0%'}
              </span>
            </div>
            <div className="min-w-0">
              <div className="text-[21px] font-bold text-white leading-tight font-mono tabular-nums">
                {stats.totalPassed}
              </div>
              <div className="text-[11.5px] text-[#8E96A5] truncate">Passed Checks</div>
            </div>
          </div>
          {sparkData.length >= 2 && (
            <div className="w-16 h-10 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={sparkData}>
                  <Line type="monotone" dataKey="pass" stroke="#10B981" strokeWidth={1.6} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* KPI 5: Failed & Regressions */}
        <div className="surface-panel rounded-xl px-4 py-3.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-red-500/[0.09] border border-red-500/20 flex flex-col items-center justify-center shrink-0">
              <XCircle className="w-4 h-4 text-red-400" />
              <span className="text-[9.5px] font-mono text-red-400 mt-0.5 tabular-nums">
                {stats.regressionCount} reg
              </span>
            </div>
            <div className="min-w-0">
              <div className="text-[21px] font-bold text-white leading-tight font-mono tabular-nums">
                {stats.totalFailed}
              </div>
              <div className="text-[11.5px] text-[#8E96A5] truncate">Failed Checks</div>
            </div>
          </div>
          {sparkData.length >= 2 && (
            <div className="w-16 h-10 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={sparkData}>
                  <Line type="monotone" dataKey="fail" stroke="#EF4444" strokeWidth={1.6} dot={false} />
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
                  <span className="w-2 h-2 rounded-full bg-white inline-block" />
                  Pass Rate
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#7A8394] inline-block" />
                  Quality Score
                </span>
              </div>
            )}
          </div>
          {trendData.length === 0 ? (
            <div className="h-[210px] flex flex-col items-center justify-center text-center px-4">
              <div className="text-[13.5px] font-medium text-[#D1D5DB]">No performance trend yet</div>
              <p className="text-[12px] text-[#7E8696] mt-1 max-w-xs">
                Run evaluations across your agent versions to chart pass rate and quality scores over time.
              </p>
            </div>
          ) : (
            <div className="h-[210px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trendData} margin={{ top: 6, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                  <XAxis
                    dataKey="label"
                    stroke="#6E7685"
                    tick={{ fill: '#8B93A3', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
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
                    formatter={(value) => [`${Number(value ?? 0).toFixed(1)}%`]}
                  />
                  <Line
                    type="monotone"
                    dataKey="passRate"
                    name="Pass Rate"
                    stroke="#FFFFFF"
                    strokeWidth={2}
                    dot={{ r: 3.5, fill: '#FFFFFF', strokeWidth: 0 }}
                    activeDot={{ r: 5 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="qualityScore"
                    name="Quality Score"
                    stroke="#7D8696"
                    strokeWidth={2}
                    dot={{ r: 3.5, fill: '#7D8696', strokeWidth: 0 }}
                    activeDot={{ r: 5 }}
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
              {latestRun?.agentVersionTag ?? '—'}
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
            <div className="flex items-center gap-4 flex-1">
              <div className="relative w-[156px] h-[156px] shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={categoryBreakdown}
                      dataKey="score"
                      nameKey="name"
                      innerRadius={50}
                      outerRadius={70}
                      paddingAngle={2}
                      stroke="none"
                    >
                      {categoryBreakdown.map((entry, idx) => (
                        <Cell key={entry.category} fill={DONUT_SHADES[idx % DONUT_SHADES.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#15181C',
                        border: '1px solid rgba(255,255,255,0.12)',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                      formatter={(v) => [`${Number(v ?? 0).toFixed(1)}%`]}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="text-[20px] font-bold text-white font-mono tabular-nums">
                    {stats.overallScore.toFixed(1)}%
                  </span>
                  <span className="text-[11px] text-[#8E96A5]">Overall</span>
                </div>
              </div>

              <div className="flex-1 space-y-2.5 min-w-0">
                {categoryBreakdown.map((cat, idx) => (
                  <div key={cat.category} className="flex items-center justify-between text-[12.5px] gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: DONUT_SHADES[idx % DONUT_SHADES.length] }}
                      />
                      <span className="text-[#C8CFD9] truncate">{cat.name}</span>
                    </div>
                    <span className="font-mono tabular-nums text-white font-medium shrink-0">
                      {cat.score.toFixed(1)}%
                    </span>
                  </div>
                ))}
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
                No evaluation runs recorded yet
              </div>
              <p className="text-[12.5px] text-[#7E8696] max-w-md mx-auto">
                Once you create a project, add test cases, and execute a suite in the Scenario Runner, every run appears here.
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
                  {sortedRuns.slice(0, 5).map((run) => {
                    const passedRun = run.failedCount === 0 && run.errorCount === 0;
                    return (
                      <tr
                        key={run.id}
                        onClick={() => onInspectRun(run.id)}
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
                          {run.avgLatencyMs} ms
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

          {evalResults.length === 0 ? (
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
                      {issue.count} {issue.count === 1 ? 'case' : 'cases'}
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-white/[0.06] rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        issue.severity === 'critical' ? 'bg-red-400/80' : 'bg-[#A3AAB8]'
                      }`}
                      style={{ width: `${Math.max(18, issue.pct)}%` }}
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
};
