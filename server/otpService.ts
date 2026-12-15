import crypto from 'crypto';
import nodemailer from 'nodemailer';

export type OtpPurpose = 'registration' | 'password_reset' | 'project_delete';

interface OtpChallengeRecord {
  email: string;
  purpose: OtpPurpose;
  scopeId: string;
  codeHash: string;
  expiresAt: number;
  createdAt: number;
  attempts: number;
}

const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const RESEND_COOLDOWN_MS = 30 * 1000; // 30 seconds
const EMAIL_SEND_WINDOW_MS = 30 * 60 * 1000; // 30 minutes
const MAX_SENDS_PER_EMAIL_WINDOW = 6;
const MAX_VERIFY_ATTEMPTS = 5;
const MAX_CHALLENGE_ENTRIES = 2000;

// Ephemeral per-boot HMAC secret (or configured via process.env.OTP_SECRET)
const OTP_HMAC_SECRET =
  process.env.OTP_SECRET && process.env.OTP_SECRET.trim().length >= 16
    ? process.env.OTP_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const otpStore = new Map<string, OtpChallengeRecord>();
const emailSendHistory = new Map<string, number[]>();

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().toLowerCase();
  if (trimmed.length < 5 || trimmed.length > 254) return null;
  if (!EMAIL_PATTERN.test(trimmed)) return null;
  return trimmed;
}

export function isValidPublicAuthPurpose(raw: unknown): raw is 'registration' | 'password_reset' {
  return raw === 'registration' || raw === 'password_reset';
}

export function isValidPurpose(raw: unknown): raw is OtpPurpose {
  return raw === 'registration' || raw === 'password_reset' || raw === 'project_delete';
}

export function hasSmtpConfig(): boolean {
  return Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS?.trim()
  );
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function challengeKey(email: string, purpose: OtpPurpose, scopeId = ''): string {
  return `${purpose}:${email}:${scopeId}`;
}

function hashCode(email: string, purpose: OtpPurpose, scopeId: string, code: string): string {
  return crypto
    .createHmac('sha256', OTP_HMAC_SECRET)
    .update(`${purpose}:${email}:${scopeId}:${code}`)
    .digest('hex');
}

function pruneExpiredChallenges(): void {
  const now = Date.now();
  for (const [key, rec] of otpStore.entries()) {
    if (rec.expiresAt <= now) {
      otpStore.delete(key);
    }
  }
  if (otpStore.size > MAX_CHALLENGE_ENTRIES) {
    const excess = otpStore.size - MAX_CHALLENGE_ENTRIES;
    const keys = otpStore.keys();
    for (let i = 0; i < excess; i++) {
      const next = keys.next();
      if (!next.done) otpStore.delete(next.value);
    }
  }
}

export interface SendOtpResult {
  sent: boolean;
  expiresInSeconds: number;
  cooldownSeconds?: number;
  retryAfterSeconds?: number;
  error?: string;
}

