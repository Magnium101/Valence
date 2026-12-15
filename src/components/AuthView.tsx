import React, { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { sendAuthOtpApi, verifyAuthOtpApi } from '../lib/api';
import {
  checkEmailSignInMethods,
  getFirebaseAuthErrorCode,
  mapFirebaseAuthError,
  registerWithEmailPassword,
  requestPasswordReset,
  signInWithEmailPassword,
  signInWithGoogle,
} from '../lib/firebase';
import { createUserProfile, getUserProfile } from '../lib/firestoreRepo';
import type { UserProfile } from '../types/assurance';
import HERO_IMG_SRC from '../assets/images/valence_hero_core_1797230827066.jpg';

export type AuthCardMode = 'login' | 'register' | 'forgot';

interface AuthViewProps {
  initialMode?: AuthCardMode;
  onBackToLanding: () => void;
  onAuthenticated: (info: {
    profile: UserProfile;
    isNewGoogleAccount: boolean;
  }) => void;
}

export const AuthView: React.FC<AuthViewProps> = ({
  initialMode = 'login',
  onBackToLanding,
  onAuthenticated,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [mode, setMode] = useState<AuthCardMode>(initialMode);
  const [heroError, setHeroError] = useState(false);

  // Shared form inputs
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // OTP state (used ONLY during registration and forgot password)
  const [otpStep, setOtpStep] = useState<'form' | 'otp' | 'reset_sent'>('form');
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [resendCooldown, setResendCooldown] = useState(0);
  const otpRefs = useRef<Array<HTMLInputElement | null>>([]);

  // Busy & status states
  const [submitting, setSubmitting] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorAction, setErrorAction] = useState<{ label: string; onClick: () => void } | null>(
    null
  );
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  useEffect(() => {
    setMode(initialMode);
    resetTransientState();
  }, [initialMode]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  function resetTransientState() {
    setOtpStep('form');
    setOtpDigits(['', '', '', '', '', '']);
    setErrorMessage(null);
    setErrorAction(null);
    setInfoMessage(null);
  }

  function switchMode(next: AuthCardMode) {
    setMode(next);
    resetTransientState();
  }

  const handleOtpDigitChange = (index: number, raw: string) => {
    const cleaned = raw.replace(/\D/g, '');
    if (!cleaned) {
      const next = [...otpDigits];
      next[index] = '';
      setOtpDigits(next);
      return;
    }

    if (cleaned.length > 1) {
      // Handle full 6-digit paste
      const next = [...otpDigits];
      for (let i = 0; i < 6; i++) {
        next[i] = cleaned[i] ?? '';
      }
      setOtpDigits(next);
      const focusIdx = Math.min(cleaned.length, 5);
      otpRefs.current[focusIdx]?.focus();
      return;
    }

    const next = [...otpDigits];
    next[index] = cleaned[0];
    setOtpDigits(next);
    if (index < 5) {
      otpRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      otpRefs.current[index - 1]?.focus();
    }
  };

  // --- Minimal Sign In (Email + Password only, zero OTP) ---
  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setErrorAction(null);
    setInfoMessage(null);

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !password) {
      setErrorMessage('Enter both your email address and password.');
      return;
    }

    setSubmitting(true);
    try {
      const user = await signInWithEmailPassword(trimmedEmail, password);
      let profile = await getUserProfile(user.uid);
      if (!profile) {
        profile = await createUserProfile({
          uid: user.uid,
          email: user.email || trimmedEmail,
          displayName: user.displayName || 'Valence Member',
          authProvider: 'password',
          otpVerified: true,
          tourCompleted: false,
        });
      }
      onAuthenticated({ profile, isNewGoogleAccount: false });
    } catch (err) {
      const code = getFirebaseAuthErrorCode(err);
      if (code === 'auth/invalid-credential' || code === 'auth/user-not-found') {
        const methods = await checkEmailSignInMethods(trimmedEmail);
        if (methods.includes('google.com') && !methods.includes('password')) {
          setErrorMessage(
            'This email is registered with Google Sign-In. Use Continue with Google below to access your workspace.'
          );
          return;
        }
      }
      setErrorMessage(mapFirebaseAuthError(err));
      if (code === 'auth/user-not-found' || code === 'auth/invalid-credential') {
        setErrorAction({
          label: 'Create an account instead',
          onClick: () => switchMode('register'),
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  // --- Registration Step 1: Validate fields, check existing account when available, & send 6-digit OTP ---
  const handleRegisterRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setErrorAction(null);
    setInfoMessage(null);

    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim().toLowerCase();

    if (trimmedName.length < 2) {
      setErrorMessage('Please enter your full name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmedEmail)) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setErrorMessage('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMessage('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      // Pre-check whether this email already has a Firebase Auth account (active when enumeration protection is disabled)
      const existingMethods = await checkEmailSignInMethods(trimmedEmail);
      if (existingMethods.length > 0) {
        if (existingMethods.includes('google.com') && !existingMethods.includes('password')) {
          setErrorMessage(
            'This email is already registered via Google Sign-In. Click Continue with Google below to sign in.'
          );
        } else {
          setErrorMessage('An account with this email is already registered.');
          setErrorAction({
            label: 'Switch to Sign In',
            onClick: () => switchMode('login'),
          });
        }
        return;
      }

      const res = await sendAuthOtpApi(trimmedEmail, 'registration');
      if (!res.sent) {
        setErrorMessage(res.error || 'Unable to send verification code right now.');
        if (res.cooldownSeconds) setResendCooldown(res.cooldownSeconds);
        return;
      }
      setOtpDigits(['', '', '', '', '', '']);
      setResendCooldown(30);
      setOtpStep('otp');
      window.setTimeout(() => otpRefs.current[0]?.focus(), 80);
    } catch {
      setErrorMessage('Could not reach the verification service. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  // --- Registration Step 2: Verify OTP & Create Firebase Auth Account ---
  const handleRegisterVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setErrorAction(null);

    const code = otpDigits.join('');
    if (code.length !== 6) {
      setErrorMessage('Enter the complete 6-digit verification code.');
      return;
    }

    const trimmedEmail = email.trim().toLowerCase();
    setSubmitting(true);
    try {
      const verified = await verifyAuthOtpApi(trimmedEmail, 'registration', code);
      if (!verified.verified) {
        setErrorMessage(verified.error || 'Verification code is invalid.');
        return;
      }

      const user = await registerWithEmailPassword(trimmedEmail, password, fullName.trim());
      const profile = await createUserProfile({
        uid: user.uid,
        email: user.email || trimmedEmail,
        displayName: fullName.trim() || trimmedEmail.split('@')[0],
        authProvider: 'password',
        otpVerified: true,
        tourCompleted: false,
      });

      onAuthenticated({ profile, isNewGoogleAccount: false });
    } catch (err) {
      const errCode = getFirebaseAuthErrorCode(err);
      if (errCode === 'auth/email-already-in-use') {
        // Exit OTP screen so the user is never stranded after OTP consumption
        setOtpStep('form');
        setOtpDigits(['', '', '', '', '', '']);
        setErrorMessage(
          'An account with this email is already registered. Sign in with your password or use Continue with Google.'
        );
        setErrorAction({
          label: 'Switch to Sign In',
          onClick: () => switchMode('login'),
        });
      } else {
        setErrorMessage(mapFirebaseAuthError(err));
      }
    } finally {
      setSubmitting(false);
    }
  };

  // --- Forgot Password Step 1: Send 6-digit reset OTP ---
  const handleForgotRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setErrorAction(null);
    setInfoMessage(null);

    const trimmedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmedEmail)) {
      setErrorMessage('Please enter the email address associated with your account.');
      return;
    }

    setSubmitting(true);
    try {
      const existingMethods = await checkEmailSignInMethods(trimmedEmail);
      if (existingMethods.length > 0 && !existingMethods.includes('password')) {
        setErrorMessage(
          'This account uses Google Sign-In and does not have a Valence password. Return to Sign In and use Continue with Google.'
        );
        setErrorAction({
          label: 'Return to Sign In',
          onClick: () => switchMode('login'),
        });
        return;
      }

      const res = await sendAuthOtpApi(trimmedEmail, 'password_reset');
      if (!res.sent) {
        setErrorMessage(res.error || 'Unable to send reset verification code right now.');
        if (res.cooldownSeconds) setResendCooldown(res.cooldownSeconds);
        return;
      }
      setOtpDigits(['', '', '', '', '', '']);
      setResendCooldown(30);
      setOtpStep('otp');
      window.setTimeout(() => otpRefs.current[0]?.focus(), 80);
    } catch {
      setErrorMessage('Could not reach the verification service. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  // --- Forgot Password Step 2: Verify OTP & trigger Firebase password reset email ---
  const handleForgotVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setErrorAction(null);

    const code = otpDigits.join('');
    if (code.length !== 6) {
      setErrorMessage('Enter the complete 6-digit verification code.');
      return;
    }

    const trimmedEmail = email.trim().toLowerCase();
    setSubmitting(true);
    try {
      const verified = await verifyAuthOtpApi(trimmedEmail, 'password_reset', code);
      if (!verified.verified) {
        setErrorMessage(verified.error || 'Verification code is invalid.');
        return;
      }

      await requestPasswordReset(trimmedEmail);
      setOtpStep('reset_sent');
      setInfoMessage(
        `OTP verified. If a password account exists for ${trimmedEmail}, a secure password reset link has been sent.`
      );
    } catch (err) {
      setErrorMessage(mapFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendOtp = async () => {
    if (resendCooldown > 0 || submitting) return;
    setErrorMessage(null);
    setErrorAction(null);
    const trimmedEmail = email.trim().toLowerCase();
    const purpose = mode === 'register' ? 'registration' : 'password_reset';
    setSubmitting(true);
    try {
      const res = await sendAuthOtpApi(trimmedEmail, purpose);
      if (!res.sent) {
        setErrorMessage(res.error || 'Unable to resend code right now.');
        if (res.cooldownSeconds) setResendCooldown(res.cooldownSeconds);
        return;
      }
      setOtpDigits(['', '', '', '', '', '']);
      setResendCooldown(30);
      setInfoMessage('A fresh 6-digit verification code has been emailed to you.');
    } finally {
      setSubmitting(false);
    }
  };

  // --- Google Sign-In ---
  const handleGoogleAuth = async () => {
    setErrorMessage(null);
    setErrorAction(null);
    setInfoMessage(null);
    setGoogleBusy(true);
    try {
      const { user, isNewUser } = await signInWithGoogle();
      const existingProfile = await getUserProfile(user.uid);
      let profile = existingProfile;
      const isFirstTimeGoogle = isNewUser || !existingProfile;

      if (!profile) {
        profile = await createUserProfile({
          uid: user.uid,
          email: user.email || '',
          displayName: user.displayName || 'Valence Member',
          authProvider: 'google',
          otpVerified: true,
          tourCompleted: false,
        });
      }

      onAuthenticated({
        profile,
        isNewGoogleAccount: isFirstTimeGoogle,
      });
    } catch (err) {
      setErrorMessage(mapFirebaseAuthError(err));
    } finally {
      setGoogleBusy(false);
    }
  };

  const passwordsMatch =
    confirmPassword.length > 0 && password.length > 0 && password === confirmPassword;

  return (
    <div className="relative min-h-screen bg-[#090A0D] text-[#F5F7FA] overflow-hidden flex flex-col">
      {/* Subtle monochrome atmospheric background */}
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        {!heroError && (
          <img
            src={HERO_IMG_SRC}
            alt=""
            referrerPolicy="no-referrer"
            onError={() => setHeroError(true)}
            className="w-full h-full object-cover object-center opacity-[0.12] scale-105"
          />
        )}
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 65% 55% at 50% 30%, rgba(255,255,255,0.04) 0%, rgba(9,10,13,0.88) 60%, rgba(9,10,13,0.99) 100%)',
          }}
        />
      </div>

      {/* Quiet top bar */}
      <header className="relative z-10 w-full max-w-6xl mx-auto px-6 md:px-10 h-20 flex items-center justify-between">
        <button
          type="button"
          onClick={onBackToLanding}
          className="inline-flex items-center gap-2 text-[13px] text-[#9BA3B2] hover:text-white transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Valence</span>
        </button>

        <span className="text-[11.5px] tracking-[0.22em] uppercase text-[#6E7685] hidden sm:inline">
          Secure Workspace Access
        </span>
      </header>

      {/* Centered Luxury Card */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-5 pb-12 pt-2">
        <motion.div
          initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 14, scale: 0.99 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          className="surface-luxury-card w-full max-w-[448px] rounded-2xl p-5 sm:p-8"
        >
          {/* Card Brand Heading */}
          <div className="text-center mb-6">
            <h1 className="font-luxury text-[38px] font-semibold leading-none text-white tracking-[0.02em]">
              Valence
            </h1>
            <p className="mt-2 text-[13px] text-[#959DAD]">
              {mode === 'login' && 'Sign in to your agent assurance workspace.'}
              {mode === 'register' &&
                (otpStep === 'otp'
                  ? 'Verify your email once to finalize registration.'
                  : 'Create your private Valence evaluation account.')}
              {mode === 'forgot' &&
                (otpStep === 'reset_sent'
                  ? 'Check your inbox for the reset link.'
                  : otpStep === 'otp'
                    ? 'Confirm the 6-digit reset code sent to your email.'
                    : 'Verify your email with a one-time code to reset your password.')}
            </p>
          </div>

          {/* Segmented Mode Switcher (Login / Create Account) */}
          {mode !== 'forgot' && otpStep === 'form' && (
            <div className="grid grid-cols-2 p-1 rounded-xl bg-[#0D0F13] border border-white/[0.07] mb-6">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className={`py-2 rounded-lg text-[13px] font-medium transition-colors cursor-pointer ${
                  mode === 'login'
                    ? 'bg-white/[0.10] text-white shadow-xs'
                    : 'text-[#8790A0] hover:text-white'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => switchMode('register')}
                className={`py-2 rounded-lg text-[13px] font-medium transition-colors cursor-pointer ${
                  mode === 'register'
                    ? 'bg-white/[0.10] text-white shadow-xs'
                    : 'text-[#8790A0] hover:text-white'
                }`}
              >
                Create Account
              </button>
            </div>
          )}

          {/* Error / Info Alerts */}
          {errorMessage && (
            <div
              role="alert"
              className="mb-5 rounded-xl bg-red-500/[0.08] border border-red-500/25 px-3.5 py-3 flex items-start gap-2.5 text-[12.5px] text-red-200 leading-relaxed"
            >
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <div className="space-y-2 min-w-0">
                <div>{errorMessage}</div>
                {errorAction && (
                  <button
                    type="button"
                    onClick={errorAction.onClick}
                    className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-white underline underline-offset-4 hover:text-red-100 cursor-pointer"
                  >
                    <span>{errorAction.label}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}

          {infoMessage && (
            <div
              role="status"
              className="mb-5 rounded-xl bg-emerald-500/[0.08] border border-emerald-500/25 px-3.5 py-3 flex items-start gap-2.5 text-[12.5px] text-emerald-200 leading-relaxed"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>{infoMessage}</span>
            </div>
          )}

          {/* ==================== SIGN IN FORM (MINIMAL) ==================== */}
          {mode === 'login' && (
            <form onSubmit={handleLoginSubmit} className="space-y-4">
              <div>
                <label className="block text-[12px] font-medium text-[#A3AAB8] mb-1.5">
                  Email Address
                </label>
                <input
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D0F13] border border-white/[0.09] focus:border-white/30 focus:outline-none text-[13.5px] text-white placeholder:text-[#586070]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[12px] font-medium text-[#A3AAB8]">Password</label>
                  <button
                    type="button"
                    onClick={() => switchMode('forgot')}
                    className="text-[12px] text-[#9BA3B2] hover:text-white transition-colors cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full px-3.5 py-2.5 pr-10 rounded-xl bg-[#0D0F13] border border-white/[0.09] focus:border-white/30 focus:outline-none text-[13.5px] text-white placeholder:text-[#586070]"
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

              <button
                type="submit"
                disabled={submitting || googleBusy}
                className="btn-luxury w-full py-3 rounded-xl text-[13.5px] font-semibold flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer mt-2"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <>
                    <span>Sign In</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          )}

          {/* ==================== CREATE ACCOUNT: DETAILS ==================== */}
          {mode === 'register' && otpStep === 'form' && (
            <form onSubmit={handleRegisterRequestOtp} className="space-y-4">
              <div>
                <label className="block text-[12px] font-medium text-[#A3AAB8] mb-1.5">
                  Full Name
                </label>
                <input
                  type="text"
                  autoComplete="name"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Alex Rivera"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D0F13] border border-white/[0.09] focus:border-white/30 focus:outline-none text-[13.5px] text-white placeholder:text-[#586070]"
                />
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#A3AAB8] mb-1.5">
                  Email Address
                </label>
                <input
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D0F13] border border-white/[0.09] focus:border-white/30 focus:outline-none text-[13.5px] text-white placeholder:text-[#586070]"
                />
              </div>

              <div>
                <label className="block text-[12px] font-medium text-[#A3AAB8] mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    className="w-full px-3.5 py-2.5 pr-10 rounded-xl bg-[#0D0F13] border border-white/[0.09] focus:border-white/30 focus:outline-none text-[13.5px] text-white placeholder:text-[#586070]"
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

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[12px] font-medium text-[#A3AAB8]">
                    Confirm Password
                  </label>
                  {confirmPassword.length > 0 && (
                    <span
                      className={`text-[11px] font-medium ${
                        passwordsMatch ? 'text-emerald-400' : 'text-red-400'
                      }`}
                    >
                      {passwordsMatch ? 'Passwords match' : 'Passwords do not match'}
                    </span>
                  )}
                </div>
                <div className="relative">
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your password"
                    className="w-full px-3.5 py-2.5 pr-10 rounded-xl bg-[#0D0F13] border border-white/[0.09] focus:border-white/30 focus:outline-none text-[13.5px] text-white placeholder:text-[#586070]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6F7788] hover:text-white cursor-pointer"
                  >
                    {showConfirmPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <p className="text-[11.5px] text-[#7D8596] leading-relaxed">
                A one-time 6-digit verification code will be sent to your email during sign-up only.
                Future logins will only ask for your email and password.
              </p>

              <button
                type="submit"
                disabled={submitting || googleBusy}
                className="btn-luxury w-full py-3 rounded-xl text-[13.5px] font-semibold flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <>
                    <span>Send Verification Code</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          )}

          {/* ==================== FORGOT PASSWORD: EMAIL ==================== */}
          {mode === 'forgot' && otpStep === 'form' && (
            <form onSubmit={handleForgotRequestOtp} className="space-y-4">
              <div>
                <label className="block text-[12px] font-medium text-[#A3AAB8] mb-1.5">
                  Account Email
                </label>
                <input
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D0F13] border border-white/[0.09] focus:border-white/30 focus:outline-none text-[13.5px] text-white placeholder:text-[#586070]"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="btn-luxury w-full py-3 rounded-xl text-[13.5px] font-semibold flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <>
                    <KeyRound className="w-4 h-4" />
                    <span>Send Password Reset OTP</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => switchMode('login')}
                className="w-full text-center text-[12.5px] text-[#9BA3B2] hover:text-white pt-1 cursor-pointer"
              >
                Return to Sign In
              </button>
            </form>
          )}

          {/* ==================== 6-DIGIT OTP VERIFICATION STEP ==================== */}
          {(mode === 'register' || mode === 'forgot') && otpStep === 'otp' && (
            <form
              onSubmit={
                mode === 'register' ? handleRegisterVerifyOtp : handleForgotVerifyOtp
              }
              className="space-y-5"
            >
              <div className="rounded-xl bg-[#0D0F13] border border-white/[0.08] px-4 py-3 flex items-center gap-3">
                <Mail className="w-4 h-4 text-[#C4CBD6] shrink-0" />
                <div className="min-w-0">
                  <div className="text-[11.5px] text-[#7F8899]">Verification code sent to</div>
                  <div className="text-[13px] font-medium text-white truncate">{email}</div>
                </div>
              </div>

              {/* 6-digit OTP Input Grid */}
              <div>
                <label className="block text-[12px] font-medium text-[#A3AAB8] mb-2">
                  Enter 6-Digit Code
                </label>
                <div className="grid grid-cols-6 gap-1.5 sm:gap-2">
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
                      onChange={(e) => handleOtpDigitChange(idx, e.target.value)}
                      onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                      aria-label={`Verification digit ${idx + 1}`}
                      className="h-12 text-center font-mono text-[18px] font-semibold text-white rounded-xl bg-[#0D0F13] border border-white/[0.12] focus:border-white/45 focus:outline-none tabular-nums"
                    />
                  ))}
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="btn-luxury w-full py-3 rounded-xl text-[13.5px] font-semibold flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    <span>
                      {mode === 'register'
                        ? 'Verify & Create Account'
                        : 'Verify & Send Reset Link'}
                    </span>
                  </>
                )}
              </button>

              <div className="flex items-center justify-between text-[12.5px] pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setOtpStep('form');
                    setErrorMessage(null);
                    setInfoMessage(null);
                  }}
                  className="text-[#8E96A6] hover:text-white cursor-pointer"
                >
                  Change email
                </button>
                <button
                  type="button"
                  onClick={handleResendOtp}
                  disabled={resendCooldown > 0 || submitting}
                  className="text-[#C8CFD9] hover:text-white disabled:text-[#5F6777] disabled:cursor-not-allowed cursor-pointer tabular-nums"
                >
                  {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend code'}
                </button>
              </div>
            </form>
          )}

          {/* ==================== FORGOT PASSWORD: RESET SENT ==================== */}
          {mode === 'forgot' && otpStep === 'reset_sent' && (
            <div className="space-y-4 text-center py-2">
              <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6 text-emerald-400" />
              </div>
              <p className="text-[13.5px] text-[#C8CFD9] leading-relaxed">
                If a password-based account exists for{' '}
                <span className="text-white font-medium">{email}</span>, follow the link in your
                inbox to choose a new password. If you originally signed up with Google, use
                Continue with Google instead.
              </p>
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="btn-luxury w-full py-3 rounded-xl text-[13.5px] font-semibold cursor-pointer"
              >
                Return to Sign In
              </button>
            </div>
          )}

          {/* ==================== GOOGLE SIGN-IN SECTION ==================== */}
          {mode !== 'forgot' && otpStep === 'form' && (
            <>
              <div className="relative my-6 flex items-center justify-center">
                <div className="w-full border-t border-white/[0.08]" />
                <span className="absolute bg-[#121419] px-3 text-[11.5px] uppercase tracking-[0.14em] text-[#6E7685]">
                  or
                </span>
              </div>

              <button
                type="button"
                onClick={handleGoogleAuth}
                disabled={googleBusy || submitting}
                className="w-full py-2.5 px-4 rounded-xl bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.11] text-[13.5px] font-medium text-white flex items-center justify-center gap-3 transition-colors disabled:opacity-60 cursor-pointer"
              >
                {googleBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#EA4335"
                      d="M12 5.04c1.64 0 3.12.56 4.28 1.67l3.21-3.21C17.55 1.68 15.01.72 12 .72 7.31.72 3.25 3.41 1.28 7.34l3.74 2.91C5.9 7.6 8.7 5.04 12 5.04z"
                    />
                    <path
                      fill="#4285F4"
                      d="M23.49 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.44c-.28 1.49-1.12 2.75-2.38 3.6l3.66 2.84c2.14-1.97 3.77-4.88 3.77-8.63z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.02 14.25a7.2 7.2 0 0 1 0-4.5L1.28 6.84a11.98 11.98 0 0 0 0 10.32l3.74-2.91z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23.28c3.24 0 5.96-1.07 7.95-2.9l-3.66-2.84c-1.07.72-2.44 1.15-4.29 1.15-3.3 0-6.1-2.23-7.09-5.23l-3.74 2.91C3.25 20.59 7.31 23.28 12 23.28z"
                    />
                  </svg>
                )}
                <span>Continue with Google</span>
              </button>
            </>
          )}
        </motion.div>
      </main>
    </div>
  );
};
