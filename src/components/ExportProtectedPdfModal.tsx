import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Eye,
  EyeOff,
  FileLock2,
  Loader2,
  Lock,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  mapFirebaseAuthError,
  userHasPasswordProvider,
  verifyCurrentLoginPassword,
} from '../lib/firebase';
import type { ProtectedPdfPayload } from '../lib/protectedPdfReport';

interface ExportProtectedPdfModalProps {
  open: boolean;
  user: User;
  payload: ProtectedPdfPayload | null;
  onClose: () => void;
  onExportSuccess: (filename: string) => void;
}

export const ExportProtectedPdfModal: React.FC<ExportProtectedPdfModalProps> = ({
  open,
  user,
  payload,
  onClose,
  onExportSuccess,
}) => {
  const hasLoginPassword = userHasPasswordProvider(user);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setPassword('');
      setConfirmPassword('');
      setShowPassword(false);
      setError(null);
      setBusy(false);
    }
  }, [open]);

  if (!open || !payload) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!password) {
      setError(
        hasLoginPassword
          ? 'Enter your Valence login password to lock this PDF.'
          : 'Enter an export password to lock this PDF.'
      );
      return;
    }

    if (!hasLoginPassword) {
      if (password.length < 8) {
        setError('Export password must be at least 8 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setBusy(true);
    try {
      if (hasLoginPassword) {
        // Verify live against Firebase Auth without ever storing plaintext passwords
        await verifyCurrentLoginPassword(password);
      }

      const { exportProtectedPdfReport } = await import('../lib/protectedPdfReport');
      const filename = exportProtectedPdfReport(payload, password);
      // Immediately scrub sensitive input from state
      setPassword('');
      setConfirmPassword('');
      onExportSuccess(filename);
      onClose();
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
        setError(
          'Incorrect account password. Please enter your current Valence login password to encrypt this report.'
        );
      } else {
        setError(mapFirebaseAuthError(err));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-pdf-title"
    >
      <div className="surface-luxury-card w-full max-w-md rounded-2xl p-6 space-y-5 max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white/[0.07] border border-white/[0.12] flex items-center justify-center shrink-0">
              <FileLock2 className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <h2 id="export-pdf-title" className="text-[16px] font-semibold text-white">
                Export Password-Protected PDF
              </h2>
              <p className="text-[12.5px] text-[#9BA3B2] truncate">
                {payload.project?.name ?? 'Report'} · {payload.targetRun.agentVersionTag}
              </p>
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

        <div className="rounded-xl bg-[#0D0F13] border border-white/[0.08] p-3.5 flex items-start gap-2.5 text-[12.5px] text-[#C8CFD9] leading-relaxed">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <span>
            {hasLoginPassword
              ? 'Enter your Valence login password to verify your identity and lock the PDF with that exact password. Encryption runs locally in your browser — your password is never stored.'
              : 'You signed in with Google (no local login password). Choose a password below to encrypt this PDF locally in your browser.'}
          </span>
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

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-[12px] font-medium text-[#A3AAB8] mb-1.5">
              {hasLoginPassword ? 'Your Valence Login Password' : 'PDF Export Password'}
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete={hasLoginPassword ? 'current-password' : 'new-password'}
                required
                minLength={hasLoginPassword ? 1 : 8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={
                  hasLoginPassword
                    ? 'Enter your account login password'
                    : 'At least 8 characters'
                }
                className="w-full px-3.5 py-2.5 pr-10 rounded-xl bg-[#0D0F13] border border-white/[0.10] focus:border-white/30 focus:outline-none text-[13.5px] text-white placeholder:text-[#586070]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6F7788] hover:text-white cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {!hasLoginPassword && (
            <div>
              <label className="block text-[12px] font-medium text-[#A3AAB8] mb-1.5">
                Confirm Export Password
              </label>
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter export password"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D0F13] border border-white/[0.10] focus:border-white/30 focus:outline-none text-[13.5px] text-white placeholder:text-[#586070]"
              />
            </div>
          )}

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
              className="btn-luxury inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-[13px] font-semibold disabled:opacity-60 cursor-pointer"
            >
              {busy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <>
                  <Lock className="w-3.5 h-3.5" />
                  <span>Encrypt &amp; Download PDF</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
