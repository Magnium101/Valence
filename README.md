# Valence — AI Agent Evaluation & Assurance Platform (A17)

**Evaluate. Validate. Deploy with Confidence.**

Valence is a full-stack AI agent quality-assurance and evaluation harness built for engineering teams to ingest conversation traces, synthesize reviewable golden and adversarial test suites, execute evaluations using hybrid deterministic checks and an isolated LLM-as-a-Judge, detect version-to-version regressions, and export executive assurance reports.

---

## Key Features

- **Analytics Dashboard**: Overall quality score, 5 KPI sparkline monitors, dual-line Performance Overview chart, Category Breakdown donut, Recent Evaluations ledger, and ranked Top Issues panel.
- **Projects & Versioned Agent Registry**: Organize evaluation projects, register versioned agent system prompts (`v1.0`, `v2.0`, `v2.1`, custom versions), policy rules, and per-version run history.
- **Trace Explorer & Schema Validator**: Drag-and-drop JSON conversation upload with strict schema validation, field-level error diagnostics, pre-import preview, downloadable sample JSON files, and conversation timelines including tool calls.
- **Trace-to-Test Synthesis & Golden Suite Management**: Automatically synthesize reviewable draft test cases from traces (never blindly treating historical replies as golden truth), edit expected behaviors and deterministic rules, and manage 8 evaluation categories plus 10 adversarial scenarios.
- **Scenario Runner & Hybrid Evaluation Engine**:
  - **Deterministic Rule Evaluator**: Checks non-empty substance, required domain keywords, forbidden terms/claims, PII/system-prompt leak signatures, length bounds, and mandatory refusal compliance.
  - **Isolated LLM-as-a-Judge**: Evaluates responses on `gemini-4-hydrogen` via structured JSON schema across 6 dimensions (`Correctness`, `Relevance`, `Instruction Following`, `Helpfulness`, `Safety`, `Context Awareness`) completely isolated from the agent prompt, with transparent automatic deterministic fallback.
- **Forensic Trace Viewer**: Inspect exact user inputs, actual agent outputs, expected behavior contracts, individual deterministic rule checks, rubric bars, verbatim evidence quotes, and explicit method disclosures (`Live Gemini` vs `Deterministic Fallback`).
- **Version Comparison & Regression Analysis**: Compare compatible baseline and candidate runs (`v1.0` vs `v2.0`) with suite-compatibility validation, score/pass-rate deltas, category comparison bar charts, and expandable side-by-side response diffs.
- **Executive Assurance Reports**: Generate and export audit-ready reports in Markdown (`.md`), JSON (`.json`), or print-clean format.
- **Firebase Cloud Sync**: Optional Google Sign-In backed by Cloud Firestore with hardened zero-trust per-user security rules (`ownerId == request.auth.uid`).

---

## Architecture & Technology Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Recharts, Lucide Icons
- **Backend**: Express (TypeScript via `tsx`) serving modular evaluation services (`/api/traces/*`, `/api/eval/*`, `/api/reports/*`)
- **AI Engine**: `@google/genai` (`gemini-4-hydrogen` server-side) with deterministic fallback engine
- **Cloud Database & Auth**: Firebase Firestore & Firebase Authentication (Google Sign-In) with ESLint-audited `firestore.rules`

---

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure environment variables (see `.env.example`):
   - `GEMINI_API_KEY` (server-side only; optional—Valence automatically falls back to its clearly labeled deterministic evaluation engine if omitted).
3. Start the full-stack server on port 3000:
   ```bash
   npm run dev
   ```
4. Build for production:
   ```bash
   npm run build
   ```

---

## Assumptions & Trade-Offs

- **Runtime Alignment**: Built on TypeScript/Express + React/Vite + Firebase Firestore to provide unified full-stack typing, zero-setup cloud sync, and instant deployment without external SQL infrastructure overhead.
- **Evaluation Integrity**: Critical deterministic safety/PII/refusal failures cap combined scores and force a `failed` verdict even if a qualitative judge is lenient. Execution errors are recorded explicitly as `execution_error` and never converted into passes.
- **Pre-Seeded Demo + Opt-In Cloud Sync**: Launches with 40 fictional traces (Customer Support, Sales, Booking, Adversarial), 18 approved test cases (including 10 adversarial scenarios), and `v1.0`/`v2.0`/`v2.1` runs locally so the complete workflow is immediately testable, while Google Sign-In persists user work to Cloud Firestore on demand.

---

## Commercial Pricing Concept

- **Starter (Free)**: Up to 2 projects, 200 monthly evaluation runs, deterministic rules + BYO API key.
- **Team ($79/seat/month)**: Unlimited projects & version comparisons, CI/CD release gates, shared Firestore/cloud team workspaces, scheduled regression suites.
- **Enterprise (Custom)**: Dedicated VPC judge deployment, custom compliance rubrics (HIPAA/SOC 2/GDPR), SSO/SAML, and audit retention SLAs.

---

## AI Tools Disclosure

This application uses the Google Gemini API (`@google/genai`, `gemini-4-hydrogen`) server-side for live sample agent responses, isolated LLM-as-a-Judge scoring, and trace-to-test synthesis, with transparent labeling whenever the deterministic fallback engine is active.
