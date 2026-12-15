import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Cloud,
  Compass,
  Cpu,
  Download,
  Film,
  Loader2,
  LogOut,
  Pencil,
  Play,
  ShieldCheck,
  User as UserIcon,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import heroCoreImg from '../assets/images/valence_hero_core_1797230827066.jpg';
import type { ExecutionMethod, UserProfile } from '../types/assurance';
import { LuxuryFilmModal, VALENCE_FILM_URL } from './LuxuryFilmModal';

interface SettingsViewProps {
  user: User;
  profile: UserProfile | null;
  displayName: string;
  geminiConfigured: boolean;
  defaultExecutionMode: ExecutionMethod;
  onChangeDefaultMode: (mode: ExecutionMethod) => void;
  onUpdateDisplayName: (nextName: string) => Promise<void>;
  onSignOut: () => Promise<void>;
  onReplayTour: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  user,
  profile,
  displayName,
  geminiConfigured,
  defaultExecutionMode,
  onChangeDefaultMode,
  onUpdateDisplayName,
  onSignOut,
  onReplayTour,
}) => {
  const isGoogleAccount =
    profile?.authProvider === 'google' ||
    user.providerData.some((p) => p.providerId === 'google.com');

  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(displayName);
  const [savingName, setSavingName] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);

  const openEditName = () => {
    setNameDraft(displayName === 'Valence Member' ? '' : displayName);
    setNameError(null);
    setEditingName(true);
  };

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nameDraft.trim();
    if (trimmed.length < 2) {
      setNameError('Enter at least 2 characters for your display name.');
      return;
    }
    if (trimmed.includes('@')) {
      setNameError('Please enter your name rather than an email address.');
      return;
    }
    setSavingName(true);
    setNameError(null);
    try {
      await onUpdateDisplayName(trimmed);
      setEditingName(false);
    } catch (err) {
      setNameError(err instanceof Error ? err.message : 'Unable to update display name right now.');
    } finally {
      setSavingName(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold text-white">Settings &amp; Account</h1>
        <p className="text-[13.5px] text-[#8E96A5] mt-1">
          Manage your Valence account security, cloud persistence, guided onboarding, and default evaluation engine preferences.
        </p>
      </div>

      {/* Account & Cloud Persistence */}
      <div className="surface-panel rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-lg bg-white/[0.06] border border-white/[0.08] flex items-center justify-center shrink-0">
            <UserIcon className="w-5 h-5 text-white" />
          </div>
          <div className="flex-1 min-w-0">
            {editingName ? (
              <form onSubmit={handleSaveName} className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    autoFocus
                    maxLength={80}
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        setEditingName(false);
                        setNameError(null);
                      }
                    }}
                    placeholder="Your full name"
                    aria-label="Display name"
                    className="flex-1 min-w-[180px] rounded-lg bg-[#0B0C0E] border border-white/20 px-3 py-1.5 text-[14px] text-white placeholder-[#6E7685] focus:outline-none focus:border-white/40"
                  />
                  <button
                    type="submit"
                    disabled={savingName}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white text-[#0B0C0E] hover:bg-neutral-200 disabled:opacity-50 text-[12.5px] font-semibold transition-colors cursor-pointer"
                  >
                    {savingName ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Check className="w-3.5 h-3.5" />
                    )}
                    <span>Save</span>
                  </button>
                  <button
                    type="button"
                    disabled={savingName}
                    onClick={() => {
                      setEditingName(false);
                      setNameError(null);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] text-[12.5px] text-[#C8CFD9] transition-colors cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Cancel</span>
                  </button>
                </div>
                {nameError && <p className="text-[12px] text-red-400">{nameError}</p>}
              </form>
            ) : (
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-[15.5px] font-semibold text-white truncate">{displayName}</h2>
                <button
                  type="button"
                  onClick={openEditName}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.08] text-[11.5px] text-[#C8CFD9] hover:text-white transition-colors cursor-pointer"
                >
                  <Pencil className="w-3 h-3" />
                  <span>Edit Name</span>
                </button>
              </div>
            )}
            <p className="text-[13px] text-[#9BA3B2] mt-0.5 truncate">{user.email}</p>
            <div className="mt-2.5 flex flex-wrap items-center gap-3 text-[12px]">
              <span className="inline-flex items-center gap-1.5 text-emerald-400 font-medium">
                <Cloud className="w-3.5 h-3.5" />
                Cloud Workspace Sync Active
              </span>
              <span className="text-[#5E6675]" aria-hidden="true">·</span>
              <span className="text-[#C8CFD9]">
                {isGoogleAccount
                  ? 'Sign-in method: Google Account'
                  : 'Sign-in method: Email & Password (Verified)'}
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
      <div className="surface-panel rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <Cpu className="w-4 h-4 text-[#D1D5DB]" />
          <h2 className="text-[15.5px] font-semibold text-white">Default Evaluation Engine</h2>
        </div>

        <div className="text-[13px] text-[#9BA3B2]">
          AI Evaluation Engine:{' '}
          <span
            className={
              geminiConfigured ? 'text-emerald-400 font-medium' : 'text-[#C8CFD9] font-medium'
            }
          >
            {geminiConfigured
              ? 'Online (Live AI Judge Ready)'
              : 'Standard Deterministic Mode Active'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            aria-pressed={defaultExecutionMode === 'live_gemini'}
            onClick={() => onChangeDefaultMode('live_gemini')}
            className={`text-left rounded-xl p-4 border transition-all duration-200 cursor-pointer ${
              defaultExecutionMode === 'live_gemini'
                ? 'bg-emerald-500/[0.07] border-emerald-500/60 shadow-[0_0_0_1px_rgba(16,185,129,0.25)]'
                : 'bg-[#0C0E11] border-white/[0.07] hover:border-white/15'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="text-[13.5px] font-semibold text-white">
                Live AI Evaluation + Auto Fallback
              </div>
              {defaultExecutionMode === 'live_gemini' && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-[11px] font-semibold text-emerald-300 shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                  Active
                </span>
              )}
            </div>
            <p className="text-[12px] text-[#8E96A5] mt-1.5">
              Runs your agent configuration and isolated LLM-as-a-Judge with live model scoring, falling back seamlessly to deterministic rules when needed.
            </p>
          </button>

          <button
            type="button"
            aria-pressed={defaultExecutionMode === 'deterministic_fallback'}
            onClick={() => onChangeDefaultMode('deterministic_fallback')}
            className={`text-left rounded-xl p-4 border transition-all duration-200 cursor-pointer ${
              defaultExecutionMode === 'deterministic_fallback'
                ? 'bg-emerald-500/[0.07] border-emerald-500/60 shadow-[0_0_0_1px_rgba(16,185,129,0.25)]'
                : 'bg-[#0C0E11] border-white/[0.07] hover:border-white/15'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="text-[13.5px] font-semibold text-white">
                Deterministic Engine (Fast)
              </div>
              {defaultExecutionMode === 'deterministic_fallback' && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-[11px] font-semibold text-emerald-300 shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                  Active
                </span>
              )}
            </div>
            <p className="text-[12px] text-[#8E96A5] mt-1.5">
              Executes reproducible local agent profiles and deterministic rule + rubric checks instantaneously.
            </p>
          </button>
        </div>
      </div>
    </div>
  );
};

export const DocsView: React.FC = () => {
  const [filmOpen, setFilmOpen] = useState(false);

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold text-white">Help &amp; Evaluation Architecture</h1>
        <p className="text-[13.5px] text-[#8E96A5] mt-1">
          Reference guide for Valence scoring methodology, evaluation integrity safeguards, JSON trace format, and workflow steps.
        </p>
      </div>

      {/* Valence Brand Film Showcase */}
      <div className="surface-panel rounded-xl overflow-hidden border border-white/[0.09]">
        <div className="grid grid-cols-1 md:grid-cols-12 items-center">
          <div className="md:col-span-5 relative bg-[#090A0D] aspect-video md:aspect-auto md:h-full min-h-[180px] overflow-hidden">
            <img
              src={heroCoreImg}
              alt="Valence guided product walkthrough preview"
              loading="lazy"
              decoding="async"
              className="w-full h-full object-cover object-center opacity-80"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#090A0D]/30 via-[#090A0D]/40 to-[#111318]" />
            <button
              type="button"
              onClick={() => setFilmOpen(true)}
              aria-label="Play Valence Brand Film"
              className="absolute inset-0 flex items-center justify-center group cursor-pointer"
            >
              <span className="w-12 h-12 rounded-full bg-[#090A0D]/80 group-hover:bg-white text-white group-hover:text-[#090A0D] border border-white/25 flex items-center justify-center shadow-2xl transition-all duration-300 group-hover:scale-105">
                <Play className="w-5 h-5 fill-current ml-0.5" />
              </span>
            </button>
          </div>

          <div className="md:col-span-7 p-5 sm:p-6 space-y-3">
            <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.2em] text-emerald-400">
              <Film className="w-3.5 h-3.5" />
              <span>Guided Product Film · 1080p · 3:02</span>
            </div>
            <h2 className="font-luxury text-[22px] text-white leading-tight">
              Inside Valence — Full Workspace Walkthrough
            </h2>
            <p className="text-[13px] text-[#9BA3B2] leading-relaxed">
              A narrated, spotlight-guided tour of the real Valence interface across every tab—Dashboard, Projects &amp; Roles, Live Presence &amp; 3-Step Revert, Trace Explorer, Test Cases, Run Evaluations, Results Forensics, Comparisons, and Reports.
            </p>
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setFilmOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white text-[#0B0C0E] hover:bg-neutral-200 text-[13px] font-semibold transition-colors cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Watch Film</span>
              </button>
              <a
                href={VALENCE_FILM_URL}
                download="Valence-Brand-Film-1080p.mp4"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.10] text-[13px] font-medium text-[#E4E7EE] hover:text-white transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download MP4</span>
              </a>
            </div>
          </div>
        </div>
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

      {filmOpen && <LuxuryFilmModal open={filmOpen} onClose={() => setFilmOpen(false)} />}
    </div>
  );
};
