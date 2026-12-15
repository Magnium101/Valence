<div align="center">

# Valence

### AI Agent Evaluation & Assurance Platform

**Evaluate. Validate. Deploy with Confidence.**

[![React 19](https://img.shields.io/badge/React-19-14171D?style=flat-square&logo=react&logoColor=61DAFB)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-14171D?style=flat-square&logo=typescript&logoColor=3178C6)](https://www.typescriptlang.org)
[![Express](https://img.shields.io/badge/Express-Node.js-14171D?style=flat-square&logo=express&logoColor=FFFFFF)](https://expressjs.com)
[![Firebase](https://img.shields.io/badge/Firebase-Auth%20%26%20Firestore-14171D?style=flat-square&logo=firebase&logoColor=FFCA28)](https://firebase.google.com)

</div>

---

## Welcome to Valence

**Valence** is a full-stack quality-assurance and evaluation platform for AI agents. It lets engineering teams upload real conversation traces, detect duplicate uploads automatically, synthesize golden and adversarial test suites, score agent versions using deterministic rules plus an isolated LLM-as-a-Judge, compare version regressions side-by-side, and export password-protected executive assurance reports.

> ### A Note on Demo Accounts
> **I want you to go through each and every Valence flow yourself — so I'm not providing any demo login credentials. You can create your own account right inside Valence in under a minute ☺️**

---

## Getting Started: Create Your Account (Step-by-Step)

Creating your own private, cloud-synced Valence workspace is quick and gives you full access to every workflow.

### Option 1: Sign Up with Email & 6-Digit OTP Verification *(Full Flow)*

1. **Open Valence** and click **Get Started** on the landing page *(or click **Watch Film** first for a guided product walkthrough)*.
2. On the authentication screen, select the **Create Account** tab.
3. Fill in your **Full Name**, **Email Address**, and a **Password**.
4. Click **Send Verification Code**.
   - Valence will email a **one-time 6-digit verification code** to your inbox (valid for 10 minutes; check Spam/Promotions if you don't see it within a few seconds).
5. Enter the **6-digit code** on screen and click **Verify & Create Account**.
6. You will enter your private Valence workspace immediately.
   - *Good to know:* Email OTP verification is only required once during registration (or when resetting your password / confirming permanent project deletion). Future logins only require your email and password.

### Option 2: Instant Sign-In with Google

1. Click **Get Started** on the landing page.
2. Click **Continue with Google** at the bottom of the sign-in card.
3. Select your Google account — Valence automatically verifies your identity and opens your workspace right away.

---

## Recommended First-Time Walkthrough

Once you are inside Valence, try the complete end-to-end assurance loop in this order:

| Step | Where to Go | What to Try |
| :--- | :--- | :--- |
| **1** | **Projects** | Create your first project and inspect versioned agent prompts (`v1.0`, `v2.0`, etc.). |
| **2** | **Traces** | Download a sample JSON file and upload it — try uploading the same file twice to see Valence's **Smart Duplicate Integrity Guard** in action. |
| **3** | **Test Cases** | Synthesize reviewable golden & adversarial test cases directly from your uploaded traces, or customize deterministic rules. |
| **4** | **Run Evaluation** | Execute a hybrid run combining deterministic safety/policy checks with the isolated LLM-as-a-Judge. |
| **5** | **Results & Forensics** | Open any result row to inspect rule-by-rule checks, 6-dimension rubric bars, and verbatim evidence. |
| **6** | **Comparisons** | Compare two agent versions side-by-side to catch regressions and improvements before shipping. |
| **7** | **Reports** | Generate an executive assurance report and export it as Markdown, JSON, or a **password-protected PDF**. |
| **8** | **Help & Docs** | Replay the interactive audio-guided walkthrough film or trigger the spotlight tour anytime. |

> **Security Tip:** Valence enforces **Single-Session Protection**. If you sign into the same account from another tab or computer, Valence detects the active session, warns you if an evaluation run is actively in progress, and lets you cleanly revoke the older session while keeping your database completely tidy.

---

## Core Capabilities

- **Executive Analytics Dashboard** — Quality score trends, KPI sparklines, category breakdowns, recent evaluation ledgers, and ranked top issues.
- **Smart Trace Explorer** — Strict JSON schema validation, conversation timelines with tool calls, and intelligent duplicate-trace detection (blocks full duplicates, offers skip-duplicates for partial overlaps).
- **Hybrid Evaluation Engine** — Combines fast deterministic rule checks (PII/prompt-leak guards, forbidden terms, mandatory refusals, length & keyword contracts) with an isolated 6-dimension LLM Judge and transparent deterministic fallback.
- **Version Regression Analysis** — Side-by-side diffs, score and pass-rate deltas, and suite-compatibility validation across agent versions.
- **Audit-Ready Exports** — Markdown (`.md`), JSON (`.json`), and password-protected PDF assurance reports.
- **Zero-Trust Security Architecture** — Per-user Firestore Security Rules, single-session monotonic versioning, server-side HMAC session-hijack guards, rate limiting, and OTP-protected destructive actions.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Motion, Recharts, Lucide Icons, jsPDF
- **Backend:** Node.js 22 + Express (evaluation engine, OTP mail service, single-session security guard, rate limiting)
- **Database & Auth:** Firebase Authentication (Google + Email/Password) & Cloud Firestore

---

## Run Locally

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Set up environment variables:**
   Copy `.env.example` to `.env` and add your keys (`GEMINI_API_KEY` and Gmail App Password SMTP settings for email OTPs).
3. **Start the development server (port 3000):**
   ```bash
   npm run dev
   ```
4. **Build for production:**
   ```bash
   npm run build
   ```

---

## Hosting Online for Free

Want to deploy your own live instance of Valence for **$0/month**? Follow the step-by-step Render & secret-management guide in [`DEPLOYMENT.md`](./DEPLOYMENT.md).

---

<div align="center">

Built with ❤️ for **Rishabh iTech**

</div>