export async function issueEmailOtp(
  rawEmail: unknown,
  rawPurpose: unknown,
  options?: { scopeId?: string; projectName?: string }
): Promise<SendOtpResult> {
  pruneExpiredChallenges();

  const email = normalizeEmail(rawEmail);
  if (!email) {
    return {
      sent: false,
      expiresInSeconds: 0,
      error: 'Please enter a valid email address.',
    };
  }

  if (!isValidPurpose(rawPurpose)) {
    return {
      sent: false,
      expiresInSeconds: 0,
      error: 'Invalid verification request.',
    };
  }

  const scopeId = typeof options?.scopeId === 'string' ? options.scopeId.trim().slice(0, 200) : '';
  // Strip control characters and CR/LF to prevent email header injection
  const cleanProjectLabel =
    typeof options?.projectName === 'string'
      ? options.projectName.replace(/[\r\n\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 120)
      : '';
  const safeProjectName = cleanProjectLabel || 'this project';

  if (!hasSmtpConfig()) {
    console.error('OTP email delivery attempted without active mail transport configuration.');
    return {
      sent: false,
      expiresInSeconds: 0,
      error: 'Email verification is temporarily unavailable. Please try again shortly.',
    };
  }

  const key = challengeKey(email, rawPurpose, scopeId);
  const existing = otpStore.get(key);
  const now = Date.now();
  if (existing && now - existing.createdAt < RESEND_COOLDOWN_MS) {
    const remaining = Math.ceil((RESEND_COOLDOWN_MS - (now - existing.createdAt)) / 1000);
    return {
      sent: false,
      expiresInSeconds: 0,
      cooldownSeconds: remaining,
      retryAfterSeconds: remaining,
      error: `Please wait ${remaining}s before requesting another verification code.`,
    };
  }

  // Per-email anti-spam cap across distributed IPs
  const recentSends = (emailSendHistory.get(email) ?? []).filter(
    (ts) => now - ts < EMAIL_SEND_WINDOW_MS
  );
  if (recentSends.length >= MAX_SENDS_PER_EMAIL_WINDOW) {
    const oldest = recentSends[0];
    const retryAfter = Math.max(1, Math.ceil((oldest + EMAIL_SEND_WINDOW_MS - now) / 1000));
    emailSendHistory.set(email, recentSends);
    return {
      sent: false,
      expiresInSeconds: 0,
      cooldownSeconds: retryAfter,
      retryAfterSeconds: retryAfter,
      error: 'Too many verification emails requested for this address. Please try again shortly.',
    };
  }
  recentSends.push(now);
  emailSendHistory.set(email, recentSends);

  const code = String(crypto.randomInt(100000, 1000000));
  const record: OtpChallengeRecord = {
    email,
    purpose: rawPurpose,
    scopeId,
    codeHash: hashCode(email, rawPurpose, scopeId, code),
    expiresAt: now + OTP_TTL_MS,
    createdAt: now,
    attempts: 0,
  };
  otpStore.set(key, record);

  const subject =
    rawPurpose === 'registration'
      ? 'Valence — Verify your email address'
      : rawPurpose === 'password_reset'
        ? 'Valence — Password reset verification code'
        : `Valence — Confirm deletion of "${safeProjectName}"`;

  const heading =
    rawPurpose === 'registration'
      ? 'Confirm your Valence registration'
      : rawPurpose === 'password_reset'
        ? 'Verify your password reset request'
        : `Authorize permanent deletion of "${escapeHtml(safeProjectName)}"`;

  const bodyCopyPlain =
    rawPurpose === 'registration'
      ? 'Enter this one-time 6-digit verification code to complete your Valence account creation. Future logins will only require your email and password.'
      : rawPurpose === 'password_reset'
        ? 'Enter this one-time 6-digit code to authorize a password reset link for your Valence account.'
        : `Enter this one-time 6-digit security code to permanently delete the project "${safeProjectName}" along with all of its agent versions, traces, test cases, evaluation runs, and reports. If you did not request this, you can safely ignore this email.`;

  const bodyCopyHtml =
    rawPurpose === 'registration'
      ? 'Enter this one-time 6-digit verification code to complete your Valence account creation. Future logins will only require your email and password.'
      : rawPurpose === 'password_reset'
        ? 'Enter this one-time 6-digit code to authorize a password reset link for your Valence account.'
        : `Enter this one-time 6-digit security code to permanently delete the project <strong style="color:#FFFFFF;">${escapeHtml(safeProjectName)}</strong> along with all of its agent versions, traces, test cases, evaluation runs, and reports. If you did not request this, you can safely ignore this email.`;

  try {
    const port = Number(process.env.SMTP_PORT || 587);
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST!.trim(),
      port: Number.isFinite(port) ? port : 587,
      secure: port === 465,
      auth: {
        user: process.env.SMTP_USER!.trim(),
        pass: process.env.SMTP_PASS!.trim(),
      },
    });

    const fromAddress =
      process.env.SMTP_FROM?.trim() || `Valence Security <${process.env.SMTP_USER!.trim()}>`;

    await transporter.sendMail({
      from: fromAddress,
      to: email,
      subject,
      text: `${subject}\n\nYour 6-digit verification code is: ${code}\n\n${bodyCopyPlain}\n\nThis code expires in 10 minutes.`,
      html: `
        <div style="background:#0B0C0E;color:#F5F7FA;padding:32px;font-family:Georgia,serif;">
          <div style="max-width:460px;margin:0 auto;background:#15181C;border:1px solid #2A2E37;border-radius:12px;padding:32px;">
            <div style="font-size:28px;letter-spacing:0.04em;color:#F8FAFC;margin-bottom:8px;">Valence</div>
            <div style="font-family:system-ui,sans-serif;font-size:14px;color:#A3AAB8;margin-bottom:24px;">${heading}</div>
            <div style="font-family:monospace;font-size:32px;letter-spacing:0.28em;color:#FFFFFF;background:#0B0C0E;border:1px solid #2E3440;border-radius:8px;padding:16px;text-align:center;margin-bottom:24px;">${code}</div>
            <p style="font-family:system-ui,sans-serif;font-size:13px;line-height:1.6;color:#A3AAB8;margin:0;">${bodyCopyHtml} This code expires in 10 minutes.</p>
          </div>
        </div>
      `,
    });

    return {
      sent: true,
      expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
    };
  } catch (err) {
    otpStore.delete(key);
    console.error('Email OTP transport failure:', err);
    return {
      sent: false,
      expiresInSeconds: 0,
      error: 'Unable to send verification email right now. Please try again in a moment.',
    };
  }
}

