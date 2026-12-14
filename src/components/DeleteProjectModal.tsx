import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Loader2,
  Mail,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { sendProjectDeleteOtpApi, verifyProjectDeleteOtpApi } from '../lib/api';
import type { Project } from '../types/assurance';

interface DeleteProjectImpact {
  versions: number;
  traces: number;
  testCases: number;
  runs: number;
  results: number;
  reports: number;
}

interface DeleteProjectModalProps {
  project: Project | null;
  userEmail: string;
  impact: DeleteProjectImpact;
  onClose: () => void;
  onConfirmCascadeDelete: (projectId: string) => Promise<void>;
}

export const DeleteProjectModal: React.FC<DeleteProjectModalProps> = ({
  project,
  userEmail,
  impact,
  onClose,
  onConfirmCascadeDelete,
}) => {
  const [step, setStep] = useState<'confirm' | 'otp'>('confirm');
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const otpRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (!project) return;
    setStep('confirm');
    setOtpDigits(['', '', '', '', '', '']);
    setResendCooldown(0);
    setBusy(false);
    setError(null);
    setInfo(null);
  }, [project?.id]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  if (!project) return null;

  const handleDigitChange = (index: number, raw: string) => {
    const cleaned = raw.replace(/\D/g, '');
    if (!cleaned) {
      const next = [...otpDigits];
      next[index] = '';
      setOtpDigits(next);
      return;
    }

    if (cleaned.length > 1) {
      const next = [...otpDigits];
      for (let i = 0; i < 6; i++) {
        next[i] = cleaned[i] ?? '';
      }
      setOtpDigits(next);
      otpRefs.current[Math.min(cleaned.length, 5)]?.focus();
      return;
    }

    const next = [...otpDigits];
    next[index] = cleaned[0];
    setOtpDigits(next);
    if (index < 5) {
      otpRefs.current[index + 1]?.focus();
    }
  };

  const handleDigitKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      otpRefs.current[index - 1]?.focus();
    }
  };

  const handleSendOtp = async () => {
    if (busy || resendCooldown > 0) return;
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      const res = await sendProjectDeleteOtpApi(project.id, project.name);
      if (!res.sent) {
        setError(res.error || 'Unable to send verification code right now.');
        if (res.cooldownSeconds) setResendCooldown(res.cooldownSeconds);
        return;
      }
      setStep('otp');
      setOtpDigits(['', '', '', '', '', '']);
      setResendCooldown(30);
      setInfo('A 6-digit security verification code has been emailed to you.');
      window.setTimeout(() => otpRefs.current[0]?.focus(), 80);
    } catch {
      setError('Unable to reach the verification service. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyAndDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const code = otpDigits.join('');
    if (code.length !== 6) {
      setError('Enter the complete 6-digit verification code.');
      return;
    }

    setBusy(true);
    try {
      const verified = await verifyProjectDeleteOtpApi(project.id, code);
      if (!verified.verified) {
        setError(verified.error || 'Verification code is invalid.');
        return;
      }
      await onConfirmCascadeDelete(project.id);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to delete the project right now. Please try again.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-project-title"
    >
      <div className="surface-luxury-card w-full max-w-md rounded-2xl p-6 space-y-5 max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-red-500/12 border border-red-500/30 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-5 h-5 text-red-400" />
            </div>
            <div className="min-w-0">
              <h2 id="delete-project-title" className="text-[16px] font-semibold text-white">
                Delete Project
              </h2>
              <p className="text-[12.5px] text-[#9BA3B2] truncate">{project.name}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-[#8E96A5] hover:text-white hover:bg-white/[0.06] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl bg-red-500/[0.09] border border-red-500/30 px-3.5 py-3 flex items-start gap-2.5 text-[12.5px] text-red-200 leading-relaxed"
          >
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {info && !error && (
          <div
            role="status"
            className="rounded-xl bg-white/[0.05] border border-white/[0.12] px-3.5 py-2.5 text-[12.5px] text-[#D1D5DB]"
          >
            {info}
          </div>
        )}

        {step === 'confirm' ? (
          <div className="space-y-4">
            <div className="rounded-xl bg-red-500/[0.06] border border-red-500/20 p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-[12.5px] font-semibold text-red-300">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Permanent Cascade Deletion</span>
              </div>
              <p className="text-[12.5px] text-[#D1D5DB] leading-relaxed">
                This action cannot be undone. Deleting{' '}
                <span className="text-white font-semibold">{project.name}</span> will permanently
                erase all associated workspace data:
              </p>
              <div className="grid grid-cols-2 gap-2 pt-1 text-[12px]">
                <div className="rounded-lg bg-black/30 px-2.5 py-1.5 flex items-center justify-between">
                  <span className="text-[#9BA3B2]">Agent Versions</span>
                  <span className="font-mono text-white tabular-nums">{impact.versions}</span>
                </div>
                <div className="rounded-lg bg-black/30 px-2.5 py-1.5 flex items-center justify-between">
                  <span className="text-[#9BA3B2]">Traces</span>
                  <span className="font-mono text-white tabular-nums">{impact.traces}</span>
                </div>
                <div className="rounded-lg bg-black/30 px-2.5 py-1.5 flex items-center justify-between">
                  <span className="text-[#9BA3B2]">Test Cases</span>
                  <span className="font-mono text-white tabular-nums">{impact.testCases}</span>
                </div>
                <div className="rounded-lg bg-black/30 px-2.5 py-1.5 flex items-center justify-between">
                  <span className="text-[#9BA3B2]">Eval Runs</span>
                  <span className="font-mono text-white tabular-nums">{impact.runs}</span>
                </div>
                <div className="rounded-lg bg-black/30 px-2.5 py-1.5 flex items-center justify-between">
                  <span className="text-[#9BA3B2]">Eval Results</span>
                  <span className="font-mono text-white tabular-nums">{impact.results}</span>
                </div>
                <div className="rounded-lg bg-black/30 px-2.5 py-1.5 flex items-center justify-between">
                  <span className="text-[#9BA3B2]">Saved Reports</span>
                  <span className="font-mono text-white tabular-nums">{impact.reports}</span>
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-[#0D0F13] border border-white/[0.08] px-3.5 py-3 flex items-center gap-3">
              <Mail className="w-4 h-4 text-[#C4CBD6] shrink-0" />
              <div className="min-w-0">
                <div className="text-[11.5px] text-[#7F8899]">
                  Email OTP verification will be sent to
                </div>
                <div className="text-[13px] font-medium text-white truncate">{userEmail}</div>
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={onClose}
                disabled={busy}
                className="px-4 py-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.09] text-[13px] text-[#D1D5DB] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSendOtp}
                disabled={busy || resendCooldown > 0}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-red-500/90 hover:bg-red-500 text-white text-[13px] font-semibold transition-colors disabled:opacity-60 cursor-pointer"
              >
                {busy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <>
                    <Mail className="w-4 h-4" />
                    <span>
                      {resendCooldown > 0
                        ? `Wait ${resendCooldown}s`
                        : 'Send Verification Code'}
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleVerifyAndDelete} className="space-y-4">
            <div className="rounded-xl bg-[#0D0F13] border border-white/[0.08] px-3.5 py-3 flex items-center gap-3">
              <Mail className="w-4 h-4 text-[#C4CBD6] shrink-0" />
              <div className="min-w-0">
                <div className="text-[11.5px] text-[#7F8899]">Code sent to</div>
                <div className="text-[13px] font-medium text-white truncate">{userEmail}</div>
              </div>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#A3AAB8] mb-2">
                Enter 6-Digit Security Code
              </label>
              <div className="grid grid-cols-6 gap-2">
                {otpDigits.map((digit, idx) => (
                  <input
                    key={idx}
                    ref={(el) => {
                      otpRefs.current[idx] = el;
                    }}
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={digit}
                    onChange={(e) => handleDigitChange(idx, e.target.value)}
                    onKeyDown={(e) => handleDigitKeyDown(idx, e)}
                    aria-label={`Deletion verification digit ${idx + 1}`}
                    className="h-12 text-center font-mono text-[18px] font-semibold text-white rounded-xl bg-[#0D0F13] border border-white/[0.12] focus:border-red-400/60 focus:outline-none tabular-nums"
                  />
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between text-[12px]">
              <button
                type="button"
                onClick={() => {
                  setStep('confirm');
                  setError(null);
                  setInfo(null);
                }}
                disabled={busy}
                className="text-[#8E96A5] hover:text-white cursor-pointer"
              >
                Back
              </button>
              <button
                type="button"
                onClick={handleSendOtp}
                disabled={busy || resendCooldown > 0}
                className="text-[#C8CFD9] hover:text-white disabled:text-[#5F6777] disabled:cursor-not-allowed cursor-pointer tabular-nums"
              >
                {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend code'}
              </button>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={onClose}
                disabled={busy}
                className="px-4 py-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.09] text-[13px] text-[#D1D5DB] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-red-500/90 hover:bg-red-500 text-white text-[13px] font-semibold transition-colors disabled:opacity-60 cursor-pointer"
              >
                {busy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <>
                    <Trash2 className="w-4 h-4" />
                    <span>Verify &amp; Delete Project</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
