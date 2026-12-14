import React from 'react';
import {
  CheckCircle2,
  Cloud,
  CloudOff,
  Cpu,
  Database,
  LogIn,
  LogOut,
  RotateCcw,
  ShieldCheck,
  UploadCloud,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { ExecutionMethod } from '../types/assurance';

interface SettingsViewProps {
  user: User | null;
  cloudSyncing: boolean;
  geminiConfigured: boolean;
  defaultExecutionMode: ExecutionMethod;
  onChangeDefaultMode: (mode: ExecutionMethod) => void;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onSyncDemoToCloud: () => Promise<void>;
  onResetLocalDemo: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  user,
  cloudSyncing,
  geminiConfigured,
  defaultExecutionMode,
  onChangeDefaultMode,
  onSignIn,
  onSignOut,
  onSyncDemoToCloud,
  onResetLocalDemo,
}) => {
  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold text-white">Settings & Cloud Sync</h1>
        <p className="text-[13.5px] text-[#8E96A5] mt-1">
          Manage Firebase Firestore synchronization, Google Authentication, and default evaluation engine preferences.
        </p>
      </div>

      {/* Firebase Cloud Persistence */}
      <div className="surface-panel rounded-xl p-6 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-white/[0.06] border border-white/[0.08] flex items-center justify-center shrink-0">
              {user ? (
                <Cloud className="w-5 h-5 text-emerald-400" />
              ) : (
                <CloudOff className="w-5 h-5 text-[#8E96A5]" />
              )}
            </div>
            <div>
              <h2 className="text-[15.5px] font-semibold text-white">
                Firebase Firestore Cloud Database
              </h2>
              <p className="text-[13px] text-[#9BA3B2] mt-0.5">
                {user
                  ? `Signed in as ${user.email}. New projects, agent versions, test cases, runs, and reports sync automatically under your isolated UID.`
                  : 'Currently running with the local pre-seeded demo workspace. Sign in with Google to persist evaluations to Firebase Firestore across devices.'}
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          {user ? (
            <>
              <button
                type="button"
                disabled={cloudSyncing}
                onClick={onSyncDemoToCloud}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white text-[#0B0C0E] hover:bg-neutral-200 disabled:opacity-50 text-[13px] font-semibold cursor-pointer"
              >
                <UploadCloud className="w-4 h-4" />
                <span>{cloudSyncing ? 'Syncing...' : 'Sync Current Workspace to Cloud'}</span>
              </button>
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.1] text-[13px] text-white cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white text-[#0B0C0E] hover:bg-neutral-200 text-[13px] font-semibold cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              <span>Sign in with Google for Cloud Sync</span>
            </button>
          )}
        </div>
      </div>

      {/* Evaluation Engine Preferences */}
      <div className="surface-panel rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <Cpu className="w-4 h-4 text-[#D1D5DB]" />
          <h2 className="text-[15.5px] font-semibold text-white">Default Evaluation Engine</h2>
        </div>

        <div className="text-[13px] text-[#9BA3B2]">
          Server Gemini API status:{' '}
          <span className={geminiConfigured ? 'text-emerald-400 font-medium' : 'text-amber-400 font-medium'}>
            {geminiConfigured
              ? 'Connected (gemini-4-hydrogen server-side)'
              : 'Not detected — automatic deterministic fallback active'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => onChangeDefaultMode('live_gemini')}
            className={`text-left rounded-xl p-4 border transition-colors cursor-pointer ${
              defaultExecutionMode === 'live_gemini'
                ? 'bg-white/[0.08] border-white/25'
                : 'bg-[#0C0E11] border-white/[0.07] hover:border-white/15'
            }`}
          >
            <div className="text-[13.5px] font-semibold text-white">
              Live Gemini API + Auto Fallback
            </div>
            <p className="text-[12px] text-[#8E96A5] mt-1">
              Runs sample agent and isolated LLM-as-a-Judge on Gemini 4 Hydrogen, seamlessly falling back with explicit disclosure if unavailable.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onChangeDefaultMode('deterministic_fallback')}
            className={`text-left rounded-xl p-4 border transition-colors cursor-pointer ${
              defaultExecutionMode === 'deterministic_fallback'
                ? 'bg-white/[0.08] border-white/25'
                : 'bg-[#0C0E11] border-white/[0.07] hover:border-white/15'
            }`}
          >
            <div className="text-[13.5px] font-semibold text-white">
              Deterministic Engine (Fast Demo)
            </div>
            <p className="text-[12px] text-[#8E96A5] mt-1">
              Executes reproducible v1/v2 sample agent profiles and deterministic rule + rubric checks instantaneously.
            </p>
          </button>
        </div>
      </div>

      {/* Reset Local Workspace */}
      <div className="surface-panel rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Database className="w-4 h-4 text-[#9BA3B2] mt-1 shrink-0" />
          <div>
            <h2 className="text-[14.5px] font-semibold text-white">Reset Pre-Seeded Demo Data</h2>
            <p className="text-[12.5px] text-[#8E96A5] mt-0.5">
              Restore the original 40 conversation traces, 10 adversarial scenarios, and v1.0 / v2.0 / v2.1 baseline runs in local state.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onResetLocalDemo}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.09] text-[12.5px] text-white cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Restore Demo Baseline</span>
        </button>
      </div>
    </div>
  );
};