export interface VerifyOtpResult {
  verified: boolean;
  error?: string;
}

export function verifyEmailOtp(
  rawEmail: unknown,
  rawPurpose: unknown,
  rawCode: unknown,
  options?: { scopeId?: string }
): VerifyOtpResult {
  pruneExpiredChallenges();

  const email = normalizeEmail(rawEmail);
  if (!email || !isValidPurpose(rawPurpose)) {
    return { verified: false, error: 'Invalid verification request.' };
  }

  const code = typeof rawCode === 'string' ? rawCode.trim() : '';
  if (!/^\d{6}$/.test(code)) {
    return { verified: false, error: 'Enter the complete 6-digit verification code.' };
  }

  const scopeId = typeof options?.scopeId === 'string' ? options.scopeId.trim().slice(0, 200) : '';
  const key = challengeKey(email, rawPurpose, scopeId);
  const record = otpStore.get(key);
  if (!record) {
    return { verified: false, error: 'Verification code expired or not found. Please request a new code.' };
  }

  if (Date.now() > record.expiresAt) {
    otpStore.delete(key);
    return { verified: false, error: 'Verification code has expired. Please request a new code.' };
  }

  if (record.attempts >= MAX_VERIFY_ATTEMPTS) {
    otpStore.delete(key);
    return { verified: false, error: 'Too many incorrect attempts. Please request a new code.' };
  }

  record.attempts += 1;

  const candidateHash = hashCode(email, rawPurpose, scopeId, code);
  const expectedBuf = Buffer.from(record.codeHash, 'hex');
  const candidateBuf = Buffer.from(candidateHash, 'hex');
  const match =
    expectedBuf.length === candidateBuf.length &&
    crypto.timingSafeEqual(expectedBuf, candidateBuf);

  if (!match) {
    const remaining = Math.max(0, MAX_VERIFY_ATTEMPTS - record.attempts);
    if (remaining === 0) {
      otpStore.delete(key);
      return { verified: false, error: 'Too many incorrect attempts. Please request a new code.' };
    }
    return {
      verified: false,
      error: `Incorrect code. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`,
    };
  }

  // Single-use OTP: consume immediately upon verification
  otpStore.delete(key);
  return { verified: true };
}
