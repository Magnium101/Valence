import React from 'react';
import { AlertTriangle, Loader2, LogOut, Monitor, ShieldAlert } from 'lucide-react';
import type { UserSessionRecord } from '../types/assurance';

interface SessionConflictModalProps {
  accountEmail: string;
  activeSession: UserSessionRecord;
  isSameBrowser: boolean;
  takingOver: boolean;
  errorMessage: string | null;
  onRevokeAndContinue: () => void;
  onCancel: () => void;
}

function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 1000));
  if (diffSec < 15) return 'Active just now';
  if (diffSec < 60) return `Active ${diffSec}s ago`;
  const mins = Math.floor(diffSec / 60);
  return `Active ${mins}m ago`;
}

export const SessionConflictModal: React.FC<SessionConflictModalProps> = ({
  accountEmail,
  activeSession,
  isSameBrowser,
  takingOver,
  errorMessage,
  onRevokeAndContinue,
  onCancel,
}) => {
  const activeRun = activeSession.activeRun;

  return (
    <div className="min-h-screen bg-[#090A0D] text-[#F5F7FA] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-[480px] rounded-2xl bg-[#111318] border border-white/[0.10] shadow-[0_24px_80px_rgba(0,0,0,0.65)] p-6 sm:p-7 space-y-6">
        {/* Brand + Header */}
        <div className="space-y-3">
          <div className="font-luxury text-[22px] font-semibold text-white tracking-[0.04em]">
            Valence
          </div>
          <div className="space-y-1.5">
            <h1 className="text-[19px] font-semibold text-white leading-snug">
              Account already active on another instance
            </h1>
            <p className="text-[13.5px] text-[#9BA3B2] leading-relaxed">
              <span className="text-[#E5E9F0] font-medium">{accountEmail}</span> currently has an active Valence workspace open. Only one instance can run per account at a time.
            </p>
          </div>
        </div>

        {/* Active Session Details (Clean single-elevation hairline row) */}
        <div className="rounded-xl bg-[#0B0C0E] border border-white/[0.08] p-4 flex items-start gap-3.5">
          <div className="w-9 h-9 rounded-lg bg-white/[0.06] border border-white/[0.08] flex items-center justify-center shrink-0 mt-0.5">
            <Monitor className="w-4 h-4 text-[#D1D5DB]" />
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="text-[13.5px] font-medium text-white truncate">
              {activeSession.deviceLabel}
              {isSameBrowser ? ' (Another tab in this browser)' : ''}
            </div>
            <div className="text-[12px] text-[#8E96A5] font-mono tabular-nums flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span>{formatRelativeTime(activeSession.lastHeartbeatAt)}</span>
              <span aria-hidden="true">·</span>
              <span>Single-instance lock active</span>
            </div>
          </div>
        </div>

        {/* Conditional Mid-Run Warning — Strictly rendered ONLY when an evaluation run is actively executing */}
        {activeRun && (
          <div
            role="alert"
            className="rounded-xl bg-amber-500/[0.08] border border-amber-500/30 p-4 space-y-2.5"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1 min-w-0">
                <div className="text-[13.5px] font-semibold text-amber-200">
                  Evaluation run currently in progress
                </div>
                <p className="text-[12.5px] text-amber-100/85 leading-relaxed">
                  Revoking access now will <strong className="text-white font-semibold">forcefully stop the running test</strong> on the other instance and cleanly wipe any partial cloud run records so your database stays spotless. You will need to start the evaluation again here.
                </p>
              </div>
            </div>
            <div className="pt-2 border-t border-amber-500/20 text-[12px] text-amber-200/90 font-mono tabular-nums flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="truncate">{activeRun.projectName}</span>
              <span aria-hidden="true">·</span>
              <span className="truncate">{activeRun.runLabel}</span>
              <span aria-hidden="true">·</span>
              <span>
                {activeRun.totalCases} test case{activeRun.totalCases === 1 ? '' : 's'}
              </span>
            </div>
          </div>
        )}

        {errorMessage && (
          <div className="rounded-xl bg-red-500/[0.08] border border-red-500/25 px-3.5 py-2.5 text-[12.5px] text-red-200 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-red-400 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Primary & Secondary Actions */}
        <div className="flex flex-col gap-2.5 pt-1">
          <button
            type="button"
            disabled={takingOver}
            onClick={onRevokeAndContinue}
            className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-[13.5px] font-semibold transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
              activeRun
                ? 'bg-amber-400 hover:bg-amber-300 text-[#0B0C0E]'
                : 'bg-white hover:bg-neutral-200 text-[#0B0C0E]'
            }`}
          >
            {takingOver ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>
                  {activeRun
                    ? 'Stopping remote run & cleaning cloud records...'
                    : 'Revoking other instance...'}
                </span>
              </>
            ) : (
              <span>
                {activeRun
                  ? 'Force Stop Run & Take Over Session'
                  : 'Revoke Other Session & Continue Here'}
              </span>
            )}
          </button>

          <button
            type="button"
            disabled={takingOver}
            onClick={onCancel}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.09] text-[13px] font-medium text-[#D1D5DB] hover:text-white transition-colors cursor-pointer disabled:opacity-50"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{isSameBrowser ? 'Leave Other Tab Active' : 'Cancel & Sign Out'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
