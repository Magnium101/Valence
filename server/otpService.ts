import crypto from 'crypto';
import nodemailer from 'nodemailer';

export type OtpPurpose = 'registration' | 'password_reset';

interface OtpChallengeRecord {
  email: string;
  purpose: OtpPurpose;
  codeHash: string;
  expiresAt: number;
  createdAt: number;
  attempts: number;
}

const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const RESEND_COOLDOWN_MS = 30 * 1000; // 30 seconds
const MAX_VERIFY_ATTEMPTS = 5;
const MAX_CHALLENGE_ENTRIES = 2000;

// Ephemeral per-boot HMAC secret (or configured via process.env.OTP_SECRET)
const OTP_HMAC_SECRET =
  process.env.OTP_SECRET && process.env.OTP_SECRET.trim().length >= 16
    ? process.env.OTP_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const otpStore = new Map<string, OtpChallengeRecord>();

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().toLowerCase();
  if (trimmed.length < 5 || trimmed.length > 254) return null;
  if (!EMAIL_PATTERN.test(trimmed)) return null;
  return trimmed;
}

export function isValidPurpose(raw: unknown): raw is OtpPurpose {
  return raw === 'registration' || raw === 'password_reset';
}

export function hasSmtpConfig(): boolean {
  return Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS?.trim()
  );
}

function challengeKey(email: string, purpose: OtpPurpose): string {
  return `${purpose}:${email}`;
}

function hashCode(email: string, purpose: OtpPurpose, code: string): string {
  return crypto
    .createHmac('sha256', OTP_HMAC_SECRET)
    .update(`${purpose}:${email}:${code}`)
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
  delivery: 'smtp' | 'local_preview';
  expiresInSeconds: number;
  cooldownSeconds?: number;
  previewCode?: string;
  error?: string;
}

export async function issueEmailOtp(
  rawEmail: unknown,
  rawPurpose: unknown
): Promise<SendOtpResult> {
  pruneExpiredChallenges();

  const email = normalizeEmail(rawEmail);
  if (!email) {
    return {
      sent: false,
      delivery: 'local_preview',
      expiresInSeconds: 0,
      error: 'Please enter a valid email address.',
    };
  }

  if (!isValidPurpose(rawPurpose)) {
    return {
      sent: false,
      delivery: 'local_preview',
      expiresInSeconds: 0,
      error: 'Invalid verification purpose.',
    };
  }

  const key = challengeKey(email, rawPurpose);
  const existing = otpStore.get(key);
  const now = Date.now();
  if (existing && now - existing.createdAt < RESEND_COOLDOWN_MS) {
    const remaining = Math.ceil((RESEND_COOLDOWN_MS - (now - existing.createdAt)) / 1000);
    return {
      sent: false,
      delivery: hasSmtpConfig() ? 'smtp' : 'local_preview',
      expiresInSeconds: 0,
      cooldownSeconds: remaining,
      error: `Please wait ${remaining}s before requesting another code.`,
    };
  }

  const code = String(crypto.randomInt(100000, 1000000));
  const record: OtpChallengeRecord = {
    email,
    purpose: rawPurpose,
    codeHash: hashCode(email, rawPurpose, code),
    expiresAt: now + OTP_TTL_MS,
    createdAt: now,
    attempts: 0,
  };
  otpStore.set(key, record);

  const subject =
    rawPurpose === 'registration'
      ? 'Valence — Verify your email address'
      : 'Valence — Password reset verification code';

  const heading =
    rawPurpose === 'registration'
      ? 'Confirm your Valence registration'
      : 'Verify your password reset request';

  const bodyCopy =
    rawPurpose === 'registration'
      ? 'Enter this one-time 6-digit verification code to complete your Valence account creation. Future logins will only require your email and password.'
      : 'Enter this one-time 6-digit code to authorize a password reset link for your Valence account.';

  if (hasSmtpConfig()) {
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
        text: `${heading}\n\nYour 6-digit verification code is: ${code}\n\n${bodyCopy}\n\nThis code expires in 10 minutes.`,
        html: `
          <div style="background:#0B0C0E;color:#F5F7FA;padding:32px;font-family:Georgia,serif;">
            <div style="max-width:460px;margin:0 auto;background:#15181C;border:1px solid #2A2E37;border-radius:12px;padding:32px;">
              <div style="font-size:28px;letter-spacing:0.04em;color:#F8FAFC;margin-bottom:8px;">Valence</div>
              <div style="font-family:system-ui,sans-serif;font-size:14px;color:#A3AAB8;margin-bottom:24px;">${heading}</div>
              <div style="font-family:monospace;font-size:32px;letter-spacing:0.28em;color:#FFFFFF;background:#0B0C0E;border:1px solid #2E3440;border-radius:8px;padding:16px;text-align:center;margin-bottom:24px;">${code}</div>
              <p style="font-family:system-ui,sans-serif;font-size:13px;line-height:1.6;color:#A3AAB8;margin:0;">${bodyCopy} This code expires in 10 minutes.</p>
            </div>
          </div>
        `,
      });

      return {
        sent: true,
        delivery: 'smtp',
        expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
      };
    } catch (err) {
      otpStore.delete(key);
      return {
        sent: false,
        delivery: 'smtp',
        expiresInSeconds: 0,
        error:
          err instanceof Error
            ? `SMTP delivery failed: ${err.message}`
            : 'Failed to send verification email via SMTP.',
      };
    }
  }

  // Local preview mode when SMTP credentials are not configured yet
  return {
    sent: true,
    delivery: 'local_preview',
    expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
    previewCode: code,
  };
}

export interface VerifyOtpResult {
  verified: boolean;
  error?: string;
}

export function verifyEmailOtp(
  rawEmail: unknown,
  rawPurpose: unknown,
  rawCode: unknown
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

  const key = challengeKey(email, rawPurpose);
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

  const candidateHash = hashCode(email, rawPurpose, code);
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
