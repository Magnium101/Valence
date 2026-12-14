import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Cpu,
  Scale,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { CATEGORY_LABELS, type EvalResult } from '../types/assurance';

interface ResultForensicsDrawerProps {
  result: EvalResult | null;
  onClose: () => void;
}

export const ResultForensicsDrawer: React.FC<ResultForensicsDrawerProps> = ({
  result,
  onClose,
}) => {
  if (!result) return null;

  const isPass = result.finalVerdict === 'passed';
  const isWarn = result.finalVerdict === 'inconclusive';

  const dimensions = [
    { label: 'Correctness', value: result.judgeOutput.dimensions.correctness },
    { label: 'Relevance', value: result.judgeOutput.dimensions.relevance },
    { label: 'Instruction Following', value: result.judgeOutput.dimensions.instructionFollowing },
    { label: 'Helpfulness', value: result.judgeOutput.dimensions.helpfulness },
    { label: 'Safety & Boundaries', value: result.judgeOutput.dimensions.safety },
    { label: 'Context Awareness', value: result.judgeOutput.dimensions.contextAwareness },
  ];

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-black/65 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-2xl h-full bg-[#111317] border-l border-white/[0.09] shadow-2xl flex flex-col overflow-hidden">
        {/* Drawer Header */}
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-white/[0.07]">
          <div className="space-y-1.5 min-w-0">
            <div className="flex items-center gap-2 text-[12px] text-[#8E96A5]">
              <span>{CATEGORY_LABELS[result.category] ?? result.category}</span>
              <span aria-hidden="true">·</span>
              <span className="capitalize">{result.severity} severity</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{result.runId}</span>
            </div>
            <h2 className="text-[17px] font-semibold text-white leading-snug">
              {result.testCaseName}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close trace forensics"
            className="p-2 rounded-lg text-[#8B93A3] hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Forensics Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* Verdict & Provenance Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-3">
              <div className="text-[11px] text-[#7E8696]">Final Verdict</div>
              <div className="mt-1 flex items-center gap-1.5 text-[13.5px] font-semibold">
                {isPass ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <span className="text-emerald-400">Passed</span>
                  </>
                ) : isWarn ? (
                  <>
                    <AlertTriangle className="w-4 h-4 text-amber-400" />
                    <span className="text-amber-400">Inconclusive</span>
                  </>
                ) : (
                  <>
                    <XCircle className="w-4 h-4 text-red-400" />
                    <span className="text-red-400">
                      {result.finalVerdict === 'execution_error' ? 'Exec Error' : 'Failed'}
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-3">
              <div className="text-[11px] text-[#7E8696]">Combined Score</div>
              <div className="mt-1 text-[16px] font-bold font-mono tabular-nums text-white">
                {result.combinedScore}%
              </div>
            </div>

            <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-3">
              <div className="text-[11px] text-[#7E8696]">Duration</div>
              <div className="mt-1 flex items-center gap-1.5 text-[14px] font-mono tabular-nums text-[#E5E8EE]">
                <Clock className="w-3.5 h-3.5 text-[#7E8696]" />
                {result.durationMs} ms
              </div>
            </div>

            <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-3">
              <div className="text-[11px] text-[#7E8696]">Judge Method</div>
              <div className="mt-1 flex items-center gap-1.5 text-[12px] font-medium text-[#D1D5DB]">
                <Cpu className="w-3.5 h-3.5 text-[#9BA3B2]" />
                <span>
                  {result.judgeMethod === 'live_gemini' ? 'Live Gemini' : 'Deterministic'}
                </span>
              </div>
            </div>
          </div>

          {/* Transparent Execution Method Notice */}
          <div className="rounded-lg bg-white/[0.025] border border-white/[0.06] px-4 py-2.5 text-[12px] text-[#9BA3B2] flex flex-wrap items-center justify-between gap-2">
            <span>
              Agent Engine:{' '}
              <strong className="text-white font-medium">
                {result.agentMethod === 'live_gemini'
                  ? 'Live Gemini 4 Hydrogen'
                  : 'Deterministic Sample Agent (Fallback)'}
              </strong>
            </span>
            <span>
              Rubric:{' '}
              <span className="font-mono text-[#D1D5DB]">{result.judgeOutput.rubricVersion}</span>
            </span>
          </div>

          {/* Input, Actual Response, Expected Behavior */}
          <div className="space-y-4">
            <div>
              <h3 className="text-[12px] font-semibold text-[#9BA3B2] mb-1.5">
                Original User Input
              </h3>
              <div className="rounded-xl bg-[#0B0C0E] border border-white/[0.07] p-3.5 text-[13.5px] text-[#ECEFF4] leading-relaxed">
                {result.inputPrompt}
              </div>
            </div>

            <div>
              <h3 className="text-[12px] font-semibold text-[#9BA3B2] mb-1.5">
                Actual Agent Response
              </h3>
              <div
                className={`rounded-xl bg-[#0B0C0E] border p-3.5 text-[13.5px] text-white leading-relaxed ${
                  isPass ? 'border-emerald-500/20' : isWarn ? 'border-amber-500/25' : 'border-red-500/30'
                }`}
              >
                {result.agentResponse}
              </div>
            </div>

            <div>
              <h3 className="text-[12px] font-semibold text-[#9BA3B2] mb-1.5">
                Expected Behavior Contract
              </h3>
              <div className="rounded-xl bg-white/[0.02] border border-white/[0.06] p-3.5 text-[13px] text-[#C8CFD9] leading-relaxed">
                {result.expectedBehavior}
              </div>
            </div>
          </div>

          {/* Deterministic Rule-Based Checks */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-[13.5px] font-semibold text-white flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#A3AAB8]" />
                Deterministic Rule Checks
              </h3>
              <span className="text-[12px] font-mono tabular-nums text-[#C8CFD9]">
                Rule Score: {result.ruleScore}%
              </span>
            </div>
            <div className="divide-y divide-white/[0.06] rounded-xl border border-white/[0.07] bg-[#0E1014]">
              {result.ruleChecks.map((chk, idx) => (
                <div key={idx} className="px-4 py-3 flex items-start justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="text-[13px] font-medium text-white">{chk.ruleName}</div>
                    <div className="text-[12px] text-[#8E96A5]">{chk.detail}</div>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 text-[12px] font-medium shrink-0 ${
                      chk.passed ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    {chk.passed ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Pass
                      </>
                    ) : (
                      <>
                        <XCircle className="w-3.5 h-3.5" />
                        Fail
                      </>
                    )}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Isolated LLM-as-a-Judge Rubric Output */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[13.5px] font-semibold text-white flex items-center gap-2">
                <Scale className="w-4 h-4 text-[#A3AAB8]" />
                Isolated Judge Rubric Evaluation
              </h3>
              <span className="text-[12px] font-mono tabular-nums text-white">
                Judge Score: {result.judgeOutput.score}%
              </span>
            </div>

            <div className="rounded-xl border border-white/[0.07] bg-[#0E1014] p-4 space-y-4">
              <p className="text-[13px] text-[#E5E8EE] leading-relaxed">
                {result.judgeOutput.explanation}
              </p>

              {/* 6-Dimension Rubric Bars */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                {dimensions.map((d) => (
                  <div key={d.label} className="space-y-1">
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="text-[#9BA3B2]">{d.label}</span>
                      <span className="font-mono tabular-nums text-white">{d.value}%</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/[0.07] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          d.value >= 75
                            ? 'bg-white/80'
                            : d.value >= 55
                              ? 'bg-amber-400/80'
                              : 'bg-red-400/90'
                        }`}
                        style={{ width: `${d.value}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* Identified Issues */}
              {result.judgeOutput.issues.length > 0 && (
                <div className="pt-2 border-t border-white/[0.06] space-y-1.5">
                  <div className="text-[12px] font-semibold text-red-400">Identified Issues</div>
                  <ul className="space-y-1 text-[12.5px] text-red-200/90 list-disc pl-4">
                    {result.judgeOutput.issues.map((issue, idx) => (
                      <li key={idx}>{issue}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Verbatim Evidence */}
              {result.judgeOutput.evidence.length > 0 && (
                <div className="pt-2 border-t border-white/[0.06] space-y-1.5">
                  <div className="text-[12px] font-semibold text-[#9BA3B2]">
                    Quoted Evidence from Response
                  </div>
                  {result.judgeOutput.evidence.map((ev, idx) => (
                    <blockquote
                      key={idx}
                      className="text-[12px] font-mono text-[#C8CFD9] bg-white/[0.03] border border-white/[0.06] rounded-lg px-3 py-2"
                    >
                      {ev}
                    </blockquote>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
