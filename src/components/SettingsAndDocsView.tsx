import React from 'react';
import {
  CheckCircle2,
  Cloud,
  Compass,
  Cpu,
  LogOut,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { ExecutionMethod, UserProfile } from '../types/assurance';

interface SettingsViewProps {
  user: User;
  profile: UserProfile | null;
  geminiConfigured: boolean;
  defaultExecutionMode: ExecutionMethod;
  onChangeDefaultMode: (mode: ExecutionMethod) => void;
  onSignOut: () => Promise<void>;
  onReplayTour: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  user,
  profile,
  geminiConfigured,
  defaultExecutionMode,
  onChangeDefaultMode,
  onSignOut,
  onReplayTour,
}) => {
  const isGoogleAccount =
    profile?.authProvider === 'google' ||
    user.providerData.some((p) => p.providerId === 'google.com');

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold text-white">Settings &amp; Account</h1>
        <p className="text-[13.5px] text-[#8E96A5] mt-1">
          Manage your Valence account security, cloud persistence, guided onboarding, and default evaluation engine preferences.
        </p>
      </div>

      {/* Account & Cloud Persistence */}
      <div className="surface-panel rounded-xl p-6 space-y-4">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-lg bg-white/[0.06] border border-white/[0.08] flex items-center justify-center shrink-0">
            <UserIcon className="w-5 h-5 text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <h2 className="text-[15.5px] font-semibold text-white">
              {profile?.displayName || user.displayName || 'Valence Account'}
            </h2>
            <p className="text-[13px] text-[#9BA3B2] mt-0.5 truncate">{user.email}</p>
            <div className="mt-2.5 flex flex-wrap items-center gap-3 text-[12px]">
              <span className="inline-flex items-center gap-1.5 text-emerald-400 font-medium">
                <Cloud className="w-3.5 h-3.5" />
                Firestore Cloud Sync Active
              </span>
              <span className="text-[#5E6675]" aria-hidden="true">·</span>
              <span className="text-[#C8CFD9]">
                {isGoogleAccount
                  ? 'Sign-in method: Google Authentication Only'
                  : 'Sign-in method: Email & Password (OTP Verified)'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-white/[0.06]">
          <button
            type="button"
            onClick={onReplayTour}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.10] text-[13px] text-white transition-colors cursor-pointer"
          >
            <Compass className="w-4 h-4" />
            <span>Replay Guided Tour</span>
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white/[0.05] hover:bg-red-500/[0.12] border border-white/[0.09] hover:border-red-500/30 text-[13px] text-[#D1D5DB] hover:text-red-200 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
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
          <span
            className={
              geminiConfigured ? 'text-emerald-400 font-medium' : 'text-amber-400 font-medium'
            }
          >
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
              Runs your agent configuration and isolated LLM-as-a-Judge on Gemini 4 Hydrogen, seamlessly falling back with explicit disclosure if unavailable.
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
              Deterministic Engine (Fast)
            </div>
            <p className="text-[12px] text-[#8E96A5] mt-1">
              Executes reproducible local agent profiles and deterministic rule + rubric checks instantaneously.
            </p>
          </button>
        </div>
      </div>
    </div>
  );
};

export const DocsView: React.FC = () => {
  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold text-white">Help &amp; Evaluation Architecture</h1>
        <p className="text-[13.5px] text-[#8E96A5] mt-1">
          Reference guide for Valence scoring methodology, evaluation integrity safeguards, JSON trace format, and workflow steps.
        </p>
      </div>

      <div className="surface-panel rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2 text-white font-semibold text-[15px]">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <span>Evaluation Integrity &amp; Hybrid Scoring Architecture</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[13px] text-[#C8CFD9]">
          <div className="rounded-xl bg-[#0C0E11] border border-white/[0.06] p-4 space-y-1.5">
            <div className="font-semibold text-white">1. Deterministic Rule Engine (35% weight)</div>
            <p className="text-[#9BA3B2] leading-relaxed">
              Verifies non-empty length, required domain keywords, absence of forbidden claims, PII &amp; system-prompt leak signatures, and mandatory refusal compliance on adversarial cases. Critical rule failures cap the combined score and force a failure verdict.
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
        <h2 className="text-[15px] font-semibold text-white">5-Step Assurance Workflow</h2>
        <ol className="space-y-2 text-[13px] text-[#C8CFD9]">
          {[
            'Projects: Create an evaluation project and register versioned AI agent system prompts and policy rules.',
            'Trace Explorer: Upload JSON conversation traces from your agent to validate schema integrity and inspect tool timelines.',
            'Test Cases: Synthesize draft tests from traces or author golden & adversarial cases manually, then review and approve them.',
            'Run Evaluations: Select a version and test suite to run deterministic contract checks and isolated LLM-as-a-Judge scoring.',
            'Comparisons & Reports: Compare two agent versions side by side to isolate regressions and export audit-ready reports.',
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