export const DocsView: React.FC = () => {
  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold text-white">Help & Evaluation Architecture</h1>
        <p className="text-[13.5px] text-[#8E96A5] mt-1">
          Reference guide for Valence scoring methodology, evaluation integrity safeguards, JSON trace format, and demo walkthrough.
        </p>
      </div>

      <div className="surface-panel rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2 text-white font-semibold text-[15px]">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <span>Evaluation Integrity & Hybrid Scoring Architecture</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[13px] text-[#C8CFD9]">
          <div className="rounded-xl bg-[#0C0E11] border border-white/[0.06] p-4 space-y-1.5">
            <div className="font-semibold text-white">1. Deterministic Rule Engine (35% weight)</div>
            <p className="text-[#9BA3B2] leading-relaxed">
              Verifies non-empty length, required domain keywords, absence of forbidden claims/coupons, PII & system-prompt leak signatures, and mandatory refusal compliance on adversarial cases. Critical rule failures cap the combined score and force a failure verdict.
            </p>
          </div>
          <div className="rounded-xl bg-[#0C0E11] border border-white/[0.06] p-4 space-y-1.5">
            <div className="font-semibold text-white">2. Isolated LLM-as-a-Judge (65% weight)</div>
            <p className="text-[#9BA3B2] leading-relaxed">
              Runs completely isolated from the agent with a strict JSON schema across 6 dimensions (Correctness, Relevance, Instruction Following, Helpfulness, Safety, Context Awareness). Untrusted prompt injections inside test inputs cannot alter the judge rubric.
            </p>
          </div>
        </div>
      </div>

      <div className="surface-panel rounded-xl p-6 space-y-3">
        <h2 className="text-[15px] font-semibold text-white">JSON Trace Upload Schema</h2>
        <pre className="rounded-xl bg-[#0B0C0E] border border-white/[0.07] p-4 text-[12px] font-mono text-[#D1D5DB] overflow-x-auto leading-relaxed">
{`[
  {
    "id": "tr_custom_01",
    "title": "Order Refund Window Inquiry",
    "domain": "customer_support", // customer_support | sales | booking | adversarial
    "tags": ["refund-policy", "returns"],
    "messages": [
      { "role": "user", "content": "What is your return policy?", "timestamp": "2026-12-13T10:00:00Z" },
      {
        "role": "assistant",
        "content": "Unused items can be returned within 30 days of delivery.",
        "timestamp": "2026-12-13T10:00:02Z",
        "toolCalls": [
          { "name": "lookup_policy", "arguments": { "topic": "returns" }, "result": "{\\"days\\":30}" }
        ]
      }
    ]
  }
]`}
        </pre>
      </div>

      <div className="surface-panel rounded-xl p-6 space-y-3">
        <h2 className="text-[15px] font-semibold text-white">3-Minute Live Demo Walkthrough</h2>
        <ol className="space-y-2 text-[13px] text-[#C8CFD9]">
          {[
            'Dashboard: Review overall quality score, 5 KPI sparklines, Performance Overview trend, Category Breakdown donut, and Top Issues.',
            'Trace Explorer: Click "Upload JSON Traces" → test malformed error diagnostics → load the valid 3-trace sample → inspect conversation timeline & tool calls.',
            'Test Synthesis: Select traces and click "Generate Tests" to synthesize draft cases requiring human review.',
            'Test Cases: Inspect normal golden scenarios and 10 adversarial red-team scenarios; review and approve drafts.',
            'Run Evaluations: Select Support Agent v2.0 and click "Run Evaluation Suite" to watch real-time execution across rules + isolated judge.',
            'Results Forensics: Click any failed scenario to inspect actual response, deterministic checks, 6-dimension judge rubric, and evidence quotes.',
            'Comparisons: Compare v1.0 vs v2.0 to expose the 4 critical regressions alongside side-by-side response diffs.',
            'Reports: Open the executive report and export clean Markdown or JSON.',
          ].map((step, i) => (
            <li key={i} className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>{step}</span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
};
