import React from 'react';
import { ShieldAlert, ArrowRight } from 'lucide-react';
import type { SessionRevokedNotice } from '../types/assurance';

interface SessionRevokedModalProps {
  notice: SessionRevokedNotice;
  onSignInAgain: () => void;
  onReturnHome: () => void;
}

export const SessionRevokedModal: React.FC<SessionRevokedModalProps> = ({
  notice,
  onSignInAgain,
  onReturnHome,
}) => {
  const formattedTime = new Date(notice.revokedAt).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  return (
    <div className="min-h-screen bg-[#090A0D] text-[#F5F7FA] flex items-center justify-center p-4 sm:p-6">
      <div
        role="alertdialog"
        aria-labelledby="valence-revoked-title"
        className="w-full max-w-[490px] rounded-2xl bg-[#111318] border border-red-500/25 shadow-[0_24px_80px_rgba(0,0,0,0.7)] p-6 sm:p-7 space-y-5"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="font-luxury text-[22px] font-semibold text-white tracking-[0.04em]">
            Valence
          </div>
          <span className="text-[11.5px] font-mono tabular-nums text-red-400">
            {notice.code}
          </span>
        </div>

        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-red-500/[0.10] border border-red-500/25 flex items-center justify-center shrink-0 mt-0.5">
            <ShieldAlert className="w-5 h-5 text-red-400" />
          </div>
          <div className="space-y-1.5 min-w-0">
            <h1 id="valence-revoked-title" className="text-[18px] font-semibold text-white leading-snug">
              Valence Internal System Notice: Session Terminated
            </h1>
            <p className="text-[13.5px] text-[#9BA3B2] leading-relaxed">
              This instance was automatically signed out because access to your account was revoked and claimed by{' '}
              <span className="text-white font-medium">{notice.takenOverByDevice}</span>
              {notice.sameBrowserTakeover ? ' in another browser tab' : ''}.
            </p>
          </div>
        </div>

        {notice.hadActiveRun && (
          <div className="rounded-xl bg-amber-500/[0.08] border border-amber-500/25 p-3.5 text-[12.5px] text-amber-100/90 leading-relaxed space-y-1">
            <div className="font-semibold text-amber-200">
              In-progress evaluation forcefully halted
            </div>
            <p>
              {notice.abortedRunLabel
                ? `The active run "${notice.abortedRunLabel}" was stopped immediately and all partial cloud records were cleanly removed.`
                : 'Your active evaluation run was stopped immediately and all partial cloud records were cleanly removed.'}{' '}
              Please continue running evaluations from the newly authorized instance.
            </p>
          </div>
        )}

        <div className="rounded-xl bg-[#0B0C0E] border border-white/[0.07] px-3.5 py-2.5 text-[12px] text-[#8E96A5] font-mono tabular-nums flex flex-wrap items-center justify-between gap-2">
          <span>Disconnected at {formattedTime}</span>
          <span>Local workspace cleared</span>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <button
            type="button"
            onClick={onSignInAgain}
            className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-neutral-200 text-[#0B0C0E] text-[13.5px] font-semibold transition-colors cursor-pointer"
          >
            <span>Sign In Again</span>
            <ArrowRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onReturnHome}
            className="px-4 py-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.09] text-[13px] font-medium text-[#D1D5DB] hover:text-white transition-colors cursor-pointer"
          >
            Return to Home
          </button>
        </div>
      </div>
    </div>
  );
};
